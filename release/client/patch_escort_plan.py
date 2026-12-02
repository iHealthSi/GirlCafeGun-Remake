"""Escort Plan (event page tab of activity 149, the 15-day "Beginner Program") for Earth Coins.

The original game sold the plan as gift pack 131 of Purchase/PurchaseIBShop.txt for 128 CNY (Currency -1).
Offline the plan costs Earth Coins at the Earth Coin Pool's rate: Purchase/PurchaseIB.txt rows 2-7 sell
6, 30, 98, 198, 328 and 648 CNY for ServerItem1 14-1-2-1 (IBAndroidDiamondAuto) x 60 ... 6480, 10 Earth Coins
per CNY (the first-purchase double and the later bonus are not counted). 128 CNY -> 1280 Earth Coins.

The server twin is server/src/game-data/recruit-plan-data.ts (same pack, same price): DoRecharge Type 1 Id 131
takes the Earth Coins once per account, sets the plan's bought flag (task 73/600) and opens day 1; a login on
each new game day opens the next day; LuaCall 386 pays an open day.

setting.u (build): PurchaseIBShop row 131 gets Currency -2 (Earth Coins) and Cost 1280. The gift shop
(UI_Charge) then draws the Earth Coin icon next to the price, and IBLogic:ResponseTradeNo takes its paid branch.

lua.u (lua_script), UI_RecruitKR.lua (the plan screen of activity 149, TenDaysRecruit UIName) and
UI_RecruitCommon.lua (the same screen of the other plans):
- UpdateBuyButton: when the plan's pack costs Earth Coins, the buy button's price sign (BtnBuy/Image, the "$"
  sprite of the prefab) shows the Earth Coin icon (MoneyDef 3) instead. pcall: a missing node leaves the stock
  look.
- ClickBuyBtn: asks "Buy this plan for N Earth Coins?" before IBLogic:DoBuyBox. Stock buys on the first tap.
- ShowTimer: an Earth Coin plan has no time limit (below), so the screen hides its countdown; the help button
  stays until the plan is bought.

lua.u, NormalActivityConfig.lua: CheckTime opens activity 149 (ActivityList TimeMode 1, EndTime 30) only for the
first 30 days after the save was made, and after that only while a bought plan has days left (template 26 rule
at the end of CheckTime). Alex (2026-12-02): no time limit. A recruit plan (template 26) whose pack costs Earth
Coins now stays open until its last day is claimed; any other plan keeps the stock check (EarthCoinPlanOpen
returns nil; pcall: an error keeps the stock check too). The block goes in front of the time checks (lines 3-4
of CheckTime); patch_birthday_boards.py inserts after lines 1-2, so the order of the two recipes does not matter
and each recipe's lines stay where its test looks for them.
"""
import copy

PATH = 'assets/_game/settinggen/purchase/purchaseibshop.txt'
POOL_PATH = 'assets/_game/settinggen/purchase/purchaseib.txt'
PACK_ID = 131
YEN_COST = 128
EARTH_COINS_PER_YEN = 10
COST = YEN_COST * EARTH_COINS_PER_YEN
EARTH_COINS = '-2'
# 0-based columns of PurchaseIBShop.txt (header row 3)
ID, GDPL, CURRENCY, COST_COL, UNIT, LIMIT_TYPE, LIMIT_TIMES = 0, 8, 9, 10, 11, 20, 21

UI_NAMES = {'UI_RecruitKR.lua', 'UI_RecruitCommon.lua'}
CONFIG_NAME = 'NormalActivityConfig.lua'
LUA_NAMES = UI_NAMES | {CONFIG_NAME}

TIMER_OLD = 'function tbClass:ShowTimer()\n'
TIMER_NEW = TIMER_OLD + (
    '\tif self:GiftCostsEarthCoins(RecruitKRLogic:GetGiftId(self.nId)) then -- offline: no time limit, no countdown\n'
    '\t\tself.transRootTime.gameObject:SetActive(false);\n'
    '\t\tself.btnHelp.gameObject:SetActive(not self:IsActived());\n'
    '\t\tGame.Timer.Delete(self.nTimer);\n'
    '\t\tself.nTimer = nil;\n'
    '\t\treturn\n'
    '\tend\n')
# Lines 3-4 of CheckTime (unique in the file): patch_birthday_boards.py inserts after lines 1-2 and its test wants
# its line right after them, so this block goes in front of the time checks instead.
CHECK_TIME_OLD = (
    '    local nTime = GetTime();--当前时间\n'
    '    if not tbConfig.nTimeMode or tbConfig.nTimeMode == 0 then--时间段\n'
)
CHECK_TIME_BLOCK = (
    '    if tbConfig.nTemplate == 26 then -- offline: a recruit plan sold for Earth Coins has no time limit\n'
    '        local bOk, bOpen = pcall(self.EarthCoinPlanOpen, self, tbConfig)\n'
    '        if bOk and bOpen ~= nil then return bOpen end\n'
    '    end\n'
)
CHECK_TIME_NEW = CHECK_TIME_BLOCK + CHECK_TIME_OLD
CONFIG_FUNCTIONS = '''

-- Offline (gcg2, patch_escort_plan.py): a recruit plan (template 26) whose pack costs Earth Coins
-- (PurchaseIBShop Currency -2) stays open until its last day is claimed, with no time limit.
-- nil for any other plan: CheckTime then runs its stock check.
function NormalActivityConfig:EarthCoinPlanOpen(tbConfig)
    local tbPlan = RecruitKRLogic:GetConfig(tbConfig.nId)
    local tbGift = tbPlan and tbPlan.nGiftId and IBLogic:GetIBShopInfo(tbPlan.nGiftId)
    if not tbGift or tbGift.Currency ~= -2 then return nil end
    return not RecruitKRLogic:IsGetAllReward(tbConfig.nId)
end
'''

PRICE_OLD = '\t\tself.txtBuyNum.text = IBLogic:GetGiftPrice(RecruitKRLogic:GetGiftId(self.nId))\n'
PRICE_NEW = PRICE_OLD + '\t\tself:ShowGiftCurrency() -- offline: Earth Coin price sign\n'
BUY_OLD = '\tif (true) then \n\t\tIBLogic:DoBuyBox(nGiftId)\n\t\treturn\n\tend\n'
BUY_NEW = '\tif (true) then \n\t\tself:ConfirmBuy(nGiftId) -- offline: ask before spending Earth Coins\n\t\treturn\n\tend\n'
FUNCTIONS = '''

-- Offline (gcg2): the plan's pack costs Earth Coins (PurchaseIBShop Currency -2, patch_escort_plan.py).
function tbClass:GiftCostsEarthCoins(nGiftId)
	local tbGift = IBLogic:GetIBShopInfo(nGiftId)
	return tbGift ~= nil and tbGift.Currency == -2, tbGift
end

-- The buy button's price sign (BtnBuy/Image, a "$" sprite) shows the Earth Coin icon.
function tbClass:ShowGiftCurrency()
	if not self:GiftCostsEarthCoins(RecruitKRLogic:GetGiftId(self.nId)) then return end
	pcall(function()
		local img = self:GetComponent('Image', 'BtnBuy/Image', self.panel)
		local rect = self:GetComponent('RectTransform', 'BtnBuy/Image', self.panel)
		if not img or not rect then return end
		local _, sIcon = MoneyLogic:GetInfo(3)
		img.sprite = Sprite(sIcon)
		rect.sizeDelta = U3D.Vector2(44, 44)
	end)
end

-- Asks before an Earth Coin purchase; a real-money pack goes on as stock.
function tbClass:ConfirmBuy(nGiftId)
	local bEarthCoins, tbGift = self:GiftCostsEarthCoins(nGiftId)
	if not bEarthCoins then
		IBLogic:DoBuyBox(nGiftId)
		return
	end
	local sText = string.format("Buy this plan for %d Earth Coins?\\nYou have %d Earth Coins.",
		tbGift.Cost, MoneyLogic:GetMoneyValue(3))
	Game.MessageBox.Dialog(UIText("tips"), sText,
		Text('ui.cancel'), function() end,
		Text('ui.sure'), function() IBLogic:DoBuyBox(nGiftId) end)
end
'''


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, data):
    """UI_RecruitKR.lua, UI_RecruitCommon.lua: Earth Coin price sign, a confirm before buying, no countdown.
    NormalActivityConfig.lua: an Earth Coin plan has no time limit."""
    assert name in LUA_NAMES, name
    text = data.decode('utf8').replace('\r\n', '\n')
    if name == CONFIG_NAME:
        assert 'EarthCoinPlanOpen' not in text, 'already patched'
        text = replace_one(text, CHECK_TIME_OLD, CHECK_TIME_NEW)
        return (text.rstrip('\n') + '\n' + CONFIG_FUNCTIONS).encode('utf8')
    assert 'GiftCostsEarthCoins' not in text, 'already patched'
    text = replace_one(text, PRICE_OLD, PRICE_NEW)
    text = replace_one(text, BUY_OLD, BUY_NEW)
    text = replace_one(text, TIMER_OLD, TIMER_NEW)
    return (text.rstrip('\n') + '\n' + FUNCTIONS).encode('utf8')


def parse_table(text):
    """Rows of a settinggen text table (header names in line 3) as dicts."""
    lines = text.replace('\r\n', '\n').split('\n')
    header = lines[2].split('\t')
    return [dict(zip(header, line.split('\t'))) for line in lines[3:] if line.split('\t')[0].isdigit()]


def pool_rate(pool_text):
    """Earth Coins per CNY of every Earth Coin Pool row (PurchaseIB Type 0, ServerItem1 14-1-2-1)."""
    rates = {}
    for row in parse_table(pool_text):
        item = row['ServerItem1'].strip('[]').split(',')
        if row['Type'] == '0' and row['Unit'] == 'CNY' and item[:4] == ['14', '1', '2', '1']:
            rates[int(row['Id'])] = int(item[4]) / int(row['Cost'])
    return rates


def patch_text(text):
    """-> (new text, proof). Row 131: Currency -1 -> -2, Cost 128 -> 1280; every other line stays."""
    newline = '\r\n' if '\r\n' in text else '\n'
    lines = text.split(newline)
    header = lines[2].split('\t')
    assert [header[i] for i in (ID, GDPL, CURRENCY, COST_COL, UNIT, LIMIT_TYPE, LIMIT_TIMES)] == [
        'Id', 'GDPL', 'Currency', 'Cost', 'Unit', 'LimitType', 'LimitTimes'], header
    found = [i for i, line in enumerate(lines) if line.split('\t')[0] == str(PACK_ID)]
    assert len(found) == 1, found
    fields = lines[found[0]].split('\t')
    before = {k: fields[c] for k, c in (('currency', CURRENCY), ('cost', COST_COL), ('unit', UNIT),
                                        ('gdpl', GDPL), ('limitType', LIMIT_TYPE), ('limitTimes', LIMIT_TIMES))}
    # The stock row: the 15-day recruit plan box, once per account, 128 CNY.
    assert before == {'currency': '-1', 'cost': str(YEN_COST), 'unit': 'CNY', 'gdpl': '[14,6,1,2,1]',
                      'limitType': '4', 'limitTimes': '1'}, before
    fields[CURRENCY], fields[COST_COL] = EARTH_COINS, str(COST)
    lines[found[0]] = '\t'.join(fields)
    return newline.join(lines), {'packId': PACK_ID, 'before': before,
                                 'after': {'currency': EARTH_COINS, 'cost': str(COST)}}


def settings_objects(env):
    """Replacement for the PurchaseIBShop text asset of a loaded setting.u -> (replacements, proof)."""
    pool = env.container[POOL_PATH].deref().read_typetree()['m_Script']
    rates = pool_rate(pool)
    assert len(rates) >= 6 and set(rates.values()) == {EARTH_COINS_PER_YEN}, rates
    obj = env.container[PATH].deref()
    assert obj.type.name == 'TextAsset'
    tree = obj.read_typetree()
    updated = copy.deepcopy(tree)
    updated['m_Script'], proof = patch_text(tree['m_Script'])
    proof['earthCoinPoolRows'] = sorted(rates)
    proof['earthCoinsPerYen'] = EARTH_COINS_PER_YEN
    return {obj.path_id: obj.save_typetree(updated)}, {PATH: {'objectId': obj.path_id, **proof}}


def build(source):
    """Patch a setting.u (encrypted bundle bytes) -> (encrypted bytes, proof). Only this text asset changes."""
    import asset_tools as w
    meta, raw, encrypted, plain = w.unity.decode(source)
    assert encrypted
    env = w.unity.UnityPy.load(plain)
    replacements, proof = settings_objects(env)
    changed = w.unity.pipeline.repack_objects(raw, replacements)
    assert len(meta['nodes']) == 1
    _, _, flags, cab = meta['nodes'][0]
    packed = w.unity.pack({**meta, 'nodes': [(0, len(changed), flags, cab)]}, changed)
    encoded = w.unity.lang.transform(packed)
    _, checked, flag, checked_plain = w.unity.decode(encoded)
    assert flag and checked_plain == packed
    before_inv = w.native.serialized_inventory(raw)
    after_inv = w.native.serialized_inventory(checked)
    before = {o['path_id']: raw[o['start']:o['end']] for o in before_inv['objects']}
    after = {o['path_id']: checked[o['start']:o['end']] for o in after_inv['objects']}
    assert before.keys() == after.keys() and {p for p in before if before[p] != after[p]} == set(replacements)
    proof['onlyChangedObjectIds'] = list(replacements)
    return encoded, proof
