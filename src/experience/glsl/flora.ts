import { common } from './common'

const paper = /* glsl */ `
uniform sampler2D uInk;
uniform sampler2D uStroke;
uniform sampler2D uField;
uniform sampler2D uPigment;
uniform float uDraw;
uniform float uTime;
uniform vec2 uKey;
uniform float uLive;
uniform float uFine;      // finer reading when the picture is gathered from fewer rays
float inkAt(vec2 q){
  vec2 uv=q*.5+.5;
  if(max(abs(q.x),abs(q.y))>.995)return 0.;
  float i=texture2D(uInk,uv,uFine).r;
  float born=texture2D(uStroke,uv).r;
  return i*smoothstep(born-.05,born+.012,uDraw*1.12-.02);
}
uniform sampler2D uPaper;
uniform float uNight;     // gold light on black instead of ink on paper
uniform vec3 uGilt;       // gold left in the veins, position and strength of a pulse of light
vec3 gilded(vec2 q,float ink,vec2 g){
  float born=texture2D(uStroke,q*.5+.5).r,age=max(0.,uDraw*1.12-.02-born);
  float hot=exp(-age*26.),warm=exp(-age*7.);
  vec2 l=normalize(vec2(cos(uTime*.5),sin(uTime*.5)+.4));
  float turn=sat(dot(g,l)*1.6+.35),drift=noise(q*3.1+vec2(uTime*.22,-uTime*.13));
  // where the engraving is solid the metal is only brushed, so the heart keeps its depth
  float solid=smoothstep(.42,.82,textureLod(uInk,q*.5+.5,4.).r),an=atan(q.y,q.x),r=length(q);
  float brushed=noise(vec2(an*34.,r*26.))*.7+noise(vec2(an*90.,r*70.))*.5;
  float body=mix(1.,.10+.75*brushed*brushed,solid);
  // a lamp passes slowly over the whole drawing
  float lamp=bell((dot(q,normalize(vec2(.8,.6)))-1.9*sin(uTime*.55))/.62);
  vec3 metal=mix(vec3(.55,.31,.12),vec3(1.05,.80,.48),sat(turn*.55+drift*.55+lamp*.55-.10));
  return ink*body*(metal*(.78+.50*drift+.70*lamp+.5*warm)+vec3(1.5,.90,.38)*warm*.5+vec3(2.0,1.5,.95)*hot);
}
vec3 sheet(vec2 p){
  if(uNight>.999){float r=dot(p,p);return vec3(.034,.006,.010)+vec3(.20,.018,.022)*exp(-r*1.3)*smoothstep(0.,1.,uDraw);}
  vec3 col=texture2D(uPaper,p/2.5,uFine).rgb;
  // a window somewhere to the left
  float w=dot(p,normalize(vec2(.9,-.42)));
  col*=.90+.13*smoothstep(-2.1,.8,w)-.05*smoothstep(1.,2.6,w);
  col*=1.-.10*bell((p.x*.8+p.y*.45+1.35-.35*uKey.x)/.42)+.02*uKey.y;
  return col;
}
`

export const paperVertex = /* glsl */ `
varying vec3 vP;
void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`
export const paperFragment = /* glsl */ `
${common}
${paper}
varying vec3 vP;
uniform float uSheet;
void main(){
  vec2 p=vP.xy;
  vec3 col=sheet(p);
  float e=.0016;
  float ink=inkAt(p);
  float gx=inkAt(p+vec2(e,0.))-inkAt(p-vec2(e,0.)),gy=inkAt(p+vec2(0.,e))-inkAt(p-vec2(0.,e));
  float left=1.-smoothstep(.0,.55,uLive)*.93;
  col*=1.+(gx*.8-gy*.6)*.075*(1.-.4*uLive);
  col=mix(col,vec3(.10,.055,.045),ink*.93*left);
  // the flower leaves its shadow when it rises
  vec2 off=vec2(.22,-.26)*uLive;
  float sh=textureLod(uField,(p-off)*.5+.5,mix(1.5,5.5,uLive)).b*step(max(abs(p.x-off.x),abs(p.y-off.y)),.995);
  col*=1.-.42*sh*smoothstep(0.,.35,uLive);
  if(uNight>.5)col=sheet(p)*(1.-.55*sh*uLive)+gilded(p,ink,vec2(gx,gy))*left;
  col=mix(vec3(.10,.002,.010),col,uSheet);
  gl_FragColor=vec4(toLinear(col),1.);
}
`

export const petalVertex = /* glsl */ `
${common}
attribute vec3 aLive;attribute vec3 aNormal;attribute float aId;
uniform float uLive;uniform float uTime;uniform vec2 uBreeze;uniform float uMacro;
varying vec3 vW;varying vec3 vN;varying vec2 vST;varying vec2 vFlat;varying float vId;varying float vM;
invariant gl_Position;
void main(){
  float t=uv.y,s=uv.x;
  float m=smoothstep(0.,1.,sat(uLive*1.55-.32*(1.-t)-.055*aId));
  vec3 p=mix(position,aLive,m);
  // breeze travels up the petal and is felt most at the rim
  float ph=uTime*.9+aId*1.7+t*2.6;
  float k=m*t*t;
  vec3 b=vec3(uBreeze*.10,0.)+vec3(.010*sin(ph+s*3.),.010*cos(ph*.83+s*2.),.020*sin(ph*.71+s*4.2));
  p+=b*k+aNormal*k*(.006*sin(ph*1.7+s*21.)+.07*dot(uBreeze,normalize(position.xy))*sin(3.+s*6.));
  vN=normalize(mix(vec3(0,0,1),aNormal,m)+vec3(uBreeze*.25,0.)*k);
  vW=p;vST=uv;vFlat=position.xy;vId=aId;vM=m;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`
export const depthOnly = 'void main(){gl_FragColor=vec4(1.);}'
export const petalFragment = /* glsl */ `
${common}
${paper}
varying vec3 vW;varying vec3 vN;varying vec2 vST;varying vec2 vFlat;varying float vId;varying float vM;
uniform float uMacro;     // living membrane rather than engraving
uniform vec2 uBreeze;
uniform float uThreadGlow;
uniform sampler2D uRelief;
vec4 reliefAt(vec2 st,float id){return texture2D(uRelief,(vec2(mod(id,2.),floor(id*.5))+clamp(st,.004,.996))*.5,uFine);}
void main(){
  vec3 d=normalize(vW-cameraPosition),n=normalize(vN);
  if(dot(n,d)>0.)n=-n;
  // relief from neighbouring parameters keeps the bump steady under magnification
  vec2 dx=dFdx(vST),dy=dFdy(vST);
  vec4 R=reliefAt(vST,vId);
  float h=R.x;
  float lod=1.-smoothstep(.004,.03,length(dx)+length(dy));
  float hx=dot(R.yz,dx)*100.,hy=dot(R.yz,dy)*100.;
  vec3 px=dFdx(vW),py=dFdy(vW);
  vec3 r1=cross(py,n),r2=cross(n,px);float det=dot(px,r1);
  vec3 grad=sign(det)*(hx*r1+hy*r2);
  vec3 nn=normalize(abs(det)*n-grad*.0080*vM*(.35+.65*lod));
  float t=vST.y,r=length(vFlat);
  vec3 l=normalize(vec3(-.55+.5*uKey.x,.75+.3*uKey.y,.62));
  vec3 lb=normalize(vec3(.5-.35*uKey.x,.35,-.85));
  float dif=sat(dot(nn,l)*.75+.25);
  float thin=.45+.55*smoothstep(.15,.95,t);
  float through=sat(-dot(nn,-lb)*.75+.25);
  vec3 drawn=vec3(0);
  if(uMacro<.999){
  // engraved state, crimson soaked into paper under the ink
  vec3 base=sheet(vFlat);
  float ink=inkAt(vFlat);
  float dye=smoothstep(.12,.78,texture2D(uPigment,vFlat*.5+.5).r);
  float lum=.54+.46*sat(dot(nn,l));
  vec3 dyeC=mix(vec3(.30,.010,.030),vec3(.80,.045,.075),smoothstep(.06,.52,r));
  dyeC*=.80+.30*noise(vFlat*vec2(9.,9.)+3.)+.10*lum;
  drawn=mix(base,dyeC*mix(1.,.93,ink),dye);
  drawn=mix(drawn,vec3(.085,.030,.032),ink*.93);
  if(uNight>.5){
    float e=.0016;vec2 g=vec2(inkAt(vFlat+vec2(e,0.))-inkAt(vFlat-vec2(e,0.)),inkAt(vFlat+vec2(0.,e))-inkAt(vFlat-vec2(0.,e)));
    float wet=texture2D(uPigment,vFlat*.5+.5).r;
    drawn=mix(base,dyeC*vec3(.70,.8,.8)*(.62+.55*noise(vFlat*vec2(23.,23.)+uTime*.15)),dye)+vec3(1.1,.20,.08)*bell((wet-.34)/.15)*.45+gilded(vFlat,ink,g);
  }
  drawn*=mix(1.,.62+.52*dif,vM);
  }
  // living state
  float blot=smoothstep(.36,.12,t+.10*(R.w-.5)+.05*sin(vST.x*22.+vId));
  vec3 alb=mix(vec3(.60,.010,.028),vec3(.80,.045,.055),smoothstep(.2,1.,t));
  alb=mix(alb,vec3(.055,.004,.022),blot);
  float vein=sat(h);
  vec3 trans=pow(alb,vec3(1.15))*vec3(1.35,.75,.62)*thin*through*(.55+.75*vein);
  vec3 hv=normalize(l-d);
  float sheen=pow(sat(dot(nn,hv)),14.);
  float gr=pow(1.-sat(-dot(nn,d)),3.);
  vec3 live=alb*(.17+.64*dif*(.62+.5*vein))+trans*1.05+vec3(.45,.12,.12)*sheen*.20*(1.-blot*.4)+vec3(.80,.12,.09)*gr*.28*(1.-blot);
  live+=vec3(.40,.10,.08)*bell((1.-t)/.018)*.6;
  live*=(.46+.54*smoothstep(.02,.46,r))*1.16;
  if(uGilt.x+uGilt.z>0.){
    float line=inkAt(vFlat),b=texture2D(uStroke,vFlat*.5+.5).r,run=bell((b-uGilt.y)/.045);
    live*=mix(1.,.58,uNight);
    live=mix(live,mix(vec3(.34,.17,.06),vec3(.98,.60,.24),sat(dif*1.4-.35+sheen)),line*uGilt.x*.85*smoothstep(.12,.50,r));
    live+=line*vec3(1.7,1.05,.46)*run*uGilt.z+vec3(.30,.05,.02)*run*uGilt.z*.4;
  }
  vec3 c=mix(drawn,live,uMacro);
  gl_FragColor=vec4(toLinear(c),1.);
}
`

export const stamenVertex = /* glsl */ `
${common}
attribute vec4 aSeed;attribute float aPart;
uniform float uGrow;uniform float uOpen;uniform float uTime;uniform vec2 uBreeze;
varying vec3 vN;varying vec3 vW;varying float vPart;varying float vS;varying float vH;varying float vSeam;
void main(){
  vSeam=0.;
  float az=aSeed.x*6.2831853,ring=aSeed.y,len=mix(.15,.36,aSeed.z)*uGrow;
  float spin=uOpen*uOpen*(1.5+.5*ring);
  az+=spin+.04*sin(uTime*.7+aSeed.w*30.);
  float r0=mix(.055,.105,ring);
  float lean=mix(.25,.95,ring)+.18*sin(aSeed.w*50.)+uOpen*.35;
  float h=position.y;                    // along the filament
  float bend=lean*(.55+.6*h);
  vec3 c=vec3(r0+sin(bend)*len*h,0.,cos(bend)*len*h);
  vec3 q=position;
  float thick=aPart<.5?mix(.0026,.0013,h):.0051*(.70+.55*aSeed.w);
  vec3 up=normalize(vec3(sin(bend),0.,cos(bend))),side=vec3(0,1,0),out1=cross(side,up);
  vec3 local;vec3 nn;
  if(aPart<.5){local=c+(side*q.x+out1*q.z)*thick;nn=side*normal.x+out1*normal.z;}
  else{
    float tw=aSeed.w*20.;
    vec3 a=normalize(mix(up,side*cos(tw)+out1*sin(tw),.62)),b=normalize(cross(a,up+.01)),e=cross(a,b);
    vec3 v=normal;
    // two full lobes joined along a seam, like a grain
    float seam=exp(-v.x*v.x*26.),taper=pow(max(0.,1.-v.y*v.y),.36)/max(.001,sqrt(max(1e-4,1.-v.y*v.y)));
    float lobe=1.-.42*seam,bow=.32*(v.y*v.y-.3)*(aSeed.z-.35);
    vec2 xz=vec2(v.x*.98,v.z*.74*lobe)*taper;
    local=c+(a*v.y*(2.45+.9*aSeed.z)+b*(xz.x+bow*2.4)+e*xz.y)*thick;
    nn=normalize(a*v.y*.42+b*(v.x*1.02+sign(v.x)*seam*.75*abs(v.z))+e*v.z*1.34);
    vSeam=seam;
  }
  float ca=cos(az),sa=sin(az);
  mat3 R=mat3(ca,sa,0.,-sa,ca,0.,0.,0.,1.);
  local.x+=uOpen*uOpen*(.30+.26*aSeed.z);
  vec3 w=R*local;
  w.xy+=uBreeze*.05*h*h;
  vN=R*nn;vW=w;vPart=aPart;vS=aSeed.w;vH=h;
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}
`
export const stamenFragment = /* glsl */ `
${common}
varying vec3 vN;varying vec3 vW;varying float vPart;varying float vS;varying float vH;varying float vSeam;
uniform float uGold;uniform vec2 uKey;uniform float uTime;
void main(){
  vec3 n=normalize(vN),d=normalize(vW-cameraPosition);
  vec3 l=normalize(vec3(-.55+.5*uKey.x,.75+.3*uKey.y,.62)),lb=normalize(vec3(.5,.35,-.35));
  float raw=dot(n,l),dif=sat(raw*.72+.28),rim=pow(1.-abs(dot(n,d)),3.);
  vec3 r=reflect(d,n);
  float sp=pow(sat(dot(r,l)),26.),sp2=pow(sat(dot(r,lb)),10.);
  float lamp=.55+.45*sin(vS*40.+uTime*.6);
  // velvet black, nearly aubergine where the light passes the edge
  vec3 body=mix(vec3(.15,.012,.030),vec3(.032,.006,.014),vPart)*(.25+1.1*dif)+mix(vec3(.78,.10,.12),vec3(1.,.40,.22),vPart*uGold)*rim*(.26+.34*vPart)+vec3(1.,.62,.52)*(sp*.26+sp2*.10)*(1.-.6*vSeam);
  // pollen, grain by grain, thickest along the seam
  float g1=noise(vW.xy*2300.+vW.z*1900.),g2=noise(vW.yz*4300.+vW.x*3700.);
  float dust=smoothstep(.72-.26*uGold-.14*vSeam,.86-.22*uGold,g1*.5+g2*.5)*vPart*smoothstep(-.25,.75,raw+.12);
  vec3 pollen=vec3(1.,.58,.21)*(.09+dif*dif*(.55+1.45*dif))+vec3(1.,.78,.44)*(sp*2.2+sp2*.8*lamp)+vec3(1.,.55,.22)*rim*.5;
  vec3 wire=vec3(.42,.21,.07)*(.2+.9*dif)+vec3(1.,.72,.36)*(sp*1.5+sp2*.55*lamp)+vec3(.9,.5,.2)*rim*.3;
  float full=smoothstep(.5,1.,uGold);
  vec3 c=mix(body,pollen,max(dust,full*vPart));
  c=mix(c,wire,(1.-vPart)*max(full,uGold*smoothstep(.45,1.,vH)));
  gl_FragColor=vec4(toLinear(c),1.);
}
`

export const podVertex = /* glsl */ `
varying vec3 vN;varying vec3 vW;varying vec3 vP;uniform float uGrow;
void main(){vP=position;vec3 p=position;p.z*=uGrow;vN=normal;vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}
`
export const podFragment = /* glsl */ `
${common}
varying vec3 vN;varying vec3 vW;varying vec3 vP;uniform float uGold;uniform vec2 uKey;uniform float uOpen;
void main(){
  vec3 n=normalize(vN),d=normalize(vW-cameraPosition);
  float r=length(vP.xy),a=atan(vP.y,vP.x);
  // thirteen stigmatic rays, the count of the seal
  float ridge=.5+.5*cos(a*13.),ray=pow(ridge,9.)*smoothstep(.012,.03,r)*smoothstep(.112,.096,r);
  float velvet=noise(vP.xy*1300.)*.6+noise(vec2(a*90.,r*260.))*.4;
  vec3 l=normalize(vec3(-.55+.5*uKey.x,.75+.3*uKey.y,.62));
  float dif=sat(dot(n,l)*.7+.3),rim=pow(1.-sat(-dot(n,d)),3.);
  vec3 c=vec3(.050,.008,.018)*(.4+dif)*(.7+.6*velvet);
  c=mix(c,vec3(.27,.055,.065)*(.35+.9*dif)*(.45+1.1*velvet),ray*.8);
  c+=vec3(1.05,.72,.34)*pow(ridge,40.)*smoothstep(.012,.03,r)*smoothstep(.112,.10,r)*uGold*(.4+2.2*dif*dif)*smoothstep(.25,.85,velvet)*1.7;
  c+=vec3(.42,.12,.16)*rim*.4;
  gl_FragColor=vec4(toLinear(c*vec3(1.06,.82,.66)*(1.-.85*uOpen)),1.);
}
`

/** Veins and crushed silk of the four petals, solved once with their slopes and then filtered like any texture. */
export const reliefFragment = /* glsl */ `
${common}
varying vec2 vUv;
float relief(vec2 st,float id){
  // fan of veins that split towards the rim, over crushed silk
  float s=st.x,t=st.y;
  float w=(s-.5)*(1.+.25*sin(t*3.+id));
  float wob=.018*sin(t*9.+s*7.+id)+.02*(noise(vec2(s*9.+id*7.,t*5.))-.5);
  float v1=abs(fract((w+wob)*17.)-.5)*2.,v2=abs(fract((w+wob*1.7)*47.+.3*sin(t*6.))-.5)*2.;
  float a=pow(1.-v1,7.)*.55+pow(1.-v2,4.)*.26*smoothstep(.1,.5,t);
  vec2 q=vec2(s*26.+id*3.,t*7.);
  float cr=abs(noise(q+2.*noise(q*.5))-.5)*2.,cr2=abs(noise(q*vec2(3.1,2.6)+5.)-.5)*2.;
  return a*.55+(1.-cr)*.62+(1.-cr2)*.22;
}
void main(){
  vec2 k=vUv*2.,c=floor(k),st=fract(k);float id=c.x+c.y*2.;
  float h=relief(st,id);const float e=.0008;
  gl_FragColor=vec4(h,(relief(st+vec2(e,0.),id)-h)/e*.01,(relief(st+vec2(0.,e),id)-h)/e*.01,noise(vec2(st.x*13.+id*5.,st.y*4.)));
}
`

/** Laid paper, made once: long fibres and a shallow tooth. */
export const paperBake = /* glsl */ `
${common}
varying vec2 vUv;
vec3 fibres(vec2 p){
  // laid paper, long fibres and a shallow tooth
  float a=fbm(p*3.1);
  float f1=noise(vec2(p.x*38.+a*7.,p.y*420.)),f2=noise(vec2(p.x*360.,p.y*30.+a*9.)),f3=noise(p*720.);
  vec2 g=floor(p*13.);vec2 o=vec2(hash21(g),hash21(g+9.))-.5;vec2 c=fract(p*13.)-.5-o*.5;
  float an=hash21(g+3.)*6.283;c=mat2(cos(an),-sin(an),sin(an),cos(an))*c;
  float hair=smoothstep(.012,.0,abs(c.y+.25*c.x*c.x*sin(an*5.)))*smoothstep(.42,.1,abs(c.x))*step(.55,hash21(g+5.));
  vec3 col=vec3(.948,.918,.858);
  col-=vec3(.030,.034,.040)*(f1-.5)+vec3(.022,.024,.028)*(f2-.5)+.022*(f3-.5)+vec3(.05,.055,.06)*(a-.5);
  col-=vec3(.10,.13,.17)*hair*.45;
  return col;
}
void main(){gl_FragColor=vec4(fibres(vUv*2.5+3.),1.);}
`
/** how readily each point of the engraving drinks */
export const thirstBake = /* glsl */ `
${common}
varying vec2 vUv;
void main(){
  vec2 c0=vUv-.5;float an=atan(c0.y,c0.x),ra=length(c0);
  // every vein drinks at its own pace, so the edge advances in fingers
  float vein=.62*noise(vec2(an*11.+40.,ra*4.))+.38*noise(vec2(an*37.+90.,ra*9.));
  float quick=smoothstep(.22,.80,vein);
  gl_FragColor=vec4(quick,quick*.8+noise(vUv*220.)*.3,0.,1.);
}
`

/** Pigment. Reaction and diffusion, five times quicker along a vein than across it. */
export const pigmentFragment = /* glsl */ `
${common}
varying vec2 vUv;
uniform sampler2D uSelf;uniform sampler2D uField;uniform sampler2D uThirst;
uniform vec4 uTouch;   // uv, radius, strength
uniform vec2 uPull;    // direction of the hand
uniform float uSeed;uniform float uRate;uniform vec2 uSource;
void main(){
  vec2 px=vec2(1./512.);
  vec3 f=texture2D(uField,vUv).rgb;
  vec2 T=normalize(f.rg*2.-1.+1e-4),N=vec2(-T.y,T.x);
  float c=texture2D(uSelf,vUv).r;
  float ta=texture2D(uSelf,vUv-T*px*1.6).r,tb=texture2D(uSelf,vUv+T*px*1.6).r;
  float na=texture2D(uSelf,vUv-N*px*1.3).r,nb=texture2D(uSelf,vUv+N*px*1.3).r;
  vec2 th=texture2D(uThirst,vUv).rg;float quick=th.r,grain=th.g;
  float along=.06+.50*quick+.30*max(0.,dot(T,uPull));
  float v=c+along*(ta-c)+.12*(tb-c)+.030*(na+nb-2.*c);
  v+=uRate*v*(1.-v)*(.10+1.35*grain);
  vec2 q=vUv-.5;
  v=max(v,uSeed*smoothstep(.050,.030,length(q-uSource)));
  v+=uTouch.w*bell(length(vUv-uTouch.xy)/uTouch.z);
  gl_FragColor=vec4(clamp(v,0.,1.)*smoothstep(.25,.6,f.b),0.,0.,1.);
}
`
