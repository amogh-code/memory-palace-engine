/** Every section of a page on one contact sheet: node tools/look.mjs page.html WxH out.jpg [script] */
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
const [page, wh, out, js] = process.argv.slice(2), [w, h] = wh.split('x').map(Number), phone = w < 900, tmp = `/tmp/look-${process.pid}`;
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone });
p.on('pageerror', e => console.log('error:', e.message)); p.on('console', m => m.type() === 'error' && !/tunnel|ERR_/i.test(m.text()) && console.log('page:', m.text().slice(0, 200)));
await p.goto((process.env.BASE ?? 'http://localhost:5199/') + page); await p.waitForTimeout(1500);
const n = await p.evaluate(() => { window.S = [...document.querySelectorAll('header.wall, section')]; return S.length; });
let k = 0; const H = []; for (let i = 0; i < n; i++) { const tall = await p.evaluate(i => { scrollTo({ top: S[i].offsetTop, behavior: 'instant' }); return S[i].offsetHeight; }, i); H.push(tall); await p.waitForTimeout(700); if (js && i === +(process.env.AT ?? 0)) { console.log(await p.evaluate(js)); await p.waitForTimeout(1200); } await p.screenshot({ path: `${tmp}-${String(k++).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 85 }); }
console.log(wh, 'sections', H.join(' '), 'wide', await p.evaluate(w => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - w, w)); await b.close();
const cols = phone ? Math.min(k, 6) : 3, rows = Math.ceil(k / cols); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${tmp}-%02d.jpg`, '-vf', `scale=${phone ? 300 : 640}:-1,tile=${cols}x${rows}:padding=6`, '-frames:v', '1', out]);
