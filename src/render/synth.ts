/** Stone, plaster, brass and mirror textures, computed on the GPU at start-up. */
import { FULLSCREEN_VS, Program, type Caps, type GL } from './gl';

const NOISE = `
uint h1(uint x){ x ^= x>>16; x *= 0x7feb352du; x ^= x>>15; x *= 0x846ca68bu; x ^= x>>16; return x; }
float hsh(ivec2 p, int s){ return float(h1(uint(p.x) + h1(uint(p.y) + h1(uint(s))))) / 4294967295.0; }
vec2 hsh2(ivec2 p, int s){ return vec2(hsh(p,s), hsh(p,s+97)); }
int wrap(int x, int n){ return ((x % n) + n) % n; }
float vn(vec2 p, int per, int s){
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f*f*f*(f*(f*6.0-15.0)+10.0);
  ivec2 a = ivec2(wrap(i.x,per), wrap(i.y,per)), b = ivec2(wrap(i.x+1,per), wrap(i.y+1,per));
  return mix(mix(hsh(a,s), hsh(ivec2(b.x,a.y),s), f.x), mix(hsh(ivec2(a.x,b.y),s), hsh(b,s), f.x), f.y);
}
float fbm(vec2 uv, int per, int oct, int s){ float a=0.5, v=0.0, w=0.0; for(int i=0;i<oct;i++){ v += a*vn(uv*float(per), per, s+i*13); w += a; a*=0.5; per*=2; } return v/w; }
// Cellular noise: distance to nearest and second nearest seed, and the nearest seed's id.
vec4 cell(vec2 uv, int per, int s){
  vec2 p = uv*float(per); ivec2 i = ivec2(floor(p)); vec2 f = fract(p); float d1=9.0,d2=9.0; vec2 id=vec2(0);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 c=i+ivec2(x,y); ivec2 w=ivec2(wrap(c.x,per),wrap(c.y,per)); vec2 r=vec2(x,y)+hsh2(w,s)*0.9+0.05-f; float d=dot(r,r);
    if(d<d1){ d2=d1; d1=d; id=hsh2(w,s+31);} else if(d<d2) d2=d; }
  return vec4(sqrt(d1), sqrt(d2), id);
}`;

const FS_A = NOISE + `
uniform int uMat; in vec2 vUV; out vec4 o;
void main(){
  vec2 u = vUV; vec3 c = vec3(1.0); float h = 0.5;
  if(uMat==0){ // lime wash: cloudy pigment over trowelled plaster
    float cl = fbm(u + 0.06*vec2(fbm(u,3,3,5),fbm(u,3,3,9)), 3, 5, 1), br = fbm(u*vec2(1.0,1.0)+0.03*fbm(u,8,3,40), 11, 4, 7);
    float gr = fbm(u, 90, 2, 21);
    c = vec3(0.86 + 0.24*cl + 0.10*(br-0.5)); c *= 0.985+0.03*gr;
    c = mix(c, c*vec3(1.03,1.0,0.965), smoothstep(0.45,0.7,fbm(u,5,3,77)));
    h = 0.35*fbm(u,6,4,3) + 0.10*br + 0.05*gr;
  } else if(uMat==1){ // white marble with soft grey veins
    vec2 w = vec2(fbm(u,3,5,11), fbm(u,3,5,23));
    float v1 = 1.0-abs(2.0*fbm(u+0.42*w,3,5,31)-1.0), v2 = 1.0-abs(2.0*fbm(u+0.3*w.yx,5,5,57)-1.0);
    float vein = 0.60*pow(v1,14.0) + 0.34*pow(v2,20.0), cl = fbm(u+0.2*w,2,4,71);
    c = mix(vec3(1.0), vec3(0.60,0.62,0.66), clamp(vein,0.0,1.0)); c *= 0.93+0.11*cl; c += 0.02*(fbm(u,120,2,5)-0.5);
    h = 0.5;
  } else if(uMat==2){ // sandstone: grain, faint bedding, a few pits
    float bed = fbm(vec2(u.x, u.y+0.03*fbm(u,4,3,3)),2,3,9), ln = vn(vec2(u.x*3.0, (u.y+0.02*fbm(u,5,3,3))*48.0), 48, 91), gr = fbm(u,150,2,15), bl = fbm(u,5,5,44);
    c = vec3(0.80+0.22*bl+0.10*(ln-0.5)*0.8+0.05*(bed-0.5)); c *= 0.93+0.14*gr; c = mix(c, c*vec3(1.05,0.97,0.9), fbm(u,3,3,63));
    float pit = smoothstep(0.17,0.05, cell(u,34,8).x)*step(0.72, cell(u,34,8).z);
    h = 0.5+0.16*gr+0.1*ln+0.12*bl-0.35*pit; c *= 1.0-0.22*pit;
  } else if(uMat==3){ // dark polished stone with pale flecks
    float cl = fbm(u,4,5,2), fl = cell(u,70,4).x;
    c = vec3(0.8+0.42*cl); c += 0.55*smoothstep(0.16,0.03,fl)*step(0.8,cell(u,70,4).z);
    vec2 w=vec2(fbm(u,3,4,12),fbm(u,3,4,25)); c += 0.5*pow(1.0-abs(2.0*fbm(u+0.5*w,3,5,38)-1.0),26.0);
    h = 0.5;
  } else if(uMat==4){ // wood
    vec2 q = vec2(u.x*1.0, u.y); float wob = fbm(vec2(u.x*2.0,u.y),2,4,6);
    float ring = fract(vn(vec2(u.x*2.0, u.y*7.0+2.0*wob),14,3)*5.0+u.y*7.0), fib = vn(vec2(u.x*14.0, u.y*230.0), 230, 17);
    c = mix(vec3(0.62,0.52,0.44), vec3(1.05), smoothstep(0.0,0.55,ring)*smoothstep(1.0,0.72,ring)*0.8+0.2); c *= 0.84+0.28*fib;
    h = 0.5+0.12*fib+0.07*ring;
  } else if(uMat==5){ // hammered brass
    vec4 k = cell(u,16,3); float d = smoothstep(0.0,0.7,k.x), sc = vn(vec2(u.x*6.0,u.y*220.0),220,29);
    c = vec3(0.93+0.1*fbm(u,6,4,2)); c *= 1.0-0.10*(1.0-smoothstep(0.0,0.1,k.y-k.x));
    h = 0.5+0.34*d*d+0.02*sc;
  } else if(uMat==6){ // mirror mosaic set in plaster
    vec4 k = cell(u,18,5); float e = k.y-k.x, m = smoothstep(0.05,0.085,e);
    c = mix(vec3(0.72,0.62,0.45), vec3(0.96,0.97,1.0)*(0.82+0.25*k.w), m); h = m;
  } else { // foliage
    float a = fbm(u,24,4,2), b = fbm(u,70,2,9); c = vec3(0.55+0.55*a+0.28*b, 0.62+0.5*a+0.3*b, 0.5+0.4*a); h = 0.6*a+0.4*b;
  }
  o = vec4(c*0.8, h);
}`;

const FS_B = NOISE + `
uniform int uMat; uniform sampler2DArray uA; uniform float uSize; in vec2 vUV; out vec4 o;
float H(vec2 d){ return texture(uA, vec3(vUV+d/uSize, float(uMat))).a; }
void main(){
  float k[8] = float[8](5.0, 0.0, 7.0, 0.0, 6.0, 7.5, 0.0, 14.0);
  vec2 g = vec2(H(vec2(1,0))-H(vec2(-1,0)), H(vec2(0,1))-H(vec2(0,-1))) * k[uMat] * uSize/1024.0;
  float r = 1.0;
  if(uMat==0) r = 0.94+0.12*fbm(vUV,8,4,3);
  if(uMat==1) r = 0.7+0.7*fbm(vUV,5,5,8);
  if(uMat==2) r = 0.92+0.16*fbm(vUV,40,3,3);
  if(uMat==3) r = 0.6+0.9*fbm(vUV,6,5,8);
  if(uMat==4) r = 0.8+0.4*fbm(vUV,20,3,8);
  if(uMat==5) r = 0.7+0.7*fbm(vUV,12,4,8);
  if(uMat==6){ vec4 c = cell(vUV,18,5); float m = smoothstep(0.05,0.085,c.y-c.x); g = mix(vec2(0), (c.zw-0.5)*0.5, m); r = mix(8.0,1.0,m); }
  vec3 n = normalize(vec3(-g, 1.0));
  o = vec4(n.xy*0.5+0.5, clamp(r*0.5,0.0,1.0), 1.0);
}`;

export const LAYERS = 8;

export function synthMaterials(gl: GL, caps: Caps, size: number): { a: WebGLTexture; b: WebGLTexture } {
  const levels = Math.log2(size) + 1 | 0;
  const make = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, size, size, LAYERS);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (caps.anisoExt) gl.texParameterf(gl.TEXTURE_2D_ARRAY, caps.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, caps.aniso);
    return t;
  };
  const a = make(), b = make(), fb = gl.createFramebuffer()!, vao = gl.createVertexArray()!;
  const pa = new Program(gl, 'synthA', FULLSCREEN_VS, FS_A), pb = new Program(gl, 'synthB', FULLSCREEN_VS, FS_B);
  gl.bindVertexArray(vao);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.viewport(0, 0, size, size);
  for (const [t, p] of [[a, pa], [b, pb]] as const) {
    p.use();
    for (let i = 0; i < LAYERS; i++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, i);
      p.i('uMat', i);
      if (p === pb) p.tex('uA', 0, gl.TEXTURE_2D_ARRAY, a).f('uSize', size);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.bindVertexArray(null);
  gl.deleteVertexArray(vao);
  return { a, b };
}
