import type { Block, Chapter } from '../reader/read';
import { Reader } from '../reader/read';
import { inflate, Tagger } from '../reader/tag';
import { Lexicon } from '../reader/lexicon';

export interface Demo { id: string; name: string; c: string; icon: string }
export const DEMOS: Demo[] = [
  { id: 'volcanoes', name: 'Volcanoes', c: '#a83a2a', icon: '<path d="M4 52 22 24h16l18 28zM22 24c3 5 5 3 8 3s5 3 8-3M30 18v-8M22 16l-4-6M38 16l4-6"/>' },
  { id: 'heart', name: 'The heart', c: '#97283f', icon: '<path d="M30 52C14 40 8 32 8 22a11 11 0 0 1 22-4 11 11 0 0 1 22 4c0 10-6 18-22 30zM12 30h10l4-8 6 14 4-6h12"/>' },
  { id: 'revolution', name: 'French Revolution', c: '#27407f', icon: '<path d="M14 54V8M14 10c8-5 14 4 22 0s10-2 12-1v24c-8-3-12 4-20 1s-10 0-14 2M26 9v25M38 9v24"/>' },
];
const url = (p: string) => new URL(p, document.baseURI).href;
let reader: Promise<Reader> | null = null;
export function getReader(): Promise<Reader> {
  return (reader ??= (async () => { const [t, l] = await Promise.all(['data/tagger.bin', 'data/lexicon.bin'].map(async f => { const r = await fetch(url(f)); if (!r.ok) throw new Error('The reader did not load.'); return inflate(await r.arrayBuffer()); })); return new Reader(new Tagger(new TextDecoder().decode(t)), new Lexicon(l)); })().catch(e => { reader = null; throw e; }));
}
export async function demo(id: string, seen: (part: number) => void = () => {}): Promise<{ chapter: Chapter; light: Uint8Array | null }> {
  const [c, l] = await Promise.all([fetch(url(`demo/${id}.json`)), fetch(url(`demo/${id}.light`))]); if (!c.ok) throw new Error('That palace did not load.');
  const chapter = (await c.json()) as Chapter; if (!l.ok || !l.body) return { chapter, light: null };
  const all = +(l.headers.get('content-length') ?? 0) || 1.2e6, r = l.body.getReader(), got: Uint8Array[] = []; let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; got.push(value); n += value.length; seen(Math.min(1, n / all)); }
  const light = new Uint8Array(n); let at = 0; for (const g of got) { light.set(g, at); at += g.length; } return { chapter, light };
}
export interface Own { title?: string; blocks: Block[]; from: number }
const KEY = 'memory-palace-engine';
export const saveOwn = (o: Own | null) => { try { if (o) localStorage.setItem(KEY, JSON.stringify(o)); else localStorage.removeItem(KEY); } catch { /* a big book or a private window: it just is not kept */ } };
export const loadOwn = (): Own | null => { try { const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Own | null; return o && Array.isArray(o.blocks) ? o : null; } catch { return null; } };
