# GCG-1: the 2017 client

GCG-1 is the first Girl Cafe Gun client: 少女咖啡枪 1.12.1 (Qihoo CN build, with the Zhangfish offline mod).
These tools read **your own copy** of that APK. No file of the game is in this folder: no Chinese text, no
pictures, no audio. The one text file here is our own English translation (see "Our English" below), keyed by a hash
of each Chinese line.

The story editor (`tools/story-editor`) runs them for you: start it with `--gcg1-apk <your APK>` (or give the APK
when `start.py` asks), and the tab **GCG-1** shows every scene of the 2017 client with our English, its
pictures, music and Live2D characters. Without the APK the editor hides everything about GCG-1.

## Commands

`python tools/gcg1/gcg1.py <command> --help` shows every option. Packages: `python -m pip install -r tools/gcg1/requirements.txt`.
The button and label pictures use Windows' Bahnschrift font; without it the bundled Barlow (`fonts/`, SIL Open Font License, `fonts/OFL.txt`). Any other `.ttf`: `patch --font` or `GCG_FONT_PATH`.

| Command | What it does |
|---|---|
| `extract --apk A` | every text of the APK -> `gcg1-text.json` (scenes, tables, UI; about 30 s) |
| `match --zh Z --en E...` | English of the same Chinese line in the later game -> `official-en.json`. `Z`: a Chinese lang table (the Remake APK); `E`: English lang tables |
| `translate` | Chinese -> English with a local model (OpenAI API, resumable) -> `translation-en.json` |
| `patch --apk A` | an English copy of the APK: tables, Lua, UI prefabs, C# strings, from the files above and the story editor's edits; the LAN debug port of the mod (12345) is closed; the mod server's gold at login is 888880 (ten times 88888) and the Tickets order screen counts 10 tickets more (`--skip server` keeps the gold); signed with your own key (`--jdk`, `--build-tools`; `--no-sign`) |
| `check --apk P` | reads a patched APK again: what is still Chinese |
| `art --apk A` | talk backgrounds and CGs, music and event sounds (FSB5) and Live2D character poses -> `art/`. The poses need the .NET SDK 10 (`dotnet`): the helper in `l2d_dump/` runs the APK's own Live2D runtime |

Output folder: `GCG1_DIR`, else `tools/gcg1/work/` (ignored by git). Keep all output out of git: it is game data.

## Our English: the translation pack

`translations/gcg1-en.pack.json` holds our machine translation of 33,897 lines (92% of the Chinese lines of the
1.12.1 APK). It has no Chinese text: each English line is keyed by a salted hash of its Chinese line, the same way
`tools/story-pack` keeps the Railgun collab lines. Only a copy of the APK turns it back into a translation file:

```
python tools/gcg1/gcg1.py extract --apk <your APK>
python tools/gcg1/translation_pack.py unpack        # -> translation-en.json; your own lines stay
python tools/gcg1/translation_pack.py verify        # how much of your APK the pack covers
```

Maintainer: `translation_pack.py pack` builds the pack from `translation-en.json`. It leaves out lines whose English
still holds Chinese and lines with an official English line (`official-en.json`).

Tests: `python -I tools/gcg1/test_translation_pack.py`.
