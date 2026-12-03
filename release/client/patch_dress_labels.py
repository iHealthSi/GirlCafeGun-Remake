"""Fit the two checkbox labels of the dress-up screen (UI_GirlClothes) to their English text.

Each checkbox of the screen has a one-line Label box sized for its Chinese text, and an icon after it:
Panel/ToggleFight (战斗服装, Label 104 wide, a gun icon) and Panel/ToggleGirl (看板娘, Label 95 wide, a girl
icon), font size 24, wrapping on, no overflow (ui/ui_girlclothes_prefab.u). An English text wider than the box
wraps, and the box shows the first line only: "Combat Suit" showed "Combat", and so would "Combat Outfit"
(patch_text_fixes.py RENAMES).

OnInit now sets each label's text from the text table, measures it (Text.preferredWidth), and when it is wider
than the box widens the box by the difference, keeping its left edge (the text is left-aligned, the pivot is the
centre), and moves the icon right by the same amount. A label that fits stays as it is. A missing node or an
error leaves the screen as the prefab has it and writes one log line.
"""

LUA_NAMES = {'UI_GirlClothes.lua'}

FIT_FUNCTION = '''-- Offline English: a label wider than its one-line box wraps and shows its first line only ("Combat Outfit"
-- showed "Combat"). Widen the box to the text, keep its left edge, and move the icon after it by the same amount.
function tbClass:OfflineFitToggleLabel(sToggle, sKey)
    local ok, err = pcall(function()
        local txt = self:GetComponent('Text', sToggle .. '/Label')
        local rtLabel = self:GetComponent('RectTransform', sToggle .. '/Label')
        local rtImg = self:GetComponent('RectTransform', sToggle .. '/Img')
        if not txt or not rtLabel or not rtImg then return end
        txt.text = UIText(sKey)
        local size = rtLabel.sizeDelta
        local grow = math.ceil(txt.preferredWidth) + 2 - size.x
        if grow <= 0 then return end
        local pos = rtLabel.anchoredPosition
        rtLabel.sizeDelta = U3D.Vector2(size.x + grow, size.y)
        rtLabel.anchoredPosition = U3D.Vector2(pos.x + grow / 2, pos.y)
        local imgPos = rtImg.anchoredPosition
        rtImg.anchoredPosition = U3D.Vector2(imgPos.x + grow, imgPos.y)
    end)
    if not ok then print('[dress-labels] ' .. tostring(err)) end
end

'''

INIT_OLD = '-- 初始化\nfunction tbClass:OnInit()\n'
INIT_NEW = FIT_FUNCTION + INIT_OLD

TOGGLE_OLD = '''    self.ui.toggleFight.onValueChanged:AddListener(function(bOn)
        GirlLogic:SetModelInFight(self.nGirlId, bOn)
    end)
'''
CALLS = '''    self:OfflineFitToggleLabel('Panel/ToggleFight', 'UI_GirlClothes.Clothes')
    self:OfflineFitToggleLabel('Panel/ToggleGirl', 'UI_Girl.Signboard')
'''
TOGGLE_NEW = TOGGLE_OLD + CALLS


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    assert 'OfflineFitToggleLabel' not in text, name + ' is already patched'
    text = replace_one(text, INIT_OLD, INIT_NEW)
    text = replace_one(text, TOGGLE_OLD, TOGGLE_NEW)
    return text.encode('utf8')
