/** Opens the files a chapter might arrive in. Everything is read on this device. */
import { BOLD, fromText, type Block } from '../reader/read';

const SKIP = /^(?:script|style|nav|footer|header|aside|figure|figcaption|table|sup|button|noscript|template|math|svg)$/i;
function fromHtml(html: string, type: DOMParserSupportedType = 'text/html'): Block[] {
  const doc = new DOMParser().parseFromString(html, type), out: Block[] = [];
  const text = (n: Node): string => { if (n.nodeType === 3) return n.nodeValue ?? ''; if (n.nodeType !== 1) return ''; const e = n as Element, t = e.localName; if (SKIP.test(t)) return ''; if (t === 'br') return ' '; const s = [...e.childNodes].map(text).join(''); return (/^(?:b|strong|dfn)$/i.test(t) || e.getAttribute('data-type') === 'term') && s.trim() ? BOLD[0] + s.trim() + BOLD[1] + (/\s$/.test(s) ? ' ' : '') : s; };
  const clean = (s: string) => s.replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim();
  const walk = (e: Element) => { for (const c of e.children) { const t = c.localName; if (SKIP.test(t)) continue; const h = /^h([1-6])$/i.exec(t); if (h) { const s = clean(text(c)).replace(/[\uE000\uE001]/g, ''); if (s) out.push({ k: 'h', level: +h[1], t: s }); } else if (/^(?:p|dd|blockquote)$/i.test(t)) { const s = clean(text(c)); if (s) out.push({ k: 'p', t: s }); } else if (/^li$/i.test(t) && !c.querySelector('p,li')) { const s = clean(text(c)); if (s) out.push({ k: 'li', o: /^ol$/i.test(c.parentElement?.localName ?? ''), t: s }); } else if (c.children.length) walk(c); else { const s = clean(text(c)); if (s.length > 60) out.push({ k: 'p', t: s }); } } };
  const root = doc.querySelector('main,article,[role=main]') ?? doc.body ?? doc.documentElement; walk(root); return out;
}

/** Just enough of the ZIP format for EPUB and Word files. */
async function unzip(b: ArrayBuffer): Promise<(name: string) => Promise<string>> {
  const v = new DataView(b), n = b.byteLength, dir = new Map<string, [number, number, number]>(), td = new TextDecoder(); let e = n - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That file looks damaged.');
  for (let i = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true); i--; ) { const nl = v.getUint16(p + 28, true); dir.set(td.decode(new Uint8Array(b, p + 46, nl)), [v.getUint16(p + 10, true), v.getUint32(p + 20, true), v.getUint32(p + 42, true)]); p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
  return async name => { const q = dir.get(name) ?? dir.get(decodeURIComponent(name)); if (!q) return ''; const o = q[2] + 30 + v.getUint16(q[2] + 26, true) + v.getUint16(q[2] + 28, true), d = b.slice(o, o + q[1]); return q[0] === 0 ? td.decode(d) : new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); };
}
async function fromDocx(b: ArrayBuffer): Promise<Block[]> {
  const x = new DOMParser().parseFromString(await (await unzip(b))('word/document.xml'), 'text/xml'), out: Block[] = [], val = (e: Element | undefined) => e?.getAttribute('w:val') ?? '';
  for (const p of x.getElementsByTagName('w:p')) {
    let s = ''; for (const r of p.getElementsByTagName('w:r')) { const t = [...r.getElementsByTagName('w:t')].map(q => q.textContent).join(''), bo = r.getElementsByTagName('w:b')[0]; s += bo && !/^(?:0|false)$/.test(val(bo)) && t.trim() ? BOLD[0] + t.trim() + BOLD[1] + (/\s$/.test(t) ? ' ' : '') : t; }
    s = s.replace(/\uE001\s*\uE000/g, ' ').replace(/\s+/g, ' ').trim(); if (!s) continue; const st = val(p.getElementsByTagName('w:pStyle')[0]), h = /^(?:heading|berschrift|titre)\s?(\d)/i.exec(st), plain = s.replace(/[\uE000\uE001]/g, '');
    if (h || /^title$/i.test(st)) out.push({ k: 'h', level: h ? +h[1] + 1 : 1, t: plain }); else if (s[0] === BOLD[0] && s.indexOf(BOLD[1]) === s.length - 1 && plain.length < 80 && !/[.!?]$/.test(plain)) out.push({ k: 'h', level: 3, t: plain }); else out.push(p.getElementsByTagName('w:numPr').length ? { k: 'li', t: s } : { k: 'p', t: s });
  }
  return out;
}
async function fromEpub(b: ArrayBuffer): Promise<Block[]> {
  const get = await unzip(b), P = (s: string) => new DOMParser().parseFromString(s, 'text/xml'), at = P(await get('META-INF/container.xml')).getElementsByTagName('rootfile')[0]?.getAttribute('full-path'); if (!at) throw new Error('That book could not be opened.');
  const opf = P(await get(at)), base = at.includes('/') ? at.slice(0, at.lastIndexOf('/') + 1) : '', items = new Map([...opf.getElementsByTagName('item')].map(i => [i.getAttribute('id'), i.getAttribute('href')])), out: Block[] = [];
  for (const r of opf.getElementsByTagName('itemref')) { const h = items.get(r.getAttribute('idref')); if (h) out.push(...fromHtml(await get(base + h))); }
  return out;
}
async function fromPdf(b: ArrayBuffer): Promise<Block[]> {
  const pdf = await import('pdfjs-dist'); pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdf.getDocument({ data: b }).promise, lines: { t: string; s: number; y: number; x: number; page: number; gap: number }[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 80); i++) {
    const c = await (await doc.getPage(i)).getTextContent(); let cur = '', y = NaN, x = 0, s = 0, end = 0, last = NaN;
    const flush = () => { if (cur.trim()) lines.push({ t: cur.replace(/\s+/g, ' ').trim(), s, y, x, page: i, gap: Number.isNaN(last) ? 99 : last - y }); if (cur.trim()) last = y; cur = ''; };
    for (const q of c.items) { if (!('str' in q) || !q.str) continue; const [, , , h, qx, qy] = q.transform as number[]; if (Math.abs(qy - y) > Math.abs(h) * 0.5 || qx < end - 40) { flush(); y = qy; x = qx; s = Math.abs(h); } else if (qx > end + s * 0.18) cur += ' '; cur += q.str; end = qx + q.width; }
    flush();
  }
  // The commonest size is the body text. Larger short lines are headings.
  const tally = new Map<number, number>(); for (const l of lines) { const k = Math.round(l.s * 2) / 2; tally.set(k, (tally.get(k) ?? 0) + l.t.length); }
  const body = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10, reps = new Map<string, number>(); for (const l of lines) { const k = l.t.replace(/\d+/g, '#'); reps.set(k, (reps.get(k) ?? 0) + 1); }
  const sizes = [...new Set(lines.filter(l => l.s > body * 1.12 && l.t.length < 110).map(l => Math.round(l.s)))].sort((a, b) => b - a), out: Block[] = []; let para = '';
  const flush = () => { if (para.trim().length > 20) out.push({ k: 'p', t: para.trim() }); para = ''; };
  let prev: (typeof lines)[0] | undefined;
  for (const l of lines) {
    if (doc.numPages > 2 && (reps.get(l.t.replace(/\d+/g, '#')) ?? 0) > Math.max(2, doc.numPages * 0.3)) continue; if (/^\d+$/.test(l.t) || l.s < body * 0.82) continue;
    if (l.s > body * 1.12 && l.t.length < 110) { flush(); const p = out[out.length - 1], lv = sizes.indexOf(Math.round(l.s)) + 1; if (p?.k === 'h' && p.level === lv && prev?.s === l.s && l.gap < l.s * 1.6) p.t += ' ' + l.t; else out.push({ k: 'h', level: lv, t: l.t }); prev = l; continue; }
    const li = /^(?:[•●▪‣–]|(\d{1,2})[.)])\s+/.exec(l.t); if (li) { flush(); }
    else if (para && prev && l.page === prev.page && l.gap > l.s * 1.75 && /[.!?:]["”)]?$/.test(para)) flush();
    para = /[a-z]-$/.test(para) && /^[a-z]/.test(l.t) ? para.slice(0, -1) + l.t : para + (para ? ' ' : '') + l.t; prev = l;
  }
  flush(); if (out.reduce((a, b) => a + b.t.length, 0) < 200) throw new Error('This PDF holds pictures of pages, not text.'); return out;
}

export async function openFile(f: File): Promise<Block[]> {
  const n = f.name.toLowerCase(), b = await f.arrayBuffer(), sig = new Uint8Array(b, 0, Math.min(4, b.byteLength));
  if (sig[0] === 0x25 && sig[1] === 0x50) return fromPdf(b);
  if (sig[0] === 0x50 && sig[1] === 0x4b) return n.endsWith('.docx') ? fromDocx(b) : fromEpub(b);
  const t = new TextDecoder().decode(b); return openText(t);
}
export const openText = (t: string): Block[] => (/^\s*<(?:!doctype|html|\?xml|body|article|h\d|p)\b/i.test(t) ? fromHtml(t) : fromText(t));
