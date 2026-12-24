/** Shared by the pages: springs, and a Start that steps aside while a bigger one is in sight. */
export const $ = <T extends Element = HTMLElement>(q: string, r: ParentNode = document) => r.querySelector<T>(q)!;
export const $$ = <T extends Element = HTMLElement>(q: string, r: ParentNode = document) => [...r.querySelectorAll<T>(q)];
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** A value with weight. `to` lets go of it, `set` holds it in the hand. */
export function spring(x: number, draw: (x: number) => void, k = 190, c = 17) {
  let v = 0, goal = x, id = 0, last = 0;
  const step = (now: number) => {
    const dt = Math.min(0.032, last ? (now - last) / 1000 : 0.016); last = now;
    for (let i = 0; i < 4; i++) { v += (((goal - x) * k - v * c) * dt) / 4; x += (v * dt) / 4; }
    if (Math.abs(goal - x) < 4e-4 && Math.abs(v) < 4e-3) { x = goal; v = 0; id = last = 0; draw(x); return; }
    draw(x); id = requestAnimationFrame(step);
  };
  draw(x);
  return { get x() { return x; }, get goal() { return goal; }, set(n: number) { cancelAnimationFrame(id); id = last = 0; v = 0; x = goal = n; draw(x); }, to(n: number) { goal = n; if (calm) { x = n; draw(x); } else if (!id) id = requestAnimationFrame(step); } };
}

/** Drag a handle by mouse or finger. Touch is taken over only when it lands on the handle, so the page still scrolls. */
export function hold(el: HTMLElement, on: { down?: () => void; move: (x: number, y: number) => void; up?: () => void }) {
  let id: number | null = null;
  el.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  // The handle moves out from under the mouse, so the browser may try to drag the picture behind it instead.
  addEventListener('dragstart', e => { if (id !== null) e.preventDefault(); }, true);
  el.style.userSelect = 'none';
  el.addEventListener('pointerdown', e => { if (e.button) return; id = e.pointerId; el.setPointerCapture(id); el.classList.add('held'); el.focus({ preventScroll: true }); on.down?.(); on.move(e.clientX, e.clientY); });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) on.move(e.clientX, e.clientY); });
  const up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = null; el.classList.remove('held'); on.up?.(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}

const big = $$('.start:not(.enter)'), inSight = new Set<Element>();
const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) inSight.add(e.target); else inSight.delete(e.target); document.body.classList.toggle('away', inSight.size > 0); }, { threshold: 0.6 });
big.forEach(b => io.observe(b));
