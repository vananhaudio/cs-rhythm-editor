# Nền DB tạm "khớp client hiện hành" cho các E2E chạy trên stack scripts/e2e-learning-thread.sh:
# client đọc Feed / danh sách DM / hội thoại qua hàm *_safe (UGC Safety) + Chat List V2 + Band Chat — DB tạm của E2E cũ không có nên trang không dựng được.
# Một chỗ duy nhất (e2e-share-note.sh và các E2E Chat/Universal/BMS dùng chung). Dùng:  . scripts/lib/e2e-client-parity.sh;  e2e_client_parity_sql "$ROOT" >> pre.sql
e2e_client_parity_sql() {
  local ROOT="$1"
  cat "$ROOT/db/tests/local/teamlab_publications_fixture.sql" "$ROOT/db/social_feed_teamlab_publications_v1_setup.sql" \
      "$ROOT/db/social_feed_teamlab_publications_v2_setup.sql" "$ROOT/db/tests/local/teamlab_publications_seed.sql"
  cat "$ROOT/db/tests/local/social_feed_safe_stub.sql" "$ROOT/db/tests/local/chat_safe_stub.sql"
  cat "$ROOT/db/class_system_chat_v1_setup.sql" "$ROOT/db/feed_likes_v1_setup.sql" "$ROOT/db/feed_comments_v2_setup.sql" \
      "$ROOT/db/tests/local/ugc_safety_min_fixture.sql" "$ROOT/db/feed_comments_safety_v1_setup.sql"
  # ── Chat List V2 (tái dùng nền có sẵn: Band Chat V1.x + UGC Safety V1 thật + chat_list_v2_setup thật) ──
  cat <<'SQL2'
drop function if exists public.bandchat_rooms(int); drop function if exists public.bandchat_unread_count();
alter table public.teamlab_bands add column if not exists project_id uuid, add column if not exists cover_path text;
create table if not exists public.teamlab_band_members (band_id uuid not null references public.teamlab_bands(id), user_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(), primary key (band_id, user_id));
create table if not exists public.teamlab_band_roles (band_id uuid not null references public.teamlab_bands(id), project_id uuid not null, user_id uuid not null,
  role text not null check (role in ('leader','deputy','music_editor')), granted_by uuid, created_at timestamptz not null default now(),
  primary key (band_id, user_id, role));
SQL2
  for f in band_chat_v1_setup band_chat_v1_1_roles_setup band_chat_v1_2_support_list_setup band_chat_v1_3_companion_setup; do cat "$ROOT/db/$f.sql"; done
  echo "drop function if exists public.dm_conversations_safe(int); drop function if exists public.dm_messages_safe(uuid, bigint, bigint, int);"
  sed -n '/^create or replace function public.dm_conversations_safe/,/^grant execute on function public.dm_conversations_safe/p' "$ROOT/db/class_ugc_safety_v1_setup.sql"
  sed -n '/^create or replace function public.dm_messages_safe/,/^grant execute on function public.dm_messages_safe/p' "$ROOT/db/class_ugc_safety_v1_setup.sql"
  cat "$ROOT/db/chat_list_v2_setup.sql"
  # Phòng chat lớp: client Chat List V2 gọi classchat_rooms (bản thật cần chuỗi UGC Safety đầy đủ — có E2E riêng scripts/e2e-class-room-chat.sh).
  # Ở đây chỉ cần danh sách không lỗi: stub "không có phòng nào". KHÔNG chạy production.
  cat <<'SQL3'
create or replace function public.classchat_rooms(p_limit int default 50)
returns table(class_id uuid, class_name text, class_code text, last_seq bigint, last_body text, last_sender_name text, last_mine boolean, last_at timestamptz,
              unread int, member_count int, can_send boolean, archived boolean, support boolean)
language sql stable as $f$ select null::uuid, null::text, null::text, null::bigint, null::text, null::text, null::boolean, null::timestamptz, null::int, null::int, null::boolean, null::boolean, null::boolean where false $f$;
grant execute on function public.classchat_rooms(int) to authenticated;
SQL3
}
