import * as THREE from 'three'
import { fullscreen } from '../glsl/common'
import * as glsl from '../glsl/flora'
import type { State } from '../score'
import type { Uniforms } from './Studio'

const NS = 129, NT = 97

/** The campaign engraving, its paper, and the living poppy that shares its outlines. */
export class Flora {
  scene = new THREE.Scene()
  u: Uniforms
  private paper!: THREE.Mesh
  private sim: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]
  private simScene = new THREE.Scene()
  private simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private simMat: THREE.ShaderMaterial
  private simClock = 0
  touch = new THREE.Vector4(0, 0, 0.02, 0)
  private stamens!: THREE.Mesh
  private pod!: THREE.Mesh
  breeze = new THREE.Vector2()
  private breezeV = new THREE.Vector2()
  /** live surface, sampled by the thread when it follows a vein */
  live!: Float32Array

  constructor(shared: Uniforms) {
    const rt = () => new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false })
    this.sim = [rt(), rt()]
    this.u = {
      ...shared,
      uPigment: { value: this.sim[0].texture }, uDraw: { value: 0 }, uLive: { value: 0 }, uMacro: { value: 0 },
      uSheet: { value: 1 }, uGrow: { value: 0 }, uOpen: { value: 0 }, uGold: { value: 1 },
      uBreeze: { value: this.breeze }, uRelief: { value: null }, uPaper: { value: null }, uNight: { value: 0 }, uGilt: { value: new THREE.Vector3() },
    }
    this.simMat = new THREE.ShaderMaterial({
      vertexShader: fullscreen, fragmentShader: glsl.pigmentFragment, depthTest: false,
      uniforms: {
        uSelf: { value: null }, uThirst: { value: null }, uField: shared.uField, uTouch: { value: this.touch }, uPull: { value: new THREE.Vector2() },
        uSeed: { value: 0 }, uRate: { value: 0.12 }, uSource: { value: new THREE.Vector2() },
      },
    })
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.simMat); q.frustumCulled = false
    this.simScene.add(q)
  }

  private mat(vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) {
    const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, side: THREE.DoubleSide, ...extra })
    m.uniforms = this.u
    return m
  }

  async load(base: string, density: number) {
    const buf = await (await fetch(base + 'assets/petals.bin')).arrayBuffer()
    const flat = new Float32Array(buf)
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(14, 9), this.mat(glsl.paperVertex, glsl.paperFragment))
    this.paper.renderOrder = 4
    this.scene.add(this.paper, this.petals(flat), this.buildPod())
    this.buildStamens(Math.round(430 * density))
  }

  private petals(flat: Float32Array) {
    const n = 4 * NS * NT
    const pos = new Float32Array(n * 3), live = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), id = new Float32Array(n)
    const idx: number[] = []
    const at = (k: number, t: number, s: number) => k * NS * NT + t * NS + s
    for (let k = 0; k < 4; k++) {
      const front = k > 1 ? 1 : 0
      for (let s = 0; s < NS; s++) {
        const S = s / (NS - 1)
        let i = at(k, 0, s)
        let x = flat[i * 2], y = flat[i * 2 + 1], z = 0.004 + front * 0.012
        const grid: [number, number, number][] = [[x, y, z]]
        for (let t = 1; t < NT; t++) {
          const a = at(k, t - 1, s), b = at(k, t, s), T = t / (NT - 1)
          const dx = flat[b * 2] - flat[a * 2], dy = flat[b * 2 + 1] - flat[a * 2 + 1], len = Math.hypot(dx, dy) || 1e-6
          const sm = (u: number, v: number, w: number) => { const q = Math.min(1, Math.max(0, (w - u) / (v - u))); return q * q * (3 - 2 * q) }
          // rises out of the calyx, opens, then lets its rim fall
          const phi = (front ? 1.02 : 0.70) * sm(-0.05, 0.42, T) - (0.95 + 0.30 * Math.sin(S * 7 + k * 2)) * sm(0.50, 1.05, T)
          x += dx * Math.cos(phi); y += dy * Math.cos(phi); z += len * Math.sin(phi)
          grid.push([x, y, z])
        }
        for (let t = 0; t < NT; t++) {
          i = at(k, t, s)
          const T = t / (NT - 1), [gx, gy, gz] = grid[t]
          const L = Math.hypot(gx, gy) || 1
          const side = Math.abs(S - 0.5) * 2
          const fold = Math.pow(T, 1.25) * (0.050 * Math.sin(S * 14.5 + k * 1.9 + T * 1.8) + 0.022 * Math.sin(S * 33 + k + T * 3.1))
            + Math.pow(T, 5) * (0.026 * Math.sin(S * 71 + k * 3) + 0.014 * Math.sin(S * 131 + k))
            + 0.09 * T * Math.pow(side, 3)
            + 0.010 * T * Math.sin(S * 47 + T * 23 + k) * Math.sin(T * 17 + S * 9)
          pos.set([flat[i * 2], flat[i * 2 + 1], 0.0015 + 0.0012 * k], i * 3)
          live.set([gx - (gx / L) * fold * 0.55, gy - (gy / L) * fold * 0.55, gz + fold], i * 3)
          uv.set([S, T], i * 2); id[i] = k
          if (s < NS - 1 && t < NT - 1) idx.push(i, i + 1, i + NS, i + 1, i + NS + 1, i + NS)
        }
      }
      const A = new THREE.Vector3(), B = new THREE.Vector3(), g = (t: number, s: number, o: THREE.Vector3) => o.fromArray(live, at(k, Math.min(NT - 1, Math.max(0, t)), Math.min(NS - 1, Math.max(0, s))) * 3)
      const P = new THREE.Vector3(), Q = new THREE.Vector3()
      for (let t = 0; t < NT; t++) for (let s = 0; s < NS; s++) {
        g(t, s + 1, A).sub(g(t, s - 1, P)); g(t + 1, s, B).sub(g(t - 1, s, Q))
        A.cross(B).normalize(); if (A.z < 0 && t < 40) A.negate()
        // keep one continuous side
        if (t >= 40) { const j = at(k, t - 1, s) * 3; if (A.x * nor[j] + A.y * nor[j + 1] + A.z * nor[j + 2] < 0) A.negate() }
        A.toArray(nor, at(k, t, s) * 3)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aLive', new THREE.BufferAttribute(live, 3))
    geo.setAttribute('aNormal', new THREE.BufferAttribute(nor, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geo.setAttribute('aId', new THREE.BufferAttribute(id, 1))
    geo.setIndex(idx)
    this.live = live
    const m = new THREE.Mesh(geo, this.mat(glsl.petalVertex, glsl.petalFragment)); m.frustumCulled = false; m.renderOrder = 3
    // depth first, so only the visible layer of each petal is shaded
    const first = new THREE.Mesh(geo, this.mat(glsl.petalVertex, glsl.depthOnly, { colorWrite: false })); first.frustumCulled = false; first.renderOrder = 2
    m.add(first)
    return m
  }

  /** point on the living petal */
  vein(k: number, s: number, t: number, out: THREE.Vector3) {
    const S = Math.min(NS - 1.001, Math.max(0, s * (NS - 1))), T = Math.min(NT - 1.001, Math.max(0, t * (NT - 1)))
    const s0 = Math.floor(S), t0 = Math.floor(T), fs = S - s0, ft = T - t0, L = this.live
    const o = (tt: number, ss: number, c: number) => L[(k * NS * NT + tt * NS + ss) * 3 + c]
    const v = [0, 1, 2].map((c) => (o(t0, s0, c) * (1 - fs) + o(t0, s0 + 1, c) * fs) * (1 - ft) + (o(t0 + 1, s0, c) * (1 - fs) + o(t0 + 1, s0 + 1, c) * fs) * ft)
    return out.fromArray(v)
  }

  private buildPod() {
    const pts: THREE.Vector2[] = [[0, 0.118], [0.02, 0.117], [0.06, 0.112], [0.1, 0.101], [0.113, 0.094], [0.114, 0.087], [0.1, 0.082], [0.094, 0.06], [0.082, 0.02], [0.07, 0]].map(([a, b]) => new THREE.Vector2(a, b))
    const g = new THREE.LatheGeometry(pts, 156)
    g.rotateX(Math.PI / 2)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, y), a = Math.atan2(y, x), w = Math.cos(a * 13)
      if (z > 0.08) { const k = 1 + 0.045 * w * Math.min(1, r / 0.1); p.setXYZ(i, x * k, y * k, z + 0.006 * w * Math.min(1, r / 0.05)) }
    }
    g.computeVertexNormals()
    this.pod = new THREE.Mesh(g, this.mat(glsl.podVertex, glsl.podFragment)); this.pod.frustumCulled = false
    return this.pod
  }

  private buildStamens(count: number) {
    const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 9, true); tube.translate(0, 0.5, 0)
    const head = new THREE.SphereGeometry(1, 16, 10)
    const hp = head.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < hp.count; i++) hp.setY(i, 1) // the head sits at the end of its filament
    const pos: number[] = [], nor: number[] = [], part: number[] = [], idx: number[] = []
    for (const [g, k] of [[tube, 0], [head, 1]] as const) {
      const o = pos.length / 3
      pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array)
      for (let i = 0; i < g.attributes.position.count; i++) part.push(k)
      for (const i of g.index!.array) idx.push(i + o)
    }
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1))
    g.setIndex(idx)
    const seed = new Float32Array(count * 4)
    let r = 91
    const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647 }
    for (let i = 0; i < count; i++) seed.set([(i * 0.61803398875) % 1, rnd(), rnd(), rnd()], i * 4)
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4))
    g.instanceCount = count
    this.stamens = new THREE.Mesh(g, this.mat(glsl.stamenVertex, glsl.stamenFragment)); this.stamens.frustumCulled = false
    this.scene.add(this.stamens)
  }

  /** spreads the pigment at a fixed rate so the bloom takes the same time on every screen */
  soak(renderer: THREE.WebGLRenderer, dt: number, on: number, pull: THREE.Vector2) {
    if (on <= 0) return
    this.simClock = Math.min(this.simClock + dt * 150, 9)
    const m = this.simMat.uniforms
    m.uSeed.value = on
    ;(m.uPull.value as THREE.Vector2).copy(pull)
    while (this.simClock >= 1) {
      this.simClock--
      m.uSelf.value = this.sim[0].texture
      renderer.setRenderTarget(this.sim[1]); renderer.render(this.simScene, this.simCam)
      this.sim.reverse()
    }
    renderer.setRenderTarget(null)
    this.u.uPigment.value = this.sim[0].texture
  }
  /** everything that never changes is drawn once */
  bake(renderer: THREE.WebGLRenderer, size: number) {
    const q = this.simScene.children[0] as THREE.Mesh
    const once = (fragmentShader: string, w: number, type: THREE.TextureDataType, mips: boolean) => {
      const rt = new THREE.WebGLRenderTarget(w, w, { type, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, anisotropy: size > 1024 ? 8 : 2 })
      const m = new THREE.ShaderMaterial({ vertexShader: fullscreen, fragmentShader, depthTest: false })
      q.material = m; renderer.setRenderTarget(rt); renderer.render(this.simScene, this.simCam); m.dispose()
      return rt.texture
    }
    this.u.uRelief.value = once(glsl.reliefFragment, size, THREE.HalfFloatType, true)
    const paper = once(glsl.paperBake, size, THREE.UnsignedByteType, true); paper.wrapS = paper.wrapT = THREE.MirroredRepeatWrapping
    this.u.uPaper.value = paper
    this.simMat.uniforms.uThirst.value = once(glsl.thirstBake, 512, THREE.UnsignedByteType, false)
    q.material = this.simMat; renderer.setRenderTarget(null)
  }
  dry(renderer: THREE.WebGLRenderer) {
    for (const t of this.sim) { renderer.setRenderTarget(t); renderer.setClearColor(0, 1); renderer.clear() }
    renderer.setRenderTarget(null)
  }

  update(s: State, dt: number, wind: THREE.Vector2) {
    const u = this.u
    u.uDraw.value = s.draw; u.uLive.value = s.live; u.uMacro.value = s.macro; u.uSheet.value = s.sheet
    u.uGrow.value = s.grow; u.uOpen.value = s.open; u.uGold.value = s.gold
    // spring, so petals overshoot slightly and settle
    this.breezeV.x += ((wind.x - this.breeze.x) * 26 - this.breezeV.x * 4.2) * dt
    this.breezeV.y += ((wind.y - this.breeze.y) * 26 - this.breezeV.y * 4.2) * dt
    this.breeze.addScaledVector(this.breezeV, dt).clampLength(0, 1.2)
    this.stamens.visible = this.pod.visible = s.grow > 0.01
  }
}
