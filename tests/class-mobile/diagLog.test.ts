/** 1.8.2 — Nhật ký chẩn đoán: KHÔNG chứa nội dung người dùng; vòng đệm có hạn; không bao giờ ném lỗi. */
import test from "node:test";
import assert from "node:assert/strict";
import { diag, diagDump, diagClear, shortId } from "../../src/lib/diagLog.ts";

const UUID = "4d0f8c46-263c-44ce-90af-dc55748a9965";

test("loại các khoá mang nội dung (body/note/text/message…), giữ số đếm và kết quả", () => {
  diagClear();
  diag("dm_share", { ok: true, ref: shortId(UUID), body: "Câu hỏi riêng tư", note: "ghi chú", text: "x", message: "m", name: "An", n: 3 });
  const out = diagDump();
  assert.doesNotMatch(out, /riêng tư|ghi chú|"An"/);
  assert.match(out, /"ok":true/);
  assert.match(out, /"n":3/);
});
test("không lộ id đầy đủ: chỉ mã băm ngắn", () => {
  diagClear();
  diag("card", { ref: shortId(UUID) });
  assert.doesNotMatch(diagDump(), new RegExp(UUID));
  assert.equal(shortId(UUID).length, 6);
  assert.equal(shortId(UUID), shortId(UUID));
  assert.notEqual(shortId(UUID), shortId(UUID.replace("4d0f", "4d0e")));
});
test("chuỗi dài bị cắt, vòng đệm giữ 80 sự kiện gần nhất", () => {
  diagClear();
  for (let i = 0; i < 100; i++) diag("e", { i, s: "x".repeat(500) });
  const lines = diagDump().split("\n").slice(1);
  assert.equal(lines.length, 80);
  assert.ok(lines[0].includes('"i":20'));
  assert.ok(lines.every(l => l.length < 160));
});
test("không ném lỗi với dữ liệu lạ", () => {
  assert.doesNotThrow(() => diag("x", { a: null, b: undefined, c: 1 }));
});
