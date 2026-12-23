/** Draws the palace. One instance per canvas. */
import { chain, invert, lookAt, mix, moveM, mulM, ortho, perspective, scaleM, type M4, type V3, xform } from '../core/math';
import { STRIDE, type MeshChunk } from '../geom/assemble';
import { bindTarget, freeTarget, FULLSCREEN_VS, openGL, Program, resolve, target, tex2D, type Caps, type GL, type Target } from './gl';
import { patternArray } from './patterns';
import * as S from './shaders';
import { synthMaterials } from './synth';

export interface Quality { scale: number; samples: number; shadow: number; material: number; planar: number; shafts: boolean; bloom: number; dust: number; cube: number }

export const QUALITY: Record<'low' | 'medium' | 'high', Quality> = {
  low: { scale: 1, samples: 0, shadow: 2048, material: 512, planar: 0, shafts: false, bloom: 4, dust: 0, cube: 64 },
  medium: { scale: 1.25, samples: 2, shadow: 3072, material: 512, planar: 0.5, shafts: true, bloom: 5, dust: 500, cube: 128 },
  high: { scale: 1.75, samples: 4, shadow: 4096, material: 1024, planar: 0.6, shafts: true, bloom: 5, dust: 900, cube: 128 },
};

/** Vertex layout for sculptures: position 12, normal + ambient occlusion 4, colour + finish 4. */
export const PROP_STRIDE = 20;
export interface MeshData { verts: ArrayBuffer; index: Uint32Array; lo: V3; hi: V3 }
export interface PropMesh { vao: WebGLVertexArrayObject; count: number; lo: V3; hi: V3; vb: WebGLBuffer; ib: WebGLBuffer }
export interface Prop { mesh: PropMesh; model: M4; room: number; sh: Float32Array; fade: number; tint: V3; shadow: boolean; hidden?: boolean }

export interface Lamp { p: V3; b: number }
export interface RoomView {
  id: number; dim: number; lamps: Lamp[];
  lo: V3; hi: V3; eye: V3;
  avgDay: V3; avgLamp: V3;
  cube: WebGLTexture | null;
}
export interface Flame { p: V3; b: number; size: number; room: number }
export interface View { eye: V3; at: V3; up?: V3; fov: number; near?: number; far?: number; ortho?: number }
export interface LightState { sunDir: V3; sunCol: V3; skyGain: number; night: number; dayTint: V3; lampGain: number }
export interface FrameOpts {
  /** Rooms to draw, or null for all. */
  vis: number[] | null;
  /** Height of the mirror plane, or null for none. */
  plane: number | null;
  lake: boolean; dt: number; fade?: number; fadeTo?: V3; gain?: number; haze?: number; focus?: number; exposure?: [number, number];
}

interface Chunk { vao: WebGLVertexArrayObject; vb: WebGLBuffer; ib: WebGLBuffer; m: MeshChunk }

/** False only when a sculpture is wholly outside the picture. */
function inView(vp: M4, q: Prop): boolean {
  const m = q.model, L = q.mesh.lo, H = q.mesh.hi, c = xform(m, [(L[0] + H[0]) / 2, (L[1] + H[1]) / 2, (L[2] + H[2]) / 2]), r = (Math.hypot(H[0] - L[0], H[1] - L[1], H[2] - L[2]) / 2) * Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6])) * 1.6;
  const row = (k: number, s: number) => { const a = vp[3] + s * vp[k], b = vp[7] + s * vp[4 + k], d = vp[11] + s * vp[8 + k], w = vp[15] + s * vp[12 + k]; return a * c[0] + b * c[1] + d * c[2] + w > -r * Math.hypot(a, b, d); };
  return row(0, 1) && row(0, -1) && row(1, 1) && row(1, -1);
}

export class Renderer {
  readonly gl: GL; readonly caps: Caps;
  private p: Record<string, Program> = {};
  private matA: WebGLTexture; private matB: WebGLTexture; private pat: WebGLTexture;
  private text: WebGLTexture | null = null;
  private surf: WebGLTexture | null = null;
  private lmDay: WebGLTexture; private lmLamp: WebGLTexture;
  private shadowTex: WebGLTexture | null = null; private shadowFb: WebGLFramebuffer | null = null; private shadowM: M4 = new Float32Array(16);
  private skyDay: Target; private skyNight: Target;
  private empty: WebGLVertexArrayObject;
  private chunks = new Map<number, Chunk>();
  private lake: Chunk | null = null;
  props: Prop[] = [];
  rooms = new Map<number, RoomView>();
  flames: Flame[] = [];
  private flameVao: WebGLVertexArrayObject; private flameBuf: WebGLBuffer;
  private dustVao: WebGLVertexArrayObject; private dustN = 1000;
  private main: Target | null = null; private planar: Target | null = null; private shaft: Target | null = null; private shaft2: Target | null = null;
  private mips: Target[] = []; private meters: [Target, Target]; private meterAt = 0; private meterFresh = true;
  private cubeDepth: WebGLRenderbuffer | null = null; private cubeFb: WebGLFramebuffer | null = null;
  w = 0; h = 0; time = 0; frameNo = 0; drawn = 0;
  light: LightState = { sunDir: [0.5, 0.6, 0.6], sunCol: [10, 9, 7], skyGain: 1, night: 0, dayTint: [1, 1, 1], lampGain: 0 };
  /** Fountains: x, z, unused, strength. */
  rings: [number, number, number, number][] = [];
  deep: V3 = [0.012, 0.045, 0.05];

  constructor(readonly canvas: HTMLCanvasElement, readonly q: Quality) {
    const o = openGL(canvas);
    if (!o) throw new Error('webgl2-missing');
    this.gl = o.gl; this.caps = o.caps;
    this.gl.vertexAttribI4ui(4, 0, 0, 0, 0); // Sculptures carry no surface number.

    const gl = this.gl;
    const mk = (n: string, v: string, f: string, d: string[] = []) => { this.p[n] = new Program(gl, n, v, f, d); };
    const sr = q.shadow >= 4096 ? 'SHADOW_R 1.9' : 'SHADOW_R 1.4';
    mk('arch', S.ARCH_VS, S.ARCH_FS, [sr]); mk('screen', S.ARCH_VS, S.ARCH_FS, [sr, 'SCREEN']); mk('prop', S.PROP_VS, S.PROP_FS, [sr]);
    mk('depth', S.DEPTH_VS, S.DEPTH_FS); mk('depthScreen', S.DEPTH_VS, S.DEPTH_FS, ['SCREEN']);
    mk('skybake', FULLSCREEN_VS, S.SKYBAKE_FS); mk('sky', FULLSCREEN_VS.replace('0.0, 1.0)', '0.99999, 1.0)'), S.SKY_FS);
    mk('water', S.WATER_VS, S.WATER_FS, [sr]); mk('flame', S.FLAME_VS, S.FLAME_FS); mk('dust', S.DUST_VS, S.DUST_FS); mk('shaft', FULLSCREEN_VS, S.SHAFT_FS);
    mk('blur', FULLSCREEN_VS, S.BLUR_FS); mk('down', FULLSCREEN_VS, S.DOWN_FS); mk('up', FULLSCREEN_VS, S.UP_FS); mk('meter', FULLSCREEN_VS, S.METER_FS); mk('post', FULLSCREEN_VS, S.POST_FS); mk('cubemip', FULLSCREEN_VS, S.CUBEMIP_FS);
    const m = synthMaterials(gl, this.caps, q.material);
    this.matA = m.a; this.matB = m.b;
    this.pat = patternArray(gl, this.caps, 512);
    this.empty = gl.createVertexArray()!;
    this.lmDay = tex2D(gl, 1, 1, gl.RGBA16F, gl.RGBA, gl.FLOAT, new Float32Array([0.8, 0.85, 1, 1]));
    this.lmLamp = tex2D(gl, 1, 1, gl.RGBA16F, gl.RGBA, gl.FLOAT, new Float32Array([0, 0, 0, 1]));
    const sky = () => { const t = target(gl, 1536, 768, this.caps.hdr, { mips: true }); gl.bindTexture(gl.TEXTURE_2D, t.color); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); return t; };
    this.skyDay = sky(); this.skyNight = sky();
    this.meters = [target(gl, 1, 1, this.caps.hdr), target(gl, 1, 1, this.caps.hdr)];
    this.flameVao = gl.createVertexArray()!; this.flameBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.flameVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.flameBuf);
    for (const [i, off] of [[0, 0], [1, 16]] as const) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(i, 1); }
    this.dustVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.dustVao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    const d = new Float32Array(this.dustN * 3);
    for (let i = 0; i < d.length; i++) d[i] = (i * 0.61803398875 + Math.abs(Math.sin(i * 12.9898) * 43758.5453)) % 1;
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  /** Seen from out on the lake, nothing indoors is worth drawing. */
  far = false;

  resize(cssW: number, cssH: number, dpr: number, k = 1) {
    const s = Math.min(dpr, this.q.scale) * k, w = Math.max(16, Math.round(cssW * s)), h = Math.max(16, Math.round(cssH * s));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    const gl = this.gl;
    for (const t of [this.main, this.planar, this.shaft, this.shaft2, ...this.mips]) freeTarget(gl, t);
    this.main = target(gl, w, h, this.caps.hdr, { depth: true, samples: Math.min(this.q.samples, this.caps.maxSamples) });
    this.planar = this.q.planar ? target(gl, Math.round(w * this.q.planar), Math.round(h * this.q.planar), this.caps.hdr, { depth: true, mips: true }) : null;
    this.shaft = this.shaft2 = null;
    if (this.q.shafts) { const sw = Math.ceil(w / 4), sh = Math.ceil(h / 4); this.shaft = target(gl, sw, sh, this.caps.hdr); this.shaft2 = target(gl, sw, sh, this.caps.hdr); }
    this.mips = [];
    for (let i = 0, a = w, b = h; i < this.q.bloom; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(target(gl, a, b, this.caps.hdr)); }
    this.meterFresh = true;
  }

  private archVao(m: MeshChunk): Chunk {
    const gl = this.gl, vao = gl.createVertexArray()!, vb = gl.createBuffer()!, ib = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.index, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, STRIDE, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE, 16);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.UNSIGNED_SHORT, true, STRIDE, 24);
    gl.enableVertexAttribArray(4); gl.vertexAttribIPointer(4, 1, gl.UNSIGNED_SHORT, STRIDE, 28);
    gl.bindVertexArray(null);
    return { vao, vb, ib, m };
  }

  setScene(chunks: MeshChunk[], surfaces: Float32Array, lake: MeshChunk | null) {
    const gl = this.gl;
    for (const c of [...this.chunks.values(), this.lake]) if (c) { gl.deleteVertexArray(c.vao); gl.deleteBuffer(c.vb); gl.deleteBuffer(c.ib); }
    for (const p of new Set(this.props.map(q => q.mesh))) this.freeMesh(p);
    for (const r of this.rooms.values()) if (r.cube) gl.deleteTexture(r.cube);
    this.props = []; this.flames = []; this.rooms.clear(); this.rings = [];
    this.chunks.clear();
    for (const m of chunks) this.chunks.set(m.id, this.archVao(m));
    this.lake = lake ? this.archVao(lake) : null;
    if (this.surf) gl.deleteTexture(this.surf);
    this.surf = tex2D(gl, 5, surfaces.length / 20, gl.RGBA32F, gl.RGBA, gl.FLOAT, surfaces, { filter: gl.NEAREST });
  }

  setLightmaps(W: number, H: number, day: Float32Array, lamp: Float32Array) {
    const gl = this.gl;
    gl.deleteTexture(this.lmDay); gl.deleteTexture(this.lmLamp);
    this.lmDay = tex2D(gl, W, H, gl.RGBA16F, gl.RGBA, gl.FLOAT, day);
    this.lmLamp = tex2D(gl, W, H, gl.RGBA16F, gl.RGBA, gl.FLOAT, lamp);
  }

  setText(layers: Uint8Array[], w: number, h: number) {
    const gl = this.gl;
    if (this.text) gl.deleteTexture(this.text);
    const t = (this.text = gl.createTexture()!);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.R8, w, h, Math.max(1, layers.length));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    layers.forEach((l, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RED, gl.UNSIGNED_BYTE, l));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.caps.anisoExt) gl.texParameterf(gl.TEXTURE_2D_ARRAY, this.caps.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.caps.aniso);
  }

  /** Rewrites one plaque. */
  setTextLayer(i: number, l: Uint8Array, w: number, h: number) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.text); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RED, gl.UNSIGNED_BYTE, l); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  mesh(d: MeshData): PropMesh {
    const gl = this.gl, vao = gl.createVertexArray()!, vb = gl.createBuffer()!, ib = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, d.verts, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.index, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, PROP_STRIDE, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, PROP_STRIDE, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, PROP_STRIDE, 16);
    gl.bindVertexArray(null);
    return { vao, vb, ib, count: d.index.length, lo: d.lo, hi: d.hi };
  }
  /** Replaces a mesh's vertices in place, for cloth. */
  updateMesh(m: PropMesh, verts: ArrayBuffer) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts); }
  freeMesh(m: PropMesh) { const gl = this.gl; gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); }

  private fullscreen() { this.gl.bindVertexArray(this.empty); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  bakeSky(sun: V3, gain: number, seed: number) {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    for (const [t, night] of [[this.skyDay, 0], [this.skyNight, 1]] as const) {
      bindTarget(gl, t);
      this.p.skybake.use().v3('uSun', sun).f('uGain', gain).f('uNight', night).f('uSeed', seed);
      this.fullscreen();
      gl.bindTexture(gl.TEXTURE_2D, t.color); gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** The palace does not move, so the sun's shadows are drawn once. */
  bakeShadow(dir: V3, lo: V3, hi: V3) {
    const gl = this.gl, n = this.q.shadow;
    const c: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const v = lookAt([c[0] + dir[0] * 150, c[1] + dir[1] * 150, c[2] + dir[2] * 150], c);
    const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 8; i++) {
      const p = [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]];
      for (let k = 0; k < 3; k++) { const q = v[k] * p[0] + v[4 + k] * p[1] + v[8 + k] * p[2] + v[12 + k]; a[k] = Math.min(a[k], q); b[k] = Math.max(b[k], q); }
    }
    this.shadowM = mulM(ortho(a[0], b[0], a[1], b[1], -b[2] - 1, -a[2] + 1), v);
    if (!this.shadowTex) {
      this.shadowTex = tex2D(gl, n, n, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      this.shadowFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb); gl.viewport(0, 0, n, n);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3);
    const id = scaleM(1);
    this.p.depth.use().m4('uVP', this.shadowM).m4('uModel', id);
    for (const k of this.chunks.values()) if (k.m.solid) { gl.bindVertexArray(k.vao); gl.drawElements(gl.TRIANGLES, k.m.solid, gl.UNSIGNED_INT, 0); }
    for (const q of this.props) if (q.shadow && !q.hidden) { this.p.depth.m4('uModel', q.model); gl.bindVertexArray(q.mesh.vao); gl.drawElements(gl.TRIANGLES, q.mesh.count, gl.UNSIGNED_INT, 0); }
    this.p.depthScreen.use().m4('uVP', this.shadowM).m4('uModel', id).tex('uSurf', 1, gl.TEXTURE_2D, this.surf).tex('uPat', 2, gl.TEXTURE_2D_ARRAY, this.pat);
    for (const k of this.chunks.values()) if (k.m.screen) { gl.bindVertexArray(k.vao); gl.drawElements(gl.TRIANGLES, k.m.screen, gl.UNSIGNED_INT, k.m.solid * 4); }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private common(p: Program, eye: V3) {
    const gl = this.gl, L = this.light;
    p.v3('uCam', eye).v3('uSunDir', L.sunDir).v3('uSunCol', L.sunCol).f('uTime', this.time)
      .tex('uShadow', 0, gl.TEXTURE_2D, this.shadowTex).m4('uShadowM', this.shadowM).f('uShadowTexel', 1 / this.q.shadow)
      .tex('uSky', 1, gl.TEXTURE_2D, L.night > 0.5 ? this.skyNight.color : this.skyDay.color).f('uSkyGain', L.skyGain)
      .f('uLampGain', L.lampGain).v3('uDayTint', L.dayTint);
  }

  private room(p: Program, r: RoomView | undefined, cubes: boolean) {
    const gl = this.gl, L = this.light, out = !r || r.id < 0;
    p.f('uOut', out ? 1 : 0).f('uDim', r ? r.dim : 1);
    const n = r ? Math.min(12, r.lamps.length) : 0;
    p.i('uLampN', n);
    if (n) { const a = new Float32Array(48); for (let i = 0; i < n; i++) a.set([...r!.lamps[i].p, r!.lamps[i].b], i * 4); p.v4s('uLamp[0]', a); }
    const cube = cubes && !out ? r!.cube : null;
    p.f('uCubeOn', cube ? 1 : 0).tex('uCube', 7, gl.TEXTURE_CUBE_MAP, cube);
    if (cube) p.f('uCubeMips', Math.log2(this.q.cube) - 2).v3('uCubePos', r!.eye).v3('uCubeLo', r!.lo).v3('uCubeHi', r!.hi).v3('uCubeAvg', [0, 1, 2].map(k => r!.avgDay[k] * L.dayTint[k] + r!.avgLamp[k] * L.lampGain));
  }

  private world(vp: M4, eye: V3, vis: number[] | null, o: { clip?: [number, number, number, number]; cubes: boolean; planar: Target | null; planeY: number; flip?: boolean; w: number; h: number; lake?: boolean }) {
    const gl = this.gl;
    const ids = vis ?? [...this.chunks.keys()];
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(o.flip ? gl.CW : gl.CCW);
    const clip = o.clip ?? [0, 0, 0, 1];
    const bindArch = (p: Program) => {
      this.common(p, eye);
      p.m4('uVP', vp).v4('uClip', clip).tex('uSurf', 2, gl.TEXTURE_2D, this.surf).tex('uTexA', 3, gl.TEXTURE_2D_ARRAY, this.matA).tex('uTexB', 4, gl.TEXTURE_2D_ARRAY, this.matB)
        .tex('uPat', 5, gl.TEXTURE_2D_ARRAY, this.pat).tex('uText', 6, gl.TEXTURE_2D_ARRAY, this.text).tex('uLMDay', 8, gl.TEXTURE_2D, this.lmDay).tex('uLMLamp', 9, gl.TEXTURE_2D, this.lmLamp)
        .tex('uPlanar', 10, gl.TEXTURE_2D, o.planar?.color ?? null).f('uPlanarOn', o.planar ? 1 : 0).f('uPlaneY', o.planeY).v2('uRes', o.w, o.h);
    };
    const A = this.p.arch.use(); bindArch(A);
    for (const id of ids) {
      const c = this.chunks.get(id); if (!c || !c.m.solid) continue;
      this.room(A, this.rooms.get(id), o.cubes); gl.bindVertexArray(c.vao); gl.drawElements(gl.TRIANGLES, c.m.solid, gl.UNSIGNED_INT, 0); this.drawn += c.m.solid;
    }
    const P = this.p.prop.use(); this.common(P, eye);
    P.m4('uVP', vp).v4('uClip', clip).tex('uTexA', 3, gl.TEXTURE_2D_ARRAY, this.matA).tex('uTexB', 4, gl.TEXTURE_2D_ARRAY, this.matB);
    let last = NaN;
    const seen = vis ? new Set(vis) : null;
    gl.disable(gl.CULL_FACE);
    for (const q of this.props) {
      if (q.hidden || q.fade <= 0 || (seen && !seen.has(q.room)) || (this.far && q.room >= 0) || !inView(vp, q)) continue;
      if (q.room !== last) { this.room(P, this.rooms.get(q.room), o.cubes); last = q.room; }
      P.m4('uModel', q.model).v3s('uSH[0]', q.sh).f('uFade', q.fade).v3('uTintP', q.tint);
      gl.bindVertexArray(q.mesh.vao); gl.drawElements(gl.TRIANGLES, q.mesh.count, gl.UNSIGNED_INT, 0); this.drawn += q.mesh.count;
    }
    const C = this.p.screen.use(); bindArch(C);
    for (const id of ids) { const c = this.chunks.get(id); if (!c || !c.m.screen) continue; this.room(C, this.rooms.get(id), o.cubes); gl.bindVertexArray(c.vao); gl.drawElements(gl.TRIANGLES, c.m.screen, gl.UNSIGNED_INT, c.m.solid * 4); }
    const wet = ids.filter(id => this.chunks.get(id)?.m.water);
    if (wet.length || (o.lake && this.lake)) {
      const W = this.p.water.use(); this.common(W, eye);
      const ring = new Float32Array(16); this.rings.slice(0, 4).forEach((r, i) => ring.set(r, i * 4));
      W.m4('uVP', vp).tex('uPlanar', 10, gl.TEXTURE_2D, o.planar?.color ?? null).f('uPlanarOn', o.planar ? 1 : 0).f('uPlaneY', o.planeY).v2('uRes', o.w, o.h).tex('uLMDay', 8, gl.TEXTURE_2D, this.lmDay).tex('uLMLamp', 9, gl.TEXTURE_2D, this.lmLamp).v3('uDeep', this.deep).v4s('uRing[0]', ring);
      for (const id of wet) { const c = this.chunks.get(id)!; this.room(W, this.rooms.get(id), o.cubes); gl.bindVertexArray(c.vao); gl.drawElements(gl.TRIANGLES, c.m.water, gl.UNSIGNED_INT, (c.m.solid + c.m.screen) * 4); }
      if (o.lake && this.lake) { this.room(W, undefined, false); gl.bindVertexArray(this.lake.vao); gl.drawElements(gl.TRIANGLES, this.lake.m.index.length, gl.UNSIGNED_INT, 0); }
    }
    gl.frontFace(gl.CCW);
    // Sky last: only where nothing else was drawn.
    const L = this.light;
    this.p.sky.use().m4('uInvVP', invert(vp)).v3('uCam', eye).v3('uSunDir', L.sunDir).tex('uSky', 1, gl.TEXTURE_2D, L.night > 0.5 ? this.skyNight.color : this.skyDay.color).f('uSkyGain', L.skyGain * (L.night > 0.5 ? 1.5 : 1.45)).f('uNight', L.night).f('uTime', this.time).v3('uDisc', [L.sunCol[0] * 14, L.sunCol[1] * 14, L.sunCol[2] * 14]);
    gl.depthMask(false); this.fullscreen(); gl.depthMask(true);
  }

  private glow(vp: M4, view: M4, eye: V3, vis: number[] | null) {
    const gl = this.gl, L = this.light, seen = vis ? new Set(vis) : null;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    const f = this.flames.filter(q => q.b > 0.01 && (!seen || seen.has(q.room)));
    if (f.length && L.lampGain > 0) {
      const a = new Float32Array(f.length * 16);
      f.forEach((q, i) => { a.set([...q.p, q.b * L.lampGain, q.size, 0, 0, 0], i * 16); a.set([q.p[0], q.p[1] + q.size * 0.1, q.p[2], q.b * L.lampGain, q.size * 7, 1, 0, 0], i * 16 + 8); });
      gl.bindVertexArray(this.flameVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.flameBuf); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
      this.p.flame.use().m4('uVP', vp).v3('uRight', [view[0], view[4], view[8]]).v3('uUp', [view[1], view[5], view[9]]).v3('uCam', eye).f('uTime', this.time);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.length * 2);
    }
    if (this.q.dust && L.night < 0.5) {
      this.p.dust.use().m4('uVP', vp).v3('uCam', eye).f('uTime', this.time).f('uPx', this.h / 540).tex('uShadow', 0, gl.TEXTURE_2D, this.shadowTex).m4('uShadowM', this.shadowM).v3('uCol', [L.sunCol[0] * 0.05, L.sunCol[1] * 0.05, L.sunCol[2] * 0.05]);
      gl.bindVertexArray(this.dustVao); gl.drawArrays(gl.POINTS, 0, Math.min(this.dustN, this.q.dust));
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  matrices(v: View, aspect = this.w / this.h): { vp: M4; view: M4 } {
    const view = lookAt(v.eye, v.at, v.up), near = v.near ?? 0.08, far = v.far ?? 1400;
    const proj = v.ortho ? ortho(-v.ortho * aspect, v.ortho * aspect, -v.ortho, v.ortho, near, far) : perspective(v.fov, aspect, near, far);
    return { vp: mulM(proj, view), view };
  }

  frame(v: View, o: FrameOpts) {
    const gl = this.gl, main = this.main!;
    this.drawn = 0; this.frameNo++;
    const { vp, view } = this.matrices(v);
    let planar: Target | null = null;
    if (this.planar && o.plane !== null) {
      const y = o.plane, flip = chain(moveM(0, 2 * y, 0), scaleM(1, -1, 1)), m = mulM(vp, flip), e: V3 = [v.eye[0], 2 * y - v.eye[1], v.eye[2]];
      bindTarget(gl, this.planar); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
      this.world(m, e, o.vis, { clip: [0, 1, 0, -y + 0.004], cubes: false, planar: null, planeY: 0, flip: true, w: this.planar.w, h: this.planar.h });
      this.glow(m, mulM(view, flip), e, o.vis);
      gl.bindTexture(gl.TEXTURE_2D, this.planar.color); gl.generateMipmap(gl.TEXTURE_2D);
      planar = this.planar;
    }
    bindTarget(gl, main); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.world(vp, v.eye, o.vis, { cubes: true, planar, planeY: o.plane ?? 0, w: this.w, h: this.h, lake: o.lake });
    this.glow(vp, view, v.eye, o.vis);
    resolve(gl, main);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    const L = this.light, shaftOn = !!this.shaft && (o.haze ?? 1) > 0;
    if (shaftOn) {
      const s = this.shaft!, s2 = this.shaft2!;
      bindTarget(gl, s);
      const amb = L.night > 0.5 ? [0.0012, 0.0018, 0.0036] : [0.10, 0.13, 0.17];
      this.p.shaft.use().tex('uDepth', 2, gl.TEXTURE_2D, main.depth).m4('uInvVP', invert(vp)).m4('uShadowM', this.shadowM).v3('uCam', v.eye).v3('uSunDir', L.sunDir).v3('uSunCol', L.sunCol).v3('uFogAmb', amb)
        .tex('uShadow', 0, gl.TEXTURE_2D, this.shadowTex).f('uDens', 0.009 * (o.haze ?? 1)).f('uMax', 46).f('uFrame', this.frameNo % 8);
      this.fullscreen();
      this.p.blur.use();
      for (const [a, b, x, y] of [[s, s2, 1, 0], [s2, s, 0, 1]] as const) { bindTarget(gl, b); this.p.blur.tex('uT', 2, gl.TEXTURE_2D, a.color).v2('uD', x / a.w, y / a.h); this.fullscreen(); }
    }
    let src: Target = main;
    this.p.down.use();
    this.mips.forEach((m, i) => { bindTarget(gl, m); this.p.down.tex('uT', 2, gl.TEXTURE_2D, src.color).v2('uPx', 1 / src.w, 1 / src.h).f('uFirst', i ? 0 : 1); this.fullscreen(); src = m; });
    const next = 1 - this.meterAt;
    bindTarget(gl, this.meters[next]);
    const ex = o.exposure ?? (L.night > 0.5 ? [0.3, 5.5] : [0.05, 2.4]);
    this.p.meter.use().tex('uT', 2, gl.TEXTURE_2D, this.mips[Math.min(3, this.mips.length - 1)].color).tex('uPrev', 3, gl.TEXTURE_2D, this.meters[this.meterAt].color).f('uRate', this.meterFresh ? 1 : 1 - Math.exp(-o.dt * 1.7)).f('uLo', ex[0]).f('uHi', ex[1]);
    this.fullscreen(); this.meterAt = next; this.meterFresh = false;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    this.p.up.use();
    for (let i = this.mips.length - 1; i > 0; i--) { bindTarget(gl, this.mips[i - 1]); this.p.up.tex('uT', 2, gl.TEXTURE_2D, this.mips[i].color).v2('uPx', 1 / this.mips[i].w, 1 / this.mips[i].h).f('uK', 0.85); this.fullscreen(); }
    gl.disable(gl.BLEND);
    bindTarget(gl, null, this.w, this.h);
    this.p.post.use().tex('uT', 2, gl.TEXTURE_2D, main.color).tex('uBloom', 3, gl.TEXTURE_2D, this.mips[0].color).tex('uShaft', 4, gl.TEXTURE_2D, this.shaft?.color ?? null).tex('uExp', 5, gl.TEXTURE_2D, this.meters[this.meterAt].color)
      .f('uBloomK', mix(0.022, 0.05, L.night)).f('uShaftOn', shaftOn ? 1 : 0).f('uTime', this.time).f('uFadeK', o.fade ?? 1).v3('uFadeC', o.fadeTo ?? [0, 0, 0]).f('uGain', o.gain ?? 1).f('uNight', L.night).f('uFocus', o.focus ?? 0);
    this.fullscreen();
    gl.bindVertexArray(null);
  }

  /** Forget past exposure, for a cut to a new view. */
  resetExposure() { this.meterFresh = true; }

  /** Photographs a room from its middle, for reflections. */
  captureRoom(r: RoomView, vis: number[]) {
    const gl = this.gl, n = this.q.cube, hdr = this.caps.hdr, levels = Math.log2(n) - 1;
    const mk = () => {
      const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
      gl.texStorage2D(gl.TEXTURE_CUBE_MAP, levels, hdr ? gl.RGBA16F : gl.RGBA8, n, n);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    const tmp = mk(), out = mk();
    if (!this.cubeDepth) {
      this.cubeDepth = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, this.cubeDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, n, n);
      this.cubeFb = gl.createFramebuffer();
    }
    const D: [V3, V3][] = [[[1, 0, 0], [0, -1, 0]], [[-1, 0, 0], [0, -1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, -1, 0]], [[0, 0, -1], [0, -1, 0]]];
    for (let i = 0; i < 6; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.cubeFb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.cubeDepth);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, tmp, 0);
      gl.viewport(0, 0, n, n); gl.clear(gl.DEPTH_BUFFER_BIT);
      const e = r.eye, vp = mulM(perspective(Math.PI / 2, 1, 0.1, 900), lookAt(e, [e[0] + D[i][0][0], e[1] + D[i][0][1], e[2] + D[i][0][2]], D[i][1]));
      this.world(vp, e, vis, { cubes: false, planar: null, planeY: 0, w: n, h: n });
    }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tmp); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    const p = this.p.cubemip.use().tex('uC', 7, gl.TEXTURE_CUBE_MAP, tmp);
    for (let l = 0; l < levels; l++) for (let i = 0; i < 6; i++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, out, l);
      gl.viewport(0, 0, n >> l, n >> l);
      p.i('uFace', i).f('uRough', Math.max(0.02, l / (levels - 1))).f('uLod', l ? Math.min(levels - 1, l * 0.8 + 0.6) : 0);
      this.fullscreen();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(tmp);
    if (r.cube) gl.deleteTexture(r.cube);
    r.cube = out;
  }
}
