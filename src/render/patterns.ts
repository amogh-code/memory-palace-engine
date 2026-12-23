/**
 * Inlay patterns, drawn as masks. Red is the first colour, green the second,
 * blue is gold. The shader recolours them, so one pattern serves every room.
 */
import { Pat } from '../arch/surfaces';
import type { Caps, GL } from './gl';

type C = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const A = '#f00', B = '#0f0', G = '#00f', O = '#000';
const TAU = Math.PI * 2;

function poly(c: C, pts: [number, number][]) {
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
  c.closePath();
}
function star(c: C, x: number, y: number, r: number, n: number, inner: number, rot = 0) {
  const p: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) { const a = rot + (i / (n * 2)) * TAU, q = i % 2 ? r * inner : r; p.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
  poly(c, p);
}
function petal(c: C, x: number, y: number, a: number, r0: number, r1: number, w: number) {
  c.save(); c.translate(x, y); c.rotate(a);
  c.beginPath(); c.moveTo(r0, 0);
  c.bezierCurveTo(r0 + (r1 - r0) * 0.25, w, r0 + (r1 - r0) * 0.78, w * 0.95, r1, 0);
  c.bezierCurveTo(r0 + (r1 - r0) * 0.78, -w * 0.95, r0 + (r1 - r0) * 0.25, -w, r0, 0);
  c.closePath(); c.restore();
}
function flower(c: C, x: number, y: number, r: number, n: number, col = B, rot = 0) {
  for (let i = 0; i < n; i++) { petal(c, x, y, rot + (i / n) * TAU, r * 0.16, r, r * (2.1 / n)); c.fillStyle = col; c.fill(); }
  c.beginPath(); c.arc(x, y, r * 0.24, 0, TAU); c.fillStyle = G; c.fill();
}
function leaf(c: C, x: number, y: number, a: number, L: number, w: number, col = A) { petal(c, x, y, a, 0, L, w); c.fillStyle = col; c.fill(); }
function wrap(f: (dx: number, dy: number) => void) { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) f(i, j); }
function line(c: C, w: number, col: string, f: () => void) { c.lineWidth = w; c.strokeStyle = col; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath(); f(); c.stroke(); }

/** Each pattern draws on a unit square that repeats in both directions. */
const DRAW: Record<number, (c: C) => void> = {
  [Pat.star]: c => {
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) {
      const x = i / 2, y = j / 2;
      star(c, x, y, 0.262, 8, 0.765, Math.PI / 8 * 0); c.fillStyle = A; c.fill(); c.lineWidth = 0.007; c.strokeStyle = G; c.stroke();
      star(c, x, y, 0.15, 8, 0.765, 0); c.fillStyle = O; c.fill();
      star(c, x, y, 0.115, 8, 0.6, 0); c.fillStyle = B; c.fill();
    }
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { star(c, i / 2 + 0.25, j / 2 + 0.25, 0.07, 4, 0.42, 0); c.fillStyle = B; c.fill(); }
  },
  [Pat.hex]: c => {
    c.save(); c.scale(1, 1 / Math.sqrt(3));
    const h = Math.sqrt(3);
    for (const [x, y] of [[0, 0], [1, 0], [0, h], [1, h], [0.5, h / 2]] as const) {
      star(c, x, y, 0.49, 6, 0.577, Math.PI / 6); c.fillStyle = A; c.fill(); c.lineWidth = 0.012; c.strokeStyle = G; c.stroke();
      star(c, x, y, 0.25, 6, 1, 0); c.fillStyle = O; c.fill();
      star(c, x, y, 0.21, 6, 0.577, Math.PI / 6); c.fillStyle = B; c.fill();
      c.beginPath(); c.arc(x, y, 0.045, 0, TAU); c.fillStyle = G; c.fill();
    }
    c.restore();
  },
  [Pat.octagon]: c => {
    wrap((i, j) => {
      star(c, i, j, 0.2, 4, 1 / Math.SQRT2, 0); c.fillStyle = A; c.fill();
      star(c, i, j, 0.085, 4, 1 / Math.SQRT2, 0); c.fillStyle = B; c.fill();
    });
    star(c, 0.5, 0.5, 0.5, 8, 0.924, Math.PI / 8); c.lineWidth = 0.022; c.strokeStyle = A; c.stroke();
    star(c, 0.5, 0.5, 0.43, 8, 0.924, Math.PI / 8); c.lineWidth = 0.008; c.strokeStyle = G; c.stroke();
    star(c, 0.5, 0.5, 0.16, 8, 0.6, 0); c.fillStyle = A; c.fill();
    star(c, 0.5, 0.5, 0.085, 8, 0.6, 0); c.fillStyle = B; c.fill();
  },
  // A flowering plant under a small arch: the dado panel of a hundred Rajput rooms.
  [Pat.buta]: c => {
    line(c, 0.012, A, () => { c.moveTo(0, 0.045); c.lineTo(1, 0.045); c.moveTo(0, 0.965); c.lineTo(1, 0.965); });
    line(c, 0.006, G, () => { c.moveTo(0, 0.07); c.lineTo(1, 0.07); c.moveTo(0, 0.94); c.lineTo(1, 0.94); });
    line(c, 0.02, A, () => { c.moveTo(0.06, 0.9); c.lineTo(0.06, 0.36); c.bezierCurveTo(0.08, 0.24, 0.2, 0.26, 0.24, 0.2); c.bezierCurveTo(0.3, 0.13, 0.42, 0.18, 0.5, 0.105); c.bezierCurveTo(0.58, 0.18, 0.7, 0.13, 0.76, 0.2); c.bezierCurveTo(0.8, 0.26, 0.92, 0.24, 0.94, 0.36); c.lineTo(0.94, 0.9); c.closePath(); });
    line(c, 0.013, A, () => { c.moveTo(0.5, 0.86); c.lineTo(0.5, 0.36); c.moveTo(0.5, 0.74); c.bezierCurveTo(0.42, 0.68, 0.3, 0.66, 0.27, 0.52); c.moveTo(0.5, 0.74); c.bezierCurveTo(0.58, 0.68, 0.7, 0.66, 0.73, 0.52); c.moveTo(0.5, 0.58); c.bezierCurveTo(0.45, 0.52, 0.36, 0.5, 0.34, 0.4); c.moveTo(0.5, 0.58); c.bezierCurveTo(0.55, 0.52, 0.64, 0.5, 0.66, 0.4); });
    for (const s of [-1, 1]) {
      const a = (t: number) => (s < 0 ? Math.PI - t : t);
      leaf(c, 0.5, 0.84, a(-0.35), 0.25, 0.05); leaf(c, 0.5, 0.8, a(-0.95), 0.2, 0.04); leaf(c, 0.5 + s * 0.12, 0.67, a(0.35), 0.13, 0.03);
      leaf(c, 0.5 + s * 0.2, 0.6, a(-0.15), 0.12, 0.028); leaf(c, 0.5, 0.52, a(-1.05), 0.12, 0.028); leaf(c, 0.5, 0.44, a(-0.9), 0.11, 0.026);
      flower(c, 0.5 + s * 0.23, 0.5, 0.078, 6); flower(c, 0.5 + s * 0.16, 0.385, 0.06, 6);
    }
    flower(c, 0.5, 0.3, 0.115, 8);
    c.fillStyle = A; c.beginPath(); c.ellipse(0.5, 0.885, 0.2, 0.022, 0, 0, TAU); c.fill();
  },
  [Pat.vine]: c => {
    line(c, 0.05, A, () => { c.moveTo(-0.1, 0.05); c.lineTo(1.1, 0.05); c.moveTo(-0.1, 0.95); c.lineTo(1.1, 0.95); });
    line(c, 0.018, G, () => { c.moveTo(-0.1, 0.115); c.lineTo(1.1, 0.115); c.moveTo(-0.1, 0.885); c.lineTo(1.1, 0.885); });
    const y = (x: number) => 0.5 + 0.2 * Math.sin(x * TAU);
    line(c, 0.032, A, () => { for (let i = -10; i <= 70; i++) { const x = i / 60; if (i === -10) c.moveTo(x, y(x)); else c.lineTo(x, y(x)); } });
    for (const d of [-1, 0, 1]) {
      flower(c, 0.25 + d, 0.33, 0.165, 8); flower(c, 0.75 + d, 0.67, 0.165, 8);
      for (const [x, a, L] of [[0.05, 0.9, 0.2], [0.12, -0.9, 0.19], [0.42, -0.6, 0.2], [0.47, 0.75, 0.19], [0.56, -0.9, 0.2], [0.62, 0.95, 0.19], [0.92, 0.6, 0.2], [0.97, -0.75, 0.19]] as const) leaf(c, x + d, y(x), a, L, 0.05);
    }
  },
  [Pat.lahariya]: c => {
    const z = (o: number, w: number, col: string) => line(c, w, col, () => { for (let i = -1; i <= 5; i++) { const x = i / 4, y = o + (i % 2 ? 0.16 : 0); if (i < 0) c.moveTo(x, y); else c.lineTo(x, y); } });
    for (const k of [-1, 0, 1]) { z(k + 0.12, 0.14, A); z(k + 0.36, 0.05, B); z(k + 0.46, 0.012, G); z(k + 0.62, 0.14, A); z(k + 0.86, 0.05, B); z(k + 0.96, 0.012, G); }
  },
  [Pat.bandhani]: c => {
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) {
      const x = i / 4, y = j / 4 + (i % 2) / 8;
      const b = (i + j) % 2 ? A : B;
      c.beginPath(); c.arc(x, y, 0.036, 0, TAU); c.fillStyle = b; c.fill();
      c.beginPath(); c.arc(x, y, 0.014, 0, TAU); c.fillStyle = O; c.fill();
      for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; c.beginPath(); c.arc(x + Math.cos(a) * 0.08, y + Math.sin(a) * 0.08, 0.011, 0, TAU); c.fillStyle = A; c.fill(); }
    }
  },
  [Pat.lotus]: c => {
    const x = 0.5, y = 0.5;
    const ring = (r: number, w: number, col: string) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.lineWidth = w; c.strokeStyle = col; c.stroke(); };
    ring(0.475, 0.02, A); ring(0.45, 0.006, G);
    for (let i = 0; i < 32; i++) { petal(c, x, y, (i / 32) * TAU, 0.385, 0.44, 0.022); c.fillStyle = i % 2 ? B : A; c.fill(); }
    ring(0.375, 0.006, G);
    for (let i = 0; i < 16; i++) { petal(c, x, y, ((i + 0.5) / 16) * TAU, 0.2, 0.365, 0.052); c.fillStyle = B; c.fill(); }
    for (let i = 0; i < 16; i++) { petal(c, x, y, (i / 16) * TAU, 0.17, 0.345, 0.04); c.fillStyle = A; c.fill(); c.lineWidth = 0.004; c.strokeStyle = G; c.stroke(); }
    ring(0.165, 0.012, A);
    for (let i = 0; i < 8; i++) { petal(c, x, y, (i / 8) * TAU, 0.03, 0.15, 0.036); c.fillStyle = B; c.fill(); }
    for (let i = 0; i < 8; i++) { petal(c, x, y, ((i + 0.5) / 8) * TAU, 0.03, 0.115, 0.02); c.fillStyle = A; c.fill(); }
    c.beginPath(); c.arc(x, y, 0.034, 0, TAU); c.fillStyle = G; c.fill();
  },
  [Pat.flow]: c => {
    for (const d of [-1, 0, 1]) for (const [o, w, col] of [[0.1, 0.17, A], [0.36, 0.035, G], [0.52, 0.08, B]] as const) line(c, w, col, () => { c.moveTo(o + d, 0.02); c.lineTo(o + d + 0.36, 0.5); c.lineTo(o + d, 0.98); });
    c.fillStyle = O; c.fillRect(0, 0, 1, 0.07); c.fillRect(0, 0.93, 1, 0.07);
    c.fillStyle = A; c.fillRect(0, 0.015, 1, 0.03); c.fillRect(0, 0.955, 1, 0.03);
  },
  [Pat.bands]: c => {
    c.fillStyle = A; c.fillRect(0, 0, 1, 0.13); c.fillRect(0, 0.87, 1, 0.13);
    c.fillStyle = G; c.fillRect(0, 0.17, 1, 0.022); c.fillRect(0, 0.808, 1, 0.022);
    for (const x of [0, 0.5, 1]) { star(c, x, 0.5, 0.235, 4, 0.72, 0); c.fillStyle = B; c.fill(); star(c, x, 0.5, 0.1, 4, 0.72, 0); c.fillStyle = O; c.fill(); }
    for (const x of [0.25, 0.75]) { star(c, x, 0.5, 0.13, 8, 0.5, 0); c.fillStyle = A; c.fill(); }
  },
  [Pat.petals]: c => {
    for (let j = 4; j >= -1; j--) for (let i = -1; i <= 3; i++) {
      const x = i / 2 + (j % 2 ? 0.25 : 0), y = j / 4;
      const p = (s: number, col: string) => { c.beginPath(); c.moveTo(x, y + 0.25 * s + 0.02); c.bezierCurveTo(x + 0.3 * s, y + 0.1 * s, x + 0.24 * s, y - 0.2 * s, x, y - 0.27 * s); c.bezierCurveTo(x - 0.24 * s, y - 0.2 * s, x - 0.3 * s, y + 0.1 * s, x, y + 0.25 * s + 0.02); c.fillStyle = col; c.fill(); };
      p(1.04, G); p(0.97, A); p(0.74, O); p(0.42, B);
    }
  },
  [Pat.checker]: c => {
    c.fillStyle = A; c.fillRect(0, 0, 0.5, 0.5); c.fillRect(0.5, 0.5, 0.5, 0.5);
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) { star(c, i / 2, j / 2, 0.095, 4, 0.7072, 0); c.fillStyle = B; c.fill(); c.lineWidth = 0.008; c.strokeStyle = G; c.stroke(); }
  },
  // Ogee trellis with a flower in every cell.
  [Pat.trellis]: c => {
    const ogee = (x: number, y: number) => { c.moveTo(x, y - 0.5); c.bezierCurveTo(x + 0.06, y - 0.3, x + 0.5, y - 0.26, x + 0.5, y); c.bezierCurveTo(x + 0.5, y + 0.26, x + 0.06, y + 0.3, x, y + 0.5); c.bezierCurveTo(x - 0.06, y + 0.3, x - 0.5, y + 0.26, x - 0.5, y); c.bezierCurveTo(x - 0.5, y - 0.26, x - 0.06, y - 0.3, x, y - 0.5); };
    line(c, 0.034, A, () => { ogee(0.5, 0.5); });
    for (const [x, y] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      flower(c, x, y - 0.05, 0.135, 8);
      line(c, 0.02, A, () => { c.moveTo(x, y + 0.08); c.lineTo(x, y + 0.27); });
      leaf(c, x, y + 0.2, -0.5, 0.17, 0.035); leaf(c, x, y + 0.2, Math.PI + 0.5, 0.17, 0.035); leaf(c, x, y - 0.17, -Math.PI / 2, 0.13, 0.03);
    }
  },
  // Carved screens: white is stone.
  [Pat.jaaliStar]: c => {
    for (let j = 0; j <= 1; j++) for (let i = 0; i <= 1; i++) { star(c, i, j, 0.52, 8, 0.765, 0); c.lineWidth = 0.075; c.strokeStyle = '#fff'; c.stroke(); star(c, i, j, 0.2, 8, 0.765, Math.PI / 8); c.lineWidth = 0.055; c.stroke(); line(c, 0.05, '#fff', () => { for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + Math.PI / 8; c.moveTo(i + Math.cos(a) * 0.19, j + Math.sin(a) * 0.19); c.lineTo(i + Math.cos(a) * 0.4, j + Math.sin(a) * 0.4); } }); }
    star(c, 0.5, 0.5, 0.14, 4, 0.7072, Math.PI / 4); c.lineWidth = 0.05; c.strokeStyle = '#fff'; c.stroke();
    line(c, 0.05, '#fff', () => { c.moveTo(0.5, 0); c.lineTo(0.5, 0.4); c.moveTo(0.5, 0.6); c.lineTo(0.5, 1); c.moveTo(0, 0.5); c.lineTo(0.4, 0.5); c.moveTo(0.6, 0.5); c.lineTo(1, 0.5); });
  },
  [Pat.jaaliHex]: c => {
    // Two hexagon rows per tile, squeezed a little to repeat on a square.
    const s = 0.5, w = '#fff';
    c.save(); c.scale(1, 2 / Math.sqrt(3) * (Math.sqrt(3) / 2));
    for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) {
      const x = i * s + (j % 2 ? s / 2 : 0), y = j * 0.5;
      star(c, x, y, 0.3, 6, 0.93, Math.PI / 6); c.lineWidth = 0.06; c.strokeStyle = w; c.stroke();
      star(c, x, y, 0.12, 6, 0.6, Math.PI / 6); c.fillStyle = w; c.fill();
      line(c, 0.036, w, () => { for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + Math.PI / 6; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 0.29, y + Math.sin(a) * 0.29); } });
    }
    c.restore();
  },
};

export const PATTERN_LAYERS = 15;

export function patternArray(gl: GL, caps: Caps, S = 512): WebGLTexture {
  const canvas: HTMLCanvasElement | OffscreenCanvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(S, S) : Object.assign(document.createElement('canvas'), { width: S, height: S });
  const c = canvas.getContext('2d', { willReadFrequently: true }) as C;
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(S) + 1 | 0, gl.RGBA8, S, S, PATTERN_LAYERS);
  for (let i = 0; i < PATTERN_LAYERS; i++) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = O; c.fillRect(0, 0, S, S);
    c.save(); c.scale(S, S); DRAW[i]?.(c); c.restore();
    const img = c.getImageData(0, 0, S, S);
    if (i === Pat.jaaliStar || i === Pat.jaaliHex) toDistance(img.data, S);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(img.data.buffer));
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  if (caps.anisoExt) gl.texParameterf(gl.TEXTURE_2D_ARRAY, caps.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, caps.aniso);
  return t;
}

/** Replaces a stone/hole mask with the signed distance to its edge: 0.5 is the edge, 1 is deep in stone. */
function toDistance(d: Uint8ClampedArray, S: number) {
  const R = S * 0.12, on = (x: number, y: number) => d[(((y % S) + S) % S * S + ((x % S) + S) % S) * 4] > 127;
  const inf = 1e9;
  const edt = (want: boolean) => {
    // Two-pass chamfer over a tile padded so the result still repeats.
    const P = Math.ceil(R) + 2, N = S + 2 * P, f = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f[y * N + x] = on(x - P, y - P) === want ? inf : 0;
    const a = 1, b = Math.SQRT2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x; if (x) f[k] = Math.min(f[k], f[k - 1] + a); if (y) { f[k] = Math.min(f[k], f[k - N] + a); if (x) f[k] = Math.min(f[k], f[k - N - 1] + b); if (x < N - 1) f[k] = Math.min(f[k], f[k - N + 1] + b); } }
    for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) { const k = y * N + x; if (x < N - 1) f[k] = Math.min(f[k], f[k + 1] + a); if (y < N - 1) { f[k] = Math.min(f[k], f[k + N] + a); if (x < N - 1) f[k] = Math.min(f[k], f[k + N + 1] + b); if (x) f[k] = Math.min(f[k], f[k + N - 1] + b); } }
    return (x: number, y: number) => f[(y + P) * N + x + P];
  };
  const inside = edt(true), outside = edt(false);
  const out = new Uint8ClampedArray(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) out[y * S + x] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (on(x, y) ? inside(x, y) - 0.5 : 0.5 - outside(x, y)) / R));
  for (let i = 0; i < S * S; i++) { d[i * 4] = out[i]; d[i * 4 + 1] = d[i * 4 + 2] = 0; d[i * 4 + 3] = 255; }
}
