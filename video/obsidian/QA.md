# Visual and technical QA

## Gates completed before production render

1. TypeScript check passes.
2. Unit tests verify contiguous nine-shot timeline (3,180 frames at 60 fps), 16 requested QA timestamps, 14 in-range audio cues, bounded easing and exact attendance agreement with `mobile/src/utils/AttendanceCalc.ts`.
3. All 16 requested PNGs rendered with Remotion `renderStill`; the CLI `remotion still` entry point also verified. Reviewed the 4×4 contact sheet and enlarged the interaction frames.
4. Fixed two composition defects identified in early stills: top-edge buffer-toggle clipping and export-modal title clipping. Changed active-focus bands to horizontal/top-to-bottom pulls for controls, scores and documents so sharp focus follows the actual interaction instead of merely the panel center.
5. Final stills cover logo, auth/verification, all three cascade panels, simulated miss, buffer on, marks, both export orientations, matte ID reverse, cached documents, architecture and lockup.
6. Generated a 960×540/30fps 53-second timing proxy using every second authored frame (not a changed timeline). Full proxy decoded successfully. Camera motion and state changes remain tied to the 60 fps source timeline.
7. Tested final authored frame 3,179: every RGB pixel is exactly zero. The ambient pool now fades out with the lockup.

## Rendering decisions

- Recreated React/SVG product visualization, not new Android footage or a native app build. No raw MP4/screenshot textures in hero scenes.
- Two synchronized CSS passes, one blurred/dimmed and one gradient-masked sharp pass; this is simulated tilt-shift, not physically traced lens bokeh.
- A small, seeded monochrome noise tile replaces a full-frame animated SVG turbulence filter. It is the only raster texture besides font glyph rasterization; app UI remains declarative. Deterministic offsets retain anti-banding texture while making software rendering practical.
- Compared software-composited and GL stills: mean RGB difference below 1/255, including the changed grain. Pure CSS 3D works without a hardware GPU.
- Fictional Breaking Bad–themed student/instructor data is retained. File sizes are illustrative and labeled as such within the document component. No creator names/handles/credits.

## Factual corrections to the supplied draft

- Current app buffer is **3 classes**, not 2.
- For the demo baseline, 26/28 = 92.9%; one missed class gives 26/29 = 89.7%; two give 26/30 = 86.7%. Applying the +3 buffer produces 29/30 = **96.7%**, not 96.6%.
- The second course has only two absences: +2 buffered within the +3 allowance produces 100.0%.
- PNG dimensions depend on layout; the film says “High-resolution PNG” rather than advertising fixed 2400×1440 output.
- Biometrics are shown as a stylized device interaction after initial sign-in, not a replacement for LDAP authentication.
- Offline language is qualified: fresh data needs a connection; downloaded reports remain available offline.

## Audio

14 source-timeline cues drive a seeded, procedural stereo design: filtered air, short damped taps and a low, non-melodic pad. No third-party music or speech. Two-pass loudness normalization targets -14 LUFS integrated and -2 dBTP; generated WAV measured -14.03 LUFS / -2.00 dBTP before AAC encoding. Audio is an optional mix; a silent master is retained.

Final encoded stream verification is recorded in `verification.json` after production rendering and muxing. No claim is made that automated stream checks substitute for subjective playback on every display or speaker.

## Color-range gate

A one-second production encode test revealed that adding a manual PC→TV scale filter after Remotion's BT.709 zscale converted the range twice, lifting black to RGB 16. The renderer was corrected to let Remotion perform the single conversion. For intermediate halves already in flight, `finish.py` detects the raised authored-black end frame and inverts the second luma/chroma transfer before the final CRF 15 publication encode. A test-frame comparison improved from 13.91 to 1.85 mean absolute RGB error against the PNG review frame; the black corner returned to RGB 0. The applied range grade is explicitly recorded in final verification. Future correctly ranged renders skip the correction. Published streams must pass the final-frame RGB ≤2 gate.

## Published master results

- Both files: 53.000s, 3,180 frames, 1920×1080, 60fps, H.264 High, yuv420p limited range / BT.709, faststart metadata before media payload.
- Both complete streams decoded without reported errors.
- AAC mix: -14.1 LUFS integrated, -1.76 dBTP measured after encoding; stereo 48kHz. Silent master contains no audio stream.
- Last encoded frame maximum RGB is 2 (near-black quantization floor).
- Re-extracted all 16 review timestamps from the published sound master, inspected the resulting contact sheet and retained it as `visual-review.jpg`. Primary interaction framing and tone match the reviewed vector stills.
- Superseded large movie exports were removed; older source renderers and user-provided captures are retained.
