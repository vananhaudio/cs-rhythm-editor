// ── LessonDocument — khuôn tài liệu học dùng chung cho CẢ 24 buổi SOLO-01 ──
// Nhận một LessonDoc (dữ liệu) → dựng trang giáo trình: web/app + in A4.
// Nhận diện Class: cream #F7F5FC, indigo #4338CA, Be Vietnam Pro (index.html đã nạp font).
// Section nào không có trong doc.sections thì đơn giản là không hiện.
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { ScoreKey } from '../share/shareNoteApi'
import RegionLayer, { RegionHighlight } from './RegionLayer'
import { leafKey, splitForMark, studyCompact, studySubsection, type TextAnchor } from '../share/textAnchor'
import { splitByRanges } from '../share/regionAnchor'
import { ScoreShareSlot } from './scoreShareSlot'
import TextSelectionLayer from './TextSelectionLayer'
import type { CheckpointQuiz, CheckpointSection, LessonDoc, LessonSection, StudyBlock } from './lessonTypes'
import { checkpointAcceptsLabel, quizOf } from './checkpoint'
import { CheckpointSlot } from './checkpointSlot'
import { exportLessonPdf } from './lessonPdf'
import FretboardMap from './FretboardMap'
import { findVisual } from './regionVisual'
import ZoomFrame from './ZoomFrame'
import LessonScore from './LessonScore'
import { NEED_UPDATE_TEXT } from './rendererLevel'
import { ChordSheet, DotBar, DrumPhotos, ListenButton, RichText, SongPlayer, SACH_CSS } from './SachBlocks'
import YouTubeLesson from '../video/YouTubeLesson'
import { StrumSectionBlock, FlowSectionBlock } from './StrumSections'
const LessonBeatScore = lazy(() => import('./LessonBeatScore'))

const P = {
  bg: '#F7F5FC', surface: '#FFFFFF', ink: '#1D1930', inkSoft: '#3E3952', inkFaint: '#6A6580',
  purple: '#4338CA', purpleDark: '#352BA3', purpleTint: '#EDEBFB',
  line: '#E4E0F0', honey: '#A85F0E', honeyTint: '#FBF3E6',
}

function Block({ label, title, children, sub, sach }:
  { label?: string; title: string; sub?: string; children: React.ReactNode; sach?: boolean }) {
  return (
    <section className={sach ? 'lsn-block is-sach' : 'lsn-block'}>
      <header className="lsn-block-h">
        {label && <span className="lsn-tag">{label}</span>}
        {title && <h2>{title}</h2>}
        {sub && <p className="lsn-sub">{sub}</p>}
      </header>
      {children}
    </section>
  )
}

/** Chia sẻ VÙNG VĂN BẢN (Contextual Share V2): `select` = trang Buổi cho phép chọn (mỗi lá gắn data-tp để lớp chọn đổi vùng chọn → điểm mã);
 *  `focus` = lá + khoảng điểm mã cần tô (đã được server xác nhận và client kiểm băm). Không có provider ⇒ lá in thẳng chuỗi như cũ (không đổi bản in / PDF / trang công khai). */
export type TextLeafView = { select?: boolean; focus?: TextAnchor | null; marks?: Map<string, [number, number][]> }
const TextLeafCtx = createContext<TextLeafView>({})
/** Một LÁ văn bản. Chuỗi nguồn được in NGUYÊN VĂN (không trim); lá được tô chia thành [trước][<mark>][sau] — tổng nối lại bằng đúng chuỗi nguồn. */
function T({ si, path, text }: { si: number; path: (string | number)[]; text: string }) {
  const v = useContext(TextLeafCtx)
  const p = path.map(String)
  const hit = !!v.focus && v.focus.section === si && v.focus.path.join('.') === p.join('.')
  // V3.1 (khung ngữ cảnh của vùng khoanh): tô ĐÚNG các đoạn đã khoanh trong lá; đoạn không khớp chuỗi nguồn ⇒ không tô gì (fail-closed)
  const rg = v.marks?.get(leafKey(si, p))
  if (rg) {
    const segs = splitByRanges(text, rg)
    return <>{segs ? segs.map((g, k) => g.hl ? <mark key={k} className="lsn-text-hl" data-testid="region-mark">{g.t}</mark> : <span key={k}>{g.t}</span>) : text}</>
  }
  if (!v.select && !hit) return <>{text}</>
  const parts = hit && v.focus ? splitForMark(text, v.focus.from, v.focus.to) : null
  const inner = parts ? <>{parts[0]}<mark className="lsn-text-hl" data-testid="text-focus">{parts[1]}</mark>{parts[2]}</> : text
  return v.select ? <span className="lsn-leaf" data-tp={leafKey(si, p)}>{inner}</span> : <>{inner}</>
}

/** Chế độ KHUNG NGỮ CẢNH (Contextual Share): cùng renderer, chỉ thay LessonScore của đúng bản nhạc đã chia sẻ bằng `node` và lược các phần không thuộc khung.
 *  V2 văn bản: `text` = neo; khối `study` chỉ dựng cửa sổ (gọn: tiêu đề + khối chứa lá + khối phụ thuộc; đầy đủ: cả tiểu mục) — các loại khối còn lại dựng nguyên khối. */
export type ContextRender = { key?: ScoreKey; node?: ReactNode; text?: TextAnchor; expanded?: boolean; blocksAt?: number[] }
/** Phần ngữ cảnh sư phạm ĐI SAU / BÊN CẠNH bản nhạc (chú thích marks, guidance, ghi chú, danh sách dự kiến, trạng thái chờ): hiện ở trang giáo trình gốc, ẩn ở khung mặc định, hiện khi "Xem thêm ngữ cảnh". */
const showMore = (c: ContextRender | undefined) => !c || !!c.expanded
const ctxHit = (c: ContextRender | undefined, i: number, path: ScoreKey['path']) => !!c && !!c.key && c.key.section === i && c.key.path.join('.') === path.join('.')

function renderSection(s: LessonSection, i: number, ctx?: ContextRender) {
  switch (s.kind) {
    case 'objectives':
      return (
        <section key={i} className="lsn-goals lsn-block">
          <h2>{s.title ?? 'Sau buổi này học viên làm được'}</h2>
          <ol>{s.items.map((t, k) => <li key={k}><T si={i} path={['items', k]} text={t} /></li>)}</ol>
        </section>
      )

    case 'recap':
      return (
        <section key={i} className="lsn-recap lsn-block">
          <h2>{s.title}</h2>
          <div className="lsn-recap-grid">
            {s.steps.map((st, k) => (
              <div key={k} className="lsn-recap-step">
                <b>{st.label}</b>
                <ul>{st.items.map((t, j) => <li key={j}><T si={i} path={['steps', k, 'items', j]} text={t} /></li>)}</ul>
              </div>
            ))}
          </div>
          {s.message && <p className="lsn-recap-msg">{s.message}</p>}
        </section>
      )

    case 'layers':
      return (
        <Block key={i} label="Chồng lớp" title={s.title} sub={s.lead}>
          <div className="lsn-layers">
            {s.layers.map((ly, k) => (ctx && !ctxHit(ctx, i, ['layers', String(k), 'tex'])) ? null : (
              <div key={k} className={`lsn-layer${ly.current ? ' is-current' : ''}`}>
                <div className="lsn-layer-h">
                  <span className="lsn-layer-no">{ly.label}</span>
                  <b>{ly.what}</b>
                </div>
                {/* mỗi dòng MỘT ô nhịp: ba tầng xếp thẳng hàng nhau, và ô nhịp dày nốt
                    cũng không bị bóp đến mức lời chồng lên chữ */}
                {ctx ? ctx.node : <LessonScore tex={ly.tex} barsPerRow={1} zoomable={false} shareKey={{ section: i, path: ['layers', String(k), 'tex'] }} />}
              </div>
            ))}
          </div>
          {showMore(ctx) && s.note && <p className="lsn-legend">{s.note}</p>}
        </Block>
      )

    case 'note':
      return (
        <aside key={i} className="lsn-note lsn-block">
          {s.title && <strong>{s.title}</strong>}
          <p><T si={i} path={['text']} text={s.text} /></p>
        </aside>
      )

    case 'strum':
      return <StrumSectionBlock key={i} s={s} />

    case 'flow':
      return <FlowSectionBlock key={i} s={s} />

    case 'fretboard':
      return (
        <Block key={i} label="Bản đồ" title={s.title} sub={s.lead}>
          <ZoomFrame hint="Vuốt ngang để xem hết cần đàn, hoặc bấm “Xem lớn”.">
            <FretboardMap frets={s.frets} zones={s.zones} dots={s.dots} />
          </ZoomFrame>
          <div className="lsn-zone-legend">
            {s.zones.map(z => (
              <div key={z.no} className="lsn-zone-item">
                <span className="lsn-zone-chip" style={{ background: z.color }} />
                <div>
                  <b>{z.label}</b>
                  {z.hint && <span> — {z.hint}</span>}
                </div>
              </div>
            ))}
          </div>
          {s.legend && <p className="lsn-legend">{s.legend.join('  ·  ')}</p>}
        </Block>
      )

    case 'score':
      return (
        <Block key={i} label={s.subtitle} title={s.title} sub={s.lead} sach={s.sach}>
          {s.tempo && <div className="lsn-tempo">{s.tempo}</div>}
          {ctx ? ctx.node : s.beatXml
            ? <Suspense fallback={<div className="lsn-score-msg">Đang dựng bản nhạc…</div>}>
                <LessonBeatScore xml={s.beatXml} label={`${s.title} — có số phách`} fallback={<LessonScore tex={s.tex} shareKey={{ section: i, path: ['tex'] }} />} />
              </Suspense>
            : <LessonScore tex={s.tex} zoomable={!s.tex.startsWith('// mau-bum-chat')} shareKey={{ section: i, path: ['tex'] }} />}
          {showMore(ctx) && s.marks && s.marks.length > 0 && (
            <div className="lsn-marks">
              {s.marks.map((m, k) => (
                <span key={k} className="lsn-mark"><b>{m.at}</b> {m.text}</span>
              ))}
            </div>
          )}
          {showMore(ctx) && s.guidance && <ul className="lsn-guide">{s.guidance.map((g, k) => <li key={k}>{g}</li>)}</ul>}
        </Block>
      )

    case 'video':
      return (
        <Block key={i} label={s.duration ? `Ôn nhanh · ${s.duration}` : 'Ôn nhanh'} title={s.title} sub={s.note}>
          {/* Bản in/PDF bỏ player và KHÔNG in link: PDF có thể được chuyển tay, link Unlisted không được lộ theo */}
          <div className="no-print"><YouTubeLesson url={s.url} title={s.title} style={{ width: '100%' }} /></div>
        </Block>
      )

    case 'repertoire':
      return (
        <Block key={i} label="Tác phẩm" title={s.title}>
          <div className="lsn-rep">
            {showMore(ctx) && (
              <div className="lsn-rep-list">
                <b>Dự kiến:</b> {s.candidates.join(' · ')}
              </div>
            )}
            {s.pieces?.map((w, k) => (ctx && !ctxHit(ctx, i, ['pieces', String(k), 'tex'])) ? null : (
              <div key={k} className="lsn-piece">
                <div className="lsn-piece-h">
                  <h3>{w.title}</h3>
                  {w.composer && <span className="lsn-piece-by">{w.composer}</span>}
                </div>
                {w.note && <p className="lsn-piece-note">{w.note}</p>}
                {w.tempo && <div className="lsn-tempo">{w.tempo}</div>}
                {ctx ? ctx.node : <LessonScore tex={w.tex} barsPerRow={w.barsPerRow ?? 4} shareKey={{ section: i, path: ['pieces', String(k), 'tex'] }} />}
                {showMore(ctx) && w.marks && w.marks.length > 0 && (
                  <div className="lsn-marks">
                    {w.marks.map((mk, j) => <span key={j} className="lsn-mark"><b>{mk.at}</b> {mk.text}</span>)}
                  </div>
                )}
                {showMore(ctx) && w.guidance && <ul className="lsn-guide">{w.guidance.map((g, j) => <li key={j}>{g}</li>)}</ul>}
              </div>
            ))}
            {/* tệp tải về (assets) là thao tác tương tác: KHÔNG đưa vào khung; đường về nguồn = nút "Mở trong giáo trình" */}
            {ctx ? (!ctx.expanded || s.status !== 'pending' ? null : (
              <div className="lsn-pending">
                {s.pendingText ?? 'Tác phẩm Buổi 01 – chờ giáo viên cung cấp MusicXML/PDF/TAB.'}
              </div>
            )) : s.status === 'pending' ? (
              <div className="lsn-pending">
                {s.pendingText ?? 'Tác phẩm Buổi 01 – chờ giáo viên cung cấp MusicXML/PDF/TAB.'}
              </div>
            ) : (
              <div className="lsn-assets">
                {s.assets?.map((a, k) => (
                  <a key={k} className="lsn-asset" href={a.href}>{a.label}</a>
                ))}
              </div>
            )}
            {showMore(ctx) && s.annotationTypes && (
              <div className="lsn-annot">
                <b>Khi có bản nhạc, đánh dấu trực tiếp trên bản:</b>
                <div className="lsn-annot-chips">
                  {s.annotationTypes.map((t, k) => <span key={k}>{t}</span>)}
                </div>
              </div>
            )}
          </div>
        </Block>
      )

    case 'assignment':
      return (
        <Block key={i} title={s.title ?? 'Bài tập về nhà'}>
          <ul className="lsn-hw">
            {s.items.map((it, k) => (
              <li key={k}><b>{it.label}</b> <T si={i} path={['items', k, 'text']} text={it.text} /></li>
            ))}
          </ul>
          {s.message && <p className="lsn-msg">{s.message}</p>}
        </Block>
      )

    case 'checklist':
      return (
        <Block key={i} title={s.title ?? 'Checklist cuối bài'}>
          <ul className="lsn-check">
            {s.items.map((t, k) => <li key={k}><span className="lsn-box" /><T si={i} path={['items', k]} text={t} /></li>)}
          </ul>
        </Block>
      )

    case 'studentNotes':
      return (
        <Block key={i} title={s.title ?? 'Ghi chú / câu hỏi cho thầy'}>
          <div className="lsn-notes" style={{ minHeight: (s.lines ?? 7) * 30 }}>
            {Array.from({ length: s.lines ?? 7 }, (_, k) => <span key={k} />)}
          </div>
        </Block>
      )

    case 'study':
      return (
        <section key={i} className={s.sach ? 'lsn-block lsn-study is-sach' : 'lsn-block lsn-study'}>
          {(s.tag || s.title) && <div className="lsn-block-h">
            {s.tag && <span className="lsn-tag">{s.tag}</span>}
            {s.title && <h2>{s.title}</h2>}
          </div>}
          {(() => {
            const at = ctx?.text && ctx.text.section === i && ctx.text.path[0] === 'blocks' ? Number(ctx.text.path[1]) : null
            const ats = ctx?.blocksAt?.length ? ctx.blocksAt : at !== null && Number.isInteger(at) ? [at] : null     // V3.1: nhiều khối study được khoanh ⇒ hợp các cửa sổ
            const only = ats ? [...new Set(ats.flatMap(a => (ctx?.expanded ? studySubsection(s.blocks, a) : studyCompact(s.blocks, a))))].sort((x, y) => x - y) : null
            const gap = (k: string) => <div key={k} className="lsn-ctx-gap" aria-hidden="true">⋯</div>
            return <>
              {only && only.length > 0 && only[0] > 0 && gap('g0')}
              {s.blocks.map((bl, j) => (only && !only.includes(j)) ? null : renderStudyBlock(bl, j, i))}
              {only && only.length > 0 && only[only.length - 1] < s.blocks.length - 1 && gap('g1')}
            </>
          })()}
        </section>
      )

    case 'checkpoint':
      return <CheckpointBlock key={i} s={s} />
    default:
      // Giáo trình lớp lưu trong DB có thể có loại phần mới hơn bản app đang cài
      // (app native đóng gói sẵn): báo nhẹ nhàng thay vì bỏ trống hay làm vỡ trang.
      return <UnsupportedSection key={i} />
  }
}

// Bài trả: cùng khuôn .lsn-block (không visual riêng). Phần tĩnh in được; phần tương tác cắm qua CheckpointSlot.
function CheckpointBlock({ s }: { s: CheckpointSection }) {
  const slot = useContext(CheckpointSlot)
  const required = s.required !== false
  const quiz = quizOf(s)
  return (
    <section className={'lsn-block lsn-cp' + (s.preview ? ' is-preview no-print' : '')} id={`bai-tra-${s.id}`}>
      <header className="lsn-block-h">
        {/* Trắc nghiệm KHÔNG bắt buộc chỉ để tự kiểm tra: không gọi là "Bài trả" để khỏi lẫn với bài trả thật */}
        <span className="lsn-tag">{s.preview ? 'Trả bài · Xem trước' : s.exam ? `Bài kiểm tra · ${s.exam.points} điểm` : quiz && !required ? 'Tự kiểm · không bắt buộc' : `Bài trả ${s.id}`}</span>
        {s.title && <h2>{s.title}</h2>}
      </header>
      {s.de && (
        <>
          <p className="lsn-cp-q">{s.de.noiDung}</p>
          {s.de.tex && <LessonScore tex={s.de.tex} zoomable={false} />}
          {s.de.dong && <p className="lsn-cp-prompt"><RichText text={s.de.dong} /></p>}
          {s.de.bang && (
            <div className="lsn-st-tablewrap">
              <table className="lsn-st-table">
                <thead><tr>{s.de.bang[0].map((c, k) => <th key={k}>{c}</th>)}</tr></thead>
                <tbody>{s.de.bang.slice(1).map((r, ri) => <tr key={ri}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
        </>
      )}
      {s.prompt && <p className="lsn-cp-prompt">{s.prompt}</p>}
      {quiz && <p className="lsn-cp-q">{quiz.question}</p>}
      {quiz?.audio && <ListenButton label="Nghe tiết tấu" src={quiz.audio} />}
      {/* Không có phần tương tác (trang công khai / in / Admin) → lựa chọn hiện TĨNH; trong /me phần cắm lo lựa chọn */}
      {quiz && !slot && <QuizOptionsStatic quiz={quiz} />}
      {!s.preview && !(s.exam && quiz) && (
        <p className="lsn-cp-meta">
          {required ? 'Bắt buộc để hoàn thành buổi' : 'Không bắt buộc'} · {s.exam ? 'Gửi link video hoặc bản ghi âm' : `Trả bằng: ${checkpointAcceptsLabel(s.accepts)}`}
        </p>
      )}
      {slot && <div className="lsn-cp-slot no-print">{slot(s)}</div>}
    </section>
  )
}

/** Lựa chọn trắc nghiệm dạng TĨNH (không chấm, không đánh dấu đúng/sai — đáp án không có ở client). */
export function QuizOptionsStatic({ quiz }: { quiz: CheckpointQuiz }) {
  return (
    <>
      <ul className={'lsn-quiz-opts is-' + quiz.mode}>
        {quiz.options.map(o => <li key={o.id}><span className="lsn-quiz-box" aria-hidden="true" />{o.text}
          {quiz.figures?.[o.id] && <DotBar alt={o.text} {...quiz.figures[o.id]} />}</li>)}
      </ul>
      {quiz.mode === 'multiple' && <p className="lsn-cp-meta">Chọn tất cả đáp án đúng.</p>}
    </>
  )
}

function UnsupportedSection() {
  return (
    <section className="lsn-block">
      <p className="lsn-sub">{NEED_UPDATE_TEXT}</p>
    </section>
  )
}

// Nội dung từ DB không qua kiểm tra kiểu lúc biên dịch: một phần hỏng không được làm trắng cả buổi.
function safeRenderSection(s: LessonSection, i: number, ctx?: ContextRender) {
  try {
    return renderSection(s, i, ctx)
  } catch {
    return <UnsupportedSection key={i} />
  }
}

const isBlank = (c: string) => /^_{2,}$/.test(c.trim())

function renderStudyBlock(bl: StudyBlock, j: number, si: number) {
  switch (bl.b) {
    case 'h': return <h3 key={j} className="lsn-st-h"><T si={si} path={['blocks', j, 'text']} text={bl.text} /></h3>
    case 'p': return <p key={j} className="lsn-st-p">{/\*[^*\s][^*]*\*/.test(bl.text) ? <RichText text={bl.text} /> : <T si={si} path={['blocks', j, 'text']} text={bl.text} />}</p>
    case 'drums': return <DrumPhotos key={j} items={bl.items} credit={bl.credit} rong={bl.rong} />
    case 'listen': return <ListenButton key={j} label={bl.label} src={bl.src} />
    case 'chords': return <ChordSheet key={j} title={bl.title} note={bl.note} an={bl.an} parts={bl.parts} listen={bl.listen} />
    case 'dots': return <DotBar key={j} alt={bl.alt} kick={bl.kick} snare={bl.snare} say={bl.say} />
    case 'ul': return <ul key={j} className="lsn-st-list">{bl.items.map((t, k) => <li key={k}><T si={si} path={['blocks', j, 'items', k]} text={t} /></li>)}</ul>
    case 'ol': return <ol key={j} className="lsn-st-list">{bl.items.map((t, k) => <li key={k}><T si={si} path={['blocks', j, 'items', k]} text={t} /></li>)}</ol>
    case 'callout':
      return <div key={j} className="lsn-st-callout"><strong>{bl.label}</strong><p><T si={si} path={['blocks', j, 'text']} text={bl.text} /></p></div>
    case 'download':
      return (
        <div key={j} className="lsn-st-download">
          <strong>{bl.title}</strong>
          {bl.note && <p>{bl.note}</p>}
          {bl.player ? <SongPlayer url={bl.href} title={bl.title} label={bl.label} />
            : /^(https:\/\/|tai-nguyen\/)/.test(bl.href) && <a className="lsn-st-dlbtn" href={bl.href} target="_blank" rel="noopener noreferrer" download>{bl.label}</a>}
        </div>
      )
    case 'write':
      return (
        <div key={j} className="lsn-st-write">
          {bl.label && <span>{bl.label}</span>}
          {Array.from({ length: bl.lines }, (_, k) => <i key={k} />)}
        </div>
      )
    case 'table':
      return (
        <div key={j} className="lsn-st-tablewrap">
          <table className="lsn-st-table">
            <thead><tr>{bl.rows[0].map((c, k) => <th key={k}>{isBlank(c) ? c : <T si={si} path={['blocks', j, 'rows', 0, k]} text={c} />}</th>)}</tr></thead>
            <tbody>
              {bl.rows.slice(1).map((r, ri) => (
                <tr key={ri}>{r.map((c, k) => <td key={k} className={isBlank(c) ? 'is-blank' : undefined}>{isBlank(c) ? '' : <T si={si} path={['blocks', j, 'rows', ri + 1, k]} text={c} />}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    default:
      // Khối study do giáo trình mới hơn app: báo thấy được, không bỏ lặng (rendererLevel.ts).
      return <p key={j} className="lsn-st-p lsn-st-update">{NEED_UPDATE_TEXT}</p>
  }
}

// onBack: khi nhúng trong app (overlay Lớp đang học) nút quay lại đóng overlay thay vì điều hướng.
// embedded: nằm TRONG sơ đồ buổi ở /me (Lớp của tôi) — không thanh quay lại, không chiếm trọn màn hình;
// vẫn đúng khuôn giấy/khối/in PDF của SOLO01.
export default function LessonDocument({ doc, onBack, embedded = false }: { doc: LessonDoc; onBack?: () => void; embedded?: boolean }) {
  const m = doc.meta
  const paperRef = useRef<HTMLElement>(null)
  const share = useContext(ScoreShareSlot)                       // chỉ trang Buổi /me cấp; nơi khác = null ⇒ không chọn văn bản, không đổi giao diện
  const textView: TextLeafView = { select: !!share?.onAskText || !!share?.onAskRegion, focus: share?.textFocus ?? null }
  const [pdf, setPdf] = useState<'idle' | 'working' | 'error'>('idle')

  // Bài có PHIẾU THỰC HÀNH riêng: phiếu là tệp duy nhất để tải/in; không xuất cả giáo án (gồm bản nhạc mẫu) ra PDF.
  const hasWorksheet = doc.sections.some(s => s.kind === 'study' && !!s.blocks?.some(b => b.b === 'download' && b.worksheet))

  const fileName = `${m.programCode}-Buoi-${String(m.sessionNo).padStart(2, '0')}.pdf`

  const savePdf = async () => {
    if (!paperRef.current || pdf === 'working') return
    setPdf('working')
    try {
      await exportLessonPdf(paperRef.current, fileName)
      setPdf('idle')
    } catch {
      // Máy nào chặn tải file (app trong WebView) thì lùi về hộp thoại in của hệ thống.
      setPdf('error')
      window.print()
    }
  }

  return (
    <div className={'lsn' + (embedded ? ' is-embedded' : '')}>
      <style>{CSS + SACH_CSS}</style>

      <div className="lsn-bar no-print">
        {embedded ? <span /> : onBack
          ? <a href="#" onClick={e => { e.preventDefault(); onBack() }}>← {m.programName}</a>
          : <a href={m.backHref ?? '/solo01'}>← {m.programName}</a>}
        {!hasWorksheet && <button type="button" onClick={savePdf} disabled={pdf === 'working'}>
          {pdf === 'working' ? 'Đang tạo PDF…' : '⬇ Lưu PDF'}
        </button>}
      </div>
      {pdf === 'error' && (
        <p className="lsn-pdf-note no-print">
          Máy này không tải được file. Trong cửa sổ in vừa mở, chọn <b>Lưu thành PDF</b>.
        </p>
      )}

      <article className="lsn-paper" ref={paperRef}>
        <header className="lsn-head">
          <div className="lsn-head-top">{m.programCode} · {m.programName}</div>
          <h1>BUỔI {String(m.sessionNo).padStart(2, '0')}</h1>
          <p className="lsn-head-title">{m.title}</p>
          {m.stageLabel && <p className="lsn-head-stage">{m.stageLabel}</p>}
        </header>

        <TextLeafCtx.Provider value={textView}>
          {(() => {
            const one = (s: LessonSection, i: number) => share?.onAskRegion ? <div key={i} data-sec={i}>{safeRenderSection(s, i)}</div> : safeRenderSection(s, i)
            const out: ReactNode[] = []
            for (let i = 0; i < doc.sections.length;) {
              if (!doc.sections[i].appendix && doc.sections[i].sach) {
                // các phần «sách» liền nhau nằm chung MỘT trang giấy
                let j = i
                while (j < doc.sections.length && doc.sections[j].sach && !doc.sections[j].appendix) j++
                const dau = i
                out.push(<div key={`sach-${dau}`} className="lsn-sach">{doc.sections.slice(dau, j).map((s, k) => one(s, dau + k))}</div>)
                i = j; continue
              }
              if (!doc.sections[i].appendix) { out.push(one(doc.sections[i], i)); i++; continue }
              let j = i
              while (j < doc.sections.length && doc.sections[j].appendix) j++
              const from = i
              out.push(
                <details key={`appendix-${from}`} className="lsn-appendix">
                  <summary>Phụ lục · chuyên sâu <span>(không bắt buộc, bấm để mở)</span></summary>
                  {doc.sections.slice(from, j).map((s, k) => one(s, from + k))}
                </details>
              )
              i = j
            }
            return out
          })()}
        </TextLeafCtx.Provider>

        <footer className="lsn-foot">
          {m.programCode} · Buổi {String(m.sessionNo).padStart(2, '0')} — Thầy Văn Anh Guitar
        </footer>
      </article>
      {share?.onAskText && <TextSelectionLayer root={paperRef} sections={doc.sections} onAsk={share.onAskText} />}
      {share?.onAskRegion && <RegionLayer root={paperRef} sections={doc.sections} onAsk={share.onAskRegion} />}
      {share?.regionFocus && <RegionHighlight root={paperRef} parts={share.regionFocus} focus onShown={share.onFocusShown} />}
    </div>
  )
}

/** Khung ngữ cảnh giáo trình (Universal Contextual Share): dựng ĐÚNG khối gốc bằng chính renderer + CSS của LessonDocument, chỉ thay phần bản nhạc bằng `node`
 *  (trích đoạn + vùng chú ý). Dữ liệu `section` là khối ĐÃ qua kiểm quyền ở server/RLS; mọi văn bản đi qua React (không HTML thô). */
/** V3.2: xem gọn phần hình/khoảng trống — chỉ cắt dải dọc quanh vùng khoanh (± lề), không đổi tỉ lệ nội dung. `band` = [trên, dưới] theo px trong khối. */
function CropBand({ band, children }: { band: [number, number] | null; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null)
  const [h, setH] = useState<number | null>(null)
  useEffect(() => {
    const el = inner.current; if (!el) return
    const calc = () => setH(el.getBoundingClientRect().height)
    calc()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(calc); ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const PAD = 56
  let top = 0, height: number | undefined
  if (h && h > 0 && band) {
    const a = Math.max(0, band[0] - PAD), c = Math.min(h, band[1] + PAD)
    if (c - a < h - 24) { top = a; height = Math.max(c - a, 120) }
  }
  return (
    <div className={height ? 'lsn-ctx-crop' : undefined} data-testid="region-crop" data-cropped={height ? '1' : '0'} style={height ? { height } : undefined}>
      <div ref={inner} style={top ? { transform: `translateY(-${top}px)` } : undefined}>{children}</div>
    </div>
  )
}

/** Hộp "gần đúng": ‰ của HÌNH trong khối (cùng quy tắc `findVisual` với người khoanh); không có hình ⇒ ‰ của cả khối. */
function ApproxOverlay({ host, box, onBand }: { host: RefObject<HTMLElement | null>; box: [number, number, number, number]; onBand?: (b: [number, number]) => void }) {
  const [r, setR] = useState<{ l: number; t: number; w: number; h: number } | null>(null)
  useEffect(() => {
    const art = host.current; if (!art) return
    let raf = 0
    const calc = () => {
      raf = 0
      const v = findVisual(art), ab = art.getBoundingClientRect(), rb = (v ?? art).getBoundingClientRect()
      const next = { l: rb.left - ab.left + rb.width * box[0] / 1000, t: rb.top - ab.top + rb.height * box[1] / 1000, w: rb.width * (box[2] - box[0]) / 1000, h: rb.height * (box[3] - box[1]) / 1000 }
      setR(old => (old && Math.abs(old.l - next.l) < .5 && Math.abs(old.t - next.t) < .5 && Math.abs(old.w - next.w) < .5 && Math.abs(old.h - next.h) < .5 ? old : next))
      onBand?.([next.t, next.t + next.h])
    }
    const sched = () => { if (!raf) raf = requestAnimationFrame(calc) }
    calc()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sched)
    ro?.observe(art); const v = findVisual(art); if (v) ro?.observe(v)
    window.addEventListener('resize', sched)
    return () => { ro?.disconnect(); window.removeEventListener('resize', sched); if (raf) cancelAnimationFrame(raf) }
  }, [host, box, onBand])
  if (!r) return null
  return <div className="lsn-ctx-approx" data-testid="region-approx" title="Vùng hình/khoảng trống: chỉ hiển thị gần đúng" style={{ left: r.l, top: r.t, width: r.w, height: r.h }}><span>gần đúng</span></div>
}

export function ContextSectionView({ section, index, scoreKey, node, text, expanded = false, marks, blocksAt, approx, crop }: {
  section: unknown; index: number; scoreKey?: ScoreKey; node?: ReactNode; text?: TextAnchor; expanded?: boolean
  /** V3.1 vùng khoanh: các đoạn chữ cần tô (khoá `${sec}:${path}`), các khối study được khoanh (để chọn cửa sổ), hộp ‰ cho phần chỉ vẽ gần đúng */
  marks?: Map<string, [number, number][]>; blocksAt?: number[]; approx?: [number, number, number, number]
  /** V3.2: xem gọn — cắt dải quanh hộp `approx` */
  crop?: boolean
}) {
  const art = useRef<HTMLElement>(null)
  const [band, setBand] = useState<[number, number] | null>(null)
  const onBand = useCallback((b: [number, number]) => setBand(o => (o && Math.abs(o[0] - b[0]) < .5 && Math.abs(o[1] - b[1]) < .5 ? o : b)), [])
  const body = (
    <article ref={art} className="lsn-paper" style={approx ? { position: 'relative' } : undefined}>
      {safeRenderSection(section as LessonSection, index, { key: scoreKey, node, text, expanded, blocksAt })}
      {approx && <ApproxOverlay host={art} box={approx} onBand={onBand} />}
    </article>
  )
  return (
    <div className="lsn is-embedded lsn-ctx" data-testid="context-section" data-expanded={expanded ? '1' : '0'}>
      <style>{CSS}</style>
      <TextLeafCtx.Provider value={{ focus: text ?? null, marks }}>
        {approx && crop && !expanded ? <CropBand band={band}>{body}</CropBand> : body}
      </TextLeafCtx.Provider>
    </div>
  )
}

const CSS = `
.lsn{background:${P.bg};color:${P.ink};font-family:'Be Vietnam Pro',system-ui,sans-serif;
  line-height:1.6;font-size:16px;min-height:100vh;text-align:left;color-scheme:light;overflow-x:hidden;}
.lsn *{box-sizing:border-box;}
.lsn.is-embedded{min-height:0;background:transparent;}
.lsn:not(.is-embedded){padding-bottom:var(--app-float-reserve,0px);}
.lsn.is-embedded .lsn-bar{position:static;background:transparent;border-bottom:none;backdrop-filter:none;padding:0 0 8px;}
.lsn.is-embedded .lsn-paper{padding:0 0 8px;}
.lsn-bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;
  gap:12px;padding:10px 16px;background:rgba(247,245,252,.94);backdrop-filter:blur(8px);
  border-bottom:1px solid ${P.line};}
.lsn-bar a{color:${P.purple};font-weight:600;text-decoration:none;font-size:14px;}
.lsn-bar button{border:1px solid ${P.purple};background:${P.purple};color:#fff;font-weight:600;
  font-size:14px;border-radius:10px;padding:8px 14px;cursor:pointer;font-family:inherit;}
.lsn-bar button:disabled{opacity:.65;cursor:progress;}
.lsn-pdf-note{max-width:900px;margin:10px auto 0;padding:10px 14px;font-size:13.5px;
  background:${P.honeyTint};border:1px solid #EFD9B3;border-radius:10px;color:#6B4A12;}

.lsn-paper{max-width:900px;margin:0 auto;padding:22px 16px 60px;}
/* trạng thái đang xuất PDF: ẩn mọi thứ chỉ dành cho màn hình */
.lsn-paper.is-printing .no-print{display:none !important;}
/* Lúc chụp PDF trang bị ép về khổ giấy. Ô lưới/flex mặc định KHÔNG chịu co nhỏ hơn
   nội dung (min-width:auto), nên bản nhạc khắc từ lúc màn còn rộng sẽ thò ra ngoài
   mép phải và ảnh chụp cắt cụt mất. Cho phép co về 0 để khung hẹp thật, alphaTab
   thấy khung hẹp sẽ tự khắc lại cho vừa. */
.lsn-paper.is-printing .lsn-layers,.lsn-paper.is-printing .lsn-layer,
.lsn-paper.is-printing .lsn-piece,.lsn-paper.is-printing .lsn-score,
.lsn-paper.is-printing .lsn-score-host{min-width:0;}
.lsn-paper.is-printing .lsn-score-host{overflow:hidden;}
.lsn-paper.is-printing .lsn-score-host svg{max-width:100%;height:auto;}

.lsn-head{background:${P.surface};border:1px solid ${P.line};border-radius:16px;padding:20px;
  margin-bottom:18px;border-top:4px solid ${P.purple};}
.lsn-head-top{font-size:12.5px;font-weight:700;letter-spacing:.09em;color:${P.purple};text-transform:uppercase;}
.lsn-head h1{margin:6px 0 2px;font-size:30px;font-weight:800;letter-spacing:.02em;}
.lsn-head-title{margin:0;font-size:18px;font-weight:600;color:${P.inkSoft};}
.lsn-head-stage{margin:8px 0 0;font-size:13px;color:${P.inkFaint};}

.lsn-block{background:${P.surface};border:1px solid ${P.line};border-radius:16px;padding:18px;margin:0 0 16px;}
.lsn-block-h{margin-bottom:12px;}
.lsn-appendix{margin:8px 0 16px;border:1px dashed ${P.line};border-radius:16px;padding:0 0 1px;}
.lsn-appendix>summary{cursor:pointer;list-style:none;padding:14px 18px;font-weight:700;font-size:15px;}
.lsn-appendix>summary::-webkit-details-marker{display:none;}
.lsn-appendix>summary::before{content:'▸ ';}
.lsn-appendix[open]>summary::before{content:'▾ ';}
.lsn-appendix>summary span{font-weight:400;opacity:.7;font-size:13px;}
.lsn-appendix>.lsn-block{margin-left:10px;margin-right:10px;}
.lsn-tag{display:inline-block;font-size:11.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;
  color:${P.purple};background:${P.purpleTint};border-radius:999px;padding:3px 10px;margin-bottom:6px;}
.lsn-block h2{margin:0;font-size:19px;font-weight:700;}
.lsn-sub{margin:6px 0 0;font-size:14.5px;color:${P.inkFaint};}

.lsn-goals{border-left:4px solid ${P.purple};}

/* ── Tài liệu dạng văn bản (section 'study') ── */
.lsn-st-h{margin:18px 0 8px;font-size:16px;font-weight:700;color:${P.ink};}
.lsn-st-update{border:1.5px dashed #b8860b;border-radius:10px;padding:10px 12px;background:#fff8e1;color:#7a5a00;font-weight:600;}
.lsn-st-p{margin:0 0 10px;font-size:15px;color:${P.inkSoft};white-space:pre-line;}
.lsn-st-list{margin:0 0 12px;padding-left:22px;font-size:15px;color:${P.inkSoft};}
.lsn-st-list li{margin:3px 0;}
.lsn-st-download{margin:12px 0;padding:12px 14px;border-radius:12px;border:1.5px solid ${P.purple};break-inside:avoid;}
.lsn-st-download strong{display:block;font-size:15px;color:${P.ink};}
.lsn-st-download p{margin:4px 0 8px;font-size:14px;color:${P.ink};}
.lsn-st-dlbtn{display:inline-block;padding:9px 16px;border-radius:10px;background:${P.purple};color:#fff;font-weight:700;font-size:14px;text-decoration:none;}
.is-printing .lsn-st-dlbtn{display:none;}
.lsn-st-callout{margin:12px 0;padding:12px 14px;border-radius:12px;background:${P.purpleTint};border-left:4px solid ${P.purple};}
.lsn-st-callout strong{display:block;font-size:12.5px;letter-spacing:.07em;color:${P.purple};margin-bottom:3px;}
.lsn-st-callout p{margin:0;font-size:15px;color:${P.ink};white-space:pre-line;}
.lsn-st-write{margin:4px 0 12px;}
.lsn-st-write span{display:block;font-size:14.5px;color:${P.inkSoft};margin-bottom:2px;}
.lsn-st-write i{display:block;height:30px;border-bottom:1.5px dotted #B9B3CF;}
.lsn-st-tablewrap{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:8px 0 14px;}
.lsn-st-table{border-collapse:collapse;min-width:100%;font-size:14px;}
.lsn-st-table th,.lsn-st-table td{border:1px solid ${P.line};padding:7px 9px;text-align:left;vertical-align:top;white-space:pre-line;}
.lsn-st-table th{background:${P.purpleTint};color:${P.ink};font-weight:700;}
.lsn-st-table td.is-blank{min-width:52px;height:34px;background:#FCFBFF;}
.lsn-goals h2{margin:0 0 8px;font-size:17px;}
.lsn-goals ol{margin:0;padding-left:20px;}
.lsn-goals li{margin:3px 0;font-size:15px;}

.lsn-note{background:${P.honeyTint};border-color:#F0DFC2;}
.lsn-note strong{display:block;font-size:14px;color:${P.honey};margin-bottom:4px;}
.lsn-note p{margin:0;font-size:14.5px;color:${P.inkSoft};}

/* ── Sơ đồ cần đàn ── */
.lsn-fb{overflow-x:auto;-webkit-overflow-scrolling:touch;}
.lsn-fb svg{min-width:620px;display:block;}
.lsn-fb.is-compact{max-width:430px;}
.lsn-fb.is-compact svg{min-width:0;}
.lsn-zoom-frame.is-big .lsn-fb.is-compact{max-width:none;}
.lsn-zone-legend{display:grid;gap:6px;margin-top:12px;}
.lsn-zone-item{display:flex;gap:9px;align-items:flex-start;font-size:14px;color:${P.inkSoft};}
.lsn-zone-chip{width:14px;height:14px;border-radius:4px;flex:none;margin-top:4px;}
.lsn-legend{margin:10px 0 0;font-size:13px;color:${P.inkFaint};}

/* ── Khung xem / phóng toàn màn hình ── */
.lsn-zoom-frame{position:relative;}
.lsn-zoom-btn{position:absolute;right:8px;top:8px;z-index:2;border:1px solid ${P.line};background:#fff;
  color:${P.purple};font-size:12.5px;font-weight:600;border-radius:8px;padding:5px 10px;cursor:pointer;
  font-family:inherit;box-shadow:0 1px 3px rgba(29,25,48,.08);}
.lsn-zoom-hint{margin:8px 0 0;font-size:12.5px;color:${P.inkFaint};}
.lsn-zoom-frame.is-big{position:fixed;inset:0;z-index:140;background:#fff;margin:0;padding:0;
  display:flex;flex-direction:column;overflow:hidden;}
/* Vùng cuộn là .lsn-zoom-inner, thanh công cụ là một HÀNG ĐẶC phía trên (không phủ lên bản nhạc) */
.lsn-zoom-frame.is-big{--zt:61px;}
.lsn-zoom-frame.is-big .lsn-zoom-inner{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;
  overscroll-behavior:contain;touch-action:pan-x pan-y;-webkit-tap-highlight-color:transparent;
  padding:calc(var(--zt) + env(safe-area-inset-top,0px) + 4px) max(10px,env(safe-area-inset-right,0px)) calc(20px + env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));}
/* Luyện đàn: thanh công cụ PHỦ lên trên, trượt ra khỏi màn hình sau vài giây (đầu bài đã chừa chỗ nên không che nốt) */
.lsn-zoom-tools{position:absolute;top:0;left:0;right:0;z-index:3;display:flex;align-items:center;justify-content:flex-end;gap:8px;
  background:rgba(255,255,255,.97);border-bottom:1px solid ${P.line};transition:transform .22s ease,opacity .22s ease;
  padding:calc(8px + env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) 8px max(12px,env(safe-area-inset-left,0px));}
.lsn-zoom-frame.tools-off .lsn-zoom-tools{transform:translateY(-100%);opacity:0;pointer-events:none;}
.lsn-zoom-pager{position:absolute;z-index:3;display:flex;flex-direction:column;gap:10px;
  right:max(10px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));transition:opacity .22s ease;}
.lsn-zoom-pager button{width:48px;height:48px;border-radius:50%;border:1px solid ${P.line};background:rgba(255,255,255,.94);
  color:${P.purple};font-size:16px;font-family:inherit;cursor:pointer;box-shadow:0 2px 8px rgba(29,25,48,.18);}
.lsn-zoom-frame.tools-off .lsn-zoom-pager{opacity:0;pointer-events:none;}
@media (max-height:500px){
  .lsn-zoom-frame.is-big{--zt:53px;}
  .lsn-zoom-tools{padding-top:calc(4px + env(safe-area-inset-top,0px));padding-bottom:4px;}
}
.lsn-zoom-tools button{border:1px solid ${P.line};background:#fff;color:${P.ink};font-family:inherit;
  font-size:17px;font-weight:700;width:44px;height:44px;border-radius:10px;cursor:pointer;line-height:1;}
.lsn-zoom-tools button:disabled{opacity:.4;cursor:default;}
.lsn-zoom-tools span{font-size:13px;font-weight:600;color:${P.inkFaint};min-width:46px;text-align:center;}
.lsn-zoom-tools .lsn-zoom-close{width:auto;min-width:44px;padding:0 16px;font-size:14.5px;background:${P.purple};
  color:#fff;border-color:${P.purple};}
.lsn-zoom-frame.is-big .lsn-score,.lsn-zoom-frame.is-big .lsn-fb{border:none;max-width:none;overflow:visible;margin:0;padding:0;}
.lsn-zoom-frame.is-big .lsn-score-host{overflow:visible;}
.lsn-zoom-frame.is-big .lsn-score-host svg{max-width:none;}
/* Sơ đồ phóng bằng chính bề rộng của SVG (vector, vẫn nét) — KHÔNG dùng CSS zoom:
   zoom làm kẹt thao tác kéo trên máy cảm ứng và làm alphaTab đo sai bề ngang khung. */
.lsn-zoom-frame.is-big .lsn-fb svg{min-width:0 !important;max-width:none;
  width:calc(100% * var(--zoom,1.4));}

/* ── Bản nhạc ── */
.lsn-tempo{font-size:14px;font-weight:700;color:${P.purple};margin-bottom:8px;}
.lsn-score{position:relative;border:1px solid ${P.line};border-radius:12px;background:#fff;padding:6px 4px;}
.lsn-score-host{overflow-x:auto;}
.lsn-score-host svg{max-width:100%;height:auto;}
.lsn-score-msg{font-size:13.5px;color:${P.inkFaint};padding:10px;}
/* Khoanh để hỏi (Share Note V1) — chỉ khi trang Buổi /me cấp ScoreShareSlot. Lớp phủ nhận chạm CHỈ khi bật chế độ. */
.lsn-score-wrap{position:relative;}
.lsn-share-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:2px 4px 6px;}
.lsn-share-btn{display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:0 12px;border:1px solid ${P.line};border-radius:999px;background:#fff;color:${P.purple};font-weight:600;font-size:13.5px;line-height:1;font-family:inherit;cursor:pointer;}
.lsn-share-btn[aria-pressed="true"]{background:${P.purpleTint};}
.lsn-share-btn.is-primary{background:${P.purple};border-color:${P.purple};color:#fff;}
/* Contextual Share V2 — vùng văn bản: nền cam nhạt + gạch chân cam (cùng màu điểm nhấn với vùng khoanh ô nhịp); thanh hành động cố định ở đáy */
.lsn-text-hl{background:rgba(234,88,12,.12);color:inherit;border-radius:3px;padding:0 1px;box-decoration-break:clone;-webkit-box-decoration-break:clone;box-shadow:inset 0 -1.5px 0 rgba(234,88,12,.75);}
.lsn-ctx-gap{color:${P.inkFaint};text-align:center;letter-spacing:.35em;line-height:1;padding:4px 0;font-size:16px;}
.lsn-textbar{position:fixed;left:0;right:0;bottom:var(--app-bottom-inset,env(safe-area-inset-bottom,0px));z-index:40;display:flex;justify-content:center;padding:8px 12px 10px;pointer-events:none;}
.lsn-textbar-in{pointer-events:auto;width:min(100%,560px);background:#fff;border:1px solid ${P.line};border-radius:16px;box-shadow:0 8px 28px rgba(29,25,48,.22);padding:10px 12px;display:flex;flex-direction:column;gap:8px;}
.lsn-textbar-q{display:block;font-size:14px;line-height:1.45;color:${P.ink};overflow-wrap:anywhere;}
.lsn-textbar-warn{margin:0;font-size:14px;line-height:1.45;color:#b42318;}
.lsn-textbar-acts{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}
.lsn-textbar .lsn-share-btn{min-height:44px;padding:0 14px;}
.lsn-textbar .lsn-share-icon{min-width:44px;min-height:44px;}
@media print{.lsn-textbar{display:none;}}
/* ── V3 Khoanh vùng hỗn hợp: nút bật (nổi, góc phải-dưới), lớp bắt kéo, khung đang kéo, vùng đã neo (tô cam + viền nét đứt kiểu bút khoanh) ── */
.lsn-rg-start{position:fixed;right:14px;bottom:calc(14px + var(--app-bottom-inset,env(safe-area-inset-bottom,0px)));z-index:38;display:inline-flex;align-items:center;gap:6px;min-height:46px;padding:0 16px;border:none;border-radius:999px;background:${P.purple};color:#fff;font-weight:700;font-size:14.5px;font-family:inherit;cursor:pointer;box-shadow:0 6px 20px rgba(29,25,48,.3);}
.lsn-rg-capture{position:fixed;inset:0;z-index:36;cursor:crosshair;touch-action:none;background:rgba(29,25,48,.06);}
.lsn-rg-capture.is-scroll{pointer-events:none;touch-action:auto;background:transparent;}
.lsn-rg-live{position:fixed;border:2px dashed #EA580C;background:rgba(234,88,12,.12);border-radius:8px;pointer-events:none;}
.lsn-rg-layer{position:absolute;left:0;top:0;width:0;height:0;z-index:30;pointer-events:none;}
.lsn-rg-fill{position:absolute;background:rgba(234,88,12,.09);border-radius:4px;pointer-events:none;}
.lsn-rg-fill.is-approx{background:rgba(234,88,12,.04);}
.lsn-ctx-approx{position:absolute;border:1.5px dashed rgba(234,88,12,.85);border-radius:10px;pointer-events:none;background:rgba(234,88,12,.04);}
.lsn-ctx-approx>span{white-space:nowrap;position:absolute;left:8px;top:-9px;background:#fff;color:#C2410C;font-size:10.5px;font-weight:700;line-height:1;padding:3px 6px;border-radius:999px;border:1px solid rgba(234,88,12,.5);}
.lsn-ctx-crop{overflow:hidden;position:relative;}
.lsn-rg-outline{position:absolute;border:1.5px solid rgba(234,88,12,.55);border-radius:12px;}
.lsn-rg-outline.is-approx{border:1.5px dashed rgba(234,88,12,.85);}
.lsn-textbar.lsn-rg-bar.is-top{top:0;bottom:auto;padding:calc(10px + env(safe-area-inset-top)) 12px 8px;}
@media print{.lsn-rg-start,.lsn-rg-capture,.lsn-rg-layer{display:none;}}

.lsn-share-icon{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border:1px solid ${P.line};border-radius:50%;background:#fff;color:${P.inkSoft};cursor:pointer;}
.lsn-share-range{font-weight:800;color:${P.ink};font-size:14px;padding:0 4px;}
.lsn-share-hint{font-size:13px;color:${P.inkFaint};overflow-wrap:anywhere;}
.lsn-share-overlay{position:absolute;inset:0;z-index:2;pointer-events:none;overflow:hidden;}
.lsn-share-overlay.is-on{pointer-events:auto;touch-action:none;cursor:crosshair;}
.lsn-share-hl{position:absolute;border-radius:6px;pointer-events:none;background:rgba(67,56,202,.14);outline:2px solid ${P.purple};}
.lsn-share-hl.is-draft{outline-style:dashed;}
.lsn-share-hl.is-focus{background:rgba(234,88,12,.14);outline:2px solid #EA580C;}
.lsn-score-msg.err{color:#B91C1C;}
.lsn-marks{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;}
.lsn-mark{font-size:12.5px;color:${P.inkSoft};background:${P.purpleTint};border-radius:8px;padding:4px 9px;}
.lsn-mark b{color:${P.purple};}
.lsn-guide{margin:10px 0 0;padding-left:20px;font-size:14.5px;color:${P.inkSoft};}
.lsn-guide li{margin:3px 0;}

/* ── Ôn lại & chồng lớp ── */
.lsn-recap{border-left:4px solid ${P.honey};}
.lsn-recap h2{margin:0 0 12px;font-size:17px;}
.lsn-recap-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));}
.lsn-recap-step{background:${P.bg};border:1px solid ${P.line};border-radius:12px;padding:12px 14px;}
.lsn-recap-step b{display:block;font-size:13px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;
  color:${P.purple};margin-bottom:6px;}
.lsn-recap-step ul{margin:0;padding-left:18px;font-size:14.5px;color:${P.inkSoft};}
.lsn-recap-step li{margin:3px 0;}
.lsn-recap-msg{margin:12px 0 0;font-size:14.5px;font-weight:600;color:${P.honey};
  background:${P.honeyTint};border-radius:10px;padding:10px 12px;}
.lsn-layers{display:grid;gap:14px;}
.lsn-layer{border:1px solid ${P.line};border-radius:13px;padding:12px;background:#FCFBFE;break-inside:avoid;}
.lsn-layer.is-current{border-color:${P.purple};background:${P.purpleTint};}
.lsn-layer-h{display:flex;align-items:baseline;gap:9px;margin-bottom:8px;flex-wrap:wrap;}
.lsn-layer-no{font-size:11.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;
  color:#fff;background:${P.purple};border-radius:999px;padding:3px 10px;}
.lsn-layer-h b{font-size:14.5px;}

/* ── Tác phẩm ── */
.lsn-rep-list{font-size:15px;}
.lsn-pending{margin-top:10px;border:1.5px dashed ${P.line};border-radius:12px;padding:22px 16px;
  text-align:center;font-size:14.5px;color:${P.inkFaint};background:#FBFAFE;}
.lsn-assets{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;}
.lsn-asset{font-size:13.5px;font-weight:600;color:${P.purple};border:1px solid ${P.line};
  border-radius:9px;padding:6px 11px;text-decoration:none;}
.lsn-piece{margin-top:14px;padding-top:14px;border-top:1px solid ${P.line};break-inside:avoid;}
.lsn-piece:first-of-type{border-top:none;padding-top:4px;}
.lsn-piece-h{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;}
.lsn-piece-h h3{margin:0;font-size:17px;font-weight:700;}
.lsn-piece-by{font-size:13.5px;color:${P.inkFaint};}
.lsn-piece-note{margin:4px 0 10px;font-size:14px;color:${P.inkSoft};}
.lsn-annot{margin-top:12px;font-size:13.5px;color:${P.inkSoft};}
.lsn-annot-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;}
.lsn-annot-chips span{font-size:12.5px;background:${P.purpleTint};color:${P.purpleDark};
  border-radius:999px;padding:3px 10px;}

/* ── Bài trả (checkpoint) — cùng khối .lsn-block, nhấn viền trái như mục tiêu ── */
.lsn-cp{border-left:4px solid ${P.purple};scroll-margin-top:72px;}
.lsn-cp-prompt{margin:0 0 8px;font-size:15px;color:${P.inkSoft};white-space:pre-line;}
.lsn-cp-meta{margin:0;font-size:13px;color:${P.inkFaint};}
.lsn-cp-slot{margin-top:12px;padding-top:12px;border-top:1px dashed ${P.line};}
.lsn-cp-q{margin:2px 0 10px;font-size:16px;font-weight:700;color:${P.ink};}
.lsn-quiz-opts{list-style:none;margin:0 0 8px;padding:0;font-size:15px;}
.lsn-quiz-opts li{display:flex;align-items:flex-start;gap:10px;padding:6px 0;}
.lsn-quiz-box{width:16px;height:16px;margin-top:3px;border:1.6px solid ${P.inkFaint};border-radius:50%;flex:none;}
.lsn-quiz-opts.is-multiple .lsn-quiz-box{border-radius:4px;}

/* ── Bài tập / checklist / ghi chú ── */
.lsn-hw{margin:0;padding-left:20px;font-size:15px;}
.lsn-hw li{margin:5px 0;}
.lsn-msg{margin:12px 0 0;font-size:14px;color:${P.honey};background:${P.honeyTint};
  border-radius:10px;padding:10px 12px;}
.lsn-check{list-style:none;margin:0;padding:0;font-size:15px;}
.lsn-check li{display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px dashed ${P.line};}
.lsn-check li:last-child{border-bottom:none;}
.lsn-box{width:17px;height:17px;border:1.6px solid ${P.purple};border-radius:5px;flex:none;}
.lsn-notes{display:grid;gap:29px;padding-top:12px;}
.lsn-notes span{display:block;border-bottom:1px solid ${P.line};}

.lsn-foot{text-align:center;font-size:12.5px;color:${P.inkFaint};padding-top:6px;}

@media (max-width:640px){
  .lsn-paper{padding:14px 10px 40px;}
  .lsn-bar a{font-size:13px;max-width:52%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .lsn-fb{position:relative;}
  /* màn hẹp: nút "Xem lớn" đặt thành hàng riêng phía trên, không đè lên bản nhạc/sơ đồ */
  /* vệt mờ mép phải: báo cho biết sơ đồ còn nội dung bên ngoài màn hình */
  .lsn-zoom-frame:not(.is-big) .lsn-fb:after{content:'';position:absolute;top:0;right:0;bottom:0;width:26px;
    pointer-events:none;background:linear-gradient(90deg,rgba(255,255,255,0),#fff);}
  .lsn-head h1{font-size:25px;}
  .lsn-block{padding:14px 12px;}
  .lsn{font-size:15.5px;}
}

/* ── Điện thoại (dọc ≤640px, hoặc ngang: máy thấp ≤500px) — lấy lại bề rộng cho bản nhạc ──
   Bản nhạc bị lề của 4 lớp lồng nhau (trang, khối, khung, khuông) ăn mất ~13% bề rộng.
   Bản nhạc tràn ra sát mép KHỐI (không viền hai bên); chữ trong khối vẫn giữ lề.
   Không áp khi đang chụp PDF (.is-printing): mốc ngắt trang đã đo theo khung gốc. */
@media (max-width:640px),(max-height:500px){
  .lsn-zoom-frame:not(.is-big){display:flex;flex-wrap:wrap;align-items:center;gap:0 8px;}
  .lsn-zoom-frame:not(.is-big) .lsn-zoom-inner{order:3;flex:0 0 100%;min-width:0;}
  .lsn-zoom-frame:not(.is-big) .lsn-zoom-hint{order:1;flex:1;min-width:0;margin:0 0 8px;font-size:12px;}
  .lsn-zoom-frame:not(.is-big) .lsn-zoom-btn{order:2;position:static;margin:0 0 8px;font-size:13px;padding:7px 12px;flex:none;}
}
/* ══ TYPOGRAPHY ĐIỆN THOẠI — "cuốn sách nhạc" (lát 3) ══
   Chỉ áp cho màn điện thoại (dọc ≤640px, ngang ≤500px cao) và KHÔNG áp khi chụp PDF (.is-printing).
   Nguyên tắc: một trang trắng liền mạch thay cho chồng thẻ viền; thứ bậc bằng cỡ + độ đậm + khoảng trắng,
   không bằng khung. Chỉ ba loại nền tô nhẹ, mỗi loại một nghĩa:
     tím nhạt = việc học viên LÀM (mục tiêu, bài trả) · vàng nhạt = LƯU Ý · xám-tím nhạt = ôn lại/so sánh.
   Bản nhạc tràn sát mép màn hình, không viền — như bản nhạc in trong sách. */
@media (max-width:640px),(max-height:500px){
  .lsn-paper:not(.is-printing){--gut:18px;max-width:800px;
    padding:6px max(var(--gut),env(safe-area-inset-right,0px)) 64px max(var(--gut),env(safe-area-inset-left,0px));}
  .lsn:not(.is-embedded):has(.lsn-paper:not(.is-printing)){background:#fff;}
  .lsn-paper:not(.is-printing){font-size:16.5px;line-height:1.6;letter-spacing:-.003em;-webkit-font-smoothing:antialiased;}

  /* Đầu buổi: không thẻ, tiêu đề lớn */
  .lsn-paper:not(.is-printing) .lsn-head{background:none;border:0;border-radius:0;padding:14px 0 22px;margin:0 0 6px;
    border-bottom:1px solid ${P.line};}
  .lsn-paper:not(.is-printing) .lsn-head-top{font-size:12px;letter-spacing:.1em;}
  .lsn-paper:not(.is-printing) .lsn-head h1{font-size:34px;font-weight:800;letter-spacing:-.025em;line-height:1.1;margin:6px 0 8px;}
  .lsn-paper:not(.is-printing) .lsn-head-title{font-size:19px;font-weight:600;line-height:1.35;color:${P.ink};}
  .lsn-paper:not(.is-printing) .lsn-head-stage{font-size:13.5px;margin-top:10px;}

  /* Mục học: phẳng, ngăn bằng khoảng trắng */
  .lsn-paper:not(.is-printing) .lsn-block{background:none;border:0;border-radius:0;padding:0;margin:0;
    padding:26px 0 6px;}
  .lsn-paper:not(.is-printing) .lsn-block + .lsn-block:not(.lsn-note):not(.lsn-goals):not(.lsn-cp){border-top:1px solid ${P.line};}
  .lsn-paper:not(.is-printing) .lsn-block-h{margin-bottom:12px;}
  .lsn-paper:not(.is-printing) .lsn-tag{background:none;padding:0;border-radius:0;font-size:12px;letter-spacing:.1em;margin-bottom:4px;}
  .lsn-paper:not(.is-printing) .lsn-block h2,.lsn-paper:not(.is-printing) .lsn-goals h2,.lsn-paper:not(.is-printing) .lsn-recap h2{
    font-size:23px;font-weight:750;letter-spacing:-.018em;line-height:1.22;margin:0 0 10px;}
  .lsn-paper:not(.is-printing) .lsn-sub{font-size:15.5px;line-height:1.5;color:${P.inkSoft};margin-top:6px;}

  /* Nội dung */
  .lsn-paper:not(.is-printing) .lsn-st-h{font-size:18px;font-weight:700;letter-spacing:-.01em;margin:22px 0 8px;}
  .lsn-paper:not(.is-printing) .lsn-st-p{font-size:16.5px;line-height:1.62;color:${P.ink};margin:0 0 12px;}
  .lsn-paper:not(.is-printing) .lsn-st-list{font-size:16.5px;line-height:1.55;color:${P.ink};padding-left:22px;margin:0 0 14px;}
  .lsn-paper:not(.is-printing) .lsn-st-list li{margin:5px 0;}
  .lsn-paper:not(.is-printing) .lsn-st-callout,.lsn-paper:not(.is-printing) .lsn-note{
    background:${P.honeyTint};border:0;border-radius:14px;padding:14px 16px;margin:18px 0;}
  .lsn-paper:not(.is-printing) .lsn-st-callout{background:${P.purpleTint};}
  .lsn-paper:not(.is-printing) .lsn-st-callout strong,.lsn-paper:not(.is-printing) .lsn-note strong{
    font-size:12px;letter-spacing:.09em;text-transform:uppercase;margin-bottom:4px;}
  .lsn-paper:not(.is-printing) .lsn-st-callout p,.lsn-paper:not(.is-printing) .lsn-note p{font-size:16px;line-height:1.55;color:${P.ink};}
  .lsn-paper:not(.is-printing) .lsn-st-table{font-size:15px;}
  .lsn-paper:not(.is-printing) .lsn-guide,.lsn-paper:not(.is-printing) .lsn-hw,.lsn-paper:not(.is-printing) .lsn-goals ol,
  .lsn-paper:not(.is-printing) .lsn-goals li{font-size:16.5px;line-height:1.55;}
  .lsn-paper:not(.is-printing) .lsn-hw li,.lsn-paper:not(.is-printing) .lsn-goals li{margin:7px 0;}
  .lsn-paper:not(.is-printing) .lsn-cp-prompt,.lsn-paper:not(.is-printing) .lsn-quiz-opts,.lsn-paper:not(.is-printing) .lsn-check{font-size:16.5px;}
  .lsn-paper:not(.is-printing) .lsn-cp-q{font-size:17.5px;}
  .lsn-paper:not(.is-printing) .lsn-piece-note,.lsn-paper:not(.is-printing) .lsn-rep-list{font-size:16px;line-height:1.55;}
  .lsn-paper:not(.is-printing) .lsn-piece-by{font-size:14px;}
  .lsn-paper:not(.is-printing) .lsn-piece-h h3{font-size:20px;font-weight:720;letter-spacing:-.012em;line-height:1.25;}

  /* Ba loại nền tô nhẹ: LÀM (mục tiêu / bài trả) · LƯU Ý · ÔN LẠI */
  .lsn-paper:not(.is-printing) .lsn-goals,.lsn-paper:not(.is-printing) .lsn-cp{background:#F4F2FD;border:0;border-radius:18px;
    padding:18px 18px 14px;margin:22px 0;}
  .lsn-paper:not(.is-printing) .lsn-cp{background:#fff;border:1px solid ${P.purple}33;}
  .lsn-paper:not(.is-printing) .lsn-recap{border:0;}
  .lsn-paper:not(.is-printing) .lsn-recap-grid{gap:10px;grid-template-columns:1fr;}
  .lsn-paper:not(.is-printing) .lsn-recap-step{background:#F7F5FC;border:0;border-radius:14px;padding:14px 16px;}
  .lsn-paper:not(.is-printing) .lsn-recap-step b{font-size:12px;letter-spacing:.09em;}
  .lsn-paper:not(.is-printing) .lsn-recap-step ul{font-size:16px;line-height:1.5;padding-left:20px;}
  .lsn-paper:not(.is-printing) .lsn-recap-msg,.lsn-paper:not(.is-printing) .lsn-msg{font-size:15.5px;line-height:1.5;border-radius:14px;padding:12px 14px;}
  .lsn-paper:not(.is-printing) .lsn-layers{gap:0;}
  .lsn-paper:not(.is-printing) .lsn-layer{background:none;border:0;border-top:1px solid ${P.line};border-radius:0;padding:16px 0;}
  .lsn-paper:not(.is-printing) .lsn-layer.is-current{background:${P.purpleTint};border:0;border-radius:14px;padding:16px;margin:4px 0;}
  .lsn-paper:not(.is-printing) .lsn-layer-no{font-size:12px;letter-spacing:.1em;color:${P.purple};background:none;padding:0;border-radius:0;}
  .lsn-paper:not(.is-printing) .lsn-cp h2{font-size:20px;}
  .lsn-paper:not(.is-printing) .lsn-layer-h b{font-size:16.5px;}
  .lsn-paper:not(.is-printing) .lsn-piece{margin-top:18px;padding-top:18px;}

  /* Bản nhạc: sát mép màn hình, không viền; hàng "Xem lớn" giữ lề chữ */
  .lsn-paper:not(.is-printing) .lsn-zoom-frame:not(.is-big) .lsn-score{margin:2px calc(-1 * max(var(--gut),env(safe-area-inset-left,0px))) 6px;
    border:0;border-radius:0;padding:0;background:none;}
  /* Nhúng trong /me: .lsn cắt tràn ngang và paper không có lề riêng ⇒ không tràn lề (tràn sẽ bị cắt mất khuông/ngoặc) */
  .lsn.is-embedded .lsn-paper:not(.is-printing){padding:0 6px 8px;}   /* chữ cách mép 12+6=18px như trang riêng */
  .lsn.is-embedded .lsn-paper:not(.is-printing) .lsn-zoom-frame:not(.is-big) .lsn-score{margin:2px -6px 6px;}
  .lsn-paper:not(.is-printing) .lsn-zoom-frame:not(.is-big) .lsn-zoom-hint{font-size:13px;color:${P.inkFaint};}
  .lsn-paper:not(.is-printing) .lsn-zoom-frame:not(.is-big) .lsn-zoom-btn{background:${P.purpleTint};border:0;box-shadow:none;
    border-radius:999px;padding:8px 14px;font-size:13.5px;}

  /* Thanh trên: nhẹ hơn, nút Lưu PDF thành nút phụ */
  .lsn-bar{background:#fff;backdrop-filter:none;padding:8px max(var(--gut,16px),env(safe-area-inset-right,0px)) 8px max(var(--gut,16px),env(safe-area-inset-left,0px));}
  .lsn-bar button{background:${P.purpleTint};color:${P.purple};border-color:transparent;font-size:13.5px;padding:8px 14px;border-radius:999px;}
  .lsn-foot{padding-top:18px;}
}
/* Máy ngang (thấp): thanh trên không dính, khỏi ăn 1/8 chiều cao màn hình */
@media (max-height:500px){
  .lsn-bar{position:static;}
}

/* ── IN GIÁO TRÌNH A4 ── */
@media print{
  @page{size:A4 portrait;margin:14mm 12mm;}
  .no-print{display:none !important;}
  .lsn{background:#fff;font-size:11.5pt;min-height:0;overflow:visible;}
  .lsn-paper{max-width:none;margin:0;padding:0;}
  .lsn-block,.lsn-head,.lsn-score,.lsn-fb{break-inside:avoid;page-break-inside:avoid;}
  .lsn-block{box-shadow:none;margin-bottom:10mm;border-color:#C9C4DA;}
  .lsn-head{border-top-width:3px;}
  .lsn-fb{overflow:visible;}
  .lsn-fb svg{min-width:0;width:100%;}
  .lsn-score-host{overflow:visible;}
  .lsn-score-host svg{max-width:100%;height:auto;break-inside:avoid;page-break-inside:avoid;}
  .lsn-notes{gap:34px;}
  .lsn-foot{position:running(footer);}
}
`
