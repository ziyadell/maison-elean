/** Analytic studio of the campaign film. Every card is a real area light seen by reflection. */
export const light = /* glsl */ `
uniform float uQ;       // travel of the key across the shoulder
uniform float uT;       // travel of the strip lights along the body
uniform float uPulse;   // position of the lamp behind the liquid
uniform vec2 uKey;      // visitor, minus one to one
uniform vec4 uStrike;   // left, right, top, lamp
uniform sampler2D uPaint;
uniform float uPaintOn;
uniform float uTime;
float fres(float c,float f0){float s=1.-abs(c);return f0+(1.-f0)*s*s*s*s*s;}
float strip(float x,float w,float blur){return smoothstep(w+blur,w-blur,abs(x));}
// upright card facing the axis of the bottle
vec3 vertical(vec3 p,vec3 r,float x,float y,float h,float w,float span,vec3 hue,float blur){
  vec2 m=normalize(vec2(x,y));
  float t=dot(vec2(x,y)-p.xy,m)/dot(r.xy,m);
  if(t<=0.||t>60.)return vec3(0);
  vec2 q=p.xy+r.xy*t-vec2(x,y);
  float b=p.z+r.z*t-h;
  return hue*(strip(dot(q,vec2(-m.y,m.x)),w,blur)*strip(b,span,blur+.025)*(.38+.62*smoothstep(-span,.62*span,b)));
}
vec3 overhead(vec3 p,vec3 r,vec3 c,float w,float h,vec3 hue,float blur){
  float t=(c.z-p.z)/r.z;
  if(t<=0.||t>60.)return vec3(0);
  vec2 q=p.xy+r.xy*t-c.xy;
  return hue*(strip(q.x,w,blur)*strip(q.y,h,blur+.025)*(.38+.62*smoothstep(-h,.62*h,q.y)));
}
vec3 painted(vec3 p,vec3 d,float y){
  float t=(y-p.y)/d.y;
  if(t<=0.||t>40.)return vec3(0);
  vec3 h=p+d*t;
  vec2 uv=vec2(h.x/4.6+.5,(h.z-1.25)/2.9+.5);
  if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)return vec3(0);
  float k=textureLod(uPaint,uv,0.).b*uPaintOn;
  return vec3(1.,.62,.29)*k+vec3(1.,.86,.68)*k*k*.5;
}
vec3 env(vec3 p,vec3 d,float rough){
  float q=uQ,t=uT;
  vec3 e=vec3(.013,.003,.004)*(.41+.85*d.z*d.z);
  float w=.012+rough;
  vec3 white=vec3(1.,.904,.79),gold=vec3(1.,.68,.365);
  float kx=uKey.x,ky=uKey.y;
  e+=vertical(p,d,-2.8+.5*t+.35*kx,-2.3+.96*q+1.43*t,1.68+.25*ky,.27,2.25,white*11.,w)*uStrike.x;
  e+=vertical(p,d,1.08+1.4*q+.24*t+.55*kx,-2.28,2.1,.23,1.9,vec3(1.,.754,.58)*(3.8+2.85*sin(PI*t)+2.3*sin(PI*q)),w)*uStrike.y;
  e+=vertical(p,d,2.42,1.2,1.62,.16,2.,white*14.,w)*uStrike.y;
  e+=vertical(p,d,-2.6,1.10,1.64,.365,1.95,white*7.8,w)*uStrike.x;
  e+=vertical(p,d,-2.65,1.8,1.4,.043,1.86,gold*25.,w)*uStrike.x;
  e+=vertical(p,d,2.76,-1.98+.64*t,1.55,.039,2.45,white*9.,w)*uStrike.y;
  e+=vertical(p,d,.36,-4.,2.95,1.59,2.1,vec3(.068,.029,.021),w+.44);
  e+=vertical(p,d,-2.16,-3.47,3.55,.12,1.6,gold*1.6,w+.17)*uStrike.z;
  e+=vertical(p,d,1.35,3.18,1.92,1.35,3.1,vec3(.29,.003,.018),.17+w);
  // the visitor carries one golden reflector
  e+=vertical(p,d,3.1*kx,-3.05,1.5+.5*ky,.05,1.7,gold*3.4,w+.05)*uStrike.y;
  float a=smoothstep(0.,.434,q),b=smoothstep(.44,.91,q);
  e+=overhead(p,d,vec3(.25*kx,1.45-2.7*a+1.82*b+.4*ky,3.34),1.425,.425,white*4.3,w)*uStrike.z;
  e+=overhead(p,d,vec3(0.,-.8,3.7),1.85,.114,white*3.3,w)*uStrike.z;
  e+=overhead(p,d,vec3(0.,0.,-.04),3.,3.,vec3(.036,.003,.006),.55+w);
  if(uPaintOn>.001)e+=painted(p,d,-3.2)*2.6;
  return e;
}
vec3 lamp(vec3 p,vec3 d){
  float hx=.598-.104*sin(PI*uPulse)+.16*uKey.x,hz=.411+.09*uKey.y;
  float a=max(0.,(.72-p.y)/d.y);
  vec3 h=p+d*min(a,6.);
  float r=length(vec2((h.x-hx)*.89,(h.z-hz)*1.15));
  vec3 c=vec3(.006,.0004,.0008);
  c+=vec3(.244,.002,.045)*bell(r/.758);
  c+=vec3(.988,.048,.045)*bell(r/.377);
  c+=vec3(2.75,.68,.089)*bell(r/.195);
  c*=uStrike.w;
  if(uPaintOn>.001)c+=painted(p,d,.72)*vec3(1.,.42,.25)*.7;
  return c*(.94+.42*sin(PI*uPulse))*(.06+.94*smoothstep(-.17,.78,d.y));
}
`
