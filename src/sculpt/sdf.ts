/**
 * Sculpting with distance. A shape is a function that says how far a point is
 * from its surface; shapes are joined, softened, bent and cut by arithmetic.
 * Each carries a colour and a finish. The mesher then walks the surface.
 */
import { clamp, hex, mix, type V3 } from '../core/math';

/** Finishes, as numbered in the sculpture shader. */
export const F = { glaze: 0, bronze: 1, gold: 2, marble: 3, clay: 4, glow: 5, glass: 6, wood: 7, cloth: 8, leaf: 9 } as const;
export interface Mat { c: V3; f: number }
export interface Shape { d: (x: number, y: number, z: number) => number; m: (x: number, y: number, z: number) => Mat; /** Bounding sphere. */ b: [number, number, number, number] }

export const mat = (c: string, f: number = F.glaze): Mat => ({ c: hex(c), f });
const mk = (d: Shape['d'], m: Mat, b: Shape['b']): Shape => ({ d, m: () => m, b });
const len2 = (x: number, y: number) => Math.sqrt(x * x + y * y), len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

export const ball = (r: number, m: Mat) => mk((x, y, z) => len3(x, y, z) - r, m, [0, 0, 0, r]);
/** Ellipsoid (first-order distance). */
export const egg = (a: number, b: number, c: number, m: Mat) => mk((x, y, z) => { const k0 = len3(x / a, y / b, z / c), k1 = len3(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1; }, m, [0, 0, 0, Math.max(a, b, c)]);
export const box = (a0: number, b0: number, c0: number, r: number, m: Mat, a = Math.max(a0, THIN * 0.8), b = Math.max(b0, THIN * 0.8), c = Math.max(c0, THIN * 0.8)) => mk((x, y, z) => { const X = Math.abs(x) - a + r, Y = Math.abs(y) - b + r, Z = Math.abs(z) - c + r; return len3(Math.max(X, 0), Math.max(Y, 0), Math.max(Z, 0)) + Math.min(Math.max(X, Y, Z), 0) - r; }, m, [0, 0, 0, len3(a, b, c)]);
/** Upright cylinder, half-height h, edge rounding e. */
export const cyl = (r: number, h: number, e: number, m: Mat) => mk((x, y, z) => { const X = len2(x, z) - r + e, Y = Math.abs(y) - h + e; return Math.min(Math.max(X, Y), 0) + len2(Math.max(X, 0), Math.max(Y, 0)) - e; }, m, [0, 0, 0, len2(r, h)]);
/** Nothing is modelled thinner than this, so nothing falls between the cells of the mesher. */
const THIN = 0.0125;
export const ring = (R: number, r0: number, m: Mat, r = Math.max(r0, THIN)) => mk((x, y, z) => len2(len2(x, z) - R, y) - r, m, [0, 0, 0, R + r]);
/** Tapered rod from a to b. */
export const rod = (a: V3, b: V3, ra: number, rb: number, m: Mat) => {
  const r0 = Math.max(ra, THIN), r1 = Math.max(rb, THIN * 0.7);
  const X = b[0] - a[0], Y = b[1] - a[1], Z = b[2] - a[2], L = X * X + Y * Y + Z * Z || 1e-9;
  return mk((x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * X + py * Y + pz * Z) / L, 0, 1); return len3(px - X * t, py - Y * t, pz - Z * t) - mix(r0, r1, t); }, m, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.sqrt(L) / 2 + Math.max(r0, r1)]);
};
/** Rod through many points, softly joined. */
export const path = (pts: V3[], r: number | ((t: number) => number), m: Mat, k = 0.01) => {
  const R = typeof r === 'number' ? () => r : r, n = pts.length - 1;
  return join(k, ...pts.slice(1).map((p, i) => rod(pts[i], p, R(i / n), R((i + 1) / n), m)));
};
/** Turned on a lathe: [radius, height] outline, closed to the axis. */
export const turn = (pts: [number, number][], m: Mat, round = 0) => {
  const P: [number, number][] = [[0, pts[0][1]], ...pts, [0, pts[pts.length - 1][1]]], n = P.length;
  let R = 0; for (const p of P) R = Math.max(R, len2(p[0], p[1]));
  return mk((x, y, z) => {
    const r = len2(x, z); let d = Infinity, inside = false;
    for (let i = 0; i < n - 1; i++) {
      const [ax, ay] = P[i], [bx, by] = P[i + 1], ex = bx - ax, ey = by - ay, wx = r - ax, wy = y - ay, L = ex * ex + ey * ey;
      const t = L ? clamp((wx * ex + wy * ey) / L, 0, 1) : 0, qx = wx - ex * t, qy = wy - ey * t; d = Math.min(d, qx * qx + qy * qy);
      if ((ay > y) !== (by > y) && r < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return (inside ? -1 : 1) * Math.sqrt(d) - round;
  }, m, [0, 0, 0, R + round]);
};
/** Flat outline pushed out to half-depth h. */
export const cut = (pts: [number, number][], h: number, m: Mat, round = 0.01) => {
  const n = pts.length; let R = 0; for (const p of pts) R = Math.max(R, len2(p[0], p[1]));
  return mk((x, y, z) => {
    let d = Infinity, inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[j], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-9), 0, 1), qx = wx - ex * t, qy = wy - ey * t;
      d = Math.min(d, qx * qx + qy * qy);
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    const a = (inside ? -1 : 1) * Math.sqrt(d) + round, b = Math.abs(z) - h + round;
    return Math.min(Math.max(a, b), 0) + len2(Math.max(a, 0), Math.max(b, 0)) - round;
  }, m, [0, 0, 0, len2(R, h)]);
};

export const at = (x: number, y: number, z: number, s: Shape): Shape => ({ d: (a, b, c) => s.d(a - x, b - y, c - z), m: (a, b, c) => s.m(a - x, b - y, c - z), b: [s.b[0] + x, s.b[1] + y, s.b[2] + z, s.b[3]] });
const turnBy = (ax: 0 | 1 | 2, a: number, s: Shape): Shape => {
  const c = Math.cos(a), n = Math.sin(a), i = (ax + 1) % 3, j = (ax + 2) % 3;
  const f = (x: number, y: number, z: number): V3 => { const p: V3 = [x, y, z], u = p[i], v = p[j]; p[i] = u * c + v * n; p[j] = v * c - u * n; return p; };
  const g = [s.b[0], s.b[1], s.b[2]], u = g[i], v = g[j]; g[i] = u * c - v * n; g[j] = v * c + u * n;
  return { d: (x, y, z) => { const p = f(x, y, z); return s.d(p[0], p[1], p[2]); }, m: (x, y, z) => { const p = f(x, y, z); return s.m(p[0], p[1], p[2]); }, b: [g[0], g[1], g[2], s.b[3]] };
};
export const rx = (a: number, s: Shape) => turnBy(0, a, s);
export const ry = (a: number, s: Shape) => turnBy(1, a, s);
export const rz = (a: number, s: Shape) => turnBy(2, a, s);
export const grow = (k: number, s: Shape): Shape => ({ d: (x, y, z) => s.d(x / k, y / k, z / k) * k, m: (x, y, z) => s.m(x / k, y / k, z / k), b: [s.b[0] * k, s.b[1] * k, s.b[2] * k, s.b[3] * k] });
export const stretch = (a: number, b: number, c: number, s: Shape): Shape => { const k = Math.min(a, b, c), q = Math.max(a, b, c); return { d: (x, y, z) => s.d(x / a, y / b, z / c) * k, m: (x, y, z) => s.m(x / a, y / b, z / c), b: [s.b[0] * a, s.b[1] * b, s.b[2] * c, s.b[3] * q] }; };
/** Both sides of the x = 0 plane at once. */
export const twin = (s: Shape): Shape => ({ d: (x, y, z) => s.d(Math.abs(x), y, z), m: (x, y, z) => s.m(Math.abs(x), y, z), b: [0, s.b[1], s.b[2], s.b[3] + Math.abs(s.b[0])] });
/** n copies round the y axis. */
export const wheel = (n: number, s: Shape): Shape => {
  const q = (Math.PI * 2) / n, f = (x: number, z: number): [number, number] => { const r = len2(x, z), a = Math.atan2(z, x), b = a - q * Math.round(a / q); return [r * Math.cos(b), r * Math.sin(b)]; };
  return { d: (x, y, z) => { const p = f(x, z); return s.d(p[0], y, p[1]); }, m: (x, y, z) => { const p = f(x, z); return s.m(p[0], y, p[1]); }, b: [0, s.b[1], 0, s.b[3] + len2(s.b[0], s.b[2])] };
};
export const shell = (t: number, s: Shape): Shape => ({ ...s, d: (x, y, z) => Math.abs(s.d(x, y, z)) - t, b: [s.b[0], s.b[1], s.b[2], s.b[3] + t] });
/** Surface ripples. `f` is added to the distance and must be gentle. */
export const ripple = (f: (x: number, y: number, z: number) => number, s: Shape, k = 0.8): Shape => ({ ...s, d: (x, y, z) => { const q = s.d(x, y, z); return q > 0.15 ? q * k : (q + f(x, y, z)) * k; } });
export const paint = (f: (x: number, y: number, z: number, m: Mat) => Mat, s: Shape): Shape => ({ ...s, m: (x, y, z) => f(x, y, z, s.m(x, y, z)) });
/** Twist about y, in turns per unit. */
export const twist = (k: number, s: Shape, slow = 0.75): Shape => { const f = (x: number, y: number, z: number): V3 => { const a = k * y * Math.PI * 2, c = Math.cos(a), n = Math.sin(a); return [x * c - z * n, y, x * n + z * c]; }; return { d: (x, y, z) => { const p = f(x, y, z); return s.d(p[0], p[1], p[2]) * slow; }, m: (x, y, z) => { const p = f(x, y, z); return s.m(p[0], p[1], p[2]); }, b: [0, s.b[1], 0, s.b[3] + len2(s.b[0], s.b[2])] }; };

function around(ss: Shape[]): Shape['b'] {
  let [x, y, z, r] = ss[0].b;
  for (const s of ss.slice(1)) { const [a, b, c, q] = s.b, d = len3(a - x, b - y, c - z); if (d + q <= r) continue; if (d + r <= q) { x = a; y = b; z = c; r = q; continue; } const R = (d + r + q) / 2, t = (R - r) / (d || 1); x += (a - x) * t; y += (b - y) * t; z += (c - z) * t; r = R; }
  return [x, y, z, r];
}
/** Joins shapes; k is how softly they melt together. Far shapes are judged by their bounds only. */
export function join(k: number, ...ss: Shape[]): Shape {
  const B = ss.map(s => s.b), n = ss.length;
  return {
    d: (x, y, z) => {
      let d = Infinity;
      for (let i = 0; i < n; i++) {
        const b = B[i], far = len3(x - b[0], y - b[1], z - b[2]) - b[3];
        if (far > d + k && far > 0.02) continue;
        const q = far > 0.35 ? far + 0.02 : ss[i].d(x, y, z);
        if (k > 0) { const h = Math.max(k - Math.abs(d - q), 0) / k; d = Math.min(d, q) - (d === Infinity ? 0 : h * h * k * 0.25); } else d = Math.min(d, q);
      }
      return d;
    },
    m: (x, y, z) => { let best = 0, d = Infinity; for (let i = 0; i < n; i++) { const q = ss[i].d(x, y, z); if (q < d) { d = q; best = i; } } return ss[best].m(x, y, z); },
    b: around(ss),
  };
}
export const all = (...ss: Shape[]) => join(0, ...ss);
export const minus = (a: Shape, b: Shape, k = 0): Shape => ({ ...a, d: (x, y, z) => { const p = a.d(x, y, z), q = -b.d(x, y, z); if (k <= 0) return Math.max(p, q); const h = Math.max(k - Math.abs(p - q), 0) / k; return Math.max(p, q) + h * h * k * 0.25; } });
export const both = (a: Shape, b: Shape): Shape => ({ ...a, d: (x, y, z) => Math.max(a.d(x, y, z), b.d(x, y, z)), b: a.b[3] < b.b[3] ? a.b : b.b });
export const above = (y0: number, s: Shape): Shape => ({ ...s, d: (x, y, z) => Math.max(s.d(x, y, z), y0 - y) });
export const under = (y0: number, s: Shape): Shape => ({ ...s, d: (x, y, z) => Math.max(s.d(x, y, z), y - y0) });

export interface Raw { pos: Float32Array; nrm: Float32Array; col: Uint8Array; ao: Uint8Array; index: Uint32Array; lo: V3; hi: V3 }

/** Naive surface nets on a sparse grid, then a few Newton steps to pull vertices onto the true surface. */
export function meshShape(s: Shape, n = 56): Raw {
  const [cx, cy, cz, R0] = s.b, R = R0 * 1.03 + 0.01, h = (2 * R) / n, N = n + 1, B = 8, nb = Math.ceil(n / B);
  const ox = cx - R, oy = cy - R, oz = cz - R, val = new Float32Array(N * N * N).fill(1e3), live: number[] = [];
  const id = (i: number, j: number, k: number) => (k * N + j) * N + i;
  for (let c = 0; c < nb; c++) for (let b = 0; b < nb; b++) for (let a = 0; a < nb; a++) {
    const mx = ox + (a + 0.5) * B * h, my = oy + (b + 0.5) * B * h, mz = oz + (c + 0.5) * B * h;
    // A distance below the block's half-diagonal means the surface may pass through it. The margin forgives inexact shapes.
    if (Math.abs(s.d(mx, my, mz)) > B * h * 0.5 * 1.7321 * 1.35 + 0.01) continue;
    live.push(a, b, c);
    for (let k = c * B; k <= Math.min(n, c * B + B); k++) for (let j = b * B; j <= Math.min(n, b * B + B); j++) for (let i = a * B; i <= Math.min(n, a * B + B); i++) { const q = id(i, j, k); if (val[q] === 1e3) val[q] = s.d(ox + i * h, oy + j * h, oz + k * h); }
  }
  const vid = new Int32Array(N * N * N).fill(-1), P: number[] = [], I: number[] = [];
  const e = h * 0.35, g = (x: number, y: number, z: number): V3 => [s.d(x + e, y, z) - s.d(x - e, y, z), s.d(x, y + e, z) - s.d(x, y - e, z), s.d(x, y, z + e) - s.d(x, y, z - e)];
  for (let q = 0; q < live.length; q += 3) {
    const [a, b, c] = [live[q], live[q + 1], live[q + 2]];
    for (let k = c * B; k < Math.min(n, c * B + B); k++) for (let j = b * B; j < Math.min(n, b * B + B); j++) for (let i = a * B; i < Math.min(n, a * B + B); i++) {
      let mask = 0; const v: number[] = [];
      for (let t = 0; t < 8; t++) { const f = val[id(i + (t & 1), j + ((t >> 1) & 1), k + (t >> 2))]; v.push(f); if (f < 0) mask |= 1 << t; }
      if (mask === 0 || mask === 255) continue;
      let x = 0, y = 0, z = 0, m = 0;
      for (const [p, r] of EDGE) { const A = v[p], C = v[r]; if ((A < 0) === (C < 0)) continue; const t = A / (A - C); x += mix(p & 1, r & 1, t); y += mix((p >> 1) & 1, (r >> 1) & 1, t); z += mix(p >> 2, r >> 2, t); m++; }
      let X = ox + (i + x / m) * h, Y = oy + (j + y / m) * h, Z = oz + (k + z / m) * h;
      for (let it = 0; it < 2; it++) { const d = s.d(X, Y, Z), G = g(X, Y, Z), l = len3(...G) || 1, st = clamp(d, -h * 0.5, h * 0.5); X -= (G[0] / l) * st; Y -= (G[1] / l) * st; Z -= (G[2] / l) * st; }
      vid[id(i, j, k)] = P.length / 3; P.push(X, Y, Z);
    }
  }
  for (let q = 0; q < live.length; q += 3) {
    const [a, b, c] = [live[q], live[q + 1], live[q + 2]];
    for (let k = c * B; k < Math.min(n, c * B + B); k++) for (let j = b * B; j < Math.min(n, b * B + B); j++) for (let i = a * B; i < Math.min(n, a * B + B); i++) {
      const v0 = val[id(i, j, k)] < 0;
      const quad = (p: number, r: number, t: number, u: number, f: boolean) => { if (p < 0 || r < 0 || t < 0 || u < 0) return; if (f) I.push(p, r, t, p, t, u); else I.push(p, t, r, p, u, t); };
      if (j && k && v0 !== val[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], v0);
      if (i && k && v0 !== val[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], v0);
      if (i && j && v0 !== val[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], v0);
    }
  }
  const nv = P.length / 3, nrm = new Float32Array(nv * 3), col = new Uint8Array(nv * 4), ao = new Uint8Array(nv), lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  for (let v = 0; v < nv; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], G = g(x, y, z), l = len3(...G) || 1, nx = G[0] / l, ny = G[1] / l, nz = G[2] / l;
    nrm[v * 3] = nx; nrm[v * 3 + 1] = ny; nrm[v * 3 + 2] = nz;
    let o = 0, w = 1; for (const t of [0.03, 0.08, 0.17, 0.3]) { o += w * Math.max(0, t * R0 * 1.4 - s.d(x + nx * t * R0 * 1.4, y + ny * t * R0 * 1.4, z + nz * t * R0 * 1.4)) / (t * R0 * 1.4); w *= 0.75; }
    ao[v] = clamp(127 * (1 - o * 0.42), 12, 127);
    // Average the colour over the patch this point stands for, so painted edges are smooth.
    const m = s.m(x - nx * 0.002, y - ny * 0.002, z - nz * 0.002), ax = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [0, -nz, ny], al = (h * 0.55) / (len3(ax[0], ax[1], ax[2]) || 1), tx = ax[0] * al, ty = ax[1] * al, tz = ax[2] * al, bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx, sum = [m.c[0] * 2, m.c[1] * 2, m.c[2] * 2];
    for (const [p, q] of RING) { const k = s.m(x + tx * p + bx * q - nx * 0.002, y + ty * p + by * q - ny * 0.002, z + tz * p + bz * q - nz * 0.002); for (let c = 0; c < 3; c++) sum[c] += k.c[c]; }
    for (let c = 0; c < 3; c++) col[v * 4 + c] = clamp(Math.sqrt(sum[c] / 8) * 255, 0, 255); col[v * 4 + 3] = m.f;
    lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); lo[2] = Math.min(lo[2], z); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); hi[2] = Math.max(hi[2], z);
  }
  return { pos: new Float32Array(P), nrm, col, ao, index: new Uint32Array(I), lo, hi };
}
const RING: [number, number][] = [[1, 0], [0.5, 0.87], [-0.5, 0.87], [-1, 0], [-0.5, -0.87], [0.5, -0.87]];
const EDGE: [number, number][] = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
