import page from '../demo/volcanoes.md?raw';
import { $, calm, clamp, hold, spring } from './site';

// The left side is the real chapter the palace on the right was built from.
const text = $('.text');
for (const line of page.split('\n').filter(l => l.trim())) {
  const h = /^#+ (.*)/.exec(line), e = document.createElement(h ? 'h3' : 'p');
  (h ? h[1] : line).split('**').forEach((s, i) => { if (i % 2) { const b = document.createElement('b'); b.textContent = s; e.append(b); } else e.append(s); });
  text.append(e);
}

const both = $('.both'), edge = $('.edge');
const line = spring(50, x => { both.style.setProperty('--e', x.toFixed(2) + '%'); edge.setAttribute('aria-valuenow', String(Math.round(100 - x))); }, 150, 16);
let grip = 0, first = true;
hold(edge, { down: () => { first = true; }, move: x => { const w = both.clientWidth; if (first) { grip = x - (line.x / 100) * w; first = false; } line.set(clamp(((x - grip) / w) * 100, 4, 96)); } });
edge.addEventListener('keydown', e => { const d = { ArrowLeft: -8, ArrowRight: 8, ArrowUp: -8, ArrowDown: 8, Home: -100, End: 100 }[e.key]; if (!d) return; e.preventDefault(); line.to(clamp(line.goal + d, 4, 96)); });
if (!calm) { line.set(96); setTimeout(() => { if (!edge.classList.contains('held')) line.to(innerWidth < 720 ? 42 : 46); }, 500); }
