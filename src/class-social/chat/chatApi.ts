// Supabase cho Trò chuyện V1a. MỌI thao tác qua RPC dm_* (bảng dm_* không đọc/ghi thẳng được).
// Client KHÔNG tự suy luận quyền: dm_can_message / can_send do server quyết.
import { supabase } from '../../supabase'
import type { Result } from '../posts/postsApi'
import type { ShareRef } from '../../share/shareRef'
import { diag, shortId } from '../../lib/diagLog'
import {
  bandIdOf, chatErrorText, classIdOf, isBandConversation, isClassConversation, mergeConversationLists, toBandConversations, toBandMembers, toBandMessages,
  toClassConversations,
  toConversations, toMessages, toSystemNotices, toSystemSummary, NOTICE_PAGE, PAGE,
  type BandMember, type BandMemberRow, type BandMessageRow, type BandRoomRow, type ClassRoomRow,
  type ChatMessage, type ConversationItem, type ConversationRow, type MessageRow,
  type SystemNotice, type SystemNoticeRow, type SystemSummary, type SystemSummaryRow,
} from './chatModel'

const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

async function rpc<T>(fn: string, args: Record<string, unknown>, ctx?: 'share'): Promise<Result<T>> {
  try {
    const { data, error, status } = await supabase.rpc(fn, args)
    if (error) {
      if (import.meta.env.DEV) console.warn(`[class-chat] ${fn}:`, error.code, error.message)
      return { ok: false, message: chatErrorText({ ...error, status }, !online(), ctx) }
    }
    return { ok: true, value: data as T }
  } catch (e) {
    return { ok: false, message: chatErrorText(e as Error, !online()) }
  }
}

/** Hội thoại cá nhân (dm_*) + nhóm Band (bandchat_*) + phòng lớp (classchat_*). Band/lớp là phần BỔ SUNG: lỗi/chưa có tính năng ở server → danh sách cá nhân vẫn hiện bình thường. */
export async function fetchConversations(limit = 50): Promise<Result<ConversationItem[]>> {
  const [r, b, c] = await Promise.all([
    rpc<ConversationRow[]>('dm_conversations_safe', { p_limit: limit }),
    rpc<BandRoomRow[]>('bandchat_rooms', { p_limit: limit }),
    rpc<ClassRoomRow[]>('classchat_rooms', { p_limit: limit }),
  ])
  if (!r.ok) return r
  return { ok: true, value: mergeConversationLists(toConversations(r.value), b.ok ? toBandConversations(b.value) : [], c.ok ? toClassConversations(c.value) : []) }
}

/** Chỉ các phòng lớp mình thấy được (classchat_rooms: thành viên lớp, hoặc Thầy/Admin xem hỗ trợ). Không tạo phòng, chỉ đọc. */
export async function fetchClassRooms(limit = 50): Promise<Result<ConversationItem[]>> {
  const c = await rpc<ClassRoomRow[]>('classchat_rooms', { p_limit: limit })
  return c.ok ? { ok: true, value: toClassConversations(c.value) } : c
}

/** Chỉ các nhóm Band mình thấy được (bandchat_rooms: thành viên, hoặc Thầy/Admin xem hỗ trợ). Không tạo phòng, chỉ đọc. */
export async function fetchBandRooms(limit = 50): Promise<Result<ConversationItem[]>> {
  const b = await rpc<BandRoomRow[]>('bandchat_rooms', { p_limit: limit })
  return b.ok ? { ok: true, value: toBandConversations(b.value) } : b
}

/** Chưa đọc tách theo nguồn: dm_unread_count (lỗi → lỗi); bandchat_/classchat_unread_count (lỗi/chưa có → 0). */
export async function fetchUnreadBreakdown(): Promise<Result<{ dm: number; band: number; class: number }>> {
  const [r, b, c] = await Promise.all([rpc<number>('dm_unread_count', {}), rpc<number>('bandchat_unread_count', {}), rpc<number>('classchat_unread_count', {})])
  if (!r.ok) return r
  const n = (v: unknown) => Math.max(0, Number(v) || 0)
  return { ok: true, value: { dm: n(r.value), band: b.ok ? n(b.value) : 0, class: c.ok ? n(c.value) : 0 } }
}

/** Tổng Trò chuyện (dm + band + lớp) — không gồm thông báo hệ thống */
export async function fetchUnreadCount(): Promise<Result<number>> {
  const r = await fetchUnreadBreakdown()
  return r.ok ? { ok: true, value: r.value.dm + r.value.band + r.value.class } : r
}

/** Thành viên hiện hành của một phòng lớp (id hội thoại dạng `class:<id>`): học viên + Thầy phụ trách */
export async function fetchClassMembers(conversationId: string): Promise<Result<BandMember[]>> {
  const r = await rpc<BandMemberRow[]>('classchat_members', { p_class: classIdOf(conversationId) })
  return r.ok ? { ok: true, value: toBandMembers(r.value, 'Thành viên lớp') } : r
}

/** Thành viên hiện hành của một nhóm Band (id hội thoại dạng `band:<id>`) */
export async function fetchBandMembers(conversationId: string): Promise<Result<BandMember[]>> {
  const r = await rpc<BandMemberRow[]>('bandchat_members', { p_band: bandIdOf(conversationId) })
  return r.ok ? { ok: true, value: toBandMembers(r.value) } : r
}

/** Tin của một hội thoại. afterSeq → chỉ tin mới (polling); beforeSeq → trang cũ hơn; không có → trang mới nhất */
export async function fetchMessages(conversationId: string, opts: { afterSeq?: number; beforeSeq?: number; limit?: number } = {}): Promise<Result<ChatMessage[]>> {
  if (isClassConversation(conversationId)) {
    const c = await rpc<BandMessageRow[]>('classchat_messages_safe', {
      p_class: classIdOf(conversationId),
      p_after_seq: opts.afterSeq ?? null,
      p_before_seq: opts.beforeSeq ?? null,
      p_limit: opts.limit ?? PAGE,
    })
    return c.ok ? { ok: true, value: toBandMessages(c.value, 'Thành viên lớp') } : c
  }
  if (isBandConversation(conversationId)) {
    const b = await rpc<BandMessageRow[]>('bandchat_messages_safe', {
      p_band: bandIdOf(conversationId),
      p_after_seq: opts.afterSeq ?? null,
      p_before_seq: opts.beforeSeq ?? null,
      p_limit: opts.limit ?? PAGE,
    })
    return b.ok ? { ok: true, value: toBandMessages(b.value) } : b
  }
  const r = await rpc<MessageRow[]>('dm_messages_safe', {
    p_conversation: conversationId,
    p_after_seq: opts.afterSeq ?? null,
    p_before_seq: opts.beforeSeq ?? null,
    p_limit: opts.limit ?? PAGE,
  })
  return r.ok ? { ok: true, value: toMessages(r.value) } : r
}

export async function sendMessage(conversationId: string, body: string): Promise<Result<number>> {
  if (isClassConversation(conversationId)) {
    const c = await rpc<number>('classchat_send', { p_class: classIdOf(conversationId), p_body: body })
    return c.ok ? { ok: true, value: Number(c.value) } : c
  }
  if (isBandConversation(conversationId)) {
    const b = await rpc<number>('bandchat_send', { p_band: bandIdOf(conversationId), p_body: body })
    return b.ok ? { ok: true, value: Number(b.value) } : b
  }
  const r = await rpc<number>('dm_send', { p_conversation: conversationId, p_body: body })
  return r.ok ? { ok: true, value: Number(r.value) } : r
}

/** Gửi tin đầu / tin tới một người: tìm-hoặc-tạo hội thoại chuẩn tắc rồi ghi tin */
export async function startConversation(userId: string, body: string): Promise<Result<{ conversationId: string; seq: number }>> {
  const r = await rpc<{ conversation_id: string; seq: number | string }[]>('dm_start', { p_user: userId, p_body: body })
  if (!r.ok) return r
  const row = r.value?.[0]
  return row?.conversation_id ? { ok: true, value: { conversationId: row.conversation_id, seq: Number(row.seq) } } : { ok: false, message: 'Chưa thực hiện được. Hãy thử lại.' }
}

export async function markRead(conversationId: string, seq: number): Promise<Result<number>> {
  if (isClassConversation(conversationId)) {
    const c = await rpc<number>('classchat_mark_read', { p_class: classIdOf(conversationId), p_seq: seq })
    return c.ok ? { ok: true, value: Number(c.value) } : c
  }
  if (isBandConversation(conversationId)) {
    const b = await rpc<number>('bandchat_mark_read', { p_band: bandIdOf(conversationId), p_seq: seq })
    return b.ok ? { ok: true, value: Number(b.value) } : b
  }
  const r = await rpc<number>('dm_mark_read', { p_conversation: conversationId, p_seq: seq })
  return r.ok ? { ok: true, value: Number(r.value) } : r
}

/** Hội thoại đã có với người này (không tạo). null = chưa có */
export async function findConversation(userId: string): Promise<Result<string | null>> {
  const r = await rpc<string | null>('dm_find', { p_user: userId })
  return r.ok ? { ok: true, value: r.value ?? null } : r
}

export async function canMessage(userId: string): Promise<Result<boolean>> {
  const r = await rpc<boolean>('dm_can_message', { p_user: userId })
  return r.ok ? { ok: true, value: r.value === true } : r
}

/** Chia sẻ một đối tượng cho một người bạn: CHỈ gửi tham chiếu. DB kiểm bạn bè (dm_rule) + NGƯỜI GỬI có quyền với object; không cấp quyền cho người nhận. */
export async function shareToFriend(userId: string, ref: ShareRef): Promise<Result<{ conversationId: string; seq: number }>> {
  const r = await rpc<{ conversation_id: string; seq: number | string }[]>('dm_share', { p_user: userId, p_ref_type: ref.type, p_ref_key: ref.key }, 'share')
  if (!r.ok) { diag('dm_share', { ok: false, type: ref.type, ref: shortId(ref.key), err: r.message }); return r }
  const row = r.value?.[0]
  diag('dm_share', { ok: !!row?.conversation_id, type: ref.type, ref: shortId(ref.key), conv: shortId(row?.conversation_id), seq: row ? Number(row.seq) : null })
  return row?.conversation_id ? { ok: true, value: { conversationId: row.conversation_id, seq: Number(row.seq) } } : { ok: false, message: 'Chưa thực hiện được. Hãy thử lại.' }
}

// ── Class 2.0 (thông báo hệ thống): CHỈ đọc + đánh dấu đã đọc. Client không có đường ghi thông báo (server/trigger phát). ──
export async function fetchSystemSummary(): Promise<Result<SystemSummary>> {
  const r = await rpc<SystemSummaryRow[]>('class_system_notice_summary', {})
  return r.ok ? { ok: true, value: toSystemSummary(r.value) } : r
}

export async function fetchSystemNotices(opts: { beforeSeq?: number; limit?: number } = {}): Promise<Result<SystemNotice[]>> {
  const r = await rpc<SystemNoticeRow[]>('class_system_notices', { p_before_seq: opts.beforeSeq ?? null, p_limit: opts.limit ?? NOTICE_PAGE })
  return r.ok ? { ok: true, value: toSystemNotices(r.value) } : r
}

export async function markSystemRead(seq: number): Promise<Result<number>> {
  const r = await rpc<number>('class_system_notice_mark_read', { p_seq: seq })
  return r.ok ? { ok: true, value: Number(r.value) } : r
}
