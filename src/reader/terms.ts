/** Finds candidate key terms in a section and scores each one. The weights are learned from textbooks whose authors marked their own terms. */
import type { Lexicon } from './lexicon';
import type { Tok } from './tag';

export interface Sent { text: string; toks: Tok[]; para: number; li?: boolean; ordered?: boolean; /** Words the author set in bold. */ marks?: [number, number][] }
export interface Term { key: string; label: string; score: number; at: { s: number; a: number; b: number }[]; f: number[]; bold?: boolean }

const STOP = new Set('this that these those thing things way ways example examples figure table chapter section part number lot kind type types form use case time times year years day people person place area fact result something anything everything other others same many most such first second third one two three bit group set end amount process question answer reason term terms word words name following above course idea problem use uses example link learning step steps stage stages study topic text book unit lesson page author authors'.split(' '));
const DET = /^(?:the|a|an|this|that|these|those|its|their|his|her|our|your|my|some|any|each|every|all|both|no|many|most|several|few|other|such|certain|various|different|same|own|main|entire|whole|new|important|common|specific|particular|large|small|major|good|great|key|several|first|second|third|next|last|final|two|three|four|five|six)$/i;
export const norm = (w: string) => { const l = w.toLowerCase(); return /(?:ss|us|is|as|os|ics)$/.test(l) || l.length < 4 ? l : l.replace(/ies$/, 'y').replace(/(x|ch|sh|ss|z)es$/, '$1').replace(/s$/, ''); };

const DEFN_BEFORE = /(?:called|termed|known as|named|referred to as|is a|is the|are the|a type of|define[sd]? as|define|term|or|,)\s*(?:the|a|an)?\s*[“"(]?$/i, STRONG_BEFORE = /(?:called|termed|known as|named|referred to as|the term)\s*(?:the|a|an)?\s*[“"(]?$/i;
const DEFN_AFTER = /^[”")]?\s*(?:\([^)]{1,40}\)\s*)?(?:is|are|was|were|refers? to|means?|occurs? when|describes?|consists? of|involves?)\s+(?:a|an|the|any|when|one|those|not|that|what)?\b/i;
export const N_FEATS = 17;

export function findTerms(sents: Sent[], heading: string, docCount: Map<string, number>, lex: Lexicon, w: number[] = WEIGHTS): Term[] {
  const T = new Map<string, Term>();
  sents.forEach((s, si) => {
    const k = s.toks, n = k.length;
    for (let i = 0; i < n; i++) {
      if (!/^(?:NOUN|PROPN|ADJ|VERB)$/.test(k[i].t) || DET.test(k[i].w)) continue;
      if (k[i].t === 'VERB' && !/(?:ed|en)$/.test(k[i].w)) continue;
      for (let j = i; j < Math.min(n, i + 4); j++) {
        const t = k[j].t;
        if (j > i && k[j].a - k[j - 1].b > 1) break;
        const ok = t === 'NOUN' || t === 'PROPN' || t === 'ADJ' || (t === 'VERB' && /(?:ed|ing)$/.test(k[j].w)) || (t === 'ADP' && k[j].w === 'of' && j > i && j < i + 3);
        if (!ok || (j > i && DET.test(k[j].w))) break;
        if ((t !== 'NOUN' && t !== 'PROPN') || k[j].w.length < 2) continue;
        const text = s.text.slice(k[i].a, k[j].b); if (text.length < 3 || text.length > 38 || /[^\p{L}\p{N}\s\-–’'₀-₉]/u.test(text)) continue;
        const key = k.slice(i, j + 1).map(q => norm(q.w)).join(' '); if (STOP.has(key) || STOP.has(norm(k[j].w)) && j === i) continue;
        let e = T.get(key); if (!e) T.set(key, (e = { key, label: text, score: 0, at: [], f: [] }));
        e.at.push({ s: si, a: k[i].a, b: k[j].b });
        if (!/^\p{Lu}/u.test(text) && /^\p{Lu}/u.test(e.label)) e.label = text;
      }
    }
  });
  const head = ' ' + heading.toLowerCase().split(/\W+/).map(norm).join(' ') + ' ', total = sents.length;
  const list = [...T.values()];
  // A phrase that appears only inside a longer one is not a term by itself.
  for (const e of list) {
    const ws = e.key.split(' ').filter(q => q !== 'of'), z = ws.map(q => lex.zipf(q)), first = e.at[0];
    let before = 0, strong = 0, after = 0, caps = 0, inside = 0, starts = 0;
    for (const o of e.at) {
      const s = sents[o.s], L = s.text.slice(0, o.a), R = s.text.slice(o.b);
      if (DEFN_BEFORE.test(L)) before = 1; if (STRONG_BEFORE.test(L)) strong = 1;
      if (DEFN_AFTER.test(R)) { after = 1; if (/^(?:the|a|an)?\s*$/i.test(L)) starts = 1; }
      if (o.a > 0 && /^\p{Lu}/u.test(s.text.slice(o.a))) caps++;
      const i = s.toks.findIndex(q => q.a === o.a), j = s.toks.findIndex(q => q.b === o.b);
      const pre = s.toks[i - 1], post = s.toks[j + 1];
      if ((pre && /^(?:NOUN|ADJ|PROPN)$/.test(pre.t) && !DET.test(pre.w)) || (post && /^(?:NOUN|PROPN)$/.test(post.t))) inside++;
    }
    e.f = [1, Math.log(1 + e.at.length), Math.log(1 + (docCount.get(e.key) ?? 0)), Math.min(...z) / 4, z.reduce((a, b) => a + b, 0) / z.length / 4, head.includes(' ' + e.key + ' ') ? 1 : 0, before, strong, after, starts, ws.length === 2 ? 1 : 0, ws.length > 2 ? 1 : 0, caps / e.at.length, inside / e.at.length, 1 - first.s / Math.max(1, total), /(?:tion|sis|ism|ase|ity|ment|ance|ence|gen|ology|oid|cyte|some|logy|ics|graphy)$/.test(e.key) ? 1 : 0, /^\p{Lu}{2,}/u.test(e.label) ? 1 : 0];
    let q = 0; for (let i = 0; i < N_FEATS; i++) q += w[i] * e.f[i];
    e.score = 1 / (1 + Math.exp(-q));
  }
  // Bold words are the author's own choice, so they win.
  sents.forEach((s, si) => { for (const [a, b] of s.marks ?? []) {
    const label = s.text.slice(a, b), key = label.split(/\s+/).map(norm).join(' '); let e = list.find(q => q.key === key);
    if (!e) list.push((e = { key, label, score: 0, at: [], f: [] }));
    e.at = e.at.filter(o => o.s !== si); e.at.unshift({ s: si, a, b }); e.score = 0.99; e.bold = true;
  } });
  return list.sort((a, b) => b.score - a.score);
}
export const WEIGHTS: number[] = [-1.597,1.203,0.151,-0.314,-3.632,1.144,0.312,2.369,0.424,2.095,0.603,0.061,0.482,-0.915,-0.001,0.525,-0.302];
