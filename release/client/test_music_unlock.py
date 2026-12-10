"""Mock test of patch_music_unlock on the real MusicActivityLogic.lua, UI_NCafe.lua and UI_MusicSelect.lua.

- Every patched script compiles (Lua load).
- MusicActivityLogic: GetTower marks the Concert start before it opens the Concert screen; the added functions send
  LuaCall 9611 only while task 1/3302 is not set, and read the mark back.
- UI_NCafe: the cafe music button also shows while the mark is set.
- UI_MusicSelect, run with stub globals: two songs, one free and one not (the list keeps the hard ids under 100 and
  shows the normal config, id + 100). Stock without Lively Stage: the paid song is dropped and a "buy" slot is added.
  Patched: both songs stay; the paid one is locked, and a tap on its lock or on Play shows the Lively Stage text and
  starts nothing. With Lively Stage nothing is locked.
run_bundle(built) reads the three scripts from a built lua.u and checks the change.
Command: python test_music_unlock.py <release APK or lua.u>
"""
from pathlib import Path
import sys

from lupa.lua53 import LuaRuntime

import patch_music_unlock as g

LOCK_TEXT = ('This song comes with the Lively Stage cafe exterior.\n'
             'Buy it in the Shop: Special Supplies, tab "Ext. Setup".')
STOCK_LOCK = 'ui.UI_MusicSelect.Lock1'

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __newindex = function() end,
  __call = function() return stub end,
  __concat = function() return '' end,
  __eq = function() return false end,
})
setmetatable(_G, { __index = function() return stub end })
messages = {}
owned = 0
function NewList()
  local items = {}
  local o = {}
  o.Add = function(_, v) items[#items + 1] = v end
  o.RemoveAt = function(_, i) table.remove(items, i + 1) end
  o.Clear = function() for i = #items, 1, -1 do items[i] = nil end end
  return setmetatable(o, { __index = function(_, k)
    if k == 'Count' then return #items end
    if type(k) == 'number' then return items[k + 1] end
    return nil
  end })
end
SONGS = {
  { Id = 1, IsFree = true }, { Id = 2, IsFree = false },
  { Id = 101, IsFree = true, RikiID = 1 }, { Id = 102, IsFree = false, RikiID = 2 },
}
ShowMsgByKey = function(key) messages[#messages + 1] = key end
UI = { Register = function() local t = setmetatable({}, { __index = function() return stub end }); UI.class = t; return t end }
Game = setmetatable({
  NCafeManager = { Data = { GetItemByTemplate = function(_, id) return { Count = (id == 1400) and owned or 0 } end } },
  MessageBox = { Simple = function(text) messages[#messages + 1] = text end },
  LuaUtils = { CreateListObject = function() return NewList() end },
  GMiniMusicMgr = { Get = function() return { GetAllMusic = function(_, list)
    list:Clear()
    for _, s in ipairs(SONGS) do list:Add(s) end
  end } end },
}, { __index = function() return stub end })
'''

SCENARIO = r'''
local own = ...
owned = own
messages = {}
local c = UI.class
local locks, lockTaps, playTaps = {}, {}, {}
c.GetComponent = function() return stub end
c.FindGameObject = function(_, path)
  if path == 'music/Locked' then
    local obj = { shown = nil }
    obj.SetActive = function(self, v) self.shown = v end
    locks[#locks + 1] = obj
    return obj
  end
  return stub
end
c.OnClick = function(_, path, fn)
  if path == 'music/Locked' then lockTaps[#lockTaps + 1] = fn end
  if path == 'music/btnPlay' then playTaps[#playTaps + 1] = fn end
  return stub
end
c:OnInit()
c.tbOpenParams = {}
c.tbServerScore = {}
c:UpdateMyMusic()
local rows = {}
for i = 1, c.ItemList.Count do
  local one = c.ItemList[i - 1]
  rows[#rows + 1] = one.isBuy and 'buy' or tostring(one.Id)
end
local shown = {}
for i, obj in ipairs(locks) do shown[#shown + 1] = tostring(obj.shown) end
local taps = {}
for i = 1, #lockTaps do
  messages = {}
  lockTaps[i]()
  playTaps[i]()
  taps[#taps + 1] = table.concat(messages, '||')
end
return table.concat(rows, ','), table.concat(shown, ','), table.concat(taps, '##')
'''


def compile_ok(lua, script):
    ok, err = lua.execute('return function(s) local f, e = load(s); return f ~= nil, e end')(script)
    assert ok, err


def select_run(script, owned):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    rows, shown, taps = lua.execute(SCENARIO, owned)
    return rows, shown, taps


def logic_run():
    """The added MusicActivityLogic functions with a fake task store and LuaCall."""
    lua = LuaRuntime()
    lua.execute('''
        task = 0; sent = 0
        me = { GetTaskValue = function(_, g, k) if g == 1 and k == %d then return task end return 0 end }
        LuaCall = { tbCMD = {}, CallServer = function(_, cmd, p) if cmd == %d then sent = sent + 1 end end }
        MusicActivityLogic = {}
    ''' % (g.CONCERT_STARTED_TASK, g.CONCERT_STARTED_COMMAND))
    lua.execute(g.LOGIC_TAIL)
    run = lua.execute('''return function(t)
        task = t; sent = 0
        local before = MusicActivityLogic:GcgConcertStarted()
        MusicActivityLogic:GcgMarkConcertStarted()
        return before, sent, LuaCall.tbCMD[%d] ~= nil
    end''' % g.CONCERT_STARTED_COMMAND)
    return run(0), run(1)


def check_select(script):
    rows, shown, taps = select_run(script, 0)
    assert rows == '1,2', rows
    assert shown == 'false,true', shown
    t = taps.split('##')
    assert t[0] == STOCK_LOCK, t[0]                      # free song: stock lock text, Play goes on
    assert t[1] == LOCK_TEXT + '||' + LOCK_TEXT, t[1]    # paid song: our text on the lock and on Play
    rows, shown, taps = select_run(script, 1)
    assert rows == '1,2' and shown == 'false,false', (rows, shown)


def run_script(scripts):
    """scripts: {name: stock bytes}."""
    lua = LuaRuntime()
    patched = {name: g.lua_script(name, src) for name, src in scripts.items()}
    for name, text in patched.items():
        compile_ok(lua, text.decode('utf8'))
        assert g.lua_script(name, scripts[name]) == text, name
        try:
            g.lua_script(name, text)
        except AssertionError as error:
            assert 'already patched' in str(error), error
        else:
            raise AssertionError(name + ': a second run was accepted')
    logic = patched['MusicActivityLogic.lua'].decode('utf8')
    get_tower = logic[logic.index('function tbLogic:GetTower('):]
    get_tower = get_tower[:get_tower.index('\nend')]
    assert get_tower.index('GcgMarkConcertStarted') < get_tower.index("UI.Open('UI_CafetalkBlack'"), get_tower
    (before0, sent0, hooked0), (before1, sent1, _) = logic_run()
    assert (before0, sent0, hooked0) == (False, 1, True), (before0, sent0, hooked0)
    assert (before1, sent1) == (True, 0), (before1, sent1)
    assert g.CAFE_NEW in patched['UI_NCafe.lua'].decode('utf8')
    stock_rows, stock_shown, _ = select_run(scripts['UI_MusicSelect.lua'], 0)
    assert stock_rows == '1,buy', stock_rows
    check_select(patched['UI_MusicSelect.lua'])
    return {'stockSongs': stock_rows, 'patchedSongs': '1,2', 'paidLocked': True, 'markSentOnce': True}


def scripts_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    out = {}
    for o in objects:
        if o.get('name') in g.LUA_NAMES:
            out[o['name']] = raw[o['script_start']:o['script_start'] + o['script_length']]
    assert set(out) == g.LUA_NAMES, sorted(out)
    return out


def run_bundle(built):
    scripts = {name: data.decode('utf8') for name, data in scripts_from_bundle(built).items()}
    assert 'GcgMarkConcertStarted()\n' + g.TOWER_OPEN in scripts['MusicActivityLogic.lua']
    assert g.CAFE_NEW in scripts['UI_NCafe.lua']
    assert 'function view:GcgSongLocked(' in scripts['UI_MusicSelect.lua']
    lua = LuaRuntime()
    for text in scripts.values():
        compile_ok(lua, text)
    check_select(scripts['UI_MusicSelect.lua'])
    return True


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    print(run_script(scripts_from_bundle(source)))
