# Orbit direction — motion proof

A new 12-second silent 1080p30 direction test, not the complete showcase. Built from scratch using Three.js: rounded extruded phone geometry, perspective camera movement, directional metallic edge lighting and a live attendance-card texture raised from the screen. The extracted card and underlying screen use exactly the same source frame. No creator credits or names are included. The supplied Linear film was sampled at twelve timestamps to study framing, restrained black backgrounds and oblique UI compositions; the proof does not reproduce all its effects (notably depth of field).

Footage: the supplied `demo-recordings` branch, `04_attendance_history_whatif.mp4`, seconds 7.5–15.5. Other supplied recordings, screenshots and logo are preserved in `assets/` for the next production stage. All sample student records are fictional.

## Rebuild

From repository root, install dependencies with `npm ci --prefix video`. Requires ffmpeg and the Linux libraries for the serverless Chromium build. Extract `video/node_modules/@sparticuz/chromium/bin/al2023.tar.br` into `/tmp/al2023` if Chromium cannot find libnspr4.

```sh
mkdir -p video/project-s-orbit/out/footage
ffmpeg -ss 7.5 -i video/project-s-orbit/assets/recordings/04_attendance_history_whatif.mp4 -t 8 -vf fps=30,scale=540:1200 -q:v 2 video/project-s-orbit/out/footage/%04d.jpg
FFMPEG=ffmpeg node video/project-s-orbit/render.mjs
```

`--stills` writes review frames without rendering the complete MP4. Intermediate frames and the reference-study contact sheet are ignored, and the reference film is not redistributed.

## Next-stage treatment, pending visual feedback

- Open with biometric unlock and a moving camera reveal, not a feature-title slide.
- Connect dashboard, digital ID and attendance with shared screen-space motion.
- Carry the attendance What-If card out of the screen; explicitly label administrative buffer as an estimate.
- Traverse courses, marks, timetable export and downloaded reports with matched pans and focus changes.
- Close on direct IISERB connectivity, local caching, open source, and the app logo. No creator credits. No audio.

Security language must remain qualified: initial login and fresh data require the institute's servers; Project_S has no app-operated backend. Biometric unlock does not replace initial portal authentication.
