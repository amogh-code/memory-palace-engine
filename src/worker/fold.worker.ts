/** Folds one palace and reports every try that beat the last, for the "How it's made" page. */
import { layout, type RoomSpec } from '../arch/palace';

self.onmessage = (e: MessageEvent<{ specs: RoomSpec[]; seed: string }>) => {
  const t = performance.now(), tries: { k: number; rects: number[][] }[] = [];
  layout(e.data.specs, e.data.seed, (d, k) => tries.push({ k: k + 1, rects: d.map(p => [p.rect.x0, p.rect.z0, p.rect.x1, p.rect.z1, p.m[12], p.m[14]]) }));
  (self as unknown as { postMessage(m: unknown): void }).postMessage({ tries, ms: performance.now() - t });
};
