// TƯƠNG THÍCH NGƯỢC: mọi dạng link đã từng được chia sẻ ra ngoài phải tiếp tục hoạt động (hoặc mở web đúng chỗ), không bao giờ "reject" im lặng.
// Thêm dạng link mới đã phát hành vào bảng này; KHÔNG sửa/xoá dòng cũ.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyLink } from '../../src/deeplink/classifyLink.ts'

const H = 'https://class.vananhaudio.com'
const UUID = '02db9575-5b7e-4c1c-9a3e-0123456789ab'
const CASES: { name: string; url: string; verdict: string; route?: string }[] = [
  { name: 'bài hát công khai (nút Chia sẻ từ 1.7.0)', url: `${H}/teamlab/song/con-duong-xua-em-di-daisy-pham-va-huu-th-b016e`, verdict: 'open', route: 'publicSong' },
  { name: 'bài hát + tham số theo dõi của Zalo/Facebook', url: `${H}/teamlab/song/mua-thu-cho-em-1a093?zarsrc=1303&utm_source=zalo`, verdict: 'open', route: 'publicSong' },
  { name: 'bài hát có dấu / cuối', url: `${H}/teamlab/song/mua-thu-cho-em-1a093/`, verdict: 'open', route: 'publicSong' },
  { name: 'bài hát viết hoa host', url: `https://CLASS.vananhaudio.com/teamlab/song/mua-thu-cho-em-1a093`, verdict: 'open', route: 'publicSong' },
  { name: 'bài hát qua scheme riêng của app', url: 'tvaguitar://open/teamlab/song/mua-thu-cho-em-1a093', verdict: 'open', route: 'publicSong' },
  { name: 'link phòng Studio Team công khai (Chia sẻ Studio từ 1.7.0)', url: `${H}/teamlab/band/tinh-ca-cua-linh-e7004/room/studio/${UUID}`, verdict: 'open', route: 'studioRoom' },
  { name: 'trang Band công khai → mở web', url: `${H}/teamlab/band/tinh-ca-cua-linh-e7004`, verdict: 'invalid', route: 'studioRoom' },
  { name: 'Home TeamLab → mở web', url: `${H}/teamlab/`, verdict: 'unsupported' },
  { name: 'link Team riêng tư dạng hash (không bao giờ vào app qua https)', url: `${H}/teamlab/#/project/6d8e2c4a-0000-4000-8000-000000000001/team/${UUID}`, verdict: 'unsupported' },
  { name: 'trình phát nhúng của bài hát', url: `${H}/teamlab/song/mua-thu-cho-em-1a093?embed=1`, verdict: 'embed' },
  { name: 'trang Class khác (chat, lớp) → mở web', url: `${H}/me/chat`, verdict: 'unsupported' },
  { name: 'link mời nhóm Class', url: `${H}/me/groups/join/abc123`, verdict: 'unsupported' },
]

for (const c of CASES) {
  test(`link cũ còn dùng được: ${c.name}`, () => {
    const v = classifyLink(c.url)
    assert.equal(v.verdict, c.verdict, JSON.stringify(v))
    if (c.route) assert.equal((v as { route?: string }).route, c.route)
    // mọi link không mở thẳng vào app đều có địa chỉ web tương ứng cùng tên miền chính thức (không mất đích)
    if (v.verdict !== 'reject') assert.ok(((v as { webUrl: string }).webUrl).startsWith(H + '/'))
  })
}

test('link phòng cũ bị hỏng (uuid sai) → báo "không hợp lệ" và mở web, không phải reject', () => {
  const v = classifyLink(`${H}/teamlab/band/x-1a2b3/room/studio/not-a-uuid`)
  assert.equal(v.verdict, 'invalid')
})

test('link sao chép hỏng từ app 1.7.0 (capacitor://localhost, https://localhost) KHÔNG được coi là link của TVA', () => {
  assert.equal(classifyLink('capacitor://localhost/teamlab/song/mua-thu-cho-em-1a093').verdict, 'reject')
  assert.equal(classifyLink('https://localhost/teamlab/song/mua-thu-cho-em-1a093').verdict, 'reject')
})
