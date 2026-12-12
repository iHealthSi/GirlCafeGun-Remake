-- gcg2 offline: the progress mode picker (release/client/patch_progress_mode.py appends this file to IBLogic.lua).
-- A full-screen panel of its own, built from the game's own assets: sprites of the common UI atlas (the gold
-- selection corners, the gold hairline, the yellow button) and the font most texts of the screen under it use.
-- It opens on the title screen once the save is loaded (PlayerLogic.OnUpdateEnd waits for it), so a save with no mode
-- picks one before the game goes on; UI_Main opens it as a fallback. Three mode cards, one Confirm button that works
-- once a card is chosen. Confirm sends LuaCall {{CMD}} { nMode }; the panel stays until the server saves the mode, then
-- the game goes on. A full-screen layer takes every tap that misses a card. The back key does nothing while it is
-- open (GameManager.OnPhoneBack checks IBLogic.gcg2Picking). A fault while building logs and leaves no panel, so the
-- game never locks.

IBLogic.GCG2_PICKER = {
	cmd = {{CMD}},
	shade = {0, 0, 0, 0.62},
	accent = {1, 0.84, 0.36, 1},
	card = {0.04, 0.05, 0.10, 0.94},
	cardPicked = {0.16, 0.12, 0.03, 0.96},
	text = {1, 1, 1, 1},
	textDim = {0.80, 0.84, 0.92, 1},
	buttonText = {0.16, 0.13, 0.06, 1},
	buttonTextOff = {0.72, 0.74, 0.80, 1},
	buttonOff = {0.30, 0.32, 0.38, 1},
	unpickedAlpha = 0.6,
	shadow = {0, 0, 0, 0.9},
	yen = {0.33, 0.33, 0.62, 1},
	yenGlow = {{0.82, 0.86, 1, 0.95}, {0.58, 0.66, 1, 0.45}},
	order = 30000,
	sprites = {
		card = 'UI/Common/common_bg_black4.png',
		picked = 'UI/Common/common_selected_item.png',
		line = 'UI/Common/common_line_1.png',
		button = 'UI/Common/common_btn_yellow.png',
		buttonOff = 'UI/Common/common_btn_unable.png',
	},
}

local function gcg2Color(c)
	return U3D.Color(c[1], c[2], c[3], c[4])
end

local function gcg2Alive(o)
	if o == nil then return false end
	local ok, isNull = pcall(function() return o:Equals(nil) end)
	return ok and isNull == false
end

-- A child with a RectTransform that fills the anchor box (x0, y0)-(x1, y1) of its parent, optionally an Image.
function IBLogic:GCG2Node(sName, parent, x0, y0, x1, y1, tbColor)
	local go = U3D.GameObject(sName)
	local rt = go:AddComponent(typeof(U3D.RectTransform))
	rt:SetParent(parent, false)
	rt.anchorMin = U3D.Vector2(x0, y0)
	rt.anchorMax = U3D.Vector2(x1, y1)
	rt.offsetMin = U3D.Vector2(0, 0)
	rt.offsetMax = U3D.Vector2(0, 0)
	rt.localScale = U3D.Vector3(1, 1, 1)
	local img = nil
	if tbColor then
		img = go:AddComponent(typeof(U3D.UI.Image))
		img.color = gcg2Color(tbColor)
		img.raycastTarget = false
	end
	return go, rt, img
end

-- Puts a sprite of the game's atlases on an Image, nine-sliced when it has borders. A missing sprite keeps the plain
-- colour of the Image, so the panel still reads.
function IBLogic:GCG2Skin(img, sSprite)
	if not img or not sSprite then return end
	pcall(function()
		local sp = Game.LuaUtils.LoadSprite(sSprite)
		if sp == nil or sp:Equals(nil) then return end
		img.sprite = sp
		local b = sp.border
		if b.x + b.y + b.z + b.w > 0 then
			img.type = U3D.UI.Image.Type.Sliced
		end
	end)
end

function IBLogic:GCG2Label(parent, sText, nSize, tbColor, x0, y0, x1, y1, anchor, bShadow)
	local go, rt = self:GCG2Node('Text', parent, x0, y0, x1, y1)
	local t = go:AddComponent(typeof(U3D.UI.Text))
	if self.gcg2Font then t.font = self.gcg2Font end
	t.text = sText
	t.fontSize = nSize
	t.color = gcg2Color(tbColor)
	t.alignment = anchor or U3D.TextAnchor.MiddleCenter
	t.horizontalOverflow = U3D.HorizontalWrapMode.Wrap
	t.verticalOverflow = U3D.VerticalWrapMode.Truncate
	t.resizeTextForBestFit = true
	t.resizeTextMinSize = 12
	t.resizeTextMaxSize = nSize
	t.lineSpacing = 1.1
	t.raycastTarget = false
	if bShadow then
		pcall(function()
			local ol = go:AddComponent(typeof(U3D.UI.Outline))
			ol.effectColor = gcg2Color(self.GCG2_PICKER.shadow)
			ol.effectDistance = U3D.Vector2(2, -2)
		end)
	end
	return t
end

-- An icon that keeps its shape inside the anchor box; a missing sprite leaves the box empty.
function IBLogic:GCG2Icon(parent, sSprite, x0, y0, x1, y1)
	if not sSprite then return end
	pcall(function()
		local go = self:GCG2Node('Icon', parent, x0, y0, x1, y1)
		local img = go:AddComponent(typeof(U3D.UI.Image))
		img.sprite = Sprite(sSprite)
		img.preserveAspect = true
		img.raycastTarget = false
	end)
end

-- The font most Text components under the screen root use: the game's own UI font for this language.
function IBLogic:GCG2GameFont(parent)
	local best, nBest = nil, 0
	pcall(function()
		local tbCount, tbFont = {}, {}
		local tbText = parent:GetComponentsInChildren(typeof(U3D.UI.Text), true)
		for i = 0, tbText.Length - 1 do
			local f = tbText[i].font
			if f ~= nil and not f:Equals(nil) then
				local k = f.name
				tbCount[k] = (tbCount[k] or 0) + 1
				tbFont[k] = f
				if tbCount[k] > nBest then best, nBest = f, tbCount[k] end
			end
		end
	end)
	return best
end

-- Called by PlayerLogic.OnUpdateEnd on the title screen: a save with no mode opens the picker there and the game
-- waits (fnGoOn runs once the mode is saved). Returns false when the game should go on now.
function IBLogic:GCG2HoldForPicker(fnGoOn)
	if not me or self:GCG2Mode() ~= 0 then return false end
	if self.gcg2Picking and gcg2Alive(self.gcg2PickerRoot) then return false end
	local login = UI.GetClass('UI_Login')
	if not login or not login.pRoot or not UI.IsOpen('UI_Login') then return false end
	if not self:GCG2OpenPicker(login.pRoot.transform) then return false end
	self.gcg2GoOn = fnGoOn
	-- The title screen's own buttons (Video, Manga, Update, Tap Screen to Start) draw on canvases of their own:
	-- hidden while the picker is open, shown again when it closes.
	self.gcg2Hidden = {}
	for _, o in ipairs({login.pnlDev, login.btnLogin}) do
		pcall(function()
			local go = o.gameObject
			if go.activeSelf then go:SetActive(false); table.insert(self.gcg2Hidden, go) end
		end)
	end
	return true
end

function IBLogic:GCG2ShowPicker()
	if not me or self:GCG2Mode() ~= 0 then return end
	if self.gcg2Picking and gcg2Alive(self.gcg2PickerRoot) then return end
	if GuideManager and GuideManager.IsCurrentForce and GuideManager:IsCurrentForce() then return end
	local main = UI.GetClass('UI_Main')
	if not main or not main.pRoot then return end
	self:GCG2OpenPicker(main.pRoot.transform)
end

function IBLogic:GCG2OpenPicker(parent)
	LuaCall.tbCMD[self.GCG2_PICKER.cmd] = function(sCmd, tbParam) IBLogic:GCG2OnModeReply(tbParam) end
	local ok, err = pcall(function() self:GCG2BuildPicker(parent) end)
	if ok then
		self.gcg2Picking = true
	else
		print('[gcg2] mode picker failed: ' .. tostring(err))
		self:GCG2ClosePicker()
	end
	return ok
end

function IBLogic:GCG2BuildPicker(parent)
	local C = self.GCG2_PICKER
	local S = C.sprites
	local L = Game.Localization.Get
	self.gcg2Font = self:GCG2GameFont(parent)
	self.gcg2Pick = nil
	self.gcg2Cards = {}

	-- Root: a full-screen node with its own canvas above the main screen and a raycaster for its buttons.
	local root, rootRt = self:GCG2Node('GCG2ModePicker', parent, 0, 0, 1, 1)
	self.gcg2PickerRoot = root
	root.layer = parent.gameObject.layer
	local canvas = root:AddComponent(typeof(U3D.Canvas))
	canvas.overrideSorting = true
	canvas.sortingOrder = C.order
	root:AddComponent(typeof(U3D.UI.GraphicRaycaster))
	rootRt:SetAsLastSibling()

	-- Shade: takes every tap that misses a card; the screen under it stays in sight.
	local _, _, shade = self:GCG2Node('Shade', rootRt, 0, 0, 1, 1, C.shade)
	shade.raycastTarget = true

	-- Title band across the top with a gold hairline, the warning line inside it.
	local _, bandRt, bandImg = self:GCG2Node('TitleBand', rootRt, 0, 0.795, 0.40, 0.965, C.card)
	self:GCG2Skin(bandImg, S.card)
	self:GCG2Label(bandRt, L('ui.gcg2_mode_title'), 50, C.text, 0.075, 0.42, 0.97, 0.96, U3D.TextAnchor.MiddleLeft, true)
	self:GCG2Label(bandRt, L('ui.gcg2_mode_body'), 28, C.accent, 0.075, 0.06, 0.97, 0.42, U3D.TextAnchor.MiddleLeft, true)
	local _, _, bandLine = self:GCG2Node('Line', bandRt, 0, 0, 1, 0.025, C.accent)
	self:GCG2Skin(bandLine, S.line)

	-- Card icons: Crystala (earned in play), a yen sign, Earth Coins.
	local tbIcons = {}
	pcall(function() local _, s = MoneyLogic:GetInfo(2); tbIcons[1] = s end)
	pcall(function() local _, s = MoneyLogic:GetInfo(3); tbIcons[3] = s end)
	local tbX = { {0.03, 0.335}, {0.3475, 0.6525}, {0.665, 0.97} }
	for i = 1, 3 do
		local frame, frameRt, frameImg = self:GCG2Node('Mode' .. i, rootRt, tbX[i][1], 0.19, tbX[i][2], 0.75, C.card)
		self:GCG2Skin(frameImg, S.card)
		frameImg.raycastTarget = true
		local group = frame:AddComponent(typeof(U3D.CanvasGroup))
		local picked, pickedRt, pickedImg = self:GCG2Node('Picked', frameRt, -0.01, -0.015, 1.01, 1.015, C.text)
		self:GCG2Skin(pickedImg, S.picked)
		picked:SetActive(false)
		if i == 2 then
			-- The shop's yen sprite (UI/UI_Shop/charge15_Mul) is a dark indigo glyph drawn for light shop panels and
			-- vanishes on a dark card; an outline on that sprite would come out indigo too. The game font's yen sign
			-- in the same indigo, with a pale glow around it like the two coin icons have.
			local yen = self:GCG2Label(frameRt, '\u{A5}', 100, C.yen, 0.3, 0.66, 0.7, 0.95)
			for k, d in ipairs({2, 4}) do
				local ol = yen.gameObject:AddComponent(typeof(U3D.UI.Outline))
				ol.effectColor = gcg2Color(C.yenGlow[k])
				ol.effectDistance = U3D.Vector2(d, -d)
			end
		else
			self:GCG2Icon(frameRt, tbIcons[i], 0.36, 0.67, 0.64, 0.93)
		end
		local name = self:GCG2Label(frameRt, L('ui.gcg2_mode_' .. i), 40, C.text, 0.05, 0.49, 0.95, 0.66, nil, true)
		local _, _, line = self:GCG2Node('Line', frameRt, 0.12, 0.465, 0.88, 0.475, {C.accent[1], C.accent[2], C.accent[3], 0.6})
		self:GCG2Skin(line, S.line)
		self:GCG2Label(frameRt, L('ui.gcg2_mode_' .. i .. '_desc'), 25, C.textDim, 0.08, 0.06, 0.92, 0.43,
			U3D.TextAnchor.UpperCenter)
		local btn = frame:AddComponent(typeof(U3D.UI.Button))
		btn.targetGraphic = frameImg
		btn.transition = U3D.UI.Selectable.Transition.None
		btn.onClick:AddListener(function() IBLogic:GCG2PickCard(i) end)
		self.gcg2Cards[i] = { frame = frameImg, picked = picked, name = name, group = group }
	end

	self:GCG2Label(rootRt, L('ui.gcg2_mode_hint'), 26, C.text, 0.03, 0.035, 0.7, 0.145, U3D.TextAnchor.MiddleLeft, true)
	local confirm, confirmRt, confirmImg = self:GCG2Node('Confirm', rootRt, 0.74, 0.035, 0.97, 0.145, C.buttonOff)
	confirmImg.raycastTarget = true
	local ready, _, readyImg = self:GCG2Node('Ready', confirmRt, 0, 0, 1, 1, C.text)
	self:GCG2Skin(readyImg, S.button)
	self.gcg2ConfirmReady = ready
	self.gcg2ConfirmText = self:GCG2Label(confirmRt, L('ui.gcg2_mode_confirm'), 36, C.buttonTextOff, 0, 0.08, 1, 1)
	local btn = confirm:AddComponent(typeof(U3D.UI.Button))
	btn.targetGraphic = confirmImg
	btn.onClick:AddListener(function() IBLogic:GCG2ConfirmPick() end)
	self.gcg2ConfirmImg = confirmImg
	self.gcg2Sending = false
	self:GCG2RefreshPicker()
end

function IBLogic:GCG2PickCard(i)
	if self.gcg2Sending then return end
	self.gcg2Pick = i
	self:GCG2RefreshPicker()
end

function IBLogic:GCG2RefreshPicker()
	local C = self.GCG2_PICKER
	for i, card in ipairs(self.gcg2Cards or {}) do
		local bPicked = (i == self.gcg2Pick)
		card.frame.color = gcg2Color(bPicked and C.cardPicked or C.card)
		card.name.color = gcg2Color(bPicked and C.accent or C.text)
		card.picked:SetActive(bPicked)
		card.group.alpha = (self.gcg2Pick == nil or bPicked) and 1 or C.unpickedAlpha
	end
	if self.gcg2ConfirmImg then
		local bReady = self.gcg2Pick ~= nil and not self.gcg2Sending
		self.gcg2ConfirmReady:SetActive(bReady)
		self.gcg2ConfirmText.color = gcg2Color(bReady and C.buttonText or C.buttonTextOff)
	end
end

function IBLogic:GCG2ConfirmPick()
	if not self.gcg2Pick or self.gcg2Sending then return end
	self.gcg2Sending = true
	self.gcg2ConfirmText.text = Game.Localization.Get('ui.gcg2_mode_saving')
	self:GCG2RefreshPicker()
	LuaCall:CallServer(self.GCG2_PICKER.cmd, { nMode = self.gcg2Pick })
	-- No reply in 8 s: the button works again.
	local nPick = self.gcg2Pick
	Game.Timer.Add(8, function()
		if IBLogic.gcg2Sending and IBLogic.gcg2Pick == nPick and gcg2Alive(IBLogic.gcg2PickerRoot) then
			IBLogic:GCG2SendFailed()
		end
	end)
end

function IBLogic:GCG2SendFailed()
	self.gcg2Sending = false
	if self.gcg2ConfirmText then
		pcall(function() self.gcg2ConfirmText.text = Game.Localization.Get('ui.gcg2_mode_confirm') end)
	end
	pcall(function() self:GCG2RefreshPicker() end)
end

function IBLogic:GCG2ClosePicker()
	if gcg2Alive(self.gcg2PickerRoot) then U3D.GameObject.Destroy(self.gcg2PickerRoot) end
	self.gcg2PickerRoot = nil
	self.gcg2Cards = nil
	self.gcg2ConfirmImg = nil
	self.gcg2ConfirmReady = nil
	self.gcg2ConfirmText = nil
	self.gcg2Sending = false
	self.gcg2Picking = false
	self.gcg2GoOn = nil
	for _, go in ipairs(self.gcg2Hidden or {}) do
		if gcg2Alive(go) then pcall(function() go:SetActive(true) end) end
	end
	self.gcg2Hidden = nil
end

function IBLogic:GCG2OnModeReply(tbParam)
	-- nRet 0 saved; 2 the save had a mode already (nMode = that one): either way the save has a mode now.
	if tbParam and (tbParam.nMode or 0) > 0 then
		local fnGoOn = self.gcg2GoOn
		self:GCG2ClosePicker()
		if fnGoOn then pcall(fnGoOn) end
		local L = Game.Localization.Get
		Game.MessageBox.Simple(string.format(L('ui.gcg2_mode_set'), L('ui.gcg2_mode_' .. tbParam.nMode)))
		UI.Call("UI_Player", "GCG2YenSlot")
		return
	end
	self:GCG2SendFailed()
end
