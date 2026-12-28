// /thuvien?muc=tacpham — Thư viện theo tác phẩm (MBO 01). Mở sản phẩm bằng các trình xem sẵn có; người có quyền `manage` thêm công cụ quản trị (M4.2).
import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Ellipsis, ExternalLink } from 'lucide-react'
import { FILTERS, KIND_LABELS, countOf, filterWorks, getWork, groupProducts, searchWorks, summaryOf, versionLabel, xmlVersionInfo } from './works.ts'
import type { KindFilter, Rpc, WorkDetail, WorkProduct, WorkRow } from './works.ts'
import type { ChordLibrary } from './chordLibrary.ts'
import { musicCaps, createWork, listSuggestions, listUnlinked, mergeWorks, moveProduct, splitWork, unlinkProduct, updateWork } from './worksAdmin.ts'
import Arrangements from './Arrangements.tsx'
import { arrangementCounts, listArrangements } from './arrangements.ts'
import type { Arrangement } from './arrangements.ts'
import { releaseCatalog } from './release.ts'
import type { Release } from './release.ts'
import type { PickKind, PickedProduct } from './pick.ts'
import { NewXmlSheet, XmlVersionSheet } from './WorkUpload.tsx'
import type { ImportXml } from './WorkUpload.tsx'
import type { BandChoices } from './libraryBands.ts'
import { HistorySheet, QueueSheet, Sheet, SuggestionSheet, WorkForm, WorkPicker, useAction } from './WorkAdmin.tsx'

export type WorksPageProps = {
  rpc: Rpc
  chordLibrary: ChordLibrary
  loadBandNames: (ids: string[]) => Promise<Record<string, string>>
  loadProductNames: () => Promise<Record<string, string>>
  workId: string | null
  onOpenWork: (id: string) => void
  onBack: () => void
  onOpenScore: (musicxmlId: string) => void
  onOpenChord: (versionId: string) => void
  loadBands: () => Promise<BandChoices>
  /** Nạp hợp âm mới rồi gắn vào tác phẩm này (dùng trình soạn hợp âm sẵn có). */
  onNewChord: (workId: string) => void
  onEditChord: (versionId: string) => void
  importXml?: ImportXml
  /** Địa chỉ Music Composer trên máy người soạn (cấu hình `edu_tools.music_library.config.composer_url`). */
  loadComposerUrl?: () => Promise<string>
  /** MBO 03 — chế độ LỰA CHỌN: cùng danh sách và quyền, không công cụ quản trị. */
  pick?: PickMode
}

export type PickMode = {
  mode: 'dung' | 'xem'
  kinds: ReadonlySet<PickKind>
  onPick: (product: PickedProduct) => void
}

const PICK_KIND: Record<string, PickKind | null> = { musicxml: 'musicxml', chord_sheet: 'chord_sheet', nhipphach: null }

export default function WorksPage(props: WorksPageProps) {
  // Chỉ ẩn/hiện công cụ; quyền thật do từng RPC kiểm ở máy chủ.
  const [caps, setCaps] = useState({ manage: false, publish: false })
  const manage = caps.manage
  useEffect(() => {
    let alive = true
    void musicCaps(props.rpc).then(c => { if (alive) setCaps(c) }).catch(() => undefined)
    return () => { alive = false }
  }, [props.rpc])
  return <main className="tv-works">
    <div className="tw-wrap">{props.workId
      ? (props.pick
        ? <PickDetail key={props.workId} {...props} pick={props.pick} manage={manage} workId={props.workId} />
        : <WorkDetailView key={props.workId} {...props} manage={manage} publish={caps.publish} workId={props.workId} />)
      : <WorkList {...props} manage={manage && !props.pick} canSeeArrangements={manage} />}</div>
  </main>
}

function WorkList({ rpc, onOpenWork, manage, canSeeArrangements, pick }: WorksPageProps & { manage: boolean; canSeeArrangements: boolean }) {
  const [sheet, setSheet] = useState<'create' | 'queue' | 'dups' | null>(null)
  const [pending, setPending] = useState({ queue: 0, dups: 0 })
  const action = useAction()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<KindFilter>('all')
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; rows: WorkRow[]; total: number; error?: string }>({ status: 'loading', rows: [], total: 0 })
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let alive = true
    const timer = setTimeout(() => {
      searchWorks(rpc, query)
        .then(result => { if (alive) setState({ status: 'ready', ...result }) })
        .catch((e: Error) => { if (alive) setState({ status: 'error', rows: [], total: 0, error: e.message }) })
    }, query ? 250 : 0)
    return () => { alive = false; clearTimeout(timer) }
  }, [rpc, query, reload])

  useEffect(() => {
    if (!manage) return
    let alive = true
    void Promise.all([listUnlinked(rpc), listSuggestions(rpc)])
      .then(([queue, dups]) => { if (alive) setPending({ queue: queue.length, dups: dups.length }) }).catch(() => undefined)
    return () => { alive = false }
  }, [rpc, manage, reload])

  const [arrs, setArrs] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!canSeeArrangements) return
    let alive = true
    void arrangementCounts(rpc).then(n => { if (alive) setArrs(n) }).catch(() => undefined)
    return () => { alive = false }
  }, [rpc, canSeeArrangements, reload])

  // Chế độ chọn: bản phối ĐÃ cho phép dùng (người không quản trị chỉ thấy các bản này).
  const [releases, setReleases] = useState<Release[]>([])
  useEffect(() => {
    if (!pick?.kinds.has('arrangement')) return
    let alive = true
    void releaseCatalog(rpc).then(r => { if (alive) setReleases(r) }).catch(() => undefined)
    return () => { alive = false }
  }, [rpc, pick?.kinds, reload])

  const rows = useMemo(() => {
    if (!pick) return state.rows.map(row => ({ ...row, arrangement: arrs[row.workId] ?? 0 }))
    const count = (id: string) => !pick.kinds.has('arrangement') ? 0 : canSeeArrangements ? arrs[id] ?? 0 : releases.filter(r => r.workId === id).length
    const list = state.rows.map(row => ({ ...row, musicxml: pick.kinds.has('musicxml') ? row.musicxml : 0, chord: pick.kinds.has('chord_sheet') ? row.chord : 0, working: 0, arrangement: count(row.workId) }))
    // Tác phẩm chỉ có bản phối được phép dùng: tìm kiếm thư viện không trả cho người thường → thêm từ danh mục cho phép.
    const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/gi, 'd').toLowerCase()
    const key = fold(query.trim())
    for (const r of releases) if (!list.some(row => row.workId === r.workId) && (!key || fold(`${r.workTitle} ${r.composer ?? ''}`).includes(key)))
      list.push({ workId: r.workId, title: r.workTitle, composer: r.composer, musicxml: 0, chord: 0, working: 0, arrangement: count(r.workId) })
    return list.filter(row => row.musicxml || row.chord || row.arrangement)
  }, [state.rows, arrs, pick, releases, canSeeArrangements, query])
  const shown = useMemo(() => filterWorks(rows, filter), [rows, filter])
  const changed = () => setReload(n => n + 1)

  return <>
    <div className="tw-head"><h1 className="tw-title">Tác phẩm</h1>
      {manage && <button type="button" className="tw-link" onClick={() => setSheet('create')}>Tạo tác phẩm</button>}</div>
    {manage && (pending.queue > 0 || pending.dups > 0) && <ul className="tw-group tw-todo">
      {pending.queue > 0 && <li><button type="button" className="tw-row" onClick={() => setSheet('queue')}><span className="tw-row-main">Chưa xếp vào tác phẩm</span><span className="tw-row-side">{pending.queue}</span><ChevronRight size={18} aria-hidden="true" /></button></li>}
      {pending.dups > 0 && <li><button type="button" className="tw-row" onClick={() => setSheet('dups')}><span className="tw-row-main">Gợi ý trùng</span><span className="tw-row-side">{pending.dups}</span><ChevronRight size={18} aria-hidden="true" /></button></li>}
    </ul>}
    {sheet === 'queue' && <QueueSheet rpc={rpc} onChanged={changed} onClose={() => setSheet(null)} />}
    {sheet === 'dups' && <SuggestionSheet rpc={rpc} onOpenWork={onOpenWork} onChanged={changed} onClose={() => setSheet(null)} />}
    {sheet === 'create' && <Sheet title="Tạo tác phẩm" onClose={() => setSheet(null)}>
      <WorkForm initial={{ title: query, composer: '', otherTitles: [], isTest: false }} submitLabel="Tạo" busy={action.busy} error={action.error}
        onSubmit={f => void action.run(async () => { onOpenWork((await createWork(rpc, f)).workId) })} />
    </Sheet>}
    <input className="tw-search" type="search" value={query} onChange={e => setQuery(e.target.value)}
      placeholder="Tìm tên bài hoặc tác giả" aria-label="Tìm tên bài hoặc tác giả" />
    <div className="tw-segment" role="group" aria-label="Lọc theo loại sản phẩm">
      {FILTERS.filter(f => !pick || f.id === 'all' || (f.id !== 'nhipphach' && pick.kinds.has(f.id))).map(f => <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
    </div>
    {state.status === 'loading' && <p className="tw-note" aria-live="polite">Đang tải…</p>}
    {state.status === 'error' && <p className="tw-note" role="alert">Không tải được danh sách tác phẩm. <button type="button" className="tw-link" onClick={() => setReload(n => n + 1)}>Thử lại</button></p>}
    {state.status === 'ready' && <>
      <p className="tw-count">{shown.length} tác phẩm{!pick && state.total > state.rows.length ? ` (đang hiện ${state.rows.length}/${state.total} — gõ tên để tìm)` : ''}</p>
      {shown.length > 0
        ? <ul className="tw-group">{shown.map(row => <li key={row.workId}>
          <button type="button" className="tw-row" onClick={() => onOpenWork(row.workId)}>
            <span className="tw-row-main"><b>{row.title}</b><small>{row.composer || 'Chưa ghi tác giả'}</small>
              <small>{filter === 'all' ? summaryOf(row) : `${countOf(row, filter)} ${FILTERS.find(f => f.id === filter)!.label.toLowerCase()}`}</small></span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </li>)}</ul>
        : <p className="tw-note">{filter === 'arrangement' ? 'Chưa có bản phối.' : state.rows.length || query ? 'Không tìm thấy tác phẩm phù hợp.' : 'Thư viện chưa có tác phẩm.'}</p>}
    </>}
  </>
}

type Extra = { version?: string | null; band?: string | null }

/** Chi tiết tác phẩm ở chế độ LỰA CHỌN: chỉ sản phẩm người này được dùng/xem; chạm = trả mã sản phẩm. */
function PickDetail({ rpc, workId, manage, pick, onBack }: WorksPageProps & { manage: boolean; workId: string; pick: PickMode }) {
  const [work, setWork] = useState<WorkDetail | null>(null)
  const [releases, setReleases] = useState<Release[] | null>(null)
  const [all, setAll] = useState<Arrangement[]>([])
  const [error, setError] = useState(false)
  const wantArr = pick.kinds.has('arrangement')

  useEffect(() => {
    let alive = true
    void (async () => {
      const rel = wantArr ? (await releaseCatalog(rpc)).filter(r => r.workId === workId) : []
      let detail: WorkDetail
      try { detail = await getWork(rpc, workId) }
      catch (e) {
        if (!rel.length) throw e
        detail = { workId, title: rel[0].workTitle, composer: rel[0].composer, otherTitles: [], revision: 0, isTest: false, products: [] }
      }
      const list = wantArr && manage ? await listArrangements(rpc, detail.workId).catch(() => null) : null
      if (!alive) return
      setReleases(rel); setAll(list?.status === 'ready' ? list.items : []); setWork(detail); setError(false)
    })().catch(() => { if (alive) setError(true) })
    return () => { alive = false }
  }, [rpc, workId, manage, wantArr])

  const back = <button type="button" className="tw-back" onClick={onBack}><ChevronLeft size={20} aria-hidden="true" />Tác phẩm</button>
  if (error) return <>{back}<p className="tw-note" role="alert">Tác phẩm này không còn khả dụng.</p></>
  if (!work || !releases) return <>{back}<p className="tw-note" aria-live="polite">Đang tải…</p></>
  const products = work.products.filter(p => !p.archived && !p.hidden && PICK_KIND[p.kind] && pick.kinds.has(PICK_KIND[p.kind]!)
    && (p.kind !== 'chord_sheet' || p.currentVersionId))
  const released = new Set(releases.map(r => r.versionId))
  const choose = (arrangementId: string, versionId: string) => pick.onPick({ kind: 'arrangement', workId: work.workId, productId: arrangementId, versionId })
  const arrRow = (key: string, title: string, meta: string, onClick: (() => void) | null) => <li key={key}>{onClick
    ? <button type="button" className="tw-row" data-testid="pick-arrangement" onClick={onClick}><span className="tw-row-main"><b>{title}</b><small>{meta}</small></span><ChevronRight size={18} aria-hidden="true" /></button>
    : <div className="tw-row tw-row-off" data-testid="pick-arrangement-off"><span className="tw-row-main"><b>{title}</b><small>{meta}</small></span></div>}</li>

  return <>
    {back}
    <div className="tw-head"><h1 className="tw-title">{work.title}</h1></div>
    <p className="tw-sub">{work.composer || 'Chưa ghi tác giả'}</p>
    {groupProducts(products).map(group => <section key={group.kind} data-testid={`pick-group-${group.kind}`}>
      <h2 className="tw-section">{KIND_LABELS[group.kind]}</h2>
      <ul className="tw-group">{group.items.map(product => <li key={product.id}>
        <button type="button" className="tw-row" data-testid="pick-product" onClick={() => pick.onPick({
          kind: PICK_KIND[product.kind]!, workId: work.workId, productId: product.id, versionId: product.kind === 'chord_sheet' ? product.currentVersionId : null,
        })}><span className="tw-row-main"><b>{product.title}</b><small>{product.composer || ''}</small></span><ChevronRight size={18} aria-hidden="true" /></button>
      </li>)}</ul>
    </section>)}
    {wantArr && (releases.length > 0 || all.length > 0) && <section data-testid="pick-group-arrangement">
      <h2 className="tw-section">Bản có nhạc đệm</h2>
      <ul className="tw-group">
        {releases.map(r => arrRow(r.versionId, `${r.arrangementName} · V${r.versionNumber}`,
          pick.mode === 'dung' ? 'Được phép dùng' : 'Được phép dùng · đưa vào bài do Trưởng Band, Biên tập hoặc quản trị', pick.mode === 'dung' ? () => choose(r.arrangementId, r.versionId) : null))}
        {pick.mode === 'dung' && all.flatMap(a => a.versions.filter(v => !released.has(v.id)).map(v =>
          arrRow(v.id, `${a.name} · V${v.number}`, 'Chưa cho phép dùng — chỉ quản trị thấy', () => choose(a.id, v.id))))}
      </ul>
    </section>}
    {!products.length && !releases.length && !all.length && <p className="tw-note">Tác phẩm này chưa có sản phẩm dùng được.</p>}
  </>
}

type DetailSheet = { type: 'edit' | 'merge' | 'split' | 'history' | 'new-xml' } | { type: 'product' | 'move' | 'unlink' | 'version'; product: WorkProduct }

function WorkDetailView(props: WorksPageProps & { manage: boolean; publish: boolean; workId: string }) {
  const { rpc, chordLibrary, loadBandNames, loadProductNames, workId, manage, publish, onBack, onOpenWork, onOpenScore, onOpenChord, loadBands, onNewChord, onEditChord, importXml } = props
  const [work, setWork] = useState<WorkDetail | null>(null)
  const [error, setError] = useState(false)
  const [extra, setExtra] = useState<Record<string, Extra>>({})
  const [reload, setReload] = useState(0)
  const [sheet, setSheet] = useState<DetailSheet | null>(null)
  const [notice, setNotice] = useState('')
  const action = useAction()

  useEffect(() => {
    let alive = true
    const add = (id: string, part: Extra) => { if (alive) setExtra(all => ({ ...all, [id]: { ...all[id], ...part } })) }
    getWork(rpc, workId).then(data => {
      if (!alive) return
      setWork(data); setError(false)
      // Thông tin phụ tải sau; lỗi một mục không làm hỏng cả trang.
      for (const p of data.products) {
        if (p.kind === 'musicxml') void xmlVersionInfo(rpc, p.id).then(v => add(p.id, { version: versionLabel(v) })).catch(() => undefined)
        if (p.kind === 'chord_sheet' && p.currentVersionId) void chordLibrary.getChordSheet(p.currentVersionId)
          .then(sheet => add(p.id, { version: `Phiên bản ${sheet.versionNumber}${sheet.status === 'current' ? ' · đang dùng' : ''}`, band: sheet.bandName ?? null }))
          .catch(() => undefined)
      }
      const ids = [...new Set(data.products.flatMap(p => p.bandId ? [p.bandId] : []))]
      if (ids.length) void loadBandNames(ids).then(names => { for (const p of data.products) if (p.bandId) add(p.id, { band: names[p.bandId] ?? null }) }).catch(() => undefined)
    }).catch(() => { if (alive) setError(true) })
    return () => { alive = false }
  }, [rpc, chordLibrary, loadBandNames, workId, reload])

  const back = <button type="button" className="tw-back" onClick={onBack}><ChevronLeft size={20} aria-hidden="true" />Tác phẩm</button>
  if (error) return <>{back}<p className="tw-note" role="alert">Tác phẩm này không còn khả dụng.</p></>
  if (!work) return <>{back}<p className="tw-note" aria-live="polite">Đang tải…</p></>
  // Tác phẩm đã hợp nhất: máy chủ trả tác phẩm đích; mọi thao tác theo id đó.
  const id = work.workId
  const groups = groupProducts(work.products)
  const done = (message: string) => { setSheet(null); setNotice(message); setReload(n => n + 1) }
  const fields = { title: work.title, composer: work.composer ?? '', otherTitles: work.otherTitles, isTest: work.isTest }

  return <>
    {back}
    <div className="tw-head"><h1 className="tw-title">{work.title}</h1>
      {manage && <button type="button" className="tw-link" onClick={() => setSheet({ type: 'edit' })}>Sửa</button>}</div>
    <p className="tw-sub">{work.composer || 'Chưa ghi tác giả'}{work.otherTitles.length ? ` · Tên khác: ${work.otherTitles.join(', ')}` : ''}{work.isTest ? ' · Thử nghiệm' : ''}</p>
    {notice && <p className="tw-notice" role="status">{notice}</p>}
    {groups.map(group => <section key={group.kind}>
      <h2 className="tw-section">{KIND_LABELS[group.kind]}</h2>
      <ul className="tw-group">{group.items.map(product => <li key={product.id} className="tw-item">
        <ProductRow product={product} extra={extra[product.id]} onOpenScore={onOpenScore} onOpenChord={onOpenChord} />
        {manage && <button type="button" className="tw-more" aria-label={`Thao tác với ${product.title}`} onClick={() => setSheet({ type: 'product', product })}><Ellipsis size={20} aria-hidden="true" /></button>}
      </li>)}</ul>
    </section>)}
    <Arrangements rpc={rpc} workId={id} manage={manage} loadComposerUrl={props.loadComposerUrl} />

    {manage && <section><h2 className="tw-section">Thêm sản phẩm</h2><ul className="tw-group">
      <li><button type="button" className="tw-row tw-action" onClick={() => setSheet({ type: 'new-xml' })}>Bản nhạc MusicXML mới…</button></li>
      <li><button type="button" className="tw-row tw-action" onClick={() => onNewChord(id)}>Bài hợp âm mới…</button></li>
    </ul></section>}

    {manage && <ul className="tw-group tw-todo">
      {work.products.length > 0 && <li><button type="button" className="tw-row tw-action" onClick={() => setSheet({ type: 'split' })}>Tách tác phẩm…</button></li>}
      <li><button type="button" className="tw-row tw-action" onClick={() => setSheet({ type: 'merge' })}>Hợp nhất vào tác phẩm khác…</button></li>
      <li><button type="button" className="tw-row tw-action" onClick={() => setSheet({ type: 'history' })}>Lịch sử thay đổi</button></li>
      {!work.products.length && <li><button type="button" className="tw-row tw-danger" disabled={action.busy}
        onClick={() => void action.run(async () => { await updateWork(rpc, id, work.revision, fields, true); onBack() })}>Lưu trữ tác phẩm trống</button></li>}
    </ul>}
    {!sheet && action.error && <p className="tw-error" role="alert">{action.error}</p>}

    {sheet?.type === 'edit' && <Sheet title="Sửa tác phẩm" onClose={() => setSheet(null)}>
      <WorkForm initial={fields} submitLabel="Lưu" busy={action.busy} error={action.error}
        onSubmit={f => void action.run(async () => { await updateWork(rpc, id, work.revision, f); done('Đã lưu.') })} />
    </Sheet>}
    {sheet?.type === 'product' && <Sheet title={sheet.product.title} onClose={() => setSheet(null)}>
      <ul className="tw-group">
        {sheet.product.kind === 'musicxml' && publish && !sheet.product.archived && <li><button type="button" className="tw-row tw-action" onClick={() => setSheet({ type: 'version', product: sheet.product })}>Phiên bản…</button></li>}
        {sheet.product.kind === 'chord_sheet' && sheet.product.currentVersionId && !sheet.product.archived && <li><button type="button" className="tw-row tw-action" onClick={() => onEditChord(sheet.product.currentVersionId!)}>Mở trong trình soạn hợp âm</button></li>}
        <li><button type="button" className="tw-row tw-action" onClick={() => setSheet({ type: 'move', product: sheet.product })}>Chuyển sang tác phẩm khác…</button></li>
        <li><button type="button" className="tw-row tw-danger" onClick={() => setSheet({ type: 'unlink', product: sheet.product })}>Gỡ khỏi tác phẩm…</button></li>
      </ul>
    </Sheet>}
    {sheet?.type === 'new-xml' && <NewXmlSheet rpc={rpc} work={work} loadBands={loadBands} importXml={importXml} onDone={done} onClose={() => setSheet(null)} />}
    {sheet?.type === 'version' && <XmlVersionSheet rpc={rpc} product={sheet.product} onDone={done} onClose={() => setSheet(null)} />}
    {sheet?.type === 'move' && <Sheet title={`Chuyển “${sheet.product.title}” sang`} onClose={() => setSheet(null)}>
      {action.error && <p className="tw-error" role="alert">{action.error}</p>}
      <WorkPicker rpc={rpc} excludeId={id} onPick={row => void action.run(async () => { await moveProduct(rpc, sheet.product, row.workId); done(`Đã chuyển sang “${row.title}”.`) })} />
    </Sheet>}
    {sheet?.type === 'unlink' && <Sheet title="Gỡ khỏi tác phẩm" onClose={() => setSheet(null)}>
      <p className="tw-note">“{sheet.product.title}” không bị xoá; nó vào mục “Chưa xếp” để gắn lại sau.</p>
      {action.error && <p className="tw-error" role="alert">{action.error}</p>}
      <button type="button" className="tw-primary" disabled={action.busy} onClick={() => void action.run(async () => { await unlinkProduct(rpc, sheet.product); done('Đã gỡ.') })}>Gỡ</button>
    </Sheet>}
    {sheet?.type === 'split' && <Sheet title="Tách tác phẩm" onClose={() => setSheet(null)}>
      <SplitForm work={work} busy={action.busy} error={action.error} onSubmit={(f, products) => void action.run(async () => {
        const result = await splitWork(rpc, f, products)
        if (result.error) { done(`Mới chuyển được ${result.moved}/${products.length} sản phẩm: ${result.error}`); return }
        onOpenWork(result.workId)
      })} />
    </Sheet>}
    {sheet?.type === 'merge' && <MergeSheet rpc={rpc} work={work} busy={action.busy} error={action.error} onClose={() => setSheet(null)}
      onMerge={target => void action.run(async () => { await mergeWorks(rpc, id, target.workId); onOpenWork(target.workId) })} />}
    {sheet?.type === 'history' && <HistorySheet rpc={rpc} workId={id} products={work.products} loadProductNames={loadProductNames}
      onChanged={() => setReload(n => n + 1)} onClose={() => setSheet(null)} />}
  </>
}

function SplitForm({ work, busy, error, onSubmit }: { work: WorkDetail; busy: boolean; error: string; onSubmit: (f: Parameters<typeof splitWork>[1], products: WorkProduct[]) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  return <WorkForm initial={{ title: work.title, composer: work.composer ?? '', otherTitles: [], isTest: false }} busy={busy || !picked.length} error={error}
    submitLabel={picked.length ? `Tách ${picked.length} sản phẩm` : 'Chọn sản phẩm để tách'}
    onSubmit={f => onSubmit(f, work.products.filter(p => picked.includes(p.id)))}>
    <p className="tw-note">Chọn sản phẩm chuyển sang tác phẩm mới.</p>
    {work.products.map(p => <label key={p.id} className="tw-check"><input type="checkbox" checked={picked.includes(p.id)}
      onChange={e => setPicked(all => e.target.checked ? [...all, p.id] : all.filter(x => x !== p.id))} /> {p.title} <small>({KIND_LABELS[p.kind]})</small></label>)}
  </WorkForm>
}

function MergeSheet({ rpc, work, busy, error, onClose, onMerge }: { rpc: Rpc; work: WorkDetail; busy: boolean; error: string; onClose: () => void; onMerge: (target: WorkRow) => void }) {
  const [target, setTarget] = useState<WorkRow | null>(null)
  return <Sheet title="Hợp nhất tác phẩm" onClose={onClose}>
    {!target ? <WorkPicker rpc={rpc} excludeId={work.workId} onPick={setTarget} /> : <>
      <p className="tw-note">Chuyển {work.products.length} sản phẩm của “{work.title}” vào “{target.title}” ({summaryOf(target)}). Tên và tác giả giữ theo “{target.title}”. Hoàn tác được trong Lịch sử.</p>
      <ul className="tw-group">{work.products.map(p => <li key={p.id} className="tw-hist"><div className="tw-row-main"><span>{p.title}</span><small>{KIND_LABELS[p.kind]}</small></div></li>)}</ul>
      {error && <p className="tw-error" role="alert">{error}</p>}
      <button type="button" className="tw-primary" disabled={busy} onClick={() => onMerge(target)}>Hợp nhất</button>
      <button type="button" className="tw-link" onClick={() => setTarget(null)}>Chọn tác phẩm khác</button>
    </>}
  </Sheet>
}

function ProductRow({ product, extra, onOpenScore, onOpenChord }: { product: WorkProduct; extra?: Extra; onOpenScore: (id: string) => void; onOpenChord: (versionId: string) => void }) {
  const meta = [product.composer, extra?.band ? `Band: ${extra.band}` : null, extra?.version,
    product.kind === 'chord_sheet' && !product.currentVersionId ? 'Chưa có bản đã duyệt' : null, product.archived ? 'Đã gỡ' : null].filter(Boolean).join(' · ')
  const body = <span className="tw-row-main"><b>{product.title}</b><small>{meta}</small></span>
  if (product.archived) return <div className="tw-row tw-row-off">{body}</div>
  if (product.kind === 'nhipphach') return <a className="tw-row" href="/nhipphach">{body}<span className="tw-row-side">Mở Nhịp Phách</span><ExternalLink size={16} aria-hidden="true" /></a>
  const open = product.kind === 'musicxml' ? () => onOpenScore(product.id) : product.currentVersionId ? () => onOpenChord(product.currentVersionId!) : null
  return open
    ? <button type="button" className="tw-row" onClick={open}>{body}<ChevronRight size={18} aria-hidden="true" /></button>
    : <div className="tw-row tw-row-off">{body}</div>
}
