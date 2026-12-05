// Cờ bật MicOwner. MẶC ĐỊNH TẮT: tắt = mọi màn hình chạy đúng mã 1.8.0 (đường cũ). Bật để thử: localStorage['tva.micOwner']='1'.
export function micOwnerEnabled(): boolean {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem('tva.micOwner') === '1'; } catch { return false; }
}
