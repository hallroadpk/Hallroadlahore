#!/usr/bin/env python3
"""
Generate the Hall Road Lahore wordmark + favicon as *vector outlines*.

WHY THIS EXISTS
---------------
The old logo.svg drew its text with
    font-family="'Plus Jakarta Sans', system-ui, ..."
but the file is loaded through <img src="logo.svg">. Per the SVG spec a
file referenced by <img> is rendered in *secure static mode*: it cannot
fetch the @font-face the page defines, so the browser silently falls back
to whatever system font the device has. On most phones that is a
different, heavier face with different letter widths -> the wordmark
looks smeared, and the 10px tagline turned to mush at the 36px header
size (it rendered about 4px tall).

There is no font-family tweak that fixes this. The text has to become
paths. This script converts every glyph with fontTools, so the logo is
pixel-identical on every device, and drops the tagline entirely — at
header size it was unreadable noise, and removing it cut the file from
15.8KB to ~9KB on a file that is downloaded on every page view.

Outputs:
  images/logo.svg              header wordmark, dark ink on light
  images/logo-inverse.svg      white version for the footer's dark panel
  images/favicon.svg           bolt mark, browser tabs / bookmarks
  images/apple-touch-icon.png  180x180 opaque square (iOS ignores SVG)

Run:  /tmp/fontenv/bin/python tools/make-logo.py
      (needs fontTools; Plus Jakarta Sans TTFs are in /tmp/pjs-*.ttf)
"""
import os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.misc.transform import Transform

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = {800: '/tmp/pjs-800.ttf', 700: '/tmp/pjs-700.ttf'}

_cache = {}


def _font(weight):
    if weight not in _cache:
        _cache[weight] = TTFont(FONTS[weight])
    return _cache[weight]


def _num(v):
    """1 decimal is plenty at these sizes and keeps the file small."""
    s = f'{v:.1f}'
    return s[:-2] if s.endswith('.0') else s


def text_path(text, weight, size, x=0.0, y=0.0, letter_spacing=0.0):
    """Return (svg path d, rendered width). y is the baseline."""
    font = _font(weight)
    upem = font['head'].unitsPerEm
    cmap = font.getBestCmap()
    gs = font.getGlyphSet()
    scale = size / upem
    pen_out = SVGPathPen(gs, ntos=_num)
    pen = TransformPen(pen_out, Transform(scale, 0, 0, -scale, x, y))
    cursor = 0.0
    for ch in text:
        gname = cmap.get(ord(ch))
        if gname is None:
            cursor += size * 0.5
            continue
        glyph = gs[gname]
        glyph.draw(TransformPen(pen, Transform(1, 0, 0, 1, cursor, 0)))
        cursor += glyph.width + (letter_spacing / scale)
    return pen_out.getCommands(), cursor * scale


def wordmark(inverse=False):
    """Single-line lockup: bolt + HALLROAD + Lahore.com.

    Tight viewBox so that at the 36px header height the cap height still
    lands around 25px — bold and unmistakable on a phone.
    """
    ink = '#ffffff' if inverse else '#0f172a'

    d1, w1 = text_path('HALLROAD', 800, 33, x=48, y=39, letter_spacing=-0.3)
    d2, w2 = text_path('Lahore.com', 700, 21.5, x=48 + w1 + 5.0, y=39, letter_spacing=-0.1)

    total_w = 48 + w1 + 5.0 + w2
    return total_w, f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total_w + 6:.0f} 48" width="{total_w + 6:.0f}" height="48" role="img" aria-label="Hall Road Lahore">
  <title>Hall Road Lahore</title>
  <defs>
    <linearGradient id="b" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="#FF6B35"/>
      <stop offset=".55" stop-color="#FF0055"/>
      <stop offset="1" stop-color="#A855F7"/>
    </linearGradient>
  </defs>
  <path fill="url(#b)" d="M33 6 L14.5 31 h10.3 L18.6 44.5 L39.5 18.6 H28.9 z"/>
  <path fill="{ink}" fill-rule="evenodd" d="{d1}"/>
  <path fill="{ink}" fill-rule="evenodd" d="{d2}"/>
</svg>
'''


def compact():
    """Phone header lockup: bolt + HALLROAD only.

    The header clamps the logo to 112-132px wide below 480px. At that
    width the full lockup shrinks to ~11px letters, which is exactly the
    "logo is not visible and clear" complaint. Dropping ".com" and
    widening the type buys ~24px letters in the same 132px box.
    """
    d1, w1 = text_path('HALLROAD', 800, 36, x=46, y=40, letter_spacing=-0.5)
    total_w = 46 + w1
    return total_w, f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total_w + 5:.0f} 48" width="{total_w + 5:.0f}" height="48" role="img" aria-label="Hall Road Lahore">
  <title>Hall Road Lahore</title>
  <defs>
    <linearGradient id="b" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="#FF6B35"/>
      <stop offset=".55" stop-color="#FF0055"/>
      <stop offset="1" stop-color="#A855F7"/>
    </linearGradient>
  </defs>
  <path fill="url(#b)" d="M33 6 L14.5 31 h10.3 L18.6 44.5 L39.5 18.6 H28.9 z"/>
  <path fill="#0f172a" fill-rule="evenodd" d="{d1}"/>
</svg>
'''


def favicon():
    """Bolt on a dark rounded square. Kept minimal: 545 bytes."""
    return '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Hall Road Lahore">
  <title>Hall Road Lahore</title>
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2=".3" y2="1">
      <stop offset="0" stop-color="#FF6B35"/>
      <stop offset=".55" stop-color="#FF0055"/>
      <stop offset="1" stop-color="#A855F7"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="15" fill="#0f172a"/>
  <path fill="url(#g)" d="M39 7 L16 37 h12.6 L22.4 57 L48 25.4 H34.6 z"/>
</svg>
'''


def main():
    for inverse, name in ((False, 'logo.svg'), (True, 'logo-inverse.svg')):
        w, svg = wordmark(inverse)
        path = os.path.join(ROOT, 'images', name)
        with open(path, 'w') as f:
            f.write(svg)
        print(f'{name}: {os.path.getsize(path)} bytes, {w + 6:.0f}x48')

    w, svg = compact()
    path = os.path.join(ROOT, 'images', 'logo-compact.svg')
    with open(path, 'w') as f:
        f.write(svg)
    print(f'logo-compact.svg: {os.path.getsize(path)} bytes, {w + 5:.0f}x48')

    path = os.path.join(ROOT, 'images', 'favicon.svg')
    with open(path, 'w') as f:
        f.write(favicon())
    print(f'favicon.svg: {os.path.getsize(path)} bytes')


if __name__ == '__main__':
    main()
