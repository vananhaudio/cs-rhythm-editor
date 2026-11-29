#!/usr/bin/env python3
"""Chốt chặn: gói web nằm trong app native phải ĐỦ module.

    python3 scripts/check-native-bundle.py <đích> [--public <thư mục public của repo>]

<đích> = thư mục dist/ hoặc public/ đã chép vào native · App.app · .xcarchive · .ipa · .aab · .apk
Thoát mã 1 nếu thiếu bất kỳ thứ gì. Chỉ dùng thư viện chuẩn (Xcode/Gradle gọi trực tiếp).

Vì sao có tệp này: iOS 1.6.1 (32) được đóng gói bằng `npm run build` (bản web) thay vì
`npm run build:native` → thiếu toàn bộ TeamLab, Studio trắng màn hình trên máy học sinh.
"""
import os
import re
import sys
import zipfile

# Màn/chức năng bắt buộc có trong bản native (tiền tố tên chunk trong assets/). Đổi tên màn → sửa danh sách.
REQUIRED_CHUNKS = [
    'index', 'ClassMobilePage', 'ClassSocialPage', 'ScoreViewer', 'MusicXmlBeatsPage', 'ThuVienPage',
    'HopamViewPage', 'ChordLibraryPage', 'RhythmScrollPage', 'DieuDemHatPage', 'verovioAdapter',
]
ZIP_PREFIXES = ('Payload/App.app/public/', 'base/assets/public/', 'assets/public/')
CHUNK_REF = re.compile(rb'["\'(](?:\./|/(?:teamlab/)?)?(?:assets/)?([A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.(?:js|css|mjs|wasm))["\')]')
HTML_REF = re.compile(r'(?:src|href)="((?:\./|/)[^"#?]+\.[A-Za-z0-9]+)(?:[?#][^"]*)?"')


def load(target):
    """→ (hàm đọc tệp trong public/, tập tên tệp trong public/)."""
    if os.path.isfile(target):
        z = zipfile.ZipFile(target)
        for prefix in ZIP_PREFIXES:
            names = {n[len(prefix):] for n in z.namelist() if n.startswith(prefix) and not n.endswith('/')}
            if names:
                return (lambda k, p=prefix: z.read(p + k)), names
        return None, set()
    root = target
    for sub in ('Products/Applications/App.app/public', 'public'):
        cand = os.path.join(target, sub)
        if os.path.isfile(os.path.join(cand, 'index.html')):
            root = cand
            break
    names = {os.path.relpath(os.path.join(d, f), root).replace(os.sep, '/') for d, _, fs in os.walk(root) for f in fs}

    def read(k):
        with open(os.path.join(root, k), 'rb') as fh:
            return fh.read()
    return read, names


def check(target, public_dir=None):
    errors = []
    read, names = load(target)
    if 'index.html' not in names:
        return ['không thấy index.html trong gói web (đã chạy `npm run build:native && npx cap sync` chưa?)']

    def check_app(base, label):
        index = base + 'index.html'
        if index not in names:
            errors.append(f'{label}: thiếu {index}')
            return
        html = read(index).decode('utf-8', 'replace')
        for ref in HTML_REF.findall(html):
            rel = ref[2:] if ref.startswith('./') else ref.lstrip('/')
            if ref.startswith('//'):
                continue
            if rel not in names and base + rel not in names:
                errors.append(f'{label}: index.html gọi {ref} nhưng gói không có')
        assets = {n for n in names if n.startswith(base + 'assets/')}
        have = {n.rsplit('/', 1)[-1] for n in assets}
        refs = set()
        for n in sorted(assets) + [index]:
            if n.endswith(('.js', '.css', '.html')):
                refs.update(m.decode() for m in CHUNK_REF.findall(read(n)))
        for missing in sorted(refs - have):
            errors.append(f'{label}: mã tham chiếu chunk {missing} nhưng gói không có')
        if not any(n.endswith('.js') for n in assets):
            errors.append(f'{label}: không có JavaScript nào trong {base}assets/')

    check_app('', 'App')
    check_app('teamlab/', 'TeamLab (Studio)')

    teamlab_js = [n for n in names if n.startswith('teamlab/assets/') and n.endswith('.js')]
    if teamlab_js:
        blob = b''.join(read(n) for n in teamlab_js)
        for marker in (b'teamlab-embed', b'classapp'):
            if marker not in blob:
                errors.append(f'TeamLab: bản đóng gói không có chế độ nhúng (thiếu "{marker.decode()}")')

    for prefix in REQUIRED_CHUNKS:
        pat = re.compile(r'^assets/' + re.escape(prefix) + r'-[A-Za-z0-9_-]{8}\.js$')
        if not any(pat.match(n) for n in names):
            errors.append(f'App: thiếu module bắt buộc "{prefix}"')

    # Dấu hiệu build đúng chế độ native: `vite build --mode native` đổi stylesheet Google Fonts thành không chặn render.
    html = read('index.html').decode('utf-8', 'replace')
    fonts = re.findall(r'<link[^>]+href="https://fonts\.googleapis\.com/css2[^>]*>', html)
    if any('media="print"' not in tag for tag in fonts if 'rel="stylesheet"' in tag):
        errors.append('index.html không phải bản build chế độ native (font Google còn chặn hiển thị) — dùng `npm run build:native`')

    # Mọi tệp tĩnh trong public/ của repo phải đi theo gói (worker, font nhạc, bài mẫu…).
    if public_dir and os.path.isdir(public_dir):
        for d, _, fs in os.walk(public_dir):
            for f in fs:
                rel = os.path.relpath(os.path.join(d, f), public_dir).replace(os.sep, '/')
                if any(part.startswith('.') for part in rel.split('/')) or f.endswith('~'):
                    continue
                if rel not in names:
                    errors.append(f'App: thiếu tệp tĩnh public/{rel}')
    return errors


def main(argv):
    if not argv:
        print(__doc__)
        return 2
    target = argv[0]
    repo_public = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
    public_dir = argv[argv.index('--public') + 1] if '--public' in argv else repo_public
    if not os.path.exists(target):
        print(f'error: không thấy đích kiểm tra: {target}')
        return 1
    errors = check(target, public_dir)
    if errors:
        # Tiền tố "error:" để Xcode/Gradle hiện đúng dòng lỗi.
        for e in errors[:40]:
            print(f'error: [gói native] {e}')
        print(f'error: [gói native] KHÔNG ĐẠT ({len(errors)} lỗi) — dừng đóng gói. Chạy: npm run build:native && npx cap sync')
        return 1
    print(f'[gói native] ĐẠT: App + TeamLab đủ tài nguyên — {target}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
