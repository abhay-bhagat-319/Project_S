# Visual and technical QA — fidelity v2

## Pre-encode gates completed

1. TypeScript check passes.
2. Tests pass for the contiguous nine-shot timeline (3,180 frames at 60 fps), 16 requested QA timestamps, 14 synchronized audio cues, bounded easing and settled attendance agreement with `mobile/src/utils/AttendanceCalc.ts`.
3. All 16 requested PNGs rendered using Remotion `renderStill`; reviewed the 4×4 sheet and paired source comparison before production encoding.
4. `source-comparison.jpg` pairs untouched source app captures with representative film frames. `public/app/provenance.json` records the hybrid raster crops; vector controls/text remain crisp in macro shots.
5. Source-matched UI includes Roboto typography, lavender controls, pastel capsules, rounded cards/pills, floating dock, real Jesse avatar, white fingerprint, actual timetable export previews and actual ID faces. No OS chrome is included in the film.
6. PHY312 uses 16/23 = 69.6% with buffer off; +3 buffer yields 19/23 = 82.6%. Miss Next yields 19/24 = 79.2%, then 19/25 = 76.0%, with Can Miss 2 → 1 → 0.
7. No invented captions, save-success state, demo stamps or disclaimers. Real app copy, the two architecture lines and final lockup remain.

## Preserved rendering system

- CameraStage, TiltShiftFocus, StudioVignette, FilmGrain, audio cue definitions and timeline are unchanged. Scene framing was adjusted without replacing the optical rig.
- Two synchronized CSS passes provide simulated tilt-shift, not physically traced lens bokeh. Grain uses a seeded monochrome tile; all animation is frame-driven and deterministic.
- Hybrid actual-app assets are explicitly intentional. This is a source-matched React/Remotion product visualization, not newly captured Android footage or a native build.
- Official ID faces are shaded toward matte gray; no white PDF viewer is shown. Cached-download indicators follow the app; file sizes are realistic source/demo values.
- The fictional Breaking Bad–themed student/instructor identity follows supplied app captures. No creator names, handles or credits.

## Production gates

After encoding, `scripts/verify.py` validates both published masters: 53 seconds, 3,180 frames, 1920×1080, 60 fps, H.264 High, yuv420p, limited BT.709, faststart and complete error-free decode. It checks audio presence/absence, sound loudness/peak and final black frame. Results are written to `verification.json` only when all assertions pass.

Both revised masters passed those gates. The final frame is pure black (maximum RGB 0), with no double-range correction needed. `visual-review.jpg` was replaced from 16 frames of the revised encoded master. Exact results are in `verification.json`.

## Limits

The app communicates directly with institute endpoints and caches data/downloads locally. Offline wording does not imply fresh portal requests work offline. No Android compile or device test is claimed: Java/Android SDK are unavailable here. This revision has still-frame/source-comparison review and full final decode; the older timing proxy is not a newly rendered v2 proxy.
