import { common } from './common'

/** The campaign's hanging satin, kept as a real sheet so the camera and the visitor can move it. */
const satin = /* glsl */ `
uniform float uTime;
uniform float uFlow;
uniform float uRise;
uniform vec2 uGust;
uniform sampler2D uAir;
uniform mat4 uViewProj;
uniform float uAirOn;
float satinY(float x,float z,float u,float top){
  float b=(z-top)*.414+1.;
  float phase=5.72*b+.57*x+.73*sin(.98*x-3.61*u)-4.24*u+.295*sin(2.81*x+1.89*b+4.*u);
  return 1.5+.29*cos(1.44*phase)+.148*cos(2.98*phase+x*.71)+.062*sin(5.44*phase+x*.4-u*2.35)+.162*sin(2.46*b+x*1.316)+.009*sin(11.72*phase-x*2.1);
}
float lip(float x,float u,float p){
  return 1.54+1.26*tanh(.91*(x-.39))+.18*sin(.98*x-3.29*u)+.29*sin(.79*x+3.5*u)+.218*sin(1.35*x+3.7*u+.6)+.072*cos(3.56*x+.52*u)-3.77*(1.-p);
}
vec3 airAt(vec3 filmP){
  vec4 c=uViewProj*vec4(stage(filmP),1.);
  return textureLod(uAir,clamp(c.xy/c.w*.5+.5,0.,1.),0.).rgb*uAirOn;
}
`

export const hangVertex = /* glsl */ `
${common}
${satin}
varying vec3 vF;varying vec2 vG;varying vec2 vAir;varying float vTop;
void main(){
  const float e=.006;
  float x=position.x,u=uFlow,top=lip(x,u,uRise);
  float z=max(top,0.)*uv.y;
  float y=satinY(x,z,u,top);
  vG=vec2(satinY(x+e,z,u,lip(x+e,u,uRise))-y,satinY(x,z+e,u,top)-y)/e;
  vec3 f=vec3(x,y,z);
  vec3 a=airAt(f);
  f.y+=dot(a.xy,vec2(.10,.14))*uv.y;f.z+=a.y*.05*uv.y*step(.02,top);
  vF=vec3(x,f.y,z);vTop=top;vAir=a.xy;
  gl_Position=projectionMatrix*viewMatrix*vec4(stage(f+vec3(0.,uGust.y,0.)),1.);
}
`
export const hangFragment = /* glsl */ `
${common}
varying vec3 vF;varying vec2 vG;varying vec2 vAir;varying float vTop;
uniform vec2 uKey;
uniform vec4 uStrike;
void main(){
  vec3 p=vF;
  float edge=vTop-p.z;
  if(vTop<.03)discard;
  vec3 n=normalize(vec3(vG.x+vAir.x*.75,-1.,vG.y+vAir.y*.75));
  vec3 d=normalize(p-film(cameraPosition));
  vec3 l=normalize(vec3(2.75+1.1*uKey.x,-2.,4.+.6*uKey.y)-p),l2=normalize(vec3(-2.35+1.1*uKey.x,.1,3.37)-p);
  float diff=sat(dot(n,l));
  vec3 hv=normalize(l-d),hw=normalize(l2-d);
  // warp runs up the drape, so the highlight stretches across it
  vec3 T=normalize(vec3(0.,vG.y,1.));
  float aniso=pow(sqrt(max(0.,1.-sq(dot(T,hv)))),90.)*sat(dot(n,hv));
  float spec=pow(sat(dot(n,hv)),38.)*.72+aniso*.18;
  float water=pow(sat(dot(n,hw)),19.);
  float sheen=sq(1.-sat(-dot(n,d)));
  float scatter=(.2+.8*sat(p.z*1.47))*(.30+.7*smoothstep(-3.,2.,p.x));
  vec3 c=vec3(.104,.002,.008)+scatter*(vec3(.528,.036,.061)*sq(diff)+vec3(.256,.018,.013)*sheen+vec3(.27,.17,.126)*spec+vec3(.291,.089,.068)*water);
  c+=vec3(.18,.068,.028)*bell(edge/.014)*diff;
  float lit=.12+.88*max(uStrike.x,uStrike.y);
  float alpha=smoothstep(0.,.006,edge)*smoothstep(.0,.13,p.z);
  gl_FragColor=vec4(toLinear(c*lit),alpha);
}
`

/** Silk as a landscape: five lengths standing one behind the other, each lit through its own crest. */
export const landVertex = /* glsl */ `
${common}
attribute float aSheet;
uniform float uTime;uniform sampler2D uAir;uniform mat4 uViewProj;uniform float uLand;
varying vec2 vS;varying vec2 vG;varying vec3 vF;varying float vK;varying vec2 vAir;
float crest(float x,float k){
  float u=uTime*.05;
  float a=k<.5?.20+.25*sin(.52*x+.4+u)+.10*sin(1.22*x+1.-u*1.6):
    k<1.5?1.18+.42*sin(.60*x+2.35-u)+.13*sin(1.38*x+.3+u*1.4):
    k<2.5?1.02+.86*sin(.50*x+.35+u*.8)+.12*sin(1.1*x-u):
    k<3.5?1.10+1.35*sin(.40*x+3.7-u*.7)+.16*sin(.93*x+u):
    1.75+2.1*sin(.30*x+1.2+u*.5);
  a+=.012*sin(4.7*x+k)+.006*sin(11.*x+k*2.);
  // the last length lies down before the flacon
  float rest=1.-smoothstep(1.7,4.6,x-k*.35);
  return a-(1.-uLand)*(3.4+k*.7)-rest*(2.4+k*.9);
}
float fold(float g,float s,float k){
  float a=smoothstep(.0,1.1,s);
  return a*(.105*sin(g*2.6+k*2.+.7*sin(g*.9))+.052*sin(g*6.1+1.3*sin(g*1.7+k))+.020*sin(g*13.7+k+1.5*sin(g*2.9)));
}
float depthOf(float x,float s,float k){
  float g=x*1.02+s*(.86+.10*sin(k*2.));
  // the crest rolls away from the eye
  return fold(g,s,k)+.085*exp(-s/.045)+.34*s*s*.12;
}
void main(){
  float x=position.x,k=aSheet,s=pow(uv.y,1.7)*3.3;
  const float e=.008;
  float y=depthOf(x,s,k);
  vG=vec2(depthOf(x+e,s,k)-y,depthOf(x,s+e,k)-y)/e;
  float base=k<.5?-2.05:k<1.5?-.35:k<2.5?1.7:k<3.5?4.4:8.2;
  vec3 f=vec3(x,base+y,crest(x,k)-s);
  vec4 c=uViewProj*vec4(stage(f),1.);
  vAir=c.w>0.?textureLod(uAir,clamp(c.xy/c.w*.5+.5,0.,1.),0.).rg*exp(-k*.55):vec2(0);
  f.y+=dot(vAir,vec2(.10,.16));f.z+=vAir.y*.10*exp(-s*.8);
  vS=vec2(x,s);vF=f;vK=k;
  gl_Position=projectionMatrix*viewMatrix*vec4(stage(f),1.);
}
`
export const landFragment = /* glsl */ `
${common}
varying vec2 vS;varying vec2 vG;varying vec3 vF;varying float vK;varying vec2 vAir;
uniform sampler2D uInk;
uniform sampler2D uStroke;
uniform float uFine;
uniform float uStitch;   // embroidery progress
uniform vec4 uPatch;     // centre x, drop, scale, angle
uniform vec2 uKey;
uniform float uTime;
void main(){
  float s=vS.y,x=vS.x;
  vec3 eye=film(cameraPosition),d=normalize(vF-eye);
  // the finest pleats live below the size of the mesh
  float g=x*1.02+s*(.86+.10*sin(vK*2.)),far=smoothstep(.02,.45,fwidth(g)*31.);
  float fine=(.0052*31.*cos(g*31.+2.*sin(g*5.))+.0016*83.*cos(g*83.+3.*sin(g*11.)))*smoothstep(.02,.4,s)*(1.-far);
  vec3 n=normalize(vec3(vG.x+vAir.x*.5+fine*1.02,-1.,-vG.y+vAir.y*.5-fine*.86));
  // one lamp stands behind the lengths, the visitor moves it
  float at=vF.x-eye.x-2.4*uKey.x+(vK-1.2)*.75-.6+.7*sin(vK*2.4);
  float pool=.10+.90*bell(at/(1.35+.35*vK));
  float slope=sat(.5-.72*n.x+.10*n.z);
  float through=exp(-s/(.62+.12*vK))*pool;
  vec3 c=vec3(.085,.0,.014);
  c+=vec3(.86,.0,.085)*through*(.26+1.10*slope*slope);
  c+=vec3(.30,.004,.030)*sq(slope)*(.35+.65*pool)*exp(-s*.42);
  vec3 l=normalize(vec3(-.55+.6*uKey.x,-.62,.56+.3*uKey.y)),hv=normalize(l-d);
  vec3 T=normalize(vec3(.65,0.,-.76));
  float gl=pow(sqrt(max(0.,1.-sq(dot(normalize(T-n*dot(n,T)),hv)))),60.)*sat(dot(n,hv));
  c+=vec3(.34,.085,.070)*gl*.42*exp(-s*.35);
  c*=mix(1.,.55+.45*smoothstep(.0,.5,slope),smoothstep(.2,1.2,s));
  // the crest carries a thin line of light, wider and softer far away
  float w=.0055+.0045*vK*vK;
  c+=vec3(.80,.40,.27)*exp(-s/w)*(.30+.70*pool);
  c+=vec3(.42,.085,.045)*exp(-s/(.030+.034*vK))*(.10+.90*pool);
  float cover=1.;
  if(uStitch>.001&&vK>.5&&vK<1.5){
    // the engraving returns as gold thread
    vec2 q=vec2(x-uPatch.x,-(s-uPatch.y));float a=uPatch.w;
    q=mat2(cos(a),-sin(a),sin(a),cos(a))*q/uPatch.z;
    if(max(abs(q.x),abs(q.y))<.99){
      vec2 uv=q*.5+.5;
      vec2 fw=fwidth(uv);
      float lod=max(0.,log2(max(1.,max(fw.x,fw.y)*2048.))+uFine);
      float ink=textureLod(uInk,uv,lod).r;
      vec2 px=vec2(.0011,0.);
      vec2 rise=vec2(textureLod(uInk,uv+px.xy,lod).r-textureLod(uInk,uv-px.xy,lod).r,textureLod(uInk,uv+px.yx,lod).r-textureLod(uInk,uv-px.yx,lod).r);
      float born=texture2D(uStroke,uv).r,now=uStitch*1.08-.03;
      float sewn=smoothstep(born-.02,born+.02,now);
      float st=smoothstep(.10,.55,ink)*sewn;
      vec3 m=normalize(n+vec3(-rise.x,0.,-rise.y)*1.5);
      // each stitch is a short twist of metal that catches the lamp by itself
      float tw=(q.x*.8+q.y*.6)*420.;
      float ply=mix(.72,.5+.5*sin(tw),1.-smoothstep(.6,2.4,fwidth(tw)));
      float cell=hash21(floor(uv*260.));
      float glint=pow(sat(dot(m,normalize(l-d+.35*(vec3(cell,hash11(cell*91.),.5)-.5)))),26.);
      vec3 gold=vec3(.40,.205,.075)*(.45+.75*sat(dot(m,l)))+vec3(.98,.74,.44)*(glint*(1.05-.55*smoothstep(.30,.04,length(q)))+.18*ply*pool);
      gold+=vec3(1.,.80,.52)*step(.965,cell)*(.5+.5*sin(uTime*1.3+cell*900.))*.35;
      c*=1.-.35*smoothstep(.02,.4,textureLod(uInk,uv+vec2(-.0022,.0028),lod+1.).r)*sewn;
      c=mix(c,gold,st);
      c+=vec3(1.,.70,.34)*bell((now-born)/.012)*smoothstep(.1,.5,ink)*.55;
    }
  }
  gl_FragColor=vec4(toLinear(c),1.);
}
`

export const backdropVertex = /* glsl */ `
varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}
`
export const backdropFragment = /* glsl */ `
${common}
varying vec2 vUv;
uniform mat4 uInvViewProj;
uniform mat4 uViewProj;
uniform vec3 uCam;
uniform float uTime;
uniform vec4 uStrike;
uniform vec2 uKey;
uniform float uT;
uniform float uFar;      // zero in front of the flacon, one over the landscape
uniform sampler2D uPrev;
uniform float uMirror;
uniform sampler2D uPaint;
uniform float uPaintOn;
vec2 toScreen(vec3 f){vec4 c=uViewProj*vec4(stage(f),1.);return c.xy/c.w*.5+.5;}
float web(vec2 p){
  // folded light, the envelope of rays leaving a curved wall
  float t=uTime*.16;vec2 q=p;float s=0.;
  for(int i=0;i<3;i++){float k=float(i)+1.;q+=vec2(sin(q.y*1.7*k+t+k*1.3),cos(q.x*1.9*k-t*1.2+k))*.42/k;s+=pow(1.-abs(sin(q.x*2.1+q.y*.7+k)),9.)/k;}
  return s;
}
void main(){
  vec4 a=uInvViewProj*vec4(vUv*2.-1.,1.,1.);
  vec3 o=film(uCam),d=normalize(film(a.xyz/a.w)-o);
  float t=(3.92-o.y)/d.y;
  vec3 p=o+d*(d.y>.0?t:40.);
  float bx=mix(-2.19,o.x-1.6,uFar);
  float bounce=bell((p.x-bx)/3.32)*bell((p.z-1.48)/2.35);
  float lit=.10+.90*uStrike.x;
  vec3 c=vec3(.080,.001,.009)*(.4+.6*lit)+vec3(.30,.015,.026)*bounce*lit*(1.-.12*uT);
  float dep=.99999;
  if(d.z<0.&&uFar<.999){
    vec3 h=o-d*(o.z/d.z);
    float shadow=1.-.83*bell(h.x/1.24)*bell(h.y/.47);
    vec3 lac=vec3(.112,.009,.018)*shadow*(.35+.65*lit);
    float sweep=(h.x-1.17+2.34*uT-.5*uKey.x);
    lac+=vec3(.30,.119,.04)*bell(sweep/.615)*bell((h.y+.45)/.205)*uStrike.y;
    // ruby light through the liquid onto the surface
    float along=-h.y-.42;
    if(along>-.1&&along<3.2){
      float w=.95+.30*along;
      float cx=h.x+.16*along-.25-.12*uKey.x*along;
      float pool=smoothstep(w,w*.45,abs(cx))*exp(-along*1.35)*smoothstep(-.06,.10,along);
      float f=web(vec2(cx*1.5,along*1.1+.4));
      lac+=(vec3(.36,.018,.022)*pool*(.35+.65*f)+vec3(.62,.30,.10)*pool*f*f*.34*bell((cx-.55)/.5))*uStrike.w;
    }
    lac=mix(lac,c,smoothstep(.4,2.07,h.y));
    vec3 L=toLinear(lac);
    // lacquer keeps a soft image of whatever stands on it
    if(uMirror>.001&&h.y<-.40){
      float s=(-.462-h.y)/d.y;float zz=-d.z*s;
      if(d.y>0.&&zz<2.7){
        vec3 q=h+vec3(d.x,d.y,-d.z)*s;
        vec3 m=vec3(0);float blur=.0016+.010*zz;
        for(int i=0;i<7;i++){
          float g=2.399963*float(i)+hash21(gl_FragCoord.xy)*2.;
          vec2 uv=toScreen(q)+vec2(cos(g),sin(g))*sqrt((float(i)+.5)/7.)*blur*vec2(.62,1.4);
          m+=min(textureLod(uPrev,uv,0.).rgb,vec3(1.4));
        }
        float body=smoothstep(1.1,1.02,abs(q.x))*smoothstep(-.02,.02,zz);
        float F=.05+.95*pow(1.-sat(-d.z),5.);
        L+=m/7.*body*(.10+.75*F)*exp(-zz*.85)*uMirror;
      }
    }
    c=mix(L,toLinear(c),uFar);
    vec4 cp=uViewProj*vec4(stage(h),1.);
    if(h.y<2.2)dep=min(dep,cp.z/cp.w*.5+.5);
  }else c=toLinear(c);
  gl_FragColor=vec4(c,1.);
  gl_FragDepth=mix(dep,.99999,step(.5,uFar));
}
`

export const wordVertex = /* glsl */ `
varying vec3 vW;varying vec2 vL;
void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vL=uv;gl_Position=projectionMatrix*viewMatrix*w;}
`
export const wordFragment = /* glsl */ `
${common}
varying vec3 vW;varying vec2 vL;
uniform sampler2D uWord;uniform float uFine;uniform vec2 uKey;uniform float uShow;uniform vec4 uStrike;uniform float uTime;
void main(){
  // the letters are found by the same light that finds the glass
  float sweep=mix(-7.,7.5,uShow);
  float on=smoothstep(.9,-.9,vW.x-sweep-.35*vW.y)*pow(texture2D(uWord,vL,uFine).r,.72);
  float edge=bell((vW.x-sweep-.35*vW.y)/.8);
  vec3 ivory=vec3(.953,.925,.867);
  float g=.80+.16*bell((vW.x-3.*uKey.x-.4*vW.y)/1.5);
  vec3 c=ivory*g*on+vec3(.835,.675,.455)*edge*.4*on;
  if(on<.02)discard;
  gl_FragColor=vec4(toLinear(c),on);
}
`
