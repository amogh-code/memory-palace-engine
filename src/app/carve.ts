import type { MeshData } from '../render/renderer';

/** A small pool of carving workers with a cache, so an object used twice is carved once. */
export class Carver {
  private pool: Worker[] = []; private wait = new Map<number, (m: MeshData) => void>(); private n = 0; private cache = new Map<string, Promise<MeshData>>();
  constructor(count: number, readonly detail: number) {
    for (let i = 0; i < count; i++) { const w = new Worker(new URL('../worker/sculpt.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = e => { this.wait.get(e.data.id)?.(e.data.m); this.wait.delete(e.data.id); }; this.pool.push(w); }
  }
  get(name: string): Promise<MeshData> {
    let p = this.cache.get(name);
    if (!p) { p = new Promise(r => { const id = this.n++; this.wait.set(id, r); this.pool[id % this.pool.length].postMessage({ id, name, detail: this.detail }); }); this.cache.set(name, p); }
    return p;
  }
}
