"""GCG2 patcher: the GCG2 asset pack + your Remake APK -> one update package that the game installs itself.

The GCG2 build changes game files: English pictures in place of Chinese ones, the English title, help pages,
cutscene text layout, recovered bundles, our Lua, tables and server. Game files cannot be on GitHub, so they come
as an asset pack (a separate download). This tool checks the pack against your copy of the Remake APK and writes a
standard `.gcgupdate` (docs/update-format.md), signed with your own key. The game's own Update screen installs it:
it verifies every file, keeps a rollback copy, and keeps your save.

  python tools/gcg2-patcher/gcg2_patch.py run --apk GCG-Offline-v0.1.3.apk --pack gcg2-assets-<release>.zip
         [--push] [--gcg1-apk <2017 APK> --jdk <JDK> --build-tools <Android build-tools>]

Subcommands: `check` (APK and pack only), `build` (writes the package), `push` (adb copy into the game folder),
`gcg1` (English copy of the 2017 client with tools/gcg1), `run` (check, build, then push and gcg1 when asked).
Standard library only. Writes only the package, your key (`work/key/`) and what tools/gcg1 writes.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gcg2_rsa as rsa  # noqa: E402

APP_ID = 'com.zirenmidori.gcg.offline'
PACK_FORMAT = 'gcg2-asset-pack'
PACK_KEY = HERE / 'gcg2-publisher.der'
WORK = HERE / 'work'
APK_MANIFEST = 'assets/gcg-release/manifest.json'
RELEASE_ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]{0,79}')
CHUNK = 1024 * 1024


class PatchError(Exception):
    pass


def json_bytes(value) -> bytes:
    """The exact manifest bytes of Remake's make_update.py."""
    return (json.dumps(value, separators=(',', ':'), ensure_ascii=True) + '\n').encode('utf8')


def resource(name: str) -> str:
    """Remake's make_update.resource(): the only paths an update may write."""
    if not name or not name.isascii() or any(c in name for c in '\\:') or any(ord(c) < 32 for c in name):
        raise PatchError('Unsafe resource path: ' + name)
    if any(p in ('', '.', '..') for p in name.split('/')):
        raise PatchError('Unsafe path components: ' + name)
    low = name.lower()
    if low.startswith(('.', 'gcg-server/', 'unity/', 'rendertextures/', 'updates/')) or '/.' in low \
            or 'state.json' in low:
        raise PatchError('Protected resource: ' + name)
    if name in ('version.data', 'Raw/pv_sound.txt') or name.endswith('.u') \
            or name.startswith('Raw/') and name.endswith('.mp4') \
            or name.startswith('AutoAudio/Android/') and name.endswith(('.bnk', '.wem')):
        return name
    raise PatchError('Unsupported resource namespace: ' + name)


def member_sha256(z: zipfile.ZipFile, name: str) -> tuple[str, int]:
    h, size = hashlib.sha256(), 0
    with z.open(name) as f:
        for chunk in iter(lambda: f.read(CHUNK), b''):
            h.update(chunk)
            size += len(chunk)
    return h.hexdigest(), size


# --- inputs -------------------------------------------------------------------------------------------------------

def read_apk(path: Path) -> dict:
    """The full manifest the APK embeds: the release its data is."""
    if not Path(path).is_file():
        raise PatchError('APK not found: %s' % path)
    try:
        with zipfile.ZipFile(path) as z:
            raw = z.read(APK_MANIFEST)
    except (zipfile.BadZipFile, KeyError):
        raise PatchError('%s is not a Remake APK (no %s). The GCG2 build runs on GirlCafeGun-Remake, '
                         'package %s.' % (path, APK_MANIFEST, APP_ID))
    manifest = json.loads(raw)
    if manifest.get('packageName') != APP_ID:
        raise PatchError('%s is package %s, not %s' % (path, manifest.get('packageName'), APP_ID))
    return {'manifest': manifest, 'sha256': hashlib.sha256(raw).hexdigest(),
            'files': {r['path']: r for r in manifest['files']}}


def open_pack(path: Path, key: Path = PACK_KEY) -> tuple[zipfile.ZipFile, dict]:
    """Open the pack and check that our publisher signed its pack.json."""
    if not Path(path).is_file():
        raise PatchError('Asset pack not found: %s' % path)
    try:
        z = zipfile.ZipFile(path)
    except zipfile.BadZipFile:
        raise PatchError('%s is not a zip file' % path)
    names = set(z.namelist())
    for need in ('pack.json', 'pack.sig'):
        if need not in names:
            z.close()
            raise PatchError('%s is not a GCG2 asset pack (no %s)' % (path, need))
    raw, sig = z.read('pack.json'), z.read('pack.sig')
    trusted = Path(key).read_bytes()
    if not rsa.verify(raw, sig, rsa.parse_public_der(trusted)):
        z.close()
        raise PatchError('The pack signature does not match the GCG2 publisher key (%s, fingerprint %s). '
                         'The pack was changed or is not ours.' % (key, rsa.fingerprint(trusted)))
    pack = json.loads(raw)
    if pack.get('format') != PACK_FORMAT or pack.get('formatVersion') != 1:
        z.close()
        raise PatchError('Unknown pack format %r version %r: get a newer patcher' %
                         (pack.get('format'), pack.get('formatVersion')))
    return z, pack


def check(apk: dict, z: zipfile.ZipFile, pack: dict, deep: bool = True) -> dict:
    """The pack fits this APK, and every file in it is the file the signed list names."""
    base = pack['base']
    if apk['sha256'] != base['manifestSha256']:
        raise PatchError('This pack is for Remake data release %s; your APK holds release %s. Use the Remake %s APK '
                         '(or the GCG2 APK) with this pack.' % (base['releaseId'], apk['manifest'].get('releaseId'),
                                                               base['releaseId']))
    names = set(z.namelist())
    problems = []
    for row in pack['files']:
        path = resource(row['path'])
        stock = apk['files'].get(path)
        if (stock or {}).get('sha256') != row.get('baseSha256'):
            problems.append('%s: the APK lists another stock file' % path)
        member = 'files/' + path
        if member not in names:
            problems.append('%s: missing from the pack' % path)
        elif deep:
            digest, size = member_sha256(z, member)
            if (digest, size) != (row['sha256'], row['size']):
                problems.append('%s: damaged (sha256 %s, %d bytes)' % (path, digest[:12], size))
    server = pack.get('serverPayload')
    if server:
        if server['entry'] not in names:
            problems.append('server payload missing from the pack')
        elif deep and member_sha256(z, server['entry']) != (server['sha256'], server['size']):
            problems.append('server payload damaged')
    if problems:
        raise PatchError('Pack check failed:\n  ' + '\n  '.join(problems))
    return {'release': pack['releaseId'], 'base': base['releaseId'], 'files': len(pack['files']),
            'bytes': sum(r['size'] for r in pack['files']), 'serverPayload': bool(server)}


# --- key and package ----------------------------------------------------------------------------------------------

def user_key(folder: Path) -> tuple[dict, bytes, bool]:
    folder = Path(folder)
    private = folder / 'private-key.json'
    made = not private.exists()
    if made:
        rsa.save_private(rsa.generate(), private)
    key = rsa.load_private(private)
    der = rsa.public_der(key)
    (folder / 'publisher.der').write_bytes(der)
    return key, der, made


def build(z: zipfile.ZipFile, pack: dict, out: Path, key: dict, der: bytes, base_release: str | None = None,
          release_id: str | None = None) -> dict:
    base_release = base_release or pack['base']['releaseId']
    release_id = release_id or pack['releaseId']
    for value in (base_release, release_id):
        if not RELEASE_ID.fullmatch(value):
            raise PatchError('Invalid release id: %r' % value)
    if base_release == release_id:
        raise PatchError('The game already runs release %s: nothing to install. Pass --release-id to rebuild it '
                         'under a new name.' % release_id)
    files = [{'path': resource(r['path']), 'size': r['size'], 'sha256': r['sha256']}
             for r in sorted(pack['files'], key=lambda r: r['path'])]
    server = pack.get('serverPayload')
    if server:
        with zipfile.ZipFile(z.open(server['entry'])) as payload:
            if any(r.filename.lower().startswith(('data/', 'logs/')) or 'state.json' in r.filename.lower()
                   for r in payload.infolist()):
                raise PatchError('Server payload contains private state')
        server = {k: server[k] for k in ('entry', 'size', 'sha256', 'expandedSize', 'entries')}
    manifest = {'schemaVersion': 1, 'kind': 'delta', 'packageName': APP_ID, 'releaseId': release_id,
                'baseReleaseId': base_release, 'minApkVersionCode': pack['minApkVersionCode'], 'files': files,
                'remove': [], 'packs': [], 'serverPayload': server, 'apk': None}
    raw = json_bytes(manifest)
    signature = rsa.sign(raw, key)
    if not rsa.verify(raw, signature, rsa.parse_public_der(der)):
        raise PatchError('Signature self-check failed')
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    part = out.with_name(out.name + '.part')
    try:
        with zipfile.ZipFile(part, 'w', compression=zipfile.ZIP_STORED, allowZip64=True) as o:
            for row in files:
                copy_member(z, 'files/' + row['path'], o, row['sha256'])
            if server:
                copy_member(z, server['entry'], o, server['sha256'])
            o.writestr(zipfile.ZipInfo('manifest.json', (2026, 1, 1, 0, 0, 0)), raw, zipfile.ZIP_DEFLATED)
            o.writestr(zipfile.ZipInfo('manifest.sig', (2026, 1, 1, 0, 0, 0)), signature)
            o.writestr(zipfile.ZipInfo('publisher.der', (2026, 1, 1, 0, 0, 0)), der)
        part.replace(out)
    finally:
        if part.exists():
            part.unlink()
    return {'package': str(out), 'size': out.stat().st_size, 'releaseId': release_id, 'baseReleaseId': base_release,
            'files': len(files), 'serverPayload': bool(server), 'fingerprint': rsa.fingerprint(der)}


def copy_member(z: zipfile.ZipFile, name: str, out: zipfile.ZipFile, sha256: str) -> None:
    h = hashlib.sha256()
    info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
    with z.open(name) as src, out.open(info, 'w', force_zip64=True) as dst:
        for chunk in iter(lambda: src.read(CHUNK), b''):
            h.update(chunk)
            dst.write(chunk)
    if h.hexdigest() != sha256:
        raise PatchError('%s changed while it was copied' % name)


# --- phone and GCG-1 ----------------------------------------------------------------------------------------------

def push(package: Path, adb: str = 'adb', serial: str | None = None) -> str:
    """Copy the package into the game's own update folder (Update > Updates in game folder lists it)."""
    exe = shutil.which(adb) or adb
    folder = '/sdcard/Android/data/%s/files/updates' % APP_ID
    base = [exe] + (['-s', serial] if serial else [])

    def run(*args):
        r = subprocess.run(base + list(args), capture_output=True, text=True)
        if r.returncode:
            raise PatchError('adb %s failed: %s' % (' '.join(args), (r.stderr or r.stdout).strip()))
        return r.stdout

    run('shell', 'mkdir -p %s' % folder)
    run('push', str(package), '%s/%s' % (folder, Path(package).name))
    return '%s/%s' % (folder, Path(package).name)


def gcg1(apk: Path, extra: list[str], python: str = sys.executable) -> str:
    """English copy of the 2017 client: tools/gcg1 extract, our translation pack, patch."""
    tools = HERE.parent / 'gcg1'
    if not (tools / 'gcg1.py').exists():
        raise PatchError('tools/gcg1 not found next to this tool')
    steps = [[python, str(tools / 'gcg1.py'), 'extract', '--apk', str(apk)],
             [python, str(tools / 'translation_pack.py'), 'unpack'],
             [python, str(tools / 'gcg1.py'), 'patch', '--apk', str(apk)] + extra]
    for step in steps:
        print('> ' + ' '.join(step[1:]), flush=True)
        if subprocess.run(step).returncode:
            raise PatchError('GCG-1 step failed: %s' % ' '.join(step[1:3]))
    return 'apk/GCG1-1.12.1-en.apk in the GCG-1 folder (GCG1_DIR, else tools/gcg1/work)'


# --- command line -------------------------------------------------------------------------------------------------

STEPS = """
On the phone:
  1. Open Girl Cafe Gun and wait for the title screen.
  2. Tap Update, then "Updates in game folder" (or "Choose update file" when you copied the package yourself).
  3. Check the fingerprint (%s), then tap "Trust once and apply".
  The game restarts with the update. Your save stays.
"""


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest='cmd', required=True)

    def inputs(s, pack=True):
        s.add_argument('--apk', type=Path, required=True, help='your Remake APK (GCG-Offline-v0.1.3.apk) or the GCG2 APK')
        if pack:
            s.add_argument('--pack', type=Path, required=True, help='the GCG2 asset pack (gcg2-assets-<release>.zip)')
            s.add_argument('--pack-key', type=Path, default=PACK_KEY, help='public key that signed the pack')

    def output(s):
        s.add_argument('--out', type=Path, help='package to write (default: work/<release>.gcgupdate)')
        s.add_argument('--key-dir', type=Path, default=WORK / 'key', help='your signing key (made on first use)')
        s.add_argument('--base-release', help='release the game runs now (default: the stock release of the pack). '
                                              'After an earlier GCG2 pack: its release id')
        s.add_argument('--release-id', help='name of the new release (default: the pack release)')

    def phone(s):
        s.add_argument('--adb', default='adb', help='adb executable')
        s.add_argument('--serial', help='adb device serial')

    def old(s):
        s.add_argument('--gcg1-apk', type=Path, help='your 2017 client (少女咖啡枪 1.12.1): also make its English copy')
        s.add_argument('--jdk', help='JDK folder, for signing the GCG-1 copy')
        s.add_argument('--build-tools', help='Android build-tools folder (zipalign, apksigner), for the GCG-1 copy')
        s.add_argument('--gcg1-no-sign', action='store_true', help='leave the GCG-1 copy unsigned')

    c = sub.add_parser('check', help='check the APK and the pack')
    inputs(c)
    c.add_argument('--quick', action='store_true', help='skip the sha256 of every file')
    b = sub.add_parser('build', help='write the .gcgupdate')
    inputs(b)
    output(b)
    u = sub.add_parser('push', help='copy a .gcgupdate into the game folder with adb')
    u.add_argument('package', type=Path)
    phone(u)
    g = sub.add_parser('gcg1', help='English copy of the 2017 client')
    g.add_argument('--apk', dest='gcg1_apk', type=Path, required=True)
    g.add_argument('--jdk')
    g.add_argument('--build-tools')
    g.add_argument('--gcg1-no-sign', action='store_true')
    r = sub.add_parser('run', help='check, build, then push and GCG-1 when asked')
    inputs(r)
    output(r)
    r.add_argument('--push', action='store_true', help='copy the package to the phone with adb')
    phone(r)
    old(r)
    a = p.parse_args(argv)

    try:
        if a.cmd == 'push':
            print('Copied to ' + push(a.package, a.adb, a.serial))
            return 0
        if a.cmd == 'gcg1':
            print('GCG-1 English APK: %s' % gcg1(a.gcg1_apk, gcg1_args(a)))
            return 0
        apk = read_apk(a.apk)
        z, pack = open_pack(a.pack, a.pack_key)
        with z:
            print('Checking %d files of pack %s against your APK...' % (len(pack['files']), pack['releaseId']),
                  flush=True)
            report = check(apk, z, pack, deep=not getattr(a, 'quick', False))
            print('Pack OK: release %(release)s for stock release %(base)s, %(files)d files, %(bytes)d bytes, '
                  'server payload: %(serverPayload)s' % report)
            if a.cmd == 'check':
                return 0
            key, der, made = user_key(a.key_dir)
            if made:
                print('New signing key in %s. Keep it: the next packages need the same key to show the same '
                      'fingerprint.' % a.key_dir)
            out = a.out or WORK / ('%s.gcgupdate' % (a.release_id or pack['releaseId']))
            result = build(z, pack, out, key, der, a.base_release, a.release_id)
        print(json.dumps(result, indent=2))
        if a.cmd == 'run' and a.push:
            print('Copied to ' + push(Path(result['package']), a.adb, a.serial))
        print(STEPS % result['fingerprint'])
        if a.cmd == 'run' and a.gcg1_apk:
            print('GCG-1 English APK: %s' % gcg1(a.gcg1_apk, gcg1_args(a)))
        return 0
    except PatchError as e:
        print('ERROR: %s' % e, file=sys.stderr)
        return 1


def gcg1_args(a) -> list[str]:
    extra = []
    if a.jdk:
        extra += ['--jdk', a.jdk]
    if a.build_tools:
        extra += ['--build-tools', a.build_tools]
    if a.gcg1_no_sign:
        extra.append('--no-sign')
    return extra


if __name__ == '__main__':
    sys.exit(main())
