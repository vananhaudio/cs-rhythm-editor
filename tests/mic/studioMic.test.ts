import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MicOwner } from '../../src/mic/MicOwner';
import { holdForStudio } from '../../src/mic/studioMic';
import { MicError, type MicBackend, type MicCapture, type MicProfile, type OpenSignal } from '../../src/mic/types';
import { TUNER_WEB, DETECTOR_RAW } from '../../src/mic/profiles';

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
  return { owner, st };
}


const busy = (e: unknown) => (e as MicError).code === 'busy';

test('Tuner → Studio: mở Studio nhả và ĐÓNG tuner trước khi (iframe) được phép nạp; chủ khác nhận busy', async () => {
  const { owner, st } = setup(); const revoked: string[] = [];
  await owner.acquire('tuner', TUNER_WEB, { onRevoked: r => revoked.push(r) });
  const h = holdForStudio(owner);
  assert.equal(h.state, 'pending');
  await h.ready;                                                  // StudioPage chỉ nạp iframe sau điểm này
  assert.equal(h.state, 'held'); assert.deepEqual(revoked, ['external']); assert.equal(st.live, 0, 'tuner đã đóng xong');
  await assert.rejects(owner.acquire('tuner', TUNER_WEB), busy);
  await assert.rejects(owner.acquire('string-detector', DETECTOR_RAW), busy);
});

test('Studio → Tuner: đóng màn Studio nhả quyền, tuner mở lại được ngay', async () => {
  const { owner, st } = setup(); const h = holdForStudio(owner); await h.ready;
  h.dispose(); assert.equal(h.state, 'released'); await tick();
  const l = await owner.acquire('tuner', TUNER_WEB); assert.equal(l.active, true); assert.equal(st.live, 1);
});

test('bảo vệ phiên thu: suốt thời gian Studio mở, mọi yêu cầu khác bị từ chối và không thu hồi Studio', async () => {
  const { owner } = setup(); const h = holdForStudio(owner); await h.ready;
  for (let i = 0; i < 20; i++) await assert.rejects(owner.acquire(i % 2 ? 'tuner' : 'string-detector', i % 2 ? TUNER_WEB : DETECTOR_RAW), busy);
  assert.equal(h.state, 'held');
});

test('đóng Studio khi còn đang chờ quyền: không giữ sót', async () => {
  const { owner } = setup(); const h = holdForStudio(owner); h.dispose(); await h.ready; await tick();
  const l = await owner.acquire('tuner', TUNER_WEB); assert.equal(l.active, true);
});

test('dispose lặp lại vô hại; hai lượt Studio liên tiếp không rò', async () => {
  const { owner } = setup();
  const a = holdForStudio(owner); await a.ready; a.dispose(); a.dispose();
  const b = holdForStudio(owner); await b.ready; assert.equal(b.state, 'held');
  await assert.rejects(owner.acquire('tuner', TUNER_WEB), busy);
  b.dispose(); await tick(); await owner.acquire('tuner', TUNER_WEB);
});

test('tuner đang chờ hộp thoại quyền khi vào Studio: bị huỷ, Studio vẫn được cấp, không treo', async () => {
  const st = { live: 0 }; let gate!: () => void; const gated = new Promise<void>(r => (gate = r));
  const backend: MicBackend = { kind: 'web', available: () => true, async open(_p: MicProfile, signal: OpenSignal): Promise<MicCapture> {
    await gated; if (signal.aborted) throw new MicError('aborted'); st.live++;
    let c = false; const cap: MicCapture = { kind: 'web', sampleRate: 44100, fallback: null, async close() { if (!c) { c = true; st.live--; } }, onLost: () => () => {}, async resume() {} };
    signal.track?.(() => { void cap.close(); }); return cap; } };
  const owner = new MicOwner({ backends: { web: backend }, visibility: { hidden: () => false, subscribe: () => () => {} }, now: () => 0 });
  const p = owner.acquire('tuner', TUNER_WEB).catch(e => e); await tick();
  const h = holdForStudio(owner); await h.ready; gate(); await tick();
  assert.equal(h.state, 'held'); assert.equal(st.live, 0, 'không có micro nào mở ngoài Studio'); assert.ok((await p) instanceof MicError);
});

test('MicOwner lỗi khi giữ: Studio không bị chặn (ready vẫn resolve)', async () => {
  const h = holdForStudio({ claimExternal: () => Promise.reject(new Error('boom')) } as never);
  await h.ready; assert.equal(h.state, 'pending'); h.dispose();
});

test('ngẫu nhiên: 300 thao tác mở/đóng Studio xen acquire/release — không bao giờ quá 1 micro; cuối cùng về rảnh', async () => {
  const { owner, st } = setup(); let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const leases: { release(): Promise<void> }[] = []; let hold: ReturnType<typeof holdForStudio> | null = null;
  for (let i = 0; i < 300; i++) {
    const r = rnd();
    if (r < 0.2) { hold?.dispose(); hold = holdForStudio(owner); } else if (r < 0.35) { hold?.dispose(); hold = null; }
    else if (r < 0.85) owner.acquire('tuner', TUNER_WEB).then(l => leases.push(l), () => {});
    else if (leases.length) void leases.pop()!.release();
    if (i % 7 === 0) await tick();
  }
  await tick(); hold?.dispose(); await tick(); for (const l of leases) await l.release(); await tick(); await tick();
  assert.ok(st.maxLive <= 1, `maxLive=${st.maxLive}`); assert.equal(st.live, 0);
  assert.equal((await owner.acquire('tuner', TUNER_WEB)).active, true);
});
