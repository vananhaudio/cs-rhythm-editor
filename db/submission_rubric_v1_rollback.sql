-- ROLLBACK — SUBMISSION RUBRIC V1. Idempotent. Chạy bằng scripts/prod-db.py (không begin/commit).
-- Thứ tự production: (1) nội dung bỏ `rubric` khỏi khối checkpoint (Thầy quay về nhận xét + Đạt như cũ), (2) frontend về bản trước, (3) file này.
-- LUÔN: gỡ 3 hàm. Bảng learning_grades: đã có dòng chấm → GIỮ (không mất điểm đã trả); rỗng → gỡ.
set local lock_timeout = '5s';
drop function if exists public.lt_grade(uuid, jsonb, text, text, bigint[], jsonb, text, text, text);
drop function if exists public.lt_grades(uuid);
drop function if exists public.cl_checkpoint_rubric(uuid, int, text);
do $$ begin
  if to_regclass('public.learning_grades') is not null then
    if exists (select 1 from public.learning_grades) then raise notice 'GIỮ bảng learning_grades: đã có kết quả chấm';
    else drop table public.learning_grades; end if;
  end if;
end $$;
notify pgrst, 'reload schema';
