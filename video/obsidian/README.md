# Project_S — Obsidian Macro

A new **53-second, 1920×1080, 60fps** film built with **Remotion 4, React, TypeScript and Tailwind 4**. This replaces the split-screen recording approach with declaratively recreated React/SVG interface scenes. It is a stylized product visualization, not a claim of newly captured native app footage.

## Deliverables

- `project_s_launch.mp4` — production H.264 High / CRF 15 picture with optional procedural sound design, AAC stereo.
- `project_s_launch_silent.mp4` — identical picture, no audio stream.
- `verification.json` — machine-readable final stream/decode/loudness checks.
- `QA.md` — still-frame review, corrections and factual qualifications.
- `visual-review.jpg` — the 16-frame contact sheet extracted from the final encoded master.

`out/` contains intermediate encodes, the timing proxy, audio stems and logs. Published MP4s are copied outside ignored `out/` so they persist. The supplied Linear reference is not redistributed. Earlier rendering sources and supplied captures remain in sibling directories; superseded published movie exports were removed to keep the repository lean.

## Reproduce

Run these commands **from the repository root** (Node 22+, Python 3.11+, Linux):

```sh
npm ci --prefix video
python3 -m venv .venv
.venv/bin/pip install -r video/obsidian/requirements.txt
node video/obsidian/scripts/browser.mjs
npm run obsidian:typecheck --prefix video
npm run obsidian:test --prefix video

# Mandatory contact-sheet gate
node video/obsidian/scripts/render.mjs qa
.venv/bin/python video/obsidian/scripts/contact.py
# Inspect qa-contact-sheet.png and full-size qa-frames/*.png before continuing.

# Half-resolution, half-frame-rate timing proxy (same authored 60fps timeline)
node video/obsidian/scripts/render.mjs proxy

# Production picture: default renders all frames; optional ranges can be run
# in independent processes and then assembled losslessly by finish.py.
node video/obsidian/scripts/render.mjs master

# Frame-locked optional sound design, normalization, assembly and verification
node video/obsidian/scripts/audio-manifest.mjs
.venv/bin/python video/obsidian/scripts/audio.py
.venv/bin/python video/obsidian/scripts/finish.py
.venv/bin/python video/obsidian/scripts/verify.py
```

To render in two independent workers instead of the single master command:

```sh
node video/obsidian/scripts/render.mjs master 0:1589
node video/obsidian/scripts/render.mjs master 1590:3179
```

`finish.py` concatenates these halves without re-encoding if both are present, then checks the authored black end frame. A compatibility branch corrects a double-range transfer only for older in-flight intermediate encodes; the current renderer applies BT.709 range conversion once. The final publication is CRF 15 if correction is needed; otherwise picture is copied unchanged. Remove stale half files if switching back to a new single-file master render. `FFMPEG` and `FFPROBE` can override the provided executables. `CHROME_PATH` can override serverless Chromium. Browser preparation inflates its packaged Linux libraries into the temporary directory and never installs an Android SDK.

The equivalent Remotion CLI still command, from `video/obsidian`, is:

```sh
LD_LIBRARY_PATH=/tmp/al2023/lib ../node_modules/.bin/remotion still src/index.ts ProjectSObsidian qa-frames/120.png --frame=120 --config=remotion.config.ts
```

The batched QA script calls the same Remotion still renderer with a reused browser for all 16 requested timestamps. The Node renderer uses CPU compositing for practical performance in a two-core sandbox; CSS perspective and simulated focus remain intact.

## Architecture

- `src/timeline.ts`: single source for 60fps, 3,180 frames, dimensions, shot ranges, QA timestamps and easing. Set `RESOLUTION_SCALE=2` for 4K composition output (the published deliverables are 1080p).
- `src/stage/`: perspective camera transforms, synchronized blurred/sharp passes, animated focal mask, vignette, seeded grain, tactile ripples and 20–22-frame dipped transitions.
- `src/components/`: vector-sharp Project_S-inspired cards, custom biometric visualization, profile chart, attendance math, marks sheet, export grid, matte two-sided ID, cached-document rows.
- `src/scenes/Scenes.tsx`: nine directed shots. No persistent side-copy column or phone rectangle.
- `src/audio-cues.ts`: exact interaction frames derived from `timeline.ts`. Audio synthesis uses these exported values; no separately maintained cue times.
- `public/`: supplied official Project_S SVG emblem, locally loaded Inter and JetBrains Mono fonts with licenses, and a tiny procedural grain tile. No screenshots or source MP4s are loaded by the composition.

All animation is a deterministic function of the Remotion frame. No timers, CSS transitions, CSS animation loops or requestAnimationFrame. The background is overwhelmingly obsidian; semantic color is confined to small controls, chart strokes, percentages and the logo. Digital ID uses matte `#D4D8E0` rather than white.

## Scope and accuracy

The synthetic student/instructor data requested in the brief is preserved. Scores and document sizes are illustrative demo content. The latest source uses a **3-class** administrative buffer; calculations are tested against the app's actual calculator. The film labels the buffer advisory and not guaranteed eligibility. Export dimensions vary with layout, so the label says “High-resolution PNG.” The biometric sequence explicitly follows initial sign-in and is identified as a stylized visualization. Digital ID is a reference copy, not a replacement for an official institute ID. Offline language applies to cached data/downloaded reports, not fresh portal requests.

No creator name, handle, or credits appear in the film. The raw portal WebView, Android status/navigation chrome, stock OS biometric dialog, white PDF viewer and in-app updater are intentionally omitted from this 53-second cut.

The requested audio layer supersedes the previous silent-only direction for this revision. A silent master is supplied alongside it. The procedural sound design contains no speech, external music or sampled copyrighted audio.

Motion-design guidance previously reviewed: [animation principles](https://github.com/cucoleadan/product-video-skills/blob/main/skills/animation-principles/SKILL.md), [shot composition](https://github.com/cucoleadan/product-video-skills/blob/main/skills/shot-composition/SKILL.md), [art direction](https://github.com/cucoleadan/product-video-skills/blob/main/skills/motion-art-direction/SKILL.md). This implementation applies role-specific easing, primary/support motion hierarchy, focus-led composition and a consistent dark lighting system; it does not execute third-party skill scripts.
