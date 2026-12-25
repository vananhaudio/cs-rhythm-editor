// MBO 03 G2 — phân quyền "Cho phép dùng" trên Supabase LOCAL (GoTrue + PostgREST thật). Không chạm production.
//   STACK=<thư mục supabase local> DB_PORT=55122 node db/tests/local/music_arrangement_release.test.mjs
// Cần: schema + music_arrangement_v1 + release_v1 đã nạp, có ít nhất một bản phối 2 phiên bản. Bài kiểm tự dọn dữ liệu nó tạo.
import { execFileSync } from 'node:child_process';
const DB_PORT = process.env.DB_PORT ?? '55122';
const env = Object.fromEntries(execFileSync('supabase', ['status', '-o', 'env'], { cwd: process.env.STACK, encoding: 'utf8' }).split('\n').map(l => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map(m => [m[1], m[2]]));
if (!env.API_URL?.startsWith('http://127.0.0.1:')) throw new Error('chỉ chạy trên Supabase local');
const sql = q => execFileSync('/opt/homebrew/opt/postgresql@17/bin/psql', ['-X', '-At', '-h', '127.0.0.1', '-p', DB_PORT, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', q], { env: { ...process.env, PGPASSWORD: 'postgres' }, encoding: 'utf8' }).trim();
let ok = 0, bad = 0;
const check = (name, cond, info = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' — ' + info : ''}`); };
const PW = 'Test-1234-local';
const login = async k => (await (await fetch(`${env.API_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.ANON_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ email: `${k}@example.invalid`, password: PW }) })).json()).access_token;
const rpc = async (tok, fn, args = {}) => { const r = await fetch(`${env.API_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: env.ANON_KEY, authorization: `Bearer ${tok ?? env.ANON_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(args) }); return { status: r.status, body: await r.json().catch(() => null) }; };

const [arr, work] = sql(`select a.id||' '||a.work_id from public.music_arrangements a where (select count(*) from public.music_arrangement_versions v where v.arrangement_id=a.id)>=2 and a.archived_at is null order by a.name, a.id limit 1`).split(' ');
const [v1, v2] = sql(`select string_agg(id::text,' ' order by version_number) from public.music_arrangement_versions where arrangement_id='${arr}'`).split(' ');
// Hai Band thử; mỗi vai một người.
const P = 'dddd0000-0000-4000-8000-00000000000a', B1 = 'bbbbbbbb-0000-4000-8000-000000000001', B2 = 'bbbbbbbb-0000-4000-8000-000000000002';
sql(`insert into public.teamlab_bands(id,project_id,name) values('${B1}','${P}','Band thử 1'),('${B2}','${P}','Band thử 2') on conflict (id) do nothing`);
const uid = k => sql(`select id from auth.users where email='${k}@example.invalid'`);
const setRole = (k, band, role) => { sql(`insert into public.teamlab_project_members(project_id,user_id,role) values('${P}','${uid(k)}','member') on conflict do nothing`); sql(`insert into public.teamlab_band_members(band_id,project_id,user_id) values('${band}','${P}','${uid(k)}') on conflict do nothing`); sql(`delete from public.teamlab_band_roles where user_id='${uid(k)}' and band_id='${band}'`); if (role) sql(`insert into public.teamlab_band_roles(band_id,project_id,user_id,role) values('${band}','${P}','${uid(k)}','${role}')`); };
const tok = {}; for (const k of ['admin', 'leadera', 'membera', 'outsider']) tok[k] = await login(k);
sql(`alter table public.music_arrangement_releases disable trigger user; delete from public.music_arrangement_releases; alter table public.music_arrangement_releases enable trigger user`);
setRole('membera', B1, 'leader'); setRole('outsider', B1, null);

const cat = async (who, band = B1) => (await rpc(tok[who], 'music_release_catalog', { p_band_id: band })).body;
const get = (who, ver, band = B1) => rpc(tok[who], 'music_release_get', { p_band_id: band, p_version_id: ver });

check('chưa cho phép gì: Trưởng Band thấy danh mục rỗng', JSON.stringify(await cat('membera')) === '[]');
check('chưa cho phép: Trưởng Band không lấy được phiên bản', (await get('membera', v1)).status >= 400);
check('Trưởng Band không tự cho phép được', (await rpc(tok.membera, 'music_release_set', { p_arrangement_id: arr, p_version_id: v1 })).status === 403);
check('người chưa đăng nhập không cho phép được', (await rpc(null, 'music_release_set', { p_arrangement_id: arr, p_version_id: v1 })).status >= 400);
check('quản trị cho phép V1', (await rpc(tok.admin, 'music_release_set', { p_arrangement_id: arr, p_version_id: v1 })).status === 200);
const c1 = await cat('membera');
check('Trưởng Band thấy đúng một mục, là V1', c1.length === 1 && c1[0].version_id === v1 && c1[0].work_id === work, JSON.stringify(c1.map(x => x.version_number)));
check('danh mục không lộ dự án/tệp/ghi chú', !('project_text' in c1[0]) && !('midi_base64' in c1[0]) && !('note' in c1[0]));
const g = await get('membera', v1);
check('Trưởng Band lấy được tệp V1', g.status === 200 && g.body.midi_base64.length > 100 && /^[0-9a-f]{64}$/.test(g.body.midi_sha256));
check('thành phẩm không kèm dự án sản xuất', !('project' in g.body) && !('project_text' in g.body) && !('provenance' in g.body));
check('V2 (mới hơn, chưa cho phép): không lấy được', (await get('membera', v2)).status >= 400);
for (const fn of ['music_arr_list', 'music_arr_get']) {
  const r = await rpc(tok.membera, fn, fn === 'music_arr_list' ? { p_work_id: work } : { p_version_id: v1 });
  check(`Trưởng Band vẫn KHÔNG vào được kho sản xuất (${fn})`, r.status === 403);
}
check('Trưởng Band không đọc thẳng bảng nhật ký', (await fetch(`${env.API_URL}/rest/v1/music_arrangement_releases?select=*`, { headers: { apikey: env.ANON_KEY, authorization: `Bearer ${tok.membera}` } })).status >= 400);
check('Trưởng Band Band 1 không dùng được cho Band 2', JSON.stringify(await cat('membera', B2)) === '[]' && (await get('membera', v1, B2)).status === 403);
for (const role of [null, 'music_editor', 'deputy']) {
  setRole('outsider', B1, role);
  check(`vai ${role ?? 'không vai'}: không thấy, không lấy được`, JSON.stringify(await cat('outsider')) === '[]' && (await get('outsider', v1)).status === 403);
}
setRole('outsider', B1, null);
check('trưởng dự án (không phải Trưởng Band): không lấy được', (await get('leadera', v1)).status === 403);
sql(`update public.app_users set status='locked' where id='${uid('membera')}'`);
check('tài khoản bị khoá: không lấy được', (await get('membera', v1)).status === 403);
sql(`update public.app_users set status='active' where id='${uid('membera')}'`);
await rpc(tok.admin, 'music_release_set', { p_arrangement_id: arr, p_version_id: v2 });
check('đổi sang V2: V1 hết dùng, V2 dùng được', (await get('membera', v1)).status >= 400 && (await get('membera', v2)).status === 200);
await rpc(tok.admin, 'music_release_set', { p_arrangement_id: arr, p_version_id: null });
check('ngừng dùng: không còn gì', JSON.stringify(await cat('membera')) === '[]' && (await get('membera', v2)).status >= 400);
check('phiên bản của bản phối khác bị từ chối', (await rpc(tok.admin, 'music_release_set', { p_arrangement_id: arr, p_version_id: sql(`select id from public.music_arrangement_versions where arrangement_id<>'${arr}' limit 1`) })).status === 400);
let immutable = false; try { sql(`delete from public.music_arrangement_releases`); } catch { immutable = true; }
check('nhật ký cho phép không xoá/sửa được', immutable);
sql(`alter table public.music_arrangement_releases disable trigger user; delete from public.music_arrangement_releases; alter table public.music_arrangement_releases enable trigger user`);
setRole('membera', B1, null);
sql(`delete from public.teamlab_band_members where band_id in ('${B1}','${B2}'); delete from public.teamlab_bands where id in ('${B1}','${B2}'); delete from public.teamlab_project_members where project_id='${P}' and user_id='${uid('outsider')}'`);
console.log(`${ok}/${ok + bad} đạt`); process.exit(bad ? 1 : 0);
