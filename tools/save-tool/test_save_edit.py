"""Checks of the save editor (save_edit.py, the Edit tab of save_gui.py) that need no phone and no game files:
python tools/save-tool/test_save_edit.py"""
import json, sys, tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import save_edit as se
import save_gui
import save_tool

# A tiny name map in the shape save_names.py writes.
NAMES = {
    'money': {
        '1': {'name': 'Power', 'use': 'Starts stages.', 'max': 9999},
        '2': {'name': 'Crystala', 'use': 'Basic currency.', 'max': 999999999},
        '17': {'name': 'Crystala', 'use': 'Paid copy.', 'max': 999999999},
        '47': {'name': 'Frost Feather', 'use': 'Event currency.', 'max': 999999999},
        '48': {'name': 'Defiled Crystal', 'use': 'Event currency.', 'max': 999999999},
    },
    'playerLevel': {'maxLevel': 300, 'expToNext': {'1': 10, '2': 10, '60': 600, '300': 0}},
    'girls': {'maxLevel': 100, 'linkGirlMaxLevel': 50, 'linkGirlIds': [201, 202, 203, 204], 'maxMood': 100,
              'names': {'1': {'name': 'Rococo'}, '14': {'name': 'Nie Shirou'}, '201': {'name': 'Mikoto Misaka'}}},
    'cards': {'maxBreakLevel': 3, 'cardSkillMaxLevel': 4, 'templates': {
        '1-1-1-1': {'name': 'Official Dress - Rococo', 'girlId': 1, 'girl': 'Rococo', 'rarity': 1, 'maxLevelByBreak': [40, 50, 60, 70]},
        '1-1-2-4': {'name': 'Birthday - Rococo', 'girlId': 1, 'girl': 'Rococo', 'rarity': 4, 'maxLevelByBreak': [40, 50, 60, 70]},
        '1-14-1-1': {'name': 'Official Dress - Nie Shirou', 'girlId': 14, 'girl': 'Nie Shirou', 'rarity': 1, 'maxLevelByBreak': [40, 50, 60, 70]}}},
    'stages': {'chapters': [
        {'id': '1-1-0', 'chapter': 1, 'difficulty': 1, 'part': 0, 'name': 'Chapter 1 - After Summer', 'stages': [65537, 65793, 66049]},
        {'id': '1-2-0', 'chapter': 1, 'difficulty': 2, 'part': 0, 'name': 'Chapter 1 - Command Skills Challenge', 'stages': [65794]}],
        'stageInfo': {
            '65537': {'chapter': 1, 'index': 0, 'difficulty': 1, 'name': '1-0 Intro'},
            '65793': {'chapter': 1, 'index': 1, 'difficulty': 1, 'name': '1-1 Toward the End, Proceed'},
            '66049': {'chapter': 1, 'index': 2, 'difficulty': 1, 'name': '1-2 Unexpected Guest'},
            '65794': {'chapter': 1, 'index': 1, 'difficulty': 2, 'name': '1-1 Hard'}}},
    'unlocks': [{'key': 'UI_UnlockGacha', 'name': 'Recruit (gacha)', 'clearChapter': 1, 'clearStage': 2, 'difficulty': 1, 'levelId': 66049},
                {'key': 'UI_UnlockX', 'name': None, 'clearChapter': 1, 'clearStage': 1, 'difficulty': 1, 'levelId': 65793}],
    'costumes': {'19-1-1-4': {'name': 'Harvest Moon·Rococo', 'girlId': 1, 'girl': 'Rococo', 'modelId': 7001},
                 '19-1-2-4': {'name': 'Nurse - Mikoto Misaka', 'girlId': 201, 'girl': 'Mikoto Misaka', 'modelId': 1}},
}


def save():
    return {'schemaVersion': 1, 'nextRoleId': 2, 'updatedAt': None, 'players': {'acc': {
        'name': 'Tester', 'level': 1, 'exp': 5, 'fightPower': 100, 'taskValues': {}, 'nextItemGuid': 500,
        'money': [{'id': 1, 'count': 18}, {'id': 2, 'count': 1000}, {'id': 17, 'count': 3}],
        'girls': [{'girlId': 1, 'level': 3, 'exp': 40, 'modelId': 1, 'moodValue': 100, 'vigor': 20, 'flag': 0},
                  {'girlId': 201, 'level': 2, 'exp': 0, 'modelId': 1, 'moodValue': 100, 'vigor': 90, 'flag': 0}],
        'inventory': [{'guid': 10, 'genre': 1, 'detail': 1, 'particular': 1, 'templateLevel': 1, 'count': 1,
                       'enhanceLevel': 30, 'enhanceExp': 77, 'breakLevel': 0, 'lockOn': 0}],
        'formations': [], 'levels': [{'id': 65793, 'star': 23}]}}}


def refused(fn):
    try:
        fn()
    except se.EditError as e:
        return str(e)
    raise AssertionError('not refused')


def test_model():
    m = se.model(save(), NAMES)
    assert [x['name'] for x in m['money']] == ['Power', 'Crystala'], m['money']  # paid copy 17 hidden
    assert [x['name'] for x in m['moneyAddable']] == ['Defiled Crystal', 'Frost Feather']
    assert [g['name'] for g in m['girls']] == ['Rococo', 'Mikoto Misaka'] and m['girls'][1]['max'] == 50
    assert m['cards'][0]['name'] == 'Official Dress - Rococo' and m['cards'][0]['skills'] == [1, 1, 1, 1]
    assert [c['key'] for c in m['cardCatalog']['1']] == ['1-1-2-4'] and '14' in m['cardCatalog']
    ch = m['story']['chapters']
    assert ch[0]['label'] == 'Chapter 1' and ch[0]['title'] == 'After Summer'
    assert [s['code'] for s in ch[0]['stages']] == ['1-1', '1-2'], 'stage 1-0 is not a story stage'
    assert ch[0]['stages'][0]['cleared'] and ch[0]['stages'][0]['stars'] == 3 and not ch[0]['stages'][1]['cleared']
    assert m['story']['order'] == [65793, 66049]
    assert [u['name'] for u in m['unlocks']] == ['Recruit'], 'unnamed rows and "(gacha)" notes dropped'
    assert [c['name'] for c in m['costumes']] == ['Nurse', 'Harvest Moon'], m['costumes']
    print('ok model: names of the game, paid copies hidden, girl name cut from outfit names, story order')


def test_apply():
    s = save()
    new, log = se.apply(s, {
        'player': {'level': 60, 'exp': 9999, 'proficiency': 5000},
        'money': {'2': 999999999, '47': 5},
        'girls': {'1': {'level': 100, 'mood': 100}, '201': {'level': 50}},
        'cards': {'10': {'brk': 3, 'level': 70, 'skills': [4, 4, 4, 4]}},
        'addCards': ['1-14-1-1'],
        'clears': {'66049': True, '65793': False, '65794': True},
        'addCostumes': ['19-1-1-4', '19-1-2-4'],
    }, NAMES)
    assert s == save(), 'the input save is not changed'
    p = new['players']['acc']
    assert p['level'] == 60 and p['exp'] == 599 and p['fightPower'] == 5000, 'EXP stays below the next level'
    assert {m['id']: m['count'] for m in p['money']} == {1: 18, 2: 999999999, 17: 3, 47: 5}
    g = {x['girlId']: x for x in p['girls']}
    assert g[1]['level'] == 100 and g[1]['exp'] == 0 and g[1]['vigor'] == 100 and g[201]['level'] == 50
    card = p['inventory'][0]
    assert (card['breakLevel'], card['enhanceLevel'], card['enhanceExp'], card['cardSkillLevels']) == (3, 70, 0, [4, 4, 4, 4])
    added = p['inventory'][1]
    assert added['guid'] == 500 and p['nextItemGuid'] == 501 and added['enhanceLevel'] == 1 and added['detail'] == 14
    assert g[14]['level'] == 1 and g[14]['vigor'] == 100, 'a card of a new girl brings her row'
    assert {l['id']: l['star'] for l in p['levels']} == {66049: 15, 65794: 15}, 'cleared = won once, 3 stars'
    # the wardrobe marks of the server (player-repository.ts suitTaskId): group 4, link girls group 91
    assert p['taskValues'] == {str((4 << 16) | (0 * 2000 + 1 + 7 * 30 + 1500)): 1, str((91 << 16) | 1): 1}, p['taskValues']
    assert se.model(new, NAMES)['costumes'][0]['owned'] and se.model(new, NAMES)['costumes'][1]['owned']
    assert any('Crystala 1,000 -> 999,999,999' == l for l in log) and 'New girl: Nie Shirou' in log, log
    print('ok apply: values, a new card and girl, stage clears, wardrobe marks; the input stays as it was')


def test_refusals():
    s = save()
    assert 'outside' in refused(lambda: se.apply(s, {'player': {'level': 301}}, NAMES))
    assert 'outside' in refused(lambda: se.apply(s, {'girls': {'201': {'level': 51}}}, NAMES)), 'guest girls stop at 50'
    assert 'outside' in refused(lambda: se.apply(s, {'cards': {'10': {'brk': 1, 'level': 51}}}, NAMES)), 'L.Break 1 caps at 50'
    assert 'outside' in refused(lambda: se.apply(s, {'money': {'1': 10000}}, NAMES)), 'Power caps at 9,999'
    assert 'unknown resource' in refused(lambda: se.apply(s, {'money': {'17': 5}}, NAMES))
    assert 'whole number' in refused(lambda: se.apply(s, {'money': {'2': 'lots'}}, NAMES))
    assert 'no card' in refused(lambda: se.apply(s, {'cards': {'999': {'level': 2}}}, NAMES))
    assert 'unknown stage' in refused(lambda: se.apply(s, {'clears': {'1': True}}, NAMES))
    assert 'no player' in refused(lambda: se.model({'players': {}}, NAMES))
    assert se.apply(s, {'clears': {'65793': True}}, NAMES)[1] == [], 'a stage won with 3 stars stays as it is'
    print('ok refusals: values the game cannot take, unknown ids, an empty save')


def test_gui_save():
    with tempfile.TemporaryDirectory() as tmp:
        store, names = Path(tmp) / 'saves', Path(tmp) / 'names.json'
        src = store / '20261208-000000-start'
        src.mkdir(parents=True)
        body = json.dumps(save()).encode('utf8')
        (src / 'state.json').write_bytes(body)
        app = save_gui.App('adb', save_tool.PACKAGE, store, names, phone=object())
        try:
            app.edit_load(src.name)
            raise AssertionError('no names file: the page must say how to build it')
        except save_gui.Failure as e:
            assert str(e).startswith('NAMES:') and 'save_names.py --apk' in str(e)
        names.write_text(json.dumps(NAMES), encoding='utf8')
        assert app.edit_load(src.name)['model']['player']['name'] == 'Tester'
        r = app.edit_save(src.name, {'money': {'2': 5000}}, 'rich')
        assert r['name'].endswith('-edited-rich') and r['log'] == ['Crystala 1,000 -> 5,000']
        out = store / r['name']
        info = json.loads((out / 'info.json').read_text(encoding='utf8'))
        assert info['editedFrom'] == src.name and info['edits'] == r['log'] and info['sha256'] == save_tool.sha((out / 'state.json').read_bytes())
        assert (src / 'state.json').read_bytes() == body, 'the source backup is not touched'
        assert save_tool.looks_like_a_save((out / 'state.json').read_bytes())
        try:
            app.edit_save(src.name, {'money': {'2': 1000}}, '')
            raise AssertionError('a save with no change is refused')
        except save_gui.Failure as e:
            assert 'nothing to save' in str(e)
        assert len([p for p in store.iterdir()]) == 2
    print('ok save manager: an edit becomes a new stored save; the source and the phone are not touched')


def test_gui_phone():
    from test_save_tool import FakePhone
    with tempfile.TemporaryDirectory() as tmp:
        store = Path(tmp) / 'saves'
        first = json.dumps(save()).encode('utf8')
        phone = FakePhone(save=first)
        app = save_gui.App('adb', save_tool.PACKAGE, store, Path(tmp) / 'names.json', phone=phone)
        s = app.phone_status()
        assert s['connected'] and s['hasSave'] and s['onPc'] is None and s['dailyCopies'] == 0, s
        assert 'backed up' in app.do_backup('mine')['message']
        assert app.phone_status()['onPc'].endswith('-mine')
        assert app.phone_summary()['name'] == 'Tester'
        names_before = {r['name'] for r in app.backups()}
        other = save(); other['players']['acc']['level'] = 42
        src = store / '20200101-000000-other'; src.mkdir()
        (src / 'state.json').write_text(json.dumps(other), encoding='utf8')
        app.do_push(src.name)
        assert json.loads(phone.save)['players']['acc']['level'] == 42 and phone.stops == 1
        assert app.do_wipe() and phone.save is None
        assert names_before <= {r['name'] for r in app.backups()}
    print('ok save manager: phone status, backup, push and wipe go through save_tool.py')


class Checks(unittest.TestCase):
    """The same checks under python -m unittest discover."""
    def test_model(self):
        test_model()

    def test_apply(self):
        test_apply()

    def test_refusals(self):
        test_refusals()

    def test_gui_save(self):
        test_gui_save()

    def test_gui_phone(self):
        test_gui_phone()


if __name__ == '__main__':
    test_model()
    test_apply()
    test_refusals()
    test_gui_save()
    test_gui_phone()
    print('all checks passed')
