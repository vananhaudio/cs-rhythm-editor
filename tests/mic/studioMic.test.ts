import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MicOwner } from '../../src/mic/MicOwner';
import { StudioMic, type MicReply } from '../../src/mic/studioMic';
import { MicError, type MicBackend, type MicCapture, type MicProfile, type OpenSignal } from '../../src/mic/types';
import { TUNER_WEB, DETECTOR_RAW } from '../../src/mic/profiles';
import { parseStudioMessage, FROM_STUDIO } from '../../src/class-mobile/studioBridge';

const tick = () => new Promise<void>(r => setImmediate(r));
function setup() {
  const st = { live: 0, maxLive: 0, opened: 0 };
  const backend: MicBackend = {
    kind: 'web', available: () => true,
    async open(_p: MicProfile, signal: OpenSignal): Promise<MicCapture> {
      if (signal.aborted) throw new MicError('aborted');
      st.opened++; st.live++; st.maxLive = Math.max(st.maxLive, st.live);
      let closed = false;
      const cap: MicCapture = { kind: 'web', sampleRate: 44100, fallback: null, async close() { if (!closed) { closed = true; st.live--; } },
        onLost: () => () => {}, async resume() {} };
      signal.track?.(() => { void cap.close(); });
      return cap;
    },
  };
  const owner = new MicOwner({ backends: { web: backend }, visibility: { hidden: () => false, subscribe: () => () => {} }, now: () => 0 });
  const out: MicReply[] = [];
  const sm = new StudioMic(owner, m => out.push(m));
  return { owner, sm, out, st };
}

// ── Cầu: nguồn gửi và dạng tin nhắn ───────────────────────────────────────────
const FRAME = { id: 'frame' };
const ev = (data: unknown, over: Record<string, unknown> = {}) => ({ origin: 'https://localhost', source: FRAME, data, ...over });
test('cầu: chỉ nhận mic-request/release từ đúng iframe, cùng origin, id hợp lệ', () => {
  assert.deepEqual(parseStudioMessage(ev({ source: FROM_STUDIO, type: 'mic-request', id: 'a-1' }), FRAME, 'https://localhost'), { type: 'mic-request', id: 'a-1' });
  assert.deepEqual(parseStudioMessage(ev({ source: FROM_STUDIO, type: 'mic-release', id: 'a-1', reason: 'denied' }), FRAME, 'https://localhost'), { type: 'mic-release', id: 'a-1', reason: 'denied' });
  assert.deepEqual(parseStudioMessage(ev({ source: FROM_STUDIO, type: 'mic-release', id: 'a-1', reason: 'zzz' }), FRAME, 'https://localhost'), { type: 'mic-release', id: 'a-1', reason: 'done' }, 'lý do lạ → done');
  for (const bad of [
    ev({ source: FROM_STUDIO, type: 'mic-request', id: 'a-1' }, { origin: 'https://evil.example' }),
    ev({ source: FROM_STUDIO, type: 'mic-request', id: 'a-1' }, { source: {} }),
    ev({ source: 'other', type: 'mic-request', id: 'a-1' }),
    ev({ source: FROM_STUDIO, type: 'mic-request' }),
    ev({ source: FROM_STUDIO, type: 'mic-request', id: 5 }),
    ev({ source: FROM_STUDIO, type: 'mic-request', id: 'x'.repeat(65) }),
    ev({ source: FROM_STUDIO, type: 'mic-request', id: '../etc' }),
    ev({ source: FROM_STUDIO, type: 'mic-release', id: '' }),
  ]) assert.equal(parseStudioMessage(bad, FRAME, 'https://localhost'), null);
});

// ── Quyền sở hữu ──────────────────────────────────────────────────────────────
test('Tuner → Studio: request nhả tuner, trả grant; Tuner → xin lại bị busy; release → mở lại được', async () => {
  const { owner, sm, out, st } = setup(); const revoked: string[] = [];
  await owner.acquire('tuner', TUNER_WEB, { onRevoked: r => revoked.push(r) });
  sm.request('s1'); await tick();
  assert.deepEqual(revoked, ['external']); assert.equal(st.live, 0);
  assert.deepEqual(out, [{ type: 'mic-grant', id: 's1' }]); assert.equal(sm.state, 'held');
  await assert.rejects(owner.acquire('tuner', TUNER_WEB), (e: unknown) => (e as MicError).code === 'busy');
  sm.releaseId('s1'); await tick();
  assert.equal(sm.state, 'idle');
  const l = await owner.acquire('tuner', TUNER_WEB); assert.equal(l.active, true); assert.equal(st.live, 1);   // Studio → Tuner
});

test('Studio đang thu: chức năng khác xin micro bị từ chối (busy), KHÔNG thu hồi Studio', async () => {
  const { owner, sm, out } = setup();
  sm.request('rec'); await tick();
  for (let i = 0; i < 5; i++) await assert.rejects(owner.acquire(i % 2 ? 'tuner' : 'string-detector', i % 2 ? TUNER_WEB : DETECTOR_RAW), (e: unknown) => (e as MicError).code === 'busy');
  assert.equal(sm.state, 'held'); assert.deepEqual(out, [{ type: 'mic-grant', id: 'rec' }], 'Studio không bị báo thu hồi');
});

test('trùng: request hai lần cùng id → một quyền, xác nhận lại; release một lần là đủ', async () => {
  const { owner, sm, out } = setup();
  sm.request('a'); sm.request('a'); await tick(); sm.request('a');
  assert.equal(out.filter(m => m.type === 'mic-grant').length, 2, 'lần trùng khi đang chờ không phát grant thừa; lần sau khi đã giữ → xác nhận lại');
  sm.releaseId('a'); sm.releaseId('a'); await tick();
  await owner.acquire('tuner', TUNER_WEB);   // không kẹt
});

test('muộn/cũ: release id lạ hoặc sau khi đã nhả không nhả nhầm lượt thu hiện tại', async () => {
  const { owner, sm } = setup();
  sm.request('a'); await tick(); sm.releaseId('a'); await tick();
  sm.request('b'); await tick();
  sm.releaseId('a');                         // tin nhắn muộn của lượt cũ
  assert.equal(sm.state, 'held'); assert.equal(sm.holder, 'b');
  await assert.rejects(owner.acquire('tuner', TUNER_WEB), (e: unknown) => (e as MicError).code === 'busy');
});

test('id mới khi đang giữ (Studio thu lại không kịp nhả): cùng một quyền, không kẹt thêm', async () => {
  const { owner, sm } = setup();
  sm.request('a'); await tick(); sm.request('b'); await tick();
  assert.equal(sm.holder, 'b'); sm.releaseId('a'); assert.equal(sm.state, 'held'); sm.releaseId('b'); await tick();
  await owner.acquire('tuner', TUNER_WEB);
});

test('release đến trước khi kịp nhận (request → release liền): không giữ sót', async () => {
  const { owner, sm } = setup();
  sm.request('a'); sm.releaseId('a'); await tick(); await tick();
  assert.equal(sm.state, 'idle');
  const l = await owner.acquire('tuner', TUNER_WEB); assert.equal(l.active, true);
});

test('release không đến: tải lại iframe / thoát / huỷ khung đều nhả; báo revoked cho Studio', async () => {
  for (const how of ['reload', 'closed'] as const) {
    const { owner, sm, out } = setup();
    sm.request('a'); await tick(); sm.reset(how); await tick();
    assert.deepEqual(out.at(-1), { type: 'mic-revoked', id: 'a', reason: how });
    await owner.acquire('tuner', TUNER_WEB);
  }
  const { owner, sm } = setup();
  sm.request('a'); await tick(); sm.dispose(); await tick();      // đóng màn hình (unmount)
  assert.equal(sm.state, 'idle'); await owner.acquire('tuner', TUNER_WEB);
  const x = setup(); x.sm.request('p'); x.sm.dispose(); await tick(); await tick();   // huỷ khi còn đang chờ nhận
  await x.owner.acquire('tuner', TUNER_WEB);
});

test('reset khi rảnh: không báo gì; request không đến: micro không bị chiếm', async () => {
  const { owner, sm, out } = setup();
  sm.reset('reload'); assert.deepEqual(out, []);
  await owner.acquire('tuner', TUNER_WEB);      // Studio im lặng → tuner dùng bình thường
});

test('người dùng từ chối quyền (Studio báo release denied): nhả, tuner dùng lại được', async () => {
  const { owner, sm } = setup();
  sm.request('a'); await tick(); sm.releaseId('a'); await tick();
  const l = await owner.acquire('tuner', TUNER_WEB); assert.equal(l.active, true);
});

test('ngẫu nhiên: 300 thao tác request/release/reset/acquire — không bao giờ quá 1 micro, và cuối cùng luôn về rảnh', async () => {
  const { owner, sm, st } = setup(); let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const leases: { release(): Promise<void> }[] = [];
  for (let i = 0; i < 300; i++) {
    const r = rnd(), id = 'i' + Math.floor(rnd() * 4);
    if (r < 0.25) sm.request(id); else if (r < 0.45) sm.releaseId(id); else if (r < 0.55) sm.reset(rnd() < 0.5 ? 'reload' : 'closed');
    else if (r < 0.9) owner.acquire('tuner', TUNER_WEB).then(l => leases.push(l), () => {});
    else if (leases.length) void leases.pop()!.release();
    if (i % 7 === 0) await tick();
  }
  await tick(); sm.dispose(); await tick(); for (const l of leases) await l.release(); await tick(); await tick();
  assert.ok(st.maxLive <= 1, `maxLive=${st.maxLive}`); assert.equal(st.live, 0);
  const l = await owner.acquire('tuner', TUNER_WEB); assert.equal(l.active, true);   // không kẹt vĩnh viễn
});
