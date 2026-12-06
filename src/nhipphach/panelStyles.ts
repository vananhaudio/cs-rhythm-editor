import type { CSSProperties } from "react";
import { VV_OVERLAY } from "../lib/useVisualViewportBox.ts";

/** Khung hộp thoại dùng chung: "Bản nhạc của tôi" và "Thư viện bản nhạc". */
export const phu: CSSProperties = {
  ...VV_OVERLAY,   // bám vùng nhìn thấy (bàn phím không che ô tìm); panel gọi useVisualViewportBox()
  background: "rgba(24,24,27,.55)",
  display: "flex",
  alignItems: "flex-start",
  justifyContent: "center",
  padding: "calc(var(--vv-h, 100vh) * 0.05) 16px",
  zIndex: 60,
};
export const hop: CSSProperties = {
  background: "var(--surface)",
  borderRadius: 14,
  width: "min(680px, 100%)",
  maxHeight: "calc(var(--vv-h, 100vh) * 0.9)",
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
  boxShadow: "0 18px 48px rgba(0,0,0,.28)",
};
