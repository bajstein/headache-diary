import { build } from 'esbuild'; import fs from 'node:fs'; import crypto from 'node:crypto';
const out = process.env.OUT || 'docs'; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
const font = 'node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2';
const common = { loader: { '.gs': 'text' }, bundle: true, format: 'esm', target: 'es2022', minify: true, logLevel: 'warning' };
await build({ ...common, entryPoints: ['src/app.js', 'src/screens.js', 'src/ask.js'], outdir: out, splitting: true, chunkNames: 'lib-[name]-[hash]' });
// The two big libraries keep one file name between builds, so an update never has to upload them again.
const FIXED = { 'exceljs.min': 'AFWAE2IC', 'jszip.min': 'TL22SYE4' };
for (const f of fs.readdirSync(out)) for (const [n, id] of Object.entries(FIXED)) if (f.startsWith(`lib-${n}-`)) { const to = `lib-${n}-${id}.js`; fs.renameSync(`${out}/${f}`, `${out}/${to}`); for (const g of fs.readdirSync(out)) if (g.endsWith('.js')) { const t = fs.readFileSync(`${out}/${g}`, 'utf8'); if (t.includes(f)) fs.writeFileSync(`${out}/${g}`, t.replaceAll(f, to)); } }
const css = (await build({ entryPoints: ['src/style.css'], minify: true, write: false, bundle: true, external: ['font.woff2'], logLevel: 'warning' })).outputFiles[0].text;
fs.writeFileSync(`${out}/style.css`, css); fs.copyFileSync(font, `${out}/font.woff2`);
fs.copyFileSync('src/index.html', `${out}/index.html`); for (const f of ['icon-192.png', 'icon-512.png', 'icon-maskable.png']) fs.copyFileSync(`src/${f}`, `${out}/${f}`);
fs.writeFileSync(`${out}/manifest.webmanifest`, JSON.stringify({ name: 'Headache diary', short_name: 'Headache diary', id: './', start_url: './#/today', scope: './', display: 'standalone', orientation: 'portrait', background_color: '#2d2429', theme_color: '#2d2429', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }, null, 1));
const files = fs.readdirSync(out).sort(), hash = crypto.createHash('sha256'); files.forEach(f => hash.update(f).update(fs.readFileSync(`${out}/${f}`)));
fs.writeFileSync(`${out}/sw.js`, fs.readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(['./', ...files])));
// Optional: node build.mjs <backup.json> <out.html> makes a single-file preview with that data inside. Never publish it.
if (process.argv[2] && process.argv[3]) {
  const js = (await build({ ...common, entryPoints: ['src/app.js'], write: false, outdir: 'x' })).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const setup = fs.readFileSync(process.argv[2], 'utf8').replace(/</g, '\\u003c');
  const html = fs.readFileSync('src/index.html', 'utf8').replace(/<link rel="(manifest|icon|apple-touch-icon)[^>]*>\n/g, '').replace('<link rel="stylesheet" href="style.css">', () => `<style>${css.replace('font.woff2', 'data:font/woff2;base64,' + fs.readFileSync(font).toString('base64'))}</style>`)
    .replace('<script type="module" src="app.js"></script>', () => `<script>globalThis.__SETUP__=${setup};globalThis.__PREVIEW__=true</script><script type="module">${js}</script>`);
  fs.writeFileSync(process.argv[3], html);
}
console.log(fs.readdirSync(out).map(f => `${f} ${(fs.statSync(`${out}/${f}`).size / 1024).toFixed(0)}K`).join('\n'));
