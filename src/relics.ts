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

// ───────────── 聖人與聖棺（目前各只有一個）─────────────

export interface SaintDef { id: string; name: string; type: string; lines: string[] }
export const SAINTS: SaintDef[] = [
  {
    id: 'dash', name: '疾行的聖徒', type: '衝刺型',
    lines: ['B：衝刺', '精準衝刺：子彈時間', '預設神蹟：聖光（全場傷害與暈眩）'],
  },
];

export interface CoffinDef { id: string; name: string; saint: string; lines: string[] }
export const COFFINS: CoffinDef[] = [
  {
    id: 'slow', name: '靜默聖棺', saint: '靜默的聖徒',
    lines: ['棺中安息：靜默的聖徒', '光環：範圍內的敵人變慢', '燭火 6 盞'],
  },
];
