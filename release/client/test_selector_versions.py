"""Checks that patch_selectors adds only the boxes a released client lacks (a later version of one week's box),
on the setting.u and lang.u of a real APK, and that the boxes it already holds stay byte-exact."""
from pathlib import Path
import argparse
import json
import zipfile

import asset_tools as w
import patch_selectors as p

BOX_TEXT = 'assets/_game/settinggen/item/itemboxinfo.txt'
GDPL = ('Genre', 'Detail', 'Particular', 'Level')


def tables(encoded):
    _, raw, _, plain = w.unity.decode(encoded)
    items = w.typed_tables(raw, {'ItemList'})['ItemList']['value']['list']
    env = w.unity.UnityPy.load(plain)
    text = env.container[BOX_TEXT].deref().read_typetree()['m_Script']
    return items, text


def run_bundle(encoded):
    """Build on a released setting.u (after the other settings recipes) and check it -> (encoded, proof)."""
    catalog = p.load_catalog()
    items, text = tables(encoded)
    have = {tuple(row[k] for k in GDPL) for row in items}
    missing = [row for row in catalog if tuple(row['itemGdpl']) not in have]
    output, proof = p.build(encoded)
    after_items, after_text = tables(output)
    # Every old row stays; one new row per missing box, a copy of its donor with the box's own name and id.
    assert after_items[:len(items)] == items
    added = after_items[len(items):]
    assert [tuple(row[k] for k in GDPL) for row in added] == [tuple(row['itemGdpl']) for row in missing]
    donors = {tuple(row[k] for k in GDPL): row for row in items}
    for row, box in zip(added, missing):
        donor = dict(donors[tuple(box['donorGdpl'])])
        donor.update(zip(GDPL, box['itemGdpl']), DescriptionIndex=p.description_key(box),
                     ExtParam1=str(box['boxId']), AutoUse=False, LimitTime=0, ExpiredDelete=False,
                     DisableDropWay=True)
        assert row == donor, box['boxId']
    # The box text keeps every old line and gains the choices of the new boxes, in server order.
    assert after_text.startswith(text)
    new_lines = [line for line in after_text[len(text):].splitlines() if line]
    assert new_lines == [line for box in missing for line in p.box_lines(box)]
    assert proof['newNativeItems'] == len(missing)
    again, proof2 = p.build(output)
    assert again == output and proof2['newNativeItems'] == 0  # a second run changes nothing
    return output, {**proof, 'addedBoxes': [box['boxId'] for box in missing], 'secondRunByteEqual': True}


def run_language(encoded):
    """Build on a released lang.u (after the other text recipes) and check it -> (encoded, proof)."""
    _, raw, _, _ = w.decode(encoded)
    before = w.typed_tables(raw, {'zh_CN'})['zh_CN']['value']
    entries = p.language_entries()
    missing = {key: text for key, text in entries.items() if key not in before['keys']}
    output, proof = p.build_language(encoded, only_missing=True)
    _, raw, _, _ = w.decode(output)
    after = w.typed_tables(raw, {'zh_CN'})['zh_CN']['value']
    n = len(before['keys'])
    assert after['keys'][:n] == before['keys'] and after['values'][:n] == before['values']
    assert dict(zip(after['keys'][n:], after['values'][n:])) == missing
    shown = dict(zip(after['keys'], after['values']))
    assert all(shown[key] == text for key, text in entries.items())
    again, proof2 = p.build_language(output, only_missing=True)
    assert again == output and proof2['newEnglishNamesAndDescriptions'] == 0
    return output, {**proof, 'addedKeys': sorted(missing), 'secondRunByteEqual': True}


def run(apk, setting=None, lang=None):
    w.configure(Path(apk))
    with zipfile.ZipFile(apk) as z:
        setting_bytes = Path(setting).read_bytes() if setting else z.read('assets/setting.u')
        lang_bytes = Path(lang).read_bytes() if lang else z.read('assets/lang.u')
    _, settings_proof = run_bundle(setting_bytes)
    _, language_proof = run_language(lang_bytes)
    return {'settings': settings_proof, 'language': language_proof}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apk', type=Path, required=True, help='APK for the type metadata; its setting.u and lang.u are the tables')
    parser.add_argument('--setting', type=Path, help='a setting.u to use in place of the one in the APK')
    parser.add_argument('--lang', type=Path, help='a lang.u to use in place of the one in the APK')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    result = run(args.apk, args.setting, args.lang)
    text = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(text, encoding='utf8')
    print(text)
