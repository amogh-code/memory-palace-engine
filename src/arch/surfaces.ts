/** Materials. A surface is a stone or paint, plus an optional inlay pattern recoloured per room. */
import { hex, mix, type V3 } from '../core/math';

export const Tex = { plaster: 0, marble: 1, sandstone: 2, slate: 3, wood: 4, brass: 5, sheesh: 6, grass: 7 } as const;
export const Pat = {
  none: -1, star: 0, hex: 1, octagon: 2, buta: 3, vine: 4, lahariya: 5, bandhani: 6, lotus: 7,
  flow: 8, jaaliStar: 9, jaaliHex: 10, bands: 11, petals: 12, checker: 13, trellis: 14,
} as const;
/** Share of each pattern covered by its first colour, second colour and gold. Used to estimate bounced light. */
const COVER: Record<number, [number, number, number]> = {
  0: [0.34, 0.22, 0.03], 1: [0.3, 0.2, 0.03], 2: [0.22, 0.06, 0.02], 3: [0.16, 0.12, 0.05], 4: [0.2, 0.1, 0.05],
  5: [0.34, 0.16, 0.02], 6: [0.1, 0.04, 0.0], 7: [0.3, 0.2, 0.06], 8: [0.3, 0.06, 0.05], 9: [0, 0, 0], 10: [0, 0, 0],
  11: [0.3, 0.2, 0.08], 12: [0.34, 0.16, 0.06], 13: [0.5, 0, 0], 14: [0.18, 0.08, 0.04],
};

export const Kind = { solid: 0, jaali: 1, water: 2, glow: 3, mirror: 4, leaf: 5, text: 6 } as const;

export interface Surface {
  tex: number; tint: V3; scale: number; rough: number; metal: number;
  pat: number; c1: V3; c2: V3; patU: number; patV: number;
  kind: number; glow: number; layer: number;
}

export interface SurfaceSpec {
  tex?: number; tint?: string | V3; scale?: number; rough?: number; metal?: number;
  pat?: number; c1?: string | V3; c2?: string | V3; patU?: number; patV?: number; kind?: number; glow?: number; layer?: number;
}

const col = (c: string | V3 | undefined, d: V3): V3 => (c === undefined ? d : typeof c === 'string' ? hex(c) : c);

export class SurfaceTable {
  list: Surface[] = [];
  private seen = new Map<string, number>();

  add(s: SurfaceSpec): number {
    const key = JSON.stringify(s);
    const hit = this.seen.get(key);
    if (hit !== undefined) return hit;
    const tint = col(s.tint, [0.8, 0.8, 0.8]);
    this.list.push({
      tex: s.tex ?? Tex.plaster, tint, scale: s.scale ?? 2, rough: s.rough ?? 0.8, metal: s.metal ?? 0,
      pat: s.pat ?? Pat.none, c1: col(s.c1, tint), c2: col(s.c2, tint), patU: s.patU ?? 1, patV: s.patV ?? s.patU ?? 1,
      kind: s.kind ?? Kind.solid, glow: s.glow ?? 0, layer: s.layer ?? 0,
    });
    this.seen.set(key, this.list.length - 1);
    return this.list.length - 1;
  }

  /** Average colour, for light bouncing off this surface. */
  albedo(i: number): V3 {
    const s = this.list[i], c = COVER[s.pat] ?? [0, 0, 0];
    const base = 1 - c[0] - c[1] - c[2];
    const gold: V3 = [0.7, 0.48, 0.2];
    const f = (k: number) => s.tint[k] * base + s.c1[k] * c[0] + s.c2[k] * c[1] + gold[k] * c[2];
    const a: V3 = [f(0), f(1), f(2)];
    return a.map(x => mix(0, 0.92, Math.min(1, x))) as V3;
  }

  /** Packs the table for the shader: five RGBA texels per surface. */
  pack(): Float32Array {
    const d = new Float32Array(this.list.length * 20);
    this.list.forEach((s, i) => d.set([
      ...s.tint, s.tex, ...s.c1, s.pat, ...s.c2, s.kind,
      1 / s.scale, 1 / s.patU, 1 / s.patV, s.rough, s.metal, s.glow, s.layer, 0.9,
    ], i * 20));
    return d;
  }
}

/** Pigments. Each room gets one, and it becomes part of the room's name. */
export interface Pigment { id: string; name: string; wall: string; deep: string; pale: string; accent: string; floor: 'dark' | 'light' | 'warm' }

export const PIGMENTS: Pigment[] = [
  { id: 'neel', name: 'Indigo', wall: '#4a78cc', deep: '#16265c', pale: '#9fb8e6', accent: '#e9a820', floor: 'light' },
  { id: 'gulab', name: 'Rose', wall: '#dd7f8c', deep: '#97283f', pale: '#f3c3c6', accent: '#1f7a6d', floor: 'dark' },
  { id: 'haldi', name: 'Turmeric', wall: '#e2a62f', deep: '#8f4a12', pale: '#f6dc98', accent: '#1d4f8c', floor: 'dark' },
  { id: 'feroza', name: 'Turquoise', wall: '#4fbdb4', deep: '#0c4f56', pale: '#a5dcd2', accent: '#c8372d', floor: 'light' },
  { id: 'gerua', name: 'Madder', wall: '#cf5d45', deep: '#5c1a17', pale: '#efb08f', accent: '#e3b04b', floor: 'light' },
  { id: 'panna', name: 'Emerald', wall: '#55ab7c', deep: '#0f3f2c', pale: '#a8d5b0', accent: '#e07a9b', floor: 'light' },
  { id: 'jamun', name: 'Aubergine', wall: '#9565b0', deep: '#331a45', pale: '#c9a9d6', accent: '#e9a820', floor: 'light' },
  { id: 'chuna', name: 'Pearl', wall: '#ece9df', deep: '#5b6b7a', pale: '#ffffff', accent: '#b23a48', floor: 'dark' },
  { id: 'kesar', name: 'Saffron', wall: '#ef8c42', deep: '#7d2a10', pale: '#f9c79a', accent: '#205a78', floor: 'dark' },
];

export const MARBLE = '#e9e6df';
export const GOLD = '#c9962f';

/** The full set of surfaces for one room. */
export interface RoomSkin {
  pigment: Pigment;
  wall: number; dado: number; frieze: number; frame: number; trim: number; reveal: number;
  niche: number; floor: number; floorBorder: number; medallion: number; ceiling: number; ceilingRose: number;
  column: number; gold: number; plinth: number; step: number; jaali: number; dome: number; outer: number; outerTrim: number; roof: number;
}

export function skin(t: SurfaceTable, p: Pigment, seed: number): RoomSkin {
  const pick = <T,>(xs: T[], k: number) => xs[(seed >> k) % xs.length];
  const floorPat = pick([Pat.star, Pat.hex, Pat.octagon, Pat.checker], 0);
  const dark = p.floor === 'dark';
  const stone = dark ? { tex: Tex.slate, tint: '#2b2c33' } : p.floor === 'warm' ? { tex: Tex.sandstone, tint: '#c98d6a' } : { tex: Tex.marble, tint: '#e4e0d8' };
  const c1 = dark ? '#e6e1d6' : p.deep, c2 = dark ? p.wall : p.wall;
  return {
    pigment: p,
    wall: t.add({ tex: Tex.plaster, tint: p.wall, scale: 3.1, rough: 0.86 }),
    dado: t.add({ tex: Tex.marble, tint: MARBLE, scale: 2.3, rough: 0.34, pat: Pat.buta, c1: p.deep, c2: p.wall, patU: 0.62, patV: 0.9 }),
    frieze: t.add({ tex: Tex.plaster, tint: p.deep, scale: 2.3, rough: 0.7, pat: pick([Pat.vine, Pat.petals], 3), c1: p.pale, c2: p.accent, patU: 0.8, patV: 0.5 }),
    frame: t.add({ tex: Tex.marble, tint: MARBLE, scale: 2.1, rough: 0.36, pat: Pat.trellis, c1: p.wall, c2: p.accent, patU: 0.42, patV: 0.6 }),
    trim: t.add({ tex: Tex.marble, tint: '#f1eee6', scale: 1.7, rough: 0.34 }),
    reveal: t.add({ tex: Tex.marble, tint: '#eeeae1', scale: 2.3, rough: 0.4 }),
    niche: t.add({ tex: Tex.plaster, tint: hex(p.deep).map((c, i) => c * 0.5 + hex(p.wall)[i] * 0.5) as V3, scale: 1.9, rough: 0.8 }),
    floor: t.add({ ...stone, scale: 2.6, rough: dark ? 0.12 : 0.16, pat: floorPat, c1, c2, patU: 1.4, patV: floorPat === Pat.hex ? 1.4 * 1.7320508 : 1.4 }),
    floorBorder: t.add({ tex: Tex.marble, tint: MARBLE, scale: 2.2, rough: 0.14, pat: Pat.bands, c1: p.deep, c2: p.accent, patU: 0.6, patV: 0.6 }),
    medallion: t.add({ tex: Tex.marble, tint: MARBLE, scale: 2.4, rough: 0.12, pat: Pat.lotus, c1: p.deep, c2: p.wall, patU: 1, patV: 1 }),
    ceiling: t.add({ tex: Tex.plaster, tint: '#efece4', scale: 2.8, rough: 0.8, pat: pick([Pat.star, Pat.petals, Pat.hex], 5), c1: p.pale, c2: p.wall, patU: 1.2, patV: 1.2 }),
    ceilingRose: t.add({ tex: Tex.plaster, tint: '#f2efe8', scale: 2.4, rough: 0.7, pat: Pat.lotus, c1: p.wall, c2: p.deep, patU: 1, patV: 1 }),
    column: t.add({ tex: Tex.marble, tint: '#efebe3', scale: 1.8, rough: 0.28 }),
    gold: t.add({ tex: Tex.brass, tint: GOLD, scale: 0.9, rough: 0.3, metal: 1 }),
    plinth: t.add({ tex: Tex.marble, tint: '#f0ede6', scale: 1.6, rough: 0.22, pat: Pat.petals, c1: p.wall, c2: p.deep, patU: 0.5, patV: 0.5 }),
    step: t.add({ tex: Tex.sandstone, tint: '#d9b48f', scale: 2.2, rough: 0.7 }),
    jaali: t.add({ tex: Tex.marble, tint: '#efece4', scale: 1.6, rough: 0.45, pat: pick([Pat.jaaliStar, Pat.jaaliHex], 7), patU: 0.44, patV: 0.44, kind: Kind.jaali }),
    dome: t.add({ tex: Tex.plaster, tint: p.wall, scale: 2.6, rough: 0.7, pat: Pat.petals, c1: '#f3efe5', c2: p.accent, patU: 0.9, patV: 0.9 }),
    outer: t.add({ tex: Tex.plaster, tint: '#efe9dc', scale: 3.4, rough: 0.82 }),
    outerTrim: t.add({ tex: Tex.sandstone, tint: '#e6d2b8', scale: 2.4, rough: 0.66 }),
    roof: t.add({ tex: Tex.sandstone, tint: '#d8c3a6', scale: 3, rough: 0.85 }),
  };
}
