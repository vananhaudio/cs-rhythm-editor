// /thuvien/chon — MBO 03: CHÍNH màn "Tác phẩm" ở chế độ lựa chọn (nhúng trong ứng dụng khác cùng địa chỉ).
// Người chọn để DÙNG → gửi mã sản phẩm cho trang nhúng. Người chỉ XEM → mở bằng trình xem sẵn có của Thư viện.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import WorksPage from './WorksPage.tsx'
import ChordSheetView from './ChordSheetView.tsx'
import { getChordLibrary } from './chordLibrary.ts'
import { loadBandNames, loadProductNames, worksRpc } from './worksSource.ts'
import { pickParams, sendToHost } from './pick.ts'
import type { PickedProduct } from './pick.ts'
import './ThuVienPage.css'
import './ChordLibrary.css'
import './WorksPage.css'

const ScoreViewer = lazy(() => import('./ScoreViewer.tsx'))
const none = () => undefined

export default function ThuVienChonPage() {
  const params = useMemo(() => pickParams(window.location.search), [])
  const [workId, setWorkId] = useState<string | null>(null)
  const [viewing, setViewing] = useState<PickedProduct | null>(null)
  const chordLibrary = useMemo(() => getChordLibrary(), [])
  useEffect(() => { sendToHost(params.session, { action: 'ready' }) }, [params.session])
  const pick = useMemo(() => ({
    mode: params.mode, kinds: params.kinds,
    onPick: (product: PickedProduct) => {
      if (params.mode === 'dung') sendToHost(params.session, { action: 'pick', ...product })
      else if (product.kind !== 'arrangement') setViewing(product)
    },
  }), [params])

  return <div className="tv-pick" data-testid="library-pick">
    {viewing?.kind === 'chord_sheet' && viewing.versionId && <div className="thu-vien">
      <ChordSheetView library={chordLibrary} versionId={viewing.versionId} canEdit={false} onBack={() => setViewing(null)} onEdit={none} onOpenVersion={none} />
    </div>}
    {viewing?.kind === 'musicxml' && <div className="thu-vien"><Suspense fallback={<p>Đang mở bản nhạc…</p>}>
      <ScoreViewer id={viewing.productId} initial={null} canManage={false} onClose={() => setViewing(null)} onSaved={none} />
    </Suspense></div>}
    <div hidden={!!viewing}>
      <WorksPage rpc={worksRpc} chordLibrary={chordLibrary} loadBandNames={loadBandNames} loadProductNames={loadProductNames}
        pick={pick} workId={workId} onOpenWork={setWorkId} onBack={() => setWorkId(null)} onOpenScore={none} onOpenChord={none}
        loadBands={() => Promise.reject(new Error('Chế độ lựa chọn không nạp sản phẩm'))} onNewChord={none} onEditChord={none} />
    </div>
  </div>
}
