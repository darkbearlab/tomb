# 聖徒 sprite 打包：把 AI 畫的大張動作圖（白底、一列多格）剪出人物 → 去顆粒 → 縮成像素 → 所有格子共用一組色票 → 1 px 外框
# → 排成一張圖（public/saints/<名字>.png，每格同大小、腳底對齊）＋ <名字>.json（格子大小、腳底位置、各動作是哪幾格）
#
# 用法：python tools/pack_saint.py <設定.json>
# 設定格式：{"name": "guard", "body": 36, "colors": 24,
#   "sheets": {"walk": ["<圖>", ["w0","w1","w2","w3"], "w0"], ...}   # 每張圖：路徑、從左到右各格的名字、量身高用的格子（量腳底到頭髮頂）
#   "anims": {"walk": ["w0","w1","w2","w3"], "fore": [...], ...},    # 每個動作依序用哪幾格
#   "hit": {"fore": "O10", ...},
#   "anchor": {"fore": "rear"}, "measure": "full",                   # measure 也可以 "band:0.4:0.6"（只看寬度 40%～60% 那條找頭頂），"measures": {圖名: ...} 各圖分開設
#   "thin": true}                                                    # 保留細線（鞭尾）：pixkit.shrink                  # 支點（預設腳底中心）；measure=full 用整格高量身高（戴頭盔）                                     # 攻擊動作的命中格（關鍵格：打出去、停頓製造打擊感的那格），其他是補間
# 需要 numpy、opencv-python、Pillow
import sys, json, pathlib
from collections import deque
import numpy as np, cv2
from PIL import Image, ImageFilter
sys.path.insert(0, str(pathlib.Path(__file__).parent)); from pixkit import shrink

cfg = json.load(open(sys.argv[1], encoding='utf8'))
ROOT = pathlib.Path(__file__).parent.parent

def figures(path, sc=4):
    """白底圖裡一個一個的人（8 連通），由左到右；太近黏在一起的從中間最細處切開由呼叫端處理"""
    im = Image.open(path).convert('RGB'); w, h = im.size
    m = np.asarray(im.convert('L').resize((w // sc, h // sc))) < 240; H, W = m.shape
    lab = -np.ones((H, W), int); sizes = []
    for y in range(H):
        for x in range(W):
            if m[y, x] and lab[y, x] < 0:
                i = len(sizes); q = deque([(x, y)]); lab[y, x] = i; n = 0
                while q:
                    a, b = q.popleft(); n += 1
                    for da in (-1, 0, 1):
                        for db in (-1, 0, 1):
                            na, nb = a + da, b + db
                            if 0 <= na < W and 0 <= nb < H and m[nb, na] and lab[nb, na] < 0: lab[nb, na] = i; q.append((na, nb))
                sizes.append(n)
    big = sorted([i for i, n in enumerate(sizes) if n > 30], key=lambda i: np.mean(np.where(lab == i)[1]))
    g = np.asarray(im.convert('L')); out = []
    for i in big:
        mk = np.asarray(Image.fromarray(((lab == i) * 255).astype(np.uint8)).resize((w, h), Image.NEAREST).filter(ImageFilter.MaxFilter(9))).copy()
        mk[g >= 240] = 0
        rgba = Image.fromarray(np.dstack([np.asarray(im), mk]), 'RGBA'); out.append(rgba.crop(rgba.getbbox()))
    return out

def degrain(img):
    a = np.asarray(img); bgr = cv2.cvtColor(a[:, :, :3], cv2.COLOR_RGB2BGR)
    for _ in range(2): bgr = cv2.pyrMeanShiftFiltering(bgr, 4, 10)
    return Image.fromarray(np.dstack([cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), a[:, :, 3]]), 'RGBA')

def hair_top(img):
    """頭頂：最上面一列有金黃色（頭髮）的像素；量身高時不算舉高的劍"""
    a = np.asarray(img).astype(int); r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    cnt = ((al > 128) & (r > 170) & (g > 120) & (r - b > 70)).sum(1)
    ys = np.where(cnt >= max(6, a.shape[1] * 0.12))[0]  # 劍柄也是金色，要夠寬的一列才算頭髮
    return ys.min() if len(ys) else 0

frames = {}
for key, (path, names, ref) in cfg['sheets'].items():
    figs = figures(path)
    while len(figs) < len(names):  # 兩格黏在一起：從最寬那格中間最細處切開
        j = max(range(len(figs)), key=lambda i: figs[i].width); c = figs[j]; col = (np.asarray(c)[:, :, 3] > 0).sum(0)
        lo, hi = int(c.width * 0.3), int(c.width * 0.7); x = lo + int(np.argmin(col[lo:hi]))
        L, R = c.crop((0, 0, x, c.height)), c.crop((x, 0, c.width, c.height)); figs[j:j + 1] = [L.crop(L.getbbox()), R.crop(R.getbbox())]
    figs = dict(zip(names, figs))
    r = figs[ref]; meas = cfg.get('measures', {}).get(key, cfg.get('measure'))
    if meas == 'full': top = 0  # 戴頭盔量不到頭髮，用整格高
    elif isinstance(meas, str) and meas.startswith('band:'):  # 頭頂上方有東西（舉起的武器）：只在 x 介於寬度 a～b 的那條帶子裡找最上面的像素
        fa, fb = map(float, meas.split(':')[1:]); col = np.asarray(r)[:, int(r.width * fa):int(r.width * fb), 3] > 0; top = int(np.where(col.any(1))[0].min())
    else: top = hair_top(r)
    s = cfg['body'] / (r.height - top)  # 同一張圖的格子用同一個比例
    for n, c in figs.items():
        c = degrain(c)
        if cfg.get('thin'): a = shrink(c, s)  # 保留細線（鞭尾）
        else:
            sm = c.resize((max(1, round(c.width * s)), max(1, round(c.height * s))), Image.LANCZOS)
            a = np.asarray(sm).copy(); a[:, :, 3] = np.where(a[:, :, 3] >= 64, 255, 0)
        hsv = np.asarray(Image.fromarray(a[:, :, :3]).convert('HSV')).astype(float); hsv[:, :, 1] = np.clip(hsv[:, :, 1] * 1.3, 0, 255)
        rgb = np.asarray(Image.fromarray(hsv.astype(np.uint8), 'HSV').convert('RGB')).astype(float)
        a[:, :, :3] = np.clip((rgb - 128) * 1.15 + 128, 0, 255).astype(np.uint8); frames[n] = a
    print(key, {n: frames[n].shape[:2] for n in names}, 'scale', round(s, 4))

# ── 共用色票：OKLab，先依色相分群再各自 k-means，像素只對應自己群裡的顏色 ──
def lin(c): c = c / 255; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def unlin(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055) * 255
M1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]])
M2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]])
toLab = lambda rgb: np.cbrt(lin(rgb) @ M1.T) @ M2.T
toRgb = lambda lab: unlin(((lab @ np.linalg.inv(M2).T) ** 3) @ np.linalg.inv(M1).T)
def group(lab):
    C = np.hypot(lab[:, 1], lab[:, 2]); h = (np.degrees(np.arctan2(lab[:, 2], lab[:, 1])) + 360) % 360
    return np.where(C < 0.03, -1, (h // 30).astype(int))
px = np.concatenate([a[a[:, :, 3] > 0][:, :3] for a in frames.values()]).astype(float)
lab = toLab(px); grp = group(lab); NC = cfg.get('colors', 24)
groups = {g: np.where(grp == g)[0] for g in np.unique(grp)}
alloc = {g: (2 if len(ix) > 150 else 1) for g, ix in groups.items()}
wts = {g: np.sqrt(len(ix)) for g, ix in groups.items()}; left = NC - sum(alloc.values())
for g in sorted(wts, key=lambda g: -wts[g]):
    add = min(max(left, 0), round(max(left, 0) * wts[g] / sum(wts.values()))); alloc[g] += add
while sum(alloc.values()) < NC: alloc[max(wts, key=wts.get)] += 1
def kmeans(X, k):
    k = max(1, min(k, len(np.unique(X.round(3), axis=0)))); o = np.argsort(X[:, 0])
    cen = np.array([X[o[int((i + 0.5) * len(X) / k)]] for i in range(k)])
    for _ in range(30):
        a = ((X[:, None] - cen[None]) ** 2).sum(-1).argmin(1)
        cen = np.array([X[a == j].mean(0) if (a == j).any() else cen[j] for j in range(k)])
    return cen
pal = {g: kmeans(lab[ix], alloc[g]) for g, ix in groups.items()}
allc = np.concatenate(list(pal.values()))
OUT = np.array([26, 20, 24, 255], np.uint8)
done = {}
for n, a in frames.items():
    a = a.copy(); m = a[:, :, 3] > 0; L = toLab(a[m][:, :3].astype(float)); gg = group(L); res = np.zeros((len(L), 3))
    for g in np.unique(gg):
        sel = gg == g; cen = pal.get(g, allc); res[sel] = toRgb(cen[((L[sel][:, None] - cen[None]) ** 2).sum(-1).argmin(1)])
    a[m, :3] = res.round().astype(np.uint8)
    big = np.pad(m, 1); ring = np.zeros_like(big)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)): ring |= np.roll(np.roll(big, dy, 0), dx, 1)
    ring &= ~big; b = np.zeros((a.shape[0] + 2, a.shape[1] + 2, 4), np.uint8); b[1:-1, 1:-1] = a; b[ring] = OUT
    done[n] = b

# ── 排版：每格同大小，腳底（最低那幾列的平均 x）放在同一點 ──
def feet(a):
    al = a[:, :, 3] > 0; ys, xs = np.where(al); fy = ys.max(); return xs[ys >= fy - 2].mean(), fy
def rear(a):
    """後腳：腳底那幾列最左邊（朝右）那一團的中心"""
    al = a[:, :, 3] > 0; ys, xs = np.where(al); fy = ys.max(); cols = np.where(al[fy - 2:fy + 1].any(0))[0]
    g = np.split(cols, np.where(np.diff(cols) > 1)[0] + 1)[0]; return (g.min() + g.max()) / 2
def head(a):
    """頭：最上面 7 列左右邊界的中點（武器舉過頭的格子不能用）"""
    xs = np.where(a[:, :, 3][np.where((a[:, :, 3] > 0).any(1))[0][0]:][1:8] > 0)[1]; return (xs.min() + xs.max()) / 2
# 每格的支點 x：預設腳底中心；"anchor": {"動作": "head"} 以頭為支點（走路時頭不左右飄）；"anchor": {"動作": "rear"} 的動作改以後腳為支點（整段後腳不動），
# 並平移到讓那個動作第一格的腳底中心和其他格對齊，從走路切過來不會跳
ax = {n: feet(a)[0] for n, a in done.items()}
for an, kind in cfg.get('anchor', {}).items():
    if kind not in ('rear', 'head'): continue
    piv = rear if kind == 'rear' else head
    seq = cfg['anims'][an]; off = feet(done[seq[0]])[0] - piv(done[seq[0]])
    for n in seq: ax[n] = piv(done[n]) + off
lx = rx = up = 0
for n, a in done.items():
    fy = feet(a)[1]; lx = max(lx, ax[n]); rx = max(rx, a.shape[1] - ax[n]); up = max(up, fy)
FX, FY = int(np.ceil(lx)) + 1, int(up) + 1
CW, CH = FX + int(np.ceil(rx)) + 1, FY + 2
names = list(done)
sheet = Image.new('RGBA', (CW * len(names), CH))
for i, n in enumerate(names):
    a = done[n]; fy = feet(a)[1]
    sheet.alpha_composite(Image.fromarray(a, 'RGBA'), (i * CW + int(round(FX - ax[n])), FY - int(fy)))
dst = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'public' / 'saints'; dst.mkdir(parents=True, exist_ok=True)  # 第二個參數：輸出到別的資料夾（預覽用）
sheet.save(dst / f"{cfg['name']}.png", optimize=True)
meta = {'w': CW, 'h': CH, 'fx': FX, 'fy': FY, 'anims': {k: [names.index(n) for n in v] for k, v in cfg['anims'].items()},
        'hit': {k: cfg['anims'][k].index(n) for k, n in cfg.get('hit', {}).items()}}  # 命中格在該動作裡的第幾格
(dst / f"{cfg['name']}.json").write_text(json.dumps(meta), encoding='utf8')
print(dst / f"{cfg['name']}.png", sheet.size, meta)
