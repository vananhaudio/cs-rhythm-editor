// MỨC HIỂN THỊ GIÁO TRÌNH — chuẩn nền tảng, dùng chung mọi khóa.
// App native đóng gói sẵn web bên trong nên không tự theo kịp giáo trình mới trên máy chủ.
// Mỗi loại khối khai MỨC TỐI THIỂU của trình hiển thị cần có. Bản app mang RENDERER_LEVEL thấp hơn mức cần
// thì (với bản app từ khi có chuẩn này) hiện dòng "Cập nhật ứng dụng để xem phần này" thay vì bỏ lặng.
//
// QUY TẮC KHI THÊM THÀNH PHẦN TRÌNH BÀY MỚI (khối study, loại phần, loại câu hỏi…):
//   1. Đăng ký nó vào bảng dưới với mức = RENDERER_LEVEL + 1, rồi tăng RENDERER_LEVEL.
//   2. `npm run test:lesson-compat` phải đạt (bắt khối chưa đăng ký).
//   3. Trước khi xuất bản giáo trình dùng nó: `scripts/lesson-compat.ts` cho biết mức cần so với mức app đang ở kho.

import type { LessonSection, StudyBlock } from './lessonTypes'

/** Mức của trình hiển thị trong bản build này. Mức 1 = trước ngày 15/12/2026 (app 1.8.1 và cũ hơn, không có chuẩn này).
 *  Mức 2 = thêm khối ảnh trống, nút nghe, thanh chấm, trình phát YouTube trong bài, câu kiểm tra loại exam.
 *  Mức 3 = thêm khối bản lời + hợp âm (`chords`, Đệm hát 2 Buổi 4–5). */
export const RENDERER_LEVEL = 3

/** Mức tối thiểu của từng loại khối study. Thêm loại mới mà quên khai → test:lesson-compat đỏ. */
export const STUDY_BLOCK_LEVEL: Record<StudyBlock['b'], number> = {
  h: 1, p: 1, ul: 1, ol: 1, table: 1, callout: 1, write: 1, download: 1,
  drums: 2, listen: 2, dots: 2,
  chords: 3,
}

/** Mức của MỘT khối study (kể cả điều kiện riêng: tải về dạng trình phát trong bài). */
export function studyBlockLevel(bl: { b: string; player?: unknown }): number {
  const base = (STUDY_BLOCK_LEVEL as Record<string, number | undefined>)[bl.b]
  if (base === undefined) return Infinity            // loại chưa từng biết ⇒ không bản nào hiển thị được
  return bl.b === 'download' && bl.player ? Math.max(base, 2) : base
}

/** Mức của một loại phần (section). Loại chưa khai = 1 nếu nó từng có sẵn ở app mức 1, ngược lại Infinity. */
export const SECTION_KINDS_LEVEL1 = new Set([
  'objectives', 'recap', 'layers', 'note', 'strum', 'flow', 'fretboard', 'score', 'video', 'repertoire',
  'assignment', 'checklist', 'studentNotes', 'study', 'checkpoint',
])

export function sectionLevel(s: LessonSection): number {
  const k = (s as { kind: string }).kind
  if (!SECTION_KINDS_LEVEL1.has(k)) return Infinity
  let lv = 1
  if (k === 'study') for (const b of (s as { blocks?: StudyBlock[] }).blocks ?? []) lv = Math.max(lv, studyBlockLevel(b))
  if (k === 'checkpoint' && JSON.stringify((s as { accepts?: unknown }).accepts ?? '').includes('exam')) lv = Math.max(lv, 2)
  return lv
}

/** Mức cần để xem ĐẦY ĐỦ một buổi. Infinity = có thành phần mà không bản app nào hiểu. */
export function requiredLevel(sections: LessonSection[]): number {
  return sections.reduce((m, s) => Math.max(m, sectionLevel(s)), 1)
}

/** Dòng báo cho khối mà bản build này chưa hiểu (khối lạ do giáo trình mới hơn app). */
export const NEED_UPDATE_TEXT = 'Phần này cần phiên bản ứng dụng mới hơn để hiển thị. Hãy cập nhật ứng dụng để xem đầy đủ.'
