/** Splits text into sentences and words, and tags each word's part of speech with a small averaged perceptron. */
export interface Tok { w: string; t: string; /** Offsets into the sentence. */ a: number; b: number }

const ABBR = /(?:^|[\s(])(?:Mr|Mrs|Mt|Ms|Dr|Prof|St|Jr|Sr|vs|etc|e\.g|i\.e|cf|al|Fig|Figs|No|Vol|pp|ca|c|approx|U\.S|U\.K|B\.C|A\.D|Inc|Ltd|Co|Gen|Col|Gov|Rev|[A-Z])\.$/;
export function sentences(p: string): string[] {
  const out: string[] = []; let from = 0;
  const re = /[.!?]["'”’)\]\uE001]*(?=\s+\uE000?["'“‘(\[]?\uE000?[A-Z0-9“])|\n+/g;
  for (let m; (m = re.exec(p)); ) {
    const end = m.index + m[0].length, s = p.slice(from, end).trim();
    if (m[0][0] === '.' && ABBR.test(p.slice(Math.max(0, m.index - 8), m.index + 1)) && !/\b[A-Z][a-z]{3,}\.$/.test(s)) continue;
    if (s) out.push(s); from = end;
  }
  const s = p.slice(from).trim(); if (s) out.push(s);
  return out;
}

const TOK = /\d[\d,]*(?:\.\d+)?%?|[A-Za-zÀ-ɏ]+(?:[-–][A-Za-zÀ-ɏ0-9]+)*(?=n['’]t\b)|n['’]t\b|['’](?:s|re|ve|ll|d|m)\b|[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ0-9₀-₉]*(?:[-–][A-Za-zÀ-ɏ0-9]+)*|[^\s\w]/g;
export function words(s: string): { w: string; a: number; b: number }[] {
  const o: { w: string; a: number; b: number }[] = [];
  for (const m of s.matchAll(TOK)) o.push({ w: m[0], a: m.index, b: m.index + m[0].length });
  return o;
}

const shape = (w: string) => (/^\d+$/.test(w) ? '0' : /^[\d.,:%-]+$/.test(w) ? '0.' : w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase() ? 'XX' : /^[A-ZÀ-Þ]/.test(w) ? 'Xx' : w.includes('-') ? 'x-' : 'x');

export class Tagger {
  private tags: string[]; private direct = new Map<string, number>(); private w = new Map<string, Int8Array>();
  constructor(txt: string) {
    const nl = txt.indexOf('\n'), n2 = txt.indexOf('\n', nl + 1);
    this.tags = txt.slice(0, nl).split(' ');
    for (const e of txt.slice(nl + 1, n2).split(' ')) { const k = e.lastIndexOf('/'); this.direct.set(e.slice(0, k), e.charCodeAt(k + 1) - 65); }
    for (const l of txt.slice(n2 + 1).split('\n')) { const k = l.indexOf('\t'), v = l.slice(k + 1), a = new Int8Array(v.length); for (let i = 0; i < v.length; i += 2) { a[i] = v.charCodeAt(i) - 65; a[i + 1] = v.charCodeAt(i + 1) - 80; } this.w.set(l.slice(0, k), a); }
  }
  tag(s: string): Tok[] {
    const ws = words(s), n = ws.length, low = ws.map(x => x.w.toLowerCase().replace('’', "'")), out: Tok[] = [], sc = new Float64Array(this.tags.length);
    let p = '<', pp = '<';
    for (let i = 0; i < n; i++) {
      const w = ws[i].w, l = low[i]; let g = this.direct.get(l);
      if (g === undefined) {
        const P = i ? low[i - 1] : '<', N = i + 1 < n ? low[i + 1] : '>', NN = i + 2 < n ? low[i + 2] : '>', PP = i > 1 ? low[i - 2] : '<';
        sc.fill(0);
        for (const f of ['w' + l, '3' + l.slice(-3), '2' + l.slice(-2), '4' + l.slice(-4), 'f' + l.slice(0, 2), 's' + shape(w) + (i ? '' : '^'), 'p' + p, 'q' + p + pp, 'P' + P, 'N' + N, 'pw' + p + l, 'n3' + N.slice(-3), 'p3' + P.slice(-3), 'M' + NN, 'O' + PP, 'b']) { const a = this.w.get(f); if (a) for (let k = 0; k < a.length; k += 2) sc[a[k]] += a[k + 1]; }
        g = 0; for (let k = 1; k < sc.length; k++) if (sc[k] >= sc[g]) g = k;
      }
      const t = this.tags[g]; out.push({ w, t, a: ws[i].a, b: ws[i].b }); pp = p; p = t;
    }
    // Two slips it makes on textbook prose: "lava cools and" read as a noun pair, and an unknown first word read as an adjective.
    for (let i = 0; i < n; i++) {
      const o = out[i], q = out[i - 1], r = out[i + 1];
      if (o.t === 'NOUN' && q && r && /[a-z]s$/.test(o.w) && !/(?:ss|us|is)$/.test(o.w) && /^(?:NOUN|PROPN)$/.test(q.t) && !/s$/.test(q.w) && /^(?:DET|ADP|ADV|CCONJ|ADJ|PRON|SCONJ)$/.test(r.t) && r.w !== 'of' && this.verbish(o.w.toLowerCase())) o.t = 'VERB';
      if (i === 0 && o.t === 'ADJ' && r && /^(?:is|are|was|were)$/.test(r.w)) o.t = 'NOUN';
    }
    return out;
  }
  private verbish(w: string): boolean {
    const V = this.tags.indexOf('VERB');
    for (const b of [w, w.slice(0, -1), w.slice(0, -2)]) { if (this.direct.get(b) === V) return true; const a = this.w.get('w' + b); if (a) for (let k = 0; k < a.length; k += 2) if (a[k] === V && a[k + 1] > 0) return true; }
    return false;
  }
}

export async function inflate(b: ArrayBuffer): Promise<ArrayBuffer> { return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(); }
