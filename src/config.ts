// 所有可調的數值集中在這裡。標 [佔位] 的是還沒定案的暫定值。

export const TILE = 20; // 2026-12-17 從 16 放大 1.25 倍（角色變大，世界跟著放大）；地圖零件是 16 px 畫的，整張放大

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
export const CAM = { margin: 28, marginX: 84, ease: 8 }; // marginX：2026-12-17 從 64 改 84，玩家只在畫面中央左右約 ±28 px 內鏡頭不動，比較早開始橫向捲動

export type SizeK = 'S' | 'M' | 'T' | 'L';
/**
 * 房間大小：格數（含牆）、點燈要的蠟燭數、生怪基數 [佔位]。
 * 長寬都用偶數，2 格寬的門才會對齊格線。比熱區大的房間照樣整間畫出來，
 * 只是鏡頭會跟著玩家稍微移動。
 */
// budget：這間房一波敵人的預算（每種敵人有自己的 cost，抽到預算用完為止）
/** cost：點亮這間房要幾根蠟燭，也是房間裡蠟燭點的數量（每個點放一根，全部放滿才算點亮） */
export const SIZES: Record<SizeK, { w: number; h: number; cost: number; base: number; budget: number }> = {
  // 格數含外牆，寬高都是單數：門在正中間佔三格，聖棺放正中間那格，和門對齊。一格 20 px
  // 2026-12-17 再放大一輪（多一些周旋的空間），中房也比螢幕寬、會左右捲動
  S: { w: 11, h: 9, cost: 1, base: 2, budget: 10 },  // 小 220×180
  M: { w: 15, h: 9, cost: 2, base: 3, budget: 14 },  // 中 300×180
  T: { w: 11, h: 15, cost: 2, base: 3, budget: 14 }, // 直長 220×300：往熱區下方延伸
  L: { w: 21, h: 19, cost: 3, base: 5, budget: 22 }, // 大 420×380：鏡頭左右上下都會跟著玩家移動
};

/**
 * 蠟燭點的數量＝房間大小的 cost；深度 deepRow（0 起算）以後，中、直長、大房再多 deepAdd 個。
 * 房間裡放的蠟燭固定是 cost − 1（至少 1），所以越深越吃緊（2026-12-17 依蠟燭經濟模擬）
 */
export const LAMP = { deepRow: 6, deepAdd: 1 };
export const lampNeed = (size: SizeK, row: number) => SIZES[size].cost + (size !== 'S' && row >= LAMP.deepRow ? LAMP.deepAdd : 0);

// 生命以「半格」為單位
export const PLAYER_HP = 16; // 8 顆愛心（2026-12-17 從 5 顆放寬：上限加大、回血不變，做出慢慢被拖垮的感覺）
export const COFFIN_HP = 12; // 6 盞燭火
export const HEAL = 2; // 愛心／燭火道具各補一格

export const PLAYER = {
  speed: 62,
  radius: 5, // 推擠、撞牆
  hurt: 9,   // 受擊範圍（2026-12-17 跟著 sprite 寬度放大，原本和 radius 一樣是 5）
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

export type EType = 'grunt' | 'defiler' | 'spitter' | 'bat'
  | 'bomber' | 'fouler' | 'charger' | 'basher' | 'hooker' | 'nest' | 'barrager' | 'turret';
/**
 * 攻擊方式（基底）。新敵人＝挑一種基底＋換數值和顏色：
 *   melee  近戰：預告是面前一塊區域
 *   shot   射擊：預告是一條線，發射子彈（可以掛彈幕樣式 pattern）
 *   lob    投擲：預告是落點的圓圈；可以隔著牆丟。lob.pool > 0 會留下持續傷害的池子
 *   charge 衝撞：預告是帶箭頭的路徑，整隻衝過去；途中被打到會中斷
 *   summon 召喚：原地生出別種敵人（不佔預算）
 */
export type AtkKind = 'melee' | 'shot' | 'lob' | 'charge' | 'summon';
/** 彈幕樣式的代號（實作在 game.ts 的 PATTERNS，要加新樣式就在那裡加一個函式） */
export type PatternId = 'single' | 'fan3' | 'curve2';
/** 敵人標籤：描述這隻敵人是什麼類型（給抽選規則、聖物、之後的星星難度用） */
export type ETag = 'melee' | 'ranged' | 'heavy' | 'light' | 'flyer' | 'aoe' | 'charger' | 'control' | 'summoner' | 'barrage' | 'static';
/**
 * 房間標籤：描述這間房的地形。開局時依大小和格局自動貼上（layout.ts 的 roomTags）。
 * tight 小房間／vast 大房間／open 幾乎沒障礙／walled 牆柱多／cover 有可破壞的掩體／pits 有坑／lava 有岩漿
 */
export type RTag = 'tight' | 'vast' | 'open' | 'walled' | 'cover' | 'pits' | 'lava';
/** 死法（有 sprite 的敵人才有）：被哪一種攻擊打死就用哪一種。burst 噴濺、gore 腰斬、slump 垮掉（含蓄） */
export const GORE = {
  blood: '#8c1218', tissue: '#c49a52',
  swing: 'burst', finisher: 'gore', counter: 'gore', miracle: 'slump', other: 'slump',
} as const;
export const EDEF: Record<EType, {
  hp: number; spd: number; r: number; wind: number; rec: number; reach: number; wid: number;
  body?: number; // 身體半徑（被打、互相推擠、撞人撞棺）。沒寫就等於 r；r 只管撞牆和走路，維持 8 以下才擠得過一格寬的通道
  /** 瞄準聖棺時扣幾盞燭火。沒寫就用 COFFIN_DMG.aimed */
  cdmg?: number;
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
  // ── 以下都可以不寫 ──
  atk?: AtkKind;     // 攻擊方式；不寫的話 shot > 0 就是射擊，否則近戰
  push?: number;     // 打中玩家時推開幾像素；負數＝拉過來（近戰、子彈、爆炸、衝撞都吃這個）
  still?: boolean;   // 固定不動：不走路、不會被擊退、只會傳送進場
  blood?: string;    // 血的顏色（沒寫用 GORE.blood）；只有有 sprite 的敵人會用到
  tissue?: string;   // 混在血裡、偏黃的組織碎屑的顏色（沒寫用 GORE.tissue）
  lob?: { radius: number; pool: number; tick: number }; // 投擲：落點半徑、池子留幾秒（0＝單次爆炸）、池子每幾秒傷害一次
  charge?: { dist: number; spd: number };               // 衝撞：衝多遠、多快
  summon?: { type: EType; n: number; max: number };     // 召喚：生哪一種、一次幾隻、場上最多幾隻
  pattern?: PatternId; // 射擊的彈幕樣式
  mass?: number;     // 重量：互撞時輕的被推開比較多。不寫就用半徑的平方（體型越大越重）
}> = {
  // 偏好玩家的近戰
  grunt: { hp: 5, spd: 24, r: 6, wind: 0.95, rec: 1.0, reach: 24, wid: 16, dmg: 1, thP: 10, thC: 0, col: '#c0504a', minDepth: 1, weight: 3, armor: false, fly: false, near: 0, far: 0, shot: 0, cost: 2, tags: ['melee', 'light'], needs: [], avoid: [], likes: { tight: 1.5 } },
  // 偏好聖棺的重型
  // 褻瀆者：專打聖棺。對聖棺的仇恨很高（30），要打掉牠大半條命才會轉頭，所以一出現就得優先處理
  defiler: { hp: 8, spd: 11, r: 8, body: 13, wind: 1.4, rec: 1.45, reach: 36, wid: 30, dmg: 2, thP: 0, thC: 30, col: '#8a4fa8', minDepth: 2, weight: 2, armor: true, fly: false, near: 0, far: 0, shot: 0, cost: 4, tags: ['melee', 'heavy'], needs: [], avoid: ['tight'], likes: { open: 1.5 } , cdmg: 2 },
  // 遠程，偏好玩家
  spitter: { hp: 4, spd: 19, r: 5, wind: 1.15, rec: 1.8, reach: 0, wid: 0, dmg: 1, thP: 8, thC: 3, col: '#4f9a6a', minDepth: 3, weight: 2, armor: false, fly: false, near: 36, far: 100, shot: 9, cost: 3, tags: ['ranged', 'light'], needs: [], avoid: [], likes: { vast: 1.5, pits: 1.5 } },
  // 蝙蝠：會飛越坑，射程短，要貼近才出手；血少
  bat: { hp: 3, spd: 27, r: 5, wind: 0.8, rec: 1.3, reach: 0, wid: 0, dmg: 1, thP: 8, thC: 4, col: '#7a6cc0', minDepth: 2, weight: 2, armor: false, fly: true, near: 0, far: 50, shot: 1.15, cost: 2, tags: ['ranged', 'light', 'flyer'], needs: [], avoid: [], likes: { pits: 3, lava: 2 } },
  // ── 以下是各種基底的第一隻，數值都是佔位 ──
  // 投彈（單次爆炸，會擊退）：可以隔著牆丟
  bomber: { hp: 4, spd: 18, r: 6, wind: 1.3, rec: 1.9, reach: 0, wid: 0, dmg: 2, thP: 6, thC: 6, col: '#d08a3a', minDepth: 3, weight: 1.5, armor: false, fly: false, near: 0, far: 84, shot: 0, cost: 3, tags: ['ranged', 'aoe'], needs: [], avoid: [], likes: { walled: 1.5 }, atk: 'lob', lob: { radius: 20, pool: 0, tick: 0 }, push: 26 },
  // 投毒（留下持續傷害的池子，不擊退）
  fouler: { hp: 4, spd: 18, r: 6, wind: 1.3, rec: 2.4, reach: 0, wid: 0, dmg: 1, thP: 7, thC: 4, col: '#8aa83a', minDepth: 4, weight: 1.5, armor: false, fly: false, near: 0, far: 84, shot: 0, cost: 3, tags: ['ranged', 'aoe', 'control'], needs: [], avoid: [], likes: { tight: 1.5 }, atk: 'lob', lob: { radius: 18, pool: 4.5, tick: 0.8 } },
  // 衝撞：對齊八方向後整隻衝過來，途中打得到、打到就中斷
  charger: { hp: 6, spd: 20, r: 7, wind: 1.0, rec: 1.5, reach: 0, wid: 0, dmg: 2, thP: 9, thC: 2, col: '#e06a8a', minDepth: 3, weight: 2, armor: false, fly: false, near: 0, far: 88, shot: 0, cost: 3, tags: ['melee', 'charger'], needs: [], avoid: [], likes: { open: 1.5, vast: 1.5 }, atk: 'charge', charge: { dist: 92, spd: 150 }, push: 18 },
  // 擊退者：近戰，打中會把人推很遠
  basher: { hp: 7, spd: 21, r: 7, wind: 1.1, rec: 1.2, reach: 26, wid: 20, dmg: 1, thP: 9, thC: 2, col: '#b07a50', minDepth: 4, weight: 1.5, armor: false, fly: false, near: 0, far: 0, shot: 0, cost: 3, tags: ['melee', 'control'], needs: [], avoid: [], likes: { pits: 1.5, lava: 2 }, push: 38 },
  // 拉近者：射擊，打中會把人拉過去
  hooker: { hp: 4, spd: 18, r: 5, wind: 1.1, rec: 2.0, reach: 0, wid: 0, dmg: 1, thP: 8, thC: 2, col: '#3aa0a8', minDepth: 5, weight: 1.5, armor: false, fly: false, near: 0, far: 96, shot: 1.9, cost: 3, tags: ['ranged', 'control'], needs: [], avoid: [], likes: { lava: 2 }, push: -44 },
  // 巢穴：固定不動，定期生出雜兵（生出來的不佔預算）
  nest: { hp: 10, spd: 0, r: 8, wind: 1.6, rec: 5.0, reach: 0, wid: 0, dmg: 0, thP: 5, thC: 5, col: '#7a4a8a', minDepth: 4, weight: 1, armor: true, fly: false, near: 0, far: 0, shot: 0, cost: 5, tags: ['summoner', 'static', 'heavy'], needs: [], avoid: ['tight'], likes: { vast: 1.5 }, atk: 'summon', still: true, summon: { type: 'grunt', n: 2, max: 4 } },
  // 彈幕：一次三發的扇形
  barrager: { hp: 5, spd: 17, r: 6, wind: 1.25, rec: 2.2, reach: 0, wid: 0, dmg: 1, thP: 8, thC: 3, col: '#c05ac0', minDepth: 5, weight: 1.5, armor: false, fly: false, near: 30, far: 92, shot: 2.4, cost: 4, tags: ['ranged', 'barrage'], needs: [], avoid: [], likes: { open: 1.5 }, pattern: 'fan3' },
  // 固定砲台：不動，目標走進八方向的射線就開火
  turret: { hp: 8, spd: 0, r: 7, wind: 0.9, rec: 1.7, reach: 0, wid: 0, dmg: 1, thP: 6, thC: 5, col: '#8a8a9a', minDepth: 3, weight: 1.5, armor: true, fly: false, near: 0, far: 150, shot: 3, cost: 3, tags: ['ranged', 'static'], needs: [], avoid: [], likes: { walled: 1.5 }, still: true },
};
/** 敵人的重量。固定不動的當成無限重 */
export const massOf = (t: EType) => EDEF[t].still ? Infinity : EDEF[t].mass ?? EDEF[t].r * EDEF[t].r;
/**
 * 身體碰撞的規則：
 *   玩家永遠撞不贏敵人（被推開的是玩家）；位移中（衝刺等）和無敵時間可以穿過敵人
 *   chargeMass  衝撞中的敵人重量乘上這個倍數，會把擋路的小兵撞開
 *   playerPush  玩家被敵人擠開的最快速度（像素／秒）。比一般敵人走路快，所以擠不進去；
 *               但位移結束時如果疊在敵人身上，是被順順地推出來而不是瞬間彈開
 */
export const BODY = { chargeMass: 4, playerPush: 110 };
/** 身體半徑：被打、推擠、撞到人或聖棺時用的大小（撞牆和走路一律用 r） */
export const bodyR = (t: EType) => EDEF[t].body ?? EDEF[t].r;
/**
 * 受擊範圍（2026-12-17）：被玩家打到、自己出手時量距離的起點。跟著 sprite 的寬度，比推擠用的身體（bodyR）大；
 * 敵人的攻擊距離從自己的受擊範圍邊緣量到目標的受擊範圍邊緣，所以雙方會站開一點。沒寫的（色塊敵人）＝身體＋2
 */
export const HURT: Partial<Record<EType, number>> = { grunt: 9, spitter: 9, bomber: 9, bat: 9, defiler: 14 };
export const hurtR = (t: EType) => HURT[t] ?? bodyR(t) + 2;
export const atkKind = (t: EType): AtkKind => EDEF[t].atk ?? (EDEF[t].shot > 0 ? 'shot' : 'melee');

/**
 * 試玩模式：網址帶 ?testroom=1 時，直接用編輯器交過來的那張圖開一場戰鬥（不碰存檔）。
 * 可以再加 saint=、coffin=、only=、budget= 指定角色、聖棺、敵人種類和預算
 */
export const TEST = { on: q.has('testroom'), saint: q.get('saint') ?? '', coffin: q.get('coffin') ?? '', budget: num('budget', 0) };
export const TESTROOM_KEY = 'tomb.testroom';

/** 測試用：網址加 ?only=charger,turret 就只會出這幾種敵人（不管深度和房間條件） */
export const ONLY: EType[] | null = (() => {
  const list = (q.get('only') ?? '').split(',').filter(x => x in EDEF) as EType[];
  return list.length ? list : null;
})();

/** 遠程敵人的子彈速度（像素／秒） */
export const PROJ_SPEED = 55;

export const THREAT = { perDmg: 5, decay: 1.5 };

/**
 * 對聖棺的傷害（單位：燭火一盞）。和對玩家的傷害分開算，而且不吃深度加成。
 * 每次攻擊在敵人出手前就決定了目標；目標是聖棺的算「瞄準」，目標是玩家卻碰到聖棺的算「波及」。
 *   aimed：瞄準聖棺時的預設傷害（個別敵人用 EDEF 的 cdmg 蓋掉，例如褻瀆者）
 *   splash：波及時，近戰、爆炸、衝撞打幾成（至少 min）。0 = 沒有驚嘆號的攻擊碰到聖棺不扣（2026-12-17：原本至少 1，等於和瞄準一樣，聖棺被流彈磨死）
 *   splashShot：波及的子彈打多少。0 = 子彈被聖棺擋下來、不扣耐久，聖棺可以當掩體
 */
export const COFFIN_DMG = { aimed: 1, splash: 0, min: 0, splashShot: 0 };
/** 這種敵人打聖棺扣幾盞。aimed = 這一下是不是衝著聖棺來的 */
export const coffinDmg = (t: EType, aimed: boolean) => {
  const base = EDEF[t].cdmg ?? COFFIN_DMG.aimed;
  return aimed ? base : Math.max(COFFIN_DMG.min, Math.ceil(base * COFFIN_DMG.splash));
};

/**
 * 輔助瞄準：按 A 出招時，面向左右 ang 弧度內、打得到（加 slack 像素）的敵人裡挑最正、最近的一隻，這一刀直接對準牠。
 * 網址加 ?noaim 關掉，方便比較
 */
export const AIM = { on: !q.has('noaim'), ang: 0.9, slack: 10 };
/** 打斷：傷害至少這麼多才會讓敵人僵直、擊退（輕攻擊只扣血不打斷）；armor 的敵人門檻更高 */
export const STAGGER = { min: 2, armor: 3 };
export const WAVE = {
  gap: 1.8, // 前一波清完到下一波的間隔
  nativeBonus: 1,
  depthBudget: 0.5, // 每深一層，房間預算加多少
  farShare: 0.7,    // 別的房間派來的援軍，用那間房預算的幾成
  nativeDes: 0.1, // 褻瀆對原生波的加成
  farDes: 0.15, // 褻瀆對援軍波的加成
  cap: 12, // 一波最多幾隻
  batch: 3,       // 傳送進場時一批最多幾隻
  batchGap: 3.2,  // 每一批間隔幾秒
  teleport: 0.35, // 援軍裡有多少比例不走門、直接傳送進來
  tpWarn: 1.0,    // 傳送前地上的預告時間
};

/** 抬棺出發的動畫：走幾步、每步多久、每步幾像素。走完才轉暗換房間 */
/**
 * 快速移動：褻瀆低於這個值，抬棺才能一路穿過已點亮的房間；到了就只能走到隔壁。
 * 單獨一間沒點亮的房間最多 1.8，所以欠一間不會被擋，欠兩三間才會 [佔位]
 */
export const FAST_TRAVEL_DES = 2;
/**
 * 褻瀆 = k × Σ √（開了幾回合 × 深度），對每間已開啟、未點亮的房間加總（2026-12-17）。
 * 一回合 = 抬棺進一次房間。沒點亮的房間放越久越重；剛打開的房間是 0。點亮就整間清掉。
 * k 用模擬定的：直走到第 13 層約 4（和舊公式差不多），全清約 6。
 */
export const DES = { k: 0.264 };

export const CARRY = { steps: 3, stepT: 0.28, stepLen: 7, fade: 0.25 };

/**
 * 岩漿：玩家可以走上去，但站在上面會持續受傷（戰鬥中和整備中都會）。
 * 地面的敵人不會走進去；會飛的和子彈照過。衝刺和無敵時間內不受傷。
 * first：踩上去多久後第一次受傷；tick：之後每隔多久一次；inv：每次受傷後的無敵時間
 */
export const LAVA = { dmg: 1, first: 0.2, tick: 0.7, inv: 0.25 };

/** 放了蠟燭但還沒全部放滿時，每個蠟燭點先照亮周圍幾格（只是畫面，放滿才有效果） */
export const LAMP_GLOW = 2.56; // 格（2026-12-17 一格 16→20 px，照像素換算，原本 3.2）

/** 打完一間房，隔多久跳出結算畫面（讓最後一擊看得清楚） */
export const CLEAR_DELAY = 0.3;
/** 最後一擊的慢動作：win、lose 各演幾秒（真實時間）；速度從 from 倍慢慢回到 to 倍 [佔位] */
export const FINISH = { win: 1.2, lose: 1.5, from: 0.1, to: 0.35 };
/** 敗北演出：字樣幾秒後開始轉黑、轉黑花多久、全黑後停多久才進結算 */
export const DEATH = { hold: 1.1, fade: 0.9, black: 0.5 };

/**
 * 蠟燭殘段（2026-12-17）：地上只有殘段，3 段湊成 1 根蠟燭，蠟燭就是聖棺的燭火（點燈從聖棺拿）。
 * 打怪掉殘段的機率隨深度遞減：shard − shardFall × (深度 − 1)，最低 shardMin。房間本身給 perCost × 大小的花費段。
 * 數值來自模擬：房間給的剛好等於點燈花費時，直走撐得住、全清很重
 */
export const SHARD = { per: 3, perCost: 3, drop: 0.15, fall: 0.009, min: 0.02, startK: 0.5 /* 開局帶上限的幾成 */, keep: 1 /* 點燈至少留幾根 */ };
export const shardDrop = (row: number) => Math.max(SHARD.min, SHARD.drop - SHARD.fall * row);
export const DROP = { heart: 0.05, relic: 0.4 /* 每間打完掉聖物的機率 */, crate: 0.25 /* 打壞可破壞物掉殘段的機率 */ };

// 聖人的位階：越高階的聖人，佔據他聖墓的殘黨越強（聖人本身強度差不多，差在關卡）
// budget：每波預算倍率；hp：敵人血量倍率；early：強敵提早幾層出現
export const RANK = [
  { name: '低階', foe: '散兵', budget: 1, hp: 1, early: 0 },
  { name: '中階', foe: '部眾', budget: 1.2, hp: 1.15, early: 1 },
  { name: '高階', foe: '親衛', budget: 1.4, hp: 1.3, early: 1 },
];
/** 封存的正式模式（沒有世界節拍）：網址加 ?classic 才會出現在主選單 */
export const CLASSIC = q.has('classic');
/** 教學房：開場看拍子幾秒、要踩準幾下 A、幾次 B、敵人倒下後隔多久再派一隻 */
export const TUT = { intro: 4, a: 3, b: 2, respawn: 1.2 };
