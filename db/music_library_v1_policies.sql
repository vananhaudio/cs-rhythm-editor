-- music_library_v1 — 3 policy giới hạn (RESTRICTIVE). Chạy NGAY SAU setup, transaction riêng. Idempotent.
-- CREATE POLICY khoá auth.* + storage.* tới hết transaction: gói trong MỘT câu lệnh để khoá dưới một giây.
set local lock_timeout = '3s';
do $p$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'music_access_chord_files') then
    create policy music_access_chord_files on storage.objects as restrictive for select to authenticated
      using (bucket_id <> 'chord-sheet-sources' or public.music_chord_file_ok(name));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'musicxml_library' and policyname = 'music_access_read') then
    create policy music_access_read on public.musicxml_library as restrictive for select to authenticated
      using (public.music_xml_can_see(id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'musicxml_library' and policyname = 'music_access_update') then
    create policy music_access_update on public.musicxml_library as restrictive for update to authenticated
      using (public.music_xml_can_see(id)) with check (public.music_xml_can_see(id));
  end if;
end $p$;
