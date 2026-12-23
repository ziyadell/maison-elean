import { useCallback, useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import type { Experience, Focus } from '../experience/Experience'
import { Chars, Line, Mark, markFile } from './bits'
import { byId, chapters } from './chapters'
import { heroWords, openingWords, reveals } from './reveals'
import { Sound } from './Sound'

const base = import.meta.env.BASE_URL
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const light = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900
const webgl = () => { try { return !!document.createElement('canvas').getContext('webgl2') && !new URLSearchParams(location.search).has('still') } catch { return false } }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
type Phase = 'load' | 'opening' | 'site'

export function App() {
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), main = useRef<HTMLElement>(null), words = useRef<HTMLDivElement>(null)
  const hero = useRef<HTMLDivElement>(null), inkPath = useRef<SVGPathElement>(null), curtain = useRef<HTMLDivElement>(null), run = useRef<SVGPathElement>(null), still = useRef<SVGPathElement>(null)
  const tip = useRef<HTMLDivElement>(null), index = useRef<HTMLDialogElement>(null), knob = useRef<SVGGElement>(null)
  const x = useRef<Experience | null>(null), lenis = useRef<Lenis | null>(null), reel = useRef<gsap.core.Timeline | null>(null), sound = useRef<Sound | null>(null)
  const place = useRef({ id: 'flacon', P: 0 }), jumping = useRef(false)
  const [round, setRound] = useState(0) // the picture is rebuilt if the graphics card drops it
  const [phase, setPhase] = useState<Phase>('load'), [flat, setFlat] = useState(() => !webgl())
  const [current, setCurrent] = useState('flacon'), [on, setOn] = useState(false), [focus, setFocus] = useState<Focus>(null), [menu, setMenu] = useState(false), [saving, setSaving] = useState('')
  const phaseRef = useRef<Phase>('load'); phaseRef.current = phase
  const focusRef = useRef<Focus>(null); focusRef.current = focus

  /** where the page stands on the score */
  const read = useCallback(() => {
    const y = scrollY, max = document.documentElement.scrollHeight - innerHeight
    let c = chapters[0], k = 0
    for (const ch of chapters) {
      const el = document.getElementById(ch.id); if (!el) continue
      const top = el.offsetTop; if (y < top - 1) break
      const len = ch === chapters[chapters.length - 1] ? max - top : el.offsetHeight
      c = ch; k = Math.min(1, Math.max(0, (y - top) / Math.max(1, len)))
    }
    return { c, P: c.from + (c.to - c.from) * k, all: max > 0 ? y / max : 0 }
  }, [])

  const goto = useCallback(async (id: string, at?: number) => {
    const c = byId(id), el = document.getElementById(id); if (!c || !el || jumping.current) return
    const last = c === chapters[chapters.length - 1], len = last ? document.documentElement.scrollHeight - innerHeight - el.offsetTop : el.offsetHeight - (at === undefined ? 0 : 0)
    const y = el.offsetTop + len * (at ?? c.rest)
    const here = chapters.findIndex((v) => v.id === place.current.id), there = chapters.indexOf(c)
    x.current?.setFocus(null)
    if (Math.abs(here - there) <= 1 && !calm) { lenis.current?.scrollTo(y, { duration: 2.6, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2) }); return }
    jumping.current = true
    await gsap.to(curtain.current, { opacity: 1, duration: calm ? 0.15 : 0.55, ease: 'power2.inOut' })
    if (lenis.current) lenis.current.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y)
    ScrollTrigger.update(); await wait(calm ? 60 : 260)
    ScrollTrigger.getAll().forEach((t) => (t.getTween?.() as gsap.core.Tween | undefined)?.progress(1))
    jumping.current = false
    await gsap.to(curtain.current, { opacity: 0, duration: calm ? 0.2 : 1.1, ease: 'power2.inOut' })
  }, [])

  const enter = useCallback((quiet = false) => {
    setPhase('site'); document.documentElement.classList.remove('locked')
    lenis.current?.start(); if (hero.current) heroWords(hero.current, calm || quiet)
    requestAnimationFrame(() => ScrollTrigger.refresh())
  }, [])

  // ---- load the campaign ----
  useEffect(() => {
    let dead = false
    if (round === 0) document.documentElement.classList.add('locked')
    if (round === 0 && location.hash.length < 2) { history.scrollRestoration = 'manual'; scrollTo(0, 0) }
    const pen = { v: 0 }, ink = inkPath.current
    if (ink) gsap.set(ink, { strokeDasharray: 1, strokeDashoffset: 1 })
    const draw = (v: number) => gsap.to(pen, { v, duration: 0.8, overwrite: true, onUpdate: () => ink && gsap.set(ink, { strokeDashoffset: 1 - pen.v }) })
    const direct = round > 0 || !!byId(location.hash.slice(1)) || calm || flat || new URLSearchParams(location.search).has('skip')
    const land = async (engine: Experience | null) => {
      if (engine) { const { settle } = await import('../experience/opening'); settle(engine) }
      if (dead) return
      if (root.current) root.current.dataset.tone = 'dark'
      if (round > 0) return
      enter(true)
      const id = location.hash.slice(1); if (byId(id) && id !== 'flacon') { await wait(80); await goto(id) }
    }
    ;(async () => {
      if (flat || !canvas.current) { draw(1); await wait(300); return land(null) }
      try {
        const { Experience } = await import('../experience/Experience')
        if (dead) return
        const e = new Experience(canvas.current, { calm, light }); x.current = e
        canvas.current.addEventListener('webglcontextlost', (ev) => {
          ev.preventDefault(); e.stop(); reel.current?.kill(); setFocus(null); if (root.current) root.current.dataset.tone = 'dark'
          if (phaseRef.current !== 'site') enter(true)
          if (round < 2) setTimeout(() => !dead && setRound(round + 1), 900); else setFlat(true)
        }, { once: true })
        await e.load(base, draw, direct); await document.fonts.ready
        e.glass.catch((err) => { if (dead) return; console.error(err); reel.current?.kill(); x.current?.stop(); setFlat(true); if (phaseRef.current !== 'site') enter(true) })
        if (dead) return
        e.listener = { onFocus: setFocus, onHover: (h) => tipFor(h), onTurn: (d) => { const b = document.querySelector('.turnbar'); b?.setAttribute('aria-valuenow', String(d)); b?.setAttribute('aria-valuetext', d ? `Turned ${Math.abs(d)} degrees ${d > 0 ? 'right' : 'left'}` : 'Facing you') }, onStir: (v) => sound.current?.stir(v, /flacon|silk|scent|signature/.test(place.current.id) ? 1 : 0.45), onTouch: (k, s) => sound.current?.touch(k, s) }
        if (import.meta.env.DEV) Object.assign(window, { x: e, lenis: lenis.current, ST: ScrollTrigger })
        if (direct) { await land(e); e.start(); return }
        await wait(500); play(e)
      } catch (err) { console.error(err); x.current?.stop(); setFlat(true); await land(null) }
    })()
    return () => { dead = true; x.current?.stop() }
    // eslint-disable-next-line
  }, [round])

  const play = async (e: Experience) => {
    const { buildOpening } = await import('../experience/opening')
    e.flora.dry(e.renderer); e.P = 0
    document.documentElement.classList.add('locked'); lenis.current?.stop()
    if (hero.current) gsap.set(hero.current, { visibility: 'hidden' })
    const tl = buildOpening(e, (cue) => {
      if (cue === 'hero') { enter(); sound.current?.chapter('flacon') }
    })
    openingWords(tl, words.current!); reel.current = tl
    setPhase('opening'); e.start(); tl.play(0)
  }
  const [hold, setHold] = useState(false)
  const skip = useCallback(() => { const t = reel.current; if (t && phaseRef.current === 'opening') { setHold(!x.current?.glassReady); if (t.time() < 8.1) gsap.to(t, { timeScale: 5, duration: 0.3 }); else gsap.to(t, { timeScale: 2, duration: 0.2 }) } }, [])
  const replay = useCallback(async () => {
    const e = x.current; if (!e || jumping.current) return
    e.setFocus(null); jumping.current = true; lenis.current?.stop()
    await gsap.to(curtain.current, { opacity: 1, duration: 0.7 }); lenis.current?.scrollTo(0, { immediate: true, force: true }); scrollTo(0, 0); await wait(120)
    jumping.current = false; e.P = 0; await play(e); gsap.to(curtain.current, { opacity: 0, duration: 0.9 })
    // eslint-disable-next-line
  }, [])

  // ---- road, score and thread share one clock ----
  useEffect(() => {
    const l = calm ? null : new Lenis({ lerp: 0.105, wheelMultiplier: 0.9, anchors: false, autoRaf: false }); lenis.current = l; l?.stop()
    l?.on('scroll', ScrollTrigger.update)
    const undo = calm ? undefined : reveals(main.current!, light)
    let sag = 0, sagV = 0, was = scrollY, dimT = 0, shown = -1
    const tick = (_t: number, ms: number) => {
      l?.raf(performance.now())
      const { c, P, all } = read(), e = x.current
      if (e && phaseRef.current === 'site') {
        if (!calm) e.P = P
        else if (c.hold !== shown) {
          shown = c.hold; clearTimeout(dimT); const s = canvas.current!; s.dataset.dim = '1'
          dimT = window.setTimeout(() => { e.P = c.hold; s.dataset.dim = '0' }, 400)
        }
      }
      if (c.id !== place.current.id) { place.current.id = c.id; setCurrent(c.id); if (phaseRef.current === 'site') sound.current?.chapter(c.id) }
      place.current.P = P
      const dt = Math.min(0.05, ms / 1000), v = (scrollY - was) / Math.max(dt, 0.008); was = scrollY
      sagV += ((Math.max(-1, Math.min(1, v / 3200)) * 15 - sag) * 90 - sagV * 9) * dt; sag += sagV * dt
      const h = innerHeight * 0.68, mid = innerWidth > 900 ? 20 : 7, d = `M${mid} 0 C ${mid + sag} ${h * 0.3} ${mid - sag * 0.6 + 2.2 * Math.sin(all * 40)} ${h * 0.7} ${mid} ${h}`
      still.current?.setAttribute('d', d); if (run.current) { run.current.setAttribute('d', d); run.current.style.strokeDashoffset = String(1 - all) }
    }
    gsap.ticker.add(tick)
    let rs = 0
    const size = () => { clearTimeout(rs); rs = window.setTimeout(() => { x.current?.resize(); ScrollTrigger.refresh() }, 140) }
    addEventListener('resize', size)
    return () => { gsap.ticker.remove(tick); undo?.(); l?.destroy(); removeEventListener('resize', size) }
  }, [read])

  // ---- the hand ----
  const tipFor = (h: Focus | 'turn') => {
    const t = tip.current, m = main.current; if (!t || !m) return
    const free = !focusRef.current && phaseRef.current === 'site'
    t.dataset.on = free && h ? '1' : '0'; if (h) t.textContent = h === 'cap' ? 'See the cap' : 'Look inside'
    m.classList.toggle('pick', free && !!h)
  }
  useEffect(() => {
    let down: { x: number; y: number; far: boolean; id: number } | null = null, px = 0, lastHover = 0
    const free = (t: EventTarget | null) => !(t as HTMLElement)?.closest?.('button,a,input,dialog,.turnbar')
    const move = (e: PointerEvent) => {
      const k = x.current; if (!k) return
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.far = true
      k.move(e.clientX, e.clientY, !!down, down ? e.clientX - px : 0); px = e.clientX
      if (tip.current) tip.current.style.transform = `translate(${e.clientX + 18}px,${e.clientY + 16}px)`
      if (e.pointerType === 'mouse' && !down && e.timeStamp - lastHover > 60) { lastHover = e.timeStamp; if (free(e.target)) k.hover(e.clientX, e.clientY); else tipFor(null) }
    }
    const press = (e: PointerEvent) => { if (!free(e.target) || e.button) return; down = { x: e.clientX, y: e.clientY, far: false, id: e.pointerId }; px = e.clientX; main.current?.classList.add('turning'); tipFor(null); if (e.pointerType !== 'mouse') x.current?.move(e.clientX, e.clientY, false, 0) }
    const lift = (e: PointerEvent) => { if (down && !down.far && e.type === 'pointerup') { if (focusRef.current) x.current?.setFocus(null); else x.current?.tap(e.clientX, e.clientY) } down = null; main.current?.classList.remove('turning') }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (phaseRef.current === 'opening') skip(); else x.current?.setFocus(null) } }
    const hurry = () => { if (phaseRef.current === 'opening' && reel.current && reel.current.time() > 0.6) skip() }
    // a chapter comes into view when the keyboard reaches one of its controls
    const reach = (e: FocusEvent) => {
      const t = e.target as HTMLElement; if (!t.matches?.(':focus-visible')) return
      const id = t.closest('section')?.id; if (id && phaseRef.current === 'site' && !jumping.current) { const c = byId(id)!, k = (place.current.P - c.from) / (c.to - c.from); if (k < c.rest - 0.12 || k > c.rest + 0.34) void goto(id) }
    }
    addEventListener('pointermove', move, { passive: true }); addEventListener('pointerdown', press); addEventListener('pointerup', lift); addEventListener('pointercancel', lift); addEventListener('keydown', key); addEventListener('wheel', hurry, { passive: true }); addEventListener('focusin', reach)
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerdown', press); removeEventListener('pointerup', lift); removeEventListener('pointercancel', lift); removeEventListener('keydown', key); removeEventListener('wheel', hurry); removeEventListener('focusin', reach) }
  }, [goto, skip])

  useEffect(() => { if (menu) lenis.current?.stop(); else if (phaseRef.current === 'site') lenis.current?.start(); document.documentElement.classList.toggle('locked', menu || phaseRef.current !== 'site') }, [menu])
  useEffect(() => () => sound.current?.dispose(), [])
  const setSound = () => { sound.current ??= new Sound(base); const v = !on; setOn(v); void sound.current.set(v).then(() => v && sound.current?.chapter(place.current.id)) }

  const openMenu = () => { const d = index.current!; d.showModal(); setMenu(true); if (!calm) gsap.fromTo(d, { clipPath: 'polygon(0% 0%, 100% 0%, 100% 0%, 0% 0%)' }, { clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)', duration: 1, ease: 'power3.inOut' }) }
  const closeMenu = (then?: string) => { const d = index.current!, end = () => { d.close(); setMenu(false); if (then) setTimeout(() => void goto(then), 30) }; if (calm) end(); else gsap.to(d, { clipPath: 'polygon(0% 0%, 100% 0%, 100% 0%, 0% 0%)', duration: 0.7, ease: 'power3.inOut', onComplete: end }) }

  /** the visitor's own line, kept as a portrait */
  const keep = async () => {
    const e = x.current; if (!e || saving) return
    setSaving('Drawing your portrait'); await wait(60)
    try {
      const w = light ? 1080 : 1600, h = w * 1.25, c = await e.still(w, h), g = c.getContext('2d')!
      const img = new Image(); img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(markFile); await img.decode()
      const mw = w * 0.62, mh = (mw * 349) / 2604; g.drawImage(img, (w - mw) / 2, h * 0.865, mw, mh)
      g.fillStyle = '#f3ecdd'; g.textAlign = 'center'; g.font = `${Math.round(w * 0.0235)}px "Bodoni Label"`; if ('letterSpacing' in g) (g as unknown as { letterSpacing: string }).letterSpacing = `${w * 0.003}px`
      g.fillText('BEYOND THE SCENT', w / 2, h * 0.952)
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.94)); if (!blob) throw new Error('empty')
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Maison-Elean-Expression.jpg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      setSaving('Your portrait is saved')
    } catch { setSaving('The portrait could not be drawn on this device') }
    setTimeout(() => setSaving(''), 3200)
  }

  const turn = useRef(0)
  const nudge = (d: number) => { x.current?.nudge(d); turn.current += d; gsap.to(knob.current, { x: Math.max(-90, Math.min(90, d * 22)), duration: 0.25, onComplete: () => { gsap.to(knob.current, { x: 0, duration: 1.4, ease: 'elastic.out(1,.4)' }) } }) }
  const knobDrag = (e: React.PointerEvent) => { if (e.buttons !== 1) return; x.current?.nudge(e.movementX * 0.045); const r = e.currentTarget.getBoundingClientRect(); gsap.set(knob.current, { x: Math.max(-100, Math.min(100, ((e.clientX - r.left) / r.width - 0.5) * 200)) }) }

  const site = phase === 'site'
  return (
    <div ref={root} data-tone="dark" data-phase={phase}>
      <a className="sr" href="#object" onClick={(e) => { e.preventDefault(); void goto('object') }}>Skip to the fragrance</a>
      {flat ? <div className="stills" aria-hidden="true">{chapters.map((c) => <picture key={c.id}><source media="(max-aspect-ratio: 9/10)" srcSet={`${base}images/${c.still}-tall.webp`} /><img src={`${base}images/${c.still}.webp`} alt="" decoding="async" data-on={current === c.id ? 1 : 0} /></picture>)}</div>
        : <canvas key={round} ref={canvas} className="stage" role="img" aria-label="The ÉLÉAN flacon, burgundy glass with a black fluted cap, crossed by one golden thread" />}
      <div className="curtain" ref={curtain} />

      <header className="nav" style={{ opacity: phase === 'load' ? 0 : 1 }}>
        <a href="#flacon" aria-label="MAISON ÉLÉAN, beginning" onClick={(e) => { e.preventDefault(); if (site) void goto('flacon', 0) }}><Mark className="mark" /></a>
        <div className="side">
          <button type="button" className="word sound" aria-pressed={on} onClick={setSound}>
            <svg viewBox="0 0 34 14" aria-hidden="true"><path d={on ? 'M0 7 C 4 -3 7 -3 11 7 S 18 17 23 7 S 30 1 34 7' : 'M0 7 C 4 7 7 7 11 7 S 18 7 23 7 S 30 7 34 7'} /></svg>{on ? 'Sound on' : 'Sound off'}</button>
          <button type="button" className="word" onClick={openMenu} disabled={!site} aria-haspopup="dialog">Chapters</button>
        </div>
      </header>

      <svg className="progress" aria-hidden="true" data-on={site && !focus ? 1 : 0}><path ref={still} className="rest" /><path ref={run} className="run" pathLength={1} style={{ strokeDasharray: 1, strokeDashoffset: 1 }} /></svg>
      <div className="tip" ref={tip} aria-hidden="true" />
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><filter id="air" x="-20%" y="-40%" width="140%" height="180%"><feTurbulence type="fractalNoise" baseFrequency=".006 .011" numOctaves="2" seed="7" /><feDisplacementMap in="SourceGraphic" scale="0" xChannelSelector="R" yChannelSelector="G" /></filter></svg>

      <div className="opening" ref={words} aria-hidden="true" style={{ visibility: phase === 'opening' ? 'visible' : 'hidden' }}>
        <div className="lines">
          <div className="group"><p className="a"><Chars>BEFORE FRAGRANCE</Chars></p></div>
          <div className="group"><p className="b1"><Chars>IT WAS AN ART OF</Chars></p><p className="b2"><Chars>DISCOVERY</Chars></p></div>
        </div>
        <div className="caption"><img src={`${base}images/Botanical-Seal.svg`} alt="" />Papaver rhoeas</div>
      </div>
      {phase === 'opening' && <div className="skip"><Line onClick={skip}>{hold ? 'One moment' : 'Skip the opening'}</Line></div>}

      <main ref={main} className={site && !focus && /flacon|object|scent|signature/.test(current) ? 'turn' : ''} style={{ visibility: phase === 'load' ? 'hidden' : 'visible' }}>
        <section id="flacon" style={{ '--vh': chapters[0].vh } as React.CSSProperties} aria-label="The flacon">
          <div className="pin"><h1 className="sr">MAISON ÉLÉAN Eau de Parfum</h1>
            <div className="hero" ref={hero} style={{ visibility: 'hidden' }}>
              <p className="beyond"><Chars>BEYOND THE SCENT</Chars></p>
              <div className="cta"><Line className="primary" href="#object" onClick={() => void goto('object')}>DISCOVER THE FRAGRANCE</Line></div>
            </div></div>
        </section>

        <section id="object" className="object" style={{ '--vh': chapters[1].vh } as React.CSSProperties} aria-labelledby="h-object">
          <div className="pin"><div className="copy" style={{ opacity: focus ? 0 : 1, transition: 'opacity .6s ease', pointerEvents: focus ? 'none' : 'auto' }}>
            <h2 id="h-object" data-lit><span className="sm">AN OBJECT OF</span><span className="em">Light</span></h2>
            <p data-lit>Heavy glass, a black fluted cap and one ring of gold. Turn the flacon and the light follows your hand.</p>
            {!flat && <><div className="turnbar" data-lit role="slider" tabIndex={0} aria-label="Turn the flacon with the left and right arrow keys" aria-valuemin={-180} aria-valuemax={180} aria-valuenow={0} aria-valuetext="Facing you" onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={knobDrag} onPointerUp={() => nudge(0)} onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); nudge(e.key === 'ArrowLeft' ? -1.6 : 1.6) } }}>
              <svg viewBox="-125 -11 250 22" aria-hidden="true"><path d="M-125 0 H125" /><g ref={knob}><circle r="4.5" /></g></svg><span>Drag to turn</span></div>
            <div className="studies" data-lit><Line onClick={() => x.current?.setFocus('cap')}>See the cap</Line><Line onClick={() => x.current?.setFocus('glass')}>Look inside</Line></div></>}
          </div></div>
        </section>

        <section id="nature" className="nature" style={{ '--vh': chapters[2].vh } as React.CSSProperties} aria-labelledby="h-nature">
          <div className="pin"><div className="copy"><h2 id="h-nature"><span className="sm"><Chars>EXTRACTED FROM</Chars></span><span className="em"><Chars>Nature</Chars></span></h2>
            <p>The engraving took patience. The flower has none. A poppy holds its petals for little more than a day.</p></div></div>
        </section>

        <section id="silk" className="silk" style={{ '--vh': chapters[3].vh } as React.CSSProperties} aria-labelledby="h-silk">
          <div className="pin"><div className="copy"><h2 id="h-silk"><span className="sm" data-fold>REFINED</span><span className="em" data-fold>Through time</span></h2>
            <p data-fold>Petal becomes silk and line becomes thread. What a hand once drew in ink is sewn again in gold.</p></div></div>
        </section>

        <section id="scent" className="scent" style={{ '--vh': chapters[4].vh } as React.CSSProperties} aria-labelledby="h-scent">
          <div className="pin"><div className="copy"><h2 id="h-scent" className="two"><span className="one"><span className="sm">NOT JUST</span><span className="em">A fragrance</span></span><span className="other"><span className="sm">AN EXPRESSION</span><span className="em">Of you</span></span></h2>
            <p className="hint">Move, and the light keeps your gesture.</p></div></div>
        </section>

        <section id="signature" className="signature" style={{ '--vh': chapters[5].vh } as React.CSSProperties} aria-labelledby="h-end">
          <div className="pin"><div className="last"><h2 id="h-end"><span className="sr">MAISON ÉLÉAN</span><Mark className="mark2" /></h2><p className="beyond"><Chars>BEYOND THE SCENT</Chars></p>
            <div className="ways">{!flat && <Line onClick={() => void keep()} disabled={!!saving}>{saving || 'Keep your portrait'}</Line>}<Line onClick={() => void goto('object')}>Return to the object</Line>{!flat && !calm && <Line onClick={() => void replay()}>See the opening again</Line>}</div>
            <footer><i>Eau de Parfum</i><i>Papaver rhoeas</i></footer></div></div>
        </section>
      </main>

      <aside className="study" data-on={focus === 'cap' ? 1 : 0} aria-hidden={focus !== 'cap'}><h3>The signature</h3><p>A single É, set inside the ring where the golden thread comes to rest.</p><Line onClick={() => x.current?.setFocus(null)}>Return to the flacon</Line></aside>
      <aside className="study" data-on={focus === 'glass' ? 1 : 0} aria-hidden={focus !== 'glass'}><h3>The depth</h3><p>Light crosses the crystal, bends, and leaves through the colour of the liquid.</p><Line onClick={() => x.current?.setFocus(null)}>Return to the flacon</Line></aside>
      <p className="sr" role="status">{saving}</p>

      <dialog className="index" ref={index} aria-label="Chapters" onCancel={(e) => { e.preventDefault(); closeMenu() }}>
        <button type="button" className="close" onClick={() => closeMenu()}>Close</button>
        <div className="in"><ul>{chapters.map((c) => <li key={c.id}><button type="button" aria-current={current === c.id ? 'true' : undefined} onClick={() => closeMenu(c.id)}>{c.name}</button></li>)}</ul><img className="seal" src={`${base}images/Botanical-Seal.svg`} alt="" /></div>
      </dialog>

      <div className="loader" data-done={phase === 'load' ? 0 : 1} role="progressbar" aria-label="Preparing the campaign"><div className="in"><Mark className="brand" /><svg className="ink" viewBox="0 0 300 26" aria-hidden="true"><path ref={inkPath} pathLength={1} d="M0 14 C 40 4 70 22 108 13 S 160 2 176 12 S 150 26 146 14 S 230 6 300 13" /></svg></div></div>
    </div>
  )
}
