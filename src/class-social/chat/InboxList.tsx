// Chat List V2 — danh sách Trò chuyện (iOS HIG Light, mobile-first): ô tìm kiếm · phân loại Tất cả/Cá nhân/Lớp học/Band · chip Chưa đọc ·
// mục Đã ghim (người dùng chủ động) · phân trang vô hạn · Thầy/Admin có khu "Quản lý Band" riêng (không tràn danh sách cá nhân).
// Thuần trình bày + hook useInbox; quyền/tìm kiếm/ghim do server (RPC chat_inbox*). Mọi cuộc trò chuyện vẫn mở bằng cùng id/route như trước.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, GraduationCap, MessagesSquare, MoreHorizontal, Pin, Search, Users, X } from 'lucide-react'
import { Avatar, EmptyState } from '../ui'
import { classIdOf, previewText, shortTime, type ConversationItem } from './chatModel'
import ClassLogo from '../classes/ClassLogo'
import { useClassDisplay } from '../classes/useClassDisplay'
import type { InboxSource } from './inboxApi'
import { KIND_LABEL, KIND_TABS, emptyReason, kindOf, unreadTotal, type InboxKind, type InboxSummary } from './inboxModel'
import { useInbox } from './useInbox'
import MiraOwnerList from '../mira-owner/MiraOwnerList'
import MiraOwnerEntry from '../mira-owner/MiraOwnerEntry'
import { MIRA_OWNER_CONVERSATION_PREFIX } from '../resolveMeRoute'

type Inbox = ReturnType<typeof useInbox>

export default function InboxList({ inbox, source, selectedId, onSelect, onOpenFriends, top, feedback, trailing, miraOwner = false, miraOwnerOpen = false }: {
  inbox: Inbox
  source: InboxSource
  selectedId: string | null
  onSelect: (id: string) => void
  onOpenFriends: () => void
  /** Mục hệ thống ghim đầu danh sách (vd. Mira); không truyền thì không hiển thị gì */
  top?: ReactNode
  /** Khu phản hồi bài trả: chỉ ở tab "Tất cả" và khi không tìm kiếm; theo cả bộ lọc "Chưa đọc" */
  feedback?: { unread: number; render: (unreadOnly: boolean) => ReactNode }
  /** Nút nhỏ cạnh ô tìm kiếm (vd. công tắc âm thanh thông báo) */
  trailing?: ReactNode
  /** Owner (admin): hiện mục "Mira · học viên" (đọc hội thoại học viên với Mira). Quyền thật do server quyết. */
  miraOwner?: boolean
  /** Mở sẵn khu Mira (đường dẫn cũ /me/mira-owner → /me/chat?mira=1) */
  miraOwnerOpen?: boolean
}) {
  const { state, filter, busy } = inbox
  const [manager, setManager] = useState<SupportKind | null>(null)
  const [miraMgr, setMiraMgr] = useState(miraOwner && (miraOwnerOpen || (selectedId ?? '').startsWith(MIRA_OWNER_CONVERSATION_PREFIX)))
  const [editing, setEditing] = useState(false)
  const summary = state.summary
  const canPin = state.mode === 'server'
  // Hỗ trợ (Thầy/Admin ngoài Band/lớp) — đếm RIÊNG theo loại, không gộp Band với lớp
  const supportOn = !!summary && summary.support > 0 && state.mode === 'server'
  const support = useSupportCounts(source, supportOn, String(summary?.support ?? 0))
  if (miraOwner && miraMgr)
    return <MiraOwnerList selectedId={selectedId?.startsWith(MIRA_OWNER_CONVERSATION_PREFIX) ? selectedId.slice(MIRA_OWNER_CONVERSATION_PREFIX.length) : null}
      onSelect={id => onSelect(MIRA_OWNER_CONVERSATION_PREFIX + id)} onBack={() => setMiraMgr(false)} />
  if (manager) return <SupportManager kind={manager} source={source} selectedId={selectedId} onSelect={onSelect} onBack={() => setManager(null)} />
  const showBandManage = supportOn && !inbox.searching && support.band > 0 && (filter.kind === 'all' || filter.kind === 'band')
  const showClassManage = supportOn && !inbox.searching && support.class > 0 && filter.kind === 'all'
  const showClassSupport = supportOn && !inbox.searching && support.class > 0 && filter.kind === 'class'
  const showFeedback = !!feedback && !inbox.searching && filter.kind === 'all'
  // Chip "Chưa đọc" (lọc trên tab đang chọn) tính cả phản hồi bài trả ở tab "Tất cả" — khớp số trên tab Trò chuyện
  const unread = (summary ? unreadTotal(summary) : 0) + (filter.kind === 'all' ? feedback?.unread ?? 0 : 0)

  return (
    <div className="cs-chat-list cs-inbox" data-testid="inbox">
      <div className="cs-inbox-head">
        <div className="cs-inbox-searchrow">
          <SearchField value={inbox.rawQuery} onChange={inbox.setQuery} />
          {trailing}
        </div>
        <KindTabs kind={filter.kind} summary={summary} onChange={inbox.setKind} />
        <div className="cs-inbox-chips">
          <button type="button" className={'cs-inbox-chip' + (filter.unreadOnly ? ' is-on' : '')} aria-pressed={filter.unreadOnly}
            onClick={() => inbox.setUnreadOnly(!filter.unreadOnly)} data-testid="chip-unread">
            Chưa đọc{unread > 0 && <span className="cs-inbox-chip-n">{unread > 99 ? '99+' : unread}</span>}
          </button>
          {inbox.searching && <span className="cs-inbox-chips-note" role="status">Tìm trong tất cả cuộc trò chuyện</span>}
          {canPin && (
            <button type="button" className={'cs-inbox-edit' + (editing ? ' is-on' : '')} aria-pressed={editing} onClick={() => setEditing(e => !e)} data-testid="edit-toggle">
              {editing ? 'Xong' : 'Ghim'}
            </button>
          )}
        </div>
      </div>

      {inbox.pinError && (
        <div className="cs-inbox-toast" role="alert">{inbox.pinError}
          <button type="button" className="cs-link-btn" onClick={inbox.dismissPinError}>Đóng</button></div>
      )}

      <div className={'cs-inbox-scroll' + (busy ? ' is-busy' : '')} aria-busy={busy}>
        {top}
        {miraOwner && !inbox.searching && <MiraOwnerEntry onOpen={() => setMiraMgr(true)} />}
        {showFeedback && feedback.render(filter.unreadOnly)}
        {state.status === 'loading' && <Skeleton />}
        {state.status === 'error' && (
          <div className="cs-feed-error" role="alert"><p>{state.error}</p>
            <button type="button" className="cs-btn cs-btn-soft" onClick={inbox.retry}>Thử lại</button></div>
        )}
        {state.status === 'ready' && (
          <>
            {showBandManage && (
              <button type="button" className="cs-inbox-manage" onClick={() => setManager('band')} data-testid="open-band-manager">
                <span className="cs-inbox-manage-ic" aria-hidden="true"><Users size={18} /></span>
                <span className="cs-inbox-manage-text"><b>Quản lý Band</b><small>{support.band} Band khác · chỉ xem</small></span>
                <ChevronRight size={18} aria-hidden="true" className="cs-inbox-chev" />
              </button>
            )}
            {showClassManage && (
              <button type="button" className="cs-inbox-manage" onClick={() => setManager('class')} data-testid="open-class-manager">
                <span className="cs-inbox-manage-ic" aria-hidden="true"><GraduationCap size={18} /></span>
                <span className="cs-inbox-manage-text"><b>Hỗ trợ lớp học</b><small>{support.class} lớp · chỉ xem</small></span>
                <ChevronRight size={18} aria-hidden="true" className="cs-inbox-chev" />
              </button>
            )}
            {state.pinned.length > 0 && !inbox.searching && (
              <section aria-label="Đã ghim">
                <h2 className="cs-inbox-sec"><Pin size={12} aria-hidden="true" /> Đã ghim</h2>
                <ul className="cs-inbox-list">{state.pinned.map(c => <Row key={c.id} c={c} showKind={filter.kind === 'all'} active={c.id === selectedId} canPin={canPin} editing={editing} onSelect={onSelect} onTogglePin={inbox.togglePin} />)}</ul>
              </section>
            )}
            {state.items.length > 0 && (
              <section aria-label={inbox.searching ? 'Kết quả tìm kiếm' : 'Tin nhắn'}>
                {state.pinned.length > 0 && !inbox.searching && <h2 className="cs-inbox-sec">Tin nhắn</h2>}
                {inbox.searching && <h2 className="cs-inbox-sec">Kết quả{state.hasMore ? '' : ` · ${state.items.length}`}</h2>}
                <ul className="cs-inbox-list">{state.items.map(c => <Row key={c.id} c={c} showKind={filter.kind === 'all'} active={c.id === selectedId} canPin={canPin} editing={editing} onSelect={onSelect} onTogglePin={inbox.togglePin} />)}</ul>
              </section>
            )}
            {showClassSupport && <SupportClassSection source={source} selectedId={selectedId} onSelect={onSelect} hasOwn={state.items.length + state.pinned.length > 0} />}
            {state.items.length === 0 && state.pinned.length === 0 && !showClassSupport && !(showFeedback && filter.unreadOnly && feedback.unread > 0) && (
              <Empty filter={filter} summary={summary} onOpenFriends={onOpenFriends} onClear={inbox.clearFilters}
                manager={supportOn ? (filter.kind === 'class' ? (support.class > 0 ? 'class' : null) : filter.kind === 'band' ? (support.band > 0 ? 'band' : null) : (support.band > 0 ? 'band' : support.class > 0 ? 'class' : null)) : null}
                onManage={k => setManager(k)} />
            )}
            <Footer inbox={inbox} />
          </>
        )}
      </div>
    </div>
  )
}

function SearchField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="cs-inbox-search">
      <Search size={16} aria-hidden="true" className="cs-inbox-search-ic" />
      <input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
        className="cs-inbox-search-input" placeholder="Tìm người, Band, lớp" aria-label="Tìm cuộc trò chuyện" value={value}
        onChange={e => onChange(e.target.value)} data-testid="inbox-search" />
      {value && <button type="button" className="cs-inbox-search-x" aria-label="Xoá tìm kiếm" onClick={() => onChange('')}><X size={14} aria-hidden="true" /></button>}
    </div>
  )
}

function KindTabs({ kind, summary, onChange }: { kind: InboxKind; summary: InboxSummary | null; onChange: (k: InboxKind) => void }) {
  return (
    <div className="cs-inbox-seg" role="tablist" aria-label="Loại cuộc trò chuyện">
      {KIND_TABS.map(t => {
        const unread = !summary ? 0 : t.id === 'dm' ? summary.unreadDm : t.id === 'band' ? summary.unreadBand : t.id === 'class' ? summary.unreadClass : 0
        return (
          <button key={t.id} type="button" role="tab" aria-selected={kind === t.id} className={'cs-inbox-seg-btn' + (kind === t.id ? ' is-on' : '')}
            onClick={() => onChange(t.id)} data-testid={`tab-${t.id}`}>
            {t.label}{unread > 0 && <span className="cs-inbox-seg-dot" aria-label={`${unread} chưa đọc`} />}
          </button>
        )
      })}
    </div>
  )
}

function Skeleton() {
  return <div className="cs-inbox-skel" aria-label="Đang tải">{[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="cs-skeleton" style={{ height: 56, margin: '0 16px 10px', borderRadius: 14 }} />)}</div>
}

function Footer({ inbox }: { inbox: Inbox }) {
  const { state } = inbox
  const ref = useRef<HTMLDivElement>(null)
  const { loadMore } = inbox
  useEffect(() => {
    const el = ref.current
    if (!el || !state.hasMore || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) void loadMore() }, { rootMargin: '240px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [state.hasMore, state.items.length, loadMore])
  if (state.hasMore) {
    return (
      <div ref={ref} className="cs-inbox-more-wrap" data-testid="inbox-sentinel">
        {state.loadingMore && <div className="cs-skeleton" style={{ height: 56, margin: '0 16px', borderRadius: 14 }} aria-label="Đang tải thêm" />}
        {state.loadMoreError && <p className="cs-inbox-note" role="alert">{state.loadMoreError} <button type="button" className="cs-link-btn" onClick={() => void loadMore()}>Thử lại</button></p>}
        {!state.loadingMore && !state.loadMoreError && <button type="button" className="cs-btn cs-btn-soft cs-btn-sm" onClick={() => void loadMore()}>Tải thêm</button>}
      </div>
    )
  }
  const total = state.items.length + state.pinned.length
  if (state.mode === 'legacy' && total >= 100) return <p className="cs-inbox-note" data-testid="legacy-note">Đang hiển thị 100 cuộc trò chuyện gần nhất. Cập nhật máy chủ để xem toàn bộ và tìm kiếm trong tất cả.</p>
  if (total > 30 && !inbox.searching) return <p className="cs-inbox-note" data-testid="end-note">Đã hiển thị tất cả {total} cuộc trò chuyện</p>
  return null
}

function Empty({ filter, summary, onOpenFriends, onClear, manager, onManage }: {
  filter: Inbox['filter']; summary: InboxSummary | null; onOpenFriends: () => void; onClear: () => void; manager: SupportKind | null; onManage: (k: SupportKind) => void
}) {
  const hasManager = manager !== null
  const r = emptyReason(filter, summary)
  const friends = <button type="button" className="cs-btn cs-btn-soft cs-btn-sm" onClick={onOpenFriends}>Mở Bạn bè</button>
  const all = <button type="button" className="cs-btn cs-btn-soft cs-btn-sm" onClick={onClear}>Xem tất cả</button>
  const cfg: Record<string, { title: string; body: string; action?: ReactNode }> = {
    search: { title: `Không tìm thấy “${filter.query.trim()}”`, body: hasManager ? (manager === 'class' ? 'Thử tên khác. Muốn tìm lớp bạn không thuộc, mở Hỗ trợ lớp học.' : 'Thử tên khác. Muốn tìm Band bạn không thuộc, mở Quản lý Band.') : 'Thử tên khác hoặc gõ không dấu.', action: hasManager ? <button type="button" className="cs-btn cs-btn-soft cs-btn-sm" onClick={() => onManage(manager)}>{manager === 'class' ? 'Mở Hỗ trợ lớp học' : 'Mở Quản lý Band'}</button> : all },
    unread: { title: 'Bạn đã đọc hết', body: 'Không còn cuộc trò chuyện nào chưa đọc.', action: all },
    'kind-dm': { title: 'Chưa có cuộc trò chuyện cá nhân', body: 'Vào Bạn bè và chọn Nhắn tin để bắt đầu.', action: friends },
    'kind-band': { title: 'Bạn chưa thuộc Band nào', body: 'Khi bạn thuộc một Band, nhóm chat của Band sẽ hiện ở đây.' },
    'kind-class': { title: 'Nhóm chat lớp học sắp có', body: 'Khi nhóm chat của lớp bạn được mở, nó sẽ hiện ở đây.' },
    all: { title: 'Chưa có cuộc trò chuyện', body: 'Vào Bạn bè và chọn Nhắn tin để bắt đầu trò chuyện. Khi bạn thuộc một Band, nhóm chat của Band sẽ hiện ở đây.', action: friends },
    none: { title: 'Không có cuộc trò chuyện phù hợp', body: 'Thử bỏ bộ lọc.', action: all },
  }
  const c = cfg[r] ?? cfg.none
  return <EmptyState icon={r === 'kind-class' ? GraduationCap : r === 'search' ? Search : MessagesSquare} title={c.title} quiet action={c.action}>{c.body}</EmptyState>
}

export function Row({ c, showKind, active, canPin, editing = false, onSelect, onTogglePin }: {
  c: ConversationItem; showKind: boolean; active: boolean; canPin: boolean; editing?: boolean; onSelect: (id: string) => void; onTogglePin: (c: ConversationItem) => void
}) {
  const [menu, setMenu] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const held = useRef(false)   // nhấn giữ vừa mở menu → bỏ cú click do nhả tay sinh ra (không mở nhầm hội thoại)
  const unread = c.unread > 0
  const kind = kindOf(c)
  const group = kind !== 'dm'
  const display = useClassDisplay().get(kind === 'class' ? classIdOf(c.id) : '')
  const pinnable = canPin && c.readOnly !== 'support'
  useEffect(() => {
    if (!menu) return
    const close = (e: Event) => { if (!(e.target instanceof Element) || !e.target.closest('.cs-inbox-menu-host')) setMenu(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc) }
  }, [menu])
  const startPress = () => { if (pinnable) timer.current = setTimeout(() => { held.current = true; setMenu(true); setTimeout(() => { held.current = false }, 900) }, 480) }
  const endPress = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null } }
  const tag = kind === 'band' ? (c.readOnly === 'archived' ? 'Band · lưu trữ' : c.readOnly === 'support' ? 'Band · xem' : KIND_LABEL.band)
    : kind === 'class' ? (c.readOnly === 'archived' ? 'Lớp học · chỉ đọc' : c.readOnly === 'support' ? 'Lớp học · hỗ trợ' : KIND_LABEL.class) : KIND_LABEL[kind]
  return (
    <li className="cs-inbox-li">
      <div className={'cs-inbox-row cs-inbox-menu-host' + (active ? ' is-active' : '') + (unread ? ' is-unread' : '')}
        onContextMenu={pinnable ? (e => { e.preventDefault(); setMenu(true) }) : undefined}
        onTouchStart={startPress} onTouchEnd={endPress} onTouchMove={endPress} onTouchCancel={endPress}>
        <button type="button" className="cs-inbox-main" aria-current={active ? 'true' : undefined} data-testid="inbox-row" data-kind={kind} data-conv={c.id}
          aria-label={`${kind === 'band' ? 'Nhóm Band ' : kind === 'class' ? 'Nhóm lớp ' : ''}${c.name}${c.pinned ? ', đã ghim' : ''}${unread ? `, ${c.unread} tin chưa đọc` : ''}`}
          onClick={() => { endPress(); if (held.current) { held.current = false; return } onSelect(c.id) }}>
          <span className={'cs-inbox-av' + (group ? ' is-group' : '')}>
            {kind === 'class'
              ? <ClassLogo url={display?.logo ?? null} courseCode={display?.code} name={c.name} size={48} />
              : <Avatar name={c.name} url={c.avatarUrl} size={48} className={group ? 'cs-avatar-sq' : undefined} />}
            {group && kind !== 'class' && <span className={'cs-inbox-av-badge is-' + kind} aria-hidden="true"><Users size={11} /></span>}
          </span>
          <span className="cs-inbox-text">
            <span className="cs-inbox-top">
              <span className="cs-inbox-name" title={c.name}>{c.name}</span>
              {showKind && group && <span className={'cs-inbox-tag is-' + kind}>{tag}</span>}
              <span className="cs-inbox-time">{shortTime(c.lastAt)}</span>
            </span>
            {kind === 'class' && display?.schedule && <span className="cs-chat-item-schedule">{display.schedule}</span>}
            <span className="cs-inbox-bottom">
              <span className="cs-inbox-preview">{previewText(c)}</span>
              {c.pinned && !unread && <Pin size={13} className="cs-inbox-pin" aria-hidden="true" />}
              {unread && <span className="cs-nav-badge cs-chat-item-badge" aria-hidden="true">{c.unread > 99 ? '99+' : c.unread}</span>}
            </span>
          </span>
        </button>
        {pinnable && editing && (
          <button type="button" className={'cs-inbox-pinbtn' + (c.pinned ? ' is-on' : '')} data-testid="row-pin" aria-pressed={!!c.pinned}
            aria-label={`${c.pinned ? 'Bỏ ghim' : 'Ghim'} ${c.name}`} onClick={() => onTogglePin(c)}>
            <Pin size={14} aria-hidden="true" />{c.pinned ? 'Bỏ ghim' : 'Ghim'}
          </button>
        )}
        {pinnable && !editing && (
          <button type="button" className="cs-inbox-more" aria-label={`Tuỳ chọn cho ${c.name}`} aria-haspopup="menu" aria-expanded={menu} data-testid="row-more"
            onClick={e => { e.stopPropagation(); setMenu(m => !m) }}><MoreHorizontal size={18} aria-hidden="true" /></button>
        )}
        {menu && (
          <div className="cs-inbox-menu" role="menu">
            <button type="button" role="menuitem" className="cs-inbox-menu-item" data-testid="menu-pin" autoFocus
              onClick={() => { setMenu(false); onTogglePin(c) }}><Pin size={15} aria-hidden="true" />{c.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}</button>
          </div>
        )}
      </div>
    </li>
  )
}

type SupportKind = 'band' | 'class'

/** Số Band / lớp hỗ trợ (Thầy/Admin không thuộc) — đếm riêng theo loại từ RPC chat_inbox (scope support); không đổi DB */
function useSupportCounts(source: InboxSource, enabled: boolean, reloadKey: string) {
  const [n, setN] = useState({ band: 0, class: 0 })
  useEffect(() => {
    if (!enabled) { setN(p => (p.band === 0 && p.class === 0 ? p : { band: 0, class: 0 })); return }
    let off = false
    const count = async (kind: SupportKind) => {
      const r = await source.page({ scope: 'support', filter: { kind, unreadOnly: false, query: '' }, pinned: 'any', cursor: null, limit: 100 })
      return r.ok ? r.value.items.filter(c => kindOf(c) === kind).length : 0
    }
    void Promise.all([count('band'), count('class')]).then(([band, cls]) => { if (!off) setN({ band, class: cls }) })
    return () => { off = true }
  }, [source, enabled, reloadKey])
  return n
}

/** Thầy/Admin: lớp học ngoài lớp của mình (chỉ xem / hỗ trợ) — hiện ngay trong tab "Lớp học", cùng một danh sách với Hỗ trợ lớp học */
function SupportClassSection({ source, selectedId, onSelect, hasOwn }: { source: InboxSource; selectedId: string | null; onSelect: (id: string) => void; hasOwn: boolean }) {
  const inbox = useInbox(source, { scope: 'support', kind: 'class' })
  const { state } = inbox
  if (state.status === 'loading') return <Skeleton />
  if (state.status === 'error') return <div className="cs-feed-error" role="alert"><p>{state.error}</p><button type="button" className="cs-btn cs-btn-soft" onClick={inbox.retry}>Thử lại</button></div>
  if (state.items.length === 0) return null
  return (
    <section aria-label="Hỗ trợ lớp học" data-testid="class-support">
      <h2 className="cs-inbox-sec"><GraduationCap size={12} aria-hidden="true" /> {hasOwn ? 'Hỗ trợ lớp học' : `Lớp học · hỗ trợ (${state.items.length}${state.hasMore ? '+' : ''})`}</h2>
      <ul className="cs-inbox-list">{state.items.map(c => <Row key={c.id} c={c} showKind={false} active={c.id === selectedId} canPin={false} onSelect={onSelect} onTogglePin={() => {}} />)}</ul>
      <Footer inbox={inbox} />
    </section>
  )
}

/** Thầy/Admin: quản lý nhiều Band / lớp (chỉ xem) — tìm kiếm + phân trang riêng, không lẫn danh sách cá nhân và KHÔNG lẫn Band với lớp */
function SupportManager({ kind, source, selectedId, onSelect, onBack }: { kind: SupportKind; source: InboxSource; selectedId: string | null; onSelect: (id: string) => void; onBack: () => void }) {
  const inbox = useInbox(source, { scope: 'support', kind })
  const { state, busy } = inbox
  const isClass = kind === 'class'
  const noun = isClass ? 'lớp' : 'Band'
  const Icon = isClass ? GraduationCap : Users
  return (
    <div className="cs-chat-list cs-inbox cs-inbox-manager" data-testid={isClass ? 'class-manager' : 'band-manager'}>
      <div className="cs-inbox-head">
        <div className="cs-inbox-mgr-bar">
          <button type="button" className="cs-inbox-back" onClick={onBack} data-testid="manager-back"><ChevronLeft size={20} aria-hidden="true" />Trò chuyện</button>
          <h2 className="cs-inbox-mgr-title">{isClass ? 'Hỗ trợ lớp học' : 'Quản lý Band'}</h2>
        </div>
        <SearchField value={inbox.rawQuery} onChange={inbox.setQuery} />
        <p className="cs-inbox-note cs-inbox-mgr-note">Các {noun} bạn không thuộc — chỉ xem để hỗ trợ.</p>
      </div>
      <div className={'cs-inbox-scroll' + (busy ? ' is-busy' : '')}>
        {state.status === 'loading' && <Skeleton />}
        {state.status === 'error' && <div className="cs-feed-error" role="alert"><p>{state.error}</p><button type="button" className="cs-btn cs-btn-soft" onClick={inbox.retry}>Thử lại</button></div>}
        {state.status === 'ready' && state.items.length === 0 && (
          <EmptyState icon={Icon} title={inbox.searching ? `Không tìm thấy “${inbox.filter.query}”` : `Không có ${noun} nào`} quiet>{inbox.searching ? 'Thử tên khác.' : `Chưa có ${noun} để hỗ trợ.`}</EmptyState>
        )}
        {state.status === 'ready' && state.items.length > 0 && (
          <ul className="cs-inbox-list">{state.items.map(c => <Row key={c.id} c={c} showKind={false} active={c.id === selectedId} canPin={false} onSelect={onSelect} onTogglePin={() => {}} />)}</ul>
        )}
        {state.status === 'ready' && <Footer inbox={inbox} />}
      </div>
    </div>
  )
}
