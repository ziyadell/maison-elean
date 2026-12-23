import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
gsap.registerPlugin(ScrollTrigger)

const q = (el: Element, s: string) => Array.from(el.querySelectorAll<HTMLElement>(s))
const road = (el: Element) => ({ trigger: el, start: 'top top', end: 'bottom bottom', scrub: 0.5 })

/** Letters come into focus, or leave it: a soft copy and a sharp one pass each other. Only opacity moves. */
type At = { duration: number; stagger?: gsap.NumberValue | gsap.StaggerVars; ease?: string }
const half = (el: Element, s: string, c: 'soft' | 'crisp') => q(el, `${s} .ch .${c}`)
function focus(tl: gsap.core.Timeline, el: Element, s: string, { duration: d, stagger, ease = 'none' }: At, at: number) {
  const soft = half(el, s, 'soft'), crisp = half(el, s, 'crisp')
  tl.fromTo(soft, { opacity: 0 }, { opacity: 0.8, duration: d * 0.45, stagger, ease }, at)
    .to(soft, { opacity: 0, duration: d * 0.5, stagger, ease }, at + d * 0.5)
    .fromTo(crisp, { opacity: 0 }, { opacity: 1, duration: d * 0.65, stagger, ease }, at + d * 0.35)
}
function blurOut(tl: gsap.core.Timeline, el: Element, s: string, { duration: d, stagger, ease = 'none' }: At, at: number) {
  tl.to(half(el, s, 'crisp'), { opacity: 0, duration: d * 0.6, stagger, ease }, at)
    .to(half(el, s, 'soft'), { opacity: 0.7, duration: d * 0.4, stagger, ease }, at)
    .to(half(el, s, 'soft'), { opacity: 0, duration: d * 0.55, stagger, ease }, at + d * 0.45)
}

/** Each chapter finds its words in its own way. Positions are fractions of the chapter's road. */
export function reveals(root: HTMLElement, light = false) {
  const at = (id: string) => root.querySelector<HTMLElement>('#' + id)!
  const made: gsap.core.Timeline[] = []
  const line = (id: string) => { const tl = gsap.timeline({ scrollTrigger: road(at(id)), defaults: { ease: 'none' } }); made.push(tl); return tl }

  // hero: the lens leaves the words as the flacon turns away
  line('flacon').to(q(at('flacon'), '.hero > *'), { autoAlpha: 0, y: -18, duration: 0.34, stagger: 0.05 }, 0.12).to({}, { duration: 0.01 }, 0.99)

  // object: a lamp passes over the lettering
  const o = at('object'), lit = (m: number) => ({ '--m': m })
  const sweep = q(o, '[data-lit]')
  sweep.forEach((e) => { e.style.maskImage = e.style.webkitMaskImage = 'linear-gradient(102deg,#000 calc(var(--m)*1% - 26%),rgba(0,0,0,.0) calc(var(--m)*1%))' })
  line('object').fromTo(sweep, lit(0), { ...lit(130), duration: 0.17, stagger: 0.03 }, 0.02).to(sweep, { autoAlpha: 0, duration: 0.1, stagger: 0.012 }, 0.84).to({}, { duration: 0.01 }, 0.99)

  // nature: focus travels through the word
  const n = at('nature')
  const nt = line('nature')
  focus(nt, n, '.sm', { duration: 0.10, stagger: { amount: 0.06, from: 'end' } }, 0.36)
  focus(nt, n, '.em', { duration: 0.13, stagger: { amount: 0.08, from: 'center' } }, 0.39)
  nt.fromTo(q(n, '.em .ch'), { scale: 1.35 }, { scale: 1, duration: 0.13, stagger: { amount: 0.08, from: 'center' } }, 0.39)
    .fromTo(n.querySelector('.pin'), { '--shade': 0 }, { '--shade': 1, duration: 0.2 }, 0.28)
    .fromTo(q(n, 'p'), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.09 }, 0.46)
    .to(q(n, '.em .ch'), { scale: 0.86, duration: 0.10, stagger: { amount: 0.05, from: 'edges' } }, 0.85)
    .to(q(n, 'p'), { opacity: 0, duration: 0.09 }, 0.87)
  blurOut(nt, n, '.em', { duration: 0.10, stagger: { amount: 0.05, from: 'edges' } }, 0.85)
  blurOut(nt, n, '.sm', { duration: 0.09 }, 0.87)
  nt.to(n.querySelector('.pin'), { '--shade': 0, duration: 0.06 }, 0.93).to({}, { duration: 0.01 }, 0.99)

  // silk: the words come up from behind a fold
  const s = at('silk')
  const fold = (el: HTMLElement, phase: number) => {
    const k = { rise: 0, cut: 0 }
    const draw = () => {
      const up: string[] = [], down: string[] = []
      for (let i = 0; i <= 18; i++) {
        const x = i / 18, w = 11 * Math.sin(x * 5.4 + phase + k.rise * 3) + 5 * Math.sin(x * 12.6 - k.rise * 4)
        up.push(`${x * 112 - 6}% ${125 - k.rise * 175 + w * (1 - k.rise)}%`); down.unshift(`${x * 112 - 6}% ${135 - k.cut * 185 + w}%`)
      }
      el.style.clipPath = `polygon(${[...up, ...down].join(',')})`
    }
    draw(); return { k, draw }
  }
  const tl = line('silk')
  q(s, '[data-fold]').forEach((el, i) => {
    const f = fold(el, i * 1.7)
    tl.to(f.k, { rise: 1, duration: 0.10, ease: 'sine.out', onUpdate: f.draw }, 0.10 + i * 0.028).to(f.k, { cut: 1, duration: 0.09, ease: 'sine.in', onUpdate: f.draw }, 0.54 + i * 0.012)
  })
  tl.to({}, { duration: 0.01 }, 0.99)

  // scent: nothing arrives, the air only stops bending
  const c = at('scent'), warp = document.querySelector('#air feDisplacementMap'), one = c.querySelector('.one'), two = c.querySelector('.other')
  const bend = (v: number) => ({ attr: { scale: v } })
  if (light) line('scent') // phones bend the words themselves, the air filter is too heavy for them
    .fromTo(one, { autoAlpha: 0, skewX: -16, y: 34 }, { autoAlpha: 1, skewX: 0, y: 0, duration: 0.13 }, 0.13).to(one, { autoAlpha: 0, skewX: 14, y: -34, duration: 0.09 }, 0.37)
    .fromTo(two, { autoAlpha: 0, skewX: -16, y: 34 }, { autoAlpha: 1, skewX: 0, y: 0, duration: 0.13 }, 0.45).fromTo(q(c, '.hint'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.08 }, 0.58)
    .to(two, { skewX: 14, y: -34, duration: 0.09 }, 0.86).to([two, ...q(c, '.hint')], { autoAlpha: 0, duration: 0.09 }, 0.86).to({}, { duration: 0.001 }, 0.999)
  else line('scent')
    .set([one, two], { filter: 'url(#air)' }, 0)
    .fromTo(one, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.10 }, 0.13).fromTo(warp, bend(190), { ...bend(0), duration: 0.14 }, 0.12)
    .to(warp, { ...bend(210), duration: 0.11 }, 0.36).to(one, { autoAlpha: 0, duration: 0.07 }, 0.39)
    .fromTo(two, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.08 }, 0.45).to(warp, { ...bend(0), duration: 0.14 }, 0.47)
    .fromTo(q(c, '.hint'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.08 }, 0.58)
    .to(warp, { ...bend(240), duration: 0.12 }, 0.84).to([two, ...q(c, '.hint')], { autoAlpha: 0, duration: 0.09 }, 0.86).to({}, { duration: 0.001 }, 0.999)

  // signature: the name opens from the middle, where the flacon stands
  const e = at('signature')
  const st = line('signature')
  st
    .fromTo(e.querySelector('.mark2'), { clipPath: 'inset(-30% 50% -10% 50%)' }, { clipPath: 'inset(-30% -1% -10% -1%)', duration: 0.24, ease: 'power2.out' }, 0.40)
    .fromTo(q(e, '.ways, footer'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.10, stagger: 0.05 }, 0.68).to({}, { duration: 0.01 }, 0.99)

  focus(st, e, '.beyond', { duration: 0.12, stagger: { amount: 0.08, from: 'center' } }, 0.52)

  return () => made.forEach((t) => { t.scrollTrigger?.kill(); t.kill() })
}

/** words of the opening, laid on the same clock as the picture */
export function openingWords(tl: gsap.core.Timeline, el: HTMLElement) {
  const cap = el.querySelector('.caption')
  gsap.set([...half(el, '', 'soft'), ...half(el, '', 'crisp'), cap], { opacity: 0 })
  focus(tl, el, '.a', { duration: 0.9, stagger: 0.045, ease: 'sine.inOut' }, 2.05)
  blurOut(tl, el, '.a', { duration: 0.6, stagger: 0.016, ease: 'sine.inOut' }, 3.65)
  focus(tl, el, '.b1', { duration: 0.8, stagger: 0.03, ease: 'sine.inOut' }, 4.1)
  focus(tl, el, '.b2', { duration: 1.2, stagger: { each: 0.1, from: 'end' }, ease: 'sine.inOut' }, 4.45)
  blurOut(tl, el, '.b1', { duration: 0.8, stagger: 0.02, ease: 'sine.inOut' }, 6.8)
  blurOut(tl, el, '.b2', { duration: 0.8, stagger: 0.02, ease: 'sine.inOut' }, 6.95)
  tl.to(cap, { opacity: 1, duration: 1.2 }, 2.6).to(cap, { opacity: 0, duration: 0.7 }, 6.9)
}
/** the hero lettering is found by the lens */
export function heroWords(el: HTMLElement, calm: boolean) {
  gsap.set(el, { visibility: 'visible' })
  if (calm) return
  focus(gsap.timeline(), el, '.beyond', { duration: 1.4, stagger: { amount: 0.6, from: 'random' }, ease: 'sine.inOut' }, 0)
  gsap.fromTo(q(el, '.cta'), { '--k': 0, opacity: 0 }, { opacity: 1, duration: 1.4, delay: 0.7, stagger: 0.25 })
}
