"""Immutable rotation selection boxes using native inventory and reward screens."""
from pathlib import Path
import copy
import hashlib
import json
import struct

import asset_tools as w

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / 'server/resources/gacha/rotation-selectors.json'
LUA_NAMES = {'ItemBox.lua', 'GachaCommon.lua', 'UI_Gacha.lua', 'UI_WeaponSystemNEW.lua'}
GDPL_FIELDS = ('Genre', 'Detail', 'Particular', 'Level')


def load_catalog():
    data = json.loads(CATALOG.read_text(encoding='utf8'))
    assert data['schemaVersion'] == 1
    assert sum(row['version'] == 1 for row in data['definitions']) == 52
    seen_items, seen_boxes, seen_weeks = set(), set(), set()
    for row in data['definitions']:
        assert row['version'] >= 1 and row['kind'] in ('character', 'weapon')
        assert 0 <= row['cohort'] < 26 and row['choices']
        item, box = tuple(row['itemGdpl']), row['boxId']
        week = (row['version'], row['kind'], row['cohort'])
        assert item not in seen_items and box not in seen_boxes and week not in seen_weeks
        seen_items.add(item); seen_boxes.add(box); seen_weeks.add(week)
        detail, base = (10, 810000) if row['kind'] == 'character' else (5, 820000)
        # Version v of a week's box: item 61001 + 1000 * (v - 1) + week, box base + 1000 * (v - 1) + week
        # (the stock client already has box 820122).
        assert item == (8, detail, 61001 + 1000 * (row['version'] - 1) + row['cohort'], 4)
        assert box == base + 1000 * (row['version'] - 1) + row['cohort']
        assert len({tuple(choice) for choice in row['choices']}) == len(row['choices'])
        assert all(len(choice) == 5 and choice[4] == 1 for choice in row['choices'])
    return data['definitions']


def description_key(row):
    return 'rotation_selector_%s_v%d_%02d' % (row['kind'], row['version'], row['cohort'] + 1)


def box_lines(row):
    # Selection ordinals must stay byte-for-byte in server catalog order.
    return ['\t'.join([str(row['boxId']), '[' + '-'.join(str(v) for v in choice) + ']', '0', 'Select', '1', ''])
            for choice in row['choices']]


def settings_objects(env, raw, only_missing=False):
    """Add the selection boxes to ItemList and ItemBoxInfo. only_missing: a setting.u that already holds some
    of them (a released client): those must be exactly as the catalog says, and only the others are added."""
    definitions = load_catalog()
    table = w.typed_tables(raw, {'ItemList'})['ItemList']
    value = copy.deepcopy(table['value'])
    old_rows = copy.deepcopy(value['list'])
    existing = {tuple(row[k] for k in GDPL_FIELDS): row for row in old_rows}
    box_path = 'assets/_game/settinggen/item/itemboxinfo.txt'
    obj = env.container[box_path].deref()
    tree = obj.read_typetree()
    original = tree['m_Script']
    lines = original.splitlines()
    assert lines[2].split('\t') == ['boxId', 'GDPLN', 'broadcast', 'obtainType', 'Weight', '']
    old_boxes = {}
    for line in lines[3:]:
        if line.strip():
            old_boxes.setdefault(int(line.split('\t')[0]), []).append(line)
    added_lines, present = [], []
    for row in definitions:
        identity = tuple(row['itemGdpl'])
        if only_missing and identity in existing:
            # Already shipped: the same box id and the same choices in the same order.
            assert existing[identity]['ExtParam1'] == str(row['boxId']), identity
            assert old_boxes.get(row['boxId']) == box_lines(row), row['boxId']
            present.append(row)
            continue
        assert identity not in existing and row['boxId'] not in old_boxes
        new = copy.deepcopy(existing[tuple(row['donorGdpl'])])
        assert new['ClassName'] == 'ItemBoxAuto' and new['ShowType'] == 5
        new.update(zip(GDPL_FIELDS, identity))
        new.update(DescriptionIndex=description_key(row), ExtParam1=str(row['boxId']),
                   AutoUse=False, LimitTime=0, ExpiredDelete=False, DisableDropWay=True)
        value['list'].append(new)
        added_lines += box_lines(row)
    added = len(definitions) - len(present)
    if not added:
        return {}, {'catalogSha256': hashlib.sha256(CATALOG.read_bytes()).hexdigest(),
                    'alreadyPresentBoxes': len(present), 'newNativeItems': 0, 'onlyChangedObjectIds': []}
    newline = '\r\n' if '\r\n' in original else '\n'
    tree['m_Script'] = original + ('' if original.endswith(('\r', '\n')) else newline)
    tree['m_Script'] += newline.join(added_lines) + newline
    assert tree['m_Script'].startswith(original)
    replacements = {
        table['object']['path_id']: w.replace_native(raw, table, value),
        obj.path_id: obj.save_typetree(tree),
    }
    assert value['list'][:len(old_rows)] == old_rows
    return replacements, {
        'catalogSha256': hashlib.sha256(CATALOG.read_bytes()).hexdigest(),
        'nativeItemCountBefore': len(old_rows), 'alreadyPresentBoxes': len(present),
        'newNativeItems': added, 'newImmutableBoxes': added, 'newChoiceRows': len(added_lines),
        'allOriginalItemRowsPreserved': True, 'originalBoxTextPreservedAsPrefix': True,
        'itemAndBoxIdentityCollisions': 0, 'serverChoiceOrderPreserved': True,
        'originalIconsReused': True, 'boxesNeverExpire': True,
        'onlyChangedObjectIds': list(replacements),
    }


def language_entries():
    result = {}
    for row in load_catalog():
        key = 'item.' + description_key(row)
        result[key] = row['name']
        kind = 'character' if row['kind'] == 'character' else 'weapon'
        result[key + '.desc'] = (
            'Choose 1 Legendary %s from the rotation lineup for which this box was earned. '
            'Its choices stay the same after the banner rotates. '
            'Duplicates may be selected for upgrades.' % kind)
    return result


def build_language(source, only_missing=False):
    meta, raw, encrypted, plain = w.decode(source)
    assert not encrypted
    table = w.typed_tables(raw, {'zh_CN'})['zh_CN']
    before = table['value']
    assert len(before['keys']) == len(before['values'])
    additions = language_entries()
    if only_missing:
        shown = dict(zip(before['keys'], before['values']))
        present = [key for key in additions if key in shown]
        assert all(shown[key] == additions[key] for key in present), 'a shipped selector text differs'
        additions = {key: text for key, text in additions.items() if key not in shown}
        if not additions:
            return source, {'newEnglishNamesAndDescriptions': 0, 'alreadyPresent': len(present)}
    assert not set(before['keys']) & set(additions)
    value = copy.deepcopy(before)
    value['keys'] += list(additions)
    value['values'] += list(additions.values())
    # Compact the replaced locale object rather than retaining a second orphaned
    # copy of the entire language dictionary in the shipped bundle.
    data_offset, objects = w.serialized_objects(raw)
    replaced = table['object']['path_id']
    payload = w.replace_native(raw, table, value)
    changed = bytearray(raw[:data_offset])
    for obj in sorted(objects, key=lambda obj: obj['start']):
        body = payload if obj['path_id'] == replaced else raw[obj['start']:obj['start'] + obj['size']]
        changed += bytes(-len(changed) % 8)
        at = len(changed)
        changed += body
        struct.pack_into('<II', changed, obj['record'] + 8, at - data_offset, len(body))
    struct.pack_into('>I', changed, 4, len(changed))
    changed = bytes(changed)
    assert len(meta['nodes']) == 1
    _, _, flags, cab = meta['nodes'][0]
    result = w.pack({**meta, 'nodes': [(0, len(changed), flags, cab)]}, changed)
    _, checked, check_encrypted, _ = w.decode(result)
    assert not check_encrypted
    after = w.typed_tables(checked, {'zh_CN'})['zh_CN']['value']
    assert after == value
    n = len(before['keys'])
    assert after['keys'][:n] == before['keys'] and after['values'][:n] == before['values']
    _, checked_objects = w.serialized_objects(checked)
    by_id = {obj['path_id']: obj for obj in checked_objects}
    assert set(by_id) == {obj['path_id'] for obj in objects}
    for obj in objects:
        if obj['path_id'] == replaced:
            continue
        new = by_id[obj['path_id']]
        assert raw[obj['start']:obj['start'] + obj['size']] == checked[new['start']:new['start'] + new['size']]
    return result, {'newEnglishNamesAndDescriptions': len(additions),
                    'oldTranslationCount': n, 'allOldTranslationsExact': True,
                    'localeIdentityUnchanged': 'zh_CN',
                    'nativeDictionaryRoundtripExact': True,
                    'otherLanguageObjectsByteExact': True,
                    'orphanedOldDictionaryNotRetained': True}


def build(source):
    """A released setting.u (encrypted bundle bytes) that already holds some boxes -> (encrypted bytes, proof):
    adds the boxes it lacks. Only ItemList and ItemBoxInfo change."""
    meta, raw, encrypted, plain = w.unity.decode(source)
    assert encrypted
    env = w.unity.UnityPy.load(plain)
    replacements, proof = settings_objects(env, raw, only_missing=True)
    if not replacements:
        return source, proof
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
    return encoded, proof


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:150]
    return text.replace(old, new)


def lua_script(name, source):
    text = source.decode('utf8').replace('\r\n', '\n')
    if name == 'ItemBox.lua':
        anchor = 'function ItemBox:OnOpenBoxMO(tbParam)\n'
        text = replace_one(text, anchor, anchor + '''    -- A failed selector transaction is an error object, not a reward array.
    if type(tbParam) == "table" and tbParam.nError and tbParam.nError ~= 0 then
        UI.Close("UI_OpenBox")
        Game.Blocking.Hide()
        Game.MessageBox.Simple("This selection could not be opened. Your box was kept; please try again.")
        return
    end
''')
    elif name == 'GachaCommon.lua':
        text = replace_one(text, '    pool.rotationRevision = manifest.revision',
                           '    pool.rotationRevision = manifest.revision\n    pool.offlineSelector = data.selector\n    pool.offlineRotationDays = manifest.intervalDays')
        text = replace_one(text, '    pool.JudgeType, pool.freeType, pool.freeCount = 0, 0, 0', '''    local selector = pool.offlineSelector
    if type(selector) == "table" and type(selector.every) == "number"
        and selector.every > 0 and selector.every <= 100000
        and selector.every == math.floor(selector.every) then
        pool.sInfoDesc = pool.sInfoDesc .. string.format("\\nA Legendary selection box is earned every %d rotation draws. Open earned selectors in Warehouse. Saved boxes keep the lineup for which they were earned.", selector.every)
    end
    pool.JudgeType, pool.freeType, pool.freeCount = 0, 0, 0''')
        text += '''
-- Progress is authoritative task state; merely opening a banner never grants a box.
function GachaCommon:OfflineSelectorProgress(pool)
    local selector = pool and pool.offlineSelector
    if type(selector) ~= "table" or type(selector.every) ~= "number"
        or selector.every <= 0 or selector.every > 100000
        or selector.every ~= math.floor(selector.every)
        or (selector.progressTask ~= 11000 and selector.progressTask ~= 11001) then return end
    local total = tonumber(me:GetTaskValue(15, selector.progressTask)) or 0
    if total < 0 or total == math.huge or total ~= total then total = 0 end
    total = math.floor(total)
    return total % selector.every, selector.every, math.floor(total / selector.every)
end

function GachaCommon:OfflineSelectorDescription(pool)
    local progress, every, earned = self:OfflineSelectorProgress(pool)
    if progress then return string.format("Selector %d/%d; earned %d", progress, every, earned) end
    return pool.sDesc
end

function GachaCommon:OfflineSelectorTime(pool)
    local progress, every = self:OfflineSelectorProgress(pool)
    if progress then
        return string.format("%d-day lineup | Selector %d/%d", pool.offlineRotationDays or 7, progress, every)
    end
    return pool.sTimeDesc
end
'''
    elif name == 'UI_Gacha.lua':
        text = replace_one(text, '\ttxtDesc.text = self.tbCurrent.sDesc;',
                           '\ttxtDesc.text = GachaCommon:OfflineSelectorDescription(self.tbCurrent);')
        text = replace_one(text, '\t\t\tself.rewardTipsText.text = self.tbCurrent.sDesc',
                           '\t\t\tself.rewardTipsText.text = GachaCommon:OfflineSelectorDescription(self.tbCurrent)')
    elif name == 'UI_WeaponSystemNEW.lua':
        text = replace_one(text, '\t\tself.timeDesc.text = self.tbConfig.sTimeDesc',
                           '\t\tself.timeDesc.text = GachaCommon:OfflineSelectorTime(self.tbConfig)')
        text = replace_one(text,
            '\tself.tbRightPanel.ADDesc.text = self.tbConfig.rotationRevision and self.tbConfig.sDesc\n\t\tor Game.Localization.Get(self.tbConfig.sDesc);',
            '\tself.tbRightPanel.ADDesc.text = self.tbConfig.rotationRevision and GachaCommon:OfflineSelectorDescription(self.tbConfig)\n\t\tor Game.Localization.Get(self.tbConfig.sDesc);')
    return text.encode('utf8')
