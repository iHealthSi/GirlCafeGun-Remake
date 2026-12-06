"""Stage talk that the game cannot show: a visible placeholder instead of nothing (phone build house rule).

A stage is driven by PlayMaker state machines (map/*.u). Two actions show a line with an avatar during a stage:
Game_ShowStoryMessage <key> reads StoryMsg (setting.u language/ignore/storymsg.asset, class FileStroyMsgInfo: Key,
Index, Content, Picture, Shake; text _StoryMsg.<Content>) and Game_ShowMessage <key> reads GirlMsg
(setting.u language/ignore/girlmsg.txt: key, IconPath, Msg, Shake; text _GirlMsg.<Msg>). Some calls name a key that
has no row, and 152 GirlMsg rows have no text in any released version (EN 1.0.2 to 1.0.9, JP 1.1.14, CN 0.1.3). The
game then shows nothing there. This recipe adds:

- setting.u: one StoryMsg row (Index 1) for each key of "story"; its avatar is the IconPath of the GirlMsg row with
  the same key, else the grey square that the game's own rows use for a speaker with no face. One GirlMsg row for
  each key of "girlNew" (grey square) and of "girlFromStory" (avatar of the StoryMsg row of that key).
- lang.u: "MESSAGE NOT FOUND [<key>]" for the text key of each "story" and "girlNew" row and for each text key of
  "girlText". A "girlFromStory" row gets the English of the first StoryMsg line of the same key, whose speaker is
  its avatar: the stage calls Game_ShowMessage with a key that only StoryMsg holds.

The key lists are in stage_talk_placeholders.json next to this file (from a scan of the stage state machines of the
release 0.1.3 data on the phone, 2026-11-29). setting.u: a key that has a row by build time is left alone and listed
in the proof; a second run changes nothing. lang.u: a text key that exists is never changed. Only storymsg.asset,
girlmsg.txt (setting.u) and the text table (lang.u) change.
"""
import copy
import json
import re
import struct
from pathlib import Path

LISTS = Path(__file__).with_name('stage_talk_placeholders.json')
STORY_PATH = 'assets/_game/settinggen/language/ignore/storymsg.asset'
GIRL_PATH = 'assets/_game/settinggen/language/ignore/girlmsg.txt'
NO_FACE = 'UI/Common/common_bg_fangkuai.png'   # Picture of the game's StoryMsg rows that have no speaker face
PLACEHOLDER = 'MESSAGE NOT FOUND [%s]'


def lists():
    """-> (story {key: avatar}, girlText [text key], girlNew [key], girlFromStory [key])"""
    data = json.loads(LISTS.read_text(encoding='utf8'))
    return data['story'], data['girlText'], data['girlNew'], data['girlFromStory']


def _rstr(d, pos):
    n = struct.unpack_from('<i', d, pos)[0]
    if n < 0 or pos + 4 + n > len(d):
        raise ValueError('bad string at byte %d' % pos)
    return d[pos + 4:pos + 4 + n].decode('utf8'), pos + 4 + (n + 3) // 4 * 4


def _wstr(s):
    b = s.encode('utf8')
    return struct.pack('<i', len(b)) + b + bytes(-len(b) % 4)


def story_rows(d):
    """FileStroyMsgInfo payload -> (bytes up to the list, [(Key, Index, Content, Picture, Shake)])."""
    _, pos = _rstr(d, 28)                      # m_GameObject, m_Enabled, m_Script, then m_Name
    head = d[:pos]
    count = struct.unpack_from('<i', d, pos)[0]
    pos += 4
    rows = []
    for _ in range(count):
        key, pos = _rstr(d, pos)
        index = struct.unpack_from('<i', d, pos)[0]
        content, pos = _rstr(d, pos + 4)
        picture, pos = _rstr(d, pos)
        shake, pos = _rstr(d, pos)
        rows.append((key, index, content, picture, shake))
    assert pos == len(d), 'storymsg.asset: %d bytes left over' % (len(d) - pos)
    return head, rows


def story_payload(rows_head, rows):
    return rows_head + struct.pack('<i', len(rows)) + b''.join(
        _wstr(k) + struct.pack('<i', i) + _wstr(c) + _wstr(p) + _wstr(s) for k, i, c, p, s in rows)


def girl_table(text):
    """girlmsg.txt -> (lines, newline, {key: IconPath}, column count)."""
    newline = '\r\n' if '\r\n' in text else '\n'
    lines = text.split(newline)
    header = lines[2].split('\t')
    assert header[:3] == ['key', 'IconPath', 'Msg'], header
    icons = {f[0]: f[1] for f in (l.split('\t') for l in lines[3:]) if f[0].strip()}
    return lines, newline, icons, len(header)


def settings_objects(env):
    """Replacements for storymsg.asset and girlmsg.txt of a loaded setting.u -> (replacements, proof).
    An object is in the replacements only when it changes."""
    story, _, girl_new, girl_from_story = lists()
    story_obj = env.container[STORY_PATH].deref()
    assert story_obj.type.name == 'MonoBehaviour'
    girl_obj = env.container[GIRL_PATH].deref()
    assert girl_obj.type.name == 'TextAsset'
    tree = girl_obj.read_typetree()
    lines, newline, icons, width = girl_table(tree['m_Script'])
    old = story_obj.get_raw_data()
    head, rows = story_rows(old)
    rows_before = len(rows)
    have = {r[0] for r in rows}
    added_story = []
    for key in sorted(set(story) - have):
        rows.append((key, 1, '%s.1.Content' % key, icons.get(key) or story[key] or NO_FACE, ''))
        added_story.append(key)
    replacements = {}
    if added_story:
        payload = story_payload(head, rows)
        assert story_rows(payload) == (head, rows)
        replacements[story_obj.path_id] = payload
    faces = {r[0]: r[3] for r in sorted(rows, key=lambda r: -r[1])}        # the Index 1 row wins
    new_girl = [(k, NO_FACE) for k in sorted(set(girl_new) - set(icons) - have)]
    new_girl += [(k, faces.get(k) or NO_FACE) for k in sorted(set(girl_from_story) - set(icons)) if k in faces]
    last = max(i for i, l in enumerate(lines) if l.split('\t')[0].strip())
    for n, (key, face) in enumerate(new_girl):
        lines.insert(last + 1 + n, '\t'.join([key, face, key + '.Msg'] + [''] * (width - 3)))
    if new_girl:
        updated = copy.deepcopy(tree)
        updated['m_Script'] = newline.join(lines)
        replacements[girl_obj.path_id] = girl_obj.save_typetree(updated)
    proof = {'storyRowsBefore': rows_before, 'storyRowsAdded': added_story,
             'storyKeysThatHaveRows': sorted(set(story) & have),
             'girlRowsAdded': [k for k, _ in new_girl],
             'girlKeysThatHaveRows': sorted((set(girl_new) | set(girl_from_story)) & set(icons)),
             'objectIds': {STORY_PATH: story_obj.path_id, GIRL_PATH: girl_obj.path_id}}
    return replacements, proof


def build(source):
    """Patch a released setting.u (encrypted bundle bytes) -> (encrypted bytes, proof). Only these two objects change;
    when nothing is to add, the source comes back unchanged."""
    import asset_tools as w
    meta, raw, encrypted, plain = w.unity.decode(source)
    assert encrypted
    env = w.unity.UnityPy.load(plain)
    replacements, proof = settings_objects(env)
    proof['onlyChangedObjectIds'] = list(replacements)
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


def placeholder_texts():
    """Every placeholder text this recipe can add: {text key: text}."""
    story, girl_text, girl_new, _ = lists()
    texts = {'_StoryMsg.%s.1.Content' % k: PLACEHOLDER % k for k in story}
    texts.update({'_GirlMsg.%s.Msg' % k: PLACEHOLDER % k for k in girl_new})
    for key in girl_text:
        assert key.startswith('_GirlMsg.') and key.endswith('.Msg'), key
        texts[key] = PLACEHOLDER % key[len('_GirlMsg.'):-len('.Msg')]
    return texts


def story_line_texts(table):
    """{_GirlMsg.<key>.Msg: text} for "girlFromStory": the English of the first StoryMsg line of the key (lowest Index).
    Only that line: its speaker is the avatar of the row (the other lines of a key may be other speakers)."""
    _, _, _, girl_from_story = lists()
    out = {}
    for key in girl_from_story:
        parts = sorted((int(m.group(1)), v) for k, v in table.items()
                       for m in [re.fullmatch(r'_StoryMsg\.%s\.(\d+)\.Content' % re.escape(key), k)] if m and v)
        out['_GirlMsg.%s.Msg' % key] = parts[0][1] if parts else PLACEHOLDER % key
    return out


def build_language(source):
    """lang.u (after the other text recipes) -> (lang.u, proof): appends the texts that the table does not hold."""
    import asset_tools as w
    meta, raw, encrypted, _ = w.decode(source)
    assert not encrypted
    table = w.typed_tables(raw, {'zh_CN'})['zh_CN']
    before = table['value']
    old = dict(zip(before['keys'], before['values']))
    wanted = {**placeholder_texts(), **story_line_texts(old)}
    texts = {k: v for k, v in wanted.items() if k not in old and k + '_new' not in old}
    proof = {'addedTexts': len(texts), 'linesFromStory': {k: v for k, v in texts.items() if not v.startswith('MESSAGE')},
             'textsThatExist': sorted(set(wanted) - set(texts)), 'keysBefore': len(before['keys'])}
    if not texts:
        proof['keysAfter'] = len(before['keys'])
        return source, proof
    value = copy.deepcopy(before)
    for key, text in texts.items():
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
    proof['keysAfter'] = len(after['keys'])
    return result, proof
