/** The start page: windows that play, one question, and the way in. */
import './site';

const $$ = <T extends Element = HTMLElement>(q: string, r: ParentNode = document) => [...r.querySelectorAll<T>(q)], body = document.body;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches, net = (navigator as { connection?: { saveData?: boolean } }).connection;
let seen = false; try { seen = !!localStorage.getItem('memory-palace-seen'); } catch { /* private window */ }
if (seen) { body.classList.add('back'); document.querySelector('.skip span')!.textContent = 'Welcome back, skip the doors'; }

// Each window plays only while you can see it.
const views = $$<HTMLElement>('.window').map(w => ({ w, v: w.querySelector('video')!, tag: w.querySelector<HTMLElement>('.tag'), on: false, x: 0, y: 0, vx: 0, vy: 0 }));
if (!calm && !net?.saveData) {
  const io = new IntersectionObserver(es => { for (const e of es) { const k = views.find(q => q.w === e.target)!; k.on = e.isIntersecting; if (k.on) { if (!k.v.src) k.v.src = k.v.dataset.src!; void k.v.play().catch(() => {}); } else k.v.pause(); } wake(); }, { threshold: 0.45 });
  views.forEach(k => io.observe(k.w));
}

// Looking through a window: the view behind it shifts as you move, with some weight.
let tx = 0, ty = 0, last = 0, going = false;
if (mouse && !calm) window.addEventListener('pointermove', e => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; wake(); }, { passive: true });
function wake() { if (!going) { going = true; last = performance.now(); requestAnimationFrame(tick); } }
function tick(now: number) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now; let busy = false;
  views.forEach((k, i) => {
    const gx = -tx * 0.065, gy = -ty * 0.04, s = 60 - i * 12; k.vx += ((gx - k.x) * s - k.vx * 8) * dt; k.vy += ((gy - k.y) * s - k.vy * 8) * dt; k.x += k.vx * dt; k.y += k.vy * dt;
    if (Math.abs(gx - k.x) + Math.abs(gy - k.y) + Math.abs(k.vx) + Math.abs(k.vy) > 2e-4) { busy = true; k.v.style.transform = `translate3d(${(k.x * 100).toFixed(3)}%, ${(k.y * 100).toFixed(3)}%, 0)`; }
    if (k.tag && k.on) { busy = true; hang(k.tag, k.v.currentTime); }
  });
  if (busy) requestAnimationFrame(tick); else going = false;
}
/** The name tag drops in, waits, and flies to the statue just as its sheet comes off. */
function hang(el: HTMLElement, t: number) {
  const a = t - 0.45, b = t - 1.45; let y = 0, s = 1, o = 0, r = 0;
  if (a > 0 && b < 0) { const e = Math.exp(-a * 6); y = -190 * e * Math.cos(a * 11); r = -7 * e * Math.cos(a * 9) - 2; o = Math.min(1, a * 8); } else if (b >= 0 && b < 0.3) { const q = b / 0.3; y = -90 * q * q; s = 1 - q * 0.7; o = 1 - q; r = -2; }
  el.style.opacity = o.toFixed(3); el.style.transform = `translateY(${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(3)})`;
}

// The one question.
const said: Record<string, string> = { rotunda: 'Yes. A cycle ends where it began, so the hall is round and your walk brings you back.', stepwell: 'Stairs are for steps in order. A cycle gets a round hall, because your walk ends where it began.', gallery: 'Galleries are for dates. A cycle gets a round hall, because your walk ends where it began.' };
const rooms = $$<HTMLButtonElement>('.rooms button'), told = document.querySelector('.told')!;
rooms.forEach(b => b.addEventListener('click', () => { for (const k of rooms) { k.disabled = true; k.classList.toggle('yes', k.dataset.room === 'rotunda'); } b.classList.add('mine'); told.querySelector('p')!.textContent = said[b.dataset.room!]; told.classList.add('on'); setTimeout(() => told.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' }), 350); }));

// The way in: an arch opens from the button and becomes the sky outside the palace.
function leave(href: string, x: number, y: number) { if (body.classList.contains('leaving')) return; body.style.setProperty('--x', x + 'px'); body.style.setProperty('--y', y + 'px'); void body.offsetWidth; body.classList.add('leaving'); setTimeout(() => { location.href = href; }, calm ? 0 : 430); }
for (const a of $$<HTMLAnchorElement>('[data-go]')) a.addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); const r = a.getBoundingClientRect(); leave(a.href, r.x + r.width / 2, r.y + r.height / 2); });
addEventListener('pageshow', () => body.classList.remove('leaving'));
window.addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return; const free = document.activeElement === body || !document.activeElement; if (e.key === 'Enter' && free) document.querySelector<HTMLElement>('.wall .start')!.click(); else if (e.key === 'Escape') document.querySelector<HTMLElement>('.skip')!.click(); });

// Fetch the palace quietly while you read, so the doors are there when you press Start.
async function warm() {
  const add = (href: string, as = '') => { const l = document.createElement('link'); l.rel = 'prefetch'; if (as) l.as = as; l.href = href; document.head.append(l); };
  try { const t = await (await fetch('play.html')).text(), d = new DOMParser().parseFromString(t, 'text/html'); for (const s of d.querySelectorAll('script[type=module],link[rel=stylesheet],link[rel=modulepreload]')) { const u = s.getAttribute('src') ?? s.getAttribute('href'); if (u) add(u); } } catch { return; }
  let id = 'volcanoes'; try { id = localStorage.getItem('memory-palace-last') ?? id; } catch { /* private window */ } if (id !== 'own') for (const f of ['json', 'light']) add(`demo/${id}.${f}`, 'fetch');
}
if (!net?.saveData) addEventListener('load', () => setTimeout(() => void warm(), 900));
