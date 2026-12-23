// development only: drives the page's own clock when the browser pauses animation in a hidden pane
import gsap from 'gsap'
import type { Experience } from './experience/Experience'
const w = window as unknown as Record<string, unknown> & { x?: Experience }
const breathe = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0) })
w.gsap = gsap
w.pump = async (seconds: number) => {
  const t0 = performance.now(); let last = t0, n = 0; const g = w.x?.renderer.getContext(), px = new Uint8Array(4)
  while (performance.now() - t0 < seconds * 1000) {
    gsap.ticker.tick()
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now
    if (w.x?.ready && !w.x.paused) { w.x.frame(dt); g!.readPixels(0, 0, 1, 1, g!.RGBA, g!.UNSIGNED_BYTE, px) }
    n++; await breathe()
  }
  return `${n} frames, ${((seconds * 1000) / n).toFixed(1)} ms each`
}
w.at = async (id: string, k: number, seconds = 1.5) => {
  const e = document.getElementById(id)!, len = id === 'signature' ? document.documentElement.scrollHeight - innerHeight - e.offsetTop : e.offsetHeight
  const X = w.x as unknown as { scale: number; applyScale(): void } | undefined
  if (X && X.scale < 0.8) { X.scale = 0.85; X.applyScale() }
  ;(w.lenis as { scrollTo(y: number, o: object): void }).scrollTo(e.offsetTop + (id === 'signature' ? len : len - innerHeight) * k, { immediate: true, force: true })
  return (w.pump as (s: number) => Promise<string>)(seconds)
}
