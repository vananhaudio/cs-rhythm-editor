// Bộ điều khiển Chrome thật (CDP, không phụ thuộc gói ngoài) cho kiểm thử nghiệm thu bản thử.
import { spawn } from 'node:child_process'
import { writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
export async function openChrome({ out, port = 9352, width = 420, height = 900, fakeMedia = true, extra = [] }) {
  mkdirSync(out, { recursive: true })
  const prof = mkdtempSync(join(tmpdir(), 'nopbai-chrome-'))
  const args = ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, `--window-size=${width},${height}`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', ...extra]
  if (fakeMedia) args.push('--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream')
  const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [...args, 'about:blank'], { stdio: 'ignore' })
  const wait = ms => new Promise(r => setTimeout(r, ms))
  let target
  for (let i = 0; i < 60 && !target; i++) { await wait(300); target = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(t => t.type === 'page')).catch(() => null) }
  if (!target) { chrome.kill(); throw new Error('không mở được Chrome') }
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r))
  let seq = 0; const pending = new Map(); const errors = []; const logs = []
  ws.onmessage = m => {
    const d = JSON.parse(m.data)
    if (d.id) { pending.get(d.id)?.(d); pending.delete(d.id) }
    else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text)
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') logs.push(d.params.args.map(a => a.value ?? a.description).join(' '))
  }
  const send = (method, params = {}) => new Promise(r => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text); return r.result?.result?.value }
  await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable')
  const api = {
    send, ev, wait, errors, logs,
    load: async url => { await send('Page.navigate', { url }); await wait(2200) },
    until: async (expr, what, ms = 9000) => { for (let t = 0; t < ms; t += 150) { if (await ev(expr)) return; await wait(150) } throw new Error('Hết giờ chờ: ' + what) },
    shot: async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(out, name + '.png'), Buffer.from(r.result.data, 'base64')) },
    // gắn tệp vào <input type=file> khớp selector (đúng như học sinh chọn tệp)
    setFiles: async (selector, files) => {
      const doc = await send('DOM.getDocument', { depth: 0 })
      const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector })
      if (!q.result.nodeId) throw new Error('không thấy ' + selector)
      await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files })
    },
    setOffline: on => send('Network.emulateNetworkConditions', { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
    close: () => { try { ws.close() } catch {} chrome.kill(); setTimeout(() => { try { rmSync(prof, { recursive: true, force: true, maxRetries: 3 }) } catch {} }, 800) },
  }
  await send('Network.enable')
  return api
}
