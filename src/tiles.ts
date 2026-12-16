// 房間的美術：Codex 做的 2D 零件（tools/pack_tiles.py 打包成 public/tiles/atlas.png）。
// 投影是「地板正方形、高度往上畫」：一格 16×16，高 1 公尺往上 11.3 px。
// 圖還沒載入、或網址加 ?blocks 時，render.ts 照舊畫色塊。
import CAT from './tiles.json';
import { TILE } from './config';
import { T_FLOOR, T_WALL, T_BREAK, T_PIT, T_LAVA, T_VOID } from './layout';
import type { Room, Dir4 } from './map';

type Ctx = CanvasRenderingContext2D;
interface Spr { r: [number, number, number, number]; a: [number, number]; f: [number, number]; l: string; t: string | null; m: number | null }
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

/** 把零件的錨點（佔地範圍的底邊正中）放到 (x, y) */
export function spr(c: Ctx, name: string, x: number, y: number) {
  const s = S[name];
  if (!s) return;
  const [sx, sy, w, h] = s.r;
  c.drawImage(img, sx, sy, w, h, Math.round(x - s.a[0]), Math.round(y - s.a[1]), w, h);
}
/** 只畫零件的一段（sx0..sx1 × sy0..sy1，以零件自己的座標），放到 (dx, dy, dw, dh) */
function part(c: Ctx, s: Spr, x0: number, y0: number, x1: number, y1: number, dx: number, dy: number, dw: number, dh: number) {
  if (x1 <= x0 || y1 <= y0) return;
  c.drawImage(img, s.r[0] + x0, s.r[1] + y0, x1 - x0, y1 - y0, dx, dy, dw, dh);
}

// ───────── 靜態的地面和牆：每間房算一次，畫進離屏畫布 ─────────

const PAD = 16; // 北牆的牆頂會往上凸出房間外
interface Cache { key: string; ground: HTMLCanvasElement; walls: HTMLCanvasElement }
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
/** 門佔的兩格（房間寬高都是偶數，門在正中間） */
export function doorCells(d: Dir4, w: number, h: number): [number, number][] {
  const mx = w / 2, my = h / 2;
  return d === 'n' ? [[mx - 1, 0], [mx, 0]] : d === 's' ? [[mx - 1, h - 1], [mx, h - 1]]
    : d === 'w' ? [[0, my - 1], [0, my]] : [[w - 1, my - 1], [w - 1, my]];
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
const DECALS = ['bones', 'skulls', 'offerings', 'votives', 'chain', 'rubble', 'shards', 'slab', 'tallow', 'wax'];

/** 固定的亂數：同一間房每次畫都一樣 */
const hash = (a: number, b: number, c: number) => {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function build(room: Room, rw: number, rh: number, keep: (x: number, y: number) => boolean): Cache {
  const w = rw / TILE, h = rh / TILE, rows = fullRows(room, w, h);
  const mk = () => { const cv = document.createElement('canvas'); cv.width = rw; cv.height = rh + PAD; return cv; };
  const ground = mk(), walls = mk();
  const g = ground.getContext('2d')!, k = walls.getContext('2d')!;
  g.imageSmoothingEnabled = k.imageSmoothingEnabled = false;
  g.translate(0, PAD); k.translate(0, PAD);
  const objs: [number, number, string][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = rows[y][x], bx = x * TILE + TILE / 2, by = (y + 1) * TILE;
    const fam = FAMILY[ch];
    if (fam) { spr(g, byMask.get(fam + mask(rows, x, y, fam)) ?? 'floor_intact_base', bx, by); continue; }
    spr(g, `floor_${FLOORS[Math.floor(hash(room.id, x, y) * FLOORS.length)]}_base`, bx, by);
    if (ch === T_WALL) objs.push([x, y, byMask.get(T_WALL + mask(rows, x, y, T_WALL + 'D')) ?? 'wall_single_000']);
    else if (ch === T_BREAK) objs.push([x, y, 'break_wall_intact']);
    else if (ch === T_FLOOR && keep(x, y) && hash(room.id + 99, x, y) < 0.07)
      spr(g, `decal_${DECALS[Math.floor(hash(room.id + 7, x, y) * DECALS.length)]}_base`, bx, by);
  }
  // 牆由北往南畫，南邊的牆頂才會蓋在北邊的上面
  objs.sort((a, b) => a[1] - b[1]);
  for (const [x, y, n] of objs) spr(k, n, x * TILE + TILE / 2, (y + 1) * TILE);
  return { key: '', ground, walls };
}

/** 畫地面（地板、坑、焦地、虛空、地上的雜物）。keep(x, y)：這格可以放雜物嗎 */
export function drawGround(c: Ctx, room: Room, rw: number, rh: number, keep: (x: number, y: number) => boolean) {
  const key = room.id + '|' + rw + '|' + room.grid.join('') + Object.keys(room.doors).join('');
  if (!cache || cache.key !== key) { cache = build(room, rw, rh, keep); cache.key = key; }
  c.drawImage(cache.ground, 0, -PAD);
}
/** 畫牆和可破壞的牆（要在 drawGround 之後、同一間房） */
export function drawWalls(c: Ctx) { if (cache) c.drawImage(cache.walls, 0, -PAD); }

/** 門：零件只有一格寬，遊戲的門是兩格，所以把中段拉長（左右或上下的門柱不變形） */
export function drawDoor(c: Ctx, d: Dir4, open: boolean, rw: number, rh: number) {
  const name = `door_${d.toUpperCase()}_${open ? 'open' : 'sealed'}`, s = S[name];
  if (!s) return;
  const w = rw / TILE, h = rh / TILE, cells = doorCells(d, w, h);
  const [, , sw, sh] = s.r, ax = s.a[0], ay = s.a[1];
  const [x0, y0] = cells[0];
  if (d === 'n' || d === 's') {
    // 左半、拉長的中間一條、右半
    const dx = x0 * TILE + TILE / 2 - ax, dy = (y0 + 1) * TILE - ay, half = ax;
    part(c, s, 0, 0, half, sh, dx, dy, half, sh);
    part(c, s, half - 1, 0, half + 1, sh, dx + half, dy, TILE, sh);
    part(c, s, half, 0, sw, sh, dx + half + TILE, dy, sw - half, sh);
  } else {
    // 上半、拉長的中間一條、下半（上下是南北向的深度）
    const dx = x0 * TILE + TILE / 2 - ax, dy = (y0 + 2) * TILE - ay, mid = ay - TILE / 2;
    part(c, s, 0, 0, sw, mid, dx, dy - TILE, sw, mid);
    part(c, s, 0, mid - 1, sw, mid + 1, dx, dy - TILE + mid, sw, TILE);
    part(c, s, 0, mid, sw, sh, dx, dy + mid, sw, sh - mid);
  }
}
