/**
 * The rooms. Each one is a shape of idea. All are built in a local frame:
 * you come in through the south wall (z = +d/2) and walk towards −z.
 */
import { moveM, rotY, TAU, xform, type M4, type V2, type V3 } from '../core/math';
import type { Kit } from '../geom/kit';
import { arcade, archCurve, column, DADO, DOOR, door, domeIn, jharokha, niche, plinth, roundToSquare, spandrel, stairs, wall, type Opening } from './parts';
import { Kind, Pat, Tex, type RoomSkin, type SurfaceTable } from './surfaces';

export type RoomKind = 'hall' | 'stepwell' | 'rotunda' | 'mirror' | 'garden' | 'cascade' | 'gallery' | 'kiosk';
export type Side = 'N' | 'E' | 'S' | 'W';

export interface Station { pos: V3; yaw: number; stand: V3; size: number; lamp: V3 }
/** Points to walk through. `st` marks where to stop and look at a station. */
export interface Way { p: V3; st?: number }
export interface Plan {
  kind: RoomKind; n: number;
  w: number; d: number; h: number;
  /** How far the floor falls between the way in and the way out. */
  drop: number;
  exits: { side: Side; at: number }[];
  open: boolean;
}
export interface Built {
  stations: Station[]; way: Way[];
  floor: (x: number, z: number) => number;
  blocks: [number, number, number, number][];
  rounds: [number, number, number][];
  pools: [number, number, number, number][];
}

/** Wall thickness. Two rooms stand back to back, so a doorway is twice this deep. */
export const T = 0.8;
const EYE = 0;

/** Sizes, before anything is drawn, so the floor plan can be searched quickly. */
export function planRoom(kind: RoomKind, n: number, gaps?: number[]): Plan {
  const rows = Math.ceil(n / 2), end = 3.1;
  switch (kind) {
    case 'hall': { const d = rows * 3.2 + end + 1.3; return { kind, n, w: 9.4, d, h: 5.3, drop: 0, open: false, exits: [{ side: 'N', at: 0 }, { side: 'E', at: -d / 2 + 1.75 }, { side: 'W', at: -d / 2 + 1.75 }] }; }
    case 'mirror': { const d = rows * 3.3 + end + 1.2; return { kind, n, w: 8.6, d, h: 5.0, drop: 0, open: false, exits: [{ side: 'N', at: 0 }, { side: 'E', at: -d / 2 + 1.75 }, { side: 'W', at: -d / 2 + 1.75 }] }; }
    case 'stepwell': return { kind, n, w: 9, d: n * STEP_RUN + 5.2, h: 5.4, drop: (n - 1) * STEP_DROP, open: true, exits: [{ side: 'N', at: 0 }] };
    case 'cascade': return { kind, n, w: 10, d: n * CASC_RUN + 4.6, h: 5.0, drop: (n - 1) * CASC_DROP, open: true, exits: [{ side: 'N', at: -2.2 }] };
    case 'gallery': { const g = gaps ?? Array.from({ length: n - 1 }, () => 1), L = g.reduce((a, b) => a + b * 2.9, 0); const d = L + 3 + end; return { kind, n, w: 5.4, d, h: 4.9, drop: 0, open: false, exits: [{ side: 'N', at: 0 }, { side: 'W', at: -d / 2 + 1.75 }] }; }
    case 'rotunda': return { kind, n, w: 11.4, d: 11.4, h: 5.0, drop: 0, open: false, exits: [{ side: 'N', at: 0 }, { side: 'E', at: 0 }, { side: 'W', at: 0 }] };
    case 'garden': return { kind, n, w: 14, d: 14, h: 4.8, drop: 0, open: true, exits: [{ side: 'N', at: 0 }, { side: 'E', at: 0 }, { side: 'W', at: 0 }] };
    case 'kiosk': return { kind, n, w: 8, d: 8, h: 4.7, drop: 0, open: false, exits: [{ side: 'N', at: 0 }, { side: 'E', at: 0 }, { side: 'W', at: 0 }] };
  }
}
const STEP_RUN = 3.3, STEP_DROP = 0.64, CASC_RUN = 3.0, CASC_DROP = 0.32;

interface Ctx { kit: Kit; t: SurfaceTable; sk: RoomSkin; sk2: RoomSkin; p: Plan; exit: { side: Side; at: number } | null; bare: Set<Side>; label: (i: number) => number; gaps?: number[] }

/** Places a wall frame: x along the wall, z into the room. */
export function wallFrame(side: Side, w: number, d: number, y = 0): M4 {
  const c: Record<Side, [V3, V3, V3]> = {
    N: [[1, 0, 0], [0, 0, 1], [-w / 2, y, -d / 2]], E: [[0, 0, 1], [-1, 0, 0], [w / 2, y, -d / 2]],
    S: [[-1, 0, 0], [0, 0, -1], [w / 2, y, d / 2]], W: [[0, 0, -1], [1, 0, 0], [-w / 2, y, d / 2]],
  };
  const [a, b, o] = c[side];
  return new Float32Array([...a, 0, 0, 1, 0, 0, ...b, 0, ...o, 1]);
}
const along = (side: Side, w: number, d: number, at: number) => (side === 'N' ? at + w / 2 : side === 'S' ? w / 2 - at : side === 'E' ? at + d / 2 : d / 2 - at);
export const SIDES: Side[] = ['N', 'E', 'S', 'W'];

/** Doors and windows by side, in wall coordinates. */
function openings(c: Ctx, extra: Partial<Record<Side, Opening[]>> = {}): Record<Side, Opening[]> {
  const { w, d } = c.p, o: Record<Side, Opening[]> = { N: [], E: [], S: [door(w / 2, T)], W: [] };
  if (c.exit) o[c.exit.side].push(door(along(c.exit.side, w, d, c.exit.at), T));
  for (const s of SIDES) if (extra[s]) o[s].push(...extra[s]!);
  return o;
}

function label(c: Ctx, i: number, m: M4, w = 1.3) {
  const s = c.label(i);
  if (s < 0) return;
  const h = w / 4;
  c.kit.in(m, () => {
    c.kit.box([-w / 2 - 0.05, -h / 2 - 0.04, 0], [w / 2 + 0.05, h / 2 + 0.04, 0.035], c.sk.trim, 'z', { density: 5 });
    c.kit.quad([-w / 2, -h / 2, 0.037], [w / 2, -h / 2, 0.037], [w / 2, h / 2, 0.037], [-w / 2, h / 2, 0.037], s, [0, 0], { uvs: [[0, 1], [1, 1], [1, 0], [0, 0]], solid: false });
  });
}

/** A station set into a wall niche. `x` is measured along the wall. */
function nicheStation(c: Ctx, side: Side, x: number, i: number, n: Opening, y = 0, fromWall = 2.3): Station {
  const m = wallFrame(side, c.p.w, c.p.d, y);
  c.kit.in(m, () => label(c, i, moveM(x, n.sill - 0.44, 0.005)));
  const at = (px: number, py: number, pz: number) => xform(m, [px, py, pz]);
  const yaw = { N: 0, E: -Math.PI / 2, S: Math.PI, W: Math.PI / 2 }[side];
  return { pos: at(x, n.sill, -n.depth * 0.5), yaw, stand: at(x, EYE, fromWall), size: 1.22, lamp: at(x + n.a * 0.74, n.sill + 0.1, -0.1) };
}

/** A station on a free-standing pedestal, facing `yaw`. */
function plinthStation(c: Ctx, x: number, z: number, i: number, yaw: number, y = 0, dist = 2.4, w = 0.96, h = 0.92): Station {
  const m = new Float32Array(rotY(yaw)); m[12] = x; m[13] = y; m[14] = z;
  c.kit.in(m, () => {
    plinth(c.kit, 0, 0, w, h, c.sk);
    label(c, i, moveM(0, h * 0.5, w * 0.42 + 0.004), w * 0.72);
  });
  const at = (p: V3) => xform(m, p);
  return { pos: at([0, h, 0]), yaw, stand: at([0, 0, dist]), size: 1.3, lamp: at([w * 0.36, h + 0.1, w * 0.36]) };
}

/** Ceiling with carved skylights that let patterned sun in. */
function ceiling(c: Ctx, holes: [number, number, number, number][], surf = c.sk.ceiling) {
  const { w, d, h } = c.p, { kit, sk } = c;
  kit.slab(-w / 2, -d / 2, w / 2, d / 2, h, false, surf, holes);
  for (const [x0, z0, x1, z1] of holes) {
    const top = h + 0.42;
    kit.quad([x0, h, z0], [x0, h, z1], [x0, top, z1], [x0, top, z0], sk.reveal, [z0, 0], { n: [1, 0, 0] });
    kit.quad([x1, h, z1], [x1, h, z0], [x1, top, z0], [x1, top, z1], sk.reveal, [z0, 0], { n: [-1, 0, 0] });
    kit.quad([x1, h, z0], [x0, h, z0], [x0, top, z0], [x1, top, z0], sk.reveal, [x0, 0], { n: [0, 0, 1] });
    kit.quad([x0, h, z1], [x1, h, z1], [x1, top, z1], [x0, top, z1], sk.reveal, [x0, 0], { n: [0, 0, -1] });
    kit.quad([x0, h + 0.2, z0], [x1, h + 0.2, z0], [x1, h + 0.2, z1], [x0, h + 0.2, z1], sk.jaali, [x0, z0], { n: [0, -1, 0] });
    const y = h - 0.005;
    kit.sweep([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [0, -1, 0], [[0.12, 0], [0.12, 0.03], [0.05, 0.06], [0, 0.06], [0, 0]], sk.gold, { closed: true, density: 3 });
  }
}

function floorPlain(c: Ctx, holes: [number, number, number, number][] = [], y = 0) {
  const { w, d } = c.p, b = 0.6;
  // A border runs round the edge; the pattern fills the middle.
  c.kit.slab(-w / 2 + b, -d / 2 + b, w / 2 - b, d / 2 - b, y, true, c.sk.floor, holes);
  const e = (x0: number, z0: number, x1: number, z1: number, turn: boolean) => c.kit.slab(x0, z0, x1, z1, y, true, c.sk.floorBorder, [], { uv: (x, z): V2 => (turn ? [z, x - x0] : [x, z - z0]) });
  e(-w / 2, -d / 2, w / 2, -d / 2 + b, false); e(-w / 2, d / 2 - b, w / 2, d / 2, false);
  e(-w / 2, -d / 2 + b, -w / 2 + b, d / 2 - b, true); e(w / 2 - b, -d / 2 + b, w / 2, d / 2 - b, true);
}

/** Sunken pool with a stone lip. */
function pool(c: Ctx, x0: number, z0: number, x1: number, z1: number, y = 0, depth = 0.55, level = 0.1, lip = true) {
  const { kit, sk } = c, b = y - depth;
  const tile = c.t.add({ tex: Tex.marble, tint: sk.pigment.pale, scale: 2, rough: 0.3, pat: Pat.star, c1: sk.pigment.deep, c2: sk.pigment.wall, patU: 0.8 });
  kit.quad([x0, b, z0], [x0, b, z1], [x0, y, z1], [x0, y, z0], tile, [z0, 0], { n: [1, 0, 0] });
  kit.quad([x1, b, z1], [x1, b, z0], [x1, y, z0], [x1, y, z1], tile, [z0, 0], { n: [-1, 0, 0] });
  kit.quad([x1, b, z0], [x0, b, z0], [x0, y, z0], [x1, y, z0], tile, [x0, 0], { n: [0, 0, 1] });
  kit.quad([x0, b, z1], [x1, b, z1], [x1, y, z1], [x0, y, z1], tile, [x0, 0], { n: [0, 0, -1] });
  kit.slab(x0, z0, x1, z1, b, true, tile);
  if (lip) kit.sweep([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, 1, 0], [[0.22, 0], [0.22, 0.05], [0.18, 0.08], [0.02, 0.08], [0, 0.05], [0, 0]], sk.trim, { closed: true, density: 5 });
  const wat = c.t.add({ tex: Tex.marble, tint: '#0d3a40', kind: Kind.water, rough: 0.05 });
  kit.slab(x0, z0, x1, z1, y - level, true, wat, [], { solid: false });
}

function hall(c: Ctx): Built {
  const { kit, sk, p } = c, { w, d, h, n } = p, st: Station[] = [], way: Way[] = [{ p: [0, 0, d / 2 - 0.6] }];
  const E: Opening[] = [], W: Opening[] = [], put: [Side, number, number, Opening][] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / 2), side: Side = i % 2 ? 'E' : 'W', z = d / 2 - 2.1 - row * 3.2;
    const x = along(side, w, d, z), o = niche(x); (side === 'E' ? E : W).push(o); put.push([side, x, i, o]);
  }
  const o = openings(c, { E, W });
  if (c.bare.has('N') && c.exit?.side !== 'N') o.N.push(jharokha(w / 2, 1.15));
  for (const s of SIDES) kit.in(wallFrame(s, w, d), () => wall(kit, s === 'N' || s === 'S' ? w : d, h, sk, o[s]));
  for (const [s, x, i, op] of put) { const q = nicheStation(c, s, x, i, op, 0, 2.5); st.push(q); way.push({ p: [q.stand[0], 0, q.stand[2]], st: i }); }
  floorPlain(c);
  const bays = Math.max(2, Math.round((d - 0.6) / 3.2)), rounds: [number, number, number][] = [], cx = 3.05, L = d - 0.5;
  for (const x of [-cx, cx]) {
    kit.in(new Float32Array([0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, x, 0, 0, 1]), () => arcade(kit, -L / 2, L / 2, bays, 0, h, sk, { r: 0.15, t: 0.3 }));
    for (let i = 0; i <= bays; i++) rounds.push([x, L / 2 - (L * i) / bays, 0.42]);
  }
  const holes: [number, number, number, number][] = [];
  for (let i = 0; i < bays; i += 1) { const z = L / 2 - (L * (i + 0.5)) / bays; holes.push([-0.9, z - 0.9, 0.9, z + 0.9]); }
  ceiling(c, holes);
  return { stations: st, way, floor: () => 0, blocks: [], rounds, pools: [] };
}

function mirror(c: Ctx): Built {
  const { kit, sk, sk2, p, t } = c, { w, d, h, n } = p, st: Station[] = [], way: Way[] = [{ p: [0, 0, d / 2 - 0.6] }];
  const sheesh = t.add({ tex: Tex.sheesh, tint: '#f2efe9', scale: 1.15, rough: 0.12, metal: 1, kind: Kind.mirror });
  const o = openings(c), blocks: [number, number, number, number][] = [];
  // One colour each side: rivals keep their own half of the room.
  for (const s of SIDES) kit.in(wallFrame(s, w, d), () => wall(kit, s === 'N' || s === 'S' ? w : d, h, s === 'E' ? sk2 : sk, o[s], { field: s === 'N' || s === 'S' ? sk.trim : undefined }));
  const rows = Math.ceil(n / 2);
  for (let r = 0; r < rows; r++) {
    const z = d / 2 - 2.1 - r * 3.3;
    for (const s of ['W', 'E'] as const) kit.in(wallFrame(s, w, d), () => {
      const x = along(s, w, d, z), a = archCurve(1.0, 0.8, 9, 0.08), y0 = DADO + 0.12, sy = 2.75;
      kit.quad([x - 1.0, y0, 0.03], [x + 1.0, y0, 0.03], [x + 1.0, sy, 0.03], [x - 1.0, sy, 0.03], sheesh, [0, 0]);
      kit.grid(a.length - 1, 1, (u, _v, i, j) => { const q: V2 = j ? [a[i].x, a[i].y] : [-1 + 2 * u, 0]; return { p: [x + q[0], sy + q[1], 0.03], n: [0, 0, 1], uv: [q[0], q[1] + 2] }; }, sheesh);
      kit.sweep([[x - 1.0, y0, 0.03], ...a.filter((_, i) => i % 3 === 0).map(q => [x + q.x, sy + q.y, 0.03] as V3), [x + 1.0, y0, 0.03]], [0, 0, 1], [[0.07, 0], [0.07, 0.03], [0.02, 0.05], [0, 0.05], [0, 0]], sk.gold, { density: 3 });
    });
  }
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / 2), left = i % 2 === 0, z = d / 2 - 2.1 - row * 3.3, x = left ? -2.75 : 2.75;
    const q = plinthStation({ ...c, sk: left ? sk : sk2 }, x, z, i, left ? Math.PI / 2 : -Math.PI / 2, 0, 2.55);
    st.push(q); way.push({ p: [x > 0 ? 0.35 : -0.35, 0, z], st: i }); blocks.push([x - 0.6, z - 0.6, x + 0.6, z + 0.6]);
  }
  floorPlain({ ...c, sk: { ...sk, floor: t.add({ tex: Tex.marble, tint: '#e6e2da', scale: 2.4, rough: 0.1, pat: Pat.octagon, c1: sk.pigment.wall, c2: sk2.pigment.wall, patU: 1.4 }) } });
  // The aisle: a dark mirror of a floor.
  const black = t.add({ tex: Tex.slate, tint: '#1b1c22', scale: 2.4, rough: 0.05 });
  kit.slab(-0.55, -d / 2 + 0.7, 0.55, d / 2 - 0.7, 0.004, true, black, [], { solid: false });
  const holes: [number, number, number, number][] = [];
  for (let r = 0; r < rows; r++) { const z = d / 2 - 2.1 - r * 3.3; holes.push([-3.4, z - 0.8, -1.9, z + 0.8], [-0.8, z - 0.8, 0.8, z + 0.8], [1.9, z - 0.8, 3.4, z + 0.8]); }
  ceiling(c, holes, sheesh);
  return { stations: st, way, floor: () => 0, blocks, rounds: [], pools: [] };
}

function stepwell(c: Ctx): Built {
  const { kit, sk, p } = c, { w, d, h, n } = p, st: Station[] = [], way: Way[] = [{ p: [0, 0, d / 2 - 0.6] }];
  const z0 = d / 2 - 1.0, sw = w / 2, steps = 4, run = 0.3, land = STEP_RUN - steps * run;
  const y = (i: number) => -i * STEP_DROP, bottom = y(n - 1);
  // Landings, each a flight below the last.
  const zs = (i: number) => z0 - i * STEP_RUN;
  kit.slab(-sw, z0, sw, d / 2, 0, true, sk.floorBorder);
  for (let i = 0; i < n; i++) {
    const a = zs(i), b = i < n - 1 ? a - land : -d / 2;
    kit.slab(-sw, b, sw, a, y(i), true, (cx) => (Math.abs(cx) < 1.3 ? sk.floor : sk.step), i === n - 1 ? [[-2.6, -d / 2 + 0.9, -1.15, a - land], [1.15, -d / 2 + 0.9, 2.6, a - land]] : [], { cutsX: [-1.3, 1.3] });
    if (i < n - 1) stairs(kit, -sw, sw, b, y(i), steps, STEP_DROP / steps, run, sk.step);
  }
  const la = zs(n - 1) - land;
  pool(c, -2.6, -d / 2 + 0.9, -1.15, la, bottom, 0.7, 0.12); pool(c, 1.15, -d / 2 + 0.9, 2.6, la, bottom, 0.7, 0.12);
  // Side walls step down too, one bay to a landing.
  for (const s of ['W', 'E'] as const) {
    const bays: [number, number, number][] = [[d / 2, z0, 0]];
    for (let i = 0; i < n; i++) bays.push([zs(i), i < n - 1 ? zs(i + 1) : -d / 2, i]);
    bays.forEach(([a, b, i], k) => {
      const L = a - b, base = k === 0 ? 0 : i < n - 1 ? y(i + 1) : y(i), m = s === 'W' ? wallFrame('W', w, 2 * a, base) : wallFrame('E', w, -2 * b, base);
      const mine = k > 0 && (s === 'W') === (i % 2 === 0), x = s === 'W' ? land / 2 + 0.1 : L - land / 2 - 0.1;
      const o = mine ? niche(x, 1, 0.86 + (y(i) - base)) : null;
      kit.in(m, () => {
        wall(kit, L, h - base, sk, o ? [o] : [], { dado: false, cornice: true });
        if (k > 0 && !o) blind(c, x, y(i) - base);
      });
      if (o) {
        kit.in(m, () => label(c, i, moveM(x, o.sill - 0.44, 0.005)));
        const at = (q: V3) => xform(m, q), yaw = s === 'W' ? Math.PI / 2 : -Math.PI / 2;
        st[i] = { pos: at([x, o.sill, -o.depth / 2]), yaw, stand: at([x, y(i) - base, 2.7]), size: 1.22, lamp: at([x + 0.64, o.sill + 0.1, -0.1]) };
      }
    });
  }
  const o = openings(c);
  kit.in(wallFrame('S', w, d), () => wall(kit, w, h, sk, o.S));
  kit.in(wallFrame('N', w, d, bottom), () => wall(kit, w, h - bottom, sk, o.N));
  // Bridges of arches overhead stripe the light, as in the great Gujarat wells.
  for (let i = 1; i < n; i++) {
    const z = zs(i) + 0.55, H = h - y(i);
    kit.in(moveM(0, y(i), 0), () => arcade(kit, -sw, sw, 3, z, H - 0.02, sk, { r: 0.17, t: 0.5, colH: H - 1.75, ends: false }));
    kit.slab(-sw, z - 0.42, sw, z + 0.42, h, true, sk.outerTrim); kit.slab(-sw, z - 0.42, sw, z + 0.42, h - 0.12, false, sk.trim);
    for (const f of [1, -1]) kit.quad([-sw * f, h - 0.12, z + 0.42 * f], [sw * f, h - 0.12, z + 0.42 * f], [sw * f, h, z + 0.42 * f], [-sw * f, h, z + 0.42 * f], sk.trim, [0, 0], { n: [0, 0, f] });
  }
  for (let i = 0; i < n; i++) way.push({ p: [st[i].stand[0], y(i), st[i].stand[2]], st: i });
  way.push({ p: [0, bottom, la + 0.45] }); // Then between the two pools, not through one.
  const rounds: [number, number, number][] = [];
  for (let i = 1; i < n; i++) for (const x of [-sw / 3, sw / 3]) rounds.push([x, zs(i) + 0.55, 0.42]);
  const floor = (_x: number, z: number) => {
    if (z > z0) return 0;
    const f = (z0 - z) / STEP_RUN, i = Math.min(n - 1, Math.floor(f)), q = (f - i) * STEP_RUN;
    return i >= n - 1 || q < land ? y(i) : y(i) - ((q - land) / (steps * run)) * STEP_DROP;
  };
  return { stations: st, way, floor, blocks: [[-2.8, -d / 2, -1.0, la + 0.2], [1.0, -d / 2, 2.8, la + 0.2]], rounds, pools: [] };
}

/** A blind arch: relief on a wall with nothing behind it. */
function blind(c: Ctx, x: number, y: number) {
  const { kit, sk } = c, a = archCurve(0.8, 0.6, 7, 0.07), y0 = y + 0.5, sy = y + 2.0;
  kit.quad([x - 0.8, y0, 0.012], [x + 0.8, y0, 0.012], [x + 0.8, sy, 0.012], [x - 0.8, sy, 0.012], sk.niche, [0, 0], { solid: false });
  kit.grid(a.length - 1, 1, (u, _v, i, j) => { const q: V2 = j ? [a[i].x, a[i].y] : [-0.8 + 1.6 * u, 0]; return { p: [x + q[0], sy + q[1], 0.012], n: [0, 0, 1], uv: q }; }, sk.niche, { solid: false });
  kit.sweep([[x - 1.05, y0, 0], [x - 1.05, y + 2.95, 0], [x + 1.05, y + 2.95, 0], [x + 1.05, y0, 0]], [0, 0, 1], [[0.05, 0], [0.05, 0.04], [0, 0.05], [-0.05, 0.03], [-0.05, 0]], sk.trim, { closed: true, density: 4 });
}

function rotunda(c: Ctx): Built {
  const { kit, sk, p, t } = c, { w, d, h, n } = p, R = 4.55, st: Station[] = [], rounds: [number, number, number][] = [];
  const o = openings(c);
  for (const s of SIDES) if (c.bare.has(s) && !o[s].length) o[s].push(jharokha(w / 2, 1.15));
  for (const s of SIDES) kit.in(wallFrame(s, w, d), () => wall(kit, w, h, sk, o[s]));
  // A ring of eight arches carries the dome.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, half = R * Math.tan(Math.PI / 8);
    const m = new Float32Array(rotY(a)); const q = xform(m, [0, 0, R]); m[12] = q[0]; m[14] = q[2];
    kit.in(m, () => arcade(kit, -half, half, 1, 0, h, sk, { r: 0.16, t: 0.34, skipCols: [1] }));
    const b = a + Math.PI / 8; rounds.push([Math.sin(b) * R / Math.cos(Math.PI / 8), Math.cos(b) * R / Math.cos(Math.PI / 8), 0.45]);
  }
  // Floor: arrows of inlay run round the pool in the direction you walk.
  const P = 1.35, r1 = 3.05, r2 = 4.2;
  const ringSurf = t.add({ tex: Tex.marble, tint: '#e9e6df', scale: 2.2, rough: 0.12, pat: Pat.flow, c1: sk.pigment.wall, c2: sk.pigment.accent, patU: 1.15, patV: 1 });
  roundToSquare(kit, 0, 0, r2, w / 2, 0, true, sk.floor);
  kit.grid(48, 1, (u, v) => { const a = u * TAU, r = v ? r2 : r1; return { p: [Math.sin(a) * r, 0, Math.cos(a) * r], n: [0, 1, 0], uv: [-a * 3.6, v] }; }, ringSurf);
  kit.grid(48, 1, (u, v) => { const a = u * TAU, r = v ? r1 : P; return { p: [Math.sin(a) * r, 0, Math.cos(a) * r], n: [0, 1, 0], uv: [0.5 + Math.sin(a) * r / 6.6, 0.5 + Math.cos(a) * r / 6.6] }; }, sk.medallion);
  const wat = t.add({ tex: Tex.marble, tint: '#0d3a40', kind: Kind.water, rough: 0.05 });
  kit.lathe(0, -0.5, 0, [[P, 0], [P, 0.5]], 40, sk.floorBorder, { inside: true });
  kit.lathe(0, 0, 0, [[P + 0.2, 0], [P + 0.2, 0.2], [P + 0.24, 0.26], [P + 0.2, 0.32], [P - 0.02, 0.32], [P - 0.02, 0]], 40, sk.trim, { density: 5 });
  kit.grid(40, 1, (u, v) => ({ p: [Math.sin(u * TAU) * P * v, -0.5, Math.cos(u * TAU) * P * v], n: [0, 1, 0], uv: [0.5 + Math.sin(u * TAU) * v * 0.48, 0.5 + Math.cos(u * TAU) * v * 0.48] }), sk.medallion);
  kit.grid(40, 1, (u, v) => ({ p: [Math.sin(u * TAU) * P * v, 0.2, Math.cos(u * TAU) * P * v], n: [0, 1, 0], uv: [0, 0] }), wat, { solid: false });
  // First stage just left of the door, then clockwise, so the last ends beside the first.
  const way: Way[] = [{ p: [0, 0, d / 2 - 0.6] }];
  for (let i = 0; i < n; i++) {
    const a = -TAU * ((i + 0.5) / n), x = Math.sin(a) * 2.25, z = Math.cos(a) * 2.25;
    const q = plinthStation(c, x, z, i, a, 0, 1.7, 0.86, 0.9);
    q.stand = [Math.sin(a) * 4.0, 0, Math.cos(a) * 4.0]; q.size = 1.15;
    st.push(q); rounds.push([x, z, 0.62]);
    if (i) { const m = a + TAU / n / 2; way.push({ p: [Math.sin(m) * 3.75, 0, Math.cos(m) * 3.75] }); }
    way.push({ p: [Math.sin(a) * 3.8, 0, Math.cos(a) * 3.8], st: i });
  }
  // Walk on round to the way out.
  const ex = c.exit ? { N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2, S: 0 }[c.exit.side] : 0;
  let a = -TAU * ((n - 0.5) / n), target = ex; while (target > a) target -= TAU;
  if (a - target > 0.4) { if (a - target > Math.PI) { target += TAU; } const k = Math.ceil(Math.abs(a - target) / 0.6); for (let i = 1; i <= k; i++) { const b = a + ((target - a) * i) / k; way.push({ p: [Math.sin(b) * 3.75, 0, Math.cos(b) * 3.75] }); } }
  roundToSquare(kit, 0, 0, R - 0.3, w / 2, h, false, sk.ceiling);
  kit.lathe(0, h, 0, [[R - 0.3, 0], [R - 0.3, 0.7]], 48, sk.frieze, { inside: true });
  domeIn(kit, 0, h + 0.7, 0, R - 0.3, 3.2, sk.dome, { oculus: 1.45, segs: 48 });
  rounds.push([0, 0, P + 0.4]);
  return { stations: st, way, floor: () => 0, blocks: [], rounds, pools: [[0, 0, 0, 0.6]] };
}

function kiosk(c: Ctx): Built {
  const { kit, sk, p } = c, { w, d, h, n } = p, st: Station[] = [], way: Way[] = [{ p: [0, 0, d / 2 - 0.6] }];
  const o = openings(c), put: [Side, number, Opening][] = [];
  // The idea stands alone under the dome; anything else said about it sits in the corners.
  const spots: [Side, number][] = [['W', 1.95], ['E', 1.95], ['W', -1.95], ['E', -1.95]];
  for (let i = 1; i < n; i++) { const [s, z] = spots[i - 1]; const q = niche(along(s, w, d, z), 0.86); o[s].push(q); put.push([s, i, q]); }
  for (const s of SIDES) kit.in(wallFrame(s, w, d), () => wall(kit, w, h, sk, o[s]));
  st[0] = plinthStation(c, 0, 0, 0, 0, 0, 2.6, 1.15, 0.8); st[0].size = 1.75;
  way.push({ p: [0, 0, 2.6], st: 0 });
  for (const [s, i, q] of put) { st[i] = nicheStation(c, s, q.x, i, q, 0, 1.75); st[i].size = 1.05; way.push({ p: [st[i].stand[0], 0, st[i].stand[2]], st: i }); }
  const r = 2.9;
  roundToSquare(kit, 0, 0, r, w / 2, 0, true, sk.floor);
  kit.grid(48, 1, (u, v) => { const a = u * TAU, q = v * r; return { p: [Math.sin(a) * q, 0, Math.cos(a) * q], n: [0, 1, 0], uv: [0.5 + Math.sin(a) * v * 0.5, 0.5 + Math.cos(a) * v * 0.5] }; }, sk.medallion, { maxTexels: 90 });
  roundToSquare(kit, 0, 0, r, w / 2, h, false, sk.ceiling);
  kit.lathe(0, h, 0, [[r, 0], [r, 0.5]], 44, sk.frieze, { inside: true });
  domeIn(kit, 0, h + 0.5, 0, r, 2.3, sk.dome, { oculus: 1.0, segs: 44 });
  way.push({ p: c.exit?.side === 'E' ? [1.7, 0, 0.6] : c.exit?.side === 'W' ? [-1.7, 0, 0.6] : [n > 2 ? 1.5 : -1.5, 0, 0] });
  if (c.exit?.side === 'N') way.push({ p: [0, 0, -2.6] });
  return { stations: st, way, floor: () => 0, blocks: [], rounds: [[0, 0, 0.95]], pools: [] };
}

function garden(c: Ctx): Built {
  const { kit, sk, p, t } = c, { w, d, h, n } = p, st: Station[] = [], rounds: [number, number, number][] = [], blocks: [number, number, number, number][] = [];
  const o = openings(c);
  for (const s of SIDES) if (c.bare.has(s) && !o[s].length) o[s].push(jharokha(w / 2 - 3, 1.1), jharokha(w / 2 + 3, 1.1));
  for (const s of SIDES) kit.in(wallFrame(s, w, d), () => {
    wall(kit, w, h, sk, o[s]);
    for (const x of [w / 2 - 4.6, w / 2 + 4.6]) if (!o[s].some(q => Math.abs(q.x - x) < 2.4)) blind(c, x, 0.4);
  });
  const e = w / 2, lawn = t.add({ tex: Tex.grass, tint: '#4f7a2c', scale: 1.1, rough: 0.95 }), hedge = t.add({ tex: Tex.grass, tint: '#2f5a26', scale: 0.7, rough: 0.95 });
  const bloom = t.add({ tex: Tex.grass, tint: '#3d6a2a', scale: 0.7, rough: 0.9, pat: Pat.bandhani, c1: sk.pigment.accent, c2: sk.pigment.pale, patU: 0.5 });
  // Four channels run out from the fountain and cut the court in quarters.
  const ch = 0.34, C = 1.35, path = 1.25, x1 = e - 1.5;
  kit.slab(-e, -e, e, e, 0, true, (x, z) => {
    const ax = Math.abs(x), az = Math.abs(z);
    return ax < C && az < C ? -1 : (ax < ch && az < x1) || (az < ch && ax < x1) ? -1 : ax < path || az < path ? sk.floor : Math.max(ax, az) > x1 ? sk.floorBorder : lawn;
  }, [], { cutsX: [-x1, -path, -C, -ch, ch, C, path, x1], cutsZ: [-x1, -path, -C, -ch, ch, C, path, x1] });
  pool(c, -C, -C, C, C, 0, 0.6, 0.1);
  for (const [a, b, cc, dd] of [[-ch, C, ch, x1], [-ch, -x1, ch, -C], [C, -ch, x1, ch], [-x1, -ch, -C, ch]] as const) pool(c, a, b, cc, dd, 0, 0.3, 0.08, false);
  // Fountain bowl.
  kit.lathe(0, -0.6, 0, [[0.32, 0], [0.3, 0.7], [0.16, 0.8], [0.14, 1.1], [0.5, 1.28], [0.62, 1.42], [0.6, 1.46], [0.45, 1.36], [0.0, 1.32]], 20, sk.trim, { density: 5 });
  const kinds = n, R = 4.1;
  // Plinths in the beds. With a parent idea, the first stands on the axis facing the door.
  const way: Way[] = [{ p: [0.8, 0, d / 2 - 0.6] }];
  const angs = Array.from({ length: kinds }, (_, i) => -TAU * ((i + 0.5) / kinds));
  angs.forEach((a, i) => {
    // Nudge off the cross paths so every kind keeps a bed of its own.
    let b = a; const near = Math.round(b / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(b - near) < 0.42) b = near + (b < near ? -0.42 : 0.42);
    const x = Math.sin(b) * R, z = Math.cos(b) * R, s = plinthStation(c, x, z, i, b + Math.PI, 0, 1.9, 1.0, 0.9);
    st.push(s); rounds.push([x, z, 0.75]);
    s.stand = [Math.sin(b) * 2.15, 0, Math.cos(b) * 2.15];
    kit.box([x - 0.95, 0, z - 0.95], [x + 0.95, 0.1, z + 0.95], sk.trim, 'y', { density: 4 });
    way.push({ p: [s.stand[0], 0, s.stand[2]], st: i });
  });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const X = sx * (x1 - 0.75), Z = sz * (x1 - 0.75);
    if (st.every(s => Math.hypot(s.pos[0] - X, s.pos[2] - Z) > 1.3)) { cypress(kit, X, Z, 3.6, 0.5, hedge); rounds.push([X, Z, 0.6]); }
    for (const [hx, hz, L, tx] of [[sx * (path + 0.25), sz * (path + 1.75), 1.2, false], [sx * (path + 1.75), sz * (path + 0.25), 1.2, true]] as const) {
      const a = tx ? L : 0.17, b = tx ? 0.17 : L;
      if (st.some(s => Math.abs(s.pos[0] - hx) < a + 0.75 && Math.abs(s.pos[2] - hz) < b + 0.75)) continue;
      kit.box([hx - a, 0, hz - b], [hx + a, 0.42, hz + b], bloom, 'y', { density: 5 }); blocks.push([hx - a - 0.1, hz - b - 0.1, hx + a + 0.1, hz + b + 0.1]);
    }
  }
  rounds.push([0, 0, 1.75]);
  // The hedges are knee high, so you may step over the end nearest the pool to reach a statue.
  for (const b of blocks) { const k = b[2] - b[0] > b[3] - b[1] ? 0 : 1; if (b[k] > 0) b[k] += 0.85; else b[k + 2] -= 0.85; }
  return { stations: st, way, floor: () => 0, blocks, rounds, pools: [[0, 0, 0, 1]] };
}

export function cypress(kit: Kit, x: number, z: number, h: number, r: number, surf: number, y0 = 0) {
  const P: V2[] = [[r * 0.3, 0.05], [r * 0.3, 0.3]];
  for (let i = 0; i <= 12; i++) { const u = i / 12; P.push([Math.max(0.02, r * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.14)), 0.8) * (1 - 0.35 * u)), 0.3 + u * (h - 0.3)]); }
  kit.lathe(x, y0, z, P, 14, surf, { density: 3, crease: 80, flute: (a, v) => 1 + 0.13 * Math.sin(a * 5 + v * 23) + 0.08 * Math.sin(a * 9 - v * 41) });
}

function cascade(c: Ctx): Built {
  const { kit, sk, p, t } = c, { w, d, h, n } = p, st: Station[] = [], way: Way[] = [{ p: [0, 0, d / 2 - 0.6] }], e = w / 2;
  const y = (i: number) => -i * CASC_DROP, z0 = d / 2 - 1.4, zs = (i: number) => z0 - i * CASC_RUN, bottom = y(n - 1);
  const a = 0.35, b = 1.55, wat = t.add({ tex: Tex.marble, tint: '#0d3a40', kind: Kind.water, rough: 0.05 }), chute = t.add({ tex: Tex.marble, tint: '#eef0ee', scale: 1.4, rough: 0.2, pat: Pat.petals, c1: sk.pigment.pale, c2: sk.pigment.wall, patU: 0.32 });
  const rounds: [number, number, number][] = [];
  kit.slab(-e, z0, e, d / 2, 0, true, sk.floorBorder);
  for (let i = 0; i < n; i++) {
    const za = zs(i), zb = i < n - 1 ? zs(i + 1) : -d / 2, steps = 2, run = 0.34, zl = i < n - 1 ? zb + steps * run : zb;
    kit.slab(-e, zl, e, za, y(i), true, x => (x > a && x < b ? -1 : x < a ? sk.floor : sk.step), [], { cutsX: [a, b] });
    if (i < n - 1) { stairs(kit, -e, a, zl, y(i), steps, CASC_DROP / steps, run, sk.trim); stairs(kit, b, e, zl, y(i), steps, CASC_DROP / steps, run, sk.trim); }
    // Water lies on each terrace, then slides down a carved chute to the next.
    const wz = i < n - 1 ? zl : -d / 2 + 0.5, wy = y(i) - 0.07;
    kit.slab(a, wz, b, za, wy, true, wat, [], { solid: false }); kit.slab(a, wz, b, za, y(i) - 0.3, true, chute);
    for (const [x, s] of [[a, 1], [b, -1]] as const) kit.quad([x, y(i) - 0.6, za], [x, y(i) - 0.6, zb], [x, y(i), zb], [x, y(i), za], sk.trim, [0, 0], { n: [s, 0, 0] });
    if (i < n - 1) kit.quad([a, wy - CASC_DROP, zb - 0.02], [b, wy - CASC_DROP, zb - 0.02], [b, wy + 0.01, zl], [a, wy + 0.01, zl], chute, [0, 0], { flip: true, n: [0, 0.9, -0.42] });
    else kit.slab(a, -d / 2, b, wz, y(i), true, sk.floor);
    const zc = za - 1.15, s = plinthStation(c, 2.75, zc, i, -Math.PI / 2, y(i), 3.4);
    st.push(s); rounds.push([2.75, zc, 0.72]); s.stand = [-0.75, y(i), zc];
    way.push({ p: [-0.75, y(i), zc], st: i });
  }
  const o = openings(c);
  kit.in(wallFrame('S', w, d), () => wall(kit, w, h, sk, o.S));
  kit.in(wallFrame('N', w, d, bottom), () => wall(kit, w, h - bottom, sk, o.N));
  for (const s of ['E', 'W'] as const) {
    kit.in(wallFrame(s, w, d, bottom - 0.02), () => {
      const L = d, H = h - bottom + 0.02, ops: Opening[] = [];
      if (c.bare.has(s)) for (let i = 0; i < n; i++) { const j = jharokha(along(s, w, d, zs(i) - 1.15), 0.95, y(i) - bottom + 0.9); ops.push(j); }
      wall(kit, L, H, sk, ops, { dado: false });
      if (!ops.length) for (let i = 0; i < n; i++) blind(c, along(s, w, d, zs(i) - 1.15), y(i) - bottom);
    });
  }
  const floor = (_x: number, z: number) => { if (z > z0) return 0; const f = (z0 - z) / CASC_RUN, i = Math.min(n - 1, Math.floor(f)), q = (f - i) * CASC_RUN, s = CASC_RUN - 0.68; return i >= n - 1 || q < s ? y(i) : y(i) - ((q - s) / 0.68) * CASC_DROP; };
  way.push({ p: [-2.2, bottom, -d / 2 + 1.4] });
  return { stations: st, way, floor, blocks: [[a - 0.1, -d / 2 + 0.6, b + 0.1, z0]], rounds, pools: [] };
}

function gallery(c: Ctx): Built {
  const { kit, sk, p } = c, { w, d, h, n } = p, st: Station[] = [], way: Way[] = [{ p: [0, 0, d / 2 - 0.6] }];
  const g = c.gaps ?? Array.from({ length: n - 1 }, () => 1), W: Opening[] = [], E: Opening[] = [];
  let z = d / 2 - 1.6;
  const zs = [z]; for (const k of g) { z -= k * 2.9; zs.push(z); }
  zs.forEach(q => W.push(niche(along('W', w, d, q))));
  if (c.bare.has('E')) for (let q = d / 2 - 1.6; q > -d / 2 + 1.2; q -= 2.35) E.push(jharokha(along('E', w, d, q)));
  const o = openings(c, { W, E });
  for (const s of SIDES) kit.in(wallFrame(s, w, d), () => wall(kit, s === 'N' || s === 'S' ? w : d, h, sk, o[s]));
  zs.forEach((_q, i) => { const s = nicheStation(c, 'W', W[i].x, i, W[i], 0, 2.7); st.push(s); way.push({ p: [0.1, 0, s.stand[2]], st: i }); });
  floorPlain(c);
  const flow = c.t.add({ tex: Tex.marble, tint: '#e9e6df', scale: 2.2, rough: 0.12, pat: Pat.flow, c1: sk.pigment.wall, c2: sk.pigment.accent, patU: 1.1, patV: 1 });
  kit.slab(-0.4, -d / 2 + 0.7, 0.4, d / 2 - 0.7, 0.004, true, flow, [], { solid: false, uv: (x, zz): V2 => [-zz, (x + 0.4) / 0.8] });
  const holes: [number, number, number, number][] = [];
  for (let q = d / 2 - 1.8; q > -d / 2 + 1; q -= 3.2) holes.push([-0.6, q - 0.8, 0.6, q + 0.8]);
  ceiling(c, holes);
  return { stations: st, way, floor: () => 0, blocks: [], rounds: [], pools: [] };
}

const BUILD: Record<RoomKind, (c: Ctx) => Built> = { hall, mirror, stepwell, rotunda, kiosk, garden, cascade, gallery };

export interface RoomInput { plan: Plan; sk: RoomSkin; sk2: RoomSkin; exit: { side: Side; at: number } | null; bare: Set<Side>; label: (i: number) => number; gaps?: number[] }

export function buildRoom(kit: Kit, t: SurfaceTable, i: RoomInput): Built {
  const b = BUILD[i.plan.kind]({ kit, t, sk: i.sk, sk2: i.sk2, p: i.plan, exit: i.exit, bare: i.bare, label: i.label, gaps: i.gaps });
  if (i.exit) {
    const { w, d, drop } = i.plan, { side, at } = i.exit, k = 0.75;
    b.way.push({ p: side === 'N' ? [at, -drop, -d / 2 + k] : [side === 'E' ? w / 2 - k : -w / 2 + k, -drop, at] });
  }
  return b;
}
export { DOOR, column, spandrel };
