/** 70,000 words, each with the object it brings to mind, the object it sounds like, and how common it is. */
export interface Entry { obj: string; sure: number; snd: string; close: number; zipf: number }
export class Lexicon {
  readonly names: string[]; private at = new Map<string, number>(); private who: Uint8Array; private sc: Uint8Array; private sn: Uint8Array; private sq: Uint8Array; private zf: Uint8Array;
  constructor(buf: ArrayBuffer) {
    const v = new DataView(buf), h = v.getUint32(0, true), u = new Uint8Array(buf), dec = new TextDecoder(), o = JSON.parse(dec.decode(u.subarray(4, 4 + h))) as { names: string[]; n: number; bytes: number };
    this.names = o.names; let p = 4 + h, prev = '';
    for (let i = 0; i < o.n; i++) { const w = prev.slice(0, u[p]) + dec.decode(u.subarray(p + 2, p + 2 + u[p + 1])); p += 2 + u[p + 1]; this.at.set(w, i); prev = w; }
    const f = () => { const a = u.subarray(p, p + o.n); p += o.n; return a; };
    this.who = f(); this.sc = f(); this.sn = f(); this.sq = f(); this.zf = f();
  }
  find(w: string): number | undefined {
    w = w.toLowerCase().replace(/[’']/g, '');
    for (const q of [w, w.replace(/s$/, ''), w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/ing$|ed$/, ''), w.replace(/ing$|ed$/, 'e')]) { const i = this.at.get(q); if (i !== undefined) return i; }
    const h = w.lastIndexOf('-'); return h > 0 ? this.find(w.slice(h + 1)) : undefined;
  }
  get(w: string): Entry | null {
    const i = this.find(w); if (i === undefined) return null;
    return { obj: this.names[this.who[i]], sure: this.sc[i] / 255, snd: this.names[this.sn[i]], close: this.sq[i] / 255, zipf: this.zf[i] / 30 };
  }
  zipf(w: string): number { const i = this.find(w); return i === undefined ? 0.8 : this.zf[i] / 30; }
}
