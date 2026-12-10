# Motion video workspace

The current deliverable is **[Obsidian Macro](obsidian/README.md)**: a 53-second recreated React/SVG film at 1080p60, with sound and silent masters. See `obsidian/project_s_launch.mp4` and `obsidian/project_s_launch_silent.mp4`. Earlier source code and supplied captures are retained; superseded published movie exports were removed to avoid repository bloat.

## Historical Aurora renderer

A 30-second, 1920×1080, 60 fps placeholder SaaS launch film. The imagery is generated with HTML/CSS, GSAP and Three.js; `score.py` synthesizes the original 128 BPM instrumental. No stock footage or music is used. Edit the placeholder product, features and website in `index.html`; scene timings and animation live in `src/timeline.js`, while the WebGL artwork lives in `src/three-layer.js`. `storyboard.json` documents the structure.

## Render

Requires Node.js, Python 3 with NumPy, ffmpeg with libx264 and AAC, and the system libraries needed by `@sparticuz/chromium` (including its Amazon Linux 2023 libraries on minimal Linux environments).

```sh
cd video
npm ci
python3 -m pip install numpy
node render.mjs --preview   # stills in preview/
node render.mjs             # 1800 frames, synthesized score and out/aurora-launch.mp4
```

If ffmpeg is not on PATH, set `FFMPEG` to its executable path. `FRAME_DIR` optionally overrides the temporary frames directory (default `/tmp/aurora_frames`; allow several GB). Use `node render.mjs --range START END` to render a range, and `node render.mjs --encode` to encode an already complete frame sequence. Renders are computationally intensive, especially with software WebGL.

## Creative references

The pacing and structure draw on product launch motion-design principles: [Product Launch Video skill](https://www.ui-skills.com/skills/memex-lab/product-launch-video) (hook, reveal, showcase, climax, close; layered entrances and staggered motion), and the movement-driven storytelling of Google’s Gemini-era launch work by Ordinary Folk. The visuals, code, and soundtrack are original; all feature names, metric and URL are intentionally placeholders.
