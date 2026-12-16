// 聖物、聖人、聖棺的資料。名稱與數值都是 [佔位]。

/** 聖物會改動的數值。mul 類是倍率（1 = 不變），add 類是加減 */
export interface Mods {
  reach: number;    // mul：揮擊距離
  atkSpd: number;   // mul：攻擊速度
  move: number;     // mul：移動速度
  dashCd: number;   // mul：衝刺冷卻
  inv: number;      // mul：受傷後的無敵時間
  aura: number;     // mul：聖棺光環範圍
  bullet: number;   // add：子彈時間（秒）
  auraSlow: number; // add：光環內敵人的速度倍率（負的＝更慢）
  heavy: number;    // add：收尾、重擊、突刺的傷害
  need: number;     // add：神蹟充滿需要的精準 B 次數
  heal: number;     // add：愛心／燭火道具的回復量（半格）
}
const MUL: (keyof Mods)[] = ['reach', 'atkSpd', 'move', 'dashCd', 'inv', 'aura'];
export const baseMods = (): Mods => ({
  reach: 1, atkSpd: 1, move: 1, dashCd: 1, inv: 1, aura: 1, bullet: 0, auraSlow: 0, heavy: 0, need: 0, heal: 0,
});

export interface RelicDef {
  id: string;
  name: string;
  verse: string; // 未洗滌時只看得到這句經文，暗示洗滌後的效果
  key: keyof Mods;
  bless: number; blessText: string;
  curse: number; curseText: string; // 詛咒是祝福的反面
}

export const RELICS: RelicDef[] = [
  { id: 'nail', name: '聖釘', verse: '伸出你的手', key: 'reach', bless: 1.25, blessText: '揮擊距離 +25%', curse: 0.75, curseText: '揮擊距離 -25%' },
  { id: 'belt', name: '苦修者的腰帶', verse: '束上你的腰', key: 'atkSpd', bless: 1.2, blessText: '攻擊速度 +20%', curse: 0.8, curseText: '攻擊速度 -20%' },
  { id: 'sandal', name: '朝聖者的涼鞋', verse: '起來行走', key: 'move', bless: 1.15, blessText: '移動速度 +15%', curse: 0.85, curseText: '移動速度 -15%' },
  { id: 'shawl', name: '殉道者的披肩', verse: '不要回頭', key: 'dashCd', bless: 0.6, blessText: '衝刺冷卻 -40%', curse: 1.6, curseText: '衝刺冷卻 +60%' },
  { id: 'veil', name: '聖女的面紗', verse: '遮蓋我的臉', key: 'inv', bless: 1.5, blessText: '受傷後無敵時間 +50%', curse: 0.5, curseText: '受傷後無敵時間 -50%' },
  { id: 'lamp', name: '守夜人的提燈', verse: '光照在黑暗裡', key: 'aura', bless: 1.3, blessText: '聖棺光環範圍 +30%', curse: 0.7, curseText: '聖棺光環範圍 -30%' },
  { id: 'glass', name: '沙漏聖髑', verse: '時候還沒有到', key: 'bullet', bless: 1, blessText: '子彈時間 +1 秒', curse: -1, curseText: '子彈時間 -1 秒' },
  { id: 'chain', name: '隱修士的鎖鏈', verse: '捆綁那強壯的', key: 'auraSlow', bless: -0.2, blessText: '光環內的敵人更慢', curse: 0.2, curseText: '光環幾乎無法拖慢敵人' },
  { id: 'rod', name: '審判者的權杖', verse: '以鐵杖管轄', key: 'heavy', bless: 1, blessText: '收尾與重擊傷害 +1', curse: -1, curseText: '收尾與重擊傷害 -1' },
  { id: 'shell', name: '施洗者的貝殼', verse: '預備道路', key: 'need', bless: -1, blessText: '神蹟充能需求 -1', curse: 1, curseText: '神蹟充能需求 +1' },
  { id: 'cup', name: '慈悲者的聖杯', verse: '我的杯滿溢', key: 'heal', bless: 2, blessText: '愛心與燭火多回復一格', curse: -1, curseText: '愛心與燭火只回復半格' },
];
export const relicDef = (id: string) => RELICS.find(r => r.id === id)!;

export const MAX_RELICS = 5;
export interface Held { id: string; washed: boolean }

/** 把身上的聖物合成一組數值。未洗滌的算詛咒，洗滌過的算祝福 */
export function calcMods(held: Held[]): Mods {
  const m = baseMods();
  for (const h of held) {
    const d = relicDef(h.id);
    if (!d) continue;
    const v = h.washed ? d.bless : d.curse;
    if (MUL.includes(d.key)) m[d.key] *= v; else m[d.key] += v;
  }
  return m;
}

export const relicText = (h: Held) => {
  const d = relicDef(h.id);
  return h.washed ? d.blessText : `詛咒：${d.curseText}`;
};

// ───────────── 聖人 ─────────────
// 每位聖人掛自己的一組攻擊（swings）和 B 鍵種類（b）。戰鬥引擎只認這份定義，
// 之後要加新角色或新的攻擊方式，在這裡加一筆、必要時在 game.ts 的 B_KITS 加一種 B 就好。

/** 一下揮擊：dur 總長、hit 第幾秒判定、reach 距離、arc 弧度（≥6 是整圈）、dmg 傷害、kb 擊退 */
export interface Swing {
  dur: number; hit: number; reach: number; arc: number; dmg: number; kb: number;
  side?: 'back' | 'both'; // 打哪邊：沒寫是正面，back 是背後，both 是前後各一道
  lunge?: number;         // 出招頭 0.1 秒往前衝的速度（沒寫是 40）
}
export type Weapon = 'sword' | 'spear' | 'whip';
/** 連段表：1、2 普通；3 收尾；4 停頓後的重擊；5 蓄力突刺。索引 0 不用 */
export type SwingSet = [null, Swing, Swing, Swing, Swing, Swing];
export type BKind = 'dash' | 'guard' | 'ghost';

export interface SaintDef {
  id: string; name: string; type: string; lines: string[];
  b: BKind; bLabel: string;
  col: string;   // 色塊顏色
  speed: number; // 移動速度倍率
  swings: SwingSet;
  weapon: Weapon;
  spin?: Swing; // 長按蓄力時持續甩圈，每拍打一次（鞭子）
}

export const SAINTS: SaintDef[] = [
  {
    id: 'dash', name: '疾行的聖徒', type: '衝刺型', b: 'dash', bLabel: '衝刺', col: '#4a8fe0', speed: 1, weapon: 'spear',
    lines: ['B：衝刺，衝刺中無敵', '精準衝刺：子彈時間（敵人變慢）', '長矛：刺得遠但窄，收尾才橫掃。蓄力往前突進'],
    swings: [null,
      { dur: 0.28, hit: 0.09, reach: 34, arc: 0.55, dmg: 1, kb: 60 },
      { dur: 0.28, hit: 0.09, reach: 34, arc: 0.55, dmg: 1, kb: 60 },
      { dur: 0.46, hit: 0.14, reach: 32, arc: 3.2, dmg: 2, kb: 110 },
      { dur: 0.56, hit: 0.18, reach: 36, arc: 6.3, dmg: 3, kb: 130 },
      { dur: 0.4, hit: 0.1, reach: 50, arc: 0.45, dmg: 4, kb: 150, lunge: 220 }],
  },
  {
    id: 'guard', name: '持盾的聖徒', type: '防禦型', b: 'guard', bLabel: '防禦', col: '#d0a24a', speed: 0.92, weapon: 'sword',
    lines: ['B：按住舉盾，擋下正面的攻擊', '精準防禦：一閃（高傷害反擊）', '劍：慢而重、範圍小。擋重擊會被震開'],
    swings: [null,
      { dur: 0.34, hit: 0.12, reach: 20, arc: 1.6, dmg: 1, kb: 70 },
      { dur: 0.34, hit: 0.12, reach: 20, arc: 1.6, dmg: 2, kb: 70 },
      { dur: 0.5, hit: 0.16, reach: 30, arc: 2.8, dmg: 3, kb: 140 },
      { dur: 0.62, hit: 0.2, reach: 32, arc: 6.3, dmg: 4, kb: 150 },
      { dur: 0.42, hit: 0.1, reach: 44, arc: 0.8, dmg: 5, kb: 170 }],
  },
  {
    id: 'ghost', name: '殉身的聖徒', type: '無敵型', b: 'ghost', bLabel: '無敵', col: '#b060c8', speed: 1.05, weapon: 'whip',
    lines: ['B：短暫無敵，冷卻長，按空會露出破綻', '精準無敵：累積代幣，集滿 3 個進入強化型態', '鞭子：前後都打、範圍最大，但傷害低、幾乎不擊退。長按持續甩圈'],
    swings: [null,
      { dur: 0.26, hit: 0.1, reach: 32, arc: 1.2, dmg: 1, kb: 12 },
      { dur: 0.26, hit: 0.1, reach: 32, arc: 1.2, dmg: 1, kb: 12, side: 'back' },
      { dur: 0.4, hit: 0.13, reach: 32, arc: 1.2, dmg: 1, kb: 20, side: 'both' },
      { dur: 0.5, hit: 0.16, reach: 36, arc: 6.3, dmg: 1, kb: 20 },
      { dur: 0.36, hit: 0.1, reach: 40, arc: 6.3, dmg: 2, kb: 30 }],
    spin: { dur: 0, hit: 0, reach: 34, arc: 6.3, dmg: 1, kb: 0 },
  },
];
export const saintDef = (id: string) => SAINTS.find(x => x.id === id) ?? SAINTS[0];

/** B 鍵的數值 [佔位] */
export const BCFG = {
  guard: { move: 0.35, counterDmg: 4, counterReach: 40, breakStun: 0.6 },
  ghost: { time: 0.3, cd: 1.0, whiff: 0.3, tokens: 3, empTime: 7, empInv: 1.0, empMove: 1.25, empAtk: 1.35, empDmg: 1 },
};

// ───────────── 聖棺 ─────────────
// 光環越強，耐久越低。hp 以半格為單位。

export type AuraKind = 'slow' | 'burn' | 'mend';
export interface CoffinDef {
  id: string; name: string; saint: string; lines: string[];
  hp: number; aura: AuraKind; col: string;
  rank: number; // 位階（RANK 的索引）：決定佔據聖墓的殘黨有多強
}
export const COFFINS: CoffinDef[] = [
  {
    id: 'burn', name: '焚香聖棺', saint: '焚香的聖人', rank: 0, hp: 8, aura: 'burn', col: '#ff8a5a',
    lines: ['光環：範圍內的敵人持續受傷', '燭火 8 盞（耐久低）', '把敵人引到棺邊打'],
  },
  {
    id: 'mend', name: '慈愛聖棺', saint: '慈愛的聖人', rank: 1, hp: 10, aura: 'mend', col: '#8ae0a0',
    lines: ['光環：戰鬥中站在裡面緩慢回復愛心', '燭火 10 盞', '用血換時機'],
  },
  {
    id: 'slow', name: '靜默聖棺', saint: '靜默的聖人', rank: 2, hp: 12, aura: 'slow', col: '#ffdc8c',
    lines: ['光環：範圍內的敵人變慢', '燭火 12 盞（耐久高）', '控場，好守'],
  },
];
export const coffinDef = (id: string) => COFFINS.find(x => x.id === id) ?? COFFINS[0];

/** 光環的數值 [佔位] */
export const AURA = { slow: 0.7, burnEvery: 2.2, burnDmg: 1, mendEvery: 7 };
