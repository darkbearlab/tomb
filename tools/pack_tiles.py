"""把 Codex 的 2D 零件（64 px／格）縮成遊戲尺寸（16 px／格），打包成一張圖集。

用法：python tools/pack_tiles.py C:/codex_projects/SaintTomb/tiles2d
輸出：public/tiles/atlas.png（圖）和 src/tiles.json（每個零件在圖上的位置、錨點、遮罩）
"""
import json, sys
from pathlib import Path
from PIL import Image

src = Path(sys.argv[1] if len(sys.argv) > 1 else 'C:/codex_projects/SaintTomb/tiles2d')
root = Path(__file__).resolve().parent.parent
cat = json.loads((src / 'index.json').read_text(encoding='utf8'))
assert cat['rowPx'] == 64 and cat['projection'] == 'oblique', '只接受地板是正方形的版本'

items = []
for name, a in cat['sprites'].items():
    im = Image.open(src / a['file']).convert('RGBA')
    if a['layer'] == 'ground':
        im = im.crop(tuple(cat['groundRect'])).resize((16, 16), Image.Resampling.BOX)
        anchor = [8, 16]
    else:
        im = im.resize((im.width // 4, im.height // 4), Image.Resampling.LANCZOS)
        anchor = [a['pivot'][0] // 4, a['pivot'][1] // 4]
    # 切掉全透明的邊，圖集小一點；錨點跟著移
    bb = im.getbbox() or (0, 0, 1, 1)
    im = im.crop(bb)
    items.append((name, a, im, [anchor[0] - bb[0], anchor[1] - bb[1]]))

# 簡單的貨架排法：由高到矮一列一列排
W = 512
items.sort(key=lambda t: -t[2].height)
x = y = shelf = 0
pos = {}
for name, a, im, anc in items:
    if x + im.width > W: x, y, shelf = 0, y + shelf + 1, 0
    pos[name] = (x, y); x += im.width + 1; shelf = max(shelf, im.height)
atlas = Image.new('RGBA', (W, y + shelf), (0, 0, 0, 0))
out = {}
for name, a, im, anc in items:
    px, py = pos[name]; atlas.alpha_composite(im, (px, py))
    out[name] = {'r': [px, py, im.width, im.height], 'a': anc, 'f': a['footprint'], 'l': a['layer'],
                 't': a.get('tile'), 'm': a['mask']}
    if 'placement' in a: out[name]['p'] = a['placement']; out[name]['tier'] = a.get('tier', 'both')
(root / 'public/tiles').mkdir(parents=True, exist_ok=True)
atlas.save(root / 'public/tiles/atlas.png', optimize=True)
(root / 'src/tiles.json').write_text(json.dumps(out, separators=(',', ':')), encoding='utf8')
print(len(out), 'sprites, atlas', atlas.size)
