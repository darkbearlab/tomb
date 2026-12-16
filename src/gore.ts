// 敵人的死法（特效試作頁 fxlab 定案的三種）：噴濺、腰斬、垮掉。
// 物理在遊戲更新裡跑（跟著慢動作），停下來的血、碎塊、屍體蓋進每間房自己的「血跡層」，一直留著。
// 撞到牆會停住，落在坑上就掉下去不見；聖棺擋不住，直接穿過去
import { frameOf, Frame } from './sprites';
type Ctx = CanvasRenderingContext2D;

export type DeathKind = 'burst' | 'gore' | 'slump';
/** 地面查詢：0 地板、1 擋住（牆）、2 掉下去（坑、熔岩、虛空） */
export type World = (x: number, y: number) => number;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

interface P { x: number; y: number; gy: number; vx: number; vy: number; r: number; g: number; b: number; s: number; land?: boolean; tr?: number; gone?: boolean }
interface Bit { x: number; y: number; r: number; g: number; b: number; t0: number; off?: boolean }
interface Piece { bits: Bit[]; x: number; y: number; gy: number; vx: number; vy: number; ang: number; va: number; land: boolean; sq: number; lt: number; trail: number; gone?: boolean }
interface Corpse {
  k: DeathKind; t: number; f: Frame; x: number; y: number; right: boolean; dir: number; blood: number[]; tissue: number[];
  room: object; parts: P[]; bl: P[]; up?: Piece; lo?: Bit[]; loH: number; chunks: Piece[]; slide: number; done?: boolean;
}

// ───────── 每間房的血跡層 ─────────
const M = 40; // 血跡層四周多留一點，飛出房間邊緣的也畫得到
const decals = new WeakMap<object, HTMLCanvasElement>();
let lastDecal: HTMLCanvasElement | null = null; // 測試用
function decal(room: object, rw = 0, rh = 0) {
  let d = decals.get(room);
  if (!d && rw > 0) { d = document.createElement('canvas'); d.width = rw + M * 2; d.height = rh + M * 2; decals.set(room, d); lastDecal = d; }
  return d ? d.getContext('2d')! : null;
}
let corpses: Corpse[] = [];

/** 敵人死掉時呼叫。dir：被打飛的方向（+1 往右、-1 往左） */
export function spawnDeath(t: string, frame: [string, number], x: number, y: number, right: boolean, dir: number, k: DeathKind,
  blood: string, tissue: string, room: object, rw: number, rh: number, world: World) {
  const f = frameOf(t, frame[0], frame[1]); if (!f) return;
  decal(room, rw, rh);
  const C: Corpse = { k, t: 0, f, x, y, right, dir, blood: hex(blood), tissue: hex(tissue), room, parts: [], bl: [], loH: 1, chunks: [], slide: 0 };
  // 往倒下的方向最多能滑多遠（前面有牆就短一點）
  let s = 0; while (s < 12 && world(x + dir * (s + 1), y) === 0) s++;
  C.slide = s;
  const h = -f.top, sx = right ? 1 : -1;
  if (k === 'burst') { // 2×2 一塊，碎片大一點才濺得起來；主要往被打的方向飛
    const m = new Map<string, P>();
    for (const p of f.px) {
      const bx = Math.floor(p.x * sx / 2) * 2, by = Math.floor(p.y / 2) * 2, key = bx + ',' + by;
      if (m.has(key)) continue;
      const a = Math.atan2(by + h / 2, bx), sp = rand(15, 50);
      m.set(key, { x: x + bx, y: y + by, gy: y + rand(-9, 10), vx: Math.cos(a) * sp * 0.6 + dir * rand(35, 95), vy: Math.sin(a) * sp * 0.4 - rand(20, 60), r: p.r, g: p.g, b: p.b, s: 2, tr: Math.random() < 0.35 ? 0 : -1 });
    }
    C.parts = [...m.values()];
  }
  if (k === 'gore') { // 斷口的高度（身高 38～62%）和角度（±20°）每次不同；斷口附近會瓦解成血，其餘留著當屍體
    const cut = Math.round(f.top + h * rand(0.38, 0.62)), tn = Math.tan(rand(-0.35, 0.35));
    const up: Bit[] = [], lo: Bit[] = [];
    for (const p of f.px) {
      const bx = p.x * sx, side = p.y - cut - tn * bx, d = Math.abs(side) / Math.hypot(1, tn) / h;
      const t0 = d < 0.22 ? 0.12 + d * 2.2 + rand(0, 0.25) : Infinity;
      if (side < 0) up.push({ x: bx, y: p.y - cut, r: p.r, g: p.g, b: p.b, t0 }); else lo.push({ x: bx, y: p.y, r: p.r, g: p.g, b: p.b, t0 });
    }
    C.up = { bits: up, x, y: y + cut, gy: y + rand(-2, 3), vx: dir * rand(45, 60), vy: -rand(18, 26), ang: 0, va: 0, land: false, sq: 0, lt: 0, trail: 0 };
    C.lo = lo; for (const b of lo) C.loH = Math.max(C.loH, -b.y);
    for (let i = 0; i < 5; i++) { // 飛出去的肉塊：從身上抓幾個顏色排成一小條
      const len = 2 + Math.floor(rand(0, 4)), wid = Math.random() < 0.5 ? 1 : 2, bits: Bit[] = [];
      for (let a = 0; a < len; a++) for (let w = 0; w < wid; w++) { const q = f.px[Math.floor(rand(0, f.px.length))]; bits.push({ x: a - len / 2, y: w, r: q.r, g: q.g, b: q.b, t0: Infinity }); }
      const ang = -Math.PI / 2 + dir * rand(0.2, 1.3) + rand(-0.5, 0.5), sp = rand(40, 85);
      C.chunks.push({ bits, x, y: y + cut, gy: y + rand(-6, 10), vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, ang: rand(0, 6), va: rand(-18, 18), land: false, sq: 0, lt: 0, trail: 0 });
    }
  }
  for (const p of C.parts) if (world(p.x, p.gy) === 1) p.gy = y;
  corpses.push(C);
}

function addBlood(C: Corpse, x: number, y: number, vx: number, vy: number, gy: number, s = 1) {
  let col = C.blood.map(v => v * rand(0.6, 1.1));
  if (Math.random() < 0.18) { const m = rand(0.4, 0.8); col = C.blood.map((v, i) => (v + (C.tissue[i] - v) * m) * rand(0.8, 1.05)); } // 偏黃的組織碎屑
  C.bl.push({ x, y, gy, vx, vy, r: Math.min(255, col[0]), g: col[1], b: col[2], s });
}
const fill = (c: Ctx, x: number, y: number, r: number, g: number, b: number, w = 1, h = w) => { c.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; c.fillRect(Math.round(x), Math.round(y), w, h); };

/** 在地面上水平移動，撞牆就停 */
function slideX(o: { x: number; vx: number }, gy: number, dt: number, world: World) {
  const nx = o.x + o.vx * dt;
  if (world(nx, gy) === 1) o.vx = 0; else o.x = nx;
}
/** 飛行中的東西（粒子或整塊）：重力、撞牆、落地。回傳這一格是不是剛落地 */
function fly(o: { x: number; y: number; gy: number; vx: number; vy: number; land?: boolean }, dt: number, world: World, g = 240, bounce = false) {
  if (o.land) return false;
  o.vy += g * dt; slideX(o, o.gy, dt, world); o.y += o.vy * dt;
  if (o.y >= o.gy && o.vy > 0) {
    o.y = o.gy;
    if (bounce && o.vy > 70) { o.vy *= -0.25; o.vx *= 0.5; return false; }
    o.land = true; return true;
  }
  return false;
}

// ───────── 更新 ─────────
export function tickDeaths(dt: number, world: World) {
  for (const C of corpses) {
    C.t += dt;
    const ctx = decal(C.room), t = C.t;
    const stamp = (p: P) => { if (ctx) { ctx.globalAlpha = 1; fill(ctx, p.x + M, p.y + M, p.r * 0.85, p.g * 0.85, p.b * 0.85, p.s + 1, 1); } p.gone = true; };
    if (C.k === 'burst' && t > 0.07 && t - dt <= 0.07)
      for (let i = 0; i < 45; i++) { const a = -Math.PI / 2 + C.dir * rand(0.7, 1.5) + rand(-0.25, 0.25), sp = rand(30, 100); addBlood(C, C.x, C.y + C.f.top / 2, Math.cos(a) * sp, Math.sin(a) * sp, C.y + rand(-9, 11), Math.random() < 0.3 ? 2 : 1); }
    if (C.k === 'gore' && t > 0.06 && t - dt <= 0.06)
      for (let i = 0; i < 70; i++) { const a = -Math.PI / 2 + C.dir * rand(0.3, 1.5) + rand(-0.5, 0.5), sp = rand(15, 75); addBlood(C, C.x, C.up!.y, Math.cos(a) * sp, Math.sin(a) * sp, C.y + rand(-5, 9)); }
    if (C.k === 'slump' && t > 0.55 && t - dt <= 0.55)
      for (let i = 0; i < 10; i++) addBlood(C, C.x + C.dir * rand(2, Math.max(3, C.slide)), C.y - rand(1, 5), C.dir * rand(0, 20), rand(-18, -4), C.y + rand(-2, 3));
    // 血滴：落地就蓋進血跡層；掉進坑裡的不留
    for (const p of C.bl) if (!p.gone && fly(p, dt, world)) { if (world(p.x, p.gy) === 2) p.gone = true; else stamp(p); }
    // 噴濺的碎塊
    if (C.k === 'burst' && t > 0.07) for (const p of C.parts) {
      if (p.gone) continue;
      if (p.tr !== undefined && p.tr >= 0 && !p.land) { p.tr -= dt; if (p.tr < 0) { p.tr = 0.03; addBlood(C, p.x, p.y, p.vx * 0.1, 0, p.gy + rand(-1, 1)); } }
      if (fly(p, dt, world, 240, true)) { if (world(p.x, p.gy) === 2) p.gone = true; else stamp(p); }
    }
    if (C.k === 'gore' && t > 0.06) {
      const P = C.up!;
      for (const ch of [P, ...C.chunks]) {
        if (ch.gone) continue;
        const spin = ch.va !== 0;
        if (!ch.land) {
          ch.vy += 260 * dt; slideX(ch, ch.gy, dt, world); ch.y += ch.vy * dt; ch.ang += ch.va * dt;
          ch.trail -= dt; if (ch.trail <= 0) { ch.trail = 0.015; addBlood(C, ch.x, ch.y, ch.vx * 0.1, ch.vy * 0.1, ch.gy + rand(-1, 2)); } // 拖著血
          if (ch.y >= ch.gy && ch.vy > 0) { if (spin && ch.vy > 70) { ch.vy *= -0.25; ch.vx *= 0.5; ch.va *= 0.4; } else { ch.land = true; ch.y = ch.gy; if (world(ch.x, ch.gy) === 2) ch.gone = true; } }
        } else { ch.vx *= Math.pow(0.02, dt); slideX(ch, ch.gy, dt, world); if (!spin) { ch.lt += dt; ch.sq = Math.min(1, ch.lt / 0.12); } }
      }
    }
    // 結束：最後的樣子蓋進血跡層
    const end = C.k === 'burst' ? (t > 4 || C.parts.every(p => p.gone)) && C.bl.every(p => p.gone)
      : C.k === 'gore' ? t > 2.6 && C.up!.land && C.chunks.every(c => c.land || c.gone) && C.bl.every(p => p.gone)
      : t > 2.8 && C.bl.every(p => p.gone);
    if (end && ctx) { ctx.save(); ctx.translate(M, M); drawCorpse(ctx, C, true); ctx.restore(); C.done = true; }
    else if (end) C.done = true;
  }
  corpses = corpses.filter(C => !C.done);
}

/** 換房間時：還在動的直接定格，蓋進各自的血跡層 */
export function flushDeaths() {
  for (const C of corpses) { const ctx = decal(C.room); if (!ctx) continue; C.t = Math.max(C.t, 3); ctx.save(); ctx.translate(M, M); drawCorpse(ctx, C, true); ctx.restore(); }
  corpses = [];
}

// ───────── 繪圖 ─────────
/** 血跡層：畫在地板之後、牆之前 */
export function drawDecals(c: Ctx, room: object) { const d = decals.get(room); if (d) c.drawImage(d, -M, -M); }
/** 還在動的屍體和血：和敵人畫在同一層 */
export function drawDeaths(c: Ctx, room: object) {
  for (const C of corpses) if (C.room === room) drawCorpse(c, C, false);
  c.globalAlpha = 1;
}

function piece(c: Ctx, p: Piece, C: Corpse, dissolve: boolean) {
  const ca = Math.cos(p.ang), sa = Math.sin(p.ang), kx = 1 + 0.5 * p.sq, ky = 1 - 0.7 * p.sq;
  for (const b of p.bits) {
    if (b.off) continue;
    const bx = b.x * kx, by = b.y * ky, wx = p.x + ca * bx - sa * by, wy = p.y + sa * bx + ca * by;
    if (dissolve && C.t > b.t0) { b.off = true; if (Math.random() < 0.6) addBlood(C, wx, wy, rand(-15, 15) + p.vx * 0.3, rand(-25, 5), p.gy + rand(-2, 3)); continue; }
    fill(c, wx, wy, b.r, b.g, b.b);
  }
}
/** 一排排塌下去（垮掉、腰斬的下半身共用）：同一高度的像素一起動，越高的排掉得越多、往倒下的方向滑越遠，每兩排一組稍微左右錯開 */
function rowsOf(C: Corpse, hy: number, ry: number, row: number, start: number, dur0: number, slide: number) {
  const jit = Math.sin(row * 12.9898 + C.x) * 0.5 + 0.5;
  const u = Math.min(1, Math.max(0, (C.t - start - jit * 0.03) / (dur0 + ry * 0.16)));
  const off = Math.sin(Math.floor(row / 2) * 78.233 + C.y) * 0.5 * 3.2 * u;
  const dx = C.dir * Math.pow(ry, 1.3) * slide * (1 - (1 - u) * (1 - u)) + off;
  return { u, dx, dy: hy * 0.85 * u * u }; // 最後只剩一成五的高度
}

function drawCorpse(c: Ctx, C: Corpse, final: boolean) {
  const t = final ? 99 : C.t, f = C.f;
  const CELL = f.cell, FOOT = f.foot;
  const flash = !final && ((C.k === 'burst' && t < 0.07) || (C.k === 'gore' && t < 0.06) || (C.k === 'slump' && t < 0.05));
  if (flash) { c.save(); c.translate(Math.round(C.x), Math.round(C.y) - FOOT); if (!C.right) c.scale(-1, 1); c.drawImage(f.white, -CELL / 2, 0); c.restore(); return; }
  c.globalAlpha = 1;
  for (const p of C.bl) if (!p.gone) fill(c, p.x, p.y, p.r, p.g, p.b, p.s);
  if (C.k === 'burst') { for (const p of C.parts) if (!p.gone) fill(c, p.x, p.y, p.r, p.g, p.b, p.s); return; }
  if (C.k === 'slump') {
    // 身下滲出一灘血，往倒下的方向偏
    if (t > 0.5) {
      const k = Math.min(1, (t - 0.5) / 2.2), q = Math.sqrt(k), rx = 2 + 10 * q, ry = 1 + 3 * q, cx = C.x + C.dir * Math.min(7, C.slide * 0.6) * q;
      c.fillStyle = `rgb(${C.blood[0] * 0.75 | 0},${C.blood[1] * 0.75 | 0},${C.blood[2] * 0.75 | 0})`; c.globalAlpha = 0.9;
      for (let yy = -Math.floor(ry); yy <= Math.floor(ry); yy++) { const hw = rx * Math.sqrt(Math.max(0, 1 - (yy / (ry + 0.5)) ** 2)) * (1 + 0.15 * Math.sin(yy * 2.3 + C.x)); c.fillRect(Math.round(cx - hw), Math.round(C.y + yy), Math.round(hw * 2), 1); }
      c.globalAlpha = 1;
    }
    const shake = t < 0.16 ? (Math.floor(t * 50) % 2 ? 1 : 0) : 0, dk = 0.3 * Math.min(1, t / 1.5);
    const top = FOOT + f.top, hgt = FOOT - top;
    for (let row = top; row <= FOOT; row++) {
      const hy = FOOT - row, ry = hy / hgt, m = rowsOf(C, hy, ry, row, 0.16, 0.3, C.slide), w = 1 + 0.25 * (1 - ry) * m.u;
      c.save(); c.translate(Math.round(C.x + shake + m.dx), Math.round(C.y - hy + m.dy)); c.scale((C.right ? 1 : -1) * w, 1);
      c.drawImage(f.img, 0, row, CELL, 1, -CELL / 2, 0, CELL, 1);
      if (dk > 0) { c.globalAlpha = dk; c.drawImage(f.black, 0, row, CELL, 1, -CELL / 2, 0, CELL, 1); c.globalAlpha = 1; }
      c.restore();
    }
    return;
  }
  // 腰斬：下半身一排排塌下去（往上半身飛走的方向），斷口附近瓦解成血；上半身和肉塊
  const slide = Math.min(8, C.slide);
  for (const b of C.lo!) {
    if (b.off) continue;
    const hy = -b.y, ry = hy / C.loH, m = rowsOf(C, hy, ry, Math.round(b.y), 0.08, 0.28, slide);
    const x = C.x + b.x * (1 + 0.25 * (1 - ry) * m.u) + m.dx, y = C.y + b.y + m.dy;
    if (!final && t > b.t0) { b.off = true; if (Math.random() < 0.6) addBlood(C, x, y, rand(-15, 15), rand(-25, 5), C.y + rand(-2, 3)); continue; }
    fill(c, x, y, b.r, b.g, b.b);
  }
  if (!C.up!.gone) piece(c, C.up!, C, !final);
  for (const ch of C.chunks) if (!ch.gone) piece(c, ch, C, false);
}
// 測試用：主控台 __gore() 看還在動的屍體
(window as unknown as { __goreDecal: () => unknown }).__goreDecal = () => lastDecal;
(window as unknown as { __gore: () => unknown }).__gore = () => corpses.map(C => ({ k: C.k, t: +C.t.toFixed(2), bl: C.bl.filter(p => !p.gone).length, decal: !!decals.get(C.room) }));
