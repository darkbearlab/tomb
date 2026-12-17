# 敵人 sprite 用聖徒的新流程重做：PoseCard 的 strip_E.png（或白底的大圖）→ 去顆粒 → 縮到指定身高 → 飽和度、對比
# → 所有動作共用一組 OKLab 分群色票 → 1 px 外框 → public/enemies/<名字>.png（每列一個動作、正方形格子、腳底在倒數第 2 列）
# 格子大小要寫進 src/sprites.ts 的 SIZE。
#
# 用法：python tools/repack_enemy.py <設定.json>
# 設定：{"name": "grunt", "body": 34, "colors": 16, "cell": 48,
#        "rows": [["walk", "<PoseCard job>/strip_E.png"], ["attack", "<job>/strip_E.png"]]}
#   PoseCard 的 strip 每格是正方形、同一個比例；量身高用第一列第一格（腳底到頭頂整格高）。
#   不是人形的（蝙蝠）："flyer": {"files": ["f1.png", "f2.png"], "rows": {"walk": [0,1,0,1], "attack": [0,1,1,0]}, "lift": 7}
#   白底大圖幾張一起裁（相對位置不變），body 是最長邊縮到幾 px，lift 是離腳底那一列浮起多高。
import sys, json, pathlib
import numpy as np
from PIL import Image
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from pixkit import degrain, tone, quantize

cfg = json.load(open(sys.argv[1], encoding='utf8'))
ROOT = pathlib.Path(__file__).parent.parent
CELL = cfg['cell']; FOOT = CELL - 2

def solid(a): a = a.copy(); a[:, :, 3] = np.where(a[:, :, 3] >= 64, 255, 0); return a

cells, layout = {}, []  # layout：每列 [格子名字...]
if 'flyer' in cfg:
    fl = cfg['flyer']; ims = []
    for f in fl['files']:
        a = np.asarray(Image.open(f).convert('RGBA')).copy(); a[a[:, :, :3].min(2) > 232, 3] = 0; ims.append(Image.fromarray(a, 'RGBA'))
    box = ims[0].getbbox()
    for im in ims[1:]: b = im.getbbox(); box = (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    k = cfg['body'] / max(box[2] - box[0], box[3] - box[1])
    for i, im in enumerate(ims):
        c = degrain(im.crop(box)); cells[f'f{i}'] = tone(solid(np.asarray(c.resize((round(c.width * k), round(c.height * k)), Image.LANCZOS))))
    layout = [[f'f{j}' for j in v] for v in fl['rows'].values()]
    lift = fl.get('lift', 6)
else:
    k = None
    for r, (anim, path) in enumerate(cfg['rows']):
        s = Image.open(path).convert('RGBA'); C = s.height; n = s.width // C
        if k is None:
            bb = s.crop((0, 0, C, C)).getbbox(); k = cfg['body'] / (bb[3] - bb[1])
        names = []
        for i in range(n):
            c = degrain(s.crop((i * C, 0, (i + 1) * C, C)))
            cells[f'{anim}{i}'] = tone(solid(np.asarray(c.resize((round(C * k), round(C * k)), Image.LANCZOS)))); names.append(f'{anim}{i}')
        layout.append(names)
    lift = 0
print('scale', round(k, 4))
done = quantize(cells, cfg.get('colors', 16))
# 每列：整列的最低點放在 FOOT（飛的往上 lift）；水平用所有格子合起來的範圍置中（格子之間的相對位置不變）
xs = [np.where(a[:, :, 3].any(0))[0] for a in done.values()]
x0, x1 = min(x.min() for x in xs), max(x.max() for x in xs)
n = max(len(r) for r in layout)
out = Image.new('RGBA', (n * CELL, len(layout) * CELL))
for r, names in enumerate(layout):
    foot = max(np.where(done[nm][:, :, 3].any(1))[0].max() for nm in names)
    for i, nm in enumerate(names):
        a = done[nm]; ox = round(CELL / 2 - (x0 + x1 + 1) / 2); oy = FOOT - lift - foot
        out.alpha_composite(Image.fromarray(a, 'RGBA'), (i * CELL + ox, r * CELL + oy))
h = [np.where(np.asarray(out)[r * CELL:(r + 1) * CELL, :, 3].any(1))[0] for r in range(len(layout))]
dst = ROOT / 'public' / 'enemies' / f"{cfg['name']}.png"; out.save(dst, optimize=True)
print(dst, out.size, 'row heights', [int(x.max() - x.min() + 1) for x in h], 'top', [int(x.min()) for x in h])
