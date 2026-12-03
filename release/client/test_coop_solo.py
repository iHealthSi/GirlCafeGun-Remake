"""Mock test of patch_coop_solo on the released PvpClient.lua, Online.lua, UI_LevelInfoRaid.lua and setting.u.

Lua (lupa, stub globals: any unknown global is a callable stub):
- level info: stock Create Team sends PvpClient.ApplyCreateTeam; patched, it calls CoopSolo.Start.
- solo flow (patched PvpClient.lua + Online.lua): Start opens the player's teams (UI_Formation, level type Pvp,
  stage row with nType 0) and the assist hint once, its Fight callback sends LuaCall 9601 with the chosen team,
  the server's yes sets Online.FightConfig._isOnline = false and
  MapId, the UI stack, LevelManager:SetCurrMapId(0, 0, 0, Pvp, MapId), and loads the stage map. Online.lua then
  sets the solo strength (20000 + id), starts the fight at once with time x1.5 and no team HUD, and shows no
  message box; a clear sends 9602 and the reply opens UI_MissionSuccess with the awards; a loss sends 9603 and
  opens UI_MissionFailed with tbLevelConfig; leaving the map ends the run.
- assists (team of three): girl 1 is copied into the stage's co-op team 4003 (slots 2 and 3 emptied) and
  InitFightingData runs on it with girl 2 set as the stock assist and GameMode.IsTestFightCountOpen untouched
  (on, it makes InitFightingData skip the team for a developer test team); girl 3 is spawned hidden
  (SingleFighting:AddAssistData(group, true)) and taken out of the debug list; once girl 2 has been on the field
  and left (AssistData.IsAssisting), girl 3 becomes the current assist and the Support button shows her (icon,
  colour, name, mask hidden); the result screen clears the assist data. Two girls: one assist, no watch. One
  girl: no assist. Girl 1 empty: Fight is refused.
- fail-safe: an error in InitFightingData or the fight screens with the assists in is sent to the server log
  (LuaCall 9604) and the fight is set up again without them; an error in SpawnPlayer with assists, or an error
  also without them, is reported ('spawn', 'load') and stops the load as before; every solo run reports
  'init done' and 'stage shown' (after the map's base OnEnter, which hides the loading screen; OnReady never runs
  in a solo run). A run with girl 2 or 3 whose loading never ended turns the assists off at the next Solo
  (message, report, no hint); a team with girl 1 only sets no mark. Long error texts are cut on a UTF-8 boundary.
- stock Online.lua on the same run: message boxes ("[OnlineFix] ...") and UI_PVPSuccess on a clear.
setting.u: one solo BaseStrength row per co-op strength id, HP / 4, every other field and row unchanged.

Command: python test_coop_solo.py <release APK>   (UnityPy venv; the APK gives lua.u, setting.u and IL2CPP types)
"""
from pathlib import Path
import sys
import zipfile

from lupa.lua53 import LuaRuntime

import patch_coop_solo as g

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __call = function() return stub end,
  __concat = function() return '' end,
})
setmetatable(_G, { __index = function() return stub end })
log = { sent = {}, opened = {}, pushed = {}, boxes = {}, strength = {}, started = {}, loaded = {}, curmap = {},
        clicks = {}, create = 0, timers = 0, timerFns = {} }
FC = { _isOnline = true, _isServer = false, MapId = 0, SolutionBegin = 4000, LevelType = 8,
       isEC = false, isTeamFight = false, IsServerLoadingEnd = false }
setmetatable(FC, { __index = function(t, k)
  if k == 'IsOnline' then return rawget(t, '_isOnline') end
  if k == 'IsServer' then return rawget(t, '_isServer') end
  if k == 'IsOnlineClient' then return rawget(t, '_isOnline') and not rawget(t, '_isServer') end
  if k == 'GetCurrentInfo' then return function() return { LevelTime = 300 } end end
end })
Online = {
  FightConfig = FC,
  FightInterface = {
    IsInit = function() return false end,
    SetFightStartCall = function(f) log.startCall = f end,
    SetLoadingEnd = function() end,
    LevelIdxToMapId = function(id, diff) return id * 65536 + diff end,
  },
}
CS = { Online = Online, Game = { GameMode = { AddBlurOptimized = function() end, GetBlur = function() return stub end,
  AddCameraInverseRender = function() return { DoGradual = function() end } end } } }
CONF = { Id = 3, Diff = 2, Name = 'Psionic Area', MapId = 4006, Vigour = 15, nLevelTime = 300, nEnemyLevel = 41,
         nMonsterStrength = 804, nCloseLevelSuppress = 0, nBaseZDL = 2980 }
PvpCommon = {
  GetConfig = function(_, id, diff) if id == 3 and diff == 2 then return CONF end end,
  IsOpenWeek = function() return true end,
  LevelIsUnlock = function() return true end,
  CheckSolutionId = function(id) return id end,
  SetIsOnline = function(_, v) log.setIsOnline = v end,
}
LuaCall = { tbCMD = {}, CallServer = function(_, cmd, tb) log.sent[#log.sent + 1] = { cmd = cmd, tb = tb } end }
UI = {
  Register = function() local t = {}; UI.class = t; return t end,
  IsOpen = function() return true end,
  Open = function(name, ...) log.opened[#log.opened + 1] = { name = name, args = { ... } } end,
  CloseAndOpen = function(name, ...) log.opened[#log.opened + 1] = { name = name, args = { ... } } end,
  Close = function() end, CloseAll = function() end, ClearStack = function() end,
  PushStack = function(name) log.pushed[#log.pushed + 1] = name end,
}
Map = {
  Register = function(name) local t = { super = { OnLoading = function() end, OnEnter = function() end } }
    Map.class = t; return t end,
  LoadById = function(id) log.loaded[#log.loaded + 1] = id end,
}
me = { currentEquipSolutionId = 1, CurrentEquipSolution = {}, vigour = 100 }
LevelManager = {
  SetCurrMapId = function(_, a, b, c, t, m) log.curmap = { a, b, c, t, m } end,
  UpdatePlayerInfo = function() end,
  PackKillMonster = function(_, t) t.nKill = 7 end,
}
PlayerLogic = { CheckVigour = function(_, _, n) return n <= me.vigour end }
ActivitiesLogic = { ActivityType = { Pvp = 8 } }
Game = {
  GameMode = { instance = { fightCamera = { InitCamera = function() end }, SpawnPlayer = function() end,
                            GameStart = function(_, t) log.started[#log.started + 1] = t end, GameUsedTime = 123 } },
  SingleFighting = { SetMonsterStrengthType = function(t) log.strength[#log.strength + 1] = t end,
                     Ins = { InitFightingData = function() end } },
  AssetPreload = { SetChapterId = function() end, DO = function(f) f() end, BeginAsyncLoad = function() end },
  MessageBox = { Simple = function(s) log.boxes[#log.boxes + 1] = s end },
  Timer = { Add = function(_, f) log.timers = log.timers + 1; log.timerFns[#log.timerFns + 1] = f end },
  Logger = { Error = function() end },
}
-- Any other field of these tables is a stub too.
local function soft(t, seen)
  seen = seen or {}
  if seen[t] or getmetatable(t) then return end
  seen[t] = true
  setmetatable(t, { __index = function() return stub end })
  for _, v in pairs(t) do if type(v) == 'table' then soft(v, seen) end end
end
for _, t in ipairs({ Game, UI, Map, LevelManager, PvpCommon, LuaCall, me, Online.FightInterface, CS.Game,
                     PlayerLogic, ActivitiesLogic }) do soft(t) end
PREFS = {}
U3D = { PlayerPrefs = { GetInt = function(k, d) return PREFS[k] or d end, SetInt = function(k, v) PREFS[k] = v end,
                        Save = function() log.prefSaves = (log.prefSaves or 0) + 1 end } }
PvpClient = nil
'''

# The player's team 2: girl 3 fights, girls 7 and 12 assist. A C# List of PlayerFightingData (0-based index,
# Count, Clear) for AssistData.DebugFighintDataList; the HUD fields of UI_Fight that UI_Fight.Awake fills.
ASSIST_HARNESS = r'''
local function Card(d, attr) return { D = d, AttributeType = attr } end
TEAM = { [0] = { MainCharacterCard = Card(3, 2) }, [1] = { MainCharacterCard = Card(7, 1) },
         [2] = { MainCharacterCard = Card(12, 3) } }
SOL = { GetGroup = function(_, i) return TEAM[i] end }
TEAM[0].Copy = function(self, dst) log.copy = { src = self, dst = dst } end
-- The stage's co-op team 4003 (SolutionBegin 4000 + stage 3): an old girl in slot 1, slots 2 and 3 empty.
local function Slot(n) return { n = n, MainCharacterCard = Card(9, 1), Clear = function(self) self.cleared = true end } end
PVP = { [0] = Slot(0), [1] = Slot(1), [2] = Slot(2) }
PVPSOL = { GetGroup = function(_, i) return PVP[i] end }
PvpCommon.UpdatePvpSolution = function(id) log.updatePvp = id; return id end
Game.EquipManager = { CopyEquipSolution = function(id) log.copied = id; return SOL end,
                      GetEquipSolution = function(id) if id == 4003 then return PVPSOL end return SOL end }
Game.Utils = { EnumToInt = function(x) return x end }
UIText = function(k) return 'name:' .. k end
Sprite = function(p) return 'sprite:' .. p end
xlua = { private_accessible = function() log.private = true end }
LIST = { items = {} }
setmetatable(LIST, {
  __index = function(t, k)
    if k == 'Count' then return #rawget(t, 'items') end
    if k == 'Clear' then return function(self) rawset(self, 'items', {}) end end
    if type(k) == 'number' then return rawget(t, 'items')[k + 1] end
  end })
AD = { setData = {}, current = nil, busy = false, destroyed = 0 }
Game.AssistData = {
  SetData = function(g, role, name, head) AD.setData[#AD.setData + 1] = { g = g, role = role, name = name } end,
  OnDestroy = function() AD.destroyed = AD.destroyed + 1 end,
  DebugFighintDataList = LIST,
  GetNextDebugFightingData = function() return LIST.items[1] end,
  SetPlayerFightingData = function(d) AD.current = d end,
  IsAssisting = function() return AD.busy end,
}
GM = Game.GameMode
rawset(GM, 'IsTestFightCountOpen', false)
rawset(GM, 'TestFightingDataCount', 0)
Game.SingleFighting.Ins.InitFightingData = function()
  log.init = { team = me.currentEquipSolutionId, assists = #AD.setData, testCount = GM.IsTestFightCountOpen }
end
Game.SingleFighting.Ins.AddAssistData = function(_, g, dbg)
  log.added = (log.added or 0) + 1
  log.addedDebug = dbg
  local items = LIST.items
  items[#items + 1] = { group = g }
end
IMG = { material = 'grey', sprite = 'old' }
READY = { color = 'old' }
UIF = {
  BgIcon = { GetComponent = function(_, n) return n == 'Image' and IMG or nil end },
  BgReady = { GetComponent = function(_, n) return n == 'Image' and READY or nil end },
  BgName = { text = 'old' },
  BgTime = { active = true, SetActive = function(self, v) self.active = v end },
  AttColor = setmetatable({}, { __index = function(_, i) return 'color' .. i end }),
  SetSupportMask = function(_, v) log.mask = v end,
}
Game.UI_Fight = { Ins = UIF }
'''

ASSISTS = r'''
local m = Map.class
log.timerFns = {}
m:OnLoading({})
m:OnEnter()
local function tick()
  local fns = log.timerFns
  log.timerFns = {}
  for _, fn in ipairs(fns) do fn() end
  return #log.timerFns
end
-- The fight runs on the co-op team 4003 holding girl 1 of team 2 alone; the first assist is set before
-- InitFightingData; the test-count switch stays off (it would make InitFightingData skip the team).
-- Not the stock copy (PvpCommon.UpdatePvpSolution: only into an empty team, strips runes, saves to the server).
assert(log.updatePvp == nil, 'no stock single-team copy')
assert(log.copy and log.copy.src == TEAM[0] and log.copy.dst == PVP[0], 'girl 1 copied into the co-op team')
assert(PVP[1].cleared and PVP[2].cleared and not PVP[0].cleared, 'slots 2 and 3 of the co-op team emptied')
assert(log.init.team == 4003 and log.init.assists == 1 and log.init.testCount == false, 'init on the co-op team')
assert(GM.IsTestFightCountOpen == false and GM.TestFightingDataCount == 0, 'test-count switch untouched')
assert(log.copied == 2, 'assists from the chosen team')
local first = AD.setData[1]
assert(first.g == TEAM[1] and first.role == 0 and first.name == 'name:itemsort.girl7', 'first assist = girl 2')
assert(log.added == 1 and log.addedDebug == true, 'second assist spawned hidden')
assert(LIST.Count == 0, 'second assist taken out of the debug list')
-- Not called yet: nothing changes, the watch goes on.
assert(tick() == 1 and AD.current == nil, 'idle tick')
AD.busy = true
assert(tick() == 1 and AD.current == nil, 'first assist on the field')
AD.busy = false
assert(tick() == 1, 'tick after she left')
assert(AD.current and AD.current.group == TEAM[2], 'second assist is current')
assert(UIF.BgTime.active == false, 'Support button free again')
assert(IMG.material == nil and IMG.sprite == 'sprite:UI/UI_FightNpc/icon_girl_12.png', 'icon of girl 3')
assert(READY.color == 'color3' and UIF.BgName.text == 'name:itemsort.girl12', 'colour and name of girl 3')
-- Second one called and gone: no third, the watch ends.
AD.busy = true
tick()
AD.busy = false
assert(tick() == 0, 'watch ends after the last assist')
-- The result screen: no assist data left (no friend request for her).
local nDestroyed = AD.destroyed
m:OnPass()
LuaCall.tbCMD[9602](9602, { nRet = 0, tbAward = {} })
assert(AD.destroyed == nDestroyed + 1, 'assist data cleared before the result screen')
-- The next Solo opens the team screen on team 2 again, not on the co-op team (which it turns into team 1).
assert(me.currentEquipSolutionId == 4003, 'fight team current after the run')
CoopSolo.Start({}, 3, 2)
assert(me.currentEquipSolutionId == 2, 'team screen opens on the last team')
return true
'''

# One assist only (girl 3 slot empty) and none at all.
FEW_ASSISTS = r'''
local nGirls = ...
if nGirls < 3 then TEAM[2] = {} end
if nGirls < 2 then TEAM[1] = {} end
local m = Map.class
log.timerFns = {}
m:OnLoading({})
m:OnEnter()
assert(GM.IsTestFightCountOpen == false, 'count switch restored')
return #AD.setData, log.added or 0, #log.timerFns, AD.destroyed
'''

# Fail-safe: mode 'init' (InitFightingData fails with the assists in), 'spawn' (SpawnPlayer fails), 'ui'
# (UI_Fight fails to open), 'always' (InitFightingData fails every time), 'none'. The map loads and starts
# without the assists, and each error reaches the server log as LuaCall 9604.
FAILSAFE = r'''
local mode = ...
local m = Map.class
local nInit, nSpawn, nUIFight = 0, 0, 0
local realInit = Game.SingleFighting.Ins.InitFightingData
Game.SingleFighting.Ins.InitFightingData = function(self)
  nInit = nInit + 1
  realInit(self)
  if mode == 'always' or (mode == 'init' and nInit == 1) then error('init boom') end
end
local seq = {}
rawset(Game.GameMode.instance, 'SpawnPlayer', function()
  nSpawn = nSpawn + 1
  seq[#seq + 1] = 'spawn'
  if mode == 'spawn' and nSpawn == 1 then error('spawn boom') end
end)
local realOpen = UI.Open
UI.Open = function(name, ...)
  if name == 'UI_HUD' then seq[#seq + 1] = 'hud' end
  if name == 'UI_Fight' then
    nUIFight = nUIFight + 1
    if mode == 'ui' and nUIFight == 1 then error('ui boom') end
  end
  return realOpen(name, ...)
end
assert(PREFS[CoopSolo.LOADING_KEY] == 1, 'loading mark set before the map load')
log.timerFns = {}
local nSent = #log.sent
m:OnLoading({})
local ok = pcall(m.OnEnter, m)
local reports = {}
for i = nSent + 1, #log.sent do
  local s = log.sent[i]
  if s.cmd == 9604 and s.tb.sWhere ~= 'progress' then
    local where = s.tb.sWhere
    local boom = tostring(s.tb.sError):match('(%a+ boom)') or '?'
    reports[#reports + 1] = where .. ':' .. boom
  end
end
local steps = {}
for i = nSent + 1, #log.sent do
  local s = log.sent[i]
  if s.cmd == 9604 and s.tb.sWhere == 'progress' then steps[#steps + 1] = s.tb.sStep .. '/' .. s.tb.nAssists end
end
return ok, table.concat(reports, ';'), nInit, nSpawn, nUIFight, #log.started, AD.destroyed,
       PREFS[CoopSolo.LOADING_KEY], CoopSolo.assistQueue ~= nil, table.concat(steps, ';'), table.concat(seq, ',')
'''

# A run with assists that never finished loading (the app closed on the loading screen, no OnReady): the next
# Solo says the assists are off, reports it, and the next run sets no assist and no loading mark.
HANG = r'''
assert(PREFS[CoopSolo.LOADING_KEY] == 1, 'loading mark')
local nBoxes = #log.boxes
CoopSolo.Start({}, 3, 2)
assert(#log.boxes == nBoxes + 1 and log.boxes[#log.boxes] == CoopSolo.ASSIST_OFF_TEXT, 'assists-off message')
assert(PREFS[CoopSolo.ASSIST_OFF_KEY] == 1 and PREFS[CoopSolo.LOADING_KEY] == 0, 'assists off, mark cleared')
local r = log.sent[#log.sent]
assert(r.cmd == 9604 and r.tb.sWhere == 'hang', 'hang reported')
local f = log.opened[#log.opened]
me.currentEquipSolutionId = 2
f.args[2]()
LuaCall.tbCMD[9601](9601, { nRet = 0, nId = 3, nDiff = 2 })
assert(PREFS[CoopSolo.LOADING_KEY] == 0, 'no loading mark without assists')
local nDestroyed = AD.destroyed
local m = Map.class
m:OnLoading({})
m:OnEnter()
assert(#AD.setData == 0 and (log.added or 0) == 0 and log.init.assists == 0, 'no assist')
assert(AD.destroyed == nDestroyed + 1 and CoopSolo.assistQueue == nil, 'stale assist cleared, no watch')
assert(#log.started == 1, 'fight started')
-- No assist hint and no second message while they stay off.
m:OnPass()
LuaCall.tbCMD[9602](9602, { nRet = 0, tbAward = {} })
nBoxes = #log.boxes
CoopSolo.Start({}, 3, 2)
assert(#log.boxes == nBoxes, 'no hint, no message')
return true
'''

# A team with girl 1 only: no loading mark (a hang with no assist in it must not turn the assists off).
NO_ASSIST_MARK = r'''
TEAM[1] = {}
TEAM[2] = {}
CoopSolo.Start({}, 3, 2)
local f = log.opened[#log.opened]
me.currentEquipSolutionId = 2
f.args[2]()
LuaCall.tbCMD[9601](9601, { nRet = 0, nId = 3, nDiff = 2 })
return PREFS[CoopSolo.LOADING_KEY] or 0, #log.loaded
'''

# A loading mark and an assists-off flag left by releases 84/85 (keys ending in 1 or none) are not read.
STALE_MARK = r'''
PREFS['CoopSoloAssistLoading'] = 1
PREFS['CoopSoloAssistOff1'] = 1
local n = #log.boxes
CoopSolo.Start({}, 3, 2)
for i = n + 1, #log.boxes do assert(log.boxes[i] ~= CoopSolo.ASSIST_OFF_TEXT, 'no assists-off message') end
return CoopSolo.AssistsAllowed()
'''

# A long error text is cut at 2000 bytes without half a UTF-8 character.
REPORT_CUT = r'''
CoopSolo.Report('x', string.rep('a', 1999) .. '\208\176tail')
local r = log.sent[#log.sent].tb.sError
return #r, utf8.len(r) ~= nil
'''

SOLO = r'''
CoopSolo.Start({}, 3, 2)
local f = log.opened[1]
-- The player's own teams (not the locked one-girl co-op team): the stage row goes in with nType 0.
assert(f.name == 'UI_Formation' and f.args[3] == 8 and f.args[4] ~= CONF and f.args[4].nType == 0
       and f.args[4].MapId == 4006 and f.args[4].Name == CONF.Name and f.args[5] == CONF.Name, 'team screen')
assert(#log.boxes == 1 and log.boxes[1] == CoopSolo.HINT and PREFS[CoopSolo.HINT_KEY] == 1, 'assist hint')
CoopSolo.Start({}, 3, 2)
assert(#log.boxes == 1, 'hint once')
log.opened = { f }
-- The player picks team 2 on the team screen.
me.currentEquipSolutionId = 2
f.args[2]()
local e = log.sent[1]
assert(e.cmd == 9601 and e.tb.nId == 3 and e.tb.nDiff == 2 and e.tb.nFormationId == 2, 'enter call')
-- A refusal keeps the team screen: no load, and Fight asks again.
LuaCall.tbCMD[9601](9601, { nError = 3 })
assert(#log.loaded == 0 and FC._isOnline == true, 'refusal loads nothing')
f.args[2]()
assert(#log.sent == 2 and log.sent[2].cmd == 9601, 'Fight asks again after a refusal')
LuaCall.tbCMD[9601](9601, { nRet = 0, nId = 3, nDiff = 2 })
assert(FC._isOnline == false and FC._isServer == false and FC.MapId == 3 * 65536 + 2, 'fight config')
assert(log.setIsOnline == false and me.currentEquipSolutionId == 4003, 'fight team and task 38/0')
assert(log.loaded[1] == 4006 and #log.loaded == 1, 'map load')
assert(table.concat(log.pushed, ',') == 'UI_FightMode,UI_Raid,UI_LevelInfoRaid', 'stack')
assert(log.curmap[4] == 8 and log.curmap[5] == 4006, 'SetCurrMapId')
return CoopSolo.IsActive()
'''

FIGHT = r'''
local m = Map.class
local nOpened = #log.opened
local nBoxes = #log.boxes
m:OnLoading({})
m:OnEnter()
local pvpHud = false
for i = nOpened + 1, #log.opened do if log.opened[i].name == 'UI_FightPvP' then pvpHud = true end end
local strength, start, boxes = log.strength[1], log.started[1], #log.boxes - nBoxes
m:OnPass()
local p = log.sent[#log.sent]
local passCmd, passKill = p.cmd, p.tb.tbKillMonster and p.tb.tbKillMonster.nKill
local win = nil
if passCmd == 9602 then
  LuaCall.tbCMD[9602](9602, { nRet = 0, tbAward = { { 15, 20, 1, 1, 5 } }, nMasterExp = 15, nCardExp = 0 })
end
local last = log.opened[#log.opened]
win = last.name
-- The 10 s fallback after an answer opens nothing more.
local nAfterReply = #log.opened
if passCmd == 9602 then for _, fn in ipairs(log.timerFns) do pcall(fn) end end
assert(#log.opened == nAfterReply or passCmd ~= 9602, 'fallback after the answer')
local awardN = last.args[1] and last.args[1][1] and last.args[1][1][5]
local winConf = last.args[4] and last.args[4].tbLevelConfig and last.args[4].tbLevelConfig.Name
m:OnFailed({})
local lost = log.opened[#log.opened]
local failCmd = log.sent[#log.sent].cmd
local lostConf = lost.args[1] and lost.args[1].tbLevelConfig and lost.args[1].tbLevelConfig.Name
m:OnLeave({})
return strength, start, boxes, pvpHud, passCmd, passKill, win, awardN, winConf, lost.name, failCmd, lostConf,
       CoopSolo and CoopSolo.IsActive() or false
'''

LEVEL_INFO = r'''
local c = UI.class
c.sClass = 'UI_LevelInfoRaid'
c.OnClick = function(_, path, fn) log.clicks[path] = fn end
c.GetComponent = function() return stub end
c.Find = function() return stub end
c:OnInit()
c.actInfo = { Id = 3 }
c.nActivitySelectDiff = 2
c.toggleAccess = { isOn = true }
CheckUpdater = { CheckEntryOnlineLevel = function() return true end }
PvpClient = { ApplyCreateTeam = function() log.create = log.create + 1; return true end,
              ApplyBeginMatchReq = function() log.create = log.create + 1; return true end }
CoopSolo = { Start = function(_, id, diff) log.solo = { id, diff } end }
log.clicks['Panel/Bottom/BtnCreat']()
log.clicks['Panel/Bottom/BtnJoin']()
return log.create, log.solo and log.solo[1] or 0, log.solo and log.solo[2] or 0
'''


def runtime():
    lua = LuaRuntime()
    lua.execute(HARNESS)
    return lua


def text(b):
    return b.decode('utf8') if isinstance(b, bytes) else b


def replay_fight(pvp_client, online):
    lua = runtime()
    lua.execute(text(pvp_client))
    active = lua.execute(SOLO)
    lua.execute(text(online))
    return (active,) + tuple(lua.execute(FIGHT))


NO_ANSWER = r'''
-- A clear whose 9602 answer never comes: the fallback timer opens the result screen once.
local m = Map.class
m:OnEnter()
log.timerFns = {}
m:OnPass()
assert(log.sent[#log.sent].cmd == 9602, 'pass sent')
local n = #log.opened
for _, fn in ipairs(log.timerFns) do fn() end
for _, fn in ipairs(log.timerFns) do fn() end
assert(#log.opened == n + 1 and log.opened[#log.opened].name == 'UI_MissionSuccess', 'fallback screen once')
assert(log.boxes[#log.boxes]:find('did not answer'), 'fallback message')
LuaCall.tbCMD[9602](9602, { nRet = 0, tbAward = {} })
return #log.opened == n + 1
'''


def replay_no_answer(pvp_client, online):
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(SOLO)
    lua.execute(text(online))
    return lua.execute(NO_ANSWER)


NO_LEADER = r'''
TEAM[0] = {}
CoopSolo.pending = { nId = 3, nDiff = 2, mapId = 1 }
local n = #log.sent
CoopSolo.Enter()
return #log.sent - n, log.boxes[#log.boxes]
'''


def assist_runtime(pvp_client, online):
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(ASSIST_HARNESS)
    lua.execute(SOLO)
    lua.execute(text(online))
    return lua


def replay_assists(pvp_client, online):
    """Team 2 with three girls: girl 1 fights, girl 2 is the first assist, girl 3 the second."""
    return assist_runtime(pvp_client, online).execute(ASSISTS)


def replay_few_assists(pvp_client, online, girls):
    """-> (SetData calls, AddAssistData calls, timers after OnEnter, OnDestroy calls)."""
    return tuple(assist_runtime(pvp_client, online).execute(FEW_ASSISTS, girls))


def replay_failsafe(pvp_client, online, mode):
    """-> (loaded, reports, InitFightingData calls, SpawnPlayer calls, UI_Fight opens, fights started,
    OnDestroy calls, loading mark after the map OnEnter (OnReady never runs in a solo run), assist watch on,
    progress steps)."""
    return tuple(assist_runtime(pvp_client, online).execute(FAILSAFE, mode))


def replay_hang(pvp_client, online):
    return assist_runtime(pvp_client, online).execute(HANG)


def replay_no_assist_mark(pvp_client):
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(ASSIST_HARNESS)
    return tuple(lua.execute(NO_ASSIST_MARK))


def replay_stale_mark(pvp_client):
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(ASSIST_HARNESS)
    return lua.execute(STALE_MARK)


def replay_report_cut(pvp_client):
    lua = runtime()
    lua.execute(text(pvp_client))
    return tuple(lua.execute(REPORT_CUT))


def replay_no_leader(pvp_client):
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(ASSIST_HARNESS)
    return tuple(lua.execute(NO_LEADER))


def replay_level_info(script):
    lua = runtime()
    lua.execute(text(script))
    return tuple(lua.execute(LEVEL_INFO))


def run_scripts(stock):
    """stock: {name: released script bytes}."""
    patched = {n: g.lua_script(n, stock[n]) for n in g.LUA_NAMES}
    assert replay_level_info(stock['UI_LevelInfoRaid.lua']) == (2, 0, 0)
    assert replay_level_info(patched['UI_LevelInfoRaid.lua']) == (0, 3, 2)
    assert 'CoopSolo.SetupLevelInfo(self);' in text(patched['UI_LevelInfoRaid.lua'])
    stock_fight = replay_fight(patched['PvpClient.lua'], stock['Online.lua'])
    # Stock: the diagnostic message boxes, the stock strength, the team HUD and UI_PVPSuccess.
    assert stock_fight[3] > 0 and stock_fight[1] == 804 and stock_fight[4] is True, stock_fight
    assert stock_fight[7] == 'UI_PVPSuccess', stock_fight
    fight = replay_fight(patched['PvpClient.lua'], patched['Online.lua'])
    expected = (True, 20804, 450, 0, False, 9602, 7, 'UI_MissionSuccess', 5, 'Psionic Area',
                'UI_MissionFailed', 9603, 'Psionic Area', False)
    assert fight == expected, fight
    assert replay_no_answer(patched['PvpClient.lua'], patched['Online.lua']) is True
    assists = check_assists(patched['PvpClient.lua'], patched['Online.lua'])
    return {'noAnswerFallbackOnce': True, 'assists': assists,
            'levelInfoStockCreateTeamCalls': 2, 'levelInfoPatchedSolo': [3, 2],
            'stockOnlineMessageBoxes': stock_fight[3], 'stockWinScreen': stock_fight[7],
            'soloStrength': fight[1], 'soloTime': fight[2], 'soloMessageBoxes': fight[3],
            'soloWinScreen': fight[7], 'soloLossScreen': fight[10]}


def check_assists(pvp_client, online):
    assert replay_assists(pvp_client, online) is True
    three = replay_few_assists(pvp_client, online, 3)
    two = replay_few_assists(pvp_client, online, 2)
    one = replay_few_assists(pvp_client, online, 1)
    # Three girls: one SetData, one hidden spawn, a watch timer. Two: SetData only, no watch.
    # One: no assist at all, stale assist data cleared.
    assert three[:2] == (1, 1) and two[:2] == (1, 0) and one[:2] == (0, 0), (three, two, one)
    assert three[2] == two[2] + 1 and one[2] == two[2], (three, two, one)
    assert one[3] == two[3] + 1, (two, one)
    sent, box = replay_no_leader(pvp_client)
    assert sent == 0 and 'slot 1' in box, (sent, box)
    # (loaded, reports, inits, spawns, UI_Fight opens, started, OnDestroy calls, loading mark, watch on)
    # With assists the HUD opens before SpawnPlayer (SingleUIInterface needs HUD_Hp.ins for an assist member);
    # without them the order of releases 71-81 (spawn, then the screens).
    none = replay_failsafe(pvp_client, online, 'none')
    assert none == (True, '', 1, 1, 2, 1, 0, 0, True, 'init done/2;stage shown/2', 'hud,spawn'), none
    init = replay_failsafe(pvp_client, online, 'init')
    assert init == (True, 'assists:init boom', 2, 1, 2, 1, 1, 0, False, 'init done/0;stage shown/0',
                    'spawn,hud'), init
    # SpawnPlayer may have spawned girl 1 already: no second spawn; reported, loading stops, the mark stays.
    spawn = replay_failsafe(pvp_client, online, 'spawn')
    assert spawn == (False, 'spawn:spawn boom;load:spawn boom', 1, 1, 1, 0, 1, 1, False, '', 'hud,spawn'), spawn
    # A screen error comes before any spawn: the fight data are made again without assists.
    ui = replay_failsafe(pvp_client, online, 'ui')
    assert ui == (True, 'fight screens:ui boom', 2, 1, 3, 1, 1, 0, False, 'init done/0;stage shown/0',
                  'hud,spawn'), ui
    always = replay_failsafe(pvp_client, online, 'always')
    assert always[:4] == (False, 'assists:init boom;load:init boom', 2, 0) and always[5] == 0, always
    assert always[7] == 1 and always[9] == '', always
    assert replay_hang(pvp_client, online) is True
    assert replay_no_assist_mark(pvp_client) == (0, 1)
    assert replay_stale_mark(pvp_client) is True
    assert replay_report_cut(pvp_client) == (1999, True)
    return {'twoAssistsInTurn': True, 'oneAssist': True, 'noAssist': True, 'emptySlot1Refused': True,
            'failSafeInit': True, 'failSafeSpawn': True, 'failSafeScreens': True, 'loadErrorReported': True,
            'unfinishedLoadTurnsAssistsOff': True}


def scripts_from_bundle(bundle, names):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    out = {}
    for o in objects:
        if o.get('name') in names:
            assert o['name'] not in out
            out[o['name']] = raw[o['script_start']:o['script_start'] + o['script_length']]
    assert set(out) == set(names), set(names) - set(out)
    return out


def run_bundle(built):
    """Check a built lua.u: the three scripts hold the change and the solo flow replays."""
    s = scripts_from_bundle(built, g.LUA_NAMES)
    assert text(s['Online.lua']) == g.ONLINE.read_text(encoding='utf8'), 'Online.lua is not coop_solo_online.lua'
    assert g.module_text() in text(s['PvpClient.lua']), 'PvpClient.lua lacks CoopSolo'
    assert g.CREATE_NEW in text(s['UI_LevelInfoRaid.lua']) and g.OPEN_NEW in text(s['UI_LevelInfoRaid.lua'])
    fight = replay_fight(s['PvpClient.lua'], s['Online.lua'])
    assert fight[1] == 20804 and fight[7] == 'UI_MissionSuccess', fight
    check_assists(s['PvpClient.lua'], s['Online.lua'])
    return True


def run_settings(source):
    """Build the solo strength rows on a released setting.u and check them. -> (encoded, proof)."""
    encoded, proof = g.build(source)
    check_settings(source, encoded)
    return encoded, proof


def check_settings(source, encoded):
    """source: setting.u before the recipe; encoded: a setting.u built from it (this recipe alone, or
    patch_settings.build with it). BaseStrength holds the stock rows unchanged plus one solo row per co-op
    strength id: HP / 4, every other field of the stock row."""
    import asset_tools as w
    _, raw, _, _ = w.unity.decode(source)
    _, new_raw, _, _ = w.unity.decode(encoded)
    old = w.typed_tables(raw, {'BaseStrength'})['BaseStrength']['value']
    new = w.typed_tables(new_raw, {'BaseStrength'})['BaseStrength']['value']
    n = len(old['name'])
    assert len(new['name']) == n + len(g.SOLO_STRENGTH)
    for key in ('name', 'Minfos', 'DicStrengthId', 'DicStrengthStr'):
        assert new[key][:len(old[key])] == old[key], key
    for k, sid in enumerate(g.SOLO_STRENGTH):
        base = old['Minfos'][old['name'].index(old['DicStrengthStr'][old['DicStrengthId'].index(sid)])]
        solo = new['Minfos'][new['name'].index(new['DicStrengthStr'][new['DicStrengthId'].index(g.STRENGTH_BASE + sid)])]
        assert solo['BaseHitPoint'][0::2] == base['BaseHitPoint'][0::2]
        for hp, hp4 in zip(base['BaseHitPoint'][1::2], solo['BaseHitPoint'][1::2]):
            assert hp4 == max(1, (hp + 2) // 4), (sid, hp, hp4)
        for f in ('Attack', 'Defence', 'CritRate', 'AddMoveSpeedRate', 'ContainingEnergy', 'Break', 'ID'):
            assert solo[f] == base[f], (sid, f)
    return {'soloRows': len(g.SOLO_STRENGTH), 'stockRowsUnchanged': n, 'hpFactor': '%d/%d' % g.HP_FACTOR}


if __name__ == '__main__':
    import json
    apk = sys.argv[1]
    import asset_tools
    asset_tools.configure(apk)
    z = zipfile.ZipFile(apk)
    stock = scripts_from_bundle(z.read('assets/lua.u'), g.LUA_NAMES)
    result = run_scripts(stock)
    _, proof = run_settings(z.read('assets/setting.u'))
    result['settings'] = proof
    print(json.dumps(result, indent=1))
