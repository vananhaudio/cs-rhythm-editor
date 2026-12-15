// TRANG BUỔI — "phòng học" (/me/classes/<id>/sessions/<n>): CHỈ học. Không bản đồ 24 buổi, không feed lớp, không social.
// Nội dung = CHÍNH LessonDocument (khuôn SOLO01), chỉ tải giáo án của ĐÚNG buổi này. URL riêng → reload / deep link được.
// Quyền: buổi khoá (người học, chế độ checkpoint) → không tải nội dung; không có quyền giáo trình → không lộ gì
// (giáo án vẫn do RLS class_lesson_content chặn ở server, URL không vượt quyền).
// NHỊP HỌC: một buổi có N nhịp HỌC → THỰC HÀNH → TRẢ BÀI. Nhịp KHÔNG phải model riêng: nó hình thành bởi VỊ TRÍ khối
// checkpoint mà Owner đặt trong LessonSection[] (xem docs/GIAO-TRINH-CHUAN.md). Trang này chỉ render đúng thứ tự đó.
import ShareButton from '../../share/ShareButton'
import ChunkErrorBoundary from '../../lib/ChunkErrorBoundary'
import { clearDraft, importWithRetry, peekDraft, stashDraft } from '../../lib/chunkRecovery'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ScoreShareSlot, type ScoreShareContext } from '../../lesson/scoreShareSlot'
import { barRangeText, isBarsOpen, isRegionOpen, isTextOpen, openShareNote, type BarRange, type ScoreKey, type ShareNoteOpen, type ShareNoteTextOpen } from '../../share/shareNoteApi'
import { verifyAnchor, type TextAnchor } from '../../share/textAnchor'
import type { RegionPart } from '../../share/regionAnchor'
import { shareNoteIdFromSearch } from '../../share/shareNoteLink'
import { chatWithPath } from '../resolveMeRoute'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import '../../learning-thread/styles'
import LessonDocument, { QuizOptionsStatic } from '../../lesson/LessonDocument'
import { CheckpointSlot } from '../../lesson/checkpointSlot'
import type { CheckpointSection, LessonDoc } from '../../lesson/lessonTypes'
import { ExamSummary } from './examScore'
import { examOf, quizOf, submitModes, withTeacherPreview } from '../../lesson/checkpoint'
import { fetchSessionContent } from '../../classLearning/api'
import { clearContentCache, getContentCache } from '../../classLearning/contentCache'
import { pad2, sessionPhase, type SessionState } from '../../classLearning/progress'
import StudentComposer from '../../learning-thread/StudentComposer'
import { answerCheckpoint, setSessionHold, submitCheckpoint } from '../../classLearning/progressApi'
import { submitWithMedia } from '../../learning-thread/mediaApi'
import { CheckpointStatusView, LockedNote, SessionStatusLine } from './LearnParts'
import QuizCheckpoint from './QuizCheckpoint'
import ExamQuestion from './ExamQuestion'
import ExamResults from './ExamResults'
import { answerExam, fetchExamState, type ExamState } from '../../classLearning/examApi'
import TeacherLockBar from './TeacherLockBar'
import { takeCheckpointFocus, useClassLearning, type LearnReady } from './useClassLearning'

const ShareNoteComposer = lazy(() => importWithRetry(() => import('../../share/ShareNoteComposer')))
/** Vùng đã khoanh giữ qua lần tải lại (tab mở trước deploy → chunk khung hỏi không còn): khôi phục đúng vùng, không bắt khoanh lại. */
type AskDraft = { ask: { score: ScoreKey; bars: BarRange } | null; askText: { anchor: TextAnchor; quote: string } | null; askRegion: { parts: RegionPart[]; summary: string } | null }
const askDraftKey = (sessionId: string) => `ask:${sessionId}`
type NoteLoad = { status: 'loading' } | { status: 'error' } | ShareNoteOpen

/** Mở từ liên kết chia sẻ (?note=<id>): câu hỏi + trạng thái; vùng tô do LessonScore (ô nhịp) hoặc <mark> (văn bản) vẽ khi đã xác nhận và đúng buổi.
 *  `textOk`: kết quả client kiểm băm vùng văn bản trên giáo trình đã tải (null = chưa kiểm; false = KHÔNG tô, báo không khớp). */
function ShareNotePanel({ load, here, textOk }: { load: NoteLoad; here: boolean; textOk: boolean | null }) {
  if (load.status === 'loading') return <p className="cs-loading" role="status">Đang mở nội dung được chia sẻ…</p>
  if (load.status === 'error') return <div className="cs-card cs-feed-error" role="alert"><p>Chưa mở được nội dung chia sẻ. Kiểm tra mạng rồi tải lại trang.</p></div>
  if (load.status === 'unavailable') return <div className="cs-card cs-share-note-panel" role="note"><p className="cs-share-note-status">Nội dung này không còn khả dụng.</p></div>
  const isText = load.kind === 'text'
  const isRegion = load.kind === 'region'
  const where = load.status === 'ok' && isBarsOpen(load) ? barRangeText(load.bars) : null
  let status: string
  if (load.status === 'ok' || load.status === 'moved') {
    if (!here) status = `Câu hỏi này thuộc Buổi ${load.sessionNo}.`
    else if (isRegion) status = load.status === 'moved' ? 'Giáo trình đã được sắp xếp lại; vùng được khoanh vẫn còn nguyên và đang tô màu cam bên dưới.' : 'Vùng được khoanh đang tô màu cam trong giáo trình bên dưới.'
    else if (isText) {
      status = textOk === false ? 'Không xác nhận được đoạn văn bản này trong giáo trình hiện tại nên không tô. Bạn vẫn có thể đọc cả buổi.'
        : textOk === null ? 'Đang xác nhận đoạn văn bản được hỏi…'
        : load.status === 'moved' ? 'Giáo trình đã được sắp xếp lại; đoạn được hỏi vẫn còn và đang tô màu cam bên dưới.' : 'Đoạn được hỏi đang tô màu cam trong giáo trình bên dưới.'
    } else status = 'Đoạn được khoanh đang tô màu cam trên bản nhạc bên dưới.'
  } else if (load.status === 'stale') {
    status = isRegion ? 'Giáo trình đã được cập nhật sau khi vùng này được khoanh, nên không xác định chắc chắn vùng cũ và không tô. Bạn vẫn có thể đọc cả buổi.' : isText ? 'Giáo trình đã được cập nhật sau khi câu hỏi được gửi, nên không xác định chắc chắn đoạn cũ và không tô.' : 'Bản nhạc đã được cập nhật sau khi câu hỏi được gửi, nên vùng khoanh cũ không còn khớp và không được tô.'
  } else status = isText || isRegion ? 'Bạn chưa có quyền xem giáo trình của buổi này.' : 'Bạn chưa có quyền xem bản nhạc của buổi này.'
  const canJump = (load.status === 'ok' || load.status === 'moved') && here && (isText ? textOk === true : true)
  return (
    <section className="cs-card cs-share-note-panel" aria-label={isRegion ? 'Câu hỏi về vùng khoanh' : isText ? 'Câu hỏi về đoạn văn bản' : 'Câu hỏi về đoạn nhạc'}>
      <div className="cs-learn-kicker">{load.isAuthor ? 'Câu hỏi của bạn' : isRegion ? 'Câu hỏi về vùng khoanh' : isText ? 'Câu hỏi về đoạn văn bản' : 'Câu hỏi về đoạn nhạc'}{where ? ` · ${where}` : ''}</div>
      <p className="cs-share-note-text">{load.note}</p>
      <p className="cs-share-note-status" role="status">{status}</p>
      <div className="cs-share-note-actions">
        {canJump && (
          <button type="button" className="cs-btn cs-btn-ghost cs-btn-sm"
            onClick={() => document.querySelector(isRegion ? '.lsn-rg-outline' : isText ? 'mark.lsn-text-hl' : '.lsn-share-hl.is-focus')?.scrollIntoView({ block: 'center', behavior: 'smooth' })}>{isRegion ? 'Xem vùng được khoanh' : isText ? 'Xem đoạn được hỏi' : 'Xem đoạn nhạc'}</button>
        )}
        {!load.isAuthor && <a className="cs-btn cs-btn-primary cs-btn-sm" href={chatWithPath(load.authorId)}>Trả lời trong Trò chuyện</a>}
      </div>
    </section>
  )
}

type Ready = LearnReady

export default function ClassSessionPage({ classId, sessionNo, isTeacher = false, noteId: noteIdProp, onBackToClass, onOpenSession, onOpenThread }: {
  classId: string
  sessionNo: number
  isTeacher?: boolean
  /** Khung Mobile: id ghi chú chia sẻ truyền qua view (khung không đổi URL). Web: đọc ?note= như cũ. */
  noteId?: string
  /** "← Về lớp": quay lại Trang Lớp (lịch sử trong /me nếu có, ngược lại mở Trang Lớp) */
  onBackToClass: () => void
  onOpenSession: (sessionNo: number) => void
  onOpenThread: (id: string) => void
}) {
  const { detail, learn, loading, reload } = useClassLearning(classId, isTeacher)
  // Mở từ liên kết chia sẻ: ?note=<id> — server quyết thấy / mở / stale; không có tham số thì không gọi gì
  const noteId = useMemo(() => noteIdProp ?? (typeof window === 'undefined' ? null : shareNoteIdFromSearch(window.location.search)), [sessionNo, noteIdProp])   // eslint-disable-line react-hooks/exhaustive-deps
  const [noteRes, setNoteRes] = useState<{ id: string; load: NoteLoad } | null>(null)
  useEffect(() => {
    if (!noteId) return
    let alive = true
    openShareNote(noteId).then(r => { if (alive) setNoteRes({ id: noteId, load: r }) }, () => { if (alive) setNoteRes({ id: noteId, load: { status: 'error' } }) })
    return () => { alive = false }
  }, [noteId])
  const note: NoteLoad | null = !noteId ? null : noteRes?.id === noteId ? noteRes.load : { status: 'loading' }
  const noteHere = !!note && note.status !== 'loading' && note.status !== 'error' && note.status !== 'unavailable'
    && note.classId.toLowerCase() === classId.toLowerCase() && note.sessionNo === sessionNo
  const focus = noteHere && isBarsOpen(note) ? { score: note.score, bars: note.bars } : null
  const regionFocus = noteHere && isRegionOpen(note) ? note.parts : null     // V3: server đã xác nhận mọi khối còn NGUYÊN VĂN
  const textNote = noteHere && isTextOpen(note) ? note : null           // vùng văn bản: SessionContent kiểm băm trên giáo trình đã tải rồi báo về đây
  const [textOk, setTextOk] = useState<{ id: string; ok: boolean } | null>(null)
  const textOkNow = textNote && textOk?.id === textNote.text.path.join('.') + ':' + noteId ? textOk.ok : null
  const s = learn?.sessions.find(x => x.no === sessionNo) ?? null
  const className = learn?.className ?? (detail.status === 'ready' ? detail.value.name : null)
  useEffect(() => {
    document.title = `Buổi ${pad2(sessionNo)}${s ? ` · ${s.title}` : ''}${className ? ` · ${className}` : ''} · Thầy Văn Anh Guitar`
  }, [sessionNo, s, className])

  const back = (
    <button type="button" className="cs-btn cs-btn-ghost cs-btn-sm cs-profile-back cs-session-back" onClick={onBackToClass}>
      <ArrowLeft size={16} /> {className ?? 'Về lớp'}
    </button>
  )
  // Chia sẻ buổi học (chỉ tham chiếu qua DM; người nhận mở bằng quyền của chính họ) — hiện ở MỌI trạng thái buổi khi giáo trình đọc được
  const shareBtn = learn && s ? <ShareButton target={{ type: 'class_session', key: s.sessionId.toLowerCase() }} title={`Buổi ${pad2(sessionNo)}${s.title ? ' · ' + s.title : ''}`} /> : null
  const shell = (body: ReactNode) => (
    <div className="cs-col-wide cs-home cs-session">
      <div className="cs-session-top" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>{back}{shareBtn}</div>
      {note && <ShareNotePanel load={note} here={noteHere} textOk={textOkNow} />}
      {body}
    </div>
  )
  const head = (title: string | null) => (
    <header className="cs-card cs-learn-head">
      <span className="cs-learn-kicker">Buổi {pad2(sessionNo)}</span>
      {title && <h1 className="cs-class-name">{title}</h1>}
    </header>
  )

  if (loading) return shell(<p className="cs-loading" role="status">Đang mở buổi học…</p>)
  if (!learn) return shell(<>{head(null)}<p className="cs-learn-locked">Bạn chưa xem được giáo trình của lớp này.</p></>)
  if (!s) return shell(<>{head(null)}<p className="cs-learn-locked">Không tìm thấy buổi này trong lớp.</p></>)

  const phase = sessionPhase(s, learn.role, learn.mode, learn.unlockPolicy)
  const idx = learn.sessions.indexOf(s)
  const prev = learn.sessions[idx - 1] ?? null
  const next = learn.sessions[idx + 1] ?? null
  const canEnter = (x: SessionState | null) => !!x && sessionPhase(x, learn.role, learn.mode, learn.unlockPolicy) !== 'locked'
  const nav = (
    <nav className="cs-session-nav" aria-label="Chuyển buổi">
      {prev ? <button type="button" className="cs-btn cs-btn-ghost cs-btn-sm" disabled={!canEnter(prev)} onClick={() => onOpenSession(prev.no)}><ArrowLeft size={16} /> Buổi {pad2(prev.no)}</button> : <span />}
      {next ? <button type="button" className="cs-btn cs-btn-ghost cs-btn-sm" disabled={!canEnter(next)} onClick={() => onOpenSession(next.no)}>Buổi {pad2(next.no)} <ArrowRight size={16} /></button> : <span />}
    </nav>
  )
  if (phase === 'locked') return shell(<>{head(s.title)}<LockedNote sessions={learn.sessions} s={s} /></>)
  if (!s.published) return shell(<>{head(s.title)}<p className="cs-learn-locked">Nội dung buổi này đang được cập nhật.</p>{nav}</>)
  return shell(
    <>
      {learn.role === 'teacher' && learn.mode === 'checkpoint' && (
        <TeacherLockBar key={s.sessionId} s={s} onSet={held => setSessionHold(s.sessionId, held)} onDone={reload} />
      )}
      {learn.role === 'learner' && learn.mode === 'checkpoint' && (
        <SessionStatusLine s={s} now={learn.serverNow ? new Date(learn.serverNow) : new Date()} paceDays={learn.paceDays} />
      )}
      <SessionContent key={s.sessionId} state={learn} s={s} onReload={reload} onOpenThread={onOpenThread} focus={focus} regionFocus={regionFocus}
        textNote={textNote} onTextChecked={ok => setTextOk(textNote && noteId ? { id: textNote.text.path.join('.') + ':' + noteId, ok } : null)}
        sessionLabel={`Buổi ${pad2(sessionNo)}${s.title ? ' · ' + s.title : ''}`} />
      {nav}
    </>
  )
}

type ContentLoad = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; doc: LessonDoc }

function SessionContent({ state, s, onReload, onOpenThread, focus, regionFocus, textNote, onTextChecked, sessionLabel }: {
  state: Ready; s: SessionState; onReload: () => void; onOpenThread: (id: string) => void
  /** Vùng văn bản từ liên kết ?note= (server đã quyết ok/moved): kiểm băm trên giáo trình ĐÃ TẢI rồi mới tô; báo kết quả về trang */
  textNote: ShareNoteTextOpen | null
  onTextChecked: (ok: boolean) => void
  /** Vùng tô khi mở từ liên kết chia sẻ (server đã xác nhận còn khớp bản nhạc) */
  focus: { score: ScoreKey; bars: BarRange } | null
  /** V3: vùng khoanh hỗn hợp cần vẽ (đã được server xác nhận) */
  regionFocus: RegionPart[] | null
  sessionLabel: string
}) {
  // "Khoanh để hỏi": chọn dải ô ở một bản nhạc → khung soạn câu hỏi / chia sẻ (Share Note V1)
  const [restoredAsk] = useState(() => peekDraft<AskDraft>(askDraftKey(s.sessionId)))
  const [ask, setAsk] = useState<{ score: ScoreKey; bars: BarRange } | null>(restoredAsk?.ask ?? null)
  const [askText, setAskText] = useState<{ anchor: TextAnchor; quote: string } | null>(restoredAsk?.askText ?? null)   // V2: hỏi về vùng văn bản đã chọn
  const [askRegion, setAskRegion] = useState<{ parts: RegionPart[]; summary: string } | null>(restoredAsk?.askRegion ?? null)   // V3: hỏi về vùng khoanh hỗn hợp
  useEffect(() => {   // giữ vùng đang hỏi cho lần tải lại; đóng khung hỏi = xoá
    if (ask || askText || askRegion) stashDraft(askDraftKey(s.sessionId), { ask, askText, askRegion } satisfies AskDraft)
    else clearDraft(askDraftKey(s.sessionId))
  }, [s.sessionId, ask, askText, askRegion])
  useEffect(() => () => clearDraft(askDraftKey(s.sessionId)), [s.sessionId])   // rời trang bằng điều hướng = bỏ nháp (tải lại trang KHÔNG chạy cleanup)
  const [textFocus, setTextFocus] = useState<TextAnchor | null>(null)
  const shareCtx = useMemo<ScoreShareContext>(() => ({ onAsk: (score, bars) => setAsk({ score, bars }), focus, onAskText: (anchor, quote) => setAskText({ anchor, quote }), textFocus: textNote ? textFocus : null,
    onAskRegion: (parts, summary) => setAskRegion({ parts, summary }), regionFocus }), [focus, textFocus, textNote, regionFocus])
  const [load, setLoad] = useState<ContentLoad>({ status: 'loading' })
  const [rev, setRev] = useState(0)
  // Điểm các câu kiểm tra tự chấm: LẤY TỪ MÁY CHỦ (theo tài khoản, đổi máy vẫn thấy). undefined = đang tải · null = chưa tải được
  const [exam, setExam] = useState<ExamState | null | undefined>(undefined)
  const loadExam = useCallback(async (): Promise<ExamState | null> => {
    const r = await fetchExamState(state.classId, s.no)
    setExam(r.ok ? r.value : null)
    return r.ok ? r.value : null
  }, [state.classId, s.no])
  const [composing, setComposing] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const db = (await import('../../supabase')).supabase
        // CLASS_CONTENT_CACHE_V1: server vẫn trả meta quyết quyền mỗi lần mở; chỉ bỏ việc tải lại khối khi bản nhớ còn khớp.
        const c = await fetchSessionContent(db, s.sessionId, { cache: getContentCache() })
        if (!alive) return
        if (!c) { setLoad({ status: 'error', message: 'Chưa mở được giáo trình buổi này.' }); return }
        setLoad({ status: 'ready', doc: {
          meta: { programCode: state.programCode, programName: state.className, sessionNo: s.no, title: s.title,
                  stageLabel: s.stageNo != null && s.stageTitle ? `Chặng ${s.stageNo} · ${s.stageTitle}` : undefined },
          sections: withTeacherPreview(c.sections, state.role),
        } })
      } catch (e) {
        if (alive) setLoad({ status: 'error', message: (e as Error).message || 'Chưa tải được giáo trình.' })
      }
    })()
    return () => { alive = false }
  }, [s.sessionId, s.no, s.title, s.stageNo, s.stageTitle, state.programCode, state.className, state.role, rev])
  // V2: kiểm băm vùng văn bản trên giáo trình đã tải; KHÔNG khớp ⇒ KHÔNG tô. Tô xong thì cuộn tới đúng chỗ MỘT lần.
  useEffect(() => {
    if (!textNote || load.status !== 'ready') return
    let alive = true
    let stop: (() => void) | null = null
    void verifyAnchor(load.doc.sections, textNote.text, textNote.sha).then(ok => {
      if (!alive) return
      setTextFocus(ok ? textNote.text : null); onTextChecked(ok)
      if (!ok) return
      // Cuộn tới đúng chữ; các khối phía trên (bản nhạc alphaTab…) dựng muộn làm trang dài thêm ⇒ giữ <mark> ở giữa màn hình cho tới khi bố cục ổn định
      // (tối đa 3 giây) hoặc người dùng chạm / cuộn / bấm phím — không bao giờ giằng lại cuộn của người dùng.
      const jump = () => document.querySelector('mark.lsn-text-hl')?.scrollIntoView({ block: 'center' })
      requestAnimationFrame(() => requestAnimationFrame(jump))
      const iv = window.setInterval(jump, 250)                       // (không dùng ResizeObserver: chiều cao trang nằm ở <html>, không đổi kích thước <body>)
      const ev = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
      const end = () => { window.clearInterval(iv); window.clearTimeout(t); for (const e of ev) window.removeEventListener(e, end) }
      const t = window.setTimeout(end, 3000)
      for (const e of ev) window.addEventListener(e, end, { passive: true })
      stop = end
    })
    return () => { alive = false; stop?.() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textNote?.text.section, textNote?.text.path.join('.'), textNote?.text.from, textNote?.text.to, textNote?.sha, load.status])
  // Đến từ Mục lục (bấm một bài trả chưa trả): đưa đúng khối bài trả vào màn hình, một lần
  useEffect(() => {
    if (load.status !== 'ready') return
    const cp = takeCheckpointFocus(state.classId, s.no)
    if (cp) requestAnimationFrame(() => document.getElementById(`bai-tra-${cp}`)?.scrollIntoView({ block: 'start' }))
  }, [load.status, state.classId, s.no])

  const examCps = useMemo(() => (load.status === 'ready' ? load.doc.sections.filter((x): x is CheckpointSection => x.kind === 'checkpoint' && !!x.exam) : []), [load])
  useEffect(() => { if (examCps.length > 0 && state.role === 'learner') void loadExam() }, [examCps.length, state.role, loadExam])

  const slot = useCallback((cp: CheckpointSection) => {
    if (cp.preview) return <PreviewSubmit />
    const quiz = quizOf(cp)
    if (state.role === 'teacher') {
      return (
        <>
          {quiz
            ? <><QuizOptionsStatic quiz={quiz} /><p className="lt-note">{cp.exam ? 'Câu kiểm tra tự chấm MỘT lượt: máy chấm và lưu điểm theo tài khoản — không vào Hàng đợi.' : 'Trắc nghiệm tự chấm: học viên chọn và bấm Kiểm tra, máy chấm ngay — không vào Hàng đợi.'}</p></>
            : <p className="lt-note">Học viên trả bài tại đây. Bài gửi về Hàng đợi Trả/Hỏi bài để chấm.</p>}
          {cp.exam && examCps[0]?.id === cp.id && (
            <ExamResults classId={state.classId} sessionNo={s.no}
              labelOf={Object.fromEntries(examCps.map(x => [x.id, `Câu ${x.exam!.no}`]))} />
          )}
        </>
      )
    }
    const st = s.checkpoints.find(c => c.id === cp.id) ?? null
    const ex = examOf(cp)
    if (ex) {
      if (exam === null) {
        return (
          <div className="lt-panel is-compact">
            <p className="cs-form-error" role="alert">Chưa tải được kết quả của bạn. Lượt làm của bạn chưa bị tính.{' '}
              <button type="button" className="lt-btn is-primary" onClick={() => void loadExam()}>Tải lại</button></p>
          </div>
        )
      }
      return (
        <div className="lt-panel is-compact">
          <ExamQuestion key={cp.id} cpId={`${state.classId}:${s.no}-${cp.id}`} quiz={ex.quiz} points={ex.points}
            saved={exam === undefined ? undefined : exam.items.find(i => i.checkpointId === cp.id) ?? null}
            onAnswer={async (choices, requestId) => {
              const r = await answerExam({ classId: state.classId, sessionNo: s.no, checkpointId: cp.id, choices, requestId })
              if (r.ok) void loadExam()
              return r
            }}
            onReconcile={async () => {
              const r = await fetchExamState(state.classId, s.no)
              if (!r.ok) return undefined
              setExam(r.value)
              return r.value.items.find(i => i.checkpointId === cp.id) ?? null
            }} />
        </div>
      )
    }
    if (quiz) {
      // .lt-panel cấp biến màu --lt-p cho .lt-btn / .lt-chip (như nhánh Trả bài bên dưới); thiếu thì nút Kiểm tra trong suốt + chữ trắng = vô hình
      return (
        <div className="lt-panel is-compact">
          <QuizCheckpoint cpId={`${state.classId}:${s.no}-${cp.id}`} quiz={quiz} passedAt={st?.quizPassedAt ?? null} onPassed={onReload}
            onAnswer={choices => answerCheckpoint({ classId: state.classId, sessionNo: s.no, checkpointId: cp.id, choices })} />
        </div>
      )
    }
    const modes = submitModes(cp)
    const key = `${s.no}:${cp.id}`
    const composer = composing === key ? (
      <StudentComposer lessonId={`cp-${state.classId}-${key}`} kinds={['submission']} initialKind="submission"
        isNewThread={!st?.thread} visibilities={['class', 'private']} title={cp.exam ? `Nộp bài kiểm tra · câu ${cp.exam.no}` : `Trả bài ${cp.id}`}
        placeholder="Viết ngắn gọn bạn đã làm được gì, chỗ nào còn vướng." requireMedia={!modes.text && !modes.image && !modes.audio} allowMedia={modes.video}
        rubric={cp.rubric ?? null}
        media={modes.image || modes.audio ? { image: modes.image, audio: modes.audio } : undefined}
        submitMedia={i => submitWithMedia({ classId: state.classId, sessionNo: s.no, checkpointId: cp.id, ...i })}
        sendEvent={i => submitCheckpoint({ classId: state.classId, sessionNo: s.no, checkpointId: cp.id, body: i.body, mediaUrl: i.mediaUrl, visibility: i.visibility })}
        onSent={() => { setComposing(null); onReload() }} onCancel={() => setComposing(null)} />
    ) : undefined
    return (
      <div className="lt-panel is-compact">
        {cp.exam && load.status === 'ready' && <ExamSummary toiDaThay={cp.exam.points} state={exam}
          cau={examCps.flatMap(x => examOf(x) ? [{ id: x.id, so: x.exam!.no, points: x.exam!.points }] : [])} />}
        <CheckpointStatusView exam={!!cp.exam} cp={st} supported={modes.supported} composer={composer}
          onSubmit={() => setComposing(key)} onView={onOpenThread} />
      </div>
    )
  }, [state.role, state.classId, s.checkpoints, s.no, composing, onReload, onOpenThread, load, exam, examCps, loadExam])

  if (load.status === 'loading') return <p className="cs-loading" role="status">Đang mở giáo trình…</p>
  if (load.status === 'error') {
    return (
      <div className="cs-card cs-feed-error" role="alert">
        <p>{load.message}</p>
        <button type="button" className="cs-btn cs-btn-ghost cs-btn-sm" onClick={() => { setLoad({ status: 'loading' }); setRev(x => x + 1) }}>Thử lại</button>
      </div>
    )
  }
  // Chế độ giáo trình (chưa có bài trả): chỉ cắm phần hiển thị cho khung XEM TRƯỚC của giáo viên; học viên không thấy nút nộp nào.
  const closeAsk = () => { setAsk(null); setAskText(null); setAskRegion(null) }
  const composer = (ask || askText || askRegion) && (
    <ChunkErrorBoundary overlay onDismiss={closeAsk}><Suspense fallback={null}>
      {askRegion
        ? <ShareNoteComposer sessionId={s.sessionId} sessionLabel={sessionLabel} region={askRegion} onClose={() => setAskRegion(null)} />
        : ask
        ? <ShareNoteComposer sessionId={s.sessionId} sessionLabel={sessionLabel} score={ask.score} bars={ask.bars} onClose={() => setAsk(null)} />
        : askText && <ShareNoteComposer sessionId={s.sessionId} sessionLabel={sessionLabel} text={askText} onClose={() => setAskText(null)} />}
    </Suspense></ChunkErrorBoundary>
  )
  if (state.mode === 'curriculum') {
    return (
      <ScoreShareSlot.Provider value={shareCtx}>
        <CheckpointSlot.Provider value={cp => (cp.preview ? <PreviewSubmit /> : null)}>
          <LessonDocument doc={load.doc} embedded />
        </CheckpointSlot.Provider>
        {composer}
      </ScoreShareSlot.Provider>
    )
  }
  return (
    <ScoreShareSlot.Provider value={shareCtx}>
      <CheckpointSlot.Provider value={slot}>
        <LessonDocument doc={load.doc} embedded />
      </CheckpointSlot.Provider>
      {composer}
    </ScoreShareSlot.Provider>
  )
}

// Khung XEM TRƯỚC "Trả bài" (chỉ giáo viên, buổi chưa có bài trả thật) — xem withTeacherPreview trong lesson/checkpoint.ts.
function PreviewSubmit() {
  return (
    <div className="lt-panel is-compact">
      <div className="cs-learn-cp">
        <div className="lt-actions">
          <button type="button" className="lt-btn is-primary" disabled aria-disabled="true" title="Xem trước giao diện — chưa nộp được">TRẢ BÀI</button>
        </div>
        <p className="lt-note">Xem trước giao diện (chỉ giáo viên thấy) — chưa phải bài trả thật, không nộp được.</p>
      </div>
    </div>
  )
}
