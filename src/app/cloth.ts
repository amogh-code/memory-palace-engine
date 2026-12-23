/** Dust sheets. The sheet hangs from the outline of whatever is under it, so you can guess at the shape. */
import { clamp, hex, sat, smooth, type M4, type V3, xform } from '../core/math';
import { PROP_STRIDE, type MeshData } from '../render/renderer';

const A = 72, L = 30;
export class Cloth {
  readonly data: MeshData; private rest: Float32Array; private pos: Float32Array; private f: Float32Array; private i8: Int8Array;
  /** 0 while it hangs, 1 when it has gone. */
  t = 0; pulling = false; private dir: V3 = [0.5, 0.6, 1];
  constructor(parts: { m: MeshData; at: M4 }[], tint: string, seed: number) {
    const pts: V3[] = []; let top = 0.2;
    for (const { m, at } of parts) { const f = new Float32Array(m.verts); for (let i = 0; i < f.length; i += (PROP_STRIDE / 4) * 3) { const p = xform(at, [f[i], f[i + 1], f[i + 2]]); pts.push(p); top = Math.max(top, p[1]); } }
    // Furthest reach in each direction at or above each height, softened as cloth would.
    const reach = new Float32Array(A * L);
    for (const p of pts) { const r = Math.hypot(p[0], p[2]), a = Math.atan2(p[2], p[0]), lv = Math.min(L - 1, Math.max(0, Math.floor((1 - p[1] / top) * (L - 1)))); const c = Math.round(((a / (Math.PI * 2) + 1) % 1) * A); for (let d = -9; d <= 9; d++) { const k = ((c + d + A) % A) * L + lv; reach[k] = Math.max(reach[k], r * Math.cos((d / A) * Math.PI * 2)); } }
    for (let i = 0; i < A; i++) for (let j = 1; j < L; j++) reach[i * L + j] = Math.max(reach[i * L + j], reach[i * L + j - 1] + 0.006);
    for (let it = 0; it < 5; it++) { const o = reach.slice(); for (let i = 0; i < A; i++) for (let j = 0; j < L; j++) { const l = ((i + A - 1) % A) * L + j, r = ((i + 1) % A) * L + j; reach[i * L + j] = Math.max(o[i * L + j] * 0.86, (o[i * L + j] * 2 + o[l] + o[r]) / 4); } }
    const n = (A + 1) * (L + 1), verts = new ArrayBuffer(n * PROP_STRIDE), idx: number[] = [], c = hex(tint).map(v => Math.sqrt(v) * 255), u8 = new Uint8Array(verts);
    this.rest = new Float32Array(n * 3); this.f = new Float32Array(verts); this.i8 = new Int8Array(verts);
    for (let i = 0; i <= A; i++) for (let j = 0; j <= L; j++) {
      const k = i * (L + 1) + j, a = (i / A) * Math.PI * 2, d = Math.max(0, j - 1) / (L - 1), fold = 0.055 * Math.pow(d, 1.1) * (Math.sin(a * 9 + seed) + 0.6 * Math.sin(a * 14 + seed * 2.3 + d * 2));
      const r = j === 0 ? 0 : reach[(i % A) * L + Math.min(L - 1, j - 1)] + 0.035 + fold + 0.05 * d * d, y = j === 0 ? top + 0.035 : top * (1 - d) + 0.03 * (1 - d) - 0.01 * d;
      this.rest.set([Math.cos(a) * r, y, Math.sin(a) * r], k * 3);
      u8.set([c[0], c[1], c[2], 8], k * PROP_STRIDE + 16); this.i8[k * PROP_STRIDE + 15] = 127 - 34 * clamp(-fold * 22, 0, 1);
      if (i < A && j < L) { const b = k + L + 1; idx.push(k, k + 1, b + 1, k, b + 1, b); }
    }
    this.pos = this.rest.slice(); this.data = { verts, index: new Uint32Array(idx), lo: [-1, 0, -1], hi: [1, top, 1] }; this.write();
  }
  pull(dir: V3) { this.pulling = true; this.dir = dir; }
  /** Moves the sheet. Each thread follows the hand a little later than the one above it. */
  step(dt: number, time: number): boolean {
    if (!this.pulling || this.t >= 1) return false;
    this.t = Math.min(1, this.t + dt / 1.15);
    const [dx, dy, dz] = this.dir, R = this.rest, P = this.pos;
    for (let k = 0; k < R.length; k += 3) {
      const x = R[k], y = R[k + 1], z = R[k + 2], side = 0.5 - 0.5 * ((x * dx + z * dz) / 0.7), lag = 0.34 * sat(1 - y / 1.3) + 0.14 * sat(side), q = Math.max(0, this.t * 1.5 - lag), e = q * q * 2.2, g = 1 - 0.55 * smooth(0, 0.9, q), w = 0.09 * Math.sin(y * 9 - time * 11 + x * 5) * smooth(0, 0.3, q);
      P[k] = x * g + dx * e + w * dz; P[k + 1] = y + dy * (q * 1.7 - e * 0.55) + w * 0.6; P[k + 2] = z * g + dz * e - w * dx;
    }
    this.write(); return true;
  }
  private write() {
    const P = this.pos, W = L + 1;
    for (let i = 0; i <= A; i++) for (let j = 0; j <= L; j++) {
      const k = (i * W + j) * 3, a = (((i + 1) % A) * W + j) * 3, b = (((i + A - 1) % A) * W + j) * 3, u = (i * W + Math.max(0, j - 1)) * 3, v = (i * W + Math.min(L, j + 1)) * 3;
      const ax = P[a] - P[b], ay = P[a + 1] - P[b + 1], az = P[a + 2] - P[b + 2], bx = P[v] - P[u], by = P[v + 1] - P[u + 1], bz = P[v + 2] - P[u + 2];
      let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; if (j === 0) { nx = 0; ny = 1; nz = 0; } else if (nx * P[k] + nz * P[k + 2] < 0 && !this.pulling) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1, o = (i * W + j) * PROP_STRIDE;
      this.f.set([P[k], P[k + 1], P[k + 2]], o / 4); this.i8[o + 12] = (nx / l) * 127; this.i8[o + 13] = (ny / l) * 127; this.i8[o + 14] = (nz / l) * 127;
    }
  }
}
