// 房間格局：格子種類、手工模板、碰撞、尋路。
//
// 格子（模板裡的字元）：
//   .  地板
//   #  牆／柱：不能走、擋子彈、打不壞
//   x  可破壞物：不能走、擋子彈，玩家和敵人的攻擊、子彈都會打壞
//   o  坑：不能走，但子彈和會飛的敵人過得去
//   C  聖棺的位置（底下是地板）
//
// 模板只畫牆內的範圍，寬高是房間格數各減 2。進房間前會隨機左右、上下鏡射，
// 然後把門口、燈台、聖泉的位置強制清成地板。

import { TILE, SIZES, SizeK } from './config';
import type { Room, Dir4 } from './map';

export const T_FLOOR = '.', T_WALL = '#', T_BREAK = 'x', T_PIT = 'o';

const TEMPLATES: Record<SizeK, string[][]> = {
  S: [
    [
      '........',
      '........',
      '...C....',
      '........',
      '........',
      '........',
    ],
    [
      '........',
      '.#....#.',
      '...C....',
      '........',
      '.#....#.',
      '........',
    ],
    [
      '........',
      '.x....x.',
      '...C....',
      '.o....o.',
      '........',
      '........',
    ],
    [
      '........',
      '..#.....',
      '..C...x.',
      '..#...x.',
      '........',
      '........',
    ],
  ],
  M: [
    [
      '............',
      '............',
      '............',
      '.....C......',
      '............',
      '............',
      '............',
      '............',
    ],
    [
      '............',
      '..#......#..',
      '............',
      '.....C......',
      '............',
      '..#......#..',
      '............',
      '............',
    ],
    [
      '............',
      '.oo......oo.',
      '............',
      '.....C......',
      '....xx......',
      '............',
      '.oo......oo.',
      '............',
    ],
    [
      '............',
      '....###.....',
      '....#C#.....',
      '....x.x.....',
      '............',
      '..o......o..',
      '............',
      '............',
    ],
    [
      '............',
      '.x..x..x..x.',
      '............',
      '..x..C...x..',
      '............',
      '.x..x..x..x.',
      '............',
      '............',
    ],
  ],
  T: [
    [
      '........',
      '........',
      '........',
      '........',
      '........',
      '...C....',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
    ],
    [
      '........',
      '.#....#.',
      '........',
      '.#....#.',
      '........',
      '...C....',
      '........',
      '.#....#.',
      '........',
      '.#....#.',
      '........',
      '........',
    ],
    [
      '........',
      '........',
      '.oo..oo.',
      '........',
      '...C....',
      '........',
      '.oo..oo.',
      '........',
      '..x..x..',
      '........',
      '........',
      '........',
    ],
    [
      '........',
      '........',
      '..x..x..',
      '........',
      '........',
      '.#....#.',
      '........',
      '..#..#..',
      '...C....',
      '..#..#..',
      '........',
      '........',
    ],
  ],
  L: [
    [
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '........C.........',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................',
    ],
    [
      '..................',
      '..................',
      '..##........##....',
      '..##........##....',
      '..................',
      '..................',
      '.......x..x.......',
      '........C.........',
      '.......x..x.......',
      '..................',
      '..................',
      '..##........##....',
      '..##........##....',
      '..................',
      '..................',
      '..................',
    ],
    [
      '..................',
      '..................',
      '....x........x....',
      '..................',
      '.....ooo..ooo.....',
      '.....o......o.....',
      '.....o......o.....',
      '........C.........',
      '..................',
      '.....o......o.....',
      '.....o......o.....',
      '.....ooo..ooo.....',
      '..................',
      '....x........x....',
      '..................',
      '..................',
    ],
    [
      '..................',
      '..................',
      '.####..####..####.',
      '..................',
      '..................',
      '....x........x....',
      '..................',
      '........C.........',
      '..................',
      '....x........x....',
      '..................',
      '..................',
      '.####..####..####.',
      '..................',
      '..................',
      '..................',
    ],
    [
      '..................',
      '..o..........o....',
      '.....#....#.......',
      '..................',
      '..x............x..',
      '........oo........',
      '..................',
      '..#.....C.....#...',
      '..................',
      '........oo........',
      '..x............x..',
      '..................',
      '.....#....#.......',
      '..o..........o....',
      '..................',
      '..................',
    ],
  ],
};

/** 幫房間挑一個模板並鏡射，寫進 room.grid（牆內範圍）和 room.cx／cy（聖棺的格子座標，含牆） */
export function buildLayout(room: Room, rnd: () => number, plain = false) {
  const { w, h } = SIZES[room.size];
  const iw = w - 2, ih = h - 2;
  const list = TEMPLATES[room.size].filter(t => t.length === ih && t.every(r => r.length === iw));
  let rows = (plain ? list[0] : list[Math.floor(rnd() * list.length)]).slice();
  if (rnd() < 0.5) rows = rows.map(r => [...r].reverse().join(''));
  if (rnd() < 0.5) rows.reverse();

  const g = rows.map(r => [...r]);
  let cx = Math.floor(iw / 2), cy = Math.floor(ih / 2);
  for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) if (g[y][x] === 'C') { cx = x; cy = y; g[y][x] = T_FLOOR; }

  // 強制清空：四個方向門口各 2×2 格、左上角（燈台）、右上角（聖泉）
  const clear = (x: number, y: number) => { if (g[y] && g[y][x] !== undefined) g[y][x] = T_FLOOR; };
  const mx = iw / 2 - 1, my = ih / 2 - 1;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    clear(mx + i, j); clear(mx + i, ih - 1 - j);
    clear(j, my + i); clear(iw - 1 - j, my + i);
  }
  clear(0, 0); clear(1, 0); clear(0, 1);
  clear(iw - 1, 0); clear(iw - 2, 0); clear(iw - 1, 1);

  room.grid = g.map(r => r.join(''));
  room.cx = cx + 1; room.cy = cy + 1;
}

// ───────────── 查詢 ─────────────

/** 取格子（含牆的座標）。邊界以外和最外圈都算牆 */
export function tileAt(room: Room, tx: number, ty: number): string {
  const row = room.grid[ty - 1];
  if (!row) return T_WALL;
  return row[tx - 1] ?? T_WALL;
}
export function setTile(room: Room, tx: number, ty: number, ch: string) {
  const row = room.grid[ty - 1];
  if (!row || tx < 1 || tx > row.length) return;
  room.grid[ty - 1] = row.slice(0, tx - 1) + ch + row.slice(tx);
  ver++;
}
/** 聖棺中心的像素座標 */
export const coffinPx = (room: Room) => ({ x: room.cx * TILE + TILE / 2, y: room.cy * TILE + TILE / 2 });

/** 這個格子擋不擋路。fly = 會飛（坑擋不住） */
export const solid = (ch: string, fly: boolean) => ch === T_WALL || ch === T_BREAK || (ch === T_PIT && !fly);
/** 這個格子擋不擋子彈（坑不擋） */
export const blocksShot = (ch: string) => ch === T_WALL || ch === T_BREAK;

/** 半徑 r 的物體放在 (x, y) 會不會卡到東西 */
export function blocked(room: Room, x: number, y: number, r: number, fly = false): boolean {
  const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r - 0.01) / TILE);
  const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r - 0.01) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (solid(tileAt(room, tx, ty), fly)) return true;
  return false;
}

/** 把物體推出它卡到的格子：每個格子沿著陷入比較淺的那個軸推出去 */
export function pushOutTiles(room: Room, o: { x: number; y: number }, r: number, fly = false) {
  for (let pass = 0; pass < 2; pass++) {
    const x0 = Math.floor((o.x - r) / TILE), x1 = Math.floor((o.x + r) / TILE);
    const y0 = Math.floor((o.y - r) / TILE), y1 = Math.floor((o.y + r) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (!solid(tileAt(room, tx, ty), fly)) continue;
      const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
      const px = TILE / 2 + r - Math.abs(o.x - cx), py = TILE / 2 + r - Math.abs(o.y - cy);
      if (px <= 0 || py <= 0) continue;
      // 優先往「旁邊是空的」那個方向推，避免被推進隔壁的牆
      const sx = o.x >= cx ? 1 : -1, sy = o.y >= cy ? 1 : -1;
      const freeX = !solid(tileAt(room, tx + sx, ty), fly), freeY = !solid(tileAt(room, tx, ty + sy), fly);
      if ((px < py && freeX) || !freeY) o.x += sx * px; else o.y += sy * py;
    }
  }
}

/** 兩點之間走不走得過去（每 5 像素取樣）。shot = 用子彈的規則（坑不擋） */
export function clearLine(room: Room, x0: number, y0: number, x1: number, y1: number, r: number, fly: boolean, shot = false): boolean {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / 5));
  for (let i = 1; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
    if (shot) { if (blocksShot(tileAt(room, Math.floor(x / TILE), Math.floor(y / TILE)))) return false; }
    else if (blocked(room, x, y, r, fly)) return false;
  }
  return true;
}

/** 隨機找一格地板的中心，pred 回傳 true 才收。找不到就回傳聖棺下方 */
export function freeSpot(room: Room, pred: (x: number, y: number) => boolean, jitter = 4): { x: number; y: number } {
  const { w, h } = SIZES[room.size];
  let best = { x: room.cx * TILE + TILE / 2, y: (room.cy + 1) * TILE + TILE / 2 };
  for (let i = 0; i < 60; i++) {
    const tx = 1 + Math.floor(Math.random() * (w - 2)), ty = 1 + Math.floor(Math.random() * (h - 2));
    if (tileAt(room, tx, ty) !== T_FLOOR || (tx === room.cx && ty === room.cy)) continue;
    const x = tx * TILE + TILE / 2 + (Math.random() - 0.5) * jitter, y = ty * TILE + TILE / 2 + (Math.random() - 0.5) * jitter;
    best = { x, y };
    if (pred(x, y)) return best;
  }
  return best;
}

// ───────────── 尋路 ─────────────
// 從目標格往外做一次廣度優先搜尋，得到「每一格離目標幾步」。敵人每次往步數比較小的
// 鄰格走，就會繞過障礙物。八方向，斜走不能穿過牆角。結果依目標格快取。

let ver = 0; // 格局有變（東西被打壞、換房間）就加一，讓快取失效
export const bumpLayout = () => { ver++; };
const cache = new Map<string, Int16Array>();
let cacheVer = -1, cacheRoom = -1;
const N8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

function field(room: Room, tx: number, ty: number, fly: boolean): Int16Array {
  if (cacheVer !== ver || cacheRoom !== room.id) { cache.clear(); cacheVer = ver; cacheRoom = room.id; }
  const key = `${tx},${ty},${fly ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { w, h } = SIZES[room.size];
  const dist = new Int16Array(w * h).fill(-1);
  const pass = (x: number, y: number) => !solid(tileAt(room, x, y), fly) && !(x === room.cx && y === room.cy);
  const q: number[] = [tx + ty * w];
  dist[tx + ty * w] = 0; // 目標格本身就算走不進去（例如聖棺）也當起點
  for (let i = 0; i < q.length; i++) {
    const c = q[i], cx = c % w, cy = (c - cx) / w;
    for (const [dx, dy] of N8) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 1 || ny < 1 || nx > w - 2 || ny > h - 2 || dist[nx + ny * w] >= 0 || !pass(nx, ny)) continue;
      if (dx && dy && (!pass(cx + dx, cy) || !pass(cx, cy + dy)) && i > 0) continue; // 不切牆角
      dist[nx + ny * w] = dist[c] + 1;
      q.push(nx + ny * w);
    }
  }
  if (cache.size > 24) cache.clear();
  cache.set(key, dist);
  return dist;
}

/**
 * 從 (x, y) 要去 (gx, gy)，下一步該往哪個點走。走得到就回傳下一格的中心；
 * 已經在同一格、或完全走不到，就回傳目標本身。
 */
export function nextStep(room: Room, x: number, y: number, gx: number, gy: number, fly: boolean): { x: number; y: number } {
  const { w } = SIZES[room.size];
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  const dist = field(room, Math.floor(gx / TILE), Math.floor(gy / TILE), fly);
  const here = dist[tx + ty * w];
  if (here <= 0) return { x: gx, y: gy };
  let best = here, bx = tx, by = ty;
  const pass = (ax: number, ay: number) => dist[ax + ay * w] >= 0;
  for (const [dx, dy] of N8) {
    const nx = tx + dx, ny = ty + dy, d = dist[nx + ny * w];
    if (d < 0 || d >= best) continue;
    if (dx && dy && (!pass(tx + dx, ty) || !pass(tx, ty + dy))) continue;
    best = d; bx = nx; by = ny;
  }
  if (best === here) return { x: gx, y: gy };
  if (best === 0) return { x: gx, y: gy };
  return { x: bx * TILE + TILE / 2, y: by * TILE + TILE / 2 };
}

/** 門口內側那一格的方向（給其他模組判斷門在哪） */
export const DOOR_IN: Record<Dir4, [number, number]> = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] };
