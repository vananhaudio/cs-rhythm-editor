// Các tấm thao tác quản trị tác phẩm (MBO 01 – M4.2). Không tự đổi dữ liệu: chỉ gọi hàm trong worksAdmin.ts.
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { searchWorks, summaryOf } from './works.ts'
import type { Rpc, WorkProduct, WorkRow } from './works.ts'
import { CATEGORY_LABELS, decidePair, friendlyError, linkProduct, createAndLink, listSuggestions, listUnlinked, undoBatch, workHistory } from './worksAdmin.ts'
import type { HistoryEntry, Suggestion, Unlinked, WorkFields } from './worksAdmin.ts'

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return <div className="tw-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className="tw-sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header><h2>{title}</h2><button type="button" className="tw-link" onClick={onClose}>Đóng</button></header>
      {children}
    </div>
  </div>
}

/** Chạy một thao tác ghi: khoá nút khi đang chạy, báo lỗi dễ hiểu. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError('')
    try { await action() } catch (e) { setError(friendlyError((e as Error).message)) } finally { setBusy(false) }
  }
  return { busy, error, run }
}

export function WorkForm({ initial, submitLabel, busy, error, onSubmit, children }: {
  initial: WorkFields; submitLabel: string; busy: boolean; error: string; onSubmit: (f: WorkFields) => void; children?: ReactNode
}) {
  const [title, setTitle] = useState(initial.title)
  const [composer, setComposer] = useState(initial.composer)
  const [other, setOther] = useState(initial.otherTitles.join('; '))
  const [isTest, setTest] = useState(initial.isTest)
  return <form onSubmit={e => { e.preventDefault(); onSubmit({ title, composer, otherTitles: other.split(';'), isTest }) }}>
    {children}
    <label className="tw-field">Tên tác phẩm<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={300} /></label>
    <label className="tw-field">Tác giả<input value={composer} onChange={e => setComposer(e.target.value)} maxLength={300} placeholder="Để trống nếu chưa biết" /></label>
    <label className="tw-field">Tên khác<input value={other} onChange={e => setOther(e.target.value)} placeholder="Cách nhau bằng dấu ;" /></label>
    <label className="tw-check"><input type="checkbox" checked={isTest} onChange={e => setTest(e.target.checked)} /> Tác phẩm thử nghiệm</label>
    {error && <p className="tw-error" role="alert">{error}</p>}
    <button type="submit" className="tw-primary" disabled={busy || !title.trim()}>{busy ? 'Đang lưu…' : submitLabel}</button>
  </form>
}

/** Chọn một tác phẩm đích (tìm không dấu trên máy chủ). */
export function WorkPicker({ rpc, excludeId, onPick }: { rpc: Rpc; excludeId?: string; onPick: (row: WorkRow) => void }) {
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<WorkRow[] | null>(null)
  useEffect(() => {
    let alive = true
    const timer = setTimeout(() => { void searchWorks(rpc, query).then(r => { if (alive) setRows(r.rows) }).catch(() => { if (alive) setRows([]) }) }, query ? 250 : 0)
    return () => { alive = false; clearTimeout(timer) }
  }, [rpc, query])
  const shown = (rows ?? []).filter(r => r.workId !== excludeId)
  return <>
    <input className="tw-search" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Tìm tác phẩm đích" aria-label="Tìm tác phẩm đích" />
    {rows === null ? <p className="tw-note">Đang tải…</p> : !shown.length ? <p className="tw-note">Không tìm thấy tác phẩm.</p>
      : <ul className="tw-group tw-pick">{shown.map(row => <li key={row.workId}><button type="button" className="tw-row" onClick={() => onPick(row)}>
        <span className="tw-row-main"><b>{row.title}</b><small>{row.composer || 'Chưa ghi tác giả'} · {summaryOf(row)}</small></span></button></li>)}</ul>}
  </>
}

export function HistorySheet({ rpc, workId, products, loadProductNames, onChanged, onClose }: {
  rpc: Rpc; workId: string; products: WorkProduct[]; loadProductNames: () => Promise<Record<string, string>>; onChanged: () => void; onClose: () => void
}) {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  const [reload, setReload] = useState(0)
  const [confirm, setConfirm] = useState<number | null>(null)
  const action = useAction()
  useEffect(() => {
    let alive = true
    void loadProductNames().catch(() => ({}) as Record<string, string>)
      .then(names => workHistory(rpc, workId, { ...names, ...Object.fromEntries(products.map(p => [p.id, p.title])) }))
      .then(list => { if (alive) setEntries(list) }).catch(() => { if (alive) setEntries([]) })
    return () => { alive = false }
  }, [rpc, workId, products, loadProductNames, reload])
  return <Sheet title="Lịch sử thay đổi" onClose={onClose}>
    {action.error && <p className="tw-error" role="alert">{action.error}</p>}
    {entries === null ? <p className="tw-note">Đang tải…</p> : !entries.length ? <p className="tw-note">Chưa có thay đổi.</p>
      : <ul className="tw-group">{entries.map(entry => <li key={entry.batch} className="tw-hist">
        <div className="tw-row-main"><small>{new Date(entry.at).toLocaleString('vi-VN')}{entry.setup ? ' · Thiết lập ban đầu' : ''}</small>
          {entry.lines.map((line, i) => <span key={i}>{line}</span>)}</div>
        {entry.canUndo && <button type="button" className="tw-link" disabled={action.busy}
          onClick={() => confirm === entry.batch
            ? void action.run(async () => { await undoBatch(rpc, entry.batch); setConfirm(null); setReload(n => n + 1); onChanged() })
            : setConfirm(entry.batch)}>{confirm === entry.batch ? 'Bấm lần nữa để hoàn tác' : 'Hoàn tác'}</button>}
      </li>)}</ul>}
  </Sheet>
}

/** Sản phẩm chưa thuộc tác phẩm nào (vd vừa nạp mới). Nhịp Phách chưa có trong hàng chờ (cần bổ sung ở máy chủ). */
export function QueueSheet({ rpc, onChanged, onClose }: { rpc: Rpc; onChanged: () => void; onClose: () => void }) {
  const [items, setItems] = useState<Unlinked[] | null>(null)
  const [picking, setPicking] = useState<Unlinked | null>(null)
  const [reload, setReload] = useState(0)
  const action = useAction()
  useEffect(() => {
    let alive = true
    void listUnlinked(rpc).then(list => { if (alive) setItems(list) }).catch(() => { if (alive) setItems([]) })
    return () => { alive = false }
  }, [rpc, reload])
  const done = () => { setPicking(null); setReload(n => n + 1); onChanged() }
  return <Sheet title={picking ? `Thêm “${picking.title}” vào` : 'Chưa xếp vào tác phẩm'} onClose={picking ? () => setPicking(null) : onClose}>
    {action.error && <p className="tw-error" role="alert">{action.error}</p>}
    {picking ? <WorkPicker rpc={rpc} onPick={row => void action.run(async () => { await linkProduct(rpc, row.workId, picking); done() })} />
      : items === null ? <p className="tw-note">Đang tải…</p> : !items.length ? <p className="tw-note">Không còn sản phẩm nào chờ xếp.</p>
        : <ul className="tw-group">{items.map(item => <li key={item.id} className="tw-hist">
          <div className="tw-row-main"><span>{item.title}</span><small>{item.kind === 'musicxml' ? 'Bản nhạc' : 'Hợp âm'} · {item.composer || 'Chưa ghi tác giả'}</small></div>
          <button type="button" className="tw-link" disabled={action.busy} onClick={() => setPicking(item)}>Chọn tác phẩm</button>
          <button type="button" className="tw-link" disabled={action.busy} onClick={() => void action.run(async () => {
            await createAndLink(rpc, { title: item.title, composer: item.composer ?? '', otherTitles: [], isTest: false }, item); done()
          })}>Tạo mới</button>
        </li>)}</ul>}
  </Sheet>
}

export function SuggestionSheet({ rpc, onOpenWork, onClose, onChanged }: { rpc: Rpc; onOpenWork: (id: string) => void; onClose: () => void; onChanged: () => void }) {
  const [pairs, setPairs] = useState<Suggestion[] | null>(null)
  const [reload, setReload] = useState(0)
  const action = useAction()
  useEffect(() => {
    let alive = true
    void listSuggestions(rpc).then(list => { if (alive) setPairs(list) }).catch(() => { if (alive) setPairs([]) })
    return () => { alive = false }
  }, [rpc, reload])
  const side = (s: Suggestion['a']) => <button type="button" className="tw-row" disabled={!s.workId} onClick={() => s.workId && onOpenWork(s.workId)}>
    <span className="tw-row-main"><b>{s.title}</b><small>{s.kind === 'musicxml' ? 'Bản nhạc' : 'Hợp âm'} · {s.composer || 'Chưa ghi tác giả'}</small></span></button>
  return <Sheet title="Gợi ý trùng" onClose={onClose}>
    <p className="tw-note">Nếu đúng là một bài: mở một tác phẩm rồi bấm “Hợp nhất”. Nếu không: đánh dấu để khỏi gợi ý lại.</p>
    {action.error && <p className="tw-error" role="alert">{action.error}</p>}
    {pairs === null ? <p className="tw-note">Đang tải…</p> : !pairs.length ? <p className="tw-note">Không còn gợi ý.</p>
      : pairs.map(p => <div key={p.a.id + p.b.id} className="tw-group tw-pair">
        <p className="tw-count">{CATEGORY_LABELS[p.category] ?? p.category}</p>{side(p.a)}{side(p.b)}
        <div className="tw-actions">
          <button type="button" className="tw-link" disabled={action.busy} onClick={() => void action.run(async () => { await decidePair(rpc, p.a, p.b, 'different'); setReload(n => n + 1); onChanged() })}>Hai bài khác nhau</button>
          <button type="button" className="tw-link" disabled={action.busy} onClick={() => void action.run(async () => { await decidePair(rpc, p.a, p.b, 'unsure'); setReload(n => n + 1); onChanged() })}>Chưa chắc, ẩn đi</button>
        </div>
      </div>)}
  </Sheet>
}
