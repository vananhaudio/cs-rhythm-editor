// Cấu hình âm thanh cho từng chức năng. Giá trị khớp ĐÚNG những gì mã hiện tại đang xin (1.8.0) — chưa đổi gì.
import type { MicProfile } from './types';

const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as const;

/** Tuner Web (GuitarTuner.tsx 1.8.0): mic thô, 1 kênh, 44,1 kHz. */
export const TUNER_WEB: MicProfile = { id: 'tuner', backend: 'web', web: { constraints: { ...RAW, channelCount: 1 }, sampleRate: 44100 }, onHidden: 'keep', resumeOnVisible: true };
/** Nhận diện dây / hợp âm trong bài học: mic thô, tần số mặc định hệ thống. */
export const DETECTOR_RAW: MicProfile = { id: 'detector', backend: 'web', web: { constraints: { ...RAW } }, onHidden: 'keep', resumeOnVisible: true };
/** Hội thoại giọng nói (WebRTC): mic mặc định (khử echo), không tạo AudioContext. */
export const VOICE_CHAT: MicProfile = { id: 'voice-chat', backend: 'web', web: { constraints: true, context: false }, onHidden: 'release' };
