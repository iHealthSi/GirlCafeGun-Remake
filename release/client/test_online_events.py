"""Mock test of patch_online_events on the released OnlineActivities.lua, UI_CoopEventInfo.lua, UI_CoopEventInfoSP2.lua.

Lua (lupa, stub globals):
- rotation: the stock script keeps all 12 rows closed (2022 dates); patched, one co-op row is open each week in the
  order of ROTATION, Monday 04:00 UTC+8 to Monday 04:00, at any hour; the PvP rows stay closed.
- tile tap (EnterPvpActivity): stock opens nothing for a 3P9C event; patched it opens UI_CoopEventInfo; a rescue
  week opens UI_CoopEventInfoSP2 as before.
- event screens: Create Team calls OnlineEvents.Solo -> CoopSolo.Start with the event screen as the way back;
  Quick Match and the Public toggle are hidden; the 3P9C story call carries bOnline = 1.
- CoopSolo (coop_solo.lua, from patch_coop_solo): with a way back, the server's yes pushes UI_FightMode and the
  event screen instead of the co-op list.
- the server's rotation (server/src/game-data/online-events-data.ts) holds the same ROTATION and FIRST_WEEK.

Command: python test_online_events.py <release APK>
"""
from pathlib import Path
import re
import sys
import zipfile

from lupa.lua53 import LuaRuntime

import patch_online_events as g

SERVER_DATA = Path(__file__).resolve().parents[2] / 'server' / 'src' / 'game-data' / 'online-events-data.ts'

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __call = function() return stub end,
  __concat = function() return '' end,
})
setmetatable(_G, { __index = function() return stub end })
log = { opened = {}, sent = {}, solo = {}, pushed = {} }
NOW = 0
GetTime = function() return NOW end
MODULE_CLIENT = true
Game = { Utils = { DateTime = function() return os.date('!%H%M', NOW + 8 * 3600) end } }
UI = {
  Register = function() local t = {}; UI.class = t; return t end,
  IsOpen = function() return true end,
  CloseAndOpen = function(name, ...) log.opened[#log.opened + 1] = { name = name, args = { ... } } end,
  Open = function(name, ...) log.opened[#log.opened + 1] = { name = name, args = { ... } } end,
  SetPrefabLuaNameMap = function() end, Close = function() end, CloseAll = function() end,
  ClearStack = function() end,
  PushStack = function(name, arg) log.pushed[#log.pushed + 1] = { name, arg } end,
}
SystemUnlock = { GetUnlock = function() return true, '' end }
RegisterLoginEvents = function() end
ServerEvent = stub
LuaCall = { tbCMD = {}, ApplyCompleteCoopEvent = 260,
  CallServer = function(_, cmd, tb) log.sent[#log.sent + 1] = { cmd = cmd, tb = tb } end }
CheckUpdater = { CheckEntryOnlineLevel = function() return true end }
CoopSolo = { Start = function(view, id, diff, back) log.solo[#log.solo + 1] = { id = id, diff = diff, back = back } end }
function Obj() local o = { active = true }
  o.gameObject = { SetActive = function(_, v) o.active = v end }
  o.SetActive = function(_, v) o.active = v end
  return o end
'''

# 12 rows as OnlineActivities.txt has them (Type), all with their 2019-2022 dates and HHMM windows.
ROWS = r'''
local types = { 1, 2, 1, 1, 3, 3, 2, 3, 4, 3, 4, 3 }
OnlineActivities.tbConfig = {}
for id, t in ipairs(types) do
  OnlineActivities.tbConfig[id] = { Id = id, Type = t, BeginTime = 1546300800 + id * 86400,
    EndTime = 1650000000, RealEndTime = 1650000000, tbTime = { { beginTime = '1200', endTime = '1400' } } }
end
'''

ROTATION_CHECK = r'''
local function open(t)
  NOW = t
  local ids = {}
  for _, info in pairs(OnlineActivities:GetAllActivities()) do ids[#ids + 1] = info.Id end
  table.sort(ids)
  return table.concat(ids, ',')
end
local mon = 1795982400  -- 2026-11-30 04:00 UTC+8
local week = 7 * 86400
local out = {}
for k = -1, 6 do out[#out + 1] = open(mon + k * week + 3600) end
out[#out + 1] = open(mon - 1)               -- Monday 03:59:59: still the week before
out[#out + 1] = open(mon + week - 1)        -- last second of the week
NOW = mon + 2 * week + 2 * 3600 + 30 * 60  -- 06:30, outside the stock 12:00-14:00 window
out[#out + 1] = tostring(OnlineActivities:IsOpen(4))
return table.concat(out, ';')
'''

ENTER_CHECK = r'''
local function enter(t)
  NOW = t
  log.opened = {}
  OnlineActivities:EnterPvpActivity()
  return log.opened[1] and (log.opened[1].name .. ':' .. log.opened[1].args[1].Id) or '-'
end
local mon = 1795982400
return enter(mon + 3600) .. ';' .. enter(mon + 3 * 7 * 86400 + 3600)
'''

COOP_SCREEN = r'''
local c = UI.class
c.btnJoin, c.unableJoin, c.toggleAccess, c.btnCreate, c.unableCreate = Obj(), Obj(), Obj(), Obj(), Obj()
c.txtCreat = { text = 'Create' }
c.sClass = 'UI_CoopEventInfo'
c.tbData = { Id = 1, EndTime = NOW + 1000 }
c.tbConfig = { [1] = { Type = 1 }, [2] = { Type = 2, tbLevel = { id = 8, diff = 1 } } }
c.curIdx = 2
Online_CoopEvent = { GetDiff = function() return 1 end }
OnlineActivities = OnlineActivities or {}
OnlineActivities.IsOpen = function() return 1 end
c:UpdateBtn()
c.onBtnClickCreat()
c.onCartoonPreloadEnd()
local s = log.solo[1]
return c.btnJoin.active, c.unableJoin.active, c.toggleAccess.active, c.txtCreat.text,
       s.id, s.diff, s.back[1][1], s.back[2][1], s.back[2][2] == c.tbData, log.sent[1].tb.bOnline
'''

RESCUE_SCREEN = r'''
local c = UI.class
c.btnJoin, c.unableJoin, c.toggleAccess, c.btnCreate, c.unableCreate = Obj(), Obj(), Obj(), Obj(), Obj()
c.txtCreat = { text = 'Create' }
c.sClass = 'UI_CoopEventInfoSP2'
c.tbData = { Id = 9, EndTime = NOW + 1000 }
c.curNode = { LevelId = 19, Diff = 2 }
OnlineActivities = OnlineActivities or {}
OnlineActivities.IsOpen = function() return 1 end
c:UpdateBtn()
c.onBtnClickCreat()
local s = log.solo[1]
return c.btnJoin.active, c.toggleAccess.active, c.txtCreat.text, s.id, s.diff, s.back[2][1]
'''

# The week's event page (Mission button): row Param[1] gets the week's dates; the other rows' pages keep theirs.
# Rec.: OnlineEvents.RecPower is CoopSolo.RecPower when the solo module is there.
PAGE_CHECK = r'''
for id, tb in pairs(OnlineActivities.tbConfig) do tb.param = { 40 + id, 101 } end
NormalActivityConfig = { tbActivityListConfig = {} }
for id = 41, 52 do
  NormalActivityConfig.tbActivityListConfig[id] = { nTimeMode = 0, nShowBeginTime = 1577000000,
    nBeginTime = 1577000000, nEndTime = 1578000000 }
end
local list = NormalActivityConfig.tbActivityListConfig
local mon = 1795982400  -- 2026-11-30 04:00 UTC+8: event 1
NOW = mon + 7 * 86400 + 3600  -- week of event 3
OnlineActivities:IsOpen(3)
local p = list[43]
local open = p.nShowBeginTime == mon + 7 * 86400 and p.nBeginTime == p.nShowBeginTime
  and p.nEndTime == mon + 14 * 86400 - 1
local others = list[41].nEndTime == 1578000000 and list[44].nEndTime == 1578000000
local plain = OnlineEvents.RecPower(5810, 1)
CoopSolo = { RecPower = function(n, t) return t == 1 and n * 3 or n end }
return open, others, plain, OnlineEvents.RecPower(5810, 1), OnlineEvents.RecPower(12000, 2)
'''

# coop_solo.lua with a way back: the server's yes pushes the screens of tbBack.
SOLO_BACK = r'''
CoopSolo.Start({}, 3, 2, { { 'UI_FightMode' }, { 'UI_CoopEventInfo', EVENT } })
local f = log.opened[1]
me.currentEquipSolutionId = 2
f.args[2]()
LuaCall.tbCMD[9601](9601, { nRet = 0, nId = 3, nDiff = 2 })
local p = {}
for _, s in ipairs(log.pushed) do p[#p + 1] = type(s) == 'table' and s[1] or s end
return table.concat(p, ','), log.loaded[1]
'''


def text(b):
    return b.decode('utf8') if isinstance(b, bytes) else b


def runtime():
    lua = LuaRuntime()
    lua.execute(HARNESS)
    return lua


def online(script):
    lua = runtime()
    lua.execute(text(script))
    lua.execute(ROWS)
    return lua


def screen(script, check):
    lua = runtime()
    # OnlineEvents (the module of OnlineActivities.lua) on a minimal OnlineActivities table.
    lua.execute("OnlineActivities = { GetAllActivities = function() return {} end, CheckTime = function() end,"
                " IsOpen = function() return 1 end, GetOpenTime = function() end,"
                " EnterPvpActivity = function() end }")
    lua.execute(g.module_text())
    lua.execute(text(script))
    return tuple(lua.execute(check))


def solo_back():
    """coop_solo.lua with tbBack, on the coop solo test's harness."""
    import test_coop_solo
    import patch_coop_solo
    lua = test_coop_solo.runtime()
    # The coop solo harness records PushStack names only; record the argument too.
    lua.execute("EVENT = { Id = 1 }; UI.PushStack = function(name, arg) log.pushed[#log.pushed + 1] = { name, arg } end"
                "; PvpClient = {}")
    lua.execute(patch_coop_solo.module_text())
    return tuple(lua.execute(SOLO_BACK))


def server_rotation():
    src = SERVER_DATA.read_text(encoding='utf8')
    rot = re.search(r'ONLINE_EVENT_ROTATION\s*=\s*\[([^\]]*)\]', src)
    week = re.search(r'ONLINE_EVENT_FIRST_WEEK\s*=\s*(\d+)', src)
    assert rot and week, 'server rotation constants not found'
    return tuple(int(x) for x in re.findall(r'\d+', rot.group(1))), int(week.group(1))


def run_scripts(stock):
    patched = {n: g.lua_script(n, stock[n]) for n in g.LUA_NAMES}
    # Stock: every row closed, the tile tap opens nothing for a 3P9C event.
    lua = online(stock['OnlineActivities.lua'])
    assert lua.execute(ROTATION_CHECK) == ';'.join([''] * 10 + ['0']), 'stock rows are not all closed'
    assert lua.execute(ENTER_CHECK) == '-;-', 'stock tile tap'
    lua = online(patched['OnlineActivities.lua'])
    weeks = lua.execute(ROTATION_CHECK)
    assert weeks == '11;1;3;4;9;11;1;3;11;1;1', weeks
    enter = lua.execute(ENTER_CHECK)
    assert enter == 'UI_CoopEventInfo:1;UI_CoopEventInfoSP2:9', enter
    page = tuple(online(patched['OnlineActivities.lua']).execute(PAGE_CHECK))
    assert page == (True, True, 5810, 17430, 12000), page
    assert g.COOP_POWER_NEW in text(patched['UI_CoopEventInfo.lua'])
    assert g.RESCUE_POWER_NEW in text(patched['UI_CoopEventInfoSP2.lua'])
    coop = screen(patched['UI_CoopEventInfo.lua'], COOP_SCREEN)
    assert coop == (False, False, False, 'Solo', 8, 1, 'UI_FightMode', 'UI_CoopEventInfo', True, 1), coop
    rescue = screen(patched['UI_CoopEventInfoSP2.lua'], RESCUE_SCREEN)
    assert rescue == (False, False, 'Solo', 19, 2, 'UI_CoopEventInfoSP2'), rescue
    back = solo_back()
    assert back == ('UI_FightMode,UI_CoopEventInfo', 4006), back
    assert server_rotation() == (g.ROTATION, g.FIRST_WEEK), (server_rotation(), g.ROTATION, g.FIRST_WEEK)
    import test_event_list
    server_pages = test_event_list.server_open_pages()
    assert server_pages is None or set(g.ONLINE_PAGES) <= server_pages, ('server OPEN_EVENT_PAGES', g.ONLINE_PAGES)
    return {'weeks': weeks, 'tileTap': enter, 'coopScreen': list(coop), 'rescueScreen': list(rescue),
            'soloWayBack': back[0], 'serverRotationMatches': True}


def run_bundle(built):
    import test_coop_solo
    s = test_coop_solo.scripts_from_bundle(built, g.LUA_NAMES)
    assert g.module_text() in text(s['OnlineActivities.lua']), 'OnlineActivities.lua lacks OnlineEvents'
    assert g.STORY_NEW in text(s['UI_CoopEventInfo.lua']) and 'OnlineEvents.Solo' in text(s['UI_CoopEventInfo.lua'])
    assert 'OnlineEvents.Solo' in text(s['UI_CoopEventInfoSP2.lua'])
    lua = online(s['OnlineActivities.lua'])
    assert lua.execute(ROTATION_CHECK) == '11;1;3;4;9;11;1;3;11;1;1'
    return True


if __name__ == '__main__':
    import json
    import test_coop_solo
    z = zipfile.ZipFile(sys.argv[1])
    stock = test_coop_solo.scripts_from_bundle(z.read('assets/lua.u'), g.LUA_NAMES)
    print(json.dumps(run_scripts(stock), indent=1))
