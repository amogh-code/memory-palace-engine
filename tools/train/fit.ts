import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { Tagger, sentences } from '../../src/reader/tag';
import { Lexicon } from '../../src/reader/lexicon';
import { findTerms, N_FEATS, norm, WEIGHTS, type Sent } from '../../src/reader/terms';
const D = 'public/data/';
const tg = new Tagger(inflateRawSync(readFileSync(D + 'tagger.bin')).toString()), lb = inflateRawSync(readFileSync(D + 'lexicon.bin')), lex = new Lexicon(lb.buffer.slice(lb.byteOffset, lb.byteOffset + lb.length) as ArrayBuffer);
interface S { title: string; blocks: { k: string; t: string }[]; terms: string[]; mod: string }
const load = (b: string, max: number) => { const all = (JSON.parse(readFileSync(`work/${b}.json`, 'utf8')) as S[]).filter(s => s.terms.length >= 2); const st = Math.max(1, all.length / max); return Array.from({ length: Math.min(max, all.length) }, (_, i) => all[Math.floor(i * st)]); };
const key = (t: string) => t.split(/\s+/).map(w => norm(w.replace(/[^\p{L}\p{N}-]/gu, ''))).join(' ').trim();
function cands(s: S) { const sents: Sent[] = []; s.blocks.forEach((b, i) => { for (const t of sentences(b.t)) sents.push({ text: t, toks: tg.tag(t), para: i }); }); return { list: findTerms(sents, s.title, new Map(), lex), gold: new Set(s.terms.map(key)) }; }
const w = WEIGHTS.slice();
const X: number[][] = [], Y: number[] = [];
let miss = 0, tot = 0;
for (const b of ['physics', 'introduction-business', 'life-liberty-and-pursuit-happiness']) for (const s of load(b, 500)) { const c = cands(s); const ks = new Set(c.list.map(t => t.key)); for (const g of c.gold) { tot++; if (!ks.has(g)) miss++; } for (const t of c.list) { X.push(t.f); Y.push(c.gold.has(t.key) ? 1 : 0); } }
console.log('train', X.length, 'pos', Y.reduce((a, b) => a + b, 0), 'gold missed by candidates', (miss / tot).toFixed(3));
for (let ep = 0; ep < +(process.env.EPOCHS ?? 12); ep++) { const lr = 0.05 / (1 + ep * 0.5); for (let k = 0; k < X.length; k++) { const i = (k * 7919 + ep * 31) % X.length; let q = 0; for (let j = 0; j < N_FEATS; j++) q += w[j] * X[i][j]; const p = 1 / (1 + Math.exp(-q)), g = (Y[i] - p) * (Y[i] ? 4 : 1); for (let j = 0; j < N_FEATS; j++) w[j] += lr * (g * X[i][j] - 1e-5 * w[j]); } }
console.log('export const WEIGHTS: number[] = ' + JSON.stringify(w.map(v => +v.toFixed(3))) + ';');
const tf = (f: number[]) => f[1] * (2 - f[3]);
for (const b of ['biology-bundle', 'chemistry-bundle', 'psychology', 'microbiology', 'introduction-sociology', 'astronomy', 'world-history']) {
  let h = 0, bh = 0, n = 0, t3 = 0, b3 = 0, m3 = 0;
  for (const s of load(b, 150)) { const c = cands(s), k = c.gold.size, score = (t: { f: number[] }) => t.f.reduce((a, v, j) => a + v * w[j], 0); const r = pick(c.list.slice().sort((x, y) => score(y) - score(x))), q = pick(c.list.slice().sort((x, y) => tf(y.f) - tf(x.f)));
    h += r.slice(0, k).filter(t => c.gold.has(t.key)).length; bh += q.slice(0, k).filter(t => c.gold.has(t.key)).length; n += k; const m = Math.min(4, k); t3 += r.slice(0, m).filter(t => c.gold.has(t.key)).length; b3 += q.slice(0, m).filter(t => c.gold.has(t.key)).length; m3 += m; }
  console.log(b.padEnd(24), 'R-precision', (h / n).toFixed(3), 'tf-idf', (bh / n).toFixed(3), '| top 4', (t3 / m3).toFixed(3), 'tf-idf', (b3 / m3).toFixed(3));
}
function pick<T extends { key: string }>(l: T[]) { const o: T[] = []; for (const t of l) { if (o.length > 40) break; if (o.some(q => q.key.includes(t.key) || t.key.includes(q.key))) continue; o.push(t); } return o; }
