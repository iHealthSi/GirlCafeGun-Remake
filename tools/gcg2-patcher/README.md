# GCG2 patcher

The GCG2 build changes game files: English pictures where the Remake data has Chinese ones, the English title,
English help pages, story cutscene text that fits the screen, recovered bundles (theme songs), and our Lua, tables
and server. Game files cannot be on GitHub. They come as a separate download, the **GCG2 asset pack**
(`gcg2-assets-<release>.zip`). This tool checks the pack against your APK and writes one update package
(`.gcgupdate`). The game installs that package itself, with its **Update** screen.

## What you need

| Input | Required | Notes |
|---|---|---|
| Remake APK, data release 0.1.3 | yes | `GCG-Offline-v0.1.3.apk`, or the GCG2 APK of the same release. Install it, open it once and let it download its data |
| GCG2 asset pack | yes | `gcg2-assets-<release>.zip`, from the place the GCG2 maintainer names |
| Python 3.10 or newer | yes | the standard library is enough |
| adb | only for `--push` | else copy the package to the phone yourself |
| GCG-1 APK (少女咖啡枪 1.12.1, 2017) | no | `--gcg1-apk`: also makes the English copy of the old client with [tools/gcg1](../gcg1/README.md) (needs a JDK and Android build-tools) |

The pack is made for one data release. The tool stops when your APK holds another release and names the release
the pack needs.

## Run

```
python tools/gcg2-patcher/gcg2_patch.py run --apk GCG-Offline-v0.1.3.apk --pack gcg2-assets-gcg2-0.1.3-122.zip --push
```

1. The tool checks the pack: our signature on its file list (`gcg2-publisher.der`), the stock file each entry
   replaces, and the SHA-256 of every file.
2. It writes `work/<release>.gcgupdate`, signed with your own key. The first run makes the key in `work/key/`.
   Keep that folder: later packages signed with the same key show the same fingerprint.
3. `--push` copies the package to `Android/data/com.zirenmidori.gcg.offline/files/updates/` over adb. Without
   `--push`, copy it to the phone yourself.
4. On the phone: open the game, tap **Update**, then **Updates in game folder** (or **Choose update file**).
   Check that the fingerprint is the one the tool printed, and tap **Trust once and apply**. The game restarts
   with the update. Your save stays. The updater keeps a copy of every file it replaces, so an interrupted update
   rolls back.

Other commands: `check` (checks only), `build` (no phone), `push <package>`, `gcg1 --apk <2017 APK>`.
`python tools/gcg2-patcher/gcg2_patch.py <command> --help` lists the options.

## A newer pack over an older one

After you install a pack, the game's data release is the pack's release (for example `gcg2-0.1.3-122`). For the
next pack, pass that release: `--base-release gcg2-0.1.3-122`. The package always holds every changed file, so it
works from the stock release and from every earlier pack.

## What the pack is not

- Not the APK. Some GCG2 changes live in the APK (the English intro pictures, raw pad axes, the boot-time update
  inbox). A data update cannot change the APK.
- Not a save. Saves are never in a pack or a package.

Tests: `python -I tools/gcg2-patcher/test_gcg2_patch.py`.
