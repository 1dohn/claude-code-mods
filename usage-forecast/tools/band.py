# Draws the band's pieces (the JSON tools/band.ts prints) as the README picture: a 16 x 40 px cell grid, Menlo, the
# terminal's dark theme. See tools/band.ts for how to run. macOS fonts.
import json, sys
from PIL import Image, ImageDraw, ImageFont
lines = json.load(open(sys.argv[1])); out = sys.argv[2]
W, H, CW, CH, X0, Y0 = 1696, 320, 16, 40, 24, 20
BG, FG = (20, 20, 20), (224, 224, 224)
INK = {'claude': (215, 119, 87), 'permission': (177, 185, 249), 'warning': (255, 193, 7), 'red': (255, 107, 128), 'yellow': (255, 221, 51), 'cyan': (86, 194, 214), 'blue': (108, 158, 248), 'magenta': (210, 139, 232)}
def ink(c, default):
    if c is None: return default
    if c in INK: return INK[c]
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))
def dim(c): return tuple((v + b) // 2 for v, b in zip(c, BG))
MENLO = '/System/Library/Fonts/Menlo.ttc'
reg, bold = ImageFont.truetype(MENLO, 26, index=0), ImageFont.truetype(MENLO, 26, index=1)
sym = ImageFont.truetype('/System/Library/Fonts/Apple Symbols.ttf', 30)
missing = bytes(reg.getmask('￿'))
def font_for(ch, b):
    f = bold if b else reg
    return sym if bytes(f.getmask(ch)) == missing and ch != '￿' else f
EIGHTHS = {'█': 8, '▉': 7, '▊': 6, '▋': 5, '▌': 4, '▍': 3, '▎': 2, '▏': 1}
SPARK = '▁▂▃▄▅▆▇█'
img = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(img)
for row, pieces in enumerate(lines):
    y, col = Y0 + row * CH, 0
    is_bar_row = row > 0
    for p in pieces:
        fg = ink(p.get('color'), FG)
        if p.get('dim'): fg = dim(fg)
        bg = ink(p.get('bg'), None)
        for ch in p['text']:
            x = X0 + col * CW
            if bg: d.rectangle([x, y, x + CW - 1, y + CH - 1], fill=bg)
            if is_bar_row and bg and ch in EIGHTHS:
                d.rectangle([x, y, x + CW * EIGHTHS[ch] // 8 - 1, y + CH - 1], fill=fg)
            elif is_bar_row and bg and ch == '│':
                d.rectangle([x + 6, y, x + 9, y + CH - 1], fill=fg)
            elif not is_bar_row and ch in SPARK:
                h = (SPARK.index(ch) + 1) * 4
                d.rectangle([x, y + 36 - h, x + CW - 1, y + 35], fill=fg)
            elif ch != ' ':
                f = font_for(ch, p.get('bold'))
                d.text((x + (0 if f is not sym else -2), y + 4), ch, font=f, fill=fg)
            col += 1
# The prompt under the band.
rule = (72, 72, 72)
d.line([X0, 220, W - 24, 220], fill=rule, width=2); d.line([X0, 300, W - 24, 300], fill=rule, width=2)
d.text((X0, 244), '❯', font=font_for('❯', False), fill=FG)
img.save(out)
