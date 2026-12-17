# 像素化的共用工具（聖徒和敵人共用）：去顆粒、OKLab 分群減色、1 px 外框
import numpy as np, cv2
from PIL import Image

def degrain(img):
    a = np.asarray(img); bgr = cv2.cvtColor(a[:, :, :3], cv2.COLOR_RGB2BGR)
    for _ in range(2): bgr = cv2.pyrMeanShiftFiltering(bgr, 4, 10)
    return Image.fromarray(np.dstack([cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), a[:, :, 3]]), 'RGBA')

def tone(a, sat=1.3, con=1.15):
    """飽和度、對比拉高（縮小後顏色才不會灰掉）；a 是 RGBA 陣列，回傳新的"""
    a = a.copy(); hsv = np.asarray(Image.fromarray(a[:, :, :3]).convert('HSV')).astype(float); hsv[:, :, 1] = np.clip(hsv[:, :, 1] * sat, 0, 255)
    rgb = np.asarray(Image.fromarray(hsv.astype(np.uint8), 'HSV').convert('RGB')).astype(float)
    a[:, :, :3] = np.clip((rgb - 128) * con + 128, 0, 255).astype(np.uint8); return a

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
def kmeans(X, k):
    k = max(1, min(k, len(np.unique(X.round(3), axis=0)))); o = np.argsort(X[:, 0])
    cen = np.array([X[o[int((i + 0.5) * len(X) / k)]] for i in range(k)])
    for _ in range(30):
        a = ((X[:, None] - cen[None]) ** 2).sum(-1).argmin(1)
        cen = np.array([X[a == j].mean(0) if (a == j).any() else cen[j] for j in range(k)])
    return cen

OUT = np.array([26, 20, 24, 255], np.uint8)
def quantize(frames, NC):
    """frames：{名字: RGBA 陣列（alpha 只有 0／255）}。所有格子共用一組 NC 色的色票（面積小的群也分得到顏色），
    每格四邊各加 1 px、外圍一圈深色外框，回傳新的 {名字: 陣列}"""
    px = np.concatenate([a[a[:, :, 3] > 0][:, :3] for a in frames.values()]).astype(float)
    lab = toLab(px); grp = group(lab)
    groups = {g: np.where(grp == g)[0] for g in np.unique(grp)}
    alloc = {g: (2 if len(ix) > 150 else 1) for g, ix in groups.items()}
    wts = {g: np.sqrt(len(ix)) for g, ix in groups.items()}; left = NC - sum(alloc.values())
    for g in sorted(wts, key=lambda g: -wts[g]):
        add = min(max(left, 0), round(max(left, 0) * wts[g] / sum(wts.values()))); alloc[g] += add
    while sum(alloc.values()) < NC: alloc[max(wts, key=wts.get)] += 1
    pal = {g: kmeans(lab[ix], alloc[g]) for g, ix in groups.items()}
    allc = np.concatenate(list(pal.values()))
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
    return done

def shrink(img, s, body=0.25, thin=0.08):
    """把白底剪下來的 RGBA 縮到 s 倍：一般部位覆蓋率 ≥ body 才留；細線（鞭尾、繩子這種比縮小後一格還細的部分）
    只要經過那格的比例 ≥ thin 就留，才不會縮小時斷掉。顏色用預乘 alpha 縮，細線不會混到背景的白"""
    a = np.asarray(img); m = (a[:, :, 3] > 0).astype(np.uint8); W, H = max(1, round(img.width * s)), max(1, round(img.height * s))
    rgb = np.asarray(img.convert('RGBa').resize((W, H), Image.LANCZOS).convert('RGBA'))
    cov = cv2.resize(m.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA)
    ks = max(3, int(0.7 / s) | 1); op = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ks, ks)))
    tc = cv2.resize((m & (1 - op)).astype(np.float32), (W, H), interpolation=cv2.INTER_AREA)
    keep = (cov >= body) | (tc >= thin)
    # 細線那格的顏色：只用細線本身的像素平均（不混身體或背景）
    thinimg = a.copy(); thinimg[:, :, 3] = (m & (1 - op)) * 255
    trgb = np.asarray(Image.fromarray(thinimg, 'RGBA').convert('RGBa').resize((W, H), Image.BOX).convert('RGBA'))
    out = rgb.copy(); use = keep & (cov < body); out[use, :3] = trgb[use, :3]
    out[:, :, 3] = np.where(keep, 255, 0); return out
