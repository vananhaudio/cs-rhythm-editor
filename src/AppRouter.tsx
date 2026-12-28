import ToolRouteGate from './ToolRouteGate'
import { lazy, Suspense, useEffect, useState } from 'react'
import { supabase, IS_NATIVE_CAPACITOR } from './supabase'
import type { User } from '@supabase/supabase-js'
import { resolveMeRoute, isLearnPath } from './class-social/resolveMeRoute'
import { isClassMobilePath, nativeOpensClassMobile } from './class-mobile/config'
import NativeAppUpdate from './app-update/NativeAppUpdate'
import DeepLinkHost from './deeplink/DeepLinkHost'
import { blockedRedirect } from './authReturn'
import { bandSlugFromPublicPath } from './band/bandModel'
import { PlayerView } from './PlayerView'
import { TapWithSong } from './TapWithSong'
import { GpEditor } from './GpEditor'
import App from './App'
import GuitarBoard from './GuitarBoard'
import YouTubeSyncPage from './YouTubeSyncPage'   // ← THÊM
import type { RhythmSong } from './types'
import { createEmptySong } from './utils'
import StudentList from './StudentList'
import StudentProfile from './StudentProfile'
import StudentOnboarding from './StudentOnboarding'
import GuitarTuner from './GuitarTuner'
import QrRedirectPage from './QrRedirectPage'
import NoteGame from './NoteGame'
import { NATIVE_LESSONS } from './elearn/nativeLessons'
import ChordStrumPlayer from './elearn/ChordStrumPlayer'
import { HBD_CHUM2, HBD_TD1, STRUM_BALLAD, STRUM_JINGLE, STRUM_ODE, STRUM_SCARBOROUGH, STRUM_AMAZING } from './elearn/strumSongs'
import ImportPage from './ImportPage'
import TapTempoTool from './TapTempoTool'
import YtPlayerPage from './video/YtPlayerPage'
import Metronome from './Metronome'
import { shareToolResult } from './class-social/toolshare/toolShareApi'
import SongBuilderPage from './SongBuilderPage'
import BmsArtifactPage from './bms/BmsArtifactPage'
import { bmsShareApi } from './bms/bmsArtifact'
import TeacherAdminPage from './TeacherAdminPage'
import CourseEditorPage from './CourseEditorPage'
import LessonViewerPage from './LessonViewerPage'
import FlowLabPage from './FlowLabPage'
import FlowMigratePage from './FlowMigratePage'
import JoinGroupPage from './JoinGroupPage'
import DeleteAccountPage from './DeleteAccountPage'
import ClassLandingPage from './ClassLandingPage'
import StoryDetailPage from './story/StoryDetailPage'
import StoryLegacyLandingPage from './story/StoryLegacyLandingPage'
import StoryTellPage from './story/StoryTellPage'
import ReportsPage from './story/ReportsPage'
import StoryHomePage from './story/StoryHomePage'
import TopicPage from './story/TopicPage'
import ShowcaseIndexPage from './showcase/ShowcaseIndexPage'
import ShowcaseDetailPage from './showcase/ShowcaseDetailPage'
import UnsubscribePage from './UnsubscribePage'
import EditorPage from './EditorPage'
import GrooveExercise from './groove/GrooveExercise'
import StrumWorkshop from './StrumWorkshop'
import PianoJourney from './PianoJourney'
import MusicPlayer from './piano/MusicPlayer'
import AppV2Preview from './prototype/AppV2Preview'
import SubscriptionPage from './SubscriptionPage'
import Hanhtrinh2027Page from './Hanhtrinh2027Page'
import Solo01Page from './Solo01Page'
import Solo01LessonPage from './lesson/Solo01LessonPage'
import Ht2027LessonPage from './lesson/Ht2027LessonPage'
/** Đường dẫn của công cụ Nhịp Phách. Phần tử ĐẦU là URL chính thức. */
export const NHIPPHACH_PATHS: readonly string[] = ['/nhipphach', '/musicxml-beats']
const NhipPhachGate = lazy(() => import('./nhipphach/NhipPhachGate'))
// Class Social (cửa chính /me trên class.*) — chunk riêng, không nặng thêm bundle App học
const ClassSocialPage = lazy(() => import('./class-social/ClassSocialPage'))
const PasswordResetPage = lazy(() => import('./account/PasswordResetPage'))
// Class Mobile V1 — khung ứng dụng 5 tab (chunk riêng): /classapp trên web; app native (bản build mới) mở khung này khi bật cờ (class-mobile/config.ts)
const ClassMobilePage = lazy(() => import('./class-mobile/ClassMobilePage'))
// Band — trang tuyển thành viên công khai /band/<slug> (một component cho mọi Band, dữ liệu từ server)
const BandRecruitRoute = lazy(() => import('./band/BandRecruitRoute'))
const ThuVienPage = lazy(() => import('./thuvien/ThuVienPage'))
const ThuVienEditorGate = lazy(() => import('./thuvien/ThuVienEditorGate'))
const ThuVienChonPage = lazy(() => import('./thuvien/ThuVienChonPage'))
const HopamViewPage = lazy(() => import('./thuvien/HopamRoute'))
// Điệu đệm hát (/dieudemhat) — chunk riêng, dữ liệu từ src/content/dieudemhat
const DieuDemHatPage = lazy(() => import('./dieudemhat/DieuDemHatPage'))
// Rhythm Scroll — trang THỬ, chỉ có ở `npm run dev`. Bản build production: nhánh này bị loại hẳn,
// không sinh chunk, không có route.
const RhythmScrollProofPage = import.meta.env.DEV
  ? lazy(() => import('./rhythm-scroll-viewer/proof/AnchoredProofPage'))
  : null
const RhythmScrollV1ProofPage = import.meta.env.DEV
  ? lazy(() => import('./rhythm-scroll-viewer/proof/RhythmScrollProofPage'))
  : null
type AppUser = {
  id: string
  role: string
  status: string
  name: string
  email: string
}

function TapLandingPage({ onGuest }: { onGuest: () => void }) {
  const handleLogin = async () => {
    const email = prompt('Email:')
    const password = prompt('Mật khẩu:')
    if (email && password) await supabase.auth.signInWithPassword({ email, password })
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: '#F5F2EA',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 24,
      padding: 24,
      textAlign: 'center',
      fontFamily: 'Inter, sans-serif',
    }}>
      <div style={{ fontSize: 56 }}>🥁</div>
      <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0, color: '#1F2A1F' }}>
        Luyện nhịp cùng Thầy Văn Anh
      </h1>
      <p style={{ color: '#8A8070', maxWidth: 420, lineHeight: 1.7, margin: 0, fontSize: 16 }}>
        Nếu bạn là{' '}
        <strong style={{ color: '#3F7D3A' }}>học sinh của Thầy Văn Anh</strong>,
        hãy đăng nhập để lưu điểm và theo dõi tiến độ học tập.
      </p>
      <button onClick={handleLogin} style={{
        background: '#3F7D3A', border: 'none', borderRadius: 12,
        color: 'white', cursor: 'pointer', padding: '13px 36px',
        fontSize: 16, fontWeight: 700,
      }}>
        Đăng nhập
      </button>
      <div style={{ color: '#B0A898', fontSize: 14 }}>hoặc</div>
      <button onClick={onGuest} style={{
        background: 'none', border: '1px solid #D8C8A8',
        borderRadius: 12, color: '#8A8070', cursor: 'pointer',
        padding: '11px 28px', fontSize: 14, lineHeight: 1.5,
      }}>
        Xem thử 3 bài<br />
        <span style={{ fontSize: 12, color: '#B0A898' }}>(không cần đăng nhập)</span>
      </button>
    </div>
  )
}

/** Trang bị chặn → /start. Khách: kèm điểm đến để đăng nhập xong quay lại; đã đăng nhập thiếu quyền: /start trần (tránh vòng lặp). */
function bounceToStart(signedIn: boolean) {
  const here = window.location.pathname + window.location.search + window.location.hash
  window.location.replace(blockedRedirect(signedIn, here))
}

export default function AppRouter() {
  // App Update Manager: nằm NGOÀI mọi cổng/route để hiện được cả khi chưa đăng nhập; chỉ chạy trong app native
  return <><ToolRouteGate><AppRouterContent /></ToolRouteGate>{IS_NATIVE_CAPACITOR && <DeepLinkHost />}{IS_NATIVE_CAPACITOR && <NativeAppUpdate />}</>
}

function AppRouterContent() {
  const [user, setUser] = useState<User | null>(null)
  const [appUser, setAppUser] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [guestMode, setGuestMode] = useState(false)
  const [showEditor, setShowEditor] = useState(() => {
    const f = localStorage.getItem('csre-open-editor')
    if (f) { localStorage.removeItem('csre-open-editor'); return true }
    return false
  })
  const [playerSong, setPlayerSong] = useState<RhythmSong>(createEmptySong())

  const path = window.location.pathname

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user) loadAppUser(session.user.id)
      else setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (session?.user) loadAppUser(session.user.id)
      else { setAppUser(null); setLoading(false) }
    })

    return () => subscription.unsubscribe()
  }, [])

  const loadAppUser = async (userId: string) => {
    try {
      const { data, error } = await supabase.from('app_users').select('*').eq('id', userId).single()
      if (!error && data) setAppUser(data)
      // Nếu query lỗi (network, RLS...) → KHÔNG set appUser = null
      // Giữ nguyên trạng thái cũ, tránh bị redirect sai sang /tap
    } catch (_) {
      // Silently ignore — user vẫn logged in, chỉ không load được role
    } finally {
      setLoading(false)
    }
  }

  const isTeacher = appUser?.role === 'teacher' || appUser?.role === 'admin'

  // Tự đặt lại mật khẩu (khách chưa đăng nhập cũng vào được).
  if (path === '/dat-mat-khau') return <Suspense fallback={null}><PasswordResetPage /></Suspense>

  // MBO 03: Thư viện ở chế độ LỰA CHỌN, cho mọi tài khoản đang hoạt động (dữ liệu nào hiện ra do máy chủ quyết).
  // Được nhúng trong khung nên KHÔNG chuyển trang khi chưa đăng nhập.
  if (path === '/thuvien/chon' || path === '/thuvien/chon/') {
    if (loading) return null
    if (!user || appUser?.status !== 'active') return <div style={{ padding: 32 }} data-testid="library-pick-denied">Cần đăng nhập để mở Thư viện.</div>
    return <Suspense fallback={<div style={{ padding: 32 }}>Đang mở thư viện…</div>}><ThuVienChonPage /></Suspense>
  }

  if (path === '/thuvien' || path === '/thuvien/') {
    if (loading) return null
    if (!user || appUser?.status !== 'active') {
      bounceToStart(!!user)
      return null
    }
    // Admin: toàn bộ /thuvien. Tài khoản khác: chỉ khi đang giữ vai Biên tập âm nhạc (cổng kiểm tra; mục MusicXML thôi).
    if (appUser.role !== 'admin') return <Suspense fallback={<div style={{ padding: 32 }}>Đang mở thư viện…</div>}><ThuVienEditorGate userId={user.id} /></Suspense>
    return <Suspense fallback={<div style={{ padding: 32 }}>Đang mở thư viện…</div>}><ThuVienPage /></Suspense>
  }

  // ── /hopam/<versionId> — Play Scroll chỉ-xem cho học viên đăng nhập (đích của thẻ chia sẻ hợp âm). Quyền đọc do RPC quyết. ──
  if (path === '/hopam' || path.startsWith('/hopam/')) {
    if (loading) return null
    if (!user || appUser?.status !== 'active') {
      bounceToStart(!!user)
      return null
    }
    const versionId = /^\/hopam\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i.exec(path)?.[1]?.toLowerCase()
    if (!versionId) return <div style={{ padding: 32 }}>Nội dung này không còn khả dụng. <a href="/me">Về Trang chủ</a></div>
    return <Suspense fallback={<div style={{ padding: 32 }}>Đang mở Play Scroll…</div>}><HopamViewPage versionId={versionId} /></Suspense>
  }

  // ── Công cụ Nhịp Phách ──
  // KHÔNG còn teacher-only cứng. Ai vào được là do Admin cấu hình quyền
  // `nhipphach.access` (bảng tool_capabilities) — xem NhipPhachGate.
  // URL chính thức: class.vananhaudio.com/nhipphach.
  // /musicxml-beats là đường cũ, giữ chạy trong giai đoạn chuyển đổi.
  if (NHIPPHACH_PATHS.includes(path.replace(/\/$/, '') || '/')) {
    if (loading) return null
    return <Suspense fallback={<div style={{ padding: 32 }}>Đang mở công cụ bản nhạc…</div>}><NhipPhachGate /></Suspense>
  }

  // ── Route /app-v2-preview — Prototype UI/UX App Class 2.0 (mock local, không production) ──
  if (path === '/app-v2-preview' || path.startsWith('/app-v2-preview')) {
    return <AppV2Preview />
  }

  // ── Route /subscribe — production subscription paywall for iOS review ──
  if (path === '/subscribe' || path.startsWith('/subscribe')) {
    return <SubscriptionPage />
  }

  // ── Route /hanhtrinh2027 — 40 Buổi Thực hành Hành trình 2027 (công khai) ──
  // Landing chính thức + lịch dự kiến đọc từ class_schedule/class_sessions/class_off_days.
  // /hanhtrinh2027/buoi-NN — giáo trình từng buổi (PHẢI đứng trước nhánh landing).
  {
    const mHt = path.match(/^\/hanhtrinh2027\/buoi-(\d{1,2})\/?$/)
    if (mHt) return <Ht2027LessonPage sessionNo={parseInt(mHt[1], 10)} />
  }
  if (path === '/hanhtrinh2027' || path.startsWith('/hanhtrinh2027')) {
    return <Hanhtrinh2027Page />
  }

  // ── Route /dev/rhythm-scroll — trang thử Rhythm Scroll (chỉ DEV, không đăng nhập, không dữ liệu thật) ──
  //    /dev/rhythm-scroll      → neo vạch nhịp thật (prototype V2)
  //    /dev/rhythm-scroll-v1   → bản V1 "đoạn = N ô" với số ô giả định
  if (RhythmScrollProofPage && path === '/dev/rhythm-scroll') {
    return <Suspense fallback={null}><RhythmScrollProofPage /></Suspense>
  }
  if (RhythmScrollV1ProofPage && path === '/dev/rhythm-scroll-v1') {
    return <Suspense fallback={null}><RhythmScrollV1ProofPage /></Suspense>
  }

  // ── Route /dieudemhat[/<điệu>] — Điệu đệm hát (công khai, đang biên soạn) ──
  if (path === '/dieudemhat' || path.startsWith('/dieudemhat/')) {
    return <Suspense fallback={<div style={{ padding: 32 }}>Đang mở…</div>}><DieuDemHatPage path={path} /></Suspense>
  }

  // ── Route /solo01/buoi-NN — tài liệu học từng buổi (khuôn dùng chung 24 buổi) ──
  // PHẢI đứng trước nhánh startsWith('/solo01') bên dưới, nếu không sẽ bị landing nuốt mất.
  {
    const mBuoi = path.match(/^\/solo01\/buoi-(\d{1,2})\/?$/)
    if (mBuoi) return <Solo01LessonPage sessionNo={parseInt(mBuoi[1], 10)} />
  }

  // ── Route /solo01 — SOLO GUITAR CĂN BẢN (SOLO-01), landing công khai ──
  if (path === '/solo01' || path.startsWith('/solo01')) {
    return <Solo01Page />
  }

  // ── Domain class.vananhaudio.com ──
  //  /class*  → tuyển sinh ; /  → tuyển sinh (khách) hoặc cổng học (học sinh đã đăng nhập)
  //  /me      → Class Social (cửa chính mới) ; /me?tab=… → /learn?tab=… (deep link cũ)
  //  App học  → /learn (và /start như cũ). Native/timming: /me vẫn là App học như trước.
  //  các route app khác (bài/công cụ) → rơi xuống routing thường (chạy bình thường)
  // ── Route /band/<slug> — tuyển thành viên Band, CÔNG KHAI (khách xem + gửi đơn không cần đăng nhập) ──
  {
    const bandSlug = bandSlugFromPublicPath(path)
    if (bandSlug) return <Suspense fallback={null}><BandRecruitRoute slug={bandSlug} /></Suspense>
  }

  // ── Class Mobile V1: khung 5 tab. /classapp (mọi nền tảng) · native: "/" và "/me…" khi bật cờ. App học cũ vẫn ở /learn. ──
  if (isClassMobilePath(path) || nativeOpensClassMobile(path, IS_NATIVE_CAPACITOR)) {
    return <Suspense fallback={null}><ClassMobilePage /></Suspense>
  }

  const onClass = typeof window !== 'undefined' && window.location.hostname.startsWith('class.')
  if (onClass && (path === '/' || path === '/class' || path.startsWith('/class'))) {
    return <ClassLandingPage />   // class./ LUÔN là trang tuyển sinh; vào cổng học qua nút "Hành trình của tôi" → /me
  }
  {
    const me = resolveMeRoute({
      hostname: window.location.hostname, pathname: path,
      search: window.location.search, isNative: IS_NATIVE_CAPACITOR,
    })
    if (me?.kind === 'redirect') { window.location.replace(me.to); return null }
    if (me?.kind === 'social') {
      return <Suspense fallback={null}><ClassSocialPage initialSection={me.section} /></Suspense>
    }
  }

  // ── Route /editorial — Ban biên tập (chỉ teacher/admin) ──
  if (path === '/editorial' || path === '/editorial/') {
    if (loading) return null
    if (!user || !isTeacher) { bounceToStart(!!user); return null }
    return <EditorPage />
  }

  // ── Route /showcase* — Block-based CMS Pages ──
  if (path === '/showcase' || path === '/showcase/') return <ShowcaseIndexPage />
  if (path.startsWith('/showcase/')) return <ShowcaseDetailPage />

  // ── Route /story* — 1001 Câu chuyện cùng Guitar ──
  if (path === '/story/home') { window.location.replace('/story'); return null }  // redirect link cũ
  if (path === '/story' || path === '/story/') return <StoryHomePage />   // 📖 Tạp chí
  if (path === '/story/write' || path === '/story/write/') return <StoryLegacyLandingPage />  // landing giới thiệu
  if (path === '/story/tell' || path === '/story/tell/') return <StoryTellPage />  // ✍️ Phòng viết (có Mira)
  if (path === '/story/reports' || path === '/story/reports/') return <ReportsPage />  // ⚑ Ban biên tập xử lý báo cáo
  if (path.startsWith('/story/topic/')) return <TopicPage />   // Chủ đề
  if (path.startsWith('/story/series/')) return <TopicPage />  // Series (reuse same layout)
  if (path.startsWith('/story/')) {
    return <StoryDetailPage />   // 📄 Trang đọc
  }

  // ── Route /delete-account — xóa tài khoản ──
  if (path === '/delete-account' || path.startsWith('/delete-account')) {
    return <DeleteAccountPage />
  }

  // ── Route /join-group/<token> — học viên tự xác nhận nhóm (tự xử lý auth) ──
  if (path.startsWith('/join-group/')) {
    return <JoinGroupPage />
  }

  // ── Route /qr/<slug> — QR trong SÁCH GIẤY → tra bảng qr_links → chuyển hướng ──
  if (path === '/qr' || path.startsWith('/qr/')) {
    return <QrRedirectPage />
  }

  // ── Route /class — trang tuyển sinh công khai (class.vananhaudio.com) ──
  if (path === '/class' || path.startsWith('/class')) {
    return <ClassLandingPage />
  }

  // ── Route /guitarboard ──
  if (path === '/guitarboard' || path.startsWith('/guitarboard')) {
    return <GuitarBoard />
  }

  // ── Route /chord-trainer (THỬ NGHIỆM bài học C↔G7 hoàn chỉnh) ──
  if (path === '/chord-trainer' || path.startsWith('/chord-trainer')) {
    const C = NATIVE_LESSONS['chord-cg7'].Component
    return <C onClose={() => { window.location.href = '/start' }} />
  }
  // ── Route /chord-ame (THỬ NGHIỆM bài Am & E) ──
  if (path === '/chord-ame' || path.startsWith('/chord-ame')) {
    const C = NATIVE_LESSONS['chord-am-e'].Component
    return <C onClose={() => { window.location.href = '/start' }} />
  }
  // ── Route /chord-basic1 (THỬ NGHIỆM Chuyển hợp âm cơ bản 1) ──
  if (path === '/chord-basic1' || path.startsWith('/chord-basic1')) {
    const C = NATIVE_LESSONS['chord-basic-1'].Component
    return <C onClose={() => { window.location.href = '/start' }} />
  }
  // ── Route /welcome-td2 (THỬ NGHIỆM slide chào mừng Trình độ 2) ──
  if (path === '/welcome-td2' || path.startsWith('/welcome-td2')) {
    const C = NATIVE_LESSONS['welcome-td2'].Component
    return <C onClose={() => { window.location.href = '/start' }} />
  }
  // ── Route /strum-test (THỬ NGHIỆM màn quạt hợp âm — audio + mốc giả) ──
  if (path === '/strum-test' || path.startsWith('/strum-test')) {
    const STORE = 'https://wojmdilyflffvdtpovmq.supabase.co/storage/v1/object/public/lessons/'
    const sample = {
      title: 'Test · quạt hợp âm', audioUrl: STORE + 'Chum%202%20not%20moc%20don.wav',
      bpm: 80, timeSignature: 4, gridOffset: 0, eighths: true,
      bars: [{ pickup: true }, { chord: 'C' }, { chord: 'G7' }, { chord: 'Am' }, { chord: 'Fmaj7' }, { chord: 'C' }, { chord: 'G7' }, { chord: 'C' }],
    }
    return <ChordStrumPlayer song={sample} onClose={() => { window.location.href = '/start' }} />
  }
  // ── Route /hbd (Happy Birthday — quạt chùm 2, gảy theo) ──
  if (path === '/jinglebell' || path.startsWith('/jinglebell')) {
    return <ChordStrumPlayer song={STRUM_JINGLE} onClose={() => { window.location.href = '/start' }} />
  }
  if (path === '/strum-backing' || path.startsWith('/strum-backing')) {
    return <ChordStrumPlayer song={STRUM_BALLAD} onClose={() => { window.location.href = '/start' }} />
  }
  if (path === '/hbd-td1' || path.startsWith('/hbd-td1')) {
    return <ChordStrumPlayer song={HBD_TD1} onClose={() => { window.location.href = '/start' }} />
  }
  if (path === '/hbd' || path.startsWith('/hbd')) {
    return <ChordStrumPlayer song={HBD_CHUM2} onClose={() => { window.location.href = '/start' }} />
  }
  if (path === '/ode' || path.startsWith('/ode')) {
    return <ChordStrumPlayer song={STRUM_ODE} onClose={() => { window.location.href = '/start' }} />
  }
  if (path === '/scarborough' || path.startsWith('/scarborough')) {
    return <ChordStrumPlayer song={STRUM_SCARBOROUGH} onClose={() => { window.location.href = '/start' }} />
  }
  if (path === '/amazing' || path.startsWith('/amazing')) {
    return <ChordStrumPlayer song={STRUM_AMAZING} onClose={() => { window.location.href = '/start' }} />
  }
  // ── Route /chum2 (THỬ NGHIỆM slide Chùm 2 Nốt Móc Đơn) ──
  if (path === '/chum2-strum' || path.startsWith('/chum2-strum')) {
    const C = NATIVE_LESSONS['chord-strum-chum2'].Component
    return <C onClose={() => { window.location.href = '/start' }} />
  }
  if (path === '/chum2' || path.startsWith('/chum2')) {
    const C = NATIVE_LESSONS['chum-2-moc-don'].Component
    return <C onClose={() => { window.location.href = '/start' }} />
  }

  // ── Route /groove (xem thử module Groove Lab: tab Học + Tập) ──
  if (path === '/groove' || path.startsWith('/groove')) {
    return <GrooveExercise onClose={() => { window.location.href = '/start' }} />
  }

  // ── Route /piano-journey — Piano Journey 🎹 ──
  if (path === '/piano-journey' || path.startsWith('/piano-journey')) {
    const embedded = new URLSearchParams(window.location.search).get('embedded') === '1'
    return <PianoJourney onClose={embedded ? undefined : () => { window.location.href = '/start' }} />
  }

  // ── Route /piano-player — Music Player (luyện đàn) ──
  if (path === '/piano-player' || path.startsWith('/piano-player')) {
    const embedded = new URLSearchParams(window.location.search).get('embedded') === '1'
    return <MusicPlayer onClose={embedded ? undefined : () => { window.location.href = '/start' }} />
  }

  // ── Route /gp-editor ──
  if (path === '/gp-editor') {
    return <GpEditor onClose={() => { window.location.href = '/tap' }} />
  }

  // ── Route /strum-builder — Công cụ tạo Strum Score (chỉ teacher) ──
  if (path === '/strum-builder' || path.startsWith('/strum-builder')) {
    if (loading) return null
    if (!import.meta.env.DEV && (!user || !isTeacher)) { bounceToStart(!!user); return null }   // dev: xem thử không cần đăng nhập
    return <StrumWorkshop onExit={() => { window.location.href = '/start' }} />
  }

  // ── Route /youtube-sync — chỉ teacher ──          ← THÊM BLOCK NÀY
  if (path === '/youtube-sync' || path.startsWith('/youtube-sync')) {
    if (loading) return null
    if (!user || !isTeacher) {
      window.location.href = '/tap'
      return null
    }
    return <YouTubeSyncPage />
  }

// ── Route /course ── Lesson viewer (students)
if (path === '/course' && !path.startsWith('/course-editor')) {
  return <LessonViewerPage />
}
if (path === '/chords' || path.startsWith('/chords')) {
  const params = window.location.search
  return (
    // Trang hợp âm là web nhúng (không tự chừa tai thỏ): chừa vùng thanh trạng thái bằng đúng nền tối của nó
    <div style={{ width: '100%', height: '100dvh', overflow: 'hidden', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', background: '#030B15' }}>
      <iframe
        src={'https://chords-vananhaudio.netlify.app' + params}
        style={{ width: '100%', height: '100%', border: 'none' }}
        allow='microphone'
        title='Luyen hop am'
      />
    </div>
  )
}
// ── Route /course-editor ──
if (path === '/course-editor' || path.startsWith('/course-editor')) {
  if (loading) return null
  if (!user || !isTeacher) { window.location.href = '/tap'; return null }
  return <CourseEditorPage />
}

// ── Route /unsubscribe — Huỷ nhận Daily Mail (công khai) ──
if (path === '/unsubscribe' || path.startsWith('/unsubscribe')) {
  return <UnsubscribePage />
}

// ── Route /admin, /admin/<mục> — Teacher admin panel (kể cả showcase / daily-mail / chat-mail: cùng một khung) ──
if (path === '/admin' || path.startsWith('/admin')) {
  if (loading) return null
  if (!user || !isTeacher) { bounceToStart(!!user); return null }
  return <TeacherAdminPage />
}

// ── Route /flow-lab — Xem thử engine Flow mới (mọi người đã đăng nhập; chỉ dữ liệu mẫu) ──
if (path === '/flow-lab' || path.startsWith('/flow-lab')) {
  if (loading) return null
  if (!user && !import.meta.env.DEV) { bounceToStart(false); return null }   // dev: cho xem thử không cần đăng nhập (chỉ dữ liệu mẫu)
  return <FlowLabPage />
}

// ── Route /flow-migrate — Migrate 11 bài Nhập Môn → Flow (teacher) ──
if (path === '/flow-migrate' || path.startsWith('/flow-migrate')) {
  if (loading) return null
  if (!user || !isTeacher) { bounceToStart(!!user); return null }
  return <FlowMigratePage />
}

// ── Route /start, /learn — Student onboarding → App học (MobileStudentPortal) ──
// /learn là địa chỉ của App học khi /me đã là Class Social (class.*). /me ở đây chỉ còn
// chạy khi Social không bật (native, timming., localhost…) — giữ nguyên hành vi cũ.
if (path === '/start' || path.startsWith('/start') || isLearnPath(path) || path === '/me' || path.startsWith('/me/')) {
  return <StudentOnboarding />
}

// ── Route /student ──
if (path.startsWith('/student') && !path.startsWith('/students')) {
  if (loading) return null
  if (!user || !isTeacher) { window.location.href = '/tap'; return null }
  const id = new URLSearchParams(window.location.search).get('id')
  if (!id) { window.location.href = '/students'; return null }
  return <StudentProfile studentId={id} onBack={() => { window.location.href = '/students' }} />
}

// ── Route /students ──
if (path === '/students') {
  if (loading) return null
  if (!user || !isTeacher) { bounceToStart(!!user); return null }
  return <StudentList onSelect={id => { window.location.href = `/student?id=${id}` }} />
}
  // ── Route /player — chỉ teacher ──
  if (path === '/player' || path.startsWith('/player')) {
    if (loading) return null
    if (!user || !isTeacher) { window.location.href = '/tap'; return null }
    // fall through → render PlayerView
  }

  // embedded=1 → tool mở trong iframe overlay của MobileStudentPortal → ẩn nút ✕ bên trong tool
  const embedded = new URLSearchParams(window.location.search).get('embedded') === '1'

  // ── Route /ytplayer?v=<id> — trang player YouTube hosted (origin https hợp lệ).
  // WKWebView (capacitor://) bị YouTube chặn embed trực tiếp (Error 153, thiếu referer https)
  // → app native nhúng trang này qua iframe. Public, không cần đăng nhập.
  if (path === '/ytplayer') {
    return <YtPlayerPage />
  }

  // ── Route /tempo — Tap Tempo Tool ──
  if (path === '/tempo' || path.startsWith('/tempo')) {
    return <TapTempoTool onClose={embedded ? undefined : () => { window.history.back() }} />
  }

  // ── Route /metronome — Máy đập nhịp ──
  if (path === '/metronome' || path.startsWith('/metronome')) {
    // Đã đăng nhập → sau phiên luyện tập có "Chia sẻ thành tích" (Tool Share V1 — server kiểm payload)
    return <Metronome onClose={embedded ? undefined : () => { window.history.back() }}
      onShareSession={user && !embedded ? r => shareToolResult('metronome', { kind: 'practice_session', bpm: r.bpm, seconds: r.seconds }, r.key) : undefined} />
  }

  // ── Route /song-builder — Song Builder V1 ──
  if (path === '/song-builder' || path.startsWith('/song-builder')) {
    const standalone = new URLSearchParams(window.location.search).get('standalone') === '1'
    // Bài BMS đã chia sẻ (Feed "Luyện bài này") → chế độ CHỈ LUYỆN, không mở trình dựng
    const artifactId = new URLSearchParams(window.location.search).get('artifact')
    if (artifactId !== null) return <BmsArtifactPage artifactId={artifactId} />
    return <SongBuilderPage onClose={standalone || embedded ? undefined : () => { window.location.href = '/start' }}
      bmsShare={user && !embedded && !standalone ? bmsShareApi : undefined} />
  }

  // ── Route /tuner ──
  if (path === "/tuner" || path.startsWith("/tuner")) {
    return (
      <div style={{ minHeight: embedded ? 0 : "100dvh", height: embedded ? "100%" : undefined, backgroundColor: "#F0F2F5", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: embedded ? "12px 12px calc(24px + env(safe-area-inset-bottom))" : "calc(env(safe-area-inset-top, 0px) + 16px) 16px 40px", boxSizing: "border-box", overflowY: "auto" }}>
        <GuitarTuner embedded={embedded} />
      </div>
    )
  }

  // ── Route /notesheet — game nhận diện nốt (native, thay app Bolt) ──
  if (path === '/notesheet' || path.startsWith('/notesheet')) {
    return <NoteGame />
  }

    // ── Route /tap ──
  if (path === '/tap' || path.startsWith('/tap')) {
    if (loading) return null

    if (!user && !guestMode) {
      return <TapLandingPage onGuest={() => setGuestMode(true)} />
    }

    const handleClose = () => {
      if (!user && guestMode) {
        setGuestMode(false)
      } else {
        window.location.href = '/'
      }
    }

    return (
      <TapWithSong
        onClose={embedded ? undefined : handleClose}
        userRole={user ? (appUser?.role ?? 'student') : 'guest'}
      />
    )
  }

  // ── Route /import — chỉ teacher ──
  if (path === '/import') {
    if (!loading && (!user || !isTeacher)) { window.location.href = '/tap'; return null }
    return <ImportPage onClose={() => window.location.href = '/editor'} />
  }

  // ── Route /editor — chỉ teacher ──
  if (path === '/editor' || path.startsWith('/editor')) {
    if (loading) return null
    if (!user || !isTeacher) {
      window.location.href = '/tap'
      return null
    }
    return <App />
  }

  // ── Route / — Trang chủ: mở thẳng cổng học viên (app vào đây) ──
  if (path === '/') {
    // Teacher vào trang chủ → đưa thẳng về player (tránh mở sai màn hình)
    if (!loading && user && isTeacher) {
      window.location.href = '/player'
      return null
    }
    if (loading) return null   // chờ xác thực xong mới render
    return <StudentOnboarding />
  }

  // ── Route /player — Player (chỉ teacher) ──
  const extraActions = (
    <div style={{ display: 'flex', gap: 12, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
      {!loading && !user && (
        <button onClick={async () => {
          const email = prompt('Email:')
          const password = prompt('Mật khẩu:')
          if (email && password) await supabase.auth.signInWithPassword({ email, password })
        }} style={{ border: '1px solid #374151', borderRadius: 8, color: '#9CA3AF', cursor: 'pointer', padding: '8px 16px', fontSize: 14, background: 'none' }}>
          Đăng nhập
        </button>
      )}
      {user && isTeacher && (
        <>
          <button onClick={() => { window.location.href = '/editor' }}
            style={{ border: '1px solid #374151', borderRadius: 8, color: '#9CA3AF', cursor: 'pointer', padding: '8px 16px', fontSize: 14, background: 'none' }}>
            ✏️ Editor
          </button>
          <button onClick={() => { window.location.href = '/youtube-sync' }}
            style={{ border: '1px solid #374151', borderRadius: 8, color: '#C99700', cursor: 'pointer', padding: '8px 16px', fontSize: 14, background: 'none' }}>
            🎵 YouTube Sync
          </button>
        </>
      )}
      <button onClick={() => { window.location.href = '/tap' }}
        style={{ border: '1px solid #374151', borderRadius: 8, color: '#10B981', cursor: 'pointer', padding: '8px 16px', fontSize: 14, background: 'none' }}>
        🥁 Tap nhịp
      </button>
      {user && (
        <button onClick={() => supabase.auth.signOut()}
          style={{ background: 'none', border: 'none', color: '#6B7280', cursor: 'pointer', fontSize: 14 }}>
          Đăng xuất ({appUser?.name ?? user.email})
        </button>
      )}
    </div>
  )

  return <PlayerView
    song={playerSong}
    onClose={() => setPlayerSong(createEmptySong())}
    onImportSong={s => setPlayerSong(s)}
    extraActions={extraActions}
  />
}
