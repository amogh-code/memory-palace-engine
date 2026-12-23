/** Walks the real page in a headless browser and takes pictures: node tools/visit.mjs WxH out-prefix step... Steps: out in go:N dusk ask:N right:N wrong peek end wait:S shot:name ev:js */
import { chromium } from 'playwright-core';
const [wh, pre, ...steps] = process.argv.slice(2), [w, h] = wh.split('x').map(Number), phone = w < 600, base = process.env.BASE ?? 'http://localhost:5199/play.html';
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
p.on('console', m => { const t = m.text(); if (!/GPU stall|Automatic fallback|vite|ERR_TUNNEL|software/i.test(t)) console.log('page:', t.slice(0, 600)); }); p.on('pageerror', e => console.log('error:', e.stack?.slice(0, 900)));
await p.goto(`${base}?debug&still&fixed&chapter=${process.env.CH ?? 'volcanoes'}&q=${process.env.Q ?? 'medium'}`); await p.waitForFunction('window.palace && palace.at === "out"', null, { timeout: 60000 }); await p.evaluate('palace.furnished()');
// The page's own loop is stopped, so time moves only when asked to: run(seconds) at 20 steps a second, drawing only the last one.
const run = s => p.evaluate(async s => { const g = palace.stage, f = g.R.frame; g.R.frame = () => {}; const cap = g.R.captureRoom; g.R.captureRoom = () => {}; for (let i = 0; i < s * 20; i++) { palace.frame(0.05); if (i % 10 === 0) await new Promise(r => setTimeout(r)); } g.R.frame = f; g.R.captureRoom = cap; }, s);
for (const st of steps) {
  const [k, v] = [st.split(':')[0], st.slice(st.indexOf(':') + 1)];
  if (k === 'in') { await p.evaluate('palace.enter()'); await run(12); }
  else if (k === 'go') { await p.evaluate(`palace.visit(palace.stage.spots[${v}])`); await run(14); }
  else if (k === 'dusk') { await p.evaluate('palace.turn(true)'); await run(1.6); await p.waitForTimeout(1600); await run(1); await p.waitForTimeout(100); await run(12); }
  else if (k === 'right') { await p.evaluate('palace.settle(palace.stage.spots[palace.cur], true)'); await run(+v || 2); await p.waitForTimeout(520); }
  else if (k === 'end') { await p.evaluate(n => { palace.stage.spots.forEach((s, i) => { s.got = i % n !== 0; s.want = +s.got; s.lit = s.want; palace.stage.uncover(s, true); }); palace.finish(); }, +v || 5); await run(6); await p.waitForTimeout(3700); }
  else if (k === 'run') await run(+v); else if (k === 'wait') await p.waitForTimeout(v * 1000); else if (k === 'ev') console.log(JSON.stringify(await p.evaluate(v)));
  else if (k === 'shot') { const t = Date.now(); await p.evaluate(() => { for (let i = 0; i < 2; i++) { const g = palace.stage; g.R.resetExposure(); palace.frame(0.05); } g: ; }); await p.screenshot({ path: `${pre}-${v}.jpg`, type: 'jpeg', quality: 88 }); console.log(v, Date.now() - t, 'ms', await p.evaluate('[palace.R.gl.getError(), palace.rig.room, palace.R.drawn]')); }
}
await b.close();
