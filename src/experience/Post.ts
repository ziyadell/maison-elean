import * as THREE from 'three'
import { common, fullscreen } from './glsl/common'

const RT = THREE.WebGLRenderTarget

/** Plates, lens blur, the cuts between worlds, halation and the final print. */
export class Post {
  world: THREE.WebGLRenderTarget[] = []
  plate: THREE.WebGLRenderTarget[] = []
  back!: THREE.WebGLRenderTarget
  private past: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget][] = []
  private prevVP = [new THREE.Matrix4(), new THREE.Matrix4()]
  private age = [0, 0]
  private body = new THREE.Matrix4()
  private half: THREE.WebGLRenderTarget[] = []
  private hdr!: THREE.WebGLRenderTarget
  private mips: THREE.WebGLRenderTarget[] = []
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  /** rays traced, and the picture they resolve to */
  w = 1; h = 1; W = 1; H = 1
  private jit = new THREE.Vector2()
  private m: Record<string, THREE.ShaderMaterial> = {}
  cut: Record<string, THREE.IUniform>
  print: Record<string, THREE.IUniform>

  constructor(private shared: Record<string, THREE.IUniform>, private samples: number, taps = 56) {
    this.quad.frustumCulled = false; this.scene.add(this.quad)
    const mk = (n: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra = {}) => (this.m[n] = new THREE.ShaderMaterial({ vertexShader: fullscreen, fragmentShader: common + fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra }))
    const v2 = () => ({ value: new THREE.Vector2() }), t = () => ({ value: null })
    const lens = /* glsl */ `
      uniform float uNear,uFarZ,uFocus,uAperture;
      float viewZ(float d){return uNear*uFarZ/(uFarZ-d*(uFarZ-uNear));}
      float coc(float z){return clamp(uAperture*(z-uFocus)/max(z,.02),-1.,1.);}
      // depth comes from the few traced points, read between them so blurred and sharp meet in a clean line
      float cocAt(sampler2D D,vec2 uv){
        ivec2 n=textureSize(D,0);vec2 p=uv*vec2(n)-.5,f=fract(p);ivec2 i=ivec2(floor(p)),t=n-1,o=ivec2(0);
        float a=coc(viewZ(texelFetch(D,clamp(i,o,t),0).r)),b=coc(viewZ(texelFetch(D,clamp(i+ivec2(1,0),o,t),0).r)),c=coc(viewZ(texelFetch(D,clamp(i+ivec2(0,1),o,t),0).r)),d=coc(viewZ(texelFetch(D,clamp(i+1,o,t),0).r));
        return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
      }`
    mk('soft', lens + /* glsl */ `
      varying vec2 vUv;uniform sampler2D uC,uD;uniform vec2 uPx,uOff;
      void main(){
        vec3 s=vec3(0);float w=0.,k=0.;
        for(int i=0;i<4;i++){
          vec2 o=(vec2(float(i&1),float(i>>1))-.5)*uPx;
          float c=coc(viewZ(texture2D(uD,vUv+o-uOff).r));
          vec3 a=min(texture2D(uC,vUv+o).rgb,vec3(6.));
          float g=1./(1.+max(a.r,max(a.g,a.b)));
          g*=.004+abs(c);s+=a*g;w+=g;k+=c*.25;
        }
        gl_FragColor=vec4(s/w,k);
      }`, { uC: t(), uD: t(), uPx: v2(), uOff: v2(), uNear: { value: 0.05 }, uFarZ: { value: 60 }, uFocus: { value: 10 }, uAperture: { value: 0 } })
    mk('gather', /* glsl */ `
      varying vec2 vUv;uniform sampler2D uC;uniform vec2 uPx;uniform float uRadius;
      void main(){
        vec4 c=texture2D(uC,vUv);
        vec3 s=c.rgb;float w=1.,cover=abs(c.a);
        float turn=hash21(gl_FragCoord.xy)*6.2831;
        for(int i=1;i<TAPS;i++){
          float r=sqrt(float(i)/float(TAPS)),a=float(i)*2.399963+turn*.045;
          vec2 o=vec2(cos(a),sin(a))*r;
          vec4 q=textureLod(uC,vUv+o*uRadius*uPx,LOD); // each tap covers the gap to the next one
          // a blurred neighbour spreads over us, a sharp one behind us does not
          float reach=q.a>c.a+.02?min(abs(q.a),abs(c.a)):abs(q.a);
          float g=smoothstep(r-.08,r+.04,reach);
          s+=q.rgb*g;w+=g;cover+=(q.a<-.02?abs(q.a):0.)*g/float(TAPS)*2.;
        }
        gl_FragColor=vec4(s/w,clamp(cover,0.,1.));
      }`, { uC: t(), uPx: v2(), uRadius: { value: 30 } }, { defines: { TAPS: taps, LOD: taps > 40 ? '1.5' : '2.2' } })
    // Every frame samples other points of the picture. They are gathered at the full resolution of the
    // screen, following each point as the camera moves, so fewer rays still give a complete image.
    mk('gatherTime', /* glsl */ `
      varying vec2 vUv;uniform sampler2D uC,uD,uH;uniform vec2 uPx,uOut,uJit;uniform mat4 uInv,uPrevVP,uObj,uObjPrev;uniform float uKeepH,uMost,uObjOn;
      vec3 squash(vec3 c){return c/(1.+max(c.r,max(c.g,c.b)));}
      vec3 open_(vec3 c){return c/max(1e-3,1.-max(c.r,max(c.g,c.b)));}
      vec3 past(vec2 uv){
        vec2 p=uv/uOut,c=floor(p-.5)+.5,f=p-c;
        vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f);
        vec2 w12=w1+w2,a=(c-1.)*uOut,b=(c+w2/w12)*uOut,d=(c+2.)*uOut;
        vec3 s=squash(texture2D(uH,b).rgb)*w12.x*w12.y;float w=w12.x*w12.y;
        s+=squash(texture2D(uH,vec2(b.x,a.y)).rgb)*w12.x*w0.y;w+=w12.x*w0.y;
        s+=squash(texture2D(uH,vec2(a.x,b.y)).rgb)*w0.x*w12.y;w+=w0.x*w12.y;
        s+=squash(texture2D(uH,vec2(d.x,b.y)).rgb)*w3.x*w12.y;w+=w3.x*w12.y;
        s+=squash(texture2D(uH,vec2(b.x,d.y)).rgb)*w12.x*w3.y;w+=w12.x*w3.y;
        return max(s/w,0.);
      }
      void main(){
        vec2 p=vUv/uPx-uJit,at=floor(p);ivec2 top=textureSize(uC,0)-1;
        float r=max(1.,uPx.x/uOut.x);
        vec3 lo=vec3(1e3),hi=vec3(-1e3),m=vec3(0),q=vec3(0),near=vec3(0),wide=vec3(0);float dm=1.,w=0.,ww=0.,sure=0.;
        for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
          vec2 t=at+vec2(x,y);ivec2 k=clamp(ivec2(t),ivec2(0),top);
          vec3 a=squash(texelFetch(uC,k,0).rgb);vec2 d=t+.5-p;float dd=dot(d,d),g=exp(-dd*r*r*2.1)+1e-6,gw=exp(-dd*2.);
          near+=a*g;w+=g;wide+=a*gw;ww+=gw;sure=max(sure,g);
          lo=min(lo,a);hi=max(hi,a);m+=a;q+=a*a;
          if(((x+y)&1)==0)dm=min(dm,texelFetch(uD,k,0).r);
        }
        near/=w;wide/=ww;m/=9.;vec3 sd=sqrt(max(q/9.-m*m,0.));
        vec4 wp=uInv*vec4(vUv*2.-1.,dm*2.-1.,1.);wp/=wp.w;
        // the flacon turns by itself, so its own past is looked up where it was
        if(uObjOn>.5){vec4 o=uObj*wp;vec3 e=abs(o.xyz-vec3(0.,1.32,0.));if(e.x<1.12&&e.y<1.36&&e.z<.52)wp=uObjPrev*o;}
        vec4 pc=uPrevVP*wp;vec2 uv=pc.xy/pc.w*.5+.5;
        float moved=length((uv-vUv)/uOut),go=smoothstep(.15,1.6,moved);
        vec3 h=past(uv);float W=texture2D(uH,uv).a;
        // what the new samples cannot explain has gone. at rest fine lines between the samples are kept
        vec3 a=max(lo,m-sd*1.6),b=min(hi,m+sd*1.6),hc=clamp(h,mix(lo,a,go),mix(hi,b,go));
        float gone=length(hc-h);
        h=mix(h,hc,mix(.045,1.,go));
        W*=step(0.,min(uv.x,uv.y))*step(max(uv.x,uv.y),1.)*uKeepH;
        W*=1.-smoothstep(.02,.30,gone)*mix(.25,.75,go);
        W=min(W,uMost*mix(1.,.40,go));
        // a sample counts by how closely it hits this pixel
        float known=smoothstep(.15,1.2,W)*(1.-.85*go);
        vec3 c=mix(wide,near,known);float g=max(sure,mix(.45,.030,known));
        gl_FragColor=vec4(open_((h*W+c*g)/(W+g)),W+g);
      }`, { uC: t(), uD: t(), uH: t(), uPx: v2(), uOut: v2(), uJit: v2(), uInv: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uObj: { value: new THREE.Matrix4() }, uObjPrev: { value: new THREE.Matrix4() }, uObjOn: { value: 0 }, uMost: { value: 8 }, uKeepH: { value: 0 } })
    mk('resolve', lens + /* glsl */ `
      varying vec2 vUv;uniform sampler2D uC,uD,uB;uniform vec2 uPx,uOff;uniform float uBlur,uCrisp;
      void main(){
        vec3 c=texture2D(uC,vUv).rgb;
        vec3 l=texture2D(uC,vUv-vec2(uPx.x,0.)).rgb,r=texture2D(uC,vUv+vec2(uPx.x,0.)).rgb,u=texture2D(uC,vUv+vec2(0.,uPx.y)).rgb,d=texture2D(uC,vUv-vec2(0.,uPx.y)).rgb;
        // the film's polish pass, tames single pixel sparks from total internal reflection
        vec3 hi=max(max(l,r),max(u,d)),lo=min(min(l,r),min(u,d)),soft=(l+r+u+d)*.25;
        vec3 clean=max(min(c,hi+.05),lo-.05);
        vec3 dl=abs(c-soft);
        c=mix(clean,soft,smoothstep(.05,.5,max(dl.r,max(dl.g,dl.b)))*.08);
        // contrast adaptive sharpening, strongest on fine detail and silent on hard edges
        vec3 e=c/(1.+c),a1=l/(1.+l),a2=r/(1.+r),a3=u/(1.+u),a4=d/(1.+d);
        vec3 mn=min(e,min(min(a1,a2),min(a3,a4))),mx=max(e,max(max(a1,a2),max(a3,a4)));
        vec3 am=sqrt(clamp(min(mn,1.-mx)/max(mx,1e-3),0.,1.))*-.15*uCrisp;
        e=clamp((e+(a1+a2+a3+a4)*am)/(1.+4.*am),0.,.995);c=e/(1.-e);
        if(uBlur>.5){
          vec4 b=texture2D(uB,vUv);
          float k=max(abs(cocAt(uD,vUv-uOff)),b.a);
          c=mix(c,b.rgb,smoothstep(.035,.16,k));
        }
        gl_FragColor=vec4(c,1.);
      }`, { uC: t(), uD: t(), uB: t(), uPx: v2(), uOff: v2(), uBlur: { value: 0 }, uCrisp: { value: 0.75 }, uNear: { value: 0.05 }, uFarZ: { value: 60 }, uFocus: { value: 10 }, uAperture: { value: 0 } })
    this.cut = {
      ...shared, uA: t(), uB: t(), uStudio: { value: 1 }, uMode: { value: 0 }, uHole: { value: new THREE.Vector4(0, 0, 0, 0) }, uAspect: { value: 1 },
      uVeil: { value: 0 }, uScent: { value: 0.3 }, uAirPx: { value: new THREE.Vector2(1 / 176, 1 / 104) }, uExposure: { value: 1 },
    }
    const worlds = /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uA,uB,uAir;uniform float uStudio,uAspect,uVeil,uScent,uTime,uExposure;uniform int uMode;uniform vec4 uHole;uniform vec2 uAirPx;
      float contour(float a,float k,float R){
        float q=a+.103*k+.112*sin(2.*a+1.6)*k;
        return R*(1.+.045*cos(13.*q+.21)+.011*cos(26.*q+.68)+.009*sin(49.*q-3.*k)+.023*sin(3.*q-.2));
      }
      vec3 cutAt(vec2 vUv){
        // scent is seen only by what it does to light
        vec3 a=texture2D(uAir,vUv).rgb;
        vec2 g=vec2(texture2D(uAir,vUv+vec2(uAirPx.x*1.5,0.)).b-texture2D(uAir,vUv-vec2(uAirPx.x*1.5,0.)).b,texture2D(uAir,vUv+vec2(0.,uAirPx.y*1.5)).b-texture2D(uAir,vUv-vec2(0.,uAirPx.y*1.5)).b);
        vec2 bend=(-g*.030+a.rg*.0055)*uScent;
        vec2 uv=vUv+bend*vec2(1./uAspect,1.)*1.6;
        vec3 c=vec3(0);
        if(uStudio<=0.)c=texture2D(uA,uv).rgb;
        else if(uStudio>=1.&&uHole.w<.5)c=texture2D(uB,uv).rgb;
        else if(uMode==0){
          // the flower opens and the next world is behind it
          vec2 q=(vUv-uHole.xy)*vec2(uAspect,1.);
          float r=length(q),an=atan(q.y,q.x),k=smoothstep(0.,1.2,uHole.z);
          float R=contour(an,k,uHole.z),dd=r-R;
          float ww=exp(-max(0.,dd)/(.05+.26*uHole.z));
          vec2 pull=normalize(q+1e-5)*(-.035*ww*smoothstep(0.,.1,uHole.z));
          vec3 A=texture2D(uA,vUv+pull/vec2(uAspect,1.)).rgb,B=texture2D(uB,uv).rgb;
          float ap=smoothstep(.0022+.014*k,-.0022-.014*k,dd)*step(.0005,uHole.z);
          float sh=.72*bell(dd/(.012+uHole.z*.13));
          c=mix(A*(1.-.55*bell(max(dd,0.)/(.02+.06*uHole.z))*step(.0005,uHole.z)),B*(1.-sh),ap);
          c+=vec3(.55,.26,.075)*bell((dd-.004)/(.0035+.010*k))*(.45+.55*cos(13.*(an+.103*k)-.72))*step(.002,uHole.z)*(1.-smoothstep(.9,1.6,uHole.z));
        }else if(uMode==1){
          // the lamp inside the liquid floods the lens
          vec3 A=texture2D(uA,uv).rgb,B=texture2D(uB,uv).rgb;
          float lum=dot(B,vec3(.5,.3,.2));
          float k=1.-uStudio;
          float m=smoothstep(0.,.55,k*1.6-.55*(1.-smoothstep(.02,.35,lum))-.22*length((vUv-vec2(.52,.46))*vec2(uAspect,1.)));
          c=mix(B,A,smoothstep(0.,1.,m));
        }else{
          // a petal crosses close to the lens and its trailing edge is silk
          float k=uStudio;
          vec2 q=(vUv-.5)*vec2(uAspect,1.);
          float s=q.x*.94+q.y*.36+.085*sin(q.y*4.2+1.1+k*2.)+.035*sin(q.y*9.7-k*3.);
          float edge=mix(1.35*uAspect*.5+.55,-1.35*uAspect*.5-.55,k);
          float dd=s-edge;
          vec3 A=texture2D(uA,uv+vec2(.06*k,0.)).rgb,B=texture2D(uB,uv).rgb;
          float m=smoothstep(-.035,.035,dd);
          float width=.62*sin(PI*k);
          float mem=smoothstep(-width-.05,-width*.55,dd)*(1.-smoothstep(-.03,.03,dd));
          float fold=.5+.5*sin(dd*16.+3.*sin(q.y*2.6)+k*5.);
          vec3 petal=vec3(.30,.004,.010)*(.35+.85*fold)+vec3(.52,.035,.02)*bell((dd+.02)/.06)+vec3(.11,.002,.006)*bell((dd+width)/.12);
          c=mix(A,B,m);c=mix(c,petal,mem*.93);
          c+=vec3(.75,.22,.12)*bell((dd-.006)/.012)*sin(PI*k)*.55;
        }
        float vb=length((vUv-vec2(.5,.47))*vec2(uAspect*.75,1.));
        c=mix(c,vec3(.55,.010,.012)*(.35+.9*bell(vb/.55))+vec3(.42,.06,.01)*bell(vb/.28),uVeil*.86);
        // schlieren, a trace of light on the flank of each current
        float fl=dot(g,vec2(-.6,.8));
        c*=1.+clamp(fl*1.5,-.10,.22)*uScent;
        c+=vec3(.030,.012,.005)*max(0.,fl)*uScent*1.4;
        return c*uExposure;
      }`
    mk('cut', worlds + 'void main(){gl_FragColor=vec4(cutAt(vUv),1.);}', this.cut)
    // the light that spills in the lens, read straight from the cut
    mk('spill', worlds + 'void main(){vec3 c=min(cutAt(vUv),vec3(4.));gl_FragColor=vec4(c*smoothstep(.55,1.25,max(c.r,max(c.g,c.b))),1.);}', this.cut)
    mk('down', /* glsl */ `
      varying vec2 vUv;uniform sampler2D uC;uniform vec2 uPx;uniform float uFirst;
      vec3 f(vec2 o){vec3 c=min(texture2D(uC,vUv+o*uPx).rgb,vec3(4.));if(uFirst>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.55,1.25,l);}return c;}
      void main(){if(uFirst>.5){gl_FragColor=vec4((f(vec2(1.,1.))+f(vec2(-1.,1.))+f(vec2(1.,-1.))+f(vec2(-1.,-1.)))*.25,1.);return;}gl_FragColor=vec4(f(vec2(0))*.25+(f(vec2(1.5,1.5))+f(vec2(-1.5,1.5))+f(vec2(1.5,-1.5))+f(vec2(-1.5,-1.5)))*.125+(f(vec2(2.5,0.))+f(vec2(-2.5,0.))+f(vec2(0.,2.5))+f(vec2(0.,-2.5)))*.0625,1.);}`, { uC: t(), uPx: v2(), uFirst: { value: 0 } })
    mk('up', /* glsl */ `
      varying vec2 vUv;uniform sampler2D uC;uniform vec2 uPx;uniform float uGain;
      void main(){vec3 s=vec3(0);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)s+=texture2D(uC,vUv+vec2(x,y)*uPx).rgb*(x==0?2.:1.)*(y==0?2.:1.);gl_FragColor=vec4(s/16.*uGain,1.);}`, { uC: t(), uPx: v2(), uGain: { value: 1 } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })
    this.print = { uC: t(), uG: t(), uTime: shared.uTime, uAspect: this.cut.uAspect, uGrain: { value: 1 }, uPaper: { value: 0 } }
    const grade = /* glsl */ `
      uniform sampler2D uG;uniform float uGrain,uPaper;
      vec4 graded(vec3 c){
        c+=texture2D(uG,vUv).rgb*vec3(.34,.25,.19);
        vec2 q=(vUv-.5)*vec2(min(uAspect,1.9)*.62,1.);
        c*=1.-(.42-.30*uPaper)*smoothstep(.28,1.02,length(q));
        // soft shoulder, colours below it stay exact
        vec3 x=max(c-.72,0.);c=min(c,vec3(.72))+.28*(1.-exp(-x/.28));
        vec3 s=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
        float n=hash21(gl_FragCoord.xy+fract(uTime)*317.)+hash21(gl_FragCoord.xy+fract(uTime*1.37)*911.+4.)-1.;
        s+=n*(.0075+.012*(1.-s.r))*uGrain;
        return vec4(s,1.);
      }`
    mk('print', 'varying vec2 vUv;uniform sampler2D uC;uniform float uTime,uAspect;' + grade + 'void main(){gl_FragColor=graded(texture2D(uC,vUv).rgb);}', this.print)
    // cut and print in one step, straight to the screen
    mk('show', worlds + grade + 'void main(){gl_FragColor=graded(cutAt(vUv));}', { ...this.cut, ...this.print })
  }

  resize(w: number, h: number, W = w, H = h) {
    const type = THREE.HalfFloatType, flat = { type, depthBuffer: false }
    if (w !== this.w || h !== this.h) {
      this.w = w; this.h = h
      this.world.forEach((r) => { r.depthTexture?.dispose(); r.dispose() }); this.back?.dispose()
      this.world = [0, 1].map(() => new RT(w, h, { type, samples: this.samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }))
      this.back = new RT(Math.max(2, Math.round(w / 1.4)), Math.max(2, Math.round(h / 1.4)), { type, depthBuffer: true })
    }
    this.shared.uFine.value = Math.min(0, Math.log2(w / W))
    if (W === this.W && H === this.H) return // the picture itself survives a change of pace
    this.W = W; this.H = H; this.age = [0, 0]
    ;[...this.plate, ...this.half, ...this.mips, ...this.past.flat()].forEach((r) => r.dispose()); this.hdr?.dispose()
    const s = (k: number) => [Math.max(2, Math.round(W / k)), Math.max(2, Math.round(H / k))] as const
    this.plate = [0, 1].map(() => new RT(W, H, flat))
    this.hdr = new RT(W, H, flat)
    this.past = [0, 1].map(() => [new RT(W, H, flat), new RT(W, H, flat)])
    this.half = [0, 1].map((i) => new RT(...s(2), i ? flat : { ...flat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }))
    this.mips = [2, 4, 8, 16, 32].map((k) => new RT(...s(k), flat))
  }

  /** Prepares every pass, so the first frame does not have to wait for them. */
  compile(r: THREE.WebGLRenderer) {
    const all = new THREE.Scene()
    for (const m of Object.values(this.m)) { const q = new THREE.Mesh(this.quad.geometry, m); q.frustumCulled = false; all.add(q) }
    return r.compileAsync(all, this.cam)
  }
  private draw(r: THREE.WebGLRenderer, name: string, to: THREE.WebGLRenderTarget | null) { this.quad.material = this.m[name]; r.setRenderTarget(to); r.render(this.scene, this.cam) }

  /** titles that belong to the picture, so light spills from them too */
  overlay: ((r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget) => void) | null = null
  /** lets go of the plates of a world that is not on screen */
  keep(which: [boolean, boolean]) {
    which.forEach((on, i) => {
      const [w, h, W, H] = on ? [this.w, this.h, this.W, this.H] : [4, 4, 4, 4]
      if (this.plate[i].width === W) return
      this.world[i].setSize(w, h); this.plate[i].setSize(W, H); this.past[i].forEach((r) => r.setSize(W, H)); this.age[i] = 0
    })
  }
  forget(i: number) { this.age[i] = 0 }
  /** sub pixel offset for this frame, in pixels */
  jitter(i: number, out: THREE.Vector2) {
    const h = (n: number, b: number) => { let f = 1, r = 0; while (n > 0) { f /= b; r += f * (n % b); n = Math.floor(n / b) } return r }
    const n = (this.age[i] % 32) + 1
    this.jit.set(h(n, 2) - 0.5, h(n, 3) - 0.5)
    return out.copy(this.jit)
  }

  develop(r: THREE.WebGLRenderer, i: number, focus: number, aperture: number, near: number, far: number, vp: THREE.Matrix4, inv: THREE.Matrix4, body?: THREE.Matrix4) {
    const raw = this.world[i], T = this.m.gatherTime.uniforms, past = this.past[i]
    T.uC.value = raw.texture; T.uD.value = raw.depthTexture; T.uH.value = past[0].texture; T.uPx.value.set(1 / this.w, 1 / this.h); T.uOut.value.set(1 / this.W, 1 / this.H); T.uJit.value.copy(this.jit)
    T.uInv.value.copy(inv); T.uPrevVP.value.copy(this.age[i] ? this.prevVP[i] : vp); T.uKeepH.value = this.age[i] ? 1 : 0
    const rate = this.W / this.w; T.uMost.value = 30 * Math.min(0.7, 1.45 / (rate * rate))
    T.uObjOn.value = body && this.age[i] ? 1 : 0
    if (body) { T.uObj.value.copy(body).invert(); T.uObjPrev.value.copy(this.body); this.body.copy(body) }
    this.draw(r, 'gatherTime', past[1]); past.reverse()
    this.prevVP[i].copy(vp); this.age[i]++
    const src = { texture: past[0].texture, depthTexture: raw.depthTexture }, soft = this.m.soft.uniforms, g = this.m.gather.uniforms, s = this.m.resolve.uniforms
    const on = aperture > 0.2
    if (on) {
      soft.uC.value = src.texture; soft.uD.value = src.depthTexture; soft.uPx.value.set(1 / this.W, 1 / this.H)
      soft.uFocus.value = s.uFocus.value = focus; soft.uAperture.value = s.uAperture.value = aperture
      soft.uNear.value = s.uNear.value = near; soft.uFarZ.value = s.uFarZ.value = far
      soft.uOff.value.set(this.jit.x / this.w, this.jit.y / this.h); s.uOff.value.copy(soft.uOff.value)
      this.draw(r, 'soft', this.half[0])
      g.uC.value = this.half[0].texture; g.uPx.value.set(1 / this.half[0].width, 1 / this.half[0].height); g.uRadius.value = this.H * 0.021 * 0.5 * 2
      this.draw(r, 'gather', this.half[1])
      s.uB.value = this.half[1].texture
    }
    s.uBlur.value = on ? 1 : 0; s.uC.value = src.texture; s.uD.value = src.depthTexture; s.uPx.value.set(1 / this.W, 1 / this.H)
    this.draw(r, 'resolve', this.plate[i])
  }

  finish(r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget | null) {
    this.cut.uA.value = this.plate[0].texture; this.cut.uB.value = this.plate[1].texture
    this.cut.uAspect.value = this.W / this.H
    const whole = !!this.overlay // titles need the finished picture in between
    if (whole) { this.draw(r, 'cut', this.hdr); this.overlay!(r, this.hdr) } else this.draw(r, 'spill', this.mips[0])
    const d = this.m.down.uniforms, u = this.m.up.uniforms
    let src: THREE.WebGLRenderTarget = whole ? this.hdr : this.mips[0]
    this.mips.forEach((m, i) => { if (!whole && !i) return; d.uC.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; this.draw(r, 'down', m); src = m })
    const auto = r.autoClear; r.autoClear = false
    for (let i = this.mips.length - 1; i > 0; i--) { const a = this.mips[i], b = this.mips[i - 1]; u.uC.value = a.texture; u.uPx.value.set(1 / a.width, 1 / a.height); u.uGain.value = 0.85; this.draw(r, 'up', b) }
    r.autoClear = auto
    this.print.uC.value = this.hdr.texture; this.print.uG.value = this.mips[0].texture
    this.draw(r, whole ? 'print' : 'show', to)
    r.setRenderTarget(null)
  }
}
