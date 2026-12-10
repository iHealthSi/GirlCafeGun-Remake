"""Progress modes: the save's player picks how the real-money goods are paid for, once.

Server twin: server/src/game-data/progress-mode-data.ts (modes, LuaCall 9610, task 42/900, yen),
gift-pack-data.ts and progress-mode-prices.ts (the price table progress_mode_prices.json next to
this file, written by `npx tsx scripts/progress-mode-prices.ts` in server/).

- Free to play (mode 1): no real-money good is sold; those rows show sold out.
- Monthly budget (mode 2): a real-money good costs its CNY price in yen (money 95, the stock price
  with the stock price sprite). Ended limited packs show again. Yen counter on the top bar.
- Whale (mode 3): a real-money pack costs its Whale price in Earth Coins (0 = Free); PurchaseIB
  rows are free, a Type 0 row once a game month (task 42/(1000 + id) = yyyyMM).
- Mode 0 (not picked): a dialog on the main screen that the back key does not close. It lists the
  three modes, "Next" moves the mark, "Confirm" sends LuaCall 9610 { nMode }. The stock MessageBox
  has at most two buttons and no stock panel lists text choices, so the choice is a mark that Next
  moves; the dialog opens again until the server confirms.

It replaces patch_free_purchase.py (gcg2#221) and brings back the yen rows of patch_yen.py
(branch gcg2-yen-archive), card gcg2#223.

lua.u (lua_script): IBLogic.lua, UI_Charge.lua, UI_ShopNew.lua, UI_GiftBoxTips.lua, UI_Player.lua,
UI_Main.lua, GameManager.lua.
setting.u (build): MoneyDef row 95 and ItemList row 15-200-1-1 (added when missing).
lang.u (build_language): the yen, error and picker texts; drops the keys of patch_yen.py and
patch_free_purchase.py first, so it runs on a lang.u that either built.
"""
import copy
import json
import struct
from pathlib import Path

MODE_TASK_ID = 900
MODE_COMMAND = 9610
IB_ITEM_MONTH_TASK_BASE = 1000
MONEY_YEN = 95
YEN_ITEM = (15, 200, 1, 1)
YEN_ICON = 'UI/UI_Shop/charge15_Mul.png'
YEN = '￥'  # full-width yen: the game font has it

PRICES = json.loads((Path(__file__).resolve().parent / 'progress_mode_prices.json').read_text(encoding='utf8'))

MONTHLY_KEY = 'ibitem.gcg2_monthly_desc'
TEXTS = {
    'item.AitemYen': YEN,
    'item.AitemYen.desc': 'Your monthly budget for the paid packs of the shop. A pack costs its ' + YEN + ' price.',
    'ui.Type_Yen': YEN,
    'ui.Error.20901': 'Not enough ' + YEN + '.',
    'ui.Error.20903': 'Not available in your experience.',
    MONTHLY_KEY: 'Free once a month',
    'ui.gcg2_mode_title': 'Choose your experience',
    'ui.gcg2_mode_body': 'Choose carefully. You cannot change this later.',
    'ui.gcg2_mode_1': 'Free to play',
    'ui.gcg2_mode_1_desc': 'A free-to-play experience. Paid packs are not available. Save your resources and plan your draws.',
    'ui.gcg2_mode_2': 'Monthly budget',
    'ui.gcg2_mode_2_desc': 'Paid packs cost yen (' + YEN + '). You get ' + YEN + '1000 every month.',
    'ui.gcg2_mode_3': 'Whale',
    'ui.gcg2_mode_3_desc': 'Packs that cost real money are bought with Earth Coins. Packs that give Earth Coins are free, once a month.',
    'ui.gcg2_mode_next': 'Next',
    'ui.gcg2_mode_confirm': 'Confirm',
    'ui.gcg2_mode_set': 'Your experience: %s',
}
# Keys of the recipes this one replaces; dropped before TEXTS go in.
OLD_KEYS = ('item.AitemYen', 'item.AitemYen.desc', 'ui.Type_Yen', 'ui.Error.20901', 'ui.Error.20902', MONTHLY_KEY)

# Escort Plan screens: patch_escort_plan.py prices pack 131 in Earth Coins in the client table; Monthly pays
# its CNY in yen (server recruit-plan-data.ts), Free to play cannot buy it.
PLAN_NAMES = {'UI_RecruitKR.lua', 'UI_RecruitCommon.lua'}
PLAN_YEN = {131: 128}
LUA_NAMES = {'IBLogic.lua', 'UI_Charge.lua', 'UI_ShopNew.lua', 'UI_GiftBoxTips.lua', 'UI_Player.lua',
             'UI_Main.lua', 'GameManager.lua'} | PLAN_NAMES


def _lua_table(mapping):
    return '{' + ', '.join('[%d] = %s' % (int(k), v) for k, v in sorted(mapping.items(), key=lambda kv: int(kv[0]))) + '}'


# ---------------------------------------------------------------- IBLogic.lua

# A reply with tbItem: the server took the price (or the good is free); reward window, no payment SDK.
IBLOGIC_OLD = '\t\tif tbIBItem.Currency == -1 then\n\t\t\tif not tbParam.TradeNo or tbParam.TradeNo == "" then'
IBLOGIC_NEW = ('\t\t-- gcg2 offline: tbItem means the server took the price (progress mode); reward window, no payment SDK\n'
               '\t\tif tbIBItem.Currency == -1 and not tbParam.tbItem then\n'
               '\t\t\tif not tbParam.TradeNo or tbParam.TradeNo == "" then')

IBLOGIC_ITEM_OLD = '\telseif tbParam.Type == 2 then\n'
IBLOGIC_ITEM_NEW = IBLOGIC_ITEM_OLD + (
    '\t\t-- gcg2 offline: tbItem means the server took the price (progress mode); reward window, no payment SDK\n'
    '\t\tif tbParam.tbItem then\n'
    "\t\t\tlocal ui = UI.GetClass('UI_Charge')\n"
    '\t\t\tif ui and ui.__bOpen then ui:RefreshShop(tbParam.Id) end\n'
    "\t\t\tlocal shop = UI.GetClass('UI_ShopNew')\n"
    '\t\t\tif shop and shop.__bOpen then shop:ShowAllPanel() end\n'
    '\t\t\tUI.OpenAsChild("UI_RewardNormal", tbParam.tbItem)\n'
    '\t\t\treturn\n'
    '\t\tend\n')

# DoRecharge (PurchaseIB rows): mode gate, Whale once a month, Monthly asks before it takes yen.
IBLOGIC_SEND_OLD = ('\tXGSDK.FixZoneIdFromServerAID()\n\n\tlocal  tbParam = { Type = 2, Id = proId,}\n\n'
                    '\tLuaCall:CallServer(LuaCall.DoRecharge, tbParam)\n')
IBLOGIC_SEND_NEW = (
    '\t-- gcg2 offline: progress mode (server progress-mode-data.ts)\n'
    '\tlocal nGcg2Mode = self:GCG2Mode()\n'
    '\tif nGcg2Mode ~= 2 and nGcg2Mode ~= 3 then\n'
    '\t\tself:GCG2NotInMode()\n'
    '\t\treturn\n'
    '\tend\n'
    '\tif self:FreeMonthClaimed(tbIBItem) then\n'
    "\t\tGame.MessageBox.Simple(Game.Localization.Get('ui.Error.20075'));\n"
    '\t\treturn\n'
    '\tend\n\n'
    '\tXGSDK.FixZoneIdFromServerAID()\n\n\tlocal  tbParam = { Type = 2, Id = proId,}\n\n'
    '\tif nGcg2Mode == 2 and tbIBItem.Type == 0 then\n'
    '\t\tlocal nCoins = tbIBItem.tbAndroidServerItem and tbIBItem.tbAndroidServerItem[5] or 0\n'
    '\t\tlocal sText = string.format("Buy %%d for ￥%%d?\\nYou have ￥%%d.",\n'
    '\t\t\tnCoins, tbIBItem.Cost or 0, me:GetMoney(%d) or 0)\n'
    '\t\tGame.MessageBox.Dialog(UIText("tips"), sText,\n'
    "\t\t\tText('ui.cancel'), function() end,\n"
    "\t\t\tText('ui.sure'), function() LuaCall:CallServer(LuaCall.DoRecharge, tbParam) end)\n"
    '\t\treturn\n'
    '\tend\n\n'
    '\tLuaCall:CallServer(LuaCall.DoRecharge, tbParam)\n') % MONEY_YEN

# DoBuyBox (PurchaseIBShop rows): mode gate; Monthly sells an ended real-money pack.
IBLOGIC_BOX_MARK = 'function IBLogic:DoBuyBox(proId, bNotSend, bExChange)\n'
IBLOGIC_BOX_OLD = ("\tlocal tbIBItem = self:GetIBShopInfo(proId);\n\tif not tbIBItem then\n"
                   "\t\tGame.MessageBox.Simple(Game.Localization.Get('ui.Error.20074'));\n\t\treturn\n\tend\n")
IBLOGIC_BOX_NEW = IBLOGIC_BOX_OLD + (
    '\n\t-- gcg2 offline: progress mode (server gift-pack-data.ts, progress-mode-data.ts)\n'
    '\tlocal bGcg2Ended = false\n'
    '\tif tbIBItem.Currency == -1 or self.GCG2_PLAN_YEN[proId] then\n'
    '\t\tlocal nGcg2Mode = self:GCG2Mode()\n'
    '\t\tif (nGcg2Mode ~= 2 and nGcg2Mode ~= 3) or self:GCG2Unsold(proId) then\n'
    '\t\t\tself:GCG2NotInMode()\n'
    '\t\t\treturn\n'
    '\t\tend\n'
    '\t\tbGcg2Ended = (nGcg2Mode == 2 and tbIBItem.Currency == -1)\n'
    '\tend\n')
IBLOGIC_BOX_END_OLD = '\tlocal nEndTime = GetDate2Time(tbIBItem.EndTime);\n'
IBLOGIC_BOX_END_NEW = IBLOGIC_BOX_END_OLD + '\tif bGcg2Ended then nEndTime = 0 end -- gcg2 offline: Monthly sells ended packs\n'

# GetAllIBShop: Monthly lists the ended real-money packs again.
IBLOGIC_LIST_MARK = 'function IBLogic:GetAllIBShop(nLabel, bNoSellOut, nShowRank)\n'
IBLOGIC_LIST_OLD = '\t\t        local bGet = self:CheckTime(v.StartTime, v.EndTime);\n'
IBLOGIC_LIST_NEW = IBLOGIC_LIST_OLD + (
    '\t\t        -- gcg2 offline: Monthly budget sells the ended real-money packs\n'
    '\t\t        if not bGet and v.Currency == -1 and self:GCG2Mode() == 2 then bGet = true end\n')

IBLOGIC_TAIL_OLD = '\nIBLogic:LoadConf()'
IBLOGIC_FUNCTIONS = '''
-- gcg2 offline: progress modes (server: progress-mode-data.ts). Task 42/%(task)d holds the mode:
-- 0 not picked, 1 Free to play, 2 Monthly budget, 3 Whale.
IBLogic.GCG2_WHALE = %(whale)s
IBLogic.GCG2_UNSOLD = %(unsold)s
IBLogic.GCG2_PLAN_YEN = %(plans)s

function IBLogic:GCG2Mode()
	if not me then return 0 end
	return me:GetTaskValue(self.GROUP, %(task)d) or 0
end

function IBLogic:GCG2Unsold(nId)
	return self.GCG2_UNSOLD[nId] == true
end

-- Whale price of a real-money pack in Earth Coins; nil when Whale does not sell it.
function IBLogic:GCG2WhalePrice(nId)
	return self.GCG2_WHALE[nId]
end

function IBLogic:GCG2NotInMode()
	if self:GCG2Mode() == 0 then
		self:GCG2ShowPicker()
	else
		Game.MessageBox.Simple(Game.Localization.Get('ui.Error.20903'));
	end
end

-- Whale: a PurchaseIB Type 0 row is free once a game month; the server keeps the month of the
-- last claim (yyyyMM) in task 42, id %(base)d + row id.
function IBLogic:FreeMonthKey()
	return tonumber(os.date("!%%Y%%m", GetTime() + 4 * 3600))
end

function IBLogic:FreeMonthClaimed(tbInfo)
	if not tbInfo or tbInfo.Type ~= 0 or self:GCG2Mode() ~= 3 then return false end
	return self:GetIBTask(%(base)d + tbInfo.Id, self.TYPE_IBITEM) == self:FreeMonthKey()
end

function IBLogic:ShowFreePrice(tbHide, tbFree)
	for _, v in pairs(tbHide) do
		if v then v.gameObject:SetActive(false) end
	end
	for _, v in pairs(tbFree) do
		if v then
			v.gameObject:SetActive(true)
			v.text = Game.Localization.Get("ibitem.free_desc")
		end
	end
end

-- The mode picker: a dialog that lists the modes with a mark; Next moves the mark, Confirm sends it.
function IBLogic:GCG2ShowPicker()
	if self.gcg2Picking or not me or self:GCG2Mode() ~= 0 then return end
	if GuideManager and GuideManager.IsCurrentForce and GuideManager:IsCurrentForce() then return end
	LuaCall.tbCMD[%(cmd)d] = function(sCmd, tbParam) IBLogic:GCG2OnModeReply(tbParam) end
	self.gcg2Picking = true
	self.gcg2Pick = self.gcg2Pick or 1
	self:GCG2OpenPicker()
end

function IBLogic:GCG2PickerText()
	local L = Game.Localization.Get
	local tbLines = { L('ui.gcg2_mode_body') }
	for i = 1, 3 do
		local sMark = (i == self.gcg2Pick) and '[X] ' or '[  ] '
		tbLines[#tbLines + 1] = sMark .. L('ui.gcg2_mode_' .. i) .. ': ' .. L('ui.gcg2_mode_' .. i .. '_desc')
	end
	return table.concat(tbLines, '\\n\\n')
end

function IBLogic:GCG2OpenPicker()
	local L = Game.Localization.Get
	Game.MessageBox.Dialog(L('ui.gcg2_mode_title'), self:GCG2PickerText(),
		L('ui.gcg2_mode_next'), function()
			IBLogic.gcg2Pick = IBLogic.gcg2Pick %% 3 + 1
			Game.Timer.Add(0.1, function() IBLogic:GCG2OpenPicker() end)
		end,
		L('ui.gcg2_mode_confirm'), function()
			LuaCall:CallServer(%(cmd)d, { nMode = IBLogic.gcg2Pick })
		end)
end

function IBLogic:GCG2OnModeReply(tbParam)
	if tbParam and tbParam.nRet == 0 and (tbParam.nMode or 0) > 0 then
		self.gcg2Picking = false
		local L = Game.Localization.Get
		Game.MessageBox.Simple(string.format(L('ui.gcg2_mode_set'), L('ui.gcg2_mode_' .. tbParam.nMode)))
		UI.Call("UI_Player", "GCG2YenSlot")
		return
	end
	Game.Timer.Add(0.1, function() IBLogic:GCG2OpenPicker() end)
end
''' % {'task': MODE_TASK_ID, 'base': IB_ITEM_MONTH_TASK_BASE, 'cmd': MODE_COMMAND,
       'plans': _lua_table(PLAN_YEN),
       'whale': _lua_table(PRICES['whale']), 'unsold': _lua_table({k: 'true' for k in PRICES['unsold']})}

# ---------------------------------------------------------------- shop screens

# Gift packs (UI_SHOP1), the same lines in UI_Charge and UI_ShopNew.
PACK_OLD = '        if tbInfo.Currency ~= -1 and bInTime then\n            costValue = nGetOffNum;\n        end\n'
PACK_NEW = PACK_OLD + (
    '        -- gcg2 offline: the price by progress mode (server gift-pack-data.ts, progress-mode-data.ts)\n'
    '        if bTrueCur then\n'
    '            local nGcg2Mode = IBLogic:GCG2Mode()\n'
    '            local nWhale = IBLogic:GCG2WhalePrice(tbInfo.Id)\n'
    '            if IBLogic:GCG2Unsold(tbInfo.Id) or (nGcg2Mode ~= 2 and nGcg2Mode ~= 3)\n'
    '                    or (nGcg2Mode == 3 and nWhale == nil) then\n'
    '                bSellOut = true\n'
    '            elseif nGcg2Mode == 2 then\n'
    '                bSellOut = (tbInfo.LimitType > 0 and tbInfo.LimitTimes > 0 and nBuyNum >= tbInfo.LimitTimes)\n'
    '            else\n'
    '                bTrueCur = false\n'
    '                costValue = nWhale\n'
    '                local _, sCoinIcon = MoneyLogic:GetInfo(3)\n'
    '                moneyIcon.sprite = Sprite(sCoinIcon)\n'
    '                newmoneyIcon.sprite = Sprite(sCoinIcon)\n'
    '            end\n'
    '        end\n')

# PurchaseIB rows (UI_SHOP2) in UI_Charge, after the price text. Monthly keeps the stock price.
CHARGE_ITEM_OLD = '        moneyNum.text = costValue\n        newmoneyNum.text = costValue\n'
CHARGE_ITEM_NEW = CHARGE_ITEM_OLD + (
    '        -- gcg2 offline: by progress mode; Whale free, a Type 0 row once a game month\n'
    '        local nGcg2Mode = IBLogic:GCG2Mode()\n'
    '        if nGcg2Mode == 3 then\n'
    '            IBLogic:ShowFreePrice({moneyNum, newmoneyNum, moneyCur, newmoneyCur, moneyTxtCur, newmoneyTxtCur},\n'
    '                {moneyFree, newmoneyFree})\n'
    '            if tbInfo.Type == 0 then\n'
    '                limitObj.gameObject:SetActive(true)\n'
    '                limitText.text = Game.Localization.Get("%s")\n'
    '                if IBLogic:FreeMonthClaimed(tbInfo) then bSellOut = true end\n'
    '            end\n'
    '        elseif nGcg2Mode ~= 2 then\n'
    '            bSellOut = true\n'
    '        end\n') % MONTHLY_KEY

# PurchaseIB rows (UI_SHOP2) in UI_ShopNew (hair clip packs of the dress shop), after the price text.
SHOPNEW_ITEM_OLD = ('        else\n            moneyNum.text = tbInfo.Cost;\n            newmoneyNum.text = tbInfo.Cost\n'
                    '        end\n')
SHOPNEW_ITEM_NEW = SHOPNEW_ITEM_OLD + (
    '        -- gcg2 offline: by progress mode; Whale free, a Type 0 row once a game month\n'
    '        local nGcg2Mode = IBLogic:GCG2Mode()\n'
    '        if nGcg2Mode == 3 then\n'
    '            IBLogic:ShowFreePrice({moneyNum, newmoneyNum, moneyCur, newmoneyCur, moneyTxtCur, newmoneyTxtCur},\n'
    '                {moneyFree, newmoneyFree})\n'
    '            if IBLogic:FreeMonthClaimed(tbInfo) then bSellOut = true end\n'
    '        elseif nGcg2Mode ~= 2 then\n'
    '            bSellOut = true\n'
    '        end\n')

# The gift pack confirm window, after the price text: Whale shows Earth Coins or Free.
TIPS_OLD = '    self.CurrencyNum.text = NumberToString(costValue)\n'
TIPS_NEW = TIPS_OLD + (
    '    -- gcg2 offline: Whale price (server progress-mode-data.ts); Monthly keeps the stock price in yen\n'
    '    if bTrueCur and IBLogic:GCG2Mode() == 3 then\n'
    '        local nWhale = IBLogic:GCG2WhalePrice(self.tbItem.Id) or 0\n'
    '        self.CurrencyCurr.gameObject:SetActive(false)\n'
    '        if self.CurrencyTextCurr then self.CurrencyTextCurr.gameObject:SetActive(false) end\n'
    '        if nWhale > 0 then\n'
    '            local _, sCoinIcon = MoneyLogic:GetInfo(3)\n'
    '            self.CurrencyIcon.sprite = Sprite(sCoinIcon)\n'
    '            self.CurrencyIcon.gameObject:SetActive(true)\n'
    '            self.CurrencyNum.text = NumberToString(nWhale)\n'
    '        else\n'
    '            self.CurrencyIcon.gameObject:SetActive(false)\n'
    '            self.CurrencyNum.text = Game.Localization.Get("ibitem.free_desc")\n'
    '        end\n'
    '    end\n')

# ---------------------------------------------------------------- top bar, main screen, back key

PLAYER_SET_OLD = '            nIdx = nIdx + 1\n        end\n    end\n    AutoTest:OnUIPlayerChange();\nend\n'
PLAYER_SET_NEW = ('            nIdx = nIdx + 1\n        end\n    end\n'
                  '    self:GCG2YenSlot() -- gcg2 offline: yen counter in Monthly budget\n'
                  '    AutoTest:OnUIPlayerChange();\nend\n')
PLAYER_UNSET_OLD = '\tself:hideNewItems();\n    --self.objPayDiamond:SetActive(true);--暂时去掉付费钻石\n    AutoTest:OnUIPlayerChange();\nend\n'
PLAYER_UNSET_NEW = ('\tself:hideNewItems();\n    --self.objPayDiamond:SetActive(true);--暂时去掉付费钻石\n'
                    '    self:GCG2YenSlot() -- gcg2 offline: yen counter in Monthly budget\n'
                    '    AutoTest:OnUIPlayerChange();\nend\n')
PLAYER_ANCHOR = 'function tbClass:SetShopMoneyType(tbParam)\n'
PLAYER_ADD = '''-- gcg2 offline: the yen wallet (money %(yen)d) in a free custom slot of the top bar, in Monthly budget
-- (IBLogic:GCG2Mode() == 2); bHide or another mode takes it out. A fault hides the slot and is logged.
function tbClass:GCG2YenSlot(bHide)
    local ok, err = pcall(function()
        if not self.newItems or not self.newIds then return end
        local nSlot = nil
        for i = 1, #self.newItems do
            if self.newIds[i] == %(yen)d and self.newItems[i].obj.activeSelf then nSlot = i end
        end
        if bHide or me == nil or IBLogic:GCG2Mode() ~= 2 then
            if nSlot then
                self.newIds[nSlot] = 0
                self.newItems[nSlot].obj:SetActive(false)
            end
            return
        end
        if not nSlot then
            for i = 1, #self.newItems do
                if not self.newItems[i].obj.activeSelf then nSlot = i break end
            end
        end
        if not nSlot then return end
        local _, icon = MoneyLogic:GetInfo(%(yen)d)
        local count = me:GetMoney(%(yen)d) or 0
        local item = self.newItems[nSlot]
        self.newIds[nSlot] = %(yen)d
        if self.newGDPLs then self.newGDPLs[nSlot] = {} end
        item.txt.text = NumberToString(count)
        item.icon.sprite = Sprite(icon or "%(icon)s")
        item.oldVal = count
        item.obj:SetActive(true)
    end)
    if not ok then print("[gcg2] GCG2YenSlot failed: " .. tostring(err)) end
end

''' % {'yen': MONEY_YEN, 'icon': YEN_ICON}

MAIN_OPEN_OLD = '\tUI.Call("UI_Player", "SetResource", true);\n\tUI.Call("UI_Player", "SetRoleInfoActive", true);'
MAIN_OPEN_NEW = MAIN_OPEN_OLD + (
    '\n\t-- gcg2 offline: yen counter (Monthly budget) and the progress mode picker of a save without a mode'
    '\n\tUI.Call("UI_Player", "GCG2YenSlot");'
    '\n\tIBLogic:GCG2ShowPicker();')
MAIN_CLOSE_OLD = 'function tbClass:OnClose()\n'
MAIN_CLOSE_NEW = MAIN_CLOSE_OLD + '\tUI.Call("UI_Player", "GCG2YenSlot", true); -- gcg2 offline\n'

PLAN_BUY_OLD = 'function tbClass:ConfirmBuy(nGiftId)\n\tlocal bEarthCoins, tbGift = self:GiftCostsEarthCoins(nGiftId)\n'
PLAN_BUY_NEW = PLAN_BUY_OLD + (
    '\t-- gcg2 offline: progress mode; Monthly budget pays the plan in yen, Free to play cannot buy it\n'
    '\tlocal nGcg2Yen = IBLogic.GCG2_PLAN_YEN and IBLogic.GCG2_PLAN_YEN[nGiftId]\n'
    '\tif nGcg2Yen and IBLogic:GCG2Mode() ~= 3 then\n'
    '\t\tif IBLogic:GCG2Mode() ~= 2 then\n'
    '\t\t\tIBLogic:GCG2NotInMode()\n'
    '\t\t\treturn\n'
    '\t\tend\n'
    '\t\tlocal sYenText = string.format("Buy this plan for \uFFE5%%d?\\nYou have \uFFE5%%d.", nGcg2Yen, me:GetMoney(%d) or 0)\n'
    '\t\tGame.MessageBox.Dialog(UIText("tips"), sYenText,\n'
    "\t\t\tText('ui.cancel'), function() end,\n"
    "\t\t\tText('ui.sure'), function() IBLogic:DoBuyBox(nGiftId) end)\n"
    '\t\treturn\n'
    '\tend\n') % MONEY_YEN
PLAN_SIGN_OLD = 'function tbClass:ShowGiftCurrency()\n'
PLAN_SIGN_NEW = PLAN_SIGN_OLD + (
    '\t-- gcg2 offline: Monthly budget shows the plan price in yen\n'
    '\tlocal nGcg2Yen = IBLogic.GCG2_PLAN_YEN and IBLogic.GCG2_PLAN_YEN[RecruitKRLogic:GetGiftId(self.nId)]\n'
    '\tif nGcg2Yen and IBLogic:GCG2Mode() == 2 then\n'
    '\t\tself.txtBuyNum.text = nGcg2Yen\n'
    '\t\tpcall(function()\n'
    "\t\t\tlocal img = self:GetComponent('Image', 'BtnBuy/Image', self.panel)\n"
    '\t\t\tif img then img.sprite = Sprite("%s") end\n'
    '\t\tend)\n'
    '\t\treturn\n'
    '\tend\n') % YEN_ICON

BACK_OLD = 'function GameManager.OnPhoneBack()\n'
BACK_NEW = BACK_OLD + '\t-- gcg2 offline: the progress mode picker stays until the player confirms\n' \
                      '\tif IBLogic and IBLogic.gcg2Picking then return end\n'


def _one(text, old, new):
    assert text.count(old) == 1, (old[:80], text.count(old))
    return text.replace(old, new)


def _first_after(text, mark, old, new):
    at = text.index(mark)
    found = text.index(old, at)
    return text[:found] + new + text[found + len(old):]


def lua_script(name, data):
    s = data.decode('utf8')
    crlf = '\r\n' in s
    s = s.replace('\r\n', '\n')
    if name == 'IBLogic.lua':
        s = _one(s, IBLOGIC_OLD, IBLOGIC_NEW)
        s = _one(s, IBLOGIC_ITEM_OLD, IBLOGIC_ITEM_NEW)
        s = _one(s, IBLOGIC_SEND_OLD, IBLOGIC_SEND_NEW)
        assert s.count(IBLOGIC_BOX_MARK) == 1
        s = _first_after(s, IBLOGIC_BOX_MARK, IBLOGIC_BOX_OLD, IBLOGIC_BOX_NEW)
        s = _first_after(s, IBLOGIC_BOX_MARK, IBLOGIC_BOX_END_OLD, IBLOGIC_BOX_END_NEW)
        assert s.count(IBLOGIC_LIST_MARK) == 1
        s = _first_after(s, IBLOGIC_LIST_MARK, IBLOGIC_LIST_OLD, IBLOGIC_LIST_NEW)
        s = _one(s, IBLOGIC_TAIL_OLD, IBLOGIC_FUNCTIONS + IBLOGIC_TAIL_OLD)
    elif name == 'UI_Charge.lua':
        s = _one(s, PACK_OLD, PACK_NEW)
        s = _one(s, CHARGE_ITEM_OLD, CHARGE_ITEM_NEW)
    elif name == 'UI_ShopNew.lua':
        s = _one(s, PACK_OLD, PACK_NEW)
        s = _one(s, SHOPNEW_ITEM_OLD, SHOPNEW_ITEM_NEW)
    elif name == 'UI_GiftBoxTips.lua':
        s = _one(s, TIPS_OLD, TIPS_NEW)
    elif name == 'UI_Player.lua':
        s = _one(s, PLAYER_SET_OLD, PLAYER_SET_NEW)
        s = _one(s, PLAYER_UNSET_OLD, PLAYER_UNSET_NEW)
        s = _one(s, PLAYER_ANCHOR, PLAYER_ADD + PLAYER_ANCHOR)
    elif name == 'UI_Main.lua':
        s = _one(s, MAIN_OPEN_OLD, MAIN_OPEN_NEW)
        s = _one(s, MAIN_CLOSE_OLD, MAIN_CLOSE_NEW)
    elif name == 'GameManager.lua':
        s = _one(s, BACK_OLD, BACK_NEW)
    elif name in PLAN_NAMES:
        s = _one(s, PLAN_BUY_OLD, PLAN_BUY_NEW)
        s = _one(s, PLAN_SIGN_OLD, PLAN_SIGN_NEW)
    else:
        raise KeyError(name)
    if crlf:
        s = s.replace('\n', '\r\n')
    return s.encode('utf8')


# ---------------------------------------------------------------- setting.u

MONEYDEF_ROW = '\t'.join([str(MONEY_YEN), 'ui.Type_Yen', YEN_ICON, '1', '20901', 'offline yen (gcg2)', '0', '999999999'])
ITEM_FIELDS = 'iiiiiississsssisiii'
ITEM_NAMES = ['Genre', 'Detail', 'Particular', 'Level', 'RarityColor', 'AutoUse', 'ClassName', 'DescriptionIndex',
              'SellingPrice', 'IconId', 'awardIconId', 'ExtParam1', 'ExtParam2', 'ExtParam3', 'ShowType', 'TagIcon',
              'DisableDropWay', 'LimitTime', 'ExpiredDelete']
ITEM_ROW = dict(zip(ITEM_NAMES, [*YEN_ITEM, 4, 1, 'ItemNormalCoinAuto', 'AitemYen', 0, YEN_ICON, YEN_ICON,
                                 '1', str(MONEY_YEN), '', -1, '', 1, 0, 1]))


def _string(raw, at):
    n, = struct.unpack_from('<i', raw, at)
    return raw[at + 4:at + 4 + n].decode('utf8'), at + 4 + n + (-n % 4)


def _pack_string(text):
    b = text.encode('utf8')
    return struct.pack('<i', len(b)) + b + bytes(-len(b) % 4)


def parse_item_list(payload):
    """ItemList MonoBehaviour payload -> (prefix bytes up to the row count, rows)."""
    name, at = _string(payload, 28)
    assert name == 'ItemList', name
    count, = struct.unpack_from('<i', payload, at)
    prefix, at = payload[:at], at + 4
    rows = []
    for _ in range(count):
        row = {}
        for key, kind in zip(ITEM_NAMES, ITEM_FIELDS):
            if kind == 'i':
                row[key], = struct.unpack_from('<i', payload, at)
                at += 4
            else:
                row[key], at = _string(payload, at)
        rows.append(row)
    assert at == len(payload), (at, len(payload))
    return prefix, rows


def pack_item_list(prefix, rows):
    out = bytearray(prefix + struct.pack('<i', len(rows)))
    for row in rows:
        for key, kind in zip(ITEM_NAMES, ITEM_FIELDS):
            out += struct.pack('<i', row[key]) if kind == 'i' else _pack_string(row[key])
    return bytes(out)


def _text_asset(raw, obj):
    name, at = _string(raw, obj['start'])
    text, end = _string(raw, at)
    return name, text, raw[end:obj['start'] + obj['size']]


def settings_objects(raw):
    """Plain setting.u SerializedFile -> ({path_id: payload}, proof). Adds the yen rows when missing."""
    import asset_tools as w
    _, objects = w.serialized_objects(raw)
    replacements, proof = {}, {'moneyDefRowAdded': False, 'itemRowAdded': False}
    money = [o for o in objects if o['class_id'] == 49 and o.get('name') == 'MoneyDef']
    assert len(money) == 1, [o.get('name') for o in money]
    name, text, tail = _text_asset(raw, money[0])
    newline = '\r\n' if '\r\n' in text else '\n'
    lines = text.split(newline)
    assert lines[2].split('\t')[:8] == ['ID', 'Name', 'Icon', 'SpriteId', 'ErrorCode', 'DESC', 'Version', 'MaxValue']
    rows = [line for line in lines[3:] if line.split('\t')[0] == str(MONEY_YEN)]
    assert rows in ([], [MONEYDEF_ROW]), rows
    if not rows:
        end = len(lines)
        while end > 3 and lines[end - 1] == '':
            end -= 1
        lines.insert(end, MONEYDEF_ROW)
        replacements[money[0]['path_id']] = _pack_string(name) + _pack_string(newline.join(lines)) + tail
        proof['moneyDefRowAdded'] = True
    items = [o for o in objects if o['class_id'] == 114 and raw[o['start'] + 32:o['start'] + 40] == b'ItemList']
    assert len(items) == 1, len(items)
    obj = items[0]
    payload = raw[obj['start']:obj['start'] + obj['size']]
    prefix, item_rows = parse_item_list(payload)
    assert pack_item_list(prefix, item_rows) == payload, 'ItemList round trip'
    same = [r for r in item_rows if (r['Genre'], r['Detail'], r['Particular'], r['Level']) == YEN_ITEM]
    assert same in ([], [ITEM_ROW]), same
    if not same:
        assert not [r for r in item_rows if r['ClassName'] in ('ItemNormalCoinAuto', 'ItemMixTowerCoinAuto')
                    and r['ExtParam2'] == str(MONEY_YEN)], 'a coin item for money %d exists' % MONEY_YEN
        replacements[obj['path_id']] = pack_item_list(prefix, item_rows + [dict(ITEM_ROW)])
        proof['itemRowAdded'] = True
        proof['itemRowsBefore'] = len(item_rows)
    return replacements, proof


def build(source):
    """Encrypted setting.u -> (encrypted setting.u, proof). Only MoneyDef and ItemList can change."""
    import asset_tools as w
    meta, raw, encrypted, _ = w.decode(source)
    assert encrypted
    replacements, proof = settings_objects(raw)
    if not replacements:
        proof['onlyChangedObjectIds'] = []
        return source, proof
    changed = w.repack_objects(raw, replacements)
    assert len(meta['nodes']) == 1
    _, _, flags, cab = meta['nodes'][0]
    encoded = w.transform(w.pack({**meta, 'nodes': [(0, len(changed), flags, cab)]}, changed))
    _, checked, flag, _ = w.decode(encoded)
    assert flag and checked == changed
    again, _ = settings_objects(checked)
    assert again == {}, 'yen rows missing after the build'
    proof['onlyChangedObjectIds'] = sorted(replacements)
    return encoded, proof


# ---------------------------------------------------------------- lang.u

def build_language(source):
    """lang.u (after the other text recipes) -> (lang.u, proof): drops OLD_KEYS and TEXTS, appends TEXTS."""
    import asset_tools as w
    meta, raw, encrypted, _ = w.decode(source)
    assert not encrypted
    table = w.typed_tables(raw, {'zh_CN'})['zh_CN']
    before = table['value']
    value = copy.deepcopy(before)
    drop = set(OLD_KEYS) | set(TEXTS)
    dropped = [k for k in value['keys'] if k in drop]
    if dropped:
        pairs = [(k, v) for k, v in zip(value['keys'], value['values']) if k not in drop]
        value['keys'] = [k for k, _ in pairs]
        value['values'] = [v for _, v in pairs]
    for key, text in TEXTS.items():
        value['keys'].append(key)
        value['values'].append(text)
    offset, objects = w.serialized_objects(raw)
    target = table['object']['path_id']
    payload = w.replace_native(raw, table, value)
    output = bytearray(raw[:offset])
    for obj in sorted(objects, key=lambda obj: obj['start']):
        body = payload if obj['path_id'] == target else raw[obj['start']:obj['start'] + obj['size']]
        output += bytes(-len(output) % 8)
        at = len(output)
        output += body
        struct.pack_into('<II', output, obj['record'] + 8, at - offset, len(body))
    struct.pack_into('>I', output, 4, len(output))
    output = bytes(output)
    _, _, flags, cab = meta['nodes'][0]
    result = w.pack({**meta, 'nodes': [(0, len(output), flags, cab)]}, output)
    _, checked, check_encrypted, _ = w.decode(result)
    assert not check_encrypted
    after = w.typed_tables(checked, {'zh_CN'})['zh_CN']['value']
    assert after == value
    assert dict(zip(after['keys'], after['values'])).items() >= TEXTS.items()
    return result, {'addedKeys': list(TEXTS), 'droppedKeys': dropped, 'keysBefore': len(before['keys']),
                    'keysAfter': len(after['keys'])}
