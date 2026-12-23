/** Turns a shape into a mesh the renderer can draw, evened out to stand one unit tall or wide. */
import type { V3 } from '../core/math';
import { PROP_STRIDE, type MeshData } from '../render/renderer';
import { meshShape, type Raw, type Shape } from './sdf';

/** `tall` pieces may rise above one unit; wide ones are kept to the width of a plinth. */
export function sculpt(s: Shape, detail = 84, tall = 1.12, wide = 1.02): MeshData {
  const r = meshShape(s, detail);
  const w = Math.max(r.hi[0] - r.lo[0], r.hi[2] - r.lo[2], 0.01), h = Math.max(r.hi[1] - r.lo[1], 0.01);
  return pack(r, Math.min(wide / w, tall / h), (r.lo[0] + r.hi[0]) / 2, r.lo[1], (r.lo[2] + r.hi[2]) / 2);
}
/** Keeps the size and place it was drawn at. */
export const sculptRaw = (s: Shape, detail = 84): MeshData => pack(meshShape(s, detail), 1, 0, 0, 0);

function pack(r: Raw, k: number, cx: number, y0: number, cz: number): MeshData {
  const n = r.pos.length / 3;
  const verts = new ArrayBuffer(n * PROP_STRIDE), f = new Float32Array(verts), i8 = new Int8Array(verts), u8 = new Uint8Array(verts);
  for (let i = 0; i < n; i++) {
    const o = (i * PROP_STRIDE) / 4, b = i * PROP_STRIDE;
    f[o] = (r.pos[i * 3] - cx) * k; f[o + 1] = (r.pos[i * 3 + 1] - y0) * k; f[o + 2] = (r.pos[i * 3 + 2] - cz) * k;
    for (let c = 0; c < 3; c++) i8[b + 12 + c] = Math.round(r.nrm[i * 3 + c] * 127);
    i8[b + 15] = r.ao[i]; u8.set(r.col.subarray(i * 4, i * 4 + 4), b + 16);
  }
  const g = (p: V3): V3 => [(p[0] - cx) * k, (p[1] - y0) * k, (p[2] - cz) * k];
  return { verts, index: r.index, lo: g(r.lo), hi: g(r.hi) };
}
