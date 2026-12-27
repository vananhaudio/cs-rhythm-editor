// Class Mobile V1 — khung ứng dụng sau đăng nhập: thanh trên + 5 tab + ngăn xếp màn hình theo tab.
// KHÔNG viết lại chức năng: mọi màn con là trang Class Social hiện có (Trang chủ/feed, Lớp, Buổi, Bài trả, Trò chuyện, Hồ sơ, Bạn bè…)
// gắn vào cùng dữ liệu/API (RPC, RLS) — chỉ đổi khung điều hướng sang kiểu ứng dụng điện thoại. Không đụng backend/phân quyền.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useKeyboardOpen } from './useKeyboardOpen'
import { useStudioRoomLink } from './useStudioRoomLink'
import type { ClassIdentity } from '../class-social/useClassSession'
import { useProfileMediaEditor, type IdentityPatch } from '../class-social/profile/useProfileMediaEditor'
import { signOut } from '../class-social/profile/profileApi'
import ProfileEditDialog from '../class-social/profile/ProfileEditDialog'
import MeHome from '../class-social/sections/MeHome'
import Friends from '../class-social/sections/Friends'
import Chat from '../class-social/sections/Chat'
import ToolsPage from '../class-social/sections/ToolsPage'
import MeStories from '../class-social/stories/MeStories'
import ProfilePage from '../class-social/sections/ProfilePage'
import ClassPage from '../class-social/classes/ClassPage'
import ClassSessionPage from '../class-social/classes/ClassSessionPage'
import ClassSpacePage from '../class-social/classes/ClassSpacePage'
import ThreadPage from '../learning-thread/ThreadPage'
import TeacherQueue from '../learning-thread/TeacherQueue'
import { BandsAdminPage } from '../band/BandAdmin'
import BroadcastPage from '../class-social/broadcast/BroadcastPage'
import BandManagePage from '../band/BandManage'
import { useFriendRequests } from '../class-social/friends/useFriendRequests'
import { useChatUnread } from '../class-social/chat/useChat'
import { focusFromSearch, type ChatSelection } from '../class-social/chat/chatModel'
import { useSocialClasses } from '../class-social/classes/useSocialClasses'
import { refreshLearningIdentity } from '../class-social/identity/identityStore'
import type { SocialSection } from '../class-social/resolveMeRoute'
import {
  backOr, canPop, currentView, initialNav, LAST_TAB_KEY, pop, push, readLastTab, replace, selectTab,
  type MobileTab, type MobileView, type NavState,
} from './mobileNav'
import { TabBar, TopBar } from './chrome'
import { barFor } from './shellBar'
import { isPlainLinkClick, resolveInAppLink } from './inAppLinks'
import { useLatest } from '../lib/useLatest'
import { diag } from '../lib/diagLog'
import MoreSheet from './MoreSheet'
import BandTab from './BandTab'
import AccountPage from './AccountPage'
import { LearnTab, MeTab } from './LearnMeTabs'
import BlockedUsersPage from '../class-safety/BlockedUsersPage'
import ChangePasswordPage from './ChangePasswordPage'
import NoticesPage from './NoticesPage'
import StudioPage from './StudioPage'

const HOME_VIEW: MobileView = { kind: 'tabRoot' }
const IN_APP_STATE = { cm: 1 }

const safeStorage = (): Storage | null => { try { return window.localStorage } catch { return null } }
const navKey = (s: NavState) => `${s.tab}:${s.stacks[s.tab].length}`

export default function MobileShell({ base }: { base: ClassIdentity }) {
  // Mở lạnh bằng địa chỉ /me/... (liên kết ngoài, tải lại) → vào đúng màn đó, không rơi về tab cuối cùng
  const [nav, setNav] = useState<NavState>(() => {
    const base = initialNav(readLastTab(safeStorage()))
    const t = typeof window === 'undefined' ? null : resolveInAppLink(window.location.pathname + window.location.search, window.location.origin)
    return t ? push(base, t.view) : base
  })
  const navRef = useRef(nav)
  useEffect(() => { navRef.current = nav })   // chỉ đọc trong callback (không đọc khi render)
  const scrollMem = useRef<Record<string, number>>({})
  const keyboardOpen = useKeyboardOpen()
  const rootRef = useRef<HTMLDivElement>(null)
  // Chiều cao THẬT của thanh Tab (gồm Home Indicator) → --cm-tabbar-h → --app-bottom-inset: nút/thanh nổi, chiều cao màn con và đệm cuối trang
  // cùng một số, đúng với mọi iPhone, cỡ chữ lớn, thanh Tab đổi cao. Chưa đo được → CSS dùng ước lượng 52px + vùng an toàn.
  useLayoutEffect(() => {
    const root = rootRef.current
    const bar = root?.querySelector<HTMLElement>('.cm-tabbar')
    if (!root || !bar) return
    const apply = () => { const h = bar.getBoundingClientRect().height; if (h > 0) root.style.setProperty('--cm-tabbar-h', `${Math.ceil(h)}px`) }
    apply()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(apply)
    ro.observe(bar)
    return () => ro.disconnect()
  }, [])
  const [more, setMore] = useState(false)
  // Studio (TeamLab) báo cho khung biết có cần nút "‹" trên thanh không (Studio có thể tự có nút riêng) — bọc object vì state hàm bị React gọi như updater
  const [studioBack, setStudioBack] = useState<{ fn: () => void } | null>(null)
  const [homeVisit, setHomeVisit] = useState(0)

  // Danh tính giữ ở MỘT chỗ (như Class Social): đổi ảnh/tên xong feed + header cập nhật ngay
  const [patch, setPatch] = useState<IdentityPatch>({})
  const [identityRev, setIdentityRev] = useState(0)
  const [editingProfile, setEditingProfile] = useState(false)
  const me = useMemo(() => ({ ...base, ...patch }), [base, patch])
  const onChanged = useCallback((p: IdentityPatch) => {
    setPatch(x => ({ ...x, ...p }))
    if (p.avatarUrl || p.name) setIdentityRev(r => r + 1)
  }, [])
  const editor = useProfileMediaEditor(me, onChanged)

  const chatUnread = useChatUnread()
  const requests = useFriendRequests()
  const classes = useSocialClasses(me.isTeacher)

  // ── điều hướng ──
  const mutate = useCallback((fn: (s: NavState) => NavState) => {
    setNav(s => { scrollMem.current[navKey(s)] = window.scrollY; return fn(s) })
  }, [])
  const go = useCallback((view: MobileView, tab?: MobileTab) => {
    try { window.history.pushState(IN_APP_STATE, '') } catch { /* bỏ qua */ }
    mutate(s => push(s, view, tab))
  }, [mutate])
  const back = useCallback(() => {
    if ((window.history.state as { cm?: number } | null)?.cm === IN_APP_STATE.cm) window.history.back()
    else mutate(pop)
  }, [mutate])
  const backToOr = useCallback((fallback: MobileView) => {
    if (canPop(navRef.current)) back()
    else mutate(s => backOr(s, fallback))
  }, [back, mutate])
  // Phím Back (Android) / cử chỉ quay lại: đồng bộ với ngăn xếp của tab đang mở
  useEffect(() => {
    const onPop = () => mutate(s => (canPop(s) ? pop(s) : s))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [mutate])

  const selectTabAndScroll = useCallback((t: MobileTab) => {
    const same = navRef.current.tab === t
    mutate(s => selectTab(s, t))
    if (same) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      if (t === 'home' && !canPop(navRef.current)) setHomeVisit(v => v + 1)   // bấm lại Trang chủ = nạp feed mới, về đầu trang
    }
    try { safeStorage()?.setItem(LAST_TAB_KEY, t) } catch { /* bỏ qua */ }
  }, [mutate])

  // Khôi phục vị trí cuộn theo (tab, độ sâu) — đổi tab không bắt người dùng cuộn lại từ đầu
  const key = navKey(nav)
  useLayoutEffect(() => { window.scrollTo({ top: scrollMem.current[key] ?? 0 }) }, [key])

  const openProfile = (userId: string) => go({ kind: 'profile', userId })
  const openThread = (threadId: string, search?: string) => go({ kind: 'thread', threadId, focus: focusFromSearch(search) })
  const openQueue = () => go({ kind: 'queue' })
  const openClass = (classId: string) => go({ kind: 'class', classId })
  const openBands = () => go({ kind: 'bands' })
  const openChatWith = (userId: string) => go({ kind: 'chatWith', userId })
  const openClassNode = (view: MobileView, replaceTop?: boolean) => (replaceTop ? mutate(s => replace(s, view)) : go(view))
  const openConversation = (conversationId: string, opts?: { replace?: boolean }) => {
    const top = currentView(navRef.current)
    const view: MobileView = { kind: 'chatConversation', conversationId }
    if (opts?.replace && (top.kind === 'chatWith' || top.kind === 'chatConversation')) mutate(s => replace(s, view))
    else go(view)
  }
  // Liên kết nội bộ /me/... → màn trong khung (xem inAppLinks.ts). Một chỗ cho MỌI <a href> trong khung: thẻ chia sẻ trong Chat,
  // "Mở cuộc trò chuyện", thẻ Feed, thông báo… — không từng nơi tự xử lý, không tải lại trang.
  const openLinkRef = useLatest((v: MobileView) => (v.kind === 'chatConversation' ? openConversation(v.conversationId) : go(v)))
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || !isPlainLinkClick(e, { target: a.getAttribute('target') ?? undefined, hasDownload: a.hasAttribute('download') })) return
      const t = resolveInAppLink(a.getAttribute('href'), window.location.origin)
      if (!t) return
      e.preventDefault()
      diag('link', { to: t.view.kind, note: t.view.kind === 'session' ? !!t.view.note : null })
      openLinkRef.current(t.view)
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [openLinkRef])
  // Link phòng Studio (đích chờ) → mở đúng phòng; đang ở Studio thì KHÔNG đổi phòng (tránh mất bản đang thu)
  const roomLink = useStudioRoomLink(
    (projectId, teamId) => go({ kind: 'studio', projectId, teamId }, 'band'),
    () => currentView(navRef.current).kind === 'studio',
  )
  const joinedClass = () => { classes.reload(); refreshLearningIdentity(me.userId) }
  const onSignOut = () => { void signOut() }

  const view = currentView(nav)
  const tab = nav.tab
  // Từ useChatUnread: Trò chuyện = dm + band + lớp + phản hồi bài trả · chuông = mọi thông báo hệ thống
  const chatBadge = chatUnread.unread.chatTotal
  const noticeCount = chatUnread.unread.noticeTotal

  const chatPage = (selection: ChatSelection) => (
    <Chat key="chat" meId={me.userId} selection={selection} onOpenConversation={openConversation}
      soundToggle={chatUnread.system != null} feedback={chatUnread.feedback} onOpenThread={openThread}
      onBackToList={back} onOpenProfile={openProfile} onOpenFriends={() => go({ kind: 'section', section: 'friends' })}
      onUnreadChanged={() => void chatUnread.refresh()} />
  )

  function body(): React.ReactNode {
    switch (view.kind) {
      case 'tabRoot':
        switch (tab) {
          case 'home':
            return <MeHome key={homeVisit} me={me} identityRev={identityRev} canEditAvatar={editor.canEditAvatar} onEditMedia={editor.pick}
              onOpenProfile={openProfile} requests={requests} onSeeAllRequests={() => go({ kind: 'section', section: 'friends' })}
              onOpenThread={openThread} onOpenQueue={openQueue} classes={classes} onOpenClass={openClass}
              onJoinedClass={joinedClass} />
          case 'class':
            return <LearnTab classes={classes} onOpenClass={openClass} onJoined={id => { joinedClass(); openClass(id) }} />
          case 'band':
            return <BandTab userId={me.userId} isTeacher={me.isTeacher} onOpenChat={() => selectTabAndScroll('chat')}
              onOpenBandChat={id => go({ kind: 'chatConversation', conversationId: id }, 'band')}
              onOpenStudio={projectId => go({ kind: 'studio', projectId }, 'band')} onOpenBands={openBands} />
          case 'chat':
            return chatPage({ kind: 'none' })   // thông báo hệ thống đã chuyển lên chuông (không lặp trong danh sách chat)
          case 'me':
            return <MeTab me={me} canEditAvatar={editor.canEditAvatar} onEditMedia={editor.pick} requests={requests}
              onOpenMyProfile={() => openProfile(me.userId)} onEditProfile={me.studentId ? () => setEditingProfile(true) : undefined}
              onOpenFriends={() => go({ kind: 'section', section: 'friends' })} onOpenAccount={() => go({ kind: 'account' })} onOpenQueue={openQueue} />
        }
        return null
      case 'section': {
        const s: SocialSection = view.section
        if (s === 'friends') return <Friends requests={requests} onOpenProfile={openProfile} onMessage={openChatWith} />
        if (s === 'tools') return <ToolsPage />
        if (s === 'stories') return <MeStories userId={me.userId} />
        if (s === 'chat') return chatPage({ kind: 'none' })
        return null
      }
      case 'profile':
        return <ProfilePage key={view.userId} me={me} userId={view.userId} identityRev={identityRev} canEditAvatar={editor.canEditAvatar}
          onEditMedia={editor.pick} onBack={() => backToOr(HOME_VIEW)} onOpenProfile={openProfile} onOpenThread={openThread}
          onEditProfile={me.studentId ? () => setEditingProfile(true) : undefined} onFriendsChanged={() => void requests.refresh()}
          onMessage={openChatWith} />
      case 'thread':
        return <ThreadPage key={view.threadId} threadId={view.threadId} focus={view.focus} isTeacher={me.isTeacher} onBack={() => backToOr(HOME_VIEW)}
          onOpenQueue={openQueue} onOpenProfile={openProfile} onOpenClass={openClass}
          onOpenSession={(classId, no) => go({ kind: 'session', classId, sessionNo: no })} />
      case 'queue':
        return me.isTeacher
          ? <TeacherQueue onOpenThread={openThread} onBack={() => backToOr(HOME_VIEW)} />
          : <div className="cm-page"><div className="cm-note">Mục này dành cho giáo viên.</div></div>
      case 'classes':
        return <LearnTab classes={classes} onOpenClass={openClass} onJoined={id => { joinedClass(); openClass(id) }} />
      case 'class':
        return <ClassPage key={view.classId} classId={view.classId} isTeacher={me.isTeacher} onOpenThread={openThread}
          onOpenSpace={() => openClassNode({ kind: 'classSpace', classId: view.classId })}
          onOpenMembers={() => openClassNode({ kind: 'classMembers', classId: view.classId })}
          onOpenClasses={() => backToOr({ kind: 'classes' })}
          onOpenSession={no => go({ kind: 'session', classId: view.classId, sessionNo: no })} />
      case 'classSpace': case 'classMembers':
        return <ClassSpacePage key={'space:' + view.classId} classId={view.classId} tab={view.kind === 'classMembers' ? 'members' : 'space'}
          onOpenSpace={() => openClassNode({ kind: 'classSpace', classId: view.classId }, true)}
          onOpenMembers={() => openClassNode({ kind: 'classMembers', classId: view.classId }, true)}
          isTeacher={me.isTeacher} onOpenClasses={() => backToOr({ kind: 'classes' })} onOpenThread={openThread} onOpenProfile={openProfile}
          onBackToClass={() => backToOr({ kind: 'class', classId: view.classId })} />
      case 'session':
        return <ClassSessionPage key={view.classId + ':' + view.sessionNo + ':' + (view.note ?? '')} classId={view.classId} sessionNo={view.sessionNo} noteId={view.note} isTeacher={me.isTeacher}
          onBackToClass={() => backToOr({ kind: 'class', classId: view.classId })}
          onOpenSession={no => openClassNode({ kind: 'session', classId: view.classId, sessionNo: no }, true)} onOpenThread={openThread} />
      case 'bands':
        return <BandsAdminPage onOpenBand={slug => go({ kind: 'bandAdmin', slug })} />
      case 'broadcast':
        return <BroadcastPage isAdmin={me.isAdmin === true} />
      case 'bandAdmin':
        return <BandManagePage key={view.slug} slug={view.slug} onBack={() => backToOr({ kind: 'bands' })} />
      case 'chatConversation':
        return chatPage({ kind: 'conversation', id: view.conversationId })
      case 'chatWith':
        return chatPage({ kind: 'with', userId: view.userId })
      case 'studio':
        return <StudioPage key={`${view.projectId ?? 'home'}:${view.teamId ?? ''}`} projectId={view.projectId} teamId={view.teamId} entry={view.entry} onExit={back} onBackChange={fn => setStudioBack(fn ? { fn } : null)} />
      case 'notices':
      case 'chatSystem':   // đường cũ /me/chat/system → cùng màn Thông báo riêng
        return <NoticesPage onActivity={() => void chatUnread.refresh()} onOpenThread={openThread} onOpenFeed={() => selectTabAndScroll('home')} />
      case 'account':
        return <AccountPage me={me} canEditAvatar={editor.canEditAvatar} onEditMedia={editor.pick}
          onEditProfile={me.studentId ? () => setEditingProfile(true) : undefined} onSignOut={onSignOut}
          onOpenBlocked={() => go({ kind: 'blocked' })} onOpenPassword={() => go({ kind: 'password' })} />
      case 'blocked':
        return <BlockedUsersPage />
      case 'password':
        return <ChangePasswordPage />
    }
  }

  const bar = barFor(view, tab)
  return (
    <div ref={rootRef} className={'cs-root cm-root' + (keyboardOpen ? ' is-keyboard' : '')} data-bar-title={bar.hidePageTitle ? '1' : undefined}>
      <TopBar noticeCount={noticeCount} title={bar.title} onBack={bar.back ? (canPop(nav) ? back : null) : view.kind === 'studio' ? studioBack?.fn ?? null : null}
        onHome={() => selectTabAndScroll('home')} onNotices={() => (view.kind === 'notices' || view.kind === 'chatSystem' ? backToOr(HOME_VIEW) : go({ kind: 'notices' }))} onMore={() => setMore(true)} />
      {roomLink.notice && (
        <div className="cm-error" role="alert" style={{ margin: '12px 16px' }}>
          <span>{roomLink.notice}</span>
          <button type="button" onClick={roomLink.dismiss}>Đóng</button>
        </div>
      )}
      <main className="cm-content cs-main">
        {body()}
      </main>
      <TabBar tab={tab} badges={{ chat: chatBadge, me: requests.count }} onSelect={selectTabAndScroll} />
      {more && <MoreSheet userId={me.userId} isTeacher={me.isTeacher} onClose={() => setMore(false)}
        onOpenQueue={openQueue} onOpenStudio={() => go({ kind: 'studio', entry: true }, 'band')} />}
      {editor.element}
      {editingProfile && <ProfileEditDialog me={me} onClose={() => setEditingProfile(false)} onSaved={onChanged} />}
    </div>
  )
}

