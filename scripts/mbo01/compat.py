#!/usr/bin/env python3
"""Kiểm tương thích trên BẢN SAO local: đúng các truy vấn/RPC mà Class, TeamLab, TVA Guitar, Nhịp Phách đang gọi,
chạy theo từng người dùng; mọi thao tác ghi đều rollback. Xuất tsv để so trước/sau bằng snapshot.py compare.

    compat.py <url 127.0.0.1> <tệp ra>
"""
import collections, hashlib, subprocess, sys

url, out = sys.argv[1], sys.argv[2]
assert '@127.0.0.1:' in url
PSQL = ['/opt/homebrew/opt/postgresql@17/bin/psql', '-X', '-q', '-tA', '-F', '\t', url]


def q(sql):
    r = subprocess.run(PSQL + ['-f', '-'], input=sql, capture_output=True, text=True)
    return r.stdout, r.stderr


users = [l.split('\t') for l in q("""select id, role || case when exists (select 1 from teamlab_band_members m where m.user_id = u.id) then '+band' else '' end
  from app_users u order by role, id;""")[0].split('\n') if l]
versions = [l for l in q('select id from chord_sheet_versions order by id;')[0].split('\n') if l]
xml = q('select id, content_hash from musicxml_library order by id limit 1;')[0].strip().split('\t')

READ = {
    'class.thuvien.list': "select id,title,composer,created_at,created_by,band_id from musicxml_library where archived_at is null order by created_at desc limit 1000",
    'teamlab.master.list': "select id,title,composer,original_filename,content_hash,size_bytes,updated_at,created_by from musicxml_library where archived_at is null",
    'nhipphach.masterCopy': f"select id,title,composer,original_filename,musicxml_text,content_hash,size_bytes from musicxml_library where id = '{xml[0]}'",
    'musicxml.by_hash': f"select id,title,archived_at from musicxml_library where content_hash = '{xml[1]}'",
    'chord.search': "select * from chord_sheet_search(p_query => '', p_limit => 50)",
    'chord.search.text': "select * from chord_sheet_search(p_query => 'tinh', p_limit => 50)",
    'chord.caps': "select * from my_chordlib_caps()",
    'chord.extractions': "select * from chord_extraction_list()",
}
WRITE = {
    'musicxml.upload+edit+archive': """insert into musicxml_library(title, original_filename, musicxml_text, content_hash, size_bytes, created_by)
        values ('compat', 'compat.musicxml', '<score-partwise/>', encode(sha256(convert_to('<score-partwise/>','UTF8')),'hex'), 17, auth.uid());
      update musicxml_library set title = 'compat2' where title = 'compat';
      update musicxml_library set archived_at = now() where title = 'compat2'""",
    'chord.contribute_publish': "select (chord_sheet_contribute_publish(p_text => '[C]compat [G]compat', p_title => 'compat', p_composer => 'x') is not null)",
}
rows = []
for uid, kind in users + [['', 'anon']]:
    head = ("begin;\n" + (f"select set_config('request.jwt.claim.sub', '{uid}', true), set_config('request.jwt.claims', '{{\"sub\":\"{uid}\",\"role\":\"authenticated\"}}', true) \\g /dev/null\n"
                          if uid else '') + f"set local role {'authenticated' if uid else 'anon'};\n")
    who = f'{kind}:{uid[:8]}'
    checks = dict(READ)
    checks.update({f'chord.get.{v[:8]}': f"select * from chord_sheet_get(p_version_id => '{v}')" for v in versions})
    script = head
    for name, sql in checks.items():
        script += f"\\echo @@{name}\nsavepoint s;\n{sql};\nrollback to s;\n"
    for name, sql in WRITE.items():
        script += f"\\echo @@{name}\nsavepoint s;\n{sql};\n\\echo ok\nrollback to s;\n"
    so, se = q(script + 'rollback;\n')
    blocks = collections.defaultdict(list)
    cur = None
    for line in so.split('\n'):
        if line.startswith('@@'):
            cur = line[2:]
            blocks[cur]
        elif cur and line:
            blocks[cur].append(line)
    for name in list(checks) + list(WRITE):
        lines = blocks[name]
        if name in WRITE:
            val = 'ok' if 'ok' in lines else 'bị từ chối'
        else:
            # thời điểm "bây giờ" không nằm trong dữ liệu trả về; sắp xếp để không phụ thuộc thứ tự.
            val = f'{len(lines)}:{hashlib.md5(chr(10).join(sorted(lines)).encode()).hexdigest()}'
        rows.append(('access', f'{who} {name}', val))
with open(out, 'w', encoding='utf-8') as f:
    f.writelines('\t'.join(r) + '\n' for r in rows)
print(f'{len(users)} người dùng + anon · {len(rows)} phép kiểm · đọc ra rỗng: {sum(1 for r in rows if r[2].startswith("0:"))}'
      f' · ghi ok: {sum(1 for r in rows if r[2] == "ok")}')
