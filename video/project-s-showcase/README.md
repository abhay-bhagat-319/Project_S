> **Superseded rendering source.** Published exports from this directory were replaced by [Obsidian Macro](../obsidian/README.md). Source and supplied captures are retained; the commands below can regenerate the historical version.

# Project_S showcase

`project-s-showcase.mp4` is a silent 1:59, 1920×1080, 30 fps product showcase. It uses the supplied synthetic-data captures from the `demo-recordings` branch, including the ID flip, live attendance simulation and timetable walkthrough. The film uses a code-drawn dimensional phone mockup rather than a real 3D phone mesh; footage and screenshot excerpts are composited into it. No audio track is included.

## Rebuild

Requires Python 3, Pillow and ffmpeg with libx264. The captures are in `assets/` and the licensed Space Grotesk font is in `fonts/`.

```sh
python3 -m pip install Pillow
cd video/project-s-showcase
FFMPEG=ffmpeg python3 build.py
```

The full output is `out/project-s-showcase.mp4`; use `--preview` for selected segments. The published MP4 at the project root is a copy of that output. The films use fictional sample data; the in-app update version shown in the source captures is a demo, not a release announcement.

The app's serverless design means there is no Project_S-operated backend, not that the IISERB portal is serverless. Initial sign-in, fresh sync, portal access and update checks require a network. Downloaded reports and cached information are available offline. The optional administrative attendance buffer is a projection, not an eligibility guarantee.
