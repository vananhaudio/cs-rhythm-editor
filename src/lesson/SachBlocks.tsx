// Khối minh hoạ cho giáo trình trình bày như trang sách (Đệm hát 2 · Buổi 1): ảnh trống, chấm Bùm/Chát, nút nghe.
import { useEffect, useId, useRef, useState } from 'react'
import YouTubeLesson, { getYouTubeId } from '../video/YouTubeLesson'
import { parseChordLine } from '../thuvien/chordText'

const MAU = { bum: '#3979BD', chat: '#E9A023', hihat: '#45977B' }
const AN_TOAN = /^(https:\/\/|tai-nguyen\/)/

/** **đậm** và *nghiêng* */
export function RichText({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((s, i) => (!(i % 2) ? s
    : s.startsWith('**') ? <strong key={i}>{s.slice(2, -2)}</strong> : <em key={i}>{s.slice(1, -1)}</em>))}</>
}

export function DrumPhotos({ items, credit, rong }: { items: { src: string; alt: string; dot: 'bum' | 'chat' | 'hihat'; name: string }[]; credit?: string; rong?: boolean }) {
  return (
    <figure className={rong ? 'lsn-drums is-rong' : 'lsn-drums'}>
      <div>
        {items.map((it) => (
          <div key={it.name} className="lsn-drum">
            {AN_TOAN.test(it.src) && <img src={it.src} alt={it.alt} />}
            {!rong && <span>{it.dot === 'hihat' ? <b className="lsn-x" style={{ color: MAU.hihat }} aria-hidden="true">×</b> : <i style={{ background: MAU[it.dot] }} />}{it.name}</span>}
          </div>
        ))}
      </div>
      {credit && <figcaption>{credit}</figcaption>}
    </figure>
  )
}

export function ListenButton({ label, src }: { label: string; src: string }) {
  const ref = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  useEffect(() => () => { ref.current?.pause() }, [])
  const toggle = () => {
    let a = ref.current
    if (!a) { a = ref.current = new Audio(src); a.onended = () => setPlaying(false); a.onpause = () => setPlaying(false) }
    if (playing) { a.pause(); a.currentTime = 0; return }
    document.dispatchEvent(new CustomEvent('lsn-listen', { detail: a }))
    a.currentTime = 0
    a.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }
  // bấm nút khác thì tiếng đang phát dừng lại
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail !== ref.current) ref.current?.pause() }
    document.addEventListener('lsn-listen', on)
    return () => document.removeEventListener('lsn-listen', on)
  }, [])
  if (!AN_TOAN.test(src)) return null
  return <button type="button" className="lsn-listen no-print" onClick={toggle}>{playing ? '■ Dừng' : `▶ ${label}`}</button>
}

/** Bản thu YouTube phát ngay trong bài. Chỉ tải trình phát khi người học bấm nghe; mỗi lúc một nguồn tiếng. */
export function SongPlayer({ url, title, label }: { url: string; title: string; label: string }) {
  const me = useId()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail !== me) setOpen(false) }
    document.addEventListener('lsn-listen', on)
    return () => document.removeEventListener('lsn-listen', on)
  }, [me])
  if (!getYouTubeId(url)) return null
  const toggle = () => {
    if (!open) document.dispatchEvent(new CustomEvent('lsn-listen', { detail: me }))
    setOpen(!open)
  }
  return (
    <>
      <button type="button" className="lsn-st-dlbtn lsn-song-btn no-print" aria-expanded={open} onClick={toggle}>{open ? '■ Đóng trình phát' : `▶ ${label}`}</button>
      {open && <div className="lsn-song no-print"><YouTubeLesson url={url} title={title} autoplay style={{ width: '100%' }} /></div>}
    </>
  )
}

export function DotBar({ alt, kick, snare, say }: { alt: string; kick: number[]; snare: number[]; say?: string }) {
  const x = (p: number) => 66 + p * 68   // 1 phách = 68 đơn vị: khoảng cách giữa hai chấm đúng bằng khoảng cách thời gian
  return (
    <figure className="lsn-dots">
      <svg viewBox="0 0 340 126" role="img" aria-label={alt}>
        {[0, 1, 2, 3].map((p) => <g key={p}><line x1={x(p)} x2={x(p)} y1={24} y2={116} /><text x={x(p)} y={14} textAnchor="middle">{p + 1}</text></g>)}
        <text x={4} y={53} fill={MAU.chat}>Chát</text>
        <text x={4} y={97} fill={MAU.bum}>Bùm</text>
        {snare.map((p) => <circle key={p} cx={x(p)} cy={48} r={8.5} fill={MAU.chat} />)}
        {kick.map((p) => <circle key={p} cx={x(p)} cy={92} r={8.5} fill={MAU.bum} />)}
      </svg>
      {say && <figcaption>{say}</figcaption>}
    </figure>
  )
}


/** Bản lời + hợp âm như trang hợp âm: hợp âm đứng TRÊN chữ nó thuộc về; mỗi phần một vạch màu nhẹ, ký hiệu A / B / A′ bên cạnh. */
export function ChordSheet({ title, note, an, parts, listen }: { title?: string; note?: string; an?: boolean
  parts: { tag: string; name: string; tone: 0 | 1 | 2 | 3; lines: string[]; listen?: string }[]; listen?: { label: string; src: string } }) {
  return (
    <figure className="lsn-cs">
      {title && <figcaption className="lsn-cs-t">{title}</figcaption>}
      {listen && <ListenButton label={listen.label} src={listen.src} />}
      {parts.map((pt, i) => (
        <section key={i} className={`lsn-cs-part t${pt.tone}`}>
          <header>
            {!an && pt.tag && <b className="lsn-cs-tag" aria-label={`Phần ${pt.tag}`}>{pt.tag}</b>}
            <span>{pt.name}</span>
            {pt.listen && <ListenButton label="Nghe" src={pt.listen} />}
          </header>
          <div className="lsn-cs-lines">
            {pt.lines.map((ln, k) => (
              <p key={k} className="lsn-cs-line">{parseChordLine(ln).map((sg, q) => (
                <span key={q} className="lsn-cs-seg"><span className="lsn-cs-ch">{sg.chord ?? '\u00a0'}</span><span className="lsn-cs-ly">{sg.text || '\u00a0'}</span></span>))}</p>
            ))}
          </div>
        </section>
      ))}
      {note && <figcaption className="lsn-cs-n">{note}</figcaption>}
    </figure>
  )
}

export const SACH_CSS = `
.lsn-sach{background:#fff;border:1px solid #E4E0F0;border-radius:16px;padding:8px 0 14px;margin:0 0 16px;}
.lsn-sach .lsn-block.is-sach{border:none;border-radius:0;margin:0;box-shadow:none;padding:6px 20px;background:transparent;}
.lsn-sach .lsn-score{border:none;}
@media print{.lsn-sach{border:none;}}
.is-sach h2{font-size:21px;margin-top:18px;}
.is-sach .lsn-st-p,.is-sach .lsn-st-list{font-size:17px;line-height:1.75;color:#1D1930;}
.is-sach .lsn-st-table{font-size:16px;}
.is-sach .lsn-tag{margin-top:8px;}
.lsn-drums{margin:14px 0;text-align:center;}
.lsn-drums>div{display:grid;grid-template-columns:1fr 1fr;gap:12px;max-width:520px;margin:0 auto;}
.lsn-drums>div:has(>.lsn-drum:only-child){grid-template-columns:minmax(0,460px);justify-content:center;}
.lsn-drums>div:has(>.lsn-drum:only-child) img{max-width:460px;}
.lsn-drum{display:flex;flex-direction:column;align-items:center;gap:6px;background:#fff;}
.lsn-drum img{width:100%;max-width:230px;aspect-ratio:1;object-fit:contain;}
.lsn-drum span{display:flex;align-items:center;gap:8px;font-weight:700;font-size:17px;}
.lsn-drum i{width:18px;height:18px;border-radius:50%;display:inline-block;}
.lsn-drum .lsn-x{width:18px;text-align:center;font-size:34px;line-height:18px;font-weight:700;display:inline-block;}
.lsn-drums.is-rong>div{display:block;max-width:none;}
.lsn-drums.is-rong>div>.lsn-drum>img{display:block;width:100%;max-width:100%;height:auto;aspect-ratio:auto;}
@media (max-width:640px){.lsn-drums.is-rong{margin-left:-20px;margin-right:-20px;}}
.lsn-drums figcaption{font-size:11px;color:#8A859C;margin-top:6px;}
.lsn-dots{margin:14px auto;max-width:520px;text-align:center;}
.lsn-dots svg{width:100%;height:auto;display:block;}
.lsn-dots line{stroke:#E4E0F0;stroke-width:1.5;}
.lsn-dots text{font-size:13px;font-weight:700;font-family:inherit;}
.lsn-dots figcaption{font-size:19px;font-weight:700;margin-top:6px;}
.lsn-song-btn{border:none;cursor:pointer;font-family:inherit;min-height:44px;}
.lsn-song{max-width:480px;margin:10px auto 0;border-radius:12px;overflow:hidden;}
.lsn-cs{margin:14px 0;}
.lsn-cs-t{font-weight:700;font-size:17px;margin:0 0 4px;}
.lsn-cs-n{font-size:14px;color:#5B5670;margin-top:6px;line-height:1.5;}
.lsn-cs-part{border-left:6px solid var(--cs,#CFC9E6);background:var(--csbg,#F8F7FC);border-radius:10px;padding:8px 12px 8px 10px;margin:10px 0;}
.lsn-cs-part.t0{--cs:#6D83C8;--csbg:#F2F5FC;}.lsn-cs-part.t1{--cs:#E0A33A;--csbg:#FCF7EC;}.lsn-cs-part.t2{--cs:#58A07F;--csbg:#F1F8F4;}.lsn-cs-part.t3{--cs:#B876B8;--csbg:#FAF3FA;}
.lsn-cs-part header{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-weight:700;font-size:15px;color:#3A3550;margin-bottom:2px;}
.lsn-cs-part header .lsn-listen{margin:0 0 0 auto;min-height:36px;padding:0 14px;font-size:14px;}
.lsn-cs-tag{display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:30px;padding:0 6px;border-radius:15px;background:var(--cs);color:#fff;font-size:16px;}
.lsn-cs-line{margin:4px 0;line-height:1;display:flex;flex-wrap:wrap;align-items:flex-end;}
.lsn-cs-seg{display:inline-flex;flex-direction:column;}
.lsn-cs-ch{font-weight:700;font-size:14px;color:#B3261E;min-height:18px;padding-right:3px;line-height:18px;}
.lsn-cs-ly{font-size:16px;line-height:1.5;color:#1D1930;white-space:pre;}
@media(max-width:480px){.lsn-cs-ly{font-size:15px;}.lsn-cs-ch{font-size:13px;}.lsn-cs-part{padding-right:8px;}}
@media print{.lsn-cs-part .lsn-listen{display:none;}}
.lsn-listen{display:block;margin:12px auto;min-height:48px;padding:0 24px;border-radius:999px;border:2px solid #4338CA;background:#fff;color:#4338CA;font-family:inherit;font-weight:700;font-size:17px;cursor:pointer;}
`
