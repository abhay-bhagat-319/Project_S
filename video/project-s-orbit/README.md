> **Superseded rendering source.** Published exports from this directory were replaced by [Obsidian Macro](../obsidian/README.md). Source and supplied captures are retained; the commands below can regenerate the historical version.

# Project_S — Orbit showcase

`project-s-orbit.mp4` is the full 91-second silent 1920×1080/30fps showcase in the approved near-black Three.js direction. It uses the supplied fictional-data recordings and logo. The earlier `motion-proof.mp4` remains as a reference, not the latest deliverable.

## Latest revision

- Matched rounded silhouettes on both face and backing of the lifted attendance card. An ExtrudeGeometry generated from the same circular-arc Shape replaces the thin RoundedBoxGeometry that caused sharp corners.
- Matching alpha clipping for the source crop; lifted pixels removed from the underlying screen while raised.
- Lift shortened from 1.7s to 0.8s with a fast-start, smooth-settle curve; bounded quintic camera transitions.
- Copy moved to 31% viewport height, with larger, brighter supporting text and Space Grotesk typography.
- Covers initial sign-in, subsequent biometric unlock, dashboard, digital ID, attendance simulation, optional admin buffer, courses/marks, timetable/export, schedules/reports, embedded portal, updates, local caching and open source.
- No audio, creator name, handle or credits in the rendered film. Fictional student/instructor data remains visible.

`DIRECTION.md` records the specific motion-design skills reviewed and the changes applied. `shots.json` contains the authored shot sequence; `prepare.py` writes it and decodes the selected source takes. `proof.html` preserves the original direction test.

## Rebuild

Run from the repository root. Requires Node 22+, Python 3 and ffmpeg with libx264.

```sh
npm ci --prefix video
FFMPEG=ffmpeg python3 video/project-s-orbit/prepare.py
FFMPEG=ffmpeg node video/project-s-orbit/render.mjs
```

`node video/project-s-orbit/render.mjs --stills` renders review frames only. Intermediate footage and review frames live in ignored `out/`. The published MP4 is outside that directory so it persists.

On minimal Linux systems, Chromium requires the libraries in `video/node_modules/@sparticuz/chromium/bin/al2023.tar.br` decompressed and extracted under `/tmp/al2023`. The renderer sets `LD_LIBRARY_PATH=/tmp/al2023/lib`.

## Accuracy

Uses supplied source captures rather than claiming a fresh native Android build. The displayed update version is synthetic demo content, not a release announcement. Digital ID is a reference convenience, not a claim of official physical-ID equivalence. The administrative attendance buffer is an estimate, not guaranteed eligibility. Initial login and fresh data require institute servers; “no Project_S backend” does not mean no external servers. Cached data and downloaded reports, not all features, are available offline.

## Verification performed

- Prepared source coverage checked for every shot (first frame, last frame and expected frame count).
- Full published MP4 decoded without errors: 91s, 2,730 frames, 1920×1080/30fps, no audio stream.
- Reviewed rendered stills across authentication, digital ID, raised attendance card, buffer, syllabus, timetable export, reports, portal, update and end cards.
- To rerun: `FFMPEG=ffmpeg python3 video/project-s-orbit/verify.py` after preparation and rendering.
