// Renders reels from data/reels.json.
//   npm run render                 every reel
//   npm run render -- quiz         reels whose id contains "quiz"
//   npm run render -- --still 6    one frame per reel at 6 s (quick check), as PNG
// Output: out/<id>.mp4 and out/<id>.txt (the caption), and out/<batch>.zip.
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const stillAt = args.includes('--still') ? Number(args[args.indexOf('--still') + 1]) : null;
const filter = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--still')[0] || '';
const reels = JSON.parse(readFileSync(path.join(root, 'data/reels.json'), 'utf8')).filter((r) => r.id.includes(filter));
if (!reels.length) { console.error('No reels match', filter); process.exit(1); }

// Use the browser already on the machine when there is one (cloud sessions);
// otherwise Remotion downloads its own.
const local = ['/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', process.env.REMOTION_BROWSER].filter(Boolean).find((p) => existsSync(p));
const browserExecutable = local || null;

const out = path.join(root, 'out'); mkdirSync(out, { recursive: true });
console.log(`Bundling… (${reels.length} reel${reels.length === 1 ? '' : 's'})`);
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public') });
for (const r of reels) {
  const composition = await selectComposition({ serveUrl, id: r.template, inputProps: r.props, browserExecutable });
  if (stillAt !== null) {
    await renderStill({ serveUrl, composition, inputProps: r.props, frame: Math.round(stillAt * 30), output: path.join(out, `${r.id}_${stillAt}s.png`), browserExecutable });
    console.log('still', r.id); continue;
  }
  const t0 = Date.now();
  await renderMedia({ serveUrl, composition, inputProps: r.props, codec: 'h264', crf: 18, outputLocation: path.join(out, `${r.id}.mp4`), browserExecutable,
    concurrency: Number(process.env.CONCURRENCY || 4), onProgress: ({ progress }) => process.stdout.write(`\r${r.id} ${Math.round(progress * 100)}%   `) });
  if (r.caption) writeFileSync(path.join(out, `${r.id}.txt`), r.caption + '\n');
  console.log(`\r${r.id} done in ${Math.round((Date.now() - t0) / 1000)} s`);
}
