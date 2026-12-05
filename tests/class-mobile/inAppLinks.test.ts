/**
 * 1.8.2 — Liên kết nội bộ trong khung Class Mobile + hộp thoại không cướp focus.
 * Khung điều hướng bằng ngăn xếp (không theo URL): <a href="/me/..."> thường sẽ tải lại trang và mất đích đến.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { resolveInAppLink, isPlainLinkClick } from "../../src/class-mobile/inAppLinks.ts";

const ORIGIN = "https://localhost";
const CONV = "72ef1885-9711-4378-bb2e-5bf42bb42742";
const CLS = "b1000000-0000-4000-8000-000000000001";
const NOTE = "4d0f8c46-263c-44ce-90af-dc55748a9965";

test('"Mở cuộc trò chuyện" → màn hội thoại, không tải lại trang', () => {
  assert.deepEqual(resolveInAppLink(`/me/chat/${CONV}`, ORIGIN)?.view, { kind: "chatConversation", conversationId: CONV });
});
test('"Mở vùng khoanh" (?note=) → màn Buổi kèm id ghi chú (khung không đổi URL nên mang theo trong view)', () => {
  assert.deepEqual(resolveInAppLink(`/me/classes/${CLS}/sessions/1?note=${NOTE}`, ORIGIN)?.view, { kind: "session", classId: CLS, sessionNo: 1, note: NOTE });
  assert.deepEqual(resolveInAppLink(`/me/classes/${CLS}/sessions/1?note=khong-phai-uuid`, ORIGIN)?.view, { kind: "session", classId: CLS, sessionNo: 1 });
});
test("các màn /me khác: trang cá nhân, lớp, bạn bè, thông báo", () => {
  assert.equal(resolveInAppLink(`/me/classes/${CLS}`, ORIGIN)?.view.kind, "class");
  assert.deepEqual(resolveInAppLink("/me/friends", ORIGIN)?.view, { kind: "section", section: "friends" });
  assert.deepEqual(resolveInAppLink("/me/notices", ORIGIN)?.view, { kind: "notices" });
  assert.deepEqual(resolveInAppLink("/me/chat/system", ORIGIN)?.view, { kind: "notices" });   // đường cũ → Thông báo
});
test("KHÔNG chặn: liên kết ngoài, khác origin, ngoài /me, /me gốc, deep link cũ ?tab=", () => {
  assert.equal(resolveInAppLink("https://zalo.me/abc", ORIGIN), null);
  assert.equal(resolveInAppLink(`https://class.vananhaudio.com/me/chat/${CONV}`, ORIGIN), null);
  assert.equal(resolveInAppLink("/learn", ORIGIN), null);
  assert.equal(resolveInAppLink("/tuner", ORIGIN), null);
  assert.equal(resolveInAppLink("/me", ORIGIN), null);
  assert.equal(resolveInAppLink("/me/", ORIGIN), null);
  assert.equal(resolveInAppLink("/me?tab=hoc", ORIGIN), null);
  assert.equal(resolveInAppLink("mailto:a@b.c", ORIGIN), null);
  assert.equal(resolveInAppLink("", ORIGIN), null);
  assert.equal(resolveInAppLink(undefined, ORIGIN), null);
});
test("Deep Linking 1.8.0 không bị bộ chặn đụng tới: link bài hát công khai /teamlab/song/… và mọi đường ngoài /me", () => {
  assert.equal(resolveInAppLink("/teamlab/song/co-chang-trai-viet-len-cay", ORIGIN), null);
  assert.equal(resolveInAppLink("https://class.vananhaudio.com/teamlab/song/abc", "https://class.vananhaudio.com"), null);
  assert.equal(resolveInAppLink("/khobaigiang", ORIGIN), null);
});
test("chỉ chặn cú chạm/nhấp thường (không phím bổ trợ, không tab mới, không tải về)", () => {
  const base = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
  assert.equal(isPlainLinkClick(base, { hasDownload: false }), true);
  assert.equal(isPlainLinkClick({ ...base, metaKey: true }, { hasDownload: false }), false);
  assert.equal(isPlainLinkClick({ ...base, button: 1 }, { hasDownload: false }), false);
  assert.equal(isPlainLinkClick({ ...base, defaultPrevented: true }, { hasDownload: false }), false);
  assert.equal(isPlainLinkClick(base, { target: "_blank", hasDownload: false }), false);
  assert.equal(isPlainLinkClick(base, { hasDownload: true }), false);
});

test("khung gắn bộ chặn liên kết và mở lạnh theo địa chỉ", () => {
  const sh = readFileSync(join(import.meta.dirname, "../../src/class-mobile/MobileShell.tsx"), "utf8");
  assert.match(sh, /resolveInAppLink/);
  assert.match(sh, /document\.addEventListener\('click'/);
  assert.match(sh, /noteId=\{view\.note\}/);
});

// ── Hộp thoại không cướp focus ──
// Effect vừa .focus() vừa phụ thuộc một callback (onClose…) chạy lại mỗi lần cha render lại ⇒ ô nhập trong hộp thoại mất focus
// (trong khung Mobile, bàn phím mở/đóng làm cha render lại ⇒ "Tìm bạn bè" không gõ được). Phải tách: focus [] + Esc qua useLatest.
function srcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...srcFiles(p));
    else if (/\.tsx$/.test(n)) out.push(p);
  }
  return out;
}
test("không effect nào vừa focus() vừa phụ thuộc onClose/onDismiss/onCancel", () => {
  const bad: string[] = [];
  for (const f of srcFiles(join(import.meta.dirname, "../../src"))) {
    const t = readFileSync(f, "utf8");
    for (const chunk of t.split(/useEffect\(/).slice(1)) {   // mỗi chunk bắt đầu tại một useEffect; deps = mảng sau dấu "}, [" đầu tiên
      const end = chunk.search(/\}, \[([^\]]*)\]\)/);
      if (end < 0) continue;
      const body = chunk.slice(0, end), deps = /\}, \[([^\]]*)\]\)/.exec(chunk.slice(end))![1];
      if (/NoticesPopover|ClassLearningWays/.test(f)) continue;   // focus nằm trong handler Esc/phím mũi tên, không phải lúc mở
      if (/\.focus\(\)/.test(body) && /\bon(Close|Dismiss|Cancel)\b/.test(deps)) bad.push(f.split("/src/")[1] + " :: deps [" + deps + "]");
    }
  }
  assert.deepEqual(bad, [], "effect cướp focus mỗi lần callback đổi danh tính:\n" + bad.join("\n"));
});
