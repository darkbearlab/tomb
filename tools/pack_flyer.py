# 不是人形的敵人（目前是蝙蝠）：拿幾張白底的大張像素圖（同一隻、同一個位置）直接做成敵人圖。
# 白底去掉 → 幾張一起裁 → 縮到 span 像素寬 → 飽和度、減色、1 像素深色外框 → 每列一個動作，最低點放在 bottom 這一列（飛的要浮起來）
# 用法：python tools/pack_flyer.py bat <圖1> <圖2> ... --span 26 --bottom 24 walk=0,1,0,1 attack=0,1,1,0
import sys, pathlib
from PIL import Image, ImageEnhance, ImageFilter

CELL, SAT, ALPHA, COLORS, OUTLINE = 32, 1.35, 110, 12, (24, 16, 18, 255)
args = sys.argv[1:]; name = args.pop(0)
opt = {'span': 26, 'bottom': 24}
for k in list(opt):
    if '--' + k in args: i = args.index('--' + k); opt[k] = int(args[i + 1]); del args[i:i + 2]
rows = [a.split('=', 1) for a in args if '=' in a]; files = [a for a in args if '=' not in a]

def cut(p):  # 白底 → 透明
    im = Image.open(p).convert('RGBA'); px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, _ = px[x, y]
            if min(r, g, b) > 232: px[x, y] = (0, 0, 0, 0)
    return im
ims = [cut(f) for f in files]
box = ims[0].getbbox()
for im in ims[1:]:
    b = im.getbbox(); box = (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
W, H = box[2] - box[0], box[3] - box[1]; k = opt['span'] / max(W, H * 1.0)
w, h = max(1, round(W * k)), max(1, round(H * k))
cells = []
for im in ims:
    g = im.crop(box).resize((w, h), Image.BOX)
    a = g.getchannel('A').point(lambda v: 255 if v > ALPHA else 0)
    body = ImageEnhance.Color(g.convert('RGB')).enhance(SAT).quantize(COLORS).convert('RGB'); body.putalpha(a)
    ox, oy = (CELL - w) // 2, opt['bottom'] - h
    m = Image.new('L', (CELL, CELL)); m.paste(a, (ox, oy))
    cell = Image.new('RGBA', (CELL, CELL)); cell.paste(OUTLINE, (0, 0, CELL, CELL), m.filter(ImageFilter.MaxFilter(3)))
    cell.alpha_composite(body, (ox, oy)); cells.append(cell)
n = max(len(v.split(',')) for _, v in rows)
out = Image.new('RGBA', (n * CELL, len(rows) * CELL))
for r, (_, v) in enumerate(rows):
    for i, f in enumerate(v.split(',')): out.alpha_composite(cells[int(f)], (i * CELL, r * CELL))
dst = pathlib.Path(__file__).parent.parent / 'public' / 'enemies' / f'{name}.png'
out.save(dst, optimize=True); print(dst, out.size, 'sprite', w, 'x', h, [k for k, _ in rows])
