#!/usr/bin/env python3
"""Mốc trước/sau migration — chỉ đọc.

    snapshot.py take <tệp> (--prod | --url <postgresql://…127.0.0.1…>)
    snapshot.py compare <trước> <sau> [--expect migration|none]
--expect migration: cho phép đúng các thay đổi của music_library_v1; ngoài ra mọi mất/đổi đều là LỖI.
Dòng dữ liệu/liên kết MỚI (người dùng tạo giữa hai lần chụp) chỉ báo, không tính lỗi.
"""
import collections, pathlib, re, subprocess, sys

HERE = pathlib.Path(__file__).resolve().parent
PRODDB = pathlib.Path.home() / 'Projects/cs-prod-db-infra/scripts/prod-db.py'
PATCHED = {'chord_sheet_search', 'chord_sheet_get', 'chord_sheet_contribute', 'chord_sheet_approve', 'chord_sheet_reject',
           'chord_sheet_archive', 'chord_sheet_update_info', 'chordlib_can_anchors', 'chord_extraction_begin',
           'chord_extraction_list', 'chord_extraction_get', 'chord_share_ok', 'social_share_chord_sheet', 'chord_video_export_eval'}


def run(sql_file, args):
    if args[0] == '--prod':
        cmd = [sys.executable, str(PRODDB), 'query', str(sql_file)]
    else:
        assert '@127.0.0.1:' in args[1], 'chỉ URL máy này'
        cmd = ['/opt/homebrew/opt/postgresql@17/bin/psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-tA', '-F', ' | ', args[1], '-f', str(sql_file)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.exit(f'chụp mốc lỗi: {r.stderr[-400:]}')
    out = []
    for line in r.stdout.splitlines():
        p = [x.strip() for x in line.split(' | ', 2)]
        if len(p) == 3 and re.fullmatch(r'[a-z_]+', p[0]) and p[0] != 'k':
            out.append(p)
    return out


def load(path):
    d = {}
    for line in open(path, encoding='utf-8'):
        k, o, v = line.rstrip('\n').split('\t')
        d[(k, o)] = v
    return d


def expected(kind, obj, change):
    name = obj.split('(')[0]
    if change == 'thêm':
        return bool(re.search(r'music_|my_music_caps', obj)) or (kind == 'capability' and obj.startswith('music_library.'))
    return change == 'đổi' and kind == 'function' and name.split('.')[-1] in PATCHED


if sys.argv[1] == 'take':
    rows = run(HERE / 'inventory.sql', sys.argv[3:]) + run(HERE / 'snapshot.sql', sys.argv[3:])
    with open(sys.argv[2], 'w', encoding='utf-8') as f:
        f.writelines('\t'.join(r) + '\n' for r in rows)
    c = collections.Counter(r[0] for r in rows)
    print(f'đã chụp {len(rows)} dòng:', ', '.join(f'{k}={n}' for k, n in sorted(c.items())))
    print('số lượng:', {r[1]: r[2] for r in rows if r[0] == 'count'},
          '· liên kết gãy:', sum(1 for r in rows if r[0].startswith('link_') and r[2].endswith('false')))
else:
    a, b = load(sys.argv[2]), load(sys.argv[3])
    mode = sys.argv[sys.argv.index('--expect') + 1] if '--expect' in sys.argv else 'none'
    changes = [(k, 'mất') for k in a if k not in b] + [(k, 'thêm') for k in b if k not in a] + \
              [(k, 'đổi') for k in a if k in b and a[k] != b[k]]
    user_data = re.compile(r'^(musicxml|chord_sheet|chord_version|storage_chord_source|link_.*|role_count|count)$')
    bad, info, ok = [], [], collections.Counter()
    for (kind, obj), ch in changes:
        if mode == 'migration' and expected(kind, obj, ch):
            ok[(kind, ch)] += 1
        elif (ch == 'thêm' and user_data.match(kind)) or (kind in ('count', 'role_count') and ch == 'đổi' and int(b[(kind, obj)]) > int(a[(kind, obj)])):
            info.append((kind, obj, ch))
        else:
            bad.append((kind, obj, ch))
    print('thay đổi đúng dự kiến:', dict(sorted((f'{k}:{c}', n) for (k, c), n in ok.items())) or 'không')
    if info:
        print(f'dữ liệu mới giữa hai lần chụp (không tính lỗi): {len(info)}')
    for x in bad[:40]:
        print('LỖI', *x)
    print(f'== {"ĐẠT" if not bad else "KHÔNG ĐẠT"}: {len(bad)} thay đổi ngoài dự kiến')
    sys.exit(1 if bad else 0)
