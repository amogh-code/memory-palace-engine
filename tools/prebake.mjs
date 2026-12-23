/** Writes public/demo/*.json and *.light. Needs the dev server: npm run dev, then node tools/prebake.mjs [rays] [names] */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const rays = +(process.argv[2] ?? 384), names = process.argv.slice(3); if (!names.length) names.push('volcanoes', 'heart', 'revolution');
mkdirSync('public/demo', { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] }), p = await b.newPage();
p.on('pageerror', e => console.log('error:', e.message)); await p.goto((process.env.BASE ?? 'http://localhost:5199/') + 'dev.html'); await p.waitForFunction('window.ready');
for (const n of names) { const t = Date.now(), r = await p.evaluate(([m, s]) => window.prebake(m, s), [readFileSync(`src/demo/${n}.md`, 'utf8'), [Math.round(rays / 4), rays]]), l = Buffer.from(r.light, 'base64'); writeFileSync(`public/demo/${n}.json`, r.chapter); writeFileSync(`public/demo/${n}.light`, l); console.log(n, r.W, r.H, (l.length / 1024).toFixed(0) + ' KB', ((Date.now() - t) / 1000).toFixed(0) + ' s'); }
await b.close();
