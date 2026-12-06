// MicOwner — điều phối micro cho TOÀN ứng dụng: một chủ tại một thời điểm, thao tác mở/đóng đi qua MỘT hàng đợi.
// - Chủ mới gọi acquire(): chủ cũ bị thu hồi (onRevoked('preempted')) rồi mới mở micro mới; yêu cầu mở dở bị yêu cầu mới hơn thay thế.
// - Ra nền / quay lại / mất micro (cuộc gọi, rút tai nghe) / chủ ngoài (TeamLab Studio trong iframe) đều xử lý ở đây.
// - Mỗi chủ mang profile riêng (Web hoặc Native, auto = Native rồi Web dự phòng). Không ép dùng chung một cấu hình.
// Không phụ thuộc React; mọi thứ ngoài (backend, hiển thị, đồng hồ) tiêm được để kiểm thử tự động.
import { createWebBackend } from './webBackend';
import {
  MicError, type AcquireOptions, type MicBackend, type MicCapture, type MicEvent, type MicLease, type MicProfile,
  type OpenSignal, type RevokeReason, type VisibilitySource,
} from './types';

export interface MicOwnerDeps {
  backends: Partial<Record<'web' | 'native', MicBackend>>;
  visibility: VisibilitySource;
  now(): number;
}
export const browserVisibility = (): VisibilitySource => ({
  hidden: () => typeof document !== 'undefined' && document.hidden,
  subscribe: cb => {
    if (typeof document === 'undefined') return () => {};
    document.addEventListener('visibilitychange', cb);
    window.addEventListener('pageshow', cb);
    return () => { document.removeEventListener('visibilitychange', cb); window.removeEventListener('pageshow', cb); };
  },
});
const defaultDeps = (): MicOwnerDeps => ({ backends: { web: createWebBackend() }, visibility: browserVisibility(), now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) });

type Holder = { owner: string; profile: MicProfile; opts: AcquireOptions; capture: MicCapture; active: boolean; offLost: () => void; lease: MicLease };
const LOG_MAX = 300;

/** Một lần acquire đang chạy: tín hiệu huỷ + danh sách việc dọn tài nguyên đang mở dở. */
class Op implements OpenSignal {
  aborted = false; reason: 'superseded' | 'aborted' | null = null;
  private undo = new Set<() => void>();
  late: MicCapture | null = null;           // capture đã mở xong nhưng chưa được cài; bị huỷ lúc này thì đóng ngay
  fire: (() => void) | null = null;       // đánh thức acquire đang chờ backend
  freeQueue: (() => void) | null = null;  // nhả hàng đợi khi huỷ lúc đang mở micro
  track = (u: () => void) => { this.undo.add(u); return () => { this.undo.delete(u); }; };
  /** Mở xong và được nhận: tài nguyên giờ thuộc capture, bỏ danh sách dọn. */
  commit() { this.undo.clear(); this.late = null; }
  abort(reason: 'superseded' | 'aborted') {
    if (this.aborted) return; this.aborted = true; this.reason = reason;
    this.undo.forEach(u => { try { u(); } catch { /* dọn tiếp */ } }); this.undo.clear();
    if (this.late) void this.late.close();
    this.freeQueue?.(); this.fire?.();
  }
}

export class MicOwner {
  private d: MicOwnerDeps;
  private queue: Promise<void> = Promise.resolve();
  private holder: Holder | null = null;
  private externals = new Set<string>();
  private epoch = 0;
  private ops = new Map<number, Op>();
  private restore: { owner: string; profile: MicProfile; opts: AcquireOptions } | null = null;
  private offVisibility: (() => void) | null = null;
  private log: MicEvent[] = [];
  private t0: number;

  constructor(deps: Partial<MicOwnerDeps> = {}) { this.d = { ...defaultDeps(), ...deps }; this.t0 = this.d.now(); }

  /** Chủ hiện tại (null = micro đang rảnh). */
  current(): { owner: string; profile: string; kind: 'web' | 'native'; fallback: string | null } | null {
    const h = this.holder; return h ? { owner: h.owner, profile: h.profile.id, kind: h.capture.kind, fallback: h.capture.fallback } : null;
  }
  /** Nhật ký vòng đời micro — dùng làm bằng chứng đo lường. */
  diagnostics(): MicEvent[] { return this.log.slice(); }

  private note(e: string, owner?: string, extra: Record<string, unknown> = {}) {
    this.log.push({ t: Math.round(this.d.now() - this.t0), e, ...(owner ? { owner } : {}), ...extra });
    if (this.log.length > LOG_MAX) this.log.shift();
  }
  /** Hàng đợi tuần tự. Hàng đợi rảnh thì chạy NGAY (đồng bộ) — giữ nhịp như mã cũ, chuyển chức năng không bị trễ. */
  private pending = 0;
  private run<T>(fn: () => Promise<T>, ctl?: { freed: boolean }): Promise<T> {
    const p = this.pending++ === 0 ? fn() : this.queue.then(fn);
    const done = () => { if (!ctl?.freed) this.pending--; };
    this.queue = p.then(done, done); return p;
  }

  acquire(owner: string, profile: MicProfile, opts: AcquireOptions = {}): Promise<MicLease> {
    const my = ++this.epoch; const op = new Op(); const ctl = { freed: false };
    // Yêu cầu mới nhất thắng: mọi yêu cầu cũ chưa xong bị thay thế (đang mở dở thì dọn ngay, nhả hàng đợi).
    this.ops.forEach((o, e) => { if (e < my) o.abort('superseded'); });
    this.ops.set(my, op); this.restore = null;
    op.freeQueue = () => { if (!ctl.freed && this.opening.has(op)) { ctl.freed = true; this.pending--; } };
    const onAbort = () => op.abort('aborted');
    if (opts.signal) { if (opts.signal.aborted) op.abort('aborted'); else opts.signal.addEventListener('abort', onAbort); }
    this.note('acquire.request', owner, { profile: profile.id });
    return this.run(async () => {
      try {
        if (op.aborted) throw new MicError(op.reason!);
        if (this.externals.size) throw new MicError('busy', [...this.externals].join(','));
        if (this.holder) await this.revoke('preempted');
        if (op.aborted) throw new MicError(op.reason!);
        let capture: MicCapture;
        this.opening.add(op);
        try {
          const opening = this.open(profile, op);
          const cut = new Promise<never>((_, reject) => { op.fire = () => reject(new MicError(op.reason!)); });
          if (op.aborted) op.fire?.();
          // Kết quả đến muộn sau khi đã bị huỷ: đóng ngay (backend cũng tự đóng; close() idempotent).
          opening.then(c => { op.late = c; if (op.aborted) void c.close(); }, () => {});
          capture = await Promise.race([opening, cut]);
        } catch (e) {
          throw e instanceof MicError ? (op.aborted && e.code === 'aborted' ? new MicError(op.reason!) : e) : new MicError('failed', (e as Error)?.message);
        } finally { this.opening.delete(op); }
        if (op.aborted) { await capture.close(); throw new MicError(op.reason!); }
        op.commit();
        return this.install(owner, profile, opts, capture);
      } catch (e) {
        this.note('acquire.fail', owner, { code: (e as MicError).code, ...((e as Error).message && (e as Error).message !== (e as MicError).code ? { msg: (e as Error).message } : {}) });
        throw e;
      } finally { this.ops.delete(my); opts.signal?.removeEventListener('abort', onAbort); }
    }, ctl);
  }
  private opening = new Set<Op>();

  private async open(profile: MicProfile, signal: OpenSignal): Promise<MicCapture> {
    const want = profile.backend ?? 'web';
    const native = this.d.backends.native, web = this.d.backends.web;
    if (want === 'native') {
      if (!native?.available()) throw new MicError('unavailable', 'native');
      return native.open(profile, signal);
    }
    if (want === 'auto' && native?.available()) {
      try { return await native.open(profile, signal); } catch (e) {
        if (signal.aborted) throw e;
        const why = e instanceof MicError ? e.code : 'failed';
        this.note('native.fallback', profile.id, { why });
        if (!web?.available()) throw e;
        const c = await web.open(profile, signal); c.fallback = `native:${why}`; return c;
      }
    }
    if (!web?.available()) throw new MicError('unavailable', 'web');
    return web.open(profile, signal);
  }

  private install(owner: string, profile: MicProfile, opts: AcquireOptions, capture: MicCapture): MicLease {
    const h = {} as Holder;
    const lease: MicLease = {
      owner, profile, capture,
      get active() { return h.active; },
      release: () => this.run(() => this.dropIfCurrent(h, 'release')),
    };
    Object.assign(h, { owner, profile, opts, capture, active: true, lease, offLost: capture.onLost(why => { void this.run(() => this.lost(h, why)); }) });
    this.holder = h;
    this.offVisibility ??= this.d.visibility.subscribe(() => this.onVisibility());
    this.note('acquired', owner, { profile: profile.id, kind: capture.kind, sr: capture.sampleRate, fallback: capture.fallback });
    return lease;
  }

  private async dropIfCurrent(h: Holder, why: string) {
    if (this.holder !== h) return;
    this.holder = null; h.active = false; h.offLost();
    await h.capture.close();
    this.note('released', h.owner, { why });
    this.idle();
  }
  private async revoke(reason: RevokeReason) {
    const h = this.holder; if (!h) return;
    this.holder = null; h.active = false; h.offLost();
    await h.capture.close();
    this.note('revoked', h.owner, { reason });
    try { h.opts.onRevoked?.(reason); } catch { /* chủ tự lo phần của mình */ }
    this.idle();
  }
  private idle() { if (!this.holder && !this.restore) { this.offVisibility?.(); this.offVisibility = null; } }

  private async lost(h: Holder, why: 'ended' | 'interrupted') {
    if (this.holder !== h) return;
    this.note('lost', h.owner, { why });
    const { owner, profile, opts } = h;
    await this.revoke('interrupted');
    if (opts.restoreOnVisible) { this.restore = { owner, profile, opts }; this.offVisibility ??= this.d.visibility.subscribe(() => this.onVisibility()); if (!this.d.visibility.hidden()) this.onVisibility(); }
  }

  private onVisibility() {
    const hidden = this.d.visibility.hidden();
    this.note('visibility', undefined, { hidden });
    const h = this.holder;
    if (hidden) {
      if (h && h.profile.onHidden === 'release') {
        const { owner, profile, opts } = h;
        void this.run(async () => { if (this.holder !== h) return; await this.revoke('hidden'); if (opts.restoreOnVisible) { this.restore = { owner, profile, opts }; this.offVisibility ??= this.d.visibility.subscribe(() => this.onVisibility()); } });
      }
      return;
    }
    if (h && h.profile.resumeOnVisible !== false) void h.capture.resume();
    const r = this.restore;
    if (r) {
      this.restore = null;
      void this.acquire(r.owner, r.profile, r.opts).then(l => { try { r.opts.onRestored?.(l); } catch { /* */ } }, e => this.note('restore.fail', r.owner, { code: (e as MicError).code }));
    }
  }

  /** Một chủ NGOÀI (vd. TeamLab Studio trong iframe) bắt đầu giữ micro: nhả chủ đang quản lý; trong lúc đó acquire() báo 'busy'. */
  claimExternal(name: string): Promise<() => Promise<void>> {
    // Ưu tiên tuyệt đối, ĐỒNG BỘ: chặn yêu cầu mới ngay (busy) và huỷ mọi yêu cầu đang mở dở (vd. hộp thoại quyền chưa trả lời),
    // để chủ ngoài không phải chờ sau chúng và chúng không thể mở micro sau khi chủ ngoài đã giữ.
    this.externals.add(name); this.restore = null;
    this.ops.forEach(o => o.abort('superseded'));
    return this.run(async () => {
      this.note('external.claim', name);
      await this.revoke('external');
      return () => this.run(async () => { this.externals.delete(name); this.note('external.release', name); this.idle(); });
    });
  }

  /** Nhả tất cả (thoát ứng dụng / kiểm thử). */
  dispose(): Promise<void> {
    return this.run(async () => { this.restore = null; this.ops.forEach(o => o.abort('aborted')); await this.revoke('disposed'); this.offVisibility?.(); this.offVisibility = null; });
  }
}

let shared: MicOwner | null = null;
/** Một MicOwner duy nhất cho cả ứng dụng. */
export const getMicOwner = (): MicOwner => (shared ??= new MicOwner());
export const resetMicOwnerForTests = (m: MicOwner | null = null) => { shared = m; };
