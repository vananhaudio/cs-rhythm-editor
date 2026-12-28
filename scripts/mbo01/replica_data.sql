-- CHỈ ĐỌC: dữ liệu tối thiểu để diễn tập trên bản sao. KHÔNG xuất tên, email, điện thoại. Đầu ra không commit.
select json_build_object('t', t, 'r', r)::text from (
  select 'app_users' t, jsonb_build_object('id', u.id, 'role', u.role, 'status', u.status, 'name', 'u', 'email', u.id || '@replica.local') r from public.app_users u
   where u.role <> 'student' or u.id in (select user_id from public.teamlab_band_members union select user_id from public.teamlab_band_roles
      union select created_by from public.musicxml_library union select contributed_by from public.chord_sheet_versions union select created_by from public.chord_sheets)
      or u.id in (select id from public.app_users where role = 'student' order by id limit 3)
  union all select 'teamlab_bands', to_jsonb(x) from public.teamlab_bands x
  union all select 'teamlab_band_members', to_jsonb(x) from public.teamlab_band_members x
  union all select 'teamlab_band_roles', to_jsonb(x) from public.teamlab_band_roles x
  union all select 'teamlab_project_members', jsonb_build_object('project_id', x.project_id, 'user_id', x.user_id, 'role', x.role) from public.teamlab_project_members x
  union all select 'edu_tools', to_jsonb(x) from public.edu_tools x
  union all select 'tool_capabilities', to_jsonb(x) from public.tool_capabilities x
  union all select 'nhipphach_scores', to_jsonb(x) from public.nhipphach_scores x
) s;
