-- ======================================================================
-- CoopSolo (patch_coop_solo.py): solo runs of the Coordinated Attack (co-op) stages.
-- Every official room server is shut down, so the level info screen of a co-op stage starts the
-- stage on this phone: one player, no matchmaking. The team screen shows the player's own teams:
-- girl 1 of the chosen team fights, girls 2 and 3 are two assists (the HUD Support button calls
-- girl 2; when she has left, it calls girl 3; each once). The local server checks the run
-- (LuaCall 9601), pays it (9602) or closes it (9603). Enemies use the solo strength rows of
-- setting.u (HP x1/4, see patch_coop_solo.py); the time limit is x1.5.
--
-- The fight itself runs on the stage's co-op team (SolutionBegin + stage id), as the co-op mode did:
-- girl 1 of the chosen team is copied into its slot 1 and its slots 2 and 3 are emptied, so
-- SingleFighting:InitFightingData (every filled slot of the current team joins the fight) takes girl 1
-- alone. Assists use the stock assist girl (AssistData, as a friend's helper in a chapter): girl 2 is
-- the stock assist (AssistData.SetData before InitFightingData), girl 3 is spawned hidden with
-- SingleFighting:AddAssistData(group, true) and made the current assist (SetPlayerFightingData) when
-- girl 2 has left (AssistData.IsAssisting() back to false). Source: libil2cpp.so of Remake 0.1.3
-- (UI_Fight.<Awake>b__7_0, AssistData.Begin/End/IsAssisting, SingleFighting.AddAssistData,
-- InitFightingData, EquipManager.GetSingleSolution, CardGroup.Copy; notes in the C# repo
-- .local/coop-solo/assist/).
--
-- Fail-safe (release 82 stuck on the loading screen twice with assists, and logcat had lost the error):
-- any error while the fight is set up with assists is sent to the local server's log (LuaCall 9604,
-- logged as "lua.unhandled"). After an error in InitFightingData or the fight screens the fight is set up
-- again without assists, as releases 71-81 ran it; an error in SpawnPlayer stops the loading (a second
-- spawn could put girl 1 in twice). A run with assists that never finished loading (the app was closed on
-- the loading screen) turns the assists off for the next runs, with a message.
-- ======================================================================
CoopSolo = {};
CoopSolo.CMD_ENTER = 9601;
CoopSolo.CMD_PASS = 9602;
CoopSolo.CMD_FAIL = 9603;
CoopSolo.CMD_REPORT = 9604;
CoopSolo.TIME_FACTOR = 1.5;
CoopSolo.STRENGTH_BASE = 20000;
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

CoopSolo.HINT_KEY = 'CoopSoloAssistHint';
CoopSolo.HINT = 'Solo: girl 1 of the team fights. Girls 2 and 3 are your assists: '
	.. 'tap Support to call girl 2, and when she has left, tap it again for girl 3.';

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

-- The loading steps of a solo run in the same log (sWhere 'progress'): the assists in the fight after Init,
-- then the stage shown (Online.lua, after the base OnEnter hid the loading screen). A loading that stops with
-- no error shows the last step.
function CoopSolo.Progress(sStep)
	local run = CoopSolo.run;
	local nAssists = run and run.assists and #run.assists or 0;
	pcall(function()
		LuaCall:CallServer(CoopSolo.CMD_REPORT, { sWhere = 'progress', sStep = sStep, nAssists = nAssists });
	end);
end

-- A run whose team has girl 2 or 3 marks its loading (OnEnter) and clears the mark when the stage is shown
-- (Online.lua, after the base OnEnter) or ends. A mark still set at the next Solo means the app was closed on
-- the loading screen:
-- the assists go off. The number in ASSIST_OFF_KEY goes up when a release changes the assists, so they
-- come back on with it.
-- Both keys end in 2 since the screens-before-spawn fix: a mark left by a stuck release 82-85 run is not read.
CoopSolo.LOADING_KEY = 'CoopSoloAssistLoading2';
CoopSolo.ASSIST_OFF_KEY = 'CoopSoloAssistOff2';
CoopSolo.ASSIST_OFF_TEXT = 'Solo assists are off: the last solo run with assists did not finish loading. '
	.. 'Girl 1 of the team still fights.';

function CoopSolo.AssistsAllowed()
	return GetPref(CoopSolo.ASSIST_OFF_KEY) ~= 1;
end

function CoopSolo.MarkLoaded()
	if GetPref(CoopSolo.LOADING_KEY) == 1 then SetPref(CoopSolo.LOADING_KEY, 0) end
end

local function CheckLastLoad()
	if GetPref(CoopSolo.LOADING_KEY) ~= 1 then return end
	SetPref(CoopSolo.LOADING_KEY, 0);
	SetPref(CoopSolo.ASSIST_OFF_KEY, 1);
	CoopSolo.Report('hang', 'the last solo run with assists did not finish loading: assists off');
	Game.MessageBox.Simple(CoopSolo.ASSIST_OFF_TEXT);
end

-- Once per install: what girls 2 and 3 do in a solo run.
local function ShowHint()
	if GetPref(CoopSolo.HINT_KEY) == 1 then return end
	Game.MessageBox.Simple(CoopSolo.HINT);
	SetPref(CoopSolo.HINT_KEY, 1);
end

-- Tap on Solo: the player's teams (UI_Formation, level type Pvp), then Fight -> Enter.
-- The stage row goes in with nType 0: nType 1 (3P3C) makes the team screen the locked one-girl
-- co-op team (UI_Formation "Single"), which has no room for the two assists.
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
	if CoopSolo.AssistsAllowed() then ShowHint() end
end

-- The team the player chose on the team screen (one of the six own teams).
function CoopSolo.TeamId()
	return me.currentEquipSolutionId;
end

-- The stage's co-op team: the fight runs on it (girl 1 only).
function CoopSolo.FightTeamId(nId)
	return PvpCommon.CheckSolutionId(Online.FightConfig.SolutionBegin + nId);
end

-- Girl 1 of the chosen team into slot 1 of the co-op team, its slots 2 and 3 emptied. The stock
-- EquipManager.GetSingleSolution does the same copy but only into an empty co-op team (and strips the
-- runes), so it cannot follow a change of girl 1. EquipManager.GetEquipSolution makes a missing team.
-- Local only: the server never reads this team (LuaCall 9601/9602 take the chosen team id for the log).
function CoopSolo.SetFightTeam(nFightId, nTeamId)
	local ok, err = pcall(function()
		local src = Game.EquipManager.GetEquipSolution(nTeamId);
		local dst = Game.EquipManager.GetEquipSolution(nFightId);
		src:GetGroup(0):Copy(dst:GetGroup(0));
		dst:GetGroup(1):Clear();
		dst:GetGroup(2):Clear();
	end);
	if not ok then CoopSolo.Report('fight team', err) end
	return ok;
end

-- Girl 1 of the team must be set: she is the one who fights.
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
		Message('Put a girl in slot 1 of the team: she fights. Girls 2 and 3 are your assists.');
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
	CoopSolo.SetFightTeam(p.fightTeamId, p.teamId);
	me.currentEquipSolutionId = p.fightTeamId;
	if CoopSolo.AssistsAllowed() and #CoopSolo.AssistGroups(p.teamId) > 0 then SetPref(CoopSolo.LOADING_KEY, 1) end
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

-- ---------------------------------------------------------------- assists (girls 2 and 3 of the team)

-- Girls 2 and 3 of the team, from a copy of it (the fight never changes the saved team).
function CoopSolo.AssistGroups(nTeamId)
	local out = {};
	local ok, err = pcall(function()
		local sol = Game.EquipManager.CopyEquipSolution(nTeamId);
		for i = 1, 2 do
			local g = sol and sol:GetGroup(i);
			local card = g and g.MainCharacterCard;
			if card then
				local nGirl = card.D;
				local nAttr = 0;
				pcall(function() nAttr = Game.Utils.EnumToInt(card.AttributeType) end);
				out[#out + 1] = { group = g, nGirl = nGirl, nAttr = nAttr,
					name = UIText('itemsort.girl' .. tostring(nGirl)) or '' };
			end
		end
	end);
	if not ok then CoopSolo.Report('assist groups', err) end
	return out;
end

-- Online.lua calls this just before SingleFighting:InitFightingData, which spawns girl 2 as the stock
-- assist (from AssistData.GetData()) after the team of the current solution (the co-op team, girl 1).
-- GameMode.IsTestFightCountOpen must stay off: with it on, InitFightingData skips the player's team and
-- builds a developer test team (SingleFighting.TestFightingData).
function CoopSolo.BeforeInitFighting()
	local run = CoopSolo.run;
	CoopSolo.assistQueue = nil;
	if not run then return end
	run.assists = CoopSolo.AssistGroups(run.teamId);
	local first = run.assists[1];
	local ok, err = pcall(function()
		if first then
			Game.AssistData.SetData(first.group, 0, first.name, 0);
		else
			Game.AssistData.OnDestroy();
		end
	end);
	if not ok then CoopSolo.Report('first assist', err) end
end

local function DebugList()
	local ok, list = pcall(function() return Game.AssistData.DebugFighintDataList end);
	return ok and list or nil;
end

local function ClearDebugList()
	local list = DebugList();
	if list then pcall(function() list:Clear() end) end
end

-- Online.lua calls this just after InitFightingData: girl 3 is spawned hidden as a second assist girl.
-- AddAssistData(group, true) adds her to the local team and to AssistData.DebugFighintDataList; she is
-- taken out of that list again, so only the current assist gets AssistData.End at the end of the fight.
function CoopSolo.AfterInitFighting()
	local run = CoopSolo.run;
	if not run or not run.assists then return end
	local queue = {};
	for i = 2, #run.assists do
		local a = run.assists[i];
		local ok, err = pcall(function()
			ClearDebugList();
			Game.SingleFighting.Ins:AddAssistData(a.group, true);
			local list = DebugList();
			pcall(function() a.data = list[list.Count - 1] end);
			if not a.data then a.data = Game.AssistData.GetNextDebugFightingData() end
			ClearDebugList();
		end);
		if ok and a.data then
			queue[#queue + 1] = a;
		else
			CoopSolo.Report('second assist', err or 'no fighting data');
		end
	end
	CoopSolo.assistQueue = queue;
	if #queue > 0 then CoopSolo.WatchAssists(queue) end
end

-- No assist in this run (none set, the watch stopped, the hidden one out of the debug list).
function CoopSolo.DropAssists()
	CoopSolo.assistQueue = nil;
	if CoopSolo.run then CoopSolo.run.assists = nil end
	pcall(function() Game.AssistData.OnDestroy() end);
	ClearDebugList();
end

-- Online.lua Init (inside the loading): the fight data, the fight screens (fnOpenScreens: UI_Fight, UI_HUD,
-- UI_CutIn) and the spawn of the girls.
-- With assists the screens open BEFORE SpawnPlayer, as Chapter.lua does (Enter: UI_Fight, UI_HUD, UI_CutIn, then
-- SpawnPlayer). SpawnPlayer -> GameMode.NotifyPlayerInitComplete -> SingleUIInterface..ctor calls
-- HUD_Hp.ins:InitAssistHp for each assist member (fight data flag 0x21; libil2cpp 0x17cb428-0x17cb46c), and
-- HUD_Hp.ins exists only once UI_HUD is open. Online.lua opened the screens after SpawnPlayer, so release 82-85
-- stopped there with a NullReferenceException (server.log 2026-12-03 03:53:14Z, LuaCall 9604 'spawn').
-- Without assists the order stays as releases 71-81 ran it (SpawnPlayer, then the screens).
-- Errors: an error in InitFightingData or the screens with assists is reported and the fight data are made again
-- without them (no girl is spawned yet; InitFightingData makes a new local room and fight data list,
-- Fight.InitLocal). An error in SpawnPlayer with assists is reported and stops the loading: it may have spawned
-- girl 1 already, and a second spawn would put her in twice; the loading mark stays, so the next Solo turns the
-- assists off. bInitData: Online.FightInterface is not set up (always so in a solo run).
function CoopSolo.InitFight(bInitData, fnOpenScreens)
	local bData = false;
	if bInitData and CoopSolo.run and CoopSolo.AssistsAllowed() then
		local ok, err = pcall(function()
			CoopSolo.BeforeInitFighting();
			Game.SingleFighting.Ins:InitFightingData();
			CoopSolo.AfterInitFighting();
		end);
		if ok then
			bData = true;
		else
			CoopSolo.Report('assists', err);
		end
	end
	if not bData then
		CoopSolo.DropAssists();
		if bInitData then Game.SingleFighting.Ins:InitFightingData(); end
	end
	local run = CoopSolo.run;
	if not (run and run.assists and #run.assists > 0) then
		Game.GameMode.instance:SpawnPlayer();
		fnOpenScreens();
		return
	end
	CoopSolo.OpenFightUI(fnOpenScreens, bInitData);
	if not (run.assists and #run.assists > 0) then
		Game.GameMode.instance:SpawnPlayer();
		return
	end
	local ok, err = pcall(function() Game.GameMode.instance:SpawnPlayer() end);
	if ok then return end
	CoopSolo.Report('spawn', err);
	CoopSolo.DropAssists();
	error(err, 0);
end

-- The fight screens before SpawnPlayer (UI_Fight.Awake reads the first assist for the Support button). An error
-- is reported, the assists dropped, the fight data made again without them (no girl spawned yet) and the screens
-- opened again.
function CoopSolo.OpenFightUI(fnOpen, bInitData)
	local ok, err = pcall(fnOpen);
	if ok then return end
	CoopSolo.Report('fight screens', err);
	CoopSolo.DropAssists();
	pcall(function() UI.Close('UI_Fight') end);
	pcall(function() UI.Close('UI_HUD') end);
	if bInitData then Game.SingleFighting.Ins:InitFightingData(); end
	fnOpen();
end

-- The HUD Support button (UI_Fight) for the next assist girl: the stock button calls
-- AssistData.Begin() (the current assist) unless its timer mask "Bg/Mask" (BgTime) is shown; the end of
-- an assist greys the icon (SetSupportDisable). Same look as UI_Fight.Awake gives the first one.
function CoopSolo.ShowSupport(a)
	pcall(function() xlua.private_accessible(CS.Game.UI_Fight) end);
	local ui = Game.UI_Fight.Ins;
	if not ui then return end
	pcall(function()
		local img = ui.BgIcon:GetComponent('Image');
		img.material = nil;
		img.sprite = Sprite(string.format('UI/UI_FightNpc/icon_girl_%02d.png', a.nGirl));
	end);
	pcall(function() ui.BgReady:GetComponent('Image').color = ui.AttColor[a.nAttr] end);
	pcall(function() ui.BgName.text = a.name end);
	pcall(function() ui:SetSupportMask(0) end);
	local ok, err = pcall(function() ui.BgTime:SetActive(false) end);
	if not ok then CoopSolo.Report('support button', err) end
end

function CoopSolo.NextAssist(queue)
	local a = table.remove(queue, 1);
	if not a then return end
	Game.AssistData.SetPlayerFightingData(a.data);
	CoopSolo.ShowSupport(a);
end

-- Every 0.5 s while assists wait: the current assist has been called (IsAssisting) and has left again
-- (IsAssisting false: AssistData.End hides her when her exit is over), or 30 s have passed since she
-- came (MaxTime 20 s + the exit) -> the next one. IsAssisting throws when her controller is gone; such a
-- tick counts as busy, so the 30 s limit still moves on.
CoopSolo.ASSIST_TICK = 0.5;
CoopSolo.ASSIST_MAX_TICKS = 60;
function CoopSolo.WatchAssists(queue)
	local nBusy = 0;
	local bLogged = false;
	local function tick()
		if CoopSolo.assistQueue ~= queue or #queue == 0 then return end
		local ok, busy = pcall(function() return Game.AssistData.IsAssisting() end);
		if not ok then
			if not bLogged then CoopSolo.Report('IsAssisting', busy) end
			bLogged = true;
			busy = nBusy > 0;
		end
		if busy then
			nBusy = nBusy + 1;
		end
		if (nBusy > 0 and not busy) or nBusy > CoopSolo.ASSIST_MAX_TICKS then
			nBusy = 0;
			CoopSolo.NextAssist(queue);
		end
		Game.Timer.Add(CoopSolo.ASSIST_TICK, tick);
	end
	Game.Timer.Add(CoopSolo.ASSIST_TICK, tick);
end

-- No assist past the end of the stage; the result screen offers no friend request for her (stock
-- UI_MissionSuccess:ShowAddFriendPanel does while AssistData.HasData()).
local function EndAssists()
	CoopSolo.assistQueue = nil;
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
	CoopSolo.assistQueue = nil;
	CoopSolo.MarkLoaded();
	local tbKill = {};
	LevelManager:PackKillMonster(tbKill);
	CoopSolo.Register();
	CoopSolo.waitPass = true;
	LuaCall:CallServer(CoopSolo.CMD_PASS, {
		nId = run.nId, nDiff = run.nDiff, nUseTime = Game.GameMode.instance.GameUsedTime,
		nFormationId = CoopSolo.TeamId(run.nId), tbKillMonster = tbKill,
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
	EndAssists();
	UI.Open('UI_MissionSuccess', tbAward, nMasterExp, nCardExp, CoopSolo.ActivityData());
end

function CoopSolo.OnStageFail(map)
	local run = CoopSolo.run;
	CoopSolo.MarkLoaded();
	if run then
		CoopSolo.Register();
		LuaCall:CallServer(CoopSolo.CMD_FAIL, { nId = run.nId, nDiff = run.nDiff });
	end
	EndAssists();
	UI.Open('UI_MissionFailed', CoopSolo.ActivityData());
end

function CoopSolo.OnLeave()
	if CoopSolo.run then CoopSolo.MarkLoaded() end
	CoopSolo.run = nil;
	CoopSolo.map = nil;
	CoopSolo.waitPass = false;
	CoopSolo.assistQueue = nil;
end
