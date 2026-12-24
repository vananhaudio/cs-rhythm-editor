-- CHỈ ĐỌC: mốc dữ liệu, mỗi dòng "loại|khoá|giá trị". Không xuất nội dung — chỉ id, mã băm, liên kết.
select * from (
  select 'count' k, 'musicxml_library' o, count(*)::text v from public.musicxml_library
  union all select 'count', 'chord_sheets', count(*)::text from public.chord_sheets
  union all select 'count', 'chord_sheet_versions', count(*)::text from public.chord_sheet_versions
  union all select 'count', 'nhipphach_scores', count(*)::text from public.nhipphach_scores
  union all select 'musicxml', id::text, md5(concat_ws('|', content_hash, encode(sha256(convert_to(musicxml_text, 'UTF8')), 'hex'), size_bytes, title,
      composer, original_filename, band_id, archived_at, created_by, created_at, updated_at)) from public.musicxml_library
  union all select 'chord_sheet', id::text, md5(concat_ws('|', title, composer, canonical_version_id, band_id, archived_at, created_by, updated_at)) from public.chord_sheets
  union all select 'chord_version', id::text, md5(concat_ws('|', sheet_id, version_number, parent_version_id, text_hash,
      encode(sha256(convert_to(text, 'UTF8')), 'hex'), review_status, anchors::text, sources::text, contributed_by)) from public.chord_sheet_versions
  union all select 'storage_chord_source', name, md5(coalesce(metadata ->> 'size', '')) from storage.objects where bucket_id = 'chord-sheet-sources'
  union all select 'capability', tool_id || '.' || role || '.' || capability, allowed::text from public.tool_capabilities where tool_id in ('chordlib', 'nhipphach', 'music_library')
  union all select 'role_count', coalesce(role, '?') || '/' || coalesce(status, '?'), count(*)::text from public.app_users group by role, status
  -- Liên kết cũ: khoá = dòng tham chiếu, giá trị = đích + còn tìm thấy đích không.
  union all select 'link_post_chord', p.id::text, (p.tool_share ->> 'version_id') || '|' || exists (select 1 from public.chord_sheet_versions v where v.id::text = p.tool_share ->> 'version_id')::text
    from public.class_posts p where p.tool_share ->> 'tool' = 'chord_sheet'
  union all select 'link_dm_chord', conversation_id::text || ':' || seq, ref_key || '|' || exists (select 1 from public.chord_sheet_versions v where v.id::text = m.ref_key)::text
    from public.dm_messages m where ref_type = 'chord_sheet'
  union all select 'link_team_chord', id::text, concat_ws('|', chord_sheet_id, chord_version_id, exists (select 1 from public.chord_sheet_versions v where v.id = t.chord_version_id and v.sheet_id = t.chord_sheet_id)::text)
    from public.teams t where chord_version_id is not null
  union all select 'link_take_xml', id::text, musicxml_score_hash from public.takes where musicxml_score_hash is not null
  union all select 'link_team_score', team_id::text, content_hash from public.team_musicxml_scores
  union all select 'link_midi_track', id::text, md5(source::text) from public.teamlab_midi_tracks where source::text ~* 'musicxml|libraryId'
  union all select 'link_snapshot', id::text, snapshot_hash from public.teamlab_version_snapshots
  union all select 'link_np_version', id::text, sha256 from public.nhipphach_score_versions
  union all select 'link_artifact', id::text, content_sha256 from public.tool_artifacts where content_sha256 is not null
) x order by 1, 2;
