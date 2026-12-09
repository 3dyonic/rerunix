"""Crisp pixel art for the app's illustrations (Yonatan's 4px treatment).

Usage: python3 scripts/art/pixelate.py <src-dir> <out-dir>
For each image writes <name>.png (a 160 x 90 cell grid) and <name>-wide.png (240 x 135).
One file pixel = one cell; the app draws each cell as 2 CSS pixels (4 screen pixels on a retina
display, the crisp 4px look) with image-rendering: pixelated, so nothing is resampled. Fixed palette, no dithering; dark outlines win a cell when they cover a
quarter of it, so lines don't vanish. The light background connected to the edges becomes transparent.
"""
import sys, os
from collections import deque
import numpy as np
from PIL import Image

SUB = 8  # source pixels per cell after the first resize
KEYS = [(18, 23, 51), (32, 64, 176), (14, 94, 233), (255, 188, 209), (252, 175, 30), (30, 150, 70), (255, 255, 255)]

def pixelate(src: Image.Image, cw: int, ch: int) -> Image.Image:
    im = src.convert("RGB")
    W, H = im.size
    # crop to 16:9 around the centre, then resize to an exact multiple of the grid
    tw = min(W, H * 16 // 9); th = tw * 9 // 16
    im = im.crop(((W - tw) // 2, (H - th) // 2, (W - tw) // 2 + tw, (H - th) // 2 + th))
    im = im.resize((cw * SUB, ch * SUB), Image.LANCZOS)
    base = im.quantize(colors=24, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    cols = np.array(base.getpalette()[: 24 * 3]).reshape(-1, 3).tolist() + [list(k) for k in KEYS]
    pimg = Image.new("P", (1, 1)); flat = sum(cols, []); pimg.putpalette(flat + [0] * (768 - len(flat)))
    idx = np.array(im.quantize(palette=pimg, dither=Image.Dither.NONE))
    pal = np.array(cols + [[255, 255, 255]] * (256 - len(cols))).astype(np.uint8)
    blk = idx.reshape(ch, SUB, cw, SUB).transpose(0, 2, 1, 3).reshape(ch, cw, SUB * SUB)
    counts = np.stack([(blk == i).sum(2) for i in range(len(cols))], 2)
    mode = counts.argmax(2)
    dark = np.array([sum(c) < 200 for c in cols])
    dcounts = counts * dark[None, None, :]
    sel = np.where(dcounts.sum(2) >= SUB * SUB // 4, dcounts.argmax(2), mode)
    rgb = pal[sel]
    # background: light, low-saturation cells reachable from the edges
    mx = rgb.max(2).astype(int); mn = rgb.min(2).astype(int)
    bg = (mn > 225) & (mx - mn < 22)
    alpha = np.full((ch, cw), 255, np.uint8)
    seen = np.zeros_like(bg); q = deque()
    for y in range(ch):
        for x in (0, cw - 1):
            if bg[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    for x in range(cw):
        for y in (0, ch - 1):
            if bg[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft(); alpha[y, x] = 0
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < ch and 0 <= nx < cw and bg[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    return Image.fromarray(np.dstack([rgb, alpha]), "RGBA")

if __name__ == "__main__":
    src_dir, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)
    for f in sorted(os.listdir(src_dir)):
        name, ext = os.path.splitext(f)
        if ext.lower() not in (".png", ".webp", ".jpg"): continue
        src = Image.open(os.path.join(src_dir, f))
        pixelate(src, 160, 90).save(os.path.join(out_dir, name + ".png"), optimize=True)
        pixelate(src, 240, 135).save(os.path.join(out_dir, name + "-wide.png"), optimize=True)
        print(name)
