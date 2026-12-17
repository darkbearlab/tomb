// 房間的美術：Codex 做的 2D 零件（tools/pack_tiles.py 打包成 public/tiles/atlas.png）。
// 投影是「地板正方形、高度往上畫」：零件是一格 16×16、高 1 公尺往上 11.3 px 畫的；
// 遊戲裡一格是 TILE（20），所以每間房先用 16 px 的格子畫好，再整張用最近鄰放大 K 倍。
// 圖還沒載入、或網址加 ?blocks 時，render.ts 照舊畫色塊。
import CAT from './tiles.json';
import { TILE } from './config';
const T0 = 16, TILE0 = TILE, K = TILE / T0; // 零件原本的格子大小、放大倍率
import { T_FLOOR, T_WALL, T_BREAK, T_PIT, T_LAVA, T_VOID } from './layout';
import type { Room, Dir4 } from './map';

type Ctx = CanvasRenderingContext2D;
interface Spr { r: [number, number, number, number]; a: [number, number]; f: [number, number]; l: string; t: string | null; m: number | null; p?: string; tier?: string }
const S = CAT as unknown as Record<string, Spr>;

const img = new Image();
let ready = false;
if (!new URLSearchParams(location.search).has('blocks')) {
  img.onload = () => { ready = true; };
  img.src = 'tiles/atlas.png'; // vite 的 base 是 './'，public 的檔案就在網頁旁邊
}
export const tilesReady = () => ready;

/** 依遮罩找零件：牆、坑、焦地、虛空各有 47 種 */
const byMask = new Map<string, string>();
for (const [k, s] of Object.entries(S)) if (s.m !== null) byMask.set(s.t! + s.m, k);

/** 原尺寸畫零件：錨點（佔地範圍的底邊正中）放到 (x, y)，座標是 16 px 格子的 */
function spr0(c: Ctx, name: string, x: number, y: number) {
  const s = S[name];
  if (!s) return;
  const [sx, sy, w, h] = s.r;
  c.drawImage(img, sx, sy, w, h, Math.round(x - s.a[0]), Math.round(y - s.a[1]), w, h);
}
/** 在遊戲座標畫零件（放大 K 倍） */
export function spr(c: Ctx, name: string, x: number, y: number) {
  const s = S[name];
  if (!s) return;
  const [sx, sy, w, h] = s.r;
  c.drawImage(img, sx, sy, w, h, Math.round(x - s.a[0] * K), Math.round(y - s.a[1] * K), Math.round(w * K), Math.round(h * K));
}
/** 把 16 px 格子畫好的畫布用最近鄰放大 K 倍 */
function up(cv: HTMLCanvasElement) {
  const o = document.createElement('canvas'); o.width = Math.round(cv.width * K); o.height = Math.round(cv.height * K);
  const x = o.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(cv, 0, 0, o.width, o.height); return o;
}
// ───────── 靜態的地面和牆：每間房算一次，畫進離屏畫布 ─────────

const PAD = 32; // 北牆是高牆（2.25 公尺），牆頂會往上凸出房間外約 26 px（16 px 格子的；放大後是 PAD*K）
/** 一列牆：key 是這一列的底邊（房間座標），用來和角色、聖棺依深度排序；cv 從 top 開始往下畫 */
export interface WallRow { key: number; top: number; cv: HTMLCanvasElement }
interface Cache { key: string; ground: HTMLCanvasElement; rows: WallRow[] }
const ROW_UP = 56, ROW_DN = 4; // 一列牆的零件從底邊往上最多多高、往下多少
let cache: Cache | null = null;

/** 含外牆的整張字元圖：外圈是牆，門的兩格是 D，外面當虛空 */
function fullRows(room: Room, w: number, h: number): string[] {
  const rows: string[][] = [];
  for (let y = 0; y < h; y++) {
    const r: string[] = [];
    for (let x = 0; x < w; x++) r.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? T_WALL : room.grid[y - 1][x - 1]);
    rows.push(r);
  }
  for (const d of Object.keys(room.doors) as Dir4[]) for (const [x, y] of doorCells(d, w, h)) rows[y][x] = 'D';
  return rows.map(r => r.join(''));
}
/** 門佔的三格（房間寬高都是單數，門在正中間） */
export function doorCells(d: Dir4, w: number, h: number): [number, number][] {
  const mx = (w - 1) / 2, my = (h - 1) / 2, k = [-1, 0, 1];
  return d === 'n' ? k.map(i => [mx + i, 0]) : d === 's' ? k.map(i => [mx + i, h - 1])
    : d === 'w' ? k.map(i => [0, my + i]) : k.map(i => [w - 1, my + i]);
}

/** 鄰居遮罩：N1 E2 S4 W8，斜角只在兩邊的正向都連著時才算 */
function mask(rows: string[], x: number, y: number, types: string) {
  const on = (i: number, j: number) => types.includes(rows[j]?.[i] ?? T_VOID);
  const n = on(x, y - 1), e = on(x + 1, y), s = on(x, y + 1), w = on(x - 1, y);
  const bits = [n, e, s, w, n && e && on(x + 1, y - 1), e && s && on(x + 1, y + 1), s && w && on(x - 1, y + 1), w && n && on(x - 1, y - 1)];
  return bits.reduce((m, v, i) => m | (Number(v) << i), 0);
}
const FAMILY: Record<string, string> = { [T_PIT]: T_PIT, [T_LAVA]: T_LAVA, [T_VOID]: T_VOID };
const FLOORS = ['intact', 'intact', 'intact', 'intact', 'knees', 'knees', 'damp', 'worn', 'fissure', 'tallow'];

/** 固定的亂數：同一間房每次畫都一樣 */
const hash = (a: number, b: number, c: number) => {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** 依擺放規則和褻瀆分級挑零件（tier 是 both 的兩邊都能用） */
const byPlace = (p: string, defiled: boolean) =>
  Object.keys(S).filter(k => S[k].p === p && (S[k].tier === 'both' || (S[k].tier === 'defiled') === defiled));
/** 北牆的壁面：每種一個名字（不含 _intact／_defiled）和寬幾格 */
const FACES = Object.keys(S).filter(k => S[k].p === 'north_face' && S[k].tier === 'intact').map(k => ({ base: k.replace(/_intact$/, ''), w: S[k].f[0] }));
const pick = <T>(list: T[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))];

/** des：0～1，越高越多地方是被褻瀆過的版本 */
function build(room: Room, rw1: number, rh1: number, keep: (x: number, y: number) => boolean, des: number): Cache {
  const w = rw1 / TILE0, h = rh1 / TILE0, rw = w * T0, rh = h * T0, rows = fullRows(room, w, h), id = room.id;
  const TILE = T0; // 這個函式裡都用零件原本的 16 px 格子
  const mk = () => { const cv = document.createElement('canvas'); cv.width = rw; cv.height = rh + PAD; return cv; };
  const ground = mk();
  const g = ground.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.translate(0, PAD);
  const bad = (x: number, y: number, salt: number) => hash(id + salt, x, y) < des;
  const inner = (x: number, y: number) => x > 0 && y > 0 && x < w - 1 && y < h - 1;
  // [x, y, 名字, 同一列裡的先後, 錨點 x]
  const objs: [number, number, string, number, number][] = [];
  const nd = !!room.doors.n, mx = (w - 1) / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = rows[y][x], bx = x * TILE + TILE / 2, by = (y + 1) * TILE;
    const fam = FAMILY[ch];
    if (fam) { spr0(g, byMask.get(fam + mask(rows, x, y, fam)) ?? 'floor_intact_base', bx, by); continue; }
    spr0(g, `floor_${FLOORS[Math.floor(hash(id, x, y) * FLOORS.length)]}_base`, bx, by);
    if (ch === T_WALL) {
      // 北邊是高牆；東西牆在第 1 列往下降回一般高度
      let n: string;
      if (y === 0) n = x === 0 ? 'north_cornerW' : x === w - 1 ? 'north_cornerE' : nd && x === mx - 2 ? 'north_endE' : nd && x === mx + 2 ? 'north_endW' : 'north_run';
      else if (y === 1 && x === 0) n = 'north_stepW';
      else if (y === 1 && x === w - 1) n = 'north_stepE';
      else {
        const m = mask(rows, x, y, T_WALL + 'D');
        n = byMask.get(T_WALL + m) ?? 'wall_single_000';
        // 室內的橫牆，南邊空著的話，偶爾在牆面加一個小壁龕或裂縫
        if (inner(x, y) && m === 10 && rows[y + 1]?.[x] === T_FLOOR && hash(id + 13, x, y) < 0.3)
          objs.push([x, y, bad(x, y, 14) ? 'low_crack_face' : 'low_niche_face', 1, bx]);
      }
      objs.push([x, y, n, 0, bx]);
    } else if (ch === T_BREAK) objs.push([x, y, 'break_wall_intact', 0, bx]);
    else if (ch === T_FLOOR && inner(x, y) && keep(x, y)) {
      // 雜物只沿著牆腳和柱腳，地板中間保持乾淨
      const wallN = rows[y - 1]?.[x] === T_WALL;
      const pillar = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).some(([dx, dy]) => inner(x + dx, y + dy) && rows[y + dy][x + dx] === T_WALL);
      if (wallN && hash(id + 3, x, y) < 0.3) spr0(g, pick(byPlace('wall_foot', bad(x, y, 5)), hash(id + 4, x, y)), bx, by);
      else if (pillar && hash(id + 6, x, y) < 0.22) spr0(g, pick(byPlace('pillar_foot', bad(x, y, 8)), hash(id + 9, x, y)), bx, by);
    }
  }
  // 北牆的壁面：在門以外的直段由左往右排，偶爾留白；祭壇屏最多一面
  let x = 1, reredos = false;
  while (x < w - 1) {
    if (rows[0][x] === 'D' || hash(id + 21, x, 0) < 0.2) { x++; continue; }
    let span = 0;
    while (x + span < w - 1 && rows[0][x + span] !== 'D') span++;
    const fit = FACES.filter(f => f.w <= span && (f.base !== 'face_reredos' || !reredos));
    if (!fit.length) { x++; continue; }
    const f = pick(fit, hash(id + 22, x, 0));
    if (f.base === 'face_reredos') reredos = true;
    objs.push([x, 0, `${f.base}_${bad(x, 0, 23) ? 'defiled' : 'intact'}`, 1, x * TILE + f.w * TILE / 2]);
    x += f.w;
  }
  // 由北往南畫，南邊的牆頂才會蓋在北邊的上面；同一列先畫牆再畫壁面
  objs.sort((a, b) => a[1] - b[1] || a[3] - b[3]);
  // 每一列畫在自己的畫布上，畫面上才能和角色交錯排前後
  const wrows: WallRow[] = [];
  let row: WallRow | null = null, k: CanvasRenderingContext2D | null = null;
  for (const [, y, n, , ax] of objs) {
    const key = (y + 1) * TILE;
    if (!row || row.key !== key) {
      const cv = document.createElement('canvas'); cv.width = rw; cv.height = ROW_UP + ROW_DN;
      row = { key, top: key - ROW_UP, cv }; wrows.push(row);
      k = cv.getContext('2d')!; k.imageSmoothingEnabled = false; k.translate(0, -row.top);
    }
    spr0(k!, n, ax, key);
  }
  return { key: '', ground: up(ground), rows: wrows.map(r => ({ key: r.key / T0 * TILE0, top: r.top * K, cv: up(r.cv) })) };
}

/** 畫地面（地板、坑、焦地、虛空、牆腳的雜物）。keep(x, y)：這格可以放雜物嗎；des：褻瀆程度 0～1 */
export function drawGround(c: Ctx, room: Room, rw: number, rh: number, keep: (x: number, y: number) => boolean, des: number) {
  const lv = Math.round(des * 4) / 4; // 分成幾段，褻瀆變了才重畫
  const key = room.id + '|' + rw + '|' + lv + '|' + room.grid.join('') + Object.keys(room.doors).join('');
  if (!cache || cache.key !== key) { cache = build(room, rw, rh, keep, lv * 0.85); cache.key = key; }
  c.drawImage(cache.ground, 0, -PAD * K);
}
/** 牆、可破壞的牆和北牆的壁面，一列一張（要在 drawGround 之後、同一間房）。由北往南排好 */
export function wallRows(): WallRow[] { return cache ? cache.rows : []; }

/** 門：零件是兩格寬，門口是三格，所以切成三段（兩端原樣、中段拉長一格）再放大 K 倍 */
export function drawDoor(c: Ctx, d: Dir4, open: boolean, rw: number, rh: number) {
  const name = `wide_${d.toUpperCase()}_${open ? 'open' : 'sealed'}`, s = S[name];
  if (!s) return;
  const [sx, sy, w, h] = s.r, [x0, y0] = doorCells(d, rw / TILE, rh / TILE)[0], R = Math.round;
  if (d === 'n' || d === 's') {
    // 左右各 6 px 是門柱，中間拉寬 16 px
    const L = x0 * TILE, top = R((y0 + 1) * TILE - s.a[1] * K), cut = [0, 6, w - 6, w], dst = [0, 6, w + 10, w + 16];
    for (let i = 0; i < 3; i++) c.drawImage(img, sx + cut[i], sy, cut[i + 1] - cut[i], h, L + R(dst[i] * K), top, R(dst[i + 1] * K) - R(dst[i] * K), R(h * K));
  } else {
    // 上面 8 px 是門楣、下面 12 px 是門檻，中間拉長 16 px
    const left = R(x0 * TILE + TILE / 2 - s.a[0] * K), top = R((y0 + 3) * TILE - (s.a[1] + 16) * K);
    const cut = [0, 8, h - 12, h], dst = [0, 8, h + 4, h + 16];
    for (let i = 0; i < 3; i++) c.drawImage(img, sx, sy + cut[i], w, cut[i + 1] - cut[i], left, top + R(dst[i] * K), R(w * K), R(dst[i + 1] * K) - R(dst[i] * K));
  }
}
