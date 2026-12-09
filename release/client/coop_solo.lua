-- ======================================================================
-- CoopSolo (patch_coop_solo.py): solo runs of the Coordinated Attack (co-op) stages.
-- Every official room server is shut down, so the level info screen of a co-op stage starts the
-- stage on this phone: one player, no matchmaking. The team screen shows the player's own teams. The
-- chosen team fights as a tag team: one girl on the field, the others benched; the HUD Support button
-- swaps the next girl in, she casts her skill on arrival, and the swap cools down as long as that skill;
-- each girl keeps her own HP; when the girl on the field falls the next one comes in, a fallen girl is out.
-- The local server checks the run (LuaCall 9601), pays it (9602) or closes it (9603). Enemies use the solo
-- strength rows of setting.u (HP x1/4, attack x1.5, see patch_coop_solo.py); the time limit is x1.5.
--
-- The fight runs on a scratch co-op team (SCRATCH_TEAM, 4016): the chosen team is copied into it before the
-- map loads (CardGroup:Copy per slot). The stage's own team (SolutionBegin + stage id, the 7th slot of the
-- team screen, SpecialTeamId) is one the player edits and keeps, so no run writes into it. SingleFighting:
-- InitFightingData takes every slot of the current team that holds a girl and a weapon
-- (GameMode.MaxFightingDataCount is 6 unless the developer test count is on). With the team, the fight
-- screens (UI_Fight, UI_HUD, UI_CutIn) open before SpawnPlayer, as Chapter.lua does.
-- Source: libil2cpp.so of Remake 0.1.3 (SingleFighting.InitFightingData, get_MaxFightingDataCount,
-- CanSwitchGirl, SingleUIInterface..ctor, CardGroup.Copy; notes in the C# repo .local/coop-solo/assist/).
--
-- Fail-safe: every error while the fight is set up goes to the local server's log (LuaCall 9604, logged as
-- "lua.unhandled"), with the loading steps. An error in InitFightingData or the fight screens with the
-- team is followed by a setup with girl 1 alone, as releases 71-81 ran it. An error in SpawnPlayer stops
-- the loading (a second spawn could put girls in twice). A team run that never finished loading (the app
-- was closed on the loading screen) makes the next run girl 1 alone, with a message; the run after it has the
-- team again.
-- ======================================================================
CoopSolo = {};
CoopSolo.CMD_ENTER = 9601;
CoopSolo.CMD_PASS = 9602;
CoopSolo.CMD_FAIL = 9603;
CoopSolo.CMD_REPORT = 9604;
CoopSolo.TIME_FACTOR = 1.5;
CoopSolo.STRENGTH_BASE = 20000;
CoopSolo.TEAM_SIZE = 3;
-- The team a run fights on (a stock team id, the one PvpCommon.CheckSolutionId falls back to). Never a team id
-- of SpecialTeamId.
CoopSolo.SCRATCH_TEAM = 4016;
-- Stage ids 1-12 have a team of their own in the 7th slot of the team screen: SolutionBegin + id (4001-4012,
-- the stock co-op team ids; FormationCommon.tbTeamId lists them). Later stage ids (event stages) have none.
CoopSolo.SPECIAL_MAX_ID = 12;
-- The strength ids that have a solo row in setting.u (same list as patch_coop_solo.SOLO_STRENGTH).
CoopSolo.SOLO_STRENGTH = {};
for _, id in ipairs({ --[[SOLO_STRENGTH]] }) do CoopSolo.SOLO_STRENGTH[id] = true end
CoopSolo.LABEL = 'Solo';

function CoopSolo.IsActive()
	return CoopSolo.run ~= nil and not Online.FightConfig.IsOnline;
end

function CoopSolo.Strength(nStrength)
	if CoopSolo.SOLO_STRENGTH[nStrength] then
		return CoopSolo.STRENGTH_BASE + nStrength;
	end
	return nStrength;
end

function CoopSolo.LevelTime(nTime)
	local run = CoopSolo.run;
	local conf = run and PvpCommon:GetConfig(run.nId, run.nDiff);
	if conf and conf.nLevelTime and conf.nLevelTime > 0 then nTime = conf.nLevelTime end
	return math.floor(nTime * CoopSolo.TIME_FACTOR);
end

-- The server's answers come back through LuaCall:Dispatcher by sCmd.
function CoopSolo.Register()
	LuaCall.tbCMD[CoopSolo.CMD_ENTER] = function(_, tbParam) CoopSolo.OnEnter(tbParam) end;
	LuaCall.tbCMD[CoopSolo.CMD_PASS] = function(_, tbParam) CoopSolo.OnPass(tbParam) end;
	LuaCall.tbCMD[CoopSolo.CMD_FAIL] = function() end;
end

local function Message(sText)
	Game.MessageBox.Simple(sText);
end

-- Level info screen (UI_LevelInfoRaid): Create Team becomes Solo; Quick Match and Public go.
function CoopSolo.SetupLevelInfo(view)
	local btnJoin = view:Find('Panel/Bottom/BtnJoin');
	if btnJoin then btnJoin.gameObject:SetActive(false) end
	if view.toggleAccess then view.toggleAccess.gameObject:SetActive(false) end
	local txt = view:GetComponent('Text', 'Panel/Bottom/BtnCreat/Text');
	if txt then txt.text = CoopSolo.LABEL end
end

CoopSolo.HINT_KEY = 'CoopSoloTagHint';
CoopSolo.HINT = 'Solo: one girl of your team is on the field. Tap Support to swap the next girl in: she uses '
	.. 'her skill when she arrives, and Support then cools down. When the girl on the field falls, the next '
	.. 'one comes in, and the fallen girl is out.';

local function Copy(t)
	local c = {};
	for k, v in pairs(t) do c[k] = v end
	return c;
end

local function GetPref(sKey)
	local ok, n = pcall(function() return U3D.PlayerPrefs.GetInt(sKey, 0) end);
	return ok and n or 0;
end

-- Saved at once: the app may be closed on the loading screen, before Unity writes its prefs.
local function SetPref(sKey, n)
	pcall(function() U3D.PlayerPrefs.SetInt(sKey, n) end);
	pcall(function() U3D.PlayerPrefs.Save() end);
end

-- An error of a solo run goes to the phone's server log: the server logs a LuaCall it does not know with
-- its parameters ("lua.unhandled", command 9604) and sends no answer. Logcat keeps only minutes.
function CoopSolo.Report(sWhere, err)
	local sErr = tostring(err);
	-- At most 2000 bytes, without half a UTF-8 character at the cut (the server parses the JSON).
	if #sErr > 2000 then sErr = (string.sub(sErr, 1, 2000):gsub('[\192-\255][\128-\191]*$', '')) end
	pcall(function() Game.Logger.Error('[CoopSolo] ' .. sWhere .. ': ' .. sErr) end);
	pcall(function()
		LuaCall:CallServer(CoopSolo.CMD_REPORT, { sWhere = sWhere, sError = sErr });
	end);
end

-- The loading steps of a solo run in the same log (sWhere 'progress'): the girls in the fight after Init,
-- then the stage shown (Online.lua, after the base OnEnter hid the loading screen). A loading that stops with
-- no error shows the last step.
function CoopSolo.Progress(sStep)
	local run = CoopSolo.run;
	local nGirls = run and run.nGirls or 0;
	pcall(function()
		LuaCall:CallServer(CoopSolo.CMD_REPORT, { sWhere = 'progress', sStep = sStep, nGirls = nGirls });
	end);
end

-- A run with two or three girls marks its loading (OnEnter) and clears the mark when the stage is shown
-- (Online.lua, after the base OnEnter) or ends. A mark still set at the next Solo means the app was closed on
-- the loading screen: that next run is girl 1 alone (TEAM_OFF_KEY, used up by the run), the one after it has the
-- team again. Change both key names when a release changes the team setup, so a mark of an older release is
-- not read.
CoopSolo.LOADING_KEY = 'CoopSoloTeamLoading';
CoopSolo.TEAM_OFF_KEY = 'CoopSoloTeamOff';
CoopSolo.TEAM_OFF_TEXT = 'The last solo run with your whole team did not finish loading, so girl 1 of the team '
	.. 'fights alone in this run. The next run has the whole team again.';

function CoopSolo.TeamAllowed()
	return GetPref(CoopSolo.TEAM_OFF_KEY) ~= 1;
end

-- Recommended power of a solo run, in the same unit as the team power of the team screen (the team total).
-- Pvp/Levels.txt Type (nType): 1 = 3P3C, one girl per player: BaseZDL is one girl's power (the stock room checks
-- the room total BaseZDL * 3, UI_CreateTeam:CheckZDL), and a solo run brings three girls: BaseZDL * 3 (girl 1
-- alone: BaseZDL). 2 = 3P9C, three girls per player: BaseZDL is already one player's whole team: BaseZDL.
-- Other types: BaseZDL. The fight keeps BaseZDL (Online.lua, Game.GameMode.BaseZDL).
CoopSolo.ONE_GIRL_TYPE = 1;
function CoopSolo.RecPower(nBase, nType)
	nBase = tonumber(nBase) or 0;
	if tonumber(nType) == CoopSolo.ONE_GIRL_TYPE and CoopSolo.TeamAllowed() then
		return nBase * CoopSolo.TEAM_SIZE;
	end
	return nBase;
end

function CoopSolo.MarkLoaded()
	if GetPref(CoopSolo.LOADING_KEY) == 1 then SetPref(CoopSolo.LOADING_KEY, 0) end
end

local function CheckLastLoad()
	if GetPref(CoopSolo.LOADING_KEY) ~= 1 then return end
	SetPref(CoopSolo.LOADING_KEY, 0);
	SetPref(CoopSolo.TEAM_OFF_KEY, 1);
	CoopSolo.Report('hang', 'the last solo team run did not finish loading: the next run is girl 1 alone');
	Game.MessageBox.Simple(CoopSolo.TEAM_OFF_TEXT);
end

-- Once per install: how the team works in a solo run.
local function ShowHint()
	if GetPref(CoopSolo.HINT_KEY) == 1 then return end
	Game.MessageBox.Simple(CoopSolo.HINT);
	SetPref(CoopSolo.HINT_KEY, 1);
end

-- Tap on Solo: the player's teams (UI_Formation, level type Pvp), then Fight -> Enter.
-- The stage row goes in with nType 0: nType 1 (3P3C) makes the team screen the locked one-girl
-- co-op team (UI_Formation "Single").
-- tbBack (optional): the screens to come back to after the fight, { {name, arg}, ... } from the bottom
-- (an online event screen, OnlineEvents.Solo); nil: the co-op list, then this stage's level info.
function CoopSolo.Start(view, nId, nDiff, tbBack)
	local conf = PvpCommon:GetConfig(nId, nDiff);
	if not conf then return end
	if not OPEN_PVP_DEBUG and not PvpCommon:IsOpenWeek(nId) then
		PvpClient:TipBackHome();
		return
	end
	local mapId = CS.Online.FightInterface.LevelIdxToMapId(nId, nDiff);
	if not PvpCommon:LevelIsUnlock(mapId) then
		ShowMsgByKey('ui.UI_Activities.Lock');
		return
	end
	if not PlayerLogic:CheckVigour(view, conf.Vigour) then
		return
	end
	CoopSolo.pending = { nId = nId, nDiff = nDiff, mapId = mapId, back = tbBack };
	-- The team screen opens on me.currentEquipSolutionId; after a run that is the co-op team (above 6), which
	-- the screen would turn into team 1. Open it on the team of the last run instead.
	if CoopSolo.lastTeamId then me.currentEquipSolutionId = CoopSolo.lastTeamId end
	local formConf = Copy(conf);
	formConf.nType = 0;
	formConf.nBaseZDL = CoopSolo.RecPower(conf.nBaseZDL, conf.nType);
	-- The team screen's 7th slot (patch_coop_solo.py, UI_Formation:OnOpen): this stage's own team, named like the stage.
	formConf.CoopSoloTeamId = CoopSolo.SpecialTeamId(nId);
	UI.CloseAndOpen('UI_Formation', nil, function() CoopSolo.Enter() end,
		ActivitiesLogic.ActivityType.Pvp, formConf, conf.Name);
	CheckLastLoad();
	if CoopSolo.TeamAllowed() then ShowHint() end
end

-- The team the player chose on the team screen (one of the six own teams).
function CoopSolo.TeamId()
	return me.currentEquipSolutionId;
end

-- The team the fight runs on (the chosen team is copied into it).
function CoopSolo.FightTeamId(nId)
	return PvpCommon.CheckSolutionId(CoopSolo.SCRATCH_TEAM);
end

-- The stage's own team, the 7th slot of the team screen; nil for a stage that has none.
function CoopSolo.SpecialTeamId(nId)
	if not nId or nId < 1 or nId > CoopSolo.SPECIAL_MAX_ID then return nil end
	local nTeam = Online.FightConfig.SolutionBegin + nId;
	if nTeam == CoopSolo.SCRATCH_TEAM or not FormationCommon:CheckTeamId(nTeam) then return nil end
	return nTeam;
end

-- The chosen team into the co-op team: every slot (bTeam) or girl 1 alone. A filled slot is copied with
-- CardGroup:Copy (girl, weapon, support cards, runes), an empty one is cleared. The stock
-- EquipManager.GetSingleSolution copies girl 1 only into an empty co-op team (and strips the runes).
-- EquipManager.GetEquipSolution makes a missing team. Local only: the server never reads this team (LuaCall
-- 9601/9602 take the chosen team id). -> number of girls in the fight team, or nil on an error.
function CoopSolo.SetFightTeam(nFightId, nTeamId, bTeam)
	local nGirls = 0;
	-- Never copy a team onto itself (the scratch team is no team of the screen; this keeps it so).
	if nFightId == nTeamId then return 0 end
	local ok, err = pcall(function()
		local src = Game.EquipManager.GetEquipSolution(nTeamId);
		local dst = Game.EquipManager.GetEquipSolution(nFightId);
		for i = 0, CoopSolo.TEAM_SIZE - 1 do
			local g = src:GetGroup(i);
			if (i == 0 or bTeam) and g.MainCharacterCard ~= nil then
				g:Copy(dst:GetGroup(i));
				nGirls = nGirls + 1;
			else
				dst:GetGroup(i):Clear();
			end
		end
	end);
	if not ok then
		CoopSolo.Report('fight team', err);
		-- No girl of an earlier run stays in slots 2 and 3: the fight goes on with girl 1 alone.
		pcall(function()
			local dst = Game.EquipManager.GetEquipSolution(nFightId);
			for i = 1, CoopSolo.TEAM_SIZE - 1 do dst:GetGroup(i):Clear() end
		end);
		return nil;
	end
	return nGirls;
end

-- Girl 1 of the team must be set: she goes in first.
local function HasLeader(nTeamId)
	local ok, has = pcall(function()
		local sol = Game.EquipManager.GetEquipSolution(nTeamId);
		local g = sol and sol:GetGroup(0);
		return g ~= nil and g.MainCharacterCard ~= nil;
	end);
	return not ok or has;
end

function CoopSolo.Enter()
	local p = CoopSolo.pending;
	if not p then return end
	p.teamId = CoopSolo.TeamId();
	if not HasLeader(p.teamId) then
		Message('Put a girl in slot 1 of the team: she goes in first.');
		return
	end
	CoopSolo.Register();
	LuaCall:CallServer(CoopSolo.CMD_ENTER,
		{ nId = p.nId, nDiff = p.nDiff, nFormationId = p.teamId }, 5);
end

function CoopSolo.OnEnter(tbParam)
	local p = CoopSolo.pending;
	if not p then return end
	-- A refusal keeps the pending run: the team screen stays open and Fight asks again.
	if not tbParam or (tbParam.nError and tbParam.nError ~= 0) then
		local nError = tbParam and tbParam.nError or 0;
		if nError == 3 then
			ShowMsgByKey('ui.Error.20014');
		elseif nError == 2 then
			ShowMsgByKey('ui.UI_Activities.Lock');
		else
			Message('This stage cannot be played now.');
		end
		return
	end
	CoopSolo.pending = nil;
	local conf = PvpCommon:GetConfig(p.nId, p.nDiff);
	CoopSolo.run = p;
	PvpCommon:SetIsOnline(false);
	Online.FightConfig._isOnline = false;
	Online.FightConfig._isServer = false;
	Online.FightConfig.MapId = p.mapId;
	PvpClient.nChapter = 500;
	PvpClient.nIndex = p.nId;
	PvpClient.nDiff = p.nDiff;
	PvpClient.Reward = {};
	CoopSolo.lastTeamId = p.teamId;
	p.fightTeamId = CoopSolo.FightTeamId(p.nId);
	p.bTeam = CoopSolo.TeamAllowed();
	if not p.bTeam then SetPref(CoopSolo.TEAM_OFF_KEY, 0) end
	p.nGirls = CoopSolo.SetFightTeam(p.fightTeamId, p.teamId, p.bTeam) or 0;
	me.currentEquipSolutionId = p.fightTeamId;
	if p.bTeam and p.nGirls > 1 then SetPref(CoopSolo.LOADING_KEY, 1) end
	ActivitiesLogic.CurActivityType = ActivitiesLogic.ActivityType.Pvp;
	-- bActivity = true (UI_MissionFailed reads levelinfo.nMapID otherwise) and the exp snapshot that
	-- UI_MissionSuccess:UpdateExp compares with (LevelManager:UpdatePlayerInfo).
	LevelManager:SetCurrMapId(0, 0, 0, ActivitiesLogic.ActivityType.Pvp, conf.MapId);
	-- Back from the fight: the screens of tbBack, or the co-op list, then this stage's level info.
	UI.ClearStack();
	UI.CloseAll();
	if p.back then
		for _, s in ipairs(p.back) do UI.PushStack(s[1], s[2]) end
	else
		UI.PushStack('UI_FightMode');
		UI.PushStack('UI_Raid');
		UI.PushStack('UI_LevelInfoRaid', conf);
	end
	Map.LoadById(conf.MapId);
end

-- ---------------------------------------------------------------- the fight setup (Online.lua Init)

-- The fight team becomes girl 1 alone and the fight data are made again (no girl is spawned yet;
-- InitFightingData makes a new local room and fight data list, Fight.InitLocal).
local function GirlOneAlone(bInitData)
	local run = CoopSolo.run;
	run.bTeam = false;
	run.nGirls = CoopSolo.SetFightTeam(run.fightTeamId, run.teamId, false) or 0;
	if bInitData then Game.SingleFighting.Ins:InitFightingData(); end
end

-- Inside the loading: the fight data, the fight screens (fnOpenScreens: UI_Fight, UI_HUD, UI_CutIn) and the
-- spawn of the girls. No assist: a helper girl left from a chapter stage is cleared (AssistData.OnDestroy).
-- With two or three girls the screens open BEFORE SpawnPlayer, as Chapter.lua does (Enter: UI_Fight, UI_HUD,
-- UI_CutIn, then SpawnPlayer; SpawnPlayer -> SingleUIInterface..ctor fills the HUD per team member). Girl 1
-- alone keeps the order of releases 71-81 (SpawnPlayer, then the screens).
-- Errors with the team: one in InitFightingData or the screens is reported and the fight is set up again with
-- girl 1 alone; one in SpawnPlayer is reported and stops the loading (girls may be spawned already); the loading
-- mark then stays, so the next run is girl 1 alone. bInitData: Online.FightInterface is not set up (always
-- so in a solo run).
function CoopSolo.InitFight(bInitData, fnOpenScreens)
	local run = CoopSolo.run;
	pcall(function() Game.AssistData.OnDestroy() end);
	local bTeam = run ~= nil and run.bTeam and run.nGirls > 1;
	if not bTeam then
		if bInitData then Game.SingleFighting.Ins:InitFightingData(); end
		Game.GameMode.instance:SpawnPlayer();
		fnOpenScreens();
		return
	end
	local ok, err = pcall(function()
		if bInitData then Game.SingleFighting.Ins:InitFightingData(); end
	end);
	if not ok then
		CoopSolo.Report('team', err);
		GirlOneAlone(bInitData);
		Game.GameMode.instance:SpawnPlayer();
		fnOpenScreens();
		return
	end
	ok, err = pcall(fnOpenScreens);
	if not ok then
		CoopSolo.Report('fight screens', err);
		pcall(function() UI.Close('UI_Fight') end);
		pcall(function() UI.Close('UI_HUD') end);
		GirlOneAlone(bInitData);
		fnOpenScreens();
		Game.GameMode.instance:SpawnPlayer();
		return
	end
	ok, err = pcall(function() Game.GameMode.instance:SpawnPlayer() end);
	if ok then return end
	CoopSolo.Report('spawn', err);
	error(err, 0);
end

-- ---------------------------------------------------------------- tag team: one girl on the field
-- Alex 2026-12-03: one girl on the field at a time; the Support button swaps the next girl in, she casts her skill
-- on arrival, the swap has its own cooldown as long as that skill's cooldown; when the girl on the field falls the
-- next one comes in, a fallen girl stays out. The stock team puts every member on the field (the leader is the
-- girl the player controls, the others fight on their own), and its girl-switch path is a stub
-- (UIFightInterface.ApplySwitchGirl -> OnSwitchGirl only logs). Stock parts used (libil2cpp of 0.1.3):
-- TeamFighting:SetMemberEnabled(member, show, kill) hides a member (GameObject off, HUD HideGirl) or shows her at
-- the leader's position, and moves AliveGirlCount by one; TeamFighting:ChangeLeader(filter) makes the first living
-- member the filter accepts the leader (SetAutoMoveDirty, leader, UI_Fight.SetSkillMoveInfo(data.tacticalSkill2));
-- OnGirlDeath calls ChangeLeader(nil) when the leader falls; UI_Fight.GetSkills() lists one skill button per girl
-- (FightSkillAim.skill = GirlSkill: skillId, maxCD); UI_Fight.BanSkillByID / OpenSkillByID / OnUseSkillByIdx.
CoopSolo.TAG_TICK = 0.1;
CoopSolo.TAG_WAIT_TICKS = 30;
CoopSolo.SWAP_MIN_CD = 5;   -- seconds, when the arriving girl's skill has no cooldown [INFER]
-- Seconds after an arrival: the state reports. The first one is after the cast tries (0.2 s + 5 x 0.25 s); the second
-- and third ones only while her stick is still dead.
CoopSolo.STATE_TIMES = { 1.6, 4.0, 9.0 };
CoopSolo.STATE_MAX = 40;    -- arrival state reports per run
-- A girl the stick cannot move (CoopSolo.WatchStick): seconds of a held stick with no step before each stock repair
-- (1 = RecoveryNormalState again, 2 = ResetState); after the last one and STUCK_RETRY more seconds the ladder starts
-- again. A step is STUCK_STEP metres in one tick (she runs about 0.4 m per tick [INFER]); the stick is held when its
-- knob is STUCK_STICK UI units off the centre (FightJoystick.GetMoveOffset, the knob's anchoredPosition, which the pad
-- moves too through SetMoveOffset).
CoopSolo.STUCK_STEPS = { 1.5, 4.0 };
CoopSolo.STUCK_RETRY = 6;
CoopSolo.STUCK_STEP = 0.03;
CoopSolo.STUCK_STICK = 15;
CoopSolo.STUCK_MAX = 20;    -- 'stuck', 'moving again' and 'arrival clean' reports per run
CoopSolo.CAST_WAIT = 8;     -- 0.25 s waits of the arrival cast while her skill state is still on
-- Alex 2026-12-07 (White Holiday, boss with snowmen that heal her): "coop bosses still have too much HP", "spawns
-- snowmen that heal it for more than i can DPS". A boss (DamageCompent.MonsterType = emMonsterType.Boss) gets
-- BOSS_HP_FACTOR of her solo-row HP when she first shows up (HitPointRate, the factor of her max HP), and keeps only
-- BOSS_HEAL_KEEP of every HP rise (CoopSolo.BossTick, every BOSS_TICK s). Factors [INFER]: tune after a play.
CoopSolo.BOSS_HP_FACTOR = 0.5;
CoopSolo.BOSS_HEAL_KEEP = 0.25;
CoopSolo.BOSS_TICK = 0.2;
-- Buffs that move with a swap (CoopSolo.MoveBuffs): timed skill states (DamageCompent.DicBuffState, KStateNode)
-- whose launcher is not a monster, up to BUFF_MAX_TIME s long (longer ones are passives each girl has herself).
CoopSolo.BUFF_MAX_TIME = 120;

local function Now()
	local ok, t = pcall(function() return U3D.Time.time end);
	return ok and t or 0;
end

local function Report(sWhere, err) CoopSolo.Report('tag ' .. sWhere, err) end

local function IsDead(m)
	local ok, dead = pcall(function() return m.playerController.IsDead end);
	return ok and dead == true;
end

-- Her skill state is on: SchoolPlayerController.IsSkill (= isTacticalSkill) or the private isSkill.
local function Busy(pc)
	local ok, v = pcall(function() return pc.IsSkill end);
	if ok and v == true then return true end
	ok, v = pcall(function() return pc.isSkill end);
	return ok and v == true;
end

-- The girls of the local team (pets left out), in team order: { m = TeamMember, idx = index in team.members }.
local function TagGirls(team)
	local out = {};
	local list = team.members;
	for i = 0, list.Count - 1 do
		local m = list[i];
		local ok, pet = pcall(function() return m.IsPet end);
		if not (ok and pet) then out[#out + 1] = { m = m, idx = i } end
	end
	return out;
end

local function GirlSkill(m)
	local ok, s = pcall(function() return m.data.tacticalSkill1 end);
	return ok and s or nil;
end

-- The index of a girl's skill button in UI_Fight.GetSkills() (matched by skill id).
local function SkillButton(nSkillId)
	local ok, k = pcall(function()
		local list = Game.UI_Fight.GetSkills();
		for i = 0, list.Count - 1 do
			if list[i].skill.skillId == nSkillId then return i end
		end
	end);
	return ok and k or nil;
end

-- Alex 2026-12-06: "it damages all girls when only a single one is supposed to be on screen". A benched girl is
-- hidden (GameObject off), but her DamageCompent stays in DamageCompentList, which area and stage damage walk; she
-- stood where the girl on the field stands and took the same hits. A benched girl is now invincible
-- (DamageCompent.Invincible, the flag AI_AddOrRemoveInvincible and KNpcAttribModifyFunc.SetInvincible set), and the
-- tick gives back any HP she still loses (SchoolBaseController.CurrHitPoint / SetCurrHitPoint, as
-- WarChessTower:SetBossHp sets a boss's HP). Names: libil2cpp of 0.1.3 (DamageCompent.set_Invincible 0x1609ff8,
-- SchoolBaseController.SetCurrHitPoint 0x1662c14).

-- The DamageCompent of a girl: the entry of DamageCompentList whose controller is hers. Cached on g.
local function DamageOf(g)
	if g.dmg then return g.dmg end
	local m = g.m;
	local ok, found = pcall(function()
		local list = CS.Game.DamageCompentList.Instance.ComList;
		for i = 0, list.Count - 1 do
			local d = list[i];
			local tc = d.TransController;
			if tc ~= nil then
				if tc == m.transform or tc == m.gameObject then return d end
				local okC, con = pcall(function() return tc:GetComponent('SchoolBaseController') end);
				if okC and con ~= nil and con == m.playerController then return d end
			end
		end
	end);
	if ok and found then g.dmg = found end
	return g.dmg;
end

local function CurrHp(m)
	local ok, hp = pcall(function() return m.playerController.CurrHitPoint end);
	return ok and type(hp) == 'number' and hp or nil;
end

-- DamageCompent.Invincible is a stack counter, not a flag: set_Invincible(true) adds one to nInvincible, (false)
-- takes one off, get_Invincible = nInvincible > 0 (libil2cpp 0.1.3, 0x1609ff8 and 0x15df9f8). Until release 108 the
-- bench wrote it like a flag, and a skill's own stack of a girl benched mid-skill was never taken off (the bench
-- stops the coroutine that ends the skill): girls came back with a stack left and stayed invincible on the field
-- (37 of 51 arrival reports of 2026-12-07, bInv true; Alex: "where do I get invul stacks from?"). Now the counter
-- is written directly: 1 while benched, 0 when she comes in (her arrival cast adds its own stack as usual).
local function SetStacks(d, n)
	pcall(function() xlua.private_accessible(CS.Game.DamageCompent) end);
	local ok = pcall(function() d.nInvincible = n end);
	if ok then return end
	-- No private access: the setter, one stack at a time (at most 8 steps).
	for _ = 1, 8 do
		local okGet, b = pcall(function() return d.Invincible end);
		if not okGet or b == (n > 0) then return end
		pcall(function() d.Invincible = n > 0 end);
	end
end

-- Benched: invincible, her HP kept. On the field: no stack left.
local function GuardBenched(g, bBenched)
	local d = DamageOf(g);
	if d then SetStacks(d, bBenched and 1 or 0) end
	g.benchHp = bBenched and CurrHp(g.m) or nil;
end

-- Show or bench a member (g = { m, idx }). A benched girl:
-- - still counts as alive (the team falls when AliveGirlCount reaches 0; SetMemberEnabled moves it by one, and the
--   count is put back even when the call throws);
-- - has data.ForceAutoFight set, as the stock hidden assist girl (AddAssistData): TeamFighting.UpdateCenterPosition
--   leaves such members out of the team centre (PlayerFightingData.get_DisableTeamAttr reads that flag), so a benched
--   girl standing where she was benched does not hold the girl on the field in a circle (release 88);
-- - keeps her HUD head with her HP (SetMemberEnabled hides it through UI_Fight.HideGirl(idx, false)); her floating
--   HP bar goes, as the stock Game_SwitchGirl.Switch does (HUD_Hp.ImmediatelyHideHp).
local function SetShown(team, g, bShow)
	local m = g.m;
	if bShow then
		pcall(function() m.data.ForceAutoFight = false end);
		GuardBenched(g, false);
	end
	local nAlive = team.AliveGirlCount;
	local ok, err = pcall(function() team:SetMemberEnabled(m, bShow, false) end);
	team.AliveGirlCount = nAlive;
	if not ok then error(err, 0) end
	if not bShow then
		GuardBenched(g, true);
		pcall(function() m.data.ForceAutoFight = true end);
		pcall(function() CS.Game.HUD_Hp.ins:ImmediatelyHideHp(g.idx) end);
		pcall(function() Game.UI_Fight.Ins:HideGirl(g.idx, true) end);
	end
end

-- Benched girls stand where the girl on the field stands (no team centre or camera pull when one comes in), and a
-- benched girl that something showed again (the boss card: UI_Boss:OnClose -> Utils.HiddenTeamPlayer(false) shows
-- every hidden member) is benched again.
local function KeepBenched(tag)
	local team = tag.team;
	local cur = tag.girls[tag.active];
	-- The girl on the field never keeps the benched flag (it hands a member to the AI and out of the team centre).
	if cur and not IsDead(cur.m) then
		pcall(function() if cur.m.data.ForceAutoFight then cur.m.data.ForceAutoFight = false end end);
	end
	local pos = nil;
	pcall(function() pos = team.leader.transform.position end);
	for k, g in ipairs(tag.girls) do
		if k ~= tag.active and not IsDead(g.m) then
			local ok, shown = pcall(function() return g.m.gameObject.activeSelf end);
			if ok and shown and g.m ~= team.leader then
				local ok2, err = pcall(function() SetShown(team, g, false) end);
				if not ok2 then Report('rebench', err) end
			end
			if pos then pcall(function() g.m.transform.position = pos end) end
			local d = DamageOf(g);
			if d then
				local ok, b = pcall(function() return d.Invincible end);
				if ok and b ~= true then SetStacks(d, 1) end
			end
			local hp = CurrHp(g.m);
			if g.benchHp and hp and hp < g.benchHp then
				local nLost = g.benchHp - hp;
				pcall(function() g.m.playerController:SetCurrHitPoint(g.benchHp) end);
				tag.benchLost = (tag.benchLost or 0) + nLost;
				if not tag.benchLostLogged then
					tag.benchLostLogged = true;
					pcall(function()
						LuaCall:CallServer(CoopSolo.CMD_REPORT, { sWhere = 'progress', sStep = 'bench damage', nGirl = k,
							nLost = nLost, bDamage = d ~= nil, nHp = CurrHp(g.m) });
					end);
				end
			end
		end
	end
end

-- The girl the player controls. ChangeLeader needs a C# Func<TeamMember, bool>; when the Lua function cannot pass
-- as one, the same three steps by hand.
local function SetLeader(tag, m)
	local team = tag.team;
	local ok = pcall(function() team:ChangeLeader(function(x) return x == m end) end);
	if ok and team.leader == m then
		tag.leaderBy = 'ChangeLeader';
		return
	end
	pcall(function() m.autoController:SetAutoMoveDirty() end);
	team.leader = m;
	-- Static (TeamFighting, GirlSkill), as ChangeLeader and OnGirlDeath call it (0x16e51b0).
	pcall(function() Game.UI_Fight.SetSkillMoveInfo(team, m.data.tacticalSkill2) end);
	tag.leaderBy = 'leader field';
end

-- The next living girl after girl k (team order, round), or nil.
local function NextGirl(tag, k)
	local n = #tag.girls;
	for step = 1, n - 1 do
		local j = (k - 1 + step) % n + 1;
		if not IsDead(tag.girls[j].m) then return j end
	end
	return nil;
end

-- The Support button: the girl a tap brings in, and the swap cooldown on its timer mask.
function CoopSolo.TagButton(tag)
	pcall(function() xlua.private_accessible(CS.Game.UI_Fight) end);
	local ui = Game.UI_Fight.Ins;
	if not ui then return end
	local j = NextGirl(tag, tag.active);
	if j ~= tag.btnNext then
		tag.btnNext = j;
		pcall(function() ui.objSupport:SetActive(j ~= nil) end);
		if j then
			local m = tag.girls[j].m;
			local ok, err = pcall(function()
				local nGirl = m.data.card.MainCharacterCard.D;
				local img = ui.BgIcon:GetComponent('Image');
				img.material = nil;
				img.sprite = Sprite(string.format('UI/UI_FightNpc/icon_girl_%02d.png', nGirl));
				ui.BgName.text = UIText('itemsort.girl' .. tostring(nGirl)) or '';
			end);
			if not ok then Report('button', err) end
		end
	end
	if not j then return end
	local nLeft = tag.readyAt - Now();
	pcall(function()
		if nLeft > 0 then
			ui.BgTime:SetActive(true);
			ui:SetSupportMask(nLeft / math.max(tag.cd, 0.01));
		else
			ui:SetSupportMask(0);
			ui.BgTime:SetActive(false);
		end
	end);
end

-- The skill of the girl on the field open, the skills of the benched girls locked. Run again by the tick when the
-- skill list changes (UI_Fight.InitSkills builds the buttons late).
local function ApplyBans(tag)
	for j, o in ipairs(tag.girls) do
		local s = GirlSkill(o.m);
		if s then
			pcall(function()
				if j == tag.active then Game.UI_Fight.OpenSkillByID(s.skillId) else Game.UI_Fight.BanSkillByID(s.skillId) end
			end);
		end
	end
end

-- Alex 2026-12-07: "make it so that buffs transfer to new girl when I switch her, like effects from skills". The
-- buffs of a girl are her DamageCompent's skill states: LisBuffID (ids) and DicBuffState (id -> KStateNode: SkillId,
-- SkillLevel, TrueTime, TotalTime, valid, Launcher; libil2cpp 0.1.3). Each timed state a girl or her weapon put on
-- (launcher not a monster: no enemy debuff moves) goes to the girl who comes in with DamageCompent.AddSkillState
-- (SkillId, SkillLevel, Launcher, false), once per layer, with the time it had left, and is taken off the benched
-- girl (RemoveStateSkillEffect). States the new girl already has stay hers. Returns the number moved.
local function StateNode(d, id)
	local ok, node = pcall(function() return d.DicBuffState:get_Item(id) end);
	if ok and node ~= nil then return node end
	ok, node = pcall(function() return d.DicBuffState[id] end);
	return ok and node or nil;
end

local function MovableState(dFrom, id, node)
	local okV, valid = pcall(function() return node.valid end);
	if okV and valid == false then return nil, 'invalid' end
	local okT, total = pcall(function() return node.TotalTime end);
	if not okT or type(total) ~= 'number' or total <= 0 or total > CoopSolo.BUFF_MAX_TIME then return nil, 'passive' end
	local okL, launcher = pcall(function() return node.Launcher end);
	if not okL or launcher == nil then return nil, 'no launcher' end
	local okM, bMonster = pcall(function() return launcher.IsMonster end);
	if okM and bMonster == true then return nil, 'enemy' end
	local okR, left = pcall(function() return dFrom:GetStateTime(id) end);
	if not okR or type(left) ~= 'number' or left <= 0.1 then return nil, 'ended' end
	return left, launcher;
end

-- After AddSkillState the state has its full time; TrueTime is moved so that GetStateTime reads what was left on
-- the benched girl. Which way TrueTime counts is not known [INFER]: the move is checked and turned round if wrong.
local function SetTimeLeft(dTo, id, left)
	local node = StateNode(dTo, id);
	if not node then return end
	local okR, now = pcall(function() return dTo:GetStateTime(id) end);
	if not okR or type(now) ~= 'number' or math.abs(now - left) < 0.05 then return end
	local okT, t0 = pcall(function() return node.TrueTime end);
	if not okT or type(t0) ~= 'number' then return end
	local diff = now - left;
	pcall(function() node.TrueTime = t0 - diff end);
	local okC, check = pcall(function() return dTo:GetStateTime(id) end);
	if okC and type(check) == 'number' and math.abs(check - left) > math.abs(now - left) then
		pcall(function() node.TrueTime = t0 + diff end);
	end
end

function CoopSolo.MoveBuffs(tag, from, to)
	local dFrom, dTo = DamageOf(from), DamageOf(to);
	if not dFrom or not dTo or dFrom == dTo then return 0 end
	pcall(function() xlua.private_accessible(CS.Game.DamageCompent) end);
	local ids = {};
	pcall(function()
		local list = dFrom.LisBuffID;
		for i = 0, list.Count - 1 do ids[#ids + 1] = list[i] end
	end);
	local aMoved, aSkip, sErr = {}, {}, nil;
	for _, id in ipairs(ids) do
		local node = StateNode(dFrom, id);
		local left, launcher = nil, nil;
		if node then left, launcher = MovableState(dFrom, id, node) end
		local okHas, bHas = pcall(function() return dTo:HasStateSkill(id) end);
		if not node then
			aSkip[#aSkip + 1] = id .. ':node';
		elseif not left then
			aSkip[#aSkip + 1] = id .. ':' .. tostring(launcher);
		elseif okHas and bHas then
			aSkip[#aSkip + 1] = id .. ':has';
		else
			local nLevel, nLayers = 1, 1;
			pcall(function() nLevel = node.SkillLevel end);
			pcall(function()
				local n = dFrom:GetStateSkillLayer(id);
				if type(n) == 'number' and n > 1 then nLayers = math.min(n, 10) end
			end);
			local ok, err = true, nil;
			for _ = 1, nLayers do
				ok, err = pcall(function() dTo:AddSkillState(id, nLevel, launcher, false) end);
				if not ok then break end
			end
			if ok then
				SetTimeLeft(dTo, id, left);
				pcall(function() dFrom:RemoveStateSkillEffect(id, false) end);
				aMoved[#aMoved + 1] = id .. 'x' .. nLayers .. '@' .. (math.floor(left * 10 + 0.5) / 10);
			else
				sErr = sErr or string.sub(tostring(err), 1, 160);
			end
		end
	end
	tag.buffReports = (tag.buffReports or 0) + 1;
	if #ids > 0 and tag.buffReports <= 20 then
		pcall(function()
			LuaCall:CallServer(CoopSolo.CMD_REPORT, { sWhere = 'progress', sStep = 'buffs', nSwap = tag.swaps,
				nStates = #ids, sMoved = table.concat(aMoved, ','), sSkipped = string.sub(table.concat(aSkip, ','), 1, 300),
				sError = sErr });
		end);
	end
	return #aMoved;
end

-- Girl k comes in: she stands where fromMember stood, becomes the girl the player controls, the others stay benched
-- with their skills locked, her skill unlocked and cast; the swap cooldown starts with her skill's cooldown.
local function Arrive(tag, k, fromMember)
	local team = tag.team;
	local g = tag.girls[k];
	local old = tag.girls[tag.active];
	if fromMember and team.leader ~= fromMember then team.leader = fromMember end
	local ok, err = pcall(function() SetShown(team, g, true) end);
	if not ok then Report('show', err) end
	ok, err = pcall(function() SetLeader(tag, g.m) end);
	if not ok then Report('leader', err) end
	if old ~= g and not IsDead(old.m) then
		ok, err = pcall(function() SetShown(team, old, false) end);
		if not ok then Report('bench', err) end
	end
	tag.active = k;
	ApplyBans(tag);
	-- The camera follows the team centre object (GameMode.SpawnPlayer: fightCamera.playerTrans = team.center), which
	-- did not follow the girl after a swap (release 89/90): it follows the girl on the field instead.
	local bCamera = pcall(function() Game.GameMode.instance.fightCamera.playerTrans = g.m.transform end);
	local s = GirlSkill(g.m);
	local nCD = 0;
	if s then pcall(function() nCD = s.maxCD end) end
	tag.cd = math.max(nCD or 0, CoopSolo.SWAP_MIN_CD);
	tag.readyAt = Now() + tag.cd;
	CoopSolo.TagButton(tag);
	tag.swaps = (tag.swaps or 0) + 1;
	local nForce = nil;
	pcall(function() nForce = g.m.data.ForceAutoFight end);
	pcall(function()
		LuaCall:CallServer(CoopSolo.CMD_REPORT, { sWhere = 'progress', sStep = 'swap', nSwap = tag.swaps, nGirl = k,
			sLeaderBy = tag.leaderBy, bLeader = team.leader == g.m, bCamera = bCamera, bForce = nForce,
			nAlive = team.AliveGirlCount, nBenchLost = tag.benchLost or 0, nDrift = tag.drifts or 0 });
	end);
	-- A skill or lock state she kept from the bench is cleared before anything else (CoopSolo.ArrivalClean).
	ok, err = pcall(function() CoopSolo.ArrivalClean(tag, k) end);
	if not ok then Report('clean', err) end
	-- A swap (not a fall): her buffs come with her.
	if old ~= g and not IsDead(old.m) then
		ok, err = pcall(function() CoopSolo.MoveBuffs(tag, old, g) end);
		if not ok then Report('buffs', err) end
	end
	tag.stuck = nil;
	-- Her skill on arrival, a moment after she is on the field (in the frame she is switched on, FireSkill did not
	-- cast). The arrival cast is free: she gets a charge if she has none (the swap has its own timer).
	Game.Timer.Add(0.2, function() CoopSolo.CastOnArrival(tag, k, 0) end);
	for nPhase, nDelay in ipairs(CoopSolo.STATE_TIMES) do
		Game.Timer.Add(nDelay, function() CoopSolo.ArrivalState(tag, k, nPhase) end);
	end
end

-- FightSkillAim.FireSkill (UI_Fight.OnUseSkillByIdx) returns false while the button is pressed or dragged;
-- TeamFighting.FireSkill refuses while GirlSkill.IsCDTime or AimArea.CanCast says no. GirlSkill.get_IsCDTime
-- (0x16c2c0c) is about charges: in cooldown while currUseCount < 1; curCD is the time left until the next charge,
-- counted down only while above 0 (release 92 set curCD to 0 with no charge left: the skill never recharged again).
-- The arrival cast is free: the girl gets one charge if she has none (curCD left alone, so a running recharge goes
-- on). Tried every 0.25 s, 6 times, until FireSkill says yes or a charge is used. While her skill state is still on
-- (CheckTacticsSkill refuses a cast then), the first try waits, up to CAST_WAIT times 0.25 s.
CoopSolo.CAST_TRIES = 6;
function CoopSolo.CastOnArrival(tag, k, nTry, nWait)
	if CoopSolo.tag ~= tag or tag.active ~= k then return end
	local g = tag.girls[k];
	local s = GirlSkill(g.m);
	if not s or IsDead(g.m) then return end
	nWait = nWait or 0;
	if nTry == 0 and nWait < CoopSolo.CAST_WAIT and Busy(g.m.playerController) then
		Game.Timer.Add(0.25, function() CoopSolo.CastOnArrival(tag, k, 0, nWait + 1) end);
		return
	end
	if nTry == 0 then
		pcall(function() if s.currUseCount < 1 then s.currUseCount = 1 end end);
	end
	local nBefore = nil;
	pcall(function() nBefore = s.currUseCount end);
	local b = SkillButton(s.skillId);
	local fired, nAfter = false, nil;
	if b then
		local ok, r = pcall(function() return Game.UI_Fight.OnUseSkillByIdx(b) end);
		fired = ok and r == true;
		if not ok and nTry == 0 then Report('skill', r) end
	end
	pcall(function() nAfter = s.currUseCount end);
	if fired or (nBefore and nAfter and nAfter < nBefore) then
		pcall(function()
			LuaCall:CallServer(CoopSolo.CMD_REPORT, { sWhere = 'progress', sStep = 'arrival skill', nGirl = k,
				nTry = nTry, bFired = fired });
		end);
		return
	end
	if nTry + 1 < CoopSolo.CAST_TRIES then
		Game.Timer.Add(0.25, function() CoopSolo.CastOnArrival(tag, k, nTry + 1) end);
	else
		-- Why not: the parts GirlSkill.IsCDTime and TeamFighting.FireSkill read.
		local t = {};
		pcall(function() t.use = s.currUseCount end);
		pcall(function() t.maxUse = s.maxUseCount end);
		pcall(function() t.energy = s.maxEnergy end);
		pcall(function() t.team = s.team ~= nil end);
		pcall(function() t.cd = s.curCD end);
		pcall(function() t.cdTime = s.IsCDTime end);
		pcall(function() t.leader = tag.team.leader == g.m end);
		Report('skill', string.format('not cast after %d tries (button %s; use %s/%s, energy %s, team %s, cd %s, '
			.. 'IsCDTime %s, leader %s)', CoopSolo.CAST_TRIES, tostring(b), tostring(t.use), tostring(t.maxUse),
			tostring(t.energy), tostring(t.team), tostring(t.cd), tostring(t.cdTime), tostring(t.leader)));
	end
end

-- Alex 2026-12-06: only Lida (girl 11, "Detective - Lida", card 29, skill 31523) breaks: both swaps to her (12:25 and
-- 12:30 UTC) failed the arrival cast ("not cast after 6 tries", IsCDTime false, leader true) and the stick did
-- nothing while the boss could not hurt her ("Invincible" over her); a swap to another girl freed the stick. Girls 1
-- and 3 cast and move. Her HUD head is a white square (no icon in the client). Nothing in the leader, drift or bench reports
-- explains it, so each arrival reports the state the stick and the skill read, STATE_DELAY after she comes in
-- (progress / 'arrival state'; a value that cannot be read is 'E'). Compare Lida's report with a girl who moves.
local SPECIAL_STATES = { 'Frozen', 'Paralysis', 'Stun', 'Lock', 'Chaos', 'Blind', 'Weak', 'Fragile', 'Slow',
	'ForbiddenHP', 'ForbiddenSkill', 'Overload', 'ForbiddenWeapon' };

local function Probe(t, sKey, fn)
	local ok, v = pcall(fn);
	if not ok then
		t[sKey] = 'E';
	elseif v ~= nil then
		local sType = type(v);
		if sType == 'number' then
			t[sKey] = math.floor(v * 100 + 0.5) / 100;
		elseif sType == 'boolean' or sType == 'string' then
			t[sKey] = v;
		else
			t[sKey] = tostring(v);
		end
	end
end

-- Alex 2026-12-06 (release 106 reports): the stuck girls are Lida (every swap-in), then Su Xiaozhen and Eksistere, in the
-- end all three. The stick reads dead (bCtl, bMove, bRot false) while CanControllerPlayer(true, true, true) is true: the
-- block is a skill, evade or tactical-skill check, not a crowd-control state (sSpecial empty). Alex's held stick moved
-- Su Xiaozhen not at all while the boss hit her (-159): the block is permanent, not the cast animation. The animator
-- hash of the first Animator in her children (it is a weapon or prop controller: 'Base Layer.attack' / 'stand' /
-- 'New State', or a state outside the controllers of the client) says little. The private flags of
-- SchoolPlayerController (AssetRipper export of 0.1.3: isSkill, isTacticalSkill, isHurt, bQTE, isCanMove, isCanRotate,
-- isGJCanMove, the delegates callCanMoves / callCanRotate / callCanEvades) are read now.
local BLOCK_FLAGS = { 'isSkill', 'isTacticalSkill', 'isHurt', 'isStun', 'isFrozen', 'isParalysis', 'isChaos', 'bQTE',
	'isMerge', 'isRevive', 'isTransformers', 'isDieing', 'isEndGame' };
local CC_FLAGS = { 'isStun', 'isFrozen', 'isParalysis', 'isChaos', 'isDieing', 'isRevive', 'isEndGame' }; -- left alone
local CC_STATES = { 'Frozen', 'Paralysis', 'Stun', 'Lock', 'Chaos' };     -- emSpecialState, left alone too
local STALE_ON = { 'isTacticalSkill', 'isSkill', 'bQTE', 'Invincible' };   -- false after the end of a skill
local FREE_FLAGS = { 'isCanMove', 'isCanRotate', 'isGJCanMove' };          -- normally true

local function PrivateOpen()
	if CoopSolo.privOpen then return end
	CoopSolo.privOpen = true;
	pcall(function() xlua.private_accessible(CS.SchoolPlayerController) end);
end

-- The names of the blocking flags that are true, comma separated; 'E' when none could be read.
local function PrivateOn(pc)
	local aOn, nRead = {}, 0;
	for _, s in ipairs(BLOCK_FLAGS) do
		local ok, v = pcall(function() return pc[s] end);
		if ok and v ~= nil then
			nRead = nRead + 1;
			if v == true then aOn[#aOn + 1] = s end
		end
	end
	return nRead > 0 and table.concat(aOn, ',') or 'E';
end

local function StateTable(tag, k, nPhase)
	PrivateOpen();
	local g = tag.girls[k];
	local m = g.m;
	local function pc() return m.playerController end
	local t = { sWhere = 'progress', sStep = 'arrival state', nGirl = k, nSwap = tag.swaps, nPhase = nPhase };
	Probe(t, 'nGirlId', function() return m.data.card.MainCharacterCard.D end);
	Probe(t, 'bLeader', function() return tag.team.leader == m end);
	Probe(t, 'bForce', function() return m.data.ForceAutoFight end);
	Probe(t, 'bShown', function() return m.gameObject.activeSelf end);
	Probe(t, 'bInv', function() local d = DamageOf(g); return d and d.Invincible end);
	-- What the stick reads (SchoolPlayerController.CanControllerPlayer, IsCanMove, IsCanRotate, GetIsInControlState,
	-- GetIsInEvadeState; the last three arguments of CanControllerPlayer ignore evade, skill, tactical skill).
	Probe(t, 'bCtl', function() return pc():CanControllerPlayer(false, false, false) end);
	Probe(t, 'bCtlAll', function() return pc():CanControllerPlayer(true, true, true) end);
	Probe(t, 'bMove', function() return pc():IsCanMove() end);
	Probe(t, 'bRot', function() return pc():IsCanRotate() end);
	Probe(t, 'bInCtl', function() return pc():GetIsInControlState() end);
	Probe(t, 'bEvade', function() return pc():GetIsInEvadeState() end);
	Probe(t, 'bNoTac', function() return pc().ForbiddenTacticalSkill end);
	Probe(t, 'bNoShot', function() return pc().ForbiddenShot end);
	Probe(t, 'bHide', function() return pc().IsHide end);
	Probe(t, 'bSpawn', function() return pc():IsInSpawnState() end);
	Probe(t, 'bInit', function() return pc().InitComplete end);
	Probe(t, 'nBuffs', function() return pc():GetBuffLst().Count end);
	local aState, bState = {}, false;
	for _, sName in ipairs(SPECIAL_STATES) do
		local ok, has = pcall(function() return pc():HasSpecialState(CS.emSpecialState[sName]) end);
		if ok then bState = true; if has then aState[#aState + 1] = sName end end
	end
	t.sSpecial = bState and table.concat(aState, ',') or 'E';
	-- What the skill button reads (TeamFighting.FireSkill: GirlSkill.IsCDTime, AimArea.CanCast).
	Probe(t, 'bAim', function() return CS.Game.AimArea.CanCast(false, g.idx, false) end);
	Probe(t, 'bAimDrag', function() return CS.Game.AimArea.CanCast(true, g.idx, false) end);
	local s = GirlSkill(m);
	Probe(t, 'nSkill', function() return s.skillId end);
	Probe(t, 'nUse', function() return s.currUseCount end);
	Probe(t, 'nMaxUse', function() return s.maxUseCount end);
	Probe(t, 'nCD', function() return s.curCD end);
	Probe(t, 'bCDTime', function() return s.IsCDTime end);
	-- Animation and world: a frozen animator, a stopped clock, a girl off the walkable ground.
	local function anim() return m.gameObject:GetComponentInChildren(typeof(CS.UnityEngine.Animator)) end
	Probe(t, 'bAnim', function() return anim().enabled end);
	Probe(t, 'nAnimSpeed', function() return anim().speed end);
	Probe(t, 'nAnimHash', function() return anim():GetCurrentAnimatorStateInfo(0).fullPathHash end);
	Probe(t, 'nAnimTime', function() return anim():GetCurrentAnimatorStateInfo(0).normalizedTime end);
	Probe(t, 'bAgent', function() return pc().navAgent.enabled end);
	Probe(t, 'bNav', function() return pc().navAgent.isOnNavMesh end);
	Probe(t, 'nTimeScale', function() return U3D.Time.timeScale end);
	Probe(t, 'nX', function() return m.transform.position.x end);
	Probe(t, 'nY', function() return m.transform.position.y end);
	Probe(t, 'nZ', function() return m.transform.position.z end);
	-- The private flags and delegates the stick may be blocked by.
	Probe(t, 'sOn', function() return PrivateOn(pc()) end);
	Probe(t, 'bFldMove', function() return pc().isCanMove end);
	Probe(t, 'bFldRot', function() return pc().isCanRotate end);
	Probe(t, 'bFldGJ', function() return pc().isGJCanMove end);
	Probe(t, 'nSpeed', function() return pc().moveSeepRate end);
	Probe(t, 'bSkillInv', function() return pc().Invincible end);
	Probe(t, 'bDeleg', function()
		local c = pc();
		return c.callCanMoves ~= nil or c.callCanRotate ~= nil or c.callCanEvades ~= nil
	end);
	return t;
end

-- Release 108 (Alex 2026-12-06, release 107: "it can't fix stuck movement. I have Su Xiaozhen stuck again"). Cause, from
-- libil2cpp of 0.1.3 (disassembly in .local/coop-solo/stuck-1206 of the phone project): SchoolPlayerController.
-- RealCastSkill sets isTacticalSkill and locks the girl; the end of the skill is the coroutine RecoveryNormalState: it
-- waits until her animator is in 'stand', 'New State' or 'noamal_run', then clears isTacticalSkill, isSkill, bQTE and
-- the skill's Invincible (with its effect). Only that coroutine and ResetState clear isTacticalSkill. The bench
-- switches the girl's GameObject off, and Unity stops every coroutine of an object that is switched off: a girl
-- benched while her skill still runs keeps its state for good. Back on the field her stick is dead
-- (CanControllerPlayer reads isTacticalSkill), "Invincible" stays over her, and her arrival cast is refused
-- (CheckTacticsSkill reads isTacticalSkill). Release 107 swap 10: Su Xiaozhen came back with isTacticalSkill on, her
-- skill timer frozen at 12.4 s of 15 (a skill timer runs only while she is on the field), so she cast it about 1 s
-- before swap 8 benched her; release 106 swaps 6, 8 and 9 the same (12.7 s). The release 107 unstick cleared
-- isTacticalSkill and isCanMove; the stick checks said yes, but she still did not walk: ResetState puts back more
-- (moveSeepRate 1, the animator layer weight and parameters, the weapon state) [INFER: one of those held her].
-- Fix, with stock calls only:
-- 1. A girl who comes in with a skill or lock state (she was off the field, so it is left over) gets ResetState
--    (StopCoroutine RecoveryNormalState, RemoveInvincibleSkillTimer, model and weapon shown, isCanMove, isCanRotate,
--    isGJCanMove on, moveSeepRate 1, bQTE, isSkill, isTacticalSkill off, layer weight 0, animator parameters, weapon
--    EndFire / ResetStatus) and then OnlineRecoveryNormalState (= StartCoroutine RecoveryNormalState: it clears the
--    skill's Invincible and its effect once her animator stands). Report progress 'arrival clean'.
-- 2. CoopSolo.WatchStick, every tick: the stick is held and the girl on the field makes no step (and no
--    crowd-control state is on): after STUCK_STEPS[1] s OnlineRecoveryNormalState, after STUCK_STEPS[2] s ResetState.
--    Reports 'stuck' (what was done, what was on) and 'moving again' (which step freed her).

-- What is on that the end of a skill clears, or off that it puts back: names, comma separated; '' when none.
local function StaleState(pc)
	PrivateOpen();
	local a = {};
	for _, s in ipairs(STALE_ON) do
		local ok, v = pcall(function() return pc[s] end);
		if ok and v == true then a[#a + 1] = s end
	end
	for _, s in ipairs(FREE_FLAGS) do
		local ok, v = pcall(function() return pc[s] end);
		if ok and v == false then a[#a + 1] = s .. '=false' end
	end
	local ok, v = pcall(function() return pc.moveSeepRate end);
	if ok and type(v) == 'number' and v <= 0.01 then a[#a + 1] = 'moveSeepRate=0' end
	return table.concat(a, ',');
end

-- A crowd-control state is on (its own timer ends it; left alone).
local function InCC(pc)
	for _, s in ipairs(CC_FLAGS) do
		local ok, v = pcall(function() return pc[s] end);
		if ok and v == true then return true end
	end
	for _, s in ipairs(CC_STATES) do
		local ok, v = pcall(function() return pc:HasSpecialState(CS.emSpecialState[s]) end);
		if ok and v == true then return true end
	end
	return false;
end

local function Stuck(t, pc)
	Probe(t, 'bCtl', function() return pc:CanControllerPlayer(false, false, false) end);
	Probe(t, 'bMove', function() return pc:IsCanMove() end);
	Probe(t, 'nSpeed', function() return pc.moveSeepRate end);
	return t;
end

local function Send(tag, t)
	tag.stuckReports = (tag.stuckReports or 0) + 1;
	if tag.stuckReports > CoopSolo.STUCK_MAX then return end
	t.sWhere = 'progress';
	pcall(function() LuaCall:CallServer(CoopSolo.CMD_REPORT, t) end);
end

-- ResetState, then RecoveryNormalState again; ok of each.
local function Repair(pc, bReset)
	local okReset, err = true, nil;
	if bReset then okReset, err = pcall(function() pc:ResetState() end) end
	local okRecover, err2 = pcall(function() pc:OnlineRecoveryNormalState() end);
	return okReset, okRecover, err or err2;
end

-- The girl who comes in, right after she is shown (fix 1).
function CoopSolo.ArrivalClean(tag, k)
	local pc = tag.girls[k].m.playerController;
	local sStale = StaleState(pc);
	if sStale == '' or InCC(pc) then return false end
	local okReset, okRecover, err = Repair(pc, true);
	local t = { sStep = 'arrival clean', nGirl = k, nSwap = tag.swaps, sStale = sStale, bReset = okReset,
		bRecover = okRecover, sLeft = StaleState(pc) };
	if err then t.sError = string.sub(tostring(err), 1, 200) end
	Send(tag, Stuck(t, pc));
	return true;
end

-- The stick knob's offset is past STUCK_STICK; false when it cannot be read.
local function StickHeld()
	local ok, held = pcall(function()
		local v = Game.FightJoystick.GetMoveOffset();
		local x, y = v.x, v.y;
		return type(x) == 'number' and type(y) == 'number' and x * x + y * y >= CoopSolo.STUCK_STICK * CoopSolo.STUCK_STICK
	end);
	return ok and held == true;
end

local function PosXZ(m)
	local ok, x, z = pcall(function() local p = m.transform.position; return p.x, p.z end);
	if ok and type(x) == 'number' and type(z) == 'number' then return x, z end
	return nil;
end

-- Every tick (fix 2). tag.stuck = { k, x, z (last position), since (first tick of the held stick with no step),
-- nStep (repairs done), sLast (the last one) }.
function CoopSolo.WatchStick(tag)
	local k = tag.active;
	local g = tag.girls[k];
	local x, z = PosXZ(g.m);
	if not x or IsDead(g.m) then tag.stuck = nil; return end
	local now = Now();
	local st = tag.stuck;
	if not st or st.k ~= k then
		st = { k = k, nStep = 0, sLast = '' };
		tag.stuck = st;
	elseif st.x then
		local dx, dz = x - st.x, z - st.z;
		if dx * dx + dz * dz >= CoopSolo.STUCK_STEP * CoopSolo.STUCK_STEP then
			if st.nStep > 0 then
				Send(tag, { sStep = 'moving again', nGirl = k, nSwap = tag.swaps, sFixed = st.sLast,
					nSecs = math.floor((now - (st.first or now)) * 10 + 0.5) / 10 });
			end
			st.nStep, st.sLast, st.since, st.first = 0, '', nil, nil;
		end
	end
	st.x, st.z = x, z;
	local pc = g.m.playerController;
	-- Only the time with a held stick and no crowd-control state counts.
	if not StickHeld() or InCC(pc) then st.since = nil; return end
	st.since = st.since or now;
	local nNext = st.nStep + 1;
	local nAt = CoopSolo.STUCK_STEPS[nNext];
	if not nAt then
		-- Every repair done and she still makes no step: the ladder again after STUCK_RETRY s.
		if now - st.since >= CoopSolo.STUCK_STEPS[#CoopSolo.STUCK_STEPS] + CoopSolo.STUCK_RETRY then
			st.nStep, st.since = 0, now;
		end
		return
	end
	if now - st.since < nAt then return end
	st.nStep = nNext;
	st.first = st.first or st.since;
	local sStale = StaleState(pc);
	local okReset, okRecover, err = Repair(pc, nNext >= 2);
	st.sLast = nNext >= 2 and 'reset' or 'recover';
	local t = { sStep = 'stuck', nGirl = k, nSwap = tag.swaps, sDone = st.sLast, sStale = sStale, bBusy = Busy(pc),
		bReset = okReset, bRecover = okRecover, sLeft = StaleState(pc) };
	if err then t.sError = string.sub(tostring(err), 1, 200) end
	Send(tag, Stuck(t, pc));
end

-- The state of the girl who came in, nPhase = 1, 2, 3 (CoopSolo.STATE_TIMES after her arrival). Reports after the
-- first one only while her stick is dead (CanControllerPlayer or IsCanMove says no).
function CoopSolo.ArrivalState(tag, k, nPhase)
	nPhase = nPhase or 1;
	if CoopSolo.tag ~= tag or tag.active ~= k then return end
	local g = tag.girls[k];
	if IsDead(g.m) then return end
	local t = StateTable(tag, k, nPhase);
	if nPhase > 1 and t.bCtl == true and t.bMove == true then return end
	tag.states = (tag.states or 0) + 1;
	if tag.states <= CoopSolo.STATE_MAX then
		pcall(function() LuaCall:CallServer(CoopSolo.CMD_REPORT, t) end);
	end
end

-- Support button tap: the next living girl comes in (not while the swap cools down).
function CoopSolo.Swap()
	local tag = CoopSolo.tag;
	if not tag or Now() < tag.readyAt then return end
	local j = NextGirl(tag, tag.active);
	if not j then return end
	local ok, err = pcall(function() Arrive(tag, j, tag.girls[tag.active].m) end);
	if not ok then Report('swap', err) end
end

-- Every TAG_TICK: the girl on the field fell and the stock OnGirlDeath made another girl the leader (a benched one):
-- she comes in where the fallen girl stood. The cooldown mask follows the clock.
local function TagTick(tag)
	if CoopSolo.tag ~= tag then return end
	local ok, err = pcall(function()
		local team = tag.team;
		local cur = tag.girls[tag.active];
		if IsDead(cur.m) then
			for k, g in ipairs(tag.girls) do
				if g.m == team.leader and k ~= tag.active and not IsDead(g.m) then
					Arrive(tag, k, cur.m);
					break
				end
			end
		end
		-- Alex 2026-12-06: "a girl get stuck or lose control and run up". When something else makes a benched girl
		-- the leader while the girl on the field lives (a stock death or switch path, a stage script), the stick
		-- drives the hidden girl and the girl on screen runs on her own AI. The girl on the field leads again.
		cur = tag.girls[tag.active];
		if not IsDead(cur.m) and team.leader ~= cur.m then
			local nWas = nil;
			for k, g in ipairs(tag.girls) do if g.m == team.leader then nWas = k end end
			SetLeader(tag, cur.m);
			pcall(function() cur.m.autoController:SetAutoMoveDirty() end);
			pcall(function() Game.GameMode.instance.fightCamera.playerTrans = cur.m.transform end);
			tag.drifts = (tag.drifts or 0) + 1;
			if tag.drifts <= 3 then
				pcall(function()
					LuaCall:CallServer(CoopSolo.CMD_REPORT, { sWhere = 'progress', sStep = 'leader drift',
						nGirl = tag.active, nWas = nWas, nDrift = tag.drifts, bFixed = team.leader == cur.m });
				end);
			end
		end
		KeepBenched(tag);
		local okWatch, errWatch = pcall(function() CoopSolo.WatchStick(tag) end);
		if not okWatch and not tag.watchLogged then
			tag.watchLogged = true;
			Report('watch', errWatch);
		end
		local nSkills = nil;
		pcall(function() nSkills = Game.UI_Fight.GetSkills().Count end);
		if nSkills and nSkills ~= tag.nSkills then
			tag.nSkills = nSkills;
			ApplyBans(tag);
		end
		CoopSolo.TagButton(tag);
	end);
	if not ok and not tag.tickLogged then
		tag.tickLogged = true;
		Report('tick', err);
	end
	Game.Timer.Add(CoopSolo.TAG_TICK, function() TagTick(tag) end);
end

-- Fight start (Online.lua fightStartCall) of a run with two or three girls: the leader stays, the others are
-- benched with their skills locked; the Support button becomes the swap button. A skill list that is not ready yet
-- (UI_Fight.InitSkills) is waited for, up to 3 s (30 ticks); the tick locks the skills again when the list changes.
function CoopSolo.TagStart(nTry)
	local run = CoopSolo.run;
	if not run or not run.bTeam or (run.nGirls or 0) < 2 then return end
	nTry = nTry or 0;
	local ok, err = pcall(function()
		local team = Game.TeamFighting.GetLocalTeam();
		local girls = TagGirls(team);
		local nSkills = 0;
		pcall(function() nSkills = Game.UI_Fight.GetSkills().Count end);
		if #girls < 2 or nSkills < #girls then
			if nTry < CoopSolo.TAG_WAIT_TICKS then
				Game.Timer.Add(CoopSolo.TAG_TICK, function() CoopSolo.TagStart(nTry + 1) end);
				return
			end
			if #girls < 2 then return end
		end
		local active = 1;
		for k, g in ipairs(girls) do if g.m == team.leader then active = k end end
		local tag = { team = team, girls = girls, active = active, readyAt = 0, cd = 0, nSkills = nSkills };
		CoopSolo.tag = tag;
		-- Support and the tick first: whatever fails after the benching below, the girls are shown again.
		local okWire, errWire = pcall(function()
			pcall(function() xlua.private_accessible(CS.Game.UI_Fight) end);
			local ui = Game.UI_Fight.Ins;
			local btn = ui.objSupport:GetComponent('Button');
			btn.onClick:RemoveAllListeners();
			btn.onClick:AddListener(function() CoopSolo.Swap() end);
			CoopSolo.TagButton(tag);
		end);
		if not okWire then
			CoopSolo.tag = nil;
			error(errWire, 0);
		end
		Game.Timer.Add(CoopSolo.TAG_TICK, function() TagTick(tag) end);
		local okBench, errBench = pcall(function()
			for k, g in ipairs(girls) do
				if k ~= active then SetShown(team, g, false) end
			end
			ApplyBans(tag);
			pcall(function() Game.GameMode.instance.fightCamera.playerTrans = team.leader.transform end);
		end);
		if not okBench then
			-- A failed start leaves the stock team: every benched girl shown again, her skill open, no tag.
			CoopSolo.tag = nil;
			for k, g in ipairs(girls) do
				if k ~= active then
					pcall(function() SetShown(team, g, true) end);
					local s = GirlSkill(g.m);
					if s then pcall(function() Game.UI_Fight.OpenSkillByID(s.skillId) end) end
				end
			end
			error(errBench, 0);
		end
		pcall(function()
			local nDmg = 0;
			for _, g in ipairs(girls) do if DamageOf(g) then nDmg = nDmg + 1 end end
			LuaCall:CallServer(CoopSolo.CMD_REPORT, { sWhere = 'progress', sStep = 'tag on',
				nGirls = #girls, nSkills = nSkills, nAlive = team.AliveGirlCount, nDmg = nDmg });
		end);
	end);
	if not ok then Report('start', err) end
end

-- Bosses of a solo run (BOSS_HP_FACTOR, BOSS_HEAL_KEEP above). HP through the boss's SchoolBaseController
-- (SetCurrHitPoint, as for the girls) or else DamageCompent.currHitPoint; max HP = base x HitPointRate + bonus
-- (DamageCompent.get_MaxHitPoint 0x15de0f0, unless the online max is set), so a lower rate keeps her HP share.
local function BossKey(d)
	local ok, h = pcall(function() return d:GetHashCode() end);
	return ok and h or tostring(d);
end

local function BossHp(d)
	local ok, hp = pcall(function() return d.currHitPoint end);
	return ok and type(hp) == 'number' and hp or nil;
end

local function SetBossHp(d, n)
	local ok = pcall(function()
		local con = d.TransController:GetComponent('SchoolBaseController');
		con:SetCurrHitPoint(n);
	end);
	if not ok then pcall(function() d.currHitPoint = n end) end
end

local function BossReport(w, t)
	w.reports = w.reports + 1;
	if w.reports > 12 then return end
	t.sWhere = 'progress';
	pcall(function() LuaCall:CallServer(CoopSolo.CMD_REPORT, t) end);
end

local function BossFirst(w, d, hp)
	local t = { sStep = 'boss hp', nHp = hp };
	Probe(t, 'nMax', function() return d.MaxHitPoint end);
	Probe(t, 'nRate', function() return d.HitPointRate end);
	local okRate = pcall(function() d.HitPointRate = d.HitPointRate * CoopSolo.BOSS_HP_FACTOR end);
	local okMax, nMax = pcall(function() return d.MaxHitPoint end);
	local nNew;
	if okRate and okMax and type(t.nMax) == 'number' and type(nMax) == 'number' and nMax < t.nMax then
		nNew = hp * nMax / t.nMax;
		t.sBy = 'rate';
	else
		nNew = hp * CoopSolo.BOSS_HP_FACTOR;
		t.sBy = 'hp';
	end
	nNew = math.max(1, math.floor(nNew + 0.5));
	SetBossHp(d, nNew);
	t.nMaxNew = okMax and nMax or 'E';
	t.nHpNew = BossHp(d);
	BossReport(w, t);
	return t.nHpNew or nNew;
end

local function BossTick(w)
	if CoopSolo.bossWatch ~= w or not CoopSolo.run then return end
	local ok, err = pcall(function()
		local list = CS.Game.DamageCompentList.Instance.ComList;
		for i = 0, list.Count - 1 do
			local d = list[i];
			local okB, bBoss = pcall(function() return d.MonsterType == CS.emMonsterType.Boss end);
			local hp = okB and bBoss and BossHp(d);
			if hp and hp > 0 then
				local key = BossKey(d);
				local nLast = w.seen[key];
				if not nLast then
					w.seen[key] = BossFirst(w, d, hp);
				elseif hp > nLast then
					local nNew = math.floor(nLast + (hp - nLast) * CoopSolo.BOSS_HEAL_KEEP + 0.5);
					SetBossHp(d, nNew);
					w.cut = w.cut + (hp - nNew);
					w.heals = w.heals + 1;
					w.seen[key] = BossHp(d) or nNew;
					if w.heals == 1 or w.heals % 50 == 0 then
						BossReport(w, { sStep = 'boss heal', nHeals = w.heals, nCut = w.cut, nRise = hp - nLast,
							nHp = w.seen[key] });
					end
				else
					w.seen[key] = hp;
				end
			end
		end
	end);
	if not ok and not w.errLogged then
		w.errLogged = true;
		Report('boss', err);
	end
	Game.Timer.Add(CoopSolo.BOSS_TICK, function() BossTick(w) end);
end

-- One free revive per run (Alex 2026-12-08: "1 revive per run on the coop bosses, and only on the bosses. it costs
-- nothing ... afterwards game over"; "using a revive could count for a mission"). Solo co-op runs only: the hook
-- below is on while CoopSolo.run exists, so no other mode gets a revive.
-- Why here: the stock Revive / TeamMember.OnlineRevive do nothing offline (Revive returns at once when
-- FightConfig.IsOnline is false, 0x163a6dc; OnlineRevive needs isTeamFight). A solo loss is decided in
-- SchoolPlayerController.CheckDieComplete (0x162d66c): while isDieing is set and the die animation has run, it
-- calls onPlayerDie and then GameEnd(3) when the team leader's controller IsDead (= not IsAlive, from HP).
-- DealDie (0x16387b8) dispatches the Lua event OnNotifyGirlDeath (eEventName 40) after TeamFighting.OnGirlDeath and
-- before that check. HP like the stock revive (DamageCompent.set_currHitPoint 0x15f8308, MaxHitPoint x rate;
-- rate = config.txt Online SingleReviveHp[1], 50%, the 3P3C value [INFER]).
-- Alex 2026-12-09 (release 118 play): "It's automatic, meaning user doesn't even see the revive. Add like a
-- confirmation window"; "it brings back only 1 girl, other 2 are dead"; "the girl gets stuck in place and can't
-- move after revive". Now:
-- - The last fall pauses the fight (Timer.SetTimeScale(0) and GameMode.isPause, as UI_MissionPause does) and asks.
--   While the question is open the girl who fell is held: isDieing off, so the die check (the loss) waits.
-- - Revive: every girl of the team stands up with half her max HP. Give up: isDieing on again and the leader the
--   stock OnGirlDeath chose; the die check ends the run as before (GameEnd(3) after REVIVE_GIVEUP_WAIT s if not).
-- - Stuck (server.log 2026-12-09 09:36 and 10:05: 'revive finish' all true, then 'stuck' repairs with bCtl and
--   bMove true and still no step): DealDie leaves a dead girl behind (navAgent off 0x1638f94, Body_Die animator,
--   MoveController.EndMove). The stock end of a revive, TeamMember.CheckReviveOver (0x1a24484), does
--   HidenWeapon(false), ReviveEnd (isRevive and isServerMove off, move direction zero), characterController.enabled
--   = true and ChangeHeadAnimatorController(null); each girl gets those steps, her navAgent the value it had at the
--   fight start, and MoveTo where she stands (as SetMemberEnabled does). In a tag team the girl on the field then
--   comes in as after a swap (Arrive), the path that gives a girl a working stick.
-- - Girls who fell earlier: offline onPlayerDie (0x1639f10) turned their GameObject off and isDieing off; they get
--   the same steps and go to the bench.
-- Not tried in play: each step reports to the server log ('revive ask', 'revive', 'revive girl', 'revive finish').
CoopSolo.REVIVE_HP = 0.5;
CoopSolo.REVIVE_GUARD = 3;
CoopSolo.REVIVE_GIVEUP_WAIT = 4;
CoopSolo.REVIVE_TITLE = 'Revive';
CoopSolo.REVIVE_ASK = 'All your girls are down. Use your one free revive of this run? Your whole team comes back '
	.. 'with half HP.';
CoopSolo.REVIVE_YES = 'Revive';
CoopSolo.REVIVE_NO = 'Give up';
CoopSolo.REVIVE_TEXT = 'Revived! That was your one revive in this run.';

local function ReviveReport(t)
	t.sWhere = 'progress';
	pcall(function() LuaCall:CallServer(CoopSolo.CMD_REPORT, t) end);
end

-- The fight stops while the question is open.
local function Pause(bOn)
	local t = {};
	t.bScale = pcall(function() CS.Game.Timer.SetTimeScale(bOn and 0 or 1) end);
	if not t.bScale then t.bScale2 = pcall(function() U3D.Time.timeScale = bOn and 0 or 1 end) end
	t.bPause = pcall(function() CS.Game.GameMode.isPause = bOn end);
	return t;
end

-- navAgent.enabled of every girl at the fight start (DealDie turns it off).
local function NavSnapshot()
	local nav = {};
	pcall(function()
		for _, g in ipairs(TagGirls(Game.TeamFighting.GetLocalTeam())) do
			local ok, b = pcall(function() return g.m.playerController.navAgent.enabled end);
			if ok and type(b) == 'boolean' then nav[g.idx] = b end
		end
	end);
	return nav;
end

-- HP and the dead flags of one girl; true when she lives afterwards. t gets what happened.
local function StandUp(team, g, t)
	local m = g.m;
	local pc = m.playerController;
	local d = DamageOf(g);
	Probe(t, 'nMax', function() return d.MaxHitPoint end);
	local nMax = type(t.nMax) == 'number' and t.nMax or nil;
	if not nMax then
		Probe(t, 'nMax2', function() return pc.MaxHitPoint end);
		nMax = type(t.nMax2) == 'number' and t.nMax2 or nil;
	end
	if not nMax or nMax <= 0 then
		t.sResult = 'no max hp';
		return false
	end
	local nHp = math.max(1, math.floor(nMax * CoopSolo.REVIVE_HP + 0.5));
	t.nHp = nHp;
	-- DamageCompent.currHitPoint as the stock revive writes it, else SchoolBaseController.SetCurrHitPoint.
	t.bSet = d ~= nil and pcall(function() d.currHitPoint = nHp end) or false;
	if not t.bSet or IsDead(m) then
		t.bSet2 = pcall(function() pc:SetCurrHitPoint(nHp) end);
	end
	if IsDead(m) then
		t.sResult = 'hp not set';
		return false
	end
	pcall(function() xlua.private_accessible(CS.Game.SchoolPlayerController) end);
	t.bDieing = pcall(function() pc.isDieing = false end);
	t.bDealt = pcall(function() pc.isDealDead = false end);
	t.bObj = pcall(function() if not m.gameObject.activeSelf then m.gameObject:SetActive(true) end end);
	-- TeamFighting.OnGirlRevive (0x1a29dfc): her skill button open again, the team AI told.
	t.bTeam = pcall(function() team:OnGirlRevive(m) end);
	t.nNow = CurrHp(m);
	t.sResult = 'revived';
	return true;
end

-- The stock end of a revive (TeamMember.CheckReviveOver) and her HUD head, 0.1 s after she stood up.
local function ReviveFinish(g, nav, bField)
	local m = g.m;
	local pc = m.playerController;
	local t = { sStep = 'revive finish', nGirl = g.idx, bField = bField };
	t.bReset = pcall(function() pc:ResetState() end);
	t.bWeapon = pcall(function() pc.character:HidenWeapon(false) end);
	t.bSelf = pcall(function() pc.character:HidenSelf(false) end);
	t.bEnd = pcall(function() pc:ReviveEnd() end);
	t.bCc = pcall(function() pc.characterController.enabled = true end);
	t.bBody = pcall(function() pc.character:ChangeHeadAnimatorController(nil) end);
	t.bRebind = pcall(function() pc.animator:Rebind(); pc.animator:Update(0) end);
	if nav ~= nil then t.bNav = pcall(function() pc.navAgent.enabled = nav end) end
	t.bMoveTo = pcall(function() m:MoveTo(m.transform.position) end);
	t.bRecover = pcall(function() pc:OnlineRecoveryNormalState() end);
	-- UI_Fight.PlayerReborn(id, bNoHpBar) (static, 0x16e8384): the grey head is a living head again.
	t.bReborn = pcall(function() Game.UI_Fight.PlayerReborn(m:GetIdInTeam(), not bField) end);
	if bField then t.bHud = pcall(function() Game.UI_Fight.Ins:HideGirl(g.idx, false) end) end
	Probe(t, 'bCcOn', function() return pc.characterController.enabled end);
	Probe(t, 'bNavOn', function() return pc.navAgent.enabled end);
	Probe(t, 'bMove', function() return pc:IsCanMove() end);
	t.nHp = CurrHp(m);
	t.bAlive = not IsDead(m);
	ReviveReport(t);
end

-- In a tag team the girl on the field comes in as after a swap: another living girl leads for a moment where she
-- stands, she is benched, then Arrive shows her (SetMemberEnabled + MoveTo) and benches the other one.
local function ReArrive(tag, k)
	local team = tag.team;
	local g = tag.girls[k];
	local ko = nil;
	for j, x in ipairs(tag.girls) do
		if j ~= k and not IsDead(x.m) then ko = j; break end
	end
	if not ko then return false end
	local o = tag.girls[ko];
	pcall(function() o.m.transform.position = g.m.transform.position end);
	team.leader = o.m;
	SetShown(team, g, false);
	tag.active = ko;
	Arrive(tag, k, o.m);
	return team.leader == g.m;
end

-- The whole team stands up. hold = { team, g (the girl who fell last), leaderWas }.
local function ReviveTeam(hold, tPause)
	local run = CoopSolo.run;
	local team, g = hold.team, hold.g;
	local m = g.m;
	local t = { sStep = 'revive', nGirl = g.idx, nAlive = team.AliveGirlCount, sPick = hold.sPick,
		bUnpause = tPause and tPause.bScale or nil };
	if not StandUp(team, g, t) then
		-- The revive did not take: the run ends as it always did, the revive is not used up.
		ReviveReport(t);
		return false
	end
	run.revived = true;
	-- She leads: the stock die check reads the leader's IsDead (OnGirlDeath had moved the lead to members[0]).
	t.bLeader = pcall(function() team.leader = m end);
	local tag = CoopSolo.tag;
	local kField = nil;
	if tag then
		for k, x in ipairs(tag.girls) do if x.m == m then kField = k end end
		if kField then tag.active = kField end
	end
	local back = { g };
	for _, x in ipairs(TagGirls(team)) do
		if x.m ~= m and IsDead(x.m) then
			local tx = { sStep = 'revive girl', nGirl = x.idx };
			if StandUp(team, x, tx) then back[#back + 1] = x end
			ReviveReport(tx);
		end
	end
	local nAlive = 0;
	for _, x in ipairs(TagGirls(team)) do if not IsDead(x.m) then nAlive = nAlive + 1 end end
	pcall(function() team.AliveGirlCount = nAlive end);
	t.nAliveNow = team.AliveGirlCount;
	t.nBack = #back;
	ReviveReport(t);
	Message(CoopSolo.REVIVE_TEXT);
	local nav = run.nav or {};
	Game.Timer.Add(0.1, function()
		if CoopSolo.run ~= run then return end
		for _, x in ipairs(back) do
			local ok, err = pcall(function() ReviveFinish(x, nav[x.idx], x == g) end);
			if not ok then Report('revive finish', err) end
		end
		if tag and kField and CoopSolo.tag == tag then
			local ok, res = pcall(function() return ReArrive(tag, kField) end);
			ReviveReport({ sStep = 'revive arrive', nGirl = kField, bOk = ok, bLeader = ok and res or nil,
				sError = not ok and string.sub(tostring(res), 1, 200) or nil });
			pcall(function() KeepBenched(tag) end);
		else
			pcall(function() Game.GameMode.instance.fightCamera.playerTrans = m.transform end);
		end
		-- A short guard so the boss does not finish her in the frame she stands up.
		local d = DamageOf(g);
		if d then
			SetStacks(d, 1);
			Game.Timer.Add(CoopSolo.REVIVE_GUARD, function()
				if CoopSolo.run == run and (not CoopSolo.tag or CoopSolo.tag.girls[CoopSolo.tag.active].m == g.m) then
					SetStacks(d, 0)
				end
			end);
		end
	end);
	return true;
end

-- Give up (or a revive that did not take): the state DealDie left, so the stock die check ends the run.
local function GiveUp(hold)
	local run = CoopSolo.run;
	local pc = hold.g.m.playerController;
	pcall(function() xlua.private_accessible(CS.Game.SchoolPlayerController) end);
	local t = { sStep = 'revive declined', nGirl = hold.g.idx };
	t.bLeader = pcall(function() hold.team.leader = hold.leaderWas end);
	t.bDieing = pcall(function() pc.isDieing = true end);
	ReviveReport(t);
	Game.Timer.Add(CoopSolo.REVIVE_GIVEUP_WAIT, function()
		if CoopSolo.run ~= run or run.failed then return end
		local ok, err = pcall(function() Game.GameMode.instance:GameEnd(3, false) end);
		ReviveReport({ sStep = 'revive declined end', bOk = ok, sError = err and string.sub(tostring(err), 1, 200) });
	end);
end

-- The answer to the question.
function CoopSolo.ReviveAnswer(bYes)
	local run = CoopSolo.run;
	local hold = run and run.reviveHold;
	if not hold then return end
	run.reviveHold = nil;
	local tPause = Pause(false);
	local ok, res = true, false;
	if bYes then ok, res = pcall(function() return ReviveTeam(hold, tPause) end) end
	if not ok then Report('revive', res) end
	if not (ok and res) then
		local okG, errG = pcall(function() GiveUp(hold) end);
		if not okG then Report('revive give up', errG) end
	end
end

-- Event OnNotifyGirlDeath: a girl fell. When nobody lives and the run has its revive, the fight stops and asks.
function CoopSolo.OnGirlDeath()
	local run = CoopSolo.run;
	if not run or run.revived or run.reviveHold or run.reviveAsked then return end
	local ok, err = pcall(function()
		local team = Game.TeamFighting.GetLocalTeam();
		local girls = TagGirls(team);
		if #girls == 0 then return end
		for _, g in ipairs(girls) do
			if not IsDead(g.m) then return end
		end
		-- The girl who fell just now: her die animation runs (SchoolPlayerController.isDieing). Not the leader:
		-- when nobody lives, the stock OnGirlDeath makes members[0] the leader, a girl who fell long before
		-- (Alex 2026-12-09, release 112: the revive stood up girl 1, hidden since her death, and she stood stuck).
		pcall(function() xlua.private_accessible(CS.Game.SchoolPlayerController) end);
		local g, sPick = nil, nil;
		for _, x in ipairs(girls) do
			local okD, dying = pcall(function() return x.m.playerController.isDieing end);
			if okD and dying == true and not g then g = x; sPick = 'dieing' end
		end
		local tag = CoopSolo.tag;
		if not g and tag and tag.girls[tag.active] then g = tag.girls[tag.active]; sPick = 'active' end
		if not g then
			g = girls[1];
			sPick = 'leader';
			for _, x in ipairs(girls) do if x.m == team.leader then g = x end end
		end
		run.reviveAsked = true;
		run.reviveHold = { team = team, g = g, sPick = sPick, leaderWas = team.leader };
		-- Held: the die check waits while isDieing is off.
		local t = { sStep = 'revive ask', nGirl = g.idx, sPick = sPick };
		t.bHold = pcall(function() g.m.playerController.isDieing = false end);
		local tPause = Pause(true);
		t.bScale, t.bScale2, t.bPause = tPause.bScale, tPause.bScale2, tPause.bPause;
		t.bAsk = pcall(function()
			Game.MessageBox.Dialog(CoopSolo.REVIVE_TITLE, CoopSolo.REVIVE_ASK,
				CoopSolo.REVIVE_NO, function() CoopSolo.ReviveAnswer(false) end,
				CoopSolo.REVIVE_YES, function() CoopSolo.ReviveAnswer(true) end);
		end);
		ReviveReport(t);
		-- No question on screen: the revive is used as before.
		if not t.bAsk then CoopSolo.ReviveAnswer(true) end
	end);
	if not ok then Report('revive', err) end
end

-- The hook is added at the fight start and taken off when the run ends (OnLeave).
local function ReviveHook(bOn)
	if bOn == CoopSolo.reviveHooked then return end
	local ok = pcall(function()
		if bOn then
			Game.GlobalEvent.AddLuaEvent(Game.eEventName.OnNotifyGirlDeath, CoopSolo.OnGirlDeath);
		else
			Game.GlobalEvent.RemoveLuaEvent(Game.eEventName.OnNotifyGirlDeath, CoopSolo.OnGirlDeath);
		end
	end);
	if ok then CoopSolo.reviveHooked = bOn end
end

-- Fight start of every solo run (one girl or a team).
function CoopSolo.BossStart()
	if not CoopSolo.run then return end
	local w = { seen = {}, heals = 0, cut = 0, reports = 0 };
	CoopSolo.bossWatch = w;
	Game.Timer.Add(CoopSolo.BOSS_TICK, function() BossTick(w) end);
	CoopSolo.run.nav = NavSnapshot();
	ReviveHook(true);
end

local function TagEnd()
	CoopSolo.tag = nil;
	CoopSolo.bossWatch = nil;
end

-- No helper girl past the end of the stage; the result screen offers no friend request (stock
-- UI_MissionSuccess:ShowAddFriendPanel does while AssistData.HasData()).
local function EndAssist()
	TagEnd();
	pcall(function() Game.AssistData.OnDestroy() end);
end

-- UI_MissionSuccess / UI_MissionFailed read tbLevelConfig (.Name, .LevelType); nothing else for type Pvp.
function CoopSolo.ActivityData()
	local run = CoopSolo.run;
	local conf = run and PvpCommon:GetConfig(run.nId, run.nDiff) or {};
	return { tbLevelConfig = conf };
end

-- The stage is cleared: the server pays it, then the result screen opens (CoopSolo.OnPass).
function CoopSolo.OnStagePass(map)
	local run = CoopSolo.run;
	CoopSolo.map = map;
	CoopSolo.MarkLoaded();
	local tbKill = {};
	LevelManager:PackKillMonster(tbKill);
	CoopSolo.Register();
	CoopSolo.waitPass = true;
	LuaCall:CallServer(CoopSolo.CMD_PASS, {
		nId = run.nId, nDiff = run.nDiff, nUseTime = Game.GameMode.instance.GameUsedTime,
		nFormationId = run.teamId, tbKillMonster = tbKill,
		nRevive = run.revived and 1 or 0,
	}, 5);
	-- No answer (a dropped socket, a server error): the result screen still opens, so the cleared field
	-- never stays without a way out.
	Game.Timer.Add(10, function()
		if CoopSolo.waitPass then
			CoopSolo.OnPass({ nError = -1 });
			CoopSolo.passTimedOut = true;
		end
	end);
end

function CoopSolo.OnPass(tbParam)
	-- A late 9602 answer after the 10 s fallback: the server paid, so the normal result opens.
	local bLate = not CoopSolo.waitPass and CoopSolo.passTimedOut and tbParam and tbParam.nError == nil;
	if not CoopSolo.waitPass and not bLate then return end
	CoopSolo.waitPass = false;
	CoopSolo.passTimedOut = false;
	tbParam = tbParam or {};
	local tbAward = {};
	for _, a in ipairs(tbParam.tbAward or {}) do tbAward[#tbAward + 1] = a end
	if tbParam.nError and tbParam.nError ~= 0 then
		Message(tbParam.nError == -1 and 'This run is not confirmed by the server yet.'
			or ('The server did not pay this run (error ' .. tostring(tbParam.nError) .. ').'));
	end
	CoopSolo.ShowWin(tbAward, tbParam.nMasterExp or 0, tbParam.nCardExp or 0);
end

function CoopSolo.ShowWin(tbAward, nMasterExp, nCardExp)
	EndAssist();
	UI.Open('UI_MissionSuccess', tbAward, nMasterExp, nCardExp, CoopSolo.ActivityData());
end

function CoopSolo.OnStageFail(map)
	local run = CoopSolo.run;
	CoopSolo.MarkLoaded();
	if run then
		run.failed = true;
		CoopSolo.Register();
		LuaCall:CallServer(CoopSolo.CMD_FAIL, { nId = run.nId, nDiff = run.nDiff });
	end
	EndAssist();
	UI.Open('UI_MissionFailed', CoopSolo.ActivityData());
end

function CoopSolo.OnLeave()
	if CoopSolo.run then CoopSolo.MarkLoaded() end
	if CoopSolo.run and CoopSolo.run.reviveHold then
		CoopSolo.run.reviveHold = nil;
		Pause(false);
	end
	ReviveHook(false);
	TagEnd();
	CoopSolo.run = nil;
	CoopSolo.map = nil;
	CoopSolo.waitPass = false;
	CoopSolo.passTimedOut = false;
end
