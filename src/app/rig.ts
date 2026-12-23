/** Where you stand, where you look, and how you get from one to the other. */
import { clamp, dist, lerp3, mix, norm, smooth, sub, type V3 } from '../core/math';
import type { View } from '../render/renderer';
import type { Spot, Stage } from './stage';

const EYE = 1.6, WRAP = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
type Mode = 'out' | 'fly' | 'walk';
export class Rig {
  mode: Mode = 'out'; eye: V3 = [0, 5, 40]; at: V3 = [0, 3, 0]; yaw = 0; pitch = 0; room = -1; x = 0; z = 0; private y = 0; fov = 1.02; sway: [number, number] = [0, 0];
  private path: V3[] = []; private s = 0; private total = 0; private v = 0; private spot: Spot | null = null; private done: (() => void) | null = null; private look: [number, number] = [0, 0]; private stride = 0; private keys = new Set<string>(); private swing: [number, number] = [0, 0]; private swayAt: [number, number] = [0, 0];
  private from: { eye: V3; at: V3 }[] = []; private t = 0; private span = 1; held = false; onFoot: () => void = () => {}; fade = 1; private cutTo: (() => void) | null = null;
  constructor(readonly g: Stage, readonly calm: boolean) {}
  get moving() { return this.path.length > 0 || this.mode === 'fly'; }

  /** Before the visit you stand at the foot of the front steps. After it, out over the lake. */
  outside(far = false) {
    const p = this.g.palace, port = innerWidth < innerHeight; this.mode = 'out'; this.room = -1; this.path = [];
    if (far) { const S = p.start, c = S.at, d = sub(S.eye, c), k = port ? 1.75 : 1.22, w = p.island.x1 - p.island.x0; this.home = { eye: [c[0] + d[0] * k, S.eye[1] + (port ? 12 : 8), c[2] + d[2] * k], at: [c[0] + (port ? 0 : w * 0.34), c[1] + (port ? -26 : -1), c[2]] }; }
    else { const y = p.rooms[0].y, z = 2 + ((y - p.terrace) / 0.17) * 0.31, up = y - p.terrace; this.home = port ? { eye: [1.6, y + 0.5, z + 11.5], at: [0, y + 3.5, 0] } : { eye: [3.0, y - up * 0.4 + 1.1, z + 7.2], at: [-2.1, y + 2.35, 0] }; }
    this.eye = [...this.home.eye]; this.at = [...this.home.at]; this.fov = port ? 1.05 : 0.84;
  }
  private home: { eye: V3; at: V3 } = { eye: [0, 0, 0], at: [0, 0, 0] };

  /** Flies through a few viewpoints. With reduced motion it fades straight to the last one. */
  fly(stops: { eye: V3; at: V3 }[], seconds: number, done: () => void) {
    if (this.calm) { this.cut(() => { const l = stops[stops.length - 1]; this.eye = l.eye; this.at = l.at; this.mode = 'out'; this.home = l; done(); }); return; }
    this.from = [{ eye: [...this.eye], at: [...this.at] }, ...stops]; this.t = 0; this.span = seconds; this.mode = 'fly'; this.done = done; this.path = [];
  }
  cut(f: () => void) { this.cutTo = f; }
  /** Puts your feet on the ground, facing along the view you had. */
  land(x: number, z: number, at?: V3) { this.mode = 'walk'; this.x = x; this.z = z; this.y = this.g.ground.height(x, z); this.eye = [x, this.y + EYE, z]; if (at) this.face(at, true); this.path = []; }
  private want(at: V3): [number, number] { const d = norm(sub(at, this.eye)); return [Math.atan2(d[0], -d[2]), Math.asin(clamp(d[1], -0.99, 0.99))]; }
  private face(at: V3, now = false) { this.look = this.want(at); if (now) { this.yaw = this.look[0]; this.pitch = this.look[1]; } }

  private near(x: number, z: number): number { const R = this.g.palace.route; let b = 0, v = 1e9; const r = this.g.ground.roomAt(x, z); R.forEach((p, i) => { const d = Math.hypot(p.p[0] - x, p.p[2] - z) + (p.room === r ? 0 : 6); if (d < v) { v = d; b = i; } }); return b; }
  private clear(x0: number, z0: number, x1: number, z1: number): boolean { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.2); for (let i = 1; i <= n; i++) if (!this.g.ground.ok(mix(x0, x1, i / n), mix(z0, z1, i / n))) return false; return true; }
  private route(x: number, z: number): V3[] {
    if (this.clear(this.x, this.z, x, z)) return [[x, 0, z]];
    const R = this.g.palace.route, a = this.near(this.x, this.z), b = this.near(x, z), o: V3[] = []; for (let i = a; a < b ? i <= b : i >= b; i += a < b ? 1 : -1) o.push(R[i].p); o.push([x, 0, z]);
    // Skip corners you can walk straight across.
    let k = 0; while (k < o.length - 1 && k < 6 && this.clear(this.x, this.z, o[k + 1][0], o[k + 1][2])) k++; return o.slice(k);
  }
  goto(x: number, z: number, spot: Spot | null, done?: () => void) {
    this.spot = spot; this.done = done ?? null; const p = this.route(x, z); let L = 0, a: V3 = [this.x, 0, this.z]; for (const q of p) { L += Math.hypot(q[0] - a[0], q[2] - a[2]); a = q; }
    if (this.calm || L > 60) { this.cut(() => { this.land(x, z, spot ? this.centre(spot) : undefined); this.spot = null; this.done = null; done?.(); }); return; }
    this.path = [[this.x, 0, this.z], ...p]; this.s = 0; this.total = L;
  }
  centre(s: Spot): V3 { return [s.pos[0], s.pos[1] + s.size * (innerWidth < innerHeight ? 0.05 : 0.22), s.pos[2]]; }
  go(s: Spot, done?: () => void) { this.goto(s.stand[0], s.stand[2], s, done); }

  drag(dx: number, dy: number) { const k = 1.5 / innerHeight; this.swing = [-dx * k * 1.25, dy * k]; this.yaw += this.swing[0]; this.pitch = clamp(this.pitch + this.swing[1], -1.2, 1.25); this.look = [this.yaw, this.pitch]; }
  key(k: string, down: boolean) { if (down) this.keys.add(k); else this.keys.delete(k); }
  has(k: string) { return this.keys.has(k); }
  point(nx: number, ny: number) { this.swayAt = [nx, ny]; }

  step(dt: number) {
    const g = this.g.ground;
    if (this.cutTo) { this.fade = Math.max(0, this.fade - dt * 3.4); if (this.fade === 0) { const f = this.cutTo; this.cutTo = null; f(); } } else this.fade = Math.min(1, this.fade + dt * 2.6);
    for (let i = 0; i < 2; i++) this.sway[i] += (this.swayAt[i] - this.sway[i]) * (1 - Math.exp(-dt * 2.2));
    if (this.mode === 'out') {
      const h = this.home, t = performance.now() / 1000, c = this.calm ? 0 : 1, a = (this.sway[0] * 0.09 + Math.sin(t * 0.11) * 0.035) * c, d = sub(h.eye, h.at);
      this.eye = [h.at[0] + d[0] * Math.cos(a) + d[2] * Math.sin(a), h.eye[1] - this.sway[1] * 1.1 * c, h.at[2] - d[0] * Math.sin(a) + d[2] * Math.cos(a)]; this.at = [...h.at]; this.room = -1; return;
    }
    if (this.mode === 'fly') {
      this.t = Math.min(1, this.t + dt / this.span); const F = this.from, u = (this.t < 0.5 ? 2 * this.t * this.t : 1 - 2 * (1 - this.t) ** 2) * (F.length - 1), i = Math.min(F.length - 2, Math.floor(u)), q = u - i;
      const cr = (k: 'eye' | 'at'): V3 => { const a = F[Math.max(0, i - 1)][k], b = F[i][k], c = F[i + 1][k], d = F[Math.min(F.length - 1, i + 2)][k]; return [0, 1, 2].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * q + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * q * q + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * q ** 3)) as V3; };
      this.eye = cr('eye'); this.at = cr('at'); this.room = g.roomAt(this.eye[0], this.eye[2], this.eye[1]); if (this.room >= 0 && this.eye[1] > this.g.palace.rooms[this.room].hi[1]) this.room = -1; this.fov += (this.walkFov() - this.fov) * dt;
      if (this.t >= 1) { const f = this.done; this.done = null; this.mode = 'out'; this.home = { eye: [...this.eye], at: [...this.at] }; f?.(); } return;
    }
    this.fov += (this.walkFov() - this.fov) * (1 - Math.exp(-dt * 3));
    let mx = 0, mz = 0; const K = this.keys; if (K.has('f')) mz++; if (K.has('b')) mz--; if (K.has('l')) mx--; if (K.has('r')) mx++;
    if (mx || mz) {
      this.path = []; this.spot = null; this.done = null; const sp = 3.1 * dt / Math.hypot(mx, mz), s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = (s * mz + c * mx) * sp, dz = (-c * mz + s * mx) * sp;
      if (g.ok(this.x + dx, this.z + dz)) { this.x += dx; this.z += dz; } else if (g.ok(this.x + dx, this.z)) this.x += dx; else if (g.ok(this.x, this.z + dz)) this.z += dz; this.walked(Math.hypot(dx, dz));
    } else if (this.path.length) {
      const top = clamp(this.total / 3.4, 1.9, 5.2), rest = this.total - this.s, goal = Math.min(top, 0.25 + rest * 1.9); this.v += (goal - this.v) * (1 - Math.exp(-dt * 3.4)); this.s += this.v * dt;
      const p = this.along(this.s), k = 1 - Math.exp(-dt * 7), ox = this.x, oz = this.z; this.x = mix(this.x, p[0], k); this.z = mix(this.z, p[2], k); this.walked(Math.hypot(this.x - ox, this.z - oz));
      if (!this.held) { const near = this.spot ? smooth(4.2, 1.2, rest) : 0, a = this.along(this.s + 2.6), ahead: V3 = [a[0], this.y + EYE - 0.12 + (g.height(a[0], a[2]) - this.y) * 0.8, a[2]]; if (dist(ahead, this.eye) > 0.5 || near) this.face(this.spot ? lerp3(ahead, this.centre(this.spot), rest < 2.7 ? 1 : near) : ahead); }
      if (rest < 0.03 || (this.s >= this.total && Math.hypot(this.x - p[0], this.z - p[2]) < 0.06)) { this.path = []; this.v = 0; if (this.spot && !this.held) this.face(this.centre(this.spot)); const f = this.done; this.done = null; f?.(); }
    } else this.v = 0;
    const gy = g.height(this.x, this.z); this.y += (gy - this.y) * (1 - Math.exp(-dt * 11)); this.eye = [this.x, this.y + EYE, this.z]; this.room = g.roomAt(this.x, this.z);
    if (this.held) return;
    if (!this.path.length && Math.abs(this.swing[0]) + Math.abs(this.swing[1]) > 1e-5) { this.swing = [this.swing[0] * Math.exp(-dt * 5), this.swing[1] * Math.exp(-dt * 5)]; this.look[0] += this.swing[0] * dt * 40; this.look[1] = clamp(this.look[1] + this.swing[1] * dt * 40, -1.2, 1.25); }
    const k = 1 - Math.exp(-dt * (this.path.length ? 3.6 : 4.5)); this.yaw += WRAP(this.look[0] - this.yaw) * k; this.pitch += (this.look[1] - this.pitch) * k;
  }
  private walkFov() { return innerWidth < innerHeight ? 1.28 : 1.02; }
  private walked(d: number) { this.stride += d; if (this.stride > 0.72) { this.stride = 0; this.onFoot(); } }
  private along(s: number): V3 { const P = this.path; for (let i = 1; i < P.length; i++) { const L = Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]); if (s <= L || i === P.length - 1) return lerp3(P[i - 1], P[i], L ? clamp(s / L, 0, 1) : 1); s -= L; } return P[P.length - 1]; }
  view(): View {
    if (this.mode !== 'walk') return { eye: this.eye, at: this.at, fov: this.fov };
    const c = Math.cos(this.pitch), bob = this.calm ? 0 : Math.sin((this.stride / 0.72) * Math.PI) * 0.018 * Math.min(1, this.v), e: V3 = [this.eye[0], this.eye[1] + bob, this.eye[2]];
    return { eye: e, at: [e[0] + Math.sin(this.yaw) * c, e[1] + Math.sin(this.pitch), e[2] - Math.cos(this.yaw) * c], fov: this.fov };
  }
}
