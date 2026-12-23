import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
gsap.registerPlugin(ScrollTrigger)

const q = (el: Element, s: string) => Array.from(el.querySelectorAll<HTMLElement>(s))
const road = (el: Element) => ({ trigger: el, start: 'top top', end: 'bottom bottom', scrub: 0.5 })

/** Each chapter finds its words in its own way. Positions are fractions of the chapter's road. */
export function reveals(root: HTMLElement) {
  const at = (id: string) => root.querySelector<HTMLElement>('#' + id)!
  const made: gsap.core.Timeline[] = []
  const line = (id: string) => { const tl = gsap.timeline({ scrollTrigger: road(at(id)), defaults: { ease: 'none' } }); made.push(tl); return tl }

  // hero: the lens leaves the words as the flacon turns away
  line('flacon').to(q(at('flacon'), '.hero > *'), { autoAlpha: 0, filter: 'blur(9px)', duration: 0.34, stagger: 0.05 }, 0.12).to({}, { duration: 0.01 }, 0.99)

  // object: a lamp passes over the lettering
  const o = at('object'), lit = (m: number) => ({ '--m': m })
  const sweep = q(o, '[data-lit]')
  sweep.forEach((e) => { e.style.maskImage = e.style.webkitMaskImage = 'linear-gradient(102deg,#000 calc(var(--m)*1% - 26%),rgba(0,0,0,.0) calc(var(--m)*1%))' })
  line('object').fromTo(sweep, lit(0), { ...lit(130), duration: 0.17, stagger: 0.03 }, 0.02).to(sweep, { autoAlpha: 0, duration: 0.1, stagger: 0.012 }, 0.84).to({}, { duration: 0.01 }, 0.99)

  // nature: focus travels through the word
  const n = at('nature')
  line('nature')
    .fromTo(q(n, '.sm .ch'), { opacity: 0, filter: 'blur(14px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.10, stagger: { amount: 0.06, from: 'end' } }, 0.36)
    .fromTo(q(n, '.em .ch'), { opacity: 0, filter: 'blur(34px)', scale: 1.35 }, { opacity: 1, filter: 'blur(0px)', scale: 1, duration: 0.13, stagger: { amount: 0.08, from: 'center' } }, 0.39)
    .fromTo(n.querySelector('.pin'), { '--shade': 0 }, { '--shade': 1, duration: 0.2 }, 0.28)
    .fromTo(q(n, 'p'), { opacity: 0, filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.09 }, 0.46)
    .to(q(n, '.em .ch'), { opacity: 0, filter: 'blur(30px)', scale: 0.86, duration: 0.10, stagger: { amount: 0.05, from: 'edges' } }, 0.85)
    .to([...q(n, '.sm .ch'), ...q(n, 'p')], { opacity: 0, filter: 'blur(14px)', duration: 0.09 }, 0.87)
    .to(n.querySelector('.pin'), { '--shade': 0, duration: 0.06 }, 0.93).to({}, { duration: 0.01 }, 0.99)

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
  line('scent')
    .set([one, two], { filter: 'url(#air)' }, 0)
    .fromTo(one, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.10 }, 0.13).fromTo(warp, bend(190), { ...bend(0), duration: 0.14 }, 0.12)
    .to(warp, { ...bend(210), duration: 0.11 }, 0.36).to(one, { autoAlpha: 0, duration: 0.07 }, 0.39)
    .fromTo(two, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.08 }, 0.45).to(warp, { ...bend(0), duration: 0.14 }, 0.47)
    .fromTo(q(c, '.hint'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.08 }, 0.58)
    .to(warp, { ...bend(240), duration: 0.12 }, 0.84).to([two, ...q(c, '.hint')], { autoAlpha: 0, duration: 0.09 }, 0.86).to({}, { duration: 0.001 }, 0.999)

  // signature: the name opens from the middle, where the flacon stands
  const e = at('signature')
  line('signature')
    .fromTo(e.querySelector('.mark2'), { clipPath: 'inset(-30% 50% -10% 50%)' }, { clipPath: 'inset(-30% -1% -10% -1%)', duration: 0.24, ease: 'power2.out' }, 0.40)
    .fromTo(q(e, '.beyond .ch'), { opacity: 0, filter: 'blur(12px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.12, stagger: { amount: 0.08, from: 'center' } }, 0.52)
    .fromTo(q(e, '.ways, footer'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.10, stagger: 0.05 }, 0.68).to({}, { duration: 0.01 }, 0.99)

  return () => made.forEach((t) => { t.scrollTrigger?.kill(); t.kill() })
}

/** words of the opening, laid on the same clock as the picture */
export function openingWords(tl: gsap.core.Timeline, el: HTMLElement) {
  const a = q(el, '.a .ch'), b1 = q(el, '.b1 .ch'), b2 = q(el, '.b2 .ch'), cap = el.querySelector('.caption')
  gsap.set([...a, ...b1, ...b2], { opacity: 0 }); gsap.set(cap, { opacity: 0 })
  tl.fromTo(a, { opacity: 0, filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.9, stagger: 0.045, ease: 'power2.out' }, 2.05)
    .to(a, { opacity: 0, filter: 'blur(12px)', duration: 0.6, stagger: 0.016, ease: 'power1.in' }, 3.65)
    .to(cap, { opacity: 1, duration: 1.2 }, 2.6)
    .fromTo(b1, { opacity: 0, filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.8, stagger: 0.03, ease: 'power2.out' }, 4.1)
    .fromTo(b2, { opacity: 0, filter: 'blur(22px)' }, { opacity: 1, filter: 'blur(0px)', duration: 1.3, stagger: { each: 0.1, from: 'end' }, ease: 'power2.out' }, 4.45)
    .to([...b1, ...b2], { opacity: 0, filter: 'blur(20px)', duration: 0.9, stagger: 0.02, ease: 'power1.in' }, 6.8)
    .to(cap, { opacity: 0, duration: 0.7 }, 6.9)
}
/** the hero lettering is found by the lens */
export function heroWords(el: HTMLElement, calm: boolean) {
  gsap.set(el, { visibility: 'visible' })
  if (calm) return
  gsap.fromTo(q(el, '.beyond .ch'), { opacity: 0, filter: 'blur(18px)' }, { opacity: 1, filter: 'blur(0px)', duration: 1.5, stagger: { amount: 0.7, from: 'random' }, ease: 'power2.out' })
  gsap.fromTo(q(el, '.cta'), { '--k': 0, opacity: 0 }, { opacity: 1, duration: 1.4, delay: 0.7, stagger: 0.25 })
}
