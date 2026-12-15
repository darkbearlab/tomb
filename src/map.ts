import { SIZES, SizeK, PLAYER_HP, COFFIN_HP } from './config';
import { Held, coffinDef } from './relics';
import { buildLayout, roomTags } from './layout';
import { SIZES as SZ, WAVE as WV, type RTag } from './config';

export type Dir4 = 'n' | 'e' | 's' | 'w';
export const OPP: Record<Dir4, Dir4> = { n: 's', s: 'n', e: 'w', w: 'e' };

/** 地上的東西。聖物（relic）帶著它是哪一件、洗滌過沒有 */
export interface Item { t: 'candle' | 'heart' | 'flame' | 'relic'; x: number; y: number; id?: string; washed?: boolean }

export interface Room {
  id: number;
  row: number; // 深度 - 1
  col: number;
  size: SizeK;
  doors: Partial<Record<Dir4, number>>;
  opened: boolean;
  lit: boolean;
  looted: boolean;
  items: Item[];
  grid: string[]; // 牆內的格局，一列一個字串（格子種類見 layout.ts）
  cx: number; cy: number; // 聖棺所在的格子（含牆的座標）
  lamps: [number, number][]; // 蠟燭點所在的格子（含牆的座標），數量 = SIZES.cost
  lampOn: boolean[];         // 每個蠟燭點放了沒。全部放滿 lit 才會變 true
  fontAt: [number, number]; // 聖泉所在的格子（這間房有聖泉時才用得到）
  font: number; // 洗滌點（聖泉）：0 沒有、1 可用、2 已經用過
  tags: RTag[];   // 地形標籤，決定哪些敵人會出現、權重多少
  budget: number; // 這間房一波敵人的預算
}

export interface Run {
  v: 2;
  saintId: string;  // 操作的聖人
  coffinId: string; // 護送的聖棺
  relics: Held[]; // 身上的聖物，最多 MAX_RELICS 件
  depth: number;
  breadth: number;
  rooms: Room[];
  cur: number;
  hp: number;
  coffin: number;
  candles: number;
  charge: number;
  tokens: number; // 無敵型的代幣
  stats: Stat;    // 這一局累計的戰鬥數據
}

/** 戰鬥數據：每間房一份（打完結算用），整局再累計一份 */
export interface Stat { time: number; dmg: number; precise: number; kills: number; hurt: number; coffinHurt: number }
export const newStat = (): Stat => ({ time: 0, dmg: 0, precise: 0, kills: 0, hurt: 0, coffinHurt: 0 });

const rnd = Math.random;

export function newRun(depth: number, breadth: number, saintId = 'dash', coffinId = 'slow'): Run {
  const rooms: Room[] = [];
  const sizes: SizeK[] = ['S', 'M', 'M', 'T', 'L'];
  for (let r = 0; r < depth; r++)
    for (let c = 0; c < breadth; c++)
      rooms.push({
        id: r * breadth + c, row: r, col: c,
        size: sizes[Math.floor(rnd() * sizes.length)],
        doors: {}, opened: false, lit: false, looted: false, items: [], font: 0, grid: [], cx: 0, cy: 0, lamps: [], lampOn: [], fontAt: [1, 1], tags: [], budget: 0,
      });

  const at = (r: number, c: number) => rooms[r * breadth + c];
  const link = (a: Room, b: Room, d: Dir4) => { a.doors[d] = b.id; b.doors[OPP[d]] = a.id; };

  for (let r = 0; r < depth; r++)
    for (let c = 0; c < breadth; c++) {
      if (c + 1 < breadth && rnd() < 0.65) link(at(r, c), at(r, c + 1), 'e');
      // 往上（北）的門通往更深的房間
      if (r + 1 < depth && rnd() < 0.55) link(at(r, c), at(r + 1, c), 'n');
    }

  // 保證每個房間都走得到：把走不到的房間接到相鄰的可達房間
  const start = at(0, Math.floor(breadth / 2));
  for (;;) {
    const seen = new Set<number>([start.id]);
    const queue = [start];
    while (queue.length) {
      const a = queue.shift()!;
      for (const id of Object.values(a.doors)) if (!seen.has(id)) { seen.add(id); queue.push(rooms[id]); }
    }
    if (seen.size === rooms.length) break;
    const cand: [Room, Room, Dir4][] = [];
    for (const a of rooms) {
      if (!seen.has(a.id)) continue;
      if (a.col + 1 < breadth && !seen.has(at(a.row, a.col + 1).id)) cand.push([a, at(a.row, a.col + 1), 'e']);
      if (a.col > 0 && !seen.has(at(a.row, a.col - 1).id)) cand.push([a, at(a.row, a.col - 1), 'w']);
      if (a.row + 1 < depth && !seen.has(at(a.row + 1, a.col).id)) cand.push([a, at(a.row + 1, a.col), 'n']);
      if (a.row > 0 && !seen.has(at(a.row - 1, a.col).id)) cand.push([a, at(a.row - 1, a.col), 's']);
    }
    const [a, b, d] = cand[Math.floor(rnd() * cand.length)];
    link(a, b, d);
  }

  start.size = 'S';
  start.opened = true;
  for (const r of rooms) { buildLayout(r, rnd); tagRoom(r); }

  // 洗滌點：放在「不是往上走最短路線」的房間，鼓勵繞路探索。
  // 每兩層深度保證至少一個，起點沒有。
  for (let r = 0; r < depth; r += 2) {
    const band = rooms.filter(x => x.row >= r && x.row < r + 2 && x.id !== start.id);
    if (!band.length) continue;
    const side = band.filter(x => x.doors.n === undefined || Object.keys(x.doors).length === 1);
    const pool = side.length ? side : band;
    pool[Math.floor(rnd() * pool.length)].font = 1;
  }
  return { v: 2, saintId, coffinId, relics: [], depth, breadth, rooms, cur: start.id, hp: PLAYER_HP, coffin: coffinDef(coffinId).hp, candles: 0, charge: 0, tokens: 0, stats: newStat() };
}

/** 從 from 出發，只經過已開啟的房間，算出到各房間的距離，以及第一步要走的門 */
export function roomDistances(run: Run, from: number): Map<number, { d: number; first: Dir4 }> {
  const out = new Map<number, { d: number; first: Dir4 }>();
  const seen = new Set<number>([from]);
  const queue: { id: number; d: number; first: Dir4 | null }[] = [{ id: from, d: 0, first: null }];
  while (queue.length) {
    const cur = queue.shift()!;
    const room = run.rooms[cur.id];
    for (const dir of Object.keys(room.doors) as Dir4[]) {
      const id = room.doors[dir]!;
      if (seen.has(id) || !run.rooms[id].opened) continue;
      seen.add(id);
      const first = cur.first ?? dir;
      out.set(id, { d: cur.d + 1, first });
      queue.push({ id, d: cur.d + 1, first });
    }
  }
  return out;
}

/** 褻瀆 = Σ（已開啟但未點亮的房間 × 深度權重）[佔位公式] */
export function desecration(run: Run): number {
  let s = 0;
  for (const r of run.rooms) if (r.opened && !r.lit) s += 0.5 + 0.1 * (r.row + 1);
  return s;
}

export const roomPx = (room: Room) => ({ rw: SIZES[room.size].w * 16, rh: SIZES[room.size].h * 16 });

/** 幫房間貼上地形標籤、算出預算（開局時、以及讀到舊存檔缺這兩欄時用） */
export function tagRoom(r: Room) {
  r.tags = roomTags(r);
  r.budget = Math.round(SZ[r.size].budget + r.row * WV.depthBudget);
}
