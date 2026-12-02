"""Checks for the text fixes (error literals, copied lines): the rule, and the roundtrip on a real text table."""
from pathlib import Path
import argparse
import json
import re
import zipfile

import patch_prose_punctuation as pp
import patch_text_fixes as p
import asset_tools as w

ERROR_LITERAL = re.compile(r'#N/A|#VALUE!|#REF!|#NAME\?|#DIV/0!|#NULL!|#NUM!')
# 看板娘 and 战斗服装 in the UI: the names RENAMES replaces
OLD_TERMS = re.compile(r'M\.Scr Grl|Main Screen Girl|combat suit', re.I)
NON_LATIN = re.compile(r'[ᄀ-ᇿ⺀-鿿가-힯豈-﫿]')


def run(source_apk=None, source_lang=None):
    assert len(p.FIXES) == 37
    for key, text in p.FIXES.items():
        assert text == text.strip() and text
        assert not ERROR_LITERAL.search(text) and not NON_LATIN.search(text), key
        assert all(32 <= ord(c) < 127 for c in text), key  # glyphs every game font has
        assert p.fix(key, '#N/A') == text and p.fix(key, '#VALUE!') == text
        assert p.fix(key, text) == text  # a second run changes nothing
    assert p.fix('ui.some.other.key', '#N/A') == '#N/A'  # only the listed keys change
    try:
        p.fix('ui.UI_emoji0', 'Common')
        raise AssertionError('a real value was replaced')
    except ValueError:
        pass
    assert len(p.COPIED_LINES) == 2 and not set(p.COPIED_LINES) & set(p.FIXES)
    for key, (neighbour, copied, text) in p.COPIED_LINES.items():
        assert neighbour != key and text == text.strip() and text and text != copied
        assert not NON_LATIN.search(text), key
        assert all(32 <= ord(c) < 127 for c in text), key  # glyphs every game font has
        # The release build runs the narrative punctuation pass first: it must leave both values as they are.
        assert pp.normalize(key, copied) == copied and pp.normalize(key, text) == text, key
        assert p.fix(key, copied) == text
        assert p.fix(key, text) == text  # a second run changes nothing
    try:
        p.fix('main.nstory03_4117', 'Some other line.')
        raise AssertionError('a line that is not the known copy was replaced')
    except ValueError:
        pass
    assert len(p.RENAMES) == 15 and not set(p.RENAMES) & (set(p.FIXES) | set(p.COPIED_LINES))
    for key, (old, text) in p.RENAMES.items():
        assert old != text and text == text.strip() and text
        assert not NON_LATIN.search(text), key
        assert all(32 <= ord(c) < 127 for c in text), key  # glyphs every game font has
        assert not OLD_TERMS.search(text), key
        # The release build runs the narrative punctuation pass first: it must leave both values as they are.
        assert pp.normalize(key, old) == old and pp.normalize(key, text) == text, key
        assert p.fix(key, old) == text
        assert p.fix(key, text) == text  # a second run changes nothing
    try:
        p.fix('ui.UI_Girl.Signboard', 'Signboard')
        raise AssertionError('a value that is not the known English was replaced')
    except ValueError:
        pass
    result = {'onlyListedKeysChange': True, 'onlyErrorLiteralsAreReplaced': True, 'onlyKnownCopiesAreReplaced': True,
              'onlyKnownTermsAreRenamed': True, 'idempotent': True}
    if source_apk:
        source_apk = Path(source_apk)
        w.configure(source_apk)
        if source_lang:
            source = Path(source_lang).read_bytes()
        else:
            with zipfile.ZipFile(source_apk) as apk:
                source = apk.read('assets/lang.u')
        output, proof = p.build_language(source)
        _, raw, _, _ = w.decode(source)
        before = w.typed_tables(raw, {'zh_CN'})['zh_CN']['value']
        _, raw, _, _ = w.decode(output)
        after = w.typed_tables(raw, {'zh_CN'})['zh_CN']['value']
        assert before['keys'] == after['keys']
        differ = {k: (a, b) for k, a, b in zip(before['keys'], before['values'], after['values']) if a != b}
        assert set(differ) == set(proof['changedKeys'])
        assert set(differ) <= set(p.FIXES) | set(p.COPIED_LINES) | set(p.RENAMES)
        assert all(a in p.ERROR_LITERALS and b == p.FIXES[k] for k, (a, b) in differ.items() if k in p.FIXES)
        assert all((a, b) == p.COPIED_LINES[k][1:] for k, (a, b) in differ.items() if k in p.COPIED_LINES)
        assert all((a, b) == p.RENAMES[k] for k, (a, b) in differ.items() if k in p.RENAMES)
        old = dict(zip(before['keys'], before['values']))
        d = dict(zip(after['keys'], after['values']))
        assert all(d[k] == text for k, text in p.FIXES.items())
        assert not [k for k, v in d.items() if ERROR_LITERAL.search(v)]
        for key, (neighbour, copied, text) in p.COPIED_LINES.items():
            # The wrong value is the English of the next or previous line; after the fix the two lines differ.
            assert old[key] in (copied, text) and old[neighbour] == copied, key
            assert d[key] == text and d[neighbour] == copied, key
        assert all(d[k] == text for k, (_, text) in p.RENAMES.items())
        # No other UI value keeps the cut-down name of the main girl.
        assert not [k for k, v in d.items() if 'M.Scr' in v]
        again, proof2 = p.build_language(output)
        assert proof2['errorLiteralValuesReplaced'] == 0 and proof2['copiedLinesReplaced'] == 0 and again == output
        assert proof2['renamesReplaced'] == 0
        result.update(actualLocaleRoundtrip=proof, valuesThatDiffer=len(differ),
                      errorLiteralsBefore=sum(1 for v in before['values'] if ERROR_LITERAL.search(v)),
                      errorLiteralsAfter=0, secondRunByteEqual=True)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-apk', type=Path, help='APK for the type metadata; its assets/lang.u is the table')
    parser.add_argument('--source-lang', type=Path, help='a lang.u to use in place of the one in the APK')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    result = run(args.source_apk, args.source_lang)
    text = json.dumps(result, ensure_ascii=False, indent=2) + '\n'
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(text, encoding='utf8')
    print(json.dumps({k: v for k, v in result.items() if k != 'actualLocaleRoundtrip'}, ensure_ascii=False))
