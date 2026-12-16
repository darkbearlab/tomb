// 戰鬥統計：用來檢討攻擊範圍、移動速度和房間大小。設定裡可以關（預設開），
// 數據存在手機上、跨場累積，設定裡的「查看統計」可以看摘要、清除。
// 機器人模擬（bot.ts）用另一份不存檔的計數，跑完再換回來。

import { settings } from './settings';

const KEY = 'tomb.stats.v1';
/** 攻擊的種類：連段 1～5、鞭子按住甩圈、持盾一閃、神蹟 */
export const ATK = ['1', '2', '3', '4', '5', 'spin', 'counter', 'miracle'] as const;
export type AtkK = typeof ATK[number];
export const ATK_NAME: Record<AtkK, string> = { 1: '第1下', 2: '第2下', 3: '終結', 4: '重擊', 5: '蓄力', spin: '甩圈', counter: '一閃', miracle: '神蹟' };
/** 打中幾隻的分布：索引 0～5，5 代表 5 隻以上 */
const HN = 6;

export interface Tally {
  atk: Partial<Record<AtkK, number[]>>;
  rooms: number; time: number; hurt: number; coffin: number; kills: number;
  near: number; nn: number; samples: number; nnN: number; // 身邊 2 格內幾隻、敵人彼此最近距離
}
const fresh = (): Tally => ({ atk: {}, rooms: 0, time: 0, hurt: 0, coffin: 0, kills: 0, near: 0, nn: 0, samples: 0, nnN: 0 });

/** 每位聖徒一份 */
type Book = Record<string, Tally>;
let book: Book = {};
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') book = s; } catch { /* 從空的開始 */ }

let sim: Book | null = null; // 模擬中：記到這裡、不存檔
const on = () => sim !== null || settings.stats;
const cur = () => sim ?? book;
const tally = (saint: string) => (cur()[saint] ??= fresh());
let dirty = false;
const save = () => { if (sim || !dirty) return; dirty = false; try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { /* 略過 */ } };

/** 一下攻擊打中了幾隻（0 也要記，揮空也是數據） */
export function recAtk(saint: string, k: AtkK, hits: number) {
  if (!on()) return;
  const h = (tally(saint).atk[k] ??= new Array(HN).fill(0));
  h[Math.min(HN - 1, hits)]++; dirty = true;
}
/** 每 0.25 秒取樣一次：玩家身邊 32 px 內幾隻、敵人和最近同伴的平均距離 */
export function recSample(saint: string, near: number, nn: number | null) {
  if (!on()) return;
  const t = tally(saint); t.samples++; t.near += near;
  if (nn !== null) { t.nnN++; t.nn += nn; }
}
/** 一間房打完 */
export function recRoom(saint: string, time: number, hurt: number, coffin: number, kills: number) {
  if (!on()) return;
  const t = tally(saint); t.rooms++; t.time += time; t.hurt += hurt; t.coffin += coffin; t.kills += kills;
  dirty = true; save();
}
export function clearStats() { book = {}; dirty = true; save(); }
export const statsBook = () => cur();

export function beginSim() { sim = {}; }
export function endSim(): Book { const b = sim ?? {}; sim = null; return b; }

const f1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
/** 摘要：一位聖徒幾行字。沒資料就回傳空陣列 */
export function summary(t: Tally | undefined): string[] {
  if (!t || (!t.rooms && !Object.keys(t.atk).length)) return [];
  const out: string[] = [];
  if (t.rooms) out.push(`${t.rooms} 間房　平均 ${f1(t.time / t.rooms)} 秒、${f1(t.kills / t.rooms)} 隻`, `每間受傷 ${f1(t.hurt / t.rooms / 2)} 心、聖棺 ${f1(t.coffin / t.rooms / 2)} 燭`);
  if (t.samples) out.push(`身邊 2 格內平均 ${f1(t.near / t.samples)} 隻` + (t.nnN ? `、敵人間距 ${f1(t.nn / t.nnN / 16)} 格` : ''));
  for (const k of ATK) {
    const h = t.atk[k]; if (!h) continue;
    const n = h.reduce((a, b) => a + b, 0); if (!n) continue;
    const mean = h.reduce((a, b, i) => a + b * i, 0) / n;
    const many = (h[3] + h[4] + h[5]) / n;
    out.push(`${ATK_NAME[k]}　${n} 下　平均中 ${f1(mean)}　揮空 ${Math.round(h[0] / n * 100)}%　中3+ ${Math.round(many * 100)}%`);
  }
  return out;
}
