#!/usr/bin/env python3
"""Sinh SQL liên kết tác phẩm theo lựa chọn Owner. Một transaction = một batch (hoàn tác bằng music_undo).

    link_works.py <de-xuat.json> <picks.json> > lien-ket.sql     # rồi: prod-db.py dryrun / migrate
picks.json: {"<key>": {"s": "yes"|"no"|"", "title": …, "composer": …, "off": [mã tách riêng]}}
Nhóm "yes" → một tác phẩm. Nhóm không xác nhận và sản phẩm bị bỏ chọn → mỗi sản phẩm một tác phẩm riêng
(liên kết lại sau bằng music_move/music_merge). KHÔNG gộp phiên bản MusicXML.
"""
import json, sys

works = json.load(open(sys.argv[1], encoding='utf-8'))
picks = json.load(open(sys.argv[2], encoding='utf-8'))
lit = lambda s: "'" + str(s).replace("'", "''") + "'"
out, n_work, n_item = [], 0, 0


def work(title, composer, items):
    global n_work, n_item
    n_work += 1
    n_item += len(items)
    body = [f"  v := (public.music_work_create({lit(title)}, {lit(composer) if composer else 'null'}) ->> 'work_id')::uuid;"]
    body += [f"  perform public.music_link(v, {lit(i['kind'])}, {lit(i['id'])});" for i in items]
    out.append('do $w$\ndeclare v uuid;\nbegin\n' + '\n'.join(body) + '\nend $w$;')


def own(item):          # chưa đủ căn cứ: tác phẩm riêng theo đúng tên/tác giả đang ghi trên sản phẩm
    composer = item['meta'].split(' · ')[0]
    work(item['title'], '' if composer in ('chưa ghi tác giả', '..') else composer, [item])


for w in works:
    p = picks.get(w['key']) or {}
    single = w['level'] == 'rieng'
    if p.get('s') != 'yes':
        for i in w['items']:
            own(i)
        continue
    off = set(p.get('off') or [])
    items = [i for i in w['items'] if i['k'] not in off]
    if items:
        composer = p['composer'] if 'composer' in p else w['composer']
        work((p.get('title') or '').strip() or w['title'], composer.strip(), items)
    for i in w['items']:
        if i['k'] in off:
            own(i)
print(f"-- {n_work} tác phẩm, {n_item} sản phẩm, không gộp phiên bản. KHÔNG begin/commit.")
print("set local lock_timeout = '3s';")
print("do $a$ begin\n  if (select count(*) from public.music_works) <> 0 then raise exception 'đã có tác phẩm — không chạy lại'; end if;\n"
      "  perform set_config('request.jwt.claim.sub', (select id::text from public.app_users where role = 'admin' and status = 'active'), true);\nend $a$;")
print('\n'.join(out))
print(f"""do $c$ begin
  if (select count(*) from public.music_works where status = 'active') <> {n_work}
     or (select count(*) from public.music_work_items) <> {n_item} then raise exception 'số liên kết không khớp kế hoạch'; end if;
  if (select count(*) from public.music_product_access) <> 0 then raise exception 'quyền bị thay đổi'; end if;
end $c$;
select (select count(*) from public.music_works) tac_pham, (select count(*) from public.music_work_items) san_pham_lien_ket,
       (select count(*) from public.music_xml_versions) phien_ban_xml, txid_current() batch;""")
