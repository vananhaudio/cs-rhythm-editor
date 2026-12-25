// MBO 03 — CHẾ ĐỘ LỰA CHỌN của Thư viện (/thuvien/chon), để ứng dụng khác (TeamLab) nhúng cùng địa chỉ và nhận lại MÃ sản phẩm.
// Giao thức v1: chỉ gửi mã, không gửi nội dung; bên nhận tự đọc lại bằng quyền của người dùng. Chỉ gửi cho trang CÙNG NGUỒN.
export const PICK_MESSAGE = 'tva-library'
export type PickKind = 'musicxml' | 'chord_sheet' | 'arrangement'
export type PickedProduct = { kind: PickKind; workId: string; productId: string; versionId: string | null }
export type PickParams = {
  /** Mã phiên lựa chọn do bên nhúng tạo; thư viện chỉ gửi trả đúng mã này. */
  session: string
  /** 'dung' = chọn để đưa về; 'xem' = người này chỉ xem. */
  mode: 'dung' | 'xem'
  kinds: ReadonlySet<PickKind>
}

const ALL: PickKind[] = ['chord_sheet', 'musicxml', 'arrangement']

export function pickParams(search: string): PickParams {
  const q = new URLSearchParams(search)
  const session = q.get('phien') ?? ''
  const wanted = (q.get('loai') ?? '').split(',').filter((k): k is PickKind => (ALL as string[]).includes(k))
  return {
    session: /^[A-Za-z0-9-]{8,64}$/.test(session) ? session : '',
    mode: q.get('che-do') === 'dung' ? 'dung' : 'xem',
    kinds: new Set(wanted.length ? wanted : ALL),
  }
}

export function pickMessage(session: string, body: { action: 'ready' } | ({ action: 'pick' } & PickedProduct)) {
  return { type: PICK_MESSAGE, v: 1, session, ...body }
}

/** Chỉ gửi khi đang được nhúng và có mã phiên; `targetOrigin` = chính nguồn này nên trang nguồn khác không nhận được. */
export function sendToHost(session: string, body: Parameters<typeof pickMessage>[1], win: Window = window) {
  if (!session || win.parent === win) return false
  win.parent.postMessage(pickMessage(session, body), win.location.origin)
  return true
}
