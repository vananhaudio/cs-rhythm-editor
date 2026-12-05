/**
 * 1.8.1 — Bố cục đáy: nút/thanh nổi KHÔNG được neo bằng khoảng đệm cố định (14px, 48px, 72px…) hay env() thô,
 * vì thanh Tab của khung Class Mobile + Home Indicator cao hơn thế (53px + 34px trên iPhone có Home Indicator) → bị che.
 * Quy ước hệ thống: mọi phần tử position:fixed neo đáy trong khung phải tính từ var(--app-bottom-inset) (src/index.css, ghi đè bởi khung).
 * Kiểm tĩnh trên mã nguồn; kiểm hình thật (Chrome + vùng an toàn giả lập) ở tests/e2e-learning-thread/run-bottom-reach.mjs.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../../", import.meta.url).pathname;
const DIRS = ["src/class-mobile", "src/class-social", "src/lesson", "src/mira-grading", "src/learning-thread", "src/band", "src/class-safety"];

function files(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(join(ROOT, dir))) {
    const p = join(dir, n);
    if (statSync(join(ROOT, p)).isDirectory()) out.push(...files(p));
    else if (/\.(css|tsx|ts)$/.test(n)) out.push(p);
  }
  return out;
}

/** Lớp phủ/ngăn kéo/hộp thoại CHỦ Ý phủ cả thanh Tab (z-index cao hơn thanh Tab, tự đệm vùng an toàn): không thuộc diện nút nổi. */
const COVERS_TABBAR = /cm-tabbar|sheet|backdrop|dialog|modal|gate|capture|dock-panel|lt-sheet|lt-page|chat-pane|menu|popover|lightbox|overlay|csafe/i;

interface Rule { file: string; selector: string; body: string }
function fixedRules(): Rule[] {
  const rules: Rule[] = [];
  for (const dir of DIRS) for (const f of files(dir)) {
    const text = readFileSync(join(ROOT, f), "utf8").replace(/\$\{[^}]*\}/g, "X").replace(/\/\*[\s\S]*?\*\//g, "");   // ${…} của template CSS-in-TS → X để dấu ngoặc không phá việc tách luật
    for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const body = m[2].replace(/\s+/g, "");
      if (/position:fixed/.test(body)) rules.push({ file: f, selector: m[1].trim().split("\n").pop()!.trim(), body });
    }
  }
  return rules;
}

test("phần tử cố định neo đáy trong khung: bottom tính từ --app-bottom-inset, không phải số cố định", () => {
  const bad: string[] = [];
  for (const r of fixedRules()) {
    if (COVERS_TABBAR.test(r.selector)) continue;
    const b = /(?:^|[;{])bottom:([^;}]+)/.exec(r.body);
    if (!b) continue;
    const v = b[1];
    if (v === "auto" || v === "unset" || v === "initial") continue;
    if (/--app-bottom-inset/.test(v)) continue;
    bad.push(`${r.file} :: ${r.selector} → bottom:${v}`);
  }
  // .cs-toast ngoài khung (web /me) giữ 72px: trong khung được ghi đè bằng .cm-root .cs-toast (kiểm riêng bên dưới)
  const allowed = bad.filter(x => !/classSocial\.css :: \.cs-toast /.test(x));
  assert.deepEqual(allowed, [], "nút/thanh nổi bị neo đáy bằng số cố định hoặc env() thô:\n" + allowed.join("\n"));
});

test("thông báo nổi trong khung Class Mobile nằm TRÊN thanh Tab", () => {
  const css = readFileSync(join(ROOT, "src/class-mobile/classMobile.css"), "utf8");
  assert.match(css, /\.cm-root \.cs-toast\s*\{[^}]*bottom:\s*calc\(var\(--app-bottom-inset\)/);
});

test("nguồn duy nhất: --app-bottom-inset có mặc định toàn cục và được khung ghi đè bằng chiều cao thanh Tab đo thật", () => {
  const root = readFileSync(join(ROOT, "src/index.css"), "utf8");
  assert.match(root, /--app-bottom-inset:\s*env\(safe-area-inset-bottom/);
  assert.match(root, /--app-float-reserve:\s*0px/);
  const shell = readFileSync(join(ROOT, "src/class-mobile/classMobile.css"), "utf8");
  assert.match(shell, /--app-bottom-inset:\s*var\(--cm-tabbar-h,/);
  assert.match(shell, /padding-bottom:\s*calc\(var\(--app-bottom-inset\)\s*\+\s*var\(--app-float-reserve/);
  assert.match(shell, /\.cm-root\.is-keyboard\s*\{[^}]*--app-bottom-inset:\s*0px/);
  const tsx = readFileSync(join(ROOT, "src/class-mobile/MobileShell.tsx"), "utf8");
  assert.match(tsx, /--cm-tabbar-h/);
  assert.match(tsx, /ResizeObserver/);
});

test("chiều cao màn con (nhúng, thông báo, Studio) trừ đúng --app-bottom-inset, không còn ước lượng 52px + env()", () => {
  const css = readFileSync(join(ROOT, "src/class-mobile/classMobile.css"), "utf8");
  assert.equal(/var\(--cm-tab-h\)\s*-\s*env\(safe-area-inset-top/.test(css), false);
  assert.ok((css.match(/100dvh - var\(--cm-top-h\) - var\(--app-bottom-inset\)/g) ?? []).length >= 4);
});

test("nút nổi 'Khoanh để hỏi' chừa chỗ cuối trang (--app-float-reserve) để dòng cuối không bị đè", () => {
  const rg = readFileSync(join(ROOT, "src/lesson/RegionLayer.tsx"), "utf8");
  assert.match(rg, /--app-float-reserve/);
  const doc = readFileSync(join(ROOT, "src/lesson/LessonDocument.tsx"), "utf8");
  assert.match(doc, /\.lsn-rg-start\{[^}]*bottom:calc\(14px \+ var\(--app-bottom-inset/);
  assert.match(doc, /\.lsn-textbar\{[^}]*bottom:var\(--app-bottom-inset/);
});
