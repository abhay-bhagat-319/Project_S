// ============================================================
// main.js — boot, deterministic frame renderer.
// Contract with the driver:  await renderAt(seconds)
// ============================================================
import { createThreeLayer } from './three-layer.js';
import { buildTimeline } from './timeline.js';

const DUR = 30;
const FPS = 60;
const TOTAL = DUR * FPS; // 1800

// deterministic grain jitter table (same every run)
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function loadFonts() {
  const specs = [
    '700 100px "Space Grotesk"', '500 100px "Space Grotesk"',
    '400 20px "Plus Jakarta Sans"', '500 20px "Plus Jakarta Sans"',
    '700 20px "Plus Jakarta Sans"', '800 20px "Plus Jakarta Sans"',
    '400 20px "JetBrains Mono"', '700 20px "JetBrains Mono"',
  ];
  await Promise.all(specs.map((s) => document.fonts.load(s).catch(() => {})));
  await document.fonts.ready;
}

function buildMarquee() {
  const track = document.getElementById('marqueeTrack');
  const phrase = 'PLACEHOLDER TEXT · YOUR LOGO HERE · REPLACE EVERYTHING ·';
  const half = `<span>${phrase.repeat(6)}</span><span>${phrase.repeat(6)}</span>`;
  track.innerHTML = half + half; // two identical halves → xPercent -50 loops seamlessly
}

async function init() {
  await loadFonts();
  buildMarquee();

  const three = createThreeLayer(document.getElementById('gl'));
  const tl = buildTimeline(three);
  window.__st = three.state;   // debug handle
  window.__three = three;

  const frameEl = document.getElementById('frameCounter');
  const progressEl = document.querySelector('#progress i');
  const grainEl = document.getElementById('grain');
  const caretEl = document.getElementById('caret');

  const rand = mulberry32(777);
  const grainTable = new Array(TOTAL);
  for (let i = 0; i < TOTAL; i++) {
    grainTable[i] = { x: Math.round((rand() * 2 - 1) * 56), y: Math.round((rand() * 2 - 1) * 56) };
  }

  // paper scenes fully cover the WebGL canvas — skip GPU work there (≈47% of frames)
  function needsGL(t) {
    if (t <= 3.48) return false;                              // scene 1 paper
    if (t >= 11.68 && t <= 14.72) return false;               // scene 4 paper
    if (t >= 22.54) return false;                             // scene 7 paper
    return true;
  }

  window.__DUR = DUR;
  window.__FPS = FPS;
  window.__TOTAL = TOTAL;

  window.renderAt = async (t) => {
    const tt = Math.min(Math.max(t, 0), DUR - 0.0001);
    tl.time(tt, false); // suppressEvents=false → counter/typing onUpdate still fire

    if (needsGL(tt)) three.apply(tt);

    const frame = Math.min(Math.round(tt * FPS), TOTAL);
    frameEl.textContent = `F ${String(frame).padStart(4, '0')} / ${TOTAL}`;
    progressEl.style.width = `${(tt / DUR) * 100}%`;
    const g = grainTable[frame % TOTAL];
    grainEl.style.transform = `translate(${g.x}px, ${g.y}px)`;
    caretEl.style.opacity = Math.floor(tt * 5) % 2 === 0 ? '1' : '0.15';

    // let the browser paint so screenshots capture this exact frame:
    // triple rAF + a short timer gives the compositor time to commit
    await new Promise((r) => requestAnimationFrame(() =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 12)))));
  };

  // warm-up: render frame 0 so shader compilation happens once, up front
  await window.renderAt(0);
  window.__READY = true;
  document.title = 'READY';
}

init().catch((err) => {
  console.error(err);
  document.title = 'ERROR: ' + err.message;
});
