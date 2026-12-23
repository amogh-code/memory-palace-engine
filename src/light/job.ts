/** Runs a light bake across every core, and keeps the result in a form small enough to ship. */
import type { Palace } from '../arch/palace';
import { bakePatches, packLightmap, rayScene } from '../geom/assemble';
import { packE5, type BakePatch, type BakeScene } from './bake';
import type { V3 } from '../core/math';
import { bakeSky, sunTint } from './sky';
import type { BakeAsk } from '../worker/bake.worker';

export const SUN_POWER = 20;
/** Late-afternoon warmth on top of what the air does by itself. */
export const sunColor = (d: V3): V3 => { const t = sunTint(d), w = [1.12, 0.93, 0.7]; return [0, 1, 2].map(i => t[i] * w[i] * SUN_POWER) as V3; };
/** Rooms get a little more bounce than physics gives them, so pigment glows instead of going black. */
const BOUNCE = 1.45;
export const LAMP: V3 = [2.6, 1.56, 0.62];

export interface Light { W: number; H: number; day: Uint32Array; lamp: Uint32Array; /** Nine harmonics by three colours, day then lamps, per station then per room. */ probes: Float32Array }
export interface Step { sun?: [number, number]; rays?: number }
export interface JobOpts { workers: number; steps: number[]; onLight?: (l: Light, step: number) => void; onProgress?: (k: number) => void; extra?: Float32Array[]; probeRays?: number; signal?: { stop: boolean } }

export function bakeScene(p: Palace, sun: V3, extra: Float32Array[] = []): BakeScene {
  const { W, H } = packLightmap(p.patches);
  const n = p.table.list.length, albedo = new Float32Array(n * 3), glow = new Float32Array(n * 3), lamps: number[] = [];
  for (let i = 0; i < n; i++) { albedo.set(p.table.albedo(i), i * 3); const s = p.table.list[i]; if (s.glow) glow.set(s.tint.map(c => c * s.glow), i * 3); }
  for (const r of p.rooms) for (const s of r.stations) lamps.push(s.lamp[0], s.lamp[1] + 0.14, s.lamp[2], ...LAMP);
  return { tris: rayScene(p.patches, p.table, extra), albedo, glow, W, H, patches: bakePatches(p.patches), sky: bakeSky(sun, SUN_POWER), sun: { dir: sun, color: sunColor(sun), size: 0.012 }, lamps: new Float32Array(lamps) };
}

/** Points that light the sculptures: one per station, then one per room. */
export function probePoints(p: Palace): number[] {
  const o: number[] = [];
  for (const r of p.rooms) for (const s of r.stations) o.push(s.pos[0] + Math.sin(s.yaw) * 0.35, s.pos[1] + s.size * 0.55, s.pos[2] + Math.cos(s.yaw) * 0.35);
  for (const r of p.rooms) o.push(...r.eye);
  return o;
}

export async function bake(p: Palace, sun: V3, o: JobOpts): Promise<Light> {
  const scene = bakeScene(p, sun, o.extra), { W, H, patches, albedo } = scene, N = W * H;
  const pool = Array.from({ length: o.workers }, () => new Worker(new URL('../worker/bake.worker.ts', import.meta.url), { type: 'module' }));
  let next = 1, doneWork = 0;
  const wait = new Map<number, (r: { a: Float32Array; b: Float32Array }) => void>();
  const free: Worker[] = pool.slice(), queue: { m: BakeAsk; id: number }[] = [];
  const kick = () => { while (free.length && queue.length) { const w = free.shift()!, q = queue.shift()!; w.postMessage(q.m); } };
  let fail: (e: Error) => void = () => {};
  const failed = new Promise<never>((_, r) => { fail = r; });
  failed.catch(() => {});
  for (const w of pool) {
    w.onmessage = e => { wait.get(e.data.id)?.(e.data); wait.delete(e.data.id); free.push(w); kick(); };
    w.onerror = e => fail(new Error(e.message || 'bake worker'));
    w.postMessage({ t: 'init', scene } satisfies BakeAsk);
  }
  const ask = (m: { t: 'direct' | 'gather' | 'probe' } & Record<string, unknown>) => Promise.race([failed, new Promise<{ a: Float32Array; b: Float32Array }>(res => { const id = next++; wait.set(id, res); queue.push({ m: { ...m, id } as unknown as BakeAsk, id }); kick(); })]);
  // Hand out patches in batches of similar cost.
  const batches: number[][] = []; let cur: number[] = [], c = 0;
  patches.forEach((q, i) => { cur.push(i); c += q.lw * q.lh; if (c > 5000) { batches.push(cur); cur = []; c = 0; } });
  if (cur.length) batches.push(cur);
  const total = batches.length * (2 + o.steps.reduce((a, b) => a + b, 0) / 8);
  const tick = (k: number) => { doneWork += k; o.onProgress?.(Math.min(1, doneWork / total)); };
  try {
    const sunV = new Float32Array(N), lampD = new Float32Array(N * 3), day = new Float32Array(N * 3), lamp = new Float32Array(N * 3), surf = new Uint16Array(N), boost = new Float32Array(N).fill(1);
    for (const q of patches) for (let y = 0; y < q.lh; y++) for (let x = 0; x < q.lw; x++) surf[(q.ly + y) * W + q.lx + x] = q.surf;
    for (const q of p.patches) if (q.lw && q.chunk >= 0) for (let y = 0; y < q.lh; y++) boost.fill(BOUNCE, (q.ly + y) * W + q.lx, (q.ly + y) * W + q.lx + q.lw);
    const spread = (ids: number[], src: Float32Array, dst: Float32Array, k: number) => { let at = 0; for (const id of ids) { const q: BakePatch = patches[id]; for (let y = 0; y < q.lh; y++) { dst.set(src.subarray(at, at + q.lw * k), ((q.ly + y) * W + q.lx) * k); at += q.lw * k; } } };
    await Promise.all(batches.map(async ids => { const r = await ask({ t: 'direct', ids, sun: 4, lamp: 2 }); spread(ids, r.a, sunV, 1); spread(ids, r.b, lampD, 3); tick(2); }));
    const S = scene.sun.color;
    const result = (): Light => {
      const D = new Uint32Array(N), L = new Uint32Array(N);
      for (let i = 0; i < N; i++) { const k = i * 3; const f = boost[i]; D[i] = packE5(day[k] * f, day[k + 1] * f, day[k + 2] * f); L[i] = packE5(lamp[k] + lampD[k], lamp[k + 1] + lampD[k + 1], lamp[k + 2] + lampD[k + 2]); }
      return { W, H, day: D, lamp: L, probes: new Float32Array(0) };
    };
    // Sun splashes are spread out a little before they bounce. It costs no visible detail and removes most of the noise.
    const soft = blurIn(patches, W, sunV, 1); const softLamp = blurIn(patches, W, lampD, 3);
    const send = () => {
      const D = new Uint32Array(N), L = new Uint32Array(N);
      for (let i = 0; i < N; i++) { const k = i * 3, a = surf[i] * 3, s = soft[i], f = boost[i]; D[i] = packE5(albedo[a] * (day[k] * f + s * S[0]), albedo[a + 1] * (day[k + 1] * f + s * S[1]), albedo[a + 2] * (day[k + 2] * f + s * S[2])); L[i] = packE5(albedo[a] * (lamp[k] + softLamp[k]), albedo[a + 1] * (lamp[k + 1] + softLamp[k + 1]), albedo[a + 2] * (lamp[k + 2] + softLamp[k + 2])); }
      for (const w of pool) w.postMessage({ t: 'light', day: D, lamp: L } satisfies BakeAsk);
    };
    const pts = probePoints(p);
    const probe = async () => {
      const out = new Float32Array((pts.length / 3) * 54), jobs: Promise<void>[] = [];
      for (let i = 0; i < pts.length; i += 12) jobs.push(ask({ t: 'probe', pts: pts.slice(i, i + 12), rays: o.probeRays ?? 700 }).then(r => { out.set(r.a, (i / 3) * 54); }));
      await Promise.all(jobs); return out;
    };
    let l: Light = result();
    for (let s = 0; s < o.steps.length; s++) {
      send();
      await Promise.all(batches.map(async ids => { if (o.signal?.stop) return; const r = await ask({ t: 'gather', ids, rays: o.steps[s], pass: s }); spread(ids, r.a, day, 3); spread(ids, r.b, lamp, 3); tick(o.steps[s] / 8); }));
      if (o.signal?.stop) break;
      send(); l = result(); l.probes = await probe();
      o.onLight?.(l, s);
    }
    return l;
  } finally { for (const w of pool) w.terminate(); }
}

function blurIn(ps: BakePatch[], W: number, a: Float32Array, k: number): Float32Array {
  const o = new Float32Array(a.length), R = 3;
  for (const q of ps) for (let y = 0; y < q.lh; y++) for (let x = 0; x < q.lw; x++) for (let c = 0; c < k; c++) {
    let s = 0, n = 0;
    for (let j = Math.max(0, y - R); j <= Math.min(q.lh - 1, y + R); j++) for (let i = Math.max(0, x - R); i <= Math.min(q.lw - 1, x + R); i++) { s += a[((q.ly + j) * W + q.lx + i) * k + c]; n++; }
    o[((q.ly + y) * W + q.lx + x) * k + c] = s / n;
  }
  return o;
}

const SC = new Float64Array(32); for (let e = 0; e < 32; e++) SC[e] = Math.pow(2, e - 24);
/** Unpacks shared-exponent light into the float texture the GPU wants. */
export function unpackE5(a: Uint32Array): Float32Array {
  const o = new Float32Array(a.length * 4);
  for (let i = 0; i < a.length; i++) { const c = a[i], s = SC[c >>> 27]; o[i * 4] = (c & 511) * s; o[i * 4 + 1] = ((c >>> 9) & 511) * s; o[i * 4 + 2] = ((c >>> 18) & 511) * s; o[i * 4 + 3] = 1; }
  return o;
}

const pipe = async (b: Uint8Array, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(s as unknown as ReadableWritablePair<Uint8Array, Uint8Array<ArrayBuffer>>)).arrayBuffer());

/** Bytes are split into planes and differenced along rows, which squeezes to about a third. */
export async function saveLight(l: Light): Promise<Uint8Array> {
  const N = l.W * l.H, b = new Uint8Array(16 + N * 8 + l.probes.byteLength), v = new DataView(b.buffer);
  v.setUint32(0, 0x4d504c31); v.setUint32(4, l.W); v.setUint32(8, l.H); v.setUint32(12, l.probes.length);
  let at = 16;
  for (const a of [l.day, l.lamp]) for (const f of FIELDS) { let p = 0; for (let i = 0; i < N; i++) { const q = f(a[i]); b[at++] = (q - p) & 255; p = q; } }
  b.set(new Uint8Array(l.probes.buffer, l.probes.byteOffset, l.probes.byteLength), at);
  return pipe(b, new CompressionStream('deflate-raw'));
}
const FIELDS = [(c: number) => (c >>> 1) & 255, (c: number) => (c >>> 10) & 255, (c: number) => (c >>> 19) & 255, (c: number) => c >>> 27];
export async function loadLight(z: Uint8Array): Promise<Light> {
  const b = await pipe(z, new DecompressionStream('deflate-raw')), v = new DataView(b.buffer);
  if (v.getUint32(0) !== 0x4d504c31) throw new Error('bad light file');
  const W = v.getUint32(4), H = v.getUint32(8), np = v.getUint32(12), N = W * H, out = [new Uint32Array(N), new Uint32Array(N)];
  let at = 16;
  for (const a of out) for (const s of [1, 10, 19, 27]) { let p = 0; for (let i = 0; i < N; i++) { p = (p + b[at++]) & 255; a[i] = (a[i] | (p << s)) >>> 0; } }
  return { W, H, day: out[0], lamp: out[1], probes: new Float32Array(b.slice(at, at + np * 4).buffer) };
}
