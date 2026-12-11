// Cờ bật MicOwner. MẶC ĐỊNH TẮT: tắt = mọi màn hình chạy đúng mã 1.8.x (đường cũ).
// Thứ tự: localStorage['tva.micOwner'] ('1' bật, '0' tắt — công tắc khẩn của người thử) → biến lúc build VITE_MIC_OWNER=1 (bản nghiệm thu) → tắt.
export function micOwnerEnabled(): boolean {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem('tva.micOwner') : null;
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* không có localStorage */ }
  try { return (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_MIC_OWNER === '1'; } catch { return false; }
}
