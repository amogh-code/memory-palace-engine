/** Which three wrong tags hang beside the right one. */
import { Rng } from '../core/math';
import type { Fact } from '../reader/read';
import type { Spot } from './stage';

const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2));
/** True if picking `b` for `a` would be arguable. */
export function alike(a: Fact, b: Fact): boolean { if (a.key === b.key) return true; const A = words(a.term), B = words(b.term), t = a.text.toLowerCase(); if ([...B].every(w => A.has(w)) || [...A].every(w => B.has(w))) return true; return t.includes(b.term.toLowerCase()); }
export function tagsFor(s: Spot, all: Spot[], seed: number, n = 3): string[] {
  const r = new Rng('tags' + seed + s.n), plural = (t: string) => /s$/i.test(t) && !/ss$/i.test(t);
  const c = all.filter(q => q !== s && !alike(s.fact, q.fact)).map(q => ({ t: q.fact.term, v: (q.room === s.room ? 1.6 : 0) + (plural(q.fact.term) === plural(s.fact.term) ? 0.7 : 0) + (/^\p{Lu}/u.test(q.fact.text.slice(q.fact.a)) && q.fact.a > 0 ? 1 : 0) * (/^\p{Lu}/u.test(s.fact.text.slice(s.fact.a)) && s.fact.a > 0 ? 1 : -0.6) + r.next() * 1.2 })).sort((a, b) => b.v - a.v);
  const out = [s.fact.term]; for (const q of c) { if (out.length > n) break; if (!out.some(t => t.toLowerCase() === q.t.toLowerCase())) out.push(q.t); }
  return r.shuffle(out);
}
/** The sentence with every mention of the term taken out. */
export function blank(f: Fact): { t: string; gap: boolean }[] {
  const at: [number, number][] = [[f.a, f.b]], w = f.text.slice(f.a, f.b).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp(`(?<![\\p{L}])${w}(?:s|es)?(?![\\p{L}])`, 'giu');
  for (const m of f.text.matchAll(re)) if (m.index >= f.b || m.index + m[0].length <= f.a) at.push([m.index, m.index + m[0].length]);
  at.sort((a, b) => a[0] - b[0]); const o: { t: string; gap: boolean }[] = []; let i = 0; for (const [a, b] of at) { if (a > i) o.push({ t: f.text.slice(i, a), gap: false }); o.push({ t: f.text.slice(a, b), gap: true }); i = b; } if (i < f.text.length) o.push({ t: f.text.slice(i), gap: false }); return o;
}
