/**
 * The score. One position P runs through the whole site:
 * 0 flacon, 1 object, 2 nature, 3 silk, 4 scent, 5 to 6 finale.
 * Every camera move, lamp and material reads from these tracks.
 */
export type Key = [number, ...number[]]

/** monotone cubic, so a held value stays held and nothing overshoots */
export function track(keys: Key[]) {
  const n = keys.length, w = keys[0].length - 1
  const slopes = Array.from({ length: w }, (_, c) => {
    const d = keys.slice(1).map((k, i) => (k[c + 1] - keys[i][c + 1]) / (k[0] - keys[i][0]))
    return keys.map((_, i) => {
      if (i === 0 || i === n - 1) return 0
      const a = d[i - 1], b = d[i]
      if (a * b <= 0) return 0
      const h0 = keys[i][0] - keys[i - 1][0], h1 = keys[i + 1][0] - keys[i][0]
      const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0
      return (w1 + w2) / (w1 / a + w2 / b)
    })
  })
  return (p: number, out: number[] = []) => {
    let i = 0
    while (i < n - 2 && p > keys[i + 1][0]) i++
    const a = keys[i], b = keys[i + 1], h = b[0] - a[0]
    const t = Math.min(1, Math.max(0, (p - a[0]) / h)), t2 = t * t, t3 = t2 * t
    for (let c = 0; c < w; c++) {
      out[c] = (2 * t3 - 3 * t2 + 1) * a[c + 1] + (t3 - 2 * t2 + t) * h * slopes[c][i] + (-2 * t3 + 3 * t2) * b[c + 1] + (t3 - t2) * h * slopes[c][i + 1]
    }
    return out
  }
}

export interface State {
  // studio
  key: number; strips: number; lamp: number
  left: number; right: number; top: number; back: number
  flow: number; rise: number; land: number; stitch: number; far: number
  depth: number; ring: number; word: number; wordY: number; paint: number
  aperture: number; yaw: number
  // flora
  draw: number; live: number; macro: number; sheet: number; grow: number; open: number; gold: number
  // picture
  studio: number; veil: number; scent: number; exposure: number; focus: number
  // thread in the studio: hero, land, ring, scent, final
  w: number[]; spread: number; from: number; to: number; core: number; glow: number
}

//            P     x     y     z      tx    ty    tz    fov  roll  fit  sx     sy    psx  psy
const camera = track([
  [0.00, 0.30, 1.95, 11.3, 0.00, 1.27, 0.0, 20, 0.000, 1.45, 0.000, -.02, 0.00, -.01],
  [0.22, 0.30, 1.95, 11.2, 0.00, 1.27, 0.0, 20, 0.000, 1.45, 0.000, -.02, 0.00, -.01],
  [0.85, -2.7, 2.35, 8.20, 0.00, 1.24, 0.0, 22, 0.000, 1.45, 0.300, 0.00, 0.00, 0.30],
  [1.30, -2.1, 2.05, 8.00, 0.00, 1.24, 0.0, 22, 0.000, 1.45, 0.300, 0.00, 0.00, 0.30],
  [1.55, 0.60, 1.10, 4.20, 0.42, 0.72, 0.0, 22, 0.000, 0.62, 0.060, 0.00, 0.00, 0.00],
  [1.80, 0.72, 0.52, 1.35, 0.60, 0.43, 0.0, 24, 0.030, 0.18, 0.000, 0.00, 0.00, 0.00],
  [2.40, 0.72, 0.52, 1.35, 0.60, 0.43, 0.0, 24, 0.030, 0.18, 0.000, 0.00, 0.00, 0.00],
  [2.80, 14.6, 1.80, 5.90, 13.4, 0.80, 0.35, 32, -.050, 0.70, 0.000, 0.00, 0.00, 0.00],
  [3.05, 12.6, 1.75, 5.80, 11.6, 0.80, 0.35, 32, -.040, 0.70, 0.000, 0.00, 0.00, 0.00],
  [3.42, 9.40, 1.62, 5.00, 8.70, 0.72, 0.35, 32, 0.030, 0.70, 0.000, 0.00, 0.00, 0.00],
  [3.60, 3.90, 3.35, 3.60, 1.10, 2.20, 0.1, 30, 0.120, 0.70, 0.000, 0.00, 0.00, 0.00],
  [3.76, 0.62, 4.12, 1.24, 0.00, 2.50, .02, 24, 0.260, 0.52, 0.000, 0.00, 0.00, 0.00],
  [3.85, 0.50, 4.02, 1.30, 0.00, 2.49, .02, 24, 0.200, 0.52, 0.000, 0.00, 0.00, 0.00],
  [3.97, 1.35, 2.75, 3.70, 0.15, 1.85, 0.0, 25, 0.070, 0.75, 0.000, 0.00, 0.00, 0.00],
  [4.10, 1.55, 1.95, 4.60, 0.12, 1.25, 0.0, 24, 0.020, 1.00, 0.100, 0.00, 0.00, 0.00],
  [4.40, 0.55, 1.80, 10.6, 0.00, 1.26, 0.0, 21, 0.000, 1.45, 0.300, -.02, 0.00, 0.18],
  [4.90, 0.05, 1.80, 10.2, 0.00, 1.26, 0.0, 21, 0.000, 1.45, 0.300, -.02, 0.00, 0.18],
  [5.62, 0.65, 1.72, 15.6, 0.00, 1.28, 0.0, 19, 0.000, 1.60, 0.000, 0.25, 0.00, 0.24],
  [7.00, 0.65, 1.72, 15.6, 0.00, 1.28, 0.0, 19, 0.000, 1.60, 0.000, 0.25, 0.00, 0.24],
])
//             P    aperture yaw
const lens = track([
  [0.0, .10, 0.0], [1.0, .12, 0.0], [1.5, .5, 0], [1.80, 1.0, 0], [2.8, .9, 0], [3.45, .9, 0], [3.78, .75, 0], [3.98, .6, 0], [4.4, .12, 0], [5.0, .12, 0], [5.25, .22, .16], [5.6, .10, 0], [7, .10, 0],
])
//             P    key  strips lamp left right top back
const lamps = track([
  [0.0, .92, .62, .62, 1, 1, 1, 1],
  [0.9, .80, .35, .30, 1, 1, 1, 1],
  [1.5, .92, .50, .50, .8, 1, .6, 1.25],
  [1.82, .92, .50, .50, .5, .8, .3, 2.6],
  [2.9, .60, .20, .20, .8, .9, .8, .8],
  [3.62, .06, .05, .20, .7, .8, .75, .7],
  [3.76, .15, .10, .20, 1, 1, 1.0, .9],
  [3.86, .22, .12, .20, 1, 1, 1.0, .9],
  [4.0, .85, .25, .35, 1, 1, 1, 1],
  [4.4, .92, .72, .66, .62, .75, .8, .85],
  [5.0, .92, .80, .70, .60, .75, .8, .85],
  [5.55, .92, .66, .64, 1, 1, 1, 1.1],
  [7.0, .92, .66, .64, 1, 1, 1, 1.1],
])
//             P    flow rise land stitch far  depth ring word wordY paint
const cloth = track([
  [0.0, .74, 1, 0, 0, 0, 0, 1, 1, .93, 0],
  [0.32, .70, 1, 0, 0, 0, 0, 1, 1, .93, 0],
  [0.62, .62, 1, 0, 0, 0, 0, 1, 0, .93, 0],
  [1.45, .52, 1, 0, 0, 0, 0, 1, 0, .4, 0],
  [1.84, .52, 0, 0, 0, 0, .8, 1, 0, .4, 0],
  [2.3, .52, 0, 1, 0, 1, 0, 0, 0, .4, 0],
  [2.80, .52, 0, 1, 0, 1, 0, 0, 0, .4, 0],
  [3.08, .52, 0, 1, 1, 1, 0, 0, 0, .4, 0],
  [3.60, .52, 0, 1, 1, .9, 0, .0, 0, .4, 0],
  [3.73, .52, 0, .35, 1, .35, 0, .4, 0, .4, 0],
  [3.80, .48, .1, .05, 1, .1, 0, 1, 0, .4, 0],
  [3.90, .45, .2, 0, 1, 0, 0, 1, 0, .4, 0],
  [4.10, .45, .75, 0, 0, 0, 0, 1, 0, .4, .2],
  [4.40, .58, 1, 0, 0, 0, 0, 1, 0, .4, 1],
  [5.00, .70, 1, 0, 0, 0, 0, 1, 0, .4, 1],
  [5.60, .74, 1, 0, 0, 0, 0, 1, 0, .4, .25],
  [7.00, .74, 1, 0, 0, 0, 0, 1, 0, .4, .25],
])
//             P    hero land ring scent fin  spread from to   core glow
const thread = track([
  [0.0, 1, 0, 0, 0, 0, 0, 0, 1, .62, 1],
  [1.4, 1, 0, 0, 0, 0, 0, 0, 1, .62, 1],
  [1.84, 1, 0, 0, 0, 0, .06, 0, 1, 1.0, .4],
  [2.05, 0, 1, 0, 0, 0, 1.0, 0, 1, 1.0, 1],
  [3.38, 0, 1, 0, 0, 0, 1.0, 0, 1, 1.0, 1],
  [3.56, 0, 0, 1, 0, 0, .05, 0, 1, 1.2, 1.1],
  [3.70, 0, 0, 1, 0, 0, 0, .20, 1, 1.6, 1.1],
  [3.78, 0, 0, 1, 0, 0, 0, .50, 1, 1.8, 1],
  [3.83, 0, 0, 1, 0, 0, 0, .52, 1, 1.9, 0],
  [3.86, 0, 0, 0, 1, 0, 0, 0, 0, 1.0, 0],
  [4.00, 0, 0, 0, 1, 0, 0, 0, 0, 1.0, 1],
  [4.52, 0, 0, 0, 1, 0, 0, 0, 1, .55, 1],
  [5.0, 0, 0, 0, 1, 0, .05, 0, 1, .55, .9],
  [5.6, 0, 0, 0, 0, 1, 0, 0, 1, 1.0, .8],
  [7.0, 0, 0, 0, 0, 1, .05, 0, 1, 1.0, 1],
])
//             P    studio veil scent exposure
const picture = track([
  [0.0, 1, 0, .35, 1], [1.48, 1, 0, .35, 1], [1.62, 1, .20, .3, 1.06], [1.71, 1, .66, .25, 1.1], [1.79, 0, 1, .2, 1.1],
  [1.90, 0, 0, .25, 1], [2.86, 0, 0, .25, 1], [3.06, 1, 0, .3, 1], [4.0, 1, 0, .4, 1], [4.4, 1, 0, 1, 1], [5.0, 1, 0, 1, 1],
  [5.6, 1, 0, .5, 1], [7, 1, 0, .5, 1],
])
//               P     x     y     z     tx    ty    tz   fov  roll ap  gold
const nature = track([
  [1.62, -.10, 0.02, 0.62, -.02, 0.05, .10, 40, -.35, 1.0, .40],
  [1.95, -.34, -.16, 0.78, -.02, 0.03, .14, 40, -.22, 1.0, .62],
  [2.40, -.10, -.42, 0.86, 0.10, 0.04, .16, 38, -.05, 1.0, .70],
  [2.80, 0.52, -.28, 0.78, 0.40, 0.22, .22, 36, 0.14, 1.0, .62],
  [3.10, 0.95, 0.02, 0.70, 0.72, 0.34, .20, 34, 0.24, 1.0, .60],
])

export interface Shot { p: number[]; t: number[]; fov: number; roll: number; fit: number; shift: [number, number] }

const a: number[] = [], b: number[] = [], c: number[] = [], d: number[] = [], e: number[] = [], f: number[] = []

export function readStudio(P: number, portrait: number): Shot {
  camera(P, a)
  return { p: [a[0], a[1], a[2]], t: [a[3], a[4], a[5]], fov: a[6], roll: a[7], fit: a[8], shift: [a[9] + (a[11] - a[9]) * portrait, a[10] + (a[12] - a[10]) * portrait] }
}
export function readFlora(P: number): Shot & { aperture: number; gold: number } {
  nature(P, f)
  return { p: [f[0], f[1], f[2]], t: [f[3], f[4], f[5]], fov: f[6], roll: f[7], fit: 0, shift: [0, 0], aperture: f[8], gold: f[9] }
}

export const state = { w: [0, 0, 0, 0, 0], focus: 0 } as unknown as State

export function readState(P: number): State {
  const s = state
  lens(P, b); s.aperture = b[0]; s.yaw = b[1]
  lamps(P, b);[s.key, s.strips, s.lamp, s.left, s.right, s.top, s.back] = b
  cloth(P, c);[s.flow, s.rise, s.land, s.stitch, s.far, s.depth, s.ring, s.word, s.wordY, s.paint] = c
  thread(P, d); s.w = [d[0], d[1], d[2], d[3], d[4]]; s.spread = d[5]; s.from = d[6]; s.to = d[7]; s.core = d[8]; s.glow = d[9]
  picture(P, e);[s.studio, s.veil, s.scent, s.exposure] = e
  s.draw = 1; s.live = 1; s.macro = 1; s.sheet = 0; s.grow = 1; s.open = 0; s.gold = 0.3
  return s
}
