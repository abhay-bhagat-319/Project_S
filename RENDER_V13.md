# Project_S Linear Cinema Demo — Render Log V13

**Output:** `output/Project_S_Linear_Demo_v13.mp4` — 49.9 s, 24 fps, 1198 frames,
h264 video-only, 38.1 MB (6.1 Mbps), mean luma 15.2 (reference 13.7).

Cut built from `render_demo_v11.py` (V13 spec — consolidated critique of V12).

## Timeline (V13)

| # | Shot | Start–End | Source |
|---|------|-----------|--------|
| S1 | Splash / portal promise | 0.0–3.2 | `01_login_splash` 0.00–2.45 |
| S2 | Biometric check-in | 3.2–8.7 (internal cut 5.4) | `02_biometric_checkin` 3.60–4.65 / 5.60–7.20 |
| S3 | 3D ID card flip | 8.7–14.9 | `03_dashboard_digital_id` 2.68–7.30 |
| S4 | What-if simulation | 14.9–20.1 | `04_attendance_whatif` 7.40–13.20 |
| S5 | Admin buffer → 100% ON | 20.1–25.3 | `05_admin_buffer` **4.42**–7.10 |
| S6 | Syllabus → Results modal | 25.3–31.1 (copy swap at 27.74) | `06_marks_results` 5.15–6.15 / 7.85–9.60 |
| **S6b** | **Grade reports (NEW)** | **31.1–34.9** | `08_schedules_reports` **10.7–12.5** |
| S7 | Timetable export / share | 34.9–40.1 | `07_timetable_export` **6.80–10.50** |
| S8 | GitHub release install | 40.1–45.1 | `09_github_release` 12.60–17.30 |
| S9 | Endcard | 45.1–49.9 | flat synthetic |

> The V13 spec inserted a 3.8 s Reports shot while keeping every V12 scene
> duration, so the total is **49.9 s** — outside the original 42–48 s target.
> The explicit insert supersedes that target (flagged in the PR comment).

## Spec fixes (V13)

1. **Copy / factual**
   - S1 sub → `Offline-first. Expo / React Native.`; headline fs 54→50 and the
     login slab pushed right (ax 1330→1450 / 1300→1420) so *Your entire student
     portal.* clears *LDAP Username* by ~45 px.
   - S6 now carries **two copy blocks** swapped at the internal cut (u=0.42):
     seg1 `COURSE SYLLABUS / Syllabus & course details. / Prescribed textbooks…`
     matches the shown Syllabus modal; seg2 keeps the RESULTS block, so
     00:25–27 and 00:28–30 are both correct.
   - S7 sub → `Portrait or landscape. Share as PNG.` (replaces the leftover
     medical-buffer line under *4K Timetable. Share-ready.*).
   - S8 headline is `From GitHub Releases.` (source verified as GitHub).
2. **Trim / continuity / exposure**
   - S5 source now starts at 4.42 s — the in-recording risk-modal flash settles
     at 4.39, so the shot opens clean.
   - S7 source starts at 6.80 s, after the in-recording share-sheet slide
     (6.2–6.7), and the z-modal lift is present from frame 1: exposure/gain is
     locked across grid ↔ share-modal (checked ratio 0.87×, spec limit 1.5×).
   - S3 exposure re-solved with the camera pulled back (sc 0.94→1.06 becomes
     0.76→0.86): CR-80 card p95 = 202 (clean white, was 59).
3. **Framing / crop / blur**
   - S8: special z-modal/scroll treatment removed — plain slab, gentle DOF
     (dof_k 320), scale 0.98→1.04, ty 1560: *New Update Available* header,
     changelog, progress bar and green **Install Now** all inside frame.
   - S5 re-framed (ty 1250→880): the Admin 3-Class Buffer switch stays visible
     at top when CHM353 flips 92.3%→100.0%.
   - S2 seg2 landing (ty 1180, ay 700→560): CPI/SPI graph unclipped at bottom.
   - S7 opening widened (sc 1.26→1.08, end 0.74→0.70): Share/Save-PNG buttons
     stay inside frame at the end of the pull-back.
4. **Motion**
   - `get_cropped()` now blends floor/ceil source frames by fractional position
     (float32 pair window with forward-sliding decode) instead of nearest-frame
     `int(sec*fps)` — kills micro-stutter on the ID flip, what-if resize and
     download progress bar. Transform math audited: float64 throughout, no
     int/round on drifts.
5. **Additions**
   - **S6b (3.8 s)** — *Grade reports, ready to share.* over the Cumulative /
     Semester Grade Report list with verified checkmarks and PDF badges.
     Source stops at 12.5 s: the tap that opens the placeholder PDF viewer
     (12.7–12.8) is deliberately excluded.
   - **Endcard** — crisp un-glowed `Project_S` lockup plus
     `No server, no data breach.` and
     `https://github.com/abhay-bhagat-319/Project_S`, same fade, flat grade.

## QA (`final_qa.py` → ALL PASSED)

- 1198 frames / 49.917 s @ 24.00 fps; all 11 seams detected
  (3.21, 5.42, 8.71, 14.92, 20.12, 25.33, 27.79, 31.12, 34.92, 40.12, 45.12).
- Mean luma 15.18 (reference 13.7, band 10–20); max shot mean 46.2 (S3 —
  the white-card hero shot, intentionally the brightest frame of the cut).
- S3 card p95 = 202 ≥ 195 ✓ · S7 spike ratio 0.87× ≤ 1.5 ✓ ·
  S5 opening monotonic (no flash) ✓ · endcard hold frame-diff 0.01 ✓ ·
  black tail ✓ · h264 video-only ✓.

## Render

```
PROJECT_S_SUB=4 PROJECT_S_WORKERS=2 python render_demo_v11.py
# 10 scenes, 1285 s wall (2 workers), per-scene:
# S1 177.5  S2 274.3  S3 334.2  S4 290.0  S5 282.9
# S6 346.8  S6b 211.0  S7 352.3  S8 277.2  S9 21.5
```
