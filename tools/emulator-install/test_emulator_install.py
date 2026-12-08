"""Tests of emulator_install.py with a fake emulator (no adb, no device): python -m unittest test_emulator_install"""
import json, sys, tempfile, unittest, zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import emulator_install as ei  # noqa: E402


def package(folder, rid, base, kind='delta'):
    path = Path(folder) / ('%s.gcgupdate' % rid)
    with zipfile.ZipFile(path, 'w') as z:
        z.writestr('manifest.json', json.dumps({'kind': kind, 'releaseId': rid, 'baseReleaseId': base, 'packs': []}))
        z.writestr('manifest.sig', b'sig')
    return path


class FakeEmulator:
    """The game's boot: data download on the first start, then the inbox applies up to 64 packages by base."""
    serial, external, inbox = '127.0.0.1:16384', '/x', '/x/updates/auto'

    def __init__(self, installed=False, release=None, inbox=True):
        self.installed, self.release, self.has_inbox = installed, release, inbox
        self.box, self.ids, self.t, self.starts, self.result, self.apks = {}, {}, 1000, 0, None, []

    def apk_installed(self): return self.installed
    def install(self, apk): self.installed = True; self.apks.append(apk)
    def uninstall(self): self.installed, self.release, self.box = False, None, {}
    def listing(self): return sorted(self.box)
    def push_package(self, path): self.box[path.name] = ei.read_package(path)
    def remove_from_inbox(self, name): self.box.pop(name, None)
    def last_boot(self): return self.result
    def clock_ms(self): self.t += 10000; return self.t
    def data_mb(self): return '0'
    def data_ready(self): return self.release is not None
    def stop_game(self): pass
    def getprop(self, name): return ''

    def start_game(self):
        self.starts += 1
        if self.release is None:
            self.release = '0.1.3'          # the player tapped Download
        if not self.has_inbox:
            return
        before, applied = self.release, []
        for _ in range(64):
            nxt = [n for n, (rid, base) in sorted(self.box.items()) if base == self.release]
            if not nxt:
                break
            self.release = self.box.pop(nxt[0])[0]
            applied.append({'file': nxt[0]})
        self.result = {'time': self.t, 'before': before, 'after': self.release, 'applied': applied, 'failed': [],
                       'waiting': sorted(self.box), 'stopped': None}


def args(**kw):
    a = ei.parser().parse_args([])
    for k, v in kw.items():
        setattr(a, k, v)
    return a


class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        ei.time.sleep = lambda s: None
        base = '0.1.3'
        for n in range(1, 101):                # 100 chained packages: two starts of 64
            package(self.dir, 'r%03d' % n, base)
            base = 'r%03d' % n
        package(self.dir, 'dead', 'r050')       # a branch that leads nowhere

    def tearDown(self):
        self.tmp.cleanup()

    def test_chain_picks_longest_and_skips_branch(self):
        steps = ei.chain(self.dir)
        self.assertEqual((len(steps), steps[0][0], steps[-1][0]), (100, 'r001', 'r100'))
        self.assertEqual(len(ei.chain(self.dir, 'dead')), 51)

    def test_fresh_install_reaches_target(self):
        dev = FakeEmulator()
        self.assertEqual(ei.install(args(apk='game.apk', packages=str(self.dir)), dev), 0)
        self.assertEqual((dev.release, dev.starts, dev.apks, dev.box), ('r100', 2, ['game.apk'], {}))

    def test_installed_midway_clears_old_packages(self):
        dev = FakeEmulator(installed=True, release='r090')
        self.assertEqual(ei.install(args(packages=str(self.dir)), dev), 0)
        self.assertEqual((dev.release, dev.starts, dev.apks, dev.box), ('r100', 1, [], {}))

    def test_missing_game_needs_apk(self):
        with self.assertRaises(ei.Stop):
            ei.install(args(packages=str(self.dir)), FakeEmulator())

    def test_clean_needs_confirm(self):
        with self.assertRaises(ei.Stop):
            ei.install(args(apk='game.apk', clean=True), FakeEmulator(installed=True, release='r010'))

    def test_apk_without_inbox_leaves_packages(self):
        dev = FakeEmulator(inbox=False)
        self.assertEqual(ei.install(args(apk='game.apk', packages=str(self.dir), data_wait=0), dev), 1)
        self.assertEqual(len(dev.box), 100)

    def test_no_packages_only_installs(self):
        dev = FakeEmulator()
        self.assertEqual(ei.install(args(apk='game.apk'), dev), 0)
        self.assertEqual((dev.release, dev.starts), ('0.1.3', 1))

    def test_dry_run_changes_nothing(self):
        dev = FakeEmulator()
        self.assertEqual(ei.install(args(apk='game.apk', packages=str(self.dir), dry_run=True), dev), 0)
        self.assertEqual((dev.installed, dev.box, dev.starts), (False, {}, 0))

    def test_refuses_full_package(self):
        package(self.dir, 'full', '0.1.3', kind='full')
        with self.assertRaises(ei.Stop):
            ei.chain(self.dir)

    def test_emulator_routes_only(self):
        for ok in ('127.0.0.1:16384', 'localhost:5555', 'emulator-5554'):
            self.assertTrue(ei.EMULATOR.match(ok))
        for bad in ('R5CX10F083V', '192.168.1.51:37233', 'adb-XYZ._adb-tls-connect._tcp'):
            self.assertFalse(ei.EMULATOR.match(bad))
        with self.assertRaises(ei.Stop):
            ei.connect('adb', '192.168.1.5:5555', set())


if __name__ == '__main__':
    unittest.main()
