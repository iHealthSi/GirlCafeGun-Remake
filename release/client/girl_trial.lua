-- UI_GirlTest for the prefab of the release (release recipe patch_girl_trial.py).
-- The stock script looks for Right/ImageGirl, Right/Container/Des and a "Scroll View" list that the prefab of
-- the release does not have (its stage page is a node page: Node/List/Top/BtnGo, Node/List/Below with the six
-- goals and a start button, a first-clear RewardItem, Right/BtnNext). OnInit stopped at the first missing
-- node, so no stage was ever listed. This script drives the nodes the prefab has, in the same flow as the
-- stock one: a stage opens UI_LevelInfoNew as a child (LevelType 5, the trial stage), whose fight button goes
-- to the formation of the trial and into the map. Nothing here sends a call; the stock Lua does that.
local tbClass = UI.Register('UI_GirlTest');

local STAGES = 5
local GOALS = 6
local PLAYER_AREA = '角色试练'
-- Canvas order of the screen. uiconfig.txt gives UI_GirlTest layer 101 and UI_Player (the top bar with Back and
-- Home) 99, and UI.Open sets the canvas order to the layer before OnOpen: the full-screen trial page covered the bar.
-- 82 is the layer of UI_FightMode, the event list this screen replaces: under the bar, under the pages the screen
-- opens (UI_Challenge 102, UI_CafeImgHelp 201, UI_ItemNormal 995).
local SCREEN_ORDER = 82
local LIST = 'Node/List/'
local BELOW = LIST .. 'Below/'

-- Text of a key, or the fallback when the text table has no such key.
local function str(key, fallback)
	local ok, text = pcall(Text, key)
	if ok and text ~= nil and text ~= '' and text ~= key then return text end
	return fallback or ''
end

local function setActive(trans, on)
	if trans then trans.gameObject:SetActive(on) end
end

local function setText(txt, value)
	if txt then txt.text = tostring(value) end
end

function tbClass:OnInit()
	self.btnStage = self:GetComponent('Button', LIST .. 'Top/BtnGo')
	self.txtStage = self:GetComponent('Text', LIST .. 'Top/BtnGo/Text')
	self.goStageNormal = self:Find(LIST .. 'Top/BtnGo/Normal')
	self.goStageBoss = self:Find(LIST .. 'Top/BtnGo/Boss')
	self.txtTitle = self:GetComponent('Text', BELOW .. 'TitleBg/Text')
	self.txtName = self:GetComponent('Text', BELOW .. 'Levelinfo/Name')
	self.goComplete = self:Find(BELOW .. 'Levelinfo/Name/Complete')
	self.txtComplete = self:GetComponent('Text', BELOW .. 'Levelinfo/Name/Complete/Text')
	self.slider = self:GetComponent('Slider', BELOW .. 'Levelinfo/Slider')
	self.txtSlider = self:GetComponent('Text', BELOW .. 'Levelinfo/Slider/Num')
	self.goItemList = self:Find(BELOW .. 'Levelinfo/ItemList')
	self.tfGoals = self:Find(BELOW .. 'Levelinfo/ItemList/Grid')
	self.btnStart = self:GetComponent('Button', BELOW .. 'Btn')
	self.tfReward = self:Find(LIST .. 'RewardItem')
	self.btnReward = self:GetComponent('Button', LIST .. 'RewardItem')
	self.txtTime = self:GetComponent('Text', 'Right/Container/Time/Text')
	self.nIdx = 1

	-- The prefab draws other node styles that this page does not use.
	setActive(self:Find('Node/Boss'), false)
	setActive(self:Find('Node/Normal'), false)
	setActive(self:Find('Node/SecondNode'), false)

	-- A tap on the stage button or the arrow shows the next stage; the back arrow (a copy of it) the one before.
	local function nextStage() self:ShowStage(self.nIdx % STAGES + 1) end
	local function prevStage() self:ShowStage((self.nIdx - 2) % STAGES + 1) end
	local ok, err = pcall(self.AddPrevArrow, self, prevStage)
	if not ok then print('[girl trial] no back arrow: ' .. tostring(err)) end
	if self.btnStage then
		self.btnStage.onClick:RemoveAllListeners()
		self.btnStage.onClick:AddListener(nextStage)
	end
	self:OnClickAndClear('Right/BtnNext', nextStage)
	self:OnClickAndClear(BELOW .. 'Btn', function() self:OpenStage() end)
	self:OnClickAndClear('Right/Container/BtnDes', function()
		local images = ActivitiesConfig and ActivitiesConfig.tbHelpImages and ActivitiesConfig.tbHelpImages[1]
		if images then UI.Open('UI_CafeImgHelp', images) end
	end)
	self:OnClickAndClear('Right/Container/BtnReward', function() UI.Open('UI_Challenge') end)
end

-- The prefab has one arrow (Right/BtnNext, on the right of the stage panel). Its copy, turned to point left, goes on
-- the left of the panel at a third of the next arrow's distance (the girl's picture is further left).
function tbClass:AddPrevArrow(prevStage)
	local nextBtn = self:Find('Right/BtnNext')
	if not nextBtn or self:Find('Right/BtnPrev') then return end
	local copy = CS.UnityEngine.Object.Instantiate(nextBtn.gameObject, nextBtn.parent)
	copy.name = 'BtnPrev'
	local t = copy.transform
	local s = nextBtn.localScale
	t.localScale = CS.UnityEngine.Vector3(-s.x, s.y, s.z)
	local below = self:Find('Node/List/Below')
	if below then
		local p = below:InverseTransformPoint(nextBtn.position)
		local r = below.rect
		t.position = below:TransformPoint(CS.UnityEngine.Vector3(r.xMin - (p.x - r.xMax) / 3, p.y, p.z))
	end
	local btn = copy:GetComponent('Button')
	btn.onClick:RemoveAllListeners()
	btn.onClick:AddListener(prevStage)
end

function tbClass:OnOpen()
	Game.EquipManagerLocal.Instance:Init(1)
	-- The current channel is the trial one (UI_FightMode:OnOpen turns it off again).
	Game.EquipManagerLocal.IsGirlTest = true

	self:ClearChildCache('UI_LevelInfoNew')
	self.Config_GirlTest = GirlTestLogic:GetGirlTest_Now()
	self.Config_GirlTest_Level = {}
	for k = 1, STAGES do
		self.Config_GirlTest_Level[k] = GirlTestLogic:GetGirlTest_Level_Now(k)
	end

	UI.Open('UI_Background')
	UI.Call('UI_Background', 'Change', 'BG/bg_activity.png')
	-- The area key of UI_Player:ShowOrHide, not a text: only this key shows the Back and Home buttons.
	UI.Call('UI_Player', 'ShowOrHide', PLAYER_AREA)
	local canvas = self.pRoot and self.pRoot:GetComponent('Canvas')
	if canvas then canvas.sortingOrder = SCREEN_ORDER end
	self:ShowStage(self.nIdx or 1)
end

function tbClass:TryReturn()
	if UI.IsOpen('UI_LevelInfoNew') then
		UI.Call('UI_LevelInfoNew', 'OnClickClose')
		self:ShowOrHideSelf(true)
		-- The stars of the stage may have changed.
		self:ShowStage(self.nIdx or 1)
		return false
	end
	return true
end

-- The text of one fight goal, as UI_LevelInfoNew:Update_GirlTest writes it.
local function goalText(kind, param)
	param = param or {}
	if kind == 4 or kind == 18 or kind == 21 then
		return Text('stargolddes.' .. kind, Game.LevelAchieve.CheckDes(param[1]))
	elseif kind == 17 then
		return Text('stargolddes.' .. kind, Game.LevelAchieve.CheckDes(param[1]), param[2])
	elseif kind == 24 then
		return Text('stargolddes.' .. kind, Game.LevelAchieve.CheckAttributeType(param[1]))
	elseif kind == 26 then
		return Text('stargolddes.' .. kind, Game.LevelAchieve.CheckSpecialState(param[1]))
	elseif kind == 27 then
		return Text('stargolddes.' .. kind, param[1], GetSuitName(param[2]))
	elseif kind == 28 then
		return Text('stargolddes.' .. kind, Game.LevelAchieve.GetKillMonsterBySkill(param[1]), param[1])
	elseif kind == 33 then
		return Text('stargolddes.' .. kind, Game.LevelAchieve.CheckSpecialState(param[1]), param[2])
	elseif kind == 34 and param[2] == nil then
		-- The trial table gives goal 34 the status only; its text also wants a count: "Receive no <status> status".
		return Text('stargolddes.34_1', Game.LevelAchieve.CheckSpecialState(param[1]))
	end
	return Text('stargolddes.' .. kind, param[1])
end

-- Show stage idx (1-5): its name, its goals with the stars won, the first-clear reward and the start button.
function tbClass:ShowStage(idx)
	local tbConfig = self.Config_GirlTest_Level and self.Config_GirlTest_Level[idx]
	if not tbConfig then return end
	self.nIdx = idx
	local levelId = tbConfig.LevelId
	local name = str('ui.' .. tostring(tbConfig.Name), 'Trial Stage ' .. tostring(idx))
	local short = str('ui.' .. tostring(tbConfig.NameIndex), 'Stage ' .. tostring(idx))

	setText(self.txtStage, short .. '  >')
	setActive(self.goStageNormal, idx ~= STAGES)
	setActive(self.goStageBoss, idx == STAGES)
	setText(self.txtTitle, name)
	setText(self.txtName, short)
	setText(self.txtTime, 'Stars ' .. tostring(GirlTestLogic:GetStarsNum()))

	local passed = string.sub(GirlTestLogic:Get_GirlTest_LevelPass(), levelId, levelId)
	setActive(self.goComplete, passed ~= '' and passed ~= '0')
	setText(self.txtComplete, 'Cleared')

	-- The goals and the stars won.
	local config = GirlTestLogic:GetGirlTest_StarGold_Now(levelId)
	local won = GirlTestLogic:Get_GirlTest_LevelStars_OneLevel(levelId)
	local count = 0
	for k = 1, GOALS do
		local mark = string.sub(won, k, k)
		if mark == '1' or mark == '2' then count = count + 1 end
	end
	if self.slider then
		self.slider.maxValue = GOALS
		self.slider.value = count
	end
	setText(self.txtSlider, count .. '/' .. GOALS)
	setActive(self.goItemList, true)
	if self.tfGoals and config then
		for k = 1, GOALS do
			local item = self.tfGoals:Find('Item' .. k)
			if item then
				local kind = config.StarType and config.StarType[k] or 0
				local mark = string.sub(won, k, k)
				item.gameObject:SetActive(kind ~= 0)
				if kind ~= 0 then
					local ok, text = pcall(goalText, kind, config.StarGold[k])
					setText(self:GetComponent('Text', 'Text', item), ok and text or ('Goal ' .. k))
					setActive(self:Find('Star/Full', item), mark == '1' or mark == '2')
				end
			end
		end
	end

	self:ShowReward(tbConfig, passed ~= '' and passed ~= '0')
end

-- The first-clear reward of the stage (the stock stage row's Reward).
function tbClass:ShowReward(tbConfig, got)
	local tf = self.tfReward
	if not tf then return end
	local reward = tbConfig.tb_FirstAward
	local itemInfo = reward and CS.Game.ItemMgr.GetItemInfo(reward[1], reward[2], reward[3], reward[4])
	if not itemInfo then
		setActive(tf, false)
		return
	end
	setActive(tf, true)
	local order = self:GetComponent('Image', 'Order', tf)
	local icon = self:GetComponent('Image', 'Icon', tf)
	if order then order.sprite = Sprite(GetItemOrder(itemInfo.ColorFlag)) end
	if icon then icon.sprite = Sprite(itemInfo.IconId) end
	setText(self:GetComponent('Text', 'TxtNum', tf), reward[5])
	setActive(tf:Find('Get'), got)
	if self.btnReward then
		self.btnReward.onClick:RemoveAllListeners()
		self.btnReward.onClick:AddListener(function()
			if CardCommon:IsCard(itemInfo.G) then
				local tbItem = Game.ItemMgr.CreateItem(itemInfo.G, itemInfo.D, itemInfo.P, itemInfo.L)
				CardCommon:FullLevel(tbItem)
				UI.CloseAndOpen('UI_CardMain', tbItem, true, true)
			else
				UI.Open('UI_ItemNormal', { itemInfo.G, itemInfo.D, itemInfo.P, itemInfo.L })
			end
		end)
	end
end

-- The start button: the stage page (goals, monsters, fight), as a tap on a stage row of the stock page.
function tbClass:OpenStage()
	local tbConfig = self.Config_GirlTest_Level and self.Config_GirlTest_Level[self.nIdx or 1]
	if not tbConfig then return end
	Game.EquipManagerLocal.SetLevel(tbConfig.LevelId)
	self:ShowOrHideSelf(false)
	UI.OpenAsChild('UI_LevelInfoNew', 5, tbConfig)
end

-- Hide or show the whole screen (the stage page is a child of it).
function tbClass:ShowOrHideSelf(show)
	self:Find('').gameObject:SetActive(show)
end
