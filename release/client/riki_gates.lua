-- Collection story gates (release recipe patch_event_list.py, card gcg2#163; house rule).
-- The Collection's Event stories tab (UI_RikiStory, type 2) plays and sells the cutscenes of every past event.
-- Each story file opens with the main story at the same stage as its event on the event list (EventList.GATES);
-- the stories of events that are not on the list got their stage from the same story research. A locked story
-- row is grey with a padlock, and a tap names the stage; a group whose every story is locked is grey with a
-- padlock on its picture, and a tap names the first stage. The server refuses to sell a locked story
-- (server/src/game-data/riki-codex-data.ts RIKI_STORY_GATES: the same table).
RikiGates = RikiGates or {}
local G = RikiGates

-- Story file (Riki.txt Extension1) by its longest prefix -> { chapter, stage } on normal difficulty.
G.GATES = {
	['activitytower/'] = { 4, 5 },
	['activitytower2/'] = { 4, 9 },
	['activitytower3/'] = { 4, 12 },
	['activitytower4/'] = { 5, 2 },
	['activitytower5/'] = { 5, 5 },
	['activitytower6/'] = { 6, 11 },
	['activitytower7/'] = { 7, 6 },
	['activitytower8/'] = { 5, 12 },
	['activitytower9/'] = { 14, 3 },
	['activitytower10/'] = { 8, 12 },
	['activitytower11/'] = { 11, 5 },
	['activitytower12/'] = { 14, 8 },
	['activitytower13/'] = { 15, 1 },
	['activitytower14/'] = { 15, 6 },
	['activitytower15/'] = { 14, 1 },
	['activitytower16/'] = { 15, 8 },
	['activitytower17/'] = { 15, 11 },
	['activitytower18/'] = { 16, 1 },
	['activitytower19/'] = { 16, 4 },
	['activitytower20/'] = { 16, 7 },
	['activitytower22/'] = { 16, 12 },
	['activityhypercafewars/'] = { 16, 12 },
	['activityanniversary/'] = { 14, 11 },
	['activityguess/guess_'] = { 14, 11 },
	['activityguess/guess2_'] = { 16, 12 },
	['activitytowerconcert/'] = { 14, 6 },
	['activitytowerchristmas2020/'] = { 13, 12 },
	['activitytowerwinterholiday21/'] = { 15, 3 },
	['activitytwinsbirthday/'] = { 16, 12 },
	['activityanniversary2nd/'] = { 16, 12 },
	['activityrailgun/'] = { 16, 11 },
	['activitydaily/guild_blackreach_opening01'] = { 5, 12 },
	['activitydaily/guild_blackreach_opening02'] = { 14, 12 },
	['activitydaily/guild_blackreach_opening03'] = { 14, 12 },
	['activitydaily/guild_blackreach_opening04'] = { 14, 12 },
	['activitydaily/guild_blackreach_opening05'] = { 14, 12 },
	['activitydaily/guild_blackreach_opening06'] = { 14, 12 },
	['activitydaily/guild_blackreach_opening07'] = { 16, 12 },
	['activitydaily/guild_blackreach_opening08'] = { 16, 12 },
	['activitydaily/guild_blackreach_opening09'] = { 16, 12 },
	['activitydaily/guild_blackreach_opening10'] = { 16, 12 },
	-- Collection only (events not on the event list), research slice D: a group prefix holds its strictest
	-- scene, longer scene prefixes open the earlier scenes.
	['activitymidautumn2020/'] = { 15, 6 },
	['activitymidautumn2020/midautumn2020_opening'] = { 1, 6 },
	['activitymidautumn2020/midautumn2020_personal0112'] = { 1, 6 },
	['activitymidautumn2020/midautumn2020_personal0203'] = { 2, 4 },
	['activitymidautumn2020/midautumn2020_personal0410'] = { 4, 5 },
	['activitymidautumn2020/midautumn2020_personal0506'] = { 4, 5 },
	['activitymidautumn2020/midautumn2020_personal0709'] = { 1, 4 },
	['activitymidautumn2020/midautumn2020_personal0811'] = { 3, 3 },
	['activitymidautumn2020/midautumn2020_personal1415'] = { 14, 3 },
	['activitydaily/pettime_opening'] = { 1, 1 },
	['1stanniversaryblessing/'] = { 14, 3 },
	['1stanniversaryblessing/anniversary_girl01'] = { 1, 6 },
	['1stanniversaryblessing/anniversary_girl05'] = { 4, 5 },
	['1stanniversaryblessing/anniversary_girl07'] = { 1, 1 },
	['1stanniversaryblessing/anniversary_girl09'] = { 1, 4 },
	['activitytwinsbirthday/yuki0'] = { 2, 4 },
	['activitytwinsbirthday/yuki09'] = { 14, 2 },
	['activitytwinsbirthday/yukied'] = { 2, 4 },
	['activityspringfes2021/'] = { 16, 12 },
	['activityspringfes2021/springfes2021_opening'] = { 6, 9 },
	['activityspringfes2021/springfes2021_personal01'] = { 1, 6 },
	['activityspringfes2021/springfes2021_personal02'] = { 1, 3 },
	['activityspringfes2021/springfes2021_personal03'] = { 2, 4 },
	['activityspringfes2021/springfes2021_personal04'] = { 4, 5 },
	['activityspringfes2021/springfes2021_personal05'] = { 4, 5 },
	['activityspringfes2021/springfes2021_personal06'] = { 2, 4 },
	['activityspringfes2021/springfes2021_personal07'] = { 1, 1 },
	['activityspringfes2021/springfes2021_personal08'] = { 3, 3 },
	['activityspringfes2021/springfes2021_personal09'] = { 1, 4 },
	['activityspringfes2021/springfes2021_personal10'] = { 3, 1 },
	['activityspringfes2021/springfes2021_personal11'] = { 3, 1 },
	['activityspringfes2021/springfes2021_personal12'] = { 1, 6 },
	['activityspringfes2021/springfes2021_personal13'] = { 14, 2 },
	['activityspringfes2021/springfes2021_personal14'] = { 14, 1 },
	['activityspringfes2021/springfes2021_personal15'] = { 14, 3 },
	['activityspringfes2021/springfes2021_personal16'] = { 16, 12 },
	['activityspringfes2022/'] = { 16, 12 },
	['activityspringfes2022/springfes2022_opening'] = { 6, 9 },
	['activityspringfes2022/springfes2022_personal01'] = { 1, 6 },
	['activityspringfes2022/springfes2022_personal02'] = { 1, 3 },
	['activityspringfes2022/springfes2022_personal03'] = { 2, 4 },
	['activityspringfes2022/springfes2022_personal04'] = { 4, 5 },
	['activityspringfes2022/springfes2022_personal05'] = { 4, 5 },
	['activityspringfes2022/springfes2022_personal06'] = { 2, 4 },
	['activityspringfes2022/springfes2022_personal07'] = { 1, 1 },
	['activityspringfes2022/springfes2022_personal08'] = { 3, 3 },
	['activityspringfes2022/springfes2022_personal09'] = { 1, 4 },
	['activityspringfes2022/springfes2022_personal10'] = { 3, 1 },
	['activityspringfes2022/springfes2022_personal11'] = { 3, 1 },
	['activityspringfes2022/springfes2022_personal12'] = { 1, 6 },
	['activityspringfes2022/springfes2022_personal13'] = { 14, 2 },
	['activityspringfes2022/springfes2022_personal14'] = { 14, 1 },
	['activityspringfes2022/springfes2022_personal15'] = { 14, 3 },
	['activityspringfes2022/springfes2022_personal16'] = { 16, 12 },
	['girl02/girl02_bi2019'] = { 1, 3 },
	['girl07/girl07_bi2020'] = { 1, 1 },
	['girl05/girl05_bi2020'] = { 4, 5 },
	['girl03/girl03_bi2020'] = { 2, 4 },
	['girl09/girl09_bi2020'] = { 1, 6 },
	['girl01/girl01_bi2020'] = { 2, 6 },
	['girl08/girl08_bi2020'] = { 3, 3 },
	['girl11/girl11_bi2020'] = { 3, 1 },
	['girl06/girl06_bi2020'] = { 2, 4 },
	['girl14/girl14_bi2020'] = { 14, 3 },
	['girl04/girl04_bi2020'] = { 4, 5 },
	['girl12/girl12_bi2020'] = { 3, 1 },
	['girl10/girl10_bi2020'] = { 3, 1 },
	['girl02/girl02_bi2020'] = { 1, 3 },
	['girl05/girl05_bi2021'] = { 14, 3 },
	['girl15/girl15_bi2021'] = { 14, 3 },
	['girl03/girl03_bi2021'] = { 2, 4 },
	['girl09/girl09_bi2021'] = { 3, 1 },
	['girl13/girl13_bi2021'] = { 14, 2 },
	['girl01/girl01_bi2021'] = { 15, 12 },
	['girl07/girl07_bi2021'] = { 14, 1 },
	['girl08/girl08_bi2021'] = { 3, 3 },
	['girl14/girl14_bi2021'] = { 14, 2 },
	['girl11/girl11_bi2021'] = { 3, 1 },
	['girl04/girl04_bi2021'] = { 4, 5 },
	['girl12/girl12_bi2021'] = { 1, 6 },
	['girl10/girl10_bi2021'] = { 3, 1 },
	['girl02/girl02_bi2021'] = { 14, 3 },
	['girl05/girl05_bi2022'] = { 4, 5 },
	['girl15/girl15_bi2022'] = { 14, 3 },
	['girl03/girl03_bi2022'] = { 2, 4 },
	['girl07/girl07_bi2022'] = { 1, 6 },
	['girl09/girl09_bi2022'] = { 1, 4 },
}
G.GREY_MATERIAL = 'Assets/_Game/AssetBundle/Materials/Cartoon/UiImageGrey.mat'
G.LOCK_SPRITE = 'UI/Common/common_icon_lock2.png'
G.LOCK_FALLBACK = 'Unlocked after clearing Chapter %d stage %d'
G.SHORT = '(Clear %d-%d)'

local function log(msg) print('[riki-gates] ' .. tostring(msg)) end

function G.Gate(path)
	if type(path) ~= 'string' then return end
	local name = path:lower():gsub('\\', '/')
	local best
	for prefix in pairs(G.GATES) do
		if name:sub(1, #prefix) == prefix and (not best or #prefix > #best) then best = prefix end
	end
	if best then return G.GATES[best][1], G.GATES[best][2] end
end

-- The stock check of a cleared stage (GirlTestLogic:IsOpen): CheckLevelState(...) == 2 after a clear.
function G.Cleared(chapter, stage)
	if not (LevelManager and LevelManager.CheckLevelState) then return true end
	local ok, state = pcall(LevelManager.CheckLevelState, LevelManager, chapter, stage, 1)
	if not ok then
		log('stage check failed: ' .. tostring(state))
		return true
	end
	return state == 2
end

-- locked, chapter, stage
function G.Locked(path)
	local chapter, stage = G.Gate(path)
	if not chapter then return false end
	return not G.Cleared(chapter, stage), chapter, stage
end

-- The stock text of the Attack menu's locked tiles: "Unlocked after clearing Chapter %d stage %d".
function G.Text(chapter, stage)
	local ok, fmt = pcall(Text, 'ui.UnlockTips')
	if not ok or type(fmt) ~= 'string' or select(2, fmt:gsub('%%d', '')) ~= 2 then fmt = G.LOCK_FALLBACK end
	return string.format(fmt, chapter, stage)
end

-- A group of the Event stories tab: locked when every story of it is locked; the earliest of their stages.
function G.GroupLocked(group)
	if type(group) ~= 'table' then return false end
	local any, best = false, nil
	for level, v in pairs(group) do
		if type(level) == 'number' and type(v) == 'table' and type(v.StoryID) == 'table' then
			for _, path in pairs(v.StoryID) do
				any = true
				local locked, chapter, stage = G.Locked(path)
				if not locked then return false end
				if chapter and (not best or chapter * 100 + stage < best[1] * 100 + best[2]) then
					best = { chapter, stage }
				end
			end
		end
	end
	if not any or not best then return false end
	return true, best[1], best[2]
end

local function material()
	local ok, mat = pcall(Material, G.GREY_MATERIAL)
	if ok then return mat end
end

-- A padlock image child named GcgLock (made once, then shown or hidden).
local function padlock(parent, w, h, x)
	local tr = parent:Find('GcgLock')
	if not tr then
		local go = U3D.GameObject('GcgLock')
		go:AddComponent(typeof(U3D.RectTransform))
		go.layer = parent.gameObject.layer
		go.transform:SetParent(parent, false)
		local img = go:AddComponent(typeof(U3D.UI.Image))
		local ok, sprite = pcall(Sprite, G.LOCK_SPRITE)
		if ok and sprite then
			img.sprite = sprite
			img.preserveAspect = true
		else
			img.color = U3D.Color(0, 0, 0, 0)
		end
		img.raycastTarget = false
		tr = go.transform
	end
	local rt = tr:GetComponent(typeof(U3D.RectTransform))
	local anchor = x and 1 or 0.5
	rt.anchorMin = U3D.Vector2(anchor, 0.5)
	rt.anchorMax = U3D.Vector2(anchor, 0.5)
	rt.pivot = U3D.Vector2(0.5, 0.5)
	rt.anchoredPosition = U3D.Vector2(x or 0, 0)
	rt.sizeDelta = U3D.Vector2(w, h)
	tr:SetAsLastSibling()
	tr.gameObject:SetActive(true)
	return tr
end

local function tellOnTap(button, chapter, stage)
	if not button then return end
	button.onClick:RemoveAllListeners()
	button.onClick:AddListener(function() Game.MessageBox.Simple(G.Text(chapter, stage)) end)
end

-- After UI_RikiStory:ShowNewStory: a locked story row shows its Lock state without the coin, in grey, with a
-- padlock and its stage; a tap names the stage instead of selling it.
function G.Story(ui, tpl, path, name)
	if ui.nowType ~= 2 then return end
	local locked, chapter, stage = G.Locked(path)
	if not locked then return end
	tpl:Find('Normal').gameObject:SetActive(false)
	local lock = tpl:Find('Lock')
	lock.gameObject:SetActive(true)
	local coin = lock:Find('ImgCoin')
	if coin then coin.gameObject:SetActive(false) end
	local label = lock:Find('Text')
	if label then
		local t = label:GetComponent('Text')
		t.text = tostring(name) .. '  ' .. string.format(G.SHORT, chapter, stage)
		t.color = U3D.Color(0.62, 0.62, 0.62, 1)
	end
	-- The row's Lock state has its own padlock (ImgLock): grey only.
	local mat = material()
	local images = lock:GetComponentsInChildren(typeof(U3D.UI.Image), true)
	for i = 0, images.Length - 1 do images[i].material = mat end
	local button = lock:GetComponent('Button')
	if not button then button = lock.gameObject:AddComponent(typeof(U3D.UI.Button)) end
	tellOnTap(button, chapter, stage)
end

-- After UI_RikiStory:ShowNewChapter: a group of the Event stories tab whose every story is locked is grey with a
-- padlock, and a tap names its first stage; it no longer opens its story list. The page tiles are reused, so an
-- open group gets its picture back.
function G.Chapter(ui, tpl, chapter)
	local locked, c, s = false, nil, nil
	if ui.nowType == 2 then locked, c, s = G.GroupLocked(ui.Info and ui.Info[chapter]) end
	local cg = tpl:Find('CG/CG')
	local raw = cg and cg:GetComponent('RawImage')
	if raw then
		raw.material = locked and material() or nil
		if locked then raw.color = U3D.Color(0.7, 0.7, 0.7, 1) end
	end
	if not locked then
		local old = tpl:Find('GcgLock')
		if old then old.gameObject:SetActive(false) end
		return
	end
	padlock(tpl, 52, 60, nil)
	tellOnTap(tpl:GetComponent('Button'), c, s)
	-- The stock code counted this tile as the first one to open at once (FirstUnlockCall, run by ShowType after
	-- the first page): the next open tile of the page takes that slot; when none is open, ShowType only empties
	-- the story list, which would otherwise keep the rows of the other tab.
	if ui.CanClick and ui.CanClick > 0 then
		if ui.CanClick == 1 then
			ui.FirstUnlockCall = function()
				if ui.ClearStory then ui:ClearStory() end
			end
		end
		ui.CanClick = ui.CanClick - 1
	end
end
