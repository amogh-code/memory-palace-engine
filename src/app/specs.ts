/** From a chapter that has been read to the rooms the architect needs. */
import type { RoomSpec } from '../arch/palace';
import { PIGMENTS } from '../arch/surfaces';
import { hash } from '../core/math';
import type { Chapter } from '../reader/read';

/** The plan every chapter turns into. The same words always build the same palace. */
export function specsOf(c: Chapter): RoomSpec[] {
  const h = hash(c.title + c.rooms.map(r => r.title).join('|')), P = PIGMENTS.length, used: number[] = [];
  return c.rooms.map((r, i) => { let p = (h + i * 4) % P; while (used.slice(-Math.min(P - 1, used.length)).includes(p)) p = (p + 1) % P; used.push(p); return { kind: r.kind, n: r.facts.length, gaps: r.gaps, pigment: p, pigment2: r.kind === 'mirror' ? (p + 4) % P : undefined }; });
}
