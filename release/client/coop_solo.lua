-- ======================================================================
-- CoopSolo (patch_coop_solo.py): solo runs of the Coordinated Attack (co-op) stages.
-- Every official room server is shut down, so the level info screen of a co-op stage starts the
-- stage on this phone: one player, no matchmaking. The team screen shows the player's own teams, and
-- the whole chosen team fights, as in a chapter stage: the girl-switch button of the fight HUD swaps
-- girls in and out, each girl has her own HP and skills, and when the girl on the field falls the next
-- one comes in; a fallen girl stays out (the stock team rules; not yet seen in play on this map, 2026-12-03).
-- The local server checks the run (LuaCall 9601), pays it (9602) or closes it (9603). Enemies use the solo
-- strength rows of setting.u (HP x1/4, attack x1.5, see patch_coop_solo.py); the time limit is x1.5.
--
-- The fight runs on the stage's co-op team (SolutionBegin + stage id), as the co-op mode did: the chosen
-- team is copied into it before the map loads (CardGroup:Copy per slot), and SingleFighting:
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

CoopSolo.HINT_KEY = 'CoopSoloTeamHint';
CoopSolo.HINT = 'Solo: your whole team fights. Swap girls in and out with the girl button; each girl has '
	.. 'her own HP and skills. When the girl on the field falls, the next one comes in, and the fallen girl '
	.. 'stays out.';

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
function CoopSolo.Start(view, nId, nDiff)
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
	CoopSolo.pending = { nId = nId, nDiff = nDiff, mapId = mapId };
	-- The team screen opens on me.currentEquipSolutionId; after a run that is the co-op team (above 6), which
	-- the screen would turn into team 1. Open it on the team of the last run instead.
	if CoopSolo.lastTeamId then me.currentEquipSolutionId = CoopSolo.lastTeamId end
	local formConf = Copy(conf);
	formConf.nType = 0;
	UI.CloseAndOpen('UI_Formation', nil, function() CoopSolo.Enter() end,
		ActivitiesLogic.ActivityType.Pvp, formConf, conf.Name);
	CheckLastLoad();
	if CoopSolo.TeamAllowed() then ShowHint() end
end

-- The team the player chose on the team screen (one of the six own teams).
function CoopSolo.TeamId()
	return me.currentEquipSolutionId;
end

-- The stage's co-op team: the fight runs on it.
function CoopSolo.FightTeamId(nId)
	return PvpCommon.CheckSolutionId(Online.FightConfig.SolutionBegin + nId);
end

-- The chosen team into the co-op team: every slot (bTeam) or girl 1 alone. A filled slot is copied with
-- CardGroup:Copy (girl, weapon, support cards, runes), an empty one is cleared. The stock
-- EquipManager.GetSingleSolution copies girl 1 only into an empty co-op team (and strips the runes).
-- EquipManager.GetEquipSolution makes a missing team. Local only: the server never reads this team (LuaCall
-- 9601/9602 take the chosen team id). -> number of girls in the fight team, or nil on an error.
function CoopSolo.SetFightTeam(nFightId, nTeamId, bTeam)
	local nGirls = 0;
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
	-- Back from the fight: the co-op list, then this stage's level info.
	UI.ClearStack();
	UI.CloseAll();
	UI.PushStack('UI_FightMode');
	UI.PushStack('UI_Raid');
	UI.PushStack('UI_LevelInfoRaid', conf);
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

-- No helper girl past the end of the stage; the result screen offers no friend request (stock
-- UI_MissionSuccess:ShowAddFriendPanel does while AssistData.HasData()).
local function EndAssist()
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
	}, 5);
	-- No answer (a dropped socket, a server error): the result screen still opens, so the cleared field
	-- never stays without a way out.
	Game.Timer.Add(10, function()
		if CoopSolo.waitPass then CoopSolo.OnPass({ nError = -1 }) end
	end);
end

function CoopSolo.OnPass(tbParam)
	if not CoopSolo.waitPass then return end
	CoopSolo.waitPass = false;
	tbParam = tbParam or {};
	local tbAward = {};
	for _, a in ipairs(tbParam.tbAward or {}) do tbAward[#tbAward + 1] = a end
	if tbParam.nError and tbParam.nError ~= 0 then
		Message(tbParam.nError == -1 and 'The server did not answer: this run was not paid.'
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
		CoopSolo.Register();
		LuaCall:CallServer(CoopSolo.CMD_FAIL, { nId = run.nId, nDiff = run.nDiff });
	end
	EndAssist();
	UI.Open('UI_MissionFailed', CoopSolo.ActivityData());
end

function CoopSolo.OnLeave()
	if CoopSolo.run then CoopSolo.MarkLoaded() end
	CoopSolo.run = nil;
	CoopSolo.map = nil;
	CoopSolo.waitPass = false;
end
