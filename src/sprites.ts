// 角色美術：PoseCard 產的朝右 sprite，往左時鏡像。每列一個動作、正方形格子（大小在 SIZE），腳底在倒數第 2 列。
// 打包：tools/repack_enemy.py tools/enemies/<種類>.json（舊的 32 px 版是 tools/pack_enemy.py）
import type { Enemy } from './game';
import { beat, BEAT, RHYTHM } from './beat';
type Ctx = CanvasRenderingContext2D;

export const CELL = 32, FOOT = 30;
/** 體格比較大的敵人用比較大的格子（腳底一樣在倒數第 2 列） */
// 格子大小（預設 32）。2026-12-17 世界放大後，雜兵、吐酸者、投彈者、蝙蝠用 tools/repack_enemy.py 重做成和聖徒相近的大小
const SIZE: Record<string, number> = { defiler: 56, grunt: 48, spitter: 48, bomber: 48, bat: 44 };
const R2 = { walk: 0, attack: 1 };
const ROWS: Record<string, Record<string, number>> = Object.fromEntries(['grunt', 'defiler', 'spitter', 'bat', 'bomber'].map(t => [t, R2]));
const off = new URLSearchParams(location.search).has('blocks');

/** 一格拆好的資料：死亡特效要每顆像素，影子要腳邊收窄的黑色剪影 */
export interface Px { x: number; y: number; r: number; g: number; b: number } // 相對腳底中心、朝右
export interface Frame { px: Px[]; img: HTMLCanvasElement; white: HTMLCanvasElement; black: HTMLCanvasElement; taper: HTMLCanvasElement; top: number; cell: number; foot: number }

interface Sheet { img: HTMLImageElement; white: HTMLCanvasElement | null; ok: boolean; frames: Frame[][]; cell: number; foot: number }
const sheets: Record<string, Sheet> = {};
const mk = (n: number) => { const k = document.createElement('canvas'); k.width = k.height = n; return k; };
const tint = (src: CanvasImageSource, col: string, w = CELL, h = CELL) => {
  const k = document.createElement('canvas'); k.width = w; k.height = h;
  const x = k.getContext('2d')!; x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, w, h); return k;
};
if (!off) for (const t of Object.keys(ROWS)) {
  const CELL = SIZE[t] ?? 32, FOOT = CELL - 2;
  const s: Sheet = { img: new Image(), white: null, ok: false, frames: [], cell: CELL, foot: FOOT };
  s.img.onload = () => {
    s.white = tint(s.img, '#fff', s.img.width, s.img.height); // 受擊閃白用
    for (let r = 0; r < s.img.height / CELL; r++) {
      s.frames.push([]);
      for (let f = 0; f < s.img.width / CELL; f++) {
        const img = mk(CELL), x = img.getContext('2d')!;
        x.drawImage(s.img, f * CELL, r * CELL, CELL, CELL, 0, 0, CELL, CELL);
        const d = x.getImageData(0, 0, CELL, CELL).data, px: Px[] = [];
        let top = CELL;
        for (let i = 0; i < CELL * CELL; i++) if (d[i * 4 + 3] > 128) {
          const py = Math.floor(i / CELL); top = Math.min(top, py);
          px.push({ x: i % CELL - CELL / 2, y: py - FOOT, r: d[i * 4], g: d[i * 4 + 1], b: d[i * 4 + 2] });
        }
        // 影子用：腳邊只剩一半寬，往上 12 px 內漸漸恢復
        const black = tint(img, '#08060e', CELL, CELL), taper = mk(CELL), tx = taper.getContext('2d')!;
        for (let y = 0; y < CELL; y++) { const w = 0.5 + 0.5 * Math.min(1, Math.max(0, FOOT - y) / 12); tx.drawImage(black, 0, y, CELL, 1, CELL / 2 * (1 - w), y, CELL * w, 1); }
        s.frames[r].push({ px, img, white: tint(img, '#fff', CELL, CELL), black, taper, top: top - FOOT, cell: CELL, foot: FOOT });
      }
    }
    s.ok = true;
  };
  s.img.src = `enemies/${t}.png`;
  sheets[t] = s;
}
export const hasSprite = (t: string) => !!sheets[t]?.ok;
export const frameOf = (t: string, row: string, f: number): Frame | null => sheets[t]?.ok ? sheets[t].frames[ROWS[t][row]]?.[f] ?? null : null;

/** 現在該畫哪一格：走路循環；預告先站好、後段舉刀；打下去後停在揮出那格，再收回（1-4-3-4-1） */
/** 攻擊動畫怎麼播：wind 是預告的進度（0～1）到了就換哪一格，rec 是出手後過了幾秒換哪一格。
 *  預設四格：1 站好 → 4 舉起 → 3 揮出（停一下）→ 4 → 1。格子編號從 0 算 */
interface Plan { wind: [number, number][]; rec: [number, number][] }
const PLAN4: Plan = { wind: [[0, 0], [0.4, 3]], rec: [[0, 2], [0.36, 3], [0.48, 0]] };
const PLANS: Record<string, Plan> = {
  // 褻瀆者五格：站好 → 往後扛 → 高舉（等到出手）→ 砸地（停住）→ 拉回來 → 站好
  defiler: { wind: [[0, 0], [0.3, 1], [0.65, 2]], rec: [[0, 3], [0.45, 4], [0.95, 0]] },
  // 吐酸者五格（嘔吐）：站好 → 往後仰吸氣 → 開始乾嘔 → 彎腰往前吐（停住）→ 直起身 → 站好
  spitter: { wind: [[0, 0], [0.35, 1], [0.7, 2]], rec: [[0, 3], [0.5, 4], [1.1, 0]] },
  // 投彈者五格（投擲）：站好 → 往後仰、伸手進袋 → 手臂拉到最後 → 往前上方甩出（停住）→ 收手 → 站好
  bomber: { wind: [[0, 0], [0.35, 1], [0.7, 2]], rec: [[0, 3], [0.45, 4], [0.95, 0]] },
};
const at = (steps: [number, number][], v: number) => { let f = steps[0][1]; for (const [k, n] of steps) if (v >= k) f = n; return f; };
export function animOf(e: Enemy, d: { wind: number; rec: number }): [string, number] {
  const P = PLANS[e.t] ?? PLAN4;
  if (e.st === 'windup') return ['attack', at(P.wind, 1 - e.tm / (e.wd ?? d.wind))];
  if (e.st === 'recover') return ['attack', at(P.rec, d.rec - e.tm)];
  if (e.st === 'stun') return ['attack', 0];
  return ['walk', e.t === 'bat' ? Math.floor(performance.now() / 150) % 4 : walkBeat(RHYTHM[e.t]?.phase ?? 0)];
}
/** 走路四格跟著拍子：兩格一拍，拍點落在第 1、3 格（跨步最開那格）。沒有拍子時照時間播 */
export function walkBeat(shift = 0) {
  if (!beat.on || beat.vis <= 0) return Math.floor(performance.now() / 150) % 4;
  const w = BEAT.grid * BEAT.whole, u = (((beat.t + shift * BEAT.grid) / w) % 2 + 2) % 2;
  return Math.floor(u * 2) % 4;
}

/** 畫一格：(x, y) 是腳底，right = 朝右 */
/** 變體用的染色版（整張圖蓋一層半透明的顏色，外框也跟著變一點），第一次用到才做 */
const tinted: Record<string, HTMLCanvasElement> = {};
function tintOf(t: string, s: Sheet, col: string) {
  const k = t + col;
  if (!tinted[k]) {
    const cv = document.createElement('canvas'); cv.width = s.img.width; cv.height = s.img.height;
    const x = cv.getContext('2d')!; x.drawImage(s.img, 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.55; x.fillStyle = col; x.fillRect(0, 0, cv.width, cv.height);
    tinted[k] = cv;
  }
  return tinted[k];
}
export function drawSprite(c: Ctx, t: string, row: string, frame: number, x: number, y: number, right: boolean, flash = false, tint?: string) {
  const s = sheets[t]; if (!s?.ok) return;
  const CELL = s.cell, src = flash ? s.white! : tint ? tintOf(t, s, tint) : s.img, sy = ROWS[t][row] * CELL;
  c.save(); c.translate(Math.round(x), Math.round(y) - s.foot);
  if (!right) c.scale(-1, 1);
  c.drawImage(src, frame * CELL, sy, CELL, CELL, -CELL / 2, 0, CELL, CELL);
  c.restore();
}

/** 面向：只看水平分量，幾乎正上或正下時維持原本的朝向 */
const facing = new WeakMap<object, boolean>();
export function faceRight(e: object, dx: number) {
  let r = facing.get(e) ?? true;
  if (dx > 0.35) r = true; else if (dx < -0.35) r = false;
  facing.set(e, r); return r;
}
export const facingOf = (e: object) => facing.get(e) ?? true;

/** 聖徒 sprite：public/saints/<id>.png＋.json（`tools/pack_saint.py` 打包）。每格一樣大、朝右，腳底在 (fx, fy)；anims 是各動作用哪幾格 */
interface SaintSheet { img: HTMLImageElement; white: HTMLCanvasElement | null; gray: HTMLCanvasElement | null; taper: HTMLCanvasElement | null; tops: number[]; ok: boolean; w: number; h: number; fx: number; fy: number; anims: Record<string, number[]>; hit: Record<string, number> }
const saintSheets: Record<string, SaintSheet> = {};
if (!off) for (const id of ['dash', 'guard', 'ghost']) {
  const s: SaintSheet = { img: new Image(), white: null, gray: null, taper: null, tops: [], ok: false, w: 0, h: 0, fx: 0, fy: 0, anims: {}, hit: {} };
  saintSheets[id] = s;
  fetch(`saints/${id}.json`).then(r => r.json()).then(m => {
    Object.assign(s, m);
    s.img.onload = () => { s.white = tint(s.img, '#fff', s.img.width, s.img.height); s.gray = tint(s.img, '#6b6680', s.img.width, s.img.height);
      // 投影用：和敵人一樣是黑色剪影，腳邊只剩一半寬（以腳底 fx 為中心），往上 12 px 內漸漸恢復
      const black = tint(s.img, '#08060e', s.img.width, s.img.height), tp = document.createElement('canvas'); tp.width = s.img.width; tp.height = s.img.height;
      const tx = tp.getContext('2d')!;
      for (let i = 0; i < s.img.width / s.w; i++) for (let y = 0; y < s.h; y++) {
        const k = 0.5 + 0.5 * Math.min(1, Math.max(0, s.fy - y) / 12), x0 = i * s.w;
        tx.drawImage(black, x0, y, s.w, 1, x0 + s.fx * (1 - k), y, s.w * k, 1);
      }
      // 每格頭頂（最上面不透明的一列），呼吸分段用
      const al = tx.getImageData(0, 0, tp.width, tp.height).data;
      for (let i = 0; i < s.img.width / s.w; i++) {
        let t = 0;
        find: for (; t < s.h; t++) for (let x = i * s.w; x < (i + 1) * s.w; x++) if (al[(t * tp.width + x) * 4 + 3] > 0) break find;
        s.tops.push(t);
      }
      s.taper = tp; s.ok = true; };
    s.img.src = `saints/${id}.png`;
  }).catch(() => {});
}
export const hasSaint = (id: string) => !!saintSheets[id]?.ok;
export const saintAnimLen = (id: string, anim: string) => saintSheets[id]?.anims[anim]?.length ?? 0;
/** 攻擊動作的命中格（打出去、停頓製造打擊感的關鍵格）是第幾格；沒寫就當中間那格 */
export const saintHit = (id: string, anim: string) => saintSheets[id]?.hit?.[anim] ?? Math.floor(saintAnimLen(id, anim) / 2);
/** 聖徒一格的投影剪影：畫在 (0, 0) 是腳底、朝右（呼叫端先設好投影的變形） */
export function drawSaintShadow(c: Ctx, id: string, anim: string, f: number) {
  const s = saintSheets[id]; if (!s?.ok || !s.taper) return;
  const list = s.anims[anim] ?? s.anims.walk, i = list[Math.max(0, Math.min(list.length - 1, f))];
  c.drawImage(s.taper, i * s.w, 0, s.w, s.h, -s.fx, -s.fy, s.w, s.h);
}
/**
 * 待機呼吸：從頭頂往下 1/5 和 1/2 兩條摺線，上面兩段往下摺（蓋住下面一段的頂端）。
 * breathe 是 0～1；頭頂那段最多降 top px、中段最多降 mid px，腰以下不動
 */
export const BREATH = { cut1: 1 / 5, cut2: 1 / 2, top: 2, mid: 1, nudge1: { guard: 2 } as Record<string, number> }; // nudge1：上面那條摺線再往下幾 px（各聖徒）
/** 畫聖徒一格：(x, y) 是腳底；look = 'white' 閃白、'gray' 被震開；breathe 見 BREATH */
export function drawSaint(c: Ctx, id: string, anim: string, f: number, x: number, y: number, right: boolean, look?: 'white' | 'gray', breathe = 0) {
  const s = saintSheets[id]; if (!s?.ok) return;
  const list = s.anims[anim] ?? s.anims.walk, i = list[Math.max(0, Math.min(list.length - 1, f))];
  const src = look === 'white' ? s.white! : look === 'gray' ? s.gray! : s.img;
  c.save(); c.translate(Math.round(x), Math.round(y));
  if (!right) c.scale(-1, 1);
  const d1 = Math.round(BREATH.top * breathe), d2 = Math.round(BREATH.mid * breathe);
  if (!d1 && !d2) c.drawImage(src, i * s.w, 0, s.w, s.h, -s.fx, -s.fy, s.w, s.h);
  else {
    const top = s.tops[i] ?? 0, H = s.fy - top, y1 = Math.round(top + H * BREATH.cut1) + (BREATH.nudge1[id] ?? 0), y2 = Math.round(top + H * BREATH.cut2);
    const band = (a: number, b: number, dy: number) => c.drawImage(src, i * s.w, a, s.w, b - a, -s.fx, a - s.fy + dy, s.w, b - a);
    band(y2, s.h, 0); band(y1, y2, d2); band(0, y1, d1); // 由下往上畫，上面那段蓋住下面
  }
  c.restore();
}
