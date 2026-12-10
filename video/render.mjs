// ============================================================
// render.mjs — frame-accurate offline renderer
//   node render.mjs --preview            → stills at key timestamps
//   node render.mjs --range 0 300        → render frames [start, end)
//   node render.mjs --encode             → encode existing frames → mp4
//   node render.mjs                      → full pipeline (frames + encode)
// ============================================================
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FRAME_DIR = process.env.FRAME_DIR || '/tmp/aurora_frames';
const OUT_DIR = path.join(ROOT, 'out');
const PREV_DIR = path.join(ROOT, 'preview');
const PORT = 8931;
const DUR = 30;
const FPS = 60;
const TOTAL = DUR * FPS;
const FFMPEG = process.env.FFMPEG || 'ffmpeg';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.map': 'application/json',
};

function startServer() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    const fp = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!fp.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    fs.readFile(fp, (err, data) => {
      if (err) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

async function launch() {
  // shared libraries for the serverless chromium build
  process.env.FONTCONFIG_PATH ??= '/tmp/fonts';
  process.env.LD_LIBRARY_PATH = process.env.LD_LIBRARY_PATH
    ? `/tmp/al2023/lib:${process.env.LD_LIBRARY_PATH}` : '/tmp/al2023/lib';
  chromium.graphicsMode = true; // swiftshader WebGL

  const browser = await puppeteer.launch({
    args: chromium.args,
    executablePath: await chromium.executablePath(),
    headless: chromium.headless,
    protocolTimeout: 600000,
    defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 },
  });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('[pageerror]', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('[console]', m.text()); });

  await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction('window.__READY === true', { timeout: 180000 });
  const glInfo = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    return gl ? gl.getParameter(gl.RENDERER) : 'NO WEBGL2';
  });
  console.log('page ready · renderer:', glInfo);
  return { browser, page };
}

const frameName = (f) => `f_${String(f).padStart(5, '0')}.png`;

async function renderRange(page, start, end, label = 'frames') {
  fs.mkdirSync(FRAME_DIR, { recursive: true });
  const t0 = Date.now();
  const { createHash } = await import('node:crypto');
  const hash = (b) => createHash('md5').update(b).digest('hex');
  let prevHash = null;
  let retries = 0;
  for (let f = start; f < end; f++) {
    await page.evaluate((t) => window.renderAt(t), f / FPS);
    let buf = await page.screenshot({ type: 'png', optimizeForSpeed: true });
    let h = hash(buf);
    // grain jitter + frame counter guarantee consecutive frames differ;
    // an identical hash means the compositor served a stale frame
    if (prevHash !== null && h === prevHash) {
      retries++;
      await new Promise((r) => setTimeout(r, 80));
      await page.evaluate((t) => window.renderAt(t), f / FPS);
      buf = await page.screenshot({ type: 'png', optimizeForSpeed: true });
      h = hash(buf);
    }
    prevHash = h;
    fs.writeFileSync(path.join(FRAME_DIR, frameName(f)), buf);
    if (f % 60 === 0 || f === end - 1) {
      const done = f - start + 1;
      const msPer = (Date.now() - t0) / done;
      const eta = Math.round((msPer * (end - f - 1)) / 1000);
      console.log(`${label} ${f + 1}/${TOTAL} · ${msPer.toFixed(0)} ms/frame · ETA ${eta}s${retries ? ` · retries ${retries}` : ''}`);
    }
  }
  console.log(`${label} range [${start}, ${end}) done in ${((Date.now() - t0) / 1000).toFixed(1)}s · stale-frame retries: ${retries}`);
}

const PREVIEW_TIMES = [0.6, 1.8, 3.1, 4.9, 6.4, 8.6, 10.4, 13.2, 16.4, 17.9, 20.6, 24.2, 27.5, 29.7];

async function renderPreview(page) {
  fs.mkdirSync(PREV_DIR, { recursive: true });
  for (const t of PREVIEW_TIMES) {
    await page.evaluate((tt) => window.renderAt(tt), t);
    const name = `t_${String(t.toFixed(1)).replace('.', '_')}.png`;
    await page.screenshot({ path: path.join(PREV_DIR, name), type: 'png' });
    console.log('preview', name);
  }
}

async function encode() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, 'aurora-launch.mp4');
  await new Promise((resolve, reject) => {
    const score = spawn('python3', [path.join(ROOT, 'score.py')], { stdio: 'inherit' });
    score.on('error', reject);
    score.on('exit', code => code === 0 ? resolve() : reject(new Error('score exit ' + code)));
  });
  await new Promise((resolve, reject) => {
    const ff = spawn(FFMPEG, [
      '-y', '-framerate', String(FPS),
      '-i', path.join(FRAME_DIR, 'f_%05d.png'),
      '-i', path.join(OUT_DIR, 'score.wav'),
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '15',
      '-pix_fmt', 'yuv420p', '-profile:v', 'high',
      '-c:a', 'aac', '-b:a', '192k', '-shortest',
      '-movflags', '+faststart', out,
    ], { stdio: ['ignore', 'inherit', 'inherit'] });
    ff.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('ffmpeg exit ' + code))));
  });
  const stat = fs.statSync(out);
  console.log(`ENCODED ${out} (${(stat.size / 1024 / 1024).toFixed(1)} MB)`);
  return out;
}

// ---------------- main ----------------
const args = process.argv.slice(2);
const mode = args.includes('--preview') ? 'preview'
  : args.includes('--range') ? 'range'
  : args.includes('--encode') ? 'encode'
  : 'all';

if (mode === 'encode') {
  await encode();
  process.exit(0);
}

const server = await startServer();
const { browser, page } = await launch();

try {
  if (mode === 'preview') {
    await renderPreview(page);
  } else if (mode === 'range') {
    const start = Number(args[args.indexOf('--range') + 1] || 0);
    const end = Number(args[args.indexOf('--range') + 2] || TOTAL);
    await renderRange(page, start, end);
  } else {
    await renderRange(page, 0, TOTAL);
    console.log('ALL FRAMES DONE');
    await encode();
    console.log('PIPELINE DONE');
  }
} finally {
  await browser.close().catch(() => {});
  server.close();
}
