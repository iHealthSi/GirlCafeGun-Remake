"""Mock test of patch_coop_solo on the released PvpClient.lua, Online.lua, UI_LevelInfoRaid.lua and setting.u.

Lua (lupa, stub globals: any unknown global is a callable stub):
- level info: stock Create Team sends PvpClient.ApplyCreateTeam; patched, it calls CoopSolo.Start.
- solo flow (patched PvpClient.lua + Online.lua): Start opens the stage's one-girl team (UI_Formation, level type
  Pvp), its Fight callback sends LuaCall 9601, the server's yes sets Online.FightConfig._isOnline = false and
  MapId, the UI stack, LevelManager:SetCurrMapId(0, 0, 0, Pvp, MapId), and loads the stage map. Online.lua then
  sets the solo strength (20000 + id), starts the fight at once with time x1.5 and no team HUD, and shows no
  message box; a clear sends 9602 and the reply opens UI_MissionSuccess with the awards; a loss sends 9603 and
  opens UI_MissionFailed with tbLevelConfig; leaving the map ends the run.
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
PvpClient = nil
'''

SOLO = r'''
CoopSolo.Start({}, 3, 2)
local f = log.opened[1]
assert(f.name == 'UI_Formation' and f.args[3] == 8 and f.args[4] == CONF, 'team screen')
f.args[2]()
local e = log.sent[1]
assert(e.cmd == 9601 and e.tb.nId == 3 and e.tb.nDiff == 2 and e.tb.nFormationId == 4003, 'enter call')
-- A refusal keeps the team screen: no load, and Fight asks again.
LuaCall.tbCMD[9601](9601, { nError = 3 })
assert(#log.loaded == 0 and FC._isOnline == true, 'refusal loads nothing')
f.args[2]()
assert(#log.sent == 2 and log.sent[2].cmd == 9601, 'Fight asks again after a refusal')
LuaCall.tbCMD[9601](9601, { nRet = 0, nId = 3, nDiff = 2 })
assert(FC._isOnline == false and FC._isServer == false and FC.MapId == 3 * 65536 + 2, 'fight config')
assert(log.setIsOnline == false and me.currentEquipSolutionId == 4003, 'team and task 38/0')
assert(log.loaded[1] == 4006 and #log.loaded == 1, 'map load')
assert(table.concat(log.pushed, ',') == 'UI_FightMode,UI_Raid,UI_LevelInfoRaid', 'stack')
assert(log.curmap[4] == 8 and log.curmap[5] == 4006, 'SetCurrMapId')
return CoopSolo.IsActive()
'''

FIGHT = r'''
local m = Map.class
local nOpened = #log.opened
m:OnLoading({})
m:OnEnter()
local pvpHud = false
for i = nOpened + 1, #log.opened do if log.opened[i].name == 'UI_FightPvP' then pvpHud = true end end
local strength, start, boxes = log.strength[1], log.started[1], #log.boxes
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
    return {'noAnswerFallbackOnce': True, 'levelInfoStockCreateTeamCalls': 2, 'levelInfoPatchedSolo': [3, 2],
            'stockOnlineMessageBoxes': stock_fight[3], 'stockWinScreen': stock_fight[7],
            'soloStrength': fight[1], 'soloTime': fight[2], 'soloMessageBoxes': fight[3],
            'soloWinScreen': fight[7], 'soloLossScreen': fight[10]}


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
