import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { flaconFragment, flaconVertex, metalFragment, metalVertex } from '../glsl/flacon'
import * as silk from '../glsl/silk'
import type { State } from '../score'

export type Uniforms = Record<string, THREE.IUniform>
export const BACK = 0
export const PRODUCT = 1

const metalKind: Record<string, number> = {
  Collar: 0, BrassSeat: 0, TrimBottom: 0, TrimTop: 0, Medallion: 5, Monogram: 4,
  Ceramic: 1, Lid: 1, Inlay: 1, Neck: 1, CollarLower: 1, CollarUpper: 1,
  Fluting: 2, Concentration: 3, Elean: 3, Maison: 3,
}

export class Studio {
  scene = new THREE.Scene()
  flacon = new THREE.Group()
  /** shared by every material in the studio */
  u: Uniforms
  glass!: THREE.ShaderMaterial
  private hang!: THREE.Mesh
  private land!: THREE.Mesh
  private word = new THREE.Group()
  private materials: THREE.ShaderMaterial[] = []
  cap: THREE.Object3D[] = []
  crystal: THREE.Object3D[] = []

  constructor(shared: Uniforms) {
    this.u = {
      ...shared,
      uQ: { value: 0.92 }, uT: { value: 0.6 }, uPulse: { value: 0.6 },
      uStrike: { value: new THREE.Vector4(1, 1, 1, 1) },
      uPaint: shared.uAir, uPaintOn: { value: 0 }, uAirOn: { value: 1 },
      uEye: { value: new THREE.Vector3() }, uTurn: { value: new THREE.Matrix3() },
      uLift: { value: new THREE.Vector3() }, uBack: { value: null }, uFace: { value: null },
      uSlosh: { value: new THREE.Vector3() }, uDepth: { value: 0 }, uRing: { value: 1 }, uTurnA: { value: 0 },
      uFlow: { value: 0.72 }, uRise: { value: 1 }, uGust: { value: new THREE.Vector2(0, 1.0) },
      uLand: { value: 0 }, uStitch: { value: 0 }, uPatch: { value: new THREE.Vector4(12.0, 0.42, 0.84, 0.12) },
      uFar: { value: 0 }, uPrev: { value: null }, uMirror: { value: 1 }, uShow: { value: 1 },
    }
  }

  private mat(vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}, own: Uniforms = {}) {
    const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, ...extra })
    m.uniforms = { ...this.u, ...own }
    this.materials.push(m)
    return m
  }

  async load(base: string, quality: { bounces: number; steps: number; cloth: number }) {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat(silk.backdropVertex, silk.backdropFragment, { depthFunc: THREE.AlwaysDepth }))
    back.frustumCulled = false
    back.renderOrder = -10

    const cloth = new THREE.PlaneGeometry(15, 1, Math.round(300 * quality.cloth), Math.round(170 * quality.cloth))
    this.hang = new THREE.Mesh(cloth, this.mat(silk.hangVertex, silk.hangFragment, { side: THREE.DoubleSide, transparent: true }))
    this.hang.frustumCulled = false
    this.hang.renderOrder = -5

    const sheets: THREE.BufferGeometry[] = []
    for (let k = 0; k < 5; k++) {
      const g = new THREE.PlaneGeometry(26, 1, Math.round(340 * quality.cloth), Math.round(80 * quality.cloth))
      g.translate(11.5, 0, 0)
      g.setAttribute('aSheet', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1))
      sheets.push(g)
    }
    this.land = new THREE.Mesh(mergeGeometries(sheets), this.mat(silk.landVertex, silk.landFragment, { side: THREE.DoubleSide }))
    this.land.frustumCulled = false
    this.land.renderOrder = -6
    this.scene.add(back, this.hang, this.land, this.word, this.flacon)

    const [gltf, svg] = await Promise.all([
      new GLTFLoader().loadAsync(base + 'assets/Maison-Elean.glb'),
      new SVGLoader().loadAsync(base + 'images/Maison-Elean.svg'),
    ])
    this.buildWord(svg.paths)

    const root = gltf.scene.getObjectByName('MaisonElean') ?? gltf.scene
    const swap: [THREE.Mesh, THREE.Material][] = []
    root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.layers.set(PRODUCT)
      mesh.frustumCulled = false
      if (mesh.name === 'Ruby') { mesh.visible = false; return } // solved inside the glass from the same surface
      if (mesh.name === 'Crystal') {
        this.glass = this.mat(flaconVertex, flaconFragment, { defines: { BOUNCES: quality.bounces, STEPS: quality.steps, REACH: quality.steps > 30 ? '.00008' : '.00022' } })
        swap.push([mesh, this.glass]); this.crystal.push(mesh); mesh.renderOrder = 1; return
      }
      const kind = metalKind[mesh.name] ?? 0
      swap.push([mesh, this.mat(metalVertex, metalFragment, { side: THREE.DoubleSide, polygonOffset: kind === 3, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, { uKind: { value: kind } })])
      let p: THREE.Object3D | null = mesh
      while (p) { if (p.name === 'Cap') { this.cap.push(mesh); break } p = p.parent }
      mesh.renderOrder = kind === 3 ? 3 : 2
    })
    swap.forEach(([m, k]) => { m.material = k })
    this.flacon.add(root)
  }

  /** The lettering, drawn once so the liquid can carry it from behind. */
  bakeFace(renderer: THREE.WebGLRenderer) {
    const rt = new THREE.WebGLRenderTarget(1024, 896, { generateMipmaps: false })
    const cam = new THREE.OrthographicCamera(-0.8, 0.8, 1.74, 0.34, 0.1, 5)
    cam.position.set(0, 0, 3)
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
    const s = new THREE.Scene()
    this.flacon.updateMatrixWorld(true)
    for (const name of ['Maison', 'Elean', 'Concentration']) {
      const src = this.flacon.getObjectByName(name) as THREE.Mesh
      const m = new THREE.Mesh(src.geometry, white)
      m.applyMatrix4(src.matrixWorld)
      s.add(m)
    }
    const c = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha()
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(s, cam)
    renderer.setRenderTarget(null); renderer.setClearColor(c, a)
    white.dispose()
    this.u.uFace.value = rt.texture
  }

  private buildWord(paths: { subPaths: THREE.Path[]; }[]) {
    const shapes = paths.flatMap((p) => SVGLoader.createShapes(p as never))
    const left: THREE.Shape[] = [], right: THREE.Shape[] = []
    for (const s of shapes) {
      const b = new THREE.Box2().setFromPoints(s.getPoints(4))
      ;(b.getCenter(new THREE.Vector2()).x < 1330 ? left : right).push(s)
    }
    for (const [i, set] of [left, right].entries()) {
      const outlines = set.flatMap((q) => [q.getPoints(16), ...q.holes.map((h) => h.getPoints(16))])
      const b = new THREE.Box2().setFromPoints(outlines.flat()), pad = 14
      const w = b.max.x - b.min.x, h = b.max.y - b.min.y, k = 1.45
      // drawn as a filtered image, so the hairlines of the Didone survive any distance
      const c = document.createElement('canvas'); c.width = Math.ceil((w + pad * 2) * k); c.height = Math.ceil((h + pad * 2) * k)
      const x = c.getContext('2d')!
      x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.setTransform(k, 0, 0, k, (pad - b.min.x) * k, (pad - b.min.y) * k)
      x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 1.1; x.beginPath()
      for (const o of outlines) { o.forEach((p, n) => (n ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.closePath() }
      x.fill('evenodd'); x.stroke()
      const t = new THREE.CanvasTexture(c); t.format = THREE.RedFormat; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter
      const g = new THREE.PlaneGeometry(w + pad * 2, h + pad * 2)
      g.translate((i ? 1 : -1) * w / 2, h / 2, 0) // aligned on the stems, accents hang above
      const m = new THREE.Mesh(g, this.mat(silk.wordVertex, silk.wordFragment, { transparent: true, side: THREE.DoubleSide }, { uWord: { value: t } }))
      m.name = i ? 'right' : 'left'
      m.userData.width = w
      this.word.add(m)
    }
    this.word.children.forEach((c) => { c.renderOrder = -4; c.frustumCulled = false })
  }

  setQuality(bounces: number, steps: number) {
    this.glass.defines = { BOUNCES: bounces, STEPS: steps, REACH: steps > 30 ? '.00008' : '.00022' }
    this.glass.needsUpdate = true
  }

  update(s: State, cam: THREE.PerspectiveCamera, yaw: number, lift: number, slosh: THREE.Vector3, time: number, aspect: number) {
    const u = this.u
    u.uQ.value = s.key; u.uT.value = s.strips; u.uPulse.value = s.lamp
    u.uStrike.value.set(s.left, s.right, s.top, s.back)
    u.uFlow.value = s.flow + 0.10 * Math.sin(time * 0.11) + 0.03 * Math.sin(time * 0.23 + 1)
    u.uRise.value = s.rise; u.uLand.value = s.land; u.uStitch.value = s.stitch
    u.uFar.value = s.far; u.uDepth.value = s.depth; u.uRing.value = s.ring; u.uShow.value = s.word
    u.uPaintOn.value = s.paint
    u.uSlosh.value.copy(slosh)
    this.hang.visible = s.rise > 0.01 && s.far < 0.99
    this.land.visible = s.land > 0.01
    this.word.visible = s.word > 0.005

    this.flacon.rotation.y = yaw
    this.flacon.position.y = lift
    this.flacon.updateMatrixWorld(true)
    const eye = u.uEye.value as THREE.Vector3
    eye.copy(cam.position).applyMatrix4(this.flacon.matrixWorld.clone().invert())
    const c = Math.cos(yaw), k = Math.sin(yaw)
    // rotation about Y in stage space equals rotation about Z in film space
    ;(u.uTurn.value as THREE.Matrix3).set(c, -k, 0, k, c, 0, 0, 0, 1)
    u.uTurnA.value = yaw
    ;(u.uLift.value as THREE.Vector3).set(0, 0, lift)

    // the flacon stands in the space between the two words
    const portrait = aspect < 0.9
    const half = Math.max(Math.tan(Math.PI / 18) * 11.3 * aspect, 1.45) * 1.09
    const gap = portrait ? 0 : 1.27
    for (const m of this.word.children as THREE.Mesh[]) {
      const w = m.userData.width as number, right = m.name === 'right'
      const k2 = portrait ? (half * 1.5) / 1390 : Math.min((half * 0.945 - gap) / 1390, 0.00262)
      m.scale.setScalar(k2)
      if (portrait) m.position.set(right ? (-w * k2) / 2 : (w * k2) / 2, right ? 2.80 : 3.38, -1.15)
      else m.position.set(right ? gap : -gap, s.wordY, -1.02)
    }
  }
}
