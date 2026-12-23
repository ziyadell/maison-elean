import * as THREE from 'three'
import gsap from 'gsap'
import { Air } from './Air'
import { Flora } from './worlds/Flora'
import { BACK, PRODUCT, Studio } from './worlds/Studio'
import { Post } from './Post'
import { arrive, drawnAt, Embers, reach } from './Embers'
import { path, Thread, type Curve } from './Thread'
import { readFlora, readState, readStudio, type Shot, type State } from './score'

export type Focus = 'cap' | 'glass' | null
export interface Listener {
  onFocus?(f: Focus): void
  onHover?(h: Focus | 'turn'): void
  onTurn?(degrees: number): void
  onStir?(energy: number): void
  onTouch?(kind: 'cap' | 'glass' | 'turn', strength: number): void
}

/** lets a film take the score, the camera and the plates while the worlds stay the same */
export interface Director {
  state?(s: State): void
  studio?(shot: Shot): void
  flora?(shot: Shot, lens: { aperture: number }): void
  thread?(u: Record<string, THREE.IUniform>): Curve | null
  plate?(r: THREE.WebGLRenderer, world: 0 | 1, cam: THREE.PerspectiveCamera, focus: number, aperture: number): void
  yaw?: number
}

const NEAR = 0.05, FAR = 60
const V = () => new THREE.Vector3()
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** opening shots over the paper: position, target, fov, roll, landscape shift, portrait shift */
const opening: [number, number[]][] = [
  [0, [0.30, -0.86, 0.90, 0.06, 0.01, 0.16, 34, -0.58, 0, 0, 0, 0]],
  [0.06, [0.17, -0.44, 0.42, 0.01, 0, 0.03, 34, -0.42, 0, 0, 0, 0]],
  [0.30, [-0.10, -0.44, 4.25, 0, 0, 0, 30, 0.02, 0.50, 0, 0, 0.22]],
  [0.62, [0.05, -0.34, 4.05, 0, 0, 0, 30, 0.05, 0.50, 0, 0, 0.22]],
  [0.80, [0.16, -0.95, 2.75, 0.02, 0.02, 0.1, 32, -0.10, 0.28, 0, 0, 0.12]],
  [1, [0, 0, 0.60, 0, 0, 0, 36, 0.10, 0, 0, 0, 0]],
]

export class Experience {
  renderer: THREE.WebGLRenderer
  private shared: Record<string, THREE.IUniform>
  studio: Studio
  flora: Flora
  private air: Air
  post: Post
  private threadS: Thread
  private threadF: Thread
  private camS = new THREE.PerspectiveCamera(20, 1, NEAR, FAR)
  private camF = new THREE.PerspectiveCamera(30, 1, 0.02, 30)
  private curves!: { hero: Curve; land: Curve; ring: Curve; scent: Curve; final: Curve; vein: Curve }

  private embers: Embers | null = null
  /** tweened by the opening timeline */
  intro = { on: 1, clock: 0, cam: 0, draw: 0, seed: 0, live: 0, macro: 0, grow: 0, gold: 1, open: 0, hole: 0, studio: 0, light: 0, word: 0, thread: 0 }
  P = 0
  private shownP = 0
  focus: Focus = null
  private focusMix = { cap: 0, glass: 0 }
  private pointer = new THREE.Vector2(0.15, 0.1)
  private soft = new THREE.Vector2(0.15, 0.1)
  private airFrom = new THREE.Vector2(0.5, 0.5)
  private airTo = new THREE.Vector2(0.5, 0.5)
  private pull = new THREE.Vector2()
  private wind = new THREE.Vector2()
  private touching = false
  private turn = 0; private turnV = 0; private turnHome = 0
  private slosh = V(); private sloshV = V(); private lastTurnV = 0
  private time = 0; private last = 0; private raf = 0
  private scale = 1; private maxScale = 1; private floor = 0.55; private thin = 1; private frames = 0; private ms = 16
  private size = new THREE.Vector2(1, 1); private dpr = 1
  calm: boolean
  private light: boolean
  readonly tier: 0 | 1 | 2
  private trail: number[] = []
  signature = [0, 0, 0, 0, 0, 0, 0, 0]
  paused = false
  ready = false
  /** the bottle and its thread can be drawn */
  glass: Promise<void> = Promise.resolve(); glassReady = false
  private turned = 0
  listener: Listener = {}
  frozen = false
  direct: Director | null = null

  constructor(public canvas: HTMLCanvasElement, opts: { calm: boolean; light: boolean }) {
    this.calm = opts.calm; this.light = opts.light
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false })
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.renderer.info.autoReset = false
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV
    // integrated graphics get a lighter path from the first frame instead of discovering it
    const gl = this.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = import.meta.env.DEV && location.search.includes('modest') ? 'Intel' : String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    this.tier = this.light ? 0 : /Intel|Radeon(\(TM\))? (Vega \d+ )?Graphics|SwiftShader|llvmpipe|Basic Render/i.test(name) ? 1 : 2
    this.scale = this.tier === 2 ? 1 : 0.7
    this.air = new Air(this.light ? 112 : 176, this.light ? 80 : 104, this.light ? 6 : 9)
    const tex = () => ({ value: null as THREE.Texture | null })
    this.shared = {
      uFine: { value: 0 }, uTime: { value: 0 }, uKey: { value: this.soft }, uAir: this.air.uniform, uViewProj: { value: new THREE.Matrix4() }, uInvViewProj: { value: new THREE.Matrix4() },
      uCam: { value: V() }, uInk: tex(), uStroke: tex(), uField: tex(),
    }
    this.studio = new Studio(this.shared)
    this.flora = new Flora(this.shared)
    this.post = new Post(this.shared, this.tier === 2 ? 4 : 2, this.tier === 2 ? 56 : 30)
    this.threadS = new Thread(this.light ? 24 : 40, this.light ? 220 : 420, { uTime: this.shared.uTime, uKey: this.shared.uKey })
    this.threadF = new Thread(this.light ? 18 : 30, this.light ? 160 : 300, { uTime: this.shared.uTime, uKey: this.shared.uKey })
    this.threadF.u.uNear.value = 0.02; this.threadF.u.uFarZ.value = 30
  }

  async load(base: string, progress: (v: number) => void, whole = true) {
    const loader = new THREE.TextureLoader()
    let done = 0
    const total = 5, tick = <T,>(p: Promise<T>) => p.then((v) => { progress(++done / total); return v })
    const load = async (key: string, file: string, mip = true) => {
      const t = await loader.loadAsync(base + 'assets/' + file)
      t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
      t.anisotropy = this.light ? 2 : 8
      this.shared[key].value = t
    }
    const q = [{ bounces: 6, steps: 20, cloth: 0.6 }, { bounces: 7, steps: 24, cloth: 0.85 }, { bounces: 8, steps: 34, cloth: 1 }][this.tier]
    // on a phone the flower gets the whole connection first
    const early = this.light && !whole ? null : this.studio.load(base, q); early?.catch(() => {})
    await Promise.all([
      tick(load('uInk', this.light ? 'ink-small.webp' : 'ink.webp')), tick(load('uStroke', 'time.webp', false)), tick(load('uField', 'field.png')),
      tick(this.flora.load(base, this.light ? 0.6 : 1)),
    ])
    this.compose()
    if (!this.calm) this.embers = new Embers(this.shared.uInk.value.image, this.shared.uStroke.value.image, this.light ? 0.4 : 1)
    this.flora.dry(this.renderer)
    this.flora.bake(this.renderer, this.light ? 1024 : 2048)
    this.resize()
    this.bindTargets()
    // compile without blocking the page
    this.camS.layers.enable(PRODUCT)
    // what the opening needs comes first. The glass takes longest, so it is prepared while the flower is drawn
    const r = this.renderer
    await Promise.all([r.compileAsync(this.flora.scene, this.camF), this.post.compile(r), this.embers?.compile(r, this.camF)])
    this.glass = (early ?? this.studio.load(base, q)).then(async () => {
      this.studio.bakeFace(r); this.bindTargets()
      await Promise.all([r.compileAsync(this.studio.scene, this.camS), r.compileAsync(this.threadS.scene, this.camS)])
      this.glassReady = true
      // phones start with a small drawing and get the full one while the opening plays
      if (this.light) { const small = this.shared.uInk.value; void load('uInk', 'ink.webp').then(() => small?.dispose()).catch(() => {}) }
    })
    if (whole) await this.glass
    progress(1)
    this.ready = true
  }

  private compose() {
    const f = this.flora
    const hero = path([[-9, 3.0, -2.0], [-5, 2.05, -1.6], [-3.4, 0.95, -1.35], [-2.1, 0.42, -0.4], [-1.45, 0.62, 0.35], [-1.02, 1.3, -0.80], [0.1, 1.52, -1.0], [0.95, 0.95, -0.92], [1.6, 0.42, 0.1], [2.4, 0.62, 0.9], [3.6, 1.95, 0.3], [6.2, 2.5, -1.2], [10, 3.6, -2.0]])
    const scent = path([[-8, 0.5, -0.6], [-3.4, 0.16, 0.9], [-1.3, 0.05, 1.35], [0.5, 0.05, 1.3], [1.75, 0.3, 0.5], [1.55, 1.1, -0.95], [0, 1.7, -1.1], [-1.6, 2.15, -0.5], [-1.1, 2.62, 0.75], [1.0, 2.95, 0.7], [3.6, 3.3, -0.3], [8, 2.9, -1.2]])
    const fin = path([[-10, 0.35, -1.2], [-4.4, 0.03, 0.4], [-1.9, 0.02, 1.25], [0.1, 0.02, 1.5], [1.75, 0.02, 0.95], [1.75, 0.35, -0.65], [0.3, 0.9, -1.2], [-1.7, 1.55, -1.15], [-2.5, 2.5, -1.1], [0, 3.35, -1.1], [3.6, 2.9, -1.2], [10, 3.6, -1.6]])
    const tail = path([[15, 1.7, 0.2], [10, 1.75, 0.9], [6.4, 2.05, 1.35], [3.8, 2.5, 1.3], [2.0, 2.72, 0.85], [0.95, 2.62, 0.5], [0.4, 2.53, 0.37], [0, 2.5105, 0.325]])
    const v: [number, number, number][] = [], p = V()
    const add = (k: number, s: number, t: number, lift: number) => { f.vein(k, s, t, p); v.push([p.x, p.y, p.z + lift]) }
    add(0, 0.62, 0.98, 0.05); add(0, 0.58, 0.7, 0.03); add(0, 0.54, 0.42, 0.03); add(0, 0.5, 0.2, 0.04)
    v.push([-0.14, -0.02, 0.17], [-0.05, -0.12, 0.19], [0.09, -0.11, 0.18])
    add(1, 0.55, 0.2, 0.03); add(1, 0.52, 0.42, 0.022); add(1, 0.5, 0.65, 0.022); add(1, 0.47, 0.92, 0.03)
    v.push([1.25, 0.2, 0.4], [1.9, 0.5, 0.5])
    this.curves = {
      hero: (u, t, o) => { hero(u, t, o); const k = Math.min(1, Math.abs(o.x) / 3); o.y += (0.03 + 0.12 * k) * Math.sin(u * 9 + t * 0.32); o.z += 0.05 * Math.sin(u * 7 - t * 0.27)
        // while the words speak, the left end rests low on the floor
        const low = sm(0.5, 0.92, this.shownP) * sm(-1.25, -2.9, o.x); o.y += (0.05 + 0.10 * Math.sin(o.x * 1.1 + t * 0.2) ** 2 - o.y) * low },
      land: (u, t, o) => { const x = 19.5 - 19 * u; o.set(x, 1.12 + 0.30 * Math.sin(x * 0.62 + t * 0.12) + 0.14 * Math.sin(x * 1.5 - t * 0.17), 0.5 + 1.15 * Math.sin(x * 0.44 + 0.8) + 0.2 * Math.sin(t * 0.2 + x)) },
      ring: (u, t, o) => {
        // leaves the silk, arrives along the tangent and closes on the edge of the cap
        if (u < 0.5) { tail(u / 0.5, t, o); const k = 1 - u / 0.5; o.y += 0.10 * k * Math.sin(u * 14 + t * 0.5); o.z += 0.12 * k * Math.sin(u * 11 - t * 0.4); return }
        const a = Math.PI * 1.5 - (u - 0.5) * 13.1
        o.set(Math.cos(a) * 0.386, 2.5105, -Math.sin(a) * 0.331)
      },
      scent: (u, t, o) => { scent(u, t, o); o.y += 0.035 * Math.sin(u * 11 + t * 0.4) * Math.min(1, Math.max(0, o.y)) },
      final: (u, t, o) => {
        fin(u, t, o)
        // the visitor's own movement bends the part that hangs behind the flacon
        const k = sm(0.50, 0.64, u) * (1 - sm(0.92, 1, u)), g = this.signature, a = (u - 0.5) * 12.6
        o.x += k * (g[0] * Math.sin(a) + g[1] * Math.cos(a) + g[2] * Math.sin(2 * a) + g[3] * Math.cos(2 * a))
        o.y += k * (g[4] * Math.sin(a) + g[5] * Math.cos(a) + g[6] * Math.sin(2 * a) + g[7] * Math.cos(2 * a)) * 0.6
      },
      vein: (() => { const c = path(v); return (u: number, t: number, o: THREE.Vector3) => { c(u, t, o); o.z += 0.006 * Math.sin(u * 20 + t * 0.6) } })(),
    }
  }

  private bindTargets() {
    this.studio.u.uBack.value = this.post.back.texture
    this.studio.u.uPrev.value = this.post.plate[1].texture
    this.threadS.u.uDepthMap.value = this.post.world[1].depthTexture
    this.threadF.u.uDepthMap.value = this.post.world[0].depthTexture
    for (const t of [this.threadS, this.threadF]) t.u.uRes.value.set(this.post.W, this.post.H)
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight
    this.dpr = Math.min(devicePixelRatio || 1, this.light ? 2.25 : 2)
    // the picture is always as sharp as the screen, only the number of rays adapts
    this.size.set(w, h)
    const k = Math.min(this.dpr, Math.sqrt(([1.9e6, 2.4e6, 4.6e6][this.tier] * this.thin) / (w * h)))
    this.out.set(Math.round(w * k), Math.round(h * k))
    this.maxScale = Math.min(1, Math.sqrt([0.95e6, 1.15e6, 3.4e6][this.tier] / (this.out.x * this.out.y)))
    this.floor = Math.min(1, 0.5 / this.maxScale); this.scale = Math.max(this.floor, this.scale)
    this.renderer.setPixelRatio(1); this.renderer.setSize(this.out.x, this.out.y, false)
    this.applyScale()
  }
  private out = new THREE.Vector2(1, 1)
  private applyScale() {
    const k = this.maxScale * this.scale
    this.post.resize(Math.round(this.out.x * k), Math.round(this.out.y * k), this.out.x, this.out.y)
    if (this.curves) this.bindTargets()
  }

  // ---- hand -------------------------------------------------------------
  private get handsOn() { return this.intro.on < 0.5 && (this.P < 1.48 || (this.P > 4.15 && this.P < 5.1) || this.P > 5.5) }
  private ray = new THREE.Raycaster()
  private hit(x: number, y: number): Focus {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camS); this.ray.layers.enableAll()
    if (this.ray.intersectObjects(this.studio.cap, false).length) return 'cap'
    const inv = this.studio.flacon.matrixWorld.clone().invert(), r = this.ray.ray.clone().applyMatrix4(inv)
    return r.intersectsBox(new THREE.Box3(new THREE.Vector3(-1.06, 0, -0.46), new THREE.Vector3(1.06, 1.95, 0.46))) ? 'glass' : null
  }
  move(x: number, y: number, dragging: boolean, dx: number) {
    const nx = (x / this.size.x) * 2 - 1, ny = 1 - (y / this.size.y) * 2
    this.pointer.set(nx, ny); this.airTo.set(nx * 0.5 + 0.5, ny * 0.5 + 0.5); this.touching = true
    if (this.P > 4.1 && this.P < 5.2) { this.trail.push(nx, ny); if (this.trail.length > 1200) this.trail.splice(0, 2) }
    if (dragging && this.handsOn) { this.turnV += (dx / this.size.x) * 34; this.turnHome = 0; if (Math.abs(dx) > 1) this.listener.onTouch?.('turn', Math.min(1, Math.abs(dx) / 30)) }
  }
  hover(x: number, y: number) {
    if (!this.handsOn) return this.listener.onHover?.(null)
    this.listener.onHover?.(this.hit((x / this.size.x) * 2 - 1, 1 - (y / this.size.y) * 2))
  }
  tap(x: number, y: number) {
    if (this.intro.on > 0.5) { // press the paper, pigment answers
      const p = this.floraPoint((x / this.size.x) * 2 - 1, 1 - (y / this.size.y) * 2); this.flora.touch.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, 0.03, 0.9); return
    }
    if (!this.handsOn || this.focus) return
    const h = this.hit((x / this.size.x) * 2 - 1, 1 - (y / this.size.y) * 2)
    if (h) this.setFocus(h)
  }
  nudge(d: number) { this.turnV += d; this.turnHome = 0 }
  setFocus(f: Focus) {
    if (f === this.focus) return
    this.focus = f
    const d = this.calm ? 0.01 : f ? 2.6 : 2.2
    gsap.to(this.focusMix, { cap: f === 'cap' ? 1 : 0, glass: f === 'glass' ? 1 : 0, duration: d, ease: 'power3.inOut', overwrite: true })
    if (f) { this.turnHome = 1; this.listener.onTouch?.(f, 1); if (f === 'glass') this.sloshV.x += 0.35 }
    this.listener.onFocus?.(f)
  }
  private floraPoint(nx: number, ny: number) {
    const o = V().set(nx, ny, 0.5).unproject(this.camF).sub(this.camF.position), k = -this.camF.position.z / o.z
    return o.multiplyScalar(k).add(this.camF.position)
  }
  private sign() {
    // low harmonics of the visitor's path, the same gesture always gives the same line
    const n = this.trail.length / 2; if (n < 40) return
    const g = new Array(8).fill(0)
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, x = this.trail[i * 2], y = this.trail[i * 2 + 1]; [Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a)].forEach((b, k) => { g[k] += (x * b * 2) / n; g[k + 4] += (y * b * 2) / n }) }
    this.signature = g.map((v) => Math.max(-0.85, Math.min(0.85, v * 1.15)))
  }

  // ---- frame ------------------------------------------------------------
  private jit = new THREE.Vector2()
  private vp = [new THREE.Matrix4(), new THREE.Matrix4()]
  private inv = [new THREE.Matrix4(), new THREE.Matrix4()]
  /** samples a different point inside every pixel each frame */
  private shake(cam: THREE.PerspectiveCamera, i: number) {
    this.vp[i].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.inv[i].copy(this.vp[i]).invert()
    this.post.jitter(i, this.jit)
    cam.projectionMatrix.elements[8] += (this.jit.x * 2) / this.post.w; cam.projectionMatrix.elements[9] += (this.jit.y * 2) / this.post.h
    this.matrices(cam)
  }
  private still_(cam: THREE.PerspectiveCamera) {
    cam.projectionMatrix.elements[8] -= (this.jit.x * 2) / this.post.w; cam.projectionMatrix.elements[9] -= (this.jit.y * 2) / this.post.h
    this.matrices(cam)
  }
  private aim(cam: THREE.PerspectiveCamera, s: Shot, aspect: number, reframe: boolean) {
    const p = V().fromArray(s.p), t = V().fromArray(s.t)
    if (reframe && s.fit > 0) {
      const half = Math.tan((s.fov * Math.PI) / 360) * p.distanceTo(t) * aspect
      if (half < s.fit) p.sub(t).multiplyScalar(s.fit / half).add(t)
    }
    cam.position.copy(p); cam.up.set(Math.sin(s.roll), Math.cos(s.roll), 0); cam.lookAt(t)
    cam.fov = s.fov; cam.aspect = aspect; cam.updateProjectionMatrix()
    cam.projectionMatrix.elements[8] = -s.shift[0]; cam.projectionMatrix.elements[9] = -s.shift[1]
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(true)
    return p.distanceTo(t)
  }
  private matrices(cam: THREE.PerspectiveCamera) {
    const m = this.shared.uViewProj.value as THREE.Matrix4
    m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    ;(this.shared.uInvViewProj.value as THREE.Matrix4).copy(m).invert()
    ;(this.shared.uCam.value as THREE.Vector3).copy(cam.position)
  }
  private openingShot(k: number, aspect: number): Shot {
    // when the window is not wide enough for flower and words side by side, the words go below
    const below = 1 - sm(1.30, 1.40, aspect), square = below * sm(0.62, 0.95, aspect)
    let i = 0; while (i < opening.length - 2 && k > opening[i + 1][0]) i++
    const [a, x] = opening[i], [b, y] = opening[i + 1], t = sm(a, b, k)
    const q = x.map((v, j) => (j < 6 && i === opening.length - 2 && j === 2 ? v * Math.pow(y[j] / v, t) : lerp(v, y[j], t)))
    const wide = sm(0.08, 0.3, k) * (1 - sm(0.66, 0.85, k)); q[2] *= 1 + 0.42 * square * wide
    return { p: q.slice(0, 3), t: q.slice(3, 6), fov: q[6], roll: q[7], fit: 1.02 * sm(0.08, 0.3, k) * (1 - sm(0.8, 1, k)), shift: [lerp(q[8], q[10], below), lerp(q[9], q[11] * (1 + 0.15 * square), below)] }
  }
  /** gold in the drawing and in the veins, with a pulse of light that runs out to the rim */
  private gild(op: boolean, clock: number, P: number) {
    const u = this.flora.u, g = u.uGilt.value as THREE.Vector3
    u.uNight.value = op ? 1 : 0.5
    if (op) g.set(lerp(0.9, 0.32, sm(7.6, 8.7, clock)), lerp(-0.1, 1.15, sm(7.2, 8.8, clock)), 0.8)
    else g.set(0.34, lerp(-0.1, 1.2, sm(1.90, 2.60, P)), 0.8)
  }

  frame(dt: number) {
    const { intro, renderer: r, post } = this
    if (!this.frozen) this.time += this.calm ? dt * 0.12 : dt
    const time = this.time
    this.shared.uTime.value = time
    r.info.reset()
    // position glides towards the scroll, never past it
    this.shownP += (this.P - this.shownP) * (this.frozen || this.calm ? 1 : 1 - Math.exp(-dt * 11))
    if (Math.abs(this.P - this.shownP) > 0.9) this.shownP = this.P
    const P = this.shownP, aspect = this.size.x / this.size.y
    const portrait = 1 - sm(0.72, 1.12, aspect)
    const s = readState(P)
    if (this.focus && Math.abs(P - this.focusP) > 0.22) this.setFocus(null)
    if (!this.focus) this.focusP = P

    // hand
    const ease = 1 - Math.exp(-dt * 4.2), before = this.soft.clone()
    this.soft.lerp(this.touching ? this.pointer : new THREE.Vector2(0.32 * Math.sin(time * 0.23), 0.18 * Math.sin(time * 0.31)), ease * (this.calm ? 0.4 : 1))
    const vel = this.soft.clone().sub(before).divideScalar(Math.max(dt, 0.004)).clampLength(0, 4)
    this.wind.lerp(vel, 1 - Math.exp(-dt * 5))
    this.pull.lerp(vel.clone().multiplyScalar(1.2).clampLength(0, 1), 1 - Math.exp(-dt * 3))
    this.air.step(r, Math.min(dt, 0.033), time, aspect, this.airFrom, this.airTo, this.calm ? 0.35 : 1, P > 4 && P < 5.2 ? 0.30 : 0.75)
    this.airFrom.copy(this.airTo)
    this.listener.onStir?.(this.air.energy)

    // the flacon has mass
    const near = this.handsOn || this.focus
    const home = !near || this.turnHome ? 9 : 0.9
    const two = Math.PI * 2, rest = Math.round(this.turn / two) * two
    this.turnV += (rest - this.turn) * home * dt; this.turnV *= Math.exp(-dt * (home > 5 ? 4.8 : 2.0)); this.turn += this.turnV * dt
    const deg = Math.round((Math.atan2(Math.sin(this.turn), Math.cos(this.turn)) * 180) / Math.PI); if (deg !== this.turned) { this.turned = deg; this.listener.onTurn?.(deg) }
    const acc = (this.turnV - this.lastTurnV) / Math.max(dt, 0.004); this.lastTurnV = this.turnV
    this.sloshV.x += (-this.slosh.x * 46 - this.sloshV.x * 1.5 + acc * 0.045) * dt
    this.sloshV.y += (-this.slosh.y * 38 - this.sloshV.y * 1.4 - Math.abs(acc) * 0.012) * dt
    this.slosh.addScaledVector(this.sloshV, dt)
    this.slosh.x = Math.max(-0.16, Math.min(0.16, this.slosh.x)); this.slosh.y = Math.max(-0.12, Math.min(0.12, this.slosh.y))
    this.slosh.z = Math.min(0.006, this.sloshV.length() * 0.02)
    const breathe = this.calm ? 0 : Math.sin(time * 0.62)
    const yaw = s.yaw + (this.direct?.yaw ?? 0) + this.turn + 0.022 * breathe + 0.05 * this.soft.x * (this.calm ? 0 : 1), lift = 0

    // which worlds are on
    const film = this.direct, op = intro.on > 0.5
    const studioMix = op ? intro.studio : s.studio
    if (op) { s.draw = film ? intro.draw : drawnAt(intro.clock); s.live = intro.live; s.macro = intro.macro; s.sheet = 1; s.grow = intro.grow; s.gold = intro.gold; s.open = intro.open; s.exposure = 1; s.veil = 0; s.scent = 0.25 }
    const lit = intro.light
    s.left *= lit; s.right *= sm(0.25, 1, lit); s.top *= sm(0.4, 1, lit); s.back *= sm(0.1, 0.8, lit); s.word *= intro.word; s.glow *= intro.thread
    if (P < 1) s.to = intro.thread
    film?.state?.(s)

    // studio camera with the two studies
    const shot = readStudio(P, portrait), fc = this.focusMix.cap, fg = this.focusMix.glass
    const pose = (k: number, p: number[], t: number[], fov: number, fit: number, roll: number, sx: number) => {
      if (k <= 0) return
      const e = k
      // travel on an arc around the flacon rather than through it
      const a = V().fromArray(shot.p).sub(V().fromArray(shot.t)), b = V().fromArray(p).sub(V().fromArray(t))
      const la = a.length(), lb = b.length(), q = new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize())
      const dir = a.normalize().applyQuaternion(new THREE.Quaternion().slerp(q, e)).multiplyScalar(Math.exp(lerp(Math.log(la), Math.log(lb), e)))
      shot.t = shot.t.map((v, i) => lerp(v, t[i], e)); shot.p = dir.add(V().fromArray(shot.t)).toArray()
      shot.fov = lerp(shot.fov, fov, e); shot.fit = lerp(shot.fit, fit, e); shot.roll = lerp(shot.roll, roll, e)
      shot.shift = [lerp(shot.shift[0], sx * (1 - portrait), e), lerp(shot.shift[1], 0.36 * portrait, e)]
    }
    pose(fc, [0.50, 4.08, 1.16], [0, 2.50, 0.02], 24, 0.52, 0.24, 0.32)
    pose(fg, [1.75, 1.02, 3.35], [0.34, 0.86, 0], 25, 0.75, 0.0, 0.36)
    if (fc > 0) { s.key = lerp(s.key, 0.17, fc); s.aperture = lerp(s.aperture, 0.8, fc); s.word *= 1 - fc }
    if (fg > 0) { s.depth = lerp(s.depth, 1, fg); s.back = lerp(s.back, 1.7, fg); s.aperture = lerp(s.aperture, 0.5, fg); s.lamp = lerp(s.lamp, 0.5 + 0.2 * Math.sin(time * 0.35), fg); s.word *= 1 - fg }
    if (!this.calm) { shot.p[0] += this.soft.x * 0.07 * Math.min(1, shot.p[2] / 6); shot.p[1] += this.soft.y * 0.04 }
    if (op) shot.p[2] *= 1 + 0.22 * (1 - sm(0, 1, lit))
    film?.studio?.(shot)

    if (studioMix > 0) {
      const dist = this.aim(this.camS, shot, aspect, true)
      this.matrices(this.camS)
      if (P > 4.9) this.sign()
      const w = s.w, c = this.curves, tmp = V(), sum = V()
      const target: Curve = (u, t, o) => {
        sum.set(0, 0, 0); let k = 0
        ;[c.hero, c.land, c.ring, c.scent, c.final].forEach((f, i) => { if (w[i] > 0.001) { f(u, t, tmp); sum.addScaledVector(tmp, w[i]); k += w[i] } })
        o.copy(sum).multiplyScalar(1 / (k || 1))
      }
      const ringish = w[2]
      if (this.frozen) this.threadS.settle(time, target)
      else this.threadS.step(dt, time, target, this.calm ? null : this.handRay(this.camS, 0.6, 9 * (1 - ringish)))
      const tu = this.threadS.u
      tu.uSpread.value = s.spread; tu.uWire.value = 0.0195 - 0.0095 * ringish; tu.uCore.value = s.core; tu.uRange.value.set(s.from, s.to); tu.uGlow.value = s.glow
      tu.uAperture.value = s.aperture; tu.uFocus.value = dist
      this.studio.u.uRing.value = s.ring
      this.studio.update(s, this.camS, yaw, lift, this.slosh, time, aspect)
      // everything that can be seen through the glass
      const auto = r.autoClear
      this.camS.layers.set(BACK)
      this.studio.u.uMirror.value = 0
      r.setRenderTarget(post.back); r.render(this.studio.scene, this.camS)
      r.autoClear = false; tu.uTest.value = 0; r.render(this.threadS.scene, this.camS); tu.uTest.value = 1; r.autoClear = auto
      this.studio.u.uMirror.value = this.light ? 0.7 : 1
      this.shake(this.camS, 1)
      this.camS.layers.enable(PRODUCT)
      if (s.far > 0.98) this.camS.layers.disable(PRODUCT)
      r.setRenderTarget(post.world[1]); r.render(this.studio.scene, this.camS)
      this.still_(this.camS)
      post.develop(r, 1, dist, s.aperture, NEAR, FAR, this.vp[1], this.inv[1], this.studio.flacon.matrixWorld)
      if (s.glow > 0.004) { r.autoClear = false; this.camS.layers.enable(BACK); r.setRenderTarget(post.plate[1]); r.render(this.threadS.scene, this.camS); r.autoClear = auto }
      film?.plate?.(r, 1, this.camS, dist, s.aperture)
    }
    if (studioMix < 1 || (op && intro.hole < 1.7)) {
      const n = readFlora(P)
      const shotF = op ? this.openingShot(intro.cam, aspect) : n
      const clock = intro.clock, lens = { aperture: op ? Math.max(0.30 * intro.live, 0.75 * (1 - sm(1.7, 3.1, clock))) : n.aperture }
      if (!film) this.gild(op, clock, P)
      if (!op) { s.gold = n.gold; if (!this.calm) { shotF.p[0] += this.soft.x * 0.03; shotF.p[1] += this.soft.y * 0.02 } if (portrait) shotF.fov += 12 * portrait }
      film?.flora?.(shotF, lens)
      const ap = lens.aperture
      const dist = this.aim(this.camF, shotF, aspect, op)
      this.matrices(this.camF)
      if (op) {
        const p = this.floraPoint(this.soft.x, this.soft.y), t = this.flora.touch
        if (t.w < 0.5) t.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, 0.013, intro.seed * Math.min(0.10, this.pull.length() * 0.35))
        this.flora.soak(r, dt, intro.seed, this.pull); t.w = 0
      }
      this.flora.update(s, Math.min(dt, 0.033), this.wind.clone().multiplyScalar(this.calm ? 0.05 : 0.22).add(new THREE.Vector2(0.10 * Math.sin(time * 0.4), 0.07 * Math.sin(time * 0.33))))
      let go = op ? 0 : sm(1.95, 2.5, P)
      const tu = this.threadF.u
      tu.uGlow.value = go; tu.uScale.value = 0.34; tu.uSpread.value = 0.04 + 0.5 * sm(2.3, 2.95, P); tu.uCore.value = 1; tu.uAperture.value = ap * 0.35; tu.uFocus.value = dist
      tu.uRange.value.set(0, op ? 0 : sm(1.95, 2.75, P))
      const drawing = op && !film && clock < 2.6
      if (drawing) { tu.uGlow.value = 1; tu.uScale.value = 0.30; tu.uSpread.value = 0; tu.uRange.value.set(1.02 * sm(1.15, 2.2, clock), reach(clock)) }
      const own = drawing ? arrive : film?.thread?.(tu), line = own ?? this.curves.vein
      if (own) go = tu.uGlow.value
      if (go > 0) { if (this.frozen || drawing) this.threadF.settle(time, line); else this.threadF.step(dt, time, line, this.calm ? null : this.handRay(this.camF, 0.10, 0.9)) }
      this.shake(this.camF, 0)
      r.setRenderTarget(post.world[0]); r.render(this.flora.scene, this.camF)
      this.still_(this.camF)
      post.develop(r, 0, dist, ap, 0.02, 30, this.vp[0], this.inv[0])
      if (go > 0) { const auto = r.autoClear; r.autoClear = false; r.setRenderTarget(post.plate[0]); r.render(this.threadF.scene, this.camF); r.autoClear = auto }
      if (op && !film && this.embers) { const auto = r.autoClear; r.autoClear = false; r.setRenderTarget(post.plate[0]); this.embers.draw(r, this.camF, post.H, clock, dist, ap); r.autoClear = auto }
      film?.plate?.(r, 0, this.camF, dist, ap)
    }
    if (studioMix <= 0) post.forget(1)
    if (studioMix >= 1 && !op) post.forget(0)
    const cut = post.cut
    cut.uStudio.value = op ? (intro.studio > 0 ? (intro.hole > 1.7 ? 1 : 0.5) : 0) : s.studio
    cut.uMode.value = op ? 0 : P < 2.5 ? 1 : 2
    if (op) { const c = V().project(this.camF); cut.uHole.value.set(c.x * 0.5 + 0.5, c.y * 0.5 + 0.5, intro.hole, intro.hole > 1.7 ? 0 : 1) } else cut.uHole.value.w = 0
    cut.uVeil.value = s.veil; cut.uScent.value = s.scent * (this.calm ? 0.4 : 1); cut.uExposure.value = s.exposure
    post.print.uPaper.value = 0
    post.finish(r, this.output)
    this.touchDecay(dt)
  }
  output: THREE.WebGLRenderTarget | null = null
  private focusP = 0
  private idle = 0
  private touchDecay(dt: number) { this.idle += dt; if (this.airTo.distanceTo(this.airFrom) > 0.0001) this.idle = 0; if (this.idle > 9) this.touching = false }
  private handRay(cam: THREE.PerspectiveCamera, reach: number, k: number) {
    const o = cam.position.clone(), dir = V().set(this.soft.x, this.soft.y, 0.5).unproject(cam).sub(o).normalize()
    const right = V().setFromMatrixColumn(cam.matrixWorld, 0), up = V().setFromMatrixColumn(cam.matrixWorld, 1)
    return { origin: o, dir, force: right.multiplyScalar(this.wind.x * k).addScaledVector(up, this.wind.y * k), reach }
  }

  start() {
    this.last = performance.now()
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop)
      const raw = now - this.last; this.last = now
      if (this.paused || document.hidden) return
      this.frame(Math.min(0.05, raw / 1000))
      this.govern(raw)
    }
    this.raf = requestAnimationFrame(loop)
  }
  stop() { cancelAnimationFrame(this.raf) }
  /** gives up rays before it gives up fluidity, and never traces less than half of the picture's width */
  private govern(raw: number) {
    if (this.frozen || raw > 900) return
    raw = Math.min(raw, 160)
    this.ms += (raw - this.ms) * (this.light ? 0.14 : 0.06); this.calmFor += raw; this.sinceBack += raw
    this.frames += this.ms > 45 ? 4 : this.light ? 1.6 : 1; if (this.frames < 40) return
    const slow = this.tier === 2 ? 21.5 : 25, next = () => { this.frames = 0; this.ms = 16; this.calmFor = 0 }
    if (this.ms > slow && this.scale > this.floor) {
      this.scale = Math.max(this.floor, this.scale * Math.max(this.light ? 0.66 : 0.78, Math.min(0.93, Math.sqrt((slow * 0.82) / this.ms))))
      if (this.calmFor < 9000) this.patience = Math.min(90000, this.patience * 2) // the last step up was too much
      next(); this.applyScale()
    } else if (this.ms > 34 && this.thin > (this.light ? 0.34 : 0.52)) {
      // a very modest chip, and not only for a moment. the picture itself becomes lighter
      this.ms0 = this.ms; const long = (this.heavy += this.ms > 50 ? 2 : 1) > (this.light ? 1 : 3); next()
      if (long) { this.heavy = 0; this.thin *= this.light && this.ms0 > 50 ? 0.64 : 0.8; if (this.sinceBack < 15000) this.patience = Math.min(90000, this.patience * 2); this.resize(); this.frame(0) }
    } else if (this.ms < 26 && this.thin < 1 && this.calmFor > this.patience) {
      // whatever slowed the computer has passed, the full picture returns first
      this.thin = Math.min(1, this.thin / 0.8); if (this.thin > 0.99) this.thin = 1
      this.sinceBack = 0; next(); this.resize(); this.frame(0)
    } else if (this.ms < 18 && this.scale < 1 && this.calmFor > this.patience) {
      this.scale = Math.min(1, this.scale * 1.12); next(); this.applyScale()
    } else if (this.ms < 30) this.heavy = 0
  }
  private heavy = 0; private ms0 = 0; private sinceBack = 1e9; private calmFor = 0; private patience = 5000
  get stats() { return { out: this.out.toArray(), ms: +this.ms.toFixed(1), scale: +(this.maxScale * this.scale).toFixed(2), w: this.post.w, h: this.post.h, calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles } }

  /** a still of the finale at print proportions, holding the visitor's own line */
  async still(w = 1600, h = 2000): Promise<HTMLCanvasElement> {
    const keep = { p: this.P, s: this.shownP, x: this.size.clone(), f: this.frozen, w: this.post.w, h: this.post.h, W: this.post.W, H: this.post.H }
    this.size.set(w, h); this.renderer.setSize(w, h, false); this.post.resize(w, h); this.bindTargets()
    this.P = this.shownP = 6; this.frozen = true
    for (let i = 0; i < 24; i++) this.frame(0.016)
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d')!.drawImage(this.canvas, 0, 0, w, h)
    this.size.copy(keep.x); this.P = keep.p; this.shownP = keep.s; this.frozen = keep.f
    this.renderer.setSize(keep.W, keep.H, false); this.post.resize(keep.w, keep.h, keep.W, keep.H); this.bindTargets()
    this.frame(0.016)
    return c
  }
  setTime(t: number) { this.time = t }
  readonlyState(): State { return readState(this.shownP) }
}
