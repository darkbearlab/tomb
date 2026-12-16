# 把 PoseCard 的 strip_E.png（32×32 一格、朝右）合成一張敵人圖：每列一個動作，腳底對齊同一條線
# 用法：python tools/pack_enemy.py grunt walk=<PoseCard job 資料夾> attack=<job 資料夾> ...
import sys, pathlib
from PIL import Image

CELL, FOOT = 32, 30  # 輸出格子大小、腳底所在的列（遊戲以這列對齊敵人腳下）
name, rows = sys.argv[1], [a.split('=', 1) for a in sys.argv[2:]]
strips = [(k, Image.open(pathlib.Path(p) / 'strip_E.png').convert('RGBA')) for k, p in rows]
n = max(s.width // CELL for _, s in strips)
out = Image.new('RGBA', (n * CELL, len(strips) * CELL))
for r, (k, s) in enumerate(strips):
    foot = s.getchannel('A').getbbox()[3] - 1  # 這一列最低的不透明像素
    for i in range(s.width // CELL):
        out.alpha_composite(s.crop((i * CELL, 0, (i + 1) * CELL, CELL)), (i * CELL, r * CELL + FOOT - foot))
dst = pathlib.Path(__file__).parent.parent / 'public' / 'enemies' / f'{name}.png'
dst.parent.mkdir(exist_ok=True); out.save(dst, optimize=True)
print(dst, out.size, [k for k, _ in strips])
