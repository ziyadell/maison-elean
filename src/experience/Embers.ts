import * as THREE from 'three'
import { Sparks } from './Sparks'
import { track } from './score'
import type { Curve } from './Thread'

/** the moment the light touches the heart of the flower, and the moment colour floods in, in seconds */
export const STRIKE = 1.45, FLOOD = 4.75
const line = track([[STRIKE, 0], [1.8, 0.16], [2.5, 0.40], [3.5, 0.72], [4.5, 1], [60, 1]])
/** how much of the engraving is drawn */
export const drawnAt = (t: number) => line(t)[0]
/** how far the point of light has come */
export const reach = (t: number) => 0.02 + 0.98 * Math.pow(Math.min(1, Math.max(0, (t + 0.16) / (STRIKE + 0.16))), 1.5)
/** out of the dark in a long spiral, down to the heart of the flower */
export const arrive: Curve = (u, time, o) => {
  const k = 1 - u, r = 0.66 * Math.pow(k, 1.1), a = -1.05 + 8.2 * Math.pow(k, 0.92)
  o.set(Math.cos(a) * r + 0.012 * Math.sin(u * 17 + time), Math.sin(a) * r * 0.86 - 0.05 * k, 0.012 + 0.27 * Math.pow(k, 0.9) + 0.05 * k * Math.sin(u * 12 + time * 0.7))
}

/** what the light throws off while it draws */
export class Embers {
  private ember: Sparks; private burst: Sparks; private comet: Sparks
  constructor(ink: TexImageSource, born: TexImageSource, share: number) {
    const N = 512, read = (im: TexImageSource) => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im as CanvasImageSource, 0, 0, N, N); return g.getImageData(0, 0, N, N).data }
    const lines = read(ink), order = read(born)
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, g = () => (rnd() + rnd() + rnd() - 1.5) / 1.5
    // when the pen passes each value of the drawing order
    const when = new Float32Array(256)
    for (let v = 0; v < 256; v++) { const want = (v / 255 + 0.02) / 1.12; let a = STRIKE, b = 4.5; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (drawnAt(m) < want) a = m; else b = m } when[v] = a }
    const n = Math.round(9000 * share), d = new Float32Array(n * 12)
    for (let i = 0, tries = 0; i < n && tries < n * 60; tries++) {
      const px = Math.floor(rnd() * N), py = Math.floor(rnd() * N), j = (py * N + px) * 4; if (lines[j] < 100) continue
      const u = (px / N) * 2 - 1, v = 1 - (py / N) * 2, r = Math.hypot(u, v) || 1; if (r < 0.28 && rnd() < 0.6) continue
      const e = 0.10 + 0.55 * rnd() * rnd()
      d.set([u, v, 0.012, when[order[j]], (u / r) * e * 0.8 + g() * 0.20, (v / r) * e * 0.8 + g() * 0.20 + 0.04, 0.10 + 0.55 * rnd() * rnd(), 0.45 + 1.5 * rnd() * rnd(), rnd(), rnd(), rnd(), rnd()], i * 12); i++
    }
    this.ember = new Sparks(d, n, 0.10)
    const m = Math.round(3600 * share), b = new Float32Array(m * 12)
    for (let k = 0; k < m; k++) {
      const second = k > m / 2, a = rnd() * 6.283, e = (second ? 0.8 : 0.5) + 2.6 * Math.pow(rnd(), 2.6), up = rnd()
      b.set([second ? Math.cos(a) * 0.08 : 0, second ? Math.sin(a) * 0.08 : 0, 0.03, (second ? FLOOD + 0.12 : STRIKE) + rnd() * (second ? 0.22 : 0.10), Math.cos(a) * e * (1 - up * 0.5), Math.sin(a) * e * (1 - up * 0.5), e * up * 0.95, 0.5 + 1.8 * rnd() * rnd(), rnd(), rnd(), rnd(), rnd()], k * 12)
    }
    this.burst = new Sparks(b, m, 0.22)
    const h = Math.round(2000 * share), c = new Float32Array(h * 12), o = new THREE.Vector3()
    for (let k = 0; k < h; k++) {
      const at = (STRIKE + 0.06) * Math.pow((k + rnd()) / h, 0.8) - 0.06, near = k % 2 === 0; arrive(reach(at), 40 + at, o)
      c.set([o.x, o.y, o.z, at, g() * (near ? 0.03 : 0.16), g() * (near ? 0.03 : 0.16), g() * (near ? 0.03 : 0.16), near ? 0.07 + 0.05 * rnd() : 0.3 + 1.1 * rnd() * rnd(), rnd(), rnd(), rnd(), near ? 0.95 : rnd() * 0.8], k * 12)
    }
    this.comet = new Sparks(c, h, 0.05)
  }
  compile(r: THREE.WebGLRenderer, cam: THREE.Camera) { return Promise.all([this.ember, this.burst, this.comet].map((s) => r.compileAsync(s.scene, cam))) }
  draw(r: THREE.WebGLRenderer, cam: THREE.Camera, height: number, t: number, focus: number, aperture: number) {
    const go = (s: Sparks, size: number, gain: number) => { const u = s.u; u.uT.value = t; u.uH.value = height; u.uFocus.value = focus; u.uAperture.value = aperture * 0.55; u.uSize.value = size; u.uGain.value = gain; r.render(s.scene, cam) }
    if (t > STRIKE && t < 7.6) go(this.burst, t < 4 ? 0.85 : 1.5, t < 4 ? 0.6 : 0.85)
    if (t > STRIKE && t < 6.6) go(this.ember, 1.25, 1.15)
    if (t < 3.2) go(this.comet, 0.8, 0.85)
  }
}
