import type { RoomKind } from '../arch/rooms';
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
export const SHAPES: Record<RoomKind, [string, string, string]> = {
  stepwell: ['steps in order', '#4a78cc', '<path d="M4 10h10v10h10v10h10v10h10v12h12M4 10v42h52"/>'],
  rotunda: ['a cycle', '#1f8f86', '<circle cx="30" cy="30" r="22"/><circle cx="30" cy="30" r="8"/><path d="M30 2l6 6-6 6"/>'],
  mirror: ['a comparison', '#9565b0', '<path d="M30 6v48M6 50V26c0-9 6-10 9-15 3 5 9 6 9 15v24zM36 50V26c0-9 6-10 9-15 3 5 9 6 9 15v24z"/>'],
  garden: ['kinds and parts', '#2f8557', '<path d="M6 6h20v20H6zM34 6h20v20H34zM6 34h20v20H6zM34 34h20v20H34z"/>'],
  cascade: ['cause and effect', '#cf5d45', '<path d="M4 12h16c0 14 4 12 4 12h12c0 14 4 12 4 12h16M12 20c0 14 0 30 0 34M30 32v22M48 44v10"/>'],
  gallery: ['dates', '#b87a10', '<path d="M4 46h52M8 46V24a5 5 0 0 1 10 0v22M24 46V24a5 5 0 0 1 10 0v22M46 46V24a5 5 0 0 1 10 0v22"/>'],
  kiosk: ['one big idea', '#d6246e', '<path d="M10 54V30M50 54V30M6 30h48M12 30C12 16 24 14 30 5c6 9 18 11 18 25M4 54h52"/>'],
  hall: ['several facts', '#5b6b7a', '<path d="M6 54h48M6 12h48M12 12v42M24 12v42M36 12v42M48 12v42"/>'],
};
export const icon = (body: string) => `<svg viewBox="0 0 60 60" aria-hidden="true">${body}</svg>`;

const url = (p: string) => new URL(p, document.baseURI).href;
let reader: Promise<Reader> | null = null;
export function getReader(): Promise<Reader> {
  return (reader ??= (async () => { const [t, l] = await Promise.all(['data/tagger.bin', 'data/lexicon.bin'].map(async f => { const r = await fetch(url(f)); if (!r.ok) throw new Error('The reader did not load.'); return inflate(await r.arrayBuffer()); })); return new Reader(new Tagger(new TextDecoder().decode(t)), new Lexicon(l)); })().catch(e => { reader = null; throw e; }));
}
export async function demo(id: string): Promise<{ chapter: Chapter; light: Uint8Array | null }> {
  const [c, l] = await Promise.all([fetch(url(`demo/${id}.json`)), fetch(url(`demo/${id}.light`))]); if (!c.ok) throw new Error('That palace did not load.');
  return { chapter: (await c.json()) as Chapter, light: l.ok ? new Uint8Array(await l.arrayBuffer()) : null };
}
export interface Own { title?: string; blocks: Block[]; from: number }
const KEY = 'memory-palace-engine';
export const saveOwn = (o: Own | null) => { try { if (o) localStorage.setItem(KEY, JSON.stringify(o)); else localStorage.removeItem(KEY); } catch { /* a big book or a private window: it just is not kept */ } };
export const loadOwn = (): Own | null => { try { const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Own | null; return o && Array.isArray(o.blocks) ? o : null; } catch { return null; } };
