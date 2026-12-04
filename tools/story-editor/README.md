# Story editor

A local page for translators. It shows every main-story and event-story cutscene of Girl Cafe Gun the way the game
lists it, with the Chinese original next to the English, lets you rewrite the text, and tags each line as original
English, machine translated or human translated.

This folder holds code only. It reads the game data you already have; no game text, picture or model is in the
repository.

## Start

Windows: double-click `tools/story-editor/start.cmd`. Other systems: `python tools/story-editor/start.py`.

The first run does the setup by itself: it makes a private Python environment in `work/venv`, installs
[UnityPy](https://pypi.org/project/UnityPy/) there, asks once for the game data folder (the one that holds
`com.u`, `setting.u` and `lang.u`; it is the app's `files/` folder, or the place where you unpacked the data packs)
and offers to download the Live2D runtime (see below). Later runs skip every step that is done and open the page
at http://127.0.0.1:4310 (this computer only). `Ctrl+C` stops it. Python 3.10+ and a browser with WebGL are needed.

Any option of the table below can be added: `start.cmd --official <lang.u> --rebuild`. The data folder is saved in
`work/config.json`; `--data` or `GCG_DATA` overrides it. To run the server without the launcher:
`python tools/story-editor/story_editor.py --data <game data folder> --open` (needs UnityPy installed).
The first start reads the bundles (a few seconds) and keeps the result in `work/cache`.

| Option | Meaning |
|---|---|
| `--lang FILE` | text table to show and to patch (default: `<data>/lang.u`) |
| `--official FILE` | an official English `lang.u`, or an `.obb` / `.apk` / `.zip` that holds `assets/lang.u`. Give it more than once for more tables. |
| `--source FILE` | the Chinese table shown next to the English: the release APK of this project (`GCG-Offline-v<version>.apk`, it holds `assets/_lang_bundle.bin`, the `zh_CN` table), a `lang.u`, or `ARCHIVE::MEMBER`. Default: `_lang_bundle.bin` of the data folder or of `--archive`, when there is one. |
| `--archive FILE` | `.obb` or `.zip` with `assets/<path>`; used for every file the data folder does not have |
| `--stage-calls FILE` | the stage call list of the phone build (`stage-message-calls.json`, from `stage_message_calls.py` of the offline checkout on the phone's `map/`, `setting.u`, `lang.u`): the stage talk as the phone build shows it (see Stage talk) |
| `--gcg1 FILE` | the text file of the 2017 client 少女咖啡枪 1.12.1 (`gcg1-text.json` of `gcg1.py extract` in the offline checkout): shows the **GCG-1** tab |
| `--gcg1-en FILE` | the machine translation of that text (`translation-en.json` of `gcg1.py translate`) |
| `--gcg1-official FILE` | the English of the later game for the same Chinese lines (`official-en.json` of `gcg1.py match`) |
| `--gcg1-art DIR` | the pictures of that client (`dist/gcg1/art` of `gcg1.py art`): talk backgrounds, CGs and the Live2D characters with their expressions |
| `--port N` | default 4310 |
| `--rebuild` | read the data again |
| `--export` | write the export (see Data) and exit |

## What it shows

- **Main story**: chapters and stages from `map/chapter.txt` in `setting.u` (normal mode; hard mode and the third
  mode have no story), with the scene before and after each stage, plus the interludes of the in-game story archive
  (`guide/riki.txt`, type 6).
- **Event stories**: the events of the story archive, in the archive's order, with the archive's titles.
  "hidden in EN" marks an event that the English archive hides.
- **Stage talk** ("During the stage" under a stage): the lines with an avatar that the game shows while a stage is
  played. Source: `language/ignore/storymsg.asset` (`_StoryMsg` keys) and `language/ignore/girlmsg.txt` (`_GirlMsg`
  keys) of `setting.u`. A key `Level<chapter>_<stage>_<n>` belongs to main stage chapter-stage; `n` is the trigger
  number in the stage (taken from the key names and the text). In the game the stage state machines (PlayMaker, in
  `map/level*.u`) show them: action `Game_ShowStoryMessage` for StoryMsg, `Game_ShowMessage` for GirlMsg. Stage talk
  of other stages (events, bosses, modes, and stages that the stage map no longer has) is in **Event stories**,
  group "Stage talk of other stages".
  - Each GirlMsg row shows the one text of its `Msg` column. The stage 1-0 (tutorial) rows `NewLevel1_0_<n>` hold
    the texts `Level1_0_<n>.Msg_new`.
  - GirlMsg rows with text in no table and no released version (EN 1.0.2 to 1.0.9, JP 1.1.14, CN 0.1.3) are shown
    as "(tip, no text in any version)", tag "No text".
  - With `--stage-calls` the stage talk is shown as the phone build shows it (its recipe
    `patch_stage_talk_placeholders.py`): a StoryMsg key that a stage calls with no row is shown as
    "<key> (added by the phone build)" with the text key `_StoryMsg.<key>.1.Content`, a GirlMsg key with no row as
    "<key> (tip, added by the phone build)" with `_GirlMsg.<key>.Msg`; a line with no text shows the phone build's
    text "MESSAGE NOT FOUND [<key>]" (tag "No text") until it is edited. Rows that no stage calls are not under their
    stage: they are in **Event stories**, "Stage talk of other stages", "No stage calls these". The call list is a
    scan of the stage state machines that does not decode the parameter order (`[INFER]`).
  - The speaker is known only by the avatar. Its name is, in this order: the girl of a girl icon; the player
    (HeadIconName.txt "主角"); the phone contact with that face; the `ui.*` text whose Chinese is the HeadIconName name;
    the boss name of that icon (`BossIcon_small` + `Name` of a boss table); "Unknown" (the phone's name for a
    contact with no face) for the rest.
- **Phone**: the private chats (`phonemsg/letterinfo.txt` and `letterinfonew.txt`) and the moments
  (`phonemsg/bbsinfo.txt`), by contact. The list shows the first line and, when the trigger table says so, when the
  game sends it (after a stage, at an affection level, after another chat). **View** shows the whole conversation:
  at a reply the manager picks, the lines that follow each reply are shown side by side, with "back to the
  conversation" where a branch joins the main line again and "the conversation ends" where it stops. A moment shows
  the post, the replies, and the texts the manager can pick from (the replies after a pick are the same for every
  pick). `playername` in a line is the player's name. Stickers (lines whose table value is a picture path) show as
  pictures and are not edited. The branch rules are the game's own (`PhoneMsgLogic`, `phonemsglogic.lua`).
- **Unlisted**: scripts in the `main*` and `activity*` script folders that neither table lists.
- **Play** runs the scene script (`com.u`, `cartoon/<scene>.txt`): scene title, speaker, text, choices and branches,
  with the pictures the script shows. **Script** lists all lines of the scene. Double-click a script line to play
  from it.
- **Chinese** (with `--source`): the EN / CN switch in the top bar (key `L`) plays the scene, the stage talk, the chat
  or the moment in English or in the Chinese original, with Chinese speaker names; a line with no Chinese stays
  English. Script shows the Chinese as a
  second column, and the Line panel shows it above the text box.
- Pictures are layers with the script's stacking order, zoom, position and pan time. Three checkboxes switch them:
  **backgrounds**, **CG and pictures** (CG illustrations, card art, boss and NPC art, overlays) and **characters**
  (Live2D models).
- **GCG-1** (with `--gcg1`): every text of the 2017 client, in the game's own order: the main story (scene before
  and after each stage, and the lines during a stage), the chapter and stage texts, the girl stories, the cafe, the
  special stories, the in-stage lines, then the UI, item, skill and character tables, the other tables, the Lua and
  C# strings, the UI screens, and last the developer notes that the game does not show. A line shows its English:
  a saved edit, else the later game's English for the same Chinese line (tag Original English), else the machine
  translation (tag Machine), else the Chinese (tag Untranslated); the Chinese is always shown with it. Edits of
  GCG-1 lines stay in `work/edits.json`: `gcg1.py patch` writes them into the English APK copy; Export skips them.
  With `--gcg1-art`, the talk scenes show their backgrounds, CGs and characters (left, middle, right) in the
  expression of each line; the 2017 client's own Live2D runtime computed those poses (`gcg1.py art`). No motion and
  no clipping masks.

Not shown: character motions and expressions, effects, voice, music and video (music and video show as a cue name).

How a line gets its text: a script line is `call set_speaker_and_play1 (<speaker>, mytext, <key>)`, and `<key>` is
looked up in the language table of `lang.u` (one `FileLangContent` object with a key array and a value array).

## Tags

The tool sets the tag from the text; the page only shows it. A saved text gets its new tag at once.

- **Original English**: the text equals the text of an official table (`--official`), also after an edit.
- **Machine translated**: the text is English but is not in an official table.
- **Human translated**: the text was changed in this tool and is not an official text.
- **Not translated** / **No text**: the line holds Chinese or Japanese, or the script names a key that has no text.
- **No tag**: no official table was given, so the tool cannot tell original from machine translated text.

When the `--source` table has no Chinese for a line (or no `--source` is given), the Chinese value of the shown table
or of an `--official` table is the Chinese line; the Line panel names the file it comes from.

## Characters need the Live2D runtime

The models are Live2D Cubism 3 files (`l2d/girlNN/l2dNN.u`). The page draws them with the official Live2D Cubism
Core. Live2D's licence does not allow that file in a public repository, so put it here yourself:

    tools/story-editor/work/vendor/live2dcubismcore.min.js
    (from https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js)

`start.py` offers to download it on the first run (your choice is remembered in `work/config.json`). Without the
file the tool works, and the characters checkbox does nothing.

- Characters are drawn once in their default pose, with the eyes open, at the script's position and size. The
  **size** and **height** sliders correct the placement (the screen mapping is a guess: one model unit = scale/10 of
  the screen height).
- **Model repair.** The model files of the game hold about 6 to 14 values each that cannot be right (a flag that is
  13, a begin index outside its table, a count that runs into the next slice, a triangle index beyond its mesh). The
  current runtime crashes or hangs on them. `moc3_repair.py` works out the right value from the redundancy of the
  format (a begin index is the end of the slice before it; an object has one keyform for every combination of the
  keys of its parameters) and fixes the copy in the cache, never the game file. The changes are listed in
  `work/cache/l2d/<model>/meta.json` (`repaired`). `python tools/story-editor/moc3_repair.py <in.moc3> [<out.moc3>]`
  runs it on one file.
- The runtime works in a web worker with a 12 s limit. When it still fails on a model, or the outfit is in no bundle,
  the nearest other outfit of the same character stands in (the tooltip of the character says so). Outfit 0 never
  stands in: it is the bare base body.

## Data

- The server reads the game data again when a file changes (checked on page load and when the page gets the focus),
  so a data update shows up without a restart. Edits are stored by text key and stay.
- Edits: `work/edits.json` (key, text, time). Nothing outside `work/` is written. Keep a copy of this file; it
  is the translator's work. Hand tags of older versions are dropped from it at start.
- **Export lang.u** writes `work/export/lang.u` (the text table with the edited lines; a line for a key with no text
  is added) and `work/export/story-edits.json`. The export is read back and compared before it is written. Use the
  file as `changes/lang.u` of an update (`docs/creating-updates.md`).
- Caches are in `work/cache` (scene data, pictures, models: about 5 to 20 MB per character model). Delete it at any
  time. `work/` is in `.gitignore`.

## What was tested

- English 1.0.9 data with the last official hot update: 818 scenes, 28,247 story lines; play, branches, edit, tags,
  search, export (read back: only the edited line differs); CG layers; the 25 most used character models.
- The `setting.u` and `lang.u` of the 0.1.3 APK together with the English `com.u`: the same 818 scenes load and the
  export holds 117,545 entries.
- Stage talk and phone (2026-11-29), English 1.0.9 data with the Chinese table of the 0.1.3 APK: 793 StoryMsg rows
  and 89 GirlMsg rows with text (152 have text in no table), every speaker named, 163 main stages with stage talk, 683
  private chats (every branch row follows its reply, every chat ends), 281 moments, stickers, EN / CN, edit,
  revert, search. The `setting.u` of the 0.1.3 APK: 793 StoryMsg rows, 241 GirlMsg rows, 683 chats, 287 moments.
- Not tested: the `com.u` and the data packs of 0.1.3, and the 162 less used character models.
