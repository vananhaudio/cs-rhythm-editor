// ── Schema tài liệu học (Lesson Document) — dùng chung cho 24 buổi SOLO-01 ──
// Một buổi = LessonDoc (metadata) + danh sách section. Bật/tắt section tuỳ buổi:
// chỉ cần KHÔNG khai báo section đó trong mảng `sections`.
// Nội dung nhạc lưu ở dạng CÓ CẤU TRÚC (alphaTex) → alphaTab render khuông + TAB.

import type { Stroke, StrokeAct } from '../elearn/strumPatterns'

export interface LessonMeta {
  programCode: string        // 'SOLO01'
  programName: string        // 'SOLO GUITAR CĂN BẢN'
  sessionNo: number          // 1..24
  title: string              // tiêu đề buổi
  stageLabel?: string        // 'Chặng 1 · Từ giai điệu đến Solo Guitar'
  backHref?: string          // '/solo01'
}

/** Một nốt trên bản đồ cần đàn. string: 1 = Mi cao … 6 = Mi trầm (chuẩn alphaTab). */
export interface FretDot {
  string: number
  fret: number
  name: string               // 'C'
  nameVi?: string            // 'Đô'
  zone: number               // 1 | 2 | 3
  root?: boolean             // tô đậm (nốt trụ)
}

export interface FretZone {
  no: number
  label: string              // 'Vùng 1 — Đầu cần'
  tag?: string               // nhãn ngắn vẽ trên sơ đồ (mặc định 'VÙNG {no}')
  fromFret: number
  toFret: number
  strings: [number, number]  // [dây cao nhất, dây thấp nhất] theo số dây (1..6)
  hint?: string
  color: string
  /** true = chỉ dùng để phân MÀU + chú thích, không vẽ khung vùng trên sơ đồ
   *  (vd nhóm theo quãng tám — các nốt cùng quãng tám không nằm gọn một ô chữ nhật) */
  hidden?: boolean
}

/** Ký âm một ô nhịp (cùng format StrumScore của Điệu đệm hát). Mỗi phần tử `beats` = các cú đánh trong 1 phách. */
export interface StrumBar {
  beatsPerBar: 2 | 3 | 4
  beats: { frac: number; label?: string; act?: StrokeAct; dir?: Stroke; accent?: boolean }[][]
}

/** PHỤ LỤC: phần chuyên sâu của buổi. `appendix: true` ở MỌI loại phần; các phần phụ lục liền nhau nằm sau đuôi buổi,
 *  được gom vào một khung mặc định THU GỌN, không tính vào hoàn thành buổi. Máy chưa cập nhật bỏ qua cờ và hiện như thường. */
export type LessonSection = LessonSectionBody & { appendix?: boolean
  /** Trình bày liền mạch như trang sách: các phần `sach` đứng cạnh nhau không viền, không cách; tiêu đề rỗng thì không in. */
  sach?: boolean }
export type LessonSectionBody =
  | { kind: 'objectives'; title?: string; items: string[] }
  /** Ôn lại: buổi trước đã có gì, buổi này chồng thêm gì */
  | {
      kind: 'recap'
      title: string
      steps: { label: string; items: string[] }[]
      message?: string
    }
  /** Cùng một đoạn nhạc qua nhiều buổi — mỗi tầng một bản nhạc ngắn để nhìn ra tiến bộ */
  | {
      kind: 'layers'
      title: string
      lead?: string
      layers: { label: string; what: string; tex: string; current?: boolean }[]
      note?: string
    }
  | { kind: 'note'; title?: string; text: string }
  /** Video ôn nhanh (clip ngắn cắt từ bài giảng) — phát bằng YouTubeLesson. `url` là link YouTube bất kỳ dạng
   *  (thường Unlisted): link chỉ nằm trong class_lesson_content nên chỉ học viên có quyền giáo trình của lớp đọc được. */
  | { kind: 'video'; title: string; url: string; duration?: string; note?: string
      /** Thời điểm khối được thêm (ISO UTC 'Z', vd. 2026-11-01T05:30:12.123Z) — công cụ chèn ghi MỘT lần. Thẻ "Ôn nhanh" trên Feed /me (G3)
       *  sắp theo trường này; thiếu/sai định dạng ⇒ thẻ không hiện (khối vẫn phát bình thường trong buổi học). Không dùng để hiển thị. */
      added_at?: string }
  /** Một cách đệm có ký âm trực quan (dùng lại bộ vẽ của /dieudemhat) — thêm 10/2026 cho CB2.T3 Buổi 01. */
  | {
      kind: 'strum'
      label?: string            // 'Cách 1'
      name: string
      tempo?: string            // '♩ = 65'
      strum: StrumBar
      guitar: string            // ký hiệu viết gọn
      durations?: string
      legend?: string
      howTo: string
    }
  /** Sơ đồ dọc "Phần của bài ↓ cách đệm" (dùng lại ddh-flow của /dieudemhat). */
  | { kind: 'flow'; title: string; lead?: string; steps: { label: string; value: string }[]; note?: string }
  | {
      kind: 'fretboard'
      title: string
      lead?: string
      frets: number             // số ngăn hiển thị
      zones: FretZone[]
      dots: FretDot[]
      legend?: string[]
    }
  | {
      kind: 'score'
      title: string
      subtitle?: string
      lead?: string
      tex: string               // alphaTex (khuông + TAB)
      /** MusicXML của đúng đoạn này. Có trường này → khắc bằng bộ khắc Nhịp phách, số phách đỏ trên lời,
       *  giữ số ô gốc; bản cũ không hiểu trường này vẫn hiện `tex` như thường. */
      beatXml?: string
      tempo?: string            // '♩ = 60'
      guidance?: string[]       // gạch đầu dòng ngắn dưới bản nhạc
      marks?: { at: string; text: string }[]   // chú thích chuyển vùng
    }
  | {
      kind: 'repertoire'
      title: string
      candidates: string[]
      status: 'pending' | 'ready'
      pendingText?: string
      /** bản nhạc thật (khuông + TAB) khi giáo viên đã cung cấp nguồn */
      pieces?: {
        title: string
        composer?: string
        note?: string          // giọng / vùng / cách dùng
        tex: string            // alphaTex sinh từ MusicXML
        tempo?: string
        barsPerRow?: number    // hạ xuống 3 khi bản nhạc có lời, cho chữ đủ chỗ
        marks?: { at: string; text: string }[]
        guidance?: string[]
      }[]
      annotationTypes?: string[]
      assets?: { label: string; href: string; type: 'musicxml' | 'pdf' | 'svg' | 'tab' | 'audio' | 'video' }[]
    }
  | { kind: 'assignment'; title?: string; items: { label: string; text: string }[]; message?: string }
  | { kind: 'checklist'; title?: string; items: string[] }
  | { kind: 'studentNotes'; title?: string; lines?: number }
  /** Tài liệu dạng văn bản (vd "Ôn tập 7 ngày" của Hành trình 2027) — chuỗi khối tự do */
  | { kind: 'study'; tag?: string; title: string; blocks: StudyBlock[] }
  /** Bài trả (checkpoint năng lực) đặt NGAY trong mạch buổi — xem docs/GIAO-TRINH-CHUAN.md.
   *  id ổn định trong chương trình + buổi ('4.1'); required mặc định true; accepts mặc định ['text','video_link'].
   *  Trong /me: nút TRẢ BÀI + trạng thái tại chỗ. Trang công khai / in PDF: hiện tĩnh. */
  | CheckpointSection

/** Cách học viên chứng minh đã đạt. V1 chạy được: text, video_link. Các loại còn lại để dành (chưa có hạ tầng). */
export type CheckpointAccept = 'text' | 'video_link' | 'image' | 'audio' | 'quiz' | 'exam' | 'interaction'

/** Tiêu chí chấm của MỘT bài trả (đợt 3): công khai cho học sinh thấy trước khi nộp. Thầy chấm từng tiêu chí 0..diem. */
export interface RubricCriterion { id: string; ten: string; diem: number; goiY?: string }

export interface CheckpointSection {
  kind: 'checkpoint'
  id: string                  // '4.1' — khớp ^[0-9A-Za-z][0-9A-Za-z._-]{0,15}$, KHÔNG trùng trong cùng buổi
  title: string
  prompt?: string             // yêu cầu cụ thể: cần chứng minh điều gì
  required?: boolean          // mặc định true — đủ mọi checkpoint bắt buộc ĐẠT = xong buổi
  accepts?: CheckpointAccept[]
  /** Tiêu chí chấm (đợt 3). Không có = Thầy chỉ nhận xét + Đạt/Làm lại như trước. Tổng điểm = tổng `diem` các tiêu chí. */
  rubric?: RubricCriterion[]
  /** Bài trả TRẮC NGHIỆM tự chấm (accepts: ['quiz']) hoặc CÂU KIỂM TRA tự chấm một lượt (accepts: ['exam'] + exam) — docs/QUIZ-CHECKPOINT-V1.md, docs/THIET-KE-NOP-BAI-DUNG-CHUNG.md.
   *  CHỈ câu hỏi + lựa chọn + gợi ý. ĐÁP ÁN KHÔNG BAO GIỜ nằm ở đây (blocks công khai với học viên): đáp án ở server. */
  quiz?: CheckpointQuiz
  /** Câu của «Bài kiểm tra cuối buổi»: số câu và điểm tối đa. Câu trắc nghiệm của bài kiểm tra chỉ tính điểm lần xác nhận đầu. */
  exam?: { no: number; points: number }
  /** Đề thực hành nằm TRONG cùng khối bài kiểm tra: lời đề, bản nhạc, dòng hợp âm, bảng tiêu chí (một khối duy nhất cho câu). */
  de?: { noiDung: string; tex?: string; dong?: string; bang?: string[][] }
  /** CHỈ RUNTIME — khung XEM TRƯỚC giao diện Trả bài cho giáo viên khi buổi chưa có bài trả thật.
   *  KHÔNG bao giờ lưu trong class_lesson_content; không nộp được; không in. */
  preview?: boolean
}

/** Một câu trắc nghiệm / checkpoint. single = chọn đúng 1 · multiple = chọn đúng CẢ TẬP (thiếu/thừa đều sai). */
export interface CheckpointQuiz {
  mode: 'single' | 'multiple'
  question: string
  options: { id: string; text: string }[]
  /** hiện khi trả lời chưa đúng (không phải đáp án) */
  hint?: string
  /** tiếng của đề (nút nghe) */
  audio?: string
  /** phương án bằng hình chấm Bùm / Chát, theo id lựa chọn */
  figures?: Record<string, { kick: number[]; snare: number[] }>
}

/** Khối nội dung trong section 'study'. Ô '___' trong bảng = chỗ học viên tự điền. */
export type StudyBlock =
  | { b: 'h'; text: string }
  | { b: 'p'; text: string }
  | { b: 'ul'; items: string[] }
  | { b: 'ol'; items: string[] }
  | { b: 'table'; rows: string[][] }                 // hàng đầu = tiêu đề cột
  | { b: 'callout'; label: string; text: string }   // hộp nhấn (MỤC TIÊU, LỖI DỄ MẮC…)
  | { b: 'write'; label?: string; lines: number }   // chỗ trống để viết
  /** Ảnh nhạc cụ đặt cạnh nhau, dưới mỗi ảnh một chấm màu và tên. */
  | { b: 'drums'; items: { src: string; alt: string; dot: 'bum' | 'chat' | 'hihat'; name: string }[]; credit?: string
      rong?: true }                                    // ảnh giữ tỷ lệ tự nhiên, rộng hết cột (trang sách); app cũ vẫn hiện ảnh ô vuông
  /** Một nút nghe đơn giản. */
  | { b: 'listen'; label: string; src: string }
  /** Chấm tròn trên trục phách: vị trí tính bằng phách (0 = đầu phách 1). Chát hàng trên, Bùm hàng dưới. */
  | { b: 'dots'; alt: string; kick: number[]; snare: number[]; say?: string }
  /** Bản lời + hợp âm (kiểu trang hợp âm): mỗi phần có ký hiệu A/B/A′, tên, màu nhẹ, dòng `[Am]lời` và nút nghe riêng. Không khuông nhạc. `an` = ẩn ký hiệu (bài kiểm tra). */
  | { b: 'chords'; title?: string; note?: string; an?: boolean
      parts: { tag: string; name: string; tone: 0 | 1 | 2 | 3; lines: string[]; listen?: string }[]
      listen?: { label: string; src: string } }
  | { b: 'download'; title: string; note?: string; label: string; href: string  // tệp PDF tải về (href tuyệt đối https)
      /** PHIẾU THỰC HÀNH của buổi (Lesson để học · Worksheet để thực hành): bài có khối này thì KHÔNG hiện nút "Lưu PDF" cả bài. */
      worksheet?: true
      /** href là video YouTube: bấm nghe mở trình phát NGAY TẠI CHỖ, không mở tab mới. Bản cũ bỏ qua cờ và hiện liên kết như thường. */
      player?: true }

export interface LessonDoc {
  meta: LessonMeta
  sections: LessonSection[]
}
