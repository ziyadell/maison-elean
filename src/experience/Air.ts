import * as THREE from 'three'
import { fullscreen } from './glsl/common'

/** The invisible scent. A small incompressible flow: velocity in RG, density in B. */
export class Air {
  private a: THREE.WebGLRenderTarget[]
  private p: THREE.WebGLRenderTarget[]
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad: THREE.Mesh
  private flow: THREE.ShaderMaterial
  private press: THREE.ShaderMaterial
  private solve: THREE.ShaderMaterial
  uniform: THREE.IUniform
  energy = 0

  constructor(w = 176, h = 104, private rounds = 9) {
    const rt = () => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false })
    this.a = [rt(), rt()]; this.p = [rt(), rt()]
    this.uniform = { value: this.a[0].texture }
    const px = { value: new THREE.Vector2(1 / w, 1 / h) }
    const mk = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: fullscreen, fragmentShader, uniforms: { uPx: px, ...uniforms }, depthTest: false, depthWrite: false })
    this.flow = mk(/* glsl */ `
      varying vec2 vUv;uniform sampler2D uA;uniform vec2 uPx,uFrom,uTo,uPush;uniform float uDt,uAspect,uAmount,uTime,uKeep;
      void main(){
        vec2 v=texture2D(uA,vUv).rg;
        vec4 s=texture2D(uA,vUv-v*uDt*vec2(1./uAspect,1.)*.42);
        // slow curl keeps the air from ever being still
        vec2 k=vUv*vec2(uAspect,1.)*5.;
        s.rg+=uDt*.10*vec2(cos(k.y+uTime*.31+sin(k.x*.6)),sin(k.x*1.1-uTime*.27+cos(k.y*.7)))*(.15+s.b);
        vec2 q=(vUv-uFrom)*vec2(uAspect,1.),l=(uTo-uFrom)*vec2(uAspect,1.);
        float t=clamp(dot(q,l)/max(dot(l,l),1e-6),0.,1.);
        float g=exp(-dot(q-l*t,q-l*t)/.0042);
        s.rg+=uPush*g;s.b+=uAmount*g;
        s.rg*=exp(-uDt*1.15);s.b*=exp(-uDt*uKeep);
        vec2 e=smoothstep(vec2(0.),vec2(.03),vUv)*smoothstep(vec2(1.),vec2(.97),vUv);
        gl_FragColor=vec4(clamp(s.rg,-3.,3.)*e.x*e.y,clamp(s.b,0.,1.6),1.);
      }`, { uA: { value: null }, uFrom: { value: new THREE.Vector2() }, uTo: { value: new THREE.Vector2() }, uPush: { value: new THREE.Vector2() }, uDt: { value: 0 }, uAspect: { value: 1.7 }, uAmount: { value: 0 }, uTime: { value: 0 }, uKeep: { value: 0.5 } })
    this.press = mk(/* glsl */ `
      varying vec2 vUv;uniform sampler2D uA,uP;uniform vec2 uPx;
      void main(){
        vec2 x=vec2(uPx.x,0.),y=vec2(0.,uPx.y);
        float d=.5*(texture2D(uA,vUv+x).r-texture2D(uA,vUv-x).r+texture2D(uA,vUv+y).g-texture2D(uA,vUv-y).g);
        float p=texture2D(uP,vUv+x).r+texture2D(uP,vUv-x).r+texture2D(uP,vUv+y).r+texture2D(uP,vUv-y).r;
        gl_FragColor=vec4((p-d)*.25,0.,0.,1.);
      }`, { uA: { value: null }, uP: { value: null } })
    this.solve = mk(/* glsl */ `
      varying vec2 vUv;uniform sampler2D uA,uP;uniform vec2 uPx;
      void main(){
        vec2 x=vec2(uPx.x,0.),y=vec2(0.,uPx.y);vec4 a=texture2D(uA,vUv);
        a.rg-=.5*vec2(texture2D(uP,vUv+x).r-texture2D(uP,vUv-x).r,texture2D(uP,vUv+y).r-texture2D(uP,vUv-y).r);
        gl_FragColor=a;
      }`, { uA: { value: null }, uP: { value: null } })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.flow)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }
  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) {
    this.quad.material = m; r.setRenderTarget(to); r.render(this.scene, this.cam)
  }
  step(r: THREE.WebGLRenderer, dt: number, time: number, aspect: number, from: THREE.Vector2, to: THREE.Vector2, amount: number, keep: number) {
    const f = this.flow.uniforms, v = to.clone().sub(from)
    const speed = Math.min(1, v.length() / Math.max(dt, 1 / 240) * 0.35)
    this.energy += (speed - this.energy) * Math.min(1, dt * 3)
    f.uA.value = this.a[0].texture; f.uDt.value = dt; f.uTime.value = time; f.uAspect.value = aspect
    f.uFrom.value.copy(from); f.uTo.value.copy(to)
    f.uPush.value.set(v.x * aspect, v.y).multiplyScalar(9 * amount).clampLength(0, 0.55)
    f.uAmount.value = Math.min(0.16, v.length() * 5) * amount; f.uKeep.value = keep
    this.pass(r, this.flow, this.a[1]); this.a.reverse()
    this.press.uniforms.uA.value = this.a[0].texture
    for (let i = 0; i < this.rounds; i++) { this.press.uniforms.uP.value = this.p[0].texture; this.pass(r, this.press, this.p[1]); this.p.reverse() }
    this.solve.uniforms.uA.value = this.a[0].texture; this.solve.uniforms.uP.value = this.p[0].texture
    this.pass(r, this.solve, this.a[1]); this.a.reverse()
    this.uniform.value = this.a[0].texture
    r.setRenderTarget(null)
  }
}
