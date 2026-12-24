// /thuvien?muc=tacpham — Thư viện theo tác phẩm (MBO 01 – M4.1, chỉ xem). Mở sản phẩm bằng các trình xem sẵn có.
import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react'
import { FILTERS, KIND_LABELS, countOf, filterWorks, getWork, groupProducts, searchWorks, summaryOf, versionLabel, xmlVersionInfo } from './works.ts'
import type { KindFilter, Rpc, WorkDetail, WorkProduct, WorkRow } from './works.ts'
import type { ChordLibrary } from './chordLibrary.ts'

export type WorksPageProps = {
  rpc: Rpc
  chordLibrary: ChordLibrary
  loadBandNames: (ids: string[]) => Promise<Record<string, string>>
  workId: string | null
  onOpenWork: (id: string) => void
  onBack: () => void
  onOpenScore: (musicxmlId: string) => void
  onOpenChord: (versionId: string) => void
}

export default function WorksPage(props: WorksPageProps) {
  return <main className="tv-works">
    <div className="tw-wrap">{props.workId
      ? <WorkDetailView key={props.workId} {...props} workId={props.workId} />
      : <WorkList {...props} />}</div>
  </main>
}

function WorkList({ rpc, onOpenWork }: WorksPageProps) {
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

  const shown = useMemo(() => filterWorks(state.rows, filter), [state.rows, filter])

  return <>
    <h1 className="tw-title">Tác phẩm</h1>
    <input className="tw-search" type="search" value={query} onChange={e => setQuery(e.target.value)}
      placeholder="Tìm tên bài hoặc tác giả" aria-label="Tìm tên bài hoặc tác giả" />
    <div className="tw-segment" role="group" aria-label="Lọc theo loại sản phẩm">
      {FILTERS.map(f => <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
    </div>
    {state.status === 'loading' && <p className="tw-note" aria-live="polite">Đang tải…</p>}
    {state.status === 'error' && <p className="tw-note" role="alert">Không tải được danh sách tác phẩm. <button type="button" className="tw-link" onClick={() => setReload(n => n + 1)}>Thử lại</button></p>}
    {state.status === 'ready' && <>
      <p className="tw-count">{shown.length} tác phẩm{state.total > state.rows.length ? ` (đang hiện ${state.rows.length}/${state.total} — gõ tên để tìm)` : ''}</p>
      {shown.length > 0
        ? <ul className="tw-group">{shown.map(row => <li key={row.workId}>
          <button type="button" className="tw-row" onClick={() => onOpenWork(row.workId)}>
            <span className="tw-row-main"><b>{row.title}</b><small>{row.composer || 'Chưa ghi tác giả'}</small>
              <small>{filter === 'all' ? summaryOf(row) : `${countOf(row, filter)} ${FILTERS.find(f => f.id === filter)!.label.toLowerCase()}`}</small></span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </li>)}</ul>
        : <p className="tw-note">{state.rows.length || query ? 'Không tìm thấy tác phẩm phù hợp.' : 'Thư viện chưa có tác phẩm.'}</p>}
    </>}
  </>
}

type Extra = { version?: string | null; band?: string | null }

function WorkDetailView({ rpc, chordLibrary, loadBandNames, workId, onBack, onOpenScore, onOpenChord }: WorksPageProps & { workId: string }) {
  const [work, setWork] = useState<WorkDetail | null>(null)
  const [error, setError] = useState(false)
  const [extra, setExtra] = useState<Record<string, Extra>>({})

  useEffect(() => {
    let alive = true
    const add = (id: string, part: Extra) => { if (alive) setExtra(all => ({ ...all, [id]: { ...all[id], ...part } })) }
    getWork(rpc, workId).then(data => {
      if (!alive) return
      setWork(data)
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
  }, [rpc, chordLibrary, loadBandNames, workId])

  const back = <button type="button" className="tw-back" onClick={onBack}><ChevronLeft size={20} aria-hidden="true" />Tác phẩm</button>
  if (error) return <>{back}<p className="tw-note" role="alert">Tác phẩm này không còn khả dụng.</p></>
  if (!work) return <>{back}<p className="tw-note" aria-live="polite">Đang tải…</p></>

  const groups = groupProducts(work.products)
  return <>
    {back}
    <h1 className="tw-title">{work.title}</h1>
    <p className="tw-sub">{work.composer || 'Chưa ghi tác giả'}{work.otherTitles.length ? ` · Tên khác: ${work.otherTitles.join(', ')}` : ''}</p>
    {!groups.length && <p className="tw-note">Tác phẩm chưa có sản phẩm.</p>}
    {groups.map(group => <section key={group.kind}>
      <h2 className="tw-section">{KIND_LABELS[group.kind]}</h2>
      <ul className="tw-group">{group.items.map(product => <li key={product.id}>
        <ProductRow product={product} extra={extra[product.id]} onOpenScore={onOpenScore} onOpenChord={onOpenChord} />
      </li>)}</ul>
    </section>)}
  </>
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
