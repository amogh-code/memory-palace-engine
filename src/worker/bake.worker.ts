/** One of several light-baking workers. Each holds the whole scene and lights the patches it is given. */
import { Baker, type BakeScene } from '../light/bake';

export type BakeAsk =
  | { t: 'init'; scene: BakeScene }
  | { t: 'direct'; id: number; ids: number[]; sun: number; lamp: number }
  | { t: 'light'; day: Uint32Array; lamp: Uint32Array }
  | { t: 'gather'; id: number; ids: number[]; rays: number; pass: number }
  | { t: 'probe'; id: number; pts: number[]; rays: number };

let b: Baker | null = null;
const post = (m: unknown, tr: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, tr);

self.onmessage = (e: MessageEvent<BakeAsk>) => {
  const m = e.data;
  if (m.t === 'init') { b = new Baker(m.scene); return; }
  if (!b) return;
  if (m.t === 'light') { b.day.set(m.day); b.lamp.set(m.lamp); return; }
  if (m.t === 'direct') { const r = b.direct(m.ids, m.sun, m.lamp); post({ id: m.id, a: r.sun, b: r.lamp }, [r.sun.buffer, r.lamp.buffer]); return; }
  if (m.t === 'gather') { const r = b.gather(m.ids, m.rays, m.pass); post({ id: m.id, a: r.day, b: r.lamp }, [r.day.buffer, r.lamp.buffer]); return; }
  const out = new Float32Array((m.pts.length / 3) * 54);
  for (let i = 0; i < m.pts.length / 3; i++) out.set(b.probe(m.pts[i * 3], m.pts[i * 3 + 1], m.pts[i * 3 + 2], m.rays), i * 54);
  post({ id: m.id, a: out, b: null }, [out.buffer]);
};
