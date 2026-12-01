// ─────────────────────────────────────────────────────────────────────────────
// Class Social — cửa chính của học sinh tại class.vananhaudio.com/me.
// Module ĐỘC LẬP: không import gì từ MobileStudentPortal/StudentOnboarding.
// App học hiện tại là một destination (/learn), mở bằng link thường.
// /me là cổng độc lập: chưa đăng nhập → đăng nhập ngay tại /me; đăng xuất → vẫn ở /me.
// KHÔNG tự chuyển sang /start hay /learn. Phiên Supabase dùng chung với trang Class (/).
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useState } from 'react'
import './classSocial.css'
import '../thuvien/RhythmScroll.css'
import '../band/band.css'
import ClassSocialLayout from './ClassSocialLayout'
import { SECTION_PATHS, canonicalView, keepsPathForGuest, sameView, viewFromPath, viewPath, type MeView, type SocialSection } from './resolveMeRoute'
import { useClassSession, type ClassIdentity } from './useClassSession'
import { useProfileMediaEditor, type IdentityPatch } from './profile/useProfileMediaEditor'
import { signInWithPassword, signOut } from './profile/profileApi'
import { MeGuestGate, MeNoProfile } from './MeGuest'
import MeHome from './sections/MeHome'
import Friends from './sections/Friends'
import Chat from './sections/Chat'
import Notices from './sections/Notices'
import ToolsPage from './sections/ToolsPage'
import ProfilePage from './sections/ProfilePage'
import { useFriendRequests } from './friends/useFriendRequests'
import { useChatUnread } from './chat/useChat'
import type { ChatSelection } from './chat/chatModel'
import ThreadPage from '../learning-thread/ThreadPage'
import { MIRA_CONVERSATION_ID } from './chat/miraApi'
import MiraDock from '../mira-grading/MiraDock'
import TeacherQueue from '../learning-thread/TeacherQueue'
import { useSocialClasses } from './classes/useSocialClasses'
import ClassNav from './classes/ClassNav'
import MyBandNavItem from './mybands/MyBandNavItem'
import ClassesPage from './classes/ClassesPage'
import { refreshLearningIdentity } from './identity/identityStore'
import ClassPage from './classes/ClassPage'
import ClassSessionPage from './classes/ClassSessionPage'
import ClassSpacePage from './classes/ClassSpacePage'
import ProfileEditDialog from './profile/ProfileEditDialog'
import { BandsAdminPage } from '../band/BandAdmin'
import BroadcastPage from './broadcast/BroadcastPage'
import BandManagePage from '../band/BandManage'
import MeStories from './stories/MeStories'
import { requestResume } from './feedReturn'

const TITLES: Record<SocialSection, string> = {
  home: 'Trang chủ · Thầy Văn Anh Guitar',
  stories: '1001 Câu Chuyện · Thầy Văn Anh Guitar',
  friends: 'Bạn bè · Thầy Văn Anh Guitar',
  chat: 'Trò chuyện · Thầy Văn Anh Guitar',
  tools: 'Công cụ âm nhạc · Thầy Văn Anh Guitar',
}

const IN_APP_STATE = { cs: 1 }
const HOME: MeView = { kind: 'section', section: 'home' }

function Splash({ text }: { text: string }) {
  return (
    <div className="cs-root">
      <div className="cs-splash" role="status">
        <div><div className="cs-spinner" />{text}</div>
      </div>
    </div>
  )
}

export default function ClassSocialPage({ initialSection }: { initialSection: SocialSection }) {
  const session = useClassSession()
  // /me/u/<id> không phải một "mục" của router → đọc thẳng từ URL lúc mở trang
  const [initialView] = useState<MeView>(() => {
    const v = canonicalView(viewFromPath(window.location.pathname))   // /me/chat/system (cũ) → /me/notices
    return v.kind === 'section' ? { kind: 'section', section: initialSection } : v
  })
  const [view, setView] = useState<MeView>(initialView)
  // Mỗi lần điều hướng (kể cả Back/Forward) = một lượt vào màn mới → Home mount lại, đọc ?feed= từ URL hiện tại
  const [visit, setVisit] = useState(0)

  // Back/Forward của trình duyệt giữa các mục / trang cá nhân
  useEffect(() => {
    const onPop = () => {
      const v = viewFromPath(window.location.pathname)
      const c = canonicalView(v)
      if (c !== v) window.history.replaceState(window.history.state, '', viewPath(c))
      if (c.kind === 'section' && (c.section === 'home' || c.section === 'stories')) requestResume()   // quay lại → giữ vị trí cuộn
      setView(c); setVisit(n => n + 1)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Chuẩn hoá /me/<lạ> → /me (không thêm mục lịch sử); /me/u/<id> giữ nguyên
  useEffect(() => {
    const canonical = viewPath(initialView)
    if (window.location.pathname !== canonical) window.history.replaceState(null, '', canonical)
  }, [initialView])

  const signedIn = session.status === 'ready'
  useEffect(() => {
    if (!signedIn) document.title = 'Đăng nhập · Thầy Văn Anh Guitar'
    else if (view.kind === 'section') document.title = TITLES[view.section]
    else if (view.kind === 'classes') document.title = 'Lớp học · Thầy Văn Anh Guitar'
    else if (view.kind === 'bands') document.title = 'Quản lý Band · Thầy Văn Anh Guitar'
    else if (view.kind === 'broadcast') document.title = 'Gửi thông điệp · Thầy Văn Anh Guitar'
    else if (view.kind === 'chatConversation' || view.kind === 'chatWith') document.title = TITLES.chat
    else if (view.kind === 'notices') document.title = 'Thông báo · Thầy Văn Anh Guitar'
    // trang cá nhân tự đặt tiêu đề theo tên người
  }, [view, signedIn])

  // Khách / vừa đăng xuất: chỉ còn trang chủ /me (mục con + trang cá nhân cần đăng nhập) — không thêm mục lịch sử
  const guest = session.status === 'signed-out' || session.status === 'no-profile'
  // Ngoại lệ: link một learning thread (/me/t/<id>) GIỮ nguyên → đăng nhập xong xem đúng thread (quyền do server quyết).
  const [wasGuest, setWasGuest] = useState(guest)
  if (guest !== wasGuest) {
    setWasGuest(guest)
    if (guest && !keepsPathForGuest(view)) setView({ kind: 'section', section: 'home' })
  }
  const keepThread = keepsPathForGuest(view)
  useEffect(() => {
    if (guest && !keepThread && window.location.pathname !== SECTION_PATHS.home) window.history.replaceState(null, '', SECTION_PATHS.home)
  }, [guest, keepThread])

  const navigate = (next: MeView, opts?: { replace?: boolean; search?: string }) => {
    // Trang chủ / logo khi đang ở /me?feed=… : CÙNG màn nhưng khác URL → vẫn về /me mặc định (Dành cho bạn)
    const url = viewPath(next) + (opts?.search ?? '')
    if (!sameView(view, next) || window.location.pathname + window.location.search !== url) {
      // đánh dấu: mục lịch sử do /me tạo → "Quay lại" an toàn. replace: đổi màn ngang hàng (Buổi trước/sau) không chồng lịch sử
      if (opts?.replace) window.history.replaceState(window.history.state, '', url)   // GIỮ dấu cũ (mở thẳng bằng link → không có dấu → "Về lớp" mở Trang Lớp, không rời trang)
      else window.history.pushState(IN_APP_STATE, '', url)
      setView(next)
    }
    setVisit(v => v + 1)
    window.scrollTo({ top: 0 })
  }
  // "Quay lại" như mạng xã hội: về đúng màn trước trong /me; mở thẳng bằng link → về màn cha hợp lý (fallback)
  const back = (fallback: MeView) => {
    if ((window.history.state as { cs?: number } | null)?.cs === IN_APP_STATE.cs) window.history.back()
    else navigate(fallback)
  }
  const go = (section: SocialSection) => navigate({ kind: 'section', section })
  const openProfile = (userId: string) => navigate({ kind: 'profile', userId })
  const openThread = (threadId: string, search?: string) => navigate({ kind: 'thread', threadId }, search ? { search } : undefined)
  const openQueue = () => navigate({ kind: 'queue' })
  const openClass = (classId: string) => navigate({ kind: 'class', classId })
  // Trang Buổi luôn sâu MỘT cấp dưới Trang Lớp: chuyển Buổi trước/sau THAY mục lịch sử → "← Về lớp" luôn về lớp
  // Không gian lớp ↔ Thành viên là hai tab NGANG HÀNG: chuyển giữa chúng THAY mục lịch sử → "Giáo trình"/← luôn về lớp
  const openClassSpace = (classId: string, opts?: { replace?: boolean }) => navigate({ kind: 'classSpace', classId }, opts)
  const openClassMembers = (classId: string, opts?: { replace?: boolean }) => navigate({ kind: 'classMembers', classId }, opts)
  const openSession = (classId: string, sessionNo: number, opts?: { replace?: boolean }) =>
    navigate({ kind: 'session', classId, sessionNo }, opts)
  // LỚP CỦA TÔI = /me/classes (bản đồ các lớp của tôi + mã tham gia + lớp khác) · ?feed=classes = tab hoạt động "Lớp"
  const openClasses = () => navigate({ kind: 'classes' })
  const openBands = () => navigate({ kind: 'bands' })
  const openBroadcast = () => navigate({ kind: 'broadcast' })
  const openBandAdmin = (slug: string) => navigate({ kind: 'bandAdmin', slug })
  // Trò chuyện: "Nhắn tin" từ Bạn bè/Trang cá nhân → /me/chat/u/<id> (hội thoại chỉ tạo khi gửi tin đầu); mở hội thoại có sẵn → /me/chat/<id>
  const openChatWith = (userId: string) => navigate({ kind: 'chatWith', userId })
  const openConversation = (conversationId: string, opts?: { replace?: boolean }) => navigate({ kind: 'chatConversation', conversationId }, opts)
  const openNotices = () => navigate({ kind: 'notices' })

  // Đường dẫn cũ /me/mira-owner: không còn màn riêng — chuyển vào Hộp thư (khu Mira, chỉ Owner thấy; người khác thấy Hộp thư bình thường)
  useEffect(() => { if (view.kind === 'miraOwner') navigate({ kind: 'section', section: 'chat' }, { replace: true, search: '?mira=1' }) }, [view.kind]) // eslint-disable-line react-hooks/exhaustive-deps

  if (session.status === 'signed-out') return <MeGuestGate signIn={signInWithPassword} />
  if (session.status === 'no-profile') return <MeNoProfile email={session.email} onSignOut={() => void signOut()} />
  if (session.status !== 'ready') return <Splash text="Đang mở Class…" />

  return <SignedInShell base={session.me} view={view} onSection={go} onOpenProfile={openProfile} onOpenThread={openThread} onOpenQueue={openQueue} onOpenClass={openClass} onOpenSession={openSession} onOpenClassSpace={openClassSpace} onOpenClassMembers={openClassMembers} onOpenClasses={openClasses} onOpenBands={openBands} onOpenBroadcast={openBroadcast} onOpenBandAdmin={openBandAdmin} onOpenChatWith={openChatWith} onOpenConversation={openConversation} onOpenNotices={openNotices} onBack={back} visit={visit} />
}

// Danh tính giữ ở MỘT chỗ: đổi ảnh xong → header, top bar, ô Trả bài, bình luận cập nhật ngay.
function SignedInShell({ base, view, onSection, onOpenProfile, onOpenThread, onOpenQueue, onOpenClass, onOpenSession, onOpenClassSpace, onOpenClassMembers, onOpenClasses, onOpenBands, onOpenBroadcast, onOpenBandAdmin, onOpenChatWith, onOpenConversation, onOpenNotices, onBack, visit }: {
  base: ClassIdentity
  view: MeView
  onSection: (s: SocialSection) => void
  onOpenProfile: (userId: string) => void
  onOpenThread: (threadId: string, search?: string) => void
  onOpenQueue: () => void
  onOpenClass: (classId: string) => void
  /** Trang Buổi (phòng học) của một lớp; replace = chuyển buổi ngang hàng */
  onOpenSession: (classId: string, sessionNo: number, opts?: { replace?: boolean }) => void
  /** Không gian lớp (/me/classes/<id>/space) — một cấp dưới Trang Lớp, "←" về lớp */
  onOpenClassSpace: (classId: string, opts?: { replace?: boolean }) => void
  /** Thành viên lớp (/me/classes/<id>/members) — cùng cấp với Không gian lớp */
  onOpenClassMembers: (classId: string, opts?: { replace?: boolean }) => void
  /** /me/classes — Lớp của tôi */
  onOpenClasses: () => void
  /** Quản lý Band (tuyển thành viên · thành viên · Bộ máy) */
  onOpenBands: () => void
  onOpenBroadcast: () => void
  onOpenBandAdmin: (slug: string) => void
  /** Nhắn tin tới một người (Bạn bè / Trang cá nhân) */
  onOpenChatWith: (userId: string) => void
  onOpenConversation: (conversationId: string, opts?: { replace?: boolean }) => void
  onOpenNotices: () => void
  /** Quay lại màn trước trong /me (fallback khi mở thẳng bằng link) */
  onBack: (fallback: MeView) => void
  /** Lượt điều hướng — key của Home: bấm Trang chủ = Home mặc định mới (Dành cho bạn, đầu trang) */
  visit: number
}) {
  const [patch, setPatch] = useState<IdentityPatch>({})
  const [identityRev, setIdentityRev] = useState(0)   // tăng khi đổi ảnh đại diện / tên → feed tải lại danh tính mới
  const [editingProfile, setEditingProfile] = useState(false)
  const me = useMemo(() => ({ ...base, ...patch }), [base, patch])
  const onChanged = useCallback((p: IdentityPatch) => {
    setPatch(x => ({ ...x, ...p }))
    if (p.avatarUrl || p.name) setIdentityRev(r => r + 1)
  }, [])
  const editor = useProfileMediaEditor(me, onChanged)
  // Đăng xuất → useClassSession nhận SIGNED_OUT → /me về trạng thái khách (không chuyển trang)
  const onSignOut = useCallback(() => { void signOut() }, [])
  const section: SocialSection | null = view.kind === 'section' ? view.section
    : view.kind === 'chatConversation' || view.kind === 'chatWith' ? 'chat' : null
  const chatSelection: ChatSelection = view.kind === 'chatConversation' ? { kind: 'conversation', id: view.conversationId }
    : view.kind === 'chatWith' ? { kind: 'with', userId: view.userId } : { kind: 'none' }
  // Số hội thoại chưa đọc: MỘT nguồn cho badge menu (polling nhẹ, dừng khi tab ẩn)
  const chatUnread = useChatUnread()
  // Lời mời kết bạn đến mình: MỘT nguồn cho badge menu + khối Home + trang Bạn bè
  const requests = useFriendRequests()
  // Lớp của tôi: MỘT nguồn cho sidebar, trang Lớp của tôi (/me/classes) và tab hoạt động "Lớp" trên Home
  const classes = useSocialClasses(me.isTeacher)   // Thầy/admin: + MỌI lớp cho /me/classes (quyền server)
  const activeClassId = view.kind === 'class' || view.kind === 'session' || view.kind === 'classSpace' || view.kind === 'classMembers' ? view.classId : null

  return (
    <ClassSocialLayout me={me} section={section} onSection={onSection} onOpenMyProfile={() => onOpenProfile(me.userId)}
      badges={{ friends: requests.count, chat: chatUnread.count }}
      notices={{ count: chatUnread.unread.noticeTotal, active: view.kind === 'notices', onOpen: view.kind === 'notices' ? () => onBack(HOME) : onOpenNotices, onActivity: () => void chatUnread.refresh(), onOpenThread }}
      classNav={({ collapsed, onNavigate }) => (
        <ClassNav mine={classes.mine} loaded={classes.loaded} activeClassId={activeClassId} allClasses={classes.all != null}
          classesActive={view.kind === 'classes'} collapsed={collapsed}
          onOpenClass={id => { onOpenClass(id); onNavigate() }} onOpenClasses={() => { onOpenClasses(); onNavigate() }}
          after={<MyBandNavItem userId={me.userId} collapsed={collapsed} />} />
      )}
      canEditAvatar={editor.canEditAvatar} onEditMedia={editor.pick} onSignOut={onSignOut}>
      {view.kind === 'profile' && (
        <ProfilePage key={view.userId} me={me} userId={view.userId} identityRev={identityRev} canEditAvatar={editor.canEditAvatar}
          onEditMedia={editor.pick} onBack={() => onBack(HOME)} onOpenProfile={onOpenProfile} onOpenThread={onOpenThread}
          onEditProfile={me.studentId ? () => setEditingProfile(true) : undefined} onFriendsChanged={() => void requests.refresh()}
          onMessage={onOpenChatWith} />
      )}
      {view.kind === 'thread' && (
        // Mira cạnh màn chấm bài: chỉ Thầy/admin + chỉ khi build bật VITE_MIRA_GRADING_URL; tắt thì chỉ render children y như cũ.
        // MiraDock đứng NGOÀI ThreadPage (key theo bài) để iframe giữ nguyên khi chuyển bài.
        <MiraDock enabled={me.isTeacher} threadId={view.threadId}>
          <ThreadPage key={view.threadId} threadId={view.threadId} isTeacher={me.isTeacher} onBack={() => onBack(HOME)}
            onOpenQueue={onOpenQueue} onOpenProfile={onOpenProfile} onOpenClass={onOpenClass} onOpenSession={onOpenSession} />
        </MiraDock>
      )}
      {view.kind === 'queue' && (me.isTeacher
        ? <TeacherQueue onOpenThread={onOpenThread} onBack={() => onBack(HOME)} />
        : <div className="cs-col cs-home"><div className="cs-card lt-empty">Mục này dành cho giáo viên.</div></div>)}
      {view.kind === 'classes' && <ClassesPage classes={classes} onOpenClass={onOpenClass}
        onJoined={id => { classes.reload(); refreshLearningIdentity(me.userId); onOpenClass(id) }} />}
      {view.kind === 'class' && (
        <ClassPage key={view.classId} classId={view.classId} isTeacher={me.isTeacher} onOpenThread={onOpenThread}
          onOpenSpace={() => onOpenClassSpace(view.classId)} onOpenMembers={() => onOpenClassMembers(view.classId)}
          onOpenClasses={onOpenClasses} onOpenSession={no => onOpenSession(view.classId, no)} />
      )}
      {(view.kind === 'classSpace' || view.kind === 'classMembers') && (
        <ClassSpacePage key={'space:' + view.classId} classId={view.classId} tab={view.kind === 'classMembers' ? 'members' : 'space'}
          onOpenSpace={() => onOpenClassSpace(view.classId, { replace: true })} onOpenMembers={() => onOpenClassMembers(view.classId, { replace: true })} isTeacher={me.isTeacher} onOpenClasses={onOpenClasses} onOpenThread={onOpenThread} onOpenProfile={onOpenProfile}
          onBackToClass={() => onBack({ kind: 'class', classId: view.classId })} />
      )}
      {view.kind === 'session' && (
        <ClassSessionPage key={view.classId + ':' + view.sessionNo} classId={view.classId} sessionNo={view.sessionNo} isTeacher={me.isTeacher}
          onBackToClass={() => onBack({ kind: 'class', classId: view.classId })} onOpenSession={no => onOpenSession(view.classId, no, { replace: true })}
          onOpenThread={onOpenThread} />
      )}
      {view.kind === 'bands' && <BandsAdminPage onOpenBand={onOpenBandAdmin} />}
      {view.kind === 'broadcast' && <BroadcastPage isAdmin={me.isAdmin === true} />}
      {view.kind === 'bandAdmin' && <BandManagePage key={view.slug} slug={view.slug} onBack={() => onBack({ kind: 'bands' })} />}
      {section === 'home' && <MeHome key={visit} me={me} identityRev={identityRev} canEditAvatar={editor.canEditAvatar} onEditMedia={editor.pick}
        onOpenProfile={onOpenProfile} requests={requests} onSeeAllRequests={() => onSection('friends')}
        onOpenThread={onOpenThread} onOpenQueue={onOpenQueue} classes={classes} onOpenClass={onOpenClass}
        onJoinedClass={() => { classes.reload(); refreshLearningIdentity(me.userId) }} onOpenBands={onOpenBands} onOpenBroadcast={me.isAdmin ? onOpenBroadcast : undefined} onOpenMira={() => onOpenConversation(MIRA_CONVERSATION_ID)} />}
      {section === 'friends' && <Friends requests={requests} onOpenProfile={onOpenProfile} onMessage={onOpenChatWith} />}
      {section === 'chat' && <Chat meId={me.userId} selection={chatSelection} onOpenConversation={onOpenConversation}
        soundToggle={chatUnread.system != null} onOpenClass={onOpenClass} isAdmin={me.isAdmin} feedback={chatUnread.feedback} onOpenThread={onOpenThread}
        onBackToList={() => onBack({ kind: 'section', section: 'chat' })} onOpenProfile={onOpenProfile}
        onOpenFriends={() => onSection('friends')} onUnreadChanged={() => void chatUnread.refresh()} />}
      {view.kind === 'notices' && <Notices onUnreadChanged={() => void chatUnread.refresh()} onOpenThread={onOpenThread} onClose={() => onBack(HOME)} />}
      {section === 'tools' && <ToolsPage />}
      {section === 'stories' && <MeStories key={visit} userId={me.userId} />}
      {editor.element}
      {editingProfile && <ProfileEditDialog me={me} onClose={() => setEditingProfile(false)} onSaved={onChanged} />}
    </ClassSocialLayout>
  )
}
