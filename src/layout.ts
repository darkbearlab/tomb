// 房間格局：格子種類、手工模板、碰撞、尋路。
//
// 格子（模板裡的字元）：
//   .  地板
//   #  牆／柱：不能走、擋子彈、打不壞
//   x  可破壞物：不能走、擋子彈，玩家和敵人的攻擊、子彈都會打壞
//   o  坑：不能走，但子彈和會飛的敵人過得去
//   ~  岩漿：玩家可以走但會持續受傷；地面的敵人不會進去；子彈和會飛的敵人過得去
//   _  虛空：房間外面。和牆一樣不能走、擋子彈，但畫成房間外的黑色，用來挖出不規則形狀的房間
//   C  聖棺的位置（底下是地板）
//   L  蠟燭點的位置（底下是地板），可以畫好幾個。數量由房間大小決定（SIZES.cost），
//      畫不夠的自動補：第一個放離左上角最近、走得到的地板，其餘盡量離已經有的遠
//   F  聖泉的位置（底下是地板）。沒畫就自動放在離右上角最近、走得到的地板
//
// 模板只畫牆內的範圍，寬高是房間格數各減 2。進房間前會隨機左右、上下鏡射，
// 然後把能用的門口強制清成地板（哪些門能用見 templateDoors）。

import { TILE, SIZES, SizeK, type RTag, lampNeed } from './config';
import type { Room, Dir4 } from './map';

export const T_FLOOR = '.', T_WALL = '#', T_BREAK = 'x', T_PIT = 'o', T_LAVA = '~', T_VOID = '_';
/** 誰在走：true＝會飛的敵人、false＝地面的敵人、'player'＝玩家（可以踩岩漿） */
export type Mover = boolean | 'player';

export const TEMPLATES: Record<SizeK, string[][]> = {
  S: [
    [
      '.........',
      '.........',
      '.........',
      '....C....',
      '.........',
      '.........',
      '.........',
    ],
    [
      '.........',
      '.#.....#.',
      '.........',
      '....C....',
      '.........',
      '.#.....#.',
      '.........',
    ],
    [
      '.........',
      '.x.....x.',
      '.........',
      '.o..C..o.',
      '.o.....o.',
      '.........',
      '.........',
    ],
    [
      '.........',
      '..##.....',
      '.......x.',
      '..#.C..x.',
      '..#....x.',
      '.........',
      '.........',
    ],
    [ // 岩漿
      '.........',
      '.~.....~.',
      '.........',
      '....C....',
      '.........',
      '.~.....~.',
      '.........',
    ],
  ],
  M: [
    [
      '.............',
      '.............',
      '.............',
      '......C......',
      '.............',
      '.............',
      '.............',
    ],
    [
      '.............',
      '..#.......#..',
      '.............',
      '......C......',
      '..#.......#..',
      '.............',
      '.............',
    ],
    [
      '.............',
      '.oo.......oo.',
      '.............',
      '....xxC......',
      '.....x.......',
      '.oo.......oo.',
      '.............',
    ],
    [
      '.............',
      '....####.....',
      '....#.##.....',
      '....x.C......',
      '..o.......o..',
      '.............',
      '.............',
    ],
    [
      '.............',
      '.x..xx.xx..x.',
      '..x.......x..',
      '..x...C...x..',
      '.x..x...x..x.',
      '.............',
      '.............',
    ],
    [ // 岩漿
      '.............',
      '..~~.....~~..',
      '..~.......~..',
      '......C......',
      '..~.......~..',
      '..~~.....~~..',
      '.............',
    ],
    [ // 十字形（不規則形狀的示範）
      '___.......___',
      '___.......___',
      '.............',
      '......C......',
      '.............',
      '___.......___',
      '___.......___',
    ],
  ],
  T: [
    [
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
      '....C....',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
      '.........',
    ],
    [
      '.........',
      '.#.....#.',
      '.........',
      '.#.....#.',
      '.........',
      '.........',
      '....C....',
      '.#.....#.',
      '.#.....#.',
      '.........',
      '.#.....#.',
      '.........',
      '.........',
    ],
    [
      '.........',
      '.........',
      '.ooo.ooo.',
      '.........',
      '.........',
      '.........',
      '.oo.C.oo.',
      '.oo...oo.',
      '.........',
      '..x...x..',
      '.........',
      '.........',
      '.........',
    ],
    [
      '.........',
      '.........',
      '..xx.xx..',
      '.........',
      '.........',
      '.#.....#.',
      '.#..C..#.',
      '..#...#..',
      '..#...#..',
      '.........',
      '..##.##..',
      '.........',
      '.........',
    ],
    [ // 岩漿
      '.........',
      '.........',
      '.........',
      '~~~...~~~',
      '~~~...~~~',
      '.........',
      '....C....',
      '.........',
      '~~~...~~~',
      '~~~...~~~',
      '.........',
      '.........',
      '.........',
    ],
  ],
  L: [
    [
      '...................',
      '...................',
      '...................',
      '...................',
      '...................',
      '...................',
      '...................',
      '...................',
      '.........C.........',
      '...................',
      '...................',
      '...................',
      '...................',
      '...................',
      '...................',
      '...................',
      '...................',
    ],
    [
      '...................',
      '...................',
      '..##.........##....',
      '..##........###....',
      '...................',
      '...................',
      '.......x...x.......',
      '...................',
      '.......x.C.x.......',
      '.......x...x.......',
      '...................',
      '...#.........#.....',
      '..##........###....',
      '..##.........##....',
      '...................',
      '...................',
      '...................',
    ],
    [
      '...................',
      '...................',
      '....x.........x....',
      '...................',
      '.....oooo.oooo.....',
      '.....ooo...ooo.....',
      '.....oo.....oo.....',
      '.....o.......o.....',
      '.........C.........',
      '.....o.......o.....',
      '.....oo.....oo.....',
      '.....ooo...ooo.....',
      '.....oooo.oooo.....',
      '...................',
      '....x.........x....',
      '...................',
      '...................',
    ],
    [
      '...................',
      '...................',
      '.####..#####..####.',
      '...................',
      '...................',
      '....x.........x....',
      '...................',
      '...................',
      '.........C.........',
      '....x.........x....',
      '....x.........x....',
      '...................',
      '...................',
      '.####..#####..####.',
      '...................',
      '...................',
      '...................',
    ],
    [
      '...................',
      '..o...........o....',
      '.....#....##.......',
      '...................',
      '..x.............x..',
      '........ooo........',
      '.........o.........',
      '..#............#...',
      '..#......C.....#...',
      '.........o.........',
      '..x.....ooo.....x..',
      '..x.............x..',
      '...................',
      '.....#....##.......',
      '..o...........o....',
      '...................',
      '...................',
    ],
    [ // 岩漿
      '...................',
      '...................',
      '...~~~~~...~~~~~...',
      '...~~.........~~...',
      '...~...........~...',
      '...................',
      '......x.....x......',
      '...................',
      '.........C.........',
      '...................',
      '......x.....x......',
      '...................',
      '...~...........~...',
      '...~~.........~~...',
      '...~~~~~...~~~~~...',
      '...................',
      '...................',
    ],
  ],
};

/** 模板可以用的字元 */
export const TILE_CHARS = [T_FLOOR, T_WALL, T_BREAK, T_PIT, T_LAVA, T_VOID, 'C', 'L', 'F'];

/** 檢查一份模板：大小對不對、字元認不認得、聖棺是不是剛好一個。沒問題回傳空字串 */
export function templateError(size: SizeK, rows: unknown): string {
  const { w, h } = SIZES[size];
  if (!Array.isArray(rows) || rows.length !== h - 2) return `要有 ${h - 2} 列`;
  let coffins = 0, lamps = 0, fonts = 0;
  for (const r of rows) {
    if (typeof r !== 'string' || r.length !== w - 2) return `每列要有 ${w - 2} 格`;
    for (const ch of r) { if (!TILE_CHARS.includes(ch)) return `不認得的字元「${ch}」`; if (ch === 'C') coffins++; if (ch === 'L') lamps++; if (ch === 'F') fonts++; }
  }
  if (lamps > SIZES[size].cost) return `蠟燭點最多 ${SIZES[size].cost} 個（現在 ${lamps} 個）`;
  if (fonts > 1) return '聖泉最多一個';
  return coffins === 1 ? '' : `聖棺要剛好一個（現在 ${coffins} 個）`;
}

/** 四個方向門口內側各 3×2 格（三格寬、兩格深）（牆內座標）。進房間前一定會被清成地板 */
export function doorCells(iw: number, ih: number): Record<Dir4, [number, number][]> {
  const out: Record<Dir4, [number, number][]> = { n: [], s: [], w: [], e: [] };
  const mx = (iw - 1) / 2 - 1, my = (ih - 1) / 2 - 1; // 寬高是單數：門口三格寬、兩格深，以正中間那格為中心
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    out.n.push([mx + i, j]); out.s.push([mx + i, ih - 1 - j]);
    out.w.push([j, my + i]); out.e.push([iw - 1 - j, my + i]);
  }
  return out;
}
export const forcedClear = (iw: number, ih: number) => Object.values(doorCells(iw, ih)).flat();

/** 從 (sx, sy) 出發，用走的到得了哪些格子（地板和可破壞物；牆內座標，鍵是 "x,y"） */
export function reach(g: string[], sx: number, sy: number): Set<string> {
  const ok = (x: number, y: number) => g[y]?.[x] === T_FLOOR || g[y]?.[x] === T_BREAK;
  const seen = new Set<string>([`${sx},${sy}`]), q: [number, number][] = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${x + dx},${y + dy}`;
      if (ok(x + dx, y + dy) && !seen.has(k)) { seen.add(k); q.push([x + dx, y + dy]); }
    }
  }
  return seen;
}

/** 蠟燭點（往左）和聖泉（往右）依序試的格子，相對聖棺（dx 是往外的距離）。都放不下才放到聖棺上方／下方 */
const SLOTS: [number, number][] = [[2, 0], [3, 0], [2, -1], [3, -1], [2, 1], [3, 1], [4, 0], [4, -1], [4, 1]];
/** 燭台和聖泉離聖棺多遠（格，直線距離）：在這一圈裡挑彼此離最遠的格子 */
const RING = { min: 2, max: 3.7 }; // 格；2026-12-17 一格從 16 改 20 px，照像素距離換算（原本 2.5～4.6）
/**
 * 幫房間決定蠟燭點和聖泉放哪一格（2026-12-17 改）：散在聖棺周圍一圈，彼此盡量拉開，免得光圈疊在一起、看起來擋路。
 * 第一個燭台偏左；之後每一個都挑離已選的點最遠的格子，聖泉最後放。只挑走得到的地板。
 * 這一圈放不下時才退回舊做法（緊貼聖棺左右）。模板裡畫的 L、F 不使用。結果只看格局和聖棺位置，所以讀檔時重算也一樣
 */
export function placeFixtures(room: Room) {
  const g = room.grid.map(r => [...r]), ih = g.length, iw = g[0].length;
  const cx = room.cx - 1, cy = room.cy - 1, need = lampNeed(room.size, room.row);
  const doors = new Set(forcedClear(iw, ih).map(p => p.join()));
  const clear = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < iw && y < ih) g[y][x] = T_FLOOR; };
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) clear(cx + dx, cy + dy);
  const ok = reach(g.map(r => r.join('')), cx, cy);
  const used = new Set<string>([`${cx},${cy}`]);
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < iw && y < ih && !doors.has(`${x},${y}`) && !used.has(`${x},${y}`);
  const ring: [number, number][] = [];
  for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d >= RING.min && d <= RING.max && g[y][x] === T_FLOOR && ok.has(`${x},${y}`) && !doors.has(`${x},${y}`)) ring.push([x, y]);
  }
  const chosen: [number, number][] = [];
  const pick = (first: boolean): [number, number] | null => {
    let best: [number, number] | null = null, bs = -1e9;
    for (const [x, y] of ring) {
      if (!free(x, y)) continue;
      const sep = chosen.length ? Math.min(...chosen.map(([a, b]) => Math.hypot(x - a, y - b))) : 0;
      // 第一個偏左、靠近圈的中段；之後以拉開距離為主
      const s = first ? -(x - cx) * 2 - Math.abs(y - cy) - Math.abs(Math.hypot(x - cx, y - cy) - 2.8) : sep * 10 - Math.abs(Math.hypot(x - cx, y - cy) - 2.8);
      if (s > bs) { bs = s; best = [x, y]; }
    }
    if (best) { used.add(best.join()); chosen.push(best); }
    return best;
  };
  const lamps: [number, number][] = [];
  for (let i = 0; i < need; i++) { const t = pick(i === 0); if (!t) break; lamps.push(t); }
  let font = pick(false);
  // 放不下的退回舊做法：貼著聖棺左右排
  const take = (cands: [number, number][], n: number) => {
    const out: [number, number][] = [];
    for (const [x, y] of cands) { if (out.length >= n) break; if (free(x, y)) { used.add(`${x},${y}`); out.push([x, y]); } }
    return out;
  };
  const side = (k: number) => SLOTS.map(([dx, dy]) => [cx + k * dx, cy + dy] as [number, number]);
  const extra: [number, number][] = [];
  if (lamps.length < need) for (const t of take([...side(-1), [cx, cy - 2], [cx - 1, cy - 2], [cx + 1, cy - 2], ...side(1)], need - lamps.length)) { lamps.push(t); extra.push(t); }
  if (!font) { font = take([...side(1), [cx, cy + 2], [cx, cy - 2], ...side(-1)], 1)[0] ?? [cx + 1, cy + 1]; extra.push(font); }
  for (const [x, y] of extra) { clear(x, y); clear(x + Math.sign(cx - x), y); }
  room.grid = g.map(r => r.join(''));
  room.lamps = lamps.map(([x, y]) => [x + 1, y + 1] as [number, number]);
  room.fontAt = [font[0] + 1, font[1] + 1];
  if (!Array.isArray(room.lampOn) || room.lampOn.length !== room.lamps.length) room.lampOn = room.lamps.map(() => !!room.lit);
}
/** 格子（含牆座標）中心的像素位置 */
export const tileCenter = (t: [number, number]) => ({ x: t[0] * TILE + TILE / 2, y: t[1] * TILE + TILE / 2 });

/**
 * 這份模板哪幾邊的門能用。一邊的門不能用的情況有兩種：
 *   1. 門口內側 3×2 格全部畫成虛空（設計者明講這邊沒有門）
 *   2. 就算把門口清成地板，也走不到聖棺
 * 能用的門口會被清成地板；不能用的維持原樣，地圖也不會把這份模板配給那一邊有門的房間。
 */
export function templateDoors(rows: string[]): Dir4[] {
  const ih = rows.length, iw = rows[0].length;
  const cells = doorCells(iw, ih);
  const dirs = (Object.keys(cells) as Dir4[]).filter(d => !cells[d].every(([x, y]) => rows[y][x] === T_VOID));
  const g = rows.map(r => [...r]);
  let cx = 0, cy = 0;
  for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) {
    if (g[y][x] === 'C') { cx = x; cy = y; }
    if ('CLF'.includes(g[y][x])) g[y][x] = T_FLOOR;
  }
  for (const d of dirs) for (const [x, y] of cells[d]) g[y][x] = T_FLOOR;
  const ok = reach(g.map(r => r.join('')), cx, cy);
  return dirs.filter(d => cells[d].some(p => ok.has(p.join())));
}

/** 把一份模板（不再鏡射）套到房間上：寫進 room.grid（牆內範圍）、聖棺、燈台、聖泉的格子座標（含牆） */
export function applyTemplate(room: Room, rows: string[]) {
  const { w, h } = SIZES[room.size];
  const iw = w - 2, ih = h - 2;
  const g = rows.map(r => [...r]);
  let cx = Math.floor(iw / 2), cy = Math.floor(ih / 2);
  const lamps: [number, number][] = []; let font: [number, number] | undefined;
  for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) {
    const ch = g[y][x];
    if (ch === 'C') { cx = x; cy = y; } else if (ch === 'L') lamps.push([x + 1, y + 1]); else if (ch === 'F') font = [x + 1, y + 1]; else continue;
    g[y][x] = T_FLOOR;
  }
  const cells = doorCells(iw, ih);
  for (const d of templateDoors(rows)) for (const [x, y] of cells[d]) g[y][x] = T_FLOOR;
  room.grid = g.map(r => r.join(''));
  room.cx = cx + 1; room.cy = cy + 1;
  room.lamps = lamps; (room as Partial<Room>).fontAt = font; (room as Partial<Room>).lampOn = undefined;
  placeFixtures(room);
}

// 編輯器存在這台電腦上的模板。勾了「加入遊戲抽選」的會和內建模板一起被抽到
export interface SavedTemplate { id: string; name: string; size: SizeK; rows: string[]; use: boolean }
export const TEMPLATE_KEY = 'tomb.templates.v1';
export function loadSavedTemplates(): SavedTemplate[] {
  try {
    const list = JSON.parse(localStorage.getItem(TEMPLATE_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(t => t && t.size in SIZES && !templateError(t.size, t.rows)) : [];
  } catch { return []; }
}
const custom = loadSavedTemplates().filter(t => t.use);

const flipX = (rows: string[]) => rows.map(r => [...r].reverse().join(''));
const flipY = (rows: string[]) => [...rows].reverse();

/**
 * 幫房間挑一個模板並鏡射。只挑「能用的門涵蓋這間房實際有的門」的模板和鏡射方向，
 * 所以缺門的不規則模板（L 形、死巷）只會出現在門對得上的房間。第一個內建模板四邊都通，一定挑得到。
 */
export function buildLayout(room: Room, rnd: () => number, plain = false) {
  const list = [...TEMPLATES[room.size], ...custom.filter(t => t.size === room.size && t.rows.length === SIZES[room.size].h - 2 && t.rows[0]?.length === SIZES[room.size].w - 2).map(t => t.rows)]
    .filter(t => !templateError(room.size, t));
  const need = Object.keys(room.doors) as Dir4[];
  const fits = (rows: string[]) => { const open = templateDoors(rows); return need.every(d => open.includes(d)); };
  const options = (plain ? [list[0]] : list)
    .map(t => [t, flipX(t), flipY(t), flipY(flipX(t))].filter(fits))
    .filter(v => v.length);
  const variants = options.length ? options[Math.floor(rnd() * options.length)] : [list[0]];
  applyTemplate(room, variants[Math.floor(rnd() * variants.length)]);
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
export const solid = (ch: string, fly: Mover) => ch === T_WALL || ch === T_VOID || ch === T_BREAK || (ch === T_PIT && fly !== true) || (ch === T_LAVA && fly === false);
/** 這個格子擋不擋子彈（坑不擋） */
export const blocksShot = (ch: string) => ch === T_WALL || ch === T_VOID || ch === T_BREAK;

/** 半徑 r 的圓形物體放在 (x, y) 會不會卡到東西 */
export function blocked(room: Room, x: number, y: number, r: number, fly: Mover = false): boolean {
  const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r) / TILE);
  const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (!solid(tileAt(room, tx, ty), fly)) continue;
    const lx = tx * TILE, ly = ty * TILE;
    const nx = Math.min(lx + TILE, Math.max(lx, x)), ny = Math.min(ly + TILE, Math.max(ly, y));
    if (Math.hypot(x - nx, y - ny) < r) return true;
  }
  return false;
}

/**
 * 把物體推出它卡到的格子。物體當成圓形：找格子上離圓心最近的點，沿著那個方向推出去。
 * 用圓形的好處是轉角會自然滑過去，身體和通道一樣寬時也擠得進去
 * （用方形的話，位置只要偏一個像素就會被牆角頂住、永遠進不去）。
 */
export function pushOutTiles(room: Room, o: { x: number; y: number }, r: number, fly: Mover = false) {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    const x0 = Math.floor((o.x - r) / TILE), x1 = Math.floor((o.x + r) / TILE);
    const y0 = Math.floor((o.y - r) / TILE), y1 = Math.floor((o.y + r) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (!solid(tileAt(room, tx, ty), fly)) continue;
      const lx = tx * TILE, ly = ty * TILE;
      const nx = Math.min(lx + TILE, Math.max(lx, o.x)), ny = Math.min(ly + TILE, Math.max(ly, o.y));
      const dx = o.x - nx, dy = o.y - ny, d = Math.hypot(dx, dy);
      if (d >= r) continue;
      if (d > 0.001) { o.x += dx / d * (r - d); o.y += dy / d * (r - d); }
      else {
        // 圓心在格子裡面：往最近、而且旁邊是空的那一邊推出去
        const cx = lx + TILE / 2, cy = ly + TILE / 2;
        const sx = o.x >= cx ? 1 : -1, sy = o.y >= cy ? 1 : -1;
        const px = TILE / 2 - Math.abs(o.x - cx) + r, py = TILE / 2 - Math.abs(o.y - cy) + r;
        const freeX = !solid(tileAt(room, tx + sx, ty), fly), freeY = !solid(tileAt(room, tx, ty + sy), fly);
        if ((px < py && freeX) || !freeY) o.x += sx * px; else o.y += sy * py;
      }
      moved = true;
    }
    if (!moved) break;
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
  if (here === 0) return { x: gx, y: gy };
  const pass = (ax: number, ay: number) => dist[ax + ay * w] >= 0;
  // 還沒完全走進這一格（身體偏在格子邊上）就先對準這一格的中心，免得斜著切過牆角
  const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
  let best = here < 0 ? 1e9 : here, bx = -1, by = -1, bd = 1e9;
  for (const [dx, dy] of N8) {
    const nx = tx + dx, ny = ty + dy, d = dist[nx + ny * w];
    if (d < 0 || d > best) continue;
    if (dx && dy && (!pass(tx + dx, ty) || !pass(tx, ty + dy))) continue;
    // 步數一樣的鄰格有好幾個時，挑直線距離離目標最近的，路線才自然
    const e = Math.hypot(nx * TILE + TILE / 2 - gx, ny * TILE + TILE / 2 - gy);
    if (d < best || e < bd) { if (d === here) continue; best = d; bx = nx; by = ny; bd = e; }
  }
  if (bx < 0) return here < 0 ? { x: cx, y: cy } : { x: gx, y: gy };
  if (best === 0) return { x: gx, y: gy };
  // 要斜走時，先確定自己離這一格中心夠近，不然身體會卡到牆角
  if (bx !== tx && by !== ty && (Math.abs(x - cx) > 3 || Math.abs(y - cy) > 3)) {
    const sideBlocked = !pass(tx + (bx - tx), ty + 0) || !pass(tx, ty + (by - ty));
    if (sideBlocked) return { x: cx, y: cy };
  }
  return { x: bx * TILE + TILE / 2, y: by * TILE + TILE / 2 };
}

/** 依大小和格局內容貼地形標籤 */
export function roomTags(room: Room): RTag[] {
  const all = room.grid.join('');
  const n = (ch: string) => all.split(ch).length - 1;
  const tags: RTag[] = [];
  if (room.size === 'S') tags.push('tight');
  if (room.size === 'L') tags.push('vast');
  if (n(T_PIT) >= 4) tags.push('pits');
  if (n(T_BREAK) >= 3) tags.push('cover');
  if (n(T_WALL) >= 6) tags.push('walled');
  if (n(T_LAVA) >= 3) tags.push('lava');
  if (n(T_PIT) + n(T_BREAK) + n(T_WALL) + n(T_LAVA) <= 4) tags.push('open');
  return tags;
}

/** 門口內側那一格的方向（給其他模組判斷門在哪） */
export const DOOR_IN: Record<Dir4, [number, number]> = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] };
