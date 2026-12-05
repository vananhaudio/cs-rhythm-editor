-- CHỈ cho DB E2E tạm: khung Class Mobile hỏi "đã đồng ý Quy tắc cộng đồng chưa" (class_ugc_status). Bản thật cần cả chuỗi UGC Safety (bandchat_access…),
-- quá nặng cho E2E bố cục → giả lập "đã đồng ý đúng phiên bản". KHÔNG chạy trên production.
create or replace function public.class_ugc_status() returns table(accepted_version int, required_version int) language sql stable as $$ select 1, 1 $$;
create or replace function public.class_ugc_accept(p_version int) returns void language sql as $$ select $$;
grant execute on function public.class_ugc_status() to authenticated, anon;
grant execute on function public.class_ugc_accept(int) to authenticated, anon;
notify pgrst, 'reload schema';
