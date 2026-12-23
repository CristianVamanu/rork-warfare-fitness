// node render.mjs <outdir> <three.module.js> [from] [to] [step]
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, three, from = '0', to = '', step = '1'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const here = path.dirname(new URL(import.meta.url).pathname), lib = path.dirname(three);
const srv = http.createServer((q, r) => { const n = path.basename(q.url), f = n.endsWith('.js') ? path.join(lib, n) : path.join(here, 'reel.html');
  r.setHeader('content-type', n.endsWith('.js') ? 'text/javascript' : 'text/html'); fs.createReadStream(f).pipe(r); }).listen(0);
const b = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1080, height: 1920 } }); p.on('pageerror', e => console.log(e.message)); p.on('console', m => m.type() === 'error' && console.log(m.text()));
await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction('window.READY===true');
const n = Math.round(await p.evaluate(() => DUR) * 30), end = Math.min(n, to ? +to : n);
for (let i = +from; i < end; i += +step) { await p.evaluate(t => setT(t), i / 30); await p.screenshot({ path: `${out}/${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 96 }); }
console.log('frames', n, await p.evaluate(() => JSON.stringify(EV))); await b.close(); srv.close();
