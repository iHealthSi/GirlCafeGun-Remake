"""Install Girl Cafe Gun Re:make on an Android emulator (MuMu Player 12 first) from a Windows PC, with no root.

  python emulator_install.py --apk GirlCafeGun.apk                 install, download the game data, start
  python emulator_install.py --apk GirlCafeGun.apk --packages DIR  ... and apply the .gcgupdate packages in DIR
  python emulator_install.py --dry-run --packages DIR              show the emulator and the plan; change nothing
  python emulator_install.py status                                what is installed on the emulator

Steps:
1. Emulator: MuMu Player 12 must be running. The tool connects to its adb ports (127.0.0.1:16384, +32 for each more
   instance) and uses only an emulator route (127.0.0.1:<port>, localhost:<port>, emulator-<port>), so a phone on
   USB is never touched. The emulator must run ARM apps (the game's local server is ARM only).
2. APK: installed when the game is missing (or with --reinstall). An APK with another signer cannot replace the
   installed one: --clean uninstalls first, which deletes the game's save on the emulator.
3. Packages (optional): offline data updates (.gcgupdate) go into the game's boot inbox
   (Android/data/<package>/files/updates/auto). Only the chain that leads to --target (default: the newest release
   the folder makes) is copied. The game checks each signature itself.
4. Start: the game opens on the emulator. On a fresh install it asks to download the data (about 5.5 GB; keep
   8 GB free): tap Download in the emulator window. Then it applies the inbox, up to 64 packages per start, and
   writes updates/auto/last-boot.json. The tool restarts the game until the target release is installed.

Needs: Python 3.8+, adb (found on PATH, in MuMu's install folder or Android platform-tools; else --adb), and an APK
with the boot inbox (the fork's builds). Without the inbox the packages stay in updates/auto: import them in the game
with Update > Choose update file.
"""
from __future__ import annotations

import argparse, glob, hashlib, json, os, re, shlex, shutil, subprocess, sys, time, zipfile
from pathlib import Path

PACKAGE = 'com.zirenmidori.gcg.offline'
BOOT = 'com.yricky.gcg2.embedded.BootActivity'
SUFFIX = '.gcgupdate'
EMULATOR = re.compile(r'^((127\.0\.0\.1|localhost):\d+|emulator-\d+)$')
MUMU_PORTS = (16384, 16416, 16448, 16480, 7555)
ARM = ('arm64-v8a', 'armeabi-v7a')
RELEASE_ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]{0,79}')
q = shlex.quote


class Stop(Exception):
    """A reason to stop, said to the user without a traceback."""


def say(text):
    print('emulator_install: ' + text, flush=True)


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()


def find_adb(given=None):
    if given:
        if not Path(given).is_file():
            raise Stop('adb not found: %s' % given)
        return given
    found = shutil.which('adb')
    if found:
        return found
    roots = [os.environ.get(k) for k in ('ProgramFiles', 'ProgramFiles(x86)')] + ['D:\\Program Files']
    patterns = ['Netease\\*\\shell\\adb.exe', 'Netease\\*\\nx_main\\adb.exe', 'Netease\\*\\nx_device\\*\\shell\\adb.exe']
    for root in filter(None, roots):
        for pattern in patterns:
            hits = sorted(glob.glob(os.path.join(root, pattern)))
            if hits:
                return hits[0]
    for path in ('C:\\platform-tools\\adb.exe',
                 os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Android', 'Sdk', 'platform-tools', 'adb.exe')):
        if Path(path).is_file():
            return path
    raise Stop('adb not found. Pass --adb <path to adb.exe> (MuMu ships one in its install folder, '
               'for example ...\\Netease\\MuMuPlayer-12.0\\shell\\adb.exe)')


class Device:
    """One adb route. Every call names it with -s, so no other device is reached."""

    def __init__(self, adb, serial):
        self.adb, self.serial = adb, serial
        self.external = '/sdcard/Android/data/%s/files' % PACKAGE
        self.inbox = self.external + '/updates/auto'

    def adb_call(self, args, timeout=120):
        r = subprocess.run([self.adb, '-s', self.serial] + list(args), capture_output=True, text=True,
                           encoding='utf-8', errors='replace', timeout=timeout)
        return r.returncode, r.stdout or '', r.stderr or ''

    def shell(self, command, timeout=120):
        code, out, err = self.adb_call(['shell', command + '; echo __rc=$?'], timeout)
        m = re.search(r'__rc=(\d+)\s*$', out)
        return (int(m.group(1)) if m else (code or 1)), (out[:m.start()] if m else out), err

    def getprop(self, name):
        return self.shell('getprop ' + name)[1].strip()

    def apk_installed(self):
        rc, out, _ = self.shell('pm path ' + PACKAGE)
        return rc == 0 and 'package:' in out

    def install(self, apk):
        code, out, err = self.adb_call(['install', '-r', str(apk)], timeout=1800)
        if code or 'Success' not in out:
            raise Stop('APK install failed: %s\nAnother signer installed? Run again with --clean --confirm WIPE '
                       '(deletes the save on the emulator).' % (err or out).strip()[-300:])

    def uninstall(self):
        self.adb_call(['uninstall', PACKAGE], timeout=300)

    def listing(self):
        rc, out, _ = self.shell('ls -1 %s 2>/dev/null' % q(self.inbox))
        return [l.strip() for l in out.splitlines() if l.strip()] if rc == 0 else []

    def push_package(self, path):
        """Copy under a name the game ignores, compare sha256, then rename into the inbox."""
        part, target = '%s/.%s.part' % (self.inbox, path.name), '%s/%s' % (self.inbox, path.name)
        rc, out, err = self.shell('mkdir -p %s' % q(self.inbox))
        if rc:
            raise Stop('cannot make %s: %s' % (self.inbox, (err or out).strip()))
        code, out, err = self.adb_call(['push', str(path), part], timeout=1800)
        if code:
            raise Stop('adb push of %s failed: %s' % (path.name, (err or out).strip()))
        rc, out, _ = self.shell('sha256sum %s' % q(part))
        if rc or not out.split() or out.split()[0] != sha256(path):
            self.shell('rm -f %s' % q(part))
            raise Stop('the copy of %s on the emulator differs; removed it' % path.name)
        rc, out, err = self.shell('mv -f %s %s' % (q(part), q(target)))
        if rc:
            raise Stop('cannot move %s into the inbox: %s' % (path.name, (err or out).strip()))

    def remove_from_inbox(self, name):
        self.shell('rm -f %s' % q('%s/%s' % (self.inbox, name)))

    def last_boot(self):
        rc, out, _ = self.shell('cat %s 2>/dev/null' % q(self.inbox + '/last-boot.json'))
        try:
            return json.loads(out) if rc == 0 and out.strip() else None
        except ValueError:
            return None

    def clock_ms(self):
        rc, out, _ = self.shell('date +%s')
        if rc or not out.strip().isdigit():
            raise Stop('cannot read the emulator clock: %r' % out.strip())
        return int(out.strip()) * 1000

    def data_mb(self):
        rc, out, _ = self.shell('du -sm %s 2>/dev/null' % q(self.external))
        return out.split()[0] if rc == 0 and out.split() else '?'

    def data_ready(self):
        """version.data in place and no download or staging folder left [the launcher's own marker is private]."""
        rc, out, _ = self.shell('ls -a %s 2>/dev/null' % q(self.external))
        names = out.split() if rc == 0 else []
        return 'version.data' in names and not any(n.startswith('.gcg-') for n in names)

    def stop_game(self):
        self.shell('am force-stop ' + PACKAGE)

    def start_game(self):
        rc, out, err = self.shell('am start -n %s/%s' % (PACKAGE, BOOT))
        if rc or 'Error' in out:
            raise Stop('cannot start the game: ' + (err or out).strip())


def connect(adb, wanted, refuse):
    """The emulator to use: --device, else the one emulator route after a connect to MuMu's ports."""
    def adb_text(*args):
        r = subprocess.run([adb] + list(args), capture_output=True, text=True, timeout=60)
        return (r.stdout or '') + (r.stderr or '')
    if wanted and not EMULATOR.match(wanted):
        raise Stop('%s is not an emulator route (127.0.0.1:<port>, localhost:<port>, emulator-<port>)' % wanted)
    for route in ([wanted] if wanted else ['127.0.0.1:%d' % p for p in MUMU_PORTS]):
        if not route.startswith('emulator-'):
            adb_text('connect', route)
    listed = [l.split('\t')[0] for l in adb_text('devices').splitlines() if l.endswith('\tdevice')]
    routes = [s for s in listed if EMULATOR.match(s) and (not wanted or s == wanted)]
    if not routes:
        raise Stop('no emulator answers. Start MuMu Player 12 and check that ADB is on (MuMu: Settings > Other); '
                   'with several instances pass --device 127.0.0.1:<port> (MuMu Multi-instance shows the port)')
    if len(routes) > 1:
        raise Stop('several emulators answer: %s. Pass --device' % ', '.join(routes))
    dev = Device(adb, routes[0])
    serial = dev.getprop('ro.serialno')
    if serial and serial in refuse:
        raise Stop('%s answers with serial %s, which --refuse-serial excludes' % (routes[0], serial))
    abis = dev.getprop('ro.product.cpu.abilist')
    if not any(a in abis.split(',') for a in ARM):
        raise Stop('%s runs no ARM apps (ABIs: %s). In MuMu Player 12 use an Android 12 instance; the game server '
                   'needs arm64-v8a or armeabi-v7a' % (routes[0], abis or '?'))
    return dev, abis


def read_package(path):
    """(releaseId, baseReleaseId) of an offline data delta; Stop for anything the boot inbox refuses."""
    try:
        with zipfile.ZipFile(path) as z:
            names = set(z.namelist())
            if not {'manifest.json', 'manifest.sig'} <= names:
                raise Stop('%s is not a signed update package' % path.name)
            m = json.loads(z.read('manifest.json'))
    except (zipfile.BadZipFile, ValueError) as e:
        raise Stop('%s is not an update package: %s' % (path.name, e))
    if m.get('kind') != 'delta' or m.get('packs') or m.get('apk'):
        raise Stop('%s is not an offline data update (the boot inbox refuses it)' % path.name)
    for field in ('releaseId', 'baseReleaseId'):
        if not isinstance(m.get(field), str) or not RELEASE_ID.fullmatch(m[field]):
            raise Stop('%s: bad %s' % (path.name, field))
    return m['releaseId'], m['baseReleaseId']


def chain(folder, target=None):
    """[(releaseId, path)] from the root of the chain to `target` (default: the end of the longest chain)."""
    rows = {}
    for path in sorted(Path(folder).glob('*' + SUFFIX)):
        rid, base = read_package(path)
        if rid in rows:
            raise Stop('two packages make release %s: %s and %s' % (rid, rows[rid][1].name, path.name))
        rows[rid] = (base, path)
    if not rows:
        raise Stop('no %s files in %s' % (SUFFIX, folder))

    def walk(rid):
        steps = []
        while rid in rows:
            steps.append((rid, rows[rid][1]))
            rid = rows[rid][0]
            if len(steps) > len(rows):
                raise Stop('the packages in %s form a loop' % folder)
        return steps[::-1]
    if target:
        if target not in rows:
            raise Stop('no package in %s makes release %s' % (folder, target))
        return walk(target)
    return max((walk(rid) for rid in rows), key=len)


def wait_boot(dev, since, seconds, first):
    """last-boot.json of the start at `since`; None when the APK has no boot inbox or time runs out."""
    end, note, ready_since, inbox = time.time() + seconds, 0, None, False
    while time.time() < end:
        time.sleep(5)
        result = dev.last_boot()
        if result and isinstance(result.get('time'), int) and result['time'] >= since - 2000:
            return result
        inbox = inbox or bool(result)   # an older result: the APK has a boot inbox, so wait the whole time
        if first and time.time() - note > 120:
            say('waiting for the game data (tap Download in the emulator if it asks): %s MB' % dev.data_mb())
            note = time.time()
        if dev.data_ready() and not inbox:
            ready_since = ready_since or time.time()
            if time.time() - ready_since > 180:
                return None   # data is in place but no result: this APK has no boot inbox
        else:
            ready_since = None
    return None


def install(a, dev):
    steps = chain(a.packages, a.target) if a.packages else []
    target = steps[-1][0] if steps else None
    has_apk = dev.apk_installed() and not a.clean
    plan = {'device': dev.serial, 'clean': bool(a.clean), 'install apk': str(a.apk) if a.apk and (a.reinstall or not has_apk) else None,
            'packages': len(steps), 'MB': round(sum(p.stat().st_size for _, p in steps) / 2 ** 20),
            'target': target, 'first': steps[0][1].name if steps else None}
    if a.dry_run:
        print(json.dumps(plan, indent=2))
        return 0
    if a.clean:
        if a.confirm != 'WIPE':
            raise Stop('--clean uninstalls the game and deletes its save on the emulator: add --confirm WIPE')
        say('uninstalling the game (its save on the emulator is deleted)')
        dev.uninstall()
    if not has_apk or a.reinstall:
        if not a.apk:
            raise Stop('the game is not installed on the emulator: pass --apk <file>')
        say('installing %s' % Path(a.apk).name)
        dev.install(a.apk)
    dev.stop_game()
    if steps:
        waiting = set(dev.listing())
        for i, (rid, path) in enumerate(steps, 1):
            if path.name not in waiting:
                say('copy %d/%d %s' % (i, len(steps), path.name))
                dev.push_package(path)
    order = [rid for rid, _ in steps]
    report = dict(plan, boots=[])
    for boot in range(1, a.max_boots + 1):
        say('start %d of the game' % boot)
        since = dev.clock_ms()
        dev.stop_game()
        dev.start_game()
        result = wait_boot(dev, since, a.data_wait * 60 if boot == 1 else a.wait, boot == 1)
        if result is None:
            report['result'] = ('no boot result: the data is installed but this APK has no boot inbox, or it took '
                                'longer than the wait. Packages wait in %s: import them in the game with Update > '
                                'Choose update file' % dev.inbox) if steps else 'data installed; the game is running'
            print(json.dumps(report, indent=2))
            return 0 if not steps else 1
        after = result.get('after')
        report['boots'].append(dict({k: result.get(k) for k in ('before', 'after', 'stopped')},
                                    applied=len(result.get('applied') or []), failed=result.get('failed') or []))
        if after in order:   # packages at or before the installed release never apply: clear them out
            for rid, path in steps[:order.index(after) + 1]:
                if path.name in dev.listing():
                    dev.remove_from_inbox(path.name)
        if not steps or after == target:
            report['result'] = 'installed %s; the game is running' % after
            print(json.dumps(report, indent=2))
            return 0
        if after == result.get('before'):
            report['result'] = ('no package applied at release %s. Is it on the chain? See %s/last-boot.json and '
                                'updates/auto/failed' % (after, dev.inbox))
            print(json.dumps(report, indent=2))
            return 1
    report['result'] = 'not at %s after %d starts: run the tool again' % (target, a.max_boots)
    print(json.dumps(report, indent=2))
    return 1


def status(dev, abis):
    has_apk = dev.apk_installed()
    boot = dev.last_boot() if has_apk else None
    print(json.dumps({'device': dev.serial, 'model': dev.getprop('ro.product.model'), 'abis': abis,
                      'apkInstalled': has_apk, 'dataReady': dev.data_ready() if has_apk else False,
                      'lastBoot': boot, 'inbox': dev.listing() if has_apk else []}, indent=2))
    return 0


def parser():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('command', nargs='?', choices=('install', 'status'), default='install')
    p.add_argument('--apk', help='the game APK to install (needed when the game is not installed)')
    p.add_argument('--packages', help='folder of .gcgupdate offline data updates to apply')
    p.add_argument('--target', help='release to reach (default: the newest release the packages make)')
    p.add_argument('--device', help='emulator route, e.g. 127.0.0.1:16416 (default: MuMu ports %s)'
                   % ', '.join(map(str, MUMU_PORTS)))
    p.add_argument('--adb', help='path to adb.exe (default: PATH, MuMu folder, platform-tools)')
    p.add_argument('--reinstall', action='store_true', help='install the APK over the installed game (keeps the save)')
    p.add_argument('--clean', action='store_true', help='uninstall first: deletes the save on the emulator')
    p.add_argument('--confirm', default='', help='WIPE, with --clean')
    p.add_argument('--refuse-serial', action='append', default=[], help='never use a device with this ro.serialno')
    p.add_argument('--data-wait', type=int, default=240, help='minutes to wait for the first start (data download)')
    p.add_argument('--wait', type=int, default=900, help='seconds to wait for each later start')
    p.add_argument('--max-boots', type=int, default=4)
    p.add_argument('--dry-run', action='store_true', help='show the emulator and the plan; change nothing')
    return p


def main(argv=None):
    a = parser().parse_args(argv)
    try:
        if a.apk and not Path(a.apk).is_file():
            raise Stop('APK not found: %s' % a.apk)
        if a.packages and not Path(a.packages).is_dir():
            raise Stop('package folder not found: %s' % a.packages)
        dev, abis = connect(find_adb(a.adb), a.device, set(a.refuse_serial))
        say('emulator %s (%s), ABIs %s' % (dev.serial, dev.getprop('ro.product.model'), abis))
        return status(dev, abis) if a.command == 'status' else install(a, dev)
    except Stop as e:
        say(str(e))
        return 2


if __name__ == '__main__':
    sys.exit(main())
