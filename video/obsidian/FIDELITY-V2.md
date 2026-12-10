# Fidelity v2 review

## Scope
Preserves CameraStage, TiltShiftFocus, StudioVignette, FilmGrain, all 14 audio cue frames, and the nine-shot 3,180-frame structure. Edits are UI replacement and scene framing only.

## Pre-encode gates
- TypeScript: pass.
- Attendance/timeline/easing tests: pass. PHY312: 69.6 → 82.6 → 79.2 → 76.0%; Can Miss 2 → 1 → 0 after enabling buffer.
- Sixteen full-resolution QA stills rendered and reviewed, with contact sheet.
- Actual app vs representative film-frame comparison: `source-comparison.jpg`.
- Source crops documented in `public/app/provenance.json`, reproducible via `scripts/extract-assets.py`.

## Visual changes checked
- Cap-only opening and real login/biometric labels; no invented sign-in disclaimers.
- Jesse avatar, real profile labels, colored progress cards, chart legend/Y axis, five-item pill dock.
- Actual attendance course codes, separate admin control, 75% tick and numeric trays.
- Thursday timeline, source course capsules and actual marks text.
- Horizontal and vertical export preview crops; Share / Save PNG, no fabricated save-success state.
- Actual ID faces and document-list styling; realistic PDF sizes, no stamps.
- Architecture shot has exactly two lines; closing lockup enlarged.

## Output status
Both revised masters encoded and passed full verification: 53.000 seconds, 3,180 frames, 1080p60, H.264 High, limited BT.709, full decode, faststart, final RGB 0. No double-range correction was needed. `visual-review.jpg` is extracted from the revised encoded master. See `verification.json` for exact audio/stream results. No native Android build was performed.
