#!/usr/bin/env python3
"""Chốt cho khai báo mã hoá: gói app KHÔNG được chứa mã hoá nào ngoài mã của hệ điều hành.

    python3 scripts/check-no-bundled-crypto.py <dist | *.xcarchive | App.app | *.ipa | *.aab> [...]

Có Info.plist trong gói iOS → đồng thời đòi ITSAppUsesNonExemptEncryption = false.
Đây là lưới bắt theo DẤU HIỆU đã biết + danh sách thư viện, không phải chứng minh tuyệt đối:
thêm thư viện mới có mật mã thì phải rà lại khai báo (docs/releases/export-compliance.md).
"""
import json, pathlib, plistlib, re, sys, zipfile

MARKERS = {
    'từ điển mã hoá PDF (/Filter /Standard)': rb'/Filter /Standard',
    'tham chiếu /Encrypt trong PDF': rb'/Encrypt ',
    'tuỳ chọn đặt mật khẩu PDF (jsPDF)': rb'ownerPassword',
    'hằng số MD5': rb'(?<![\w.])(-680876936|3614090360|0xd76aa478)(?![\w.])',
    'WebCrypto encrypt/decrypt/khoá': rb'subtle\.(encrypt|decrypt|deriveKey|deriveBits|generateKey|wrapKey|unwrapKey)\b',
    'thư viện mật mã JS': rb'CryptoJS|tweetnacl|\bsjcl\b|node-forge|openpgp',
    'bảng S-box AES': rb'99,124,119,123,242,107,111,197',
}
CRYPTO_DEPS = re.compile(r'crypto|crypt|\baes\b|\brsa\b|nacl|sodium|node-forge|openpgp|\bjose\b|sjcl|@noble/|libsignal', re.I)
TEXT = ('.js', '.mjs', '.cjs', '.html', '.json', '.css')

def entries(path: pathlib.Path):
    if path.is_dir():
        for f in path.rglob('*'):
            if f.is_file():
                yield str(f.relative_to(path)), f.read_bytes
    else:
        z = zipfile.ZipFile(path)
        for n in z.namelist():
            if not n.endswith('/'):
                yield n, (lambda n=n: z.read(n))

def main() -> int:
    bad = []
    root = pathlib.Path(__file__).resolve().parent.parent
    deps = json.loads((root / 'package.json').read_text()).get('dependencies', {})
    bad += [f'package.json: thư viện nghi mật mã: {d}' for d in deps if CRYPTO_DEPS.search(d)]
    for arg in sys.argv[1:]:
        scanned = 0
        for name, read in entries(pathlib.Path(arg)):
            if name.endswith(TEXT):
                data = read(); scanned += 1
                bad += [f'{arg}: {name}: {label}' for label, p in MARKERS.items() if re.search(p, data)]
            elif re.search(r'(^|/)App\.app/Info\.plist$', name) or (name == 'Info.plist' and arg.rstrip('/').endswith('.app')):
                if plistlib.loads(read()).get('ITSAppUsesNonExemptEncryption') is not False:
                    bad.append(f'{arg}: {name}: thiếu ITSAppUsesNonExemptEncryption = false')
        if not scanned:
            bad.append(f'{arg}: không quét được tệp web nào (sai đường dẫn?)')
        print(f'  quét {scanned} tệp: {arg}')
    for b in bad:
        print('✗', b)
    print('KHÔNG ĐẠT' if bad else 'ĐẠT: không thấy mã hoá đóng gói kèm')
    return 1 if bad or len(sys.argv) < 2 else 0

sys.exit(main())
