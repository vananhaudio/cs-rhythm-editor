import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import EditorName from './EditorName.tsx'
import BandOwnerField from './BandOwnerField.tsx'
import { NO_BANDS, bandChoiceProblem, bandIdOfChoice, bandLabel, initialBandChoice, loadWritableBands } from './libraryBands.ts'
import type { BandChoices } from './libraryBands.ts'
import type { ThuVienAccess } from './masterLibrary.ts'
import { ADD_DENIED_MESSAGE, canAddToLibrary, canManageItem, importMusicXml, listLibrary, matchesQuery, prepareMusicXml } from './masterLibrary.ts'
import type { LibraryItem } from './masterLibrary.ts'
import { scoreIdFromSearch } from './viewScore.ts'
import { NEW_CHORD_SHEET, activeNavItem, chordViewUrl, musicXmlUrl, sectionFromSearch, sectionUrl, uploadFromSearch, uploadUrl, workIdFromSearch, worksFromSearch, worksUrl } from './sections.ts'
import { loadBandNames, loadComposerUrl, loadProductNames, loadWorksFlag, worksRpc } from './worksSource.ts'
import { getChordLibrary } from './chordLibrary.ts'
import { linkProduct } from './worksAdmin.ts'
import { loadWritableBands as loadWorkBands } from './libraryBands.ts'
import type { NavId } from './sections.ts'
import type { ChordLibrary } from './chordLibrary.ts'
import { productionMeasureAnalyzer } from './measureAnalysis.ts'
import type { MeasureAnalyzer } from './measureAnalysis.ts'
import { createContentExtractor, extractorUrlsFrom } from './contentExtractor.ts'
import type { ContentExtractor } from './contentExtractor.ts'
import ThuVienShell from './ThuVienShell.tsx'
import { useClassSession } from '../class-social/useClassSession'
import type { ClassSession } from '../class-social/useClassSession'
import './ThuVienPage.css'
import './ChordLibrary.css'
import '../class-social/classSocial.css'
import './ThuVienShell.css'
import './RhythmScroll.css'

// Verovio (wasm) chỉ tải khi mở một bản nhạc, không làm chậm danh sách.
const ScoreViewer = lazy(() => import('./ScoreViewer.tsx'))
const ChordLibraryPage = lazy(() => import('./ChordLibraryPage.tsx'))
const WorksPage = lazy(() => import('./WorksSection.tsx'))

type Prepared = ReturnType<typeof prepareMusicXml>

/** /thuvien có hai mục; mỗi mục tự lo phần của mình. Mục MusicXML giữ nguyên hành vi cũ. */
// Worker phân tích vạch nhịp production: chỉ khi build có VITE_MEASURE_ANALYZER_URL (https). Token = phiên Supabase hiện tại.
// Thứ tự: worker LOOPBACK trên chính máy Owner trước (đường đã chạy thật ở Gate D/E), rồi địa chỉ cấu hình ở build (nếu có). `off` tắt cả hai.
// (Lỗi canary: VITE_MEASURE_ANALYZER_URL cũ trỏ tailnet Funnel đã đè mất mặc định loopback → nút khoá "Máy phân tích chưa chạy".)
const ANALYZER_ENV = import.meta.env.VITE_MEASURE_ANALYZER_URL
const PRODUCTION_ANALYZER = productionMeasureAnalyzer(ANALYZER_ENV === 'off' ? undefined : [import.meta.env.VITE_CHORD_LIBRARY_BACKEND === 'rpc' ? 'http://127.0.0.1:7430' : undefined, ANALYZER_ENV],
  async () => (await (await import('../supabase.ts')).supabase.auth.getSession()).data.session?.access_token ?? null)

// Phân tích nội dung sheet (PDF/ảnh → lời + hợp âm): worker trên Mac mini của Owner, mặc định loopback; VITE_EXTRACT_WORKER_URLS=off để tắt.
const sessionToken = async () => (await (await import('../supabase.ts')).supabase.auth.getSession()).data.session?.access_token ?? null
const extractorUrls = extractorUrlsFrom(import.meta.env.VITE_EXTRACT_WORKER_URLS)
const PRODUCTION_EXTRACTOR = extractorUrls && import.meta.env.VITE_CHORD_LIBRARY_BACKEND === 'rpc'
  ? createContentExtractor({
    urls: extractorUrls, getToken: sessionToken,
    readExtraction: async id => {
      const { data, error } = await (await import('../supabase.ts')).supabase.rpc('chord_extraction_get', { p_id: id })
      if (error) throw new Error(error.message)
      return data
    },
  })
  : undefined

type PageProps = { chordLibrary?: ChordLibrary; measureAnalyzer?: MeasureAnalyzer; contentExtractor?: ContentExtractor; access?: ThuVienAccess | 'admin'
  /** Các Band được lưu bài vào (test truyền sẵn; mặc định tải từ máy chủ). */
  loadBands?: () => Promise<BandChoices>
  /** Cờ "Tác phẩm" (test truyền sẵn; mặc định đọc từ máy chủ). */
  loadWorks?: () => Promise<boolean> }

/**
 * Trang /thuvien: nằm trong KHUNG CỦA CLASS (ThuVienShell) — top bar, sidebar/menu sheet, tài khoản dùng chung với Class.
 * `ThuVienPageView` nhận phiên từ ngoài (trang thử / test truyền sẵn); mặc định xuất ra bản dùng phiên Class thật.
 */
export function ThuVienPageView({ chordLibrary, measureAnalyzer = PRODUCTION_ANALYZER, contentExtractor = PRODUCTION_EXTRACTOR, session, access = 'admin', loadBands, loadWorks = loadWorksFlag }: PageProps & { session: ClassSession }) {
  const [search, setSearch] = useState(() => window.location.search)
  // access: 'admin' (như cũ) · 'editor' (Biên tập: đăng/sửa/gỡ bài của mình) · 'viewer' (chỉ xem/tìm/dùng; hiện chưa vai nào dùng — Trưởng Band = 'editor').
  const section = sectionFromSearch(search)
  // Thêm bản nhạc vào thư viện: admin/teacher, hoặc người đang giữ vai Biên tập âm nhạc. Chỉ ẩn/hiện giao diện — RLS kiểm lại khi lưu.
  const uid = session.status === 'ready' ? session.me.userId : null
  const teacher = session.status === 'ready' && session.me.isTeacher
  const [canUpload, setCanUpload] = useState<boolean | null>(teacher ? true : null)
  useEffect(() => {
    if (!uid) { setCanUpload(session.status === 'loading' ? null : false); return }
    let alive = true
    setCanUpload(teacher ? true : null)
    void canAddToLibrary(uid, teacher).then(ok => { if (alive) setCanUpload(ok) })
    return () => { alive = false }
  }, [uid, teacher, session.status])

  useEffect(() => {
    const sync = () => setSearch(window.location.search)
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])

  // Cờ "Tác phẩm": null = đang đọc. Tắt → trang giữ nguyên hành vi cũ.
  const [works, setWorks] = useState<boolean | null>(null)
  useEffect(() => {
    if (!uid) return
    let alive = true
    void loadWorks().then(on => { if (alive) setWorks(on) }).catch(() => { if (alive) setWorks(false) })
    return () => { alive = false }
  }, [uid, loadWorks])
  const inWorks = works !== false && worksFromSearch(search)
  const [linked, setLinked] = useState<{ workId: string; ok: boolean } | null>(null)
  const attachSheet = (sheetId: string, workId: string) => void linkProduct(worksRpc, workId, { kind: 'chord_sheet', id: sheetId })
    .then(() => setLinked({ workId, ok: true })).catch(() => setLinked({ workId, ok: false }))

  function go(target: string, state: Record<string, boolean> | null = null) {
    window.history.pushState(state, '', target)
    window.dispatchEvent(new PopStateEvent('popstate'))
    window.scrollTo(0, 0)
  }

  /** Menu điều hướng bằng địa chỉ; báo `popstate` để trang đích (đang mở sẵn) đọc lại địa chỉ. */
  function navigate(item: NavId) {
    const href = window.location.href
    const target = item === 'works' ? worksUrl(href)
      : item === 'musicxml' && works ? musicXmlUrl(href)
      : item === 'chords' ? sectionUrl(href, 'chords')
      : item === 'new-chords' ? sectionUrl(href, 'chords', NEW_CHORD_SHEET)
      : item === 'upload-musicxml' ? uploadUrl(href)
      : sectionUrl(href, 'musicxml')
    window.history.pushState(null, '', target)
    window.dispatchEvent(new PopStateEvent('popstate'))
    window.scrollTo(0, 0)
  }

  const content = inWorks && works === null
    ? <main className="thu-vien px-4 py-8"><p aria-live="polite">Đang mở thư viện…</p></main>
    : inWorks
    ? <Suspense fallback={<main className="thu-vien px-4 py-8"><p>Đang mở thư viện…</p></main>}><WorksPage rpc={worksRpc} chordLibrary={chordLibrary ?? getChordLibrary()} loadBandNames={loadBandNames} loadProductNames={loadProductNames} loadComposerUrl={loadComposerUrl} workId={workIdFromSearch(search)}
        onOpenWork={id => go(worksUrl(window.location.href, id), { tvWork: true })}
        onBack={() => ((window.history.state as { tvWork?: boolean } | null)?.tvWork ? window.history.back() : go(worksUrl(window.location.href)))}
        onOpenScore={id => go(musicXmlUrl(window.location.href, id), { thuvienViewer: true })}
        onOpenChord={id => go(chordViewUrl(window.location.href, id), { tvFromWork: true })}
        loadBands={loadBands ?? loadWorkBands}
        onNewChord={id => { setLinked(null); go(`${sectionUrl(window.location.href, 'chords', NEW_CHORD_SHEET)}&cho=${id}`, { thuvienChord: true }) }}
        onEditChord={id => go(sectionUrl(window.location.href, 'chords', id), { thuvienChord: true })} /></Suspense>
    : section === 'chords'
    ? <Suspense fallback={<main className="tv-chords"><p className="cl-empty">Đang mở Hợp âm chuẩn hóa…</p></main>}><ChordLibraryPage onCreatedForWork={attachSheet} library={chordLibrary} analyzer={measureAnalyzer} extractor={contentExtractor} canEdit={access !== 'viewer'} access={access} loadBands={loadBands} /></Suspense>
    : <MusicXmlLibrary canUpload={canUpload} uid={uid} teacher={teacher} loadBands={loadBands} />
  return <ThuVienShell showWorks={works === true} active={inWorks ? 'works' : activeNavItem(search)} onNavigate={navigate} session={session} canUploadMusicXml={canUpload !== false} limited={access !== 'admin'} canCreateChords={access !== 'viewer'}>
    {linked && section === 'chords' && !inWorks && <p className="tv-linked" role="status">
      {linked.ok ? 'Đã thêm bài hợp âm vào tác phẩm.' : 'Bài đã lưu nhưng chưa gắn được — xem “Chưa xếp vào tác phẩm”.'}{' '}
      <button type="button" onClick={() => { setLinked(null); go(worksUrl(window.location.href, linked.workId)) }}>Về tác phẩm</button></p>}
    {content}</ThuVienShell>
}

export default function ThuVienPage(props: PageProps = {}) {
  return <ThuVienPageView {...props} session={useClassSession()} />
}

function MusicXmlLibrary({ canUpload, uid, teacher, loadBands = loadWritableBands }: { canUpload: boolean | null; uid: string | null; teacher: boolean; loadBands?: () => Promise<BandChoices> }) {
  const [bands, setBands] = useState<BandChoices>(NO_BANDS)
  const [bandPick, setBandPick] = useState<string | null>(null)
  const bandChoice = bandPick ?? initialBandChoice(bands)
  useEffect(() => {
    let alive = true
    void loadBands().then(result => { if (alive) setBands(result) }).catch(() => undefined)
    return () => { alive = false }
  }, [loadBands])
  const [items, setItems] = useState<LibraryItem[]>([])
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [listError, setListError] = useState('')
  const [reload, setReload] = useState(0)
  const [openId, setOpenId] = useState<string | null>(() => scoreIdFromSearch(window.location.search))
  // `?nap=nhac`: trang nạp bản nhạc mới — cùng luồng tải MusicXML, chỉ là một trang riêng (Header → "Nạp bản nhạc mới").
  const [upload, setUpload] = useState(() => uploadFromSearch(window.location.search))
  const [query, setQuery] = useState('')
  const [prepared, setPrepared] = useState<Prepared | null>(null)
  const [title, setTitle] = useState('')
  const [composer, setComposer] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    listLibrary().then(data => { if (active) { setItems(data); setListState('ready') } })
      .catch(error => {
        if (!active) return
        setListError(error instanceof Error ? error.message : 'Không tải được thư viện.')
        setListState('error')
      })
    return () => { active = false }
  }, [reload])

  // Nút Back của trình duyệt đóng/mở bản nhạc theo `?bai=`.
  useEffect(() => {
    const sync = () => { setOpenId(scoreIdFromSearch(window.location.search)); setUpload(uploadFromSearch(window.location.search)) }
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])

  function openScore(id: string) {
    const url = new URL(window.location.href)
    url.searchParams.set('bai', id)
    window.history.pushState({ thuvienViewer: true }, '', url)
    setOpenId(id)
    window.scrollTo(0, 0)
  }

  function closeScore() {
    if ((window.history.state as { thuvienViewer?: boolean } | null)?.thuvienViewer) { window.history.back(); return }
    const url = new URL(window.location.href)
    url.searchParams.delete('bai')
    window.history.replaceState(null, '', url)
    setOpenId(null)
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setMessage('')
    setSaved(false)
    setPrepared(null)
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('File phải có dung lượng từ 1 byte đến 5 MB.')
      const next = prepareMusicXml(file.name, await file.text())
      setPrepared(next)
      setTitle(next.metadata.title)
      setComposer(next.metadata.composer ?? '')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không đọc được file MusicXML.')
    } finally { setBusy(false) }
  }

  async function save() {
    if (!prepared || busy) return
    const bandProblem = bandChoiceProblem(bands, bandChoice)
    if (bandProblem) { setMessage(`Chưa lưu được — ${bandProblem}`); return }
    setBusy(true)
    setMessage('')
    try {
      const bandId = bandIdOfChoice(bandChoice)
      const item = await importMusicXml(prepared, title, composer, bandId, bands.bands.find(band => band.id === bandId)?.name ?? null)
      setItems(current => [item, ...current])
      setPrepared(null)
      setSaved(true)
      setMessage(`Đã thêm “${item.title}” vào thư viện.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thêm được bản nhạc.')
    } finally { setBusy(false) }
  }

  if (openId) {
    const item = items.find(entry => entry.id === openId)
    return <main className="thu-vien">
        <Suspense fallback={<p className="tv-view-note">Đang mở bản nhạc…</p>}>
        <ScoreViewer key={openId} id={openId} initial={item ? { title: item.title, composer: item.composer } : null} editorId={item?.created_by ?? null} bandName={item?.band_name ?? null} onClose={closeScore}
          canManage={canManageItem(item, uid, teacher, canUpload === true)}
          onArchived={removedId => { setItems(current => current.filter(entry => entry.id !== removedId)); closeScore() }}
          onSaved={saved => setItems(current => current.map(entry => entry.id === saved.id ? { ...entry, ...saved } : entry))} />
      </Suspense>
    </main>
  }

  const preparedForm = (
      prepared && <section className="mb-6 rounded-xl border border-[#ccd5ca] bg-white p-5" aria-label="Thông tin bản nhạc">
        <h2 className="mb-4 text-lg font-semibold">Thông tin bản nhạc</h2>
        <p className="mb-4 text-sm text-[#526456]">{prepared.filename}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="font-medium">Tên bài<input value={title} onChange={event => setTitle(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#ccd5ca] px-3 py-2" /></label>
          <label className="font-medium">Tác giả<input value={composer} onChange={event => setComposer(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#ccd5ca] px-3 py-2" /></label>
          <BandOwnerField choices={bands} value={bandChoice} onChange={setBandPick} disabled={busy} className="font-medium sm:col-span-2 tv-band-field" />
        </div>
        <div className="mt-5 flex gap-3">
          <button type="button" onClick={() => void save()} disabled={busy || !title.trim()} className="rounded-lg bg-[#32664a] px-5 py-2 font-semibold text-white disabled:opacity-50">Thêm vào thư viện</button>
          <button type="button" onClick={() => setPrepared(null)} disabled={busy} className="rounded-lg px-4 py-2">Hủy</button>
        </div>
      </section>
  )

  if (upload && canUpload === false) {
    return <main className="thu-vien min-h-screen bg-[#f7f5ef] px-4 py-8 text-[#26352d] sm:px-8">
        <div className="mx-auto max-w-4xl">
        <h1 className="mb-5 text-2xl font-bold sm:text-3xl">NẠP BẢN NHẠC MỚI</h1>
        <p role="status" className="rounded-lg bg-white p-4" data-testid="upload-denied">{ADD_DENIED_MESSAGE}</p>
      </div>
    </main>
  }

  if (upload) {
    return <main className="thu-vien min-h-screen bg-[#f7f5ef] px-4 py-8 text-[#26352d] sm:px-8">
        <div className="mx-auto max-w-4xl">
        <div className="mb-7 flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold sm:text-3xl">NẠP BẢN NHẠC MỚI</h1>
        </div>
        <div className="mb-6 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={() => fileInput.current?.click()} disabled={busy}
            className="rounded-lg bg-[#32664a] px-5 py-3 font-semibold text-white disabled:opacity-50">Chọn file MusicXML</button>
          <input ref={fileInput} type="file" accept=".musicxml,.xml" onChange={event => void chooseFile(event)} className="sr-only" aria-label="Chọn file MusicXML" />
        </div>
        {message && <p role="status" className="mb-5 rounded-lg bg-white p-3">{message}</p>}
        {preparedForm}
        {saved && <button type="button" onClick={() => { window.history.pushState(null, '', sectionUrl(window.location.href, 'musicxml')); window.dispatchEvent(new PopStateEvent('popstate')) }}
          className="rounded-lg px-4 py-2 font-semibold underline">Xem trong danh sách bản nhạc</button>}
      </div>
    </main>
  }

  const shown = items.filter(item => matchesQuery(item, query))
  return <main className="thu-vien min-h-screen bg-[#f7f5ef] px-4 py-8 text-[#26352d] sm:px-8">
    <div className="mx-auto max-w-4xl">
      <div className="mb-7 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold sm:text-3xl">THƯ VIỆN BẢN NHẠC</h1>
      </div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Tìm tên bài hoặc tác giả..." aria-label="Tìm tên bài hoặc tác giả"
          className="min-w-0 flex-1 rounded-lg border border-[#ccd5ca] bg-white px-4 py-3" />
      </div>
      <div className="overflow-hidden rounded-xl border border-[#d8dfd6] bg-white">
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3 bg-[#e9eee7] px-4 py-3 text-sm font-semibold sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_8rem]"><span>Tên bài</span><span>Tác giả</span><span className="hidden sm:block">Ngày thêm</span></div>
        {listState === 'ready' && shown.map(item => <button type="button" key={item.id} className="tv-row" onClick={() => openScore(item.id)} aria-label={`Mở bản nhạc ${item.title}`}>
          <span className="break-words font-medium">{item.title}<small className="tv-editor" data-testid="row-band">Band: {bandLabel(item.band_name)}</small><EditorName userId={item.created_by} /></span><span className="break-words">{item.composer || '—'}</span><time className="hidden sm:block" dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString('vi-VN')}</time>
        </button>)}
        {listState === 'loading' && <p aria-live="polite">Đang tải thư viện…</p>}
        {listState === 'error' && <p role="alert">{listError} <button type="button" className="tv-retry" onClick={() => { setListState('loading'); setReload(n => n + 1) }}>Thử lại</button></p>}
        {listState === 'ready' && !shown.length && <p className="px-4 py-8 text-center text-[#526456]">{items.length ? 'Không tìm thấy bản nhạc phù hợp.' : 'Thư viện chưa có bản nhạc.'}</p>}
      </div>
    </div>
  </main>
}
