/** Shader sources. Colours are linear; light is in arbitrary radiometric units; exposure happens in post. */

const LIGHT = `
const float PI = 3.14159265;
uniform vec3 uCam, uSunDir, uSunCol; uniform float uTime;
uniform sampler2DShadow uShadow; uniform mat4 uShadowM; uniform float uShadowTexel;
uniform sampler2D uSky; uniform float uSkyGain;
uniform vec4 uLamp[12]; uniform int uLampN; uniform float uLampGain; uniform vec3 uDayTint;

float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056,0.00583715)))); }
vec2 eq(vec3 d){ return vec2(atan(d.x,-d.z)/(2.0*PI)+0.5, 0.5-asin(clamp(d.y,-1.0,1.0))/PI); }
vec3 skyAt(vec3 d, float lod){ return textureLod(uSky, eq(d), lod).rgb * uSkyGain; }

float shadow(vec3 p, vec3 n){
  vec3 q = p + n*0.035 + uSunDir*0.02;
  vec4 s = uShadowM*vec4(q,1.0); vec3 c = s.xyz/s.w*0.5+0.5;
  if(any(lessThan(c, vec3(0.0))) || any(greaterThan(c, vec3(1.0)))) return 1.0;
  float a = ign(gl_FragCoord.xy)*6.2831853, sn = sin(a), cs = cos(a), r = 0.0;
  mat2 m = mat2(cs,sn,-sn,cs)*uShadowTexel*SHADOW_R;
  const vec2 k[8] = vec2[8](vec2(-0.7,-0.2),vec2(0.35,-0.75),vec2(0.8,0.25),vec2(-0.3,0.8),vec2(-0.15,-0.35),vec2(0.4,0.1),vec2(-0.45,0.35),vec2(0.1,0.5));
  for(int i=0;i<8;i++) r += texture(uShadow, vec3(c.xy+m*k[i], c.z));
  return r*0.125;
}

// Lamps were baked all lit. Their real brightness scales the result by nearness.
float lampMod(vec3 p){
  if(uLampN==0) return 1.0;
  float a=0.0, w=0.0;
  for(int i=0;i<uLampN;i++){ vec3 d = uLamp[i].xyz-p; float k = 1.0/(dot(d,d)+0.35); k*=k; a += uLamp[i].w*k; w += k; }
  return a/w;
}

vec3 envBRDF(vec3 f0, float r, float nv){
  const vec4 c0 = vec4(-1.0,-0.0275,-0.572,0.022), c1 = vec4(1.0,0.0425,1.04,-0.04);
  vec4 q = r*c0+c1; float a = min(q.x*q.x, exp2(-9.28*nv))*q.x+q.y; vec2 ab = vec2(-1.04,1.04)*a+q.zw;
  return f0*ab.x+ab.y;
}
float ggx(vec3 n, vec3 v, vec3 l, float r){
  vec3 h = normalize(v+l); float a = max(r*r,0.004), a2=a*a, nh=max(dot(n,h),0.0), lh=max(dot(l,h),0.05);
  float d = nh*nh*(a2-1.0)+1.0; return a2/(PI*d*d*max(0.1,lh*lh)*(4.0*r+2.0))*PI*0.25;
}
`;

const ROOM_ENV = `
uniform samplerCube uCube; uniform float uCubeOn, uCubeMips; uniform vec3 uCubePos, uCubeLo, uCubeHi; uniform vec3 uCubeAvg;
vec3 roomEnv(vec3 p, vec3 r, float rough, vec3 E){
  if(uCubeOn < 0.5) return E*0.22;
  vec3 a = (uCubeHi-p)/r, b = (uCubeLo-p)/r, m = max(a,b); float t = max(min(min(m.x,m.y),m.z),0.0);
  vec3 d = p+r*t-uCubePos;
  vec3 c = textureLod(uCube, d, sqrt(rough)*uCubeMips).rgb;
  // Keep reflections no brighter than the light that reaches this spot.
  float k = dot(E,vec3(0.3,0.6,0.1))/max(dot(uCubeAvg,vec3(0.3,0.6,0.1)),1e-4);
  return c*clamp(mix(1.0,k,0.55),0.12,1.7);
}`;

export const ARCH_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec2 aL; layout(location=4) in uint aS;
uniform mat4 uVP; uniform vec4 uClip;
out vec3 vP; out vec3 vN; out vec2 vUV; out vec2 vL; flat out int vS; out float vC;
void main(){ vP=aPos; vN=aNrm; vUV=aUV; vL=aL; vS=int(aS); vC=dot(uClip,vec4(aPos,1.0)); gl_Position=uVP*vec4(aPos,1.0); }`;

export const ARCH_FS = LIGHT + ROOM_ENV + `
in vec3 vP; in vec3 vN; in vec2 vUV; in vec2 vL; flat in int vS; in float vC;
uniform sampler2D uSurf, uLMDay, uLMLamp, uPlanar; uniform sampler2DArray uTexA, uTexB, uPat, uText;
uniform float uPlanarOn, uPlaneY; uniform vec2 uRes; uniform float uDim; uniform float uOut;
layout(location=0) out vec4 o;
void main(){
  if(vC<0.0) discard;
  vec4 s0=texelFetch(uSurf,ivec2(0,vS),0), s1=texelFetch(uSurf,ivec2(1,vS),0), s2=texelFetch(uSurf,ivec2(2,vS),0), s3=texelFetch(uSurf,ivec2(3,vS),0), s4=texelFetch(uSurf,ivec2(4,vS),0);
  int kind = int(s2.w+0.5), pat = int(floor(s1.w+0.5));
  vec3 N = normalize(vN), V = normalize(uCam-vP);
  vec3 px=dFdx(vP), py=dFdy(vP); vec2 ux=dFdx(vUV), uy=dFdy(vUV); float det = ux.x*uy.y-uy.x*ux.y;
  vec3 T = (px*uy.y-py*ux.y)*sign(det), B = (py*ux.x-px*uy.x)*sign(det);
  T = normalize(T-N*dot(N,T)+1e-7); B = normalize(B-N*dot(N,B)-T*dot(T,B)+1e-7);
  float cav = 1.0;
#ifdef SCREEN
  if(!gl_FrontFacing) N = -N;
  { // March through the thickness of the carved screen.
    vec3 v = vec3(dot(V,T), dot(V,B), max(abs(dot(V,N)),0.12)); vec2 st = -v.xy/v.z*0.055*s3.y; vec2 q = vUV*s3.y; float w = fwidth(q.x)+fwidth(q.y), hitz=-1.0;
    vec2 gx=dFdx(q), gy=dFdy(q);
    for(int i=0;i<9;i++){ float z=float(i)/8.0; float d=textureGrad(uPat, vec3(q+st*z, float(pat)), gx, gy).r; if(d>0.5){ hitz=z; q+=st*z; break; } }
    if(hitz<0.0){ if(w<0.35) discard; if(ign(gl_FragCoord.xy)<0.55) discard; hitz=0.0; }
    if(hitz>0.01){ float e=1.0/256.0; vec2 g=vec2(texture(uPat,vec3(q+vec2(e,0),float(pat))).r-texture(uPat,vec3(q-vec2(e,0),float(pat))).r, texture(uPat,vec3(q+vec2(0,e),float(pat))).r-texture(uPat,vec3(q-vec2(0,e),float(pat))).r);
      N = normalize(-(T*g.x+B*g.y)*8.0+N*0.12); cav = 0.75-0.4*hitz; }
  }
#endif
  vec2 uv = vUV*s3.x; float layer = s0.w;
  vec4 a = texture(uTexA, vec3(uv,layer)), b = texture(uTexB, vec3(uv,layer));
  float macro = texture(uTexA, vec3(vUV*0.083+vP.yx*0.031,0.0)).r/0.8;
  vec3 tex = a.rgb/0.8;
  vec3 col = s0.rgb*tex*mix(1.0,macro,0.5); float rough = s3.w*b.b*2.0, metal = s4.x;
  vec2 nm = b.xy*2.0-1.0;
#ifndef SCREEN
  if(kind==6){ vec4 t = texture(uText, vec3(vUV, s4.z)); float k = t.r; col = mix(col, s1.rgb, k*0.96); metal = mix(metal, s4.w, k); rough = mix(rough, 0.32, k);
    vec2 g = vec2(dFdx(k),dFdy(k)); nm += clamp(g*2.0,-0.6,0.6); }
  else if(pat>=0){
    vec2 q = vUV*s3.yz; vec2 f = fwidth(q)*512.0; float k = clamp(1.6/max(max(f.x,f.y),0.2),1.0,5.0);
    vec3 m = clamp((texture(uPat, vec3(q,float(pat))).rgb-0.5)*k+0.5,0.0,1.0);
    float st = 0.86+0.18*tex.r;
    col = mix(col, s1.rgb*st*mix(1.0,macro,0.5), m.r); col = mix(col, s2.rgb*st, m.g); col = mix(col, vec3(0.78,0.52,0.18)*(0.8+0.2*tex.g), m.b);
    metal = max(metal, m.b*0.95); rough = mix(rough, 0.27, m.b); nm *= 1.0-0.6*max(m.r,m.g);
  }
#endif
  float fade = clamp(1.4-length(vP-uCam)*0.05,0.15,1.0);
  vec3 n = normalize(N+(T*nm.x+B*nm.y)*fade*0.85);
  rough = clamp(rough,0.035,1.0);
  float nv = max(dot(n,V),0.02);
  vec3 Ed = texture(uLMDay,vL).rgb*uDayTint, El = texture(uLMLamp,vL).rgb*uLampGain;
  if(uLampGain>0.0) El *= lampMod(vP);
  vec3 E = (Ed+El)*cav*uDim;
  E *= clamp(1.0+dot(n-N, vec3(0.0,0.9,0.0)+T*0.4)*0.9,0.55,1.5);
  float nl = max(dot(n,uSunDir),0.0), sh = 0.0;
  if(nl>0.0 && dot(N,uSunDir)>0.0) sh = shadow(vP,N);
  vec3 sun = uSunCol*sh;
  vec3 f0 = mix(vec3(0.04), col, metal), R = reflect(-V,n);
  vec3 env;
  if(uOut>0.5) env = skyAt(vec3(R.x,abs(R.y),R.z), rough*7.0)*mix(0.35,1.0,clamp(E.g*0.6,0.0,1.0)); else env = roomEnv(vP,R,rough,E);
#ifndef SCREEN
  if(uPlanarOn>0.5 && N.y>0.95 && abs(vP.y-uPlaneY)<0.04){
    vec2 suv = gl_FragCoord.xy/uRes+n.xz*0.035; float d = length(vP-uCam);
    vec3 pr = textureLod(uPlanar, suv, clamp(rough*9.0,0.0,5.0)).rgb; env = mix(pr, env, smoothstep(0.35,0.7,rough));
  }
#endif
  if(kind==4){ float tw = fract(sin(dot(floor(uv*18.0),vec2(12.9,78.2)))*43758.5+uTime*0.05); env *= 1.25+1.6*step(0.985,tw); }
  vec3 spec = env*envBRDF(f0,rough,nv);
  if(sh>0.0) spec += sun*nl*ggx(n,V,uSunDir,max(rough,0.12))*f0/0.04*0.04;
  if(uLampGain>0.0) for(int i=0;i<uLampN;i++){ vec3 L=uLamp[i].xyz-vP; float d2=dot(L,L); if(d2<49.0){ L/=sqrt(d2); float q=max(dot(n,L),0.0); if(q>0.0) spec += vec3(1.0,0.62,0.26)*uLampGain*uLamp[i].w*9.0/(d2+0.05)*q*ggx(n,V,L,max(rough,0.16))*f0*0.35; } }
  vec3 c = col*(1.0-metal)*(E+sun*nl)/PI + spec;
  if(kind==3) c += s0.rgb*s4.y;
  o = vec4(c,1.0);
}`;

export const PROP_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNrm; layout(location=2) in vec4 aCol;
uniform mat4 uVP, uModel; uniform vec4 uClip;
out vec3 vP; out vec3 vN; out float vAO; out vec3 vCol; flat out int vMat; out float vC; out vec3 vO; out float vG;
void main(){ vec4 p = uModel*vec4(aPos,1.0); vP=p.xyz; vO=aPos; vN=mat3(uModel)*aNrm.xyz; vAO=aNrm.w; vCol=aCol.rgb*aCol.rgb; vMat=int(aCol.a*255.0+0.5); vG=vMat==5?1.0:0.0; vC=dot(uClip,p); gl_Position=uVP*p; }`;

/** Sculpture finishes: glaze, bronze, gold, marble, clay, glow, glass, wood, cloth, leaf. */
export const PROP_FS = LIGHT + ROOM_ENV + `
in vec3 vP; in vec3 vN; in float vAO; in vec3 vCol; flat in int vMat; in float vC; in vec3 vO; in float vG;
uniform vec3 uSH[18]; uniform sampler2DArray uTexA, uTexB; uniform float uDim, uFade, uOut; uniform vec3 uTintP;
layout(location=0) out vec4 o;
vec3 sh(int b, vec3 n){
  return max(uSH[b]*0.282095 + (uSH[b+1]*n.y+uSH[b+2]*n.z+uSH[b+3]*n.x)*0.488603
    + (uSH[b+4]*n.x*n.y+uSH[b+5]*n.y*n.z+uSH[b+7]*n.x*n.z)*1.092548 + uSH[b+6]*0.315392*(3.0*n.z*n.z-1.0) + uSH[b+8]*0.546274*(n.x*n.x-n.y*n.y), vec3(0.0));
}
void main(){
  if(vC<0.0) discard;
  if(uFade<1.0 && ign(gl_FragCoord.xy)>uFade) discard;
  vec3 n = normalize(vN), V = normalize(uCam-vP); if(dot(n,V)<-0.2) n=-n;
  float R0[10] = float[10](0.16,0.34,0.24,0.30,0.82,0.6,0.05,0.5,0.93,0.72), M0[10] = float[10](0.0,1.0,1.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0);
  int m = min(vMat,9); vec3 col = vCol*uTintP; float rough=R0[m], metal=M0[m];
  vec3 w = pow(abs(n),vec3(4.0)); w/=w.x+w.y+w.z; float L = m==3?1.0:m==7?4.0:m==1||m==2?5.0:m==4?2.0:0.0;
  if(m==1||m==2||m==3||m==4||m==7){ vec3 q=vO*0.9; vec4 t = texture(uTexA,vec3(q.yz,L))*w.x+texture(uTexA,vec3(q.xz,L))*w.y+texture(uTexA,vec3(q.xy,L))*w.z; col *= mix(vec3(1.0),t.rgb/0.8,m==1||m==2?0.6:0.85);
    if(m!=3){ vec4 b = texture(uTexB,vec3(q.yz,L))*w.x+texture(uTexB,vec3(q.xz,L))*w.y+texture(uTexB,vec3(q.xy,L))*w.z; vec3 T=normalize(cross(n,vec3(0.3,0.9,0.31))),B=cross(n,T); n=normalize(n+(T*(b.x*2.0-1.0)+B*(b.y*2.0-1.0))*(m==4||m==7?0.5:0.22)); } }
  if(m==1){ float p = smoothstep(0.75,0.3,vAO); col = mix(col, vec3(0.10,0.23,0.19), p*0.75); metal = 1.0-p*0.8; rough = mix(rough,0.8,p); }
  float ao = vAO, nv = max(dot(n,V),0.03);
  vec3 El = vec3(0.0);
  if(uLampGain>0.0){ El = sh(9,n)*uLampGain*lampMod(vP); }
  vec3 E = (sh(0,n)*uDayTint + El)*ao*uDim;
  vec3 dir = vec3(0.0), sp = vec3(0.0); vec3 f0 = mix(vec3(0.045),col,metal);
  if(uLampGain>0.0) for(int i=0;i<uLampN;i++){ vec3 l=uLamp[i].xyz-vP; float d2=dot(l,l); if(d2<64.0){ l/=sqrt(d2); float q=max(dot(n,l)*0.85+0.15,0.0); vec3 I=vec3(1.0,0.60,0.24)*uLampGain*uLamp[i].w*2.6/(d2+0.06)*q*mix(ao,1.0,0.4); dir+=I; sp+=I*ggx(n,V,l,max(rough,0.12))*f0; } }
  float nl = max(dot(n,uSunDir),0.0), s = nl>0.0?shadow(vP,n)*smoothstep(0.0,0.35,ao):0.0;
  if(m==8||m==9) { nl = max(dot(n,uSunDir)*0.7+0.3,0.0); }
  vec3 sun=uSunCol*s*nl, R=reflect(-V,n);
  vec3 env = uOut>0.5 ? skyAt(vec3(R.x,abs(R.y),R.z), rough*7.0)*clamp(E.g*0.5+0.3,0.2,1.0) : roomEnv(vP,R,rough,E);
  env *= mix(ao,1.0,0.25);
  vec3 spec = env*envBRDF(f0,rough,nv)+sun*ggx(n,V,uSunDir,max(rough,0.1))*f0+sp;
  vec3 c = col*(1.0-metal)*(E+sun+dir)/PI+spec;
  if(m==0){ float fr=0.04+0.5*pow(1.0-nv,5.0); c += env*fr*0.5; }
  if(m==8){ float f=pow(1.0-nv,3.0); c += col*(E+dir)/PI*f*0.7; }
  c = mix(c, vCol*(2.2+0.4*sin(uTime*7.0+vP.x*3.0))*mix(1.0,1.5,nv), smoothstep(0.3,0.7,vG));
  if(m==6) c = mix(env*0.95+col*E*0.12, c, 0.35)+spec*0.7;
  o = vec4(c,1.0);
}`;

export const DEPTH_VS = `
layout(location=0) in vec3 aPos; layout(location=2) in vec2 aUV; layout(location=4) in uint aS; uniform mat4 uVP, uModel; out vec2 vUV; flat out int vS;
void main(){ vUV=aUV; vS=int(aS); gl_Position=uVP*uModel*vec4(aPos,1.0); }`;
export const DEPTH_FS = `
in vec2 vUV; flat in int vS;
#ifdef SCREEN
uniform sampler2D uSurf; uniform sampler2DArray uPat;
void main(){ vec4 s1=texelFetch(uSurf,ivec2(1,vS),0), s3=texelFetch(uSurf,ivec2(3,vS),0); if(textureLod(uPat,vec3(vUV*s3.y,floor(s1.w+0.5)),0.0).r<0.5) discard; }
#else
void main(){}
#endif`;

const SCATTER = `
const float RE=6360e3, RA=6420e3; const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6); const float BM=21e-6*0.35;
float shell(vec3 o, vec3 d, float r){ float b=dot(o,d), c=dot(o,o)-r*r, q=b*b-c; return q<0.0?-1.0:-b+sqrt(q); }
vec3 trans(vec3 p, vec3 d){ float L=shell(p,d,RA), s=L/6.0, r=0.0, m=0.0; for(int i=0;i<6;i++){ float h=length(p+d*(float(i)+0.5)*s)-RE; if(h<0.0) return vec3(0.0); r+=exp(-h/8000.0)*s; m+=exp(-h/1200.0)*s; } return exp(-(BR*r+BM*1.1*m)); }
vec3 scatter(vec3 d, vec3 sun){
  vec3 o=vec3(0,RE+200.0,0), v=normalize(vec3(d.x,max(d.y,0.0)+0.004,d.z)); float L=shell(o,v,RA), mu=dot(v,sun), g=0.76;
  float pr=3.0/(16.0*3.14159)*(1.0+mu*mu), pm=3.0/(8.0*3.14159)*((1.0-g*g)*(1.0+mu*mu))/((2.0+g*g)*pow(1.0+g*g-2.0*g*mu,1.5));
  float r=0.0,m=0.0,prev=0.0; vec3 c=vec3(0);
  for(int i=0;i<14;i++){ float t1=L*pow(float(i+1)/14.0,2.0), s=t1-prev; vec3 p=o+v*(t1+prev)*0.5; prev=t1; float h=length(p)-RE, dr=exp(-h/8000.0)*s, dm=exp(-h/1200.0)*s; r+=dr; m+=dm; vec3 T=trans(p,sun)*exp(-(BR*r+BM*1.1*m)); c+=T*(BR*pr*dr+BM*pm*dm)+T*BR*dr*0.035; }
  return c;
}`;

/** Paints the sky, clouds and far hills into one equirectangular picture. */
export const SKYBAKE_FS = SCATTER + `
in vec2 vUV; out vec4 o; uniform vec3 uSun; uniform float uGain, uNight, uSeed;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ float a=0.5,v=0.0; for(int i=0;i<6;i++){ v+=a*n2(p); p=p*2.03+17.1; a*=0.5; } return v; }
float ridge(float a, float k, float s){ return fb(vec2(cos(a),sin(a))*k+s); }
void main(){
  float az=(vUV.x-0.5)*6.2831853, el=(vUV.y-0.5)*3.14159265; vec3 d=vec3(sin(az)*cos(el), sin(el), -cos(az)*cos(el)); vec3 u=vec3(d.x,abs(d.y),d.z);
  vec3 c; vec3 moon=uSun;
  if(uNight<0.5){ c=scatter(u,uSun)*uGain; float lm=dot(c,vec3(0.3,0.6,0.1)); c=max(mix(vec3(lm),c,1.35),0.0)*1.5; float az2=max(dot(normalize(u.xz),normalize(uSun.xz)),0.0); c+=vec3(1.0,0.55,0.26)*uGain*0.05*exp(-u.y*7.0)*(0.25+0.75*az2*az2); }
  else { float g=pow(1.0-u.y,3.0); c=vec3(0.0045+0.012*g,0.009+0.018*g,0.024+0.034*g); c+=vec3(0.8,0.95,1.1)*pow(max(dot(u,moon),0.0),24.0)*0.05; }
  // Thin high cloud, brighter towards the sun.
  if(u.y>0.02){ vec2 p=u.xz/(u.y+0.12); vec2 w=vec2(fb(p*0.7+3.0),fb(p*0.7+9.0)); float k=fb(p*vec2(0.55,1.25)+w*1.6+uSeed); float dens=smoothstep(0.50,0.82,k)*smoothstep(0.02,0.16,u.y)*0.75;
    float lit=pow(max(dot(u,uSun),0.0),6.0); vec3 cc = uNight<0.5 ? mix(vec3(0.78,0.74,0.78),vec3(1.0,0.86,0.66),0.35+0.65*lit)*uGain*(0.055+0.11*lit) : vec3(0.02,0.026,0.045)*(1.0+3.0*lit); c=mix(c,cc,dens); }
  // Three ranges of hills, each paler with distance.
  vec3 haze = uNight<0.5 ? scatter(normalize(vec3(u.x,0.035,u.z)),uSun)*uGain : vec3(0.015,0.024,0.05);
  for(int i=0;i<3;i++){ float f=float(i); float h=0.012+(0.075-0.018*f)*pow(ridge(az,1.1+0.9*(2.0-f),7.0*f+uSeed),1.5)*(0.7+0.6*n2(vec2(cos(az),sin(az))*2.0+f*5.0)); h += 0.003*fb(vec2(az*40.0,f)); 
    float cov=smoothstep(0.0012,-0.0012,u.y-h*(1.0)); vec3 hill = uNight<0.5 ? mix(haze*vec3(1.15,1.05,1.12), vec3(0.16,0.17,0.21)*uGain*0.07, 0.22+0.27*(f)) : mix(haze*0.7, vec3(0.004,0.006,0.012), 0.3+0.3*f); c=mix(c,hill,cov); }
  if(d.y<0.0) c*=0.35+0.5*pow(1.0-abs(d.y),5.0);
  o=vec4(c,1.0);
}`;

export const SKY_FS = `
in vec2 vUV; out vec4 o; uniform mat4 uInvVP; uniform vec3 uCam, uSunDir; uniform sampler2D uSky; uniform float uSkyGain, uNight, uTime; uniform vec3 uDisc;
const float PI=3.14159265;
float h31(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
void main(){
  vec4 q=uInvVP*vec4(vUV*2.0-1.0,1.0,1.0); vec3 d=normalize(q.xyz/q.w-uCam);
  vec2 e=vec2(atan(d.x,-d.z)/(2.0*PI)+0.5, 0.5-asin(clamp(d.y,-1.0,1.0))/PI);
  vec3 c=textureLod(uSky,e,0.0).rgb*uSkyGain; float m=dot(d,uSunDir);
  if(uNight>0.0 && d.y>0.0){ vec3 g=d*210.0, i=floor(g); float r=h31(i); if(r>0.9935){ vec3 f=fract(g)-0.5; float k=smoothstep(0.30,0.0,length(f)); c+=uNight*k*vec3(0.75,0.85,1.0)*(0.18+0.9*fract(r*917.0))*(0.75+0.25*sin(uTime*2.0+r*900.0))*smoothstep(0.02,0.25,d.y); }
    float disc=smoothstep(0.99965,0.99975,m); vec3 s=normalize(cross(uSunDir,vec3(0,1,0))), t=cross(s,uSunDir); vec2 mp=vec2(dot(d,s),dot(d,t))*42.0; float mare=0.72+0.28*sin(mp.x*5.0+1.7)*sin(mp.y*6.0+0.4); c=mix(c,vec3(2.6,2.8,3.1)*mare,disc*uNight); }
  if(uNight<1.0) c+=uDisc*smoothstep(0.99985,0.99995,m)*(1.0-uNight)*step(0.0,d.y);
  o=vec4(c,1.0);
}`;

export const WATER_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec2 aL; layout(location=4) in uint aS;
uniform mat4 uVP; out vec3 vP; out vec2 vL; void main(){ vP=aPos; vL=aL; gl_Position=uVP*vec4(aPos,1.0); }`;

export const WATER_FS = LIGHT + ROOM_ENV + `
in vec3 vP; in vec2 vL; uniform sampler2D uPlanar, uLMDay, uLMLamp; uniform float uPlanarOn, uPlaneY, uOut, uDim; uniform vec2 uRes; uniform vec3 uDeep; uniform vec4 uRing[4];
layout(location=0) out vec4 o;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 nd(vec2 p){ vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f),du=6.0*f*(1.0-f); float a=h21(i),b=h21(i+vec2(1,0)),c=h21(i+vec2(0,1)),d=h21(i+vec2(1,1)); return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y, du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx)); }
void main(){
  float d=length(uCam-vP); vec2 g=vec2(0.0), p=vP.xz; float t=uTime;
  float s = uOut>0.5 ? 0.55 : 2.1, a = uOut>0.5 ? 0.055 : 0.03;
  for(int i=0;i<4;i++){ g += nd(p*s+vec2(t*0.23,-t*0.17)*(1.0+float(i)*0.35)).yz*a; p=mat2(0.8,-0.6,0.6,0.8)*p; s*=1.93; a*=0.72; }
  g *= exp(-d*(uOut>0.5?0.012:0.05));
  for(int i=0;i<4;i++) if(uRing[i].w>0.0){ vec2 q=vP.xz-uRing[i].xy; float r=length(q), w=sin(r*13.0-t*5.0)*exp(-r*0.9)*uRing[i].w; g+=q/max(r,0.05)*w*0.13; }
  vec3 n=normalize(vec3(-g.x,1.0,-g.y)), V=(uCam-vP)/d; float nv=max(dot(n,V),0.02), F=0.02+0.98*pow(1.0-nv,5.0);
  vec3 R=reflect(-V,n); R.y=abs(R.y); vec3 E=uOut>0.5?vec3(1.0):(texture(uLMDay,vL).rgb*uDayTint+texture(uLMLamp,vL).rgb*uLampGain*lampMod(vP))*uDim; vec3 r;
  if(uPlanarOn>0.5 && abs(vP.y-uPlaneY)<0.06){ vec2 suv=gl_FragCoord.xy/uRes+n.xz*(uOut>0.5?0.11:0.07)*clamp(6.0/d,0.12,1.0); r=textureLod(uPlanar,suv,uOut>0.5?0.6:0.0).rgb; }
  else r = uOut>0.5 ? skyAt(R,1.0) : roomEnv(vP,R,0.03,E);
  float sh=shadow(vP,vec3(0,1,0));
  vec3 body = uDeep*(uOut>0.5 ? (uDayTint*0.9+uSunCol*sh*0.12) : (E+uSunCol*sh*0.5)/PI);
  vec3 c = mix(body, r, F);
  c += uSunCol*sh*ggx(n,V,uSunDir,uOut>0.5?0.13:0.1)*F*1.2;
  if(uOut>0.5){ float h=smoothstep(60.0,520.0,d); c=mix(c, skyAt(normalize(vec3(-V.x,0.012,-V.z)),1.0)*0.92, h); }
  o=vec4(c,1.0);
}`;

/** Flames and glows: camera-facing quads. */
export const FLAME_VS = `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aQ; uniform mat4 uVP; uniform vec3 uRight, uUp, uCam; uniform float uTime; out vec2 vU; out float vB; flat out float vK; out float vD;
void main(){ vec2 c=vec2((gl_VertexID&1)*2-1, (gl_VertexID>>1)*2-1); vU=c; vB=aP.w; vK=aQ.y; float s=aQ.x; vec3 up=mix(vec3(0,1,0),uUp,aQ.y); vec3 p=aP.xyz+(uRight*c.x*(aQ.y>0.5?1.0:0.52)+up*c.y)*s; if(aQ.y<0.5) p.x+=sin(uTime*9.0+aP.x*7.0+aP.z*5.0)*0.012*(c.y+1.0)*s*8.0; vD=length(uCam-aP.xyz); p+=normalize(uCam-aP.xyz)*(aQ.y>0.5?0.12:0.02); gl_Position=uVP*vec4(p,1.0); }`;
export const FLAME_FS = `
in vec2 vU; in float vB; flat in float vK; in float vD; out vec4 o; uniform float uTime;
void main(){ vec3 c; if(vK>0.5){ float r=dot(vU,vU); float g=exp(-r*5.0)-exp(-5.0); c=vec3(1.0,0.50,0.16)*max(g,0.0)*0.42; }
  else { vec2 p=vec2(vU.x*1.3,(vU.y+0.35)); float w=0.42*(1.0-smoothstep(-0.55,1.25,p.y)*0.96); float d=length(vec2(p.x/max(w,0.02), max(-p.y*2.1,0.0))); float k=smoothstep(1.0,0.25,d)*smoothstep(1.3,0.75,p.y); c=mix(vec3(1.0,0.33,0.05),vec3(1.0,0.86,0.5),smoothstep(0.9,0.1,d))*k*9.0; c+=vec3(0.1,0.25,1.0)*k*smoothstep(-0.1,-0.5,p.y)*1.5; }
  o=vec4(c*vB,0.0); }`;

/** Dust that only shows where the sun reaches it. */
export const DUST_VS = `
layout(location=0) in vec3 aP; uniform mat4 uVP; uniform vec3 uCam, uSunDir; uniform float uTime, uPx; uniform sampler2DShadow uShadow; uniform mat4 uShadowM; out float vB;
void main(){ vec3 b=vec3(9.0,5.0,9.0); vec3 p=aP*b+vec3(sin(uTime*0.11+aP.z*40.0)*0.35, uTime*0.035*(0.4+aP.x), cos(uTime*0.09+aP.x*37.0)*0.35); p=mod(p-uCam+b*0.5,b)-b*0.5+uCam; vec4 s=uShadowM*vec4(p,1.0); vec3 c=s.xyz*0.5+0.5; float l=texture(uShadow,c); float d=length(p-uCam); vB=l*smoothstep(4.6,2.6,d)*smoothstep(0.25,0.9,d)*(0.35+0.65*fract(aP.x*91.0)); gl_Position=uVP*vec4(p,1.0); gl_PointSize=uPx*(0.6+fract(aP.y*57.0))*2.0/max(d,0.5); if(vB<0.01) gl_Position=vec4(2.0,2.0,2.0,1.0); }`;
export const DUST_FS = `in float vB; out vec4 o; uniform vec3 uCol; void main(){ vec2 p=gl_PointCoord*2.0-1.0; o=vec4(uCol*vB*max(0.0,1.0-dot(p,p)),0.0); }`;

/** Light shafts: march the view ray through the sun's shadow map. */
export const SHAFT_FS = `
in vec2 vUV; out vec4 o; uniform sampler2D uDepth; uniform mat4 uInvVP, uShadowM; uniform vec3 uCam, uSunDir, uSunCol, uFogAmb; uniform sampler2DShadow uShadow; uniform float uDens, uMax, uFrame;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056,0.00583715)))); }
void main(){ float z=texture(uDepth,vUV).r; vec4 q=uInvVP*vec4(vec3(vUV,z)*2.0-1.0,1.0); vec3 e=q.xyz/q.w-uCam; float L=min(length(e),uMax); vec3 d=normalize(e); const int N=22; float s=L/float(N), j=ign(gl_FragCoord.xy+uFrame*5.588), a=0.0;
  vec4 p0=uShadowM*vec4(uCam,1.0), dp=uShadowM*vec4(d,0.0);
  for(int i=0;i<N;i++){ float t=(float(i)+j)*s; vec3 c=(p0+dp*t).xyz*0.5+0.5; a+=texture(uShadow,c)*exp(-t*uDens*1.5); }
  float mu=dot(d,uSunDir), g=0.62, ph=(1.0-g*g)/(4.0*3.14159*pow(1.0+g*g-2.0*g*mu,1.5))+0.045;
  o=vec4(uSunCol*a*s*uDens*ph+uFogAmb*(1.0-exp(-L*uDens)),1.0); }`;

export const BLUR_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform vec2 uD; void main(){ vec3 c=texture(uT,vUV).rgb*0.227; for(int i=1;i<5;i++){ float w=i==1?0.1946:i==2?0.1216:i==3?0.054:0.0162; c+=(texture(uT,vUV+uD*float(i)).rgb+texture(uT,vUV-uD*float(i)).rgb)*w; } o=vec4(c,1.0); }`;

export const DOWN_FS = `
in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d){ vec3 c=min(texture(uT,vUV+d*uPx).rgb,vec3(40.0)); if(uFirst>0.5){ float l=max(c.r,max(c.g,c.b)); c/=1.0+l*0.25; } return c; }
void main(){ vec3 a=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); vec3 b=s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)); vec3 e=s(vec2(0,-2))+s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2)); vec3 m=s(vec2(0)); o=vec4(a*0.125+b*0.03125+e*0.0625+m*0.125,1.0); if(uFirst>0.5){ float l=max(o.r,max(o.g,o.b)); o.rgb/=max(1.0-l*0.25,0.05); } }`;
export const UP_FS = `
in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uK;
void main(){ vec3 c=texture(uT,vUV).rgb*4.0; c+=(texture(uT,vUV+vec2(-1,0)*uPx).rgb+texture(uT,vUV+vec2(1,0)*uPx).rgb+texture(uT,vUV+vec2(0,-1)*uPx).rgb+texture(uT,vUV+vec2(0,1)*uPx).rgb)*2.0; c+=texture(uT,vUV+vec2(-1,-1)*uPx).rgb+texture(uT,vUV+vec2(1,-1)*uPx).rgb+texture(uT,vUV+vec2(-1,1)*uPx).rgb+texture(uT,vUV+vec2(1,1)*uPx).rgb; o=vec4(c/16.0*uK,1.0); }`;

/** Eases exposure towards the picture's average, the way eyes do. */
export const METER_FS = `
in vec2 vUV; out vec4 o; uniform sampler2D uT, uPrev; uniform float uRate, uLo, uHi;
void main(){ float s=0.0,w=0.0; for(int y=0;y<8;y++) for(int x=0;x<12;x++){ vec2 p=(vec2(x,y)+0.5)/vec2(12.0,8.0); vec3 c=textureLod(uT,p,0.0).rgb; float l=dot(c,vec3(0.25,0.65,0.1)); vec2 q=p-vec2(0.5,0.45); float k=exp(-dot(q,q)*3.5); s+=log(clamp(l,0.0005,30.0))*k; w+=k; }
  float t=clamp(0.19/exp(s/w),uLo,uHi), p=texelFetch(uPrev,ivec2(0),0).r; o=vec4(p>0.0?mix(p,t,uRate):t,0.0,0.0,1.0); }`;

export const POST_FS = `
in vec2 vUV; out vec4 o; uniform sampler2D uT, uBloom, uShaft, uExp; uniform vec2 uPx; uniform float uBloomK, uShaftOn, uTime, uFadeK, uGain, uNight, uFocus; uniform vec3 uFadeC;
vec3 curve(vec3 x){ // Filmic shoulder with a soft toe, applied in a slightly desaturated space to keep hues.
  const mat3 A=mat3(0.842479,0.0423282,0.0423756, 0.0784336,0.878468,0.0784336, 0.0792237,0.0791661,0.879142), B=mat3(1.19688,-0.0528968,-0.0529716,-0.0980209,1.15190,-0.0980435,-0.0990297,-0.0989612,1.15107);
  x=A*x; x=clamp(log2(max(x,1e-10)),-12.47393,4.026069); x=(x+12.47393)/16.5; vec3 x2=x*x,x4=x2*x2; x=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+0.4298*x2+0.1191*x-0.00232;
  float l=dot(x,vec3(0.2126,0.7152,0.0722)); x=pow(max(x,0.0),vec3(mix(1.24,1.12,uNight))); x=mix(vec3(dot(x,vec3(0.2126,0.7152,0.0722))),x,1.26); x=B*x; return pow(max(x,0.0),vec3(2.2)); }
float n1(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
void main(){
  vec3 c=texture(uT,vUV).rgb;
  if(uFocus>0.0){ vec2 q=vUV-0.5; float k=dot(q,q)*uFocus; c=mix(c,texture(uBloom,vUV).rgb,clamp(k,0.0,0.85)); }
  if(uShaftOn>0.5){ vec3 s=texture(uShaft,vUV).rgb; c+=s; }
  c+=texture(uBloom,vUV).rgb*uBloomK;
  float e=texelFetch(uExp,ivec2(0),0).r*uGain; c*=e;
  vec2 q=(vUV-0.5)*vec2(1.0,0.86); c*=1.0-0.62*dot(q,q);
  c=curve(c); c=mix(uFadeC,c,uFadeK);
  c=mix(c*12.92,1.055*pow(max(c,0.0),vec3(1.0/2.4))-0.055,step(0.0031308,c));
  c+=(n1(gl_FragCoord.xy+fract(uTime)*61.0)-0.5)/160.0; o=vec4(c,1.0); }`;

export const COPY_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uT; void main(){ o=texture(uT,vUV); }`;

/** Rough reflections: each cube mip averages a wider cone of the one before. */
export const CUBEMIP_FS = `
in vec2 vUV; out vec4 o; uniform samplerCube uC; uniform int uFace; uniform float uLod, uRough;
vec3 dir(int f, vec2 p){ p=p*2.0-1.0; if(f==0) return vec3(1,-p.y,-p.x); if(f==1) return vec3(-1,-p.y,p.x); if(f==2) return vec3(p.x,1,p.y); if(f==3) return vec3(p.x,-1,-p.y); if(f==4) return vec3(p.x,-p.y,1); return vec3(-p.x,-p.y,-1); }
void main(){ vec3 n=normalize(dir(uFace,vUV)), t=normalize(cross(abs(n.y)<0.9?vec3(0,1,0):vec3(1,0,0),n)), b=cross(n,t), c=vec3(0); float w=0.0;
  for(int i=0;i<20;i++){ float u=(float(i)+0.5)/20.0, a=float(i)*2.399963; float ct=sqrt((1.0-u)/(1.0+(uRough*uRough*uRough*uRough-1.0)*u)), st=sqrt(1.0-ct*ct); vec3 h=normalize(t*cos(a)*st+b*sin(a)*st+n*ct), l=reflect(-n,h); float k=max(dot(n,l),0.0); if(k>0.0){ c+=min(textureLod(uC,l,uLod).rgb,vec3(12.0))*k; w+=k; } }
  o=vec4(c/max(w,1e-3),1.0); }`;
