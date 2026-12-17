// 特效試作頁（fxlab.html）：sprite 變形投影、四種死亡效果。和遊戲本體無關，只拿雜兵的 sprite 來試
export {}; // 當成模組，避免和全域的 frames、top 撞名
const W = 168, H = 112;
let CELL = 48, FOOT = 46; // 雜兵的格子（2026-12-17 改大），載入後依圖的高度（兩列）算
const cv = document.getElementById('c') as HTMLCanvasElement;
cv.width = W; cv.height = H;
const c = cv.getContext('2d')!;
c.imageSmoothingEnabled = false;

// ───── 素材：每一格的像素、黑色剪影、白色剪影 ─────
interface Px { x: number; y: number; r: number; g: number; b: number }
interface Frame { px: Px[]; black: HTMLCanvasElement; white: HTMLCanvasElement; img: HTMLCanvasElement; top: number; taper: HTMLCanvasElement }
const frames: Frame[][] = []; // [row][frame]
const sheet = new Image();
let ready = false;
sheet.onload = () => {
  CELL = sheet.height / 2; FOOT = CELL - 2;
  for (let r = 0; r < sheet.height / CELL; r++) {
    frames.push([]);
    for (let f = 0; f < sheet.width / CELL; f++) {
      const mk = () => { const k = document.createElement('canvas'); k.width = k.height = CELL; return k; };
      const img = mk(), x = img.getContext('2d')!;
      x.drawImage(sheet, f * CELL, r * CELL, CELL, CELL, 0, 0, CELL, CELL);
      const d = x.getImageData(0, 0, CELL, CELL).data, px: Px[] = [];
      let top = CELL;
      for (let i = 0; i < CELL * CELL; i++) if (d[i * 4 + 3] > 128) {
        const py = Math.floor(i / CELL); top = Math.min(top, py);
        px.push({ x: i % CELL - CELL / 2, y: py - FOOT, r: d[i * 4], g: d[i * 4 + 1], b: d[i * 4 + 2] });
      }
      const tint = (col: string) => { const k = mk(), y = k.getContext('2d')!; y.drawImage(img, 0, 0); y.globalCompositeOperation = 'source-in'; y.fillStyle = col; y.fillRect(0, 0, CELL, CELL); return k; };
      // 影子用：腳邊細、往上漸漸恢復原寬（離腳 12 px 以上就是原寬）
      const black = tint('#000'), taper = mk(), tx = taper.getContext('2d')!;
      for (let y = 0; y < CELL; y++) { const w = 0.5 + 0.5 * Math.min(1, Math.max(0, FOOT - y) / 12); tx.drawImage(black, 0, y, CELL, 1, CELL / 2 * (1 - w), y, CELL * w, 1); }
      frames[r].push({ px, img, black, white: tint('#fff'), top: top - FOOT, taper });
    }
  }
  ready = true;
};
sheet.src = 'enemies/grunt.png';

// ───── 地板（固定，畫一次） ─────
const floor = document.createElement('canvas'); floor.width = W; floor.height = H;
{
  const f = floor.getContext('2d')!;
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) {
    const v = 44 + Math.floor(rnd() * 10);
    f.fillStyle = `rgb(${v},${v - 3},${v + 4})`; f.fillRect(x, y, 16, 16);
    f.fillStyle = 'rgba(0,0,0,0.35)'; f.fillRect(x, y + 15, 16, 1); f.fillRect(x + 15, y, 1, 16);
    f.fillStyle = 'rgba(255,255,255,0.05)'; f.fillRect(x, y, 15, 1);
    for (let i = 0; i < 4; i++) { f.fillStyle = 'rgba(0,0,0,0.18)'; f.fillRect(x + Math.floor(rnd() * 15), y + Math.floor(rnd() * 15), 1, 1); }
  }
}

// ───── 狀態 ─────
type Death = 'fade' | 'burst' | 'sink' | 'ash' | 'gore' | 'slump';
const DEATHS: [Death, string][] = [['fade', '消散（往上飄散）'], ['burst', '噴濺（碎成像素灑一地）'], ['sink', '震動下沉（沉進地板）'], ['ash', '化灰（變黑崩落，被風吹走）'], ['gore', '腰斬（上半身平飛、兩截壓扁、肉塊拖著血）'], ['slump', '垮掉（含蓄：一排排塌成一堆、身下滲出一灘血）']];
interface P { x: number; y: number; vx: number; vy: number; r: number; g: number; b: number; a: number; t0: number; gy: number; land?: boolean; ember?: boolean; ry: number; s?: number; tr?: number; tx?: number; ty?: number; x0?: number; y0?: number }
interface Enemy { x: number; y: number; right: boolean; ph: number; dead: null | { k: Death; t: number; f: Frame; parts: P[]; bl: P[]; gore?: Gore } }
/** 腰斬用：斷開的兩截（像素相對於轉軸）、飛出去的肉塊 */
interface Bit { x: number; y: number; r: number; g: number; b: number; t0: number; off?: boolean }
interface Piece { bits: Bit[]; x: number; y: number; vx: number; vy: number; ang: number; va: number; gy: number; land: boolean; fly: boolean; trail: number; sq?: number; lt?: number }
interface Gore { half: Piece[]; chunks: Piece[]; dir: number }
const homes: [number, number, boolean][] = [[36, 50, true], [130, 46, false], [58, 96, true], [114, 98, false], [26, 84, true]];
const enemies: Enemy[] = homes.map(([x, y, r], i) => ({ x, y, right: r, ph: i * 0.37, dead: null }));
const light = { x: 84, y: 66 };
let shadowMode: 'sprite' | 'old' | 'none' = 'sprite', death: Death = 'fade', slow = false, last = performance.now(), T = 0;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
// 敵人資料：接進遊戲時放進 EDEF（例如 grunt: { ..., blood: '#8c1218' }），每種敵人可以有自己的血色
const DEF: Record<string, { blood: string; tissue: string }> = { grunt: { blood: '#8c1218', tissue: '#c49a52' } }; // tissue：混在血裡、偏黃的組織碎屑
const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function kill(e: Enemy, k: Death) {
  if (e.dead) return;
  const fi = Math.floor((T + e.ph) / 0.15) % 4, f = frames[0][fi];
  const fromLeft = light.x < e.x ? 1 : -1; // 假裝攻擊從光源那一側打過來
  const top = f.top, h = -top;
  let src = f.px;
  if (k === 'burst') { // 噴濺：2×2 一塊，碎片大一點才濺得起來
    const m = new Map<string, Px>();
    for (const p of f.px) { const key = `${Math.floor(p.x / 2)},${Math.floor(p.y / 2)}`; if (!m.has(key)) m.set(key, { ...p, x: Math.floor(p.x / 2) * 2, y: Math.floor(p.y / 2) * 2 }); }
    src = [...m.values()];
  }
  const parts: P[] = src.map(p => {
    const q: P = { x: e.x + p.x, y: e.y + p.y, vx: 0, vy: 0, r: p.r, g: p.g, b: p.b, a: 1, t0: 0, gy: e.y + rand(-3, 4), ry: (p.y - top) / h };
    if (k === 'fade') q.t0 = 0.12 + q.ry * 0.55 + rand(0, 0.12);
    if (k === 'burst') { const a = Math.atan2(p.y + h / 2, p.x) ; const sp = rand(15, 50); q.vx = Math.cos(a) * sp * 0.6 + fromLeft * rand(35, 95); q.vy = Math.sin(a) * sp * 0.4 - rand(20, 60); /* 主要往受擊的反方向飛 */ q.t0 = 0.07; q.s = 2; q.gy = e.y + rand(-9, 10); /* 落點散開成一片，不要擠成一條線 */ q.tr = Math.random() < 0.35 ? 0 : -1; }
    if (k === 'ash') { q.t0 = 0.45 + (1 - q.ry) * 0.25 + rand(0, 0.35); q.gy = e.y + rand(-1, 2); q.ember = Math.random() < 0.06; }
    return q;
  });
  e.dead = { k, t: 0, f, parts, bl: [] };
  if (k === 'gore') e.dead.gore = mkGore(e, f, fromLeft), e.dead.parts = [];
}

// ───── 繪圖 ─────
const sway = () => Math.sin(T * Math.PI * 54 / 60) * 0.42;
function shadow(e: Enemy, f: Frame, alpha = 1, sinkOff = 0) {
  if (shadowMode === 'none') return;
  const dx = e.x - light.x, dy = e.y - light.y, d = Math.hypot(dx, dy);
  if (d < 4) return;
  const a = Math.atan2(dy, dx) + sway(), ux = Math.cos(a), uy = Math.sin(a);
  c.save(); c.globalAlpha = 0.38 * alpha;
  if (shadowMode === 'old') {
    const w = 10, L = 11 * (0.9 + 0.25 * Math.sin(T * Math.PI * 54 / 60 * 2)), wx = -uy * w / 2, wy = ux * w / 2;
    c.fillStyle = '#000'; c.beginPath(); c.moveTo(e.x + wx, e.y + wy); c.lineTo(e.x - wx, e.y - wy);
    c.lineTo(e.x + ux * L - wx * 1.35, e.y + uy * L - wy * 1.35); c.lineTo(e.x + ux * L + wx * 1.35, e.y + uy * L + wy * 1.35); c.fill();
  } else {
    // 把 sprite 的「高度」方向轉到遠離光源的方向，壓扁後當影子；離光越遠影子越長
    const k = Math.min(1.25, 0.35 + d / 70) * (1 + 0.12 * Math.sin(T * Math.PI * 54 / 60 * 2));
    const px = -uy, py = ux; // 寬度方向：垂直於投影方向
    const sx = e.right ? 1 : -1;
    c.setTransform(px * sx, py * sx, -ux * k, -uy * k, e.x, e.y);
    c.drawImage(f.taper, -CELL / 2, -FOOT + sinkOff, CELL, CELL);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000'; c.globalAlpha = 0.25 * alpha; c.beginPath(); c.ellipse(e.x, e.y, 5, 1.6, 0, 0, Math.PI * 2); c.fill(); // 腳下接地的一小團
  }
  c.restore();
}
function sprite(f: HTMLCanvasElement, x: number, y: number, right: boolean, clipY?: number, off = 0) {
  c.save();
  if (clipY !== undefined) { c.beginPath(); c.rect(0, 0, W, clipY); c.clip(); }
  c.translate(Math.round(x), Math.round(y) - FOOT + off); if (!right) c.scale(-1, 1);
  c.drawImage(f, -CELL / 2, 0); c.restore();
}
const px1 = (x: number, y: number, r: number, g: number, b: number, a: number, w = 1, h = w) => { c.globalAlpha = a; c.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; c.fillRect(Math.round(x), Math.round(y), w, h); };

function drawDead(e: Enemy, dt: number) {
  const D = e.dead!; D.t += dt; const t = D.t, f = D.f;
  if (D.k === 'fade') {
    if (t < 0.12) { shadow(e, f); sprite(f.white, e.x, e.y, e.right); return; }
    shadow(e, f, Math.max(0, 1 - t / 0.9));
    for (const p of D.parts) {
      if (t < p.t0) { px1(p.x, p.y, p.r * 0.8 + 50, p.g * 0.6, p.b * 0.7 + 20, 1); continue; } // 還沒散的部分泛紅
      const u = t - p.t0; if (u > 0.7) continue;
      p.vy -= 30 * dt; p.y += p.vy * dt; p.x += Math.sin((p.y + p.ry * 40) * 0.5) * 6 * dt;
      const k = u / 0.7; px1(p.x, p.y, 255 - 60 * k, 200 - 120 * k, 210 - 90 * k, 1 - k);
    }
  } else if (D.k === 'burst') {
    if (t < 0.07) { shadow(e, f); sprite(f.white, e.x, e.y, e.right); return; }
    if (t - dt < 0.07) { const dir = light.x < e.x ? 1 : -1; for (let i = 0; i < 45; i++) { const a = -Math.PI / 2 + dir * rand(0.7, 1.5) + rand(-0.25, 0.25), sp = rand(30, 100); blood(D, e.x, e.y + f.top / 2, Math.cos(a) * sp, Math.sin(a) * sp, e.y + rand(-9, 11), Math.random() < 0.3 ? 2 : 1); } }
    drawBlood(D, t, dt, 1.6);
    for (const p of D.parts) {
      if (!p.land && p.tr !== undefined && p.tr >= 0) { p.tr -= dt; if (p.tr < 0) { p.tr = 0.03; blood(D, p.x, p.y, p.vx * 0.1, 0, p.gy + rand(-1, 1)); } } // 部分碎片拖著血
      if (!p.land) { p.vy += 240 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y >= p.gy && p.vy > 0) { p.y = p.gy; if (Math.abs(p.vy) > 60 && Math.random() < 0.5) { p.vy *= -0.3; p.vx *= 0.5; } else { p.land = true; } } }
      const dk = Math.min(1, t / 1.2), a = t < 1.3 ? 1 : Math.max(0, 1 - (t - 1.3) / 1.0);
      px1(p.x, p.y, p.r * (1 - 0.45 * dk), p.g * (1 - 0.55 * dk), p.b * (1 - 0.5 * dk), a, p.s ?? 1);
    }
  } else if (D.k === 'sink') {
    const shake = t < 1.25 ? (Math.floor(t * 40) % 2 ? 1 : -1) * (t < 0.3 ? 1 : 0.7) : 0;
    const sink = t < 0.3 ? 0 : Math.min(1, (t - 0.3) / 0.95), off = Math.round(sink * sink * (FOOT + 2));
    shadow(e, f, 1 - sink);
    c.globalAlpha = 1;
    if (t < 0.08) sprite(f.white, e.x + shake, e.y, e.right);
    else if (sink < 1) {
      sprite(f.img, e.x + shake, e.y, e.right, e.y + 1, off);
      c.save(); c.globalAlpha = 0.45 * sink; sprite(f.black, e.x + shake, e.y, e.right, e.y + 1, off); c.restore(); // 越沉越暗
    }
    // 地面揚起的塵：下沉時從腳下兩側冒出
    if (t > 0.3 && t < 1.25 && Math.random() < 0.9) for (let i = 0; i < 2; i++) D.parts.push({ x: e.x + rand(-7, 7), y: e.y + rand(-1, 1), vx: rand(-14, 14), vy: rand(-10, -2), r: 120, g: 112, b: 104, a: 1, t0: t, gy: 0, ry: 0, land: true });
    for (const p of D.parts) if (p.land) { const u = t - p.t0; if (u > 0.6) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 12 * dt; px1(p.x, p.y, p.r, p.g, p.b, 0.7 * (1 - u / 0.6)); }
  } else if (D.k === 'slump') {
    // 垮掉：輕輕一閃、抖一下，一排排往被打的反方向塌下去；身下滲出一灘血，血留著不消失
    const dir = light.x < e.x ? 1 : -1;
    if (t < 0.05) { shadow(e, f); sprite(f.white, e.x, e.y, e.right); return; }
    shadow(e, f, Math.max(0, 1 - t / 0.5));
    // 血：倒下後從身體底下滲開，往倒下的方向偏
    if (t > 0.5) {
      const k = Math.min(1, (t - 0.5) / 2.2), q = Math.sqrt(k), rx = 2 + 10 * q, ry = 1 + 3 * q, cx = e.x + dir * 7 * q, [r, g, b] = hex(DEF.grunt.blood);
      c.globalAlpha = 0.9; c.fillStyle = `rgb(${r * 0.75 | 0},${g * 0.75 | 0},${b * 0.75 | 0})`;
      for (let yy = -Math.floor(ry); yy <= Math.floor(ry); yy++) { const hw = rx * Math.sqrt(Math.max(0, 1 - (yy / (ry + 0.5)) ** 2)) * (1 + 0.15 * Math.sin(yy * 2.3 + e.x)); c.fillRect(Math.round(cx - hw), Math.round(e.y + yy), Math.round(hw * 2), 1); }
    }
    if (t > 0.55 && t - dt <= 0.55) for (let i = 0; i < 10; i++) blood(D, e.x + dir * rand(2, 14), e.y - rand(1, 5), dir * rand(0, 20), rand(-18, -4), e.y + rand(-2, 3));
    drawBlood(D, t, dt, 1e9);
    // 一排一排往下塌：同一高度的像素一起動（輪廓不會散），上面的排掉得比較遠、也往倒下的方向滑，最後疊成一小堆
    const shake = t < 0.16 ? (Math.floor(t * 50) % 2 ? 1 : 0) : 0, dk = 1 - 0.3 * Math.min(1, t / 1.5);
    const top = FOOT + f.top, hgt = FOOT - top;
    c.save(); c.globalAlpha = 1;
    for (let row = top; row <= FOOT; row++) {
      const hy = FOOT - row, ry = hy / hgt; // 離腳底的高度（0＝腳底、1＝頭頂）
      const jit = Math.sin(row * 12.9898 + e.x) * 0.5 + 0.5;
      const u = Math.min(1, Math.max(0, (t - 0.16 - jit * 0.03) / (0.3 + ry * 0.18)));
      const fy = hy - hy * 0.3, fx = dir * Math.pow(ry, 1.3) * 11; // 最後的位置：高度壓到三成，越高的排往外滑越多
      const off = (Math.sin(Math.floor(row / 2) * 78.233 + e.y) * 0.5) * 3.2 * u; // 每兩排一組，各自稍微左右錯開
      const y = Math.round(e.y - hy + fy * u * u), x = Math.round(e.x + shake + fx * (1 - (1 - u) * (1 - u)) + off);
      const w = 1 + 0.25 * (1 - ry) * u; // 底下的排被壓得稍微攤開
      c.save(); c.translate(x, y); c.scale((e.right ? 1 : -1) * w, 1);
      c.drawImage(f.img, 0, row, CELL, 1, -CELL / 2, 0, CELL, 1);
      if (dk < 1) { c.globalAlpha = 1 - dk; c.drawImage(f.black, 0, row, CELL, 1, -CELL / 2, 0, CELL, 1); c.globalAlpha = 1; }
      c.restore();
    }
    c.restore();
  } else {
    // 化灰：閃白 → 慢慢變成黑色剪影 → 從上面開始崩落成一堆 → 被風吹走
    const blk = Math.min(1, Math.max(0, (t - 0.1) / 0.35));
    if (t < 0.1) { shadow(e, f); sprite(f.white, e.x, e.y, e.right); return; }
    shadow(e, f, Math.max(0, 1 - t / 1.0));
    const wind = Math.max(0, t - 1.5);
    for (const p of D.parts) {
      const gr = (p.r + p.g + p.b) / 3, ar = p.r + (40 + gr * 0.2 - p.r) * blk, ag = p.g + (34 + gr * 0.15 - p.g) * blk, ab = p.b + (36 + gr * 0.15 - p.b) * blk;
      if (t < p.t0) { px1(p.x, p.y, ar, ag, ab, 1); continue; }
      if (!p.land) { p.vy += 160 * dt; p.y += p.vy * dt; p.x += rand(-4, 4) * dt; if (p.y >= p.gy) { p.y = p.gy; p.land = true; } }
      if (wind > 0) { p.vx += rand(10, 30) * dt * (light.x < e.x ? 1 : -1); p.vy -= rand(0, 8) * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      const a = wind > 0 ? Math.max(0, 1 - wind / (0.8 + p.ry)) : 1;
      if (p.ember) px1(p.x, p.y, 255, 140 + 60 * Math.sin(t * 20 + p.x), 60, a);
      else px1(p.x, p.y, ar, ag, ab, a);
    }
  }
  c.globalAlpha = 1;
}


const BLOOD = () => {
  const v = rand(0.6, 1.1), [r, g, b] = hex(DEF.grunt.blood);
  if (Math.random() < 0.18) { const [tr, tg, tb] = hex(DEF.grunt.tissue), m = rand(0.4, 0.8); return [r + (tr - r) * m, g + (tg - g) * m, b + (tb - b) * m].map(x => x * rand(0.8, 1.05)); }
  return [Math.min(255, r * v), g * v, b * v];
};
function blood(D: { bl: P[] }, x: number, y: number, vx: number, vy: number, gy: number, s = 1) {
  const [r, g, b] = BLOOD(); D.bl.push({ x, y, vx, vy, r, g, b, a: 1, t0: 0, gy, ry: 0, s });
}
function mkGore(e: Enemy, f: Frame, dir: number): Gore {
  // 斷口的高度（身高的 38～62%）和角度（±20°）每次都不一樣
  const h = -f.top, cut = Math.round(f.top + h * rand(0.38, 0.62)), tn = Math.tan(rand(-0.35, 0.35));
  const sx = e.right ? 1 : -1;
  const up: Bit[] = [], lo: Bit[] = [];
  for (const p of f.px) {
    const bx = p.x * sx, side = p.y - cut - tn * bx, d = Math.abs(side) / Math.hypot(1, tn) / h; // 離斷口越近越早瓦解
    const b: Bit = { x: bx, y: p.y - cut, r: p.r, g: p.g, b: p.b, t0: 0.12 + d * 2.2 + rand(0, 0.25) };
    (side < 0 ? up : lo).push(b);
  }
  const half: Piece[] = [
    { bits: up, x: e.x, y: e.y + cut, vx: dir * rand(45, 60), vy: -rand(18, 26), ang: 0, va: 0, gy: e.y + rand(-2, 3), land: false, fly: true, trail: 0 },
    { bits: lo.map(b => ({ ...b, y: b.y + cut })), x: e.x, y: e.y, vx: 0, vy: 0, ang: 0, va: 0, gy: e.y, land: true, fly: false, trail: 0 }, // 下半身：轉軸在腳底
  ];
  // 飛出去的肉塊：從身上隨便抓幾個顏色排成一小條
  const chunks: Piece[] = [];
  for (let i = 0; i < 5; i++) {
    const len = 2 + Math.floor(rand(0, 4)), wid = Math.random() < 0.5 ? 1 : 2, bits: Bit[] = [];
    for (let a = 0; a < len; a++) for (let w = 0; w < wid; w++) { const s = f.px[Math.floor(rand(0, f.px.length))]; bits.push({ x: a - len / 2, y: w, r: s.r, g: s.g, b: s.b, t0: 99 }); }
    const ang = -Math.PI / 2 + dir * rand(0.2, 1.3) + rand(-0.5, 0.5), sp = rand(40, 85);
    chunks.push({ bits, x: e.x, y: e.y + cut, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, ang: rand(0, 6), va: rand(-18, 18), gy: e.y + rand(-6, 10), land: false, fly: true, trail: 0 });
  }
  return { half, chunks, dir };
}
function drawPiece(p: Piece, t: number, D: { bl: P[] }, dissolve: boolean, dt: number) {
  const ca = Math.cos(p.ang), sa = Math.sin(p.ang), sq = p.sq ?? 0, kx = 1 + 0.5 * sq, ky = 1 - 0.7 * sq; // sq：壓扁的程度（0～1）
  for (const b of p.bits) {
    if (b.off) continue;
    const bx = b.x * kx, by = b.y * ky, wx = p.x + ca * bx - sa * by, wy = p.y + sa * bx + ca * by;
    if (dissolve && t > b.t0) { // 瓦解：這一顆變成血滴掉下去
      b.off = true;
      if (Math.random() < 0.6) blood(D, wx, wy, rand(-15, 15) + p.vx * 0.3, rand(-25, 5), p.gy + rand(-2, 3));
      continue;
    }
    px1(wx, wy, b.r, b.g, b.b, 1);
  }
  if (p.fly && !p.land) {
    p.vy += 260 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.ang += p.va * dt;
    p.trail -= dt; if (p.trail <= 0) { p.trail = 0.015; blood(D, p.x, p.y, p.vx * 0.1, p.vy * 0.1, p.gy + rand(-1, 2)); } // 拖著血
    if (p.y >= p.gy && p.vy > 0) { if (p.vy > 70 && p.va !== 0) { p.vy *= -0.25; p.vx *= 0.5; p.va *= 0.4; } else { p.land = true; p.y = p.gy; p.lt = 0; } }
  } else if (p.fly) { p.vx *= Math.pow(0.02, dt); p.x += p.vx * dt; if (p.lt !== undefined && p.va === 0) { p.lt += dt; p.sq = Math.min(1, p.lt / 0.12); } } // 落地後滑一小段；斷成的兩截落地就壓扁
}
/** 血滴：飛、落地變成血跡、慢慢變暗，3 秒後淡掉 */
function drawBlood(D: { bl: P[] }, t: number, dt: number, fade = 3) {
  for (const p of D.bl) {
    if (!p.land) { p.vy += 240 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y >= p.gy && p.vy > 0) { p.y = p.gy; p.land = true; p.t0 = t; } }
    const age = p.land ? t - p.t0 : 0, a = t < fade ? 1 : Math.max(0, 1 - (t - fade) / 1.5);
    const dk = Math.min(1, age / 1.5) * 0.45, s = p.s ?? 1;
    px1(p.x, p.y, p.r * (1 - dk), p.g, p.b, a, p.land ? s + 1 : s, p.land ? 1 : s); // 落地攤開成一小條
  }
  c.globalAlpha = 1;
}
function drawGore(e: Enemy, dt: number) {
  const D = e.dead!, G = D.gore!, t = D.t, f = D.f;
  if (t < 0.06) { sprite(f.white, e.x, e.y, e.right); return; }
  if (t - dt < 0.06) { // 斷開的瞬間：從腰噴一大把血
    const cy = G.half[0].y;
    for (let i = 0; i < 70; i++) { const a = -Math.PI / 2 + G.dir * rand(0.3, 1.5) + rand(-0.5, 0.5), sp = rand(15, 75); blood(D, e.x, cy, Math.cos(a) * sp, Math.sin(a) * sp, e.y + rand(-5, 9)); }
  }
  // 血滴和地上的血跡（畫在最底下）
  drawBlood(D, t, dt);
  c.globalAlpha = 1;
  // 下半身：和「垮掉」一樣一排排塌下去，往上半身飛走的方向滑；同時從斷口瓦解成血
  const lo = G.half[1];
  let hl = 1; for (const b of lo.bits) hl = Math.max(hl, -b.y);
  for (const b of lo.bits) {
    if (b.off) continue;
    const hy = -b.y, ry = hy / hl, row = Math.round(b.y);
    const jit = Math.sin(row * 12.9898 + e.x) * 0.5 + 0.5;
    const u = Math.min(1, Math.max(0, (t - 0.08 - jit * 0.03) / (0.28 + ry * 0.15)));
    const off = Math.sin(Math.floor(row / 2) * 78.233 + e.y) * 0.5 * 3.2 * u;
    const x = lo.x + b.x * (1 + 0.25 * (1 - ry) * u) + G.dir * Math.pow(ry, 1.3) * 8 * (1 - (1 - u) * (1 - u)) + off;
    const y = lo.y + b.y + hy * 0.7 * u * u;
    if (t > b.t0) { b.off = true; if (Math.random() < 0.6) blood(D, x, y, rand(-15, 15), rand(-25, 5), lo.gy + rand(-2, 3)); continue; }
    px1(x, y, b.r, b.g, b.b, 1);
  }
  drawPiece(G.half[0], t, D, true, dt);
  for (const ch of G.chunks) drawPiece(ch, t, D, false, dt);
  c.globalAlpha = 1;
}

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000) * (slow ? 0.25 : 1); last = now;
  draw(dt); requestAnimationFrame(frame);
}
// 測試用：在主控台 __adv(秒) 可以不靠畫面更新直接推進時間
(window as any).__adv = (sec: number) => { for (let i = 0; i < sec * 60; i++) draw(1 / 60); };
function draw(dt: number) {
  T += dt;
  c.globalAlpha = 1; c.drawImage(floor, 0, 0);
  if (!ready) return;
  // 光源（假裝是聖棺的燭光）
  const g = c.createRadialGradient(light.x, light.y, 4, light.x, light.y, 90);
  g.addColorStop(0, 'rgba(255,200,120,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = '#6a5a44'; c.fillRect(light.x - 5, light.y - 9, 10, 16); c.fillStyle = '#8a7656'; c.fillRect(light.x - 4, light.y - 8, 8, 4);
  c.fillStyle = '#ffcf5a'; c.fillRect(light.x - 1, light.y - 13 + (Math.sin(T * 9) > 0 ? 0 : 1), 2, 3);
  // 由上往下畫，比較近的蓋住比較遠的
  for (const e of [...enemies].sort((a, b) => a.y - b.y)) {
    if (e.dead) { if (e.dead.k === 'gore') { e.dead.t += dt; shadow(e, e.dead.f, Math.max(0, 1 - e.dead.t / 0.3)); drawGore(e, dt); } else drawDead(e, dt); continue; }
    const fi = Math.floor((T + e.ph) / 0.15) % 4, f = frames[0][fi];
    shadow(e, f); c.globalAlpha = 1; sprite(f.img, e.x, e.y, e.right);
  }
}
requestAnimationFrame(frame);

// ───── 介面 ─────
function buttons(host: string, items: [string, string][], get: () => string, set: (v: string) => void) {
  const el = document.getElementById(host)!;
  const draw = () => { el.innerHTML = ''; for (const [v, label] of items) { const b = document.createElement('button'); b.textContent = label; if (get() === v) b.className = 'on'; b.onclick = () => { set(v); draw(); }; el.appendChild(b); } };
  draw();
}
buttons('shadow', [['sprite', 'sprite 變形投影（新）'], ['old', '梯形（遊戲現在的）'], ['none', '不畫']], () => shadowMode, v => shadowMode = v as typeof shadowMode);
buttons('death', DEATHS, () => death, v => { death = v as Death; const e = enemies.find(e => !e.dead); if (e) kill(e, death); });
document.getElementById('all')!.onclick = () => enemies.forEach(e => kill(e, death));
document.getElementById('revive')!.onclick = () => enemies.forEach(e => e.dead = null);
const bi = document.getElementById('blood') as HTMLInputElement;
bi.oninput = () => DEF.grunt.blood = bi.value; // 只是試色；正式的顏色寫在敵人資料裡
const sb = document.getElementById('slow')!;
sb.onclick = () => { slow = !slow; sb.className = slow ? 'on' : ''; };
const toGame = (ev: PointerEvent) => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * W, (ev.clientY - r.top) / r.height * H]; };
let drag = false;
cv.addEventListener('pointerdown', ev => {
  const [x, y] = toGame(ev);
  const hit = enemies.find(e => !e.dead && Math.abs(e.x - x) < 8 && y > e.y - 26 && y < e.y + 3);
  if (hit) kill(hit, death); else { drag = true; light.x = x; light.y = y; }
});
cv.addEventListener('pointermove', ev => { if (drag) { const [x, y] = toGame(ev); light.x = x; light.y = y; } });
addEventListener('pointerup', () => drag = false);
