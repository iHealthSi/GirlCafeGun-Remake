"""Mock test of patch_fight_portraits on the real UI_Fight.lua.

replay(script) loads UI_Fight.lua with stub globals (any unknown global or member is a callable stub) and mock
fight HUD objects: three girl heads (FightGirlHead: Icon, IconRed, iconNormal, iconHurt, buff icons under Buff),
the Support button (BgIcon), the two caches of the game (AssetCache.objectList by path, SpriteAtlasMgr.lstAtlas by
atlas name) and Game.LuaUtils.LoadSprite with the pictures of the atlas. A destroyed Unity object answers
Equals(nil) with true. Then it opens the HUD (tbClass:OnOpen), runs the timers it added, and plays two fights:
  fight 1 (atlas alive): head 1 Grainne shows her picture; head 2 Su Xiaozhen has a destroyed sprite and a dead
    AssetCache entry for her path; head 3 Lida has no sprite and a buff icon whose sprite has no texture; a buff
    icon of head 1 is destroyed (no name left); the Support button of helper Lida has a sprite with no texture.
  fight 2 (a new HUD; the cached UI_FightNpc atlas is dead): head 1 Lida shows a placeholder picture, head 2
    Neptune has no fight picture at all, head 3 Su Xiaozhen has no picture anywhere; the Support button is hidden.
The stock script adds no timer: every white head stays white (the test proves the old behavior). The patched
script repairs each picture, also gives a repaired head new iconNormal / iconHurt, reports each case once per fight
(LuaCall 9605), tries a failed load again only after RETRY seconds, and stops at OnClose.
run_bundle(built) reads UI_Fight.lua from a built lua.u and checks that it holds the change.
Command: python test_fight_portraits.py <release APK or lua.u>
"""
from pathlib import Path
import sys

from lupa.lua53 import LuaRuntime

import patch_fight_portraits as g

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __newindex = function() end,
  __call = function() return stub end,
  __concat = function() return '' end,
  __eq = function() return false end,
})
STUB = stub
-- Globals that our own modules test for must be absent, not stubs.
local ABSENT = { FightPortraits = true, CoopSolo = true }
setmetatable(_G, { __index = function(_, k) if ABSENT[k] then return nil end return stub end })
CLOCK = 0
U3D = setmetatable({ Time = setmetatable({}, { __index = function(_, k)
  if k == 'realtimeSinceStartup' then return CLOCK end
  return stub
end }) }, { __index = function() return stub end })
xlua = { private_accessible = function() end }
timers, calls, loads = {}, {}, {}
LuaCall = setmetatable({ CallServer = function(_, cmd, t) calls[#calls + 1] = { cmd = cmd, t = t } end },
  { __index = function() return stub end })

function Obj(t)
  t = t or {}
  t.Equals = function(self, other) return other == nil and self.dead == true end
  return t
end
function Spr(name, how)
  local s = Obj({ name = name, texture = Obj({ dead = how == 'no texture' }) })
  if how == 'destroyed' then s.dead = true; s.name = nil end
  return s
end
function Img(sprite) return Obj({ sprite = sprite, material = 'grey' }) end
function Dict(d)
  return { d = d,
    TryGetValue = function(self, k) return self.d[k] ~= nil, self.d[k] end,
    Remove = function(self, k) local had = self.d[k] ~= nil; self.d[k] = nil; return had end }
end

AVAILABLE = {}
ATLAS_DEAD = false
cache = Dict({})
atlases = Dict({})
GIRLS = {}
Game = setmetatable({
  Timer = {
    Add = function(delay, loop, fn, real)
      local id = #timers + 1
      timers[id] = { fn = fn, loop = loop, real = real, delay = delay }
      return id
    end,
    Delete = function(id) timers[id] = nil end,
  },
  LuaUtils = { LoadSprite = function(path)
    loads[#loads + 1] = path
    if not AVAILABLE[path] then return nil end
    local base = path:match('([^/]+)%.png$')
    local fight = path:sub(1, 15) == 'UI/UI_FightNpc/'
    local atlas = atlases.d.UI_FightNpc
    if fight and atlas ~= nil and atlas.dead == true then return Spr(base .. '(Clone)', 'no texture') end
    return Spr(fight and base .. '(Clone)' or base)
  end },
  AssetCache = { Ins = { objectList = cache } },
  SpriteAtlasMgr = { Ins = { lstAtlas = atlases } },
  UIFightInterface = { Current = { GetGirlInfo = function(_, idx) return { girlId = GIRLS[idx] } end } },
  AssistData = { HasData = function() return HELPER ~= nil end,
                 GetData = function() return { MainCharacterCard = { D = HELPER } } end },
  UI_Fight = {},
  Logger = { Warn = function() end },
}, { __index = function() return stub end })
UI = setmetatable({ Register = function()
  local t = setmetatable({}, { __index = function() return stub end })
  UI.class = t
  return t
end }, { __index = function() return stub end })
'''

SCENARIO = r'''
local function run(seconds)
  local stop = CLOCK + seconds
  while CLOCK < stop - 1e-9 do
    CLOCK = CLOCK + 0.5
    for _, t in pairs(timers) do t.fn() end
  end
end
local function head(idx, girl, sprite, buffs)
  GIRLS[idx] = girl
  local children = {}
  for i, img in ipairs(buffs or {}) do
    children[i - 1] = { gameObject = { activeSelf = true }, GetComponent = function() return img end }
  end
  local root = Obj({ childCount = #(buffs or {}), GetChild = function(_, i) return children[i] end })
  return Obj({ index = idx, Icon = Img(sprite), IconRed = Img(sprite), iconNormal = sprite, iconHurt = sprite,
               transform = { Find = function(_, name) if name == 'Buff' then return root end end } })
end
local function hud(id, heads, supportShown, supportSprite)
  local list = { Count = #heads }
  for i, h in ipairs(heads) do list[i - 1] = h end
  local supportImg = Img(supportSprite)
  local ui = Obj({ girlHeads = list, objSupport = { activeSelf = supportShown },
                   BgIcon = { GetComponent = function() return supportImg end },
                   GetInstanceID = function() return id end })
  Game.UI_Fight.Ins = ui
  return ui, supportImg
end
local function name(img) return img.sprite and not img.sprite.dead and img.sprite.texture
  and not img.sprite.texture.dead and img.sprite.name or 'WHITE' end

for _, g in ipairs({ 5, 8, 11 }) do
  AVAILABLE[string.format('UI/UI_FightNpc/icon_girl_%02d.png', g)] = true
  AVAILABLE[string.format('UI/UI_FightNpc/icon_girl_%02d_hurt.png', g)] = true
end
AVAILABLE['Npc/icon_girl_27.png'] = true
AVAILABLE['UI/UI_FightNpc/icon_fight_damage_up.png'] = true

-- fight 1
local c = UI.class
cache.d['UI/UI_FightNpc/icon_girl_05.png'] = Spr('icon_girl_05(Clone)', 'destroyed')
atlases.d.UI_FightNpc = Obj({})
HELPER = 11
local buff3 = Img(Spr('icon_fight_damage_up(Clone)', 'no texture'))
local buff1 = Img(Spr('icon_fight_crit_up(Clone)', 'destroyed'))
local h1 = head(0, 8, Spr('icon_girl_08(Clone)'), { buff1 })
local h2 = head(1, 5, Spr('icon_girl_05(Clone)', 'destroyed'))
local h3 = head(2, 11, nil, { buff3 })
local ui, support = hud(1, { h1, h2, h3 }, true, Spr('icon_girl_11(Clone)', 'no texture'))
local keepH1 = h1.Icon.sprite
c:OnOpen(nil)
local timerCount = 0
for _ in pairs(timers) do timerCount = timerCount + 1 end
run(0.5)
local f1 = {
  timers = timerCount,
  h1 = name(h1.Icon), h1Same = h1.Icon.sprite == keepH1,
  h2 = name(h2.Icon), h2Red = name(h2.IconRed),
  h2Normal = h2.iconNormal and h2.iconNormal.name or 'nil', h2Hurt = h2.iconHurt and h2.iconHurt.name or 'nil',
  h3 = name(h3.Icon), buff3 = name(buff3), buff1 = name(buff1), support = name(support),
  supportMaterial = tostring(support.material), cacheLeft = tostring(cache.d['UI/UI_FightNpc/icon_girl_05.png']),
  reports = #calls,
}
local loadsAfterFirst = #loads
run(1.5)
f1.reportsLater = #calls
f1.loadsLater = #loads - loadsAfterFirst
local r1 = {}
for i, call in ipairs(calls) do r1[i] = call end

-- fight 2: a new HUD, the cached atlas is dead
calls = {}
ATLAS_DEAD = true
atlases.d.UI_FightNpc = Obj({ dead = true })
HELPER = nil
local k1 = head(0, 11, Spr('fight_avatar_blank'))
local k2 = head(1, 27, nil)
local k3 = head(2, 5, nil)
AVAILABLE['UI/UI_FightNpc/icon_girl_05.png'] = nil
AVAILABLE['UI/UI_FightNpc/icon_girl_05_hurt.png'] = nil
hud(2, { k1, k2, k3 }, false, nil)
local before = #loads
run(0.5)
local function count(path, from)
  local n = 0
  for i = from + 1, #loads do if loads[i] == path then n = n + 1 end end
  return n
end
local f2 = { k1 = name(k1.Icon), k2 = name(k2.Icon), k2Hurt = k2.iconHurt and k2.iconHurt.name or 'nil',
             k3 = name(k3.Icon), atlasLeft = tostring(atlases.d.UI_FightNpc), reports = #calls,
             su1 = count('UI/UI_FightNpc/icon_girl_05.png', before) }
local mid = #loads
run(1.0)
f2.suEarly = count('UI/UI_FightNpc/icon_girl_05.png', mid)
run(1.5)
f2.suLater = count('UI/UI_FightNpc/icon_girl_05.png', mid)
f2.reportsLater = #calls
c:OnClose()
local left = 0
for _ in pairs(timers) do left = left + 1 end
f2.timersAfterClose = left
return f1, r1, f2, calls
'''


def table_to_dict(t):
    return {k: (table_to_dict(v) if hasattr(v, 'items') else v) for k, v in t.items()}


def replay(script):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    f1, r1, f2, r2 = lua.execute(SCENARIO)
    reports1 = [table_to_dict(r1[i]) for i in range(1, len(r1) + 1)]
    reports2 = [table_to_dict(r2[i]) for i in range(1, len(r2) + 1)]
    return table_to_dict(f1), reports1, table_to_dict(f2), reports2


def by_part(reports):
    out = {}
    for r in reports:
        assert r['cmd'] == g_cmd(), r
        t = r['t']
        assert t['sWhere'] == 'portrait', t
        assert t['sPart'] not in out, ('reported twice', t)
        out[t['sPart']] = t
    return out


def g_cmd():
    return 9605


def check_patched(script):
    f1, r1, f2, r2 = replay(script)
    assert f1['timers'] == 1, f1
    # fight 1
    assert f1['h1'] == 'icon_girl_08(Clone)' and f1['h1Same'], f1
    assert f1['h2'] == 'icon_girl_05(Clone)' and f1['h2Red'] == 'icon_girl_05(Clone)', f1
    assert f1['h2Normal'] == 'icon_girl_05(Clone)' and f1['h2Hurt'] == 'icon_girl_05_hurt(Clone)', f1
    assert f1['h3'] == 'icon_girl_11(Clone)', f1
    assert f1['buff3'] == 'icon_fight_damage_up(Clone)', f1
    assert f1['buff1'] == 'WHITE', f1          # destroyed: its name is gone, nothing to load
    assert f1['support'] == 'icon_girl_11(Clone)' and f1['supportMaterial'] == 'nil', f1
    assert f1['cacheLeft'] == 'nil', f1        # the dead AssetCache entry was removed
    assert f1['reports'] == 5 and f1['reportsLater'] == 5 and f1['loadsLater'] == 0, f1
    p1 = by_part(r1)
    assert set(p1) == {'head 2', 'head 3', 'buff 3.0', 'buff 1.0', 'support'}, p1
    assert p1['head 2']['sState'] == 'destroyed' and p1['head 2']['sCache'] == 'dead entry removed', p1['head 2']
    assert p1['head 2']['sFix'] == 'reloaded' and p1['head 2']['nGirl'] == 5, p1['head 2']
    assert p1['head 3']['sState'] == 'no sprite' and p1['head 3']['sCache'] == 'none', p1['head 3']
    assert p1['head 3']['sAtlas'] == 'alive' and p1['head 3']['nGirl'] == 11, p1['head 3']
    assert p1['buff 3.0']['sFix'] == 'reloaded' and p1['buff 3.0']['sName'] == 'icon_fight_damage_up', p1
    assert p1['buff 1.0']['sFix'] == 'unknown picture' and p1['buff 1.0']['sState'] == 'destroyed', p1
    assert p1['support']['sState'] == 'no texture' and p1['support']['nGirl'] == 11, p1['support']
    # fight 2
    assert f2['k1'] == 'icon_girl_11(Clone)', f2
    assert f2['k2'] == 'icon_girl_27' and f2['k2Hurt'] == 'icon_girl_27', f2   # Neptune: her menu picture
    assert f2['k3'] == 'WHITE', f2
    assert f2['atlasLeft'] == 'nil', f2        # the dead atlas entry was removed
    assert f2['su1'] == 1 and f2['suEarly'] == 0 and f2['suLater'] == 1, f2   # retried after RETRY seconds only
    assert f2['reports'] == 3 and f2['reportsLater'] == 3, f2
    assert f2['timersAfterClose'] == 0, f2
    p2 = by_part(r2)
    assert set(p2) == {'head 1', 'head 2', 'head 3'}, p2
    assert p2['head 1']['sState'] == 'placeholder' and p2['head 1']['sName'] == 'fight_avatar_blank', p2['head 1']
    assert p2['head 1']['sAtlas'] == 'dead', p2['head 1']
    assert p2['head 1']['sFix'] == 'reloaded after the dead atlas was removed', p2['head 1']
    assert p2['head 2']['sFix'] == 'menu picture' and p2['head 2']['nGirl'] == 27, p2['head 2']
    assert p2['head 3']['sFix'] == 'failed', p2['head 3']
    return {'fight1Reports': sorted(p1), 'fight2Fixes': {k: v['sFix'] for k, v in p2.items()},
            'neptuneHead': f2['k2']}


def run_script(stock):
    f1, r1, f2, r2 = replay(stock)
    # Stock: no timer, the white heads stay white, nothing is reported.
    assert f1['timers'] == 0, f1
    assert (f1['h2'], f1['h3'], f1['support'], f1['buff3']) == ('WHITE',) * 4, f1
    assert (f2['k2'], f2['k3']) == ('WHITE', 'WHITE') and f2['k1'] == 'fight_avatar_blank', f2
    assert not r1 and not r2
    patched = g.lua_script('UI_Fight.lua', stock)
    result = check_patched(patched)
    assert g.lua_script('UI_Fight.lua', patched) == patched
    # Both orders with the controller recipe give one block and one call of each.
    import patch_gamepad
    lua = LuaRuntime()
    for first, second in ((patch_gamepad, g), (g, patch_gamepad)):
        text = second.lua_script('UI_Fight.lua', first.lua_script('UI_Fight.lua', stock))
        text = g.lua_script('UI_Fight.lua', patch_gamepad.lua_script('UI_Fight.lua', text))
        s = text.decode('utf8')
        assert s.count(g.BEGIN) == 1 and s.count(g.START) == 1 and s.count(g.STOP) == 1
        assert s.count(patch_gamepad.BEGIN) == 1 and s.count(patch_gamepad.START) == 1
        lua.execute('assert(load(...))', s)
        check_patched(text)
    result['stockWhiteHeads'] = 3
    return result


def script_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    obj = next(o for o in objects if o.get('name') == 'UI_Fight.lua')
    return raw[obj['script_start']:obj['script_start'] + obj['script_length']]


def run_bundle(built):
    script = script_from_bundle(built)
    assert g.BEGIN.encode() in script, 'UI_Fight.lua lacks fight_portraits.lua'
    check_patched(script)
    return True


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    print(run_script(script_from_bundle(source)))
