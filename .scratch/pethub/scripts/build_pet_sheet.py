import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC = Path(r"D:/Workspace/AiWorkSpace/PetHub/output/game/pethub-qipao/front/candidate_A_front_apose.png")
OUT_SHEET = Path(r"D:/Workspace/AiWorkSpace/PetHub/apps/shell/src/renderer/src/assets/pet/placeholder-sheet.png")
PREVIEW = Path(r"C:/Users/12140/AppData/Local/Temp/pet-sheet-preview.png")

F = 256
COLS = 4
ROWS = 8
ANCHOR_X = 128
FOOT_Y = 250
MAX_H = 238
MAX_W = 244
PEEK_MAX_W = 214
PEEK_MAX_H = 170
PEEK_CLIP = 8
HEAD_FRACTION = 0.45


def cutout_white_bg(img: Image.Image) -> Image.Image:
    rgba = np.array(img.convert("RGBA"))
    r = rgba[..., 0].astype(np.int16)
    g = rgba[..., 1].astype(np.int16)
    b = rgba[..., 2].astype(np.int16)
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    near_white = (mn > 235) & ((mx - mn) < 14)
    mask_u8 = np.where(near_white, 255, 0).astype(np.uint8)
    mask = Image.fromarray(np.stack([mask_u8] * 3, axis=-1), "RGB")
    # flood fill background from border via corners (L-mode floodfill is unreliable on large images)
    for seed in [(0, 0), (mask.width - 1, 0), (0, mask.height - 1), (mask.width - 1, mask.height - 1)]:
        if mask.getpixel(seed)[0] == 255:
            ImageDraw.floodfill(mask, seed, (128, 0, 0), thresh=0)
    bg = np.array(mask)[..., 0] == 128
    fg = (~bg).astype(np.uint8) * 255
    alpha = Image.fromarray(fg, "L")
    # erode 1px to drop white fringe, then soften
    alpha = alpha.filter(ImageFilter.MinFilter(3))
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.8))
    rgba[..., 3] = np.minimum(rgba[..., 3], np.array(alpha))
    return Image.fromarray(rgba, "RGBA")


def trim(img: Image.Image) -> Image.Image:
    arr = np.array(img)
    ys, xs = np.where(arr[..., 3] > 12)
    box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    return img.crop(box)


def build_base(img: Image.Image) -> Image.Image:
    w, h = img.size
    scale = min(MAX_H / h, MAX_W / w)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    out = img.resize((nw, nh), Image.Resampling.LANCZOS)
    frame = Image.new("RGBA", (F, F), (0, 0, 0, 0))
    x = round(ANCHOR_X - nw / 2)
    y = FOOT_Y - nh
    frame.alpha_composite(out, (x, y))
    return frame


def make_frame(base: Image.Image, sx=1.0, sy=1.0, angle=0.0, dx=0.0, dy=0.0):
    th = math.radians(angle)
    c, s = math.cos(th), math.sin(th)
    R = np.array([[c, -s], [s, c]])
    S = np.array([[sx, 0.0], [0.0, sy]])
    M = R @ S
    Mi = np.linalg.inv(M)
    piv = np.array([ANCHOR_X, FOOT_Y], dtype=float)
    t = np.array([dx, dy], dtype=float)
    # p_in = Mi @ (p_out - piv - t) + piv
    c1 = Mi @ (-piv - t) + piv
    a, b = Mi[0]
    d, e = Mi[1]
    return base.transform(
        (F, F),
        Image.Transform.AFFINE,
        (a, b, c1[0], d, e, c1[1]),
        resample=Image.Resampling.BICUBIC,
    )


def paste_clipped(dst: Image.Image, src: Image.Image, x: int, y: int) -> None:
    left = max(0, -x)
    top = max(0, -y)
    right = min(src.width, dst.width - x)
    bottom = min(src.height, dst.height - y)
    if right <= left or bottom <= top:
        return
    dst.alpha_composite(src.crop((left, top, right, bottom)), (x + left, y + top))


def make_peek_frame(base: Image.Image, scale=1.0, tilt=0.0):
    crop = base.crop(base.getbbox())
    head = crop.crop((0, 0, crop.width, max(1, round(crop.height * HEAD_FRACTION))))
    w, h = head.size
    fit = min(PEEK_MAX_W / w, PEEK_MAX_H / h) * scale
    nw, nh = max(1, round(w * fit)), max(1, round(h * fit))
    head = head.resize((nw, nh), Image.Resampling.LANCZOS)
    if tilt != 0.0:
        head = head.rotate(tilt, expand=True, resample=Image.Resampling.BICUBIC)
    frame = Image.new("RGBA", (F, F), (0, 0, 0, 0))
    x = round(ANCHOR_X - head.width / 2)
    y = F - head.height + PEEK_CLIP
    paste_clipped(frame, head, x, y)
    return frame


def main():
    src = Image.open(SRC)
    cut = trim(cutout_white_bg(src))
    base = build_base(cut)
    print("cut size:", cut.size, "base bbox:", base.getbbox())

    rows = [
        # idle: breathing
        [dict(sy=1.000, sx=1.000), dict(sy=1.015, sx=0.992), dict(sy=1.028, sx=0.986), dict(sy=1.015, sx=0.992)],
        # sleepy: slow droop sway
        [dict(angle=-2.0, sy=0.995, sx=1.004), dict(angle=-4.0, sy=0.985, sx=1.008, dy=2), dict(angle=-2.0, sy=0.990, sx=1.005), dict(angle=0.0, sy=0.997, sx=1.002)],
        # smallAction: hop
        [dict(sy=0.960, sx=1.030), dict(sy=1.020, sx=0.990, dy=-6), dict(sy=1.000, dy=-10), dict(sy=0.985, sx=1.012, dy=-2)],
        # pet: happy wiggle
        [dict(angle=-4.0, dy=-2), dict(angle=4.0, dy=-4, sy=1.010), dict(angle=-4.0, dy=-2), dict(angle=0.0, sy=0.995)],
        # annoyed: shake / stomp
        [dict(angle=5.0, sx=1.005), dict(angle=-5.0, dy=-3), dict(angle=4.0), dict(angle=0.0, sy=0.985)],
        # drag: dangling swing
        [dict(angle=-6.0, dy=-2), dict(angle=6.0, dy=-2)],
        # work: facing panel with slight nod / peek
        [dict(sy=1.000, dy=2), dict(angle=2.0, dy=5), dict(angle=4.0, dx=4, dy=6), dict(angle=1.5, dx=-3, dy=3)],
    ]

    sheet = Image.new("RGBA", (COLS * F, ROWS * F), (0, 0, 0, 0))
    for r_i, row in enumerate(rows):
        for c_i, params in enumerate(row):
            frame = make_frame(base, **params)
            sheet.alpha_composite(frame, (c_i * F, r_i * F))

    r = len(rows)
    peek_params = [
        dict(scale=1.000, tilt=0.0),
        dict(scale=1.035, tilt=-1.5),
        dict(scale=1.070, tilt=0.0),
        dict(scale=1.035, tilt=1.5),
    ]
    for c_i, params in enumerate(peek_params):
        frame = make_peek_frame(base, **params)
        sheet.alpha_composite(frame, (c_i * F, r * F))
    assert r == 7

    OUT_SHEET.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT_SHEET)
    print("saved", OUT_SHEET, sheet.size)

    # preview on mid-gray to judge cutout edges
    bg = Image.new("RGBA", sheet.size, (70, 90, 110, 255))
    bg.alpha_composite(sheet)
    bg.resize((sheet.width // 2, sheet.height // 2), Image.Resampling.LANCZOS).save(PREVIEW)
    print("preview", PREVIEW)


if __name__ == "__main__":
    main()
