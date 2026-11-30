/**
 * Phản hồi bài trả HIỆN THÊM trong Trò chuyện: cùng nguồn + nội dung + trạng thái đọc + đích với mục Thông báo.
 * Kiểm: lọc loại, thu gọn/mở rộng, đồng bộ đã đọc (hai chiều, lỗi, kết quả cũ về muộn) và các rào chắn "chỉ tầng hiển thị".
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FEEDBACK_KINDS, feedbackNotices, visibleFeedback, type SystemNotice, type SystemSummary } from "../../src/class-social/chat/chatModel";
import { createFeedbackStore, NOTICE_SCAN, type FeedbackSource } from "../../src/class-social/chat/feedbackStore";
import ChatFeedbackSection from "../../src/class-social/chat/ChatFeedbackSection";
import { Notice } from "../../src/class-social/chat/SystemNoticeItem";
import type { Result } from "../../src/class-social/posts/postsApi";
void React;

const code = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
const TID = "99999999-0000-4000-8000-000000000001";
const n = (seq: number, kind = "checkpoint_graded", unread = true, extra: Partial<SystemNotice> = {}): SystemNotice =>
  ({ seq, kind, body: `Bài trả Buổi ${seq} của bạn đã ĐẠT.`, threadId: TID, refType: "thread", at: "", unread, ...extra });
const summary = (lastSeq: number, unread: number): SystemSummary => ({ lastSeq, unread, lastBody: "x", lastAt: "" });

test("lọc: chỉ 3 loại phản hồi của Thầy trỏ tới bài trả; mới nhất trước", () => {
  assert.deepEqual([...FEEDBACK_KINDS], ["checkpoint_graded", "teacher_commented", "question_answered"]);
  const out = feedbackNotices([
    n(1), n(2, "teacher_commented"), n(3, "question_answered"),
    n(4, "submission_received"), n(5, "question_received"), n(6, "feed_comment"), n(7, "broadcast", true, { threadId: "" }),
    n(8, "feed_comment", true, { refType: "post" }), n(9, "checkpoint_graded", true, { refType: "post" }),
  ]);
  assert.deepEqual(out.map(x => x.seq), [3, 2, 1]);
});

test("thu gọn: tối đa 3 chưa đọc; đọc hết → 1 mới nhất; mở rộng → tất cả; lọc Chưa đọc không hiện mục đã đọc", () => {
  const items = [n(6), n(5, "checkpoint_graded", false), n(4), n(3), n(2), n(1, "checkpoint_graded", false)];
  const seqs = (expanded: boolean, unreadOnly: boolean, l = items) => visibleFeedback(l, { expanded, unreadOnly }).map(x => x.seq);
  assert.deepEqual(seqs(false, false), [6, 4, 3]);
  assert.deepEqual(seqs(true, false), [6, 5, 4, 3, 2, 1]);
  assert.deepEqual(seqs(true, true), [6, 4, 3, 2]);
  const read = items.map(x => ({ ...x, unread: false }));
  assert.deepEqual(seqs(false, false, read), [6]);
  assert.deepEqual(seqs(false, true, read), []);
});

test("khu phản hồi: mỗi dòng là ĐÚNG markup Notice của mục Thông báo (cùng nội dung, nhãn nút, dấu chưa đọc)", () => {
  const item = n(7, "teacher_commented");
  const section = renderToStaticMarkup(<ChatFeedbackSection items={[item]} unreadOnly={false} onOpen={() => {}} />);
  assert.ok(section.includes(renderToStaticMarkup(<Notice n={item} onOpen={() => {}} />)));
  assert.match(section, /Phản hồi bài trả/);
  assert.match(section, /Xem nhận xét/);
  assert.equal(section.includes("chat-feedback-toggle"), false, "chỉ 1 mục → không có nút mở rộng");
});

test("khu phản hồi: rỗng → không dựng gì; còn nhiều chưa đọc → nút nói rõ số còn lại", () => {
  assert.equal(renderToStaticMarkup(<ChatFeedbackSection items={[]} unreadOnly={false} onOpen={() => {}} />), "");
  const html = renderToStaticMarkup(<ChatFeedbackSection items={[n(5), n(4), n(3), n(2), n(1)]} unreadOnly={false} onOpen={() => {}} />);
  assert.equal(html.split("<article").length - 1, 3);
  assert.match(html, /còn 2 chưa đọc/);
  const all = renderToStaticMarkup(<ChatFeedbackSection items={[n(5), n(4), n(3), n(2), n(1)]} unreadOnly={false} onOpen={() => {}} initialExpanded />);
  assert.equal(all.split("<article").length - 1, 5);
  assert.match(all, /Thu gọn/);
});

// ── Đồng bộ ──
function fake() {
  const server = { rows: [n(1), n(2, "teacher_commented"), n(3, "broadcast", true, { threadId: "" })], read: 0 };
  const calls = { list: 0, marks: [] as number[] };
  let fail = { list: false, mark: false };
  const source: FeedbackSource = {
    list: async () => { calls.list++; return fail.list ? { ok: false, message: "x" } : { ok: true, value: server.rows.map(r => ({ ...r, unread: r.seq > server.read })) }; },
    markRead: async seq => { calls.marks.push(seq); if (fail.mark) return { ok: false, message: "x" }; server.read = Math.max(server.read, seq); return { ok: true, value: server.read }; },
  };
  return { server, calls, source, fail: (f: Partial<typeof fail>) => { fail = { ...fail, ...f }; } };
}
const unreadSeqs = (l: SystemNotice[]) => l.filter(x => x.unread).map(x => x.seq);

test("đồng bộ: tải khi tóm tắt đổi, không tải lại khi giữ nguyên; thông báo mới → thấy ngay", async () => {
  const f = fake(); const s = createFeedbackStore(f.source);
  await s.sync(summary(3, 3));
  assert.deepEqual(unreadSeqs(s.getSnapshot()), [2, 1]);
  await s.sync(summary(3, 3)); assert.equal(f.calls.list, 1);
  f.server.rows.push(n(4, "question_answered")); await s.sync(summary(4, 4));
  assert.deepEqual(unreadSeqs(s.getSnapshot()), [4, 2, 1]);
});

test("đọc ở chuông / thiết bị khác → tóm tắt đổi → Trò chuyện giảm theo", async () => {
  const f = fake(); const s = createFeedbackStore(f.source);
  await s.sync(summary(3, 3));
  f.server.read = 1; await s.sync(summary(3, 2));
  assert.deepEqual(unreadSeqs(s.getSnapshot()), [2]);
  f.server.read = 3; await s.sync(summary(3, 0));
  assert.deepEqual(unreadSeqs(s.getSnapshot()), []);
});

test("đọc trong Trò chuyện: cùng con trỏ server (mọi thông báo cũ hơn cũng đã đọc), giảm ngay", async () => {
  const f = fake(); const s = createFeedbackStore(f.source);
  await s.sync(summary(3, 3));
  let seen = 0; s.subscribe(() => { seen++; });
  const p = s.markRead(2);
  assert.deepEqual(unreadSeqs(s.getSnapshot()), [], "lạc quan, trước khi server trả lời");
  assert.equal(await p, true);
  assert.deepEqual(f.calls.marks, [2]); assert.equal(f.server.read, 2); assert.ok(seen > 0);
  assert.equal(await s.markRead(1), false, "không gọi lại cho mục cũ hơn");
  assert.deepEqual(f.calls.marks, [2]);
});

test("đánh dấu đọc lỗi → trả lại chưa đọc, thử lại được", async () => {
  const f = fake(); const s = createFeedbackStore(f.source);
  await s.sync(summary(3, 3)); f.fail({ mark: true });
  assert.equal(await s.markRead(2), false);
  assert.deepEqual(unreadSeqs(s.getSnapshot()), [2, 1]);
  f.fail({ mark: false }); assert.equal(await s.markRead(2), true);
});

test("tải lỗi giữ dữ liệu cũ và lượt sau thử lại; tóm tắt null giữ nguyên; lastSeq 0 → rỗng", async () => {
  const f = fake(); const s = createFeedbackStore(f.source);
  await s.sync(summary(3, 3)); f.fail({ list: true });
  await s.sync(summary(4, 4)); assert.equal(s.getSnapshot().length, 2);
  f.fail({ list: false }); await s.sync(summary(4, 4)); assert.equal(f.calls.list, 3);
  await s.sync(null); assert.equal(s.getSnapshot().length, 2);
  await s.sync(summary(0, 0)); assert.deepEqual(s.getSnapshot(), []);
});

test("kết quả cũ về muộn: không ghi đè bản mới và không 'bỏ đọc' mục vừa đọc", async () => {
  const waits: ((r: Result<SystemNotice[]>) => void)[] = [];
  const s = createFeedbackStore({ list: () => new Promise(res => { waits.push(res); }), markRead: async seq => ({ ok: true, value: seq }) });
  const a = s.sync(summary(2, 2)); const b = s.sync(summary(3, 3));
  waits[1]({ ok: true, value: [n(1), n(2), n(3)] }); await b;
  waits[0]({ ok: true, value: [n(1), n(2)] }); await a;
  assert.equal(s.getSnapshot().length, 3);
  const c = s.sync(summary(4, 4)); await s.markRead(3);
  waits[2]({ ok: true, value: [n(1), n(2), n(3), n(4)] }); await c;   // server trả bản chụp TRƯỚC khi đánh dấu
  assert.deepEqual(unreadSeqs(s.getSnapshot()), [4]);
});

// ── Rào chắn: chỉ tầng hiển thị ──
test("chỉ dùng API sẵn có; trần 100 của RPC; bấm = đánh dấu đọc + đúng đích như mục Thông báo", () => {
  assert.equal(NOTICE_SCAN, 100);
  const hook = code("src/class-social/chat/useChat.ts");
  assert.match(hook, /createFeedbackStore\(\{ list: \(\) => fetchSystemNotices\(\{ limit: NOTICE_SCAN \}\), markRead: markSystemRead \}\)/);
  assert.equal(/rpc\(|\.from\(|supabase/.test(code("src/class-social/chat/feedbackStore.ts") + code("src/class-social/chat/ChatFeedbackSection.tsx")), false);
  assert.match(code("src/class-social/sections/Chat.tsx"), /feedback\.markRead\(n\.seq\); onOpenThread\(n\.threadId, noticeAction\(n\.kind\)\.search\)/);
});

test("Web và khung app dùng chung: cùng truyền feedback + hàm mở bài trả; mục Thông báo không đổi", () => {
  assert.match(code("src/class-social/ClassSocialPage.tsx"), /feedback=\{chatUnread\.feedback\} onOpenThread=\{onOpenThread\}/);
  assert.match(code("src/class-mobile/MobileShell.tsx"), /feedback=\{chatUnread\.feedback\} onOpenThread=\{openThread\}/);
  assert.match(code("src/class-social/sections/Notices.tsx"), /SystemNoticeView/);
  assert.equal(/feedbackNotices|FEEDBACK/.test(code("src/class-social/chat/SystemNoticeView.tsx") + code("src/class-social/NoticesPopover.tsx")), false);
});

test("khu phản hồi chỉ ở tab Tất cả và khi không tìm kiếm", () => {
  const list = code("src/class-social/chat/InboxList.tsx");
  assert.match(list, /const showFeedback = !!feedback && !inbox\.searching && filter\.kind === 'all'/);
});
