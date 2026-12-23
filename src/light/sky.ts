/**
 * Sky colour from single scattering of sunlight in air and haze. The same table
 * lights the lightmaps and paints the background, so they always agree.
 */
import { dot, norm, sat, type V3 } from '../core/math';

export interface Sun { dir: V3; color: V3; elevation: number }
export interface SkyMap { w: number; h: number; data: Float32Array }

export function sunAt(azimuth: number, elevation: number): V3 {
  const c = Math.cos(elevation);
  return norm([Math.sin(azimuth) * c, Math.sin(elevation), -Math.cos(azimuth) * c]);
}

const RE = 6360e3, RA = 6420e3;
const BR: V3 = [5.8e-6, 13.5e-6, 33.1e-6], BM = 21e-6 * 0.35, HR = 8000, HM = 1200;

function shell(o: V3, d: V3, r: number): number {
  const b = dot(o, d), c = dot(o, o) - r * r, q = b * b - c;
  return q < 0 ? -1 : -b + Math.sqrt(q);
}

function transmit(p: V3, d: V3): V3 {
  const L = shell(p, d, RA), n = 6, s = L / n;
  let r = 0, m = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * s, q: V3 = [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
    const h = Math.hypot(...q) - RE;
    if (h < 0) return [0, 0, 0];
    r += Math.exp(-h / HR) * s; m += Math.exp(-h / HM) * s;
  }
  return [0, 1, 2].map(k => Math.exp(-(BR[k] * r + BM * 1.1 * m))) as V3;
}

/** Colour of direct sunlight at the ground, relative to 1 outside the atmosphere. */
export const sunTint = (dir: V3): V3 => transmit([0, RE + 200, 0], dir);

export function skyColor(d: V3, sun: V3): V3 {
  const o: V3 = [0, RE + 200, 0];
  const up = Math.max(d[1], 0.0), v = norm([d[0], up + 0.004, d[2]]);
  const L = shell(o, v, RA), n = 14, mu = dot(v, sun);
  const pr = (3 / (16 * Math.PI)) * (1 + mu * mu), g = 0.76;
  const pm = ((3 / (8 * Math.PI)) * ((1 - g * g) * (1 + mu * mu))) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
  let or = 0, om = 0;
  const c: V3 = [0, 0, 0];
  let prev = 0;
  for (let i = 0; i < n; i++) {
    // Denser steps near the ground, where the air is.
    const t1 = L * Math.pow((i + 1) / n, 2), s = t1 - prev, t = (t1 + prev) / 2;
    prev = t1;
    const p: V3 = [o[0] + v[0] * t, o[1] + v[1] * t, o[2] + v[2] * t], h = Math.hypot(...p) - RE;
    const dr = Math.exp(-h / HR) * s, dm = Math.exp(-h / HM) * s;
    or += dr; om += dm;
    const T = transmit(p, sun);
    for (let k = 0; k < 3; k++) {
      const a = Math.exp(-(BR[k] * or + BM * 1.1 * om));
      c[k] += a * T[k] * (BR[k] * pr * dr + BM * pm * dm);
      // A little multiple scattering, so the sky away from the sun is not black.
      c[k] += a * T[k] * BR[k] * dr * 0.035;
    }
  }
  return c;
}

/** Equirectangular table. Row 0 is straight up; the middle column looks along +z from −z. */
export function bakeSky(sun: V3, gain: number, w = 96, h = 48, ground: V3 = [0.05, 0.07, 0.08]): SkyMap {
  const data = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const e = (0.5 - (y + 0.5) / h) * Math.PI, ce = Math.cos(e), se = Math.sin(e);
    for (let x = 0; x < w; x++) {
      const a = ((x + 0.5) / w - 0.5) * 2 * Math.PI, d: V3 = [Math.sin(a) * ce, se, -Math.cos(a) * ce];
      const s = skyColor([d[0], Math.abs(d[1]), d[2]], sun), k = (y * w + x) * 3;
      // Below the horizon the lake mirrors the sky and darkens it.
      const m = se >= 0 ? 1 : 0.35 + 0.5 * Math.pow(1 - sat(-se), 5);
      for (let c = 0; c < 3; c++) data[k + c] = s[c] * gain * m + (se < 0 ? ground[c] * 0.6 : 0);
    }
  }
  return { w, h, data };
}

/** Night is a dim blue gradient with a glow round the moon. */
export function bakeNight(moon: V3, w = 96, h = 48): SkyMap {
  const data = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const e = (0.5 - (y + 0.5) / h) * Math.PI, ce = Math.cos(e), se = Math.sin(e);
    for (let x = 0; x < w; x++) {
      const a = ((x + 0.5) / w - 0.5) * 2 * Math.PI, d: V3 = [Math.sin(a) * ce, Math.abs(se), -Math.cos(a) * ce];
      const g = Math.pow(1 - Math.abs(se), 3), m = Math.pow(sat(dot(d, moon)), 24) * 0.05, k = (y * w + x) * 3, f = se < 0 ? 0.45 : 1;
      data[k] = (0.0045 + 0.012 * g + m * 0.8) * f; data[k + 1] = (0.009 + 0.018 * g + m * 0.95) * f; data[k + 2] = (0.024 + 0.034 * g + m * 1.1) * f;
    }
  }
  return { w, h, data };
}
