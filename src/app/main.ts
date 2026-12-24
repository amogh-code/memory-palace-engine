/** Runs the visit: the doors, the walk by day, the sunset, the recall by night and the lamps at the end. */
import { clamp, xform, type V3 } from '../core/math';
import { loadLight } from '../light/job';
import type { Chapter } from '../reader/read';
import { QUALITY, Renderer } from '../render/renderer';
import { Carver } from './carve';
import { openFile, openText } from './ingest';
import { PlanMap } from './map';
import { blank, tagsFor } from './quiz';
import { Rig } from './rig';
import { DEMOS, demo, getReader, loadOwn, saveOwn, type Own } from './shelf';
import { icon, SHAPES } from './shapes';
import { Sound } from './sound';
import { Stage, type Spot } from './stage';

declare global { interface Window { Amogh?: { tuck(on?: boolean): void } } }
const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector(q) as T, body = document.body, Q = new URLSearchParams(location.search);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, cores = navigator.hardwareConcurrency || 4, phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700, mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
const kept = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem('memory-palace-' + k); localStorage.setItem('memory-palace-' + k, v); } catch { /* a private window */ } return null; };
const el = { c: $<HTMLCanvasElement>('#c'), title: $('#title h1'), shelf: $('#shelf'), room: $('#room'), say: $('#say'), sayH: $('#say h2'), sayP: $('#say p'), why: $('#why'), tags: $('#tags'), step: $('#step'), next: $<HTMLButtonElement>('#next'), back: $<HTMLButtonElement>('#back'), sky: $('#sky'), sun: $('#sky b'), nudge: $('#nudge'), end: $('#end'), bring: $<HTMLDialogElement>('#bring'), about: $<HTMLDialogElement>('#about') };

const q = Q.get('q') as 'low' | 'medium' | 'high' | null;
/** Says what went wrong, and offers a way on. */
function trouble(text: string, again: (() => void) | null) { const w = $('#wait'), b = $<HTMLButtonElement>('#again'); w.classList.add('bad'); $('#wait p').textContent = text; b.hidden = false; b.textContent = again ? 'Try again' : 'See the pictures'; b.onclick = () => { if (again) { w.classList.remove('bad'); b.hidden = true; again(); } else location.href = 'product.html'; }; }
const built = (f: number) => $('#wait').style.setProperty('--f', String(f));
let R: Renderer;
try { R = new Renderer(el.c, QUALITY[q ?? (phone || cores < 6 ? 'medium' : 'high')]); } catch (e) { trouble('This palace needs a newer browser, or graphics turned on.', null); throw e; }
const stage = new Stage(R, new Carver(clamp(cores - 1, 1, 4), phone ? 64 : 84)), rig = new Rig(stage, calm), snd = new Sound();
const map = new PlanMap($('#map'), r => { const s = stage.spots.find(k => k.room === r && (!stage.night || k.got === null)) ?? stage.spots.find(k => k.room === r); if (s && busy === false) visit(s); });
let at: 'load' | 'out' | 'walk' | 'end' = 'load', cur = -1, busy = false, ready = false, shown = -2, dusk = 0, duskGo = 0, seed = 0, auto = 0, only: Spot[] | null = null, furnished: Promise<void> = Promise.resolve(), visitNo = 0;
const setAt = (a: typeof at) => { at = a; body.dataset.at = a; window.Amogh?.tuck(a === 'walk'); };
const door = { a: 0, v: 0, goal: 0, hold: false };

// ---------- choosing a chapter ----------
let own: Own | null = loadOwn(), picked = '', skip = location.hash === '#in';
function shelf() {
  el.shelf.innerHTML = DEMOS.map(d => `<button data-id="${d.id}" style="--c:${d.c}">${icon(d.icon)}<span>${d.name}</span></button>`).join('') + `<button class="yours" data-id="own">${icon('<path d="M30 14v32M14 30h32"/>')}<span>Your chapter</span></button>`;
  el.shelf.querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.id === picked)); b.onclick = () => { snd.start(); snd.touch(3); if (b.dataset.id === 'own') openBring(); else if (b.dataset.id !== picked) void open(b.dataset.id!); }; });
}
async function open(id: string) {
  const no = ++visitNo; picked = id; shelf(); built(0.08);
  try {
    if (id === 'own' && own) { const rd = await getReader(), c = rd.read(own.blocks, { title: own.title, from: own.from, rooms: 8 }); if (no === visitNo) { kept('last', id); raise(c, null); } return; }
    const d = await demo(id, f => { if (no === visitNo) built(0.1 + f * 0.7); }), light = d.light ? await loadLight(d.light) : null; built(0.95); if (no === visitNo) { kept('last', id); raise(d.chapter, light); }
  } catch (e) { if (no !== visitNo) return; if (id === 'own') { own = null; saveOwn(null); void open(DEMOS[0].id); } else { if (ready) setAt('load'); trouble(navigator.onLine === false ? 'You are offline, so this palace could not arrive.' : 'That palace did not arrive.', () => void open(id)); } }
}
function raise(c: Chapter, light: Awaited<ReturnType<typeof loadLight>> | null) {
  stage.sink(); stage.build(c); night(false); cur = -1; only = null; seed++; busy = false; shown = -2; door.a = door.v = door.goal = 0; el.end.hidden = true; hush();
  rig.outside(); map.draw(stage); furnished = stage.furnish(); if (light) stage.useLight(light); else void stage.light(clamp(cores - 1, 1, 8), () => {});
  R.resetExposure(); ready = true; built(1); kept('seen', '1');
  requestAnimationFrame(() => { if (skip) { skip = false; setAt('walk'); start(stage.spots.find(k => k.room === +(Q.get('room') ?? 0)) ?? stage.spots[0]); } else { setAt('out'); if (location.hash === '#bring') { history.replaceState(null, '', location.pathname + location.search); openBring(); } } });
}

// ---------- your own chapter ----------
const bring = { msg: $('#bring .msg'), text: $<HTMLTextAreaElement>('#bring textarea'), wings: $('#bring .wings'), go: $<HTMLButtonElement>('#raise'), file: $<HTMLInputElement>('#drop input'), drop: $('#drop') };
let draft: Own | null = null;
function openBring() { bring.msg.textContent = ''; bring.go.disabled = bring.text.value.trim().length < 80; const l = $<HTMLButtonElement>('#lastown'); l.hidden = !own; l.textContent = own ? `Reopen ${own.title || 'your last chapter'}` : ''; l.onclick = () => { el.bring.close(); setAt('load'); void open('own'); }; bring.wings.innerHTML = ''; draft = null; el.bring.showModal(); void getReader().catch(() => {}); }
async function consider(get: () => Promise<Own['blocks']> | Own['blocks'], title?: string) {
  bring.msg.textContent = 'Reading…'; el.bring.classList.add('busy'); bring.wings.innerHTML = ''; draft = null;
  try {
    const blocks = await get(), rd = await getReader(), all = rd.read(blocks, { title, rooms: 1e4 }), n = all.rooms.length;
    if (!n || all.rooms.reduce((a, r) => a + r.facts.length, 0) < 3) throw new Error('There is not enough here to build with. Try a few paragraphs of a textbook.');
    draft = { title: title ?? all.title, blocks, from: 0 }; bring.msg.textContent = '';
    if (n > 8) { // A long text becomes several wings of eight rooms.
      for (let i = 0; i < n; i += 8) { const b = document.createElement('button'); b.type = 'button'; b.textContent = all.rooms[i].title; b.setAttribute('aria-pressed', String(i === 0)); b.onclick = () => { draft!.from = i; bring.wings.querySelectorAll('button').forEach(k => k.setAttribute('aria-pressed', String(k === b))); }; bring.wings.append(b); if (i > 180) break; }
    } else if (bring.file.files?.length) build();
  } catch (e) { bring.msg.textContent = (e as Error).message || 'That file could not be read.'; }
  bring.file.value = ''; el.bring.classList.remove('busy'); bring.go.disabled = !draft && bring.text.value.trim().length < 80;
}
function build() { if (!draft) return; own = draft; saveOwn(own); el.bring.close(); picked = ''; setAt('load'); void open('own'); }
bring.go.onclick = async () => { if (!draft) { const t = bring.text.value; if (t.trim().length < 80) { bring.msg.textContent = 'Paste at least a few sentences, or choose a file.'; return; } await consider(() => openText(t)); if (draft && !bring.wings.childElementCount) build(); } else build(); };
bring.text.oninput = () => { bring.go.disabled = bring.text.value.trim().length < 80; draft = null; bring.wings.innerHTML = ''; bring.msg.textContent = ''; };
bring.file.onchange = () => { const f = bring.file.files?.[0]; if (f) void consider(() => openFile(f)); };
window.addEventListener('dragover', e => { e.preventDefault(); if (!el.bring.open && at !== 'load') openBring(); bring.drop.classList.add('over'); }); window.addEventListener('dragleave', () => bring.drop.classList.remove('over'));
window.addEventListener('drop', e => { e.preventDefault(); bring.drop.classList.remove('over'); const f = e.dataTransfer?.files[0]; if (f) void consider(() => openFile(f)).then(() => { if (draft && !bring.wings.childElementCount) build(); }); });

// ---------- day ----------
function enter() {
  if (busy || at !== 'out') return; busy = true; setAt('walk'); snd.door(); door.goal = 1.62;
  const r = stage.palace.rooms[0], P = (x: number, y: number, z: number): V3 => xform(r.m, [x, y, z]), D = r.plan.d / 2;
  rig.fly([{ eye: P(1.5, 2.6, D + 11), at: P(0, 1.8, D) }, { eye: P(0, 1.65, D + 4), at: P(0, 1.55, D - 2) }, { eye: P(0, 1.6, D - 0.7), at: P(0, 1.3, D - 5) }], 5.2, () => { const p = P(0, 0, D - 0.7); rig.land(p[0], p[2], P(0, 1.3, D - 5)); busy = false; visit(stage.spots[0]); });
}
/** Why this statue stands for this word, when that is not plain to see. */
function why(s: Spot): Node[] {
  const h = s.fact.hint, near = (a: string, b: string) => { a = a.toLowerCase(); b = b.toLowerCase(); return a.startsWith(b.slice(0, 4)) || b.startsWith(a.slice(0, 4)); }, one = (o: string, w: string, sounds: boolean) => { const b = document.createElement('b'), i = document.createElement('i'); b.textContent = o; i.textContent = w.toLowerCase(); const e = document.createElement('span'); e.append(b, sounds ? ' sounds like ' : ' for ', i); return e; };
  const out: Node[] = []; if (h.word && !near(h.main, h.word)) out.push(one(h.main, h.word, false)); if (h.aid && !near(h.aid.obj, h.aid.word)) out.push(one(h.aid.obj, h.aid.word, h.aid.via === 'sounds')); return out;
}
function say(s: Spot, hidden = false) {
  el.sayH.textContent = hidden ? '' : s.fact.term; el.sayH.hidden = hidden; el.sayP.replaceChildren(...blank(s.fact).map(p => { if (!p.gap) return document.createTextNode(p.t); const m = document.createElement(hidden ? 'span' : 'mark'); if (hidden) { m.className = 'gap'; m.setAttribute('aria-label', 'blank'); } else m.textContent = p.t; return m; }));
  el.why.replaceChildren(...(hidden ? [] : why(s))); el.say.classList.add('on'); document.documentElement.style.setProperty('--sayh', el.say.offsetHeight + 'px');
}
function hush() { el.say.classList.remove('on'); clearTags(); el.nudge.classList.remove('on'); el.sky.classList.remove('call'); clearTimeout(auto); }
function visit(s: Spot) {
  hush(); cur = s.n; steps(); snd.start();
  rig.go(s, () => { if (stage.night) { if (s.got === null) ask(s); else { say(s); steps(true); } } else arrive(s); });
}
/** The first time only: how to look and how to go on, in this device's own words. */
let taught = !!kept('taught');
function teach() { if (taught) return; const h = $('#hand'); h.classList.add('on'); body.classList.add('new'); }
function learnt() { if (taught) return; taught = true; kept('taught', '1'); $('#hand').classList.remove('on'); setTimeout(() => body.classList.remove('new'), 6000); }
function arrive(s: Spot) { s.learned = true; say(s); if (s.n < 3) teach(); stage.touch(s, 0.7); snd.touch(s.n); if (stage.spots.every(k => k.learned)) sunset(); }
function sunset() { el.sky.classList.add('call'); if (cur === stage.spots.length - 1) { clearTimeout(auto); auto = window.setTimeout(() => { hush(); el.nudge.textContent = 'Pull the sun down.'; el.nudge.classList.add('on'); el.sky.classList.add('call'); }, 4200); } }
function steps(on = !stage.night) { const i = cur, n = stage.spots.length; el.step.style.display = on ? 'flex' : ''; el.back.disabled = i <= 0 || stage.night; el.next.disabled = !stage.night && i >= n - 1; }
el.next.onclick = () => { if (cur > 0) learnt(); if (stage.night) onward(); else if (cur < stage.spots.length - 1) visit(stage.spots[cur + 1]); };
el.back.onclick = () => { if (cur > 0) visit(stage.spots[cur - 1]); };

// ---------- the sun ----------
let pull = 0, pulling = false, pullV = 0;
function night(on: boolean) { stage.setLight(on ? 1 : 0); body.toggleAttribute('data-night', on); snd.setNight(on); el.sky.setAttribute('aria-valuenow', on ? '1' : '0'); dusk = duskGo = 0; pull = on ? 1 : 0; }
el.sky.onpointerdown = e => { if (busy) return; snd.start(); pulling = true; el.sky.setPointerCapture(e.pointerId); e.preventDefault(); };
el.sky.onpointermove = e => { if (!pulling) return; const b = el.sky.getBoundingClientRect(); pull = clamp((e.clientY - b.top - 28) / (b.height - 56), 0, 1); };
el.sky.onpointerup = el.sky.onpointercancel = () => { if (!pulling) return; pulling = false; turn(stage.night ? pull > 0.5 : pull > 0.45); };
el.sky.onclick = () => { if (Math.abs(pull - (stage.night ? 1 : 0)) < 0.12) turn(!stage.night); };
el.sky.onkeydown = e => { if (/^(?:Arrow(?:Up|Down|Left|Right)|Enter| )$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); turn(!stage.night); } };
function turn(on: boolean) {
  if (on === stage.night || busy) return; busy = true; hush();
  const go = () => { rig.cut(() => { void furnished.then(() => { if (on) { only = null; stage.coverAll(); night(true); } else { for (const s of stage.spots) { s.want = 0; stage.uncover(s, true); } night(false); } R.resetExposure(); start(on ? stage.spots[0] : stage.spots[Math.max(0, cur)]); }); }); };
  if (on && !calm) { duskGo = 1; setTimeout(go, 1500); } else go();
}
/** Begins again from the doorway of a room. */
function start(s: Spot) { const r = stage.palace.route, i = r.findIndex(p => p.room === s.room), p = r[i].p, n = r[Math.min(r.length - 1, i + 2)].p; rig.land(p[0], p[2], [n[0], n[1] + 1.4, n[2]]); shown = -2; busy = false; visit(s); }

// ---------- night ----------
function ask(s: Spot) {
  say(s, true); steps(false); let first = true;
  const all = tagsFor(s, stage.spots, seed); clearTags();
  all.forEach((t, i) => {
    const b = document.createElement('button'); b.textContent = t; b.dataset.key = String(i + 1); el.tags.append(b); const tilt = (i % 2 ? 1 : -1) * (1.5 + i);
    if (!calm) b.animate([{ transform: `translateY(-70vh) rotate(${tilt * 7}deg)` }, { transform: `translateY(14px) rotate(${-tilt}deg)`, offset: 0.62, easing: 'ease-in-out' }, { transform: `translateY(-5px) rotate(${tilt * 0.6}deg)`, offset: 0.82, easing: 'ease-in-out' }, { transform: `rotate(${tilt * 0.4}deg)` }], { duration: 820, delay: i * 80, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'both' });
    b.onclick = () => {
      if (s.got !== null || b.disabled) return;
      if (t === s.fact.term) { fly(b, s); settle(s, first); }
      else { first = false; b.disabled = true; snd.drop(); stage.touch(s, 0.35); b.animate([{ transform: 'none' }, { transform: `translate(${tilt * 4}px, -26px) rotate(${tilt * 3}deg)`, offset: 0.2, easing: 'cubic-bezier(.5,0,1,.6)' }, { transform: `translate(${tilt * 26}px, 110vh) rotate(${tilt * 26}deg)` }], { duration: calm ? 1 : 900, fill: 'forwards' }); }
    };
  });
}
function fly(b: HTMLElement, s: Spot) { const p = project(rig.g.spots[s.n].pos, s.size * 0.5), r = b.getBoundingClientRect(); b.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${p[0] - r.x - r.width / 2}px, ${p[1] - r.y - r.height / 2}px) scale(.3)`, opacity: 0 }], { duration: calm ? 1 : 420, easing: 'cubic-bezier(.5,-.3,.8,.6)', fill: 'forwards' }); }
function clearTags() { el.tags.replaceChildren(); }
function settle(s: Spot, right: boolean) {
  s.got = right; stage.uncover(s, calm); snd.cloth(); if (right) { s.want = 1; if (phone) navigator.vibrate?.(18); snd.lamp(stage.spots.filter(k => k.want).length); }
  window.setTimeout(() => { if (cur !== s.n || !stage.night) return; clearTags(); say(s); stage.touch(s); steps(true); if (right) auto = window.setTimeout(onward, 2600); }, calm ? 50 : 480);
}
function onward() { clearTimeout(auto); const L = only ?? stage.spots, s = L.find(k => k.n > cur && k.got === null) ?? L.find(k => k.got === null); if (s) { if (only && Math.abs(s.room - rig.room) > 1) { hush(); busy = true; rig.cut(() => start(s)); } else visit(s); } else finish(); }
function finish() {
  hush(); busy = true; cur = -1; const lit = stage.spots.filter(s => s.want).length, n = stage.spots.length;
  rig.cut(() => { rig.outside(true); stage.float(lit); for (const r of stage.palace.rooms) stage.stale(r.i); R.resetExposure(); setAt('end'); el.step.style.display = 'none'; $('#end strong').textContent = String(lit); $('#end .count span').textContent = lit === n ? 'lamps lit. Every single one.' : `of ${n} lamps lit.`; $('#relight').hidden = lit === n; el.end.hidden = false; busy = false; for (let i = 0; i < Math.min(lit, 12); i++) setTimeout(() => snd.lamp(i), 2200 + i * 160); });
}
$('#relight').onclick = () => { if (busy) return; busy = true; only = stage.spots.filter(s => !s.want); seed++; rig.cut(() => { stage.sink(); stage.coverAll(only!); el.end.hidden = true; setAt('walk'); start(only![0]); }); };
$('#another').onclick = $('#home').onclick = () => { if (at === 'out' || at === 'load') { location.href = './'; return; } if (busy) return; busy = true; hush(); rig.cut(() => { stage.sink(); el.end.hidden = true; for (const s of stage.spots) { s.want = s.lit = 0; s.learned = false; stage.uncover(s, true); } night(false); door.a = door.v = door.goal = 0; rig.outside(); R.resetExposure(); cur = -1; busy = false; setAt('out'); }); };

// ---------- hands ----------
function project(p: V3, up = 0): [number, number, number] { const m = R.matrices(rig.view(), innerWidth / innerHeight).vp, x = p[0], y = p[1] + up, z = p[2], w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * innerWidth, (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * innerHeight, w]; }
function under(x: number, y: number): Spot | null {
  let b: Spot | null = null, v = 1e9; for (const s of stage.spots) { if (s.room !== rig.room) continue; const p = project(s.pos, s.size * 0.5); if (p[2] < 0.4 || p[2] > 16) continue; const r = Math.max(30, (s.size * 0.62 * innerHeight) / (p[2] * 2 * Math.tan(rig.fov / 2))), d = Math.hypot(p[0] - x, p[1] - y); if (d < r && p[2] < v) { v = p[2]; b = s; } } return b;
}
function floor(x: number, y: number): [number, number] | null {
  const v = rig.view(), f = Math.tan(v.fov / 2), a = innerWidth / innerHeight, d: V3 = [v.at[0] - v.eye[0], v.at[1] - v.eye[1], v.at[2] - v.eye[2]], h = Math.hypot(d[0], d[2]), rx: V3 = [-d[2] / h, 0, d[0] / h], u: V3 = [rx[1] * d[2] - rx[2] * d[1], rx[2] * d[0] - rx[0] * d[2], rx[0] * d[1] - rx[1] * d[0]], nx = ((x / innerWidth) * 2 - 1) * f * a, ny = (1 - (y / innerHeight) * 2) * f, r = [0, 1, 2].map(i => d[i] + rx[i] * nx + u[i] * ny); const L = Math.hypot(...r), g = stage.ground;
  for (let t = 0.6; t < 24; t += 0.08) { const px = v.eye[0] + (r[0] / L) * t, py = v.eye[1] + (r[1] / L) * t, pz = v.eye[2] + (r[2] / L) * t; if (g.roomAt(px, pz) < 0) return null; if (py <= g.height(px, pz)) { for (let b = 0; b < 1.6; b += 0.1) { const qx = px - (r[0] / L) * b, qz = pz - (r[2] / L) * b; if (g.ok(qx, qz)) return [qx, qz]; } return null; } } return null;
}
let down: { x: number; y: number; t: number; far: number; id: number } | null = null;
el.c.onpointerdown = e => { if (down) return; el.c.setPointerCapture(e.pointerId); down = { x: e.clientX, y: e.clientY, t: performance.now(), far: 0, id: e.pointerId }; snd.start(); if (at === 'walk') rig.held = true; if (at === 'out') { door.hold = true; door.goal = 0.16; } };
el.c.onpointermove = e => {
  rig.point((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  if (!down || down.id !== e.pointerId) { if (at === 'walk' && e.pointerType === 'mouse') el.c.classList.toggle('hot', !!under(e.clientX, e.clientY)); return; }
  const dx = e.clientX - down.x, dy = e.clientY - down.y; down.far += Math.hypot(dx, dy); if (at === 'walk') { down.x = e.clientX; down.y = e.clientY; if (down.far > 5) rig.drag(dx, dy); if (down.far > 60) learnt(); } else if (at === 'out') { door.goal = clamp(0.16 + Math.hypot(dx, dy) / 260, 0, 1.3); if (door.goal > 0.75) enter(); }
};
el.c.onpointerup = el.c.onpointercancel = e => {
  if (!down || down.id !== e.pointerId) return; const d = down; down = null; rig.held = false; const tap = e.type === 'pointerup' && d.far < 9 && performance.now() - d.t < 600;
  if (at === 'out') { door.hold = false; if (tap) enter(); else door.goal = 0; return; }
  if (at !== 'walk' || !tap || busy || rig.mode === 'fly') return;
  const s = under(e.clientX, e.clientY);
  if (s) { if (s.n !== cur || (rig.moving && s.n !== cur)) visit(s); else if (rig.moving) return; else if (stage.night && s.got === null) { snd.touch(s.n); if (el.tags.childElementCount) settle(s, false); else ask(s); } else { stage.touch(s); snd.touch(s.n); say(s); } return; }
  const p = floor(e.clientX, e.clientY); if (p) { if (!stage.night) hush(); else { el.say.classList.remove('on'); clearTags(); } rig.goto(p[0], p[1], null); }
};
const KEYS: Record<string, string> = { ArrowUp: 'f', w: 'f', ArrowDown: 'b', s: 'b', a: 'l', d: 'r' };
window.addEventListener('keydown', e => {
  if (e.target instanceof HTMLTextAreaElement || el.bring.open || el.about.open || e.metaKey || e.ctrlKey) return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'm') { $('#hush').click(); return; } if (k === '?') { $('#how').click(); return; }
  if (at === 'out' && (k === 'Enter' || k === ' ') && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); snd.start(); enter(); return; } if (at !== 'walk' || busy) return;
  if (KEYS[k]) { e.preventDefault(); rig.key(KEYS[k], true); } else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); rig.key(k, true); } else if (k === 'n') turn(!stage.night); else if (k === 'Backspace') { e.preventDefault(); if (!el.back.disabled) el.back.click(); } else if (/^[1-4]$/.test(k)) (el.tags.children[+k - 1] as HTMLElement | undefined)?.click(); else if ((k === 'Enter' || k === ' ') && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); if (!el.next.disabled && el.step.style.display !== '') el.next.click(); }
});
window.addEventListener('keyup', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; rig.key(KEYS[k] ?? k, false); }); window.addEventListener('blur', () => { for (const k of ['f', 'b', 'l', 'r', 'ArrowLeft', 'ArrowRight']) rig.key(k, false); });
$('#hush').onclick = () => { const on = snd.toggle(); $('#hush').setAttribute('aria-pressed', String(on)); if (on) snd.touch(3); };
$('#how').onclick = () => el.about.showModal(); for (const d of [el.bring, el.about]) d.addEventListener('click', e => { if (e.target === d) d.close(); });
rig.onFoot = () => snd.foot();
// Laptop: the wheel walks.
let roll = 0; el.c.addEventListener('wheel', e => { e.preventDefault(); if (at === 'out' && e.deltaY > 0) { enter(); return; } if (at !== 'walk' || busy || rig.mode === 'fly') return; roll = clamp(roll + e.deltaY / 420, -0.55, 0.55); learnt(); }, { passive: false });
// Phone: the caption is a card you can throw left for the next statue, or right for the last one.
let card: { x: number; id: number } | null = null, cardX = 0, cardV = 0;
el.say.onpointerdown = e => { if (busy) return; card = { x: e.clientX, id: e.pointerId }; el.say.setPointerCapture(e.pointerId); };
el.say.onpointermove = e => { if (card?.id === e.pointerId) { const d = e.clientX - card.x, stuck = (d < 0 && el.next.disabled) || (d > 0 && el.back.disabled) || (stage.night && stage.spots[cur]?.got === null); cardX = stuck ? d * 0.18 : d; } };
el.say.onpointerup = el.say.onpointercancel = e => { if (card?.id !== e.pointerId) return; card = null; if (cardX < -70) el.next.click(); else if (cardX > 70) el.back.click(); };
el.c.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; setAt('load'); trouble('The lights went out. Your device took its graphics back.', () => location.reload()); });

// ---------- the folded-away page ----------
$('.shapes').innerHTML = Object.values(SHAPES).map(([t, c, i]) => `<figure style="--c:${c}">${icon(i)}<figcaption>${t}</figcaption></figure>`).join('');

// ---------- every frame ----------
let last = 0, k = 1, slow = 1 / 60, frames = 0, top = 1, calmFor = 0; const size = () => R.resize(innerWidth, innerHeight, devicePixelRatio || 1, k); window.addEventListener('resize', () => { size(); if (rig.mode === 'out' && ready && !busy) rig.outside(at === 'end'); }); size();
function tick(now: number) {
  requestAnimationFrame(tick); if (document.hidden || el.about.open) { last = now; return; } const raw = (now - last) / 1000; last = now; if (!ready) return; const dt = clamp(raw, 0.001, 0.05);
  frame(dt);
  // Trade sharpness for smoothness: hold the screen's own pace, and try for more detail only after a long calm stretch.
  if (Q.has('fixed') || raw > 0.4 || el.bring.open) return;
  slow += (raw - slow) * 0.08; if (++frames < 24) return;
  if (slow > 0.0185 && k > 0.4) { top = k * 0.97; k = Math.max(0.4, k * clamp(0.0165 / slow, 0.72, 0.92)); size(); frames = 0; calmFor = 0; }
  else if (slow < 0.0175 && k < Math.min(1, top) && ++calmFor > 420) { k = Math.min(1, top, k * 1.08); size(); frames = calmFor = 0; }
}
function frame(dt: number) {
  door.v += ((door.goal - door.a) * 26 - door.v * 6.5) * dt; door.a = clamp(door.a + door.v * dt, 0, 1.72); if (Math.abs(door.v) > 1e-4) stage.setDoor(door.a);
  for (const [n, s] of [['ArrowLeft', -1], ['ArrowRight', 1]] as const) if (rig.has(n)) rig.drag(-s * dt * innerHeight * 0.95, 0);
  if (Math.abs(roll) > 0.01) { rig.key('f', roll < 0); rig.key('b', roll > 0); roll -= Math.sign(roll) * Math.min(Math.abs(roll), dt); if (Math.abs(roll) <= 0.01) { rig.key('f', false); rig.key('b', false); } }
  if (!card) { cardV += (-cardX * 190 - cardV * 15) * dt; cardX += cardV * dt; } if (card || Math.abs(cardX) + Math.abs(cardV) > 0.05) el.say.style.transform = `translateX(${cardX.toFixed(1)}px) rotate(${(cardX * 0.012).toFixed(2)}deg)`;
  rig.step(dt); const inn = rig.mode === 'walk' || at === 'walk';
  if (rig.room !== shown && rig.mode === 'walk' && rig.room >= 0) { shown = rig.room; const r = stage.chapter.rooms[rig.room]; el.room.textContent = r.title; if (!stage.night) { el.room.classList.add('on'); clearTimeout(roomT); roomT = window.setTimeout(() => el.room.classList.remove('on'), 2300); } }
  if (duskGo) { dusk = Math.min(0.49, dusk + dt * 0.34); stage.setLight(dusk); }
  if (!pulling) { const g = duskGo || stage.night ? 1 : 0; pullV += ((g - pull) * 170 - pullV * 15) * dt; pull += pullV * dt; } else pullV = 0; el.sun.style.transform = `translateY(${(pull * (el.sky.clientHeight - 56)).toFixed(1)}px)`;
  if (el.nudge.classList.contains('on') && (pulling || rig.moving)) el.nudge.classList.remove('on');
  stage.step(dt, rig.room); if (inn && !duskGo && rig.room >= 0) stage.reflect(rig.room); if (inn) map.step(stage, rig.eye[0], rig.eye[2], rig.yaw, rig.room); snd.step(dt);
  stage.frame(rig.view(), rig.room, dt, { fade: rig.fade, all: at === 'end' });
}
let roomT = 0;
if (Q.has('debug')) Object.assign(window, { palace: { stage, rig, R, frame, visit, turn, finish, enter, ask, settle, open, raise, size, get cur() { return cur; }, get at() { return at; }, furnished: () => furnished, where: (i: number) => project(stage.spots[i].pos, stage.spots[i].size * 0.5) } });
body.classList.toggle('mouse', mouse); const first = Q.get('chapter') ?? kept('last') ?? DEMOS[0].id; shelf(); void open(first === 'own' && !own ? DEMOS[0].id : first); if (!Q.has('still')) requestAnimationFrame(tick);
