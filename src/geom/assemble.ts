/** Turns patches into lightmap rectangles, GPU buffers and a ray-tracing scene. */
import type { Patch } from './kit';
import type { TriScene } from '../light/bvh';
import type { BakePatch } from '../light/bake';
import { Kind, type SurfaceTable } from '../arch/surfaces';

export interface MeshChunk {
  id: number;
  verts: ArrayBuffer;
  index: Uint32Array;
  /** Index ranges: solid stone first, then pierced screens, then water. */
  solid: number; screen: number; water: number;
  lo: [number, number, number]; hi: [number, number, number];
}

/** Bytes per architecture vertex: position 12, normal 4, uv 8, lightmap uv 4, surface 4. */
export const STRIDE = 32;

/** Shelf packing, tallest first. Returns the atlas size. */
export function packLightmap(patches: Patch[], W = 1024): { W: number; H: number; used: number } {
  const list = patches.filter(p => p.lw > 0).sort((a, b) => b.lh - a.lh || b.lw - a.lw);
  // Skyline of open shelves: each keeps its height and the next free x.
  const shelves: { y: number; h: number; x: number }[] = [];
  let top = 0, used = 0;
  for (const p of list) {
    used += p.lw * p.lh;
    let best = -1, waste = Infinity;
    for (let i = 0; i < shelves.length; i++) {
      const s = shelves[i];
      if (s.h >= p.lh && W - s.x >= p.lw && s.h - p.lh < waste) { waste = s.h - p.lh; best = i; }
    }
    if (best < 0 || (waste > p.lh * 0.6 && waste > 6)) { shelves.push({ y: top, h: p.lh, x: 0 }); top += p.lh; best = shelves.length - 1; }
    const s = shelves[best];
    p.lx = s.x; p.ly = s.y; s.x += p.lw;
  }
  return { W, H: Math.max(4, Math.ceil(top / 4) * 4), used };
}

export function buildChunks(patches: Patch[], t: SurfaceTable, W: number, H: number): MeshChunk[] {
  const by = new Map<number, Patch[]>();
  for (const p of patches) { const l = by.get(p.chunk); if (l) l.push(p); else by.set(p.chunk, [p]); }
  const out: MeshChunk[] = [];
  for (const [id, list] of by) {
    const rank = (p: Patch) => { const k = t.list[p.surf].kind; return k === Kind.jaali ? 1 : k === Kind.water ? 2 : 0; };
    list.sort((a, b) => rank(a) - rank(b));
    let nv = 0, ni = 0;
    for (const p of list) { nv += (p.nu + 1) * (p.nv + 1); ni += p.nu * p.nv * 6; }
    const verts = new ArrayBuffer(nv * STRIDE), f = new Float32Array(verts), i8 = new Int8Array(verts), u16 = new Uint16Array(verts);
    const index = new Uint32Array(ni);
    const lo: [number, number, number] = [Infinity, Infinity, Infinity], hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    let v = 0, k = 0;
    const counts = [0, 0, 0];
    for (const p of list) {
      const w = p.nu + 1, base = v, k0 = k;
      for (let j = 0; j <= p.nv; j++) for (let i = 0; i <= p.nu; i++) {
        const q = j * w + i, b = v * STRIDE;
        for (let c = 0; c < 3; c++) {
          const x = p.pos[q * 3 + c];
          f[b / 4 + c] = x;
          if (x < lo[c]) lo[c] = x;
          if (x > hi[c]) hi[c] = x;
          i8[b + 12 + c] = Math.round(p.nrm[q * 3 + c] * 127);
        }
        f[b / 4 + 4] = p.uv[q * 2]; f[b / 4 + 5] = p.uv[q * 2 + 1];
        const lx = p.lw ? p.lx + 0.5 + (i / p.nu) * (p.lw - 1) : 0.5, ly = p.lw ? p.ly + 0.5 + (j / p.nv) * (p.lh - 1) : 0.5;
        u16[b / 2 + 12] = Math.round((lx / W) * 65535); u16[b / 2 + 13] = Math.round((ly / H) * 65535);
        u16[b / 2 + 14] = p.surf;
        v++;
      }
      for (let j = 0; j < p.nv; j++) for (let i = 0; i < p.nu; i++) {
        const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
        const s = facing(p, a, b, c, d);
        if (s === 0) continue;
        if (s > 0) { index[k++] = base + a; index[k++] = base + b; index[k++] = base + d; index[k++] = base + a; index[k++] = base + d; index[k++] = base + c; }
        else { index[k++] = base + a; index[k++] = base + d; index[k++] = base + b; index[k++] = base + a; index[k++] = base + c; index[k++] = base + d; }
      }
      counts[rank(p)] += k - k0;
    }
    out.push({ id, verts, index: index.slice(0, k), solid: counts[0], screen: counts[1], water: counts[2], lo, hi });
  }
  return out;
}

/** +1 if the cell winds the way its normals point, −1 if it is reversed, 0 if it has no area. */
function facing(p: Patch, a: number, b: number, c: number, d: number): number {
  const P = p.pos, N = p.nrm;
  const ux = P[d * 3] - P[a * 3], uy = P[d * 3 + 1] - P[a * 3 + 1], uz = P[d * 3 + 2] - P[a * 3 + 2];
  const vx = P[c * 3] - P[b * 3], vy = P[c * 3 + 1] - P[b * 3 + 1], vz = P[c * 3 + 2] - P[b * 3 + 2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  if (x * x + y * y + z * z < 1e-14) return 0;
  const n = (i: number) => N[i * 3] * x + N[i * 3 + 1] * y + N[i * 3 + 2] * z;
  return n(a) + n(b) + n(c) + n(d) >= 0 ? 1 : -1;
}

/** A thinned copy of the geometry for rays: long curves keep at most `seg` segments. */
export function rayScene(patches: Patch[], t: SurfaceTable, extra: Float32Array[] = [], seg = 18): TriScene {
  const tri: number[] = [], luv: number[] = [], surf: number[] = [];
  for (const p of patches) {
    if (!p.solid) continue;
    const pierced = t.list[p.surf].kind === Kind.jaali;
    const is = steps(p.nu, seg), js = steps(p.nv, seg), w = p.nu + 1;
    const L = (i: number, j: number) => p.lw ? [p.lx + (i / p.nu) * (p.lw - 1), p.ly + (j / p.nv) * (p.lh - 1)] : [-1, -1];
    for (let b = 0; b + 1 < js.length; b++) for (let a = 0; a + 1 < is.length; a++) {
      const i0 = is[a], i1 = is[a + 1], j0 = js[b], j1 = js[b + 1];
      const q = [j0 * w + i0, j0 * w + i1, j1 * w + i0, j1 * w + i1];
      const s = facing(p, q[0], q[1], q[2], q[3]);
      if (!s) continue;
      const uv = [L(i0, j0), L(i1, j0), L(i0, j1), L(i1, j1)];
      const order = s > 0 ? [[0, 1, 3], [0, 3, 2]] : [[0, 3, 1], [0, 2, 3]];
      for (const o of order) {
        const v = o.map(k => [p.pos[q[k] * 3], p.pos[q[k] * 3 + 1], p.pos[q[k] * 3 + 2]]);
        tri.push(...v[0], v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2], v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]);
        luv.push(...uv[o[0]], ...uv[o[1]], ...uv[o[2]]);
        surf.push(pierced ? (p.surf | 0x80000000) >>> 0 : p.surf);
      }
    }
  }
  // Loose triangles (sculptures) only block light.
  for (const e of extra) for (let i = 0; i + 8 < e.length; i += 9) {
    tri.push(e[i], e[i + 1], e[i + 2], e[i + 3] - e[i], e[i + 4] - e[i + 1], e[i + 5] - e[i + 2], e[i + 6] - e[i], e[i + 7] - e[i + 1], e[i + 8] - e[i + 2]);
    luv.push(-1, -1, -1, -1, -1, -1);
    surf.push(0);
  }
  return { tri: new Float32Array(tri), luv: new Float32Array(luv), surf: new Uint32Array(surf), count: surf.length };
}

function steps(n: number, max: number): number[] {
  const k = Math.min(n, max), o: number[] = [];
  for (let i = 0; i <= k; i++) o.push(Math.round((i / k) * n));
  return o;
}

export const bakePatches = (ps: Patch[]): BakePatch[] =>
  ps.filter(p => p.lw > 0).map(p => ({ nu: p.nu, nv: p.nv, pos: p.pos, nrm: p.nrm, surf: p.surf, lw: p.lw, lh: p.lh, lx: p.lx, ly: p.ly }));
