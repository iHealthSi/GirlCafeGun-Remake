"""Free purchases: the goods the original game sold for real money are free offline.

Model: sssj-new LocalPurchaseService (MIT, (c) 2025 luoxiadesu): every real-money good is granted
free, and the shop rules still apply (level, limits, first bonus, month card days, cycle mail).
The server twin is server/src/game-data/gift-pack-data.ts (gift packs, cycle packs) and the
PurchaseIB catalog there (currency packs). It replaces the yen wallet of patch_yen.py (branch
gcg2-yen-archive keeps that recipe).

The server answers every free purchase with tbItem (the granted items) and no TradeNo. A
PurchaseIB Type 0 row (Earth Coins, hair clips) gives once a game month: the server writes the
month of the last claim as yyyyMM into task group 42, id 1000 + row id (IB_ITEM_MONTH_TASK_BASE),
next to the stock lifetime count (task 42, id row id) that the first-purchase bonus text reads.
A game month starts at 04:00 UTC+8 on the 1st (server shopOperationalDate).

lua.u (lua_script):
- IBLogic.lua ResponseTradeNo: a Currency -1 pack whose reply carries tbItem is granted already;
  it takes the stock reward-window branch instead of the payment SDK.
- IBLogic.lua ResponseTradeNo, Type 2 (PurchaseIB): a reply with tbItem opens the reward window
  and refreshes UI_Charge or UI_ShopNew; no payment SDK.
- IBLogic.lua DoRecharge: a Type 0 row claimed this game month shows ui.Error.20075 and sends
  nothing. New helpers IBLogic:FreeMonthKey, FreeMonthClaimed, ShowFreePrice.
- UI_Charge.lua, UI_ShopNew.lua (gift packs): a Currency -1 price shows the stock "Free" text.
- UI_Charge.lua, UI_ShopNew.lua (PurchaseIB rows): "Free" instead of the CNY price; in UI_Charge a
  Type 0 row shows "Free once a month"; a row claimed this game month shows sold out.
- UI_GiftBoxTips.lua (the gift pack confirm window): "Free" instead of the CNY price.

lang.u (build_language): the key of the "Free once a month" label. It also drops the five yen keys
that patch_yen.py appended (releases 29-123 built lang.u on top of each other).
setting.u (build): drops the MoneyDef row 95 and the ItemList row 15-200-1-1 that patch_yen.py added;
a setting.u without them passes unchanged. The server drops money 95 and the unclaimed yen mail item
at login.
"""
import copy
import struct

IB_ITEM_MONTH_TASK_BASE = 1000
MONTHLY_KEY = 'ibitem.gcg2_monthly_desc'
TEXTS = {MONTHLY_KEY: 'Free once a month'}

LUA_NAMES = {'IBLogic.lua', 'UI_Charge.lua', 'UI_ShopNew.lua', 'UI_GiftBoxTips.lua'}

# What patch_yen.py added (branch gcg2-yen-archive) and this recipe takes out again.
YEN_MONEY = 95
YEN_ITEM = (15, 200, 1, 1)
YEN_KEYS = ('item.AitemYen', 'item.AitemYen.desc', 'ui.Type_Yen', 'ui.Error.20901', 'ui.Error.20902')

# ---------------------------------------------------------------- IBLogic.lua

IBLOGIC_OLD = '\t\tif tbIBItem.Currency == -1 then\n\t\t\tif not tbParam.TradeNo or tbParam.TradeNo == "" then'
IBLOGIC_NEW = ('\t\t-- gcg2 offline: tbItem means the server granted the pack free; show the reward, no payment SDK\n'
               '\t\tif tbIBItem.Currency == -1 and not tbParam.tbItem then\n'
               '\t\t\tif not tbParam.TradeNo or tbParam.TradeNo == "" then')

IBLOGIC_ITEM_OLD = '\telseif tbParam.Type == 2 then\n'
IBLOGIC_ITEM_NEW = IBLOGIC_ITEM_OLD + (
    '\t\t-- gcg2 offline: tbItem means the server granted the row free; show it, no payment SDK\n'
    '\t\tif tbParam.tbItem then\n'
    "\t\t\tlocal ui = UI.GetClass('UI_Charge')\n"
    '\t\t\tif ui and ui.__bOpen then ui:RefreshShop(tbParam.Id) end\n'
    "\t\t\tlocal shop = UI.GetClass('UI_ShopNew')\n"
    '\t\t\tif shop and shop.__bOpen then shop:ShowAllPanel() end\n'
    '\t\t\tUI.OpenAsChild("UI_RewardNormal", tbParam.tbItem)\n'
    '\t\t\treturn\n'
    '\t\tend\n')

IBLOGIC_MONTH_OLD = '\tXGSDK.FixZoneIdFromServerAID()\n\n\tlocal  tbParam = { Type = 2, Id = proId,}\n'
IBLOGIC_MONTH_NEW = (
    '\t-- gcg2 offline: a free Type 0 row gives once a game month\n'
    '\tif self:FreeMonthClaimed(tbIBItem) then\n'
    "\t\tGame.MessageBox.Simple(Game.Localization.Get('ui.Error.20075'));\n"
    '\t\treturn\n'
    '\tend\n\n') + IBLOGIC_MONTH_OLD

IBLOGIC_TAIL_OLD = '\nIBLogic:LoadConf()'
IBLOGIC_FUNCTIONS = '''
-- gcg2 offline: real-money goods are free (server: gift-pack-data.ts). A PurchaseIB Type 0 row gives once a
-- game month; the server keeps the month of the last claim (yyyyMM) in task 42, id %d + row id.
function IBLogic:FreeMonthKey()
	return tonumber(os.date("!%%Y%%m", GetTime() + 4 * 3600))
end

function IBLogic:FreeMonthClaimed(tbInfo)
	if not tbInfo or tbInfo.Type ~= 0 then return false end
	return self:GetIBTask(%d + tbInfo.Id, self.TYPE_IBITEM) == self:FreeMonthKey()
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
''' % (IB_ITEM_MONTH_TASK_BASE, IB_ITEM_MONTH_TASK_BASE)

# ---------------------------------------------------------------- shop screens

# Gift packs (UI_SHOP1): same lines in UI_Charge and UI_ShopNew. costValue 0 makes the stock code show "Free".
PACK_OLD = '        if tbInfo.Currency ~= -1 and bInTime then\n            costValue = nGetOffNum;\n        end\n'
PACK_NEW = PACK_OLD + (
    '        -- gcg2 offline: a real-money pack is free (server: gift-pack-data.ts)\n'
    '        if bTrueCur then\n'
    '            bTrueCur = false\n'
    '            costValue = 0\n'
    '        end\n')

# PurchaseIB rows (UI_SHOP2) in UI_Charge: after the price text.
CHARGE_ITEM_OLD = '        moneyNum.text = costValue\n        newmoneyNum.text = costValue\n'
CHARGE_ITEM_NEW = CHARGE_ITEM_OLD + (
    '        -- gcg2 offline: free; a Type 0 row once a game month (IBLogic:FreeMonthClaimed)\n'
    '        IBLogic:ShowFreePrice({moneyNum, newmoneyNum, moneyCur, newmoneyCur, moneyTxtCur, newmoneyTxtCur},\n'
    '            {moneyFree, newmoneyFree})\n'
    '        if tbInfo.Type == 0 then\n'
    '            limitObj.gameObject:SetActive(true)\n'
    '            limitText.text = Game.Localization.Get("%s")\n'
    '            if IBLogic:FreeMonthClaimed(tbInfo) then bSellOut = true end\n'
    '        end\n') % MONTHLY_KEY

# PurchaseIB rows (UI_SHOP2) in UI_ShopNew (the hair clip packs of the dress shop): after the price text.
SHOPNEW_ITEM_OLD = ('        else\n            moneyNum.text = tbInfo.Cost;\n            newmoneyNum.text = tbInfo.Cost\n'
                    '        end\n')
SHOPNEW_ITEM_NEW = SHOPNEW_ITEM_OLD + (
    '        -- gcg2 offline: free; a Type 0 row once a game month (IBLogic:FreeMonthClaimed)\n'
    '        IBLogic:ShowFreePrice({moneyNum, newmoneyNum, moneyCur, newmoneyCur, moneyTxtCur, newmoneyTxtCur},\n'
    '            {moneyFree, newmoneyFree})\n'
    '        if IBLogic:FreeMonthClaimed(tbInfo) then bSellOut = true end\n')

# The gift pack confirm window: after the price text.
TIPS_OLD = '    self.CurrencyNum.text = NumberToString(costValue)\n'
TIPS_NEW = TIPS_OLD + (
    '    -- gcg2 offline: a real-money pack is free (server: gift-pack-data.ts)\n'
    '    if bTrueCur then\n'
    '        self.CurrencyCurr.gameObject:SetActive(false)\n'
    '        if self.CurrencyTextCurr then self.CurrencyTextCurr.gameObject:SetActive(false) end\n'
    '        self.CurrencyIcon.gameObject:SetActive(false)\n'
    '        self.CurrencyNum.text = Game.Localization.Get("ibitem.free_desc")\n'
    '    end\n')


def _one(text, old, new):
    assert text.count(old) == 1, (old[:80], text.count(old))
    return text.replace(old, new)


def lua_script(name, data):
    s = data.decode('utf8')
    crlf = '\r\n' in s
    s = s.replace('\r\n', '\n')
    if name == 'IBLogic.lua':
        s = _one(s, IBLOGIC_OLD, IBLOGIC_NEW)
        s = _one(s, IBLOGIC_ITEM_OLD, IBLOGIC_ITEM_NEW)
        s = _one(s, IBLOGIC_MONTH_OLD, IBLOGIC_MONTH_NEW)
        s = _one(s, IBLOGIC_TAIL_OLD, IBLOGIC_FUNCTIONS + IBLOGIC_TAIL_OLD)
    elif name == 'UI_Charge.lua':
        s = _one(s, PACK_OLD, PACK_NEW)
        s = _one(s, CHARGE_ITEM_OLD, CHARGE_ITEM_NEW)
    elif name == 'UI_ShopNew.lua':
        s = _one(s, PACK_OLD, PACK_NEW)
        s = _one(s, SHOPNEW_ITEM_OLD, SHOPNEW_ITEM_NEW)
    elif name == 'UI_GiftBoxTips.lua':
        s = _one(s, TIPS_OLD, TIPS_NEW)
    else:
        raise KeyError(name)
    if crlf:
        s = s.replace('\n', '\r\n')
    return s.encode('utf8')


# ---------------------------------------------------------------- setting.u

ITEM_FIELDS = 'iiiiiississsssisiii'
ITEM_NAMES = ['Genre', 'Detail', 'Particular', 'Level', 'RarityColor', 'AutoUse', 'ClassName', 'DescriptionIndex',
              'SellingPrice', 'IconId', 'awardIconId', 'ExtParam1', 'ExtParam2', 'ExtParam3', 'ShowType', 'TagIcon',
              'DisableDropWay', 'LimitTime', 'ExpiredDelete']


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
    """Plain setting.u SerializedFile -> ({path_id: payload}, proof). Removes the yen rows when present."""
    import asset_tools as w
    _, objects = w.serialized_objects(raw)
    replacements, proof = {}, {'moneyDefRowRemoved': False, 'itemRowRemoved': False}
    money = [o for o in objects if o['class_id'] == 49 and o.get('name') == 'MoneyDef']
    assert len(money) == 1, [o.get('name') for o in money]
    name, text, tail = _text_asset(raw, money[0])
    newline = '\r\n' if '\r\n' in text else '\n'
    lines = text.split(newline)
    assert lines[2].split('\t')[:2] == ['ID', 'Name'], lines[2][:40]
    kept = [line for i, line in enumerate(lines) if i < 3 or line.split('\t')[0] != str(YEN_MONEY)]
    assert len(lines) - len(kept) in (0, 1)
    if len(kept) != len(lines):
        replacements[money[0]['path_id']] = _pack_string(name) + _pack_string(newline.join(kept)) + tail
        proof['moneyDefRowRemoved'] = True
    items = [o for o in objects if o['class_id'] == 114 and raw[o['start'] + 32:o['start'] + 40] == b'ItemList']
    assert len(items) == 1, len(items)
    obj = items[0]
    payload = raw[obj['start']:obj['start'] + obj['size']]
    prefix, rows = parse_item_list(payload)
    assert pack_item_list(prefix, rows) == payload, 'ItemList round trip'
    left = [r for r in rows if (r['Genre'], r['Detail'], r['Particular'], r['Level']) != YEN_ITEM]
    assert len(rows) - len(left) in (0, 1)
    if len(left) != len(rows):
        replacements[obj['path_id']] = pack_item_list(prefix, left)
        proof['itemRowRemoved'] = True
        proof['itemRowsBefore'] = len(rows)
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
    assert again == {}, 'yen rows left after the build'
    proof['onlyChangedObjectIds'] = sorted(replacements)
    return encoded, proof


# ---------------------------------------------------------------- lang.u

def build_language(source):
    """lang.u (after the other text recipes) -> (lang.u, proof): drops YEN_KEYS, appends the TEXTS keys."""
    import asset_tools as w
    meta, raw, encrypted, _ = w.decode(source)
    assert not encrypted
    table = w.typed_tables(raw, {'zh_CN'})['zh_CN']
    before = table['value']
    present = sorted(set(TEXTS) & set(before['keys']))
    assert not present, 'keys exist already: %s' % present
    value = copy.deepcopy(before)
    dropped = [k for k in value['keys'] if k in YEN_KEYS]
    if dropped:
        pairs = [(k, v) for k, v in zip(value['keys'], value['values']) if k not in YEN_KEYS]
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
    assert not set(YEN_KEYS) & set(after['keys'])
    return result, {'addedKeys': list(TEXTS), 'droppedKeys': dropped, 'keysBefore': len(before['keys']),
                    'keysAfter': len(after['keys'])}
