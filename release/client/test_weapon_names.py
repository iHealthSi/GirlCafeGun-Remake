"""Checks for the weapon names and icons (patch_weapon_names.py): the rules, and both tables of a real APK."""
from pathlib import Path
import argparse
import copy
import json
import zipfile

import patch_weapon_names as p

# The longest official weapon name, "Gold and Silver Phaethon": a longer name may not fit the name labels.
MAX_NAME = 24


def check_rules():
    names = [name for name, _, _, _ in p.PVP.values()]
    assert len(p.PVP) == 16 and len(set(names)) == 16, names
    assert len({p.key_of(g) for g in p.PVP}) == 16
    for gdpl, (name, base, base_key, base_name) in p.PVP.items():
        assert gdpl[0] == 2 and gdpl[2] in (500, 501, 502, 503), gdpl
        assert len(name) <= MAX_NAME and all(32 <= ord(c) < 127 for c in name), name
        assert name in (base_name + ' PvP', base_name + ' PvP II'), name
        assert base[:2] == gdpl[:2], (gdpl, base)  # a PvP pistol looks like a pistol
        text = p.description(gdpl)
        assert base_name in text and all(32 <= ord(c) < 127 for c in text), text
    # "PvP II" only where two PvP rows look like the same weapon
    for gdpl, (name, base, _, _) in p.PVP.items():
        twins = sorted(g for g, (_, b, _, _) in p.PVP.items() if b == base)
        assert name.endswith(' II') == (len(twins) == 2 and gdpl == twins[1]), (gdpl, twins)
    assert set(p.texts()) == {'item.' + p.key_of(g) + s for g in p.PVP for s in ('', '.desc')}
    for gdpl, (temp, level1, icon) in p.ICONS.items():
        assert 'icon_temp_' in temp and 'icon_temp_' not in icon, gdpl
        assert level1[:2] == gdpl[:2] and level1[3] == 1, (gdpl, level1)


def check_rows(before, after, changes):
    """after = fix_rows(before): only the listed fields of the listed rows differ."""
    gd = lambda r: tuple(r[k] for k in p.GDPL)
    assert [gd(r) for r in before] == [gd(r) for r in after]
    for old, new in zip(before, after):
        fields = {k for k in old if old[k] != new[k]}
        allowed = ({'DescriptionIndex'} if gd(old) in p.PVP else set()) | ({'IconId'} if gd(old) in p.ICONS else set())
        assert fields <= allowed, (gd(old), fields)
    assert not [gd(r) for r in after if r['DescriptionIndex'] == p.OLD_KEY]
    assert not [gd(r) for r in after if 'icon_temp_' in r['IconId']]
    assert {gd(r): r['DescriptionIndex'] for r in after if gd(r) in p.PVP} == {g: p.key_of(g) for g in p.PVP}
    real_icons = {r['IconId'] for r in before if 'icon_temp_' not in r['IconId']}
    assert {r['IconId'] for r in after} <= real_icons | {r['IconId'] for r in before}
    assert {gd(r): r['IconId'] for r in after if gd(r) in p.ICONS} == {g: v[2] for g, v in p.ICONS.items()}
    assert all(c['new'] != c['old'] for c in changes)


def run_bundle(encoded):
    """Build on a setting.u (after the other settings recipes) and check it -> (encoded, proof)."""
    import asset_tools as w
    _, raw, _, _ = w.unity.decode(encoded)
    before = w.typed_tables(raw, {'Weapon'})['Weapon']['value']['list']
    output, proof = p.build(encoded)
    _, raw, _, _ = w.unity.decode(output)
    after = w.typed_tables(raw, {'Weapon'})['Weapon']['value']['list']
    check_rows(before, after, proof['changes'])
    again, proof2 = p.build(output)
    assert again == output and proof2['changes'] == []  # a second run changes nothing
    return output, {**proof, 'secondRunByteEqual': True}


def run_language(encoded):
    """Build on a lang.u (after the other text recipes) and check it -> (encoded, proof)."""
    import asset_tools as w
    _, raw, _, _ = w.decode(encoded)
    before = w.typed_tables(raw, {'zh_CN'})['zh_CN']['value']
    output, proof = p.build_language(encoded)
    _, raw, _, _ = w.decode(output)
    after = w.typed_tables(raw, {'zh_CN'})['zh_CN']['value']
    n = len(before['keys'])
    assert after['keys'][:n] == before['keys'] and after['values'][:n] == before['values']
    added = dict(zip(after['keys'][n:], after['values'][n:]))
    assert added == {k: v for k, v in p.texts().items() if k not in before['keys']}
    shown = dict(zip(after['keys'], after['values']))
    assert all(shown[k] == v for k, v in p.texts().items())
    again, proof2 = p.build_language(output)
    assert again == output and proof2['addedKeys'] == []
    return output, {**proof, 'secondRunByteEqual': True}


def run(apk=None, setting=None, lang=None):
    check_rules()
    # fix_rows on a made-up table: a listed row with an unknown value is refused
    rows = []
    for gdpl, (_, base, base_key, _) in p.PVP.items():
        rows.append(dict(zip(p.GDPL, gdpl), DescriptionIndex=p.OLD_KEY, IconId='Item/x.png', SocketModel1=[gdpl[1]]))
    for base in {b for _, b, _, _ in p.PVP.values()} | {b for _, b, _ in p.ICONS.values()} | set(p.ICONS):
        if base in p.PVP:
            continue
        key = next((k for _, b, k, _ in p.PVP.values() if b == base), 'x')
        icon = next((i for _, b, i in p.ICONS.values() if b == base), 'Item/y.png')
        rows.append(dict(zip(p.GDPL, base), DescriptionIndex=key, IconId=icon, SocketModel1=[base[1]]))
    for gdpl, (temp, _, _) in p.ICONS.items():
        row, = [r for r in rows if tuple(r[k] for k in p.GDPL) == gdpl]
        row['IconId'] = temp
    fixed, changes = p.fix_rows(rows)
    check_rows(rows, fixed, changes)
    assert p.fix_rows(fixed)[1] == []
    wrong = copy.deepcopy(rows)
    wrong[0]['DescriptionIndex'] = 'some_other_weapon'
    try:
        p.fix_rows(wrong)
        raise AssertionError('a row with an unknown name was changed')
    except ValueError:
        pass
    result = {'rules': True, 'onlyListedRowsAndFieldsChange': True, 'idempotent': True}
    if apk:
        import asset_tools as w
        w.configure(Path(apk))
        with zipfile.ZipFile(apk) as z:
            setting_bytes = Path(setting).read_bytes() if setting else z.read('assets/setting.u')
            lang_bytes = Path(lang).read_bytes() if lang else z.read('assets/lang.u')
        _, settings_proof = run_bundle(setting_bytes)
        _, lang_proof = run_language(lang_bytes)
        result.update(settings=settings_proof, language=lang_proof)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apk', type=Path, help='APK for the type metadata; its setting.u and lang.u are the tables')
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
