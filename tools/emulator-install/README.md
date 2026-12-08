# Emulator install (MuMu Player 12)

Installs Girl Cafe Gun Re:make on the MuMu Player 12 Android emulator on a Windows PC. No root, no phone.
Status: tested with a fake emulator only. Not yet seen running on a real MuMu.

## What you need

- MuMu Player 12, running, with an **Android 12** instance (it runs ARM apps; the game's local server needs ARM).
  ADB is on by default (Settings > Other).
- Python 3.8 or newer.
- The game APK. It must have the boot inbox (the fork's builds do) if you also apply update packages.
- Optional: offline data updates (`.gcgupdate`) that match the APK's signer.
- About 8 GB free inside the emulator, and internet for the first data download (5.5 GB).

## Use

1. Put the APK in this folder. Put the `.gcgupdate` files, if any, in a `packages` folder here.
2. Start MuMu Player 12, then double-click `install.cmd`.
3. When the game asks "Download game data?" in the MuMu window, tap **Download**. The tool waits for it.
4. The tool restarts the game until every update is applied (each start applies up to 64), then leaves the game
   open.

From a terminal:

```
python emulator_install.py --apk GirlCafeGun.apk --packages packages
python emulator_install.py --dry-run --packages packages     # plan only, changes nothing
python emulator_install.py status                            # what is on the emulator
python emulator_install.py --device 127.0.0.1:16416 ...      # second MuMu instance
python emulator_install.py --clean --confirm WIPE --apk ...  # uninstall first: deletes the emulator save
```

## How it works

- It connects only to emulator routes (`127.0.0.1:<port>`, `localhost:<port>`, `emulator-<port>`), so a phone on USB
  or Wi-Fi is never touched. MuMu's ports: 16384, then +32 for each more instance.
- adb: from PATH, MuMu's install folder or Android platform-tools; else `--adb <path>`.
- Packages: it reads each package's `releaseId` and `baseReleaseId` and copies only the chain that leads to
  `--target` (default: the newest release the folder makes) into
  `Android/data/com.zirenmidori.gcg.offline/files/updates/auto`. The game checks every signature itself and writes
  `updates/auto/last-boot.json` after each start; the tool reads it.
- An APK without the boot inbox: the packages stay in `updates/auto`. Import them in the game with
  **Update > Choose update file**.

Tests (no emulator needed): `python test_emulator_install.py`
