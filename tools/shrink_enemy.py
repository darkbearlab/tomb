# 把 PoseCard「一般」規格（正比、大格子）的 strip_E.png 縮成遊戲大小：32×32 一格、外加 1 像素深色外框、飽和度調高
# 輸出 <job>/small/strip_E.png，再交給 tools/pack_enemy.py 打包
# 用法：python tools/shrink_enemy.py <PoseCard job 資料夾> [縮放比例，預設 27/86：原圖約 86 px 高的人縮成 27 px] [格子大小，預設 32；體格大的敵人用大格子]
import sys, pathlib
from PIL import Image, ImageEnhance, ImageFilter

CELL, SAT, ALPHA, COLORS, OUTLINE = 32, 1.35, 70, 12, (24, 16, 18, 255)
job = pathlib.Path(sys.argv[1]); k = eval(sys.argv[2]) if len(sys.argv) > 2 else 27 / 86
if len(sys.argv) > 3: CELL = int(sys.argv[3])
s = Image.open(job / 'strip_E.png').convert('RGBA'); C = s.height; n = s.width // C
w = round(C * k)
out = Image.new('RGBA', (n * CELL, CELL))
for i in range(n):
    g = s.crop((i * C, 0, (i + 1) * C, C)).resize((w, w), Image.BOX)
    a = g.getchannel('A').point(lambda v: 255 if v > ALPHA else 0)
    body = ImageEnhance.Color(g.convert('RGB')).enhance(SAT).quantize(COLORS).convert('RGB'); body.putalpha(a)
    bb = a.getbbox() or (0, 0, w, w)
    ox, oy = (CELL - w) // 2, CELL - 2 - bb[3]  # 腳底放在倒數第 2 列（底下留一列給外框）；人比格子高時只會切掉上面的空白
    m = Image.new('L', (CELL, CELL)); m.paste(a, (ox, oy))
    cell = Image.new('RGBA', (CELL, CELL)); cell.paste(OUTLINE, (0, 0, CELL, CELL), m.filter(ImageFilter.MaxFilter(3)))
    cell.alpha_composite(body, (ox, oy))
    out.alpha_composite(cell, (i * CELL, 0))
(job / 'small').mkdir(exist_ok=True); out.save(job / 'small' / 'strip_E.png')
print(job / 'small' / 'strip_E.png', out.size, 'figure', w, 'px cell')
