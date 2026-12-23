/** Triangle BVH with a surface-area split, laid out in flat arrays for speed. */

export interface TriScene {
  /** v0, e1, e2 per triangle. */
  tri: Float32Array;
  /** Lightmap texel coordinates of v0, v1, v2 (x, y each). */
  luv: Float32Array;
  /** Surface index per triangle. The top bit marks a pierced screen. */
  surf: Uint32Array;
  count: number;
}

export interface Bvh { nodes: Float32Array; ints: Int32Array; order: Uint32Array; tri: Float32Array }

const BINS = 12;

export function buildBvh(scene: TriScene): Bvh {
  const n = scene.count, T = scene.tri;
  const cen = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const a = T[i * 9 + k], b = a + T[i * 9 + 3 + k], c = a + T[i * 9 + 6 + k];
    const mn = Math.min(a, b, c), mx = Math.max(a, b, c);
    lo[i * 3 + k] = mn; hi[i * 3 + k] = mx; cen[i * 3 + k] = (mn + mx) * 0.5;
  }
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  const buf = new ArrayBuffer(Math.max(1, n * 2) * 32);
  const nodes = new Float32Array(buf), ints = new Int32Array(buf);
  let used = 1;
  const bl = new Float32Array(BINS * 3), bh = new Float32Array(BINS * 3), bc = new Int32Array(BINS);
  const ra = new Float32Array(BINS);
  const stack: [number, number, number][] = [[0, 0, n]];
  while (stack.length) {
    const [id, a, b] = stack.pop()!;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    let cx0 = Infinity, cy0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cy1 = -Infinity, cz1 = -Infinity;
    for (let i = a; i < b; i++) {
      const t = order[i] * 3;
      if (lo[t] < x0) x0 = lo[t]; if (lo[t + 1] < y0) y0 = lo[t + 1]; if (lo[t + 2] < z0) z0 = lo[t + 2];
      if (hi[t] > x1) x1 = hi[t]; if (hi[t + 1] > y1) y1 = hi[t + 1]; if (hi[t + 2] > z1) z1 = hi[t + 2];
      if (cen[t] < cx0) cx0 = cen[t]; if (cen[t + 1] < cy0) cy0 = cen[t + 1]; if (cen[t + 2] < cz0) cz0 = cen[t + 2];
      if (cen[t] > cx1) cx1 = cen[t]; if (cen[t + 1] > cy1) cy1 = cen[t + 1]; if (cen[t + 2] > cz1) cz1 = cen[t + 2];
    }
    const o = id * 8;
    nodes[o] = x0; nodes[o + 1] = y0; nodes[o + 2] = z0; nodes[o + 4] = x1; nodes[o + 5] = y1; nodes[o + 6] = z1;
    const m = b - a;
    const leaf = () => { ints[o + 3] = a; ints[o + 7] = m; };
    if (m <= 3) { leaf(); continue; }
    const ex = cx1 - cx0, ey = cy1 - cy0, ez = cz1 - cz0;
    const ax = ex > ey && ex > ez ? 0 : ey > ez ? 1 : 2;
    const c0 = ax === 0 ? cx0 : ax === 1 ? cy0 : cz0, ext = Math.max(ex, ey, ez);
    if (ext < 1e-7) { leaf(); continue; }
    bl.fill(Infinity); bh.fill(-Infinity); bc.fill(0);
    const k = (BINS * 0.9999) / ext;
    for (let i = a; i < b; i++) {
      const t = order[i] * 3, q = ((cen[t + ax] - c0) * k) | 0;
      bc[q]++;
      for (let d = 0; d < 3; d++) {
        if (lo[t + d] < bl[q * 3 + d]) bl[q * 3 + d] = lo[t + d];
        if (hi[t + d] > bh[q * 3 + d]) bh[q * 3 + d] = hi[t + d];
      }
    }
    const area = (l: number[], h: number[]) => { const p = h[0] - l[0], q = h[1] - l[1], r = h[2] - l[2]; return p < 0 ? 0 : p * q + q * r + r * p; };
    let l = [Infinity, Infinity, Infinity], h = [-Infinity, -Infinity, -Infinity], cnt = 0;
    for (let i = BINS - 1; i > 0; i--) {
      cnt += bc[i];
      for (let d = 0; d < 3; d++) { l[d] = Math.min(l[d], bl[i * 3 + d]); h[d] = Math.max(h[d], bh[i * 3 + d]); }
      ra[i] = cnt * area(l, h);
    }
    l = [Infinity, Infinity, Infinity]; h = [-Infinity, -Infinity, -Infinity]; cnt = 0;
    let best = Infinity, at = -1;
    for (let i = 0; i < BINS - 1; i++) {
      cnt += bc[i];
      for (let d = 0; d < 3; d++) { l[d] = Math.min(l[d], bl[i * 3 + d]); h[d] = Math.max(h[d], bh[i * 3 + d]); }
      const cost = cnt * area(l, h) + ra[i + 1];
      if (cnt > 0 && cnt < m && cost < best) { best = cost; at = i; }
    }
    const whole = m * area([x0, y0, z0], [x1, y1, z1]);
    if (at < 0 || (best >= whole && m <= 8)) { leaf(); continue; }
    let i = a, j = b - 1;
    while (i <= j) {
      const q = ((cen[order[i] * 3 + ax] - c0) * k) | 0;
      if (q <= at) i++; else { const t = order[i]; order[i] = order[j]; order[j] = t; j--; }
    }
    if (i === a || i === b) { leaf(); continue; }
    const c = used; used += 2;
    ints[o + 3] = c; ints[o + 7] = 0;
    stack.push([c, a, i], [c + 1, i, b]);
  }
  // Store triangles in leaf order so a leaf is one contiguous read.
  const tri = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) tri.set(T.subarray(order[i] * 9, order[i] * 9 + 9), i * 9);
  return { nodes: nodes.slice(0, used * 8), ints: ints.slice(0, used * 8), order, tri };
}

/** Reused result of the last closest-hit query. */
export const hit = { t: 0, tri: -1, u: 0, v: 0, back: false };
const stack = new Int32Array(96);

/**
 * Closest hit along a ray. `pierce` gives the chance that a pierced screen lets
 * the ray through; `rnd` supplies the random number for that choice.
 */
export function trace(b: Bvh, surf: Uint32Array, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tmax: number, any: boolean, rnd: () => number): boolean {
  const N = b.nodes, I = b.ints, T = b.tri;
  const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
  let sp = 0, node = 0, best = tmax, found = -1, fu = 0, fv = 0, back = false;
  const box = (o: number): number => {
    const a0 = (N[o] - ox) * ix, a1 = (N[o + 4] - ox) * ix;
    const b0 = (N[o + 1] - oy) * iy, b1 = (N[o + 5] - oy) * iy;
    const c0 = (N[o + 2] - oz) * iz, c1 = (N[o + 6] - oz) * iz;
    const lo = Math.max(Math.min(a0, a1), Math.min(b0, b1), Math.min(c0, c1), 0);
    const hi = Math.min(Math.max(a0, a1), Math.max(b0, b1), Math.max(c0, c1), best);
    return lo <= hi ? lo : -1;
  };
  if (box(0) < 0) return false;
  for (;;) {
    const o = node * 8, cnt = I[o + 7];
    if (cnt > 0) {
      const f = I[o + 3];
      for (let i = f; i < f + cnt; i++) {
        const k = i * 9;
        const e1x = T[k + 3], e1y = T[k + 4], e1z = T[k + 5], e2x = T[k + 6], e2y = T[k + 7], e2z = T[k + 8];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-10 && det < 1e-10) continue;
        const inv = 1 / det, tx = ox - T[k], ty = oy - T[k + 1], tz = oz - T[k + 2];
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t <= 1e-4 || t >= best) continue;
        if (surf[b.order[i]] & 0x80000000 && rnd() < 0.52) continue;
        best = t; found = b.order[i]; fu = u; fv = v; back = det < 0;
        if (any) { hit.t = t; hit.tri = found; return true; }
      }
    } else {
      const c = I[o + 3], a = box(c * 8), d = box(c * 8 + 8);
      if (a >= 0 && d >= 0) {
        if (a <= d) { stack[sp++] = c + 1; node = c; } else { stack[sp++] = c; node = c + 1; }
        continue;
      }
      if (a >= 0) { node = c; continue; }
      if (d >= 0) { node = c + 1; continue; }
    }
    let next = -1;
    while (sp > 0) { const q = stack[--sp]; if (box(q * 8) >= 0) { next = q; break; } }
    if (next < 0) break;
    node = next;
  }
  if (found < 0) return false;
  hit.t = best; hit.tri = found; hit.u = fu; hit.v = fv; hit.back = back;
  return true;
}
