/**
 * The architect. Lays the rooms out along a walking route on an island,
 * builds each one, then gives the whole thing an outside.
 */
import { invert, moveM, mulM, Rng, rotY, xdir, xform, type M4, type V2, type V3 } from '../core/math';
import { Kit, type Patch } from '../geom/kit';
import { archCurve, column, domeOut, finial, parapet, spandrel, stairs } from './parts';
import { buildRoom, cypress, planRoom, SIDES, T, wallFrame, type Built, type Plan, type RoomKind, type Side, type Station } from './rooms';
import { Kind, Pat, PIGMENTS, skin, SurfaceTable, Tex, type RoomSkin } from './surfaces';

export interface RoomSpec { kind: RoomKind; n: number; gaps?: number[]; pigment: number; pigment2?: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Placed { i: number; spec: RoomSpec; plan: Plan; m: M4; inv: M4; yaw: number; y: number; rect: Rect; exit: { side: Side; at: number } | null; bare: Set<Side> }
export interface RoomOut extends Placed { built: Built; stations: Station[]; lo: V3; hi: V3; eye: V3; mirror: number }
export interface RoutePt { p: V3; room: number; st?: number }
export interface Palace {
  patches: Patch[]; table: SurfaceTable; rooms: RoomOut[]; route: RoutePt[];
  island: Rect; terrace: number; start: { eye: V3; at: V3 }; lo: V3; hi: V3; rings: [number, number, number, number][];
  /** Text plaques, room by room, in the order their layers are numbered. */
  labels: { room: number; st: number }[];
}
export const OUTSIDE = -1, LAKE = -2;
const STAIR_W = 4.4;

const quarter = (yaw: number) => ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4;
function worldRect(m: M4, x0: number, z0: number, x1: number, z1: number): Rect {
  const a = xform(m, [x0, 0, z0]), b = xform(m, [x1, 0, z1]);
  return { x0: Math.min(a[0], b[0]), z0: Math.min(a[2], b[2]), x1: Math.max(a[0], b[0]), z1: Math.max(a[2], b[2]) };
}
const meet = (a: Rect, b: Rect, g: number) => a.x0 < b.x1 + g && b.x0 < a.x1 + g && a.z0 < b.z1 + g && b.z0 < a.z1 + g;

/** Tries many ways to fold the route and keeps the most compact one that leaves walls free for windows. `seen` is told each time a try beats the best one so far. */
export function layout(specs: RoomSpec[], seed: string, seen?: (d: Placed[], k: number) => void): Placed[] {
  const rng = new Rng(seed), plans = specs.map(s => planRoom(s.kind, s.n, s.gaps));
  const total = plans.reduce((a, p) => a + p.drop, 0);
  let best: Placed[] | null = null, bestCost = Infinity;
  const stairL = 2.2 + (total / 0.17) * 0.31;
  const attempt = (): Placed[] | null => {
    const done: Placed[] = []; let at: V3 = [0, total, 0], yaw = 0;
    for (let i = 0; i < specs.length; i++) {
      const plan = plans[i], q = rotY(yaw), off = xform(q, [0, 0, plan.d / 2 + T]);
      const m = new Float32Array(q); m[12] = at[0] - off[0]; m[13] = at[1]; m[14] = at[2] - off[2];
      const rect = worldRect(m, -plan.w / 2 - T, -plan.d / 2 - T, plan.w / 2 + T, plan.d / 2 + T);
      for (const d of done) if (meet(d.rect, rect, d.i === i - 1 ? -0.02 : 1.6)) return null;
      if (i && meet({ x0: -STAIR_W / 2 - 1.5, x1: STAIR_W / 2 + 1.5, z0: 0.1, z1: stairL + 9 }, rect, 0)) return null;
      const p: Placed = { i, spec: specs[i], plan, m, inv: invert(m), yaw, y: at[1], rect, exit: null, bare: new Set() };
      done.push(p);
      if (i === specs.length - 1) break;
      const side = plan.exits.filter(e => e.side !== 'N'), e = side.length && rng.next() < 0.75 ? rng.pick(side) : rng.pick(plan.exits);
      p.exit = e;
      at = xform(m, e.side === 'N' ? [e.at, -plan.drop, -plan.d / 2 - T] : [(plan.w / 2 + T) * (e.side === 'E' ? 1 : -1), -plan.drop, e.at]);
      yaw += e.side === 'E' ? -Math.PI / 2 : e.side === 'W' ? Math.PI / 2 : 0;
    }
    return done;
  };
  const cost = (d: Placed[]) => {
    const x0 = Math.min(...d.map(p => p.rect.x0)), x1 = Math.max(...d.map(p => p.rect.x1)), z0 = Math.min(...d.map(p => p.rect.z0)), z1 = Math.max(...d.map(p => p.rect.z1));
    let c = Math.max(x1 - x0, z1 - z0) * 0.35 + (x1 - x0) * (z1 - z0) * 0.011 + rng.next();
    for (const p of d) { const b = bareSides(p, d); if (!b.size) c += 6; }
    return c;
  };
  for (let k = 0; k < 5000; k++) { const d = attempt(); if (!d) continue; const c = cost(d); if (c < bestCost) { bestCost = c; best = d; seen?.(d, k); } }
  if (!best) throw new Error('no-layout');
  const out = best as Placed[];
  for (const p of out) p.bare = bareSides(p, out);
  return out;
}

/** Which walls look out over open ground. */
function bareSides(p: Placed, all: Placed[]): Set<Side> {
  const s = new Set<Side>(), { w, d } = p.plan, g = 3.4;
  const strip: Record<Side, [number, number, number, number]> = { N: [-w / 2, -d / 2 - T - g, w / 2, -d / 2 - T - 0.1], S: [-w / 2, d / 2 + T + 0.1, w / 2, d / 2 + T + g], E: [w / 2 + T + 0.1, -d / 2, w / 2 + T + g, d / 2], W: [-w / 2 - T - g, -d / 2, -w / 2 - T - 0.1, d / 2] };
  for (const k of SIDES) { const r = worldRect(p.m, ...strip[k]); if (!all.some(q => q.i !== p.i && meet(q.rect, r, 0))) s.add(k); }
  return s;
}

export function buildPalace(specs: RoomSpec[], seed: string): Palace {
  const kit = new Kit(), t = new SurfaceTable(), placed = layout(specs, seed), rng = new Rng(seed + '#');
  const rooms: RoomOut[] = [], route: RoutePt[] = [], labels: Palace['labels'] = [], rings: Palace['rings'] = [];
  const text = (p: RoomSkin['pigment'], layer: number) => t.add({ tex: Tex.marble, tint: p.deep, scale: 1.4, rough: 0.3, c1: '#e9b84a', kind: Kind.text, layer });
  const lift = 1.15;
  for (const p of placed) { p.y += lift; p.m[13] += lift; p.inv = invert(p.m); }
  const skins: RoomSkin[] = [];
  for (const p of placed) {
    const pg = PIGMENTS[p.spec.pigment], sk = skin(t, pg, rng.int(1 << 20)), sk2 = p.spec.pigment2 !== undefined ? skin(t, PIGMENTS[p.spec.pigment2], rng.int(1 << 20)) : sk;
    skins.push(sk);
    kit.chunk = p.i; kit.marks = []; kit.density = 5.5;
    let built!: Built;
    kit.in(p.m, () => {
      built = buildRoom(kit, t, { plan: p.plan, sk, sk2, exit: p.exit, bare: p.bare, gaps: p.spec.gaps, label: i => { labels.push({ room: p.i, st: i }); return text(p.spec.kind === 'mirror' && i % 2 ? sk2.pigment : sk.pigment, labels.length - 1); } });
    });
    const marks = kit.marks; kit.marks = [];
    kit.chunk = OUTSIDE; kit.density = 1.8;
    kit.in(p.m, () => shell(kit, sk, p, marks, lift, rng));
    const g = (q: V3) => xform(p.m, q), { w, d, h, drop } = p.plan;
    const stations = built.stations.map(s => ({ ...s, pos: g(s.pos), stand: g(s.stand), lamp: g(s.lamp), yaw: s.yaw + p.yaw }));
    for (const q of built.way) route.push({ p: g(q.p), room: p.i, st: q.st });
    for (const q of built.pools) { const c = g([q[0], 0, q[2]]); rings.push([c[0], c[2], 0, q[3]]); }
    const lo = g([-w / 2, -drop - 0.1, -d / 2]), hi = g([w / 2, h, d / 2]);
    rooms.push({ ...p, built, stations, lo: [Math.min(lo[0], hi[0]), p.y - drop - 0.05, Math.min(lo[2], hi[2])], hi: [Math.max(lo[0], hi[0]), p.y + h, Math.max(lo[2], hi[2])], eye: g([0, 1.7 - drop / 2, 0]), mirror: p.y });
  }
  const first = rooms[0], x0 = Math.min(...rooms.map(r => r.rect.x0)), x1 = Math.max(...rooms.map(r => r.rect.x1)), z0 = Math.min(...rooms.map(r => r.rect.z0));
  const rise = first.y - lift, stairL = rise > 0.05 ? (rise / 0.17) * 0.31 : 0, zF = 2.0 + stairL;
  const z1 = Math.max(...rooms.map(r => r.rect.z1), zF + 1.5);
  const M = 4.6, isl: Rect = { x0: Math.min(x0, -4) - M, z0: z0 - M, x1: Math.max(x1, 4) + M, z1: z1 + M };
  outside(kit, t, skins[0], rooms, isl, lift, rise, stairL, rng);
  kit.chunk = LAKE;
  const wat = t.add({ tex: Tex.marble, tint: '#0d3a40', kind: Kind.water, rough: 0.05 });
  kit.slab(-1500, -1500, 1500, 1500, 0, true, wat, [], { solid: false, bake: false });
  const cx = (isl.x0 + isl.x1) / 2, S = Math.max(isl.x1 - isl.x0, 30);
  return {
    patches: kit.patches, table: t, rooms, route, island: isl, terrace: lift, labels, rings,
    lo: [isl.x0 - 3, -0.5, isl.z0 - 3], hi: [isl.x1 + 3, Math.max(...rooms.map(r => r.hi[1])) + 9, isl.z1 + 3],
    start: { eye: [cx + S * 0.34, 5.2, isl.z1 + S * 0.62], at: [cx, first.y + 2.2, (isl.z0 + isl.z1) / 2] },
  };
}

/** The outside of one room: plastered walls with the same openings, eaves, battlements, roof and domes. */
function shell(kit: Kit, sk: RoomSkin, p: Placed, marks: Kit['marks'], lift: number, rng: Rng) {
  const { w, d, h, open, kind } = p.plan, base = lift - p.y, top = h + (open ? 0.12 : 0.55), W = w / 2 + T, D = d / 2 + T;
  for (const s of SIDES) {
    const m = wallFrame(s, w, d), L = s === 'N' || s === 'S' ? w : d, inv = invert(mulM(p.m, m));
    // Openings recorded while building the inside, brought into this wall's frame.
    const ops = marks.map(k => { const a = xform(inv, xform(k.m, [k.o.x, 0, 0])), n = xdir(inv, xdir(k.m, [0, 0, 1])); return { o: k.o, x: a[0], y: a[1], z: a[2], n: n[2] }; }).filter(k => Math.abs(k.z) < 0.05 && k.n > 0.9).sort((a, b) => a.x - b.x);
    kit.in(m, () => {
      const z = -T, f = (a: number, b: number, y0: number, y1: number, surf = sk.outer) => { if (b - a > 1e-3 && y1 - y0 > 1e-3) kit.quad([b, y0, z], [a, y0, z], [a, y1, z], [b, y1, z], surf, [-b, y0]); };
      let x = -T;
      for (const { o, x: ox, y } of ops) {
        const h2 = o.w / 2, sp = y + o.spring, tp = y + o.top, sl = y + o.sill;
        blank(kit, sk, x, ox - h2, base, top, z, f);
        f(ox - h2, ox + h2, base, sl); f(ox - h2, ox + h2, tp, top);
        f(ox - h2, ox - o.a, sl, sp, sk.outerTrim); f(ox + o.a, ox + h2, sl, sp, sk.outerTrim);
        spandrel(kit, archCurve(o.a, o.rise, o.foils, o.amp, 0.05, 4), ox, sp, ox - h2, ox + h2, tp, z, sk.outerTrim, -1);
        // A little stone hood, and a sill that catches the light.
        if (o.kind === 'window') {
          kit.box([ox - h2, sl - 0.16, z - 0.34], [ox + h2, sl, z], sk.outerTrim, 'Z');
          kit.quad([ox + h2 + 0.1, tp - 0.02, z - 0.55], [ox - h2 - 0.1, tp - 0.02, z - 0.55], [ox - h2 - 0.1, tp + 0.24, z], [ox + h2 + 0.1, tp + 0.24, z], sk.outerTrim, [0, 0], { n: [0, 0.9, -0.42] });
          kit.quad([ox - h2 - 0.1, tp - 0.03, z - 0.55], [ox + h2 + 0.1, tp - 0.03, z - 0.55], [ox + h2 + 0.1, tp + 0.22, z], [ox - h2 - 0.1, tp + 0.22, z], sk.outerTrim, [0, 0], { n: [0, -0.9, 0.42] });
        }
        x = ox + h2;
      }
      blank(kit, sk, x, L + T, base, top, z, f);
      kit.in(moveM(-T, 0, z + 0.11), () => parapet(kit, L + 2 * T, top, 0.72, 0.2, sk));
    });
  }
  const ring = (k: number, y: number): V3[] => [[-W - k, y, -D - k], [W + k, y, -D - k], [W + k, y, D + k], [-W - k, y, D + k]];
  // Deep eave, then a string course where the floor is.
  if (!open || true) kit.sweep(ring(0, top - 0.5), [0, 1, 0], [[0, -0.12], [0.1, -0.08], [0.62, -0.02], [0.64, 0.05], [0.1, 0.2], [0, 0.22]], sk.outerTrim, { closed: true });
  kit.sweep(ring(0, 0), [0, 1, 0], [[0, -0.18], [0.09, -0.14], [0.12, 0], [0.06, 0.06], [0, 0.08]], sk.outerTrim, { closed: true });
  kit.sweep(ring(0, base), [0, 1, 0], [[0.16, 0], [0.16, 0.36], [0.08, 0.46], [0, 0.5]], sk.outerTrim, { closed: true });
  if (open) {
    // Tops of the walls round an open court.
    kit.slab(-W, -D, W, D, top, true, sk.outerTrim, [[-w / 2, -d / 2, w / 2, d / 2]]);
    for (const s of SIDES) { const L = s === 'N' || s === 'S' ? w : d; kit.in(wallFrame(s, w, d), () => kit.quad([0, h, 0], [L, h, 0], [L, top, 0], [0, top, 0], sk.outerTrim)); }
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) if (rng.next() < 0.8) chhatri(kit, x * (W - 0.55), top, z * (D - 0.55), 0.62, 1.35, sk);
    return;
  }
  const holes: [number, number, number, number][] = [];
  const inner = kit.patches.filter(q => q.chunk === p.i && q.surf === sk.jaali && Math.abs(q.nrm[1] + 1) < 0.01);
  for (const q of inner) { const a = xform(p.inv, [q.pos[0], q.pos[1], q.pos[2]]), b = xform(p.inv, [q.pos[9], q.pos[10], q.pos[11]]); holes.push([Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2])]); }
  if (kind === 'rotunda' || kind === 'kiosk') {
    const R = kind === 'rotunda' ? 4.4 : 3.05, oc = kind === 'rotunda' ? 1.45 : 1.0, y = h + 0.5, dr = kind === 'rotunda' ? 0.55 : 0.35, H = kind === 'rotunda' ? 3.45 : 2.5;
    kit.slab(-W, -D, W, D, y, true, sk.roof, [[-oc, -oc, oc, oc]]);
    kit.lathe(0, y, 0, [[R + 0.25, 0], [R + 0.25, dr * 0.6], [R + 0.38, dr * 0.75], [R + 0.38, dr], [R + 0.1, dr + 0.1]], 40, sk.outerTrim);
    const P: V2[] = [];
    for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI / 2, r = (R + 0.1) * Math.pow(Math.cos(a), 0.82) * (1 + 0.05 * Math.sin(a * 2)); if (r < oc + 0.12) break; P.push([r, dr + 0.1 + H * Math.sin(a)]); }
    P.push([oc + 0.12, dr + 0.1 + H]);
    kit.lathe(0, y, 0, P, 40, sk.dome, { uvR: R * 0.9 });
    kit.lathe(0, y + dr + 0.1 + H - 0.04, 0, [[oc + 0.3, 0], [oc + 0.34, 0.1], [oc + 0.2, 0.2], [oc, 0.2], [oc, 0]], 32, sk.gold);
    // A lantern stands over the eye of the dome.
    const yl = y + dr + H + 0.2;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; kit.lathe((oc + 0.12) * Math.cos(a), yl, (oc + 0.12) * Math.sin(a), [[0.06, 0], [0.045, 1.25], [0.09, 1.35]], 7, sk.outerTrim, { maxTexels: 6 }); }
    domeOut(kit, 0, yl + 1.33, 0, oc * 0.92, sk, { segs: 20 });
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) chhatri(kit, x * (W - 0.75), top, z * (D - 0.75), 0.66, 1.4, sk);
    return;
  }
  kit.slab(-W, -D, W, D, h + 0.42, true, sk.roof, holes);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) chhatri(kit, x * (W - 0.75), top, z * (D - 0.75), 0.7, 1.5, sk);
}

/** A stretch of outside wall, with blind arches where there is room for them. */
function blank(kit: Kit, sk: RoomSkin, a: number, b: number, base: number, top: number, z: number, f: (a: number, b: number, y0: number, y1: number, s?: number) => void) {
  const L = b - a, n = Math.floor(L / 1.75), y0 = 0.55, W = L / Math.max(1, n);
  if (n < 1 || top < 4) { f(a, b, base, top); return; }
  f(a, b, base, y0); f(a, b, 3.3, top);
  for (let i = 0; i < n; i++) {
    const x0 = a + i * W, x1 = x0 + W, cx = (x0 + x1) / 2, r = 0.56, sp = 2.1, dz = 0.09, c = archCurve(r, 0.55, 5, 0.05, 0.05, 4);
    f(x0, cx - r, y0, sp); f(cx + r, x1, y0, sp);
    spandrel(kit, c, cx, sp, x0, x1, 3.3, z, sk.outer, -1);
    const back = z + dz;
    kit.quad([cx + r, y0, back], [cx - r, y0, back], [cx - r, sp, back], [cx + r, sp, back], sk.outerTrim, [0, 0]);
    kit.grid(c.length - 1, 1, (u, _v, k, j) => { const q: V2 = j ? [c[k].x, c[k].y] : [-r + 2 * r * u, 0]; return { p: [cx + q[0], sp + q[1], back], n: [0, 0, -1], uv: q }; }, sk.outerTrim);
    kit.quad([cx - r, y0, z], [cx - r, y0, back], [cx - r, sp, back], [cx - r, sp, z], sk.outer, [0, 0], { n: [1, 0, 0] });
    kit.quad([cx + r, y0, z], [cx + r, y0, back], [cx + r, sp, back], [cx + r, sp, z], sk.outer, [0, 0], { n: [-1, 0, 0] });
    kit.grid(c.length - 1, 1, (_u, _v, k, j) => ({ p: [cx + c[k].x, sp + c[k].y, j ? back : z], n: [c[k].nx, c[k].ny, 0], uv: [c[k].s, j * dz] }), sk.outer);
    kit.quad([cx - r, y0, z], [cx + r, y0, z], [cx + r, y0, back], [cx - r, y0, back], sk.outer, [0, 0], { n: [0, 1, 0] });
  }
}

/** Little domed pavilion on four columns. */
export function chhatri(kit: Kit, x: number, y: number, z: number, r: number, h: number, sk: RoomSkin) {
  kit.box([x - r * 1.15, y, z - r * 1.15], [x + r * 1.15, y + 0.14, z + r * 1.15], sk.outerTrim, 'y');
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) kit.lathe(x + a * r * 0.86, y + 0.14, z + b * r * 0.86, [[0.09, 0], [0.065, 0.12], [0.05, h - 0.35], [0.12, h - 0.14]], 7, sk.outerTrim, { maxTexels: 6 });
  kit.box([x - r * 1.05, y + h, z - r * 1.05], [x + r * 1.05, y + h + 0.16, z + r * 1.05], sk.outerTrim, 'Y');
  const ring: V3[] = [[x - r, y + h, z - r], [x + r, y + h, z - r], [x + r, y + h, z + r], [x - r, y + h, z + r]];
  kit.sweep(ring, [0, 1, 0], [[0.04, 0.02], [r * 0.62, -0.02], [r * 0.62, 0.03], [0.04, 0.2], [-r, 0.2]], sk.outerTrim, { closed: true });
  domeOut(kit, x, y + h + 0.18, z, r * 0.88, sk, { segs: 18 });
}

function outside(kit: Kit, t: SurfaceTable, sk: RoomSkin, rooms: RoomOut[], isl: Rect, y: number, rise: number, stairL: number, rng: Rng) {
  kit.chunk = OUTSIDE; kit.density = 1.3;
  const pave = t.add({ tex: Tex.sandstone, tint: '#e0c7a4', scale: 3, rough: 0.6, pat: Pat.checker, c1: '#efe6d6', patU: 2.4 }), step = t.add({ tex: Tex.sandstone, tint: '#d9b993', scale: 2.4, rough: 0.7 });
  const hedge = t.add({ tex: Tex.grass, tint: '#2c5526', scale: 0.8, rough: 0.95 }), lawn = t.add({ tex: Tex.grass, tint: '#4f7a2c', scale: 1.2, rough: 0.95 });
  const holes = rooms.map(r => [r.rect.x0 + 0.05, r.rect.z0 + 0.05, r.rect.x1 - 0.05, r.rect.z1 - 0.05] as [number, number, number, number]);
  kit.slab(isl.x0, isl.z0, isl.x1, isl.z1, y, true, pave, holes);
  // Ghats: steps run down into the lake on every side.
  const ring: V3[] = [[isl.x0, 0, isl.z0], [isl.x1, 0, isl.z0], [isl.x1, 0, isl.z1], [isl.x0, 0, isl.z1]], P: V2[] = [], n = 8, rs = (y + 0.35) / n;
  for (let i = n; i > 0; i--) { P.push([i * 0.34, y - i * rs], [i * 0.34, y - (i - 1) * rs]); }
  P.push([0, y]);
  kit.sweep(ring, [0, 1, 0], P, step, { closed: true, crease: 20 });
  for (const [x, z] of [[isl.x0 + 1.3, isl.z0 + 1.3], [isl.x1 - 1.3, isl.z0 + 1.3], [isl.x1 - 1.3, isl.z1 - 1.3], [isl.x0 + 1.3, isl.z1 - 1.3]]) chhatri(kit, x, y, z, 1.15, 2.7, sk);
  if (rise > 0.05) {
    // The front stair climbs to the first door.
    const k = Math.round(rise / 0.17), hw = STAIR_W / 2, r = rise / k, run = stairL / k, top = y + rise;
    kit.slab(-hw, 0, hw, 2.0, top, true, sk.floorBorder);
    kit.in(new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]), () => stairs(kit, -hw, hw, -2.0, top, k, r, run, sk.step));
    for (const s of [-1, 1]) {
      const a = Math.min(s * hw, s * (hw + 0.4)), b = Math.max(s * hw, s * (hw + 0.4)), zb = 2.0 + stairL, yt = top + 0.75;
      for (const [x, nx] of [[a, -1], [b, 1]]) {
        kit.quad([x, y, 0], [x, y, 2.0], [x, yt, 2.0], [x, yt, 0], sk.outer, [0, 0], { n: [nx, 0, 0] });
        kit.quad([x, y, 2.0], [x, y, zb], [x, y + 0.75, zb], [x, yt, 2.0], sk.outer, [0, 0], { n: [nx, 0, 0] });
      }
      kit.quad([a, yt, 0], [b, yt, 0], [b, yt, 2], [a, yt, 2], sk.outerTrim, [0, 0], { n: [0, 1, 0] });
      kit.quad([a, yt, 2], [b, yt, 2], [b, y + 0.75, zb], [a, y + 0.75, zb], sk.outerTrim, [0, 0], { n: [0, 0.87, 0.48] });
      kit.box([a - 0.12, y, zb - 0.1], [b + 0.12, y + 1.15, zb + 0.52], sk.outerTrim, 'y'); finial(kit, (a + b) / 2, y + 1.17, zb + 0.2, 0.42, sk);
    }
  }
  // Gardens in the leftover corners.
  const free = (x: number, z: number, r: number) => rooms.every(q => x < q.rect.x0 - r || x > q.rect.x1 + r || z < q.rect.z0 - r || z > q.rect.z1 + r) && !(Math.abs(x) < 3.4 + r && z > -1) && x > isl.x0 + 2.2 + r && x < isl.x1 - 2.2 - r && z > isl.z0 + 2.2 + r && z < isl.z1 - 2.2 - r;
  for (let k = 0; k < 400; k++) {
    const r = rng.range(1.0, 1.9), x = rng.range(isl.x0, isl.x1), z = rng.range(isl.z0, isl.z1);
    if (!free(x, z, r + 0.4) || kit.marks.some(m => Math.abs(m.o.x - x) < m.o.w + r + 0.5 && Math.abs(m.o.sill - z) < m.o.w + r + 0.5)) continue;
    kit.marks.push({ m: kit.m, o: { kind: 'bed', x, sill: z, w: r, a: 0, spring: 0, rise: 0, top: 0, foils: 0, amp: 0 } });
    kit.box([x - r, y, z - r], [x + r, y + 0.22, z + r], sk.outerTrim, 'yY'); kit.slab(x - r, z - r, x + r, z + r, y + 0.2, true, lawn);
    if (r > 1.45) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) cypress(kit, x + a * (r - 0.5), z + b * (r - 0.5), rng.range(2.8, 3.8), 0.42, hedge, y + 0.2);
    else cypress(kit, x, z, rng.range(4.2, 5.8), 0.68, hedge, y + 0.2);
  }
  kit.marks = [];
}

/** Where a visitor may stand. */
export class Ground {
  constructor(readonly p: Palace) {}
  roomAt(x: number, z: number, y?: number): number {
    for (const r of this.p.rooms) { if (x > r.rect.x0 - 0.02 && x < r.rect.x1 + 0.02 && z > r.rect.z0 - 0.02 && z < r.rect.z1 + 0.02 && (y === undefined || Math.abs(y - r.y) < 9)) return r.i; }
    return OUTSIDE;
  }
  height(x: number, z: number): number {
    const i = this.roomAt(x, z); if (i < 0) return this.p.rooms[0].y;
    const r = this.p.rooms[i], q = xform(r.inv, [x, 0, z]), hd = r.plan.d / 2;
    return r.y + r.built.floor(q[0], Math.max(-hd, Math.min(hd, q[2])));
  }
  ok(x: number, z: number): boolean {
    const i = this.roomAt(x, z); if (i < 0) return false;
    const r = this.p.rooms[i], [lx, , lz] = xform(r.inv, [x, 0, z]), { w, d } = r.plan, g = 0.42, dw = 0.52;
    const inside = Math.abs(lx) < w / 2 - g && Math.abs(lz) < d / 2 - g;
    if (!inside) {
      const s = i > 0 && lz > 0 && Math.abs(lx) < dw && Math.abs(lz) >= d / 2 - g;
      const e = r.exit, n = e && (e.side === 'N' ? lz < 0 && Math.abs(lx - e.at) < dw && Math.abs(lz) >= d / 2 - g : (e.side === 'E' ? lx > 0 : lx < 0) && Math.abs(lz - e.at) < dw && Math.abs(lx) >= w / 2 - g);
      return !!(s || n);
    }
    for (const b of r.built.blocks) if (lx > b[0] - 0.22 && lx < b[2] + 0.22 && lz > b[1] - 0.22 && lz < b[3] + 0.22) return false;
    for (const c of r.built.rounds) if (Math.hypot(lx - c[0], lz - c[1]) < c[2]) return false;
    return true;
  }
}
export { quarter, column };
