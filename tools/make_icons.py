"""Build the web logo and tab icons from the guild logo on white.

Usage: python tools/make_icons.py "C:/Download/LEGENDS GUILD 6-6 (1).png"
Needs Pillow, numpy and scipy. Writes public/logo.png, icon-16/32/180.png and favicon.ico.
Only the white connected to the image corner is removed, so the white faces of the L stay solid.
The shadow is the banner's plum, not black. icon-180 keeps a white tile: iOS paints transparency black.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

PUBLIC = Path(__file__).resolve().parent.parent / 'public'
PLUM = (61, 11, 20)


def cut_out(src):
    a = np.asarray(src.convert('RGB')).astype(float)
    lab, _ = ndimage.label(a.min(2) >= 254)  # stricter thresholds leak into the L's white face
    bg = lab == lab[0, 0]
    alpha = np.where(bg, 0.0, 1.0)
    # Anti-aliased rim next to the background: unmix it from white so no white halo is left.
    rim = ndimage.binary_dilation(bg, iterations=2) & ~bg
    ra = (255 - a[rim].min(1)) / 255
    alpha[rim] = ra
    safe = np.maximum(ra, 1e-3)[:, None]
    a[rim] = np.clip((a[rim] - 255 * (1 - safe)) / safe, 0, 255)
    out = Image.fromarray(np.dstack([a, alpha * 255]).round().astype('uint8'), 'RGBA')
    return out.crop(out.getbbox())


def with_shadow(logo, fill, size=1024):
    """Square canvas, logo at `fill` of the side, soft plum shadow 1.5% down."""
    inner = round(size * fill)
    k = inner / max(logo.size)  # thumbnail() never enlarges, and the cut-out is smaller than the canvas
    logo = logo.resize((round(logo.width * k), round(logo.height * k)), Image.LANCZOS)
    canvas = Image.new('RGBA', (size, size))
    x, y = (size - logo.width) // 2, (size - logo.height) // 2 - round(size * .01)
    shadow = Image.new('RGBA', (size, size), PLUM + (0,))
    a = Image.new('L', (size, size)); a.paste(logo.getchannel('A'), (x, y + round(size * .015)))
    shadow.putalpha(a.filter(ImageFilter.GaussianBlur(size * .018)).point(lambda v: round(v * .55)))
    canvas.alpha_composite(shadow); canvas.alpha_composite(logo, (x, y))
    return canvas


def main(path):
    logo = cut_out(Image.open(path))
    px = np.asarray(logo)
    solid = px[..., 3] == 255
    # Self-check: nothing near black, and the L's near-white faces survived the cut.
    assert (px[solid][:, :3].max(1) < 40).sum() == 0, 'black pixels in the logo'
    assert (px[solid][:, :3].min(1) >= 235).sum() > 2000, 'the white faces of the L were removed'
    master = with_shadow(logo, .9)  # 0.9 leaves just room for the shadow
    master.resize((256, 256), Image.LANCZOS).save(PUBLIC / 'logo.png', optimize=True)
    for s in (16, 32):
        master.resize((s, s), Image.LANCZOS).save(PUBLIC / f'icon-{s}.png', optimize=True)
    master.save(PUBLIC / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
    tile = Image.new('RGBA', (180, 180), 'white'); tile.alpha_composite(master.resize((180, 180), Image.LANCZOS))
    tile.convert('RGB').save(PUBLIC / 'icon-180.png', optimize=True)
    print('logo', logo.size, '-> logo.png 256, icon-16/32, favicon.ico 16/32/48, icon-180 on white')


if __name__ == '__main__':
    main(sys.argv[1])
