import { SIZES, SizeK, PLAYER_HP, COFFIN_HP } from './config';

export type Dir4 = 'n' | 'e' | 's' | 'w';
export const OPP: Record<Dir4, Dir4> = { n: 's', s: 'n', e: 'w', w: 'e' };

export interface Item { t: 'candle' | 'heart' | 'flame'; x: number; y: number }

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
}

export interface Run {
  v: 1;
  depth: number;
  breadth: number;
  rooms: Room[];
  cur: number;
  hp: number;
  coffin: number;
  candles: number;
  charge: number;
}

const rnd = Math.random;

export function newRun(depth: number, breadth: number): Run {
  const rooms: Room[] = [];
  const sizes: SizeK[] = ['S', 'M', 'M', 'T', 'L'];
  for (let r = 0; r < depth; r++)
    for (let c = 0; c < breadth; c++)
      rooms.push({
        id: r * breadth + c, row: r, col: c,
        size: sizes[Math.floor(rnd() * sizes.length)],
        doors: {}, opened: false, lit: false, looted: false, items: [],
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
  return { v: 1, depth, breadth, rooms, cur: start.id, hp: PLAYER_HP, coffin: COFFIN_HP, candles: 0, charge: 0 };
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
