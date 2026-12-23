/** Pictures of a plain page: node tools/page.mjs url WxH out.jpg [full] [script to run first] */
import { chromium } from 'playwright-core';
const [url, wh, out, full, js] = process.argv.slice(2), [w, h] = wh.split('x').map(Number), phone = w < 600;
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone });
p.on('pageerror', e => console.log('error:', e.message)); p.on('console', m => m.type() === 'error' && console.log('page:', m.text().slice(0, 200)));
await p.goto(url); await p.waitForTimeout(2500); if (js) { console.log(await p.evaluate(js)); await p.waitForTimeout(1200); }
console.log('wide:', await p.evaluate('document.documentElement.scrollWidth - innerWidth')); await p.screenshot({ path: out, type: 'jpeg', quality: 85, fullPage: full === 'full' }); await b.close();
