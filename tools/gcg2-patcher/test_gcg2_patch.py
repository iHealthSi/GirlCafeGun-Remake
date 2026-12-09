"""Tests of the GCG2 patcher on small made-up APKs and packs: python -I tools/gcg2-patcher/test_gcg2_patch.py"""
from __future__ import annotations

import hashlib
import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gcg2_patch as gp  # noqa: E402
import gcg2_rsa as rsa  # noqa: E402

KEY = rsa.generate(1024)
OTHER = rsa.generate(1024)


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def make_apk(folder: Path, files: dict[str, bytes], release='0.1.3') -> Path:
    manifest = {'schemaVersion': 1, 'kind': 'full', 'packageName': gp.APP_ID, 'releaseId': release,
                'baseReleaseId': None, 'minApkVersionCode': 10141,
                'files': [{'path': p, 'size': len(b), 'sha256': sha(b), 'pack': 'data-000'} for p, b in files.items()]}
    path = folder / ('remake-%s.apk' % release)
    with zipfile.ZipFile(path, 'w') as z:
        z.writestr(gp.APK_MANIFEST, json.dumps(manifest))
        z.writestr('classes.dex', b'dex')
    return path


def payload(names=('dist/main.js',)) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        for n in names:
            z.writestr(n, 'x')
    return buf.getvalue()


def make_pack(folder: Path, apk: Path, files: dict[str, bytes], key=KEY, server: bytes | None = None,
              tamper: dict[str, bytes] | None = None, release='gcg2-0.1.3-9') -> Path:
    with zipfile.ZipFile(apk) as z:
        raw = z.read(gp.APK_MANIFEST)
    stock = {r['path']: r['sha256'] for r in json.loads(raw)['files']}
    pack = {'format': 'gcg2-asset-pack', 'formatVersion': 1, 'packageName': gp.APP_ID, 'releaseId': release,
            'minApkVersionCode': 10141,
            'base': {'releaseId': json.loads(raw)['releaseId'], 'manifestSha256': sha(raw)},
            'files': [{'path': p, 'size': len(b), 'sha256': sha(b), 'baseSha256': stock.get(p), 'kind': 'art'}
                      for p, b in files.items()],
            'serverPayload': None, 'touchedEver': sorted(files)}
    if server is not None:
        pack['serverPayload'] = {'entry': 'server/payload.zip', 'size': len(server), 'sha256': sha(server),
                                 'expandedSize': 1, 'entries': 1}
    body = gp.json_bytes(pack)
    path = folder / ('gcg2-assets-%s.zip' % release)
    with zipfile.ZipFile(path, 'w') as z:
        for p, b in files.items():
            z.writestr('files/' + p, (tamper or {}).get(p, b))
        if server is not None:
            z.writestr('server/payload.zip', server)
        z.writestr('publisher.der', rsa.public_der(key))
        z.writestr('pack.json', body)
        z.writestr('pack.sig', rsa.sign(body, key))
    return path


class RsaTest(unittest.TestCase):
    def test_sign_verify_and_der(self):
        der = rsa.public_der(KEY)
        pub = rsa.parse_public_der(der)
        self.assertEqual((pub['n'], pub['e']), (KEY['n'], KEY['e']))
        sig = rsa.sign(b'manifest', KEY)
        self.assertTrue(rsa.verify(b'manifest', sig, pub))
        self.assertFalse(rsa.verify(b'manifest!', sig, pub))
        self.assertFalse(rsa.verify(b'manifest', sig, rsa.parse_public_der(rsa.public_der(OTHER))))
        self.assertFalse(rsa.verify(b'manifest', sig[:-1], pub))

    def test_key_file_round_trip(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / 'k.json'
            rsa.save_private(KEY, path)
            self.assertEqual(rsa.load_private(path), KEY)


class PatcherTest(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.dir = Path(self.td.name)
        self.stock = {'ui/a.u': b'stock-a', 'poster/b_more.u': b'stock-b', 'lua.u': b'lua'}
        self.apk = make_apk(self.dir, self.stock)
        self.ours = {'ui/a.u': b'english-a', 'update/new.u': b'recovered', 'lua.u': b'our lua'}
        self.key = gp.PACK_KEY

    def tearDown(self):
        self.td.cleanup()

    def key_file(self, key=KEY) -> Path:
        path = self.dir / 'pack-key.der'
        path.write_bytes(rsa.public_der(key))
        return path

    def test_build_writes_a_package_the_game_reads(self):
        server = payload()
        pack = make_pack(self.dir, self.apk, self.ours, server=server)
        z, data = gp.open_pack(pack, self.key_file())
        with z:
            report = gp.check(gp.read_apk(self.apk), z, data)
            self.assertEqual(report['files'], 3)
            key, der, made = gp.user_key(self.dir / 'key')
            self.assertTrue(made)
            out = self.dir / 'out.gcgupdate'
            result = gp.build(z, data, out, key, der)
        self.assertEqual((result['releaseId'], result['baseReleaseId']), ('gcg2-0.1.3-9', '0.1.3'))
        with zipfile.ZipFile(out) as u:
            raw = u.read('manifest.json')
            m = json.loads(raw)
            self.assertEqual(raw, gp.json_bytes(m))
            self.assertTrue(rsa.verify(raw, u.read('manifest.sig'), rsa.parse_public_der(u.read('publisher.der'))))
            self.assertEqual(m['kind'], 'delta')
            self.assertEqual([r['path'] for r in m['files']], sorted(self.ours))
            for r in m['files']:
                body = u.read('files/' + r['path'])
                self.assertEqual((sha(body), len(body)), (r['sha256'], r['size']))
            self.assertEqual(u.read('server/payload.zip'), server)
            self.assertEqual(m['serverPayload']['sha256'], sha(server))
            self.assertEqual((m['remove'], m['packs'], m['apk']), ([], [], None))
        # The same key next time: the same fingerprint on the phone.
        _, der2, made2 = gp.user_key(self.dir / 'key')
        self.assertFalse(made2)
        self.assertEqual(der2, der)

    def test_other_release_apk_is_refused(self):
        pack = make_pack(self.dir, self.apk, self.ours)
        other = make_apk(self.dir, self.stock, release='0.1.5')
        z, data = gp.open_pack(pack, self.key_file())
        with z, self.assertRaisesRegex(gp.PatchError, 'release 0.1.3; your APK holds release 0.1.5'):
            gp.check(gp.read_apk(other), z, data)

    def test_damaged_file_is_found(self):
        pack = make_pack(self.dir, self.apk, self.ours, tamper={'ui/a.u': b'english-A'})
        z, data = gp.open_pack(pack, self.key_file())
        with z, self.assertRaisesRegex(gp.PatchError, 'ui/a.u: damaged'):
            gp.check(gp.read_apk(self.apk), z, data)

    def test_pack_of_another_signer_is_refused(self):
        pack = make_pack(self.dir, self.apk, self.ours, key=OTHER)
        with self.assertRaisesRegex(gp.PatchError, 'does not match the GCG2 publisher key'):
            gp.open_pack(pack, self.key_file())

    def test_not_an_apk(self):
        bad = self.dir / 'x.apk'
        with zipfile.ZipFile(bad, 'w') as z:
            z.writestr('AndroidManifest.xml', 'x')
        with self.assertRaisesRegex(gp.PatchError, 'not a Remake APK'):
            gp.read_apk(bad)

    def test_same_release_and_unsafe_path_and_private_server_state(self):
        key, der, _ = gp.user_key(self.dir / 'key')
        pack = make_pack(self.dir, self.apk, self.ours)
        z, data = gp.open_pack(pack, self.key_file())
        with z:
            with self.assertRaisesRegex(gp.PatchError, 'already runs release'):
                gp.build(z, data, self.dir / 'o.gcgupdate', key, der, base_release='gcg2-0.1.3-9')
            later = gp.build(z, data, self.dir / 'o.gcgupdate', key, der, base_release='gcg2-0.1.3-8',
                             release_id='gcg2-0.1.3-9b')
            self.assertEqual(later['baseReleaseId'], 'gcg2-0.1.3-8')
        evil = make_pack(self.dir, self.apk, {'../x.u': b'x'}, release='gcg2-0.1.3-10')
        z, data = gp.open_pack(evil, self.key_file())
        with z, self.assertRaisesRegex(gp.PatchError, 'Unsafe path'):
            gp.check(gp.read_apk(self.apk), z, data)
        leak = make_pack(self.dir, self.apk, self.ours, server=payload(('data/state.json',)), release='gcg2-0.1.3-11')
        z, data = gp.open_pack(leak, self.key_file())
        with z, self.assertRaisesRegex(gp.PatchError, 'private state'):
            gp.build(z, data, self.dir / 'p.gcgupdate', key, der)

    def test_command_line_check_and_build(self):
        pack = make_pack(self.dir, self.apk, self.ours, server=payload())
        args = ['--apk', str(self.apk), '--pack', str(pack), '--pack-key', str(self.key_file())]
        self.assertEqual(gp.main(['check'] + args), 0)
        out = self.dir / 'cli.gcgupdate'
        self.assertEqual(gp.main(['build'] + args + ['--out', str(out), '--key-dir', str(self.dir / 'k')]), 0)
        self.assertTrue(out.exists())
        self.assertFalse(out.with_name(out.name + '.part').exists())
        self.assertEqual(gp.main(['check', '--apk', str(self.apk), '--pack', str(self.dir / 'none.zip')]), 1)


if __name__ == '__main__':
    unittest.main()
