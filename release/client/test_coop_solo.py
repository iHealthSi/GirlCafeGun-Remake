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
- team (three girls): the chosen team 2 is copied slot by slot into the scratch co-op team 4016 and
  InitFightingData runs on it with all three girls, GameMode.IsTestFightCountOpen untouched (on, it makes
  InitFightingData skip the team for a developer test team) and no assist set (a helper left from a chapter
  stage is cleared); the fight screens open before SpawnPlayer (Chapter.lua order). Two girls: team of two.
  One girl: girl 1 alone, the order of releases 71-81 (SpawnPlayer, then the screens), no loading mark. Girl 1
  empty: Fight is refused. A clear sends the chosen team id; the next Solo opens the team screen on it.
- fail-safe: an error in InitFightingData or the fight screens with the team is sent to the server log (LuaCall
  9604) and the fight is set up again with girl 1 alone; an error in SpawnPlayer, or an error also with girl 1
  alone, is reported ('spawn', 'load') and stops the load; every solo run reports 'init done' and 'stage shown'
  with its number of girls (after the map's base OnEnter, which hides the loading screen; OnReady never runs in
  a solo run). A team run whose loading never ended makes the next run girl 1 alone (message, report); the run
  after it has the team again. A copy error empties slots 2 and 3 of the co-op team. Marks of the assist
  releases 84-86 are not read. Long error texts are cut on a UTF-8 boundary.
- stock Online.lua on the same run: message boxes ("[OnlineFix] ...") and UI_PVPSuccess on a clear.
setting.u: one solo BaseStrength row per co-op strength id, HP / 4, attack x 2, every other field and row
unchanged.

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
         nMonsterStrength = 804, nCloseLevelSuppress = 0, nBaseZDL = 2980, nType = 1 }
FormationCommon = { CheckTeamId = function(_, id)
  return (id >= 4001 and id <= 4012) or id == 4016 or id == 4101 end }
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

# The player's team 2: girls 3, 7 and 12. The scratch co-op team 4016 holds an old girl 9 in every slot. A slot
# copied with CardGroup:Copy takes the source girl, a cleared slot holds none. InitFightingData records the girls of
# the current team; UI_HUD opens and SpawnPlayer calls are recorded in order.
TEAM_HARNESS = r'''
local function Group(n, d)
  return { n = n, girl = d, MainCharacterCard = d and { D = d } or nil,
           Copy = function(self, dst) dst.girl = self.girl end,
           Clear = function(self) self.girl = nil end }
end
TEAM = { [0] = Group('t0', 3), [1] = Group('t1', 7), [2] = Group('t2', 12) }
SOL = { GetGroup = function(_, i) return TEAM[i] end }
PVP = { [0] = Group('p0', 9), [1] = Group('p1', 9), [2] = Group('p2', 9) }
PVPSOL = { GetGroup = function(_, i) return PVP[i] end }
PvpCommon.UpdatePvpSolution = function(id) log.updatePvp = id; return id end
Game.EquipManager = { GetEquipSolution = function(id) if id == 4016 then return PVPSOL end return SOL end }
AD = { destroyed = 0 }
Game.AssistData = { OnDestroy = function() AD.destroyed = AD.destroyed + 1 end,
                    SetData = function() log.setData = true end }
GM = Game.GameMode
rawset(GM, 'IsTestFightCountOpen', false)
local function Girls()
  local sol = Game.EquipManager.GetEquipSolution(me.currentEquipSolutionId)
  local t = {}
  for i = 0, 2 do t[#t + 1] = tostring(sol:GetGroup(i).girl or '-') end
  return table.concat(t, ',')
end
Game.SingleFighting.Ins.InitFightingData = function()
  log.inits = (log.inits or 0) + 1
  log.init = { team = me.currentEquipSolutionId, girls = Girls(), testCount = GM.IsTestFightCountOpen }
end
log.seq = {}
local realOpen = UI.Open
UI.Open = function(name, ...)
  if name == 'UI_HUD' then log.seq[#log.seq + 1] = 'hud' end
  return realOpen(name, ...)
end
rawset(Game.GameMode.instance, 'SpawnPlayer', function() log.seq[#log.seq + 1] = 'spawn' end)
-- The local fight team (TeamFighting) of three girls 3, 7, 12 with skills 101-103 (cooldowns 12, 8, 0 s) and the
-- fight HUD: as the stock code, SetMemberEnabled shows a member at the leader's place or hides her and moves
-- AliveGirlCount by one, refuses to hide the leader; ChangeLeader takes the first living member the filter accepts;
-- OnGirlDeath counts her out and changes the leader when the leader fell. U3D.Time.time is T.
function CsList(items)
  return setmetatable({ items = items }, { __index = function(t, k)
    if k == 'Count' then return #rawget(t, 'items') end
    if type(k) == 'number' then return rawget(t, 'items')[k + 1] end
  end })
end
T = 100
U3D.Time = setmetatable({}, { __index = function(_, k) if k == 'time' then return T end end })
local GIRL, CD = { 3, 7, 12 }, { 12, 8, 0 }
TM = {}
for i = 1, 3 do
  local me = { n = i, IsPet = false, shown = true, transform = { position = 'pos' .. i },
                playerController = { IsDead = false }, autoController = { SetAutoMoveDirty = function() end },
                data = { ForceAutoFight = false, tacticalSkill1 = { skillId = 100 + i, maxCD = CD[i] },
                         tacticalSkill2 = { move = i }, card = { MainCharacterCard = { D = GIRL[i] } } } }
  me.gameObject = setmetatable({}, { __index = function(_, k) if k == 'activeSelf' then return me.shown end end })
  TM[i] = me
end
-- What the arrival state report reads from the controller (girl 2 cannot move: stunned, stick dead).
CS.emSpecialState = setmetatable({}, { __index = function(_, k) return k end })
CS.Game.AimArea = { CanCast = function(bDrag, idx, kb) return not bDrag end }
for i = 1, 3 do
  local pc = TM[i].playerController
  -- Girl 2 is stunned (stick dead until her skill and evade checks are ignored); girl 3 holds a stuck skill flag
  -- (isSkill) and girl 1 a stuck can-move delegate, both set by the test where it needs them.
  pc.CanControllerPlayer = function(_, a, b, c)
    if a and b and c then return true end
    if i == 2 then return false end
    if i == 1 and pc.callCanMoves ~= nil then return false end
    return not pc.isSkill
  end
  pc.IsCanMove = function() return i ~= 2 and not pc.isSkill and pc.callCanMoves == nil end
  pc.ResetMoveSkillState = function() end
  -- As the stock ResetState (libil2cpp 0.1.3): skill flags off, can-move / rotate / GJ flags on, moveSeepRate 1.
  pc.ResetState = function(self)
    self.isSkill = false; self.IsSkill = false; self.isTacticalSkill = false; self.bQTE = false
    self.isCanMove = true; self.isCanRotate = true; self.isGJCanMove = true; self.moveSeepRate = 1
    log.resets = (log.resets or 0) + 1
  end
  pc.OnlineRecoveryNormalState = function() log.recovers = (log.recovers or 0) + 1 end
  pc.moveSeepRate = 1
  pc.isSkill = false
  pc.isCanMove = true
  pc.isCanRotate = true
  pc.isGJCanMove = true
  pc.IsCanRotate = function() return true end
  pc.GetIsInControlState = function() return false end
  pc.GetIsInEvadeState = function() return false end
  pc.IsInSpawnState = function() return false end
  pc.HasSpecialState = function(_, e) return i == 2 and e == 'Stun' end
  pc.GetBuffLst = function() return CsList({}) end
  pc.ForbiddenTacticalSkill = false
  pc.ForbiddenShot = false
  pc.IsHide = false
  pc.InitComplete = true
end
for i = 1, 3 do
  local pc = TM[i].playerController
  pc.CurrHitPoint = 1000
  pc.SetCurrHitPoint = function(self, n) self.CurrHitPoint = n end
end
-- DamageCompentList: girl 2's entry points at a child object whose GetComponent gives her controller.
DMG = {}
for i = 1, 3 do
  local tc = TM[i].transform
  if i == 2 then tc = { GetComponent = function(_, name) if name == 'SchoolBaseController' then return TM[2].playerController end end } end
  -- As the stock DamageCompent: Invincible is a stack counter (set true +1, false -1; get = nInvincible > 0). Skill
  -- states (buffs): LisBuffID, DicBuffState (id -> KStateNode), TrueTime = end time here.
  local d = { TransController = tc, nInvincible = 0, LisBuffID = CsList({}), DicBuffState = {} }
  d.DicBuffState.get_Item = function(self, id) return self[id] end
  d.GetStateTime = function(self, id) local n = self.DicBuffState[id]; return n and (n.TrueTime - T) or 0 end
  d.GetStateSkillLayer = function(self, id) local n = self.DicBuffState[id]; return n and n.layers or 0 end
  d.HasStateSkill = function(self, id) return self.DicBuffState[id] ~= nil end
  d.AddSkillState = function(self, id, lvl, launcher, init)
    local n = self.DicBuffState[id]
    if n then n.layers = n.layers + 1; n.TrueTime = T + n.TotalTime; return end
    self.DicBuffState[id] = { SkillId = id, SkillLevel = lvl, Launcher = launcher, TotalTime = 10, TrueTime = T + 10,
                              valid = true, layers = 1 }
    table.insert(rawget(self.LisBuffID, 'items'), id)
  end
  d.RemoveStateSkillEffect = function(self, id, floating)
    self.DicBuffState[id] = nil
    local items = rawget(self.LisBuffID, 'items')
    for j = #items, 1, -1 do if items[j] == id then table.remove(items, j) end end
  end
  DMG[i] = setmetatable(d, {
    __index = function(t, k) if k == 'Invincible' then return rawget(t, 'nInvincible') > 0 end end,
    __newindex = function(t, k, v)
      if k == 'Invincible' then rawset(t, 'nInvincible', rawget(t, 'nInvincible') + (v and 1 or -1)) else rawset(t, k, v) end
    end })
end
CS.Game.DamageCompentList = { Instance = { ComList = CsList({ { TransController = nil }, DMG[1], DMG[2], DMG[3] }) } }
TF = { members = CsList({ TM[1], TM[2], TM[3] }), leader = TM[1], AliveGirlCount = 3, leaderCalls = 0 }
function TF:SetMemberEnabled(m, show, kill)
  if m.playerController.IsDead then return end
  if m == self.leader and not show then error('can not set leader enabled.') end
  if show and not m.shown then
    m.shown = true; m.transform.position = self.leader.transform.position
    self.AliveGirlCount = self.AliveGirlCount + 1
  elseif not show and m.shown then
    m.shown = false; self.AliveGirlCount = self.AliveGirlCount - 1
  end
end
function TF:ChangeLeader(f)
  self.leaderCalls = self.leaderCalls + 1
  if TF.noFunc and type(f) == 'function' then error('cannot convert to Func') end
  for i = 0, self.members.Count - 1 do
    local x = self.members[i]
    if not x.playerController.IsDead and (f == nil or f(x)) then self.leader = x; return true end
  end
  return false
end
function TF:OnGirlDeath(m)
  self.AliveGirlCount = self.AliveGirlCount - 1
  if m == self.leader then self:ChangeLeader(nil) end
end
Game.TeamFighting = { GetLocalTeam = function() return TF end }
CAM = { InitCamera = function() end }
rawset(Game.GameMode.instance, 'fightCamera', CAM)
SK = { banned = {}, fired = {}, moveInfo = nil }
SKILLS = CsList({ { skill = { skillId = 101 } }, { skill = { skillId = 102 } }, { skill = { skillId = 103 } } })
BTN = { onClick = { RemoveAllListeners = function() BTN.listener = nil end, AddListener = function(_, f) BTN.listener = f end } }
TIMG = {}
HEADS = {}
UIF = { objSupport = { active = false, SetActive = function(self, v) self.active = v end, GetComponent = function() return BTN end },
        HideGirl = function(_, idx, show) HEADS[idx] = show end,
        BgIcon = { GetComponent = function() return TIMG end }, BgName = { text = '' },
        BgTime = { active = true, SetActive = function(self, v) self.active = v end },
        SetSupportMask = function(_, v) UIF.mask = v end }
Game.UI_Fight = { Ins = UIF, GetSkills = function() return SKILLS end,
                  BanSkillByID = function(id) SK.banned[id] = true end,
                  OpenSkillByID = function(id) SK.banned[id] = false end,
                  -- As TeamFighting.FireSkill: no charge (currUseCount < 1, GirlSkill.IsCDTime) -> false; a cast uses
                  -- a charge and starts the recharge timer (EnterCD: curCD = maxCD).
                  OnUseSkillByIdx = function(i)
                    for _, t in ipairs(TM) do
                      local sk = t.data.tacticalSkill1
                      if sk.skillId == SKILLS[i].skill.skillId then
                        if (sk.currUseCount or 0) < 1 then return false end
                        sk.currUseCount = sk.currUseCount - 1
                        sk.curCD = sk.maxCD
                      end
                    end
                    SK.fired[#SK.fired + 1] = i
                    return true
                  end,
                  SetSkillMoveInfo = function(team, x) assert(team == TF, 'SetSkillMoveInfo(team, skill)'); SK.moveInfo = x end }
UIText = function(k) return 'name:' .. k end
Sprite = function(p) return 'sprite:' .. p end
'''

# Tag team: one girl on the field, Support swaps, the arriving girl casts her skill, the swap cools down as long as
# that skill, a fallen girl is replaced by the next living one and stays out. TF.noFunc: ChangeLeader cannot take the
# Lua filter (no Func bridge), the leader is set by hand.
TAG = r'''
TF.noFunc = ...
local m = Map.class
m:OnLoading({})
m:OnEnter()
local function tick()
  local fns = log.timerFns
  log.timerFns = {}
  for _, fn in ipairs(fns) do fn() end
end
assert(TF.leader == TM[1] and TM[1].shown and not TM[2].shown and not TM[3].shown, 'girls 2 and 3 benched')
assert(TF.AliveGirlCount == 3, 'benched girls still count as alive')
assert(TM[2].data.ForceAutoFight and TM[3].data.ForceAutoFight and not TM[1].data.ForceAutoFight, 'out of the team centre')
assert(HEADS[1] == true and HEADS[2] == true, 'benched girls keep their HUD heads')
-- Benched girls are invincible; HP a benched girl still loses comes back on the next tick, reported once.
assert(DMG[2].Invincible and DMG[3].Invincible and not DMG[1].Invincible, 'benched girls invincible')
TM[3].playerController.CurrHitPoint = 640
DMG[3].Invincible = false
tick()
assert(TM[3].playerController.CurrHitPoint == 1000 and DMG[3].Invincible, 'benched HP given back, flag on again')
local nBench = 0
for _, s in ipairs(log.sent) do
  if s.cmd == 9604 and s.tb.sStep == 'bench damage' then nBench = nBench + 1; assert(s.tb.nLost == 360 and s.tb.nGirl == 3) end
  if s.cmd == 9604 and s.tb.sStep == 'tag on' then assert(s.tb.nDmg == 3, 'damage entries of all girls found') end
end
assert(nBench == 1, 'bench damage reported once')
-- The girl on the field takes her hits.
TM[1].playerController.CurrHitPoint = 700
tick()
assert(TM[1].playerController.CurrHitPoint == 700, 'girl on the field keeps her damage')
TM[1].playerController.CurrHitPoint = 1000
assert(DMG[2].nInvincible == 1 and DMG[3].nInvincible == 1 and DMG[1].nInvincible == 0, 'one bench stack each, none on the field')
-- Alex 2026-12-07: a boss shows up (max HP 10000 = base x rate, 8000 left): half her max HP, same share; a heal keeps
-- only a quarter of its rise; damage stays.
CS.emMonsterType = { Boss = 'Boss' }
BOSS = setmetatable({ MonsterType = 'Boss', currHitPoint = 8000, HitPointRate = 1, base = 10000 },
  { __index = function(t, k) if k == 'MaxHitPoint' then return rawget(t, 'base') * rawget(t, 'HitPointRate') end end })
table.insert(rawget(CS.Game.DamageCompentList.Instance.ComList, 'items'), BOSS)
tick()
tick()
assert(BOSS.MaxHitPoint == 5000 and BOSS.currHitPoint == 4000, 'boss HP halved, share kept')
BOSS.currHitPoint = 4400
tick()
tick()
assert(BOSS.currHitPoint == 4100, 'boss heal cut to a quarter')
BOSS.currHitPoint = 3000
tick()
tick()
assert(BOSS.currHitPoint == 3000, 'damage to the boss stays')
local bossHp, bossHeal = nil, nil
for _, s in ipairs(log.sent) do
  if s.cmd == 9604 and s.tb.sStep == 'boss hp' then bossHp = s.tb end
  if s.cmd == 9604 and s.tb.sStep == 'boss heal' then bossHeal = s.tb end
end
assert(bossHp and bossHp.sBy == 'rate' and bossHp.nMax == 10000 and bossHp.nMaxNew == 5000 and bossHp.nHpNew == 4000,
       'boss hp reported')
assert(bossHeal and bossHeal.nRise == 400 and bossHeal.nCut == 300, 'boss heal reported')
BOSS.currHitPoint = 0
-- Something makes a benched girl the leader while girl 1 lives: the tick gives the lead back to girl 1.
TF.leader = TM[3]
tick()
assert(TF.leader == TM[1] and CAM.playerTrans == TM[1].transform, 'leader drift fixed')
local nDrift = 0
for _, s in ipairs(log.sent) do
  if s.cmd == 9604 and s.tb.sStep == 'leader drift' then nDrift = nDrift + 1; assert(s.tb.nWas == 3 and s.tb.nGirl == 1) end
end
assert(nDrift == 1, 'leader drift reported')
-- The girl on the field moves: benched girls follow her.
TM[1].transform.position = 'far'
tick()
assert(TM[2].transform.position == 'far' and TM[3].transform.position == 'far', 'benched girls follow')
-- A boss card shows every hidden member (Utils.HiddenTeamPlayer(false)): the next tick benches them again.
TM[2].shown = true
TM[3].shown = true
tick()
assert(not TM[2].shown and not TM[3].shown and TF.AliveGirlCount == 3, 'benched again after a boss card')
TM[1].transform.position = 'pos1'
tick()
assert(SK.banned[102] and SK.banned[103] and not SK.banned[101], 'skills of benched girls locked')
assert(BTN.listener and UIF.objSupport.active and UIF.BgName.text == 'name:itemsort.girl7', 'Support swaps in girl 2')
assert(TIMG.sprite == 'sprite:UI/UI_FightNpc/icon_girl_07.png' and UIF.BgTime.active == false, 'icon, no cooldown')
-- Swap: girl 2 comes in where girl 1 stood and leads, girl 1 benched, only skill 102 open and cast; cooldown 8 s.
assert(CAM.playerTrans == TM[1].transform, 'camera on the girl on the field')
-- Girl 2 has no charge (her skill recharging, 3 s left): the arrival cast gives her one, the recharge timer is not
-- touched before the cast (release 92 set it to 0 and the skill never recharged).
TM[2].data.tacticalSkill1.currUseCount = 0
TM[2].data.tacticalSkill1.curCD = 3
TM[3].data.tacticalSkill1.currUseCount = 1
TM[1].data.tacticalSkill1.currUseCount = 1
local nFired = #SK.fired
BTN.listener()
assert(TF.leader == TM[2] and TM[2].shown and TM[2].transform.position == 'pos1' and not TM[1].shown, 'girl 2 in')
assert(#SK.fired == nFired and CAM.playerTrans == TM[2].transform, 'camera follows her, cast not yet')
assert(TM[2].data.tacticalSkill1.curCD == 3, 'recharge timer untouched')
tick()
assert(TM[2].data.tacticalSkill1.currUseCount == 0 and TM[2].data.tacticalSkill1.curCD == 8, 'free charge used, recharge on')
assert(not TM[2].data.ForceAutoFight and TM[1].data.ForceAutoFight, 'centre flags follow the swap')
assert(not DMG[2].Invincible and DMG[1].Invincible and DMG[3].Invincible, 'invincible flags follow the swap')
assert(SK.banned[101] and not SK.banned[102] and SK.banned[103] and SK.fired[#SK.fired] == 1, 'her skill cast')
assert(TF.AliveGirlCount == 3 and UIF.BgName.text == 'name:itemsort.girl12', 'next is girl 3')
-- Arrival state report (progress / 'arrival state', after the cast tries): girl 2 is stunned, her stick reads dead.
local st = nil
for _, s in ipairs(log.sent) do
  if s.cmd == 9604 and s.tb.sStep == 'arrival state' and s.tb.nPhase == 1 and s.tb.nGirl == 2 then st = s.tb end
end
assert(st and st.nGirl == 2 and st.nSwap == 1 and st.nGirlId == 7, 'arrival state of girl 2 reported')
assert(st.bLeader == true and st.bForce == false and st.bShown == true and st.bInv == false, 'her flags')
assert(st.bCtl == false and st.bCtlAll == true and st.bMove == false and st.bRot == true, 'what the stick reads')
assert(st.sSpecial == 'Stun' and st.bAim == true and st.bAimDrag == false and st.nUse == 0, 'special state, aim, skill')
assert(st.bAnim == 'E' and st.nBuffs == 0, 'a value that cannot be read is E')
-- Later reports (4 s, 9 s) only while she still cannot move. Girl 2 is stunned: a real crowd-control state is left alone.
local nLate, nClean = 0, 0
for _, s in ipairs(log.sent) do
  if s.cmd == 9604 and s.tb.sStep == 'arrival state' and s.tb.nGirl == 2 and s.tb.nPhase > 1 then nLate = nLate + 1 end
  if s.cmd == 9604 and (s.tb.sStep == 'arrival clean' or s.tb.sStep == 'stuck') and s.tb.nGirl == 2 then nClean = nClean + 1 end
end
assert(nLate == 2, 'state reports at the second and third time while she cannot move')
assert(nClean == 0 and (log.resets or 0) == 0, 'a stunned girl with no skill state left is not repaired')
-- The private flags of the controller are in the report: the mock has none set (isSkill nil) and all three free flags.
assert(st.sOn == '' and st.bFldMove == true and st.bFldRot == true and st.bFldGJ == true, 'private flags in the report')
if TF.noFunc then assert(SK.moveInfo == TM[2].data.tacticalSkill2, 'dash of the new leader (by hand)') end
T = T + 4
tick()
assert(UIF.BgTime.active and math.abs(UIF.mask - 0.5) < 0.01, 'cooldown mask half way')
BTN.listener()
assert(TF.leader == TM[2], 'no swap while it cools down')
T = T + 4.1
tick()
assert(UIF.BgTime.active == false, 'cooldown over')
-- Release 108: girl 3 was benched while her skill ran (the bench stops its RecoveryNormalState coroutine) and comes in
-- with the skill state still on (isTacticalSkill = IsSkill, isSkill, the skill's Invincible) and can-move off: she
-- gets the stock ResetState and RecoveryNormalState again at once, before her arrival cast, which then works.
local pc3 = TM[3].playerController
pc3.IsSkill = true
pc3.isTacticalSkill = true
pc3.isSkill = true
pc3.Invincible = true
pc3.isCanMove = false
-- Her skill's own stack stayed on her damage entry (bench stack + skill stack = 2): none left when she comes in.
DMG[3].nInvincible = 2
-- Girl 2 (going to the bench) has three states: her own skill buff (2 layers, 6 s left of 10), an enemy debuff and a
-- passive. Only the buff moves to girl 3, with its layers and the time it had left; it leaves girl 2.
local own = { IsMonster = false }
DMG[2]:AddSkillState(501, 3, own, false)
DMG[2]:AddSkillState(501, 3, own, false)
DMG[2].DicBuffState[501].TrueTime = T + 6
DMG[2]:AddSkillState(502, 1, { IsMonster = true }, false)
DMG[2]:AddSkillState(503, 1, own, false)
DMG[2].DicBuffState[503].TotalTime = 0
local nResets = log.resets or 0
BTN.listener()
assert(DMG[3].nInvincible == 0 and DMG[2].nInvincible == 1, 'stacks: none on the girl who came in, one on the bench')
local b3 = DMG[3].DicBuffState[501]
assert(b3 and b3.layers == 2 and b3.SkillLevel == 3 and b3.Launcher == own and math.abs(DMG[3]:GetStateTime(501) - 6) < 0.01,
       'buff moved with layers, level, launcher and time left')
assert(DMG[2].DicBuffState[501] == nil and DMG[2].DicBuffState[502] and DMG[2].DicBuffState[503], 'buff gone from the bench')
assert(DMG[3].DicBuffState[502] == nil and DMG[3].DicBuffState[503] == nil, 'enemy debuff and passive stay')
local buffs = nil
for _, s in ipairs(log.sent) do
  if s.cmd == 9604 and s.tb.sStep == 'buffs' and s.tb.nSwap == 2 then buffs = s.tb end
end
assert(buffs and buffs.nStates == 3 and buffs.sMoved == '501x2@6.0' and buffs.sSkipped == '502:enemy,503:passive',
       'buffs reported')
assert(pc3.IsSkill == false and pc3.isSkill == false and pc3.isCanMove == true and log.resets == nResets + 1,
       'girl 3 repaired as she comes in')
assert((log.recovers or 0) >= 1, 'stock end of a skill run again on her')
tick()
assert(TF.leader == TM[3] and TM[3].transform.position == 'pos1' and not TM[2].shown and SK.fired[#SK.fired] == 2,
       'girl 3 in, her arrival cast works')
local clean = nil
for _, s in ipairs(log.sent) do
  if s.cmd == 9604 and s.tb.sStep == 'arrival clean' and s.tb.nGirl == 3 then clean = s.tb end
end
assert(clean and clean.sStale == 'isTacticalSkill,isSkill,Invincible,isCanMove=false' and clean.nSwap == 2,
       'arrival clean: what she brought back')
-- The skill's Invincible is cleared by the stock coroutine (not by ResetState): left over in this mock.
assert(clean.bReset == true and clean.bRecover == true and clean.sLeft == 'Invincible' and clean.bCtl == true,
       'arrival clean: repaired, stick works')
local first = nil
for _, s in ipairs(log.sent) do
  if s.cmd == 9604 and s.tb.sStep == 'arrival state' and s.tb.nGirl == 3 and s.tb.nPhase == 1 then first = s.tb end
end
assert(first and first.bCtl == true and first.bMove == true and first.sOn == '', 'girl 3 moves at the first report')
pc3.Invincible = false
local nLate3 = 0
for _, s in ipairs(log.sent) do
  if s.cmd == 9604 and s.tb.sStep == 'arrival state' and s.tb.nGirl == 3 and s.tb.nPhase > 1 then nLate3 = nLate3 + 1 end
end
assert(nLate3 == 0, 'no later reports once she moves')
-- Girl 3 falls: the stock OnGirlDeath makes girl 1 (benched) the leader; she comes in where girl 3 fell. Nothing is
-- left on her: no repair.
nResets = log.resets
TM[3].playerController.IsDead = true
TF:OnGirlDeath(TM[3])
tick()
tick()
assert(TF.leader == TM[1] and TM[1].shown and TM[1].transform.position == 'pos1' and SK.fired[#SK.fired] == 0,
       'girl 1 rotates in')
assert(TF.AliveGirlCount == 2, 'two girls alive')
assert(log.resets == nResets, 'a girl with nothing left on her is not reset')
-- The fallen girl stays out: swaps go girl 1 -> 2 -> 1.
T = T + 30
BTN.listener()
assert(TF.leader == TM[2], 'girl 2')
-- The watchdog: girl 2 on the field, stick held, she makes no step. Stunned: left alone.
local pc2 = TM[2].playerController
local P2 = { x = 5, y = 0, z = 5 }
TM[2].transform.position = P2
STICK = { x = 40, y = 0 }
Game.FightJoystick = { GetMoveOffset = function() return STICK end }
local function stuckReports(sStep)
  local a = {}
  for _, s in ipairs(log.sent) do
    if s.cmd == 9604 and s.tb.sStep == sStep and s.tb.nGirl == 2 then a[#a + 1] = s.tb end
  end
  return a
end
nResets = log.resets
local nRecovers = log.recovers
tick()
T = T + 5
tick()
assert(#stuckReports('stuck') == 0 and log.resets == nResets, 'a stunned girl is not repaired')
-- Not stunned, a skill state on that nothing ends (as release 107 swap 10): after 1.5 s of a held stick with no step
-- the stock RecoveryNormalState again, after 4 s ResetState; when she walks, 'moving again' says which step did it.
pc2.HasSpecialState = function() return false end
pc2.IsSkill = true
pc2.isTacticalSkill = true
pc2.CanControllerPlayer = function(_, a, b, c) return (a and b and c) or not pc2.IsSkill end
T = T + 1
tick()
T = T + 1
tick()
assert(#stuckReports('stuck') == 0, 'no repair before 1.5 s')
T = T + 0.6
tick()
local r = stuckReports('stuck')
assert(#r == 1 and r[1].sDone == 'recover' and log.recovers == nRecovers + 1 and log.resets == nResets,
       'after 1.5 s: RecoveryNormalState again')
assert(r[1].sStale == 'isTacticalSkill' and r[1].bBusy == true and r[1].bCtl == false, 'what was on')
T = T + 2.5
tick()
r = stuckReports('stuck')
assert(#r == 2 and r[2].sDone == 'reset' and log.resets == nResets + 1 and r[2].sLeft == '' and r[2].bCtl == true,
       'after 4 s: ResetState, stick free')
P2.x = 5.4
tick()
local mv = stuckReports('moving again')
assert(#mv == 1 and mv[1].sFixed == 'reset', 'moving again: the reset freed her')
-- She stands still with the stick at rest: nothing is done.
STICK = { x = 0, y = 0 }
pc2.IsSkill = true
T = T + 10
tick()
assert(#stuckReports('stuck') == 2, 'no repair while the stick is not held')
pc2.IsSkill = false
T = T + 30
BTN.listener()
assert(TF.leader == TM[1], 'girl 3 skipped')
-- At most STATE_MAX state reports per run.
tick()
local function nStates()
  local n = 0
  for _, s in ipairs(log.sent) do
    if s.cmd == 9604 and s.tb.sStep == 'arrival state' then n = n + 1 end
  end
  return n
end
local n1 = nStates()
assert(n1 >= 3, 'a state report per arrival')
CoopSolo.STATE_MAX = CoopSolo.tag.states
T = T + 30
BTN.listener()
tick()
assert(TF.leader == TM[2] and nStates() == n1, 'state reports capped')
-- Leaving the stage ends the tag team (no tick runs on).
m:OnLeave({})
assert(CoopSolo.tag == nil, 'tag team ended')
return true
'''

# A failed start leaves the stock team: the bench of girl 3 throws after girl 2 was benched.
TAG_FAIL = r'''
local real = TF.SetMemberEnabled
TF.SetMemberEnabled = function(self, m, show, kill)
  if not show and m == TM[3] then error('bench boom') end
  return real(self, m, show, kill)
end
local m = Map.class
m:OnLoading({})
m:OnEnter()
return TM[1].shown and TM[2].shown and TM[3].shown, CoopSolo.tag == nil, TF.AliveGirlCount, SK.banned[102] == false,
       TM[2].data.ForceAutoFight, BTN.listener ~= nil
'''

# The skill list is built late: the start waits 30 ticks, the tick locks the skills again when the list changes.
TAG_WAIT = r'''
SKILLS = CsList({})
local m = Map.class
m:OnLoading({})
m:OnEnter()
local function tick()
  local fns = log.timerFns
  log.timerFns = {}
  for _, fn in ipairs(fns) do fn() end
end
for _ = 1, 20 do tick() end
local waiting = TM[2].shown and TM[3].shown and CoopSolo.tag == nil
SKILLS = CsList({ { skill = { skillId = 101 } }, { skill = { skillId = 102 } }, { skill = { skillId = 103 } } })
tick()
tick()
local started = not TM[2].shown and not TM[3].shown and CoopSolo.tag ~= nil
SK.banned = {}
SKILLS = CsList({ { skill = { skillId = 101 } }, { skill = { skillId = 102 } }, { skill = { skillId = 103 } },
                  { skill = { skillId = 104 } } })
tick()
return waiting, started, SK.banned[102] == true and SK.banned[103] == true and not SK.banned[101]
'''

# Alex 2026-12-08: one free revive per solo run; 2026-12-09: it asks first (the fight paused), the whole team
# stands up, each girl gets the stock end of a revive (TeamMember.CheckReviveOver) and the girl on the field comes in
# as after a swap. Give up (or a revive that does not take) leaves the die check its girl: the run ends as before.
REVIVE = r'''
local m = Map.class
m:OnLoading({})
m:OnEnter()
local function tick()
  local fns = log.timerFns
  log.timerFns = {}
  for _, fn in ipairs(fns) do fn() end
end
-- The question (Game.MessageBox.Dialog title, text, left, leftFn, right, rightFn), the pause, the stock end.
DLG = nil
local nAsk = 0
Game.MessageBox.Dialog = function(title, text, sNo, fnNo, sYes, fnYes)
  nAsk = nAsk + 1
  DLG = { title = title, text = text, sNo = sNo, no = fnNo, sYes = sYes, yes = fnYes }
end
SCALE = 1
rawset(CS.Game, 'Timer', { SetTimeScale = function(n) SCALE = n end })
rawset(CS.Game, 'GameMode', {})
local ENDS = {}
rawset(Game.GameMode.instance, 'GameEnd', function(_, n) ENDS[#ENDS + 1] = n end)
local REVIVED = {}
TF.OnGirlRevive = function(self, x) REVIVED[#REVIVED + 1] = x end
for i = 1, 3 do
  local pc = TM[i].playerController
  pc.ReviveEnd = function() pc.reviveEnds = (pc.reviveEnds or 0) + 1 end
  pc.characterController = { enabled = false }
  pc.navAgent = { enabled = true }
  TM[i].MoveTo = function(self, pos) self.movedTo = pos end
end
local setHp = true
for i = 1, 3 do
  DMG[i].MaxHitPoint = 1000
  local mt = getmetatable(DMG[i])
  local old = mt.__newindex
  mt.__newindex = function(t, k, v)
    if k == 'currHitPoint' then
      if setHp then TM[i].playerController.CurrHitPoint = v; TM[i].playerController.IsDead = v <= 0 end
    else old(t, k, v) end
  end
end
local function fall(i)
  TM[i].playerController.CurrHitPoint = 0
  TM[i].playerController.IsDead = true
  TM[i].playerController.isDieing = true
  TM[i].playerController.navAgent.enabled = false
  TF:OnGirlDeath(TM[i])
  CoopSolo.OnGirlDeath()
end
local function sent(step)
  local n, last = 0, nil
  for _, s in ipairs(log.sent) do
    if s.cmd == 9604 and s.tb.sStep == step then n = n + 1; last = s.tb end
  end
  return n, last
end
local function again()
  CoopSolo.run.reviveAsked = nil
  CoopSolo.run.failed = nil
  TF.leader = TM[1]
  TM[3].playerController.isDieing = true
  CoopSolo.OnGirlDeath()
end
assert(CoopSolo.run ~= nil and CoopSolo.run.revived == nil)
CoopSolo.BossStart()
assert(CoopSolo.run.nav and CoopSolo.run.nav[1] == true, 'navAgent state of the fight start kept')
-- Girls 1 and 2 fall while girl 3 stands: no question.
fall(1)
fall(2)
TM[1].playerController.isDieing = false
TM[2].playerController.isDieing = false
TM[1].gameObject.SetActive = function(self, b) TM[1].objOn = b end
TM[1].shown = false
assert(nAsk == 0 and CoopSolo.run.revived == nil, 'not the last girl')
-- The last one falls: the fight stops and asks; nothing is revived yet and the die check is held.
fall(3)
assert(nAsk == 1 and DLG.sYes == 'Revive' and DLG.sNo == 'Give up' and DLG.text:find('whole team'), 'asked')
assert(SCALE == 0 and CS.Game.GameMode.isPause == true, 'fight paused')
assert(TM[3].playerController.isDieing == false and TM[3].playerController.IsDead == true, 'held, not revived')
local nAskSent, ask = sent('revive ask')
assert(nAskSent == 1 and ask.nGirl == 2 and ask.sPick == 'dieing' and ask.bAsk == true, 'ask reported')
-- Give up: the fight goes on, the die check gets its girl back, the run ends; the revive is not used.
local leaderWas = TF.leader
DLG.no()
assert(SCALE == 1 and CS.Game.GameMode.isPause == false, 'unpaused')
assert(TM[3].playerController.isDieing == true and TF.leader == leaderWas and CoopSolo.run.revived == nil, 'given up')
assert(sent('revive declined') == 1, 'give up reported')
CoopSolo.OnGirlDeath()
assert(nAsk == 1, 'asked once per run')
log.timerFns = { log.timerFns[#log.timerFns] }
tick()
assert(#ENDS == 1 and ENDS[1] == 3, 'the run ends when the die check does not')
-- Revive, but the HP does not take: not used up, the run ends as before.
again()
assert(nAsk == 2)
setHp = false
TM[3].playerController.SetCurrHitPoint = function() end
DLG.yes()
assert(CoopSolo.run.revived == nil and TM[3].playerController.IsDead == true, 'revive not used up')
local _, bad = sent('revive')
assert(bad and bad.sResult == 'hp not set', 'failed revive reported')
assert(TM[3].playerController.isDieing == true and sent('revive declined') == 2, 'failed revive ends the run')
log.timerFns = {}
-- Now it takes: the whole team stands up with half of 1000 HP, the girl who fell last leads.
setHp = true
TM[3].playerController.SetCurrHitPoint = function(self, n) self.CurrHitPoint = n end
TF.AliveGirlCount = 0
again()
assert(nAsk == 3)
DLG.yes()
assert(CoopSolo.run.revived == true, 'revive used')
for i = 1, 3 do
  assert(TM[i].playerController.IsDead == false and TM[i].playerController.CurrHitPoint == 500, 'girl ' .. i .. ' back')
  assert(TM[i].playerController.isDieing == false and TM[i].playerController.isDealDead == false, 'dead flags off')
end
assert(TF.leader == TM[3] and CoopSolo.tag.active == 3, 'the girl who fell last leads')
assert(TF.AliveGirlCount == 3 and #REVIVED == 3, 'counted alive')
assert(TM[1].objOn == true, 'a girl hidden at her death is switched on')
local _, rv = sent('revive')
assert(rv.sResult == 'revived' and rv.nHp == 500 and rv.nMax == 1000 and rv.nGirl == 2 and rv.nBack == 3, 'revive reported')
assert(sent('revive girl') == 2, 'each other girl reported')
tick()
local nFin = sent('revive finish')
assert(nFin == 3, 'finish of each girl')
for i = 1, 3 do
  local pc = TM[i].playerController
  assert(pc.reviveEnds == 1 and pc.characterController.enabled == true and pc.navAgent.enabled == true, 'stock end ' .. i)
end
local _, arr = sent('revive arrive')
assert(arr and arr.bOk == true and arr.bLeader == true, 'she comes in as after a swap')
assert(TF.leader == TM[3] and CoopSolo.tag.active == 3 and TM[3].shown == true, 'on the field')
assert(DMG[3].nInvincible == 1, 'short guard on')
tick()
assert(DMG[3].nInvincible == 0, 'guard off')
-- She falls again with the team down: the run is lost as before (no second question).
for i = 1, 3 do TM[i].playerController.CurrHitPoint = 0; TM[i].playerController.IsDead = true end
TF.AliveGirlCount = 0
CoopSolo.OnGirlDeath()
assert(nAsk == 3 and TM[3].playerController.IsDead == true, 'one revive only')
-- The clear tells the server.
CoopSolo.OnStagePass(m)
local pass = nil
for _, s in ipairs(log.sent) do if s.cmd == 9602 then pass = s.tb end end
assert(pass and pass.nRevive == 1, 'clear carries nRevive')
-- Outside a solo run the hook does nothing.
m:OnLeave({})
assert(CoopSolo.run == nil)
CoopSolo.OnGirlDeath()
assert(nAsk == 3, 'no question outside a solo run')
return true
'''

# Team of three: all of them fight on the co-op team, the screens before the spawn, no assist.
TEAM_RUN = r'''
local m = Map.class
m:OnLoading({})
m:OnEnter()
assert(PVP[0].girl == 3 and PVP[1].girl == 7 and PVP[2].girl == 12, 'team copied into the co-op team')
assert(log.init.team == 4016 and log.init.girls == '3,7,12' and log.init.testCount == false, 'fight on the team')
assert(log.inits == 1 and log.updatePvp == nil and GM.IsTestFightCountOpen == false, 'one init, no stock copy')
assert(log.setData == nil and AD.destroyed == 1, 'no assist, a stale helper cleared')
assert(table.concat(log.seq, ',') == 'hud,spawn', 'screens before the spawn')
assert(PREFS[CoopSolo.LOADING_KEY] == 0, 'loading mark cleared once the stage is shown')
m:OnPass()
local p = log.sent[#log.sent]
assert(p.cmd == 9602 and p.tb.nFormationId == 2, 'clear sends the chosen team')
LuaCall.tbCMD[9602](9602, { nRet = 0, tbAward = {} })
assert(me.currentEquipSolutionId == 4016, 'fight team current after the run')
CoopSolo.Start({}, 3, 2)
assert(me.currentEquipSolutionId == 2, 'team screen opens on the last team')
return true
'''

# Fewer girls (set before Solo): -> (girls at InitFightingData, order, mark after the server's yes, mark after the
# map loaded, team flag).
TRIM_TEAM = r'''
local nGirls = ...
if nGirls < 3 then TEAM[2].girl = nil; TEAM[2].MainCharacterCard = nil end
if nGirls < 2 then TEAM[1].girl = nil; TEAM[1].MainCharacterCard = nil end
'''
FEW_GIRLS = r'''
local markBefore = PREFS[CoopSolo.LOADING_KEY] or 0
local m = Map.class
m:OnLoading({})
m:OnEnter()
return log.init.girls, table.concat(log.seq, ','), markBefore, PREFS[CoopSolo.LOADING_KEY] or 0,
       CoopSolo.run.bTeam and true or false
'''

# Fail-safe: mode 'init' (InitFightingData fails with the team), 'ui' (UI_Fight fails to open), 'spawn' (SpawnPlayer
# fails), 'always' (InitFightingData fails every time), 'none'. Each error reaches the server log as LuaCall 9604.
FAILSAFE = r'''
local mode = ...
local m = Map.class
local nInit, nSpawn, nUIFight = 0, 0, 0
local seq = {}
local realInit = Game.SingleFighting.Ins.InitFightingData
Game.SingleFighting.Ins.InitFightingData = function(self)
  nInit = nInit + 1
  realInit(self)
  if mode == 'always' or (mode == 'init' and nInit == 1) then error('init boom') end
end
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
local reports, steps = {}, {}
for i = nSent + 1, #log.sent do
  local s = log.sent[i]
  if s.cmd == 9604 and s.tb.sWhere == 'progress' then
    steps[#steps + 1] = s.tb.sStep .. '/' .. s.tb.nGirls
  elseif s.cmd == 9604 then
    reports[#reports + 1] = s.tb.sWhere .. ':' .. (tostring(s.tb.sError):match('(%a+ boom)') or '?')
  end
end
return ok, table.concat(reports, ';'), nInit, nSpawn, nUIFight, #log.started, PREFS[CoopSolo.LOADING_KEY],
       log.init and log.init.girls or '', table.concat(steps, ';'), table.concat(seq, ',')
'''

# A team run whose loading never ended (the app closed on the loading screen, no stage shown): the next Solo says so
# (message, report) and that run is girl 1 alone, no mark; the run after it has the team again.
HANG = r'''
assert(PREFS[CoopSolo.LOADING_KEY] == 1, 'loading mark')
local nBoxes = #log.boxes
CoopSolo.Start({}, 3, 2)
assert(#log.boxes == nBoxes + 1 and log.boxes[#log.boxes] == CoopSolo.TEAM_OFF_TEXT, 'team-off message')
assert(PREFS[CoopSolo.TEAM_OFF_KEY] == 1 and PREFS[CoopSolo.LOADING_KEY] == 0, 'team off, mark cleared')
local r = log.sent[#log.sent]
assert(r.cmd == 9604 and r.tb.sWhere == 'hang', 'hang reported')
local f = log.opened[#log.opened]
me.currentEquipSolutionId = 2
f.args[2]()
LuaCall.tbCMD[9601](9601, { nRet = 0, nId = 3, nDiff = 2 })
assert(PREFS[CoopSolo.LOADING_KEY] == 0, 'no loading mark with girl 1 alone')
local m = Map.class
m:OnLoading({})
m:OnEnter()
assert(log.init.girls == '3,-,-', 'girl 1 alone: ' .. log.init.girls)
assert(table.concat(log.seq, ',') == 'spawn,hud', 'order of releases 71-81')
assert(#log.started == 1, 'fight started')
assert(PREFS[CoopSolo.TEAM_OFF_KEY] == 0, 'girl 1 alone for one run only')
m:OnPass()
LuaCall.tbCMD[9602](9602, { nRet = 0, tbAward = {} })
nBoxes = #log.boxes
CoopSolo.Start({}, 3, 2)
assert(#log.boxes == nBoxes, 'no message again')
-- The run after it has the whole team again.
f = log.opened[#log.opened]
me.currentEquipSolutionId = 2
f.args[2]()
LuaCall.tbCMD[9601](9601, { nRet = 0, nId = 3, nDiff = 2 })
assert(CoopSolo.run.bTeam and CoopSolo.run.nGirls == 3 and PREFS[CoopSolo.LOADING_KEY] == 1, 'team again')
return true
'''

# A copy that fails at slot 2 (after a team run left girls 7 and 12 in the co-op team): reported, slots 2 and 3
# emptied, so the fight is girl 1 alone and no girl of the earlier run comes back.
SETTEAM_FAIL = r'''
assert(CoopSolo.SetFightTeam(4016, 2, true) == 3 and PVP[1].girl == 7 and PVP[2].girl == 12, 'team run')
TEAM[1].Copy = function() error('copy boom') end
local n = CoopSolo.SetFightTeam(4016, 2, true)
local r = log.sent[#log.sent]
return n == nil, PVP[0].girl, PVP[1].girl == nil and PVP[2].girl == nil, r.cmd == 9604 and r.tb.sWhere == 'fight team'
'''

# Marks of the assist releases 84-86 (other key names) are not read.
STALE_MARK = r'''
PREFS['CoopSoloAssistLoading2'] = 1
PREFS['CoopSoloAssistOff2'] = 1
PREFS['CoopSoloAssistLoading'] = 1
PREFS['CoopSoloAssistOff1'] = 1
local n = #log.boxes
CoopSolo.Start({}, 3, 2)
for i = n + 1, #log.boxes do assert(log.boxes[i] ~= CoopSolo.TEAM_OFF_TEXT, 'no team-off message') end
return CoopSolo.TeamAllowed()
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
-- Rec. of the team screen: a one-girl stage (Type 1) shows 3 x one player's BaseZDL; the stage row keeps BaseZDL.
assert(f.args[4].nBaseZDL == 3 * 2980 and CONF.nBaseZDL == 2980, 'team screen rec power')
assert(CoopSolo.RecPower(5810, 1) == 17430, 'rec power of a one-girl stage')
-- A team stage (Type 2, 3P9C: White Holiday 12 Normal, BaseZDL 12000) is one player's whole team: BaseZDL.
assert(CoopSolo.RecPower(12000, 2) == 12000, 'rec power of a team stage')
assert(CoopSolo.RecPower(12000, nil) == 12000 and CoopSolo.RecPower(nil, 1) == 0, 'rec power without a type')
PREFS[CoopSolo.TEAM_OFF_KEY] = 1
assert(CoopSolo.RecPower(5810, 1) == 5810, 'rec power of girl 1 alone')
PREFS[CoopSolo.TEAM_OFF_KEY] = nil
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
assert(log.setIsOnline == false and me.currentEquipSolutionId == 4016, 'fight team and task 38/0')
assert(log.loaded[1] == 4006 and #log.loaded == 1, 'map load')
assert(table.concat(log.pushed, ',') == 'UI_FightMode,UI_Raid,UI_LevelInfoRaid', 'stack')
assert(log.curmap[4] == 8 and log.curmap[5] == 4006, 'SetCurrMapId')
return CoopSolo.IsActive()
'''

# The 7th team slot of a stage (card gcg2#195): the stage's own team 4000 + id for ids 1-12, none above; the fight
# runs on the scratch team 4016 whichever team was chosen, and a run never writes into the stage's own team.
SLOT = r'''
assert(CoopSolo.SpecialTeamId(3) == 4003 and CoopSolo.SpecialTeamId(1) == 4001 and CoopSolo.SpecialTeamId(12) == 4012,
       'stage ids 1-12 have a team of their own')
assert(CoopSolo.SpecialTeamId(13) == nil and CoopSolo.SpecialTeamId(0) == nil and CoopSolo.SpecialTeamId(nil) == nil
       and CoopSolo.SpecialTeamId(103) == nil, 'later stage ids have none')
assert(CoopSolo.FightTeamId(3) == 4016 and CoopSolo.FightTeamId(10) == 4016 and CoopSolo.SpecialTeamId(3) ~= 4016,
       'the fight runs on the scratch team')
CoopSolo.Start({}, 3, 2)
local f = log.opened[#log.opened]
assert(f.args[4].CoopSoloTeamId == 4003 and f.args[4].Name == CONF.Name, 'slot team in the level config')
assert(CONF.CoopSoloTeamId == nil, 'the stage row is not changed')
-- The player picks the stage's own team (the 7th slot): the server gets it, the fight runs on the scratch team.
me.currentEquipSolutionId = 4003
f.args[2]()
local e = log.sent[#log.sent]
assert(e.cmd == 9601 and e.tb.nFormationId == 4003, 'enter call carries the slot team')
LuaCall.tbCMD[9601](9601, { nRet = 0, nId = 3, nDiff = 2 })
assert(CoopSolo.run.fightTeamId == 4016 and me.currentEquipSolutionId == 4016 and CoopSolo.lastTeamId == 4003,
       'fight on the scratch team, the slot team is the last team')
assert(PVP[0].girl == 3 and PVP[1].girl == 7 and PVP[2].girl == 12, 'the slot team is copied into the scratch team')
-- A copy never goes onto itself.
local before = PVP[0].girl
assert(CoopSolo.SetFightTeam(4016, 4016, true) == 0 and PVP[0].girl == before, 'no copy onto itself')
-- The next Solo of the stage opens on the slot team (the team screen reads me.currentEquipSolutionId).
CoopSolo.run = nil
CoopSolo.Start({}, 3, 2)
assert(me.currentEquipSolutionId == 4003, 'next Solo opens on the slot team')
return true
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
assert(log.boxes[#log.boxes]:find('not confirmed by the server yet'), 'fallback message')
assert(not log.boxes[#log.boxes]:find('not paid'), 'no claim that the run was not paid')
-- The server paid after all: the late answer opens the normal result.
LuaCall.tbCMD[9602](9602, { nRet = 0, tbAward = {} })
assert(#log.opened == n + 2 and log.opened[#log.opened].name == 'UI_MissionSuccess', 'late answer shows the result')
LuaCall.tbCMD[9602](9602, { nRet = 0, tbAward = {} })
return #log.opened == n + 2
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


def team_runtime(pvp_client, online, girls=3):
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(TEAM_HARNESS)
    lua.execute(TRIM_TEAM, girls)
    lua.execute(SOLO)
    lua.execute(text(online))
    return lua


def replay_team(pvp_client, online):
    """Team 2 with three girls: all three fight."""
    return team_runtime(pvp_client, online).execute(TEAM_RUN)


# UI_Formation:OnOpen up to the team name loop and the choice of the first team (the part that decides the 7th slot),
# run as the script text holds it, on a screen whose other methods are recorded.
FORMATION_HARNESS = r'''
view = {}
tbFormationIcon = {}
Sprite = function(x) return x end
UIText = function(k) return k end
ActivitiesLogic = { ActivityType = { Bounty = 1, Pvp = 8, Club = 3, RemakeActivity = 20, WarChessTower = 21 } }
PvpCommon = { PvpSingleType = 1 }
ChallengeLogic = {}
FormationCommon = { MaxTeamCount = 6, CheckTeamId = function() return true end }
Online = { FightConfig = { SolutionBegin = 4000 } }
UI = { IsOpen = function() return false end, IsPoping = function() return false end, bPoping = false }
Game = { EquipManagerLocal = { Is_GirlTest = function() return false end } }
me = { currentEquipSolutionId = 1 }
'''

FORMATION_OPEN = r'''
local function Open(nCurrent, conf)
  me.currentEquipSolutionId = nCurrent
  local calls, active = {}, {}
  local s = setmetatable({ MaxTeamNum = 7, TeamBtnList = {} }, { __index = view })
  for i = 1, 7 do s.TeamBtnList[i] = { gameObject = { SetActive = function(_, v) active[i] = v end } } end
  for _, name in ipairs({ 'CheckCurMode', 'CheckPldgeType', 'SingleReset', 'InitSPTeam', 'ChangeSpTeamName',
                          'ShowSpTeam', 'SetSprite' }) do s[name] = function() end end
  s.DoChangeName = function(_, _, i) calls[#calls + 1] = 'name' .. tostring(i) end
  s.SetTeamId = function(_, id) calls[#calls + 1] = 'set' .. id end
  s.Change = function(_, id) calls[#calls + 1] = 'change' .. id end
  s.Update = function() calls[#calls + 1] = 'update' end
  view.OnOpen(s, nil, function() end, 8, conf, conf.Name)
  return table.concat({ tostring(s.nLevelTeamId), tostring(s.LevelTeamName), tostring(s.MaxShowTeamNum),
                        tostring(active[7]), tostring(s.Single), table.concat(calls, '/') }, '|')
end
local own = { nType = 0, Name = 'Psionic', CoopSoloTeamId = 4003 }
local event = { nType = 0, Name = 'Darwin' }
return Open(3, own), Open(4003, own), Open(4005, own), Open(3, event)
'''


def formation_segment(script):
    """The text of UI_Formation:OnOpen from its head to the loop over the girls (a complete function)."""
    t = text(script)
    start = t.index('function view:OnOpen(')
    end = t.index('\tfor _, info in pairs(self.tbLeft.tbGirl) do', start)
    return t[start:end] + 'end\n'


def replay_formation(script):
    lua = LuaRuntime()
    lua.execute(FORMATION_HARNESS)
    lua.execute(formation_segment(script))
    return tuple(lua.execute(FORMATION_OPEN))


NAMES7 = 'name1/name2/name3/name4/name5/name6/name7'


def check_formation(stock_script, patched_script):
    # Stock: a solo stage config has no 7th slot (6 teams, slot 7 hidden); the first team is the chosen one.
    stock = replay_formation(stock_script)
    assert stock[0] == 'nil|nil|6|false|nil|name1/name2/name3/name4/name5/name6/change3', stock
    patched = replay_formation(patched_script)
    # Slot 7: the stage's team and name, 7 teams shown; opens on the chosen team 3, on the slot team after a run
    # with it, and on team 1 (stock Change) when the last run used another stage's slot team.
    assert patched[0] == '4003|Psionic|7|true|nil|%s/change3' % NAMES7, patched
    assert patched[1] == '4003|Psionic|7|true|nil|%s/set4003' % NAMES7, patched
    assert patched[2] == '4003|Psionic|7|true|nil|%s/change4005' % NAMES7, patched
    # A stage with no slot team (event stages): as before.
    assert patched[3] == stock[3] == 'nil|nil|6|false|nil|name1/name2/name3/name4/name5/name6/change3', patched
    return {'stockHasNoSlot': True, 'slotShownWithName': True, 'opensOnLastTeam': True, 'eventStageUnchanged': True}


def replay_slot(pvp_client):
    """The stage's own team in the 7th slot; the fight runs on the scratch team."""
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(TEAM_HARNESS)
    return lua.execute(SLOT)


def replay_tag(pvp_client, online, no_func):
    """Tag team on the fight team of three; no_func: ChangeLeader cannot take the Lua filter."""
    return team_runtime(pvp_client, online).execute(TAG, no_func)


def replay_revive(pvp_client, online):
    """One free revive per solo run: asked first, the whole team back, reported, passed on with the clear."""
    return team_runtime(pvp_client, online).execute(REVIVE)


def replay_tag_fail(pvp_client, online):
    return tuple(team_runtime(pvp_client, online).execute(TAG_FAIL))


def replay_tag_wait(pvp_client, online):
    return tuple(team_runtime(pvp_client, online).execute(TAG_WAIT))


def replay_few_girls(pvp_client, online, girls):
    return tuple(team_runtime(pvp_client, online, girls).execute(FEW_GIRLS))


def replay_failsafe(pvp_client, online, mode):
    """-> (loaded, reports, InitFightingData calls, SpawnPlayer calls, UI_Fight opens, fights started, loading mark
    after the map OnEnter (OnReady never runs in a solo run), girls at the last InitFightingData, progress steps,
    order of UI_HUD and SpawnPlayer)."""
    return tuple(team_runtime(pvp_client, online).execute(FAILSAFE, mode))


def replay_hang(pvp_client, online):
    return team_runtime(pvp_client, online).execute(HANG)


def replay_setteam_fail(pvp_client):
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(TEAM_HARNESS)
    return tuple(lua.execute(SETTEAM_FAIL))


def replay_stale_mark(pvp_client):
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(TEAM_HARNESS)
    return lua.execute(STALE_MARK)


def replay_report_cut(pvp_client):
    lua = runtime()
    lua.execute(text(pvp_client))
    return tuple(lua.execute(REPORT_CUT))


def replay_no_leader(pvp_client):
    lua = runtime()
    lua.execute(text(pvp_client))
    lua.execute(TEAM_HARNESS)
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
    assert g.POWER_NEW in text(patched['UI_LevelInfoRaid.lua']) and g.POWER_OLD not in text(patched['UI_LevelInfoRaid.lua'])
    stock_fight = replay_fight(patched['PvpClient.lua'], stock['Online.lua'])
    # Stock: the diagnostic message boxes, the stock strength, the team HUD and UI_PVPSuccess.
    assert stock_fight[3] > 0 and stock_fight[1] == 804 and stock_fight[4] is True, stock_fight
    assert stock_fight[7] == 'UI_PVPSuccess', stock_fight
    fight = replay_fight(patched['PvpClient.lua'], patched['Online.lua'])
    expected = (True, 20804, 450, 0, False, 9602, 7, 'UI_MissionSuccess', 5, 'Psionic Area',
                'UI_MissionFailed', 9603, 'Psionic Area', False)
    assert fight == expected, fight
    assert replay_no_answer(patched['PvpClient.lua'], patched['Online.lua']) is True
    team = check_team(patched['PvpClient.lua'], patched['Online.lua'])
    slot = check_formation(stock['UI_Formation.lua'], patched['UI_Formation.lua'])
    assert 'gcg2 coop solo slot' in text(patched['UI_Formation.lua'])
    assert g.SLOT_RENAME_NEW in text(patched['UI_Formation.lua'])
    return {'noAnswerFallbackOnce': True, 'team': team, 'teamSlot': slot,
            'levelInfoStockCreateTeamCalls': 2, 'levelInfoPatchedSolo': [3, 2],
            'stockOnlineMessageBoxes': stock_fight[3], 'stockWinScreen': stock_fight[7],
            'soloStrength': fight[1], 'soloTime': fight[2], 'soloMessageBoxes': fight[3],
            'soloWinScreen': fight[7], 'soloLossScreen': fight[10]}


def check_team(pvp_client, online):
    assert replay_team(pvp_client, online) is True
    assert replay_slot(pvp_client) is True
    # (girls at InitFightingData, order, mark after the server's yes, mark after the map, team flag)
    three = replay_few_girls(pvp_client, online, 3)
    two = replay_few_girls(pvp_client, online, 2)
    one = replay_few_girls(pvp_client, online, 1)
    assert three == ('3,7,12', 'hud,spawn', 1, 0, True), three
    assert two == ('3,7,-', 'hud,spawn', 1, 0, True), two
    assert one == ('3,-,-', 'spawn,hud', 0, 0, True), one
    sent, box = replay_no_leader(pvp_client)
    assert sent == 0 and 'slot 1' in box, (sent, box)
    # (loaded, reports, inits, spawns, UI_Fight opens, started, loading mark, girls, progress, order)
    assert replay_tag(pvp_client, online, False) is True
    assert replay_tag(pvp_client, online, True) is True
    assert replay_revive(pvp_client, online) is True
    assert replay_tag_fail(pvp_client, online) == (True, True, 3, True, False, True)
    wait = replay_tag_wait(pvp_client, online)
    assert wait == (True, True, True), wait
    none = replay_failsafe(pvp_client, online, 'none')
    assert none == (True, '', 1, 1, 2, 1, 0, '3,7,12', 'tag on/3;init done/3;stage shown/3', 'hud,spawn'), none
    init = replay_failsafe(pvp_client, online, 'init')
    assert init == (True, 'team:init boom', 2, 1, 2, 1, 0, '3,-,-', 'init done/1;stage shown/1', 'spawn,hud'), init
    ui = replay_failsafe(pvp_client, online, 'ui')
    assert ui == (True, 'fight screens:ui boom', 2, 1, 3, 1, 0, '3,-,-', 'init done/1;stage shown/1',
                  'hud,spawn'), ui
    # SpawnPlayer may have spawned girls already: no second spawn; reported, loading stops, the mark stays.
    spawn = replay_failsafe(pvp_client, online, 'spawn')
    assert spawn == (False, 'spawn:spawn boom;load:spawn boom', 1, 1, 1, 0, 1, '3,7,12', '', 'hud,spawn'), spawn
    always = replay_failsafe(pvp_client, online, 'always')
    assert always == (False, 'team:init boom;load:init boom', 2, 0, 0, 0, 1, '3,-,-', '', ''), always
    assert replay_hang(pvp_client, online) is True
    assert replay_setteam_fail(pvp_client) == (True, 3, True, True)
    assert replay_stale_mark(pvp_client) is True
    assert replay_report_cut(pvp_client) == (1999, True)
    return {'oneFreeRevivePerRun': True, 'tagTeamSwapCooldownSkill': True, 'tagTeamFallenGirlOut': True, 'tagStartFailureShowsGirls': True, 'tagSkillListWait30': True,
            'latePassAnswerShowsResult': True, 'leaderByHandWithoutFunc': True,
            'wholeTeamFights': True, 'teamOfTwo': True, 'girlOneAloneOldOrder': True, 'emptySlot1Refused': True,
            'failSafeInit': True, 'failSafeScreens': True, 'spawnErrorStops': True, 'loadErrorReported': True,
            'unfinishedLoadGirlOneAloneOneRun': True, 'failedCopyEmptiesSlots': True, 'oldMarksIgnored': True}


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
    check_team(s['PvpClient.lua'], s['Online.lua'])
    # UI_Formation of the bundle also holds the other recipes (gameplay fixes, duplicate guard, team names).
    assert 'gcg2 coop solo slot' in text(s['UI_Formation.lua']) and g.SLOT_RENAME_NEW in text(s['UI_Formation.lua'])
    slot = replay_formation(s['UI_Formation.lua'])
    assert slot[0].startswith('4003|Psionic|7|true|nil|') and slot[1].endswith('/set4003'), slot
    return True


def run_settings(source):
    """Build the solo strength rows on a released setting.u and check them. -> (encoded, proof)."""
    encoded, proof = g.build(source)
    check_settings(source, encoded)
    return encoded, proof


def check_settings(source, encoded):
    """source: setting.u before the recipe; encoded: a setting.u built from it (this recipe alone, or
    patch_settings.build with it). BaseStrength holds the stock rows unchanged plus one solo row per co-op
    strength id: HP / 4, attack x 2, every other field of the stock row."""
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
        assert solo['Attack'][0::2] == base['Attack'][0::2]
        for atk, atk2 in zip(base['Attack'][1::2], solo['Attack'][1::2]):
            assert atk2 == max(1, atk * 2), (sid, atk, atk2)
        for f in ('Defence', 'CritRate', 'AddMoveSpeedRate', 'ContainingEnergy', 'Break', 'ID'):
            assert solo[f] == base[f], (sid, f)
    return {'soloRows': len(g.SOLO_STRENGTH), 'stockRowsUnchanged': n, 'hpFactor': '%d/%d' % g.HP_FACTOR,
            'attackFactor': '%d/%d' % g.ATTACK_FACTOR}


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
