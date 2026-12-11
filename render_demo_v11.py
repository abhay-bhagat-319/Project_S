"""
Project_S — Linear-Style Cinema Demo Renderer (V11)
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
LOGO_PATH = os.environ.get("PROJECT_S_LOGO", "work/logo_512.png")
OUT_DIR = os.environ.get("PROJECT_S_OUT_DIR", "output")
PREV_DIR = os.path.join(OUT_DIR, "preview")
OUT_MP4 = os.environ.get(
    "PROJECT_S_OUT_MP4", os.path.join(OUT_DIR, "Project_S_Linear_Demo_v11.mp4"))

os.makedirs(PREV_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_MP4) or ".", exist_ok=True)

# Grade knobs (tuned against reference measurements)
EXPOSURE = 1.5
BLOOM_THR = 0.62
BLOOM_A1, BLOOM_A2 = 0.11, 0.07
CA_K = 0.0016               # radial chromatic aberration strength
VIG_AMT = 0.34
SAT = 1.05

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


# ----------------------------------------------------------------------------
# CACHES: fonts, grain, lens maps
# ----------------------------------------------------------------------------
_FONTS = {}


def get_font(size, path=FONT_SEMI):
    key = (size, path)
    if key not in _FONTS:
        _FONTS[key] = ImageFont.truetype(path, size)
    return _FONTS[key]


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
                                   (0, 0), 0.6) * 0.7 for _ in range(2)]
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
        self.fps = self.cap.get(cv2.CAP_PROP_FPS) or 60.0
        self.total = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT))
        self.last_idx = -1
        self.last_frame = None

    def get_cropped(self, sec):
        idx = int(clamp(sec * self.fps, 0, max(0, self.total - 1)))
        if idx == self.last_idx and self.last_frame is not None:
            return self.last_frame
        if idx < self.last_idx:
            # backwards (rare: preview sampling) -> hard seek
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        else:
            # forward: decode the gap sequentially — far cheaper than set()
            for _ in range(idx - self.last_idx - 1):
                if not self.cap.read()[0]:
                    break
        ok, frame = self.cap.read()
        if not ok or frame is None:
            return self.last_frame if self.last_frame is not None else \
                np.zeros((PH_H, PH_W, 3), dtype=np.uint8)
        crop = frame[CROP_TOP:2400 - CROP_BOT, :]
        self.last_idx = idx
        self.last_frame = crop
        return crop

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
            pts_sh = mquad(-z_elev + 2.0) + np.array([10.0, 22.0],
                                                     dtype=np.float32)
            M_sh = T @ cv2.getPerspectiveTransform(src_m, pts_sh)
            sh_a = cv2.warpPerspective(m_rgba[:, :, 3], M_sh, (bw, bh),
                                       flags=cv2.INTER_LINEAR,
                                       borderMode=cv2.BORDER_CONSTANT,
                                       borderValue=0).astype(np.float32) / 255.0
            sm = cv2.resize(sh_a, (max(1, bw // 4), max(1, bh // 4)),
                            interpolation=cv2.INTER_AREA)
            sh_b = cv2.resize(cv2.GaussianBlur(sm, (0, 0), 6.0), (bw, bh),
                              interpolation=cv2.INTER_LINEAR)
            sh_b = sh_b * 0.60 * m_a * opacity
            roi *= (1.0 - np.clip(sh_b, 0.0, 0.78))[:, :, None]

            # glass edge thickness
            for ms in (16.0, 8.0):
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
def post_process(frame, fidx, fade=1.0, exposure=EXPOSURE, gamma=1.0):
    img = frame.astype(np.float32)

    # --- bloom (brightpass at 1/4 + 1/2 res) ---
    lum = img @ np.array([0.114, 0.587, 0.299], dtype=np.float32)
    thr = BLOOM_THR * 255.0
    bp = img * np.clip((lum - thr) / (255.0 - thr), 0.0, 1.0)[:, :, None]
    small = cv2.resize(bp, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    b1 = cv2.GaussianBlur(small, (0, 0), 4.0)
    b1 = cv2.resize(b1, (W, H), interpolation=cv2.INTER_LINEAR) * BLOOM_A1
    half = cv2.resize(bp, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    b2 = cv2.GaussianBlur(half, (0, 0), 2.5)
    b2 = cv2.resize(b2, (W, H), interpolation=cv2.INTER_LINEAR) * BLOOM_A2
    img += b1 + b2

    # --- chromatic aberration ---
    maps = get_ca_maps()
    img[:, :, 2] = cv2.remap(img[:, :, 2], maps[0][0], maps[0][1],
                             cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    img[:, :, 0] = cv2.remap(img[:, :, 0], maps[2][0], maps[2][1],
                             cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    # --- vignette ---
    img *= get_vignette()

    # --- filmic grade ---
    img *= exposure
    img = img / 255.0
    # per-scene contrast gamma in scene-linear light: crush mids toward black,
    # then let the filmic shoulder roll the highlights off (whites survive)
    if gamma != 1.0:
        img = np.clip(img, 0.0, None) ** gamma
    # ACES-ish (Narkowicz) highlight rolloff
    img = np.clip(img, 0.0, None)
    img = (img * (2.51 * img + 0.03)) / (img * (2.43 * img + 0.59) + 0.14)
    # saturation + cool shadow floor
    lum2 = (img @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))[:, :, None]
    img = lum2 + (img - lum2) * SAT
    shadow = np.clip(1.0 - lum2 * 6.0, 0.0, 1.0)
    img += shadow * np.array([0.0018, 0.0010, 0.0045], dtype=np.float32)
    img = np.clip(img, 0.0, 1.0) * 255.0

    # --- film grain LAST (luma-weighted, kills dark banding) ---
    mono, cr, cb = get_grain()
    oy = (fidx * 37) % 256
    ox = (fidx * 53) % 256
    g_l = lum2[:, :, 0] if lum2.ndim == 3 else lum2
    wgt = (1.0 - 0.62 * np.clip(g_l, 0.0, 1.0))[:, :, None]
    noise = np.empty_like(img)
    noise[:, :, 0] = mono[oy:oy + H, ox:ox + W]
    noise[:, :, 1] = cr[oy:oy + H, ox:ox + W]
    noise[:, :, 2] = cb[oy:oy + H, ox:ox + W]
    img += noise * wgt          # tiles are pre-scaled to grain levels

    # --- editorial fade ---
    if fade < 1.0:
        img *= fade

    return np.clip(img, 0, 255).astype(np.uint8)


# ----------------------------------------------------------------------------
# SCENE TABLE — 9 scenes, Linear pacing, total 71.0s
# ----------------------------------------------------------------------------
# cam keys: ax anchor-x, ay anchor-y, sc scale, yaw/pitch/roll degrees,
#           ty target-y on the screen (pan), focus=(fy0,fy1) rack on src_t
#           rack=(a,b) source-time window of the rack, dof_k depth spread,
#           sig blur sigmas, falloff defocus dimming, exp exposure mult,
#           pool ambient glow amount, accent pool color (BGR)
SCENES = [
    dict(name="s01_macro", t0=0.0, t1=7.0, clip="02_biometric_unlock.mp4",
         src=(0.4, 3.2), valleys=[(0.55, 0.24, 0.45)],
         ax=(1330, 1295), ay=(545, 535), sc=(1.78, 1.52),
         yaw=(-11, -7), pitch=(15.5, 12.0), roll=(-6.5, -5.0),
         ty=(310, 480), focus=(560, 720), rack=None,
         dof_k=135.0, sig=(1.5, 4.2, 9.5), falloff=0.70, exp=1.1, gam=1.9,
         pool=0.048, accent=(120, 139, 255)),
    dict(name="s02_biometric", t0=7.0, t1=15.5, clip="02_biometric_unlock.mp4",
         src=(2.75, 7.4), valleys=[(0.36, 0.16, 0.62), (0.82, 0.18, 0.42)],
         ax=(1355, 1315), ay=(550, 535), sc=(1.07, 0.96),
         yaw=(-13, -8), pitch=(16, 11), roll=(-9, -6.5),
         ty=(1530, 1395), focus=(1520, 1440), rack=(4.6, 6.2),
         dof_k=255.0, sig=(1.1, 2.9, 6.2), falloff=0.86, exp=1.3, gam=1.35,
         pool=0.090, accent=(120, 139, 255)),
    dict(name="s03_id", t0=15.5, t1=23.5, clip="03_dashboard_digital_id.mp4",
         src=(2.4, 7.6), valleys=[(0.24, 0.15, 0.62), (0.64, 0.16, 0.55)],
         ax=(1385, 1330), ay=(545, 550), sc=(0.62, 0.70),
         yaw=(-13, 7), pitch=(13, 10), roll=(8, 5),
         ty=(960, 1060), focus=(985, 1035), rack=None,
         dof_k=230.0, sig=(1.1, 2.9, 6.2), falloff=0.86, exp=0.9, gam=2.3,
         pool=0.096, accent=(198, 159, 249)),
    dict(name="s04_whatif", t0=23.5, t1=31.5,
         clip="04_attendance_history_whatif.mp4",
         src=(6.6, 14.2), valleys=[(0.46, 0.2, 0.55)],
         ax=(1325, 1355), ay=(540, 545), sc=(1.0, 1.13),
         yaw=(-9, -5), pitch=(16, 9), roll=(-9.5, -7),
         ty=(800, 995), focus=(650, 1155), rack=(7.6, 11.2),
         dof_k=215.0, sig=(1.1, 2.9, 6.2), falloff=0.86, exp=1.6, gam=1.35,
         pool=0.090, accent=(120, 139, 255)),
    dict(name="s05_buffer", t0=31.5, t1=39.0,
         clip="05_attendance_admin_buffer.mp4",
         src=(4.2, 8.6), valleys=[(0.44, 0.16, 0.66)],
         ax=(1405, 1355), ay=(545, 540), sc=(1.13, 1.02),
         yaw=(12, 5), pitch=(13, 11), roll=(8, 5.5),
         ty=(565, 685), focus=(470, 690), rack=(5.2, 6.8),
         dof_k=235.0, sig=(1.1, 2.9, 6.2), falloff=0.86, exp=1.4, gam=1.25,
         pool=0.090, accent=(119, 204, 96)),
    dict(name="s06_courses", t0=39.0, t1=47.5,
         clip="06_courses_details_marks.mp4",
         src=(3.6, 10.5), valleys=[(0.52, 0.16, 0.60)],
         ax=(1365, 1325), ay=(550, 535), sc=(0.98, 1.07),
         yaw=(-12, -4), pitch=(14, 10), roll=(-10, -7),
         ty=(1105, 1545), focus=(1135, 1420), rack=(6.8, 9.5),
         dof_k=245.0, sig=(1.1, 2.9, 6.2), falloff=0.86, exp=1.3, gam=1.2,
         pool=0.096, accent=(198, 159, 249)),
    dict(name="s07_tt4k", t0=47.5, t1=55.0, clip="07_timetable_export.mp4",
         src=(5.4, 10.5), valleys=[(0.42, 0.18, 0.58)],
         ax=(1305, 1345), ay=(545, 540), sc=(1.17, 1.02),
         yaw=(9, 4), pitch=(15, 8), roll=(8.5, 4.5),
         ty=(1015, 1055), focus=(1035, 1060), rack=None,
         dof_k=255.0, sig=(1.1, 2.9, 6.2), falloff=0.86, exp=1.3, gam=1.3,
         pool=0.090, accent=(120, 139, 255)),
    dict(name="s08_ota", t0=55.0, t1=62.5, clip="09_portal_settings_update.mp4",
         src=(12.2, 18.2), valleys=[(0.66, 0.18, 0.62)],
         ax=(1375, 1335), ay=(545, 535), sc=(1.03, 1.17),
         yaw=(-10, -5), pitch=(14, 10), roll=(-8.5, -6),
         ty=(1475, 1640), focus=(1505, 1655), rack=(13.2, 16.4),
         dof_k=215.0, sig=(1.1, 2.9, 6.2), falloff=0.85, exp=1.2, gam=1.3,
         pool=0.102, accent=(100, 217, 76)),
    dict(name="s09_endcard", t0=62.5, t1=71.0, clip=None),
]

TOTAL_DUR = SCENES[-1]["t1"]


def scene_cam(sc, t_local, t_global):
    dur = sc["t1"] - sc["t0"]
    u = clamp(t_local / dur)
    e = settle(u)
    cam = dict(
        ax=lerp(sc["ax"][0], sc["ax"][1], e) +
           ambient(t_global, 1, 7.0, 9.1),
        ay=lerp(sc["ay"][0], sc["ay"][1], e) +
           ambient(t_global, 2, 5.0, 7.3),
        scale=lerp(sc["sc"][0], sc["sc"][1], e) *
              (1.0 + 0.005 * math.sin(2 * math.pi * t_global / 8.3)),
        yaw=lerp(sc["yaw"][0], sc["yaw"][1], e) +
            ambient(t_global, 3, 0.35, 11.0),
        pitch=lerp(sc["pitch"][0], sc["pitch"][1], e) +
              ambient(t_global, 4, 0.25, 10.2),
        roll=lerp(sc["roll"][0], sc["roll"][1], e) +
             ambient(t_global, 5, 0.30, 12.4),
        ty=lerp(sc["ty"][0], sc["ty"][1], e),
    )
    return cam, u


def scene_focus(sc, u, src_t):
    fy0, fy1 = sc["focus"]
    rack = sc.get("rack")
    if rack is None:
        return (540.0, lerp(fy0, fy1, settle(u)))
    a, b = rack
    p = ease_in_out_cubic((src_t - a) / (b - a))
    return (540.0, lerp(fy0, fy1, p))


# ----------------------------------------------------------------------------
# ENDCARD — razor sharp, drawn straight onto the black stage
# ----------------------------------------------------------------------------
_LOGO = None


def draw_endcard(canvas, t_local, dur):
    global _LOGO
    if _LOGO is None:
        _LOGO = Image.open(LOGO_PATH).convert("RGBA")

    a_in = ease_out_expo(t_local / 0.9)
    a_out = 1.0 - ease_in_out_cubic((t_local - (dur - 1.9)) / 1.1)
    a = clamp(min(a_in, a_out))
    if a <= 0.003:
        return

    sc = lerp(1.03, 1.0, ease_out_expo(t_local / 1.3))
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

    arr = np.array(ov, dtype=np.float32)
    al = arr[:, :, 3:4] / 255.0
    canvas[:] = canvas * (1.0 - al) + arr[:, :, [2, 1, 0]] * al


# ----------------------------------------------------------------------------
# FRAME RENDERING
# ----------------------------------------------------------------------------
def render_subframe(sc, t_local, t_global, get_clip):
    """One sub-frame of the scene (camera + source time evaluated at t_local)."""
    dur = sc["t1"] - sc["t0"]
    canvas = np.full((H, W, 3), BG, dtype=np.float32)

    if sc["clip"] is None:                       # endcard — no camera
        draw_endcard(canvas, t_local, dur)
        return canvas, 1.8, 0.45   # lift so the lockup reads pure white

    cam, u = scene_cam(sc, t_local, t_global)
    src_t = speed_ramp(u, sc["src"][0], sc["src"][1], sc["valleys"])
    crop = get_clip(sc["clip"]).get_cropped(src_t)
    R = rot_matrix(cam["yaw"], cam["pitch"])
    focus = scene_focus(sc, u, src_t)

    # elevated modals sync to the recording (content-driven)
    z_mod = None
    force = 0.0
    if sc["name"] == "s06_courses":
        pull = ease_in_out_cubic((src_t - 7.45) / 0.75)
        if pull > 0.02:
            force = 0.65 * pull
            box = (36, 976, 1044, 2110)
            z_mod = (prepare_modal(crop, box), box, 46.0 * pull, pull)
    elif sc["name"] == "s07_tt4k":
        pull = ease_in_out_cubic((src_t - 6.35) / 0.55)
        if pull > 0.02:
            force = 0.62 * pull
            box = (36, 285, 1044, 1765)
            z_mod = (prepare_modal(crop, box), box, 42.0 * pull, pull)
    elif sc["name"] == "s08_ota":
        force = 0.65
        box = (36, 1075, 1044, 2050)
        z_mod = (prepare_modal(crop, box), box, 44.0, 1.0)

    screen = prepare_screen(crop, R, cam["scale"], focus,
                            sc["dof_k"], sc["sig"], sc["falloff"],
                            force_global=force)

    add_pool(canvas, cam["ax"], cam["ay"], sc["accent"], sc["pool"])
    op = ease_out_quint(t_local / 0.55) if sc["name"] == "s01_macro" else 1.0
    project_slab(canvas, screen, cam, opacity=op, z_modal=z_mod)
    return canvas, sc["exp"], sc["gam"]


def render_frame(sc, fi, get_clip, sub):
    dur = sc["t1"] - sc["t0"]
    t_local = fi / FPS
    acc = np.zeros((H, W, 3), dtype=np.float32)
    exp, gam = EXPOSURE, 1.0
    for k in range(sub):
        off = ((k + 0.5) / sub - 0.5) * SHUTTER / FPS
        t_s = clamp(t_local + off, 0.0, max(dur - 1e-4, 0.0))
        sub_canvas, exp, gam = render_subframe(sc, t_s, sc["t0"] + t_s, get_clip)
        acc += sub_canvas
    acc /= sub

    # editorial fade-in on the opening shot
    fade = 1.0
    if sc["name"] == "s01_macro":
        fade = ease_out_cubic(t_local / 1.8)
    return post_process(acc, fi, fade=fade, exposure=exp, gamma=gam)


# ----------------------------------------------------------------------------
# SEGMENT / PREVIEW / FULL RENDER
# ----------------------------------------------------------------------------
def render_segment(sc):
    n_frames = int(round((sc["t1"] - sc["t0"]) * FPS))
    out_path = os.path.join(OUT_DIR, f"v11_{sc['name']}.mp4")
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
    ("s01_macro",   3.2, "01 macro open"),
    ("s02_biometric", 5.6, "02 pull-back CPI"),
    ("s03_id",      4.2, "03 id orbital"),
    ("s04_whatif",  5.0, "04 what-if rack"),
    ("s05_buffer",  3.4, "05 buffer +3"),
    ("s06_courses", 6.6, "06 marks lift"),
    ("s07_tt4k",    3.6, "07 export 4k"),
    ("s08_ota",     5.2, "08 ota push-in"),
    ("s09_endcard", 2.2, "09 endcard"),
]


def run_preview(sub=2):
    print(f"V11 preview — Linear-look QA sheet (SUB={sub})...")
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
    p = os.path.join(PREV_DIR, "v11_contact_sheet.jpg")
    cv2.imwrite(p, sheet, [cv2.IMWRITE_JPEG_QUALITY, 92])
    print("Saved:", p)


def run_full():
    t0 = time.time()
    print(f"V11 FULL RENDER — {TOTAL_DUR:.1f}s @ {FPS}fps, "
          f"{len(SCENES)} scenes, SUB={SUB}, {WORKERS} workers")
    with ProcessPoolExecutor(max_workers=WORKERS) as ex:
        seg_paths = list(ex.map(render_segment, SCENES))

    concat_txt = os.path.join(OUT_DIR, "v11_concat.txt")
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
