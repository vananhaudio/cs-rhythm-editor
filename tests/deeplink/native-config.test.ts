// Ba nơi khai đường dẫn (bảng đích trong app · AASA · AndroidManifest) phải khớp nhau.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { APP_SCHEME, DEEP_LINK_ROUTES, LINK_HOST } from '../../src/deeplink/resolveDeepLink.ts'

const read = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
const prefixes = DEEP_LINK_ROUTES.map(r => r.pathPrefix).sort()

test('Android: intent-filter autoVerify đúng host, đúng các tiền tố của bảng đích — không rộng hơn', () => {
  const m = read('android/app/src/main/AndroidManifest.xml')
  const filters = [...m.matchAll(/<intent-filter([^>]*)>([\s\S]*?)<\/intent-filter>/g)]
  const verified = filters.filter(f => f[1].includes('autoVerify="true"'))
  assert.equal(verified.length, 1)
  const data = [...verified[0][2].matchAll(/<data ([^/]*(?:\/(?!>)[^/]*)*)\/>/g)].map(d => d[1])
  assert.ok(data.every(d => d.includes('android:scheme="https"') && d.includes(`android:host="${LINK_HOST}"`)))
  assert.deepEqual(data.map(d => /android:pathPrefix="([^"]+)"/.exec(d)?.[1]).sort(), prefixes)
  assert.match(m, new RegExp(`android:scheme="${APP_SCHEME}" android:host="open"`))
  assert.match(m, /android:launchMode="singleTask"/)
})

test('AASA nhận đúng các tiền tố của bảng đích', () => {
  const c = JSON.parse(read('public/.well-known/apple-app-site-association')).applinks.details[0].components as { '/': string; exclude?: boolean }[]
  assert.deepEqual(c.filter(x => !x.exclude).map(x => x['/'].replace(/\?\*$/, '')).sort(), prefixes)
})

test('iOS: entitlement applinks đúng host, gắn cho cả Debug và Release; scheme riêng; chuyển link cho Capacitor', () => {
  assert.deepEqual([...read('ios/App/App/App.entitlements').matchAll(/<string>([^<]+)<\/string>/g)].map(m => m[1]), [`applinks:${LINK_HOST}`])
  assert.equal(read('ios/App/App.xcodeproj/project.pbxproj').match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g)?.length, 2)
  assert.match(read('ios/App/App/Info.plist'), new RegExp(`<key>CFBundleURLSchemes</key>\\s*<array>\\s*<string>${APP_SCHEME}</string>`))
  const d = read('ios/App/App/AppDelegate.swift')
  assert.match(d, /ApplicationDelegateProxy\.shared\.application\(app, open: url/)
  assert.match(d, /continue: userActivity/)
  assert.match(read('ios/App/Podfile'), /pod 'CapacitorApp'/)
})

test('nút Back Android giữ nguyên: plugin App tắt bộ xử lý Back mặc định', () => {
  assert.equal(JSON.parse(read('capacitor.config.json')).plugins.App.disableBackButtonHandler, true)
  assert.match(read('android/capacitor.settings.gradle'), /:capacitor-app/)
  assert.match(read('android/app/capacitor.build.gradle'), /:capacitor-app/)
})

test('web không đổi: lớp Deep Linking chỉ gắn trong app native, plugin nạp động', () => {
  assert.match(read('src/AppRouter.tsx'), /IS_NATIVE_CAPACITOR && <DeepLinkHost \/>/)
  assert.match(read('src/deeplink/native.ts'), /import\('@capacitor\/app'\)/)
})
