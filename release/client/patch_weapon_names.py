"""Give the 16 PvP weapons their own names and the 6 copies of the starter weapons a real icon.

The Weapon table (FileWeaponItemBaseInfo, setting.u) names a weapon by DescriptionIndex: the client shows
the text item.<DescriptionIndex> and item.<DescriptionIndex>.desc. All 16 PvP rows (Particular 500-503)
share DescriptionIndex pvpwuqi, so the bag shows "PvP Weapon" 16 times. Each PvP row has the model
(SocketModel1) and the icon of one normal weapon, but its own PvP skills (ids 25000-25106) and stats.
Each row gets its own key here, named after the weapon it looks like: "Long Island Iced Tea PvP".
Two pairs look like the same weapon (Winter Diffuser 2-3-500 and 2-3-502, Pale Dragonbreath 2-4-500 and
2-4-502): the second of each pair is "PvP II". The longest name has 24 characters, as the longest
official weapon name ("Gold and Silver Phaethon"), so it fits the same name labels.

The level-2 copies of the five starter weapons (2-x-2-2) and the PvP Combat Rifle (2-2-502-2) show
icon_temp_*: a grey outline with a "+". They get the icon of their level-1 row (same model), the icon the
game shows for that weapon everywhere else.

Only DescriptionIndex and IconId change, only for the rows listed, and only when the row holds the known
old value. The text table only gets new keys (item.pvpwuqi_<D>_<P> and its .desc); item.pvpwuqi stays.
Run build_language on the lang.u and build on the setting.u of the same package: the new names exist
only when both are applied.
"""
import copy
import struct

OLD_KEY = 'pvpwuqi'
GDPL = ('Genre', 'Detail', 'Particular', 'Level')

# PvP row -> (English name, the normal weapon it looks like: its row and its DescriptionIndex, its English)
PVP = {
    (2, 1, 500, 1): ('Gravity Trigger PvP', (2, 1, 18, 1), 'xuanyunshouqiang', 'Gravity Trigger'),
    (2, 1, 501, 1): ('Atomic Pistol PvP', (2, 1, 8, 1), 'shenpanzhiqiang', 'Atomic Pistol'),
    (2, 1, 502, 1): ('Twilight Ranger PvP', (2, 1, 17, 1), 'cuiruoshouqiang', 'Twilight Ranger'),
    (2, 2, 500, 1): ('Ruthless Eye PvP', (2, 2, 19, 1), 'bingdongbuqiang', 'Ruthless Eye'),
    (2, 2, 501, 1): ('Raging Punisher PvP', (2, 2, 17, 1), 'mabibuqiang', 'Raging Punisher'),
    (2, 2, 502, 2): ('Combat Rifle PvP', (2, 2, 2, 2), 'zhandoubuqiang', 'Combat Rifle'),
    (2, 2, 503, 1): ('Luciferin PvP', (2, 2, 4, 1), '4xingbuqiang2', 'Luciferin'),
    (2, 3, 500, 1): ('Winter Diffuser PvP', (2, 3, 9, 1), 'kuosanxingdongshen', 'Winter Diffuser'),
    (2, 3, 501, 1): ('Firefighter PvP', (2, 3, 15, 1), 'chihuansandan', 'Firefighter'),
    (2, 3, 502, 1): ('Winter Diffuser PvP II', (2, 3, 9, 1), 'kuosanxingdongshen', 'Winter Diffuser'),
    (2, 4, 500, 1): ('Pale Dragonbreath PvP', (2, 4, 4, 1), 'chuntianzhifeng', 'Pale Dragonbreath'),
    (2, 4, 501, 1): ('Nether Curse PvP', (2, 4, 17, 1), 'bingdongjuji', 'Nether Curse'),
    (2, 4, 502, 1): ('Pale Dragonbreath PvP II', (2, 4, 4, 1), 'chuntianzhifeng', 'Pale Dragonbreath'),
    (2, 5, 500, 1): ('Long Island Iced Tea PvP', (2, 5, 16, 1), 'heidongliudan', 'Long Island Iced Tea'),
    (2, 5, 501, 1): ('EM Cannon PvP', (2, 5, 7, 1), 'cibaohuiguangpao', 'EM Cannon'),
    (2, 5, 502, 1): ('Directional Cannon PvP', (2, 5, 10, 1), 'dakoujingfangshe', 'Directional Cannon'),
}

# row with a placeholder icon -> (its placeholder, the level-1 row of the same weapon, that row's icon)
ICONS = {
    (2, 1, 2, 2): ('Item/icon_temp_pistol.png', (2, 1, 2, 1), 'Item/wp_sq_005.png'),
    (2, 2, 2, 2): ('Item/icon_temp_rifle.png', (2, 2, 2, 1), 'Item/wp_bq_001.png'),
    (2, 3, 2, 2): ('Item/icon_temp_shotgun.png', (2, 3, 2, 1), 'Item/wp_sdq_001.png'),
    (2, 4, 2, 2): ('Item/icon_temp_sniper.png', (2, 4, 2, 1), 'Item/wp_jjq_001.png'),
    (2, 5, 2, 2): ('Item/icon_temp_grenade.png', (2, 5, 2, 1), 'Item/wp_tsl_001.png'),
    (2, 2, 502, 2): ('Item/icon_temp_rifle.png', (2, 2, 2, 1), 'Item/wp_bq_001.png'),
}


def key_of(gdpl):
    """New DescriptionIndex of a PvP row: pvpwuqi_<Detail>_<Particular>."""
    return '%s_%d_%d' % (OLD_KEY, gdpl[1], gdpl[2])


def description(gdpl):
    name, _, _, base = PVP[gdpl]
    which = 'A second PvP version' if name.endswith(' II') else 'The PvP version'
    return '%s of %s. It looks the same, but it has its own PvP skills and stats.' % (which, base)


def texts():
    """{text key: English} of the new keys."""
    result = {}
    for gdpl, (name, _, _, _) in PVP.items():
        result['item.' + key_of(gdpl)] = name
        result['item.' + key_of(gdpl) + '.desc'] = description(gdpl)
    return result


# ---------------------------------------------------------------- setting.u

def fix_rows(rows):
    """Weapon table rows -> (new rows, changes). Raises when a listed row holds an unknown value."""
    rows = copy.deepcopy(rows)
    by_gdpl = {}
    for row in rows:
        gdpl = tuple(row[k] for k in GDPL)
        assert gdpl not in by_gdpl, 'two Weapon rows for %s' % (gdpl,)
        by_gdpl[gdpl] = row
    missing = sorted((set(PVP) | set(ICONS) | {b for _, b, _, _ in PVP.values()} | {b for _, b, _ in ICONS.values()})
                     - set(by_gdpl))
    assert not missing, 'Weapon rows missing: %s' % missing
    changes = []
    for gdpl, (_, base, base_key, _) in PVP.items():
        row, model = by_gdpl[gdpl], by_gdpl[base]
        assert model['DescriptionIndex'] == base_key, (base, model['DescriptionIndex'])
        assert row['SocketModel1'] == model['SocketModel1'], ('not the model of', gdpl, base)
        new = key_of(gdpl)
        if row['DescriptionIndex'] == new:
            continue
        if row['DescriptionIndex'] != OLD_KEY:
            raise ValueError('Weapon %s: DescriptionIndex is %r, not %r' % (gdpl, row['DescriptionIndex'], OLD_KEY))
        row['DescriptionIndex'] = new
        changes.append({'gdpl': list(gdpl), 'field': 'DescriptionIndex', 'old': OLD_KEY, 'new': new})
    for gdpl, (temp, level1, icon) in ICONS.items():
        row, model = by_gdpl[gdpl], by_gdpl[level1]
        assert model['IconId'] == icon, (level1, model['IconId'])
        assert row['SocketModel1'] == model['SocketModel1'], ('not the model of', gdpl, level1)
        if row['IconId'] == icon:
            continue
        if row['IconId'] != temp:
            raise ValueError('Weapon %s: IconId is %r, not %r' % (gdpl, row['IconId'], temp))
        row['IconId'] = icon
        changes.append({'gdpl': list(gdpl), 'field': 'IconId', 'old': temp, 'new': icon})
    return rows, changes


def weapon_replacement(raw):
    """-> ({Weapon object id: new bytes}, new table value, changes). asset_tools.configure(apk) must have run."""
    import asset_tools as w
    table = w.typed_tables(raw, {'Weapon'})['Weapon']
    value = copy.deepcopy(table['value'])
    value['list'], changes = fix_rows(value['list'])
    if not changes:
        return {}, value, changes
    return {table['object']['path_id']: w.replace_native(raw, table, value)}, value, changes


def settings_objects(env, raw):
    """Replacement for the Weapon table of a loaded setting.u -> (replacements, proof)."""
    replacements, _, changes = weapon_replacement(raw)
    return replacements, {'changes': changes}


def build(source):
    """Patch a released setting.u (encrypted bundle bytes) -> (encrypted bytes, proof). Only Weapon changes.
    asset_tools.configure(apk) must have run (IL2CPP type data of FileWeaponItemBaseInfo)."""
    import asset_tools as w
    meta, raw, encrypted, plain = w.unity.decode(source)
    assert encrypted
    replacements, value, changes = weapon_replacement(raw)
    if not replacements:
        return source, {'changes': [], 'onlyChangedObjectIds': []}
    changed = w.unity.pipeline.repack_objects(raw, replacements)
    assert len(meta['nodes']) == 1
    _, _, flags, cab = meta['nodes'][0]
    packed = w.unity.pack({**meta, 'nodes': [(0, len(changed), flags, cab)]}, changed)
    encoded = w.unity.lang.transform(packed)
    _, checked, flag, checked_plain = w.unity.decode(encoded)
    assert flag and checked_plain == packed
    assert w.typed_tables(checked, {'Weapon'})['Weapon']['value'] == value
    before_inv = w.native.serialized_inventory(raw)
    after_inv = w.native.serialized_inventory(checked)
    before = {o['path_id']: raw[o['start']:o['end']] for o in before_inv['objects']}
    after = {o['path_id']: checked[o['start']:o['end']] for o in after_inv['objects']}
    assert before.keys() == after.keys() and {p for p in before if before[p] != after[p]} == set(replacements)
    return encoded, {'changes': changes, 'onlyChangedObjectIds': list(replacements)}


# ---------------------------------------------------------------- lang.u

def build_language(source):
    """lang.u (after the other text recipes) -> (lang.u, proof): appends the new name keys.
    The English of each look-alike weapon must be the one the names use."""
    import asset_tools as w
    meta, raw, encrypted, _ = w.decode(source)
    assert not encrypted
    table = w.typed_tables(raw, {'zh_CN'})['zh_CN']
    before = table['value']
    shown = dict(zip(before['keys'], before['values']))
    for gdpl, (name, _, base_key, base) in PVP.items():
        assert shown.get('item.' + base_key) == base, (gdpl, base_key, shown.get('item.' + base_key))
        assert name.startswith(base + ' PvP'), name
    new = texts()
    add = {}
    for key, text in new.items():
        if key not in shown:
            add[key] = text
        elif shown[key] != text:
            raise ValueError('Text key %s exists with %r' % (key, shown[key]))
    if not add:
        return source, {'addedKeys': [], 'keysBefore': len(before['keys']), 'keysAfter': len(before['keys'])}
    value = copy.deepcopy(before)
    for key, text in add.items():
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
    assert len(meta['nodes']) == 1
    _, _, flags, cab = meta['nodes'][0]
    result = w.pack({**meta, 'nodes': [(0, len(output), flags, cab)]}, output)
    _, checked, check_encrypted, _ = w.decode(result)
    assert not check_encrypted
    after = w.typed_tables(checked, {'zh_CN'})['zh_CN']['value']
    assert after == value
    _, after_objects = w.serialized_objects(checked)
    by_id = {o['path_id']: o for o in after_objects}
    assert set(by_id) == {o['path_id'] for o in objects}
    for old in objects:
        if old['path_id'] != target:
            o = by_id[old['path_id']]
            assert raw[old['start']:old['start'] + old['size']] == checked[o['start']:o['start'] + o['size']]
    return result, {'addedKeys': list(add), 'keysBefore': len(before['keys']), 'keysAfter': len(after['keys']),
                    'otherLanguageObjectsByteExact': True}
