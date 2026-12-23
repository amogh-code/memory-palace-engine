/**
 * Lightmap baker. Each texel gathers light from the room around it. Bounces
 * come from the previous pass's lightmap, so one ray per sample is enough no
 * matter how many times the light has already bounced.
 */
import { buildBvh, hit, trace, type Bvh, type TriScene } from './bvh';

export interface BakePatch { nu: number; nv: number; pos: Float32Array; nrm: Float32Array; surf: number; lw: number; lh: number; lx: number; ly: number }

export interface BakeScene {
  tris: TriScene;
  albedo: Float32Array;
  glow: Float32Array;
  W: number; H: number;
  patches: BakePatch[];
  sky: { w: number; h: number; data: Float32Array };
  sun: { dir: [number, number, number]; color: [number, number, number]; size: number };
  /** x y z r g b per lamp. */
  lamps: Float32Array;
}

export interface DirectResult { sun: Float32Array; lamp: Float32Array }
export interface GatherResult { day: Float32Array; lamp: Float32Array }

const SCALE = new Float64Array(32);
for (let e = 0; e < 32; e++) SCALE[e] = Math.pow(2, e - 15 - 9);

/** Shared-exponent colour in 32 bits. */
export function packE5(r: number, g: number, b: number): number {
  const m = Math.max(r, g, b);
  if (!(m > 1e-7)) return 0;
  const e = Math.min(31, Math.max(0, Math.floor(Math.log2(m)) + 16));
  const s = 1 / SCALE[e];
  return ((Math.min(511, r * s) | 0) | ((Math.min(511, g * s) | 0) << 9) | ((Math.min(511, b * s) | 0) << 18) | (e << 27)) >>> 0;
}

export class Baker {
  private bvh: Bvh;
  private rs = 1;
  private pts: Float32Array[] = [];
  day: Uint32Array; lamp: Uint32Array;

  constructor(readonly s: BakeScene) {
    this.bvh = buildBvh(s.tris);
    this.day = new Uint32Array(s.W * s.H);
    this.lamp = new Uint32Array(s.W * s.H);
  }

  private rnd = () => {
    this.rs = (Math.imul(this.rs, 1664525) + 1013904223) | 0;
    return ((this.rs >>> 8) & 0xffffff) / 0x1000000;
  };

  private occluded(x: number, y: number, z: number, dx: number, dy: number, dz: number, t: number) {
    return trace(this.bvh, this.s.tris.surf, x, y, z, dx, dy, dz, t, true, this.rnd);
  }

  /** Walks the texels of a patch, interpolating position and normal over its grid. */
  private texels(p: BakePatch, f: (k: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, tx: number, ty: number) => void) {
    const { nu, nv, pos: P, nrm: N, lw, lh } = p, w = nu + 1;
    for (let ty = 0; ty < lh; ty++) {
      let v = (ty / (lh - 1)) * nv, j = Math.min(nv - 1, v | 0); v -= j;
      for (let tx = 0; tx < lw; tx++) {
        let u = (tx / (lw - 1)) * nu, i = Math.min(nu - 1, u | 0); u -= i;
        // Pull edge texels in a little so they do not start inside a neighbour.
        const uu = u * 0.96 + 0.02, vv = v * 0.96 + 0.02;
        const a = (j * w + i) * 3, b = a + 3, c = a + w * 3, d = c + 3;
        const wa = (1 - uu) * (1 - vv), wb = uu * (1 - vv), wc = (1 - uu) * vv, wd = uu * vv;
        const nx = N[a] * wa + N[b] * wb + N[c] * wc + N[d] * wd;
        const ny = N[a + 1] * wa + N[b + 1] * wb + N[c + 1] * wc + N[d + 1] * wd;
        const nz = N[a + 2] * wa + N[b + 2] * wb + N[c + 2] * wc + N[d + 2] * wd;
        const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        f(ty * lw + tx,
          P[a] * wa + P[b] * wb + P[c] * wc + P[d] * wd,
          P[a + 1] * wa + P[b + 1] * wb + P[c + 1] * wc + P[d + 1] * wd,
          P[a + 2] * wa + P[b + 2] * wb + P[c + 2] * wc + P[d + 2] * wd,
          nx * l, ny * l, nz * l, tx, ty);
      }
    }
  }

  /** Sun visibility (used only for bounced light) and direct lamp light. */
  direct(ids: number[], sunRays: number, lampRays: number): DirectResult {
    let n = 0;
    for (const id of ids) n += this.s.patches[id].lw * this.s.patches[id].lh;
    const sun = new Float32Array(n), lamp = new Float32Array(n * 3);
    const S = this.s.sun, L = this.s.lamps, nl = L.length / 6;
    let base = 0;
    for (const id of ids) {
      const p = this.s.patches[id];
      this.rs = (id * 7919 + 17) | 0;
      this.texels(p, (k, x, y, z, nx, ny, nz) => {
        const o = base + k, e = 0.015, px = x + nx * e, py = y + ny * e, pz = z + nz * e;
        const c = nx * S.dir[0] + ny * S.dir[1] + nz * S.dir[2];
        if (c > 0 && S.color[0] > 0) {
          let v = 0;
          for (let i = 0; i < sunRays; i++) {
            const j = S.size, dx = S.dir[0] + (this.rnd() - 0.5) * j, dy = S.dir[1] + (this.rnd() - 0.5) * j, dz = S.dir[2] + (this.rnd() - 0.5) * j;
            if (!this.occluded(px, py, pz, dx, dy, dz, 400)) v++;
          }
          sun[o] = (c * v) / sunRays;
        }
        for (let i = 0; i < nl; i++) {
          const q = i * 6, ax = L[q] - px, ay = L[q + 1] - py, az = L[q + 2] - pz, d2 = ax * ax + ay * ay + az * az;
          if (d2 > 170) continue;
          const d = Math.sqrt(d2), cs = (ax * nx + ay * ny + az * nz) / d;
          if (cs <= 0) continue;
          let v = 0;
          for (let r = 0; r < lampRays; r++) {
            const j = 0.07, bx = ax + (this.rnd() - 0.5) * j, by = ay + (this.rnd() - 0.5) * j, bz = az + (this.rnd() - 0.5) * j;
            const m = Math.sqrt(bx * bx + by * by + bz * bz);
            if (!this.occluded(px, py, pz, bx / m, by / m, bz / m, m - 0.05)) v++;
          }
          if (!v) continue;
          const f = ((cs / (d2 + 0.02)) * v) / lampRays;
          lamp[o * 3] += L[q + 3] * f; lamp[o * 3 + 1] += L[q + 4] * f; lamp[o * 3 + 2] += L[q + 5] * f;
        }
      });
      base += p.lw * p.lh;
    }
    return { sun, lamp };
  }

  private samples(n: number): Float32Array {
    if (this.pts[n]) return this.pts[n];
    const a = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { a[i * 2] = (0.5 + i * 0.7548776662466927) % 1; a[i * 2 + 1] = (0.5 + i * 0.5698402909980532) % 1; }
    return (this.pts[n] = a);
  }

  gather(ids: number[], rays: number, pass: number): GatherResult {
    let n = 0;
    for (const id of ids) n += this.s.patches[id].lw * this.s.patches[id].lh;
    const day = new Float32Array(n * 3), lamp = new Float32Array(n * 3);
    const { tris, sky, W, glow } = this.s, luv = tris.luv, pts = this.samples(rays);
    const out = new Float32Array(3);
    let base = 0;
    for (const id of ids) {
      const p = this.s.patches[id], cnt = p.lw * p.lh;
      const D = day.subarray(base * 3, (base + cnt) * 3), M = lamp.subarray(base * 3, (base + cnt) * 3);
      const bad = new Uint8Array(cnt);
      let anyBad = false;
      this.rs = (id * 104729 + pass * 7907 + 3) | 0;
      this.texels(p, (k, x, y, z, nx, ny, nz, tx, ty) => {
        const e = 0.012, px = x + nx * e, py = y + ny * e, pz = z + nz * e;
        // Orthonormal basis from the normal (Duff et al. 2017).
        const sg = nz >= 0 ? 1 : -1, a = -1 / (sg + nz), b = nx * ny * a;
        const t0 = 1 + sg * nx * nx * a, t1 = sg * b, t2 = -sg * nx, b0 = b, b1 = sg + ny * ny * a, b2 = -ny;
        const X = p.lx + tx + pass * 5.588238, Y = p.ly + ty + pass * 3.1337;
        const j0 = (52.9829189 * ((0.06711056 * X + 0.00583715 * Y) % 1)) % 1;
        const j1 = (52.9829189 * ((0.06711056 * (Y + 47) + 0.00583715 * (X + 17)) % 1)) % 1;
        let r0 = 0, g0 = 0, q0 = 0, r1 = 0, g1 = 0, q1 = 0, backs = 0;
        for (let i = 0; i < rays; i++) {
          let u = pts[i * 2] + j0, v = pts[i * 2 + 1] + j1;
          if (u >= 1) u -= 1; if (v >= 1) v -= 1;
          const r = Math.sqrt(u), ph = v * 6.283185307, cx = r * Math.cos(ph), cy = r * Math.sin(ph), cz = Math.sqrt(1 - u);
          const dx = t0 * cx + b0 * cy + nx * cz, dy = t1 * cx + b1 * cy + ny * cz, dz = t2 * cx + b2 * cy + nz * cz;
          if (!trace(this.bvh, tris.surf, px, py, pz, dx, dy, dz, 400, false, this.rnd)) {
            skyAt(sky, dx, dy, dz, out);
            r0 += out[0] * Math.PI; g0 += out[1] * Math.PI; q0 += out[2] * Math.PI;
            continue;
          }
          if (hit.back) { backs++; continue; }
          const t = hit.tri * 6, w0 = 1 - hit.u - hit.v;
          const lx = (luv[t] * w0 + luv[t + 2] * hit.u + luv[t + 4] * hit.v + 0.5) | 0;
          const ly = (luv[t + 1] * w0 + luv[t + 3] * hit.u + luv[t + 5] * hit.v + 0.5) | 0;
          if (luv[t] >= 0) {
            const c = this.day[ly * W + lx], s = SCALE[c >>> 27];
            r0 += (c & 511) * s; g0 += ((c >>> 9) & 511) * s; q0 += ((c >>> 18) & 511) * s;
            const c2 = this.lamp[ly * W + lx], s2 = SCALE[c2 >>> 27];
            r1 += (c2 & 511) * s2; g1 += ((c2 >>> 9) & 511) * s2; q1 += ((c2 >>> 18) & 511) * s2;
          }
          const gl = (tris.surf[hit.tri] & 0xffff) * 3;
          if (glow[gl] > 0) { r1 += glow[gl]; g1 += glow[gl + 1]; q1 += glow[gl + 2]; }
        }
        if (backs > rays * 0.35) { bad[k] = 1; anyBad = true; return; }
        const m = 1 / Math.max(1, rays - backs), o = k * 3;
        D[o] = r0 * m; D[o + 1] = g0 * m; D[o + 2] = q0 * m;
        M[o] = r1 * m; M[o + 1] = g1 * m; M[o + 2] = q1 * m;
      });
      if (anyBad) { fillBad(D, bad.slice(), p.lw, p.lh); fillBad(M, bad, p.lw, p.lh); }
      if (p.lw > 3 && p.lh > 3) { denoise(D, p.lw, p.lh, rays); denoise(M, p.lw, p.lh, rays); }
      base += cnt;
    }
    return { day, lamp };
  }

  /** Light arriving from every direction at a point, as nine spherical harmonics per colour, for day then lamps. */
  probe(x: number, y: number, z: number, rays: number): Float32Array {
    const sh = new Float32Array(54), { tris, sky, W } = this.s, luv = tris.luv, out = new Float32Array(3);
    this.rs = ((x * 1000) | 0) ^ ((z * 7000) | 0) ^ 99;
    for (let i = 0; i < rays; i++) {
      const cz = 1 - (2 * (i + 0.5)) / rays, r = Math.sqrt(1 - cz * cz), ph = i * 2.399963229728653;
      const dx = r * Math.cos(ph), dy = cz, dz = r * Math.sin(ph);
      let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0;
      if (!trace(this.bvh, tris.surf, x, y, z, dx, dy, dz, 400, false, this.rnd)) { skyAt(sky, dx, dy, dz, out); a = out[0]; b = out[1]; c = out[2]; }
      else if (!hit.back) {
        const t = hit.tri * 6, w0 = 1 - hit.u - hit.v;
        const lx = (luv[t] * w0 + luv[t + 2] * hit.u + luv[t + 4] * hit.v + 0.5) | 0;
        const ly = (luv[t + 1] * w0 + luv[t + 3] * hit.u + luv[t + 5] * hit.v + 0.5) | 0;
        if (luv[t] >= 0) {
          const q = this.day[ly * W + lx], s = SCALE[q >>> 27] / Math.PI;
          a = (q & 511) * s; b = ((q >>> 9) & 511) * s; c = ((q >>> 18) & 511) * s;
          const q2 = this.lamp[ly * W + lx], s2 = SCALE[q2 >>> 27] / Math.PI;
          d = (q2 & 511) * s2; e = ((q2 >>> 9) & 511) * s2; f = ((q2 >>> 18) & 511) * s2;
        }
      }
      const Y = [0.282095, 0.488603 * dy, 0.488603 * dz, 0.488603 * dx, 1.092548 * dx * dy, 1.092548 * dy * dz, 0.315392 * (3 * dz * dz - 1), 1.092548 * dx * dz, 0.546274 * (dx * dx - dy * dy)];
      for (let k = 0; k < 9; k++) {
        sh[k * 3] += a * Y[k]; sh[k * 3 + 1] += b * Y[k]; sh[k * 3 + 2] += c * Y[k];
        sh[27 + k * 3] += d * Y[k]; sh[28 + k * 3] += e * Y[k]; sh[29 + k * 3] += f * Y[k];
      }
    }
    // Convolve with the cosine lobe so the shader gets irradiance.
    const A = [Math.PI, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398], w = (4 * Math.PI) / rays;
    for (let h = 0; h < 2; h++) for (let k = 0; k < 9; k++) for (let c = 0; c < 3; c++) sh[h * 27 + k * 3 + c] *= w * A[k];
    return sh;
  }
}

export function skyAt(s: { w: number; h: number; data: Float32Array }, dx: number, dy: number, dz: number, out: Float32Array) {
  let u = (Math.atan2(dx, -dz) / (2 * Math.PI) + 0.5) * s.w, v = (0.5 - Math.asin(Math.max(-1, Math.min(1, dy))) / Math.PI) * s.h;
  const x = Math.min(s.w - 1, u | 0), y = Math.min(s.h - 1, v | 0), k = (y * s.w + x) * 3;
  out[0] = s.data[k]; out[1] = s.data[k + 1]; out[2] = s.data[k + 2];
}

/** Texels that start inside solid stone take the average of their good neighbours. */
function fillBad(a: Float32Array, bad: Uint8Array, w: number, h: number) {
  for (let it = 0; it < 24; it++) {
    let left = false;
    const next = bad.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (!bad[k]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const X = x + i, Y = y + j;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const q = Y * w + X;
        if (bad[q]) continue;
        r += a[q * 3]; g += a[q * 3 + 1]; b += a[q * 3 + 2]; n++;
      }
      if (n) { a[k * 3] = r / n; a[k * 3 + 1] = g / n; a[k * 3 + 2] = b / n; next[k] = 0; } else left = true;
    }
    bad.set(next);
    if (!left) break;
  }
}

/** Edge-aware blur over the patch. Wide enough to hide ray noise, shy of real shadow edges. */
/** Rooms lit through a small opening are noisy, sunny courts are not, so the strength is measured on each patch. */
function denoise(a: Float32Array, w: number, h: number, rays: number) {
  const tmp = new Float32Array(a.length), n = w * h, lum = (q: number) => a[q] + a[q + 1] + a[q + 2], near: number[] = [], rough = new Float32Array(n);
  // Pull specks towards the middle value of their neighbours.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = (y * w + x) * 3; near.length = 0;
    for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) near.push(lum((j * w + i) * 3));
    near.sort((p, q) => p - q); const m = near[near.length >> 1], L = lum(k), g = L > m * 1.35 ? (m * 1.35) / L : L < m * 0.74 ? (m * 0.74) / Math.max(L, 1e-6) : 1;
    if (L < 1e-6 && m > 0) { tmp[k] = tmp[k + 1] = tmp[k + 2] = (m * 0.74) / 3; } else { tmp[k] = a[k] * g; tmp[k + 1] = a[k + 1] * g; tmp[k + 2] = a[k + 2] * g; }
    rough[y * w + x] = Math.abs(L - near.reduce((p, q) => p + q, 0) / near.length) / (m + 1e-5);
  }
  a.set(tmp); rough.sort();
  let sig = Math.max(3.4 / Math.sqrt(rays) + 0.04, Math.min(0.9, rough[n >> 1] * 3.2));
  for (const st of [1, 2, 4]) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 3, L = lum(k);
      let r = 0, g = 0, b = 0, W = 0;
      for (let j = -2; j <= 2; j++) {
        const Y = y + j * st; if (Y < 0 || Y >= h) continue;
        for (let i = -2; i <= 2; i++) {
          const X = x + i * st; if (X < 0 || X >= w) continue;
          const q = (Y * w + X) * 3, M = lum(q), d = Math.abs(M - L) / ((M + L) * 0.5 * sig + 1e-4), f = G[i + 2] * G[j + 2] * Math.exp(-d * d * 0.5);
          r += a[q] * f; g += a[q + 1] * f; b += a[q + 2] * f; W += f;
        }
      }
      tmp[k] = r / W; tmp[k + 1] = g / W; tmp[k + 2] = b / W;
    }
    a.set(tmp); sig *= 0.75;
  }
}
const G = [0.0625, 0.25, 0.375, 0.25, 0.0625];
