# Project_S — Linear-Style Cinema Demo (V12)

V12 revision of the Linear-reference recreation: 46.1s cut (V11 was 71s),
left-column copy restored in the void, recording glitches cut out, stronger
depth cues, and a hue-preserving grade. Renderer: `render_demo_v11.py`
(filename kept for history; runs the V12 timeline).

## What changed vs V11

| Area | V11 | V12 |
|---|---|---|
| Duration | 71.0s | **46.1s** (S1 3.2 / S2 5.5 / S3 6.2 / S4 5.2 / S5 5.2 / S6 5.8 / S7 5.2 / S8 5.0 / S9 4.8) |
| Copy | none (void only) | **left-column copy every shot**: accent-dot problem line, masked slide-up headline (Inter SemiBold 54), quiet sub (Inter Regular 20) — drawn after the lens grade so type stays razor-sharp; grain still lands on top |
| Recording glitches | baked in | **cut out via `src_segs`** (hard cuts inside a scene): S2 mint checkmark (src 4.65) → straight to unlocked dashboard (5.6), skipping the 4.7–5.5 black glitch; S6 static Syllabus (5.15→6.15) → straight to the rising Evaluation & Marks modal (7.85→9.6), skipping the dead scroll + "Slot Slot"/"Credits Cr" bug badges; S1 ends at src 2.45 before the splash fade-out; S3 catches the 3D card open (2.9–3.3) and ends at 7.3 before the edit drawer; S5 ends at 7.1 while 100.0% still shows (toggle flips OFF at 7.2) |
| Grade | per-channel exposure→gamma→ACES, cool shadow floor | **luma-based tonemap**: luminance gets exposure/gamma/ACES, RGB reconstructed by ratio → hue & saturation preserved; cool floor removed; pool glow cut to a whisper; SAT 1.05→1.02 |
| Endcard | exp 1.8 + bloom halo | **flat grade** (`flat=True`): no bloom/CA/tone-shaping → pure #000000, whites at 255, no halo |
| DOF | dof_k 215–255 | **dof_k 150–320 per scene** (hero-sharp bands from the CoC model: heroes stay crisp, screen edges fall off), sigmas (1.2, 3.4, 7.5), falloff 0.84 |
| Z-separation | modal lift 42–46, shadow 0.60 | lift 78–88, shadow 0.74 @ blur 8, edge slices 22/11 px |
| Camera | one orbit style per shot | **opposing angles** (yaw −15↔+14, alternating roll), bigger swings, real pull-back reveals (S7 scale 1.26→0.74 also fixes the cropped Export preview), ambient drift ×1.6 |
| Content framing | guessed anchors | `ty` and focus `fy` **measured from the recordings**: laplacian-weighted detail centroids per source time (brightness medians mislead — they chase glow, not detail) |
| Grain | uniform ~3/255 (V12 draft) | **V11 filmic model**: ~1.8/255 luma-weighted (texture in shadows/mids, clean highlights) — keeps blacks pure and the bitrate sane |

## Timeline (24 fps)

| # | scene | t | source range (internal cuts marked ↕) |
|---|---|---|---|
| S1 | Shiksha Portal macro | 0.0–3.2 | 0.40→2.45 |
| S2 | Unlock + CPI pull-back | 3.2–8.7 | 3.60→4.65 ↕ 5.60→7.20 |
| S3 | 3D ID open + flip | 8.7–14.9 | 2.68→7.30 |
| S4 | What-if simulator | 14.9–20.1 | 7.40→13.20 |
| S5 | Bunk tracker (100.0% ON) | 20.1–25.3 | 4.30→7.10 |
| S6 | Syllabus → Evaluation & Marks | 25.3–31.1 | 5.15→6.15 ↕ 7.85→9.60 |
| S7 | Timetable Export pull-back | 31.1–36.3 | 5.40→10.50 |
| S8 | OTA install push-in | 36.3–41.3 | 12.60→17.30 |
| S9 | Endcard (flat grade) | 41.3–46.1 | — |

Post order per frame: 4× sub-frame motion blur → bloom → CA → vignette →
exposure → luma-ACES → SAT → **sharp overlays (copy / endcard)** → grain last →
fades.

## Usage

```bash
.venv/bin/python render_demo_v11.py --preview   # 9-frame QA contact sheet (~25s)
.venv/bin/python render_demo_v11.py             # full render (~20-35 min, 2 workers)
.venv/bin/python work/final_qa.py               # deliverable QA (cuts, grade, endcard)
```

Env overrides: `PROJECT_S_REC_DIR`, `PROJECT_S_FONT`, `PROJECT_S_FONT_REG`,
`PROJECT_S_LOGO`, `PROJECT_S_OUT_MP4`, `PROJECT_S_SUB` (4), `PROJECT_S_WORKERS` (2).

## Calibration

Per-scene `(exp, gam)` solved offline against raw canvases for target shot
means 13–19/255 (reference band 13.7 global). Preview prints per-frame luma —
keep scenes in 11–19 and the endcard ≈ 2.0. Raw canvases cached in
`work/v12_raws.npy` for re-solving without a re-render.
