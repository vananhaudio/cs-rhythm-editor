// Ba nơi khai đường dẫn (bảng đích trong app · AASA · AndroidManifest) phải khớp nhau.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { APP_SCHEME, LINK_HOST } from '../../src/deeplink/resolveDeepLink.ts'
import { LINK_RULES } from '../../src/deeplink/classifyLink.ts'

const read = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
// route có "associated": false (hiện không còn) = app MỞ được qua scheme riêng (tvaguitar://, nút trên web) nhưng CHƯA khai trong AASA/manifest (L5 — chỉ bật khi bản app đã công khai)
type RouteX = { pathPrefix: string; associated?: boolean; aasaComponent?: string; androidPathPattern?: string }
const assoc = (LINK_RULES.routes as RouteX[]).filter(r => r.associated !== false)
// route khai mẫu riêng (aasaComponent/androidPathPattern) = chỉ một PHẦN của tiền tố (vd. phòng Studio trong /teamlab/band/) → không khai cả tiền tố
const prefixes = assoc.filter(r => !r.androidPathPattern).map(r => r.pathPrefix).sort()
const patterns = assoc.filter(r => r.androidPathPattern).map(r => r.androidPathPattern as string).sort()
const aasaPatterns = assoc.filter(r => r.aasaComponent).map(r => r.aasaComponent as string).sort()
const manifest = () => read('android/app/src/main/AndroidManifest.xml').replace(/<!--[\s\S]*?-->/g, '')
const activity = (name: string) => [...manifest().matchAll(/<activity\b[\s\S]*?<\/activity>/g)].map(a => a[0]).find(a => a.includes(`android:name="${name}"`)) ?? ''
const GATE = '.deeplink.LinkGateActivity'
const JAVA = 'android/app/src/main/java/com/vananhaudio/guitar/deeplink/'

test('Android: intent-filter autoVerify đúng host, đúng các tiền tố của bảng đích — không rộng hơn', () => {
  const m = manifest()
  const filters = [...m.matchAll(/<intent-filter([^>]*)>([\s\S]*?)<\/intent-filter>/g)]
  const verified = filters.filter(f => f[1].includes('autoVerify="true"'))
  assert.equal(verified.length, 1)
  const data = [...verified[0][2].matchAll(/<data ([^/]*(?:\/(?!>)[^/]*)*)\/>/g)].map(d => d[1])
  assert.ok(data.every(d => d.includes('android:scheme="https"') && d.includes(`android:host="${LINK_HOST}"`)))
  assert.deepEqual(data.map(d => /android:pathPrefix="([^"]+)"/.exec(d)?.[1]).filter(Boolean).sort(), prefixes)
  assert.deepEqual(data.map(d => /android:pathPattern="([^"]+)"/.exec(d)?.[1]).filter(Boolean).sort(), patterns)
  assert.equal(data.length, prefixes.length + patterns.length)
  assert.match(m, new RegExp(`android:scheme="${APP_SCHEME}" android:host="open"`))
  assert.match(activity('.MainActivity'), /android:launchMode="singleTask"/)
})

test('MỘT cổng dùng chung: link https chỉ vào LinkGateActivity; MainActivity chỉ còn biểu tượng app + scheme riêng', () => {
  const gate = activity(GATE), main = activity('.MainActivity')
  assert.match(gate, /android:autoVerify="true"/)
  assert.match(gate, /android:exported="true"/)
  assert.match(gate, /android:taskAffinity=""/)
  assert.match(gate, /android:excludeFromRecents="true"/)
  assert.match(gate, /@android:style\/Theme\.NoDisplay/)
  assert.doesNotMatch(main, /android:scheme="https"/)
  assert.equal(manifest().match(/android:scheme="https" android:host=/g)?.length, 2)
  assert.match(manifest(), /<queries>[\s\S]*android\.intent\.action\.VIEW[\s\S]*android:scheme="https"[\s\S]*<\/queries>/)
})

test('cổng Android đọc CHUNG bộ luật; Java không chép lại host, đường dẫn hay mẫu tham số', () => {
  assert.match(read('android/app/build.gradle'), /main \{ assets\.srcDirs \+= \['\.\.\/\.\.\/src\/deeplink\/rules'\] \}/)
  assert.match(read(JAVA + 'LinkClassifier.java'), /RULES_FILE = "deeplink-rules\.json"/)
  const java = (read(JAVA + 'LinkClassifier.java') + read(JAVA + 'LinkGateActivity.java')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/ .*$/gm, '')
  for (const s of [LINK_HOST, 'teamlab', 'publicSong', ...LINK_RULES.routes.map(r => r.paramPattern)]) assert.ok(!java.includes(s), s)
})

test('cổng chỉ gọi trình duyệt ĐÍCH DANH (không thể tự gọi lại mình) và chỉ chuyển địa chỉ, không chuyển dữ liệu lạ', () => {
  const gate = read(JAVA + 'LinkGateActivity.java')
  assert.match(gate, /\.setPackage\(browser\)/)
  assert.match(gate, /found\.remove\(getPackageName\(\)\)/)
  assert.equal(gate.match(/new Intent\(Intent\.ACTION_VIEW, url\)/g)?.length, 1)
  assert.doesNotMatch(gate, /putExtra|getExtras|createChooser/)
})

test('AASA nhận đúng các tiền tố của bảng đích', () => {
  const c = JSON.parse(read('public/.well-known/apple-app-site-association')).applinks.details[0].components as { '/': string; exclude?: boolean }[]
  const inc = c.filter(x => !x.exclude).map(x => x['/'])
  assert.deepEqual(inc.filter(x => !aasaPatterns.includes(x)).map(x => x.replace(/\?\*$/, '')).sort(), prefixes)
  assert.deepEqual(inc.filter(x => aasaPatterns.includes(x)).sort(), aasaPatterns)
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
