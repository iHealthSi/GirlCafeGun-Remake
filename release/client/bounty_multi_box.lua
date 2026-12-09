
-- BountyMulti (card gcg2#123), appended to UI_ConFightBox.lua by patch_bounty_multi.py.
-- On a bounty level this box sets how many clears ONE fight pays: the fight is played once and the server
-- charges and pays that many clears. The texts say so: title, the Power line (Power for the chosen clears /
-- Power owned), both choices and the button. The box is reused for the towers, so a tower open puts the stock
-- texts back. Armed survey normal stages (card gcg2#207, Frost Camp and the other CoopClient events) use the
-- same picker: patch_bounty_multi.py sends the count with their Enter too.
local BOUNTY_MULTI_MAX = 99 -- the server's cap (server/src/game-data/bounty-data.ts BOUNTY_MAX_RUNS)
local BOUNTY_MULTI_TEXTS = {
    title = 'PanelClubChange/ImgBG/ImgTitleBG/Text',
    header = 'PanelClubChange/ImgBG/Line1/Text1',
    choose = 'PanelClubChange/ImgBG/Toggle/Toggle2/Label',
    button = 'PanelClubChange/ImgBG/BtnSure/Text',
}

function tbClass:BountyMultiTexts()
    if not self.tbBountyMultiTexts then
        self.tbBountyMultiTexts = {}
        self.tbBountyMultiStock = {}
        for key, path in pairs(BOUNTY_MULTI_TEXTS) do
            local ok, txt = pcall(function() return self:GetComponent('Text', path) end)
            if ok and txt then
                self.tbBountyMultiTexts[key] = txt
            end
        end
    end
    return self.tbBountyMultiTexts
end

-- A level whose one fight may pay several clears: a bounty, or an armed survey normal stage that costs Power
-- (server/src/game-data/named-tower-data.ts coopMultiClear).
function tbClass:BountyMultiLevel()
    if self.LevelType == ActivitiesLogic.ActivityType.Bounty then return true end
    local cfg = self.tbLevelConfig
    return self.LevelType == ActivitiesLogic.ActivityType.CoopClient and cfg ~= nil and cfg.LevelType == 0
        and (tonumber(cfg.PreCost) or 0) > 0 and not (cfg.tbOtherCost and #cfg.tbOtherCost == 2)
end

-- Vigour of one clear, as the stock box computes it (half below level 35, energy sales).
function tbClass:BountyMultiCost()
    local cfg = self.tbLevelConfig
    if not cfg then return 0 end
    if self.LevelType ~= ActivitiesLogic.ActivityType.Bounty then
        return RewardActivityLogic:GetActivityEnergySale(cfg.PreCost, self.LevelType, { cfg.Id, cfg.LevelId }) or 0
    end
    local need = ActivitiesConfig:GetAllVigour(cfg.ActivityId, cfg.Difficult)
    return RewardActivityLogic:GetActivityEnergySale(need, self.LevelType, { cfg.ActivityId, cfg.Difficult }) or 0
end

function tbClass:BountyMultiCount()
    if self.nType == 2 then
        return math.max(0, tonumber(self.curCount) or 0)
    end
    return math.max(0, tonumber(self.MaxCount) or 0)
end

function tbClass:BountyMultiRefresh()
    local texts = self:BountyMultiTexts()
    if not self:BountyMultiLevel() then
        for key, txt in pairs(texts) do
            if self.tbBountyMultiStock[key] ~= nil then
                txt.text = self.tbBountyMultiStock[key]
            end
        end
        return
    end
    for key, txt in pairs(texts) do
        if self.tbBountyMultiStock[key] == nil then
            self.tbBountyMultiStock[key] = txt.text
        end
    end
    if (self.MaxCount or 0) > BOUNTY_MULTI_MAX then
        self.MaxCount = BOUNTY_MULTI_MAX
    end
    if self.txtCount and (self.curCount or 0) > (self.MaxCount or 0) then
        self.curCount = self.MaxCount or 0
        self.txtCount.text = self.curCount
    end
    local cost = self:BountyMultiCost()
    local count = self:BountyMultiCount()
    self.txtTg1.text = string.format('Max: %d clears', self.MaxCount or 0)
    if texts.title then texts.title.text = 'Multi-Clear Fight' end
    if texts.header then
        texts.header.text = string.format('Power %d / %d', cost * count, me.vigour or 0)
    end
    if texts.choose then texts.choose.text = 'Choose clears' end
    if texts.button then texts.button.text = string.format('Fight x%d', count) end
end

do
    local fnUpdateEnergy = tbClass.UpdateEnergy
    tbClass.UpdateEnergy = function()
        fnUpdateEnergy()
        tbClass:BountyMultiRefresh()
    end

    local fnOnOpen = tbClass.OnOpen
    function tbClass:OnOpen(...)
        fnOnOpen(self, ...)
        if not self.bBountyMultiInput and self.txtCount then
            self.bBountyMultiInput = true
            self.txtCount.onValueChanged:AddListener(function() self:BountyMultiRefresh() end)
        end
        self:BountyMultiRefresh()
    end

    for _, name in ipairs({ 'OnValueChange', 'OnClickAdd', 'OnClickDel' }) do
        local fn = tbClass[name]
        tbClass[name] = function(self, ...)
            local result = fn(self, ...)
            self:BountyMultiRefresh()
            return result
        end
    end
end
