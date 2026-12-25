-- MBO 02: xuất toàn bộ bản phối (chỉ đọc). Database Class chưa nằm trong hệ sao lưu riêng.
--   python3 ~/Projects/cs-prod-db-infra/scripts/prod-db.py query scripts/mbo02/sao-luu.sql > <tệp ngoài repo>
select jsonb_build_object('arrangements', coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from public.music_arrangements a), '[]'::jsonb),
                          'versions', coalesce((select jsonb_agg(to_jsonb(v) order by v.id) from public.music_arrangement_versions v), '[]'::jsonb))::text;
