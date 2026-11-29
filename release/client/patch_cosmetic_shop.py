"""Dress shop, third tab: profile cosmetics for Diamonds, always on sale, one per account.

Client table Purchase/PurchaseIBShop.txt (setting.u) lists the dress shop. LabelIdx 101 is the costume
packs (patch_costume_shop.py, untouched here); LabelIdx 102 (IBLogic.LABELGIFT) is the third tab, which draws
Sprite(ItemList.IconId) of the row's GDPL, a small icon. This recipe adds one 102 row per cosmetic:

- ID-card skins (Player/Skin.txt, item class ItemVisitingCardAuto), head frames (HeadFrame.txt,
  ItemHeadFrameAuto), player-list marks (Board.txt, ItemPlayerListSkinAuto) and chat bubbles (Babble.txt,
  ItemChatBubbleAuto). A cosmetic gets a row when exactly one AutoUse item of its class has it as ExtParam1
  and its Coverage is empty or lists 1 (zh_CN). Id 0 and head frame 1 (the default frame) are left out.
- ids 3001 upward: card skins, head frames, list marks, chat bubbles, each by cosmetic id;
  Currency -2 (Diamonds), LimitType 4 / LimitTimes 1 (once per account), no start, end or lock time.

The server twin is server/src/game-data/cosmetic-shop-data.ts (same ids, costs and GDPL). UI_GiftBoxTips lists
the contents of a row as the box ItemBox:GetBoxCfg(ExtParam1); for a cosmetic item ExtParam1 is the cosmetic id,
which would show an unrelated box, so lua_script makes the list show the item itself.

- ids 3201 upward: the main-screen backgrounds 23-25 and themes 6-11 (EXTRA). No served source grants them:
  backgrounds 2-13, 15, 16, 18 come with the costume packs, 14, 17, 19-22, 26 are oath step 7 rewards, theme 11
  is goods 30801 of the closed battle pass shop 30008, and nothing else names a 6-24 or 6-25 item. They sell
  the item itself (ItemDecorateAuto, ItemBackGroundAuto) once per account.

UI_MainThemeTip (the theme and background picker) used to open the lock tip, a window that shows the unlock
item, when Apply is pressed on a locked entry; the player then had to read the item's source. Now it shows one
line with the condition that this server really has (THEME_HINT_*, checked by test_cosmetic_shop.py against the
server tables): buy the costume in the Dress Up shop, finish the final Oath stage of a girl, or buy it in the
Dress Up shop's third tab (rows 3201+).

[INFER] The prices are this build's own numbers: no client table holds them.
"""
import copy
import re

PATH = 'assets/_game/settinggen/purchase/purchaseibshop.txt'
TABLE_DIR = 'assets/_game/settinggen/player/'
FIRST_ID = 3001
# IBLogic:GetAllIBShop lists a larger Sort first and breaks a tie by the smaller Id, so one Sort for every
# row keeps the Id order (card skins, head frames, list marks, chat bubbles), above rows 2001-2012 (Sort 8-20).
ROW_SORT = 300
DIAMONDS = '-2'
LABEL = '102'
TEMPLATE_ID = 2001
# kind, table file, item class, price in Diamonds
KINDS = (
    ('visitingCard', 'skin.txt', 'ItemVisitingCardAuto', 120),
    ('headFrame', 'headframe.txt', 'ItemHeadFrameAuto', 60),
    ('listMark', 'board.txt', 'ItemPlayerListSkinAuto', 40),
    ('chatBubble', 'babble.txt', 'ItemChatBubbleAuto', 40),
)
EXTRA_FIRST_ID = 3201
# kind, item class, ids, price in Diamonds. Server twin: the rows of group 87 in cosmetic-shop-data.ts, and
# server/test/cosmetic-shop.test.ts proves that no served source grants them.
EXTRA = (
    ('background', 'ItemBackGroundAuto', (23, 24, 25), 80),
    ('theme', 'ItemDecorateAuto', (6, 7, 8, 9, 10, 11), 120),
)
COSMETIC_CLASSES = tuple(k[2] for k in KINDS) + tuple(e[1] for e in EXTRA)
# 0-based columns of PurchaseIBShop.txt (header row 3)
ID, NAME, GDPL, CURRENCY, COST, SORT, START, END, LIMIT_TYPE, LIMIT_TIMES, HIDE, LABEL_COL, LOCK = (
    0, 5, 8, 9, 10, 17, 18, 19, 20, 21, 24, 26, 27)
OFF = (12, 13, 14, 15)
GIFT_LUA = 'UI_GiftBoxTips.lua'
TIP_LUA = 'UI_MainThemeTip.lua'
LUA_NAMES = {GIFT_LUA, TIP_LUA}
# Background id -> the costume item 19-1-P-L of the dress shop pack (label 101) whose box holds it.
THEME_HINT_PACK = {2: (19, 1, 1, 4), 3: (19, 1, 5, 4), 4: (19, 1, 7, 4), 5: (19, 1, 8, 4), 6: (19, 1, 11, 4),
                   7: (19, 1, 13, 4), 8: (19, 1, 17, 4), 9: (19, 1, 18, 4), 10: (19, 1, 20, 4), 11: (19, 1, 21, 4),
                   12: (19, 1, 23, 4), 13: (19, 1, 25, 4), 15: (19, 1, 26, 4), 16: (19, 1, 29, 4), 18: (19, 1, 31, 4)}
# Background id -> girl whose Oath step 7 (final) rewards it (Pldge steps.txt).
THEME_HINT_OATH = {14: 7, 17: 9, 19: 10, 20: 6, 21: 12, 22: 1, 26: 15}


def parse_table(text):
    """Rows of a settinggen text table (header names in line 3) as dicts."""
    lines = text.replace('\r\n', '\n').split('\n')
    header = lines[2].split('\t')
    return [dict(zip(header, line.split('\t'))) for line in lines[3:] if line.split('\t')[0].isdigit()]


def covered(coverage):
    coverage = coverage.strip()
    return coverage == '' or '1' in re.findall(r'\d+', coverage)


def item_rows(item_list):
    """ItemList native rows -> {class: {cosmetic id: [[g, d, p, l], ...]}} for the four cosmetic classes."""
    result = {cls: {} for cls in COSMETIC_CLASSES}
    for row in item_list['list']:
        if row['ClassName'] in result and row['AutoUse'] and str(row['ExtParam1']).strip().isdigit():
            gdpl = [row['Genre'], row['Detail'], row['Particular'], row['Level']]
            result[row['ClassName']].setdefault(int(row['ExtParam1']), []).append(gdpl)
    return result


def cosmetic_rows(tables, items):
    """tables {file name: text}, items from item_rows -> shop rows in id order."""
    rows, next_id = [], FIRST_ID
    for kind, file, cls, price in KINDS:
        for r in sorted(parse_table(tables[file]), key=lambda r: int(r['ID'])):
            cid = int(r['ID'])
            if cid == 0 or (kind == 'headFrame' and cid == 1) or not covered(r['Coverage']):
                continue
            found = items[cls].get(cid, [])
            if len(found) != 1:
                continue
            rows.append({'id': next_id, 'kind': kind, 'cosmeticId': cid, 'cost': price, 'gdpl': found[0],
                         'type': int(r['Type']), 'limitTime': int(r['LimitTime'] or 0)})
            next_id += 1
    assert next_id <= EXTRA_FIRST_ID, next_id
    next_id = EXTRA_FIRST_ID
    for kind, cls, ids, price in EXTRA:
        for cid in ids:
            found = items[cls].get(cid, [])
            assert len(found) == 1, (kind, cid, found)
            rows.append({'id': next_id, 'kind': kind, 'cosmeticId': cid, 'cost': price, 'gdpl': found[0],
                         'type': 1, 'limitTime': 0})
            next_id += 1
    return rows


def patch_text(text, rows):
    """-> (new text, {id: diamond cost}). Adds the rows; every other line stays as it is."""
    newline = '\r\n' if '\r\n' in text else '\n'
    lines = text.split(newline)
    header = lines[2].split('\t')
    assert [header[i] for i in (ID, GDPL, CURRENCY, COST, SORT, START, END, LIMIT_TYPE, LIMIT_TIMES, HIDE, LABEL_COL,
                                LOCK)] == ['Id', 'GDPL', 'Currency', 'Cost', 'Sort', 'StartTime', 'EndTime', 'LimitType',
                                           'LimitTimes', 'IsHide', 'LabelIdx', 'LockTime'], header
    width = len(header)
    template, last = None, None
    existing = set()
    for i, line in enumerate(lines):
        f = line.split('\t')
        if i < 3 or not f[0].isdigit():
            continue
        existing.add(int(f[0]))
        last = i
        if int(f[0]) == TEMPLATE_ID:
            template = f + [''] * (width - len(f))
    assert template is not None and template[LABEL_COL] == LABEL and template[HIDE] == '', template
    assert template[CURRENCY] == '62', template
    prices, added = {}, []
    for index, row in enumerate(rows):
        assert row['id'] not in existing, 'row %d exists already' % row['id']
        f = copy.copy(template)
        f[ID], f[NAME] = str(row['id']), '%s %d' % (row['kind'], row['cosmeticId'])
        f[GDPL] = '[%s,1]' % ','.join(str(v) for v in row['gdpl'])
        f[CURRENCY], f[COST], f[SORT] = DIAMONDS, str(row['cost']), str(ROW_SORT)
        f[LIMIT_TYPE], f[LIMIT_TIMES] = '4', '1'
        for c in OFF + (START, END, LOCK, HIDE):
            f[c] = ''
        prices[row['id']] = row['cost']
        added.append('\t'.join(f))
    lines[last + 1:last + 1] = added
    return newline.join(lines), prices


def _tables(env):
    return {file: env.container[TABLE_DIR + file].deref().read_typetree()['m_Script']
            for _, file, _, _ in KINDS}


def settings_objects(env, raw, replacements=None):
    """Replacement for the PurchaseIBShop text asset of a loaded setting.u -> (replacements, proof).

    raw is the serialized bytes of the bundle (ItemList is a native table). When `replacements` already holds
    this asset (patch_costume_shop ran first), the costume rows are applied here again to the original text,
    which gives the same result, and the returned replacement carries both."""
    import asset_tools as w
    obj = env.container[PATH].deref()
    assert obj.type.name == 'TextAsset'
    tree = obj.read_typetree()
    text = tree['m_Script']
    if replacements and obj.path_id in replacements:
        import patch_costume_shop
        text = patch_costume_shop.patch_text(text)[0]
    rows = cosmetic_rows(_tables(env), item_rows(w.typed_tables(raw, {'ItemList'})['ItemList']['value']))
    updated = copy.deepcopy(tree)
    updated['m_Script'], prices = patch_text(text, rows)
    counts = {kind: sum(1 for r in rows if r['kind'] == kind) for kind, _, _, _ in KINDS}
    return {obj.path_id: obj.save_typetree(updated)}, {PATH: {
        'objectId': obj.path_id, 'rows': counts, 'diamondPrices': prices}}


def build(source):
    """Patch a released setting.u (encrypted bundle bytes) -> (encrypted bytes, proof). Only this text asset changes."""
    import asset_tools as w
    meta, raw, encrypted, plain = w.unity.decode(source)
    assert encrypted
    env = w.unity.UnityPy.load(plain)
    replacements, proof = settings_objects(env, raw)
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


GIFT_OLD = '    local tbBoxInfo   = ItemBox:GetBoxCfg(tonumber(pItem.ExtParam1))\n'
GIFT_NEW = (
    '    local tbBoxInfo   = nil\n'
    '    if ' + ' or '.join("pItem.ClassName == '%s'" % cls for cls in COSMETIC_CLASSES) + ' then\n'
    '        self.DataList:Add({G = self.tbItem.tbGDPL[1], D = self.tbItem.tbGDPL[2], '
    'P = self.tbItem.tbGDPL[3], L = self.tbItem.tbGDPL[4], N = 1})\n'
    '    else\n'
    '        tbBoxInfo = ItemBox:GetBoxCfg(tonumber(pItem.ExtParam1))\n'
    '    end\n')


TIP_OPEN = 'UI.Open("UI_ThemeUnlockTip", {6, %d, self.%s, 3})'
TIP_SHOW = 'Game.MessageBox.Simple(self:LockHint("%s", self.%s))'


def hint_table():
    """The Lua table of the unlock conditions: kind -> id -> {source, ...}."""
    lines = ['local ThemeLockHints = {', '\tSkin = {']
    for bg in sorted(THEME_HINT_PACK):
        lines.append('\t\t[%d] = {"pack", %s},' % (bg, ', '.join(map(str, THEME_HINT_PACK[bg]))))
    for bg in sorted(THEME_HINT_OATH):
        lines.append('\t\t[%d] = {"oath", %d},' % (bg, THEME_HINT_OATH[bg]))
    prices = {(kind, cid): price for kind, _, ids, price in EXTRA for cid in ids}
    for kind, name in (('background', 'Skin'), ('theme', 'Theme')):
        if kind == 'theme':
            lines += ['\t},', '\tTheme = {']
        for (k, cid), price in sorted(prices.items()):
            if k == kind:
                lines.append('\t\t[%d] = {"shop", %d},' % (cid, price))
    lines += ['\t},', '}']
    return '\n'.join(lines)


HINT_FUNCTION = '''

-- The condition that unlocks a locked theme (kind "Theme") or background (kind "Skin"), in one line.
function tbClass:LockHint(kind, id)
	local hint = ThemeLockHints[kind] and ThemeLockHints[kind][id]
	if hint and hint[1] == "pack" then
		local info = GetItemBaseInfo(hint[2], hint[3], hint[4], hint[5])
		return string.format("Buy the outfit \\"%s\\" in the Dress Up shop", info and info.Name or "?")
	elseif hint and hint[1] == "oath" then
		return string.format("Finish the final Oath stage of %s", UIText("itemsort.girl" .. hint[2]) or "?")
	elseif hint and hint[1] == "shop" then
		return string.format("Buy it in the Dress Up shop (last tab) for %d Earth Coin", hint[2])
	end
	return "Not available"
end
'''


def theme_tip_script(data):
    """UI_MainThemeTip.lua: a locked entry shows its unlock condition instead of the unlock item window."""
    text = data.decode('utf8').replace('\r\n', '\n')
    for detail, kind, field in ((24, 'Theme', 'SelectedID'), (25, 'Skin', 'SelectedSkinID')):
        assert text.count(TIP_OPEN % (detail, field)) == 1, detail
        text = text.replace(TIP_OPEN % (detail, field), TIP_SHOW % (kind, field))
    assert 'UI_ThemeUnlockTip' not in text and 'ThemeLockHints' not in text
    marker = "local tbClass = UI.Register('UI_MainThemeTip');\n"
    assert text.count(marker) == 1
    text = text.replace(marker, marker + '\n' + hint_table() + '\n')
    return (text.rstrip('\n') + '\n' + HINT_FUNCTION).encode('utf8')


def lua_script(name, data):
    """UI_GiftBoxTips.lua: a cosmetic row lists the item itself, not the box that its ExtParam1 would name.
    UI_MainThemeTip.lua: see theme_tip_script."""
    assert name in LUA_NAMES, name
    if name == TIP_LUA:
        return theme_tip_script(data)
    text = data.decode('utf8').replace('\r\n', '\n')
    assert text.count(GIFT_OLD) == 1, GIFT_OLD
    return text.replace(GIFT_OLD, GIFT_NEW).encode('utf8')
