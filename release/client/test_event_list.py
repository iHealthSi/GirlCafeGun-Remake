"""Mock test of patch_event_list on the real UI_FightMode.lua and UI_CoopChoose.lua.

run_script(fight, choose, towers) replays the Attack menu in Lua with the Tower.txt rows of the release
(all dates in the past):
- stock CheckEventOpen finds no open event (the "Unavailable now!" tile: the bug);
- patched CheckEventOpen keeps the tile open and its click opens UI_CoopChoose with the event list;
- the list holds every served class once, oldest first, without Animalize, EighthTower, TwentyFirstTower;
- UI_CoopChoose builds the page (Unity calls are mocked) and a tap on a tile enters that tower with the
  stock date check passing; a second tap closes the first tower again;
- UI_CoopChoose opened with stock data still takes its stock path;
- a second family (War Chess, mocked) joins the list by date, a tap opens only its row, a later tap closes it;
- a hub family (Concert, mocked) is one entry that opens both rows and its sub-tables (missions, exchange
  time list), every start date stays, and a later tap puts it all back.
run_fail(stock, patched, luacall) loads the four real logic scripts and LuaCall.lua: the Fail handlers of a lost
Concert, Challenge and first Anniversary fight raise on the release scripts and run on the patched ones.
run_shops(module, scripts, tables, rows) loads the real Lib, ShopTabLogicC and GoodsLogicC with the release's
ShopTabList and GoodsList: a tapped event opens its shop tab and dated goods (strings and os.time tables), a hub
opens all its shops (Concert too), the next tap and Restore close them again; EventList.SHOPS equals the
ShopId columns of the top tables, and every goods of those shops costs tokens (no gold, no 0; diamonds only for the
Concert ticket packs).
run_bundle(built, stock, rows, setting) reads the scripts from a built lua.u and replays all of it.
Command: python test_event_list.py <release APK or lua.u>
"""
from pathlib import Path
import sys
import zipfile

from lupa.lua53 import LuaRuntime

import patch_event_list as g

HARNESS = r'''
NOW = 1795000000   -- 2026-11-18, after every event of the release
LOGS = {}
print = function(msg) LOGS[#LOGS + 1] = tostring(msg) end
function GetTime() return NOW end
UIREG = {}
UI = {
  Register = function(name) local t = {}; UIREG[name] = t; return t end,
  OpenAsChild = function(name, data) OPENED = { name = name, data = data } end,
}
-- Dialog: the start confirmation; CONFIRM = false answers it with Cancel.
DIALOGS = {}
Game = { MessageBox = {
  Simple = function(m) MESSAGES = (MESSAGES or 0) + 1; LAST_MESSAGE = m end,
  Dialog = function(title, text, cancel, onCancel, ok, onOk)
    DIALOGS[#DIALOGS + 1] = text
    if CONFIRM == false then onCancel() else onOk() end
  end,
} }
function UIText(k) return k end
function Text(k) return k end
function Sprite(path) return { sprite = path } end
function typeof(x) return x end

ActivitiesConfig = { tbSmallTowerConfig = {} }
ENTERED = {}
ActivitiesLogic = {
  ActivityType = { Challenge = 6 },
  GetAllOpenSmallTower = function(self)
    local out = {}
    for _, tb in pairs(ActivitiesConfig.tbSmallTowerConfig) do
      if GetTime() >= tb.BeginTime and GetTime() <= tb.ClearTime then out[#out + 1] = tb end
    end
    return out
  end,
  -- the stock GetTower: GetCurTowerConfig then UpdateGetTower (ActivitiesLogic.lua:387-421)
  GetTower = function(self, id)
    local tb = ActivitiesConfig.tbSmallTowerConfig[id]
    if GetTime() > tb.BeginTime and GetTime() < tb.ClearTime then ENTERED[#ENTERED + 1] = id
    else Game.MessageBox.Simple('UI_FightMode.tip') end
  end,
}
local function none() return {} end
MicroClimbTower = { GetAllOpenClimbTower = none }
CoopClientLogic = { GetAllActivities = none }
MusicActivityLogic = { GetAllOpenTower = none }
AnniversaryMainLogic = { GetOpenConfig = none }

-- Unity objects: every field and call answers another mock, a few calls are recorded.
LISTENERS = {}
local function mock(name)
  local store = {}
  return setmetatable({}, {
    __index = function(_, k)
      if k == 'AddListener' then return function(_, fn) LISTENERS[#LISTENERS + 1] = fn end end
      if k == '__mockname' then return name end
      -- Unity's Transform.SetParent takes a Transform: a GameObject there raises on the phone (release 114).
      if k == 'SetParent' then return function(_, parent)
        local n = type(parent) == 'table' and parent.__mockname or tostring(parent)
        if not (n:find('transform$') or n == 'Mul') then error('SetParent with a non-Transform: ' .. n) end
      end end
      if k == 'Find' then return function(_, path) if path == 'GcgEventView' then return nil end return mock(path) end end
      local v = store[k]
      if v == nil then v = mock(name .. '.' .. tostring(k)); store[k] = v end
      return v
    end,
    __newindex = function(_, k, v) store[k] = v end,
    __call = function() return mock(name .. '()') end,
  })
end
U3D = mock('U3D')

function fightUi()
  local ui = setmetatable({}, { __index = UIREG.UI_FightMode })
  ui.BtnMission = 'BtnMission'
  ui.ImgMission = { enabled = false }
  ui.ImgSelectMission = {}
  ui.OnClickAndClear = function(self, path, fn, target) self.clicks = self.clicks or {}; self.clicks[target] = fn end
  ui.UpdateMark = function() end
  return ui
end
function chooseUi()
  local ui = setmetatable({}, { __index = UIREG.UI_CoopChoose })
  ui.transMul = mock('Mul'); ui.transTwo = mock('Two')
  ui.Find = function(self, path) return mock(path) end
  ui.Cache = function(self, k, v) if v ~= nil then self.cached = v end return self.cached end
  ui.OnClickAndClear = function() end
  ui.GetComponent = function() return mock('component') end
  ui.UpdateTwo = function(self, data) self.stockTwo = #data end
  return ui
end
'''

SCENARIO = r'''
local ui = fightUi()
local open = ui:CheckEventOpen()
if not EventList then return open, 0, '', 0, 0, 0, '' end
local click = ui.clicks and ui.clicks.BtnMission
click()
local list = OPENED.data.gcgEventList
local ids = {}
for i, e in ipairs(list) do ids[i] = e.Id .. ':' .. e.Name end

local choose = chooseUi()
choose:OnOpen(OPENED.data)
local built = choose.gcgEventPage and choose.gcgEventPage.count or -1
-- tap the third and then the fifth tile
LISTENERS[3]()
LISTENERS[5]()
local first = ActivitiesConfig.tbSmallTowerConfig[list[3].Id]
local firstClosed = not (GetTime() > first.BeginTime and GetTime() < first.ClearTime)
-- the same page object opened again for its stock use
choose:OnOpen({ { BG = 'a' }, { BG = 'b' } })
local failed = 0
for _, line in ipairs(LOGS) do if line:find('page failed') then failed = failed + 1 end end
return open, #list, table.concat(ids, ','), built, #ENTERED, failed,
  table.concat(ENTERED, ',') .. '|' .. tostring(firstClosed) .. '|' .. tostring(choose.stockTwo) .. '|' .. tostring(choose.gcgEventList)
'''


def towers_lua(rows):
    """Lua that fills ActivitiesConfig.tbSmallTowerConfig like LoadSmallTowerConfig, from (id, class, name, begin, end,
    clear[, icon])."""
    lines = ['local c = ActivitiesConfig.tbSmallTowerConfig']
    for row in rows:
        tower, cls, name, begin, end, clear = row[:6]
        icon = row[6] if len(row) > 6 and row[6] else 'Poster/fightmode_mission%d_normal_Mul.png' % tower
        lines.append('c[%d] = { Id = %d, ClassName = %r, Name = %r, Icon = %r, BeginTime = %d, EndTime = %d, ClearTime = %d }'
                     % (tower, tower, cls, name, icon, begin, end, clear))
    return '\n'.join(lines).replace("'", '"')


def tower_rows(text):
    """Tower.txt of the release -> rows with unix dates (Asia/Shanghai, as the client's tables)."""
    import datetime
    lines = text.replace('\r\n', '\n').split('\n')
    header = lines[2].split('\t')
    tz = datetime.timezone(datetime.timedelta(hours=8))

    def stamp(value):
        return int(datetime.datetime.strptime(value, '%Y-%m-%d-%H%M').replace(tzinfo=tz).timestamp())
    rows = []
    for line in lines[3:]:
        cells = line.split('\t')
        if not line.strip() or not cells[0].isdigit():
            continue
        cell = dict(zip(header, cells))
        rows.append((int(cell['Id']), cell['ClassName'], cell['Name'], stamp(cell['BeginTime']),
                     stamp(cell['EndTime']), stamp(cell['ClearTime']), cell.get('Icon', '')))
    return rows


# A second family on the page (War Chess, as a family the server may serve later): its rows join the list by
# date, a tap opens only that row (the stock lookup takes the first open row from pairs), and a later tap on a
# tower closes it again.
FAMILY_SCENARIO = r'''
WARCHESS = {}
WarChessTower = {
  tbTotalConfig = {
    [1] = { Id = 1, Icon = 'Poster/fightmode_missionWarChess_normal_Mul.png', BeginTime = 1645574400, EndTime = 1647374400, ClearTime = 1647633600 },
    [2] = { Id = 2, Icon = 'Poster/fightmode_missionWarChess2_normal_Mul.png', BeginTime = 1650988800, EndTime = 1652817600, ClearTime = 1653076800 },
  },
  GetOpenConfig = function(self)
    for _, v in pairs(self.tbTotalConfig) do
      if v.BeginTime < GetTime() and v.ClearTime > GetTime() then return v end
    end
  end,
  GetTower = function(self) local v = self:GetOpenConfig(); WARCHESS[#WARCHESS + 1] = v and v.Id or 0 end,
}
EventList.SERVED.warchess = true
local list = EventList.Entries()
local names, chess = {}, nil
for i, e in ipairs(list) do
  names[#names + 1] = e.Kind .. ':' .. e.Name
  if e.Kind == 'warchess' and e.Key == 2 then chess = e end
end
EventList.Enter(chess)
local tower
for _, e in ipairs(list) do if e.Kind == 'tower' then tower = e end end
EventList.Enter(tower)
local row = WarChessTower.tbTotalConfig[2]
local closedAgain = not (row.BeginTime < GetTime() and row.ClearTime > GetTime())
return #list, table.concat(names, ','), table.concat(WARCHESS, ','), closedAgain, ENTERED[#ENTERED] == tower.Id
'''


# A hub family (Concert): both rows open together as one page entry, its sub-tables (missions in seconds,
# the exchange time list as a yyyymmddHHMM number) get future ends, every start stays as it was, and a later
# tap on a tower puts all of it back.
HUB_SCENARIO = r'''
MUSIC_OPENED = 0
MusicActivityLogic = {
  tbMusicTowerTotalConfig = {
    [1] = { Id = 1, Icon = 'Poster/fightmode_concert01_normal_Mul.png', BeginTime = 1595548800, EndTime = 1598299200, ClearTime = 1598644800 },
    [2] = { Id = 2, Icon = 'Poster/fightmode_concert02_normal_Mul.png', BeginTime = 1596916800, EndTime = 1598299200, ClearTime = 1598644800 },
  },
  GetTower = function(self)
    local n = 0
    for _, tb in pairs(self.tbMusicTowerTotalConfig) do
      if GetTime() >= tb.BeginTime and GetTime() <= tb.ClearTime then n = n + 1 end
    end
    MUSIC_OPENED = n
  end,
}
MusicMission = { tbMissionList = { [101] = { startTime = 1595548800, endTime = 1598299200 }, [102] = { startTime = 1595548800, endTime = 0 } } }
ConcertExchange = { LoadTimeListConfig = function(self) self.timeListConfig = { [1] = { ID = 1, StartTime = 202007240800, EndTime = 202008250400 } } end }
local list = EventList.Entries()
local hub, hubs, tower = nil, 0, nil
for _, e in ipairs(list) do
  if e.Kind == 'music' then hub = e; hubs = hubs + 1 end
  if e.Kind == 'tower' and not tower then tower = e end
end
local towerRow = ActivitiesConfig.tbSmallTowerConfig[tower.Key]
local towerBegin = towerRow.BeginTime
EventList.Enter(tower)
local beginKept = towerRow.BeginTime == towerBegin and towerRow.EndTime > GetTime()
EventList.Enter(hub)
local mission = MusicMission.tbMissionList[101]
local exchange = ConcertExchange.timeListConfig[1]
local nowNumber = tonumber(os.date('%Y%m%d%H%M', GetTime()))
local opened = MUSIC_OPENED
local missionOpen = mission.endTime > GetTime() and mission.startTime == 1595548800
local noEndKept = MusicMission.tbMissionList[102].endTime == 0
local exchangeOpen = exchange.EndTime > nowNumber and exchange.StartTime == 202007240800
local towerClosed = towerRow.ClearTime < GetTime()
EventList.Enter(tower)
local row = MusicActivityLogic.tbMusicTowerTotalConfig[2]
local hubClosed = row.ClearTime < GetTime() and mission.endTime < GetTime() and exchange.EndTime == 202008250400
return hubs, opened, missionOpen, noEndKept, exchangeOpen, beginKept, towerClosed, hubClosed
'''


def replay_hub(fight, choose, rows):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(towers_lua(rows))
    lua.execute(fight.decode('utf8') if isinstance(fight, bytes) else fight)
    lua.execute(choose.decode('utf8') if isinstance(choose, bytes) else choose)
    return tuple(lua.execute(HUB_SCENARIO))


def replay_family(fight, choose, rows):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(towers_lua(rows))
    lua.execute(fight.decode('utf8') if isinstance(fight, bytes) else fight)
    lua.execute(choose.decode('utf8') if isinstance(choose, bytes) else choose)
    return tuple(lua.execute(FAMILY_SCENARIO))


def replay(fight, choose, rows):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(towers_lua(rows))
    lua.execute(fight.decode('utf8') if isinstance(fight, bytes) else fight)
    lua.execute(choose.decode('utf8') if isinstance(choose, bytes) else choose)
    return tuple(lua.execute(SCENARIO))


def run_script(fight, choose, rows, patched=None):
    stock = replay(fight, choose, rows)
    assert stock[0] is False, 'stock tile must be closed with past dates: %r' % (stock,)
    if patched is None:
        patched = (g.lua_script('UI_FightMode.lua', fight), g.lua_script('UI_CoopChoose.lua', choose))
    result = replay(patched[0], patched[1], rows)
    open_, count, ids, built, entered, failed, tail = result
    served = sorted({r[0] for r in rows if r[1] in g_classes()})
    first_ids = [int(x.split(':')[0]) for x in ids.split(',')]
    assert open_ is True, result
    assert count == built and count == len(first_ids), result
    assert set(first_ids) <= set(served), (first_ids, served)
    dropped = set(served) - set(first_ids)
    assert all(any(r[0] == d for r in rows) for d in dropped)
    assert not any(r[1] not in g_classes() and r[0] in first_ids for r in rows), 'only served classes'
    begins = {r[0]: r[3] for r in rows}
    ranks = gate_ranks()
    scenes = cutscenes()
    order = [(1 if scenes.get('tower:%d' % i, 0) >= 3 else 2, ranks.get('tower:%d' % i, 0), begins[i]) for i in first_ids]
    assert order == sorted(order), 'story events first, then battle events; in each, unlock order (M.GATES), then oldest first'
    assert entered == 2 and failed == 0, result
    entered_ids, first_closed, stock_two, page_after = tail.split('|')
    assert entered_ids == '%d,%d' % (first_ids[2], first_ids[4]), (entered_ids, first_ids[:5])
    assert first_closed == 'true', 'the first tapped tower must be closed again after the second tap'
    assert stock_two == '2' and page_after == 'nil', tail
    total, names, chess, closed_again, tower_entered = replay_family(patched[0], patched[1], rows)
    assert total == count + 2 and names.count('warchess:') == 2, (total, count, names)
    assert chess == '2' and closed_again is True and tower_entered is True, (chess, closed_again, tower_entered)
    hub = replay_hub(patched[0], patched[1], rows)
    assert hub == (1, 2, True, True, True, True, True, True), hub
    gates = check_gates(patched[0], patched[1], rows)
    stories = check_stories(patched[0], patched[1], rows)
    return {'storyGates': gates, 'openingStories': stories,'stockTileOpen': stock[0], 'patchedTileOpen': open_, 'events': count, 'dropped': sorted(dropped),
            'firstEvents': ids.split(',')[:5], 'entered': entered_ids, 'stockChooserStillWorks': True,
            'secondFamilyEntered': chess, 'secondFamilyClosedAfterOtherTap': closed_again,
            'hubOpensAllRowsAndSubTables': True, 'startDatesKept': True}


def cutscenes():
    """M.CUTSCENES of event_list.lua: 'kind:key' -> story scenes."""
    import re
    text = Path(g.MODULE).read_text(encoding='utf8')
    block = text[text.index('M.CUTSCENES = {'):text.index('\n}', text.index('M.CUTSCENES = {'))]
    return {k: int(n) for k, n in re.findall(r"\['([a-z0-9]+:[a-z0-9]+)'\]\s*=\s*(\d+)", block)}


def gate_ranks():
    """M.GATES of event_list.lua: 'kind:key' -> chapter * 100 + stage."""
    import re
    text = Path(g.MODULE).read_text(encoding='utf8')
    return {k: int(c) * 100 + int(s) for k, c, s in
            re.findall(r"\['([a-z0-9]+:[a-z0-9]+)'\]\s*=\s*\{\s*(\d+)\s*,\s*(\d+)\s*\}", text)}


# Story gates: a save that cleared up to 5-12. In each section the locked tiles come after the open ones, are
# drawn grey with a padlock, a tap names the stage and enters nothing; an open tile with no opening story enters
# at once; one whose tap plays its opening story (tower 4, a fresh save) asks first (Cancel enters nothing, OK
# enters); EventList.Enter refuses a locked entry; a new clear draws the page again with the entry open.
GATE_SCENARIO = r'''
CLEARED = 512
LevelManager = { CheckLevelState = function(self, c, s, d) return (c * 100 + s <= CLEARED and d == 1) and 2 or 0 end }
MATERIALS = 0
function Material(path) MATERIALS = MATERIALS + 1; return { path = path } end
local ui = fightUi()
ui:CheckEventOpen()
ui.clicks.BtnMission()
local list = OPENED.data.gcgEventList
local firstLocked, lockedCount, sorted, lockedIn = nil, 0, true, {}
for i, e in ipairs(list) do
  local locked = EventList.Locked(e)
  if locked then lockedCount = lockedCount + 1; firstLocked = firstLocked or i; lockedIn[e.Section] = true
  elseif lockedIn[e.Section] then sorted = false end
end
local _, tabs = EventList.Layout(list)
local choose = chooseUi()
LISTENERS = {}
choose:OnOpen(OPENED.data)
local page = choose.gcgEventPage
-- the tab buttons: their listeners follow the tiles; the page opens on story events, a tap shows battle events
local firstTab = page.tab
LISTENERS[#list + 2]()
local tappedTab = page.tab
local before = #ENTERED
MESSAGES = 0
LISTENERS[firstLocked]()
local lockedMessage, lockedEntered = LAST_MESSAGE, #ENTERED - before
local direct = EventList.Enter(list[firstLocked])
local directEntered = #ENTERED - before
local dialogsBefore = #DIALOGS
CONFIRM = false
LISTENERS[1]()
local plainEntered, plainDialogs = #ENTERED - before, #DIALOGS - dialogsBefore
local storyIndex
for i, e in ipairs(list) do if e.Kind == 'tower' and e.Key == 4 then storyIndex = i end end
local mark = #ENTERED
LISTENERS[storyIndex]()
local cancelled = #ENTERED - mark
CONFIRM = true
LISTENERS[storyIndex]()
local confirmed = #ENTERED - mark
local dialog = DIALOGS[#DIALOGS]
local storyDialogs = #DIALOGS - dialogsBefore
-- clear everything: the page is drawn again and the first locked entry opens
CLEARED = 1612
choose:OnOpen(OPENED.data)
local redrawn = choose.gcgEventPage ~= page
local keptTab = choose.gcgEventPage.tab
local nowOpen = not EventList.Locked(list[firstLocked])
return #list, lockedCount, sorted, MATERIALS, lockedMessage, lockedEntered, directEntered, cancelled, confirmed,
  dialog, redrawn, nowOpen, list[firstLocked].Kind .. ':' .. tostring(list[firstLocked].Key), plainEntered,
  plainDialogs, storyDialogs, #tabs, tabs[1] and tabs[1].title or '',
  tostring(firstTab) .. ',' .. tostring(tappedTab) .. ',' .. tostring(keptTab),
  EventList.TabText(tabs[2]), (tabs[1] and tabs[1].count or 0) + (tabs[2] and tabs[2].count or 0)
'''


def replay_gates(fight, choose, rows):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(towers_lua(rows))
    lua.execute(fight.decode('utf8') if isinstance(fight, bytes) else fight)
    lua.execute(choose.decode('utf8') if isinstance(choose, bytes) else choose)
    return tuple(lua.execute(GATE_SCENARIO))


def check_gates(fight, choose, rows):
    (count, locked, sorted_, materials, message, locked_entered, direct_entered, cancelled, confirmed, dialog,
     redrawn, now_open, first_locked, plain_entered, plain_dialogs, story_dialogs, sections,
     first_title, tab_steps, battle_text, tab_total) = replay_gates(fight, choose, rows)
    ranks = gate_ranks()
    tower_ids = {r[0] for r in rows if r[1] in g_classes()}
    # every page entry has a gate, every gate is a real main-story stage (chapters 1-3: 6 stages, 4-16: 12)
    others = {'micro:1', 'coop:1', 'coop:2', 'coop:3', 'coop:4', 'coop:5', 'coop:7', 'coop:8', 'music:all',
              'anniversary:all', 'mix:1', 'mix:2', 'buff:2', 'buff:3', 'buff:4', 'buff:6', 'linkage:1',
              'anniversary2:all', 'warchess:1', 'warchess:2', 'girltest:1'}
    listed = {'tower:%d' % i for i in tower_ids if i != 201} | others  # 201 repeats 1 and is left out
    assert set(ranks) == listed, ('gates without an entry', set(ranks) - listed, 'entries without a gate', listed - set(ranks))
    for key, rank in ranks.items():
        chapter, stage = divmod(rank, 100)
        assert 1 <= chapter <= 16 and 1 <= stage <= (6 if chapter <= 3 else 12), (key, chapter, stage)
    want_locked = sum(1 for i in tower_ids if ranks.get('tower:%d' % i, 0) > 512)
    assert locked == want_locked and locked > 0, (locked, want_locked)
    assert sorted_ is True, 'in each section every open entry comes before the locked ones'
    assert sections == 2 and first_title == 'Story events', (sections, first_title)
    # tabs: story first, a tap on the battle tab shows it, a redraw keeps it; every entry is in one tab
    assert tab_steps == '1,2,2', tab_steps
    assert battle_text.startswith('Battle events') and tab_total == count, (battle_text, tab_total, count)
    assert materials == locked, ('one grey material per locked tile', materials, locked)
    gate = ranks[first_locked]
    assert message == 'Unlocked after clearing Chapter %d stage %d' % (gate // 100, gate % 100), message
    assert locked_entered == 0 and direct_entered == 0, 'a locked event must not open'
    assert plain_entered == 1 and plain_dialogs == 0, ('no question before an event with no opening story',
                                                      plain_entered, plain_dialogs)
    assert story_dialogs == 2 and cancelled == 0 and confirmed == 1, (story_dialogs, cancelled, confirmed)
    assert dialog.startswith('Start "') and 'opening story' in dialog, dialog
    assert redrawn is True and now_open is True, (redrawn, now_open)
    return {'entries': count, 'lockedAt5_12': locked, 'firstLocked': first_locked, 'lockText': message,
            'sections': sections, 'tabs': tab_steps, 'plainTapEntersAtOnce': True, 'askOnlyBeforeOpeningStory': True,
            'cancelEntersNothing': True, 'redrawAfterClear': True}


# Opening stories: every family's check (EventList.StoryNext) against the stock entry code's condition, on a
# fresh save (the tap plays the opening at once) and after the opening (the tap opens the event's screen).
# Mocks give each family two rows; the Cafe Heist and its rerun share name and start, not the tile art.
STORY_SCENARIO = r'''
TASKS = {}
me = { GetTaskValue = function(_, g, t) return TASKS[g .. ':' .. t] or 0 end }
local function past(id) return 1560000000 + id * 86400 end
local function row(id, extra)
  local tb = { Id = id, BeginTime = past(id), EndTime = past(id) + 86400, ClearTime = past(id) + 2 * 86400,
    Icon = 'Poster/icon' .. id .. '.png' }
  for k, v in pairs(extra or {}) do tb[k] = v end
  return tb
end
MicroClimbTower = { tbClimbTowerConfig = { [1] = row(1, { InFightMode = 1 }) },
  GetLogic = function(self, id) return id == 1 and MICRO_LOGIC or nil end }
MICRO_LOGIC = { CheckPlayedStory = function() return me:GetTaskValue(59, 403) == 1 end }
CoopClientLogic = { tbConfig = {
  [1] = row(1, { Name = 'UI_Activities.Coin', BeginTime = 1563000000 }),
  [2] = row(2, { Name = 'UI_Activities.Coin', BeginTime = 1563000000 }),
  [3] = row(3, { Name = 'UI_Activities.Coin' }) } }
CoopClientEvent = { TaskGroup = 68, nTask_PassLevel = 10, tbAllLevelConfig = {
  [1] = { [1] = { LevelType = 2 } }, [2] = { [1] = { LevelType = 2 } }, [3] = { [1] = { LevelType = 0 } } } }
MixOnlineLogic = { tbActivityConfig = { [1] = row(1), [2] = row(2) },
  IsNodePass = function(self, n) return math.floor(me:GetTaskValue(68, 1002) / 2 ^ n) % 2 == 1 end }
WarChessTower = { tbTotalConfig = { [1] = row(1), [2] = row(2) },
  tbTowerLevelConfig = { [1] = { { LevelId = 1, LevelType = 0 }, { LevelId = 4, LevelType = 2 } },
    [2] = { { LevelId = 4, LevelType = 2 } } },
  CheckLevelUnLock = function() return true end,
  CheckLevelPass = function(self, id) return me:GetTaskValue(97, 110 + id) > 0 end }
for _, key in ipairs({ 'micro', 'coop', 'mix', 'warchess' }) do EventList.SERVED[key] = true end
local function stories()
  local out = {}
  for _, e in ipairs(EventList.Entries()) do
    if EventList.StoryNext(e) then out[#out + 1] = e.Kind .. ':' .. tostring(e.Key) end
  end
  table.sort(out)
  return table.concat(out, ',')
end
local fresh = stories()
TASKS = { ['59:403'] = 1, ['68:11'] = 1, ['68:1002'] = 2, ['97:114'] = 1, ['34:1034'] = 2, ['34:3034'] = 2,
  ['64:60101'] = 1 }
local seen = stories()
-- tower 4 in the middle of a run (state 2): the stock code opens its board, no story
TASKS = { ['34:1006'] = 2 }
local midRun = stories()
local names, coops = {}, 0
for _, e in ipairs(EventList.Entries()) do
  names[e.Kind .. ':' .. tostring(e.Key)] = e.Name .. '|' .. EventList.SceneText(e) .. '|' .. e.Section
  if e.Kind == 'coop' then coops = coops + 1 end
end
-- a check that fails asks, as a story would
MICRO_LOGIC.CheckPlayedStory = function() error('boom') end
local micro
for _, e in ipairs(EventList.Entries()) do if e.Kind == 'micro' then micro = e end end
local failedAsks = EventList.StoryNext(micro)
local failLogged = false
for _, line in ipairs(LOGS) do if line:find('story check failed') then failLogged = true end end
return fresh, seen, midRun, coops, names['coop:2'], names['tower:102'], names['tower:1'], names['micro:1'],
  names['warchess:1'], failedAsks, failLogged
'''


def check_stories(fight, choose, rows):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(towers_lua(rows))
    lua.execute(fight.decode('utf8') if isinstance(fight, bytes) else fight)
    lua.execute(choose.decode('utf8') if isinstance(choose, bytes) else choose)
    (fresh, seen, mid_run, coops, coop2, tactical, tower1, micro, chess, failed_asks,
     fail_logged) = tuple(lua.execute(STORY_SCENARIO))
    tower_ids = {r[0]: r[1] for r in rows}
    want = {'micro:1', 'coop:1', 'coop:2', 'mix:1', 'mix:2', 'warchess:1', 'warchess:2'}
    want |= {'tower:%d' % i for i, cls in tower_ids.items() if cls in ('Animalize', 'EighthTower', 'SixteenthTower')}
    assert set(fresh.split(',')) == want, ('fresh save', fresh, sorted(want))
    assert seen == '', ('after the openings', seen)
    assert 'tower:4' not in mid_run.split(','), mid_run
    assert coops == 3 and coop2.startswith('The Cafe Heist (Rerun)|1 story scene|2'), (coops, coop2)
    assert tactical == 'Tactical Deduction 1||2', tactical
    assert tower1.endswith('|12 story scenes|1'), tower1
    assert micro == 'The Nomads|1 story scene|2' and chess.startswith('Supreme Cafe Battle'), (micro, chess)
    assert failed_asks is True and fail_logged is True, (failed_asks, fail_logged)
    return {'openingStoryOnFreshSave': sorted(want), 'noneAfterTheOpenings': True, 'cafeHeistRerunListed': True,
            'names': [coop2.split('|')[0], tactical.split('|')[0], micro.split('|')[0]], 'failedCheckAsks': True}


def g_classes():
    import re
    text = Path(g.MODULE).read_text(encoding='utf8')
    block = text[text.index('M.TOWER_CLASSES = {'):text.index('}', text.index('M.TOWER_CLASSES = {'))]
    return set(re.findall(r'(\w+) = true', block))


FAIL_HARNESS = r'''
MODULE_SERVER = false
-- Every other global is a mock that can be called, indexed, counted and compared, so the four logic scripts
-- and LuaCall.lua load as they are. The tables under test and LuaCall stay real (nil until defined).
local REAL = { MusicActivityLogic = true, BuffTowerLogic = true, GridActLogic = true,
  AnniversaryMainLogic = true, LuaCall = true, MODULE_SERVER = true }
local M = {}
local function any() return setmetatable({}, M) end
M.__index = function(_, k) if type(k) == 'number' then return nil end return any() end
M.__call = function() return any() end
M.__len = function() return 0 end
M.__pairs = function() return next, {}, nil end
M.__lt = function() return false end
M.__le = function() return false end
M.__concat = function() return '' end
M.__tostring = function() return 'mock' end
for _, op in ipairs({'__add', '__sub', '__mul', '__div', '__mod', '__idiv', '__unm', '__pow'}) do
  M[op] = function() return 0 end
end
setmetatable(_G, { __index = function(_, k) if REAL[k] then return nil end return any() end })
-- MusicActivityLogic:LoadRelayConf runs load(Game.LuaUtils.LoadText(...)): the text is a mock here.
local real_load = load
load = function(chunk, ...)
  if getmetatable(chunk) == M then return function() return any() end end
  return real_load(chunk, ...)
end
'''

FAIL_SCENARIO = r'''
local out = {}
for _, cmd in ipairs({'MusicTower_FailTower', 'BuffTower_FailTower', 'Anniversary_Discovery_FailTower',
                      'Anniversary_FailTower'}) do
  local id = LuaCall[cmd]
  local ok, err = pcall(LuaCall.tbCMD[id], id, {})
  out[#out + 1] = cmd .. '=' .. (ok and 'ok' or tostring(err))
end
return table.concat(out, '\n')
'''


def replay_fail(logic, luacall):
    """logic: {script name: source}; runs the client branch of the four LuaCall Fail handlers."""
    lua = LuaRuntime()
    lua.execute(FAIL_HARNESS)
    for name in sorted(g.FAIL_TOWER):
        source = logic[name]
        lua.execute(source.decode('utf8') if isinstance(source, bytes) else source)
    lua.execute(luacall.decode('utf8') if isinstance(luacall, bytes) else luacall)
    return dict(line.split('=', 1) for line in lua.execute(FAIL_SCENARIO).split('\n'))


def run_fail(stock, patched, stock_luacall, patched_luacall=None):
    """A lost fight's answer raises on the release scripts and runs on the patched ones."""
    before = replay_fail(stock, stock_luacall)
    assert all('OnFailTower' in err for err in before.values()), before
    after = replay_fail(patched, patched_luacall or stock_luacall)
    assert all(result == 'ok' for result in after.values()), after
    return {'stockLostFightErrors': len(before), 'patchedLostFightHandled': sorted(after)}


SHOP_SCRIPTS = ('Lib.lua', 'ShopTabLogicC.lua', 'GoodsLogicC.lua')
SHOP_TABLES = {
    'Shop/ShopTabList.txt': 'shop/shoptablist.txt',
    'Shop/GoodsList.txt': 'shop/goodslist.txt',
    'tower': 'activities/smalltower/tower.txt',
    'coop': 'activities/coopclient/coopclientactivities.txt',
    'anniversary': 'activities/anniversaryactivity/anniversarytowertotal.txt',
    'anniversary2': 'activities/2ndanniversary/2ndanniversarytowertotal.txt',
    'linkage': 'activities/linkageactivity/linkagetower.txt',
    'warchess': 'activities/warchesstower/warchesstower.txt',
    'mix': 'activities/mixonline/mixonlineactivities.txt',
    'music': 'activities/musicactivity/musictowertotal.txt',
}

SHOP_HARNESS = r'''
-- Unknown globals are mocks (as in FAIL_HARNESS); the shop scripts, lib functions and families stay real.
local REAL = { EventList = true, ShopTabLogicC = true, GoodsLogicC = true, ActivitiesConfig = true,
  ActivitiesLogic = true, MicroClimbTower = true, CoopClientLogic = true, MusicActivityLogic = true,
  AnniversaryMainLogic = true, MixOnlineLogic = true, BuffTowerLogic = true, LinkageActivityLogic = true,
  SecondAnniversaryTower = true, WarChessTower = true, GridActLogic = true, PuzzleLogic = true,
  AnniversaryGuess = true, ConcertExchange = true, MusicMission = true, MonthMission = true, me = true,
  GetIsLogin = true, TABLES = true }
local M = {}
local function any() return setmetatable({}, M) end
M.__index = function(_, k) if type(k) == 'number' then return nil end return any() end
M.__call = function() return any() end
M.__len = function() return 0 end
M.__pairs = function() return next, {}, nil end
M.__concat = function() return '' end
setmetatable(_G, { __index = function(_, k) if REAL[k] then return nil end return any() end })
NOW = 1795000000   -- 2026-11-18, after every event and shop date of the release
function GetTime() return NOW end
Game = { LuaUtils = { LoadText = function(path) return TABLES[path] end }, Logger = { Error = function() end } }
setmetatable(Game, { __index = function() return any() end })
ActivitiesConfig = { tbSmallTowerConfig = {} }
'''

SHOP_SCENARIO = r'''
local function family(key) for _, f in ipairs(EventList.FAMILIES) do if f.key == key then return f end end end
local function row(id) return { Id = id, BeginTime = NOW - 900 * 86400, EndTime = NOW - 800 * 86400,
  ClearTime = NOW - 797 * 86400 } end
CoopClientLogic = { tbConfig = { [2] = row(2), [3] = row(3) } }
AnniversaryMainLogic = { tbTowerTotalConfig = { [1] = row(1), [2] = row(2) } }
MusicActivityLogic = { tbMusicTowerTotalConfig = { [1] = row(1), [2] = row(2) } }
SecondAnniversaryTower = { tbTotalConfig = { [1] = row(1), [2] = row(2) } }
-- Open as every reader sees it: the strings (CheckShopOpen, CheckShopOpenFlag) and the os.time tables
-- (UI_ShopNew:CheckOpen, UI_2ndAnniversaryShop:CheckOpen).
local function open(id)
  local tab = ShopTabLogicC.tbShopTabConfig[id]
  return ShopTabLogicC:CheckShopOpen(id) and ShopTabLogicC:CheckShopOpenFlag(id) == 0
    and os.time(tab.Begin) <= NOW and os.time(tab.End) >= NOW
end
local function line(list) local out = {} for i, v in ipairs(list) do out[i] = tostring(v) end return table.concat(out, ',') end
local goods = function(id) return GoodsLogicC:CheckGoodInTime(GoodsLogicC:GetGoodsCfg(id)) == true end
local out = {}
out[#out + 1] = 'before=' .. line({ open(30001), open(30006), open(30012), open(30013), open(30020), open(30042),
  goods(32017) })
EventList.Activate({ Family = family('tower'), Key = 1 })
out[#out + 1] = 'tower1=' .. line({ open(30001), open(30006), open(30002), ShopTabLogicC:GetShopId(30001),
  ShopTabLogicC:GetShopId(30002) })
EventList.Activate({ Family = family('coop'), Key = 2 })
out[#out + 1] = 'coop2=' .. line({ open(30012), open(30015), open(30001) })
EventList.Activate({ Family = family('anniversary'), Key = 'all' })
out[#out + 1] = 'anniversary=' .. line({ open(30020), open(30021), goods(32017), goods(32118), open(30012) })
EventList.Activate({ Family = family('music'), Key = 'all' })
out[#out + 1] = 'music=' .. line({ open(30013), open(30014), open(30020), goods(32017) })
EventList.Activate({ Family = family('anniversary2'), Key = 'all' })
out[#out + 1] = 'anniversary2=' .. line({ open(30040), open(30041), open(30042) })
EventList.Restore()
out[#out + 1] = 'restored=' .. line({ open(30040), open(30042), open(30001), open(30012), goods(32017) })
local shops = {}
for key, rows in pairs(EventList.SHOPS) do
  for id, list in pairs(rows) do shops[#shops + 1] = key .. ':' .. id .. ':' .. table.concat(list, '/') end
end
table.sort(shops)
out[#out + 1] = 'shops=' .. table.concat(shops, ' ')
return table.concat(out, '\n')
'''


def table_text(setting, path):
    """A settinggen table (path under assets/_game/settinggen/) from the bytes of a release setting.u."""
    import asset_tools as w
    _, _, _, plain = w.unity.decode(setting)
    env = w.unity.UnityPy.load(plain)
    obj = env.container['assets/_game/settinggen/' + path].deref()
    return obj.read_typetree()['m_Script']


def shop_ids_from_tables(texts):
    """{family: {row id: [shop ids]}} as the top tables give them (armed survey: third value of Param)."""
    import re
    out = {}
    for key in ('tower', 'coop', 'anniversary', 'anniversary2', 'linkage', 'warchess', 'mix', 'music'):
        lines = texts[key].replace('\r\n', '\n').split('\n')
        header = lines[2].split('\t')
        rows = {}
        for line in lines[3:]:
            cells = dict(zip(header, line.split('\t')))
            if not cells.get('Id', '').strip().isdigit():
                continue
            value = cells.get('ShopId', '') if key != 'coop' else (re.findall(r'\d+', cells.get('Param', '')) + [''] * 3)[2]
            if value.strip():
                rows[int(cells['Id'])] = [int(value)]
        out[key] = rows
    return out


def goods_costs(text):
    """{shop id: [(goods id, money, [prices])]} from GoodsList.txt (Price1 and Price2 'money|price' or tiers)."""
    import re
    lines = text.replace('\r\n', '\n').split('\n')
    header = lines[2].split('\t')
    out = {}
    for line in lines[3:]:
        cells = dict(zip(header, line.split('\t')))
        if not cells.get('GoodsId', '').strip().isdigit():
            continue
        for column in ('Price1', 'Price2'):
            match = re.match(r'\s*(\d+)\|(.*)', cells.get(column, ''))
            if match:
                out.setdefault(int(cells['ShopId']), []).append(
                    (int(cells['GoodsId']), int(match.group(1)), [int(x) for x in re.findall(r'\d+', match.group(2))]))
    return out


def run_shops(module_source, scripts, texts, rows):
    """The shop of a tapped event opens with it, as the real ShopTabLogicC and GoodsLogicC read the release tables.

    module_source: event_list.lua (or the patched UI_FightMode.lua that carries it); scripts: SHOP_SCRIPTS sources;
    texts: SHOP_TABLES texts; rows: tower_rows(Tower.txt).
    """
    lua = LuaRuntime()
    lua.execute(SHOP_HARNESS)
    tables = lua.eval('{}')
    for client_path in ('Shop/ShopTabList.txt', 'Shop/GoodsList.txt'):
        tables[client_path] = texts[client_path]
    lua.globals().TABLES = tables
    for name in SHOP_SCRIPTS:
        source = scripts[name]
        lua.execute(source.decode('utf8') if isinstance(source, bytes) else source)
    lua.execute(towers_lua(rows))
    text = module_source.decode('utf8') if isinstance(module_source, bytes) else module_source
    lua.execute(text[text.index('-- Event list page (release recipe'):])
    result = dict(line.split('=', 1) for line in lua.execute(SHOP_SCENARIO).split('\n'))
    assert result['before'] == 'false,false,false,false,false,false,false', result
    # GetShopId keeps an open shop and sends a closed event shop to the last open one (stock redirect).
    assert result['tower1'] == 'true,true,false,30001,30006', result
    assert result['coop2'] == 'true,false,false', result
    assert result['anniversary'] == 'true,true,true,true,false', result
    assert result['music'] == 'true,true,false,false', result
    assert result['anniversary2'] == 'true,true,true', result
    assert result['restored'] == 'false,false,false,false,false', result
    # M.SHOPS is the tables' ShopId of every served row, plus 30006 (row 201) and 30042.
    shops = {}
    for item in result['shops'].split(' '):
        key, row, ids = item.split(':')
        shops.setdefault(key, {})[int(row)] = [int(x) for x in ids.split('/')]
    expected = shop_ids_from_tables(texts)
    expected['tower'].pop(201)
    expected['tower'][1].append(30006)
    for row in expected['anniversary2'].values():
        row.append(30042)
    assert shops == expected, (shops, expected)
    # Every goods of those shops costs tokens: no diamonds (3, 12, 18), gold (2, 17) or price 0; the Concert shops
    # each hold a goods for diamonds.
    costs = goods_costs(texts['Shop/GoodsList.txt'])
    opened = sorted({shop for rows_ in shops.values() for ids in rows_.values() for shop in ids})
    for shop in opened:
        assert costs.get(shop), shop
        for goods_id, money_id, prices in costs[shop]:
            if goods_id in (31301, 31401):
                assert money_id == 3 and prices == [10], (shop, goods_id, money_id, prices)
                continue
            assert money_id not in (2, 3, 12, 17, 18) and prices and min(prices) > 0, (shop, goods_id, money_id, prices)
    assert 30013 in opened and 30014 in opened, opened
    return {'eventShopsOpenWithTheirEvent': len(opened), 'concertShopsOpen': True, 'shopDatesRestored': True}


PAGE_SCRIPTS = ('Lib.lua', 'NormalActivityConfig.lua')
PAGE_TABLES = {
    'NormalActivity/ActivityList.txt': 'normalactivity/activitylist.txt',
    'tower': 'activities/smalltower/tower.txt',
    'coop': 'activities/coopclient/coopclientactivities.txt',
    'micro': 'activities/microtower/microtower.txt',
    'warchess': 'activities/warchesstower/warchesstower.txt',
}

# The event page of a tapped event opens with it (the Mission / Special Service button), as the real
# NormalActivityConfig reads the release's ActivityList.txt; the next tap closes it again. ROWS holds every row
# of the families with a page column, PAGES what EventList.PagesOf gives for each.
PAGE_SCENARIO = r'''
local function family(key) for _, f in ipairs(EventList.FAMILIES) do if f.key == key then return f end end end
-- An account made a year ago that has no task values (TimeMode 1 pages count days from registerTime).
me = { registerTime = NOW - 365 * 86400, GetTaskValue = function() return 0 end, SetTaskValue = function() end }
local function opening(id) return NormalActivityConfig:CheckActivityOpening(id) == true end
local function row(id, extra)
  -- Own start per row: the page leaves out a row that repeats another's class, name and start.
  local r = { Id = id, BeginTime = NOW - 900 * 86400 + id * 3600, EndTime = NOW - 800 * 86400, ClearTime = NOW - 797 * 86400 }
  for k, v in pairs(extra or {}) do r[k] = v end
  return r
end
MicroClimbTower = { tbClimbTowerConfig = { [1] = row(1, { InFightMode = 1, ActivityId = PAGE_COLUMNS.micro[1] }) } }
CoopClientLogic = { tbConfig = {} }
for id, page in pairs(PAGE_COLUMNS.coop) do CoopClientLogic.tbConfig[id] = row(id, { param = { page, 0, 0 } }) end
WarChessTower = { tbTotalConfig = {} }
for id, page in pairs(PAGE_COLUMNS.warchess) do WarChessTower.tbTotalConfig[id] = row(id, { ActId = page }) end
for id, page in pairs(PAGE_COLUMNS.tower) do
  local tb = ActivitiesConfig.tbSmallTowerConfig[id]
  if tb then tb.NormalActivityId = page end
end
MixOnlineLogic = { tbActivityConfig = { [1] = row(1), [2] = row(2) } }
MusicActivityLogic = { tbMusicTowerTotalConfig = { [1] = row(1), [2] = row(2) } }
AnniversaryMainLogic = { tbTowerTotalConfig = { [1] = row(1), [2] = row(2) } }
SecondAnniversaryTower = { tbTotalConfig = { [1] = row(1), [2] = row(2) } }
LinkageActivityLogic = { tbTowerConfig = { [1] = row(1) } }
local out, pages = {}, {}
local list = NormalActivityConfig.tbActivityListConfig
local before = {}
for id in pairs(list) do before[id] = opening(id) end
for _, entry in ipairs(EventList.Entries()) do
  local rows = entry.Family.rows()
  local opened = {}
  for key, tb in pairs(rows) do
    if (entry.Key == 'all') or key == entry.Key then
      for _, id in ipairs(EventList.PagesOf(entry.Family, tb, key)) do opened[id] = true end
    end
  end
  EventList.Activate(entry)
  local ids = {}
  for id in pairs(opened) do ids[#ids + 1] = id end
  table.sort(ids)
  local shown, others = {}, 0
  for _, id in ipairs(ids) do shown[#shown + 1] = id .. (opening(id) and '+' or '-') end
  for id in pairs(list) do if not opened[id] and opening(id) ~= before[id] then others = others + 1 end end
  out[#out + 1] = entry.Kind .. ':' .. tostring(entry.Key) .. '=' .. table.concat(shown, '/') .. '/others' .. others
end
local endBefore = list[61].nEndTime
EventList.Activate({ Family = family('micro'), Key = 1 })
local moved = list[61].nEndTime > NOW and list[61].nShowBeginTime < NOW
EventList.Restore()
local restored = 0
for id in pairs(list) do if opening(id) ~= before[id] then restored = restored + 1 end end
out[#out + 1] = 'restore=' .. tostring(moved) .. ',' .. restored .. ',' .. tostring(list[61].nEndTime == endBefore)
return table.concat(out, '\n')
'''


def page_columns(texts):
    """{family: {row id: page id}} from the tables' own columns (armed survey: first value of Param)."""
    import re
    out = {}
    for key, column in (('tower', 'NormalActivityId'), ('coop', 'Param'), ('micro', 'ActivityId'),
                        ('warchess', 'NormalActivityId')):
        lines = texts[key].replace('\r\n', '\n').split('\n')
        header = lines[2].split('\t')
        rows = {}
        for line in lines[3:]:
            cells = dict(zip(header, line.split('\t')))
            if not cells.get('Id', '').strip().isdigit():
                continue
            numbers = re.findall(r'\d+', cells.get(column, ''))
            if numbers:
                rows[int(cells['Id'])] = int(numbers[0])
        out[key] = rows
    return out


def server_open_pages():
    """OPEN_EVENT_PAGES of the server (the pages whose missions it counts at any date), when the server is here."""
    import re
    path = Path(__file__).resolve().parents[2] / 'server/src/game-data/activity-achievement-data.ts'
    if not path.exists():
        return None
    text = path.read_text(encoding='utf8')
    start = text.index('export const OPEN_EVENT_PAGES')
    body = text[text.index('new Set([', start):text.index(']);', start)]
    body = re.sub(r'//[^\n]*', '', body)
    return {int(x) for x in re.findall(r'\d+', body)}


def run_pages(module_source, scripts, texts, rows):
    """The event page (ActivityList.txt row) of each event on the page opens with it and only with it."""
    lua = LuaRuntime()
    lua.execute(SHOP_HARNESS.replace('GetIsLogin = true,', 'GetIsLogin = true, NormalActivityConfig = true, '
                                     'PAGE_COLUMNS = true,'))
    tables = lua.eval('{}')
    tables['NormalActivity/ActivityList.txt'] = texts['NormalActivity/ActivityList.txt']
    lua.globals().TABLES = tables
    columns = page_columns(texts)
    lua.execute('PAGE_COLUMNS = { tower = {}, coop = {}, micro = {}, warchess = {} }')
    for key, rows_ in columns.items():
        for row_id, page in rows_.items():
            lua.execute('PAGE_COLUMNS.%s[%d] = %d' % (key, row_id, page))
    for name in PAGE_SCRIPTS:
        source = scripts[name]
        source = source.decode('utf8') if isinstance(source, bytes) else source
        if name == 'NormalActivityConfig.lua':
            # Init loads some twenty tables that this test does not hold; the page list loads first.
            source = source.replace('\nNormalActivityConfig:Init();', '\npcall(NormalActivityConfig.Init, NormalActivityConfig);')
        lua.execute(source)
    assert len(lua.eval('NormalActivityConfig.tbActivityListConfig')) > 200
    lua.execute(towers_lua(rows))
    text = module_source.decode('utf8') if isinstance(module_source, bytes) else module_source
    lua.execute(text[text.index('-- Event list page (release recipe'):])
    lua.execute("EventList.SERVED.girltest = nil")
    lines = lua.execute(PAGE_SCENARIO).split('\n')
    result = dict(line.split('=', 1) for line in lines)
    restore = result.pop('restore')
    assert restore == 'true,0,true', restore
    listed = set(g_ids for g_ids in (int(x[:-1]) for v in result.values() for x in v.split('/')[:-1] if x))
    missing = {page for value in result.values() for page in
               (int(x[:-1]) for x in value.split('/')[:-1] if x.endswith('-'))}
    known = {int(x) for x in lua.eval('(function() local t = {} for id in pairs(NormalActivityConfig.tbActivityListConfig) '
                                      'do t[#t + 1] = id end return table.concat(t, ",") end)()').split(',')}
    # A page that does not open is one ActivityList.txt lacks (armed survey 2 names page 104).
    assert all(page not in known for page in missing), (missing, result)
    for entry, value in result.items():
        assert value.endswith('/others0'), ('only its own pages open', entry, value)
    want = {'micro:1': [columns['micro'][1]], 'coop:1': [columns['coop'][1]], 'mix:1': [160], 'mix:2': [175],
            'music:all': [109], 'anniversary:all': [144], 'anniversary2:all': [241, 251], 'linkage:1': [270],
            'warchess:1': [columns['warchess'][1]], 'tower:1': [columns['tower'][1]], 'tower:303': [columns['tower'][303]]}
    for entry, pages in want.items():
        assert result[entry].startswith('/'.join('%d+' % p for p in pages)), (entry, result[entry])
    server = server_open_pages()
    if server is not None:
        # The weekly online events open their own page (online_events.lua OpenPage), not the event list.
        import patch_online_events
        server = server - set(patch_online_events.ONLINE_PAGES)
        assert server == listed - missing, ('server OPEN_EVENT_PAGES must equal the client pages',
                                            sorted(server - listed), sorted((listed - missing) - server))
    return {'eventPagesOpenWithTheirEvent': len(listed - missing), 'pagesMissingFromActivityList': sorted(missing),
            'serverCountsTheSamePages': server is not None, 'pagesRestored': True}


def scripts_from_bundle(bundle, names=None):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    out = {}
    for name in names or g.LUA_NAMES:
        obj = next(o for o in objects if o.get('name') == name)
        out[name] = raw[obj['script_start']:obj['script_start'] + obj['script_length']]
    return out


def tower_text(setting):
    """Tower.txt from the bytes of a release setting.u."""
    import asset_tools as w
    _, _, _, plain = w.unity.decode(setting)
    env = w.unity.UnityPy.load(plain)
    obj = env.container['assets/_game/settinggen/activities/smalltower/tower.txt'].deref()
    return obj.read_typetree()['m_Script']


def run_bundle(built, stock_bundle, rows, setting=None):
    """rows: tower_rows(tower_text(setting.u bytes)); setting: the setting.u bytes for the shop test."""
    names = g.LUA_NAMES | {'LuaCall.lua'} | set(SHOP_SCRIPTS) | set(PAGE_SCRIPTS)
    stock = scripts_from_bundle(stock_bundle, names)
    patched = scripts_from_bundle(built, names)
    for name in g.LUA_NAMES:
        assert (b'RikiGates' if name == 'UI_RikiStory.lua' else b'EventList') in patched[name], name
    result = run_script(stock['UI_FightMode.lua'], stock['UI_CoopChoose.lua'], rows,
                        (patched['UI_FightMode.lua'], patched['UI_CoopChoose.lua']))
    result.update(run_fail(stock, patched, stock['LuaCall.lua'], patched['LuaCall.lua']))
    import test_riki_gates
    test_riki_gates.check_stock(stock['UI_RikiStory.lua'])
    result['collectionGates'] = test_riki_gates.run_bundle(built)
    if setting is not None:
        texts = {key: table_text(setting, path) for key, path in SHOP_TABLES.items()}
        result.update(run_shops(patched['UI_FightMode.lua'], patched, texts, rows))
        page_texts = {key: table_text(setting, path) for key, path in PAGE_TABLES.items()}
        result.update(run_pages(patched['UI_FightMode.lua'], patched, page_texts, rows))
        import test_event_completion
        result['completion'] = test_event_completion.run_bundle(built, setting, patched['UI_FightMode.lua'])
    return result


def check_second_run(scripts):
    """A second run on a patched script is refused (it would append the hooks and the module again)."""
    for name in sorted(g.UI_NAMES):
        once = g.lua_script(name, scripts[name])
        try:
            g.lua_script(name, once)
        except AssertionError as error:
            assert 'already patched' in str(error), (name, error)
        else:
            raise AssertionError(name + ': a second run was accepted')
    return {'secondRunRefused': sorted(g.UI_NAMES)}


def main(argv):
    source = Path(argv[1])
    setting = None
    if source.suffix == '.apk':
        with zipfile.ZipFile(source) as z:
            bundle = z.read('assets/lua.u')
            setting = z.read('assets/setting.u')
            rows = tower_rows(tower_text(setting))
    else:
        bundle = source.read_bytes()
        rows = tower_rows(Path(argv[2]).read_text(encoding='utf8'))
    scripts = scripts_from_bundle(bundle, g.LUA_NAMES | {'LuaCall.lua'} | set(SHOP_SCRIPTS) | set(PAGE_SCRIPTS))
    print(run_script(scripts['UI_FightMode.lua'], scripts['UI_CoopChoose.lua'], rows))
    print(check_second_run(scripts))
    patched = {name: g.lua_script(name, scripts[name]) for name in g.FAIL_TOWER}
    print(run_fail(scripts, patched, scripts['LuaCall.lua']))
    import test_riki_gates
    print(test_riki_gates.run_script(scripts['UI_RikiStory.lua']))
    if setting is not None:
        texts = {key: table_text(setting, path) for key, path in SHOP_TABLES.items()}
        print(run_shops(g.MODULE.read_text(encoding='utf8'), scripts, texts, rows))
        page_texts = {key: table_text(setting, path) for key, path in PAGE_TABLES.items()}
        print(run_pages(g.MODULE.read_text(encoding='utf8'), scripts, page_texts, rows))


if __name__ == '__main__':
    main(sys.argv)
