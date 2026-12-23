import * as THREE from 'three'
import { common } from './glsl/common'

/** Embers thrown by the point of light while it draws. Every ember is a pure function of time. */
export class Sparks {
  scene = new THREE.Scene()
  u = { uT: { value: 0 }, uTime: { value: 0 }, uH: { value: 1080 }, uFocus: { value: 1 }, uAperture: { value: 0 }, uSize: { value: 1 }, uGain: { value: 1 }, uWind: { value: new THREE.Vector3() } }
  constructor(data: Float32Array, count: number, grav: number) {
    const g = new THREE.BufferGeometry(), b = new THREE.InterleavedBuffer(data, 12)
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0)); g.setAttribute('aBorn', new THREE.InterleavedBufferAttribute(b, 1, 3))
    g.setAttribute('aVel', new THREE.InterleavedBufferAttribute(b, 3, 4)); g.setAttribute('aLife', new THREE.InterleavedBufferAttribute(b, 1, 7)); g.setAttribute('aSeed', new THREE.InterleavedBufferAttribute(b, 4, 8))
    g.setDrawRange(0, count)
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
      attribute float aBorn,aLife;attribute vec3 aVel;attribute vec4 aSeed;
      uniform float uT,uH,uFocus,uAperture,uSize;uniform vec3 uWind;varying float vHeat,vA,vSoft;
      void main(){
        float a=uT-aBorn;
        if(a<0.||a>aLife){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;vHeat=vA=vSoft=0.;return;}
        float k=2.6,q=(1.-exp(-k*a))/k;
        vec3 p=position+aVel*q+vec3(0.,${(-grav).toFixed(3)},0.)*a*a;
        float s=a*(3.+4.*aSeed.y);
        p+=vec3(sin(s+aSeed.x*40.),cos(s*.83+aSeed.y*40.),sin(s*.71+aSeed.z*40.))*.045*a*(.4+aSeed.w)+uWind*a;
        vec4 e=viewMatrix*vec4(p,1.);float z=-e.z;gl_Position=projectionMatrix*e;
        float life=a/aLife,px=projectionMatrix[1][1]*uH*.5/max(z,.02);
        float R=.0016*uSize*(.35+1.4*aSeed.w*aSeed.w)*(1.-.55*life),coc=uAperture*abs(z-uFocus)*.0068;
        float want=(R+coc)*px,size=max(want,.7);
        vA=min(1.,(R*px)*(R*px)/(size*size)+.0)*smoothstep(0.,.03,a)*(1.-smoothstep(.65,1.,life))*(.62+.38*sin(a*(20.+30.*aSeed.z)+aSeed.x*60.));
        vA=max(vA,.012*step(.0001,coc))*step(.05,z);
        vHeat=exp(-a*2.4);vSoft=clamp(coc/(R+coc),0.,1.);gl_PointSize=min(size*2.6,900.);
      }`,
      fragmentShader: /* glsl */ `
      ${common}
      uniform float uGain;varying float vHeat,vA,vSoft;
      void main(){
        float r=length(gl_PointCoord-.5)*2.6;
        float disc=1.-smoothstep(.88,1.06,r),core=exp(-r*r*2.2);
        float f=mix(core,disc*(.8+.5*smoothstep(.5,.95,r)),vSoft);if(f*vA*uGain<.0002)discard;
        vec3 c=mix(vec3(1.4,.36,.055),vec3(3.3,1.45,.40),vHeat);
        gl_FragColor=vec4(c*f*vA*uGain*2.2,1.);
      }`,
    })
    const p = new THREE.Points(g, m); p.frustumCulled = false; this.scene.add(p)
  }
}
