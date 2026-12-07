-- ========================================================
-- @File	: Online.lua
-- @Brief	: 联机关卡 (co-op stage map controller)
-- Offline build (patch_coop_solo.py): this file replaces the released diagnostic Online.lua
-- ("FIXDBG_ONLINE": message boxes at each step and a forced local start after 15 s). The online path
-- keeps the released timing fix (SetLoadingEnd at 0.2 s, retried every 0.5 s for 15 s) without the
-- message boxes and without the forced start. A solo run (CoopSolo, PvpClient.lua) plays the stage on
-- this phone: Online.FightConfig.IsOnline is false, so the stage script starts at once; the enemies
-- use the solo strength rows; the result goes to CoopSolo.
-- ========================================================
local tbClass = Map.Register('Online');

local function IsSolo()
	return CoopSolo ~= nil and CoopSolo.IsActive ~= nil and CoopSolo.IsActive();
end

local function Traceback(e)
	local ok, s = pcall(debug.traceback, tostring(e), 2);
	return ok and s or tostring(e);
end

-- 加载
function tbClass:OnLoading(pMap)
	self.super:OnLoading(pMap);
	Game.SoundManager.SetOnAllSound(false, 1);
end

-- 进入地图调用
function tbClass:OnEnter()
	if me then
		LevelManager:UpdatePlayerInfo(me.CurrentEquipSolution)
	end

	if ActivitiesLogic then
		ActivitiesLogic.CurActivityType = ActivitiesLogic.ActivityType.Pvp;
	end

	Game.GameMode.levelType = Online.FightConfig.LevelType;

	if not me then
		Game.GlobalEvent.DispatchLuaEvent(Game.eEventName.OnEnterScene);
	end
	Game.GameMode.instance.fightCamera:InitCamera();

	-- 兼容单机关卡
	if not PvpClient.nChapter then
		PvpClient.nChapter = 500;
		PvpClient.nIndex = 1;
		PvpClient.nDiff = 1;
	end

	Game.AssetPreload.SetChapterId(PvpClient.nChapter, PvpClient.nIndex, PvpClient.nDiff);
	local info = PvpCommon:GetConfig(PvpClient.nIndex, PvpClient.nDiff);
	Game.GameMode.MonLevel = info.nEnemyLevel;
	local nStrength = info.nMonsterStrength;
	if IsSolo() then
		nStrength = CoopSolo.Strength(nStrength);
	end
	Game.SingleFighting.SetMonsterStrengthType(nStrength);
	if info.nCloseLevelSuppress == 0 then
		Game.GameMode.BaseZDL = info.nBaseZDL;
	end

	Game.AssetPreload.DO(function()
		-- A solo run sends an error of its loading to the server log (CoopSolo.Report) before it stops.
		local ok, err = xpcall(function()
			self:Init();
			if Online.FightConfig.IsServer or not Online.FightConfig.IsOnline then self.super:OnEnter(); end
			Game.AssetPreload.BeginAsyncLoad();
			-- The base OnEnter (Map.lua) hid the loading screen: the stage is shown. OnReady is the PvP room's
			-- step and never runs in a solo run.
			if IsSolo() then
				CoopSolo.MarkLoaded();
				CoopSolo.Progress('stage shown');
			end
		end, Traceback);
		if not ok then
			if IsSolo() then CoopSolo.Report('load', err) end
			error(err, 0);
		end
	end)
	Game.GlobalEvent.DispatchLuaEvent(Game.eEventName.OnGameQulitySettingChanged_OnlineMode)
end

-- Online client: tell the room the scene is loaded until it starts the fight (released timing fix).
local function RetryLoadingEnd()
	local nTick = 0;
	local function tick()
		nTick = nTick + 1;
		if tbClass.bStarted or nTick > 30 then return end
		if Online.FightConfig.IsOnline and not Online.FightConfig.IsServer then
			pcall(function() Online.FightInterface.SetLoadingEnd(); end);
		end
		Game.Timer.Add(0.5, tick);
	end
	Game.Timer.Add(0.2, tick);
end

function tbClass:Init()
	Game.SoundManager.ResumeAllSound();
	tbClass.bStarted = false;

	local bSolo = IsSolo();
	local bInitData = not Online.FightInterface.IsInit();
	local function OpenScreens()
		UI.Open("UI_Fight");
		UI.Close("UI_Fight");

		UI.Open("UI_HUD");

		UI.Open("UI_CutIn");
		UI.Close("UI_CutIn");
	end
	if bSolo then
		-- Solo: the whole team fights (girl switching as in a chapter stage); girl 1 alone after an error.
		-- CoopSolo opens the screens itself (with the team before SpawnPlayer, as Chapter.lua).
		CoopSolo.InitFight(bInitData, OpenScreens);
	else
		if bInitData then Game.SingleFighting.Ins:InitFightingData(); end
		Game.GameMode.instance:SpawnPlayer();
	end

	if not Online.FightConfig.IsServer and Online.FightConfig.IsOnline then
		RetryLoadingEnd();
	end
	Online.FightInterface.SetFightStartCall(tbClass.fightStartCall);

	if not Online.FightConfig.IsServer then
		if not bSolo then OpenScreens() end
		GameManager.DebugWWiseSound(false, 0.2)
	end

	-- 纯本地立即开战；在线客户端等服务器（SetFightStartCall）
	if not Online.FightConfig.IsServer and not Online.FightConfig.IsOnline then
		self.fightStartCall();
	end
	Online.FightConfig.IsServerLoadingEnd = true;
	if bSolo then CoopSolo.Progress('init done') end
end

-- 准备就绪
function tbClass:OnReady()
	Game.Loading.Hide();
end

-- 离开地图调用
function tbClass:OnLeave()
	Game.GlobalEvent.DispatchLuaEvent(Game.eEventName.OnGameQulitySettingChanged, Game.GameSetting.Instance.GameQualitySetting)
	if CoopSolo and CoopSolo.OnLeave then CoopSolo.OnLeave() end
end

function tbClass:OnPass()
	if Online.FightConfig.IsServer then
		return
	end
	self:CloseOthersUI();

	if IsSolo() then
		return CoopSolo.OnStagePass(self);
	end

	if Online.FightConfig.isTeamFight then
		UI.Open("UI_BattleResult")
	else
		UI.Open("UI_PVPSuccess");
	end
end

function tbClass:OnFailed(pMap)
	self:CloseOthersUI();

	if Online.FightConfig.isEC then
		UI.Open("UI_BattleSuccess");
		return
	end
	if IsSolo() then
		CoopSolo.OnStageFail(self);
	else
		UI.Open("UI_MissionFailed");
	end
	Game.Timer.Add(0.4, function()
		CS.Game.GameMode.AddBlurOptimized();
		local blur = CS.Game.GameMode.GetBlur()
		Game.DoTweenHelpter.DoBlur(blur, 0, 3, 2, 1)
	end)
	local one = CS.Game.GameMode.AddCameraInverseRender("Assets/FastShadow/Materials/ImageGrey.mat");
	one:DoGradual("_Slider", 1, 0, 1.5, 1)
end

function tbClass.fightStartCall()
	tbClass.bStarted = true;
	local bSolo = IsSolo();
	if not Online.FightConfig.IsServer then
		if Online.FightConfig.isEC then
			UI.Open("UI_BattleFight");
		else
			UI.Close("UI_BattleFight");
			UI.Open("UI_Fight");
			-- The team HUD (teammates, room exit) has no room in a solo run.
			if not bSolo then UI.Open("UI_FightPvP") end
		end

		if Online.FightConfig.isTeamFight then
			UI.Open("UI_KillInfo")
			Game.GameMode.isTimeOverSuccess = true;
			Game.UI_Fight.Ins:CloseAutoFight()
			Game.GameMode.IsAutoFight = false
		end

		Game.GameMode.CanAutoFight = true;
		Game.GlobalEvent.DispatchLuaEvent(Game.eEventName.OnGameQulitySettingChanged_Reflection, false)
	end

	local nTime = 300;
	local info = Online.FightConfig.GetCurrentInfo();
	if info then nTime = info.LevelTime end
	if bSolo then nTime = CoopSolo.LevelTime(nTime) end
	Game.GameMode.instance:GameStart(nTime);
	-- Solo with two or three girls: one girl on the field, the Support button swaps (CoopSolo.TagStart).
	if bSolo then CoopSolo.TagStart() end
	-- Solo: bosses get less HP and keep only part of every heal (CoopSolo.BossStart).
	if bSolo then CoopSolo.BossStart() end
end

function tbClass:CloseOthersUI()
	UI.Close("UI_Fight");
	UI.Close("UI_HUD");
	UI.Close("UI_FightPvP");
	UI.Close("UI_KillInfo");
end
