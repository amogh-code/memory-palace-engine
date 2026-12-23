/**
 * Reads a chapter. Each section becomes a room: its shape comes from how the
 * section is organised, and its statues from the facts worth keeping.
 * Nothing is ever rewritten. Every fact shown is a sentence from the text.
 */
import type { RoomKind } from '../arch/rooms';
import type { Lexicon } from './lexicon';
import { sentences, type Tagger } from './tag';
import { findTerms, norm, type Sent, type Term } from './terms';

export interface Block { k: 'h' | 'p' | 'li'; t: string; level?: number; o?: boolean }
export interface Fact { term: string; key: string; text: string; /** Where the term sits in the text, so it can be hidden. */ a: number; b: number; year?: number; hint: Hint }
export interface Hint { main: string; via: 'means' | 'sounds'; word: string; aid?: { obj: string; via: 'sounds' | 'does'; word: string } }
export interface RoomPlan { title: string; kind: RoomKind; facts: Fact[]; why: string[]; gaps?: number[] }
export interface Chapter { title: string; rooms: RoomPlan[]; /** Sections that did not fit. */ left: number; sections: number }

const CUES: Partial<Record<RoomKind, [RegExp, number][]>> = {
  rotunda: [[/\bcycles?\b/gi, 2.2], [/\b(?:begins?|starts?|repeats?|happens?) (?:all over )?(?:again|anew)\b/gi, 3], [/\bback (?:to|into) (?:the|its|where)\b/gi, 1.2], [/\breturns? to\b/gi, 1], [/\b(?:re)?circulat\w+/gi, 0.8], [/\bover and over\b|\bround and round\b/gi, 1.6], [/\bonce (?:again|more)\b/gi, 1.2]],
  stepwell: [[/\b(?:first|firstly|to begin with|to start)\b,?/gi, 1.1], [/\b(?:second|secondly|third|thirdly|fourth)\b,/gi, 1.4], [/\b(?:next|then|after that|afterwards?|subsequently),?\s/gi, 0.8], [/\b(?:finally|lastly|in the end|at last)\b/gi, 1.4], [/\b(?:steps?|stages?|phases?)\b/gi, 0.8], [/\bonce (?:the|this|it|that)\b|\bbefore (?:the|it)\b/gi, 0.4]],
  mirror: [[/\bwhereas\b|\bin contrast\b|\bon the other hand\b|\bby contrast\b|\bconversely\b/gi, 2], [/\bunlike\b|\bversus\b|\bvs\.?\b/gi, 1.8], [/\b(?:differ(?:s|ences?|ent from)?|compared? (?:to|with)|comparison)\b/gi, 1.1], [/,\s(?:while|but)\s/gi, 0.7], [/\bboth\b/gi, 0.3], [/\b(?:more|less|\w{3,}er) than\b/gi, 0.35]],
  garden: [[/\b(?:two|three|four|five|six|seven|several|many|main|major|basic|different) (?:\w+ )?(?:types?|kinds?|forms?|classes|categories|groups|parts|branches|components|families|sorts|layers|varieties|chambers)\b/gi, 2.4], [/\b(?:types?|kinds?|classes|categories|parts|components) of\b/gi, 0.9], [/\b(?:is|are) (?:divided|classified|grouped|split|sorted|made up)\b|\bconsists? of\b|\bis composed of\b/gi, 1.4], [/\b(?:includ(?:es?|ing)|such as)\b/gi, 0.35]],
  cascade: [[/\b(?:causes?|caused)\b/gi, 1.2], [/\b(?:leads?|led|leading) to\b/gi, 1.4], [/\b(?:results? in|resulted in|resulting in|as a result|results? from)\b/gi, 1.4], [/\bbecause\b|\bdue to\b|\bso that\b|\btherefore\b|\bconsequently\b|\bthus\b/gi, 0.7], [/\bso (?:much|many|\w+) \w+(?: \w+){0,8} that\b/gi, 1], [/\b(?:effects?|consequences?|impact|triggers?|triggered)\b/gi, 0.7]],
};
const HEAD: Partial<Record<RoomKind, RegExp>> = {
  rotunda: /\bcycle|circulat|feedback loop/i, stepwell: /\b(?:steps?|stages?|process|procedure|phases?|how (?:to|an?|the)\b.*(?:made|works?|builds?|happens?|forms?))/i, mirror: /\b(?:vs\.?|versus|compar\w+|contrast|differen\w+)\b/i,
  garden: /\b(?:types?|kinds?|classes|classification|parts|components|structure|branches|categories|anatomy)\b/i, cascade: /\b(?:causes?|effects?|consequences?|impacts?|why|changed|results?)\b/i, gallery: /\b(?:history|timeline|chronology|dates)\b/i, kiosk: /\b(?:what (?:is|are)|definition|meaning|defining)\b/i,
};
const YEAR = /\b(?:(?:in|by|on|from|until|since|around|about|after|before|during|between|and|to|of|early|late|circa|c\.)\s+(?:(?:January|February|March|April|May|June|July|August|September|October|November|December)(?:\s+\d{1,2},?)?\s+)?)?(?:(AD|CE)\s*)?(\d{1,4})(?:s\b)?(?:\s*(BCE?|CE|AD))?/gi;

/** The year a sentence is about, or null. Bare numbers count only when they look like modern years. */
export function yearOf(s: string): number | null {
  for (const m of s.matchAll(YEAR)) {
    const n = +m[2], era = (m[3] ?? m[1] ?? '').toUpperCase(), lead = /^(?:in|by|on|from|until|since|around|about|after|before|during|between|early|late|circa|c\.)\s/i.test(m[0]);
    if (/^BC/.test(era)) return -n;
    if (era) return n;
    if (n >= 1000 && n <= 2100 && !/^\s*(?:km|kilomet|m\b|met(?:er|re)|kg|people|years|°|degrees|percent|%|million|miles|tons|tonnes|feet|soldiers|men|species|,\d)/i.test(s.slice(m.index + m[0].length)) && (lead || !/[\d,.]$/.test(s.slice(0, m.index)))) return n;
  }
  return null;
}

interface Sec { title: string; sents: Sent[]; blocks: Block[] }

export class Reader {
  constructor(readonly tg: Tagger, readonly lex: Lexicon) {}

  private sections(blocks: Block[]): { title: string; secs: Sec[] } {
    let title = ''; const secs: Sec[] = []; let cur: Block[] = [], head = '';
    const heads = blocks.filter(b => b.k === 'h');
    const top = heads.length ? Math.min(...heads.map(h => h.level ?? 1)) : 1;
    const flush = () => { if (cur.length) secs.push({ title: head, blocks: cur, sents: [] }); cur = []; };
    for (const b of blocks) {
      if (b.k === 'h') { if (!title && (b.level ?? 1) === top && (heads.filter(h => (h.level ?? 1) === top).length === 1 || b === blocks[0] && heads.length > 2)) { title = b.t; continue; } flush(); head = b.t; } else cur.push(b);
    }
    flush();
    for (const s of secs) s.blocks.forEach((b, i) => { for (const raw of sentences(b.t)) { const { text, marks } = unmark(raw); s.sents.push({ text, marks, toks: this.tg.tag(text), para: i, li: b.k === 'li', ordered: b.o }); } });
    const out: Sec[] = [];
    for (const s of secs) {
      if (/^(?:summary|key terms|review|references|exercises|further reading|glossary|questions|bibliography|notes|see also|external links|check your understanding|learning objectives)/i.test(s.title)) continue;
      const len = s.sents.length; if (!len) continue;
      if (len <= 13) out.push(s); else out.push(...this.split(s));
    }
    // Very short sections join the one before them.
    const j: Sec[] = [];
    for (const s of out) { const chars = s.sents.reduce((a, b) => a + b.text.length, 0), p = j[j.length - 1]; if (p && chars < 110 && !s.title) { p.sents.push(...s.sents); p.blocks.push(...s.blocks); } else j.push(s); }
    return { title, secs: j };
  }

  /** Cuts a long stretch where the vocabulary changes most, preferring paragraph breaks. */
  private split(s: Sec): Sec[] {
    const n = s.sents.length, parts = Math.max(2, Math.round(n / 8)), bag = s.sents.map(q => new Set(q.toks.filter(t => /NOUN|PROPN|VERB/.test(t.t)).map(t => norm(t.w))));
    const gap = (i: number) => { const a = new Map<string, number>(), b = new Map<string, number>(); for (let k = Math.max(0, i - 4); k < i; k++) for (const w of bag[k]) a.set(w, (a.get(w) ?? 0) + 1); for (let k = i; k < Math.min(n, i + 4); k++) for (const w of bag[k]) b.set(w, (b.get(w) ?? 0) + 1); let d = 0, x = 0, y = 0; for (const [w, c] of a) { x += c * c; d += c * (b.get(w) ?? 0); } for (const c of b.values()) y += c * c; return 1 - d / Math.sqrt(x * y || 1) + (s.sents[i].para !== s.sents[i - 1].para ? 0.35 : 0) - (s.sents[i].li ? 0.5 : 0); };
    const cuts = Array.from({ length: n - 1 }, (_, i) => ({ i: i + 1, g: gap(i + 1) })).sort((a, b) => b.g - a.g), pick: number[] = [];
    for (const c of cuts) { if (pick.length >= parts - 1) break; if (c.i < 3 || n - c.i < 3 || pick.some(p => Math.abs(p - c.i) < 4)) continue; pick.push(c.i); }
    pick.sort((a, b) => a - b); const e = [0, ...pick, n];
    return e.slice(1).map((b, k) => ({ title: k ? '' : s.title, blocks: s.blocks, sents: s.sents.slice(e[k], b) }));
  }

  /** Decides how a section is organised, and remembers the words that gave it away. */
  shape(title: string, sents: Sent[], terms: Term[]): { kind: RoomKind; why: string[]; score: Partial<Record<RoomKind, number>> } {
    const text = sents.map(s => s.text).join(' '), n = sents.length, score: Partial<Record<RoomKind, number>> = {}, why: Partial<Record<RoomKind, string[]>> = {};
    for (const k of Object.keys(CUES) as RoomKind[]) {
      let v = 0; const seen: string[] = [];
      for (const [re, w] of CUES[k]!) { const m = [...text.matchAll(re)]; v += w * Math.min(3, m.length); for (const q of m) { const c = q[0].trim().replace(/^[,\s]+|[,\s]+$/g, '').toLowerCase(); if (!seen.includes(c)) seen.push(c); } }
      score[k] = v / Math.sqrt(Math.max(4, n)); why[k] = seen;
    }
    // Weak words alone are not a sequence.
    if (!/\b(?:first|finally|lastly|second|step|stage|phase)/i.test(text)) score.stepwell! *= 0.5;
    const li = sents.filter(s => s.li).length;
    if (li >= 3) { if (sents.some(s => s.ordered)) { score.stepwell = (score.stepwell ?? 0) + 2.2; why.stepwell!.unshift('numbered list'); } else { score.garden = (score.garden ?? 0) + 1.2; why.garden!.unshift('list'); } }
    const years = sents.map(s => yearOf(s.text)), dated = new Set(years.filter(y => y !== null)).size;
    score.gallery = dated >= 3 ? (dated / Math.max(4, n)) * 3.4 : 0; why.gallery = [...new Set(years.filter((y): y is number => y !== null))].slice(0, 4).map(y => (y < 0 ? -y + ' BCE' : String(y)));
    for (const k of Object.keys(HEAD) as RoomKind[]) { const m = HEAD[k]!.exec(title); if (m) { score[k] = (score[k] ?? 0) + (k === 'kiosk' ? 1 : 1.3); (why[k] ??= []).unshift(m[0].toLowerCase()); } }
    const strong = terms.filter(t => t.score > 0.5).length;
    if (n <= 3) { score.kiosk = (score.kiosk ?? 0) + 0.6; } if (n <= 5 && strong <= 2) { score.kiosk = (score.kiosk ?? 0) + 0.7; if (terms[0]) (why.kiosk ??= []).push(terms[0].label.toLowerCase()); }
    let kind: RoomKind = 'hall', best = 0.8;
    for (const k of Object.keys(score) as RoomKind[]) if (score[k]! > best) { best = score[k]!; kind = k; }
    return { kind, why: (why[kind] ?? []).slice(0, 4), score };
  }

  read(blocks: Block[], opts: { title?: string; from?: number; rooms?: number } = {}): Chapter {
    const { title, secs } = this.sections(blocks), docCount = new Map<string, number>(), cap = opts.rooms ?? 8, from = opts.from ?? 0;
    for (const s of secs) for (const t of findTerms(s.sents, s.title, new Map(), this.lex)) docCount.set(t.key, (docCount.get(t.key) ?? 0) + t.at.length);
    const rooms: RoomPlan[] = [], used = new Set<string>(), objs = new Map<string, number>(); let seen = 0;
    for (const s of secs) {
      const terms = findTerms(s.sents, s.title, docCount, this.lex), sh = this.shape(s.title, s.sents, terms);
      const facts = this.facts(s, sh.kind, terms, used);
      if (facts.length < 1) continue;
      seen++; if (seen <= from || rooms.length >= cap) continue;
      let kind = sh.kind, why = sh.why;
      if (facts.length === 1) { if (kind !== 'kiosk') { kind = 'kiosk'; why = [facts[0].term.toLowerCase()]; } }
      else if ((kind === 'mirror' || kind === 'garden' || kind === 'rotunda') && facts.length < 3 && kind !== 'mirror') kind = 'hall';
      const here = new Set<string>();
      for (const f of facts) { used.add(f.key); f.hint = this.hint(f, docCount, objs, here); here.add(f.hint.main); }
      const r: RoomPlan = { title: s.title || cap1(facts[0].term), kind, facts, why };
      if (kind === 'gallery') { const y = facts.map(f => f.year!), raw = y.slice(1).map((v, i) => Math.log2(2 + Math.max(0, v - y[i]))), m = raw.reduce((a, b) => a + b, 0) / raw.length; r.gaps = raw.map(v => Math.min(1.7, Math.max(0.85, v / m))); }
      rooms.push(r);
    }
    return { title: opts.title || title || (rooms[0]?.title ?? 'Untitled'), rooms, left: Math.max(0, seen - from - rooms.length), sections: seen };
  }

  private facts(s: Sec, kind: RoomKind, terms: Term[], used: Set<string>): Fact[] {
    const good = (i: number) => { const t = s.sents[i].text; return t.length >= 24 && t.length <= 330 && !/\?$/.test(t) && !/\[m\]/.test(t); };
    const fit = (t: Term, i: number) => {
      const o = t.at.find(q => q.s === i); if (!o) return -9; const x = s.sents[i].text, L = x.length, pre = x.slice(0, o.a), post = x.slice(o.b);
      return (/(?:called|known as|termed|named)\s*(?:the|an?)?\s*[“"(]?$/i.test(pre) ? 1.6 : 0) + (/^(?:The |An? )?$/i.test(pre) ? 0.7 : 0) + (/^[”"]?(?: \([^)]+\))?,? (?:is|are|was|were|refers|means|occurs|describes)\b/.test(post) ? 0.8 : 0) - Math.max(0, L - 130) / 160 - (/^(?:This|These|It|They|He|She|Such|However|But|That)\b/.test(x) ? 0.7 : 0) - i * 0.02;
    };
    const out: { f: Fact; i: number }[] = [], keys: string[] = [], busy = new Map<number, number>();
    const clash = (k: string) => used.has(k) || keys.some(q => q === k || (' ' + q + ' ').includes(' ' + k + ' ') || (' ' + k + ' ').includes(' ' + q + ' ') && k.split(' ').length > q.split(' ').length + 1);
    const put = (t: Term, i: number) => { const o = t.at.find(q => q.s === i)!, x = s.sents[i].text; keys.push(t.key); busy.set(i, (busy.get(i) ?? 0) + 1); out.push({ i, f: { term: cap1(x.slice(o.a, o.b)), key: t.key, text: x, a: o.a, b: o.b, year: yearOf(x) ?? undefined, hint: { main: 'box', via: 'means', word: '' } } }); };
    const n = s.sents.length, bold = s.sents.filter(q => q.marks).length, want = bold > 1 && kind !== 'gallery' ? Math.min(5, bold) : kind === 'kiosk' ? Math.min(3, Math.max(1, Math.round(n / 2))) : Math.max(2, Math.min(kind === 'gallery' ? 6 : 5, Math.round(n * 0.72) + (n < 5 ? 1 : 0)));
    const bestFor = (i: number) => { let b: Term | null = null, v = -9; for (const t of terms) { if (clash(t.key) || !t.at.some(q => q.s === i) || t.key.length > 28) continue; const q = Math.log(t.score / (1 - t.score + 1e-6)) * 0.45 + fit(t, i) + (t.bold ? 6 : 0); if (q > v) { v = q; b = t; } } return b; };
    if (kind === 'gallery' || kind === 'stepwell' || kind === 'rotunda' || kind === 'cascade') {
      // Order is the point, so every step gets its own statue, in the text's order.
      let ids = s.sents.map((_, i) => i).filter(i => good(i) && (bold < 3 || !!s.sents[i].marks));
      if (kind === 'gallery') { const seen = new Set<number>(); ids = ids.filter(i => { const y = yearOf(s.sents[i].text); if (y === null || (seen.has(y) && !s.sents[i].marks)) return false; seen.add(y); return true; }); }
      const cue = (i: number) => { const x = s.sents[i].text; return (CUES[kind] ?? []).reduce((a, [re, w]) => a + ((x.match(re) ?? []).length ? w : 0), 0) + (s.sents[i].li ? 2 : 0) + (terms.find(t => t.at.some(q => q.s === i))?.score ?? 0); };
      const lim = kind === 'cascade' ? 5 : 6;
      if (ids.length > lim) ids = ids.map(i => ({ i, c: cue(i) })).sort((a, b) => b.c - a.c).slice(0, lim).map(q => q.i).sort((a, b) => a - b);
      for (const i of ids) { const t = bestFor(i); if (t) put(t, i); }
    } else {
      for (const t of terms) {
        if (out.length >= want) break; if (bold > 1 && !t.bold) continue; if (clash(t.key) || t.key.length > 28 || (t.score < (n < 7 ? 0.03 : 0.12) && out.length >= 2)) continue;
        const c = t.at.map(q => q.s).filter((i, k, a) => a.indexOf(i) === k && good(i) && !busy.has(i)).map(i => ({ i, v: fit(t, i) })).sort((a, b) => b.v - a.v)[0];
        if (c) put(t, c.i);
      }
    }
    if (kind === 'gallery') out.sort((a, b) => a.f.year! - b.f.year!); else out.sort((a, b) => a.i - b.i);
    return out.map(o => o.f);
  }

  /** Picks something to see. The big statue is what the term means; the small one on it is what it does or sounds like. */
  hint(f: Fact, doc: Map<string, number>, objs: Map<string, number>, here: Set<string> = new Set()): Hint {
    const ws = f.term.split(/[\s-]+/).filter(w => !/^(?:of|the|and)$/i.test(w)), taken = (o: string) => (objs.get(o) ?? 0) * 0.13 + (here.has(o) ? 0.6 : 0);
    const c: { o: string; v: number; w: string }[] = [];
    ws.forEach((w, i) => { const e = this.lex.get(w); if (!e || (PLAIN.test(w) && ws.length > 1)) return; const common = Math.min(4, doc.get(norm(w)) ?? 0) * 0.045; c.push({ o: e.obj, v: e.sure - common - taken(e.obj) + (i === ws.length - 1 ? 0.04 : 0.06), w }); });
    // Look round the sentence too, in case the term itself says little.
    const toks = this.tg.tag(f.text), near: { o: string; v: number; w: string; after: boolean; sure: number }[] = [];
    for (const t of toks) { if (!/NOUN|PROPN|VERB/.test(t.t) || (t.a >= f.a && t.b <= f.b)) continue; const e = this.lex.get(t.w); if (e && e.zipf < 5.6 && !PLAIN.test(t.w)) near.push({ o: e.obj, after: t.a > f.b && t.t !== 'VERB', sure: e.sure, v: e.sure - taken(e.obj) - Math.max(0, e.zipf - 4) * 0.12 + (t.a > f.b ? 0.05 : 0) - (t.t === 'VERB' ? 0.12 : 0), w: t.w }); }
    c.sort((a, b) => b.v - a.v); near.sort((a, b) => b.v - a.v);
    let main = c[0]; if (!main || (main.v < 0.62 && near[0] && near[0].v > main.v + 0.22)) main = near[0] ?? main ?? { o: 'scroll', v: 0, w: f.term };
    const h: Hint = { main: main.o, via: 'means', word: main.w }; objs.set(main.o, (objs.get(main.o) ?? 0) + 1);
    const rare = ws.map(w => ({ w, e: this.lex.get(w) })).filter(q => q.e && q.e.close > 0.66 && (q.e.zipf < 2.7 || (q.e.zipf < 3.3 && main!.v < 0.8)) && q.e.snd !== main!.o && !here.has(q.e.snd)).sort((a, b) => b.e!.close - a.e!.close)[0];
    const does = near.find(q => q.o !== main!.o && q.v > 0.72 && q.after && q.sure > 0.94 && !here.has(q.o));
    if (rare) h.aid = { obj: rare.e!.snd, via: 'sounds', word: rare.w }; else if (does) h.aid = { obj: does.o, via: 'does', word: does.w };
    if (h.aid) objs.set(h.aid.obj, (objs.get(h.aid.obj) ?? 0) + 0.6);
    return h;
  }
}
/** Words that point or count, and say nothing you could sculpt. */
const PLAIN = /^(?:left|right|first|second|third|fourth|north|south|east|west|high|low|one|two|three|way|years?|fell|main|new|old|north(?:ern)?|charge|great|public|free|top|power)$/i;
/** Bold runs travel inside the text between two private characters. */
export const BOLD: [string, string] = ['\uE000', '\uE001'];
function unmark(raw: string): { text: string; marks?: [number, number][] } {
  if (!raw.includes(BOLD[0])) return { text: raw.replace(/\uE001/g, '') };
  let text = '', at = -1; const marks: [number, number][] = [];
  for (const c of raw) { if (c === BOLD[0]) at = text.length; else if (c === BOLD[1]) { const w = text.slice(at), q = w.replace(/[\s.,;:]+$/, ''); if (at >= 0 && q.length > 2 && q.length < 32) marks.push([at, at + q.length]); at = -1; } else text += c; }
  return { text, marks: marks.length ? marks : undefined };
}
const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Plain text or Markdown to blocks. */
export function fromText(t: string): Block[] {
  const out: Block[] = []; let para: string[] = [];
  const flush = () => { if (para.length) out.push({ k: 'p', t: para.join(' ').replace(/\s+/g, ' ').trim() }); para = []; };
  const strip = (s: string) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*\*|__)(.+?)\1/g, `${BOLD[0]}$2${BOLD[1]}`).replace(/(\*|`)(.+?)\1/g, '$2').replace(/\[\d+\]/g, '').trim();
  const plain = (s: string) => strip(s).replace(/[\uE000\uE001]/g, '');
  const L = t.replace(/\r/g, '').split('\n');
  L.forEach((raw, i) => {
    const l = raw.trim(); let m: RegExpExecArray | null;
    if (!l) { flush(); return; }
    if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { flush(); out.push({ k: 'h', level: m[1].length, t: plain(m[2]) }); return; }
    if ((m = /^(?:[-*•·]|(\d{1,2})[.)])\s+(.*)/.exec(l))) { flush(); out.push({ k: 'li', o: !!m[1], t: strip(m[2]) }); return; }
    const alone = !L[i - 1]?.trim() && (!L[i + 1]?.trim() || para.length === 0 && L[i + 1].trim().length > 60);
    if (alone && l.length < 70 && !/[.!?:;,]$/.test(l) && /^[\p{Lu}\d]/u.test(l) && L.slice(i + 1).some(q => q.trim())) { flush(); out.push({ k: 'h', level: out.length ? 2 : 1, t: plain(l) }); return; }
    para.push(strip(l));
  });
  flush(); return out.filter(b => b.t);
}
