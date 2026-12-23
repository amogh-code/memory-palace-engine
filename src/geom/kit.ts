/**
 * Geometry kit. Everything the architect builds is a set of patches: little
 * grids of vertices, each with its own rectangle in the lightmap. A grid maps
 * onto a rectangle without distortion or seams, so baking needs no unwrapping.
 */
import { cross, dot, ident, len, mulM, norm, sub, xdir, xform, type M4, type V2, type V3 } from '../core/math';

export interface Patch {
  nu: number; nv: number;
  pos: Float32Array; nrm: Float32Array; uv: Float32Array;
  surf: number;
  /** Lightmap rectangle, in texels. Zero width means the patch is not baked. */
  lw: number; lh: number; lx: number; ly: number;
  chunk: number;
  /** Blocks light rays. */
  solid: boolean;
}

export interface Vert { p: V3; n?: V3; uv?: V2 }
export interface GridOpts { solid?: boolean; bake?: boolean; density?: number; flip?: boolean; maxTexels?: number }

/** A 2D outline with normals. Sharp corners appear twice, once per side. */
export interface Outline { x: number; y: number; nx: number; ny: number; s: number }

export class Kit {
  patches: Patch[] = [];
  m: M4 = ident();
  private stack: M4[] = [];
  chunk = 0;
  /** Openings cut so far, so the outside of the building can match the inside. */
  marks: { m: M4; o: { kind: string; x: number; w: number; a: number; sill: number; spring: number; rise: number; top: number; foils: number; amp: number } }[] = [];
  /** Lightmap texels per metre. */
  density = 7;

  push(m: M4) { this.stack.push(this.m); this.m = mulM(this.m, m); return this; }
  pop() { this.m = this.stack.pop()!; return this; }
  in(m: M4, f: () => void) { this.push(m); f(); this.pop(); }

  grid(nu: number, nv: number, f: (u: number, v: number, i: number, j: number) => Vert, surf: number, o: GridOpts = {}): Patch {
    const w = nu + 1, h = nv + 1, n = w * h;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    let needN = false;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, v = f(i / nu, j / nv, i, j);
      const p = xform(this.m, v.p);
      pos.set(p, k * 3);
      if (v.n) nrm.set(norm(xdir(this.m, v.n)), k * 3); else needN = true;
      if (v.uv) uv.set(v.uv, k * 2);
    }
    const P = (i: number, j: number): V3 => { const k = (j * w + i) * 3; return [pos[k], pos[k + 1], pos[k + 2]]; };
    if (needN) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const a = sub(P(Math.min(i + 1, nu), j), P(Math.max(i - 1, 0), j));
        const b = sub(P(i, Math.min(j + 1, nv)), P(i, Math.max(j - 1, 0)));
        let c = norm(cross(a, b));
        if (o.flip) c = [-c[0], -c[1], -c[2]];
        nrm.set(c, (j * w + i) * 3);
      }
    }
    let lu = 0, lv = 0;
    for (let j = 0; j < h; j++) { let s = 0; for (let i = 0; i < nu; i++) s += len(sub(P(i + 1, j), P(i, j))); lu = Math.max(lu, s); }
    for (let i = 0; i < w; i++) { let s = 0; for (let j = 0; j < nv; j++) s += len(sub(P(i, j + 1), P(i, j))); lv = Math.max(lv, s); }
    const d = o.density ?? this.density, cap = o.maxTexels ?? 220;
    const bake = o.bake !== false;
    const patch: Patch = {
      nu, nv, pos, nrm, uv, surf,
      lw: bake ? Math.max(2, Math.min(cap, Math.ceil(lu * d) + 1)) : 0,
      lh: bake ? Math.max(2, Math.min(cap, Math.ceil(lv * d) + 1)) : 0,
      lx: 0, ly: 0, chunk: this.chunk, solid: o.solid !== false,
    };
    this.patches.push(patch);
    return patch;
  }

  /** Flat quad. Corners run p00 → p10 (u) → p11 → p01 (v); the normal is du × dv unless given. */
  quad(p00: V3, p10: V3, p11: V3, p01: V3, surf: number, uv0: V2 = [0, 0], o: GridOpts & { n?: V3; uvs?: [V2, V2, V2, V2] } = {}): Patch | null {
    const du = sub(p10, p00), dv = sub(p01, p00), dw = sub(p11, p10);
    const L = Math.max(len(du), len(sub(p11, p01))), M = Math.max(len(dv), len(dw));
    if (L < 1e-4 || M < 1e-4) return null;
    let n = o.n ?? norm(cross(len(du) > 1e-6 ? du : sub(p11, p01), len(dv) > 1e-6 ? dv : dw));
    if (o.flip) n = [-n[0], -n[1], -n[2]];
    const c = [p00, p10, p01, p11];
    const uvs = o.uvs ? [o.uvs[0], o.uvs[1], o.uvs[3], o.uvs[2]] : [
      uv0, [uv0[0] + L, uv0[1]], [uv0[0], uv0[1] + M], [uv0[0] + L, uv0[1] + M],
    ] as V2[];
    return this.grid(1, 1, (_u, _v, i, j) => ({ p: c[j * 2 + i], n, uv: uvs[j * 2 + i] }), surf, o);
  }

  /** Axis-aligned box. `skip` lists hidden faces: any of x X y Y z Z (lower case is the minimum side). */
  box(a: V3, b: V3, surf: number, skip = '', o: GridOpts & { top?: number } = {}) {
    const [x0, y0, z0] = a, [x1, y1, z1] = b;
    const t = o.top ?? surf;
    if (!skip.includes('X')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], surf, [-z1, y0], o);
    if (!skip.includes('x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], surf, [z0, y0], o);
    if (!skip.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], surf, [x0, y0], o);
    if (!skip.includes('z')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], surf, [-x1, y0], o);
    if (!skip.includes('Y')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], t, [x0, -z1], o);
    if (!skip.includes('y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], surf, [x0, z0], o);
  }

  /** Flat floor or ceiling rectangle in the XZ plane, with rectangular holes. */
  slab(x0: number, z0: number, x1: number, z1: number, y: number, up: boolean, surf: number | ((cx: number, cz: number) => number), holes: [number, number, number, number][] = [], o: GridOpts & { cutsX?: number[]; cutsZ?: number[]; uv?: (x: number, z: number) => V2 } = {}) {
    const xs = uniq([x0, x1, ...(o.cutsX ?? []), ...holes.flatMap(h => [h[0], h[2]])].filter(x => x >= x0 - 1e-6 && x <= x1 + 1e-6));
    const zs = uniq([z0, z1, ...(o.cutsZ ?? []), ...holes.flatMap(h => [h[1], h[3]])].filter(z => z >= z0 - 1e-6 && z <= z1 + 1e-6));
    const uv = o.uv ?? ((x: number, z: number): V2 => [x, -z]);
    // Merge runs along x where nothing interrupts them, to keep charts large.
    for (let j = 0; j + 1 < zs.length; j++) {
      const za = zs[j], zb = zs[j + 1], cz = (za + zb) / 2;
      let run = -1, runS = -1;
      const flush = (i: number) => {
        if (run < 0) return;
        const xa = xs[run], xb = xs[i];
        const uvs: [V2, V2, V2, V2] = up
          ? [uv(xa, zb), uv(xb, zb), uv(xb, za), uv(xa, za)]
          : [uv(xa, za), uv(xb, za), uv(xb, zb), uv(xa, zb)];
        if (up) this.quad([xa, y, zb], [xb, y, zb], [xb, y, za], [xa, y, za], runS, [0, 0], { ...o, uvs });
        else this.quad([xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb], runS, [0, 0], { ...o, uvs });
        run = -1;
      };
      for (let i = 0; i + 1 < xs.length; i++) {
        const cx = (xs[i] + xs[i + 1]) / 2;
        const hole = holes.some(h => cx > h[0] && cx < h[2] && cz > h[1] && cz < h[3]);
        const s = hole ? -1 : typeof surf === 'function' ? surf(cx, cz) : surf;
        if (s < 0) { flush(i); continue; }
        if (run >= 0 && s !== runS) flush(i);
        if (run < 0) { run = i; runS = s; }
      }
      flush(xs.length - 1);
    }
  }

  /** Surface of revolution about a vertical axis. Profile points are [radius, height]. */
  lathe(cx: number, y0: number, cz: number, profile: V2[], segs: number, surf: number, o: GridOpts & { inside?: boolean; a0?: number; a1?: number; crease?: number; uvR?: number; flute?: (a: number, v: number) => number } = {}) {
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2;
    const ol = outline(profile, o.crease ?? 32);
    const uvR = o.uvR ?? Math.max(...profile.map(p => p[0]));
    const dir = o.inside ? -1 : 1;
    return this.grid(segs, ol.length - 1, (u, _v, _i, j) => {
      const a = a0 + (a1 - a0) * u * 1, q = ol[j];
      const c = Math.cos(a), s = Math.sin(a);
      const r = q.x * (o.flute ? o.flute(a, j / (ol.length - 1)) : 1);
      return {
        p: [cx + r * c, y0 + q.y, cz + r * s],
        n: [c * q.nx * dir, q.ny * dir, s * q.nx * dir],
        uv: [a * uvR, q.s],
      };
    }, surf, o);
  }

  /**
   * Runs a moulding profile along a path that lies in a plane with normal `b`.
   * Profile points are [away from the wall line, along b].
   */
  sweep(path: V3[], b: V3, profile: V2[], surf: number, o: GridOpts & { closed?: boolean; side?: 1 | -1; crease?: number } = {}) {
    const side = o.side ?? 1, closed = !!o.closed, n = path.length;
    const seg = (i: number): V3 => norm(sub(path[(i + 1) % n], path[i % n]));
    const outOf = (t: V3): V3 => { const c = cross(b, t); return [c[0] * side, c[1] * side, c[2] * side]; };
    const st: { p: V3; q: V3; k: number; n: V3; s: number }[] = [];
    let s = 0;
    const count = closed ? n + 1 : n;
    for (let i = 0; i < count; i++) {
      const id = i % n;
      const prev = closed || i > 0 ? seg((id + n - 1) % n) : seg(id);
      const next = closed || i < n - 1 ? seg(id) : seg(id - 1);
      const na = outOf(prev), nb = outOf(next);
      const mid = norm([na[0] + nb[0], na[1] + nb[1], na[2] + nb[2]]);
      const k = 1 / Math.max(0.35, dot(mid, na));
      const sharp = dot(na, nb) < 0.9;
      if (sharp && !(i === 0)) st.push({ p: path[id], q: mid, k, n: na, s });
      if (!sharp) st.push({ p: path[id], q: mid, k, n: mid, s });
      if (sharp && !(i === count - 1)) st.push({ p: path[id], q: mid, k, n: nb, s });
      if (i < count - 1) s += len(sub(path[(id + 1) % n], path[id]));
    }
    const ol = outline(profile, o.crease ?? 30);
    return this.grid(st.length - 1, ol.length - 1, (_u, _v, i, j) => {
      const a = st[i], q = ol[j];
      const p: V3 = [
        a.p[0] + a.q[0] * a.k * q.x + b[0] * q.y,
        a.p[1] + a.q[1] * a.k * q.x + b[1] * q.y,
        a.p[2] + a.q[2] * a.k * q.x + b[2] * q.y,
      ];
      return { p, n: [a.n[0] * q.nx + b[0] * q.ny, a.n[1] * q.nx + b[1] * q.ny, a.n[2] * q.nx + b[2] * q.ny], uv: [a.s, q.s] };
    }, surf, o);
  }
}

function uniq(xs: number[]): number[] {
  xs.sort((a, b) => a - b);
  return xs.filter((x, i) => i === 0 || x - xs[i - 1] > 1e-5);
}

/** Adds normals to an open outline. The normal is the direction of travel turned clockwise. */
export function outline(pts: V2[], creaseDeg = 30): Outline[] {
  const out: Outline[] = [], cos = Math.cos((creaseDeg * Math.PI) / 180);
  let s = 0;
  const N = (i: number): V2 => {
    const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy) || 1;
    return [dy / l, -dx / l];
  };
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const a = i > 0 ? N(i - 1) : N(0), b = i < pts.length - 1 ? N(i) : a;
    const [x, y] = pts[i];
    if (a[0] * b[0] + a[1] * b[1] < cos) {
      out.push({ x, y, nx: a[0], ny: a[1], s }, { x, y, nx: b[0], ny: b[1], s });
    } else {
      const nx = a[0] + b[0], ny = a[1] + b[1], l = Math.hypot(nx, ny) || 1;
      out.push({ x, y, nx: nx / l, ny: ny / l, s });
    }
  }
  return out;
}

/** Sine-eased quarter curves, for profiles. */
export function curve(from: V2, to: V2, bulge: number, n = 5): V2[] {
  const out: V2[] = [];
  const dx = to[0] - from[0], dy = to[1] - from[1];
  for (let i = 1; i <= n; i++) {
    const t = i / n, b = Math.sin(t * Math.PI) * bulge;
    out.push([from[0] + dx * t + dy * b, from[1] + dy * t - dx * b]);
  }
  return out;
}
