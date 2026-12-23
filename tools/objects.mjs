/** Contact sheets of every sculpture: node tools/objects.mjs [per-sheet] [names,comma,separated] */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const per = +(process.argv[2] ?? 40), only = process.argv[3]?.split(',');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p0 = await b.newPage({ viewport: { width: 1600, height: 1040 } }); p0.on('pageerror', e => console.log('error:', e.message.slice(0, 600)));
await p0.goto('http://localhost:5199/dev.html'); await p0.waitForFunction('window.ready && window.objects', null, { timeout: 30000 });
const names = only ?? await p0.evaluate('window.names'); console.log(names.length, 'objects');
await p0.evaluate('window.studio()');
let all = [];
for (let i = 0; i * per < names.length; i++) { const r = await p0.evaluate(([n, c]) => window.objects(n, c), [names.slice(i * per, i * per + per), only ? 5 : 8]); writeFileSync(`shots/obj${i}.jpg`, Buffer.from(r.url.split(',')[1], 'base64')); all = all.concat(r.ms); }
all.sort((a, b) => b[1] - a[1]); console.log('slowest', JSON.stringify(all.slice(0, 12)), 'mean ms', all.reduce((a, b) => a + b[1], 0) / all.length, 'mean tris', all.reduce((a, b) => a + b[2], 0) / all.length); console.log('empty', all.filter(a => a[2] < 50).map(a => a[0]));
await b.close();
