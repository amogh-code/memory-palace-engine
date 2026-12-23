/** The palace as a living thing: builds it, lights it, fills it with statues, and moves it from day to night. */
import { buildPalace, Ground, LAKE, OUTSIDE, type Palace, type RoomSpec } from '../arch/palace';
import type { RoomKind } from '../arch/rooms';
import { PIGMENTS } from '../arch/surfaces';
import { chain, hash, hex, mix, moveM, Rng, rotY, rotX, scaleM, trs, type M4, type V3 } from '../core/math';
import { buildChunks, packLightmap } from '../geom/assemble';
import { bake, sunColor, SUN_POWER, unpackE5, type Light } from '../light/job';
import { sunAt } from '../light/sky';
import type { Chapter, Fact } from '../reader/read';
import { PROP_STRIDE, Renderer, type Flame, type LightState, type MeshData, type Prop, type PropMesh, type View } from '../render/renderer';
import { all, at, ball, box, cyl, F, mat, ring, rx, turn } from '../sculpt/sdf';
import { sculptRaw } from '../sculpt/build';
import type { Carver } from './carve';
import { Nav } from './path';
import { Cloth } from './cloth';

export const KIND_NAME: Record<RoomKind, string> = { stepwell: 'Stepwell', rotunda: 'Rotunda', mirror: 'Mirror Hall', garden: 'Garden', cascade: 'Cascade', gallery: 'Long Gallery', kiosk: 'Kiosk', hall: 'Pillared Hall' };
export const SUN = sunAt(2.35, 0.7);
const DAY: LightState = { sunDir: SUN, sunCol: sunColor(SUN), skyGain: 1, night: 0, dayTint: [1, 1, 1], lampGain: 0 };
const NIGHT: LightState = { sunDir: SUN, sunCol: [0.2, 0.27, 0.42], skyGain: 1, night: 1, dayTint: [0.022, 0.034, 0.066], lampGain: 0.9 };

export interface Spot { room: number; i: number; n: number; fact: Fact; pos: V3; yaw: number; stand: V3; size: number; lamp: V3; main?: Prop; aid?: Prop; sheet?: Prop; cloth?: Cloth; base: M4; aidAt: M4; spin: number; spinV: number; hop: number; hopV: number; lit: number; want: number; learned: boolean; got: boolean | null }

/** The plan every chapter turns into. The same words always build the same palace. */
export function specsOf(c: Chapter): RoomSpec[] {
  const h = hash(c.title + c.rooms.map(r => r.title).join('|')), P = PIGMENTS.length, used: number[] = [];
  return c.rooms.map((r, i) => { let p = (h + i * 4) % P; while (used.slice(-Math.min(P - 1, used.length)).includes(p)) p = (p + 1) % P; used.push(p); return { kind: r.kind, n: r.facts.length, gaps: r.gaps, pigment: p, pigment2: r.kind === 'mirror' ? (p + 4) % P : undefined }; });
}

/** Gold lettering for one plaque. At night the word is missing until you remember it. */
function plaque(term: string): Uint8Array {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; let s = 76; do { x.font = `700 ${s}px Eczar, Georgia, serif`; s -= 3; } while (x.measureText(term).width > 462 && s > 26); x.fillText(term, 256, 70);
  x.strokeStyle = '#fff'; x.lineWidth = 3; x.strokeRect(12, 12, 488, 104);
  const d = x.getImageData(0, 0, 512, 128).data, o = new Uint8Array(512 * 128); for (let k = 0; k < o.length; k++) o[k] = d[k * 4 + 3]; return o;
}

export class Stage {
  palace!: Palace; ground!: Ground; nav!: Nav; chapter!: Chapter; spots: Spot[] = []; specs: RoomSpec[] = []; private probes: Float32Array = new Float32Array(0); private stop = { stop: false };
  private doors: Prop[] = []; door = 0; private diya: MeshData | null = null; private leaf: MeshData | null = null; afloat: Flame[] = []; floatAt = 0; private dirty = new Set<number>(); private gen = 0; private flat = new Float32Array(54); private meshData = new WeakMap<PropMesh, MeshData>();
  constructor(readonly R: Renderer, readonly carver: Carver) { [6, 6.4, 7.4].forEach((v, k) => { this.flat[k] = v; this.flat[27 + k] = [2, 1.2, 0.5][k]; }); }

  build(c: Chapter): Palace {
    this.stop.stop = true; this.stop = { stop: false }; this.gen++;
    this.chapter = c; this.specs = specsOf(c);
    const P = (this.palace = buildPalace(this.specs, c.title)), R = this.R; this.ground = new Ground(P); this.nav = new Nav(this.ground, P);
    const { W, H } = packLightmap(P.patches), ch = buildChunks(P.patches, P.table, W, H);
    R.setScene(ch.filter(k => k.id !== LAKE), P.table.pack(), ch.find(k => k.id === LAKE) ?? null);
    R.setText(P.labels.map(l => plaque(c.rooms[l.room].facts[l.st].term)), 512, 128);
    R.rings = P.rings; R.deep = [0.012, 0.045, 0.05];
    for (const r of P.rooms) R.rooms.set(r.i, { id: r.i, dim: 1, lamps: r.stations.map(s => ({ p: [s.lamp[0], s.lamp[1] + 0.14, s.lamp[2]] as V3, b: 0 })), lo: r.lo, hi: r.hi, eye: r.eye, avgDay: [1, 1, 1], avgLamp: [1, 1, 1], cube: null });
    this.spots = P.rooms.flatMap(r => r.stations.map((s, i) => ({ room: r.i, i, n: 0, fact: c.rooms[r.i].facts[i], ...s, base: scaleM(1), aidAt: scaleM(1), spin: 0, spinV: 0, hop: 0, hopV: 0, lit: 0, want: 0, learned: false, got: null })));
    // Step back from the big ones until the whole statue fits in view.
    this.spots.forEach((s, i) => { s.n = i; const dx = s.stand[0] - s.pos[0], dz = s.stand[2] - s.pos[2], d = Math.hypot(dx, dz) || 1, want = s.size * 2.05; for (let k = d + 0.15; k <= want; k += 0.15) { const x = s.pos[0] + (dx / d) * k, z = s.pos[2] + (dz / d) * k; if (!this.ground.ok(x, z) || Math.abs(this.ground.height(x, z) - s.stand[1]) > 0.05) break; s.stand = [x, s.stand[1], z]; } });
    R.flames = this.spots.map(s => ({ p: [s.lamp[0], s.lamp[1] + 0.105, s.lamp[2]] as V3, b: 0, size: 0.085, room: s.room }));
    R.bakeSky(SUN, SUN_POWER, (hash(c.title) % 97) / 7); this.setLight(0); this.hang();
    R.bakeShadow(SUN, P.lo, P.hi);
    const e = new Float32Array(4); e.set([6, 6.6, 7.6, 1]); R.setLightmaps(1, 1, e, new Float32Array([1.4, 0.8, 0.3, 1]));
    return P;
  }

  /** Two studded doors at the front. */
  private hang() {
    if (!this.leaf) {
      const w = mat('#8a5630', F.wood), g = mat('#d9a441', F.gold), t = mat('#1f8f86');
      this.leaf = sculptRaw(all(at(0.49, 1.5, 0, box(0.48, 1.49, 0.04, 0.012, w)), ...[1, -1].flatMap(q => [...[0.4, 1.0, 1.6, 2.2].flatMap(y => [0.16, 0.49, 0.82].map(x => at(x, y, q * 0.045, ball(0.05, g)))), ...[0.7, 1.3, 1.9].map(y => at(0.49, y, q * 0.04, box(0.42, 0.028, 0.016, 0.008, g))), ...[0.4, 1.0, 1.6, 2.2].flatMap(y => [0.325, 0.655].map(x => at(x, y, q * 0.042, box(0.07, 0.2, 0.012, 0.01, t)))), at(0.88, 1.3, q * 0.085, rx(Math.PI / 2, ring(0.085, 0.016, g)))])));
    }
    const m = this.R.mesh(this.leaf), sh = this.flat; this.doors = [];
    for (let i = 0; i < 2; i++) { const p: Prop = { mesh: m, model: scaleM(1), room: OUTSIDE, sh, fade: 1, tint: [1, 1, 1], shadow: false }; this.doors.push(p); this.R.props.push(p); }
    this.setDoor(0);
  }
  /** Angle of the front doors, in radians. */
  setDoor(a: number) {
    this.door = a; const r = this.palace.rooms[0], z = r.plan.d / 2 + 0.3;
    this.doors[0].model = chain(r.m, moveM(-0.985, 0, z), rotY(a)); this.doors[1].model = chain(r.m, moveM(0.985, 0, z), rotY(Math.PI - a));
  }

  /** Carves and places the statues, nearest first. */
  async furnish(onOne?: () => void) {
    const gen = this.gen, R = this.R;
    if (!this.diya) { const c = mat('#c4683c', F.clay), g = mat('#e2a93b', F.gold); this.diya = sculptRaw(all(turn([[0.05, 0], [0.1, 0.03], [0.125, 0.075], [0.105, 0.075], [0.06, 0.035]], c), at(0, 0.0, 0, cyl(0.06, 0.006, 0.003, g)), at(0, 0.05, 0, cyl(0.1, 0.012, 0.003, mat('#7a4a12')))), 34); }
    const dm = R.mesh(this.diya);
    for (const s of this.spots) R.props.push({ mesh: dm, model: trs(s.lamp, s.yaw, 0.95), room: s.room, sh: this.sh(s), fade: 1, tint: [1, 1, 1], shadow: false });
    await Promise.all(this.spots.map(async s => {
      const h = s.fact.hint, [m, a] = await Promise.all([this.carver.get(h.main), h.aid ? this.carver.get(h.aid.obj) : null]);
      if (gen !== this.gen) return;
      const k = s.size * (a ? 0.76 : 0.84), room = s.room, tint: V3 = [1, 1, 1];
      s.base = trs(s.pos, s.yaw, k);
      s.main = { mesh: this.keep(m), model: s.base, room, sh: this.sh(s), fade: 0.001, tint, shadow: true }; R.props.push(s.main);
      if (a) {
        // The small one stands on the big one where it can, or leans in from the front.
        const top = topAt(m), low = top < 0.72, ak = 0.4, lx = (s.lamp[0] - s.pos[0]) * Math.cos(s.yaw) - (s.lamp[2] - s.pos[2]) * Math.sin(s.yaw), sd = lx > 0 ? -1 : 1;
        s.aidAt = low ? chain(moveM(0.04, top - 0.02, 0.02), rotY(0.25), scaleM(ak)) : chain(moveM(sd * 0.38, 0, 0.3), rotY(-sd * 0.35), scaleM(ak));
        s.aid = { mesh: this.keep(a), model: chain(s.base, s.aidAt), room, sh: this.sh(s), fade: 0.001, tint, shadow: true }; R.props.push(s.aid);
      }
      onOne?.();
    }));
    if (gen !== this.gen) return;
    R.bakeShadow(SUN, this.palace.lo, this.palace.hi);
  }
  private keep(d: MeshData): PropMesh { const m = this.R.mesh(d); this.meshData.set(m, d); return m; }
  private sh(s: Spot): Float32Array { return this.probes.length ? this.probes.subarray(s.n * 54, s.n * 54 + 54) : this.flat; }

  useLight(l: Light) {
    this.R.setLightmaps(l.W, l.H, unpackE5(l.day), unpackE5(l.lamp)); this.probes = l.probes;
    const n = this.spots.length;
    for (const p of this.R.props) { const s = this.spots.find(q => q.room === p.room && (q.main === p || q.aid === p || q.sheet === p)) ?? this.spots.find(q => q.room === p.room && Math.hypot(p.model[12] - q.lamp[0], p.model[14] - q.lamp[2]) < 0.05); if (s) p.sh = this.sh(s); }
    for (const r of this.palace.rooms) { const v = this.R.rooms.get(r.i)!, o = (n + r.i) * 54; for (let k = 0; k < 3; k++) { v.avgDay[k] = Math.max(0.01, l.probes[o + k] * 0.282); v.avgLamp[k] = Math.max(0.002, l.probes[o + 27 + k] * 0.282); } this.dirty.add(r.i); }
    this.setLight(this.night ? 1 : 0);
  }
  /** Bakes light for a new chapter while you are already inside it. */
  async light(workers: number, onProgress: (k: number) => void) {
    const gen = this.gen;
    await bake(this.palace, SUN, { workers, steps: [10, 40, 96], signal: this.stop, probeRays: 400, onProgress, onLight: l => { if (gen === this.gen) this.useLight(l); } });
  }

  setLight(k: number) {
    const a = k < 0.5 ? DAY : NIGHT, L = this.R.light; Object.assign(L, { ...a, sunCol: [...a.sunCol], dayTint: [...a.dayTint] });
    if (k > 0 && k < 0.5) { const q = k * 2, w: V3 = [1.25, 0.55, 0.3]; for (let i = 0; i < 3; i++) { L.sunCol[i] = DAY.sunCol[i] * mix(1, w[i] * 0.5, q); L.dayTint[i] = mix(1, w[i] * 0.45, q); } L.skyGain = mix(1, 0.5, q); }
    // Light barely reaches some rooms, so your eyes adjust to each one.
    for (const r of this.R.rooms.values()) { const lum = r.avgDay[0] * 0.3 + r.avgDay[1] * 0.6 + r.avgDay[2] * 0.1; r.dim = Math.min(5.5, Math.max(1, Math.pow((k >= 0.5 ? 2.6 : 1.5) / Math.max(0.03, lum), 0.75))); this.dirty.add(r.id); }
  }
  get night() { return this.R.light.night > 0.5; }

  /** Covers every statue and puts out every lamp. */
  coverAll(which: Spot[] = this.spots) {
    for (const s of which) {
      s.got = null; s.lit = s.want = 0; if (!s.main) continue; this.uncover(s, true); this.name(s, false);
      const mm = this.meshData.get(s.main.mesh), parts: { m: MeshData; at: M4 }[] = mm ? [{ m: mm, at: scaleM(1) }] : [];
      if (s.aid) { const am = this.meshData.get(s.aid.mesh); if (am) parts.push({ m: am, at: s.aidAt }); }
      const rm = this.specs[s.room], pg = PIGMENTS[rm.kind === 'mirror' && s.i % 2 ? rm.pigment2! : rm.pigment];
      s.cloth = new Cloth(parts, tintMix(pg.pale, '#f4efe6'), s.n * 1.7);
      s.sheet = { mesh: this.R.mesh(s.cloth.data), model: s.base, room: s.room, sh: this.sh(s), fade: 1, tint: [1, 1, 1], shadow: false }; this.R.props.push(s.sheet);
      s.main.hidden = true; if (s.aid) s.aid.hidden = true;
    }
  }
  private name(s: Spot, on: boolean) { const i = this.palace.labels.findIndex(l => l.room === s.room && l.st === s.i); if (i >= 0) this.R.setTextLayer(i, plaque(on ? s.fact.term : ''), 512, 128); }
  uncover(s: Spot, now = false) {
    if (s.sheet) this.name(s, true);
    if (s.main) s.main.hidden = false; if (s.aid) s.aid.hidden = false;
    if (now && s.sheet) { const i = this.R.props.indexOf(s.sheet); if (i >= 0) this.R.props.splice(i, 1); this.R.freeMesh(s.sheet.mesh); s.sheet = undefined; s.cloth = undefined; }
    else s.cloth?.pull([0.35, 0.5, 0.75]);
  }
  /** Sets one little lamp afloat on the lake for every idea remembered. */
  float(n: number) {
    this.floatAt = this.R.time + 2.2;
    const R = this.R, m = R.mesh(this.diya!), I = this.palace.island, cx = (I.x0 + I.x1) / 2, rng = new Rng('float');
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * 2.6 - 0.75 + rng.range(-0.05, 0.05), r = (I.x1 - I.x0) * 0.32 + rng.range(2, 15), p: V3 = [cx + Math.sin(a - 0.35) * r * 1.25, 0.02, I.z1 + 2.5 + Math.cos(a - 0.35) * r * 0.62];
      if (p[2] < I.z1 + 2 && p[0] < I.x1 + 2) p[2] = I.z1 + rng.range(2.5, 9);
      R.props.push({ mesh: m, model: trs(p, i, 3.2), room: OUTSIDE, sh: this.flat, fade: 1, tint: [0.12, 0.12, 0.16], shadow: false }); this.afloat.push({ p: [p[0], 0.33, p[2]], b: 0, size: 0.17, room: OUTSIDE });
      R.flames.push(this.afloat[i]);
    }
  }
  sink() { for (const f of this.afloat) { const i = this.R.flames.indexOf(f); if (i >= 0) this.R.flames.splice(i, 1); } this.afloat = []; }
  touch(s: Spot, force = 1) { s.spinV += 5.2 * force; s.hopV += 2.6 * force; }

  step(dt: number, near: number) {
    const R = this.R;
    this.afloat.forEach((f, i) => { f.b += ((R.time > this.floatAt + i * 0.16 ? 1.25 : 0) - f.b) * (1 - Math.exp(-dt * 3)); f.p[1] = 0.33 + Math.sin(R.time * 1.1 + i) * 0.03; });
    for (const s of this.spots) {
      s.lit += (s.want - s.lit) * (1 - Math.exp(-dt * 2.4));
      const flick = 1 + 0.05 * Math.sin(R.time * 11 + s.n * 3) + 0.04 * Math.sin(R.time * 17.3 + s.n);
      R.flames[s.n].b = s.lit * flick; R.rooms.get(s.room)!.lamps[s.i].b = s.lit * flick;
      if (Math.abs(s.room - near) > 1) continue;
      if (s.main && s.main.fade < 1) { s.main.fade = Math.min(1, s.main.fade + dt * 1.6); if (s.aid) s.aid.fade = s.main.fade; }
      if (s.sheet && s.cloth?.pulling) { if (s.cloth.step(dt, R.time)) { R.updateMesh(s.sheet.mesh, s.cloth.data.verts); s.sheet.fade = Math.min(1, (1 - s.cloth.t) * 2.6); } else this.uncover(s, true); }
      if (Math.abs(s.spinV) + Math.abs(s.spin) + Math.abs(s.hop) + Math.abs(s.hopV) > 1e-4) {
        s.spinV += (-46 * s.spin - 4.4 * s.spinV) * dt; s.spin += s.spinV * dt; s.hopV += (-150 * s.hop - 9 * s.hopV) * dt; s.hop += s.hopV * dt;
        const q = 1 + s.hop * 0.9, squash = chain(rotY(s.spin), scaleM(1 / Math.sqrt(q), q, 1 / Math.sqrt(q)));
        if (s.main) s.main.model = chain(s.base, squash); if (s.sheet) s.sheet.model = chain(s.base, squash);
        if (s.aid) s.aid.model = chain(s.base, squash, moveM(0, Math.max(0, s.hop) * 3.2, 0), s.aidAt, rotX(s.hopV * 0.05));
      }
    }
  }
  /** Rephotographs one stale room for reflections, if it is close by. */
  reflect(room: number) {
    for (const r of [room, room + 1]) if (r >= 0 && this.dirty.has(r) && this.R.rooms.get(r)) { this.dirty.delete(r); this.R.captureRoom(this.R.rooms.get(r)!, this.seen(r)); return; }
  }
  stale(room: number) { this.dirty.add(room); }
  seen(r: number): number[] { const o = [OUTSIDE]; for (const q of [r - 1, r, r + 1]) if (q >= 0 && q < this.palace.rooms.length) o.push(q); if (r < 0 && !o.includes(0)) o.push(0); return o; }
  frame(v: View, room: number, dt: number, o: { fade?: number; focus?: number; all?: boolean } = {}) {
    const out = room < 0;
    this.R.time += dt; this.R.far = !!o.all;
    this.R.frame(v, { vis: o.all ? null : this.seen(room), plane: out ? 0 : this.palace.rooms[room].mirror, lake: true, dt, fade: o.fade, focus: o.focus, haze: out ? 0.35 : 1, gain: this.night ? (out ? 1.1 : 1) : out ? 1.25 : 1.4 });
  }
}

/** How high the middle of a statue is, to stand something on it. */
function topAt(m: MeshData): number { const f = new Float32Array(m.verts); let y = 0; for (let i = 0; i < f.length; i += PROP_STRIDE / 4) if (Math.hypot(f[i] - 0.04, f[i + 2] - 0.02) < 0.1) y = Math.max(y, f[i + 1]); return y || m.hi[1]; }
function tintMix(a: string, b: string): string { const A = hex(a), B = hex(b); const g = (x: number) => Math.round(255 * Math.pow(x, 1 / 2.2)).toString(16).padStart(2, '0'); return '#' + [0, 1, 2].map(i => g(A[i] * 0.4 + B[i] * 0.6)).join(''); }
