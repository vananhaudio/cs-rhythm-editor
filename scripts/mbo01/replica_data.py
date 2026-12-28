#!/usr/bin/env python3
"""Nạp JSON của replica_data.sql + music_library_v1_backup.sql vào bản sao LOCAL.  replica_data.py <url> <tệp>…"""
import collections, json, subprocess, sys, tempfile

url = sys.argv[1]
assert '@127.0.0.1:' in url
rows = collections.defaultdict(list)
for path in sys.argv[2:]:
    for line in open(path, encoding='utf-8'):
        line = line.strip()
        if line.startswith('{'):
            d = json.loads(line)
            if d['t'] != '_count':
                rows[d['t']].append(d['r'])
sql = ['set session_replication_role = replica;']
ids = {r['id'] for r in rows['app_users']}
for rs in list(rows.values()):
    for r in rs:
        ids |= {r[k] for k in ('created_by', 'contributed_by', 'owner_id', 'user_id', 'reviewed_by') if r.get(k)}
sql.append('insert into auth.users(id) select unnest(array[' + ','.join(f"'{i}'" for i in sorted(ids)) + ']::uuid[]) on conflict do nothing;')
for t, rs in rows.items():
    cols = sorted({k for r in rs for k in r})
    sql.append(f"""do $do$ declare c text; begin
      select string_agg(quote_ident(column_name), ',') into c from information_schema.columns
       where table_schema='public' and table_name='{t}' and is_generated='NEVER' and column_name = any(string_to_array('{",".join(cols)}', ','));
      execute format('insert into public.{t} (%s) select %s from jsonb_populate_recordset(null::public.{t}, $1) on conflict do nothing', c, c)
        using $j${json.dumps(rs, ensure_ascii=False)}$j$::jsonb;
    end $do$;""")
with tempfile.NamedTemporaryFile('w', suffix='.sql', encoding='utf-8') as f:
    f.write('\n'.join(sql))
    f.flush()
    r = subprocess.run(['/opt/homebrew/opt/postgresql@17/bin/psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', url, '-f', f.name], capture_output=True, text=True)
if r.returncode:
    sys.exit(r.stderr[-600:])
print('đã nạp:', {t: len(v) for t, v in rows.items()})
