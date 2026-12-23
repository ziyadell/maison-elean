import * as THREE from 'three'
import { common } from './glsl/common'

export const NODES = 128
export type Curve = (u: number, time: number, out: THREE.Vector3) => void

/**
 * One gold thread. Its path always lies exactly where the score puts it, only the touch of a
 * hand is simulated and laid on top. Frames are carried along the path without ever turning over.
 * Closed it is a single laid cord, opened it becomes up to forty separate filaments.
 */
export class Thread {
  mesh: THREE.Mesh
  cord: THREE.Mesh
  scene = new THREE.Scene()
  private p = new Float32Array(NODES * 8) // position and length, then the carried normal
  private o = new Float32Array(NODES * 3)
  private v = new Float32Array(NODES * 3)
  private b = new Float32Array(NODES * 3)
  private tex: THREE.DataTexture
  u: Record<string, THREE.IUniform>
  private a = new THREE.Vector3()
  private q = new THREE.Vector3()

  constructor(strands: number, segments: number, shared: Record<string, THREE.IUniform>) {
    this.tex = new THREE.DataTexture(this.p, NODES, 2, THREE.RGBAFormat, THREE.FloatType)
    this.u = {
      ...shared, uNodes: { value: this.tex }, uSpread: { value: 0.1 }, uCore: { value: 1 }, uRange: { value: new THREE.Vector2(0, 1) },
      uGlow: { value: 1 }, uAperture: { value: 0 }, uFocus: { value: 10 }, uRes: { value: new THREE.Vector2() }, uDepthMap: { value: null },
      uNear: { value: 0.05 }, uFarZ: { value: 60 }, uTest: { value: 1 }, uScale: { value: 1 }, uCount: { value: strands }, uWire: { value: 0.017 },
    }
    const g = new THREE.InstancedBufferGeometry()
    const pos: number[] = [], idx: number[] = []
    for (let i = 0; i <= segments; i++) { pos.push(i / segments, -1, 0, i / segments, 1, 0); if (i < segments) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx)
    const id = new Float32Array(strands); for (let i = 0; i < strands; i++) id[i] = i
    g.setAttribute('aStrand', new THREE.InstancedBufferAttribute(id, 1)); g.instanceCount = strands
    const one = new THREE.BufferGeometry(), long = segments * 2, cp: number[] = [], ci: number[] = []
    for (let i = 0; i <= long; i++) { cp.push(i / long, -1, 0, i / long, 1, 0); if (i < long) { const k = i * 2; ci.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) } }
    one.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); one.setIndex(ci)
    const spine = /* glsl */ `
      uniform sampler2D uNodes;
      vec4 node(int i){return texelFetch(uNodes,ivec2(clamp(i,0,${NODES - 1}),0),0);}
      vec4 spine4(float u){
        float f=clamp(u,0.,1.)*${(NODES - 1).toFixed(1)};int i=int(floor(f));float t=f-float(i);
        vec4 a=node(i-1),b=node(i),c=node(i+1),d=node(i+2);
        return .5*(2.*b+(c-a)*t+(2.*a-5.*b+4.*c-d)*t*t+(3.*b-a-3.*c+d)*t*t*t);
      }
      vec3 spine(float u){return spine4(u).xyz;}
      vec3 carried(float u,vec3 T){
        float f=clamp(u,0.,1.)*${(NODES - 1).toFixed(1)};int i=min(int(floor(f)),${NODES - 2});
        vec3 n=mix(texelFetch(uNodes,ivec2(i,1),0).xyz,texelFetch(uNodes,ivec2(i+1,1),0).xyz,f-float(i));
        return normalize(n-T*dot(n,T));
      }`
    const hidden = /* glsl */ `
      uniform sampler2D uDepthMap;uniform float uNear,uFarZ,uTest;
      float seen(vec4 clip,float z){
        if(uTest<.5)return 1.;
        vec2 s=clip.xy/clip.w*.5+.5,px=.5/vec2(textureSize(uDepthMap,0));float k=0.;
        for(int i=0;i<4;i++){
          float d=texture2D(uDepthMap,s+(vec2(float(i&1),float(i>>1))*2.-1.)*px).r;
          k+=smoothstep(-.015,.015,uNear*uFarZ/(uFarZ-d*(uFarZ-uNear))-z);
        }
        return k*.25;
      }`
    const blend = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const
    this.cord = new THREE.Mesh(one, new THREE.ShaderMaterial({
      uniforms: this.u, ...blend,
      vertexShader: /* glsl */ `
      ${common}
      ${spine}
      uniform float uWire,uScale,uAperture,uFocus;uniform vec2 uRes;
      varying float vU,vD,vPx,vZ,vLen,vCoc,vR;varying vec3 vT,vS,vN,vW;varying vec4 vC;
      void main(){
        float u=position.x;vec4 c=spine4(u);vec3 p=c.xyz;
        vec3 T=normalize(spine(u+.003)-spine(u-.003));
        vec3 toE=normalize(cameraPosition-p),S=normalize(cross(T,toE));
        float z=-(viewMatrix*vec4(p,1.)).z,px=2.*z/(projectionMatrix[1][1]*uRes.y);
        float R=uWire*uScale,coc=uAperture*abs(z-uFocus)*.0068;
        float w=max(R,px*.6)+coc+px*1.5;
        vU=u;vD=position.y*w;vPx=px;vZ=z;vLen=c.w;vCoc=coc;vR=R;vT=T;vS=S;vN=carried(u,T);
        vW=p+S*vD;gl_Position=vC=projectionMatrix*viewMatrix*vec4(vW,1.);
      }`,
      fragmentShader: /* glsl */ `
      ${common}
      ${hidden}
      varying float vU,vD,vPx,vZ,vLen,vCoc,vR;varying vec3 vT,vS,vN,vW;varying vec4 vC;
      uniform vec2 uRange,uKey;uniform float uGlow,uTime,uSpread;
      void main(){
        float R=max(vR,vPx*.6),soft=vCoc+vPx*.75;
        float cover=1.-smoothstep(R-min(soft,R),R+soft,abs(vD));
        cover*=min(1.,vR/(vPx*.6))*mix(1.,R/(R+vCoc*.8),step(.0001,vCoc));
        float e=.010;
        float live=1.-smoothstep(uRange.y-e,uRange.y+e,vU);if(uRange.y>.985)live=mix(live,1.,smoothstep(.985,1.,uRange.y));
        if(uRange.x>.001)live*=smoothstep(uRange.x-e,uRange.x+e,vU);
        float a=cover*live*uGlow*(1.-smoothstep(.12,.45,uSpread));
        if(a<.003)discard;
        a*=seen(vC,vZ);if(a<.003)discard;
        vec3 T=normalize(vT),S=normalize(vS),V=normalize(cameraPosition-vW);
        vec3 F=normalize(cross(S,T));if(dot(F,V)<0.)F=-F;
        float x=clamp(vD/(R+vCoc*.6),-.985,.985);
        vec3 n=normalize(S*x+F*sqrt(1.-x*x));
        // three plies laid around each other
        vec3 N=normalize(vN),B=cross(T,N);
        float around=atan(dot(n,B),dot(n,N));
        float ph=3.*around+vLen*.62/max(vR,1e-5);
        float px=length(vec2(dFdx(vLen),dFdy(vLen)))*.62/max(vR,1e-5);
        float fine=(1.-smoothstep(.7,2.2,px))*(1.-smoothstep(0.,vR*.5,vCoc));
        float ply=cos(ph);
        vec3 ring=normalize(cross(T,n));
        vec3 m=normalize(n+(ring*.62+T*.40)*sin(ph)*-.20*fine);
        vec3 lay=normalize(T+ring*.30*fine);
        float fib=noise(vec2(ph*6.+around*5.,vLen*.35/max(vR,1e-4)))*fine;
        float groove=mix(1.,.74+.26*smoothstep(-1.,-.2,ply),fine);
        vec3 l1=normalize(vec3(-.72+.6*uKey.x,.55+.3*uKey.y,.52)),l2=normalize(vec3(.70,.30,-.35)),l3=normalize(vec3(.1,.95,.2));
        float s1=pow(sat(dot(m,normalize(l1+V))),38.),s2=pow(sat(dot(m,normalize(l2+V))),20.),s3=pow(sat(dot(m,normalize(l3+V))),60.);
        float t1=dot(lay,normalize(l1+V)),k1=pow(max(0.,1.-t1*t1),34.);
        float dif=sat(dot(m,l1)*.62+.38),rim=pow(1.-sat(dot(n,V)),3.);
        vec3 deep=vec3(.26,.085,.022),gold=vec3(.90,.57,.23),pale=vec3(1.,.89,.66);
        vec3 r=reflect(-V,m);
        // the studio cards slide along the metal
        float card=smoothstep(.10,.34,r.y)*(1.-smoothstep(.62,.92,r.y)),floorR=smoothstep(-.1,-.7,r.y);
        vec3 col=mix(deep,gold,dif*.8)*(.12+.42*dif)+mix(gold,pale,.35)*card*(.30+.45*dif)+vec3(.36,.03,.015)*floorR*.55;
        col+=mix(gold,pale,.55)*(s1*.95+s2*.50+s3*.55)*(.8+.4*fib)+gold*k1*.34*dif;
        col+=vec3(.62,.07,.03)*rim*.45;
        // one slow glint travels the length of it
        float run=bell((fract(vU*1.3-uTime*.045)-.5)/.05);
        col+=pale*run*(.18+1.1*s1+.5*s3);
        col*=groove*(.92+.16*fib);
        gl_FragColor=vec4(toLinear(min(col,1.55))*a,a);
      }`,
    }))
    this.cord.frustumCulled = false
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, ...blend,
      vertexShader: /* glsl */ `
      ${common}
      attribute float aStrand;
      ${spine}
      uniform float uSpread,uCore,uAperture,uFocus,uTime,uScale,uCount;uniform vec2 uRes;
      varying float vU,vX,vId,vA,vZ;varying vec3 vT,vW,vS;varying vec4 vC;
      vec3 strand(float u,float id){
        vec3 c=spine(u),T=normalize(spine(u+.004)-spine(u-.004));
        vec3 N=carried(u,T),B=cross(T,N);
        float k=hash11(id+3.),j=hash11(id+17.),h=hash11(id+41.);
        float turn=u*170.+id*2.399963;
        float r=.0062*uCore*uScale*sqrt((id+.35)/uCount);
        vec3 o=(N*cos(turn)+B*sin(turn))*r;
        float grp=id<uCount*.5?0.:(id<uCount*.8?1.:2.);
        float ph=3.1*grp+u*(9.+3.*grp)+uTime*(.10+.05*j);
        float wide=sin(ph)*.52+.33*cos(ph*.46+grp)+(k-.5)*(.09+.42*sq(sin(ph*.61-1.05)));
        float deep=cos(ph*.83+grp*2.1)*.42+(j-.5)*(.10+.40*sq(cos(ph*.53)));
        float ends=smoothstep(0.,.10,u)*smoothstep(1.,.90,u);
        o+=(B*wide+N*deep)*uSpread*uScale*(.35+.65*ends);
        o+=(B*sin(u*61.+id)+N*cos(u*53.+id*2.))*.0035*uSpread*uScale;
        return c+o;
      }
      void main(){
        float u=position.x,id=aStrand;
        vec3 p=strand(u,id),q=strand(u+.0025,id);
        vec3 T=normalize(q-p+1e-7);
        vec3 toE=cameraPosition-p;float dist=length(toE);
        vec3 S=normalize(cross(T,toE));
        float z=-(viewMatrix*vec4(p,1.)).z;
        float perPx=2.*z/(projectionMatrix[1][1]*uRes.y);
        float w=mix(.0017,.0031,hash11(id+77.))*uScale*mix(1.,1.35,step(id,1.));
        float coc=uAperture*abs(z-uFocus)*.0068;
        float half_=max(w+coc,perPx*.75);
        vA=min(1.,w/half_);
        vS=S;vT=T;vU=u;vX=position.y;vId=id;vZ=z;
        vec3 pw=p+S*position.y*half_*1.6;
        vW=pw;
        gl_Position=vC=projectionMatrix*viewMatrix*vec4(pw,1.);
      }`,
      fragmentShader: /* glsl */ `
      ${common}
      ${hidden}
      varying float vU,vX,vId,vA,vZ;varying vec3 vT,vW,vS;varying vec4 vC;
      uniform vec2 uRange,uKey;uniform float uGlow,uTime,uSpread;
      void main(){
        float x=vX*1.6;
        float cover=vA>.95?smoothstep(1.02,.86,abs(x)):exp(-x*x*1.25);
        float e=.012+.05*hash11(vId+5.)*min(1.,uSpread*2.);
        float live=smoothstep(uRange.x-e,uRange.x+e,vU)*(1.-smoothstep(uRange.y-e,uRange.y+e,vU));
        if(uRange.y>.999)live=smoothstep(uRange.x-e,uRange.x+e,vU+step(uRange.x,.001));
        float a=cover*vA*live*uGlow*smoothstep(.12,.45,uSpread);if(a<.002)discard;
        a*=seen(vC,vZ);
        if(a<.002)discard;
        vec3 V=normalize(cameraPosition-vW);
        float c=clamp(x,-.98,.98);
        vec3 n=normalize(vS*c+V*sqrt(1.-c*c));
        vec3 l1=normalize(vec3(-.72+.6*uKey.x,.55+.3*uKey.y,.52)),l2=normalize(vec3(.70,.30,-.35)),l3=normalize(vec3(.1,.95,.2));
        float t1=dot(vT,normalize(l1+V)),t2=dot(vT,normalize(l2+V)),t3=dot(vT,normalize(l3+V));
        float s1=pow(max(0.,1.-t1*t1),70.),s2=pow(max(0.,1.-t2*t2),26.),s3=pow(max(0.,1.-t3*t3),120.);
        float tint=hash11(vId+133.);
        // a slow glint runs along the metal
        float run=bell((fract(vU*1.3-uTime*.045+hash11(vId)*.12)-.5)/.055);
        vec3 deep=vec3(.46,.17,.045),gold=vec3(.86,.55,.23),pale=vec3(1.,.86,.62);
        float ndl=sat(dot(n,l1)*.6+.4);
        vec3 col=mix(deep,gold,.25+.75*ndl)*(.30+.35*ndl);
        col+=mix(gold,pale,.35+.65*tint)*(s1*1.15+s2*.62+s3*.55);
        col+=pale*run*(.55+.5*s1)*.8;
        col*=.62+.55*hash11(vId+9.);
        gl_FragColor=vec4(toLinear(min(col,1.6))*a,a*.92);
      }`,
    })
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false
    this.scene.add(this.mesh, this.cord)
  }

  /** lays the path, then lets the hand disturb it. Critically damped, so it never wobbles back */
  step(dt: number, time: number, curve: Curve, push: { origin: THREE.Vector3; dir: THREE.Vector3; force: THREE.Vector3; reach: number } | null) {
    const { o, v, b, a, q } = this
    for (let i = 0; i < NODES; i++) { curve(i / (NODES - 1), time, a); a.toArray(b, i * 3) }
    if (push) {
      const n = Math.max(1, Math.ceil(dt / 0.009)), h = dt / n, k = 34, drag = Math.exp(-h * 11.6), pull = 60
      for (let s = 0; s < n; s++) for (let i = 1; i < NODES - 1; i++) {
        const m = i * 3
        q.set(b[m] + o[m], b[m + 1] + o[m + 1], b[m + 2] + o[m + 2]).sub(push.origin)
        const along = q.dot(push.dir); q.addScaledVector(push.dir, -along)
        const g = Math.exp(-q.lengthSq() / (push.reach * push.reach)), f = [push.force.x, push.force.y, push.force.z]
        for (let c = 0; c < 3; c++) {
          const j = m + c
          v[j] = (v[j] + (-o[j] * k + ((o[j - 3] + o[j + 3]) * 0.5 - o[j]) * pull + f[c] * g) * h) * drag
          o[j] += v[j] * h
        }
      }
    } else { o.fill(0); v.fill(0) }
    this.lay()
  }
  settle(time: number, curve: Curve) { this.step(0, time, curve, null) }

  /** writes the nodes and carries one normal along them, turning it only as far as the path itself turns */
  private lay() {
    const { p, o, b } = this, row = NODES * 4
    let len = 0
    for (let i = 0; i < NODES; i++) {
      const j = i * 4, m = i * 3
      p[j] = b[m] + o[m]; p[j + 1] = b[m + 1] + o[m + 1]; p[j + 2] = b[m + 2] + o[m + 2]
      if (i) len += Math.hypot(p[j] - p[j - 4], p[j + 1] - p[j - 3], p[j + 2] - p[j - 2])
      p[j + 3] = len
    }
    let nx = 0, ny = 1, nz = 0
    for (let i = 0; i < NODES; i++) {
      const A = Math.max(0, i - 1) * 4, B = Math.min(NODES - 1, i + 1) * 4
      let tx = p[B] - p[A], ty = p[B + 1] - p[A + 1], tz = p[B + 2] - p[A + 2]; const l = Math.hypot(tx, ty, tz) || 1
      tx /= l; ty /= l; tz /= l
      const d = nx * tx + ny * ty + nz * tz; nx -= tx * d; ny -= ty * d; nz -= tz * d
      const k = Math.hypot(nx, ny, nz) || 1; nx /= k; ny /= k; nz /= k
      const j = row + i * 4; p[j] = nx; p[j + 1] = ny; p[j + 2] = nz
    }
    this.tex.needsUpdate = true
  }
}

/** Catmull Rom through a handful of points, for composing paths by hand */
export function path(points: [number, number, number][]): Curve {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal')
  const table = c.getSpacedPoints(240)
  return (u, _t, out) => { const f = Math.min(239.999, Math.max(0, u * 240)), i = Math.floor(f); out.lerpVectors(table[i], table[i + 1], f - i) }
}
