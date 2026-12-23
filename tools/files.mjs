/** Drops real files on the page and reports what each became: node tools/files.mjs file... */
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
for (const f of process.argv.slice(2)) {
  const p = await b.newPage({ viewport: { width: 640, height: 400 } }); p.on('pageerror', e => console.log('error:', e.stack?.slice(0, 500)));
  await p.goto((process.env.BASE ?? 'http://localhost:5199/play.html') + '?debug&still&q=low'); await p.waitForFunction('window.palace && palace.at === "out"');
  const t = Date.now(); await p.click('.yours'); await p.setInputFiles('#drop input', f);
  await p.waitForFunction('palace.stage.chapter.title !== "Volcanoes" || document.querySelector(".wings").childElementCount || !/^(Reading|$)/.test(document.querySelector("#bring .msg").textContent)', null, { timeout: 40000 }).catch(() => console.log('timed out'));
  const w = await p.evaluate('[...document.querySelectorAll(".wings button")].map(b => b.textContent)'), m = await p.evaluate('document.querySelector("#bring .msg").textContent'); if (w.length) { console.log('wings:', w.join(' | ')); await p.click('#raise'); await p.waitForFunction('palace.stage.chapter.title !== "Volcanoes"'); }
  console.log('\n##', f.split('/').pop(), Date.now() - t, 'ms', m);
  for (const r of await p.evaluate('palace.stage.chapter.rooms.map(r => r.kind + " | " + r.title + ": " + r.facts.map(f => f.term + "→" + f.hint.main).join(", "))')) console.log('  ', r.slice(0, 260));
  await p.close();
}
await b.close();
