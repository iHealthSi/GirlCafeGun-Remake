-- ======================================================================
-- CoopSolo (patch_coop_solo.py): solo runs of the Coordinated Attack (co-op) stages.
-- Every official room server is shut down, so the level info screen of a co-op stage starts the
-- stage on this phone: one player, the stage's one-girl team, no matchmaking. The local server
-- checks the run (LuaCall 9601), pays it (9602) or closes it (9603). Enemies use the solo strength
-- rows of setting.u (HP x1/4, see patch_coop_solo.py); the time limit is x1.5.
-- ======================================================================
CoopSolo = {};
CoopSolo.CMD_ENTER = 9601;
CoopSolo.CMD_PASS = 9602;
CoopSolo.CMD_FAIL = 9603;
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

-- Tap on Solo: the stage's one-girl team (UI_Formation, level type Pvp), then Fight -> Enter.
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
	UI.CloseAndOpen('UI_Formation', nil, function() CoopSolo.Enter() end,
		ActivitiesLogic.ActivityType.Pvp, conf, conf.Name);
end

function CoopSolo.TeamId(nId)
	return PvpCommon.CheckSolutionId(Online.FightConfig.SolutionBegin + nId);
end

function CoopSolo.Enter()
	local p = CoopSolo.pending;
	if not p then return end
	CoopSolo.Register();
	LuaCall:CallServer(CoopSolo.CMD_ENTER,
		{ nId = p.nId, nDiff = p.nDiff, nFormationId = CoopSolo.TeamId(p.nId) }, 5);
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
	me.currentEquipSolutionId = CoopSolo.TeamId(p.nId);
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
	UI.Open('UI_MissionSuccess', tbAward, nMasterExp, nCardExp, CoopSolo.ActivityData());
end

function CoopSolo.OnStageFail(map)
	local run = CoopSolo.run;
	if run then
		CoopSolo.Register();
		LuaCall:CallServer(CoopSolo.CMD_FAIL, { nId = run.nId, nDiff = run.nDiff });
	end
	UI.Open('UI_MissionFailed', CoopSolo.ActivityData());
end

function CoopSolo.OnLeave()
	CoopSolo.run = nil;
	CoopSolo.map = nil;
	CoopSolo.waitPass = false;
end
