/** Test bench: builds a palace and draws single frames on request. */
import { buildPalace, OUTSIDE, LAKE, type Palace, type RoomSpec } from './arch/palace';
import { buildChunks, packLightmap } from './geom/assemble';
import { bake, unpackE5, SUN_POWER, sunColor } from './light/job';
import { sunAt } from './light/sky';
import { QUALITY, Renderer, type View } from './render/renderer';

const w = window as unknown as Record<string, unknown>;
const cv = document.getElementById('c') as HTMLCanvasElement;
let R: Renderer, P: Palace;
const sun = sunAt(2.35, 0.7);
w.build = async (specs: RoomSpec[], seed: string, steps: number[], q: 'low' | 'medium' | 'high') => {
  const t0 = performance.now();
  P = buildPalace(specs, seed);
  const t1 = performance.now();
  const { W, H, used } = packLightmap(P.patches);
  const ch = buildChunks(P.patches, P.table, W, H);
  const t2 = performance.now();
  R = new Renderer(cv, QUALITY[q]);
  R.setScene(ch.filter(c => c.id !== LAKE), P.table.pack(), ch.find(c => c.id === LAKE) ?? null);
  R.resize(innerWidth, innerHeight, 1);
  const layers = P.labels.map((_, i) => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.font = '600 64px serif'; x.textAlign = 'center'; x.fillText('Term ' + i, 256, 84); const d = x.getImageData(0, 0, 512, 128).data, o = new Uint8Array(512 * 128); for (let k = 0; k < o.length; k++) o[k] = d[k * 4 + 3]; return o; });
  R.setText(layers, 512, 128);
  R.light = { sunDir: sun, sunCol: sunColor(sun), skyGain: 1, night: 0, dayTint: [1, 1, 1], lampGain: 0 };
  R.bakeSky(sun, SUN_POWER, 3);
  R.bakeShadow(sun, P.lo, P.hi);
  const t3 = performance.now();
  if (steps.length) {
    const l = await bake(P, sun, { workers: 4, steps });
    R.setLightmaps(l.W, l.H, unpackE5(l.day), unpackE5(l.lamp));
    w.light = l;
  }
  const t4 = performance.now();
  R.rings = P.rings;
  for (const r of P.rooms) R.rooms.set(r.i, { id: r.i, dim: 1, lamps: r.stations.map(s => ({ p: s.lamp, b: 1 })), lo: r.lo, hi: r.hi, eye: r.eye, avgDay: [1, 1, 1], avgLamp: [1, 1, 1], cube: null });
  const l = w.light as { probes: Float32Array } | undefined, ns = P.rooms.reduce((a, r) => a + r.stations.length, 0);
  if (l) for (const r of P.rooms) { const v = R.rooms.get(r.i)!, o = (ns + r.i) * 54; for (let k = 0; k < 3; k++) { v.avgDay[k] = l.probes[o + k] * 0.282; v.avgLamp[k] = l.probes[o + 27 + k] * 0.282; } R.captureRoom(v, [r.i - 1, r.i, r.i + 1, OUTSIDE]); }
  return { tris: ch.map(c => [c.id, c.index.length / 3]), W, H, used, ms: [t1 - t0, t2 - t1, t3 - t2, t4 - t3].map(Math.round), rooms: P.rooms.map(r => ({ k: r.spec.kind, rect: r.rect, y: r.y, exit: r.exit, bare: [...r.bare], st: r.stations.map(s => [s.stand, s.pos]) })), island: P.island, start: P.start, route: P.route };
};
w.shot = (v: View, o: { plane?: number | null; vis?: number[] | null; lake?: boolean; n?: number; gain?: number } = {}) => {
  R.resetExposure();
  for (let i = 0; i < (o.n ?? 1); i++) { R.time += 0.1; R.frame(v, { vis: o.vis ?? null, plane: o.plane ?? null, lake: o.lake ?? true, dt: 0.1, gain: o.gain }); }
  const e = R.gl.getError();
  return { e, url: cv.toDataURL('image/jpeg', 0.9) };
};
w.consts = { OUTSIDE, LAKE };
w.ready = true;

// Contact sheets of the storeroom, lit by a plain studio.
import { sculpt } from './sculpt/build';
import { THINGS } from './sculpt/things';
import { moveM, trs } from './core/math';
w.names = Object.keys(THINGS);
w.studio = () => {
  R = new Renderer(cv, QUALITY.medium); R.resize(innerWidth, innerHeight, 1);
  R.light = { sunDir: sunAt(2.5, 0.8), sunCol: [9, 8, 6.6], skyGain: 1, night: 0, dayTint: [1, 1, 1], lampGain: 0 };
  R.bakeSky(sun, SUN_POWER, 3);
};
w.objects = (names: string[], cols: number, detail = 84) => {
  R.setScene([], new Float32Array(20), null);
  const sh = new Float32Array(54); [9, 9.4, 10.5].forEach((v, k) => { sh[k] = v; sh[3 + k] = v * 0.35; });
  const rows = Math.ceil(names.length / cols), ms: [string, number, number][] = [];
  names.forEach((n, i) => {
    const t = performance.now(), d = sculpt(THINGS[n][0](), detail); ms.push([n, Math.round(performance.now() - t), d.index.length / 3]);
    R.props.push({ mesh: R.mesh(d), model: trs([(i % cols - (cols - 1) / 2) * 1.35, ((rows - 1) / 2 - Math.floor(i / cols)) * 1.4 - 0.5, 0], 0.35), room: -1, sh, fade: 1, tint: [1, 1, 1], shadow: true });
  });
  R.bakeShadow(R.light.sunDir, [-8, -8, -2], [8, 8, 2]);
  R.resetExposure(); R.frame({ eye: [0, rows * 0.35, 20], at: [0, 0, 0], fov: 0.1, ortho: rows * 0.71 }, { vis: null, plane: null, lake: false, dt: 0.1, exposure: [0.16, 0.16], haze: 0 });
  return { url: cv.toDataURL('image/jpeg', 0.92), ms };
};
void moveM;

// Prebakes a demo: reads the chapter, builds its palace and traces its light at full quality.
import { getReader } from './app/shelf';
import { SUN } from './app/stage';
import { specsOf } from './app/specs';
import { saveLight } from './light/job';
import { fromText } from './reader/read';
w.prebake = async (md: string, rays: number[]) => {
  const c = (await getReader()).read(fromText(md)), l = await bake(buildPalace(specsOf(c), c.title), SUN, { workers: 4, steps: rays, probeRays: 1200 }), z = await saveLight(l);
  let s = ''; for (let i = 0; i < z.length; i += 8192) s += String.fromCharCode(...z.subarray(i, i + 8192));
  return { chapter: JSON.stringify(c), light: btoa(s), W: l.W, H: l.H };
};
