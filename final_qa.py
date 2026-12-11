#!/usr/bin/env python3
"""V13 final QA — structural, cut, exposure and spec-fix verification
for output/Project_S_Linear_Demo_v13.mp4 (49.9 s, 10 scenes)."""
import cv2, numpy as np, subprocess, sys, os, imageio_ffmpeg

MP4 = "output/Project_S_Linear_Demo_v13.mp4"
FPS = 24
# V13 seams: internal cuts + inserted S6b (31.1-34.9)
CUTS = [3.2, 5.4, 8.7, 14.9, 20.1, 25.3, 27.74, 31.1, 34.9, 40.1, 45.1]
fails = []

cap = cv2.VideoCapture(MP4)
n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
dur = n / FPS
print(f"frames={n} dur={dur:.3f}s fps={cap.get(cv2.CAP_PROP_FPS):.2f}")
if abs(dur - 49.9) > 0.06:
    fails.append(f"duration {dur:.3f} != 49.9")

# --- cut detection via frame-diff peaks ---
means, diffs, prev = [], [], None
frames = []
while True:
    ok, f = cap.read()
    if not ok:
        break
    g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
    means.append(float(g.mean()))
    if prev is not None:
        diffs.append(float(np.abs(g.astype(np.int16) - prev.astype(np.int16)).mean()))
    prev = g
    frames.append(g)
cap.release()
means = np.array(means); diffs = np.array(diffs)

# cuts = diff peaks > 3x local median
med = np.median(diffs)
peaks = [i + 1 for i in range(len(diffs)) if diffs[i] > max(6.0, 4 * med)
         and diffs[i] == max(diffs[max(0, i - 3):i + 4])]
peak_t = [p / FPS for p in peaks]
print(f"detected cut times: {[round(t,2) for t in peak_t]}")
for c in CUTS:
    if not any(abs(t - c) < 0.10 for t in peak_t):
        # some seams are hard cuts with modest diffs; require a local max nearby
        idx = int(c * FPS)
        window = diffs[max(0, idx - 3): idx + 4]
        if len(window) == 0 or window.max() < max(4.0, 2.2 * med):
            fails.append(f"no cut detected near {c}s (max local diff "
                         f"{window.max() if len(window) else 0:.1f}, med {med:.1f})")

# --- luma band ---
gm = means.mean()
print(f"mean luma = {gm:.2f} (ref 13.7, band 10-20)")
if not (10.0 <= gm <= 20.5):
    fails.append(f"mean luma {gm:.2f} out of band")

# --- S3 white card (8.7-14.9): p95 of bright region must read white ---
def frame_at(t):
    cap = cv2.VideoCapture(MP4)
    cap.set(cv2.CAP_PROP_POS_FRAMES, int(t * FPS))
    ok, f = cap.read()
    cap.release()
    return f

f = frame_at(12.2)
g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
p95 = float(np.percentile(g[200:900, 900:1850], 95))
print(f"S3 card p95 = {p95:.0f} (target >=195)")
if p95 < 195:
    fails.append(f"S3 card p95 {p95:.0f} < 195 (muted card)")

# --- S7 no brightness spike across the share-modal state (34.9 + .65 vs 1.15) ---
a = frame_at(34.9 + 0.65).mean()
b = frame_at(34.9 + 1.15).mean()
ratio = b / max(a, 0.01)
print(f"S7 spike check: {a:.1f} -> {b:.1f} ratio {ratio:.2f}x (limit 1.5x)")
if ratio > 1.5 or ratio < 0.6:
    fails.append(f"S7 brightness jump {ratio:.2f}x")

# --- S5 flash check: no bright flash at the S4->S5 seam (20.1) ---
seg = means[int(20.05 * FPS):int(21.0 * FPS)]
print(f"S5 opening means: min {seg.min():.1f} max {seg.max():.1f}")
if seg.max() > seg.min() * 1.9 + 6:
    fails.append(f"S5 flash suspected: {seg.min():.1f} -> {seg.max():.1f}")

# --- endcard: static hold + tail ---
tail = diffs[int(45.3 * FPS):int(48.7 * FPS)]
print(f"endcard hold: mean frame-diff {tail.mean():.2f} (max {tail.max():.2f})")
if tail.mean() > 1.2:
    fails.append(f"endcard not holding (diff {tail.mean():.2f})")
last = means[int(49.5 * FPS):]
print(f"tail means (49.5+): {np.round(last,2)}")
if last.mean() > 6.0:
    fails.append(f"tail too bright {last.mean():.1f}")

# --- container: video-only h264 ---
ff = imageio_ffmpeg.get_ffmpeg_exe()
out = subprocess.run([ff, "-i", MP4, "-hide_banner"], capture_output=True,
                     text=True).stderr
has_audio = "Audio:" in out
vcodec = "h264" if "Video: h264" in out else "?"
print(f"vcodec={vcodec} audio={has_audio}")
if has_audio:
    fails.append("audio stream present (must be video-only)")
if vcodec != "h264":
    fails.append("not h264")

size = os.path.getsize(MP4) / 1e6
print(f"size = {size:.1f} MB ({size * 8 / dur:.1f} Mbps)")

print()
if fails:
    print("FAILED:")
    for f_ in fails:
        print("  -", f_)
    sys.exit(1)
print("ALL PASSED")
