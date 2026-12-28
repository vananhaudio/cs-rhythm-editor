#!/usr/bin/env python3
"""Sinh SQL khôi phục từ tệp sao lưu của db/music_library_v1_backup.sql (đầu ra psql / prod-db.py).

    music-library-restore-sql.py <tệp sao lưu> > restore.sql      # rồi: prod-db.py dryrun / migrate restore.sql

Chạy SAU khi đã rollback music_library_v1. Thêm lại dòng mất và trả dòng bị đổi của ba bảng kho; không xoá
dòng phát sinh sau thời điểm sao lưu. Thiếu dòng so với số đếm trong tệp → dừng, không sinh SQL.
"""
import hashlib, json, sys

TABLES = ['musicxml_library', 'chord_sheets', 'chord_sheet_versions']
rows, count = {t: [] for t in TABLES}, None
for line in open(sys.argv[1], encoding='utf-8'):
    line = line.strip()
    if not line.startswith('{'):
        continue
    d = json.loads(line)
    if d['t'] == '_count':
        count = d['r']
    else:
        rows[d['t']].append(d['r'])
if count is None or any(len(rows[t]) != count[t] for t in TABLES):
    sys.exit(f"Tệp sao lưu thiếu: đọc được { {t: len(rows[t]) for t in TABLES} }, mong đợi {count}")

# Nội dung phải khớp mã băm đã lưu (prod-db che chuỗi giống khoá bí mật — lệch thì tệp không dùng để khôi phục được).
for t, col, h in (('musicxml_library', 'musicxml_text', 'content_hash'), ('chord_sheet_versions', 'text', 'text_hash')):
    bad = [r['id'] for r in rows[t] if hashlib.sha256(r[col].encode()).hexdigest() != r[h]]
    if bad:
        sys.exit(f'Tệp sao lưu hỏng: {len(bad)} dòng {t} lệch mã băm: {bad[:5]}')
print(f'-- đã kiểm: { {t: len(rows[t]) for t in TABLES} }, mã băm khớp', file=sys.stderr)


def lit(value):
    text = json.dumps(value, ensure_ascii=False)
    assert '$mbo$' not in text
    return f'$mbo${text}$mbo$'


print('-- Tắt trigger trong transaction này để trả đúng nguyên giá trị (archived_by, updated_at…).')
print("set local session_replication_role = replica;")
for t in TABLES:
    if not rows[t]:
        continue
    # Cột generated không ghi được: lấy danh sách cột thật lúc chạy.
    print(f'''do $do$
declare cols text; sets text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position),
         string_agg(format('%I = excluded.%I', column_name, column_name), ', ' order by ordinal_position) filter (where column_name <> 'id')
    into cols, sets from information_schema.columns
   where table_schema = 'public' and table_name = '{t}' and is_generated = 'NEVER';
  execute format('insert into public.{t} (%s) select %s from jsonb_populate_recordset(null::public.{t}, $1) on conflict (id) do update set %s',
                 cols, cols, sets) using {lit(rows[t])}::jsonb;
end $do$;''')
