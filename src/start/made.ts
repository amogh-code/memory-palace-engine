import demo from '../../public/demo/volcanoes.json';
import { icon, SHAPES } from '../app/shapes';
import { getReader } from '../app/shelf';
import { specsOf } from '../app/specs';
import { PIGMENTS } from '../arch/surfaces';
import { fromText, type Chapter, type Fact } from '../reader/read';
import { $, $$, calm, spring } from './site';
import NAMES from './statues.json';

const COLS = 20, ROWS = 12, el = (tag: string, text = '', cls = '') => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
/** Shows one statue from the sheet. */
const pose = (e: HTMLElement, name: string) => { const i = Math.max(0, NAMES.indexOf(name)); e.style.backgroundPosition = `${((i % COLS) / (COLS - 1)) * 100}% ${(Math.floor(i / COLS) / (ROWS - 1)) * 100}%`; return e; };

// 1. The reader, the same one the palace uses, on whatever you type.
const PAGES = [
  'First, the pacemaker fires a tiny electric spark. Next, the atria squeeze and fill the ventricles. Then the heart valves snap shut with a lub. Finally, the ventricles squeeze and the pulse races down the arteries.',
  'Lava cools and hardens into igneous rock. Wind and rain wear it down into sediment. Buried sediment is squeezed into sedimentary rock. Heat and pressure bake that into metamorphic rock. If it sinks deep enough it melts, and the cycle begins again.',
  'In June 1789, the Third Estate swore the Tennis Court Oath. In July 1789, a crowd stormed the Bastille prison. In 1791, the king tried to flee and was caught at Varennes. In 1793, Louis XVI was sent to the guillotine. In 1799, Napoleon seized power in a coup.',
];
const area = $<HTMLTextAreaElement>('#page'), picks = $$('.pages .pick'), out = $('.out'), kind = $('.kind p'), shape = $('.shape'), marked = $('.marked'), stands = $('.stands'), took = $('.out .ms');
const because = (f: Fact) => { const h = f.hint; return h.via === 'sounds' ? `sounds like “${h.word.toLowerCase()}”` : h.word && h.word.toLowerCase() !== f.term.toLowerCase() ? `for “${h.word.toLowerCase()}”` : ''; };
let turn = 0;
async function read() {
  const me = ++turn, text = area.value.trim(); if (!text) { out.classList.remove('done'); kind.textContent = 'Write a few sentences and it will read them.'; shape.innerHTML = ''; marked.textContent = ''; stands.textContent = ''; took.textContent = ''; return; }
  if (!out.classList.contains('done')) kind.textContent = 'Fetching the reader…';
  let r; try { r = await getReader(); } catch { if (me === turn) { kind.textContent = 'The reader did not load. '; const b = el('button', 'Try again', 'again') as HTMLButtonElement; b.type = 'button'; b.onclick = () => void read(); kind.append(b); } return; }
  if (me !== turn) return;
  const t = performance.now(), c = r.read(fromText(text)), ms = performance.now() - t, facts = c.rooms.flatMap(q => q.facts), first = c.rooms[0];
  out.classList.add('done'); stands.textContent = ''; marked.textContent = '';
  if (!first) { shape.innerHTML = ''; kind.textContent = 'It found nothing to build here. Give it a few full sentences.'; took.textContent = ''; return; }
  const s = SHAPES[first.kind]; shape.innerHTML = icon(s[2]); shape.style.color = s[1];
  kind.textContent = ''; kind.append('This looks like ', el('b', s[0]), first.kind === 'hall' ? ', so it gets a plain hall.' : first.why.length ? '. It saw ' + first.why.map(w => `“${w}”`).join(', ') + '.' : '.');
  // Mark the terms, and the small words that gave the shape away.
  const spots: [number, number, string][] = [];
  for (const f of facts) { const i = text.indexOf(f.text); if (i >= 0) spots.push([i + f.a, i + f.b, 'b']); else { const j = text.indexOf(f.term); if (j >= 0) spots.push([j, j + f.term.length, 'b']); } }
  for (const w of first.why) for (const m of text.matchAll(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'))) spots.push([m.index, m.index + m[0].length, 'u']);
  spots.sort((a, b) => a[0] - b[0] || b[1] - a[1]); let at = 0;
  for (const [a, b, k] of spots) { if (a < at) continue; marked.append(text.slice(at, a), el(k, text.slice(a, b))); at = b; } marked.append(text.slice(at));
  facts.slice(0, 6).forEach((f, i) => { const li = el('li'); li.style.setProperty('--i', String(i)); const known = NAMES.includes(f.hint.main), p = el('i', known ? '' : f.hint.main.replace('formula:', ''), known ? 'pic' : 'pic plain'); if (known) pose(p, f.hint.main); li.append(p, el('b', f.term), el('small', [f.hint.main.replace('formula:', ''), because(f)].filter(Boolean).join(', '))); stands.append(li); });
  took.textContent = `Read in ${ms < 10 ? ms.toFixed(1) : Math.round(ms)} milliseconds, on your device.`;
}
picks.forEach((b, i) => b.addEventListener('click', () => { area.value = PAGES[i]; picks.forEach(p => p.setAttribute('aria-pressed', String(p === b))); void read(); }));
let wait = 0; area.addEventListener('input', () => { picks.forEach(p => p.setAttribute('aria-pressed', 'false')); clearTimeout(wait); wait = window.setTimeout(() => void read(), 260); });
area.value = PAGES[0]; picks[0].setAttribute('aria-pressed', 'true');
new IntersectionObserver((es, io) => { if (es.some(e => e.isIntersecting)) { io.disconnect(); void read(); } }, { rootMargin: '600px' }).observe($('.reads'));

// 2. The architect: the real folding, off the main thread, then played back as it got better.
const specs = specsOf(demo as unknown as Chapter), island = $('.island svg'), again = $<HTMLButtonElement>('.folds .pick'), told = $('.folds .ms'), NS = 'http://www.w3.org/2000/svg', svg = (n: string) => document.createElementNS(NS, n);
const rooms = specs.map(s => { const g = svg('g') as SVGGElement, r = svg('rect'), i = svg('g'); r.setAttribute('fill', PIGMENTS[s.pigment].wall); i.innerHTML = SHAPES[s.kind][2]; g.append(r, i); return { g, r, i, now: [50, 50, 50, 50, 50, 50], v: [0, 0, 0, 0, 0, 0], to: [50, 50, 50, 50, 50, 50] }; });
const thread = svg('path'); thread.setAttribute('class', 'thread'); island.append(...rooms.map(r => r.g), thread);
let moving = 0, last = 0;
function drawPlan() {
  for (const { r, i, now: [x0, y0, x1, y1] } of rooms) { const w = Math.max(0.1, x1 - x0), h = Math.max(0.1, y1 - y0), s = Math.min(w, h) * 0.5; r.setAttribute('x', x0.toFixed(2)); r.setAttribute('y', y0.toFixed(2)); r.setAttribute('width', w.toFixed(2)); r.setAttribute('height', h.toFixed(2)); i.setAttribute('transform', `translate(${(x0 + w / 2 - s / 2).toFixed(2)} ${(y0 + h / 2 - s / 2).toFixed(2)}) scale(${(s / 60).toFixed(4)})`); }
  thread.setAttribute('d', 'M' + rooms.map(({ now: n }) => `${((n[0] + n[2]) / 2).toFixed(2)} ${((n[1] + n[3]) / 2).toFixed(2)}`).join('L'));
}
function ease(t: number) {
  const dt = Math.min(0.032, last ? (t - last) / 1000 : 0.016); last = t; let busy = false;
  for (const r of rooms) for (let k = 0; k < 6; k++) { for (let q = 0; q < 3; q++) { r.v[k] += (((r.to[k] - r.now[k]) * 150 - r.v[k] * 17) * dt) / 3; r.now[k] += (r.v[k] * dt) / 3; } if (Math.abs(r.to[k] - r.now[k]) + Math.abs(r.v[k]) > 0.02) busy = true; }
  drawPlan(); if (busy) moving = requestAnimationFrame(ease); else moving = last = 0;
}
function aim(rects: number[][]) {
  const x0 = Math.min(...rects.map(r => r[0])), y0 = Math.min(...rects.map(r => r[1])), x1 = Math.max(...rects.map(r => r[2])), y1 = Math.max(...rects.map(r => r[3])), s = 94 / Math.max(x1 - x0, y1 - y0), ox = 50 - ((x0 + x1) / 2) * s, oy = 50 - ((y0 + y1) / 2) * s;
  rects.forEach((r, i) => { rooms[i].to = [r[0] * s + ox, r[1] * s + oy, r[2] * s + ox, r[3] * s + oy, 0, 0]; if (calm) rooms[i].now = [...rooms[i].to]; }); if (calm) drawPlan(); else if (!moving) moving = requestAnimationFrame(ease);
}
let folder: Worker | null = null, round = 0;
function fold() {
  again.disabled = true; told.textContent = 'Folding…'; round++;
  folder ??= new Worker(new URL('../worker/fold.worker.ts', import.meta.url), { type: 'module' });
  folder.onerror = () => { again.disabled = false; told.textContent = 'That did not work in this browser.'; };
  folder.onmessage = (e: MessageEvent<{ tries: { k: number; rects: number[][] }[]; ms: number }>) => {
    const { tries, ms } = e.data, n = tries.length, show = calm ? tries.slice(-1) : tries.filter((_, i) => i === n - 1 || i % Math.ceil(n / 7) === 0);
    const next = (i: number) => { aim(show[i].rects); told.textContent = `Try ${show[i].k.toLocaleString('en')}`; if (i < show.length - 1) setTimeout(() => next(i + 1), 330); else { told.textContent = `Try ${show[i].k.toLocaleString('en')} was the best of 5,000. All of them took ${ms < 995 ? Math.max(1, Math.round(ms)) + ' milliseconds' : (ms / 1000).toFixed(1) + ' seconds'}.`; again.disabled = false; } }; next(0);
  };
  folder.postMessage({ specs, seed: 'fold ' + round });
}
drawPlan(); again.addEventListener('click', fold);
new IntersectionObserver((es, io) => { if (es.some(e => e.isIntersecting)) { io.disconnect(); fold(); } }, { threshold: 0.35 }).observe($('.island'));

// 3. The storeroom.
const store = $('.store'), sheet = $('img', store), ring = $('.ring'), name = $('.held-up b'), up = $('.held-up i'); let chosen = 0;
const hop = spring(1, s => { up.style.scale = s.toFixed(3); }, 260, 11);
function choose(i: number) { if (i < 0 || i >= NAMES.length) return; const same = i === chosen; chosen = i; name.textContent = NAMES[i]; pose(up, NAMES[i]); ring.hidden = false; ring.style.left = `${(i % COLS) * 5}%`; ring.style.top = `${(Math.floor(i / COLS) / ROWS) * 100}%`; if (!same && !calm) { hop.set(0.7); hop.to(1); } }
const under = (e: PointerEvent | MouseEvent) => { const r = sheet.getBoundingClientRect(); return Math.floor(((e.clientX - r.x) / r.width) * COLS) + COLS * Math.floor(((e.clientY - r.y) / r.height) * ROWS); };
sheet.addEventListener('click', e => choose(under(e))); sheet.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') choose(under(e)); });
store.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[e.key]; if (!d) return; e.preventDefault(); choose(chosen + d); ring.scrollIntoView({ block: 'nearest', inline: 'center' }); });
pose(up, NAMES[0]);

// 4. Light.
const LIGHT = ['Sunlight falls through one window. The rest is dark.', 'It bounces once, and the walls appear.', 'It bounces again, and brings their colour with it. This is the light you walk through.'], dial = $<HTMLInputElement>('.dial input'), views = $$('.view img'), line = $('.dial .lead');
const shine = () => { const v = +dial.value; views.forEach((q, i) => q.classList.toggle('on', i <= v)); line.textContent = LIGHT[v]; dial.setAttribute('aria-valuetext', LIGHT[v]); dial.style.setProperty('--v', String(v / 2)); };
dial.addEventListener('input', shine); shine();
if (!calm) new IntersectionObserver((es, io) => { if (es.some(e => e.isIntersecting)) { io.disconnect(); let touched = false; for (const t of ['pointerdown', 'keydown']) dial.addEventListener(t, () => { touched = true; }, { once: true }); [1, 2].forEach(v => setTimeout(() => { if (!touched) { dial.value = String(v); shine(); } }, 500 + v * 1100)); } }, { threshold: 0.6 }).observe($('.view'));

// The scores.
const BOOKS: [string, number, number][] = [['Biology', 44, 20], ['Psychology', 43, 25], ['Sociology', 42, 21], ['Microbiology', 38, 21], ['World history', 35, 30], ['Astronomy', 33, 19], ['Chemistry', 32, 17]], bars = $('.bars');
bars.innerHTML = BOOKS.map(([b, a, c]) => `<div class="book"><b>${b}</b><div class="pair"><span class="us" style="--w:${a}%"><i></i>${a}%</span><span class="them" style="--w:${c}%"><i></i>${c}%</span></div></div>`).join('');
new IntersectionObserver((es, io) => { if (es.some(e => e.isIntersecting)) { io.disconnect(); bars.classList.add('on'); } }, { threshold: 0.3 }).observe(bars);
