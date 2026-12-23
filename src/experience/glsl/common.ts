export const common = /* glsl */ `
#define PI 3.14159265359
float sq(float v){return v*v;}
float sat(float v){return clamp(v,0.,1.);}
float bell(float x){return exp(-x*x);}
float fade(float a,float b,float c,float d,float x){return smoothstep(a,b,x)*(1.-smoothstep(c,d,x));}
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);
}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.1;a*=.5;}return s;}
vec3 toLinear(vec3 c){return pow(max(c,0.),vec3(2.2));}
// The film works on z up coordinates with the viewer at negative y
vec3 film(vec3 p){return vec3(p.x,-p.z,p.y);}
vec3 stage(vec3 p){return vec3(p.x,p.z,-p.y);}
// Campaign response curve and its inverse
vec3 grade(vec3 c){c=max(c,0.);return clamp(pow(c/(c+.89),vec3(.49))*1.079-.027,0.,1.);}
vec3 regrade(vec3 lin){vec3 v=pow(clamp(lin,0.,.94),vec3(1./2.2));vec3 m=pow((v+.027)/1.079,vec3(1./.49));return m*.89/(1.-m);}
`

export const fullscreen = /* glsl */ `
varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
`
