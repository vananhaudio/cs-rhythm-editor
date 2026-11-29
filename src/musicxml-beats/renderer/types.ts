import type { BeatMapDocument } from "../beatMap.ts";
import type { Diagnostic } from "../model.ts";
import type {
  ScoreAnnotation,
  CountingLevel,
  CompoundCountingMode,
} from "../annotations.ts";
import type { GroupingSelection } from "../meterGrouping.ts";
import type { SourceHarmony, SourceLyric, SourceNote } from "../sourceTags.ts";
export interface ScoreSettings {
  compoundCountingMode?: CompoundCountingMode;
  /** Cách chia nhịp lẻ do người dùng chọn. Renderer chỉ chuyển tiếp, không tự quyết. */
  grouping?: GroupingSelection;
  countingLevel?: CountingLevel;
  orientation?: "portrait" | "landscape";
  showBeats: boolean;
  color: string;
  sizePt: number;
  distance: number;
  /** Vị trí hàng số phách. Bỏ trống = "below-lyrics" (hành vi đang dùng của công cụ). */
  beatPlacement?: "below-lyrics" | "above-lyrics";
  /** Chỉ gắn số phách ở các khuông này (vd ["1"] khi khuông 2 là khuông đệm). Bỏ trống = mọi khuông. */
  beatStaves?: string[];
  /** Ghi đè tuỳ chọn khắc Verovio (vd chừa chỗ viết tay). Bỏ trống = bố cục chuẩn. */
  layoutOverrides?: Record<string, string | number | boolean>;
}
export const DEFAULT_SCORE_SETTINGS: ScoreSettings = {
  showBeats: true,
  color: "#dc2626",
  sizePt: 7,
  distance: 2,
};
export interface TemporalAnchor extends ScoreAnnotation {
  measureId: string;
  staff: string;
  timestamp: string;
  /** xml:id của neo rỗng trong lưới (pass 1) mà nhãn này bám vào. */
  anchorId?: string;
}
export interface ScorePage {
  number: number;
  svg: string;
  width: number;
  height: number;
}
export interface AnnotatedScore {
  pages: ScorePage[];
  diagnostics: Diagnostic[];
  /** Cảnh báo không chặn (ví dụ nhịp lẻ chưa chọn cách chia). Bản nhạc vẫn khắc bình thường. */
  notices: Diagnostic[];
  beatMap: BeatMapDocument;
  anchors: TemporalAnchor[];
  version: string;
  originalMEI: string;
  renderedMEI: string;
  /** Mọi nốt/lặng nguồn, id đã có mặt y nguyên trong SVG. Tra bằng `noteIndex`. */
  sourceNotes: SourceNote[];
  /** svgId → nốt nguồn. Lập một lần lúc khắc, click không phải quét gì. */
  noteIndex: ReadonlyMap<string, SourceNote>;
  /** svgId → dòng lời nguồn (id gắn ở MEI, xem meiIdentity.ts). */
  lyricIndex: ReadonlyMap<string, SourceLyric>;
  /** svgId → hợp âm nguồn. */
  harmonyIndex: ReadonlyMap<string, SourceHarmony>;
  /** Lời/hợp âm nguồn KHÔNG gắn được danh tính — panel phải nói thật, không đoán. */
  unresolvedIdentity: ReadonlySet<string>;
  /**
   * Nốt nguồn mà bản khắc KHÔNG vẽ ra (lặng cả ô — Verovio không giữ id, đã đo
   * ở Nội dung 2). Con trỏ bàn phím bỏ qua chúng: không nhảy tới chỗ vô hình.
   */
  unresolvedNotes: ReadonlySet<string>;
}
/** Future PDF/PNG converters consume these SAME SVG pages, never rerender the source. */
export interface ScoreExportSource {
  pages: readonly ScorePage[];
}
