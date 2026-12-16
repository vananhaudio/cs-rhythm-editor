-- ═══════════════════════════════════════════════════════════════════════════
-- ROLLBACK — SUBMISSION MEDIA V1. Idempotent. Chạy bằng scripts/prod-db.py (không begin/commit).
-- Thứ tự production: (1) nội dung bỏ 'image'/'audio' khỏi accepts, (2) frontend về bản trước, (3) file này.
-- LUÔN làm: gỡ RPC + policy + trigger kho (không ai tải/nộp được nữa).
-- CHỈ KHI CHƯA CÓ DỮ LIỆU: gỡ bảng + kho. Đã có tệp nộp → GIỮ bảng + kho + tệp (không mất bài của học sinh), báo NOTICE.
-- ═══════════════════════════════════════════════════════════════════════════
set local lock_timeout = '5s';
drop function if exists public.lt_submit_media(uuid, int, text, text, jsonb, uuid, text);
drop function if exists public.lt_attachments(uuid);
drop function if exists public.submissions_prepare_account_deletion();
drop function if exists public.submissions_cancel_account_deletion();
drop policy if exists "submissions read"   on storage.objects;
drop policy if exists "submissions insert" on storage.objects;
drop policy if exists "submissions delete" on storage.objects;
drop trigger if exists sub_file_guard_trg on storage.objects;
drop function if exists public.sub_file_can_write(text, text);
drop function if exists public.sub_file_can_read(text);
drop function if exists public.sub_file_guard();
drop function if exists public.sub_file_rule(uuid, text, text);
do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'submissions') or
     (to_regclass('public.learning_attachments') is not null and exists (select 1 from public.learning_attachments)) then
    raise notice 'GIỮ bảng learning_attachments / learning_media_submissions / kho submissions: đã có bài nộp của học sinh (tệp không bị xoá)';
  else
    drop table if exists public.learning_attachments;
    drop table if exists public.learning_media_submissions;
    drop table if exists public.learning_media_release;
    delete from storage.buckets where id = 'submissions';
    drop function if exists public.sub_ext_kind(text);
    drop function if exists public.sub_mime_ok(text, text);
  end if;
end $$;
notify pgrst, 'reload schema';
