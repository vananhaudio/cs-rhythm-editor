import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MicOwner } from '../../src/mic/MicOwner';
import { createWebBackend } from '../../src/mic/webBackend';
import { MicError, type MicBackend, type MicCapture, type MicProfile, type OpenSignal, type VisibilitySource } from '../../src/mic/types';
import { TUNER_WEB, DETECTOR_RAW, VOICE_CHAT } from '../../src/mic/profiles';

// ── Hạ tầng giả ────────────────────────────────────────────────────────────────
const tick = () => new Promise<void>(r => setImmediate(r));
class Vis implements VisibilitySource {
  isHidden = false; cbs = new Set<() => void>();
  hidden() { return this.isHidden; }
  subscribe(cb: () => void) { this.cbs.add(cb); return () => { this.cbs.delete(cb); }; }
  set(h: boolean) { this.isHidden = h; this.cbs.forEach(cb => cb()); }
}
type Fake = { kind: 'web' | 'native'; open: MicBackend['open']; live: number; maxLive: number; opened: number; closed: number; resumed: number; lastLost?: (w: 'ended' | 'interrupted') => void;
  gate?: Promise<void>; fail?: MicError | null; backend: MicBackend; captures: MicCapture[] };
function fakeBackend(kind: 'web' | 'native', over: { avail?: boolean } = {}): Fake {
  const f = { kind, live: 0, maxLive: 0, opened: 0, closed: 0, resumed: 0, captures: [] } as unknown as Fake;
  f.backend = {
    kind, available: () => over.avail !== false,
    async open(_p: MicProfile, signal: OpenSignal) {
      if (f.gate) await f.gate;
      if (f.fail) throw f.fail;
      if (signal.aborted) throw new MicError('aborted');
      f.opened++; f.live++; f.maxLive = Math.max(f.maxLive, f.live);
      let closed = false; const lost = new Set<(w: 'ended' | 'interrupted') => void>();
      const cap: MicCapture = {
        kind, sampleRate: 44100, fallback: null,
        async close() { if (closed) return; closed = true; f.live--; f.closed++; },
        onLost(cb) { lost.add(cb); f.lastLost = w => lost.forEach(c => c(w)); return () => { lost.delete(cb); }; },
        async resume() { f.resumed++; },
      };
      signal.track?.(() => { void cap.close(); });   // đúng hợp đồng backend: đăng ký dọn ngay khi tạo
      f.captures.push(cap); return cap;
    },
  };
  return f;
}
function setup(opts: { native?: boolean } = {}) {
  const web = fakeBackend('web'); const native = opts.native ? fakeBackend('native') : null; const vis = new Vis(); let t = 0;
  const m = new MicOwner({ backends: { web: web.backend, ...(native ? { native: native.backend } : {}) }, visibility: vis, now: () => (t += 1) });
  return { m, web, native, vis };
}

// ── Sở hữu và tranh chấp ──────────────────────────────────────────────────────
test('một chủ: mở rồi nhả, micro về rảnh', async () => {
  const { m, web } = setup();
  const lease = await m.acquire('tuner', TUNER_WEB);
  assert.equal(m.current()?.owner, 'tuner'); assert.equal(lease.active, true); assert.equal(web.live, 1);
  await lease.release();
  assert.equal(m.current(), null); assert.equal(lease.active, false); assert.equal(web.live, 0);
  await lease.release();                       // nhả lần hai vô hại
  assert.equal(web.closed, 1);
});

test('chủ mới thu hồi chủ cũ: chủ cũ đóng TRƯỚC khi chủ mới mở, không bao giờ có hai micro cùng lúc', async () => {
  const { m, web } = setup(); const revoked: string[] = [];
  const a = await m.acquire('tuner', TUNER_WEB, { onRevoked: r => revoked.push(`tuner:${r}`) });
  const b = await m.acquire('string-detector', DETECTOR_RAW, { onRevoked: r => revoked.push(`det:${r}`) });
  assert.deepEqual(revoked, ['tuner:preempted']); assert.equal(a.active, false); assert.equal(b.active, true);
  assert.equal(web.maxLive, 1); assert.equal(m.current()?.owner, 'string-detector');
  await a.release();                            // lease cũ nhả muộn không làm hỏng chủ mới
  assert.equal(b.active, true); assert.equal(web.live, 1);
});

test('mở chồng: yêu cầu mở dở bị yêu cầu mới hơn thay thế, không rò micro', async () => {
  const { m, web } = setup(); let open!: () => void; web.gate = new Promise<void>(r => { open = r; });
  const first = m.acquire('tuner', TUNER_WEB); const second = m.acquire('tuner', TUNER_WEB);   // như StrictMode mount hai lần
  await tick(); open(); web.gate = undefined;
  await assert.rejects(first, (e: MicError) => e.code === 'superseded');
  const lease = await second;
  assert.equal(lease.active, true); assert.equal(web.live, 1); assert.equal(web.maxLive, 1);
});

test('hộp thoại quyền treo không chặn chủ khác: yêu cầu mới mở được ngay, kết quả đến muộn tự đóng', async () => {
  const { m, web } = setup(); let open!: () => void; web.gate = new Promise<void>(r => { open = r; });
  const stuck = m.acquire('tuner', TUNER_WEB); await tick();
  web.gate = undefined;
  const fresh = await m.acquire('piano', DETECTOR_RAW);          // không chờ hộp thoại cũ
  assert.equal(fresh.active, true); assert.equal(m.current()?.owner, 'piano');
  await assert.rejects(stuck, (e: MicError) => e.code === 'superseded');
  open(); await tick(); await tick();                              // người dùng trả lời hộp thoại cũ rất muộn
  assert.equal(web.live, 1); assert.equal(m.current()?.owner, 'piano');
});

test('AbortSignal của chủ: huỷ khi đang mở dở → dọn tài nguyên ngay (đồng bộ), yêu cầu sau mở được không phải chờ', async () => {
  const f = fakeWebDeps({ holdResume: true }); const be = createWebBackend(f.deps);
  const m = new MicOwner({ backends: { web: be }, visibility: new Vis(), now: () => 0 });
  const ac = new AbortController(); const p = m.acquire('tuner', TUNER_WEB, { signal: ac.signal });
  await tick();                                    // đang chờ ctx.resume (ctx 'suspended')
  assert.ok(f.calls.includes('ctx.resume'));
  ac.abort();
  assert.ok(f.calls.includes('track.stop') && f.calls.includes('ctx.close'), f.calls.join(','));   // dọn NGAY, trước khi resume trả lời
  await assert.rejects(p, (e: MicError) => e.code === 'aborted');
  assert.equal(m.current(), null);
});
test('AbortSignal đã huỷ từ trước: không mở micro', async () => {
  const { m, web } = setup(); const ac = new AbortController(); ac.abort();
  await assert.rejects(m.acquire('tuner', TUNER_WEB, { signal: ac.signal }), (e: MicError) => e.code === 'aborted');
  assert.equal(web.opened, 0);
});

test('ngẫu nhiên 200 thao tác: không bao giờ quá một micro sống, kết thúc về rảnh', async () => {
  const { m, web } = setup(); let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const leases: { release(): Promise<void> }[] = [];
  for (let i = 0; i < 200; i++) {
    const r = rnd();
    if (r < 0.6) m.acquire(`o${i % 5}`, i % 2 ? TUNER_WEB : DETECTOR_RAW).then(l => leases.push(l), () => {});
    else if (leases.length) void leases.splice(Math.floor(rnd() * leases.length), 1)[0].release();
    if (rnd() < 0.3) await tick();
  }
  await m.dispose(); assert.equal(web.live, 0); assert.ok(web.maxLive <= 1, `maxLive=${web.maxLive}`); assert.equal(m.current(), null);
});

// ── Lỗi ───────────────────────────────────────────────────────────────────────
test('xin mic thất bại: báo đúng mã, micro vẫn rảnh và lần sau mở được', async () => {
  const { m, web } = setup(); web.fail = new MicError('permission');
  await assert.rejects(m.acquire('tuner', TUNER_WEB), (e: MicError) => e.code === 'permission');
  assert.equal(m.current(), null); web.fail = null;
  assert.equal((await m.acquire('tuner', TUNER_WEB)).active, true);
});

// ── Ra nền / quay lại ─────────────────────────────────────────────────────────
test('ra nền với profile keep: giữ micro (như tuner 1.8.0), quay lại thì gọi resume', async () => {
  const { m, web, vis } = setup(); const lease = await m.acquire('tuner', TUNER_WEB);
  vis.set(true); await tick(); assert.equal(lease.active, true); assert.equal(web.live, 1);
  vis.set(false); await tick(); assert.equal(web.resumed, 1);
});

test('ra nền với profile release: nhả + báo hidden; quay lại thì tự mở lại và báo onRestored', async () => {
  const { m, web, vis } = setup(); const log: string[] = []; let restored: unknown = null;
  await m.acquire('voice', VOICE_CHAT, { restoreOnVisible: true, onRevoked: r => log.push(r), onRestored: l => { restored = l; } });
  vis.set(true); await tick(); await tick();
  assert.deepEqual(log, ['hidden']); assert.equal(web.live, 0); assert.equal(m.current(), null);
  vis.set(false); await tick(); await tick(); await tick();
  assert.ok(restored); assert.equal(web.live, 1); assert.equal(m.current()?.owner, 'voice');
});

test('ra nền rồi người khác mở micro: không tự khôi phục đè lên chủ mới', async () => {
  const { m, web, vis } = setup(); let restored = 0;
  await m.acquire('voice', VOICE_CHAT, { restoreOnVisible: true, onRestored: () => { restored++; } });
  vis.set(true); await tick(); await tick();
  await m.acquire('tuner', TUNER_WEB);
  vis.set(false); await tick(); await tick(); await tick();
  assert.equal(restored, 0); assert.equal(m.current()?.owner, 'tuner'); assert.equal(web.live, 1);
});

// ── Gián đoạn ─────────────────────────────────────────────────────────────────
test('mất micro ngoài ý muốn (cuộc gọi): thu hồi và báo interrupted; có restore thì mở lại đúng một lần', async () => {
  const { m, web } = setup(); const log: string[] = []; let restored = 0;
  await m.acquire('tuner', TUNER_WEB, { restoreOnVisible: true, onRevoked: r => log.push(r), onRestored: () => { restored++; } });
  web.lastLost!('interrupted'); await tick(); await tick(); await tick(); await tick();
  assert.deepEqual(log, ['interrupted']); assert.equal(restored, 1); assert.equal(web.live, 1);
});

test('mất micro không có restore: về rảnh, không tự mở lại', async () => {
  const { m, web } = setup(); const log: string[] = [];
  await m.acquire('tuner', TUNER_WEB, { onRevoked: r => log.push(r) });
  web.lastLost!('ended'); await tick(); await tick();
  assert.deepEqual(log, ['interrupted']); assert.equal(m.current(), null); assert.equal(web.live, 0);
});

// ── Chủ ngoài (TeamLab Studio, Bước C) ────────────────────────────────────────
test('chủ ngoài: nhả chủ đang quản lý; trong lúc đó acquire báo busy; sau khi trả thì mở lại được', async () => {
  const { m, web } = setup(); const log: string[] = [];
  await m.acquire('tuner', TUNER_WEB, { onRevoked: r => log.push(r) });
  const release = await m.claimExternal('studio');
  assert.deepEqual(log, ['external']); assert.equal(web.live, 0);
  await assert.rejects(m.acquire('tuner', TUNER_WEB), (e: MicError) => e.code === 'busy');
  await release();
  assert.equal((await m.acquire('tuner', TUNER_WEB)).active, true);
});

// ── Web + Native ──────────────────────────────────────────────────────────────
test('auto: Native mở được thì dùng Native, không đụng Web', async () => {
  const { m, web, native } = setup({ native: true });
  await m.acquire('tuner', { ...TUNER_WEB, backend: 'auto' });
  assert.equal(m.current()?.kind, 'native'); assert.equal(native!.live, 1); assert.equal(web.opened, 0);
});
test('auto: Native lỗi → Web dự phòng, ghi lý do', async () => {
  const { m, web, native } = setup({ native: true }); native!.fail = new MicError('failed');
  await m.acquire('tuner', { ...TUNER_WEB, backend: 'auto' });
  assert.equal(m.current()?.kind, 'web'); assert.equal(m.current()?.fallback, 'native:failed'); assert.equal(web.live, 1);
  assert.ok(m.diagnostics().some(e => e.e === 'native.fallback'));
});
test('native bắt buộc mà không có: báo unavailable (không âm thầm dùng Web)', async () => {
  const { m } = setup();
  await assert.rejects(m.acquire('x', { ...TUNER_WEB, backend: 'native' }), (e: MicError) => e.code === 'unavailable');
});
test('mỗi chủ một profile riêng: nhận đúng cấu hình đã khai', async () => {
  const seen: string[] = []; const web = fakeBackend('web'); const orig = web.backend.open;
  web.backend.open = (p, s) => { seen.push(p.id); return orig(p, s); };
  const m = new MicOwner({ backends: { web: web.backend }, visibility: new Vis(), now: () => 0 });
  await m.acquire('a', TUNER_WEB); await m.acquire('b', DETECTOR_RAW); await m.acquire('c', VOICE_CHAT);
  assert.deepEqual(seen, ['tuner', 'detector', 'voice-chat']);
});

// ── Backend Web: đúng thứ tự mở/đóng như mã tuner 1.8.0 ─────────────────────────
function fakeWebDeps(opt: { holdResume?: boolean } = {}) {
  const calls: string[] = []; let ctxState = 'suspended'; let aborted = false; const listeners = new Map<string, Set<() => void>>();
  const track = { stop: () => calls.push('track.stop'), addEventListener: (e: string, cb: () => void) => { (listeners.get(e) ?? listeners.set(e, new Set()).get(e)!).add(cb); }, removeEventListener: () => {} };
  const ctx = { sampleRate: 44100, get state() { return ctxState; }, resume: async () => { calls.push('ctx.resume'); if (opt.holdResume) await new Promise(() => {}); ctxState = 'running'; }, close: async () => { calls.push('ctx.close'); ctxState = 'closed'; }, addEventListener: () => {}, removeEventListener: () => {} };
  const deps = {
    available: () => true,
    getUserMedia: async (c: MediaStreamConstraints) => { calls.push(`gum:${JSON.stringify(c.audio)}`); return { getTracks: () => [track] } as unknown as MediaStream; },
    createContext: (sr?: number) => { calls.push(`ctx.new:${sr}`); return ctx as unknown as AudioContext; },
  };
  return { deps, calls, listeners, abort: () => { aborted = true; }, get aborted() { return aborted; } };
}
test('Web backend: xin mic → tạo ctx 44,1 kHz → resume; đóng: dừng track + đóng ctx đúng một lần', async () => {
  const f = fakeWebDeps(); const be = createWebBackend(f.deps);
  const cap = await be.open(TUNER_WEB, { aborted: false });
  assert.deepEqual(f.calls, ['gum:{"echoCancellation":false,"noiseSuppression":false,"autoGainControl":false,"channelCount":1}', 'ctx.new:44100', 'ctx.resume']);
  await cap.close(); await cap.close();
  assert.deepEqual(f.calls.slice(3), ['track.stop', 'ctx.close']);
});
test('Web backend: yêu cầu bị huỷ lúc đang xin mic → dừng track, không tạo ctx', async () => {
  const f = fakeWebDeps(); const be = createWebBackend(f.deps); const sig = { aborted: false };
  const p = be.open(TUNER_WEB, sig); sig.aborted = true;
  await assert.rejects(p, (e: MicError) => e.code === 'aborted');
  assert.ok(f.calls.includes('track.stop')); assert.ok(!f.calls.some(c => c.startsWith('ctx.new')));
});
test('Web backend: profile voice-chat không tạo AudioContext và xin mic mặc định', async () => {
  const f = fakeWebDeps(); const cap = await createWebBackend(f.deps).open(VOICE_CHAT, { aborted: false });
  assert.deepEqual(f.calls, ['gum:true']); assert.equal(cap.ctx, undefined); await cap.close(); assert.deepEqual(f.calls, ['gum:true', 'track.stop']);
});
test('Web backend: NotAllowedError → permission; track kết thúc → onLost("ended")', async () => {
  const bad = createWebBackend({ ...fakeWebDeps().deps, getUserMedia: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } });
  await assert.rejects(bad.open(TUNER_WEB, { aborted: false }), (e: MicError) => e.code === 'permission');
  const f = fakeWebDeps(); const cap = await createWebBackend(f.deps).open(TUNER_WEB, { aborted: false }); let why = '';
  cap.onLost(w => { why = w; }); f.listeners.get('ended')!.forEach(cb => cb()); assert.equal(why, 'ended');
});

// ── Nhật ký đo lường ──────────────────────────────────────────────────────────
test('nhật ký ghi đủ vòng đời: request → acquired → revoked/released', async () => {
  const { m } = setup(); const a = await m.acquire('tuner', TUNER_WEB); await m.acquire('piano', DETECTOR_RAW); await m.dispose(); void a;
  assert.deepEqual(m.diagnostics().map(e => e.e), ['acquire.request', 'acquired', 'acquire.request', 'revoked', 'acquired', 'revoked']);
});

// ── Cờ ────────────────────────────────────────────────────────────────────────
import { micOwnerEnabled } from '../../src/mic/flag';
test('cờ: mặc định tắt; localStorage 1 bật, 0 tắt (công tắc khẩn)', () => {
  const g = globalThis as { localStorage?: unknown };
  const prev = g.localStorage;
  const mk = (v: string | null) => ({ getItem: () => v });
  try {
    g.localStorage = mk(null); assert.equal(micOwnerEnabled(), false);
    g.localStorage = mk('1'); assert.equal(micOwnerEnabled(), true);
    g.localStorage = mk('0'); assert.equal(micOwnerEnabled(), false);
    g.localStorage = { getItem: () => { throw new Error('blocked'); } }; assert.equal(micOwnerEnabled(), false);
  } finally { g.localStorage = prev; }
});
