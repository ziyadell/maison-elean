// Opens the site in a separate headless Edge on the dedicated graphics card and runs a list of steps.
// node tools/eye.mjs <url> <width> <height> <outDir> <steps.json> [--mobile] [--calm] [--nogl] [--net=9,170]
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
const [url, W, H, out, file, ...flags] = process.argv.slice(2), has = (f) => flags.includes(f)
const steps = JSON.parse(readFileSync(file, 'utf8')); mkdirSync(out, { recursive: true })
const port = 9300 + Math.floor(Math.random() * 500), dir = `${process.env.TEMP}\\elean-eye-${port}`
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--force_high_performance_gpu', '--use-angle=d3d11', '--no-first-run', '--disable-extensions', '--disable-sync', '--disk-cache-size=1', '--disable-gpu-shader-disk-cache', '--disable-component-update', '--disable-background-networking', '--disable-breakpad', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--js-flags=--expose-gc', ...(has('--nogl') ? ['--disable-gpu', '--disable-3d-apis'] : []), `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' })
const nap = (ms) => new Promise((r) => setTimeout(r, ms))
let ws, id = 0; const wait = new Map(), log = []
const call = (method, params = {}) => new Promise((ok, no) => { const n = ++id; wait.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params })) })
const js = async (expression) => { const r = await call('Runtime.evaluate', { expression: `(async()=>{${expression}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'page error'); return r.result.value }
const finish = async (code) => { try { await Promise.race([call('Browser.close'), nap(1500)]) } catch {} edge.kill(); await nap(600); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) } catch {} process.exit(code) }
process.stdin.on('data', () => finish(2)); process.stdin.unref?.()
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => finish(2))
setTimeout(() => { console.log('time limit'); finish(2) }, Number(process.env.LIMIT ?? 100) * 1000)
try {
  let tab; for (let i = 0; i < 60 && !tab; i++) { await nap(250); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page') } catch {} }
  ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r))
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w.no(new Error(d.error.message)) : w.ok(d.result) } else if (d.method === 'Runtime.exceptionThrown') log.push('EXC ' + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).slice(0, 300)); else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) log.push(d.params.type + ' ' + d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 700)); else if (d.method === 'Network.responseReceived' && d.params.response.status >= 400) log.push(d.params.response.status + ' ' + d.params.response.url) }
  await call('Runtime.enable'); await call('Page.enable'); if (!has('--quiet')) await call('Network.enable') // it keeps a copy of everything sent
  const net = flags.find((f) => f.startsWith('--net='))?.slice(6).split(',').map(Number) // megabits a second, delay in ms
  if (net) await call('Network.emulateNetworkConditions', { offline: false, latency: net[1], downloadThroughput: net[0] * 125000, uploadThroughput: net[0] * 60000 })
  const mobile = has('--mobile')
  await call('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: mobile ? 2.5 : 1, mobile })
  if (mobile) await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  if (has('--calm')) await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await call('Page.navigate', { url })
  for (const s of steps) {
    if (s.js) { const v = await js(s.js); if (v !== undefined) console.log(typeof v === 'string' ? v : JSON.stringify(v)) }
    if (s.wait) await nap(s.wait)
    if (s.key) for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: s.key, code: s.code ?? s.key, windowsVirtualKeyCode: s.vk ?? 0, text: type === 'keyDown' ? s.text : undefined })
    if (s.move) await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: s.move[0], y: s.move[1] })
    if (s.click) for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x: s.click[0], y: s.click[1], button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 })
    if (s.drag) { const [a, b, c, d] = s.drag; await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a, y: b }); await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: a, y: b, button: 'left', clickCount: 1 }); for (let i = 1; i <= 14; i++) { await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a + ((c - a) * i) / 14, y: b + ((d - b) * i) / 14, button: 'left', buttons: 1 }); await nap(16) } await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c, y: d, button: 'left', clickCount: 1 }) }
    if (s.wheel) for (let i = 0; i < (s.times ?? 1); i++) { await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: +W / 2, y: +H / 2, deltaX: 0, deltaY: s.wheel }); await nap(s.gap ?? 30) }
    if (s.tap) { await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: s.tap[0], y: s.tap[1] }] }); await nap(40); await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
    if (s.shot) { const r = await call('Page.captureScreenshot', { format: 'jpeg', quality: 90 }); writeFileSync(`${out}/${s.shot}.jpg`, Buffer.from(r.data, 'base64')) }
  }
  if (log.length) console.log('LOG\n' + [...new Set(log)].slice(0, 12).join('\n')); else console.log('no console errors')
  await finish(0)
} catch (e) { console.log('FAILED ' + e.message, log.slice(0, 6).join('\n')); await finish(1) }
