// Cầu nối tới plugin @capacitor/app (chỉ nạp trong app native — bản web không tải).
import { Capacitor } from '@capacitor/core'
import type { LinkSource } from './deepLinkInbox'

// Bọc plugin trong object: trả thẳng proxy của Capacitor từ hàm async sẽ bị coi là thenable.
const load = () => import('@capacitor/app').then(m => ({ App: m.App }))

export const nativeLinkSource: LinkSource = {
  onUrlOpen: async cb => (await load()).App.addListener('appUrlOpen', e => cb(e.url)),
  getLaunchUrl: async () => (await (await load()).App.getLaunchUrl())?.url ?? null,
}

/**
 * capacitor.config.json đặt App.disableBackButtonHandler = true để việc cài plugin KHÔNG đổi hành vi nút Back của app.
 * Hàm này bật bộ xử lý của plugin chỉ trong lúc cần, và trả lại như cũ khi dọn.
 */
export function bindAndroidBack(onBack: () => void): () => void {
  if (Capacitor.getPlatform() !== 'android') return () => undefined
  let stopped = false
  let remove: (() => void) | null = null
  void load().then(async ({ App }) => {
    const h = await App.addListener('backButton', onBack)
    if (stopped) { void h.remove(); return }
    await App.toggleBackButtonHandler({ enabled: true })
    remove = () => { void App.toggleBackButtonHandler({ enabled: false }); void h.remove() }
    if (stopped) remove()
  }).catch(() => undefined)
  return () => { stopped = true; remove?.(); remove = null }
}
