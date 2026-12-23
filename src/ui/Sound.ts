/**
 * The room tone of the campaign. A looping bed cut from the supplied score, and instruments
 * synthesised on the spot: felt piano, struck glass, silk and a low current. Silent until asked.
 */
const chords: Record<string, number[]> = {
  // D minor, moving to its major for the signature
  flacon: [50, 57, 65, 69], object: [58, 65, 74, 77], nature: [57, 64, 69, 76], silk: [50, 62, 65, 72],
  scent: [55, 62, 70, 77], signature: [50, 57, 66, 69, 74],
}
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12)

export class Sound {
  private c: AudioContext | null = null
  private out!: GainNode; private room!: ConvolverNode; private dry!: GainNode
  private bed!: GainNode; private tone!: BiquadFilterNode; private silk!: GainNode; private silkTone!: BiquadFilterNode; private low!: GainNode
  private buffer: AudioBuffer | null = null
  private timer = 0
  private lastTouch = 0
  on = false
  constructor(private base: string) {}

  private build() {
    const c = (this.c = new AudioContext())
    this.out = c.createGain(); this.out.gain.value = 0
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -14; limit.ratio.value = 6
    this.out.connect(limit).connect(c.destination)
    // a small hall with soft walls
    const n = Math.floor(c.sampleRate * 3.4), ir = c.createBuffer(2, n, c.sampleRate)
    for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let s = 0; for (let i = 0; i < n; i++) { const t = i / n; s += ((Math.random() * 2 - 1) - s) * (0.55 - 0.48 * t); d[i] = s * Math.pow(1 - t, 3.2) } }
    this.room = c.createConvolver(); this.room.buffer = ir
    const wet = c.createGain(); wet.gain.value = 0.9; this.room.connect(wet).connect(this.out)
    this.dry = c.createGain(); this.dry.connect(this.out); this.dry.connect(this.room)
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 5200; this.tone.Q.value = 0.3
    this.bed = c.createGain(); this.bed.gain.value = 0.62; this.bed.connect(this.tone).connect(this.out)
    // silk is filtered air
    const noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = noise.getChannelData(0); let b = 0
    for (let i = 0; i < d.length; i++) { b = 0.82 * b + 0.18 * (Math.random() * 2 - 1); d[i] = b }
    const src = c.createBufferSource(); src.buffer = noise; src.loop = true
    this.silkTone = c.createBiquadFilter(); this.silkTone.type = 'bandpass'; this.silkTone.frequency.value = 2600; this.silkTone.Q.value = 0.55
    this.silk = c.createGain(); this.silk.gain.value = 0
    src.connect(this.silkTone).connect(this.silk).connect(this.dry); src.start()
    // the low current under everything
    const o = c.createOscillator(), o2 = c.createOscillator(); o.frequency.value = hz(26); o2.frequency.value = hz(38) * 1.0015; o.type = o2.type = 'sine'
    this.low = c.createGain(); this.low.gain.value = 0.05; o.connect(this.low); o2.connect(this.low); this.low.connect(this.out); o.start(); o2.start()
  }

  private async loop() {
    const c = this.c!
    if (!this.buffer) this.buffer = await c.decodeAudioData(await (await fetch(this.base + 'assets/bed.m4a')).arrayBuffer())
    const b = this.buffer, fade = 3, play = (at: number, first: boolean) => {
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.connect(g).connect(this.bed)
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + (first ? 1.5 : fade)); g.gain.setValueAtTime(1, at + b.duration - fade); g.gain.linearRampToValueAtTime(0, at + b.duration)
      s.start(at); s.stop(at + b.duration + 0.05)
      const next = at + b.duration - fade
      this.timer = window.setTimeout(() => play(next, false), Math.max(0, (next - c.currentTime - 1.5) * 1000))
    }
    play(c.currentTime + 0.05, true)
  }

  async set(on: boolean) {
    this.on = on
    if (on && !this.c) { this.build(); this.loop().catch(() => undefined) }
    const c = this.c; if (!c) return
    if (on) await c.resume()
    this.out.gain.cancelScheduledValues(c.currentTime); this.out.gain.setTargetAtTime(on ? 0.85 : 0, c.currentTime, on ? 0.7 : 0.18)
    if (!on) window.setTimeout(() => { if (!this.on) void c.suspend() }, 900)
  }
  /** the film brings its own score */
  duck(v: boolean) { if (this.c && this.on) this.out.gain.setTargetAtTime(v ? 0 : 0.85, this.c.currentTime, v ? 0.25 : 0.9) }

  private note(m: number, v: number, at = 0, long = 1) {
    const c = this.c!; const t = c.currentTime + at, f = hz(m)
    const g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(3200, f * 5), t); lp.frequency.exponentialRampToValueAtTime(Math.max(220, f * 1.4), t + 1.4)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.014); g.gain.exponentialRampToValueAtTime(v * 0.32, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5 * long)
    ;[[1, 1], [2.003, 0.34], [3.01, 0.13], [4.03, 0.05]].forEach(([k, a]) => { const o = c.createOscillator(), q = c.createGain(); o.frequency.value = f * k; o.detune.value = Math.random() * 4 - 2; q.gain.value = a; o.connect(q).connect(lp); o.start(t); o.stop(t + 4.6 * long) })
    // the felt itself
    const n = c.createBufferSource(), nb = c.createBuffer(1, 900, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < 900; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / 900) ** 3
    const nf = c.createBiquadFilter(), ng = c.createGain(); nf.type = 'lowpass'; nf.frequency.value = 480; ng.gain.value = v * 0.55; n.buffer = nb; n.connect(nf).connect(ng).connect(this.dry); n.start(t)
    lp.connect(g).connect(this.dry)
  }
  private glass(m: number, v: number, at = 0) {
    const c = this.c!; const t = c.currentTime + at, f = hz(m)
    ;[[1, 1, 3.6], [2.32, 0.42, 2.4], [4.25, 0.2, 1.3], [6.63, 0.09, 0.7]].forEach(([k, a, l]) => {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * k
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.006); g.gain.exponentialRampToValueAtTime(0.00005, t + l)
      o.connect(g).connect(this.dry); o.start(t); o.stop(t + l + 0.05)
    })
  }

  chapter(id: string) {
    if (!this.c || !this.on) return
    const set = chords[id] ?? chords.flacon
    set.forEach((m, i) => this.note(m, 0.085 - i * 0.009, i * 0.17 + Math.random() * 0.03, 1.2))
    const t = this.c.currentTime
    this.tone.frequency.setTargetAtTime(id === 'scent' ? 1500 : id === 'nature' ? 3000 : 5600, t, 1.4)
    this.low.gain.setTargetAtTime(id === 'scent' || id === 'silk' ? 0.10 : 0.05, t, 1.6)
  }
  touch(kind: string, strength: number) {
    if (!this.c || !this.on) return
    const now = performance.now(); if (kind === 'turn' && now - this.lastTouch < 260) return
    this.lastTouch = now
    if (kind === 'cap') { this.glass(81, 0.035); this.note(57, 0.09, 0.06); this.note(69, 0.06, 0.24) }
    else if (kind === 'glass') { this.glass(74, 0.07); this.glass(81, 0.03, 0.09) }
    else this.glass([74, 77, 81, 86][Math.floor(Math.random() * 4)], 0.010 + 0.016 * strength)
  }
  /** energy of the hand in the air, 0 to 1 */
  stir(e: number, cloth: number) {
    if (!this.c || !this.on) return
    const t = this.c.currentTime
    this.silk.gain.setTargetAtTime(Math.min(0.12, e * 0.22 * cloth), t, 0.09)
    this.silkTone.frequency.setTargetAtTime(1500 + 3200 * Math.min(1, e), t, 0.12)
  }
  dispose() { clearTimeout(this.timer); void this.c?.close() }
}
