/**
 * Walks every page at six screen sizes, then plays each toy by mouse, by real touch and by keyboard.
 * node tools/pages.mjs            (BASE=https://… for the live site)
 */
import { chromium } from 'playwright-core';
const base = process.env.BASE ?? 'http://localhost:5199/';
const PAGES = ['index.html', 'product.html', 'about.html', 'made.html'], SIZES = [[1440, 900], [1280, 680], [820, 1180], [390, 844], [360, 640], [320, 568]];
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0, good = 0; const ok = (yes, what) => { if (yes) good++; else { bad++; console.log('  FAIL', what); } };
async function open(page, w, h, touch = w < 900) {
  const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch }), p = await c.newPage(); p.errors = [];
  p.on('pageerror', e => p.errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) p.errors.push(m.text()); }); p.on('response', r => { if (r.status() >= 400) p.errors.push(r.status() + ' ' + r.url()); });
  await p.goto(base + page); await p.waitForTimeout(1300); return p;
}
const only = process.argv.slice(2);
if (!only.length || only.includes('sizes')) for (const page of PAGES) for (const [w, h] of SIZES) {
  const p = await open(page, w, h), at = `${page} ${w}x${h}`, touch = w < 900;
  const first = await p.evaluate(() => {
    const seen = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width && s.visibility !== 'hidden' && +s.opacity > 0.5 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1; };
    // Words under the credit, on the first screen.
    const zone = { l: 0, r: 214, t: innerHeight - 62, b: innerHeight }, under = []; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const n = walk.currentNode, e = n.parentElement; if (!n.textContent.trim() || !e || e.closest('script,style,noscript,.enter,[hidden],.here') || !e.closest('header,main')) continue; const r = document.createRange(); r.selectNodeContents(n); for (const q of r.getClientRects()) if (q.left < zone.r && q.right > zone.l && q.top < zone.b && q.bottom > zone.t + 4 && getComputedStyle(e).visibility !== 'hidden') { under.push(n.textContent.trim().slice(0, 30)); break; } }
    return { start: [...document.querySelectorAll('.start')].some(seen), under };
  });
  ok(first.start, at + ' Start is not on the first screen'); ok(!first.under.length, at + ' words under the credit: ' + first.under.join(' | '));
  for (let y = 0, H = await p.evaluate('document.documentElement.scrollHeight'); y < H; y += h * 0.7) { await p.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await p.waitForTimeout(140); }
  await p.waitForTimeout(500);
  await p.evaluate(async () => { document.querySelectorAll('details').forEach(d => { d.open = true; }); for (const r of document.querySelectorAll('.rail, .doors, .windows')) for (let x = 0; x < r.scrollWidth; x += 200) { r.scrollIntoView({ block: 'center', behavior: 'instant' }); r.scrollLeft = x; await new Promise(q => setTimeout(q, 60)); } }); await p.waitForTimeout(500);
  const all = await p.evaluate(async ([w, touch]) => {
    const wide = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - w, pics = [...document.images].filter(i => !i.closest('[hidden]') && !(i.complete && i.naturalWidth)).map(i => i.currentSrc || i.src), small = [], covered = [];
    for (const e of document.querySelectorAll('a[href], button, summary, input, textarea')) {
      if (e.closest('[inert], .leave') || e.tabIndex < 0 || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden' || e.disabled) continue;
      if (!e.closest('.arcade, .enter')) e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); await new Promise(r => requestAnimationFrame(r));
      if (getComputedStyle(e).visibility === 'hidden') continue;
      const r = e.getBoundingClientRect(), name = (e.getAttribute('aria-label') || e.textContent.trim() || e.className).slice(0, 28), x = Math.min(innerWidth - 2, Math.max(2, r.x + r.width / 2)), y = r.y + r.height / 2, hit = document.elementFromPoint(x, y);
      if (touch && (r.height < 43.5 || r.width < 43.5) && !e.closest('.long-wall')) small.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (!hit || !(e === hit || e.contains(hit) || hit.contains(e) && hit.closest('a,button') === e)) covered.push(`${name} by ${hit?.className || hit?.tagName}`);
    }
    return { wide, pics, small, covered };
  }, [w, touch]);
  ok(all.wide <= 0, `${at} is ${all.wide}px too wide`); ok(!all.pics.length, at + ' pictures missing: ' + all.pics.join(' ')); ok(!all.small.length, at + ' small: ' + all.small.join(' | ')); ok(!all.covered.length, at + ' covered: ' + all.covered.join(' | ')); ok(!p.errors.length, at + ' errors: ' + p.errors.join(' | '));
  await p.context().close();
}

// The toys. A finger is a real touch, sent through the browser, so the page can cancel or scroll it.
async function drag(p, from, to, touch) {
  if (!touch) { await p.mouse.move(...from); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await p.waitForTimeout(16); } await p.mouse.up(); return; }
  const c = await p.context().newCDPSession(p), send = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await send('touchStart', ...from); for (let i = 1; i <= 8; i++) { await send('touchMove', from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await p.waitForTimeout(16); } await send('touchEnd');
}
const mid = async (p, q) => { await p.locator(q).first().scrollIntoViewIfNeeded(); await p.evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center', behavior: 'instant' }), q); await p.waitForTimeout(700); const r = await p.locator(q).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
if (!only.length || only.includes('toys')) for (const [w, h, touch] of [[1440, 900, false], [390, 844, true], [320, 568, true]]) {
  const press = async (p, q, n = 0) => { const l = p.locator(q).nth(n); await l.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })); await p.waitForTimeout(500); const r = await l.boundingBox(); if (touch) await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); else await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(700); };
  const text = (p, q) => p.locator(q).first().textContent(), as = touch ? `touch ${w}` : 'mouse';
  let p = await open('product.html', w, h);
  await press(p, '.turn'); await p.waitForTimeout(600); await press(p, '.back .pick', 2); ok(/Yes, Varennes/.test(await text(p, '.said')), as + ' answers on the back of the page: ' + await text(p, '.said'));
  await press(p, '.back .turn'); ok(await p.evaluate('!document.querySelector(".face").inert'), as + ' turns the page back');
  await press(p, '.long-wall button', 2); ok(/caught at Varennes/.test(await text(p, '.fact')), as + ' touches a statue on the wall: ' + await text(p, '.fact'));
  let o = await mid(p, '.orb'); const y0 = await p.evaluate('scrollY'); await drag(p, o, [o[0], o[1] + (touch ? 170 : 220)], touch); await p.waitForTimeout(900);
  ok(await p.getAttribute('.orb', 'aria-valuetext') === 'Night', as + ' pulls the sun down'); ok(Math.abs(await p.evaluate('scrollY') - y0) < 3, as + ' the page moved under the sun');
  await press(p, '.tags button', 0); ok(/Not that one/.test(await text(p, '.tell .lead')), as + ' wrong tag'); await press(p, '.tags button', 1); ok(/lamp stays lit/.test(await text(p, '.tell .lead')), as + ' right tag: ' + await text(p, '.tell .lead'));
  o = await mid(p, '.orb'); await drag(p, o, [o[0], o[1] - 150], touch); await p.waitForTimeout(900); ok(await p.getAttribute('.orb', 'aria-valuetext') === 'Day', as + ' brings the day back'); ok(!p.errors.length, as + ' ' + p.errors); await p.context().close();

  p = await open('about.html', w, h); await p.waitForTimeout(1500); let r = await p.locator('.edge svg').boundingBox(); o = [r.x + r.width / 2, r.y + r.height / 2]; const v0 = +(await p.getAttribute('.edge', 'aria-valuenow')); await drag(p, o, [w * 0.12, o[1]], touch); await p.waitForTimeout(1200); const v1 = +(await p.getAttribute('.edge', 'aria-valuenow')); ok(v1 > v0 + 15, `${as} drags the page into a palace: ${v0} to ${v1}`); await p.context().close();

  p = await open('made.html', w, h); await press(p, '.pages .pick', 2); ok(/dates/.test(await text(p, '.kind')), as + ' reads the dates page: ' + await text(p, '.kind')); ok(await p.locator('.stands li').count() >= 4, as + ' statues for the dates'); ok(/\d/.test(await text(p, '.out .ms')), as + ' says how long it took');
  await p.fill('#page', 'Bees dance to share directions. Because the dance points at the sun, other bees find the flowers. As a result, the hive grows.'); await p.waitForTimeout(900); ok(await p.locator('.stands li').count() >= 1, as + ' reads my own words: ' + await text(p, '.kind'));
  await p.fill('#page', ''); await p.waitForTimeout(600); ok(/Write a few/.test(await text(p, '.kind')), as + ' empty page');
  await p.locator('.island').evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await p.waitForTimeout(4500); const f = await text(p, '.folds .ms'); ok(/best of 5,000/.test(f), as + ' folds: ' + f); await press(p, '.folds .pick'); await p.waitForTimeout(4200); ok(/best of 5,000/.test(await text(p, '.folds .ms')), as + ' folds again');
  await p.locator('.store').evaluate(e => e.scrollIntoView({ block: 'start', behavior: 'instant' })); await p.waitForTimeout(900); r = await p.locator('.store img').boundingBox(); const spot = [r.x + r.width * 0.125, r.y + r.height * 0.2083]; if (touch) await p.touchscreen.tap(...spot); else await p.mouse.move(...spot); await p.waitForTimeout(300); const got = await text(p, '.held-up b'), want = await p.evaluate(async () => { const i = 2 * 20 + 2; return i; }); ok(got !== 'elephant', `${as} picks a statue (${want}): ${got}`);
  r = await p.locator('.dial input').evaluate(e => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); }); await p.waitForTimeout(4200); r = await p.locator('.dial input').boundingBox(); await drag(p, [r.x + r.width - 24, r.y + r.height / 2], [r.x + 20, r.y + r.height / 2], touch); await p.waitForTimeout(400); ok(await p.inputValue('.dial input') === '0', as + ' turns the light back: ' + await p.inputValue('.dial input'));
  await press(p, 'summary', 2); ok(await p.evaluate('document.querySelectorAll("details")[2].open'), as + ' opens the research'); ok(!p.errors.length, as + ' ' + p.errors); await p.context().close();

  p = await open('index.html', w, h); await press(p, '.rooms button', 1); await p.waitForTimeout(700); ok(/^Yes/.test(await text(p, '.told p')), as + ' answers the question'); await press(p, '.last .start'); await p.waitForTimeout(2500); ok(/play\.html/.test(p.url()), as + ' Start opens the palace: ' + p.url()); await p.context().close();
  p = await open('made.html', w, h); for (const [i, u] of [[1, 'product'], [2, 'about'], [3, 'made'], [0, '']]) { await press(p, '.arcade a', i); await p.waitForTimeout(900); ok(p.url().split('#')[0].endsWith(u ? u + '.html' : '/'), as + ' arcade ' + u + ' ' + p.url()); ok(await p.locator('.arcade [aria-current]').count() === 1, as + ' lamp lit on ' + u); } await p.context().close();
}

if (!only.length || only.includes('keys')) {
  let p = await open('product.html', 1440, 900, false); await p.focus('.turn'); await p.keyboard.press('Enter'); await p.waitForTimeout(700); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); ok(/Varennes/.test(await p.locator('.said').textContent()), 'keys answer the page');
  await p.focus('.orb'); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(500); ok(await p.getAttribute('.orb', 'aria-valuetext') === 'Night', 'keys bring the night'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await p.waitForTimeout(200); ok(/lamp stays lit/.test(await p.locator('.tell .lead').textContent()), 'keys light the lamp: ' + await p.locator('.tell .lead').textContent()); await p.focus('.orb'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(500); ok(await p.getAttribute('.orb', 'aria-valuetext') === 'Day', 'keys bring the day'); await p.context().close();
  p = await open('about.html', 1440, 900, false); await p.waitForTimeout(1200); await p.focus('.edge'); await p.keyboard.press('End'); await p.waitForTimeout(900); ok(+(await p.getAttribute('.edge', 'aria-valuenow')) < 8, 'keys drag the line'); await p.context().close();
  p = await open('made.html', 1440, 900, false); await p.focus('.store'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowDown'); ok(await p.locator('.held-up b').textContent() !== 'elephant', 'keys walk the storeroom'); await p.focus('.dial input'); await p.keyboard.press('End'); ok(await p.inputValue('.dial input') === '2', 'keys turn up the light'); await p.context().close();
  p = await open('index.html', 1440, 900, false); await p.keyboard.press('Enter'); await p.waitForTimeout(2500); ok(/play\.html/.test(p.url()), 'Enter starts'); await p.context().close();
  for (const [from, to] of [['how.html', 'made.html'], ['how.html#limits', 'about.html#limits']]) { p = await open(from, 1440, 900, false); await p.waitForTimeout(900); ok(p.url().endsWith(to), from + ' goes to ' + p.url()); await p.context().close(); }
}
console.log(`${good} passed, ${bad} failed`); await b.close(); process.exit(bad ? 1 : 0);
