import { icon, SHAPES } from '../app/shapes';
import type { RoomKind } from '../arch/rooms';
import { $, $$, calm, clamp, hold, spring } from './site';

// The page you turn over, and the one question a list is bad at.
const sheet = $('.sheet'), faces = $$('.face'), said = $('.said'); let over = false;
const flip = spring(0, f => sheet.style.setProperty('--f', f.toFixed(4)), 90, 13);
$$('.turn').forEach(b => b.addEventListener('click', () => { over = !over; flip.to(over ? 1 : 0); faces.forEach((f, i) => { f.inert = over !== (i === 1); }); $('button', faces[over ? 1 : 0]).focus({ preventScroll: true }); }));
const picks = $$<HTMLButtonElement>('.picks .pick');
picks.forEach(b => b.addEventListener('click', () => {
  const ok = b.textContent === 'Varennes'; for (const p of picks) { p.disabled = true; p.classList.add(p.textContent === 'Varennes' ? 'yes' : 'no'); }
  said.textContent = (ok ? 'Yes, Varennes. ' : 'It was Varennes. ') + 'But what happened there? The list can’t say. Scroll down.';
}));

// The wall: each statue tells you its line.
const facts = [['Tennis Court Oath', 'In June 1789, the Third Estate swore the Tennis Court Oath.'], ['Bastille', 'In July 1789, a crowd stormed the Bastille prison.'], ['Varennes', 'In 1791, the king tried to flee and was caught at Varennes.'], ['Louis XVI', 'In 1793, Louis XVI was sent to the guillotine.'], ['Napoleon', 'In 1799, Napoleon seized power in a coup.']];
const niches = $$('.long-wall button'), fact = $('.fact');
niches.forEach((n, i) => { n.setAttribute('aria-label', facts[i][0]); n.addEventListener('click', () => { niches.forEach(k => k.classList.toggle('on', k === n)); fact.textContent = facts[i][1]; n.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest', inline: 'center' }); }); });

// Pull the sun down: the same three moments the palace has, as real pictures.
const dusk = $('.dusk'), screen = $('.screen'), orb = $('.orb'), line = $('.tell .lead'), phone = matchMedia('(max-width: 720px)');
const DAY = () => (phone.matches ? 43 : 23.7), NIGHT = () => (phone.matches ? 30 : 36), REACH = 34; let night = false, lit = false, from = 0;
const words = { day: 'By day you walk past every idea and look.', night: 'At night each one is under a sheet. So, what is it? Tap a name.', wrong: 'Not that one. It was heard almost 5,000 kilometres away.', lit: 'Krakatoa. You remembered, so its lamp stays lit.' };
const say = (s: string) => { if (line.textContent !== s) line.textContent = s; };
const dark = spring(0, n => { const k = clamp(n); dusk.style.setProperty('--n', k.toFixed(3)); dusk.style.setProperty('--c', String(k > 0.5 ? 1 : 0)); }, 60, 15);
const lamp = spring(0, l => dusk.style.setProperty('--l', clamp(l).toFixed(3)), 50, 14);
const place = spring(DAY(), y => screen.style.setProperty('--y', y.toFixed(2)));
function settle(n: boolean) {
  night = n; if (!n) { lit = false; lamp.to(0); } dark.to(n ? 1 : 0); place.to(n ? NIGHT() : DAY());
  screen.classList.toggle('nightfall', n && !lit); $$('.tags .no').forEach(b => b.classList.remove('no')); say(n ? (lit ? words.lit : words.night) : words.day);
  orb.setAttribute('aria-valuenow', n ? '1' : '0'); orb.setAttribute('aria-valuetext', n ? 'Night' : 'Day');
}
let at = 0, moved = 0;
hold(orb, {
  down: () => { from = place.x; at = NaN; moved = 0; },
  move: (_, y) => { if (Number.isNaN(at)) at = y; const d = ((y - at) / screen.clientHeight) * 100; moved = Math.max(moved, Math.abs(d)); place.set(clamp(from + d, 8, 90)); dark.set(night ? clamp(1 + d / REACH) : clamp(d / REACH)); },
  up: () => settle(moved < 1.5 ? !night : night ? dark.x > 0.65 : dark.x > 0.35),
});
orb.addEventListener('keydown', e => { if (['ArrowDown', 'ArrowRight', 'End'].includes(e.key)) settle(true); else if (['ArrowUp', 'ArrowLeft', 'Home'].includes(e.key)) settle(false); else if (e.key === 'Enter' || e.key === ' ') settle(!night); else return; e.preventDefault(); });
$$('.tags button').forEach((b, i) => b.addEventListener('click', () => { if (i !== 1) { b.classList.add('no'); say(words.wrong); return; } lit = true; screen.classList.remove('nightfall'); lamp.to(1); say(words.lit); }));
phone.addEventListener('change', () => place.set(night ? NIGHT() : DAY()));
if (!calm) { let n = 0; const nudge = new IntersectionObserver(es => { if (es[0].isIntersecting && !night && n++ < 1) { place.to(DAY() + 5); setTimeout(() => { if (!orb.classList.contains('held') && !night) place.to(DAY()); }, 420); } }, { threshold: 0.6 }); nudge.observe(screen); }

// Eight kinds of room, in the order the volcano chapter has them. Each opens that room.
const order: [RoomKind, string][] = [['kiosk', 'Kiosk'], ['stepwell', 'Stepwell'], ['garden', 'Garden'], ['mirror', 'Mirror hall'], ['rotunda', 'Round hall'], ['cascade', 'Cascade'], ['gallery', 'Long gallery'], ['hall', 'Pillared hall']];
$('.rail').innerHTML = order.map(([k, name], i) => `<a class="door" href="play.html?chapter=volcanoes&room=${i}#in"><span class="arched"><img src="./shots/room-${k}.webp" width="720" height="900" alt="" loading="lazy" decoding="async"><i class="badge" style="--k:${SHAPES[k][1]}">${icon(SHAPES[k][2])}</i></span><span><b>${SHAPES[k][0][0].toUpperCase() + SHAPES[k][0].slice(1)}</b><small>${name}</small></span></a>`).join('');
