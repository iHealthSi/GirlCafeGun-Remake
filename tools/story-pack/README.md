# Story translation pack (machine translation of the Railgun collab and other lines)

`translations/story-en.pack.json` holds 1,552 English story lines that this fork translated by machine: 1,535 are the Railgun collab ("Coffee and Railgun"), the rest are other event lines. The repository holds no Chinese game text. Each English line is keyed by a salted hash of its text key and its Chinese line. Your own game files give the link back.

## Apply it

You need the story editor (`tools/story-editor`) with your own game data, and Python 3.10+.

1. Start the story editor once (`tools/story-editor/start.cmd`) and let it load. It builds its cache in `tools/story-editor/work/cache`.
2. Put the pack into the editor's edits file:
   ```
   python tools/story-pack/story_translation_pack.py unpack
   ```
   It prints how many lines matched. Lines you already edited stay as they are. Official English lines are not touched. `verify` shows the coverage without writing.
3. Reload the editor page (a running editor reads the edits file again; no restart). The lines show as edited text. Click **Export lang.u**. Use `tools/story-editor/work/export/lang.u` as `changes/lang.u` of an update (`docs/creating-updates.md`).

A line the pack does not know stays as it is. Another game build gives fewer matches.

## Typo fixes of the official English

`translations/story-fixes.json` fixes typos in the official English story lines: each entry holds the line as the game ships it (`was`) and the fixed line (`text`). Examples: `playname:` shows as is, because the game puts your name only in place of the exact word `playername`; `desktop ?`; `called<color=...>`; `it;s`; `you are are serious`.

```
python tools/story-pack/story_text_fixes.py apply
```

It writes the fixes into the editor's edits file the same way as `unpack`: lines you already edited stay as they are, and a line whose text in your files is not the known one is skipped. Then reload the editor page (no restart needed) and click **Export lang.u**. `check` tests the fixes file. Test: `python -I tools/story-pack/test_story_text_fixes.py`.

## Maintainer

After you change a translation in the editor, run `python tools/story-pack/story_translation_pack.py pack` and commit the pack. Lines whose English still holds Chinese are left out on purpose. Test: `python -I tools/story-pack/test_story_translation_pack.py`.
