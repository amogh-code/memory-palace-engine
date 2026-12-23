/** Thin WebGL2 layer: programs, textures, targets. */

export type GL = WebGL2RenderingContext;

export interface Caps { hdr: boolean; aniso: number; anisoExt: EXT_texture_filter_anisotropic | null; maxSamples: number; renderer: string }

export function openGL(canvas: HTMLCanvasElement): { gl: GL; caps: Caps } | null {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }) as GL | null;
  if (!gl) return null;
  const hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  const a = gl.getExtension('EXT_texture_filter_anisotropic');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    gl,
    caps: {
      hdr, anisoExt: a,
      aniso: a ? Math.min(8, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1,
      maxSamples: gl.getParameter(gl.MAX_SAMPLES),
      renderer: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown',
    },
  };
}

export class Program {
  readonly p: WebGLProgram;
  private loc = new Map<string, WebGLUniformLocation | null>();
  private vs: WebGLShader; private fs: WebGLShader;
  private checked = false;
  constructor(private gl: GL, readonly name: string, vs: string, fs: string, defs: string[] = []) {
    const head = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DArray;\nprecision highp sampler2DShadow;\nprecision highp sampler2D;\nprecision highp samplerCube;\n' + defs.map(d => `#define ${d}\n`).join('');
    const make = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, head + src); gl.compileShader(s); return s; };
    this.vs = make(gl.VERTEX_SHADER, vs); this.fs = make(gl.FRAGMENT_SHADER, fs);
    this.p = gl.createProgram()!;
    gl.attachShader(this.p, this.vs); gl.attachShader(this.p, this.fs);
    gl.linkProgram(this.p);
  }
  /** Status is read on first use, so drivers can compile many shaders side by side. */
  private check() {
    this.checked = true;
    const gl = this.gl;
    if (gl.getProgramParameter(this.p, gl.LINK_STATUS)) return;
    const log = [gl.getShaderInfoLog(this.vs), gl.getShaderInfoLog(this.fs), gl.getProgramInfoLog(this.p)].filter(Boolean).join('\n');
    throw new Error(`Shader "${this.name}" failed: ${log}`);
  }
  use() { if (!this.checked) this.check(); this.gl.useProgram(this.p); return this; }
  private at(n: string) {
    let l = this.loc.get(n);
    if (l === undefined) { l = this.gl.getUniformLocation(this.p, n); this.loc.set(n, l); }
    return l;
  }
  i(n: string, x: number) { this.gl.uniform1i(this.at(n), x); return this; }
  f(n: string, x: number) { this.gl.uniform1f(this.at(n), x); return this; }
  v2(n: string, x: number, y: number) { this.gl.uniform2f(this.at(n), x, y); return this; }
  v3(n: string, v: ArrayLike<number>) { this.gl.uniform3f(this.at(n), v[0], v[1], v[2]); return this; }
  v4(n: string, v: ArrayLike<number>) { this.gl.uniform4f(this.at(n), v[0], v[1], v[2], v[3]); return this; }
  v3s(n: string, v: Float32Array) { this.gl.uniform3fv(this.at(n), v); return this; }
  v4s(n: string, v: Float32Array) { this.gl.uniform4fv(this.at(n), v); return this; }
  m4(n: string, m: Float32Array) { this.gl.uniformMatrix4fv(this.at(n), false, m); return this; }
  tex(n: string, unit: number, target: number, t: WebGLTexture | null) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(target, t);
    this.gl.uniform1i(this.at(n), unit);
    return this;
  }
}

export interface Target { fb: WebGLFramebuffer; color: WebGLTexture | null; depth: WebGLTexture | null; w: number; h: number; ms?: { fb: WebGLFramebuffer; c: WebGLRenderbuffer; d: WebGLRenderbuffer } }

export interface TexOpts { filter?: number; min?: number; wrap?: number; mips?: boolean }

export function tex2D(gl: GL, w: number, h: number, internal: number, format: number, type: number, data: ArrayBufferView | null = null, o: TexOpts = {}): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.filter ?? gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.min ?? (o.mips ? gl.LINEAR_MIPMAP_LINEAR : o.filter ?? gl.LINEAR));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.wrap ?? gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.wrap ?? gl.CLAMP_TO_EDGE);
  if (o.mips) gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}

export function target(gl: GL, w: number, h: number, hdr: boolean, o: { depth?: boolean; samples?: number; mips?: boolean } = {}): Target {
  const fb = gl.createFramebuffer()!;
  const color = hdr ? tex2D(gl, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, { mips: o.mips }) : tex2D(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, { mips: o.mips });
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
  let depth: WebGLTexture | null = null;
  if (o.depth) {
    depth = tex2D(gl, w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null, { filter: gl.NEAREST });
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  }
  let ms: Target['ms'];
  if (o.samples && o.samples > 1) {
    const mf = gl.createFramebuffer()!, c = gl.createRenderbuffer()!, d = gl.createRenderbuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, mf);
    gl.bindRenderbuffer(gl.RENDERBUFFER, c);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, o.samples, hdr ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, o.samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) ms = { fb: mf, c, d };
    else { gl.deleteFramebuffer(mf); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d); }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, color, depth, w, h, ms };
}

export function freeTarget(gl: GL, t: Target | null) {
  if (!t) return;
  gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.color); gl.deleteTexture(t.depth);
  if (t.ms) { gl.deleteFramebuffer(t.ms.fb); gl.deleteRenderbuffer(t.ms.c); gl.deleteRenderbuffer(t.ms.d); }
}

export function bindTarget(gl: GL, t: Target | null, w?: number, h?: number) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? (t.ms ? t.ms.fb : t.fb) : null);
  gl.viewport(0, 0, w ?? t!.w, h ?? t!.h);
}

/** Copies a multisampled target into its textures. */
export function resolve(gl: GL, t: Target) {
  if (!t.ms) return;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.ms.fb);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fb);
  gl.blitFramebuffer(0, 0, t.w, t.h, 0, 0, t.w, t.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  if (t.depth) gl.blitFramebuffer(0, 0, t.w, t.h, 0, 0, t.w, t.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

export const FULLSCREEN_VS = `
out vec2 vUV;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUV = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;
