// 機器人與模擬：用來比較攻擊範圍、房間大小等設定，不用靠手感。
// 主控台：__bot(true) 讓機器人接手目前這一局；__sim({...}) 在背景跑模擬，結果放在 __simOut。
//
// 機器人很單純：追最近的敵人（打聖棺的優先），進到攻擊距離就照拍子出 1-2-3 連段（或 1-2-重擊），
// 有攻擊快打到自己就按 B（疾行往反方向衝、持盾舉盾、殉身無敵）。
// 打完之後：撿蠟燭（缺血缺燭火才撿愛心、燭火），蠟燭夠就點燈，再抬棺走地圖預設的去向（不撿聖物、不洗聖物）。
// 主選單的「自動駕駛」就是開它（不開無敵）。

import { G, saint, cur, cpos, update, hooks, simRoom, threatened, pickWave, coffinMax, COFFIN_R } from './game';
import { EDEF, bodyR, SIZES, PLAYER_HP, type EType, type SizeK } from './config';
import { settings } from './settings';
import { beat, BEAT } from './beat';
import { setBot, endFrame } from './input';
import { snap8, DX, DY } from './view';
import { nextStep, blocked, tileCenter } from './layout';
import { beginSim, endSim, summary, ATK, type Tally } from './stats';
import { carryRoutes } from './map';

/**
 * style：rush＝看到就打；kite＝先繞著跑、把敵人聚成一團，攻擊範圍內有 gather 隻以上才出連段
 * （等太久還是會打，免得卡住）。kite 是在量「攻擊範圍能被利用到什麼程度」
 */
export const bot = { on: false, god: false, combo: '3' as '3' | '4', style: 'rush' as Style, gather: 3, defend: true };
/** coffin＝守在聖棺旁，只打靠近聖棺的（48 px 內），沒人就回到聖棺邊 */
type Style = 'rush' | 'kite' | 'coffin';
const st = { lastGrid: -1, wait: 0, idx: 0, bOff: 0, guard: 0, idle: 0, aCool: 0, prepT: 0 };
/** 連段每一下之後隔幾格再按：1-2-3 是 2,1,2；1-2-重擊 是 2,2,2 */
const GAPS = { 3: [2, 1, 2], 4: [2, 2, 2] };

/** 按一下 A：兩次之間隔 0.55 秒以上（遊戲要 A 的間隔夠長才算互動，不是連打） */
function pressA(): boolean {
  if (st.aCool > 0) return false;
  st.aCool = 33;
  return true;
}

/** 戰鬥以外：結算、地圖確認、聖物畫面，以及整備階段的撿東西、點燈、抬棺 */
function outside(): [number, boolean, boolean] {
  const none: [number, boolean, boolean] = [-1, false, false];
  if (G.mode === 'tut') return none;
  if (G.screen === 'map' && G.mapChoose && G.run) {
    // 地圖預設游標偏好「還沒去過的房間」，會一直回頭探上面的房間（看起來老往左上跑）。
    // 自動駕駛改成往最深的地方走：越深越好，一樣深挑近的，再來是沒去過的
    const run = G.run, routes = carryRoutes(run);
    let to = -1, bs = 1e9;
    for (const [id, path] of routes) {
      const r = run.rooms[id], s = -r.row * 1000 + path.length * 100 + (r.opened ? (r.lit ? 20 : 10) : 0);
      if (s < bs) { bs = s; to = id; }
    }
    if (to >= 0 && G.mapPick?.to !== to) G.mapPick = { to, path: routes.get(to)! };
  }
  if (G.screen === 'clear' || G.screen === 'map') return [-1, pressA(), false];
  if (G.screen === 'relics') return [-1, false, st.aCool <= 0 && (st.aCool = 33) > 0];
  if (G.screen !== 'play' || G.phase !== 'prep' || G.trans || G.finish) { st.prepT = 0; return none; }
  st.prepT++;
  const p = G.p, room = cur(), run = G.run!;
  const go = (x: number, y: number, near: number): [number, boolean, boolean] => {
    if (Math.hypot(x - p.x, y - p.y) <= near) return [-1, pressA(), false];
    const n = nextStep(room, p.x, p.y, x, y, false);
    return [snap8(n.x - p.x, n.y - p.y), false, false];
  };
  const stuck = st.prepT > 60 * 20; // 20 秒還沒弄完就直接去抬棺
  // 撿東西：走過去就撿到
  let best: { x: number; y: number } | null = null, bd = 1e9;
  if (!stuck) for (const it of room.items) {
    if (!(it.t === 'candle' || (it.t === 'heart' && run.hp < PLAYER_HP) || (it.t === 'flame' && run.coffin < coffinMax()))) continue;
    const d = Math.hypot(it.x - p.x, it.y - p.y);
    if (d < bd) { bd = d; best = it; }
  }
  if (best) { const n = nextStep(room, p.x, p.y, best.x, best.y, false); return [snap8(n.x - p.x, n.y - p.y), false, false]; }
  // 點燈：身上的蠟燭夠點完這間才去
  const unlit = room.lamps.filter((_, i) => !room.lampOn[i]);
  if (!stuck && unlit.length && run.candles >= unlit.length) {
    let lb = unlit[0], ld = 1e9;
    for (const t of unlit) { const q = tileCenter(t), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < ld) { ld = d; lb = t; } }
    const q = tileCenter(lb);
    return go(q.x, q.y + 10, 8);
  }
  // 抬棺：從聖棺上方或下方靠近（左右是蠟燭點和聖泉，站那裡會先互動到它們）
  const c = cpos(), up = p.y < c.y;
  return go(c.x, c.y + (up ? -1 : 1) * (COFFIN_R + 9), 5);
}

function brain(): [number, boolean, boolean] {
  if (st.aCool > 0) st.aCool--;
  if (G.screen !== 'play' || G.phase !== 'combat' || G.finish) return outside();
  const p = G.p, sd = saint();
  const live = G.enemies.filter(e => e.hp > 0 && e.st !== 'spawn');
  if (!live.length) return [-1, false, false];
  let tg = live[0], best = 1e9;
  for (const e of live) {
    // 打聖棺的、靠近聖棺的優先（自動駕駛不能只顧自己）
    const c = cpos(), nc = Math.hypot(e.x - c.x, e.y - c.y) < 44;
    const s = Math.hypot(e.x - p.x, e.y - p.y) - (e.aim === 'c' ? 24 : 0) - (nc ? 40 : 0);
    if (s < best) { best = s; tg = e; }
  }
  const dx = tg.x - p.x, dy = tg.y - p.y, d = Math.hypot(dx, dy);
  const toward = snap8(dx, dy);
  // 防守
  if (st.guard > 0) { st.guard--; return [toward, false, true]; }
  if (st.bOff > 0) st.bOff--;
  if (bot.defend && threatened() && st.bOff <= 0) {
    st.bOff = 6;
    if (sd.b === 'guard') { st.guard = 18; return [toward, false, true]; }
    if (p.dashCd <= 0) return [sd.b === 'dash' ? snap8(-dx, -dy) : toward, false, true];
  }
  // 照拍子出招
  const g = Math.floor(beat.t / BEAT.grid);
  const reach = sd.swings[1].reach * G.mods.reach + bodyR(tg.t);
  if (g !== st.lastGrid) {
    st.lastGrid = g;
    if (st.wait > 0) st.wait--;
    st.idle++;
    const crowd = live.filter(e => Math.hypot(e.x - p.x, e.y - p.y) <= sd.swings[3]!.reach * G.mods.reach + bodyR(e.t)).length;
    const ready = bot.style === 'rush' || p.step > 0 || crowd >= Math.min(bot.gather, live.length) || st.idle > 16;
    if (st.wait <= 0 && d <= reach && ready && (p.st === 'idle' || p.st === 'swing')) {
      st.idle = 0;
      if (p.step === 0 && p.st === 'idle') st.idx = 0;
      const gaps = GAPS[bot.combo];
      const next = [1, 2, bot.combo === '3' ? 3 : 4][st.idx % 3];
      st.wait = gaps[st.idx % 3]; st.idx++;
      // 往背後打的那一下（鞭子第 2 下）要背對目標
      return [sd.swings[next]?.side === 'back' ? (toward + 4) % 8 : toward, true, false];
    }
  }
  // kite：還沒聚夠就往遠離敵人的方向跑（避開牆）
  if (bot.style === 'kite' && p.st === 'idle' && p.step === 0 && d < reach * 1.6 && st.idle <= 16) {
    let bd = -1, bs = -1e9;
    for (let k = 0; k < 8; k++) {
      const nx = p.x + DX[k] * 12, ny = p.y + DY[k] * 12;
      if (blocked(cur(), nx, ny, 6)) continue;
      let s = 0; for (const e of live) s += Math.min(80, Math.hypot(e.x - nx, e.y - ny));
      if (s > bs) { bs = s; bd = k; }
    }
    return [bd, false, false];
  }
  // coffin：目標離聖棺遠就不追，回到聖棺邊（站在聖棺朝目標那一側）
  if (bot.style === 'coffin' && p.st === 'idle') {
    const c = cpos();
    const ranged = !EDEF[tg.t].reach && EDEF[tg.t].atk !== 'charge';
    if (!ranged && st.idle <= 16 && (Math.hypot(tg.x - c.x, tg.y - c.y) > 48 || d > 40)) {
      const k = Math.hypot(tg.x - c.x, tg.y - c.y) || 1;
      const gx = c.x + (tg.x - c.x) / k * 16, gy = c.y + (tg.y - c.y) / k * 16;
      if (Math.hypot(gx - p.x, gy - p.y) < 4) return [-1, false, false];
      const n = nextStep(cur(), p.x, p.y, gx, gy, false);
      return [snap8(n.x - p.x, n.y - p.y), false, false];
    }
  }
  // 走位：太遠就沿著尋路靠過去
  if (d > reach * 0.85 && p.st === 'idle') {
    const n = nextStep(cur(), p.x, p.y, tg.x, tg.y, false);
    return [snap8(n.x - p.x, n.y - p.y), false, false];
  }
  return [-1, false, false];
}

function tick() {
  if (!bot.on) return;
  if (bot.god && G.run) { G.run.hp = Math.max(G.run.hp, 99); G.run.coffin = Math.max(G.run.coffin, 99); }
  const [dir, a, b] = brain();
  setBot(true, dir, a, b);
}

export function setBotOn(on: boolean, god = false) {
  bot.on = on; bot.god = god;
  hooks.pre = on ? tick : undefined;
  if (!on) setBot(false);
}

// 主選單的「自動駕駛」開關
hooks.auto = (on: boolean) => { bot.combo = '3'; bot.style = 'rush'; bot.defend = true; setBotOn(on, false); };

// ───────────── 模擬 ─────────────

export interface SimCfg { saint: string; size: SizeK; reach: number }
export interface SimOpts { saints?: string[]; sizes?: SizeK[]; reach?: number[]; trials?: number; count?: number; doorShare?: number; depth?: number; combo?: '3' | '4'; style?: Style; defend?: boolean; gather?: number; maxT?: number }
export interface SimRow { cfg: SimCfg; rooms: number; timeouts: number; time: number; hurt: number; coffin: number; near: number; nn: number; hits: Record<string, { n: number; mean: number; many: number; miss: number }>; text: string[] }

const sleep = () => new Promise(r => setTimeout(r, 0));

/** 跑一間房，回傳有沒有在時限內打完 */
async function runRoom(cfg: SimCfg, types: EType[], maxT: number, doorShare: number): Promise<boolean> {
  simRoom(cfg.saint, cfg.size, types, cfg.reach, doorShare);
  st.lastGrid = -1; st.wait = 0; st.idx = 0; st.guard = 0; st.bOff = 0; st.idle = 0;
  let started = false;
  for (let f = 0; f < maxT * 60; f++) {
    update(1 / 60); endFrame();
    if (G.phase === 'combat') started = true;
    else if (started && G.phase === 'prep') return true;
    if (f % 600 === 599) await sleep();
  }
  return false;
}

/**
 * 每種設定組合各打 trials 間房。敵人組合每一輪先抽好，所有設定用同一份（比較才公平）。
 * 敵人一律 count 隻（種類照中房的預算抽），所以換大房間時數量不變、只是空間變大
 */
export async function runSim(o: SimOpts = {}): Promise<SimRow[]> {
  const saints = o.saints ?? ['dash', 'guard', 'ghost'], sizes = o.sizes ?? ['M'], reachs = o.reach ?? [1];
  const trials = o.trials ?? 6, depth = o.depth ?? 3, maxT = o.maxT ?? 90;
  bot.combo = o.combo ?? '3'; bot.style = o.style ?? 'rush'; bot.gather = o.gather ?? 3; bot.defend = o.defend ?? true;
  setBotOn(true, true);
  simRoom(saints[0], 'M', ['grunt']);
  const comps: EType[][] = [];
  // 實際玩的時候還有其他房間派來的援軍，所以一間房的總數會比單一波多：照 count 湊滿
  const count = o.count ?? 8;
  for (let i = 0; i < trials; i++) {
    const c: EType[] = [];
    while (c.length < count) c.push(...pickWave(SIZES.M.budget, depth, []));
    comps.push(c.slice(0, count));
  }
  const out: SimRow[] = [];
  const W = window as unknown as { __simProgress: string };
  for (const saint of saints) for (const size of sizes) for (const reach of reachs) {
    const cfg = { saint, size, reach };
    beginSim();
    let timeouts = 0;
    for (let i = 0; i < trials; i++) {
      W.__simProgress = `${saint} ${size} ×${reach} ${i + 1}/${trials}`;
      if (!await runRoom(cfg, comps[i], maxT, o.doorShare ?? 0.5)) timeouts++;
    }
    const t: Tally | undefined = endSim()[saint];
    const hits: SimRow['hits'] = {};
    for (const k of ATK) {
      const h = t?.atk[k]; if (!h) continue;
      const n = h.reduce((a, b) => a + b, 0); if (!n) continue;
      hits[k] = { n, mean: h.reduce((a, b, i) => a + b * i, 0) / n, many: (h[3] + h[4] + h[5]) / n, miss: h[0] / n };
    }
    const r = t?.rooms || 1;
    out.push({
      cfg, rooms: t?.rooms ?? 0, timeouts, time: (t?.time ?? 0) / r, hurt: (t?.hurt ?? 0) / r / 2, coffin: (t?.coffin ?? 0) / r / 2,
      near: t?.samples ? t.near / t.samples : 0, nn: t?.nnN ? t.nn / t.nnN / 16 : 0, hits, text: summary(t),
    });
  }
  setBotOn(false);
  W.__simProgress = 'done';
  return out;
}

