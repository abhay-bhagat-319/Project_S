// ============================================================
// timeline.js — the master choreography.
// One paused GSAP timeline drives EVERYTHING (DOM + WebGL state),
// so renderAt(t) is fully deterministic: tl.time(t) → frame.
// Easing discipline: expo/power/back/sine only — never linear
// (except deliberate machine motion: pushes, orbits, marquee).
// ============================================================

const T = { s2: 3.75, s3: 7.5, s4: 11.25, s5: 15, s6: 18.75, s7: 22.5, end: 30 };

export function buildTimeline(three) {
  const st = three.state;

  const tl = gsap.timeline({
    paused: true,
    defaults: { ease: 'power3.out', immediateRender: false },
  });

  // ---------- build-time initial states ----------
  gsap.set('#stage', { filter: 'blur(0px)', x: 0, scale: 1 });
  gsap.set('#s1', { autoAlpha: 1 });
  gsap.set(['#s2', '#s3', '#s4', '#s5', '#s6', '#s7'], { autoAlpha: 0 });
  gsap.set('.hook-beat', { autoAlpha: 0 });
  gsap.set('#wipe i', { x: 2100 });
  gsap.set('#ink-wipe', { x: -2600, skewX: -12 });
  gsap.set('#s4', { yPercent: 100 });
  gsap.set('#flash', { autoAlpha: 0 });
  gsap.set('#s2 .badge', { xPercent: -50 });
  gsap.set('#s2 .tagline', { clipPath: 'inset(0 100% 0 0)' });
  gsap.set('#s7 .tagline', { clipPath: 'inset(0 100% 0 0)' });
  gsap.set('#s4 .blue-block', { rotation: -14, x: -80, autoAlpha: 0 });
  gsap.set('#s4 .orange-sq', { scale: 0 });
  gsap.set('#s4 .row .box', { scale: 0 });
  gsap.set('#s4 .row .box path', { strokeDashoffset: 26 });
  gsap.set('#s4 .swipe', { scaleX: 0 });
  gsap.set('#s4 .big02', { x: 60, autoAlpha: 0 });
  gsap.set('#lineDot', { scale: 0 });
  gsap.set('#s5 .chip .edge', { scaleY: 0 });
  gsap.set('#closeMark', { autoAlpha: 0 });
  gsap.set('#s7 .lock', { scale: 1 });
  // hide every entrance target up-front (immediateRender:false would otherwise
  // show each element at its CSS default from the moment its scene appears)
  gsap.set('#s1 .hook-tag', { autoAlpha: 0, y: 10 });
  gsap.set('#s2 .wordmark .ltr', { y: 70, filter: 'blur(14px)', autoAlpha: 0 });
  gsap.set('#s2 .badge', { autoAlpha: 0, y: 14, xPercent: -50 });
  gsap.set(['#s3 .kicker', '#s3 h2', '#s3 .desc', '#s3 .metric'], { y: 26, autoAlpha: 0 });
  gsap.set('#s3 .chart-head', { y: -10, autoAlpha: 0 });
  gsap.set('#s3 .yaxis span', { autoAlpha: 0 });
  gsap.set('#s3 .watermark', { autoAlpha: 0 });
  gsap.set('#s4 .kicker', { y: 20, autoAlpha: 0 });
  gsap.set('#s4 h2 .w', { y: 44, scale: 0.94, filter: 'blur(8px)', autoAlpha: 0 });
  gsap.set('#s4 .desc', { y: 24, autoAlpha: 0 });
  gsap.set('#s4 .checklist', { y: 60, autoAlpha: 0, scale: 0.96 });
  gsap.set('#s4 .row', { x: 34, autoAlpha: 0 });
  gsap.set('#s5 .head', { y: 40, filter: 'blur(10px)', autoAlpha: 0 });
  gsap.set('#s5 .prompt', { y: 50, scale: 0.96, autoAlpha: 0 });
  gsap.set('#s5 .chip', { y: 26, scale: 0.96, autoAlpha: 0 });
  gsap.set('#stat', { scale: 0.55, filter: 'blur(18px)', autoAlpha: 0 });
  gsap.set(['#statSub', '#statLine'], { y: 18, autoAlpha: 0 });
  gsap.set('#s6 .ocard', { y: 40, autoAlpha: 0, scale: 0.9 });
  gsap.set('#s7 .wordmark .ltr', { y: 50, filter: 'blur(10px)', autoAlpha: 0 });
  gsap.set('#cta7', { scale: 0.7, autoAlpha: 0 });
  gsap.set('#sub7', { y: 10, autoAlpha: 0 });

  // SVG line-draw setup
  const linePath = document.getElementById('linePath');
  const lineLen = linePath.getTotalLength();
  linePath.style.strokeDasharray = String(lineLen);
  gsap.set(linePath, { strokeDashoffset: lineLen });

  // proxies for stepped text updates
  const counter = { v: 0 };
  const counterEl = document.getElementById('counter1');
  const typing = { n: 0 };
  const typedEl = document.getElementById('typedText');
  const PROMPT = 'Ask Aurora anything…';

  // ============================================================
  // SCENE 1 · HOOK  (0 – 3.75)
  // ============================================================
  tl.fromTo('#s1', { scale: 1 }, { scale: 1.035, duration: T.s2, ease: 'none' }, 0);
  tl.to('#s1 .grid', { y: 14, duration: T.s2, ease: 'none' }, 0);
  tl.fromTo('#s1 .hook-tag', { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.4 }, 0.08);

  const beats = ['#beat1', '#beat2', '#beat3'];
  const beatIn = [0.12, 1.47, 2.65];
  const beatOut = [1.24, 2.42, 3.5];

  beats.forEach((sel, i) => {
    const t0 = beatIn[i];
    tl.set(sel, { autoAlpha: 1 }, t0);
    tl.fromTo(`${sel} .w`,
      { y: 46, scale: 0.92, filter: 'blur(10px)', autoAlpha: 0 },
      { y: 0, scale: 1, filter: 'blur(0px)', autoAlpha: 1, duration: 0.42, ease: 'expo.out', stagger: 0.07 },
      t0);
    tl.fromTo(`${sel} .hlbg`, { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: 'power3.out' }, t0 + 0.2);
    // stage punch on every beat (camera impact)
    tl.fromTo('#stage', { scale: 1.05 }, { scale: 1, duration: 0.35, ease: 'expo.out' }, t0);
    // beat dot
    tl.fromTo(`#s1 .beat-dots i:nth-child(${i + 1})`,
      { scale: 0.5, backgroundColor: 'rgba(10,10,12,0)' },
      { scale: 1, backgroundColor: '#C8F542', duration: 0.28, ease: 'back.out(3)' },
      t0 + 0.1);
    // exit up + blur (momentum feeds the next beat)
    tl.to(`${sel} .w`,
      { y: -60, filter: 'blur(10px)', autoAlpha: 0, duration: 0.18, ease: 'power3.in', stagger: 0.025 },
      beatOut[i]);
    tl.set(sel, { autoAlpha: 0 }, beatOut[i] + 0.26);
  });

  // color-band wipe → reveal (bands fully cover exactly at 3.75)
  tl.to('#wipe i', { x: 0, duration: 0.16, ease: 'power4.inOut', stagger: 0.03 }, 3.5);
  tl.set('#s2', { autoAlpha: 1 }, 3.74);
  tl.set('#s1', { autoAlpha: 0 }, 3.76);
  tl.to('#wipe i', { x: -2100, duration: 0.22, ease: 'power4.inOut', stagger: 0.03 }, 3.78);
  tl.set('#wipe i', { x: 2100 }, 4.14);

  // ============================================================
  // SCENE 2 · REVEAL  (3.75 – 7.5)
  // ============================================================
  tl.to(st, { aurora: 1, duration: 0.55, ease: 'power2.out' }, 3.7);
  tl.to(st, { beams: 0.55, duration: 0.7 }, 4.4);
  tl.fromTo(st,
    { markScale: 0.1, markSpin: -2.44, markZ: -6, markY: 1.15 },
    { markScale: 1, markSpin: 0, markZ: 0, duration: 0.68, ease: 'back.out(1.5)' },
    4.15);
  tl.fromTo('#s2 .glow-ring',
    { scale: 0.4, autoAlpha: 0.8 },
    { scale: 1.7, autoAlpha: 0, duration: 0.7, ease: 'power2.out' },
    4.62);
  tl.to(st, { bloom: 0.6, duration: 0.22, ease: 'power2.out' }, 4.62);
  tl.to(st, { bloom: 0.4, duration: 0.6 }, 4.86);
  tl.fromTo('#s2 .wordmark .ltr',
    { y: 70, filter: 'blur(14px)', autoAlpha: 0 },
    { y: 0, filter: 'blur(0px)', autoAlpha: 1, duration: 0.55, ease: 'back.out(1.5)', stagger: 0.055 },
    4.8);
  tl.to(st, { markSpin: 2.5, duration: 2.4, ease: 'none' }, 4.9);
  tl.fromTo('#s2 .badge', { autoAlpha: 0, y: 14, xPercent: -50 },
    { autoAlpha: 1, y: 0, xPercent: -50, duration: 0.4 }, 5.5);
  tl.to('#s2 .tagline', { clipPath: 'inset(0 0% 0 0)', duration: 0.55, ease: 'power2.out' }, 5.65);
  tl.fromTo(st, { camZ: 10.5 }, { camZ: 8.2, duration: T.s3 - T.s2, ease: 'power1.inOut' }, T.s2);

  // text exits, 3D mark flies up (match-cut into scene 3's mini-mark)
  tl.to(['#s2 .wordmark', '#s2 .badge', '#s2 .tagline'],
    { autoAlpha: 0, y: -30, filter: 'blur(8px)', duration: 0.3, ease: 'power3.in' }, 7.22);
  tl.to(st, { markY: 3.4, markScale: 0.25, duration: 0.55, ease: 'power3.in' }, 7.2);

  // ============================================================
  // SCENE 3 · FEATURE 01  (7.5 – 11.25)
  // ============================================================
  tl.set('#s3', { autoAlpha: 1 }, T.s3);
  tl.set('#s2', { autoAlpha: 0 }, 7.56);
  tl.to(st, { dim: 0.45, duration: 0.45 }, 7.45);
  tl.fromTo('#s3', { scale: 1.02 }, { scale: 1, duration: 0.8 }, T.s3);
  tl.to(st, { camZ: 8.7, duration: T.s4 - T.s3, ease: 'none' }, T.s3);
  tl.to(st, { markSpin: 2.75, duration: T.s4 - T.s3, ease: 'none' }, T.s3);
  tl.fromTo('#s3 .card',
    { y: 90, scale: 0.94, filter: 'blur(12px)', autoAlpha: 0, rotationY: -7 },
    { y: 0, scale: 1, filter: 'blur(0px)', autoAlpha: 1, rotationY: 0, duration: 0.55, ease: 'expo.out' },
    T.s3);
  tl.fromTo('#s3 .mini-mark',
    { scale: 0, rotation: -90, autoAlpha: 0 },
    { scale: 1, rotation: 0, autoAlpha: 1, duration: 0.5, ease: 'back.out(2)' },
    7.62);
  tl.to('#s3 .mini-mark', { rotation: 360, duration: 3.4, ease: 'none' }, 8.2);
  tl.fromTo(['#s3 .kicker', '#s3 h2', '#s3 .desc', '#s3 .metric'],
    { y: 26, autoAlpha: 0 },
    { y: 0, autoAlpha: 1, duration: 0.45, stagger: 0.08 },
    7.66);
  tl.fromTo('#s3 .chart-head', { y: -10, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.4 }, 7.85);
  tl.fromTo('#s3 .bars i',
    { scaleY: 0 }, { scaleY: 1, duration: 0.5, ease: 'expo.out', stagger: 0.06 }, 7.95);
  tl.fromTo('#s3 .yaxis span', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, stagger: 0.05 }, 8.1);
  tl.fromTo(counter, { v: 0 }, {
    v: 12480, duration: 0.9, ease: 'power2.out',
    onUpdate: () => { counterEl.textContent = Math.round(counter.v).toLocaleString('en-US'); },
  }, 8.05);
  tl.fromTo(linePath, { strokeDashoffset: lineLen },
    { strokeDashoffset: 0, duration: 0.9, ease: 'power2.inOut' }, 8.2);
  tl.fromTo('#lineDot', { scale: 0 }, { scale: 1, duration: 0.35, ease: 'back.out(3)' }, 9.05);
  tl.fromTo('#s3 .watermark', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 8.6);
  tl.to('#s3 .card', { y: -6, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 8.3);
  tl.to('#s3', { scale: 1.015, duration: 2.5, ease: 'none' }, 8.4);
  // exit up — paper rises over it (contrast flip)
  tl.to('#s3 .card',
    { y: -70, autoAlpha: 0, filter: 'blur(8px)', duration: 0.3, ease: 'power3.in' }, 11.15);
  tl.to('#s4', { yPercent: 0, duration: 0.35, ease: 'power4.out' }, T.s4);
  tl.set('#s4', { autoAlpha: 1 }, T.s4);
  tl.set('#s3', { autoAlpha: 0 }, 11.66);

  // ============================================================
  // SCENE 4 · FEATURE 02  (11.25 – 15)
  // ============================================================
  tl.to('#s4 .grid', { y: 14, duration: T.s5 - T.s4, ease: 'none' }, T.s4);
  tl.fromTo('#s4 .blue-block', { rotation: -14, x: -80, autoAlpha: 0 },
    { rotation: -8, x: 0, autoAlpha: 1, duration: 0.5, ease: 'expo.out' }, 11.4);
  tl.fromTo('#s4 .kicker', { y: 20, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.4 }, 11.5);
  tl.fromTo('#s4 h2 .w',
    { y: 44, scale: 0.94, filter: 'blur(8px)', autoAlpha: 0 },
    { y: 0, scale: 1, filter: 'blur(0px)', autoAlpha: 1, duration: 0.45, ease: 'expo.out', stagger: 0.06 },
    11.52);
  tl.fromTo('#s4 .checklist',
    { y: 60, autoAlpha: 0, scale: 0.96 },
    { y: 0, autoAlpha: 1, scale: 1, duration: 0.55, ease: 'expo.out' }, 11.45);
  tl.fromTo('#s4 .swipe', { scaleX: 0 }, { scaleX: 1, duration: 0.35, ease: 'power3.out' }, 11.9);
  tl.fromTo('#s4 .desc', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.45 }, 12.0);
  tl.fromTo('#s4 .row',
    { x: 34, autoAlpha: 0 },
    { x: 0, autoAlpha: 1, duration: 0.42, ease: 'power3.out', stagger: 0.11 }, 11.75);
  tl.fromTo('#s4 .row .box',
    { scale: 0 }, { scale: 1, duration: 0.4, ease: 'back.out(3)', stagger: 0.11 }, 12.27);
  tl.fromTo('#s4 .row .box path',
    { strokeDashoffset: 26 }, { strokeDashoffset: 0, duration: 0.3, ease: 'power2.out', stagger: 0.11 }, 12.42);
  tl.fromTo('#s4 .big02', { x: 60, autoAlpha: 0 },
    { x: 0, autoAlpha: 1, duration: 0.6 }, 11.45);
  tl.to('#s4 .big02', { x: 40, duration: 3.0, ease: 'none' }, 12.1);
  tl.fromTo('#s4 .orange-sq', { scale: 0, rotation: -30 },
    { scale: 1, rotation: 0, duration: 0.5, ease: 'back.out(2)' }, 11.6);
  tl.to('#s4 .orange-sq', { scale: 1.06, duration: 0.9, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 12.3);
  tl.to('#s4 .checklist', { y: -5, duration: 1.3, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 12.4);
  // ink diagonal wipe — covers exactly on the bar line at 15.0
  tl.to('#ink-wipe', { x: 0, duration: 0.22, ease: 'power4.in' }, 14.78);
  tl.set('#s5', { autoAlpha: 1 }, T.s5);
  tl.set('#s4', { autoAlpha: 0 }, 15.02);
  tl.to('#ink-wipe', { x: 2600, duration: 0.26, ease: 'power4.out' }, T.s5);

  // ============================================================
  // SCENE 5 · FEATURE 03  (15 – 18.75)
  // ============================================================
  tl.to(st, { dim: 1, beams: 0.6, duration: 0.5 }, T.s5);
  tl.fromTo('#s5', { scale: 1 }, { scale: 1.03, duration: 3.5, ease: 'none' }, T.s5);
  tl.fromTo('#s5 .head',
    { y: 40, filter: 'blur(10px)', autoAlpha: 0 },
    { y: 0, filter: 'blur(0px)', autoAlpha: 1, duration: 0.5, ease: 'expo.out' }, 15.18);
  tl.fromTo('#s5 .prompt',
    { y: 50, scale: 0.96, autoAlpha: 0 },
    { y: 0, scale: 1, autoAlpha: 1, duration: 0.55, ease: 'expo.out' }, 15.35);
  tl.fromTo(typing, { n: 0 }, {
    n: PROMPT.length, duration: 0.52, ease: 'none',
    onUpdate: () => { typedEl.textContent = PROMPT.slice(0, Math.round(typing.n)); },
  }, 15.55);
  tl.fromTo('#s5 .spark', { scale: 1 },
    { scale: 1.35, duration: 0.18, yoyo: true, repeat: 1, ease: 'back.out(3)' }, 16.07);
  tl.fromTo('#s5 .run', { scale: 1 },
    { scale: 0.94, duration: 0.1, yoyo: true, repeat: 1, ease: 'power2.inOut' }, 16.12);
  tl.fromTo('#shine', { x: 0, skewX: -18 },
    { x: 1150, skewX: -18, duration: 0.5, ease: 'power2.inOut' }, 16.15);
  tl.fromTo('#s5 .chip',
    { y: 26, scale: 0.96, autoAlpha: 0 },
    { y: 0, scale: 1, autoAlpha: 1, duration: 0.45, ease: 'back.out(1.6)', stagger: 0.12 }, 16.6);
  tl.fromTo('#s5 .chip .edge',
    { scaleY: 0 }, { scaleY: 1, duration: 0.3, ease: 'power2.out', stagger: 0.12 }, 16.68);
  tl.to('#s5 .prompt', { y: -4, duration: 1.1, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 16.3);
  tl.to(st, { beams: 0.9, duration: 1.2 }, 17.0);
  // snap-zoom in, then pull back into the climax (momentum transfer)
  tl.to('#stage', { scale: 1.12, duration: 0.32, ease: 'power2.in' }, 18.43);
  tl.to('#s5 .wrap',
    { scale: 0.82, autoAlpha: 0, filter: 'blur(6px)', duration: 0.32, ease: 'power3.in' }, 18.68);
  tl.to('#stage', { scale: 1, duration: 0.7, ease: 'power3.out' }, T.s6);

  // ============================================================
  // SCENE 6 · CLIMAX  (18.75 – 22.5)
  // ============================================================
  tl.set('#s6', { autoAlpha: 1 }, T.s6);
  tl.set('#s5', { autoAlpha: 0 }, 19.02);
  tl.to(st, {
    markY: 0, markScale: 2.0, markZ: -3, dim: 1, beams: 0.55,
    bloom: 0.55, camZ: 11.5, duration: 0.75, ease: 'power3.out',
  }, T.s6);
  tl.fromTo(st, { burst: 0 }, { burst: 1, duration: 0.16, ease: 'power2.out' }, T.s6);
  tl.to(st, { burst: 0, duration: 1.3, ease: 'power2.out' }, 18.95);
  tl.fromTo('#orbit', { rotationY: -32 },
    { rotationY: 18, duration: T.s7 - T.s6, ease: 'power1.inOut' }, T.s6);
  tl.fromTo('#s6 .ocard',
    { y: 40, autoAlpha: 0, scale: 0.9 },
    { y: 0, autoAlpha: 1, scale: 1, duration: 0.55, ease: 'power3.out', stagger: 0.1 }, 18.95);
  tl.to('#s6 .ocard',
    { y: -8, duration: 1.5, yoyo: true, repeat: 1, ease: 'sine.inOut', stagger: 0.2 }, 19.9);
  tl.fromTo('#stat',
    { scale: 0.55, filter: 'blur(18px)', autoAlpha: 0 },
    { scale: 1, filter: 'blur(0px)', autoAlpha: 1, duration: 0.6, ease: 'back.out(1.4)' }, 19.0);
  tl.fromTo(['#statSub', '#statLine'],
    { y: 18, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.45, stagger: 0.08 }, 19.45);
  // white-flash whip-cut into the close
  tl.to('#stage', { x: 70, filter: 'blur(14px)', duration: 0.12, ease: 'power2.in' }, 22.35);
  tl.to('#flash', { autoAlpha: 1, duration: 0.12, ease: 'power2.in' }, 22.35);
  tl.set('#s7', { autoAlpha: 1 }, 22.47);
  tl.set('#s6', { autoAlpha: 0 }, 22.49);
  tl.to('#stage', { x: 0, filter: 'blur(0px)', duration: 0.35, ease: 'power2.out' }, 22.5);
  tl.set('#stage', { filter: 'none' }, 22.9); // drop the filtered layer once the whip is done
  tl.to('#flash', { autoAlpha: 0, duration: 0.4, ease: 'power2.out' }, 22.5);

  // ============================================================
  // SCENE 7 · CLOSE  (22.5 – 30)
  // ============================================================
  tl.fromTo('#stage', { scale: 1 }, { scale: 1.02, duration: T.end - T.s7, ease: 'none' }, T.s7);
  tl.to('#s7 .grid', { y: 14, duration: T.end - T.s7, ease: 'none' }, T.s7);
  tl.to(st, { beams: 0.25, dim: 0.6, duration: 1.0 }, T.s7);
  tl.fromTo('#closeMark',
    { scale: 0.4, rotation: -90, autoAlpha: 0 },
    { scale: 1, rotation: 0, autoAlpha: 1, duration: 0.65, ease: 'back.out(1.8)' }, 22.9);
  tl.to('#closeMark', { rotation: 6, duration: 2.2, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 23.8);
  tl.fromTo('#s7 .wordmark .ltr',
    { y: 50, filter: 'blur(10px)', autoAlpha: 0 },
    { y: 0, filter: 'blur(0px)', autoAlpha: 1, duration: 0.5, ease: 'back.out(1.4)', stagger: 0.05 },
    23.35);
  tl.to('#s7 .tagline', { clipPath: 'inset(0 0% 0 0)', duration: 0.55, ease: 'power2.out' }, 24.0);
  tl.fromTo('#cta7', { scale: 0.7, autoAlpha: 0 },
    { scale: 1, autoAlpha: 1, duration: 0.5, ease: 'back.out(2.2)' }, 24.5);
  tl.to('#cta7', { scale: 0.96, duration: 0.12, yoyo: true, repeat: 1, ease: 'power2.inOut' }, 25.2);
  tl.fromTo('#sub7', { y: 10, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.4 }, 24.8);
  tl.fromTo('#marqueeTrack', { xPercent: 0 },
    { xPercent: -50, duration: 6.5, ease: 'none' }, 23.5);
  tl.fromTo('#s7 .lock', { scale: 1 }, { scale: 1.015, duration: 1.0, ease: 'power1.out' }, 29.0);

  return tl;
}
