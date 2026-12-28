// Menu của Class Social — DỮ LIỆU, không chứa logic hiển thị.
// Trang chủ (/me) là mục ĐẦU TIÊN (logo cũng về /me, nhưng không phải cách duy nhất).
// Thứ tự = mô hình: trên CON NGƯỜI / CỘNG ĐỒNG → giữa LỚP HỌC (động, ClassNav) + HỌC TẬP → dưới CÔNG CỤ.
// Cộng đồng = mục trong chính Social; Học tập / Công cụ = destination ra app hiện có.
import type { LucideIcon } from 'lucide-react'
import { BookMarked, BookOpen, BookText, Drum, GraduationCap, House, LayoutGrid, Library, MessageCircle, Mic, Users } from 'lucide-react'
import { LEARN_PATH, type SocialSection } from './resolveMeRoute'
import { TOOLS } from './tools'

export type NavItem =
  | { kind: 'section'; id: SocialSection; label: string; icon: LucideIcon }
  // Mở cùng tab, tải trang đầy đủ (không iframe) — Back của trình duyệt quay lại /me
  | { kind: 'destination'; id: string; label: string; icon: LucideIcon; href: string; hint?: string }
  // Chưa mở đại trà: hiện khoá, KHÔNG bấm được (không tự đặt luật phân quyền mới)
  | { kind: 'restricted'; id: string; label: string; icon: LucideIcon; note: string }

export type NavGroup = { id: string; title: string; items: NavItem[] }

export const HT_ONLY_NOTE = 'Dành cho lớp Hành trình'

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'community',
    title: 'Cộng đồng',
    items: [
      { kind: 'section', id: 'home', label: 'Trang chủ', icon: House },
      { kind: 'section', id: 'stories', label: '1001 Câu Chuyện', icon: BookText },
      { kind: 'section', id: 'friends', label: 'Bạn bè', icon: Users },
      { kind: 'section', id: 'chat', label: 'Trò chuyện', icon: MessageCircle },
      // Ban nhạc = Teamlab (/teamlab, proxy Netlify) — mở cùng tab, tải trang đầy đủ như mọi destination
      { kind: 'destination', id: 'band', label: 'Ban nhạc', icon: Drum, href: '/teamlab' },
    ],
  },
  {
    id: 'learning',
    title: 'Học tập',
    items: [
      { kind: 'destination', id: 'learn', label: 'App học', icon: GraduationCap, href: LEARN_PATH, hint: 'Bài học, luyện tập và tiến độ của bạn' },
      { kind: 'destination', id: 'khobaigiang', label: 'Kho bài giảng', icon: BookOpen, href: '/khobaigiang', hint: 'Video bài giảng của Thầy' },
      { kind: 'restricted', id: 'giaotrinh', label: 'Kho giáo trình', icon: BookMarked, note: HT_ONLY_NOTE },
      { kind: 'restricted', id: 'thuvien', label: 'Thư viện bản nhạc', icon: Library, note: HT_ONLY_NOTE },
    ],
  },
  {
    id: 'tools',
    title: 'Công cụ âm nhạc',
    items: [
      // MBO 05.2: vào thẳng giao diện TeamLab (không tự bật "Chọn bài", BandSpace không phải cửa bắt buộc); "Ban nhạc" ở trên vẫn như cũ.
      { kind: 'destination', id: 'phongthu', label: 'Phòng thu', icon: Mic, href: '/teamlab/phongthu', hint: 'Chọn bài và thu âm' },
      // Công cụ dùng nhiều nhất hiện ngay; đủ danh sách ở "Tất cả công cụ" (/me/tools)
      ...TOOLS.filter(t => t.featured).map(t => ({ kind: 'destination' as const, id: t.id, label: t.label, icon: t.icon, href: t.href, hint: t.hint })),
      { kind: 'section', id: 'tools', label: 'Tất cả công cụ', icon: LayoutGrid },
    ],
  },
]
