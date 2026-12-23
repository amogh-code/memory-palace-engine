/** Finds a way round the statues, pools and pillars: A* over a quarter-metre grid, then the corners pulled straight. */
import type { Ground, Palace } from '../arch/palace';
import { mix, type V3 } from '../core/math';

const S = 0.25;
export class Nav {
  readonly w: number; readonly h: number; private ox: number; private oz: number; private free: Uint8Array;
  constructor(readonly g: Ground, p: Palace) {
    const R = p.rooms.map(r => r.rect); this.ox = Math.min(...R.map(r => r.x0)) - 1; this.oz = Math.min(...R.map(r => r.z0)) - 1;
    this.w = Math.ceil((Math.max(...R.map(r => r.x1)) + 1 - this.ox) / S); this.h = Math.ceil((Math.max(...R.map(r => r.z1)) + 1 - this.oz) / S); this.free = new Uint8Array(this.w * this.h);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) this.free[j * this.w + i] = g.ok(this.ox + i * S, this.oz + j * S) ? 1 : 0;
  }
  clear(x0: number, z0: number, x1: number, z1: number): boolean { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.12); for (let i = 1; i < n; i++) if (!this.g.ok(mix(x0, x1, i / n), mix(z0, z1, i / n))) return false; return true; }
  private cell(x: number, z: number): number { const a = Math.round((x - this.ox) / S), b = Math.round((z - this.oz) / S); let best = -1, v = 1e9; for (let r = 0; r < 7; r++) { for (let j = b - r; j <= b + r; j++) for (let i = a - r; i <= a + r; i++) { if (i < 0 || j < 0 || i >= this.w || j >= this.h || !this.free[j * this.w + i]) continue; const d = Math.hypot(this.ox + i * S - x, this.oz + j * S - z); if (d < v) { v = d; best = j * this.w + i; } } if (best >= 0) return best; } return -1; }
  /** Points to walk through, ending at the target. Null if there is no way. */
  find(x0: number, z0: number, x1: number, z1: number): V3[] | null {
    if (this.clear(x0, z0, x1, z1)) return [[x1, 0, z1]];
    const { w, h, free } = this, s = this.cell(x0, z0), t = this.cell(x1, z1); if (s < 0 || t < 0) return null;
    const cost = new Float32Array(w * h).fill(1e9), from = new Int32Array(w * h).fill(-1), tx = t % w, tz = (t / w) | 0, heap: [number, number][] = [[0, s]]; cost[s] = 0;
    const push = (k: number, c: number) => { let i = heap.push([k, c]) - 1; while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } };
    const pop = () => { const o = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; for (const q of [2 * i + 1, 2 * i + 2]) if (q < heap.length && heap[q][0] < heap[m][0]) m = q; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return o[1]; };
    while (heap.length) {
      const c = pop(); if (c === t) break; const x = c % w, z = (c / w) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Z = z + dz, q = Z * w + X; if ((!dx && !dz) || X < 0 || Z < 0 || X >= w || Z >= h || !free[q] || (dx && dz && (!free[z * w + X] || !free[Z * w + x]))) continue;
        // Keep a little off the walls when there is room to.
        const tight = (free[q - 1] & free[q + 1] & free[Math.max(0, q - w)] & free[Math.min(w * h - 1, q + w)]) ? 0 : 0.8, k = cost[c] + (dx && dz ? 1.414 : 1) + tight; if (k < cost[q] - 1e-4) { cost[q] = k; from[q] = c; push(k + Math.hypot(X - tx, Z - tz), q); }
      }
    }
    if (from[t] < 0 && s !== t) return null;
    const P: V3[] = [[x1, 0, z1]]; for (let c = t; c >= 0 && c !== s; c = from[c]) P.push([this.ox + (c % w) * S, 0, this.oz + ((c / w) | 0) * S]); P.reverse();
    const o: V3[] = []; let ax = x0, az = z0, i = 0; while (i < P.length) { let k = i; for (let j = Math.min(P.length - 1, i + 60); j > i; j--) if (this.clear(ax, az, P[j][0], P[j][2])) { k = j; break; } o.push(P[k]); ax = P[k][0]; az = P[k][2]; i = k + 1; } return o;
  }
}
