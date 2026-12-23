/** Architectural parts: cusped arches, walls with openings, columns, domes, stairs, parapets. */
import { clamp, mix, type V2, type V3 } from '../core/math';
import { curve, outline, type Kit } from '../geom/kit';
import type { RoomSkin } from './surfaces';

export interface ArchPt { x: number; y: number; nx: number; ny: number; s: number }

/**
 * Multifoil arch, drawn from the left springing point over to the right.
 * A pointed four-centred curve carries `foils` scallops whose cusps point into the opening.
 */
export function archCurve(a: number, rise: number, foils: number, amp: number, tip = 0.05, K = 7): ArchPt[] {
  const M = 320, X: number[] = [], Y: number[] = [], S: number[] = [0];
  for (let i = 0; i <= M; i++) {
    const x = -a * Math.cos((Math.PI * i) / M), u = Math.abs(x / a);
    X.push(x);
    Y.push(rise * Math.sqrt(Math.max(0, 1 - Math.pow(u, 1.28))) + tip * Math.exp(-Math.pow(x / (0.09 * a), 2)));
    if (i) S.push(S[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]));
  }
  const total = S[M];
  const at = (s: number): [number, number, number, number] => {
    let lo = 0, hi = M;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const t = (s - S[lo]) / (S[hi] - S[lo] || 1), dx = X[hi] - X[lo], dy = Y[hi] - Y[lo], l = Math.hypot(dx, dy) || 1;
    return [mix(X[lo], X[hi], t), mix(Y[lo], Y[hi], t), -dy / l, dx / l];
  };
  if (foils <= 1) {
    const n = 26, pts: V2[] = [];
    for (let i = 0; i <= n; i++) { const p = at((total * i) / n); pts.push([p[0], p[1]]); }
    return withNormals(pts);
  }
  const out: ArchPt[] = [];
  let s0 = 0;
  for (let f = 0; f < foils; f++) {
    const pts: V2[] = [];
    for (let i = 0; i <= K; i++) {
      const t = i / K, p = at(clamp(((f + t) / foils) * total, 0, total));
      const h = amp * Math.pow(Math.max(0, 1 - Math.pow(2 * t - 1, 2)), 0.62);
      pts.push([p[0] + p[2] * h, p[1] + p[3] * h]);
    }
    const seg = withNormals(pts);
    for (const q of seg) out.push({ ...q, s: q.s + s0 });
    s0 = out[out.length - 1].s;
  }
  return out;
}

function withNormals(pts: V2[]): ArchPt[] {
  let s = 0;
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    return { x: p[0], y: p[1], nx: dy / l, ny: -dx / l, s };
  });
}

/** Fills the wall between an arch and the rectangle round it. */
export function spandrel(kit: Kit, c: ArchPt[], cx: number, sy: number, x0: number, x1: number, y1: number, z: number, surf: number, face: 1 | -1 = 1, uv?: (x: number, y: number) => V2) {
  const cols: { i: V2; o: V2; side: number }[] = [];
  for (const p of c) {
    const dx = p.x, dy = Math.max(p.y, 0);
    const tx = dx < 0 ? (x0 - cx) / dx : dx > 0 ? (x1 - cx) / dx : Infinity;
    const ty = dy > 1e-6 ? (y1 - sy) / dy : Infinity;
    const t = Math.min(tx, ty);
    cols.push({ i: [cx + p.x, sy + p.y], o: [cx + dx * t, sy + dy * t], side: ty < tx ? 1 : dx < 0 ? 0 : 2 });
  }
  const full: typeof cols = [];
  cols.forEach((q, k) => {
    const prev = cols[k - 1];
    if (prev && prev.side !== q.side) {
      const corner: V2 = prev.side === 0 || q.side === 0 ? [x0, y1] : [x1, y1];
      full.push({ i: [(prev.i[0] + q.i[0]) / 2, (prev.i[1] + q.i[1]) / 2], o: corner, side: 1 });
    }
    full.push(q);
  });
  const UV = uv ?? ((x: number, y: number): V2 => [x, y]);
  return kit.grid(full.length - 1, 1, (_u, _v, i, j) => {
    const q = j ? full[i].o : full[i].i;
    return { p: [q[0], q[1], z], n: [0, 0, face], uv: UV(q[0], q[1]) };
  }, surf);
}

/** The underside of an arch. */
export function intrados(kit: Kit, c: ArchPt[], cx: number, sy: number, z0: number, z1: number, surf: number) {
  return kit.grid(c.length - 1, 1, (_u, _v, i, j) => ({
    p: [cx + c[i].x, sy + c[i].y, j ? z1 : z0], n: [c[i].nx, c[i].ny, 0], uv: [c[i].s, j ? Math.abs(z1 - z0) : 0],
  }), surf);
}

export interface Opening {
  kind: 'door' | 'niche' | 'window';
  x: number; w: number; a: number; sill: number; spring: number; rise: number; top: number;
  foils: number; amp: number; depth: number;
  back?: number; jaali?: number; frame?: number;
}

export const DOOR = { a: 0.98, spring: 2.05, rise: 0.92, top: 3.42, w: 2.72, foils: 9, amp: 0.1 };

export const door = (x: number, depth: number): Opening => ({ kind: 'door', x, sill: 0, depth, ...DOOR });
export const niche = (x: number, s = 1, sill = 0.86, depth = 0.68): Opening => ({
  kind: 'niche', x, a: 0.86 * s, w: 2.3 * s, sill, spring: sill + 1.12 * s, rise: 0.62 * s, top: sill + 2.12 * s, foils: 7, amp: 0.075 * s, depth,
});
export const jharokha = (x: number, s = 1, sill = 0.72, depth = 0.8): Opening => ({
  kind: 'window', x, a: 0.72 * s, w: 1.92 * s, sill, spring: sill + 1.42 * s, rise: 0.6 * s, top: sill + 2.32 * s, foils: 7, amp: 0.065 * s, depth,
});

const FRAME_PROFILE: V2[] = [[0.06, 0], [0.06, 0.03], [0.035, 0.05], [0.0, 0.055], [-0.03, 0.04], [-0.05, 0.0]];

export const DADO = 0.86;
const FRIEZE = 0.52;
const CORNICE = 0.24;

/** One wall in its own frame: x runs along it, y is up, z points into the room. */
export function wall(kit: Kit, L: number, H: number, sk: RoomSkin, ops: Opening[], o: { frieze?: boolean; field?: number; dado?: boolean; cornice?: boolean } = {}) {
  const field = o.field ?? sk.wall;
  const yF = o.frieze === false ? H : H - CORNICE - FRIEZE;
  const bands: [number, number, number][] = [];
  if (o.dado === false) bands.push([0, yF, field]); else bands.push([0, DADO, sk.dado], [DADO, yF, field]);
  if (o.frieze !== false) bands.push([yF, H - CORNICE, sk.frieze], [H - CORNICE, H, sk.trim]);
  const sorted = ops.slice().sort((a, b) => a.x - b.x);
  const fill = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 < 1e-3) return;
    for (const [a, b, s] of bands) {
      const lo = Math.max(a, y0), hi = Math.min(b, y1);
      if (hi - lo > 1e-3) kit.quad([x0, lo, 0], [x1, lo, 0], [x1, hi, 0], [x0, hi, 0], s, [x0, lo - a]);
    }
  };
  let x = 0;
  for (const p of sorted) {
    fill(x, p.x - p.w / 2, 0, H);
    fill(p.x - p.w / 2, p.x + p.w / 2, 0, p.sill);
    fill(p.x - p.w / 2, p.x + p.w / 2, p.top, H);
    opening(kit, p, sk);
    x = p.x + p.w / 2;
  }
  fill(x, L, 0, H);
  // Rails, broken where an opening passes through them.
  const gaps = (y: number) => {
    const runs: [number, number][] = [];
    let a = 0;
    for (const p of sorted) if (p.sill < y && p.top > y) { runs.push([a, p.x - p.w / 2 - 0.05]); a = p.x + p.w / 2 + 0.05; }
    runs.push([a, L]);
    return runs.filter(r => r[1] - r[0] > 0.12);
  };
  const rail = (y: number, prof: V2[], s: number) => gaps(y).forEach(([a, b]) => kit.sweep([[a, y, 0], [b, y, 0]], [0, 1, 0], prof, s, { side: -1, density: 4 }));
  if (o.dado !== false) {
    rail(0.001, [[0.045, 0], [0.045, 0.13], [0.02, 0.17], [0, 0.17]], sk.trim);
    rail(DADO - 0.05, [[0, 0], [0.03, 0.015], [0.065, 0.05], [0.065, 0.085], [0.03, 0.105], [0, 0.11]], sk.trim);
  }
  if (o.frieze !== false) rail(yF - 0.03, [[0, 0], [0.03, 0.0], [0.05, 0.025], [0.03, 0.05], [0, 0.055]], sk.gold);
  if (o.cornice !== false) kit.sweep([[0, H - CORNICE, 0], [L, H - CORNICE, 0]], [0, 1, 0], [[0, 0], [0.04, 0], [0.05, 0.04], ...curve([0.06, 0.05], [0.2, 0.17], 0.22, 5), [0.22, 0.19], [0.22, CORNICE]], sk.trim, { side: -1, density: 4 });
}

/** Cuts one arched opening into a wall: frame, reveals, and whatever is behind it. */
export function opening(kit: Kit, p: Opening, sk: RoomSkin) {
  const c = archCurve(p.a, p.rise, p.foils, p.amp);
  if (p.kind !== 'niche') kit.marks.push({ m: kit.m, o: p });
  const { x, a, w, sill, spring, top, depth: d } = p, h = w / 2;
  const frame = p.frame ?? sk.frame;
  const uv = (px: number, py: number): V2 => [px - x, py - top];
  kit.quad([x - h, sill, 0], [x - a, sill, 0], [x - a, spring, 0], [x - h, spring, 0], frame, [0, 0], { uvs: [uv(x - h, sill), uv(x - a, sill), uv(x - a, spring), uv(x - h, spring)] });
  kit.quad([x + a, sill, 0], [x + h, sill, 0], [x + h, spring, 0], [x + a, spring, 0], frame, [0, 0], { uvs: [uv(x + a, sill), uv(x + h, sill), uv(x + h, spring), uv(x + a, spring)] });
  spandrel(kit, c, x, spring, x - h, x + h, top, 0, frame, 1, uv);
  intrados(kit, c, x, spring, 0, -d, sk.reveal);
  kit.quad([x - a, sill, 0], [x - a, sill, -d], [x - a, spring, -d], [x - a, spring, 0], sk.reveal, [0, sill], { n: [1, 0, 0] });
  kit.quad([x + a, sill, -d], [x + a, sill, 0], [x + a, spring, 0], [x + a, spring, -d], sk.reveal, [0, sill], { n: [-1, 0, 0] });
  // A bead of gold follows the scallops.
  kit.grid(c.length - 1, 2, (_u, _v, i, j) => {
    const q = c[i], off = [0, 0.018, 0.036][j], up = [0.004, 0.022, 0.004][j];
    return { p: [x + q.x - q.nx * off, spring + q.y - q.ny * off, up], n: [-q.nx * (j - 1) * 0.8, -q.ny * (j - 1) * 0.8, 0.7], uv: [q.s, off] };
  }, sk.gold, { density: 3, solid: false });
  const path: V3[] = p.kind === 'door'
    ? [[x - h, 0, 0], [x - h, top, 0], [x + h, top, 0], [x + h, 0, 0]]
    : [[x - h, sill, 0], [x - h, top, 0], [x + h, top, 0], [x + h, sill, 0]];
  kit.sweep(path, [0, 0, 1], FRAME_PROFILE, sk.trim, { density: 4, closed: p.kind !== 'door' });
  if (p.kind === 'door') {
    kit.quad([x - a, 0, 0], [x + a, 0, 0], [x + a, 0, -d], [x - a, 0, -d], sk.floorBorder, [0, 0]);
  } else {
    kit.quad([x - a, sill, 0], [x + a, sill, 0], [x + a, sill, -d], [x - a, sill, -d], sk.trim, [0, 0], { n: [0, 1, 0] });
  }
  if (p.kind === 'niche') {
    const back = p.back ?? sk.niche, z = -d, e = 0.025, g = 1 + e / a; // The back tucks in behind the sides so no light gets through the corner.
    kit.quad([x - a - e, sill, z], [x + a + e, sill, z], [x + a + e, spring, z], [x - a - e, spring, z], back, [-a - e, sill]);
    kit.grid(c.length - 1, 1, (u, _v, i, j) => {
      const q: V2 = j ? [c[i].x * g, c[i].y * g] : [mix(-a - e, a + e, u), 0];
      return { p: [x + q[0], spring + q[1], z], n: [0, 0, 1], uv: [q[0], spring + q[1]] };
    }, back);
    // Shelf lip.
    kit.sweep([[x - a - 0.05, sill - 0.09, 0], [x + a + 0.05, sill - 0.09, 0]], [0, 1, 0], [[0, 0], [0.05, 0.02], [0.1, 0.05], [0.1, 0.09], [0, 0.09]], sk.trim, { side: -1, density: 4 });
  }
  if (p.kind === 'window') {
    const e = p.amp + 0.02, z = -d * 0.55;
    kit.quad([x - a - e, sill, z], [x + a + e, sill, z], [x + a + e, top - 0.04, z], [x - a - e, top - 0.04, z], p.jaali ?? sk.jaali, [-a - e, 0]);
  }
}

/** Baluster column with a lotus foot and a flared capital. */
export function column(kit: Kit, x: number, z: number, H: number, r: number, sk: RoomSkin, y0 = 0, segs = 14) {
  const b = r * 1.62;
  kit.box([x - b, y0, z - b], [x + b, y0 + 0.1, z + b], sk.trim, 'y', { density: 4 });
  kit.lathe(x, y0 + 0.1, z, [
    [r * 1.55, 0], [r * 1.6, 0.05], [r * 1.35, 0.1], [r * 1.5, 0.17], [r * 1.42, 0.25], [r * 1.05, 0.31], [r * 1.1, 0.35], [r, 0.4],
    [r * 0.98, 0.7], [r * 0.84, H - 0.86], [r * 0.95, H - 0.82], [r * 0.95, H - 0.78], [r * 0.8, H - 0.74],
    ...curve([r * 0.82, H - 0.72], [r * 1.62, H - 0.24], -0.2, 5),
  ], segs, sk.column, { density: 4, flute: (a, v) => (v > 0.3 && v < 0.62 ? 1 - 0.035 * Math.abs(Math.sin(a * 6)) : 1) });
  kit.box([x - b, y0 + H - 0.14, z - b], [x + b, y0 + H, z + b], sk.trim, 'Y', { density: 4 });
}

/** A run of arches on columns along x, from x0 to x1 at depth z. Two faces, so it can stand in the open. */
export function arcade(kit: Kit, x0: number, x1: number, bays: number, z: number, H: number, sk: RoomSkin, o: { colH?: number; r?: number; t?: number; ends?: boolean; y0?: number; skipCols?: number[] } = {}) {
  const r = o.r ?? 0.15, t = o.t ?? 0.34, y0 = o.y0 ?? 0, W = (x1 - x0) / bays;
  const a = W / 2 - r * 1.5;
  const rise = Math.min(a * 0.86, 1.25), colH = o.colH ?? Math.max(2.1, H - rise - 0.5), sy = y0 + colH;
  const c = archCurve(a, rise, W > 2.4 ? 9 : 7, Math.min(0.1, W * 0.034));
  for (let i = 0; i < bays; i++) {
    const cx = x0 + W * (i + 0.5);
    for (const f of [1, -1] as const) spandrel(kit, c, cx, sy, cx - W / 2, cx + W / 2, y0 + H, z + (f * t) / 2, sk.frame, f, (px, py) => [px - cx, py - y0 - H]);
    intrados(kit, c, cx, sy, z + t / 2, z - t / 2, sk.reveal);
  }
  for (let i = o.ends === false ? 1 : 0; i <= bays - (o.ends === false ? 1 : 0); i++) {
    if (o.skipCols?.includes(i)) continue;
    column(kit, x0 + W * i, z, colH, r, sk, y0);
  }
}

/** Square pedestal for a sculpture. */
export function plinth(kit: Kit, x: number, z: number, w: number, h: number, sk: RoomSkin, y0 = 0) {
  const d = w * 0.42, e = w / 2;
  const ring = (k: number, y: number): V3[] => [[x - k, y, z - k], [x + k, y, z - k], [x + k, y, z + k], [x - k, y, z + k]];
  kit.sweep(ring(d, y0), [0, 1, 0], [[e - d + 0.03, 0], [e - d + 0.03, 0.09], ...curve([e - d + 0.02, 0.1], [0.012, 0.2], -0.24, 4)], sk.trim, { closed: true, density: 5, side: 1 });
  kit.box([x - d, y0 + 0.18, z - d], [x + d, y0 + h - 0.16, z + d], sk.plinth, 'yY', { density: 8 });
  kit.sweep(ring(d, y0 + h - 0.18), [0, 1, 0], [[0.0, 0], ...curve([0.01, 0.01], [e - d - 0.01, 0.1], 0.24, 4), [e - d + 0.02, 0.11], [e - d + 0.02, 0.18]], sk.trim, { closed: true, density: 5, side: 1 });
  kit.quad([x - e - 0.02, y0 + h, z + e + 0.02], [x + e + 0.02, y0 + h, z + e + 0.02], [x + e + 0.02, y0 + h, z - e - 0.02], [x - e - 0.02, y0 + h, z - e - 0.02], sk.trim, [0, 0], { density: 12 });
}

/** Bulbous outer dome on a lotus ring, with a gilded finial. */
export function domeOut(kit: Kit, cx: number, y0: number, cz: number, r: number, sk: RoomSkin, o: { segs?: number; tall?: number; surf?: number } = {}) {
  const segs = o.segs ?? 28, k = o.tall ?? 1.12, s = o.surf ?? sk.dome;
  kit.lathe(cx, y0, cz, [[r * 1.06, 0], [r * 1.06, r * 0.1], [r * 0.99, r * 0.13], [r * 0.99, r * 0.2]], segs, sk.outerTrim, { density: 1.6 });
  const P: V2[] = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    // Swells past the drum, then closes in an ogee.
    const rr = r * (1.0 + 0.16 * Math.sin(Math.min(1, t * 1.9) * Math.PI)) * Math.pow(Math.max(0, 1 - Math.pow(t, 2.15)), 0.6);
    P.push([Math.max(rr, r * 0.035), r * 0.2 + r * k * 1.28 * t]);
  }
  kit.lathe(cx, y0, cz, P, segs, s, { density: 1.6, uvR: r * 0.9 });
  finial(kit, cx, y0 + r * 0.2 + r * k * 1.28 - r * 0.02, cz, r * 0.4, sk);
}

export function finial(kit: Kit, x: number, y: number, z: number, h: number, sk: RoomSkin) {
  const f = (a: number, b: number): V2 => [a * h, b * h];
  kit.lathe(x, y, z, [f(0.34, -0.06), f(0.28, 0.02), f(0.1, 0.1), f(0.07, 0.2), f(0.2, 0.3), f(0.24, 0.42), f(0.16, 0.54), f(0.06, 0.62), f(0.05, 0.74), f(0.13, 0.84), f(0.12, 0.94), f(0.04, 1.04), f(0.03, 1.3), f(0.004, 1.62)], 10, sk.gold, { density: 2, solid: false, maxTexels: 10 });
}

/** Interior dome with a ribbed, petalled face. */
export function domeIn(kit: Kit, cx: number, y0: number, cz: number, r: number, h: number, surf: number, o: { oculus?: number; segs?: number } = {}) {
  const P: V2[] = [], oc = o.oculus ?? 0;
  for (let i = 0; i <= 16; i++) {
    const t = (i / 16) * (Math.PI / 2);
    const rr = r * Math.pow(Math.cos(t), 0.86);
    if (rr < oc) { P.push([oc, h * Math.sin(Math.acos(Math.pow(oc / r, 1 / 0.86)))]); break; }
    P.push([Math.max(rr, 0.02), h * Math.pow(Math.sin(t), 1.0)]);
  }
  return kit.lathe(cx, y0, cz, P, o.segs ?? 40, surf, { inside: true, uvR: r * 0.8 });
}

/** Fills between a round hole and a square opening, facing down (ceiling) or up. */
export function roundToSquare(kit: Kit, cx: number, cz: number, r: number, h: number, y: number, up: boolean, surf: number, o: { hz?: number; uvC?: boolean } = {}) {
  const hz = o.hz ?? h, angs: number[] = [];
  const n = 40, c0 = Math.atan2(hz, h);
  for (let i = 0; i <= n; i++) angs.push((i / n) * Math.PI * 2);
  for (const c of [c0, Math.PI - c0, Math.PI + c0, 2 * Math.PI - c0]) angs.push(c);
  angs.sort((a, b) => a - b);
  const A = angs.filter((x, i) => i === 0 || x - angs[i - 1] > 1e-4);
  return kit.grid(A.length - 1, 1, (_u, _v, i, j) => {
    const c = Math.cos(A[i]), s = Math.sin(A[i]);
    const t = j ? Math.min(h / Math.max(1e-6, Math.abs(c)), hz / Math.max(1e-6, Math.abs(s))) : r;
    return { p: [cx + c * t, y, cz + s * t], n: [0, up ? 1 : -1, 0], uv: [cx + c * t, -(cz + s * t)] };
  }, surf);
}

/** Steps going down along −z from (z0, y0). */
export function stairs(kit: Kit, x0: number, x1: number, z0: number, y0: number, n: number, rise: number, run: number, surf: number, o: { density?: number } = {}) {
  const P: V2[] = [[z0, y0]];
  for (let i = 0; i < n; i++) { P.push([z0 - i * run, y0 - (i + 1) * rise]); P.push([z0 - (i + 1) * run, y0 - (i + 1) * rise]); }
  const ol = outline(P, 20);
  return kit.grid(1, ol.length - 1, (u, _v, _i, j) => {
    const q = ol[j];
    return { p: [mix(x0, x1, u), q.y, q.x], n: [0, Math.abs(q.ny), -Math.abs(q.nx)], uv: [mix(x0, x1, u), q.s] };
  }, surf, { density: o.density });
}

/** Row of pointed merlons along x. */
export function parapet(kit: Kit, L: number, y: number, h: number, t: number, sk: RoomSkin, surf = sk.outer) {
  const n = Math.max(1, Math.round(L / (h * 0.86))), W = L / n, pts: V2[] = [];
  const shape: V2[] = [[0, 0.42], [0.1, 0.42], [0.1, 0.56], [0.16, 0.72], [0.3, 0.84], [0.42, 0.9], [0.5, 1.0], [0.58, 0.9], [0.7, 0.84], [0.84, 0.72], [0.9, 0.56], [0.9, 0.42]];
  for (let i = 0; i < n; i++) for (const s of shape) pts.push([(i + s[0]) * W, y + s[1] * h]);
  pts.push([L, y + 0.42 * h]);
  for (const f of [1, -1] as const) kit.grid(pts.length - 1, 1, (_u, _v, i, j) => ({ p: [pts[i][0], j ? pts[i][1] : y, (f * t) / 2], n: [0, 0, f], uv: [pts[i][0], j ? pts[i][1] : y] }), surf, { density: 2.2 });
  const ol = outline(pts.map(p => [p[0], p[1]] as V2), 20);
  kit.grid(ol.length - 1, 1, (_u, _v, i, j) => ({ p: [ol[i].x, ol[i].y, j ? t / 2 : -t / 2], n: [-ol[i].nx, -ol[i].ny, 0], uv: [ol[i].s, j * t] }), surf, { density: 2, solid: false });
}
