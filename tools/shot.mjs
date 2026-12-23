/** Drives the test bench in a headless browser: node tools/shot.mjs plan.json */
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
const plan = JSON.parse(readFileSync(process.argv[2], 'utf8'));
// V(k): the view from just inside room k's door. S(k,j): standing at station j.
const LIB = `const up=(p,h=1.62)=>[p[0],p[1]+h,p[2]]; const V=k=>{const r=i.route.filter(q=>q.room===k),a=r[0].p,b=r[r.length-1].p; const z=[a[0],a[1]+1.75,a[2]]; return {eye:z,at:[b[0]*.7+a[0]*.3,(b[1]+a[1])/2+1.5,b[2]*.7+a[2]*.3],fov:1.2}}; const S=(k,j)=>({eye:up(i.rooms[k].st[j][0]),at:up(i.rooms[k].st[j][1],.5),fov:1.05});`;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: plan.w ?? 960, height: plan.h ?? 540 } });
p.on('console', m => { const t = m.text(); if (!/GPU stall|Automatic fallback|vite/.test(t)) console.log('page:', t.slice(0, 1500)); });
p.on('pageerror', e => console.log('error:', e.message.slice(0, 1500)));
await p.goto('http://localhost:5199/dev.html'); await p.waitForFunction('window.ready', null, { timeout: 30000 });
const t = Date.now();
const info = await p.evaluate(([s, seed, steps, q]) => window.build(s, seed, steps, q), [plan.rooms, plan.seed ?? 'a', plan.steps ?? [], plan.q ?? 'medium']);
writeFileSync('/tmp/w/info.json', JSON.stringify(info));
console.log('built', Date.now() - t, JSON.stringify({ tris: info.tris, W: info.W, H: info.H, used: info.used, ms: info.ms }));
for (const s of plan.shots) {
  const t1 = Date.now();
  const v = typeof s.view === 'string' ? new Function('i', LIB + 'return ' + s.view)(info) : s.view;
  const o = s.o ?? {}; if (o.plane === undefined && /^[VS]\((\d+)/.test(s.view)) o.plane = info.rooms[+/\d+/.exec(s.view)[0]].y;
  const r = await p.evaluate(([v, o]) => window.shot(v, o), [v, o]);
  writeFileSync(`shots/${s.name}.jpg`, Buffer.from(r.url.split(',')[1], 'base64')); console.log(s.name, 'gl', r.e, Date.now() - t1, 'ms');
}
await b.close();
