import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SUN } from '../src/app/stage';
import { specsOf } from '../src/app/specs';
import { Nav } from '../src/app/path';
import { buildPalace, Ground, layout, type RoomSpec } from '../src/arch/palace';
import type { RoomKind } from '../src/arch/rooms';
import { Rng } from '../src/core/math';
import { packLightmap } from '../src/geom/assemble';
import { loadLight, saveLight, unpackE5 } from '../src/light/job';
import { THINGS } from '../src/sculpt/things';
import { sculpt } from '../src/sculpt/build';

const KINDS: RoomKind[] = ['hall', 'stepwell', 'rotunda', 'mirror', 'garden', 'cascade', 'gallery', 'kiosk'];
const random = (seed: number): RoomSpec[] => { const r = new Rng(seed), n = 1 + r.int(8); return Array.from({ length: n }, () => { const kind = r.pick(KINDS), k = kind === 'kiosk' ? 1 + r.int(3) : 2 + r.int(4); return { kind, n: k, pigment: r.int(9), pigment2: kind === 'mirror' ? r.int(9) : undefined, gaps: kind === 'gallery' ? Array.from({ length: k - 1 }, () => r.range(0.85, 1.7)) : undefined }; }); };

describe('the architect', () => {
  it('never lets two rooms overlap', () => { for (let s = 0; s < 40; s++) { const R = layout(random(s), 's' + s); for (let i = 0; i < R.length; i++) for (let j = 0; j < i; j++) { const a = R[i].rect, b = R[j].rect; expect(a.x0 < b.x1 - 0.01 && b.x0 < a.x1 - 0.01 && a.z0 < b.z1 - 0.01 && b.z0 < a.z1 - 0.01, `seed ${s}, rooms ${i} and ${j}`).toBe(false); } } });
  it('lets you walk to every statue without passing through a wall', () => {
    for (let s = 0; s < 16; s++) { const P = buildPalace(random(s), 's' + s), g = new Ground(P); 
      for (const r of P.rooms) for (const q of r.stations) expect(g.ok(q.stand[0], q.stand[2]), `seed ${s} ${r.spec.kind}`).toBe(true);
      const nav = new Nav(g, P), st = P.rooms.flatMap(r => r.stations.map(q => ({ q, k: r.spec.kind }))), r0 = P.route[0].p; let x = r0[0], z = r0[2];
      for (const { q, k } of st) { const w = nav.find(x, z, q.stand[0], q.stand[2]); expect(w, `seed ${s}, no way to a statue in the ${k}`).not.toBeNull(); for (const b of w!) { expect(nav.clear(x, z, b[0], b[2]) || Math.hypot(b[0] - x, b[2] - z) < 0.4, `seed ${s}, blocked in the ${k}`).toBe(true); x = b[0]; z = b[2]; } }
    }
  });
  it('fits the shipped light to the shipped chapters', async () => { for (const n of ['volcanoes', 'heart', 'revolution']) { const c = JSON.parse(readFileSync(new URL(`../public/demo/${n}.json`, import.meta.url), 'utf8')), p = buildPalace(specsOf(c), c.title), { W, H } = packLightmap(p.patches), l = await loadLight(new Uint8Array(readFileSync(new URL(`../public/demo/${n}.light`, import.meta.url)))); expect([l.W, l.H]).toEqual([W, H]); expect(l.probes.length).toBe((p.rooms.length + p.rooms.reduce((a, r) => a + r.stations.length, 0)) * 54); expect([...l.probes].every(Number.isFinite)).toBe(true); } });
  it('saves and reopens light to within one percent', async () => { const l = { W: 4, H: 2, day: new Uint32Array([1, 2, 3e9, 4, 5, 6, 7, 4294967294].map(v => (v & ~1) >>> 0)), lamp: new Uint32Array(8), probes: new Float32Array([1.5, -2]) }, k = await loadLight(await saveLight(l)); const a = unpackE5(l.day), b = unpackE5(k.day); a.forEach((v, i) => expect(Math.abs(b[i] - v)).toBeLessThanOrEqual(0.01 * Math.max(...a.slice(i - (i % 4), i - (i % 4) + 3)) + 1e-6)); expect([...k.probes]).toEqual([1.5, -2]); });
  it('has the sun above the horizon', () => { expect(SUN[1]).toBeGreaterThan(0.2); });
});
describe('the sculptor', () => {
  it('carves every object without holes in the data', () => { for (const [n, [f]] of Object.entries(THINGS)) { const m = sculpt(f(), 28), v = new Float32Array(m.verts); expect(m.index.length, n).toBeGreaterThan(60); for (let i = 0; i < v.length; i += 5) expect(Number.isFinite(v[i] + v[i + 1] + v[i + 2]), n).toBe(true); expect(m.hi[1] - m.lo[1], n).toBeLessThan(1.2); } }, 60000);
});
