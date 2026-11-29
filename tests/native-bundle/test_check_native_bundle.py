#!/usr/bin/env python3
"""Chốt gói native: bản đủ phải ĐẠT; thiếu TeamLab / chunk / module / tệp tĩnh / sai chế độ build phải bị CHẶN."""
import importlib.util
import os
import shutil
import tempfile
import unittest
import zipfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
spec = importlib.util.spec_from_file_location('gate', os.path.join(ROOT, 'scripts', 'check-native-bundle.py'))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

FONT = '<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet" media="print" onload="this.media=\'all\'" />'


def write(root, rel, text='x'):
    path = os.path.join(root, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as fh:
        fh.write(text)


def good_bundle(root):
    chunks = [f'{name}-AAAAAAAA.js' for name in gate.REQUIRED_CHUNKS]
    for c in chunks:
        write(root, 'assets/' + c, 'export{}')
    write(root, 'assets/index-AAAAAAAA.js', ''.join(f'import("./{c}");' for c in chunks if not c.startswith('index')))
    write(root, 'index.html', f'<head>{FONT}<script src="/assets/index-AAAAAAAA.js"></script></head>')
    write(root, 'teamlab/index.html', '<script src="/teamlab/assets/index-BBBBBBBB.js"></script>')
    write(root, 'teamlab/assets/index-BBBBBBBB.js', 'import("./App-CCCCCCCC.js");"teamlab-embed";"classapp"')
    write(root, 'teamlab/assets/App-CCCCCCCC.js', 'export{}')


class GateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.dist = os.path.join(self.tmp, 'dist')
        self.public = os.path.join(self.tmp, 'public')
        good_bundle(self.dist)
        write(self.public, 'worker.mjs')
        write(self.dist, 'worker.mjs')

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def errors(self, target=None):
        return '\n'.join(gate.check(target or self.dist, self.public))

    def remove(self, rel):
        os.remove(os.path.join(self.dist, rel))

    def test_du_thi_dat(self):
        self.assertEqual(self.errors(), '')

    def test_thieu_toan_bo_teamlab(self):   # đúng lỗi iOS 1.6.1 (32)
        shutil.rmtree(os.path.join(self.dist, 'teamlab'))
        self.assertIn('thiếu teamlab/index.html', self.errors())

    def test_thieu_script_vao_teamlab(self):
        self.remove('teamlab/assets/index-BBBBBBBB.js')
        self.assertIn('/teamlab/assets/index-BBBBBBBB.js', self.errors())

    def test_thieu_chunk_nap_cham_cua_teamlab(self):
        self.remove('teamlab/assets/App-CCCCCCCC.js')
        self.assertIn('App-CCCCCCCC.js', self.errors())

    def test_teamlab_khong_co_che_do_nhung(self):
        write(self.dist, 'teamlab/assets/index-BBBBBBBB.js', 'import("./App-CCCCCCCC.js")')
        self.assertIn('chế độ nhúng', self.errors())

    def test_thieu_module_bat_buoc(self):
        self.remove('assets/ScoreViewer-AAAAAAAA.js')
        self.assertIn('"ScoreViewer"', self.errors())

    def test_build_che_do_web(self):
        write(self.dist, 'index.html', '<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet" /><script src="/assets/index-AAAAAAAA.js"></script>')
        self.assertIn('chế độ native', self.errors())

    def test_thieu_tep_tinh(self):
        self.remove('worker.mjs')
        self.assertIn('public/worker.mjs', self.errors())

    def test_goi_nen_ipa_va_aab(self):
        for prefix in ('Payload/App.app/public/', 'base/assets/public/'):
            for with_teamlab in (True, False):
                pkg = os.path.join(self.tmp, 'p.zip')
                with zipfile.ZipFile(pkg, 'w') as z:
                    for d, _, fs in os.walk(self.dist):
                        for f in fs:
                            rel = os.path.relpath(os.path.join(d, f), self.dist)
                            if with_teamlab or not rel.startswith('teamlab'):
                                z.write(os.path.join(d, f), prefix + rel)
                self.assertEqual(self.errors(pkg) == '', with_teamlab, prefix)

    def test_thu_muc_rong(self):
        self.assertIn('index.html', self.errors(self.public))


if __name__ == '__main__':
    unittest.main(verbosity=1)
