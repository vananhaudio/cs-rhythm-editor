"""Kiểm qua HTTP trên Supabase LOCAL: người dùng đăng nhập thật → JWT → PostgREST/Storage. Không in khoá."""
import json, subprocess, sys, urllib.request, urllib.error, hashlib

env = dict(l.strip().split('=', 1) for l in open(sys.argv[1]) if '=' in l)
env = {k: v.strip('"') for k, v in env.items()}
API, ANON, SERVICE = env['API_URL'], env['ANON_KEY'], env['SERVICE_ROLE_KEY']
assert API.startswith('http://127.0.0.1'), 'chỉ chạy trên máy'
DB, PSQL = sys.argv[2], sys.argv[3]
failed = False


def sql(q):
    return subprocess.run([PSQL, '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', DB, '-c', q], check=True, capture_output=True, text=True).stdout.strip()


def http(method, path, token=None, body=None, key=ANON, headers=None, raw=None):
    h = {'apikey': key, 'Authorization': f'Bearer {token or key}', **(headers or {})}
    data = raw
    if body is not None:
        data, h['Content-Type'] = json.dumps(body).encode(), 'application/json'
    try:
        with urllib.request.urlopen(urllib.request.Request(API + path, data=data, headers=h, method=method), timeout=30) as r:
            t = r.read()
            return r.status, (json.loads(t) if t[:1] in (b'[', b'{', b'"') else t), dict(r.headers)
    except urllib.error.HTTPError as e:
        t = e.read()
        return e.code, (json.loads(t) if t[:1] == b'{' else t), dict(e.headers)


def check(cond, msg, detail=''):
    global failed
    failed |= not cond
    print(('PASS ' if cond else 'FAIL ') + 'HTTP ' + msg + ('' if cond else f' — {str(detail)[:200]}'))


def login(name, role):
    email, pw = f'{name}@http.test', 'Test-only-password-1'
    s, u, _ = http('POST', '/auth/v1/admin/users', key=SERVICE, body={'email': email, 'password': pw, 'email_confirm': True})
    assert s in (200, 201), (s, u)
    sql(f"insert into public.app_users (id, role, name, email) values ('{u['id']}', '{role}', '{name}', '{email}')")
    s, tok, _ = http('POST', '/auth/v1/token?grant_type=password', body={'email': email, 'password': pw})
    assert s == 200, (s, tok)
    return u['id'], tok['access_token']


def rpc(tok, fn, **args):
    return http('POST', f'/rest/v1/rpc/{fn}', tok, args)


teacher, T = login('thay', 'teacher')
member, M = login('tv', 'student')
editor, E = login('bt', 'student')
outsider, O = login('ngoai', 'student')
band = 'b1000000-0000-4000-8000-000000000001'
sql(f"insert into public.teamlab_band_members (band_id, user_id) values ('{band}','{member}'), ('{band}','{editor}')")
sql(f"insert into public.teamlab_band_roles (band_id, user_id, role) values ('{band}','{editor}','music_editor')")

xml = '<?xml version="1.0"?><score-partwise><work><work-title>http-mat</work-title></work></score-partwise>'
sha = hashlib.sha256(xml.encode()).hexdigest()
s, caps, _ = rpc(T, 'my_music_caps')
check(s == 200 and caps['publish'], 'PostgREST nhận RPC mới, giáo viên đăng nhập thật có quyền phát hành', (s, caps))
s, r, _ = rpc(E, 'music_xml_create', p_title='HTTP Bí Mật', p_composer=None, p_original_filename='h.xml', p_musicxml_text=xml,
              p_visibility='band', p_band_id=band)
check(s == 200, 'biên tập Band tạo bản nhạc giới hạn', (s, r))
xid = r['musicxml_id']
for who, tok, n in (('thành viên Band', M, 1), ('người ngoài', O, 0), ('giáo viên ngoài Band', T, 0)):
    s, rows, hd = http('GET', f'/rest/v1/musicxml_library?select=id,title&id=eq.{xid}', tok, headers={'Prefer': 'count=exact'})
    check(s in (200, 206) and len(rows) == n and hd.get('Content-Range', '').endswith(f'/{n}'), f'{who}: đọc thẳng bảng qua REST thấy {n}, số đếm {n}', (s, rows, hd.get('Content-Range')))
s, rows, _ = http('GET', f'/rest/v1/musicxml_library?select=musicxml_text&content_hash=eq.{sha}', O)
check(rows == [], 'người ngoài: không dò được bằng mã băm', rows)
s, r, _ = rpc(M, 'music_xml_version_list', p_musicxml_id=xid)
check(s == 200 and len(r) == 1, 'thành viên lấy được phiên bản', (s, r))
vid = r[0]['version_id']
s, r, _ = rpc(O, 'music_xml_version_get', p_version_id=vid)
check(s >= 400 and 'MUSIC_NOT_FOUND' in r.get('message', ''), 'người ngoài: không lấy được phiên bản bằng id', (s, r))
s, r, _ = http('GET', '/rest/v1/music_works', O)
check(s in (401, 403, 404), 'bảng music_* không đọc được qua REST', (s, r))
s, r, _ = rpc(None, 'music_work_search', p_query='')
check(s in (401, 403, 404), 'anon không gọi được RPC', (s, r))

# Phát hành + xung đột + đường ghi đè cũ
xml2 = xml.replace('http-mat', 'http-mat-2')
s, r, _ = rpc(T, 'music_xml_publish', p_musicxml_id=sql("select id from public.musicxml_library where original_filename='1.xml'"),
              p_base_version_id=None, p_musicxml_text=xml2)
check(s >= 400 and 'MUSIC_VERSION_CONFLICT' in r.get('message', ''), 'phát hành thiếu bản nền → xung đột', (s, r))
l1 = sql("select id from public.musicxml_library where original_filename='1.xml'")
base = sql(f"select version_id from public.music_xml_current where musicxml_id='{l1}'")
s, r, _ = rpc(T, 'music_xml_publish', p_musicxml_id=l1, p_base_version_id=base, p_musicxml_text=xml2)
check(s == 200 and r['created'], 'phát hành đúng bản nền', (s, r))
s, r, _ = rpc(T, 'music_xml_publish', p_musicxml_id=l1, p_base_version_id=base, p_musicxml_text=xml)
check(s >= 400 and 'MUSIC_VERSION_CONFLICT' in r.get('message', ''), 'người thứ hai dùng bản nền cũ → xung đột', (s, r))
body = {'musicxml_text': xml, 'content_hash': sha, 'size_bytes': len(xml.encode())}
s, r, _ = http('PATCH', f'/rest/v1/musicxml_library?id=eq.{l1}', T, body)
check(s >= 400 and 'MUSIC_XML_LOCKED' in r.get('message', ''), 'PATCH ghi đè nội dung qua REST bị khoá', (s, r))
s, r, _ = http('PATCH', f'/rest/v1/musicxml_library?id=eq.{l1}', T, {'title': 'Thành Phố Buồn'})
check(s in (200, 204), 'sửa tên qua REST như cũ vẫn chạy', (s, r))

# Hợp âm giới hạn + sheet nguồn trong Storage thật
vchord = '0c0c0c0c-0000-4000-8000-00000000000c'
path = f'{editor}/{vchord}/1.png'
s, r, _ = http('POST', f'/storage/v1/object/chord-sheet-sources/{path}', E, raw=b'\x89PNG fake', headers={'Content-Type': 'image/png'})
check(s == 200, 'tải sheet nguồn lên Storage thật', (s, r))
src = [{'path': path, 'mime': 'image/png', 'sha256': hashlib.sha256(b'\x89PNG fake').hexdigest()}]
s, r, _ = rpc(E, 'chord_sheet_contribute', p_text='[Am]http mật', p_title='HTTP Hợp Âm Mật', p_composer=None, p_meter=None,
              p_suggested_bpm=None, p_sources=src, p_version_id=vchord)
check(s == 200, 'đóng góp kèm sheet nguồn (đường cũ)', (s, r))
sheet = r['sheet_id']
s, _, _ = http('GET', f'/storage/v1/object/authenticated/chord-sheet-sources/{path}', T)
check(s == 200, 'trước khi giới hạn: giáo viên đọc được sheet nguồn như cũ', s)
sql(f"""insert into public.music_product_access (chord_sheet_id, visibility, band_id, owner_id) values ('{sheet}','band','{band}','{editor}')""")
for who, tok, ok_ in (('giáo viên ngoài Band', T, False), ('người tạo', E, True)):
    s, _, _ = http('GET', f'/storage/v1/object/authenticated/chord-sheet-sources/{path}', tok)
    check((s == 200) == ok_, f'sau khi giới hạn: {who} {"đọc được" if ok_ else "KHÔNG đọc được"} sheet nguồn', s)
s, r, _ = rpc(T, 'chord_sheet_search', p_query='HTTP Hợp Âm')
check(s == 200 and r == [], 'giáo viên ngoài Band: tìm hợp âm qua REST không thấy', (s, r))
s, r, _ = rpc(T, 'chord_sheet_get', p_version_id=vchord)
check(s >= 400 and 'CHORDLIB_NOT_FOUND' in r.get('message', ''), 'giáo viên ngoài Band: không mở được bằng id', (s, r))
sys.exit(1 if failed else 0)
