import { common } from './common'
import { light } from './light'

/**
 * The visible surface is the supplied Crystal mesh. Once a ray enters it the inner
 * thickness, cavity and liquid are solved against the distance field the mesh was made from,
 * so thickness, total internal reflection and absorption are physical.
 */
export const flaconVertex = /* glsl */ `
varying vec3 vP;
void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`

export const flaconFragment = /* glsl */ `
${common}
${light}
varying vec3 vP;
uniform vec3 uEye;       // camera in bottle space
uniform mat3 uTurn;      // bottle to studio, film axes
uniform vec3 uLift;
uniform mat4 uViewProj;
uniform sampler2D uBack; // everything behind the bottle
uniform sampler2D uFace; // label seen from inside
uniform vec3 uSlosh;     // tilt x, tilt y, ripple
uniform float uDepth;    // how far the liquid opens up in the glass study

float sd2(float a,float b,float r){return length(max(vec2(a+r,b+r),0.))+min(0.,max(a+r,b+r))-r;}
// x outer glass, y inner cavity, z liquid
vec3 body(vec3 p){
  float z=p.z;
  float bevel=max(0.,p.x-(1.12-.48*sq(z/2.1)))*.62*sat(-p.y/.34);
  float x=abs(p.x),y=abs(p.y-bevel);
  float shoulder=smoothstep(1.81,1.94,z);
  float foot=sd2(x-1.06,y-.46,.20);
  float top=1.917+.057*bell(length(vec2(x,.82*y))/.287)-.014*x*x;
  float wall=sd2(foot,max(-z,z-top),.084+.018*shoulder);
  float throat=sd2(length(vec2(x,y))-.22,abs(z-1.956)-.085,.016);
  float h=sat(.5+.5*(wall-throat)/.045);
  float outer=mix(wall,throat,h)-h*(1.-h)*.045;
  float f=sd2(x-.93,y-.36,.195);
  float cavity=sd2(f,max(.205-z,z-1.783),.106);
  float f2=f+.0022;
  float inner=cavity+.0022;
  float meniscus=1.626+.013*exp(-abs(f2)*65.)+dot(uSlosh.xy,p.xy)+uSlosh.z*sin(p.x*7.+uTime*5.)*.5;
  return vec3(outer,cavity,max(inner,(z-meniscus)*.98));
}
float pick(vec3 k,int l){return l==0?k.x:(l==1?k.y:k.z);}
vec3 slope(vec3 p,int l,float at){
  const vec2 e=vec2(.0006,0.);
  return normalize(vec3(pick(body(p+e.xyy),l),pick(body(p+e.yxy),l),pick(body(p+e.yyx),l))-at);
}
vec3 behind(vec3 p,vec3 d){
  // follow the refracted ray to the plane of the silk and look it up on screen
  float t=d.y>.05?min((1.7-p.y)/d.y,7.):3.;
  vec4 c=uViewProj*vec4(stage(p+d*max(t,.2)),1.);
  vec2 uv=c.xy/c.w*.5+.5;
  vec2 edge=smoothstep(vec2(-.25),vec2(.02),uv)*smoothstep(vec2(1.25),vec2(.98),uv);
  return textureLod(uBack,clamp(uv,.002,.998),0.).rgb*edge.x*edge.y*step(0.,c.w);
}
void main(){
  vec3 p=film(vP),d=normalize(film(vP-uEye));
  vec3 n=slope(p,0,body(p).x);
  if(dot(n,d)>0.)n=normalize(n-1.05*dot(n,d)*d);
  vec3 start=p;
  #define W(v) (uTurn*(v))
  #define WP(v) (uTurn*(v)+uLift)
  float F=fres(dot(d,n),.048);
  vec3 front=env(WP(p),W(reflect(d,n)),.009)*F;
  vec3 energy=vec3(1.-F),scatter=vec3(0);
  float depth=0.;
  d=refract(d,n,1./1.52);
  p-=n*.0005;
  int mat=1;
  vec3 label=vec3(0);
  for(int b=0;b<BOUNCES;b++){
    float s=0.;int l=0;vec3 k=vec3(0);
    for(int j=0;j<STEPS;j++){
      vec3 q=p+d*s;k=body(q);
      float h;
      if(mat==1){h=-k.x;l=0;if(k.y<h){h=k.y;l=1;}}
      else if(mat==2){h=-k.y;l=1;if(k.z<h){h=k.z;l=2;}}
      else{h=-k.z;l=2;}
      if(h<REACH||j==STEPS-1)break;
      s+=h*((q.x>.63&&q.y<0.)?.8:.985);
    }
    p+=d*s;
    if(mat==3){depth+=s;energy*=exp(-vec3(.44,3.15,2.83)*s*(1.-.45*uDepth));}
    if(mat==1)energy*=exp(-vec3(.04,.019,.013)*s);
    int next=mat==1?(l==0?0:2):(mat==2?(l==1?1:3):2);
    vec3 g=slope(p,l,pick(k,l));
    if(dot(g,d)>0.)g=-g;
    float ni=mat==1?1.52:(mat==3?1.365:1.),nt=next==1?1.52:(next==3?1.365:1.);
    vec3 r=refract(d,g,ni/nt),m=reflect(d,g);
    if(dot(r,r)<.25){d=m;p+=g*.0004;continue;}
    float f=fres(dot(d,g),sq((ni-nt)/(ni+nt)));
    if(b<2)scatter+=energy*env(WP(p),W(m),.023)*(.36*f);
    if(next==0&&p.y<-.44&&g.y>.9){
      float ink=textureLod(uFace,vec2(p.x/1.6+.5,(p.z-.34)/1.4),0.).r;
      label+=energy*ink*vec3(.62,.47,.36);energy*=1.-ink;
    }
    energy*=1.-f;
    d=r;p-=g*.0004;mat=next;
    if(next==0||max(energy.r,energy.g)<.012)break;
  }
  vec3 wd=W(d),wp=WP(p);
  float clear=smoothstep(.55,.94,wd.y)*smoothstep(.31,.67,depth);
  vec3 glow=lamp(wp,wd);
  vec3 seen=env(wp,wd,.03)*(1.-clear)+glow*(.001+.999*smoothstep(.03,.53,depth));
  if(wd.z<-.1)seen+=vec3(.04,.003,.004);
  if(mat!=0)seen*=.105;
  seen+=regrade(behind(wp,wd))*(mat==0?.8:.15);
  vec3 c=front+scatter+energy*seen*(.51+.49*smoothstep(.06,.37,depth))+label;
  float gate=smoothstep(.55,.84,wd.y)*smoothstep(.31,.67,depth)*smoothstep(.94,1.,-n.y);
  vec3 ruby=vec3(.009,.00071,.00124)+energy*(glow+regrade(behind(wp,wd))*(.9+1.6*uDepth))+label+front*.65;
  c=mix(c,ruby,gate*.94);
  c+=vec3(.085,.0445,.0209)*bell((start.z-.059)/.014)*(.26+.72*bell((start.x-.6)/.58))*uStrike.y;
  // warm caustics leaving the lower curved return of the glass
  float k=1.22-2.44*fract(uTime*.021+.31+.12*uKey.x),a=k*.98;
  float g=fade(-1.2,-.85,.85,1.2,k)*uStrike.y;
  float focus=.34+.127*sin(3.*start.x-3.4*uT)+.32*sq(start.x-k);
  vec3 amber=vec3(1.,.45,.135);
  c+=amber*g*(.116*bell((start.x-k)/.423)*bell((start.z-focus)/.14)+.082*bell((start.z-focus+.073)/.025)*bell((start.x-k)/.254)+.18*bell((start.x-a)/.28)*bell((start.z-.047)/.024));
  gl_FragColor=vec4(toLinear(grade(c))*1.04,1.);
}
`

/** Cap, collar and lettering use the supplied meshes and the same light cards. */
export const metalVertex = /* glsl */ `
varying vec3 vW;varying vec3 vN;varying vec3 vL;
uniform float uFlipN;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vL=position;
  vN=normalize(mat3(modelMatrix)*(normal/vec3(dot(modelMatrix[0],modelMatrix[0]),dot(modelMatrix[1],modelMatrix[1]),dot(modelMatrix[2],modelMatrix[2]))));
  gl_Position=projectionMatrix*viewMatrix*w;
}
`
export const metalFragment = /* glsl */ `
${common}
${light}
varying vec3 vW;varying vec3 vN;varying vec3 vL;
uniform int uKind;      // 0 gold 1 lacquer 2 fluting 3 print 4 monogram 5 ring
uniform float uRing;    // arrival of the thread
uniform float uTurnA;
void main(){
  vec3 P=film(vW),d=normalize(film(vW-cameraPosition)),n=normalize(film(vN));
  if(dot(n,d)>0.)n=-n;
  vec3 c;
  float fall=.18+.67*sat(.5+.47*n.z)+.2*sat(-n.x);
  vec3 gold=vec3(.93,.587,.284);
  if(uKind==3){
    float x=dot(P.xy,vec2(cos(uTurnA),sin(uTurnA)));
    float g=bell((x+.17*P.z-.2-1.7*uKey.x)/.3);
    vec3 v=(vec3(.80,.70,.61)+vec3(.19,.21,.21)*g)*(.16+.84*uStrike.x);
    gl_FragColor=vec4(toLinear(v),1.);return;
  }
  float rough=uKind==2?.18:(uKind==1?.054:.13);
  // polishing marks turn around the axis of the cap
  float ang=atan(P.y,P.x);
  if(uKind!=2)n=normalize(n+vec3(-sin(ang),cos(ang),0.)*.006*(noise(vec2(length(P.xy)*900.,ang*2.))-.5));
  vec3 l=env(P,reflect(d,n),rough);
  float f=fres(dot(d,n),.046);
  if(uKind==1){
    c=vec3(.008,.006,.007)*fall+l*(.016+.075*f);
  }else if(uKind==2){
    float v=sat(.5+.5*dot(normalize(n.xy+1e-5),normalize(vec2(P.x,P.y/.55))));
    c=vec3(.021,.014,.009)*(.12+.63*v)+l*(.03+.15*v)*(.34+.66*n.x*n.x);
  }else{
    c=(l*.84+vec3(.227,.17,.105)*fall*(.35+.65*uStrike.z))*gold;
    if(uKind==4)c+=gold*(.16+.55*bell((P.x-.5*uKey.x)/.16))*uStrike.z;
    if(uKind==5)c=mix(c*.05,c*(1.+.5*bell((uRing-.5)*4.)),uRing);
  }
  gl_FragColor=vec4(toLinear(grade(c)),1.);
}
`
