import gsap from 'gsap'
import type { Experience } from './Experience'
import { FLOOD, STRIKE } from './Embers'

/** Times the interface listens to, in seconds. */
export const cues = { before: 1.7, art: 4.1, lift: 6.6, through: 9.7, hero: 10.4, end: 12.3 }

const settled = { on: 0, clock: 60, cam: 1, draw: 1, seed: 0, live: 1, macro: 1, grow: 1, gold: 1, open: 1, hole: 1.8, studio: 1, light: 1, word: 1, thread: 1 }
const blank = { on: 1, clock: 0, cam: 0, draw: 0, seed: 0, live: 0, macro: 0, grow: 0, gold: 0.45, open: 0, hole: 0, studio: 0, light: 0, word: 0, thread: 0 }

/** A point of light, gold lines, colour, the flower, and through the flower into the studio. */
export function buildOpening(x: Experience, on: (cue: keyof typeof cues) => void) {
  const i = x.intro
  Object.assign(i, blank)
  const tl = gsap.timeline({ paused: true })
  tl.to(i, { clock: 12.3, duration: 12.3, ease: 'none' }, 0)
    .to(i, { cam: 0.06, duration: STRIKE, ease: 'sine.in' }, 0)
    .to(i, { cam: 0.3, duration: 2.5, ease: 'power2.inOut' }, STRIKE)
    .to(i, { cam: 0.62, duration: 2.85, ease: 'none' }, STRIKE + 2.5)
    .to(i, { seed: 1, duration: 0.5, ease: 'none' }, FLOOD)
    .to(i, { live: 1, duration: 2.5, ease: 'power2.inOut' }, 6.2)
    .to(i, { macro: 1, duration: 1.7, ease: 'sine.inOut' }, 6.7)
    .to(i, { grow: 1, duration: 1.8, ease: 'power3.out' }, 6.6)
    .to(i, { cam: 0.8, duration: 1.7, ease: 'sine.inOut' }, 6.8)
    .to(i, { cam: 1, duration: 1.75, ease: 'power2.in' }, 8.3)
    .to(i, { gold: 1, duration: 1.6, ease: 'sine.inOut' }, 7.6)
    .to(i, { open: 1, duration: 1.75, ease: 'power2.inOut' }, 8.2)
    .set(i, { studio: 1 }, 8.9)
    .to(i, { hole: 1.8, duration: 1.25, ease: 'power2.in' }, 8.95)
    .to(i, { light: 1, duration: 2.1, ease: 'power2.inOut' }, 9.5)
    .set(i, { on: 0 }, 10.22)
    .to(i, { thread: 1, duration: 2.0, ease: 'power2.inOut' }, 10.0)
    .to(i, { word: 1, duration: 1.9, ease: 'power1.inOut' }, 10.3)
  // a slow device stays with the flower until the bottle can be drawn
  tl.call(() => { if (!x.glassReady) { tl.pause(); x.glass.then(() => tl.resume(), () => {}) } }, undefined, 8.2)
  for (const k of Object.keys(cues) as (keyof typeof cues)[]) tl.call(on, [k], cues[k])
  return tl
}
export function settle(x: Experience) { Object.assign(x.intro, settled) }
