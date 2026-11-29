/// <reference path="../musicxml-beats/renderer/verovio.d.ts" />
// (khai báo kiểu Verovio: mọi cấu hình kiểm kiểu nạp LessonDocument đều kéo theo bộ khắc)
// Bản nhạc trong bài học CÓ SỐ PHÁCH ĐỎ NGAY TRÊN LỜI (khối `score` có trường beatXml; đệm thành khuông thứ hai).
// KHÔNG tính phách hay khắc nhạc lại: dùng đúng bộ khắc của công cụ Nhịp phách (createAnnotatedScoreRenderer),
// tải khi cần và hiện bằng <img> như ScoreViewer của Thư viện. Lỗi → trả về khối AlphaTab sẵn có (fallback).
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { DEFAULT_SCORE_SETTINGS } from '../musicxml-beats/renderer/types.ts'
import type { ScorePage } from '../musicxml-beats/renderer/types.ts'
import { pageSrc } from '../thuvien/viewScore.ts'

/** Bề rộng trang khắc theo bề rộng khung: khung hẹp → trang hẹp → ít ô mỗi dòng, chữ giữ cỡ đọc được. */
export const beatPageWidth = (px: number) => Math.round(Math.min(2100, Math.max(850, px * 2.5)))

export default function LessonBeatScore({ xml, label, fallback }: { xml: string; label: string; fallback: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [pages, setPages] = useState<ScorePage[] | null>(null)
  const [info, setInfo] = useState({ beats: 0, ms: 0 })
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = box.current
    if (!el) return
    // bậc 40px: xoay máy / đổi cỡ thật mới khắc lại, rung vài pixel thì không
    const read = () => setWidth(Math.round(el.clientWidth / 40) * 40)
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [failed])

  useEffect(() => {
    if (!width) return
    let active = true
    let destroy: (() => void) | undefined
    ;(async () => {
      try {
        const started = performance.now()
        const { createAnnotatedScoreRenderer } = await import('../musicxml-beats/renderer/verovioAdapter.ts')
        const renderer = await createAnnotatedScoreRenderer()
        destroy = () => renderer.destroy()
        if (!active) return destroy()
        // Bản có KHUÔNG ĐỆM (khuông 2): số phách chỉ gắn ở khuông giai điệu, nới hai khuông cho ngoặc liên ba khỏi đè lời
        const dem = xml.includes('<staves>2</staves>')
        const haiLoi = /<lyric\b[^>]*\bnumber="2"/.test(xml) // lời 2 cần thêm chỗ, nếu không đè ngoặc liên ba của khuông đệm
        const result = renderer.render(xml, {
          ...DEFAULT_SCORE_SETTINGS,
          ...(dem ? { beatStaves: ['1'] } : {}),
          sizePt: 9,
          beatPlacement: 'above-lyrics',
          layoutOverrides: {
            pageWidth: beatPageWidth(width), pageHeight: 60000, adjustPageHeight: true, breaks: 'auto',
            header: 'none', footer: 'none', pageMarginTop: 40, pageMarginBottom: 40, pageMarginLeft: 40, pageMarginRight: 40,
            mnumInterval: 1, // số ô GỐC ở mọi ô, để dò với bản phôi toàn bài
            lyricWordSpace: 2.4, // lời dày (chùm ba) không dính nhau
            ...(dem ? { spacingStaff: haiLoi ? 34 : 28 } : {}),
          },
        })
        if (!active) return
        setInfo({ beats: result.anchors.length, ms: Math.round(performance.now() - started) })
        setPages(result.pages)
      } catch (error) {
        console.error('LessonBeatScore', error)
        if (active) setFailed(true)
      }
    })()
    return () => { active = false; destroy?.() }
  }, [xml, width])

  if (failed) return <>{fallback}</>
  return (
    <div ref={box} className="lsn-score lsn-beat-score" data-beats={info.beats} data-ms={info.ms} aria-busy={!pages}>
      {!pages && <div className="lsn-score-msg">Đang dựng bản nhạc…</div>}
      {pages?.map((p) => <img key={p.number} src={pageSrc(p.svg)} alt={label} style={{ display: 'block', width: '100%', aspectRatio: `${p.width} / ${p.height}` }} />)}
    </div>
  )
}
