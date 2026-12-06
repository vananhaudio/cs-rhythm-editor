// MicOwner — kiểu dữ liệu dùng chung. Một micro, một chủ tại một thời điểm; mỗi chủ tự chọn cấu hình âm thanh (profile).
export type MicBackendKind = 'web' | 'native';
export type RevokeReason = 'preempted' | 'hidden' | 'external' | 'interrupted' | 'disposed';
export type MicErrorCode = 'permission' | 'unavailable' | 'aborted' | 'superseded' | 'busy' | 'failed';

export class MicError extends Error {
  code: MicErrorCode;
  constructor(code: MicErrorCode, message?: string) { super(message ?? code); this.name = 'MicError'; this.code = code; }
}

/** Một lần mở micro đang sống (Web hoặc Native). close() phải idempotent. */
export interface MicCapture {
  kind: MicBackendKind;
  /** Web: luồng + ngữ cảnh âm thanh. Native: không có (dữ liệu đi qua kênh riêng của backend). */
  stream?: MediaStream;
  ctx?: AudioContext;
  sampleRate: number | null;
  /** Lý do dùng đường dự phòng thay vì đường ưu tiên (null = không phải dự phòng). */
  fallback: string | null;
  close(): Promise<void>;
  /** Gọi cb khi micro bị mất ngoài ý muốn (track kết thúc, iOS báo 'interrupted'). Trả hàm huỷ đăng ký. */
  onLost(cb: (why: 'ended' | 'interrupted') => void): () => void;
  /** Đánh thức lại sau khi quay về app (nếu backend cần). */
  resume(): Promise<void>;
}

export interface WebProfile {
  constraints: MediaTrackConstraints | true;
  /** Tần số lấy mẫu cho AudioContext; bỏ trống = mặc định hệ thống. */
  sampleRate?: number;
  /** false = chỉ lấy luồng, không tạo AudioContext (vd. WebRTC tự xử lý). Mặc định true. */
  context?: boolean;
}

/** Cấu hình âm thanh riêng của từng chức năng — KHÔNG ép dùng chung. */
export interface MicProfile {
  id: string;
  /** web | native | auto (native trước, Web dự phòng). Mặc định web. */
  backend?: 'web' | 'native' | 'auto';
  web?: WebProfile;
  /** Ra nền: 'keep' = giữ micro (như tuner 1.8.0), 'release' = nhả và báo onRevoked('hidden'). Mặc định keep. */
  onHidden?: 'keep' | 'release';
  /** Khi quay lại app: gọi capture.resume(). Mặc định true. */
  resumeOnVisible?: boolean;
}

/** Tín hiệu huỷ cho một lần mở. Backend đăng ký cách dọn từng tài nguyên NGAY khi tạo ra (track()), để huỷ giữa chừng dọn được ngay, đồng bộ. */
export interface OpenSignal {
  readonly aborted: boolean;
  /** Đăng ký hàm dọn cho MỌI tài nguyên vừa tạo (stream, ctx, session native…). Chủ micro tự gỡ khi nhận capture; bị huỷ trước đó thì chạy ngay, đồng bộ. */
  track?(undo: () => void): () => void;
}

export interface MicBackend {
  kind: MicBackendKind;
  available(): boolean;
  /** signal bị huỷ giữa chừng → phải đóng mọi thứ đã mở và ném MicError('aborted'). */
  open(profile: MicProfile, signal: OpenSignal): Promise<MicCapture>;
}

export interface AcquireOptions {
  /** Chủ đóng màn hình / bỏ yêu cầu: huỷ lần mở đang dở, dọn tài nguyên ngay, không chờ hộp thoại quyền. */
  signal?: AbortSignal;
  /** Chủ bị thu hồi micro (đã đóng capture). Chủ nên dọn phần của mình; release() sau đó vẫn an toàn. */
  onRevoked?(reason: RevokeReason): void;
  /** Chỉ dùng với profile.onHidden='release': mở lại khi app hiện lại; nhận lease mới. */
  restoreOnVisible?: boolean;
  onRestored?(lease: MicLease): void;
}

export interface MicLease {
  readonly owner: string;
  readonly profile: MicProfile;
  readonly capture: MicCapture;
  readonly active: boolean;
  release(): Promise<void>;
}

export interface VisibilitySource {
  hidden(): boolean;
  subscribe(cb: () => void): () => void;
}
export interface MicEvent { t: number; e: string; owner?: string; [k: string]: unknown }
