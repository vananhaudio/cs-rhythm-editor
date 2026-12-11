import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire('/private/tmp/claude-501/-Users-vananhaudio/72b937fc-15e6-4acd-b806-9c2b6bba024e/scratchpad/pw/');
const { chromium } = require('playwright-core');
const BASE = 'http://127.0.0.1:5302';
const USER = { id: 'u1', phone: '', email: 'a@b.c', name: 'Tester', role: 'student', status: 'active', must_change_password: false, storage_used_mb: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', last_login_at: null };
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ok = n => console.log('PASS', n);
// đếm track micro SỐNG của từng khung (quan sát, không đổi hành vi)
const OBSERVE = `(()=>{const st=window.__mic={live:0,opened:0,t:[]};const md=navigator.mediaDevices;const o=md.getUserMedia.bind(md);
 md.getUserMedia=async c=>{ if(window.__deny){throw new DOMException('denied','NotAllowedError')} const s=await o(c); if(c&&c.audio){st.opened++;st.t.push(['open',performance.now()]);
  for(const t of s.getAudioTracks()){st.live++;const os=t.stop.bind(t);let d=false;const done=()=>{if(!d){d=true;st.live--;st.t.push(['close',performance.now()])}};t.stop=()=>{done();os()};t.addEventListener('ended',done)}} return s}})();`;
async function open({ flag }) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  await ctx.addInitScript(OBSERVE);
  const page = await ctx.newPage(); const writes = [];
  page.on('requestfailed', r => console.log('REQFAIL', r.url().slice(0, 120), r.failure()?.errorText));
  await page.route('**/*', route => {
    const u = new URL(route.request().url()); const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (u.hostname.endsWith('supabase.co')) {
      if (route.request().method() !== 'GET' && !u.pathname.startsWith('/auth/') && !u.pathname.startsWith('/rest/v1/rpc/')) writes.push(`${route.request().method()} ${u.pathname}`);
      const json = d => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(d) });
      if (u.pathname === '/auth/v1/user') return json({ id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'a@b.c' });
      if (u.pathname.startsWith('/rest/v1/') && u.pathname.endsWith('app_users')) return json(USER);
      return json(u.pathname.startsWith('/rest/v1/') ? [] : {});
    }
    if (u.origin !== BASE) return route.abort();
    return route.continue();
  });
  await page.goto(`${BASE}/host.html${flag ? '?flag=1' : ''}`);
  await page.waitForSelector('#tuner-screen');
  return { ctx, page, writes };
}
const host = p => p.evaluate(() => window.__mic.live);
const frameOf = p => p.frames().find(f => f.url().includes('/teamlab/index.html'));

// ── 1. Tuner → Studio → thu thật → chức năng khác xin micro → Studio đóng → Tuner ───────────────
{
  const { ctx, page, writes } = await open({ flag: true });
  assert.equal(await page.evaluate(() => window.__host.tuner()), 'ok'); assert.equal(await host(page), 1); ok('tuner đang giữ micro (1 track sống)');
  await page.evaluate(() => window.__host.set(true));
  // iframe KHÔNG được nạp trước khi tuner đóng xong
  await page.waitForFunction(() => !!document.querySelector('iframe'), null, { timeout: 5000 });
  const hostAtIframe = await host(page);
  assert.equal(hostAtIframe, 0, 'khi iframe Studio xuất hiện, tuner đã đóng xong');
  const tr = await page.evaluate(() => window.__mic.t); assert.equal(tr.at(-1)[0], 'close');
  ok('Tuner → Studio: tuner đóng xong TRƯỚC khi iframe Studio được nạp (iframe chưa tồn tại lúc tuner còn mở)');
  let fr; await page.waitForFunction(() => document.querySelector('iframe')?.contentWindow?.location.href.includes('classapp'), null, { timeout: 8000 });
  fr = frameOf(page);
  await fr.evaluate(() => { location.hash = '#/diagnostics/recording'; });
  await fr.getByTestId('recording-diagnostics').waitFor({ timeout: 20000 });
  ok('Studio THẬT (TeamLab 0f70eb5, chế độ nhúng ?classapp=1) mở trong iframe cùng origin');
  await fr.getByTestId('diag-start').click();
  await fr.waitForFunction(() => window.__mic.live >= 1, null, { timeout: 8000 });
  // đang thu: chức năng khác xin micro
  const during = [];
  for (let i = 0; i < 5; i++) { during.push(await page.evaluate(() => window.__host.tuner())); await page.waitForTimeout(300); }
  assert.deepEqual(during, ['busy', 'busy', 'busy', 'busy', 'busy']);
  assert.equal(await host(page), 0, 'host không mở micro nào khi Studio đang thu');
  assert.ok(await fr.evaluate(() => window.__mic.live) >= 1, 'luồng thu của Studio nguyên vẹn');
  ok('Studio đang thu thật: tuner xin micro 5 lần → busy, Studio vẫn giữ luồng, host không mở micro');
  await fr.getByTestId('diag-verdict').waitFor({ timeout: 20000 });
  assert.equal(await fr.getByTestId('diag-code').innerText(), 'OK'); assert.match(await fr.getByTestId('diag-verdict').innerText(), /PASS/);
  assert.match(await fr.getByTestId('diag-report').textContent(), /audio\/webm/);
  ok('bản thu của Studio hoàn tất PASS/OK (thu đủ, định dạng webm) — không bị gián đoạn bởi các yêu cầu busy');
  // iframe tải lại: quyền KHÔNG bị reset
  console.log('URL trước tải lại:', await page.evaluate(() => document.querySelector('iframe').contentWindow.location.href));
  await page.evaluate(() => { const i = document.querySelector('iframe'); i.src = i.src; });   // tải lại đúng địa chỉ do StudioPage cấp
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.__host.tuner()), 'busy'); ok('tải lại iframe: quyền sở hữu giữ nguyên (tuner vẫn busy), không reset nhầm');
  // thu lần 2 sau khi tải lại
  await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.readyState === 'complete' && !!document.querySelector('iframe').contentWindow.__mic, null, { timeout: 15000 });
  fr = frameOf(page); await fr.evaluate(() => { location.hash = '#/diagnostics/recording'; });
  await fr.getByTestId('recording-diagnostics').waitFor({ timeout: 20000 }); await fr.getByTestId('diag-start').click();
  await fr.getByTestId('diag-verdict').waitFor({ timeout: 20000 }); assert.equal(await fr.getByTestId('diag-code').innerText(), 'OK'); ok('sau khi tải lại iframe thu lại vẫn PASS/OK');
  // đóng Studio → tuner dùng lại
  await page.evaluate(() => window.__host.set(false)); await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.__host.tuner()), 'ok'); assert.equal(await host(page), 1);
  ok('đóng Studio → tuner mở lại ngay (1 track sống)');
  assert.deepEqual(writes, [], 'không ghi gì lên máy chủ');
  await ctx.close();
}
// ── 2. Đóng Studio GIỮA LÚC thu: không kẹt quyền ─────────────────────────────────────────────
{
  const { ctx, page } = await open({ flag: true });
  await page.evaluate(() => window.__host.set(true)); await page.waitForSelector('iframe');
  await page.waitForFunction(() => document.querySelector('iframe')?.contentWindow?.location.href.includes('classapp'));
  const fr = frameOf(page); await fr.evaluate(() => { location.hash = '#/diagnostics/recording'; });
  await fr.getByTestId('recording-diagnostics').waitFor({ timeout: 20000 }); await fr.getByTestId('diag-start').click();
  await fr.waitForFunction(() => window.__mic.live >= 1, null, { timeout: 8000 });
  await page.evaluate(() => window.__host.set(false)); await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__host.tuner()), 'ok'); ok('đóng màn Studio giữa lúc thu → quyền được nhả, tuner mở được (không kẹt vĩnh viễn)');
  await ctx.close();
}
// ── 3. Người dùng từ chối quyền micro trong Studio ──────────────────────────────────────────
{
  const { ctx, page } = await open({ flag: true });
  await page.evaluate(() => window.__host.set(true)); await page.waitForSelector('iframe');
  await page.waitForFunction(() => document.querySelector('iframe')?.contentWindow?.location.href.includes('classapp'));
  const fr = frameOf(page); await fr.evaluate(() => { window.__deny = true; location.hash = '#/diagnostics/recording'; });
  await fr.getByTestId('recording-diagnostics').waitFor({ timeout: 20000 }); await fr.getByTestId('diag-start').click();
  await fr.getByTestId('diag-verdict').waitFor({ timeout: 20000 });
  assert.equal(await fr.getByTestId('diag-code').innerText(), 'REC-PREPARE');
  await page.evaluate(() => window.__host.set(false)); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__host.tuner()), 'ok'); ok('từ chối quyền → Studio báo REC-PREPARE như cũ; thoát Studio, tuner dùng được');
  await ctx.close();
}
// ── 4. Cờ TẮT: hành vi cũ, MicOwner không can thiệp ─────────────────────────────────────────
{
  const { ctx, page } = await open({ flag: false });
  await page.evaluate(() => window.__host.set(true));
  await page.waitForSelector('iframe', { timeout: 2000 });  // nạp ngay, không chờ quyền
  assert.equal(await page.evaluate(() => window.__host.current()), null);
  assert.equal(await page.evaluate(() => window.__host.tuner()), 'ok'); ok('cờ tắt: iframe nạp ngay, MicOwner không giữ quyền thay Studio (hành vi 1.8.x)');
  await ctx.close();
}
await browser.close(); console.log('ALL PASS');
