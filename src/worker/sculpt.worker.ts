/** Carves statues off the main thread. */
import { sculpt } from '../sculpt/build';
import { formula, THINGS } from '../sculpt/things';

self.onmessage = (e: MessageEvent<{ id: number; name: string; detail: number }>) => {
  const { id, name, detail } = e.data;
  const s = (name.startsWith('formula:') ? formula(name.slice(8)) : null) ?? (THINGS[name] ?? THINGS.box)[0]();
  const m = sculpt(s, detail);
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage({ id, m }, [m.verts, m.index.buffer]);
};
