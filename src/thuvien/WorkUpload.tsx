// Nạp sản phẩm NGAY TRONG tác phẩm (MBO 01 – M4.3). Hai việc tách bạch: thêm sản phẩm MỚI ≠ thêm phiên bản.
// Không đường nào ghi đè: bản nhạc mới đi qua importMusicXml (chặn trùng tệp, kiểm Band); phiên bản đi qua music_xml_publish.
import { useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import BandOwnerField from './BandOwnerField.tsx'
import { NO_BANDS, bandChoiceProblem, bandIdOfChoice, initialBandChoice } from './libraryBands.ts'
import type { BandChoices } from './libraryBands.ts'
import { importMusicXml, prepareMusicXml } from './masterLibrary.ts'
import type { Rpc, WorkDetail, WorkProduct } from './works.ts'
import { linkProduct, listXmlVersions, publishXml, useXmlVersion } from './worksAdmin.ts'
import type { XmlVersion } from './worksAdmin.ts'
import { Sheet, useAction } from './WorkAdmin.tsx'

export type ImportXml = typeof importMusicXml

function XmlFileField({ onFile }: { onFile: (prepared: ReturnType<typeof prepareMusicXml> | null) => void }) {
  const [error, setError] = useState('')
  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    setError(''); onFile(null)
    if (!file) return
    try { onFile(prepareMusicXml(file.name, await file.text())) }
    catch (e) { setError((e as Error).message) }
  }
  return <>
    <label className="tw-field">Tệp MusicXML (.musicxml, .xml)<input type="file" accept=".musicxml,.xml" onChange={e => void choose(e)} /></label>
    {error && <p className="tw-error" role="alert">{error}</p>}
  </>
}

export function NewXmlSheet({ rpc, work, loadBands, importXml = importMusicXml, onDone, onClose }: {
  rpc: Rpc; work: WorkDetail; loadBands: () => Promise<BandChoices>; importXml?: ImportXml; onDone: (message: string) => void; onClose: () => void
}) {
  const [prepared, setPrepared] = useState<ReturnType<typeof prepareMusicXml> | null>(null)
  const [title, setTitle] = useState(work.title)
  const [composer, setComposer] = useState(work.composer ?? '')
  const [bands, setBands] = useState<BandChoices | null>(null)
  const [band, setBand] = useState('')
  const action = useAction()
  useEffect(() => {
    let alive = true
    void loadBands().catch(() => NO_BANDS).then(choices => { if (alive) { setBands(choices); setBand(initialBandChoice(choices)) } })
    return () => { alive = false }
  }, [loadBands])
  const problem = bands ? bandChoiceProblem(bands, band) : null
  return <Sheet title="Thêm bản nhạc mới" onClose={onClose}>
    <p className="tw-note">Tạo một bản nhạc riêng trong “{work.title}”, không thay bản nào. Muốn sửa bản đã có: bấm ⋯ ở bản đó.</p>
    <form onSubmit={e => {
      e.preventDefault()
      if (!prepared) return
      void action.run(async () => {
        const item = await importXml(prepared, title, composer, bandIdOfChoice(band))
        try { await linkProduct(rpc, work.workId, { kind: 'musicxml', id: item.id }) }
        catch { onDone('Đã nạp bản nhạc nhưng chưa gắn được vào tác phẩm — bản nhạc nằm trong “Chưa xếp vào tác phẩm”.'); return }
        onDone(`Đã thêm bản nhạc “${item.title}”.`)
      })
    }}>
      <XmlFileField onFile={p => { setPrepared(p); if (p?.metadata.title) setTitle(p.metadata.title) }} />
      <label className="tw-field">Tên bản nhạc<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={300} /></label>
      <label className="tw-field">Tác giả<input value={composer} onChange={e => setComposer(e.target.value)} maxLength={300} /></label>
      {bands && <BandOwnerField choices={bands} value={band} onChange={setBand} className="tw-field" />}
      {action.error && <p className="tw-error" role="alert">{action.error}</p>}
      <button type="submit" className="tw-primary" disabled={action.busy || !prepared || !title.trim() || !bands || !!problem}>{action.busy ? 'Đang nạp…' : 'Thêm bản nhạc mới'}</button>
    </form>
  </Sheet>
}

export function XmlVersionSheet({ rpc, product, onDone, onClose }: { rpc: Rpc; product: WorkProduct; onDone: (message: string) => void; onClose: () => void }) {
  const [versions, setVersions] = useState<XmlVersion[] | null>(null)
  const [prepared, setPrepared] = useState<ReturnType<typeof prepareMusicXml> | null>(null)
  const [note, setNote] = useState('')
  const action = useAction()
  useEffect(() => {
    let alive = true
    void listXmlVersions(rpc, product.id).then(v => { if (alive) setVersions(v) }).catch(() => { if (alive) setVersions([]) })
    return () => { alive = false }
  }, [rpc, product.id])
  const current = versions?.find(v => v.current)
  return <Sheet title={`Phiên bản của “${product.title}”`} onClose={onClose}>
    <p className="tw-note">Phiên bản mới thay bản đang dùng ở mọi nơi mở bản nhạc này. Các bản cũ được giữ lại và chọn lại được.</p>
    {versions === null ? <p className="tw-note">Đang tải…</p> : <ul className="tw-group">{versions.map(v => <li key={v.id} className="tw-hist">
      <div className="tw-row-main"><span>Phiên bản {v.number}{v.current ? ' · đang dùng' : ''}</span>{v.note && <small>{v.note}</small>}</div>
      {!v.current && current && <button type="button" className="tw-link" disabled={action.busy}
        onClick={() => void action.run(async () => { await useXmlVersion(rpc, product.id, v.id, current.id); onDone(`Đang dùng lại phiên bản ${v.number}.`) })}>Dùng bản này</button>}
    </li>)}</ul>}
    <form onSubmit={e => {
      e.preventDefault()
      if (!prepared || !current) return
      void action.run(async () => {
        const result = await publishXml(rpc, product.id, current.id, prepared.xml, note)
        onDone(result.created ? `Đã thêm phiên bản ${result.number}.` : 'Tệp giống hệt bản đang dùng — không tạo phiên bản mới.')
      })
    }}>
      <XmlFileField onFile={setPrepared} />
      <label className="tw-field">Ghi chú thay đổi<input value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="Không bắt buộc" /></label>
      {action.error && <p className="tw-error" role="alert">{action.error}</p>}
      <button type="submit" className="tw-primary" disabled={action.busy || !prepared || !current}>{action.busy ? 'Đang lưu…' : 'Thêm phiên bản mới'}</button>
    </form>
  </Sheet>
}
