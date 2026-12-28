#!/usr/bin/env python3
"""Nạp đầu ra của schema_export.sql vào Supabase LOCAL (chỉ 127.0.0.1). Chạy nhiều lượt cho tới khi hết phụ thuộc.

    replica_load.py <ddl.txt> <psql> [url]
"""
import base64, collections, re, subprocess, sys, tempfile

src, psql = sys.argv[1], sys.argv[2]
url = sys.argv[3] if len(sys.argv) > 3 else 'postgresql://postgres:postgres@127.0.0.1:57322/postgres'
assert '@127.0.0.1:' in url, 'chỉ nạp vào máy này'
stmts = []
for line in open(src, encoding='utf-8'):
    m = re.match(r'\s*@(\d+):([A-Za-z0-9+/=]+)\s*$', line)
    if m:
        stmts.append((int(m.group(1)), base64.b64decode(m.group(2)).decode()))
stmts.sort(key=lambda x: x[0])   # ổn định: giữ thứ tự trong cùng nhóm
todo = stmts
for turn in range(1, 6):
    script = ['set check_function_bodies = off;', "set client_min_messages = warning;"]
    for i, (_, s) in enumerate(todo):
        script.append(f'\\echo @@{i}\n{s.rstrip().rstrip(";")};')
    with tempfile.NamedTemporaryFile('w', suffix='.sql', encoding='utf-8') as f:
        f.write('\n'.join(script))
        f.flush()
        run = subprocess.run([psql, '-X', '-q', url, '-f', f.name], capture_output=True, text=True)
    if run.returncode != 0:
        sys.exit(f'psql lỗi: {run.stderr[-300:]}')
    # Lỗi ở stderr theo dòng "psql:<stdin>:N: ERROR"; quy về câu lệnh bằng số dòng.
    starts, line = [], 3
    for i, (_, s) in enumerate(todo):
        starts.append(line)
        line += f'\\echo @@{i}\n{s.rstrip().rstrip(";")};'.count('\n') + 1
    import bisect
    failed = {}
    for m in re.finditer(r'^psql:[^:]+:(\d+): ERROR:\s+(.*)$', run.stderr, re.M):
        i = bisect.bisect_right(starts, int(m.group(1))) - 1
        failed.setdefault(i, m.group(2))
    nxt = [(todo[i], e) for i, e in sorted(failed.items()) if 'already exists' not in e and 'multiple primary keys' not in e]
    print(f'lượt {turn}: chạy {len(todo)} câu, còn lỗi {len(nxt)}')
    if not nxt or len(nxt) == len(todo):
        break
    todo = [t for t, _ in nxt]
for kind, n in collections.Counter(e[:90] for _, e in nxt).most_common(8):
    print(f'  {n}× {kind}')
