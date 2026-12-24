#!/usr/bin/env python3
"""Sinh SQL liên kết tác phẩm theo đúng lựa chọn Owner đã xác nhận. Một transaction = một batch (hoàn tác bằng music_undo).

    link_works.py <de-xuat.json> <picks.json> > lien-ket.sql     # rồi: prod-db.py dryrun / migrate
picks.json: {"<key>": {"s": "yes"|"no"|"", "title": …, "composer": …, "off": [mã bỏ], "v": "rieng"|"gop"}}
Chỉ nhóm "yes" được làm. Chỉ dùng mã sản phẩm có trong đề xuất; tên/tác giả lấy theo Owner sửa.
"""
import json, sys

works = json.load(open(sys.argv[1], encoding='utf-8'))
picks = json.load(open(sys.argv[2], encoding='utf-8'))
lit = lambda s: "'" + str(s).replace("'", "''") + "'"
out, n_work, n_item, n_adopt = [], 0, 0, 0
for w in works:
    p = picks.get(w['key']) or {}
    if p.get('s') != 'yes':
        continue
    off = set(p.get('off') or [])
    items = [i for i in w['items'] if i['k'] not in off]
    if not items:
        continue
    n_work += 1
    n_item += len(items)
    title = (p.get('title') or '').strip() or w['title']
    composer = (p.get('composer') or '').strip()
    body = [f"  v := (public.music_work_create({lit(title)}, {lit(composer) if composer else 'null'}) ->> 'work_id')::uuid;"]
    body += [f"  perform public.music_link(v, {lit(i['kind'])}, {lit(i['id'])});" for i in items]
    if p.get('v') == 'gop' and w.get('variants'):
        keys = [k for k in w['variants'] if k not in off]
        by = {i['k']: i for i in w['items']}
        for src in keys[1:]:          # theo thứ tự ngày tạo: bản mới nhất thành phiên bản hiện hành
            n_adopt += 1
            tgt = lit(by[keys[0]]['id'])
            body.append(f"  perform public.music_xml_adopt({lit(by[src]['id'])}, {tgt}, "
                        f"(select c.version_id from public.music_xml_current c where c.musicxml_id = {tgt}));")
    out.append('do $w$\ndeclare v uuid;\nbegin\n' + '\n'.join(body) + '\nend $w$;')
if not out:
    sys.exit('không có nhóm nào được đồng ý')
print(f"-- {n_work} tác phẩm, {n_item} sản phẩm, {n_adopt} lần gộp phiên bản. KHÔNG begin/commit.")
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
