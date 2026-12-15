// 所有可調的數值集中在這裡。標 [佔位] 的是還沒定案的暫定值。

export const TILE = 16;

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => {
  const v = Number(q.get(k));
  return q.has(k) && Number.isFinite(v) && v > 0 ? Math.floor(v) : d;
};

/** 一局的深度（定案 13）。測試可用 ?depth=3 縮短 */
export const DEPTH = num('depth', 13);
/** 每一層深度的房間數 [佔位]，第一切片固定 3 */
export const BREADTH = num('breadth', 3);

/**
 * 像素預算：螢幕寬 225 個遊戲像素。螢幕上方有一塊 225×160（14×10 格）的「熱區」，
 * 位置和比例對應 GBA SP 的螢幕（GBA 是 240×160）。熱區不是視窗、不裁切畫面，
 * 它是擺放優先度的原則：重要的東西放熱區裡，鏡頭讓玩家留在熱區裡。
 * 全遊戲（世界和介面）用同一個倍率：一個像素 = round(螢幕實體寬 / 225) 個實體像素。
 * iPhone 11 Pro 剛好 5 倍。
 */
export const VIEW_W = 225;
export const VIEW_H = 160;

/** 攝影機：玩家走到離熱區邊緣這麼多像素以內，鏡頭才開始跟隨 */
/** marginX 是左右、margin 是上下。左右螢幕比較窄，所以早一點開始跟，前方才看得到東西 */
export const CAM = { margin: 28, marginX: 64, ease: 8 };

export type SizeK = 'S' | 'M' | 'T' | 'L';
/**
 * 房間大小：格數（含牆）、點燈要的蠟燭數、生怪基數 [佔位]。
 * 長寬都用偶數，2 格寬的門才會對齊格線。比熱區大的房間照樣整間畫出來，
 * 只是鏡頭會跟著玩家稍微移動。
 */
// budget：這間房一波敵人的預算（每種敵人有自己的 cost，抽到預算用完為止）
export const SIZES: Record<SizeK, { w: number; h: number; cost: number; base: number; budget: number }> = {
  S: { w: 10, h: 8, cost: 1, base: 2, budget: 6 },  // 小：在熱區裡置中
  M: { w: 14, h: 10, cost: 2, base: 3, budget: 9 }, // 中：剛好等於熱區
  T: { w: 10, h: 14, cost: 2, base: 3, budget: 9 }, // 直長：往熱區下方延伸
  L: { w: 20, h: 18, cost: 3, base: 5, budget: 14 }, // 大：比螢幕還寬，鏡頭左右上下都會跟著玩家移動
};

// 生命以「半格」為單位
export const PLAYER_HP = 10; // 5 顆愛心
export const COFFIN_HP = 12; // 6 盞燭火
export const HEAL = 2; // 愛心／燭火道具各補一格

export const PLAYER = {
  speed: 62,
  radius: 5,
  dashSpeed: 190, // × dashTime ≈ 27 像素，不到兩格
  dashTime: 0.14,
  dashCd: 0.45,
  hurtInv: 0.9,
  bulletTime: 2.2,
  bulletScale: 0.25,
};

/** 連段：1、2 普通；3 收尾；4 停頓後的重擊；5 蓄力突刺 */
export const SWINGS = [
  null,
  { dur: 0.28, hit: 0.09, reach: 24, arc: 1.9, dmg: 1, kb: 40 },
  { dur: 0.28, hit: 0.09, reach: 24, arc: 1.9, dmg: 1, kb: 40 },
  { dur: 0.42, hit: 0.12, reach: 28, arc: 2.6, dmg: 2, kb: 110 },
  { dur: 0.52, hit: 0.16, reach: 30, arc: 6.3, dmg: 3, kb: 130 },
  { dur: 0.36, hit: 0.08, reach: 46, arc: 0.7, dmg: 4, kb: 150 },
] as const;

export const COMBO = {
  buffer: 0.13, // 輸入緩衝
  chain: 0.3, // 揮完後多久內再按算連段
  delayEnd: 0.7, // 第二下後停頓到這個時間內按 → 重擊
  cancel: 0.6, // 揮到動作的幾成可以接下一下
  holdToCharge: 0.3,
  chargeFull: 0.45,
};

/** 精準 B：敵人預告的最後 window 秒內按下就算；子彈則是飛到 projDist 像素內 */
export const PRECISE = { window: 0.26, projDist: 22 };

export const MIRACLE_NEED = 3; // 幾次精準 B 充滿 [佔位]
export const AURA_R = 40;
export const AURA_SLOW = 0.7;

export type EType = 'grunt' | 'defiler' | 'spitter' | 'bat';
/** 敵人標籤：描述這隻敵人是什麼類型（給抽選規則、聖物、之後的星星難度用） */
export type ETag = 'melee' | 'ranged' | 'heavy' | 'light' | 'flyer';
/**
 * 房間標籤：描述這間房的地形。開局時依大小和格局自動貼上（layout.ts 的 roomTags）。
 * tight 小房間／vast 大房間／open 幾乎沒障礙／walled 牆柱多／cover 有可破壞的掩體／pits 有坑
 */
export type RTag = 'tight' | 'vast' | 'open' | 'walled' | 'cover' | 'pits';
export const EDEF: Record<EType, {
  hp: number; spd: number; r: number; wind: number; rec: number; reach: number; wid: number;
  dmg: number; thP: number; thC: number; col: string; minDepth: number; weight: number; armor: boolean;
  fly: boolean;  // 會飛：坑擋不住
  near: number;  // 遠程：目標比這個近就後退（0 = 不後退）
  far: number;   // 遠程：目標比這個遠就靠近
  shot: number;  // 遠程：子彈飛幾秒後消失（0 = 近戰）
  // ── 抽選用 ──
  cost: number;  // 佔一波預算多少
  tags: ETag[];
  needs: RTag[]; // 房間要有這些標籤才會出現
  avoid: RTag[]; // 房間有其中任何一個標籤就不會出現
  likes: Partial<Record<RTag, number>>; // 房間有這個標籤時，權重乘上這個數
}> = {
  // 偏好玩家的近戰
  grunt: { hp: 5, spd: 24, r: 6, wind: 0.95, rec: 1.0, reach: 24, wid: 16, dmg: 1, thP: 10, thC: 0, col: '#c0504a', minDepth: 1, weight: 3, armor: false, fly: false, near: 0, far: 0, shot: 0, cost: 2, tags: ['melee', 'light'], needs: [], avoid: [], likes: { tight: 1.5 } },
  // 偏好聖棺的重型
  defiler: { hp: 8, spd: 15, r: 8, wind: 1.4, rec: 1.45, reach: 26, wid: 20, dmg: 2, thP: 0, thC: 10, col: '#8a4fa8', minDepth: 2, weight: 2, armor: true, fly: false, near: 0, far: 0, shot: 0, cost: 4, tags: ['melee', 'heavy'], needs: [], avoid: ['tight'], likes: { open: 1.5 } },
  // 遠程，偏好玩家
  spitter: { hp: 4, spd: 19, r: 5, wind: 1.15, rec: 1.8, reach: 0, wid: 0, dmg: 1, thP: 8, thC: 3, col: '#4f9a6a', minDepth: 3, weight: 2, armor: false, fly: false, near: 36, far: 100, shot: 9, cost: 3, tags: ['ranged', 'light'], needs: [], avoid: [], likes: { vast: 1.5, pits: 1.5 } },
  // 蝙蝠：會飛越坑，射程短，要貼近才出手；血少
  bat: { hp: 3, spd: 27, r: 5, wind: 0.8, rec: 1.3, reach: 0, wid: 0, dmg: 1, thP: 8, thC: 4, col: '#7a6cc0', minDepth: 2, weight: 2, armor: false, fly: true, near: 0, far: 50, shot: 1.15, cost: 2, tags: ['ranged', 'light', 'flyer'], needs: [], avoid: [], likes: { pits: 3 } },
};

/** 遠程敵人的子彈速度（像素／秒） */
export const PROJ_SPEED = 55;

export const THREAT = { perDmg: 5, decay: 1.5 };

export const WAVE = {
  gap: 1.8, // 前一波清完到下一波的間隔
  nativeBonus: 1,
  depthBudget: 0.5, // 每深一層，房間預算加多少
  farShare: 0.7,    // 別的房間派來的援軍，用那間房預算的幾成
  nativeDes: 0.1, // 褻瀆對原生波的加成
  farDes: 0.15, // 褻瀆對援軍波的加成
  cap: 8,
  batch: 3,       // 傳送進場時一批最多幾隻
  batchGap: 3.2,  // 每一批間隔幾秒
  teleport: 0.35, // 援軍裡有多少比例不走門、直接傳送進來
  tpWarn: 1.0,    // 傳送前地上的預告時間
};

/** 抬棺出發的動畫：走幾步、每步多久、每步幾像素。走完才轉暗換房間 */
export const CARRY = { steps: 3, stepT: 0.28, stepLen: 7, fade: 0.25 };

export const DROP = { heart: 0.1, flame: 0.07, candle: 0.08, relic: 0.4 /* 每間打完掉聖物的機率 */, crate: 0.25 /* 打壞可破壞物掉蠟燭的機率 */ };
