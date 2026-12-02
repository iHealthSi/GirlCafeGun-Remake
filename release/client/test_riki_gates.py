"""Mock test of the Collection story gates (riki_gates.lua, added to UI_RikiStory.lua by patch_event_list.py).

run_script(stock, patched) loads the real UI_RikiStory.lua of the release, stock and patched, with mock UI objects
(every Find makes the node it asks for), on a save that cleared up to a given stage:
- Event stories tab, a story row whose stage is not cleared: its Lock state shows without the coin, "(Clear C-S)",
  grey, with a padlock; a tap names the stage and sells nothing. The same row of the stock script sells it.
- A story row the player watched already (isUnlock) but whose stage is not cleared stays locked (no replay).
- After the clear: the stock rows come back (buy for coins; play).
- The main story tab (type 1) is not touched.
- A group whose every story is locked: grey picture, padlock, a tap names its earliest stage, it does not open and
  does not take the first-open slot (FirstUnlockCall); the same tile reused for an open group gets its picture back.
check_tables() compares RikiGates.GATES with the server's RIKI_STORY_GATES and, for the events on the event list,
with EventList.GATES.
Command: python test_riki_gates.py <release APK or lua.u>
"""
from pathlib import Path
import re
import sys
import zipfile

from lupa.lua53 import LuaRuntime

import patch_event_list as g

HARNESS = r'''
CLEARED = 0
LevelManager = { CheckLevelState = function(self, c, s, d) return (c * 100 + s <= CLEARED and d == 1) and 2 or 0 end }
MESSAGES = {}
SENT = {}
CHILD = 0
Game = { MessageBox = { Simple = function(m) MESSAGES[#MESSAGES + 1] = m end } }
function Text(k) return 'Unlocked after clearing Chapter %d stage %d' end
function UIText(k, ...) return k end
function Material(path) return 'grey:' .. path end
function Sprite(path) return 'sprite:' .. path end
function Texture2D(path) return 'tex:' .. path end
function typeof(x) return x end
function CountTB(t) local n = 0 for _ in pairs(t or {}) do n = n + 1 end return n end
function SendCmd(name, args) SENT[#SENT + 1] = name end
MoneyLogic = { eMoneyType_RikiRATDIS = 61, CheckMoney = function() return true end }
UI = {
  Register = function(name) RIKI = {}; return RIKI end,
  OpenAsChild = function(name, onOk) CHILD = CHILD + 1; if type(onOk) == 'function' then onOk() end end,
}

-- Mock Unity nodes: Find(path) makes the nodes it walks; GetComponent(kind) makes one component per kind.
local function button()
  local b = { onClick = { fns = {} } }
  function b.onClick:RemoveAllListeners() self.fns = {} end
  function b.onClick:AddListener(fn) self.fns[#self.fns + 1] = fn end
  return b
end
function NODE(name)
  local n = { name = name, children = {}, order = {}, comps = {}, active = true }
  n.gameObject = { name = name, layer = 0, transform = n }
  function n.gameObject:SetActive(v) n.active = v end
  function n.gameObject:AddComponent(kind) return n:GetComponent(kind) end
  n.transform = n
  function n:child(part)
    local c = self.children[part]
    if not c then c = NODE(part); self.children[part] = c; self.order[#self.order + 1] = c; c.parent = self end
    return c
  end
  function n:Find(path)
    local cur = self
    for part in path:gmatch('[^/]+') do cur = cur:child(part) end
    return cur
  end
  function n:GetComponent(kind)
    if not self.comps[kind] then
      if kind == 'Button' then self.comps[kind] = button()
      elseif kind == 'Text' then self.comps[kind] = { text = '' }
      else self.comps[kind] = { kind = kind } end
    end
    return self.comps[kind]
  end
  function n:GetComponentsInChildren(kind, all)
    local out, i = { Length = 0 }, 0
    local function walk(x)
      if x.comps[kind] then out[i] = x.comps[kind]; i = i + 1 end
      for _, c in ipairs(x.order) do walk(c) end
    end
    walk(self)
    out.Length = i
    return out
  end
  function n:SetParent(p) p.children[self.name] = self; p.order[#p.order + 1] = self; self.parent = p end
  function n:SetAsLastSibling() end
  return n
end
U3D = {
  GameObject = function(name) return NODE(name).gameObject end,
  RectTransform = 'RectTransform',
  UI = { Image = 'Image', Button = 'Button' },
  Color = function(r, g, b, a) return { r = r, g = g, b = b, a = a } end,
  Vector2 = function(x, y) return { x = x, y = y } end,
}
function Clone(tpl)
  local row = NODE('Story')
  row:Find('Lock'):GetComponent('Image')
  row:Find('Lock'):GetComponent('Button')
  row:Find('Lock/ImgCoin'):GetComponent('Image')
  return row.gameObject
end
'''

STORY = r'''
local cleared, nowType, path, unlocked = ...
CLEARED = cleared
MESSAGES, SENT, CHILD = {}, {}, 0
local ui = setmetatable({ nowType = nowType, StoryTpl = {} }, { __index = RIKI })
ui:ShowNewStory('Story A', path, unlocked, { 6101 }, 3)
local row = ui.StoryObjTb[#ui.StoryObjTb].transform
local lock = row:Find('Lock')
local fns = lock:GetComponent('Button').onClick.fns
if fns[1] then fns[1]() end
local padlock = lock.children['GcgLock']
return row:Find('Normal').active, lock.active, row:Find('Lock/ImgCoin').active, lock:Find('Text'):GetComponent('Text').text,
  tostring(lock:GetComponent('Image').material), padlock ~= nil and padlock.active, MESSAGES[1] or '', #SENT, CHILD
'''

CHAPTER = r'''
local cleared, nowType, tpl = ...
CLEARED = cleared
MESSAGES = {}
local ui = setmetatable({ nowType = nowType, CanClick = 0, ActChapterNameTb = {}, AllChapterIdCount = 1,
  ActivityStoryIcon = { Name = { 'Group' } },
  Info = { [1] = { Unlock = 0,
    [1] = { StoryID = { 'activitytower/masterstroke_1_101' }, Unlock = { false }, Name = { 'a' }, Id = { 6142 } },
    [2] = { StoryID = { 'activitytower2/activitytower02_ep1' }, Unlock = { false }, Name = { 'b' }, Id = { 6101 } } } } },
  { __index = RIKI })
tpl = tpl or NODE('Chapter')
ui:ShowNewChapter(tpl, { chapter = 1, IconPath = 'icon' })
local fns = tpl:GetComponent('Button').onClick.fns
local count = #fns
-- 'open': the first-open slot is a story list to open; 'clear': it only empties the list (no open group yet)
local first = 'none'
if ui.FirstUnlockCall then
  local emptied, opened = false, false
  ui.ClearStory = function() emptied = true end
  ui.ShowNewStory = function() opened = true end
  ui.StoryListScroll = {}
  ui.FirstUnlockCall()
  first = opened and 'open' or (emptied and 'clear' or 'other')
end
if nowType == 2 and count == 1 and cleared < 405 then fns[1]() end
local padlock = tpl.children['GcgLock']
return tostring(tpl:Find('CG/CG'):GetComponent('RawImage').material), padlock ~= nil and padlock.active, count,
  MESSAGES[1] or '', first, ui.CanClick, tpl
'''


def runtime(script):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    return lua


def check_stock(stock):
    lua = runtime(stock)
    story = lua.eval('function(...) %s end' % STORY)
    got = story(408, 2, 'activitytower2/activitytower02_ep1', False)
    assert got[1] is True and got[7] == 1 and got[8] == 1, ('the stock row sells the story', got)
    return True


def check_patched(patched):
    lua = runtime(patched)
    story = lua.eval('function(...) %s end' % STORY)
    grey = 'grey:' + 'Assets/_Game/AssetBundle/Materials/Cartoon/UiImageGrey.mat'
    locked = story(408, 2, 'activitytower2/activitytower02_ep1', False)
    # no padlock of ours on a row: its Lock state has the stock one (ImgLock)
    want = (False, True, False, 'Story A  (Clear 4-9)', grey, False, 'Unlocked after clearing Chapter 4 stage 9', 0, 0)
    assert tuple(locked) == want, ('locked row', tuple(locked))
    watched = story(408, 2, 'activitytower2/activitytower02_ep1', True)
    assert watched[0] is False and watched[1] is True and watched[7] == 0, ('a watched story stays locked', watched)
    sells = story(409, 2, 'activitytower2/activitytower02_ep1', False)
    assert sells[1] is True and sells[2] is True and sells[5] is not True and sells[7] == 1, ('open row sells', sells)
    plays = story(409, 2, 'activitytower2/activitytower02_ep1', True)
    assert plays[0] is True and plays[1] is False, ('open watched row plays', plays)
    main_tab = story(0, 1, 'main1-2/masterstroke_1_101', False)
    assert main_tab[5] is not True and main_tab[7] == 0, ('main tab untouched', main_tab)
    ungated = story(0, 2, 'activitysomething/else', False)
    assert ungated[1] is True and ungated[7] == 1, ('a story without a gate sells', ungated)

    chapter = lua.eval('function(...) %s end' % CHAPTER)
    mat, padlock, count, message, first, can_click, tpl = chapter(0, 2, None)
    assert mat == grey and padlock is True and count == 1, ('locked group', mat, padlock, count)
    assert message == 'Unlocked after clearing Chapter 4 stage 5', message
    # a locked first group does not open; ShowType then only empties the list (no rows of the other tab stay)
    assert first == 'clear' and can_click == 0, ('a locked group does not open first', first, can_click)
    mat2, padlock2, count2, message2, first2, _, _ = chapter(405, 2, tpl)
    assert mat2 == 'nil' and padlock2 is False and count2 == 1 and first2 == 'open', \
        ('the reused tile of an open group', mat2, padlock2, count2, first2)
    mat3, padlock3, _, _, first3, _, _ = chapter(0, 1, None)
    assert mat3 == 'nil' and padlock3 is False and first3 == 'open', ('main tab untouched', mat3, padlock3, first3)
    return {'lockedRow': locked[3], 'lockedTap': locked[6], 'watchedStaysLocked': True, 'openRowSells': True,
            'lockedGroupTap': message, 'groupTileReused': True}


def table_entries(text, opener):
    start = text.index(opener)
    block = text[start:text.index('}\n', start) if '\n}' not in text[start:] else text.index('\n}', start)]
    return {k: (int(c), int(s)) for k, c, s in
            re.findall(r"""\[?['"]([^'"]+)['"]\]?\s*[:=]\s*[\[{]\s*(\d+)\s*,\s*(\d+)\s*[\]}]""", block)}


# Collection prefix -> the event list entry with the same story (EventList.GATES key).
SAME_AS_EVENT = {
    'activitytower/': 'tower:1', 'activitytower2/': 'tower:3', 'activitytower3/': 'tower:2',
    'activitytower4/': 'tower:4', 'activitytower5/': 'tower:5', 'activitytower6/': 'tower:6',
    'activitytower7/': 'tower:7', 'activitytower8/': 'tower:8', 'activitytower9/': 'tower:9',
    'activitytower10/': 'tower:10', 'activitytower11/': 'tower:11', 'activitytower12/': 'tower:12',
    'activitytower13/': 'tower:13', 'activitytower14/': 'tower:14', 'activitytower15/': 'tower:15',
    'activitytower16/': 'tower:16', 'activitytower17/': 'tower:17', 'activitytower18/': 'tower:18',
    'activitytower19/': 'tower:19', 'activitytower20/': 'tower:20', 'activitytower22/': 'tower:21',
    'activityhypercafewars/': 'warchess:1', 'activityanniversary/': 'anniversary:all',
    'activityguess/guess_': 'anniversary:all', 'activitytowerconcert/': 'music:all',
    'activitytowerchristmas2020/': 'mix:1', 'activitytowerwinterholiday21/': 'coop:5',
    'activityanniversary2nd/': 'anniversary2:all', 'activityrailgun/': 'linkage:1',
}


def check_tables(client_dir=None):
    client = Path(client_dir) if client_dir else Path(__file__).parent
    lua = table_entries((client / 'riki_gates.lua').read_text(encoding='utf8'), 'G.GATES = {')
    events = {k: v for k, v in table_entries((client / 'event_list.lua').read_text(encoding='utf8'),
                                              'M.GATES = {').items() if ':' in k}
    for prefix, key in SAME_AS_EVENT.items():
        assert lua.get(prefix) == events[key], (prefix, lua.get(prefix), key, events[key])
    server = client.parent.parent / 'server' / 'src' / 'game-data' / 'riki-codex-data.ts'
    if server.exists():
        ts = table_entries(server.read_text(encoding='utf8'), 'RIKI_STORY_GATES')
        assert ts == lua, ('server and client tables differ', set(ts.items()) ^ set(lua.items()))
    for prefix, (chapter, stage) in lua.items():
        assert 1 <= chapter <= 16 and 1 <= stage <= (6 if chapter <= 3 else 12), (prefix, chapter, stage)
    return {'prefixes': len(lua), 'sameAsEventList': len(SAME_AS_EVENT), 'serverTableSame': server.exists()}


def run_script(stock):
    patched = g.lua_script('UI_RikiStory.lua', stock)
    check_stock(stock)
    result = check_patched(patched)
    result['tables'] = check_tables()
    return result


def run_bundle(built, stock=None):
    import test_event_list
    script = test_event_list.scripts_from_bundle(built, ['UI_RikiStory.lua'])['UI_RikiStory.lua']
    text = (script.decode('utf8') if isinstance(script, bytes) else script).replace('\r\n', '\n')
    assert g.STORY_NEW in text and g.CHAPTER_NEW in text and 'RikiGates = RikiGates or {}' in text, \
        'UI_RikiStory.lua lacks the Collection story gates'
    result = check_patched(text)
    result['tables'] = check_tables()
    return result


if __name__ == '__main__':
    import test_event_list
    path = sys.argv[1]
    bundle = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    print(run_script(test_event_list.scripts_from_bundle(bundle, ['UI_RikiStory.lua'])['UI_RikiStory.lua']))
