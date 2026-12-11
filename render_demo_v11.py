"""
Project_S — Linear-Style Cinema Demo Renderer (V12)
====================================================
A faithful recreation of the reference/linear-orbit look, built from the
Project_S 60fps Android screen recordings.

Visual language (matched to the reference by measurement):
  * Near-black low-key stage (reference mean luma ~14/255), aggressive crop,
    slab bleeding off frame, quiet void on one side.
  * Dutch-angle 3D slab in strong perspective (roll/yaw/pitch keyframes),
    extruded smoked-glass thickness, razor rim catch-light.
  * Depth-based THIN FOCAL BAND (physical plane depth, not screen-Y) with
    animated rack focus; defocused light dims (natural falloff).
  * Ease-out camera settle after every hard cut (fast entry -> long
    deceleration) + micro ambient drift so the frame never dies.
  * 180-degree shutter MOTION BLUR via 4 sub-frames per output frame.
  * Speed-ramped 60fps -> 24fps optical slow motion on hero interactions.
  * Post chain: bloom -> chromatic aberration -> vignette -> filmic grade
    -> film grain LAST (kills banding in the dark stage) -> editorial fades.
  * No text overlays anywhere. Ends on a razor-sharp centered
    logo + wordmark lockup fading to pure black (video only, no audio).

Usage:
  python3 render_demo_v11.py --preview   # 9-frame QA contact sheet + timing
  python3 render_demo_v11.py             # full 1080p @ 24fps render

Env overrides:
  PROJECT_S_REC_DIR, PROJECT_S_FONT, PROJECT_S_LOGO, PROJECT_S_OUT_MP4,
  PROJECT_S_SUB (sub-frames per frame, default 4), PROJECT_S_WORKERS
"""

import os
import shutil


# V12: thinner focal band than V11 (guides the eye to the active element)
SIGMAS = (1.2, 3.4, 7.5)
FALLOFF = 0.84


def _ffmpeg_exe():
    p = shutil.which("ffmpeg")
    if p:
        return p
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return "ffmpeg"


# Single-threaded workers: 2 processes x N OpenCV/OMP threads on 2 cores
# oversubscribes badly — set BEFORE numpy/cv2 import.
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

import sys
import math
import time
import subprocess
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

cv2.setNumThreads(1)

# ----------------------------------------------------------------------------
# CANVAS & TIMING
# ----------------------------------------------------------------------------
W, H = 1920, 1080
FPS = 24
SHUTTER = 0.5               # 180-degree film shutter
SUB = int(os.environ.get("PROJECT_S_SUB", "4"))       # sub-frames (final=4)
WORKERS = int(os.environ.get("PROJECT_S_WORKERS", "2"))
CROP_TOP = 116              # strip Android status bar
CROP_BOT = 60               # strip Android gesture bar
PH_W, PH_H = 1080, 2224     # cropped phone screen

REC_DIR = os.environ.get("PROJECT_S_REC_DIR", "recordings")
FONT_SEMI = os.environ.get(
    "PROJECT_S_FONT",
    "work/fonts/package/600SemiBold/Inter_600SemiBold.ttf")
FONT_REG = os.environ.get(
    "PROJECT_S_FONT_REG",
    "work/fonts/package/400Regular/Inter_400Regular.ttf")
LOGO_PATH = os.environ.get("PROJECT_S_LOGO", "work/logo_512.png")
OUT_DIR = os.environ.get("PROJECT_S_OUT_DIR", "output")
PREV_DIR = os.path.join(OUT_DIR, "preview")
OUT_MP4 = os.environ.get(
    "PROJECT_S_OUT_MP4", os.path.join(OUT_DIR, "Project_S_Linear_Demo_v12.mp4"))

os.makedirs(PREV_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_MP4) or ".", exist_ok=True)

# Grade knobs (tuned against reference measurements)
EXPOSURE = 1.5
BLOOM_THR = 0.62
BLOOM_A1, BLOOM_A2 = 0.11, 0.07
CA_K = 0.0016               # radial chromatic aberration strength
VIG_AMT = 0.34
SAT = 1.02
LUM_R, LUM_G, LUM_B = 0.2126, 0.7152, 0.0722   # Rec.709 luma
BLOOM_AMT = 0.10             # V12: slightly softer glow than V11's 0.11
CA_AMT = CA_K

BG = (0.0, 0.0, 0.0)        # pure black stage


# ----------------------------------------------------------------------------
# EASING & TIME
# ----------------------------------------------------------------------------
def clamp(x, a=0.0, b=1.0):
    return a if x < a else (b if x > b else x)


def ease_out_cubic(t):
    t = clamp(t)
    return 1.0 - (1.0 - t) ** 3


def ease_out_quart(t):
    t = clamp(t)
    return 1.0 - (1.0 - t) ** 4


def ease_out_quint(t):
    t = clamp(t)
    return 1.0 - (1.0 - t) ** 5


def ease_out_expo(t):
    t = clamp(t)
    return 1.0 if t >= 1.0 else 1.0 - 2.0 ** (-10.0 * t)


def ease_in_out_cubic(t):
    t = clamp(t)
    return 4 * t * t * t if t < 0.5 else 1 - ((-2 * t + 2) ** 3) / 2


def lerp(a, b, t):
    return a + (b - a) * t


def lerp2(a, b, t):
    return (lerp(a[0], b[0], t), lerp(a[1], b[1], t))


def settle(u):
    """Linear's engineered camera settle: instant entry, long deceleration."""
    return ease_out_quart(clamp(u))


def ambient(t, seed, amp, period):
    """Micro drift so the frame never fully stops (<5% of hero travel)."""
    ph = seed * 2.399963
    return amp * math.sin(2 * math.pi * t / period + ph)


def speed_ramp(u, t0, t1, valleys):
    """Integrates playback velocity -> source timestamp (60fps -> optical slo-mo)."""
    u = clamp(u)
    steps = 120
    xs = np.linspace(0.0, 1.0, steps + 1)
    vel = np.ones_like(xs)
    for c, w, d in valleys:
        vel -= d * np.exp(-((xs - c) / w) ** 2)
    vel = np.clip(vel, 0.12, 3.0)
    cum = np.cumsum(vel)
    cum = (cum - cum[0]) / (cum[-1] - cum[0])
    return t0 + float(np.interp(u, xs, cum)) * (t1 - t0)


def map_src(sc, u):
    """
    Maps scene progress u in [0,1] -> source timestamp.
    Scenes may define src_segs = [(u0, u1, s0, s1, valleys), ...]; a jump
    between segment endpoints is an INTERNAL HARD CUT (e.g. mint checkmark
    straight into the unlocked dashboard, syllabus straight to Marks).
    """
    segs = sc["src_segs"]
    for i, (u0, u1, s0, s1, valleys) in enumerate(segs):
        if u < u1 or i == len(segs) - 1:
            lu = clamp((u - u0) / max(u1 - u0, 1e-6))
            return speed_ramp(lu, s0, s1, valleys)
    return segs[-1][3]


# ----------------------------------------------------------------------------
# CACHES: fonts, grain, lens maps
# ----------------------------------------------------------------------------
_FONTS = {}


def get_font(size, path=FONT_SEMI):
    key = (size, path)
    if key not in _FONTS:
        _FONTS[key] = ImageFont.truetype(path, size)
    return _FONTS[key]


def get_reg(size):
    return get_font(size, FONT_REG)


_GRAIN = None


def get_grain():
    """Pre-blurred mono + chroma grain tiles (grain is applied LAST in post)."""
    global _GRAIN
    if _GRAIN is None:
        rng = np.random.default_rng(20261211)
        sh, sw = H + 256, W + 256
        mono = rng.normal(0, 1, (sh, sw)).astype(np.float32)
        mono = cv2.GaussianBlur(mono, (0, 0), 0.45) * 2.1
        chroma = [cv2.GaussianBlur(rng.normal(0, 1, (sh, sw)).astype(np.float32),
                                   (0, 0), 0.6) * 0.5 for _ in range(2)]
        _GRAIN = (mono, chroma[0], chroma[1])
    return _GRAIN


_VIGNETTE = None


def get_vignette():
    global _VIGNETTE
    if _VIGNETTE is None:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        rx, ry = W * 0.62, H * 0.72
        r = np.sqrt(((xx - W / 2) / rx) ** 2 + ((yy - H / 2) / ry) ** 2)
        v = 1.0 - VIG_AMT * np.clip(r, 0, 1) ** 2.3
        _VIGNETTE = v[:, :, None].astype(np.float32)
    return _VIGNETTE


_CA_MAPS = None


def get_ca_maps():
    """Radial CA sample maps (R expands, B contracts) — cached."""
    global _CA_MAPS
    if _CA_MAPS is None:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        maps = []
        for k in (CA_K, 0.0, -CA_K):
            mapx = W / 2 + (xx - W / 2) * (1.0 + k)
            mapy = H / 2 + (yy - H / 2) * (1.0 + k)
            maps.append((mapx, mapy))
        _CA_MAPS = maps
    return _CA_MAPS


# ----------------------------------------------------------------------------
# SOURCE FOOTAGE
# ----------------------------------------------------------------------------
class VideoClip:
    def __init__(self, filename):
        self.cap = cv2.VideoCapture(os.path.join(REC_DIR, filename))
        if not self.cap.isOpened():
            raise RuntimeError(f"cannot open recording: {filename}")
        self.fps = self.cap.get(cv2.CAP_PROP_FPS) or 60.0
        self.total = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT))
        self.a_idx = None      # decoded pair for temporal blending
        self.b_idx = None
        self.f_a = None
        self.f_b = None

    def get_cropped(self, sec):
        """Temporal-blend pulldown: blends floor/ceil source frames by the
        fractional position instead of nearest-frame snapping, so 60fps ->
        24fps slow-motion (ID flip, what-if resize, progress bar) has no
        micro-stutter. Returns float32 (0-255)."""
        total = max(self.total, 2)
        pos = clamp(sec * self.fps, 0.0, total - 1 - 1e-4)
        i0 = int(math.floor(pos))
        i1 = min(i0 + 1, total - 1)
        w = pos - i0
        if not (self.a_idx == i0 and self.b_idx == i1):
            if self.a_idx is not None and i0 == self.b_idx and i1 == i0 + 1:
                # slide forward one frame (the common full-render path)
                self.a_idx, self.f_a = self.b_idx, self.f_b
                ok, frame = self.cap.read()
                if ok and frame is not None:
                    self.b_idx = self.a_idx + 1
                    self.f_b = frame[CROP_TOP:2400 - CROP_BOT, :].astype(np.float32)
                else:
                    self.b_idx, self.f_b = self.a_idx, self.f_a
            else:
                # backwards or jump -> hard seek to i0, decode the pair
                self.cap.set(cv2.CAP_PROP_POS_FRAMES, i0)
                ok, f0 = self.cap.read()
                if not ok or f0 is None:
                    z = np.zeros((PH_H, PH_W, 3), dtype=np.float32)
                    self.a_idx = self.b_idx = i0
                    self.f_a = self.f_b = z
                else:
                    self.a_idx = i0
                    self.f_a = f0[CROP_TOP:2400 - CROP_BOT, :].astype(np.float32)
                    if i1 > i0:
                        ok1, f1 = self.cap.read()
                        if ok1 and f1 is not None:
                            self.b_idx = i1
                            self.f_b = f1[CROP_TOP:2400 - CROP_BOT, :].astype(np.float32)
                        else:
                            self.b_idx, self.f_b = i0, self.f_a
                    else:
                        self.b_idx, self.f_b = i0, self.f_a
        if w <= 1e-6 or self.a_idx == self.b_idx:
            return self.f_a
        if w >= 1.0 - 1e-6:
            return self.f_b
        return self.f_a * (1.0 - w) + self.f_b * w

    def close(self):
        self.cap.release()


# ----------------------------------------------------------------------------
# FRAMELESS GLASS SLAB ASSETS
# ----------------------------------------------------------------------------
_SLAB = None


def get_slab_assets():
    global _SLAB
    if _SLAB is None:
        img_mask = Image.new("L", (PH_W, PH_H), 0)
        ImageDraw.Draw(img_mask).rounded_rectangle(
            [0, 0, PH_W - 1, PH_H - 1], radius=26, fill=255)
        alpha = np.array(img_mask, dtype=np.float32) / 255.0

        img_rim = Image.new("L", (PH_W, PH_H), 0)
        ImageDraw.Draw(img_rim).rounded_rectangle(
            [0, 0, PH_W - 1, PH_H - 1], radius=26, outline=255, width=2)
        rim = np.array(img_rim, dtype=np.float32) / 255.0

        sw, sh = PH_W // 2, PH_H // 2
        edge = np.zeros((sh, sw, 4), dtype=np.uint8)
        yy = np.linspace(0.0, 1.0, sh, dtype=np.float32)[:, None]
        sheen = (44.0 + 18.0 * np.sin(yy * np.pi * 2.2)).astype(np.uint8)
        edge[:, :, 0] = sheen + 8
        edge[:, :, 1] = sheen + 3
        edge[:, :, 2] = sheen + 2
        edge[:, :, 3] = cv2.resize((alpha * 255.0).astype(np.uint8),
                                   (sw, sh), interpolation=cv2.INTER_AREA)
        alpha_u8 = (alpha * 255.0).astype(np.uint8)
        _SLAB = (alpha, alpha_u8, rim, edge, sw, sh)
    return _SLAB


_YY = np.arange(PH_H, dtype=np.float32)[:, None]


def prepare_screen(crop, R, scale, focus_src, dof_k, sigmas, falloff,
                   force_global=0.0):
    """
    Thin focal band DOF driven by PHYSICAL plane depth.

    For the front plane (object z=0), camera depth is linear in object x,y:
        z = fl + R[2,0]*x + R[2,1]*y
    The CoC field is smooth, so it is evaluated at HALF res, the three blur
    tiers are blended there (weights sum to 1-w0), and only the sharp tier +
    one upsize touch full res — a true lens model, cheap.
    """
    fx, fy = focus_src
    z_focus = 1850.0 + R[2, 0] * (fx - PH_W * 0.5) * scale + \
        R[2, 1] * (fy - PH_H * 0.5) * scale
    zmap_h = 1850.0 + R[2, 0] * (_XXH - PH_W * 0.25) * scale + \
        R[2, 1] * (_YYH - PH_H * 0.25) * scale
    coc_h = np.clip(np.abs(zmap_h - z_focus) / max(dof_k, 1.0), 0.0, 1.0)
    if force_global > 0.0:
        coc_h = np.maximum(coc_h, clamp(force_global))

    s = coc_h * 3.0
    w0h = np.clip(1.0 - s, 0.0, 1.0)[:, :, None]
    w1h = np.clip(1.0 - np.abs(s - 1.0), 0.0, 1.0)[:, :, None]
    w2h = np.clip(1.0 - np.abs(s - 2.0), 0.0, 1.0)[:, :, None]
    w3h = np.clip(s - 2.0, 0.0, 1.0)[:, :, None]

    t0 = crop.astype(np.float32)
    half = cv2.resize(crop, (PH_W // 2, PH_H // 2), interpolation=cv2.INTER_AREA)
    s1, s2, s3 = sigmas
    t1 = cv2.GaussianBlur(half, (0, 0), s1).astype(np.float32)
    t2 = cv2.GaussianBlur(half, (0, 0), s2).astype(np.float32)
    t3 = cv2.GaussianBlur(half, (0, 0), s3).astype(np.float32)
    # blurred group at half res (w1+w2+w3 = 1-w0) -> single full-res upsize
    B = cv2.resize(t1 * w1h + t2 * w2h + t3 * w3h, (PH_W, PH_H),
                   interpolation=cv2.INTER_LINEAR)
    w0 = cv2.resize(w0h, (PH_W, PH_H),
                    interpolation=cv2.INTER_LINEAR)[:, :, None]
    lum_h = (1.0 - (1.0 - falloff) * (coc_h ** 1.4))[:, :, None]
    lum = cv2.resize(lum_h, (PH_W, PH_H),
                     interpolation=cv2.INTER_LINEAR)[:, :, None]

    np.multiply(t0, w0, out=t0)
    np.add(t0, B, out=t0)
    np.multiply(t0, lum, out=t0)
    screen = t0

    _, alpha_u8, rim, _, _, _ = get_slab_assets()
    screen[:, :, 0] += rim * 30.0
    screen[:, :, 1] += rim * 27.0
    screen[:, :, 2] += rim * 27.0
    np.clip(screen, 0, 255, out=screen)
    buf = _SCREEN_BUF
    buf[:, :, :3] = screen   # numpy casts in place, already clipped
    buf[:, :, 3] = alpha_u8
    return buf


# shared RGBA output buffer for prepare_screen (single-threaded per process)
_SCREEN_BUF = np.empty((PH_H, PH_W, 4), dtype=np.uint8)

# half-res coordinate grids (CoC field is smooth -> evaluated at half res)
_XXH = np.arange(PH_W // 2, dtype=np.float32)[None, :]
_YYH = np.arange(PH_H // 2, dtype=np.float32)[:, None]


# modal cache -----------------------------------------------------------------
_MODAL_CACHE = {}


def prepare_modal(crop, box, radius=32):
    x0, y0, x1, y1 = box
    card = crop[y0:y1, x0:x1].astype(np.float32)
    ch, cw = card.shape[:2]
    key = (cw, ch, radius)
    if key not in _MODAL_CACHE:
        im = Image.new("L", (cw, ch), 0)
        ImageDraw.Draw(im).rounded_rectangle(
            [0, 0, cw - 1, ch - 1], radius=radius, fill=255)
        al = np.array(im, dtype=np.float32) / 255.0
        rm = Image.new("L", (cw, ch), 0)
        ImageDraw.Draw(rm).rounded_rectangle(
            [0, 0, cw - 1, ch - 1], radius=radius, outline=255, width=2)
        rimm = np.array(rm, dtype=np.float32) / 255.0
        sw, sh = max(2, cw // 2), max(2, ch // 2)
        es = np.zeros((sh, sw, 4), dtype=np.uint8)
        es[:, :, 0], es[:, :, 1], es[:, :, 2] = 56, 50, 52
        es[:, :, 3] = cv2.resize((al * 255.0).astype(np.uint8),
                                 (sw, sh), interpolation=cv2.INTER_AREA)
        _MODAL_CACHE[key] = (al, rimm, es, sw, sh)
    al, rimm, es, sw, sh = _MODAL_CACHE[key]
    card += rimm[:, :, None] * 26.0
    card = np.clip(card, 0, 255)
    return np.dstack([card, al * 255.0]).astype(np.uint8), es, sw, sh


# ----------------------------------------------------------------------------
# 3D PROJECTION (yaw / pitch / ROLL) + GLASS EXTRUSION
# ----------------------------------------------------------------------------
FL = 1850.0


def rot_matrix(yaw_deg, pitch_deg):
    ry = math.radians(yaw_deg)
    rx = math.radians(pitch_deg)
    Ry = np.array([[math.cos(ry), 0, math.sin(ry)],
                   [0, 1, 0],
                   [-math.sin(ry), 0, math.cos(ry)]])
    Rx = np.array([[1, 0, 0],
                   [0, math.cos(rx), -math.sin(rx)],
                   [0, math.sin(rx), math.cos(rx)]])
    return Rx @ Ry


def project(pts3d, cx, cy, R):
    rot = pts3d @ R.T
    z = FL + rot[:, 2]
    dst = np.empty((len(pts3d), 2), dtype=np.float32)
    dst[:, 0] = cx + rot[:, 0] * FL / z
    dst[:, 1] = cy + rot[:, 1] * FL / z
    return dst


def roll2d(pts, ax, ay, roll_deg):
    if abs(roll_deg) < 1e-6:
        return pts
    a = math.radians(roll_deg)
    c, s = math.cos(a), math.sin(a)
    x = pts[:, 0] - ax
    y = pts[:, 1] - ay
    out = np.empty_like(pts)
    out[:, 0] = ax + x * c - y * s
    out[:, 1] = ay + x * s + y * c
    return out


_OV_A = None   # (H,W) scratch: 1 - alpha
_OV_B = None   # (H,W,3) scratch: color * alpha


def _over(roi, color_u8, a, shade=1.0):
    """In-place alpha compositing: roi = roi*(1-a) + color*shade*a.
    Avoids ROI-sized temporary allocation on every composite."""
    global _OV_A, _OV_B
    if _OV_A is None or _OV_A.shape != a.shape:
        _OV_A = np.empty_like(a)
        _OV_B = np.empty(roi.shape, dtype=np.float32)
    np.subtract(1.0, a, out=_OV_A)
    np.multiply(roi, _OV_A[:, :, None], out=roi)
    _OV_B[:] = color_u8
    if shade != 1.0:
        _OV_B *= shade
    np.multiply(_OV_B, a[:, :, None], out=_OV_B)
    roi += _OV_B


def project_slab(canvas, screen_rgba, cam, opacity=1.0, z_modal=None,
                 spill=0.10):
    """
    Projects the frameless OLED slab with extruded smoked-glass thickness,
    optional elevated Z-parallax modal, and a soft light spill halo.
    cam: dict(ax, ay, scale, yaw, pitch, roll, ty)
    """
    if opacity <= 0.01:
        return
    alpha, alpha_u8, rim, edge_small, sw, sh = get_slab_assets()
    ax, ay = cam["ax"], cam["ay"]
    scale = cam["scale"]
    R = rot_matrix(cam["yaw"], cam["pitch"])
    roll = cam["roll"]
    ty = cam["ty"]

    # land target_y on (ax, ay)
    local_y = (ty - PH_H * 0.5) * scale
    p = np.array([[0.0, local_y, 0.0]]) @ R.T
    z_p = FL + p[0, 2]
    cx = ax - (p[0, 0] * FL) / z_p
    cy = ay - (p[0, 1] * FL) / z_p

    hw, hh = PH_W * scale * 0.5, PH_H * scale * 0.5

    def quad(z_off, thickness=False):
        pts = np.array([[-hw, -hh, z_off], [hw, -hh, z_off],
                        [hw, hh, z_off], [-hw, hh, z_off]], dtype=np.float64)
        return roll2d(project(pts, cx, cy, R), ax, ay, roll)

    dst_front = quad(0.0)
    dst_back = quad(30.0)

    all_pts = np.vstack([dst_front, dst_back])
    min_x = max(0, int(np.floor(all_pts[:, 0].min()) - 60))
    max_x = min(W, int(np.ceil(all_pts[:, 0].max()) + 60))
    min_y = max(0, int(np.floor(all_pts[:, 1].min()) - 60))
    max_y = min(H, int(np.ceil(all_pts[:, 1].max()) + 60))
    if max_x <= min_x or max_y <= min_y:
        return

    bw, bh = max_x - min_x, max_y - min_y
    T = np.array([[1, 0, -min_x], [0, 1, -min_y], [0, 0, 1]], dtype=np.float64)
    src_full = np.array([[0, 0], [PH_W, 0], [PH_W, PH_H], [0, PH_H]],
                        dtype=np.float32)
    src_small = np.array([[0, 0], [sw, 0], [sw, sh], [0, sh]],
                         dtype=np.float32)
    roi = canvas[min_y:max_y, min_x:max_x]

    # 1) extruded smoked-glass thickness (4 slices)
    for i in range(4):
        frac = 1.0 - i / 4.0
        dst_s = quad(30.0 * frac)
        M = T @ cv2.getPerspectiveTransform(src_small, dst_s)
        w = cv2.warpPerspective(edge_small, M, (bw, bh),
                                flags=cv2.INTER_LINEAR,
                                borderMode=cv2.BORDER_CONSTANT,
                                borderValue=(0, 0, 0, 0))
        a = (w[:, :, 3].astype(np.float32) / 255.0) * opacity
        shade = 0.65 + 0.55 * math.sin((1.0 - frac) * math.pi)
        _over(roi, w[:, :, :3], a, shade)

    # 2) soft light spill from the OLED into the void (blurred at 1/8 res)
    M_f = T @ cv2.getPerspectiveTransform(src_full, dst_front)
    w_front = cv2.warpPerspective(screen_rgba, M_f, (bw, bh),
                                  flags=cv2.INTER_CUBIC,
                                  borderMode=cv2.BORDER_CONSTANT,
                                  borderValue=(0, 0, 0, 0))
    if spill > 0.0:
        col = w_front[:, :, :3].astype(np.float32) * \
            (w_front[:, :, 3:4].astype(np.float32) / 255.0)
        k = 8
        small = cv2.resize(col, (max(1, bw // k), max(1, bh // k)),
                           interpolation=cv2.INTER_AREA)
        halo = cv2.GaussianBlur(small, (0, 0), 46.0 / k)
        halo = cv2.resize(halo, (bw, bh), interpolation=cv2.INTER_LINEAR)
        np.add(roi, halo * spill, out=roi)

    # 3) the screen face
    a_f = (w_front[:, :, 3].astype(np.float32) / 255.0) * opacity
    _over(roi, w_front[:, :, :3], a_f)

    # 4) elevated Z-parallax modal (hero — stays razor sharp)
    if z_modal is not None:
        (m_rgba, m_edge, msw, msh), (mx0, my0, mx1, my1), z_elev, m_a = z_modal
        if m_a > 0.01:
            mh, mw = m_rgba.shape[:2]
            lx0 = (mx0 - PH_W * 0.5) * scale
            lx1 = (mx1 - PH_W * 0.5) * scale
            ly0 = (my0 - PH_H * 0.5) * scale
            ly1 = (my1 - PH_H * 0.5) * scale
            src_m = np.array([[0, 0], [mw, 0], [mw, mh], [0, mh]],
                             dtype=np.float32)
            src_me = np.array([[0, 0], [msw, 0], [msw, msh], [0, msh]],
                              dtype=np.float32)

            def mquad(z_off):
                pts = np.array([[lx0, ly0, z_off], [lx1, ly0, z_off],
                                [lx1, ly1, z_off], [lx0, ly1, z_off]],
                               dtype=np.float64)
                return roll2d(project(pts, cx, cy, R), ax, ay, roll)

            # cast shadow (blurred at 1/4 res)
            pts_sh = mquad(-z_elev + 2.0) + np.array([12.0, 28.0],
                                                     dtype=np.float32)
            M_sh = T @ cv2.getPerspectiveTransform(src_m, pts_sh)
            sh_a = cv2.warpPerspective(m_rgba[:, :, 3], M_sh, (bw, bh),
                                       flags=cv2.INTER_LINEAR,
                                       borderMode=cv2.BORDER_CONSTANT,
                                       borderValue=0).astype(np.float32) / 255.0
            sm = cv2.resize(sh_a, (max(1, bw // 4), max(1, bh // 4)),
                            interpolation=cv2.INTER_AREA)
            sh_b = cv2.resize(cv2.GaussianBlur(sm, (0, 0), 8.0), (bw, bh),
                              interpolation=cv2.INTER_LINEAR)
            sh_b = sh_b * 0.74 * m_a * opacity
            roi *= (1.0 - np.clip(sh_b, 0.0, 0.78))[:, :, None]

            # glass edge thickness
            for ms in (22.0, 11.0):
                M_e = T @ cv2.getPerspectiveTransform(
                    src_me, mquad(-z_elev + ms))
                w_e = cv2.warpPerspective(m_edge, M_e, (bw, bh),
                                          flags=cv2.INTER_LINEAR,
                                          borderMode=cv2.BORDER_CONSTANT,
                                          borderValue=(0, 0, 0, 0))
                ae = (w_e[:, :, 3].astype(np.float32) / 255.0) * m_a * opacity
                _over(roi, w_e[:, :, :3], ae)

            # modal face
            M_m = T @ cv2.getPerspectiveTransform(src_m, mquad(-z_elev))
            w_m = cv2.warpPerspective(m_rgba, M_m, (bw, bh),
                                      flags=cv2.INTER_CUBIC,
                                      borderMode=cv2.BORDER_CONSTANT,
                                      borderValue=(0, 0, 0, 0))
            am = (w_m[:, :, 3].astype(np.float32) / 255.0) * m_a * opacity
            _over(roi, w_m[:, :, :3], am)


def add_pool(canvas, ax, ay, rgb, amt, sx=560.0, sy=430.0):
    """Faint pool of light in the void — the slab's presence in the dark."""
    if amt <= 0.0:
        return
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    g = np.exp(-(((xx - ax) / sx) ** 2 + ((yy - ay) / sy) ** 2))
    for c in range(3):
        canvas[:, :, c] += g * (rgb[c] * amt)


# ----------------------------------------------------------------------------
# POST CHAIN: bloom -> CA -> vignette -> grade -> grain -> fade
# ----------------------------------------------------------------------------
def post_lens(canvas, fidx, exposure=EXPOSURE, gamma=1.0, flat=False,
              bloom_amt=BLOOM_AMT, ca_amt=CA_AMT):
    """
    Lens/grade stage (pre-grain):
      bloom (sub-blur + separable half-res) -> chromatic aberration -> vignette
      -> exposure -> LUMINANCE tonemap with chrominance reconstruction.
    `flat=True` (endcard) skips bloom/CA and all tone shaping: pure display
    values, razor-sharp white on pure #000000, no halo, no glow.
    """
    if flat:
        return canvas * (1.0 / 255.0)   # normalize to display 0-1

    if bloom_amt > 0.0:
        mx = canvas.max()
        thr = BLOOM_THR * 255.0
        if mx > thr:
            hp = np.maximum(canvas - thr, 0.0)
            s0 = cv2.resize(hp, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
            b0 = cv2.GaussianBlur(s0, (0, 0), 2.2)
            b0 = cv2.resize(b0, (W, H), interpolation=cv2.INTER_LINEAR)
            s1 = cv2.resize(hp, (W // 8, H // 8), interpolation=cv2.INTER_AREA)
            b1 = cv2.GaussianBlur(s1, (0, 0), 1.6)
            b1 = cv2.resize(b1, (W, H), interpolation=cv2.INTER_LINEAR)
            bright = np.clip((hp.max() / 255.0) * 0.6, 0.0, 1.0)
            canvas = canvas + bloom_amt * (bright ** 1.6) * (0.55 * b0 + 0.45 * b1)
            np.clip(canvas, 0, 255, out=canvas)

    if ca_amt > 0.0:
        (rx, ry), (gx, gy), (bx, by) = get_ca_maps()
        r = cv2.remap(canvas[..., 0:1], rx, ry, cv2.INTER_LINEAR)
        g = cv2.remap(canvas[..., 1:2], gx, gy, cv2.INTER_LINEAR)
        b = cv2.remap(canvas[..., 2:3], bx, by, cv2.INTER_LINEAR)
        canvas = np.dstack([r, g, b])

    np.multiply(canvas, get_vignette(), out=canvas)

    canvas *= (exposure / 255.0)

    # ---- luma tonemap, chrominance reconstructed by ratio ----
    l = (canvas[..., 0] * LUM_R + canvas[..., 1] * LUM_G + canvas[..., 2] * LUM_B)
    lg = np.power(np.maximum(l, 1e-7), gamma)
    # ACES fit (Narkowicz) applied to luminance only
    la = np.clip((lg * (2.51 * lg + 0.03)) / (lg * (2.43 * lg + 0.59) + 0.14),
                 0.0, 1.0)
    ratio = la / np.maximum(l, 1e-7)
    canvas *= ratio[..., None]                     # hue & saturation preserved
    np.clip(canvas, 0.0, 1.0, out=canvas)
    if SAT != 1.0:
        l2 = (canvas[..., 0] * LUM_R + canvas[..., 1] * LUM_G
              + canvas[..., 2] * LUM_B)[..., None]
        canvas = l2 + (canvas - l2) * SAT
        np.clip(canvas, 0.0, 1.0, out=canvas)
    return canvas


GRAIN_MONO = 1.0 / 255.0      # film grain: ~1.8/255 peak, matches V11 stock
GRAIN_CHROMA = 0.0024


def post_grain_fade(canvas, fidx, fade=1.0):
    """Grain last (film) + fade to black. Luma-weighted like real stock
    (texture lives in the shadows/mids, highlights stay clean), deterministic
    per-frame offset so the grain crawls instead of sitting static."""
    mono, c0, c1 = get_grain()
    ox = (fidx * 73) % 256
    oy = (fidx * 151) % 256
    g = mono[oy:oy + H, ox:ox + W]
    lum = (canvas[..., 0] * LUM_R + canvas[..., 1] * LUM_G
           + canvas[..., 2] * LUM_B)
    wgt = (1.0 - 0.62 * np.clip(lum, 0.0, 1.0))[:, :, None]
    canvas += (g * GRAIN_MONO)[..., None] * wgt
    ox2 = (fidx * 131 + 97) % 256
    oy2 = (fidx * 197 + 41) % 256
    canvas[..., 0] += c0[oy2:oy2 + H, ox2:ox2 + W] * GRAIN_CHROMA * wgt[..., 0]
    canvas[..., 2] += c1[oy2:oy2 + H, ox2:ox2 + W] * GRAIN_CHROMA * wgt[..., 0]
    np.clip(canvas, 0.0, 1.0, out=canvas)
    if fade < 1.0:
        canvas *= fade
    return canvas


# ----------------------------------------------------------------------------
# SCENE TABLE — 9 scenes, Linear pacing, total 71.0s
# ----------------------------------------------------------------------------
# cam keys: ax anchor-x, ay anchor-y, sc scale, yaw/pitch/roll degrees,
#           ty target-y on the screen (pan), focus=(fy0,fy1) rack on src_t
#           rack=(a,b) source-time window of the rack, dof_k depth spread,
#           sig blur sigmas, falloff defocus dimming, exp exposure mult,
#           pool ambient glow amount, accent pool color (BGR)
SCENES = [
    # S1 — cold open macro push, splash; end src before the fade-out glitch.
    dict(name="S1", label="Shiksha Portal", rec="01_initial_login.mp4", dur=3.2, accent=[120, 255, 214], exp=1.147, gam=1.25,
         src_segs=[(0.0, 1.0, 0.40, 2.45, [(0.5, 0.30, 0.35)])],
         cam=dict(ax=1450, ay=520, ty=1050, sc=1.65, yaw=-13.0, pitch=15.0, roll=-7.5),
         cam_end=dict(ax=1420, ay=600, ty=1000, sc=1.42, yaw=-9.0, pitch=12.5, roll=-6.0),
         focus=(828, 840), dof_k=230, pool=0.012,
         copy=dict(problem="IISER BHOPAL",
                   headline=["Project_S.", "Your entire student portal."],
                   sub="Offline-first. Expo / React Native.",
                   fs=50, fy=560)),
    # S2 — internal CUT: mint checkmark (3.6→4.65) → unlocked dashboard
    # (5.6→7.2); the 4.7–5.5 black/glitch span is skipped entirely.
    dict(name="S2", label="Unlock Student Portal", rec="02_biometric_unlock.mp4", dur=5.5, accent=[120, 139, 255], exp=0.708, gam=1.25,
         src_segs=[(0.0, 0.40, 3.60, 4.65, [(0.7, 0.30, 0.40)]),
                    (0.40, 1.0, 5.60, 7.20, [(0.35, 0.25, 0.50)])],
         cam=dict(ax=1380, ay=640, ty=1500, sc=1.18, yaw=-14.0, pitch=16.0, roll=-9.0),
         cam_end=dict(ax=1310, ay=560, ty=1180, sc=0.94, yaw=-8.0, pitch=11.0, roll=-6.5),
         ty_segs=[(0.0, 0.40, 1500, 1500), (0.40, 1.0, 1180, 1180)],
         focus=(0, 0), dof_k=270, pool=0.02,
         rack=dict(w1=5.55, w2=6.70, fy0=1401, fy1=867),
         copy=dict(problem="BIOMETRIC AUTH",
                   headline=["Unlock your", "portal."],
                   sub="A fingerprint. No queues, no waiting.",
                   fy=560)),
    # S3 — 3D ID card open caught (2.9–3.3), flip at ~4.6; ends before the
    # edit drawer rises at 7.5. Opposing yaw swing vs S2.
    dict(name="S3", label="3D ID Card", rec="03_dashboard_digital_id.mp4", dur=6.2, accent=[120, 139, 255], exp=1.017, gam=1.25,
         src_segs=[(0.0, 1.0, 2.68, 7.30,
                     [(0.08, 0.10, 0.55), (0.40, 0.13, 0.62),
                      (0.75, 0.15, 0.40)])],
         cam=dict(ax=1420, ay=540, ty=1100, sc=0.76, yaw=-15.0, pitch=13.0, roll=9.0),
         cam_end=dict(ax=1340, ay=590, ty=1100, sc=0.86, yaw=10.0, pitch=10.0, roll=5.5),
         focus=(1209, 1209), dof_k=320, pool=0.02,
         copy=dict(problem="DIGITAL IDENTITY",
                   headline=["3D identity.", "Tap to flip."],
                   sub="Every credential, one tap away.",
                   fy=560)),
    # S4 — what-if sim: faster click rhythm, bigger pitch-down + push-in.
    dict(name="S4", label="What-if Simulator", rec="04_attendance_history_whatif.mp4", dur=5.2, accent=[120, 139, 255], exp=0.944, gam=1.25,
         src_segs=[(0.0, 1.0, 7.40, 13.20, [(0.5, 0.20, 0.60)])],
         cam=dict(ax=1300, ay=560, ty=1100, sc=1.00, yaw=-8.0, pitch=16.0, roll=-10.0),
         cam_end=dict(ax=1360, ay=650, ty=1050, sc=1.16, yaw=-4.0, pitch=8.5, roll=-7.5),
         focus=(0, 0), dof_k=200, pool=0.02,
         rack=dict(w1=8.6, w2=11.4, fy0=962, fy1=808),
         copy=dict(problem="WHAT-IF SIMULATION",
                   headline=["Simulate bunks", "risk-free."],
                   sub="See your attendance future before it happens.",
                   fy=560)),
    # S5 — opposing yaw glide; ends at 7.1 while 100.0% still shows
    # (toggle flips OFF at 7.2 in the recording).
    dict(name="S5", label="Bunk Tracker", rec="05_attendance_admin_buffer.mp4", dur=5.2, accent=[255, 178, 92], exp=1.138, gam=1.25,
         src_segs=[(0.0, 1.0, 4.42, 7.10,
                     [(0.35, 0.18, 0.60), (0.62, 0.14, 0.50)])],
         cam=dict(ax=1430, ay=520, ty=880, sc=1.18, yaw=14.0, pitch=13.0, roll=9.0),
         cam_end=dict(ax=1350, ay=620, ty=880, sc=1.02, yaw=4.0, pitch=11.0, roll=6.0),
         focus=(0, 0), dof_k=200, pool=0.02,
         rack=dict(w1=5.20, w2=6.20, fy0=1100, fy1=1050),
         copy=dict(problem="ATTENDANCE BUNK TRACKER",
                   headline=["Never bunk", "blindly."],
                   sub="Safe-zone alerts keep you on track.",
                   fy=560)),
    # S6 — internal CUT: static Syllabus (5.15→6.15) straight to the
    # Evaluation & Marks modal rising (7.85→9.6); skips the dead scroll and
    # the Slot Slot / Credits Cr bug badges. Crane + big yaw sweep.
    dict(name="S6", label="Evaluation & Marks", rec="06_courses_details_marks.mp4", dur=5.8, accent=[120, 139, 255], exp=0.96, gam=1.25,
         src_segs=[(0.0, 0.42, 5.15, 6.15, [(0.5, 0.30, 0.40)]),
                    (0.42, 1.0, 7.85, 9.60, [(0.30, 0.20, 0.55)])],
         cam=dict(ax=1370, ay=560, ty=1150, sc=0.96, yaw=-14.0, pitch=14.0, roll=-11.0),
         cam_end=dict(ax=1320, ay=640, ty=1650, sc=1.05, yaw=-2.0, pitch=10.0, roll=-7.0),
         ty_segs=[(0.0, 0.42, 1150, 1150), (0.42, 1.0, 1650, 1650)],
         focus=(0, 0), dof_k=230, pool=0.02,
         rack=dict(w1=7.9, w2=8.6, fy0=1224, fy1=1649),
         z_modal=dict(box=(36, 976, 1044, 2110), elev=85, radius=30,
                      start=7.8, dur=0.6, shadow=0.72, blur=30,
                      slices=(20, 10)),
         copy=dict(problem="COURSE SYLLABUS",
                   headline=["Syllabus &", "course details."],
                   sub="Prescribed textbooks, all in one view.",
                   fy=560),
         copy_b=dict(problem="RESULTS",
                     headline=["Crisp scores,", "no clutter."],
                     sub="Credits, SGPA and backlogs in one view.",
                     fy=560),
         copy_switch=0.42),
    # S6b — Reports list (Cumulative/Semester Grade Report, verified +
    # PDF badges). Source stops at 12.5: the tap that opens the placeholder
    # PDF viewer happens at 12.7-12.8 and is deliberately excluded.
    dict(name="S6b", label="Grade Reports", rec="08_schedules_reports.mp4",
         dur=3.8, accent=[120, 139, 255], exp=1.0, gam=1.25,
         src_segs=[(0.0, 1.0, 10.7, 12.5, [(0.5, 0.30, 0.40)])],
         cam=dict(ax=1400, ay=560, ty=880, sc=1.02, yaw=12.0, pitch=13.0, roll=8.0),
         cam_end=dict(ax=1350, ay=610, ty=920, sc=1.10, yaw=4.0, pitch=10.0, roll=5.0),
         focus=(430, 660), dof_k=200, pool=0.02,
         copy=dict(problem="VERIFIED REPORTS",
                   headline=["Grade reports,", "ready to share."],
                   sub="Cumulative & semester, verified.",
                   fy=560)),
    # S7 — real pull-back reveal: deep scale so the whole Export modal
    # (header + buttons) stays inside frame; fixes the cropped preview.
    dict(name="S7", label="Timetable Export", rec="07_timetable_export.mp4", dur=5.2, accent=[120, 139, 255], exp=1.101, gam=1.25,
         src_segs=[(0.0, 1.0, 6.80, 10.50, [(0.42, 0.18, 0.58)])],
         cam=dict(ax=1320, ay=540, ty=1000, sc=1.08, yaw=11.0, pitch=15.0, roll=9.0),
         cam_end=dict(ax=1360, ay=560, ty=1000, sc=0.70, yaw=4.0, pitch=8.0, roll=4.5),
         focus=(818, 818), dof_k=190, pool=0.02,
         z_modal=dict(box=(36, 285, 1044, 1765), elev=78, radius=28,
                      start=4.5, dur=0.5, shadow=0.70, blur=28,
                      slices=(20, 10)),
         copy=dict(problem="SCHEDULE",
                   headline=["4K Timetable.", "Share-ready."],
                   sub="Portrait or landscape. Share as PNG.",
                   fy=560)),
    # S8 — finale: push-in, deeper valley on the Install reveal (src 15.6+).
    dict(name="S8", label="Install", rec="09_portal_settings_update.mp4", dur=5.0, accent=[120, 255, 214], exp=0.823, gam=1.25,
         src_segs=[(0.0, 1.0, 12.60, 17.30, [(0.55, 0.20, 0.60)])],
         cam=dict(ax=1390, ay=620, ty=1560, sc=0.98, yaw=-11.0, pitch=14.0, roll=-9.0),
         cam_end=dict(ax=1330, ay=700, ty=1560, sc=1.04, yaw=-5.0, pitch=10.0, roll=-6.5),
         focus=(1562, 1562), dof_k=320, pool=0.02,
         copy=dict(problem="ONE-TAP INSTALL",
                   headline=["From GitHub", "Releases."],
                   sub="Background download. Instant install.",
                   fy=560)),
    # S9 — endcard: flat grade, crisp logo + wordmark on pure #000000.
    dict(name="S9", label="Endcard", rec=None, dur=4.8, flat=True,
         src_segs=[], cam=None, cam_end=None, focus=(0, 0), dof_k=1,
         pool=0.0, accent=[0, 0, 0], exp=1.0, gam=1.0),
]

TOTAL_DUR = sum(s["dur"] for s in SCENES)
_t = 0.0
for _s in SCENES:
    _s["t0"], _s["t1"] = _t, _t + _s["dur"]
    _t = _s["t1"]


def scene_cam(sc, t_local, t_global):
    dur = sc["t1"] - sc["t0"]
    u = clamp(t_local / dur)
    e = settle(u)
    c0, c1 = sc["cam"], sc["cam_end"]
    ty_segs = sc.get("ty_segs")
    if ty_segs:
        ty_v = None
        for i, (u0, u1, t0, t1) in enumerate(ty_segs):
            if u < u1 or i == len(ty_segs) - 1:
                lu = clamp((u - u0) / max(u1 - u0, 1e-6))
                ty_v = lerp(t0, t1, settle(lu))
                break
    else:
        ty_v = lerp(c0.get("ty", 1080), c1.get("ty", 1080), e)
    cam = dict(
        ax=lerp(c0["ax"], c1["ax"], e) +
           ambient(t_global, 1, 11.0, 9.1),
        ay=lerp(c0["ay"], c1["ay"], e) +
           ambient(t_global, 2, 8.0, 7.3),
        scale=lerp(c0["sc"], c1["sc"], e) *
              (1.0 + 0.005 * math.sin(2 * math.pi * t_global / 8.3)),
        yaw=lerp(c0["yaw"], c1["yaw"], e) +
            ambient(t_global, 3, 0.58, 11.0),
        pitch=lerp(c0["pitch"], c1["pitch"], e) +
              ambient(t_global, 4, 0.40, 10.2),
        roll=lerp(c0["roll"], c1["roll"], e) +
             ambient(t_global, 5, 0.52, 12.4),
        ty=ty_v,
    )
    return cam, u


def scene_focus(sc, u, src_t):
    fy0, fy1 = sc["focus"]
    rack = sc.get("rack")
    if rack is None:
        return (540.0, lerp(fy0, fy1, settle(u)))
    if isinstance(rack, dict):
        a, b, fy0, fy1 = rack["w1"], rack["w2"], rack["fy0"], rack["fy1"]
    else:
        a, b = rack
    p = ease_in_out_cubic(clamp((src_t - a) / max(b - a, 1e-6)))
    return (540.0, lerp(fy0, fy1, p))


# ----------------------------------------------------------------------------
# ENDCARD — razor sharp, drawn straight onto the black stage
# ----------------------------------------------------------------------------
_LOGO = None


def draw_left_copy(canvas, sc, t_local, dur):
    """V12: copy restored in the void — accent-dot problem line, masked
    slide-up headline reveal, quiet sub. Drawn AFTER the lens grade so the
    type stays razor-sharp; grain still lands on top."""
    cp = sc.get("copy")
    if not cp:
        return
    t_anim = t_local
    sw = sc.get("copy_switch")
    if sw is not None and t_local >= sw * dur:
        cp = sc.get("copy_b") or cp
        t_anim = t_local - sw * dur      # replay entrance at the hard cut
    fade = 1.0
    if t_local > dur - 0.4:
        fade = 1.0 - ease_in_out_cubic(clamp((t_local - (dur - 0.4)) / 0.4))
    if fade <= 0.002:
        return

    layer = np.zeros((H, W, 4), dtype=np.uint8)
    im = Image.fromarray(layer, "RGBA")
    d = ImageDraw.Draw(im)
    x = 104
    y_center = cp.get("fy", 560)

    # --- headline lines: masked slide-up entrance (rise 46 px) ---
    lines = cp["headline"]
    fs_h = cp.get("fs", 54)
    lh = fs_h + 12
    total_h = len(lines) * lh
    y0 = y_center - total_h // 2 + 14
    for li, line in enumerate(lines):
        t0 = 0.25 + li * 0.10
        p = clamp((t_anim - t0) / 0.55)
        if p <= 0.0:
            continue
        e = ease_out_quint(p)
        dy = int((1.0 - e) * 46)
        alpha = int(255 * fade * min(1.0, p * 1.6))
        if alpha <= 0:
            continue
        tmp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        td = ImageDraw.Draw(tmp)
        ly = y0 + li * lh + dy
        td.text((x, ly), line, font=get_font(fs_h),
                fill=(246, 246, 250, alpha))
        # masked reveal: only the line's band is kept as it rises
        band = Image.new("L", (W, H), 0)
        ImageDraw.Draw(band).rectangle(
            [0, max(0, ly), W, y0 + li * lh + fs_h + 10], fill=255)
        alpha_mask = Image.composite(tmp.split()[3],
                                     Image.new("L", (W, H), 0), band)
        tmp.putalpha(alpha_mask)
        im = Image.alpha_composite(im, tmp)

    d = ImageDraw.Draw(im)

    # --- problem line: accent dot + tracked uppercase ---
    p_in = clamp((t_anim - 0.12) / 0.45)
    if p_in > 0.0:
        e = ease_out_quint(p_in)
        a = int(235 * fade * min(1.0, p_in * 1.8))
        yp = y0 - 54 + int((1.0 - e) * 12)
        d.ellipse([x, yp + 6, x + 8, yp + 14], fill=(124, 138, 255, a))
        cx = x + 22
        for ch in cp["problem"]:
            d.text((cx, yp), ch, font=get_font(15), fill=(176, 180, 198, a))
            cx += 12.5 if ch != " " else 7.0

    # --- sub line ---
    s_in = clamp((t_anim - 0.60) / 0.5)
    if s_in > 0.0:
        e = ease_out_quint(s_in)
        a = int(210 * fade * min(1.0, s_in * 1.6))
        ys = y0 + total_h + 20 + int((1.0 - e) * 14)
        d.text((x, ys), cp["sub"], font=get_reg(20), fill=(150, 154, 172, a))

    arr = np.asarray(im, dtype=np.float32)
    al = arr[:, :, 3:4] / 255.0
    canvas[:] = canvas * (1.0 - al) + (arr[:, :, :3] / 255.0) * al


def draw_endcard(canvas, t_local, dur):
    global _LOGO
    if _LOGO is None:
        _LOGO = Image.open(LOGO_PATH).convert("RGBA")

    a_in = ease_out_expo(t_local / 0.75)
    a_out = 1.0 - ease_in_out_cubic((t_local - (dur - 1.4)) / 0.9)
    a = clamp(min(a_in, a_out))
    if a <= 0.003:
        return

    sc = lerp(1.03, 1.0, ease_out_expo(t_local / 1.1))
    size = int(104 * sc)
    font = get_font(int(76 * sc))
    tmp = ImageDraw.Draw(Image.new("L", (1, 1)))
    tb = tmp.textbbox((0, 0), "Project_S", font=font)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    gap = 30
    total = size + gap + tw
    x0 = int((W - total) / 2)
    y0 = int((H - size) / 2)

    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    lg = _LOGO.resize((size, size), Image.LANCZOS)
    if a < 1.0:
        r, g, b, al = lg.split()
        al = al.point(lambda v: int(v * a))
        lg = Image.merge("RGBA", (r, g, b, al))
    ov.alpha_composite(lg, (x0, y0))
    d = ImageDraw.Draw(ov)
    d.text((x0 + size + gap - tb[0], y0 + (size - th) // 2 - tb[1]),
           "Project_S", font=font, fill=(250, 250, 252, int(255 * a)))
    # V13: two clean lines below the lockup (flat grade, no glow)
    tag = "No server, no data breach."
    ft = get_font(26)
    tb2 = d.textbbox((0, 0), tag, font=ft)
    d.text(((W - (tb2[2] - tb2[0])) / 2 - tb2[0], y0 + size + 44),
           tag, font=ft, fill=(233, 234, 241, int(255 * a)))
    repo = "github.com/abhay-bhagat-319/Project_S"
    fr_ = get_reg(19)
    tb3 = d.textbbox((0, 0), repo, font=fr_)
    d.text(((W - (tb3[2] - tb3[0])) / 2 - tb3[0], y0 + size + 92),
           repo, font=fr_, fill=(150, 154, 172, int(242 * a)))

    arr = np.array(ov, dtype=np.float32)
    al = arr[:, :, 3:4] / 255.0
    canvas[:] = canvas * (1.0 - al) + (arr[:, :, [2, 1, 0]] / 255.0) * al


# ----------------------------------------------------------------------------
# FRAME RENDERING
# ----------------------------------------------------------------------------
def render_subframe(sc, t_local, t_global, get_clip):
    """One sub-frame of the scene (camera + source time at t_local).
    Returns (canvas, exp, gam, flags) — grade/flags applied later in
    render_frame so overlays (copy, endcard) can stay razor-sharp."""
    dur = sc["t1"] - sc["t0"]
    canvas = np.full((H, W, 3), BG, dtype=np.float32)

    if sc.get("rec") is None:                    # endcard: pure black stage
        return canvas, 1.0, 1.0, dict(flat=True)

    cam, u = scene_cam(sc, t_local, t_global)
    src_t = map_src(sc, u)
    crop = get_clip(sc["rec"]).get_cropped(src_t)
    R = rot_matrix(cam["yaw"], cam["pitch"])
    focus = scene_focus(sc, u, src_t)

    # elevated modals: synced to in-recording content, then pulled in Z
    z_mod = None
    force = 0.0
    zm = sc.get("z_modal")
    if zm:
        pull = ease_in_out_cubic((src_t - zm["start"]) / zm["dur"])
        if pull > 0.02:
            force = (0.75 if sc["name"] == "S8" else 0.70) * pull
            box = zm["box"]
            z_mod = (prepare_modal(crop, box), box, zm["elev"] * pull, pull)
            if zm.get("blur"):
                pass

    screen = prepare_screen(crop, R, cam["scale"], focus,
                            sc["dof_k"], SIGMAS, FALLOFF,
                            force_global=force)

    add_pool(canvas, cam["ax"], cam["ay"], sc["accent"], sc["pool"])
    op = ease_out_quint(t_local / 0.55) if sc["name"] == "S1" else 1.0
    project_slab(canvas, screen, cam, opacity=op, z_modal=z_mod)
    return canvas, sc["exp"], sc["gam"], dict(flat=False,
                                              bloom=BLOOM_AMT, ca=CA_AMT)


def render_frame(sc, fi, get_clip, sub):
    dur = sc["t1"] - sc["t0"]
    t_local = fi / FPS
    acc = np.zeros((H, W, 3), dtype=np.float32)
    exp, gam, flags = EXPOSURE, 1.0, dict(flat=False)
    for k in range(sub):
        off = ((k + 0.5) / sub - 0.5) * SHUTTER / FPS
        t_s = clamp(t_local + off, 0.0, max(dur - 1e-4, 0.0))
        sub_canvas, exp, gam, flags = render_subframe(
            sc, t_s, sc["t0"] + t_s, get_clip)
        acc += sub_canvas
    acc /= sub

    # editorial fade-in on the opening shot; endcard grain fades to a
    # pure #000000 tail (kills the last film-grain speckle)
    fade = 1.0
    if sc["name"] == "S1":
        fade = ease_out_cubic(t_local / 1.3)
    elif sc.get("rec") is None and t_local > dur - 0.45:
        fade = 1.0 - ease_in_out_cubic((t_local - (dur - 0.45)) / 0.45)

    # 1) lens + grade (bloom, CA, vignette, exposure, luma tonemap)
    frame = post_lens(acc, fi, exposure=exp, gamma=gam,
                      flat=flags.get("flat", False),
                      bloom_amt=flags.get("bloom", 0.0),
                      ca_amt=flags.get("ca", 0.0))
    # 2) sharp overlays: left-column copy / endcard lockup
    draw_left_copy(frame, sc, t_local, dur)
    if sc.get("rec") is None:
        draw_endcard(frame, t_local, dur)
    # 3) grain last + fade
    frame = post_grain_fade(frame, fi, fade=fade)
    return (frame * 255.0 + 0.5).astype(np.uint8)


# ----------------------------------------------------------------------------
# SEGMENT / PREVIEW / FULL RENDER
# ----------------------------------------------------------------------------
def render_segment(sc):
    n_frames = int(round((sc["t1"] - sc["t0"]) * FPS))
    out_path = os.path.join(OUT_DIR, f"v12_{sc['name']}.mp4")
    clips = {}

    def get_clip(fn):
        if fn not in clips:
            clips[fn] = VideoClip(fn)
        return clips[fn]

    FFMPEG = _ffmpeg_exe()
    cmd = [
        FFMPEG, "-y", "-f", "rawvideo", "-vcodec", "rawvideo",
        "-s", f"{W}x{H}", "-pix_fmt", "bgr24", "-r", str(FPS),
        "-i", "-",
        "-c:v", "libx264", "-preset", "medium", "-crf", "17",
        "-pix_fmt", "yuv420p",
        "-colorspace", "bt709", "-color_primaries", "bt709",
        "-color_trc", "bt709", "-color_range", "tv",
        "-movflags", "+faststart", out_path,
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    t0 = time.time()
    for fi in range(n_frames):
        fr = render_frame(sc, fi, get_clip, SUB)
        proc.stdin.write(fr.tobytes())
    proc.stdin.close()
    proc.wait()
    for c in clips.values():
        c.close()
    print(f"  {sc['name']}: {n_frames} frames in {time.time()-t0:.1f}s",
          flush=True)
    return out_path


PREVIEW_SAMPLES = [
    ("S1", 2.0, "S1 splash macro"),
    ("S2", 2.0, "S2 checkmark"),
    ("S3", 3.5, "S3 id flip"),
    ("S4", 2.8, "S4 what-if"),
    ("S5", 3.0, "S5 100pct ON"),
    ("S6", 4.6, "S6 marks modal"),
    ("S6b", 2.0, "S6b reports"),
    ("S7", 3.6, "S7 export pull"),
    ("S8", 4.0, "S8 install"),
    ("S9", 2.0, "S9 endcard"),
]


def run_preview(sub=2):
    print(f"V12 preview — Linear-look QA sheet (SUB={sub})...")
    by_name = {s["name"]: s for s in SCENES}
    clips = {}

    def get_clip(fn):
        if fn not in clips:
            clips[fn] = VideoClip(fn)
        return clips[fn]

    tiles, stats = [], []
    t_start = time.time()
    for name, tl, label in PREVIEW_SAMPLES:
        sc = by_name[name]
        fi = int(tl * FPS)
        fr = render_frame(sc, fi, get_clip, sub)
        mean = float(fr.mean())
        # sharpness: laplacian variance in frame center vs corners
        gray = cv2.cvtColor(fr, cv2.COLOR_BGR2GRAY)
        sharp_c = float(cv2.Laplacian(gray[340:740, 760:1160], cv2.CV_32F).var())
        stats.append((label, mean, sharp_c))
        small = cv2.resize(fr, (640, 360))
        cv2.putText(small, f"{label}  luma={mean:.1f}", (12, 30),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 230, 255), 2)
        tiles.append(small)
        Image.fromarray(cv2.cvtColor(fr, cv2.COLOR_BGR2RGB)).save(
            os.path.join(PREV_DIR, f"{name}.png"))
    for c in clips.values():
        c.close()
    el = time.time() - t_start
    print(f"  {len(tiles)} frames x SUB={sub} in {el:.1f}s "
          f"({el/len(tiles)/sub*1000:.0f} ms/sub-frame)")

    print("  label | mean luma | center sharpness (lap var)")
    for label, m, s in stats:
        print(f"    {label:20s} {m:6.2f}  {s:9.1f}")

    sheet = np.vstack([np.hstack(tiles[r * 3:(r + 1) * 3]) for r in range(3)])
    p = os.path.join(PREV_DIR, "v12_contact_sheet.jpg")
    cv2.imwrite(p, sheet, [cv2.IMWRITE_JPEG_QUALITY, 92])
    print("Saved:", p)


def run_full():
    t0 = time.time()
    print(f"V12 FULL RENDER — {TOTAL_DUR:.1f}s @ {FPS}fps, "
          f"{len(SCENES)} scenes, SUB={SUB}, {WORKERS} workers")
    with ProcessPoolExecutor(max_workers=WORKERS) as ex:
        seg_paths = list(ex.map(render_segment, SCENES))

    concat_txt = os.path.join(OUT_DIR, "v12_concat.txt")
    with open(concat_txt, "w") as f:
        for p in seg_paths:
            f.write(f"file '{os.path.abspath(p)}'\n")

    cmd = [_ffmpeg_exe(), "-y", "-f", "concat", "-safe", "0", "-i", concat_txt,
           "-c:v", "copy", "-movflags", "+faststart", OUT_MP4]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL)
    elapsed = time.time() - t0
    sz = os.path.getsize(OUT_MP4) / (1024 * 1024)
    print(f"DONE {OUT_MP4} ({sz:.1f} MB) in {elapsed:.0f}s")
    report_stats(OUT_MP4)


def report_stats(path):
    """Quantitative QA against the reference measurements."""
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS)
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    means, prev, diffs = [], None, []
    i = 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        if i % 4 == 0:
            s = cv2.resize(f, (320, 180)).astype(np.float32)
            means.append(s.mean())
            if prev is not None:
                diffs.append(np.abs(s - prev).mean())
            prev = s
        i += 1
    cap.release()
    means, diffs = np.array(means), np.array(diffs)
    print(f"STATS: {n} frames @ {fps:.0f}fps  dur={n/fps:.1f}s")
    print(f"  mean luma = {means.mean():.2f}  (reference: 13.7)  "
          f"max shot mean = {means.max():.1f}")
    thr = diffs.mean() + 4 * diffs.std()
    cuts = [(j * 4 / fps, d) for j, d in enumerate(diffs) if d > max(thr, 6)]
    print(f"  cuts detected: {[f'{t:.1f}s' for t, _ in cuts]}")
    print(f"  motion profile: start {diffs[:6].mean():.2f} -> "
          f"end {diffs[-6:].mean():.2f} (reference: ease-out decay)")


if __name__ == "__main__":
    if "--preview" in sys.argv:
        run_preview(sub=2)
    else:
        run_full()
