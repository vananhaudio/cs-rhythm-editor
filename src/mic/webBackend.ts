// Backend Web: getUserMedia (+ AudioContext). Thứ tự mở giống hệt mã tuner 1.8.0: xin mic → tạo ctx → resume nếu bị treo.
import { MicError, type MicBackend, type MicCapture, type MicProfile, type OpenSignal } from './types';

export interface WebDeps {
  getUserMedia(c: MediaStreamConstraints): Promise<MediaStream>;
  createContext(sampleRate?: number): AudioContext;
  available(): boolean;
}
export const browserWebDeps = (): WebDeps => ({
  getUserMedia: c => navigator.mediaDevices.getUserMedia(c),
  createContext: sr => {
    // Giống mã cũ (`new AudioContext(...)` toàn cục); webkit chỉ là dự phòng cho Safari rất cũ.
    const g = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctor = g.AudioContext ?? g.webkitAudioContext!;
    return new Ctor(sr ? { sampleRate: sr } : undefined);
  },
  available: () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia,
});

const mapError = (err: unknown): MicError => {
  const name = (err as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return new MicError('permission', name);
  if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'OverconstrainedError') return new MicError('unavailable', name);
  return new MicError('failed', (err as Error | null)?.message);
};

export function createWebBackend(deps: WebDeps = browserWebDeps()): MicBackend {
  return {
    kind: 'web',
    available: () => deps.available(),
    async open(profile: MicProfile, signal: OpenSignal): Promise<MicCapture> {
      const w = profile.web ?? { constraints: true as const };
      let stream: MediaStream;
      try { stream = await deps.getUserMedia({ audio: w.constraints }); } catch (e) { throw mapError(e); }
      const stopStream = () => stream.getTracks().forEach(t => t.stop());
      signal.track?.(stopStream);   // không gỡ: chủ micro gỡ khi nhận capture (commit)
      if (signal.aborted) { stopStream(); throw new MicError('aborted'); }
      let ctx: AudioContext | undefined;
      const closeCtx = () => { if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {}); };
      try {
        if (w.context !== false) {
          ctx = deps.createContext(w.sampleRate);
          signal.track?.(closeCtx);
          if (ctx.state === 'suspended') await ctx.resume();
        }
      } catch (e) { stopStream(); closeCtx(); throw signal.aborted ? new MicError('aborted') : mapError(e); }
      if (signal.aborted) { stopStream(); closeCtx(); throw new MicError('aborted'); }

      let closed = false; const lost = new Set<(why: 'ended' | 'interrupted') => void>();
      const fire = (why: 'ended' | 'interrupted') => { if (!closed) lost.forEach(cb => cb(why)); };
      const trackEnded = () => fire('ended');
      stream.getTracks().forEach(t => t.addEventListener?.('ended', trackEnded));
      const onState = () => { if ((ctx?.state as string) === 'interrupted') fire('interrupted'); };
      ctx?.addEventListener?.('statechange', onState);
      return {
        kind: 'web', stream, ctx, sampleRate: ctx?.sampleRate ?? null, fallback: null,
        async close() {
          if (closed) return; closed = true; lost.clear();
          stream.getTracks().forEach(t => { t.removeEventListener?.('ended', trackEnded); t.stop(); });
          ctx?.removeEventListener?.('statechange', onState);
          if (ctx && ctx.state !== 'closed') { try { await ctx.close(); } catch { /* đã đóng */ } }
        },
        onLost(cb) { lost.add(cb); return () => { lost.delete(cb); }; },
        async resume() { if (!closed && ctx && ctx.state === 'suspended') { try { await ctx.resume(); } catch { /* chờ lần sau */ } } },
      };
    },
  };
}
