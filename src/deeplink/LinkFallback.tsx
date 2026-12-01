// Đường thoát chung cho link app không mở được (mọi tính năng). Chỉ mở web khi người dùng CHẠM — không bao giờ tự chuyển.
// webUrl đã được classifyLink dựng lại trên tên miền chính thức.
//  · iOS: link target=_blank do chính app mở đi ra Safari, không quay lại app (cần nghiệm thu trên máy thật).
//  · Android: hệ điều hành có thể đưa lại cho LinkGateActivity → cổng chuyển thẳng sang trình duyệt chỉ định, không lặp.
import { Capacitor } from '@capacitor/core'
import type { DeepLinkTarget } from './resolveDeepLink'

const STORE_URL: Record<string, string> = {
  ios: 'https://apps.apple.com/vn/app/id6776205968',
  android: 'https://play.google.com/store/apps/details?id=com.vananhaudio.guitar',
}

export default function LinkFallback({ target }: { target: Extract<DeepLinkTarget, { kind: 'fallback' }> }) {
  const store = STORE_URL[Capacitor.getPlatform()]
  return (
    <>
      <p className="dl-note" role="alert">
        {target.reason === 'invalid'
          ? 'Liên kết không đúng hoặc đã hỏng. Hãy xin lại liên kết từ người gửi.'
          : 'Ứng dụng chưa mở được liên kết này. Bạn vẫn xem được trên web.'}
      </p>
      <a className="dl-btn" href={target.webUrl} target="_blank" rel="noopener noreferrer">Mở trên web</a>
      {target.reason === 'unsupported' && store && (
        <a className="dl-link" href={store} target="_blank" rel="noopener noreferrer">Kiểm tra bản cập nhật ứng dụng</a>
      )}
    </>
  )
}
