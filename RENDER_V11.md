# Project_S — Linear-Style Cinema Demo (V11)

Recreation of the `reference/linear-orbit` look: a near-black low-key stage,
Dutch-angle 3D slab in strong perspective, thin physical focal band, and a
film finish — built from the Project_S 60fps Android screen recordings.

## Render pipeline (`render_demo_v11.py`)

| Stage | Technique |
|---|---|
| Camera | Ease-out settle after every hard cut (fast entry → long deceleration) + micro ambient drift so the frame never dies; yaw/pitch/roll keyframes per shot |
| Depth of field | Physical plane-depth CoC (correct under any rotation) with animated rack focus; defocused light dims naturally |
| Motion blur | 180° shutter via **4 sub-frames** per output frame |
| Speed | 60fps → 24fps optical slow-motion speed ramps on hero interactions |
| 3D | Frameless OLED slab with extruded smoked-glass thickness, rim catch-light, light spill into the void, elevated Z-parallax modals with cast shadows |
| Post | bloom → radial chromatic aberration → vignette → exposure + linear gamma + ACES filmic → film grain **last** (kills dark banding) → editorial fades |
| Endcard | Razor-sharp centered logo + Inter wordmark, ease-out-expo reveal, fade to pure black + hold |
| Output | 1920×1080 @ 24fps, CRF 17, **video only (no audio)** |

Edit: 9 scenes over 71.0s — no text overlays anywhere (faithful to the reference).

## Usage

```bash
python3 -m venv .venv
.venv/bin/pip install numpy opencv-python-headless pillow imageio-ffmpeg resvg-py

# assets (already in work/ if present): Inter SemiBold ttf, logo_512.png (from logo.svg)
# recordings/ from the demo-recordings branch

.venv/bin/python render_demo_v11.py --preview   # 9-frame QA contact sheet (~25s)
.venv/bin/python render_demo_v11.py             # full render (~35-40 min on 2 cores)
```

Environment overrides: `PROJECT_S_REC_DIR`, `PROJECT_S_FONT`, `PROJECT_S_LOGO`,
`PROJECT_S_OUT_MP4`, `PROJECT_S_SUB` (sub-frames, default 4), `PROJECT_S_WORKERS`.

## Calibration

The grade is calibrated against the reference by measurement: per-shot mean
luma ≈ 5–24/255 (reference: 2–25), hero whites at 215–227 (reference: 221–254),
endcard mean ≈ 1.7–2.4 (reference: 1.7). Run `--preview` and check the printed
`luma` values against those bands after any change.
