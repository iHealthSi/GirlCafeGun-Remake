"""Checks of patch_stage_talk_placeholders.py on the setting.u and lang.u of a released APK.

  python release/client/test_stage_talk_placeholders.py --apk <GCG-Offline-v0.1.3.apk>

setting.u: every listed key that had no StoryMsg row has exactly one now (Index 1, its text key, the expected avatar),
the old rows are unchanged and in order, the new GirlMsg rows follow the old text byte for byte (same line endings),
nothing else changed (build asserts it), and a second run changes nothing.
lang.u: every added row and every listed GirlMsg row resolves to "MESSAGE NOT FOUND [<key>]", a "girlFromStory" row
to the English of the first StoryMsg line of its key, the old texts are unchanged, and a second run changes nothing.
Unit part (no APK): the StoryMsg list codec reads back what it writes and refuses left-over bytes.
"""
import argparse
import json
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import patch_stage_talk_placeholders as p


def unit():
    head = bytes(28) + p._wstr('StoryMsg')
    rows = [('Level1_1_1', 1, 'Level1_1_1.1.Content', 'Npc/a.png', ''), ('X', 2, 'X.2.Content', '', '1')]
    d = p.story_payload(head, rows)
    assert p.story_rows(d) == (head, rows)
    try:
        p.story_rows(d + b'\0\0\0\0')
    except AssertionError:
        pass
    else:
        raise AssertionError('left-over bytes not refused')
    story, girl_text, girl_new, girl_from_story = p.lists()
    assert story and girl_text and girl_new and girl_from_story
    assert not set(story) & (set(girl_new) | set(girl_from_story))
    for k, v in p.placeholder_texts().items():      # the placeholder names the key of its row
        assert v.startswith('MESSAGE NOT FOUND [') and v[len('MESSAGE NOT FOUND ['):-1] in k, (k, v)
    lines = p.story_line_texts({'_StoryMsg.%s.2.Content' % girl_from_story[0]: 'B', '_StoryMsg.%s.1.Content' % girl_from_story[0]: 'A'})
    assert lines['_GirlMsg.%s.Msg' % girl_from_story[0]] == 'A', lines
    return {'codecRoundTrip': True, 'story': len(story), 'girlText': len(girl_text), 'girlNew': len(girl_new),
            'girlFromStory': len(girl_from_story)}


def run_bundle(source):
    """Build on a released setting.u and read the two tables back -> (encoded, proof)."""
    import asset_tools as w
    encoded, proof = p.build(source)
    _, _, _, plain_before = w.unity.decode(source)
    _, _, _, plain_after = w.unity.decode(encoded)
    before, after = w.unity.UnityPy.load(plain_before), w.unity.UnityPy.load(plain_after)
    _, old_rows = p.story_rows(before.container[p.STORY_PATH].deref().get_raw_data())
    _, new_rows = p.story_rows(after.container[p.STORY_PATH].deref().get_raw_data())
    assert new_rows[:len(old_rows)] == old_rows
    added = new_rows[len(old_rows):]
    assert [r[0] for r in added] == proof['storyRowsAdded']
    story, _, girl_new, girl_from_story = p.lists()
    text_before = before.container[p.GIRL_PATH].deref().read_typetree()['m_Script']
    _, _, old_icons, _ = p.girl_table(text_before)
    for key, index, content, picture, shake in added:
        assert index == 1 and content == key + '.1.Content' and shake == ''
        assert picture == (old_icons.get(key) or story[key] or p.NO_FACE), (key, picture)
        assert sum(1 for r in new_rows if r[0] == key) == 1
    assert set(r[0] for r in new_rows) >= set(story)
    text_after = after.container[p.GIRL_PATH].deref().read_typetree()['m_Script']
    newline = '\r\n' if '\r\n' in text_before else '\n'
    body = text_before.rstrip(newline)
    assert text_after.startswith(body + newline), 'old girlmsg.txt text changed'
    tail = text_after[len(body) + len(newline):].split(newline)
    assert all('\r' not in l and '\n' not in l for l in tail), 'mixed line endings'
    _, _, icons, _ = p.girl_table(text_after)
    assert set(icons) >= set(girl_new) | set(girl_from_story)
    faces = {r[0]: r[3] for r in sorted(old_rows, key=lambda r: -r[1])}
    for key in girl_from_story:
        assert icons[key] == faces[key], key
    again, second = p.build(encoded)
    assert again == encoded and not second['onlyChangedObjectIds'] and not second['storyRowsAdded'], 'second run changed setting.u'
    faces_added = sum(1 for r in added if r[3] != p.NO_FACE)
    return encoded, {**proof, 'storyRowsAfter': len(new_rows), 'addedRowsWithFace': faces_added, 'secondRunUnchanged': True}


def run_language(source):
    """Build on a released lang.u -> (encoded, proof)."""
    import asset_tools as w
    encoded, proof = p.build_language(source)
    _, raw_before, _, _ = w.decode(source)
    _, raw_after, _, _ = w.decode(encoded)
    before = w.typed_tables(raw_before, {'zh_CN'})['zh_CN']['value']
    after = w.typed_tables(raw_after, {'zh_CN'})['zh_CN']['value']
    old = dict(zip(before['keys'], before['values']))
    new = dict(zip(after['keys'], after['values']))
    assert all(new[k] == v for k, v in old.items())
    for k, v in {**p.placeholder_texts(), **p.story_line_texts(old)}.items():
        if k not in old and k + '_new' not in old:
            assert new[k] == v, k
    for k, v in proof['linesFromStory'].items():
        assert v and 'MESSAGE NOT FOUND' not in v, (k, v)
    again, second = p.build_language(encoded)
    assert again == encoded and second['addedTexts'] == 0, 'second run changed lang.u'
    return encoded, {**proof, 'secondRunUnchanged': True}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--apk', type=Path, required=True)
    a = ap.parse_args()
    import asset_tools
    asset_tools.configure(a.apk)
    out = {'unit': unit()}
    with zipfile.ZipFile(a.apk) as z:
        _, out['settings'] = run_bundle(z.read('assets/setting.u'))
        _, out['language'] = run_language(z.read('assets/lang.u'))
    for k in ('storyRowsAdded', 'girlRowsAdded'):
        out['settings'][k] = len(out['settings'][k])
    print(json.dumps(out, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    main()
