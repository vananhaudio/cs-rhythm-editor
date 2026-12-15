-- ═══════════════════════════════════════════════════════════════════════════
-- ROLLBACK — EXAM ATTEMPTS V1. Idempotent. Chạy bằng scripts/prod-db.py (không begin/commit).
-- Thứ tự production: (1) nội dung buổi có câu kiểm tra về bản trước, (2) frontend về bản trước, (3) file này.
-- LUÔN làm: gỡ 4 RPC. CHỈ KHI CHƯA CÓ DỮ LIỆU: gỡ bảng lượt làm + cột reference.
-- Đã có lượt làm → GIỮ bảng (không xoá điểm của học sinh), báo NOTICE. Không đụng hàm/bảng nào có trước.
-- ═══════════════════════════════════════════════════════════════════════════
set local lock_timeout = '5s';
drop function if exists public.lt_answer_exam(uuid, int, text, text[]);
drop function if exists public.lt_exam_state(uuid, int);
drop function if exists public.lt_exam_results(uuid, int);
drop function if exists public.lt_exam_reopen(uuid, uuid, int, text);
do $$
begin
  if to_regclass('public.learning_exam_attempts') is not null then
    if exists (select 1 from public.learning_exam_attempts) then
      raise notice 'GIỮ bảng learning_exam_attempts: đã có lượt làm của học sinh (không xoá điểm)';
    else
      drop table public.learning_exam_attempts;
    end if;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'class_checkpoint_keys' and column_name = 'reference') then
    if exists (select 1 from public.class_checkpoint_keys where reference is not null) then
      raise notice 'GIỮ cột class_checkpoint_keys.reference: đã có mẫu tham chiếu';
    else
      alter table public.class_checkpoint_keys drop column reference;
    end if;
  end if;
end $$;
notify pgrst, 'reload schema';
