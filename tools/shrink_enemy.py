# 把 PoseCard「一般」規格（正比、大格子）的 strip_E.png 縮成遊戲大小：一格 32×32（可改）、外加 1 像素深色外框、飽和度調高
# 輸出 <job>/small/strip_E.png，再交給 tools/pack_enemy.py 打包
# 用法：python tools/shrink_enemy.py <PoseCard job 資料夾> [縮放比例，預設 27/86：原圖約 86 px 高的人縮成 27 px] [格子大小，預設 32]
#       python tools/shrink_enemy.py --k 0.72 --cell 56 <走路 job> <攻擊 job> ...
#       給好幾個 job（同一隻的走路、攻擊）時，所有格子一起減色、共用一套色票，動作之間顏色才會一致
import sys, pathlib
from PIL import Image, ImageEnhance, ImageFilter

CELL, SAT, ALPHA, COLORS, OUTLINE = 32, 1.35, 70, 12, (24, 16, 18, 255)
args = sys.argv[1:]
def opt(name, d):
    if name in args: i = args.index(name); v = args[i + 1]; del args[i:i + 2]; return v
    return d
k, CELL = eval(opt('--k', 'None') or 'None'), int(opt('--cell', 0)) or None
if k is None and len(args) > 1 and not pathlib.Path(args[1]).is_dir():  # 舊的寫法：<job> [比例] [格子]
    k = eval(args[1]); CELL = CELL or (int(args[2]) if len(args) > 2 else None); args = args[:1]
k = k if k is not None else 27 / 86; CELL = CELL or 32
jobs = [pathlib.Path(a) for a in args]

# 先全部縮好（還沒減色），再用所有格子的像素一起減色
cells = []
for job in jobs:
    s = Image.open(job / 'strip_E.png').convert('RGBA'); C = s.height; n = s.width // C; w = round(C * k)
    for i in range(n):
        g = s.crop((i * C, 0, (i + 1) * C, C)).resize((w, w), Image.BOX)
        a = g.getchannel('A').point(lambda v: 255 if v > ALPHA else 0)
        cells.append((job, i, n, ImageEnhance.Color(g.convert('RGB')).enhance(SAT), a))
px = [c for *_, g, a in cells for c, m in zip(g.getdata(), a.getdata()) if m]
strip = Image.new('RGB', (len(px), 1)); strip.putdata(px); pal = strip.quantize(COLORS if len(jobs) == 1 else COLORS + 4)

outs = {}
for job, i, n, g, a in cells:
    w = g.width
    body = g.quantize(palette=pal, dither=Image.Dither.NONE).convert('RGB'); body.putalpha(a)
    bb = a.getbbox() or (0, 0, w, w)
    ox, oy = (CELL - w) // 2, CELL - 2 - bb[3]  # 腳底放在倒數第 2 列（底下留一列給外框）；人比格子高時只會切掉上面的空白
    m = Image.new('L', (CELL, CELL)); m.paste(a, (ox, oy))
    cell = Image.new('RGBA', (CELL, CELL)); cell.paste(OUTLINE, (0, 0, CELL, CELL), m.filter(ImageFilter.MaxFilter(3)))
    cell.alpha_composite(body, (ox, oy))
    outs.setdefault(job, Image.new('RGBA', (n * CELL, CELL))).alpha_composite(cell, (i * CELL, 0))
for job, out in outs.items():
    (job / 'small').mkdir(exist_ok=True); out.save(job / 'small' / 'strip_E.png')
    print(job / 'small' / 'strip_E.png', out.size)
