/** The palace seen from above: one coloured block per room, one dot per statue. */
import { PIGMENTS } from '../arch/surfaces';
import type { Stage } from './stage';

export class PlanMap {
  private you: SVGPathElement | null = null; private dots: SVGCircleElement[] = []; private rooms: SVGRectElement[] = [];
  constructor(readonly el: HTMLElement, readonly pick: (room: number) => void) {}
  draw(g: Stage) {
    const P = g.palace, x0 = Math.min(...P.rooms.map(r => r.rect.x0)), x1 = Math.max(...P.rooms.map(r => r.rect.x1)), z0 = Math.min(...P.rooms.map(r => r.rect.z0)), z1 = Math.max(...P.rooms.map(r => r.rect.z1)), S = Math.max(x1 - x0, z1 - z0) + 2, ox = x1 + 1 - S, oz = z0 - 1, u = S / 100;
    this.el.innerHTML = `<svg viewBox="${ox} ${oz} ${S} ${S}">${P.rooms.map(r => `<rect data-r="${r.i}" x="${r.rect.x0}" y="${r.rect.z0}" width="${r.rect.x1 - r.rect.x0}" height="${r.rect.z1 - r.rect.z0}" rx="${1.6 * u}" fill="${PIGMENTS[r.spec.pigment].wall}" stroke-width="${1.6 * u}"/>`).join('')}${g.spots.map(s => `<circle cx="${s.pos[0]}" cy="${s.pos[2]}" r="${2.1 * u}"/>`).join('')}<path d="M0 ${-5.5 * u}L${3.8 * u} ${4.4 * u}L0 ${2.3 * u}L${-3.8 * u} ${4.4 * u}Z" fill="#d6246e" stroke="#fff" stroke-width="${1.1 * u}"/></svg>`;
    this.you = this.el.querySelector('path'); this.dots = [...this.el.querySelectorAll('circle')]; this.rooms = [...this.el.querySelectorAll('rect')];
    this.rooms.forEach(r => r.addEventListener('click', e => { e.stopPropagation(); this.pick(+r.dataset.r!); }));
  }
  step(g: Stage, x: number, z: number, yaw: number, room: number) {
    this.you?.setAttribute('transform', `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${((yaw * 180) / Math.PI).toFixed(1)})`);
    g.spots.forEach((s, i) => { const f = g.night ? (s.want ? '#ffc94a' : '#17204c') : s.learned ? '#f4f7ef' : '#1b255966'; if (this.dots[i].getAttribute('fill') !== f) this.dots[i].setAttribute('fill', f); });
    this.rooms.forEach((r, i) => { const o = i === room ? '1' : '.62'; if (r.style.opacity !== o) r.style.opacity = o; });
  }
}
