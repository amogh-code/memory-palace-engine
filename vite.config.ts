import { defineConfig, type Plugin } from 'vite';

const PAGES = [['index', './', 'Home', 'Home'], ['product', 'product.html', 'Product', 'Product'], ['about', 'about.html', 'About', 'About'], ['made', 'made.html', 'How it’s made', 'Made']];
const ARCH = 'M34 560V236A34.3 34.3 0 0 1 43 175.5A34.3 34.3 0 0 1 70 120.4A34.2 34.2 0 0 1 113.4 77.3A34.2 34.2 0 0 1 169.5 53.2C173.5 37.2 192 44 200 28C208 44 226.5 37.2 230.5 53.2A34.2 34.2 0 0 1 286.6 77.3A34.2 34.2 0 0 1 330 120.4A34.3 34.3 0 0 1 357 175.5A34.3 34.3 0 0 1 366 236V560Z';

/** Every page shares one arcade of arches to move by. The arch you are in has its lamp lit. */
const arcade = (): Plugin => ({
  name: 'arcade',
  transformIndexHtml: {
    order: 'pre',
    handler(html, ctx) {
      const here = /([a-z]+)\.html$/.exec(ctx.path)?.[1] ?? 'index';
      const links = PAGES.map(([id, href, long, short]) => `<a href="${href}"${id === here ? ' aria-current="page"' : ''}><svg class="niche" viewBox="34 28 332 532" preserveAspectRatio="none" aria-hidden="true"><path d="${ARCH}"/></svg><span class="long">${long}</span><span class="short">${short}</span></a>`).join('');
      return html
        .replace('<!--arcade-->', `<nav class="arcade" aria-label="Pages">${links}</nav>\n<a class="start enter" href="play.html">Start</a>`)
        .replace('<!--arch-->', ARCH);
    },
  },
});

export default defineConfig({
  base: './', plugins: [arcade()], worker: { format: 'es' }, server: { port: 5199 },
  build: { outDir: 'docs', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000, rollupOptions: { input: ['index.html', 'product.html', 'about.html', 'made.html', 'play.html', 'how.html'] } },
});
