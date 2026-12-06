#!/usr/bin/env python3
"""Regenerates the whole Dokitify logo pack (SVG, PNG, ICO) from geometry.
Needs: Pillow, numpy, fontTools and Poppins-Bold.ttf (SIL OFL).
Usage: python logo/source/make_logo.py [path/to/Poppins-Bold.ttf]
The mark: a bold D whose bowl is made of sound-wave rings. Black and white only."""
import os, struct, sys, io
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FONT = sys.argv[1] if len(sys.argv) > 1 else '/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf'
K, W = '#000000', '#FFFFFF'

# ---- geometry on a 1024 grid -------------------------------------------------
CX, CY = 424, 512          # where the stem ends and the bowl starts
STEM_X, STEM_T, STEM_B, STEM_R = 320, 232, 792, 34
FULL = dict(rings=[(246, 68), (130, 68)], disc=48)       # (center radius, thickness)
SIMPLE = dict(rings=[(238, 84)], disc=130)               # for 16-32 px

def svg_mark(fg, g=FULL, tx=''):
    p = [f'<rect x="{STEM_X}" y="{STEM_T}" width="{CX-STEM_X}" height="{STEM_B-STEM_T}" rx="{STEM_R}" fill="{fg}"/>',
         f'<rect x="{CX-STEM_R}" y="{STEM_T}" width="{STEM_R}" height="{STEM_B-STEM_T}" fill="{fg}"/>']  # square right corners
    for r, t in g['rings']:
        p.append(f'<path d="M{CX} {CY-r}A{r} {r} 0 0 1 {CX} {CY+r}" fill="none" stroke="{fg}" stroke-width="{t}" stroke-linecap="round"/>')
    d = g['disc']
    p.append(f'<path d="M{CX} {CY-d}A{d} {d} 0 0 1 {CX} {CY+d}Z" fill="{fg}"/>')
    return f'<g{tx}>' + ''.join(p) + '</g>'

def svg_tile(bg, fg, g=FULL):
    return f'<rect width="1024" height="1024" rx="232" fill="{bg}"/>' + svg_mark(fg, g)

def svg_doc(w, h, vb, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="{vb}">{body}</svg>\n'

# ---- rasteriser (signed distance fields, supersampled) ---------------------------
def mark_mask(size, g=FULL, ss=4):
    n = size * ss
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    x = (xs + .5) * (1024 / n); y = (ys + .5) * (1024 / n)
    # stem (rounded rect)
    hx, hy = (CX - STEM_X) / 2, (STEM_B - STEM_T) / 2
    qx = np.abs(x - (STEM_X + CX) / 2) - hx + STEM_R
    qy = np.abs(y - CY) - hy + STEM_R
    sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - STEM_R
    m = sd <= 0
    m |= (x >= CX - STEM_R) & (x <= CX) & (y >= STEM_T) & (y <= STEM_B)
    dist = np.hypot(x - CX, y - CY)
    right = x >= CX
    for r, t in g['rings']:
        m |= right & (np.abs(dist - r) <= t / 2)
        for sgn in (-1, 1):
            m |= np.hypot(x - CX, y - (CY + sgn * r)) <= t / 2
    m |= right & (dist <= g['disc'])
    return m

def downsample(mask, size, ss=4):
    im = Image.fromarray((mask * 255).astype(np.uint8))
    return im.resize((size, size), Image.BOX)

def tile_mask(size, ss=4):
    n = size * ss
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    x = (xs + .5) * (1024 / n); y = (ys + .5) * (1024 / n)
    r = 232
    qx = np.abs(x - 512) - 512 + r; qy = np.abs(y - 512) - 512 + r
    sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    return sd <= 0

def render(size, bg, fg, tile=True, g=None):
    g = g or (SIMPLE if size <= 32 else FULL)
    ss = 4 if size <= 512 else 2
    mk = downsample(mark_mask(size, g, ss), size)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    if tile:
        tm = downsample(tile_mask(size, ss), size)
        out.paste(Image.new('RGBA', (size, size), bg), (0, 0), tm)
    out.paste(Image.new('RGBA', (size, size), fg), (0, 0), mk)
    return out

def write_ico(path, images):
    blobs = []
    for im in images:
        b = io.BytesIO(); im.save(b, 'PNG'); blobs.append((im.size[0], b.getvalue()))
    head = struct.pack('<HHH', 0, 1, len(blobs)); off = 6 + 16 * len(blobs); ent = b''; data = b''
    for s, blob in blobs:
        ent += struct.pack('<BBBBHHII', s % 256, s % 256, 0, 0, 1, 32, len(blob), off + len(data)); data += blob
    open(path, 'wb').write(head + ent + data)

# ---- text as outlines ------------------------------------------------------------
def text_path(text, size, x, baseline, track=0):
    f = TTFont(FONT); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    sc = size / upm; pen = SVGPathPen(gs); cur = x; d = []
    for ch in text:
        name = cmap[ord(ch)]; pen = SVGPathPen(gs, ntos=lambda v: ('%.1f' % v).rstrip('0').rstrip('.'))
        gs[name].draw(TransformPen(pen, (sc, 0, 0, -sc, cur, baseline)))
        d.append(pen.getCommands()); cur += gs[name].width * sc + track
    return ''.join(d), cur, f['OS/2'].sCapHeight * sc

def out(*p): return os.path.join(ROOT, *p)
def save(path, data, mode='w'):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, mode).write(data)

# ---- SVG files -------------------------------------------------------------------
L = out('logo')
save(f'{L}/dokitify-mark.svg', svg_doc(1024, 1024, '0 0 1024 1024', svg_tile(K, W)))             # black tile
save(f'{L}/dokitify-mark-white.svg', svg_doc(1024, 1024, '0 0 1024 1024', svg_tile(W, K)))       # white tile
save(f'{L}/dokitify-symbol-black.svg', svg_doc(1024, 1024, '0 0 1024 1024', svg_mark(K)))        # no tile
save(f'{L}/dokitify-symbol-white.svg', svg_doc(1024, 1024, '0 0 1024 1024', svg_mark(W)))
SIZE = 560
for name, bg, fg in (('light', K, K), ('dark', W, W)):   # wordmark colour = text colour
    d, end, cap = text_path('Dokitify', SIZE, 1230, 0)
    base = 512 + cap / 2
    d, end, cap = text_path('Dokitify', SIZE, 1230, base)
    tile = svg_tile(K if name == 'light' else W, W if name == 'light' else K)
    body = tile + f'<path d="{d}" fill="{fg}"/>'
    save(f'{L}/dokitify-wordmark-{name}.svg', svg_doc(int(end + 100), 1024, f'0 0 {int(end + 100)} 1024', body))
WM_W = int(end + 100)

# ---- PNG / ICO -------------------------------------------------------------------
render(1024, K, W).save(f'{L}/dokitify-mark-1024.png')
render(512, W, K).save(f'{L}/dokitify-mark-white-512.png')
render(1024, None, K, tile=False).save(f'{L}/dokitify-symbol-black-1024.png')
render(1024, None, W, tile=False).save(f'{L}/dokitify-symbol-white-1024.png')

def wordmark_png(name, tilebg, tilefg, textcol, bg):
    scale = 0.5
    W_, H_ = int(WM_W * scale), int(1024 * scale)
    im = Image.new('RGBA', (W_, H_), bg)
    t = render(H_, tilebg, tilefg); im.alpha_composite(t, (0, 0))
    f = ImageFont.truetype(FONT, int(SIZE * scale)); dr = ImageDraw.Draw(im)
    capb = f.getbbox('D')  # (l, t, r, b) with anchor la
    top_to_base = f.getmetrics()[0]
    dr.text((int(1230 * scale), int(H_ / 2 - (capb[3] + capb[1]) / 2)), 'Dokitify', font=f, fill=textcol)
    im.save(f'{L}/dokitify-wordmark-{name}.png')
wordmark_png('light', K, W, K, (255, 255, 255, 0))
wordmark_png('dark', W, K, W, (0, 0, 0, 0))

ico_src = [render(s, K, W) for s in (16, 24, 32, 48, 64, 128, 256)]
write_ico(f'{L}/dokitify.ico', ico_src)
write_ico(out('build', 'icon.ico'), ico_src)
write_ico(out('src', 'assets', 'favicon.ico'), ico_src[:5])
render(1024, K, W).save(out('build', 'icon.png'))
save(out('src', 'assets', 'logo-white.svg'), svg_doc(1024, 1024, '0 0 1024 1024', svg_tile(W, K)))   # shown on dark UI
save(out('src', 'assets', 'logo-black.svg'), svg_doc(1024, 1024, '0 0 1024 1024', svg_tile(K, W)))  # shown on light UI

# ---- social banner (GitHub) -------------------------------------------
def banner(path, w=1280, h=640):
    im = Image.new('RGB', (w, h), (0, 0, 0)); dr = ImageDraw.Draw(im)
    t = render(300, W, K).convert('RGBA'); im.paste(t, (110, (h - 300) // 2), t)
    x0 = 470
    ft = ImageFont.truetype(FONT, 118); fs = ImageFont.truetype(FONT.replace('Bold', 'Medium'), 34); fm = ImageFont.truetype(FONT.replace('Bold', 'Regular'), 26)
    tb = dr.textbbox((x0, 0), 'Dokitify', font=ft); th = tb[3] - tb[1]
    sb = dr.textbbox((x0, 0), 'Your music. Offline. No ads.', font=fs)
    gap1, gap2 = 38, 26
    total = th + gap1 + (sb[3] - sb[1]) + gap2 + 30
    y = (h - total) // 2
    dr.text((x0, y - tb[1]), 'Dokitify', font=ft, fill=(255, 255, 255))
    y += th + gap1
    dr.text((x0, y - sb[1]), 'Your music. Offline. No ads.', font=fs, fill=(255, 255, 255))
    y += (sb[3] - sb[1]) + gap2
    dr.text((x0, y), 'Open source  \u00b7  github.com/dogukancengizz/Dokitify', font=fm, fill=(150, 150, 150))
    im.save(path)
banner(f'{L}/dokitify-social-banner-1280x640.png')
print('logo pack written')
