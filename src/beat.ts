import type { EType } from './config';

// 節拍試作模式的時鐘和判定。世界有一個一直走的拍子，所有東西都看它；
// 一般模式 beat.on = false，這個檔案就完全不起作用。

/** 數值 [佔位]。一格＝半拍；譜面上的間隔都用「格」算 */
export const BEAT = {
  grid: 0.25,      // 一格幾秒（每分鐘 120 拍的半拍）
  whole: 2,        // 幾格算一拍：角色一拍跳一下，敵人的攻擊也落在整拍上
  win: 0.065,      // 離格線多少秒以內算踩準（前後各這麼多）
  spam: 0.17,      // 離上一次按 A 比這個短就是亂按，不算踩準
  early: 0.09,     // 下一招最多比它的格子早這麼多秒出手
  late: 0.08,      // 敵人的攻擊在拍子過後這麼多秒才真的打中，剛好踩拍按 B 或稍晚一點都來得及
  maxBonus: 2,     // 一套裡踩準幾下，最後一招就多幾點傷害，最多加到這裡
  heavyAdd: 1,     // 停頓重擊的基本傷害比一般模式多這麼多
  hold: 2,         // 長按要按住幾格
  lock: { 3: 2, 4: 3, 5: 3 } as Record<number, number>, // 這一招之後，下一次出招最早在幾格後
  adapt: 0.06,     // 延遲自動校正的快慢
  offMin: -0.02, offMax: 0.12,
  dashCd: 0.3,     // 衝刺冷卻縮短，才能每一拍都按得到 B（衝刺 0.14＋冷卻 0.3 < 一拍）
  beam: 140,       // 拍上射擊最遠打多遠
  // 影子擺盪的幅度（倍率）：點亮的房間最小；沒點亮的房間隨褻瀆變大（到 swayDes 為止）
  swayLit: 0.6, swayMin: 0.8, swayMax: 1.3, swayDes: 4,
  // 擺到中間時影子最短，保留最長那一刻的幾成（0＝縮回原長，1＝不縮）
  swayFloor: 0.6,
  // 戰鬥外：拍子放慢成幾倍速、表現剩多強。沒有聲音，只剩燭火和影子緩緩起伏
  calmRate: 0.45, calmVis: 0.38,
  hopShare: 0.5, hopCol: '#9aa848', // 射手有幾成是跳段子彈的變體、它的顏色
  seg: 28,         // 跳段子彈一拍跳幾像素
};

/**
 * 每種敵人自己的節奏：攻擊只落在「格數 ÷ every 餘 phase」的那些格上；wind 是預告想要的長度（不寫就用原本的）。
 * 沒列的都是整拍（每 2 格一次）。
 */
export const RHYTHM: Partial<Record<EType, { every: number; phase: number; wind?: number }>> = {
  bat: { every: 2, phase: 1 },                  // 反拍：專打兩拍之間
  defiler: { every: 6, phase: 0, wind: 1.5 },   // 三拍一次：和四拍的連段慢慢錯開
};
/**
 * 正式模式各種敵人從第幾層開始出現。前五種有 sprite；後面的還是色塊（2026-12-17 加回來），排在後期、一層一兩種慢慢登場
 */
export const BEAT_POOL: Partial<Record<EType, number>> = {
  grunt: 1, bat: 1, defiler: 2, spitter: 2, bomber: 3,
  charger: 4, fouler: 5, basher: 6, turret: 6, nest: 7, hooker: 8, barrager: 9,
};

/** 譜面：● 按、━ 按住、◇ 放開、○ 空。畫面上的說明和實際判定都照這個 */
export const CHARTS: { name: string; note: string; seq: string }[] = [
  { name: '三連擊', note: '基本', seq: '●●●○' },
  { name: '迴旋重擊', note: '整圈', seq: '●●○●○○' },
  { name: '蓄力突刺', note: '遠', seq: '●━◇○○' },
];

export const beat = {
  on: false,
  t: 0,           // 世界的拍子走到幾秒
  vis: 1,         // 拍子的表現有多強（0～1）：戰鬥中是 1，打完淡到 calmVis
  off: 0.03,      // 玩家的按鍵平均慢幾秒（觸控和螢幕的延遲），會自己慢慢校正
  tryT: -9,       // 上一次按 A（不管有沒有出招）
  pressT: -9,     // 這一次按 A 的時間
  good: false,    // 這一次按 A 有沒有踩準
  prev: -9,       // 上一招是什麼時候按的（下一招看和它隔幾格）
  lock: 0,        // 這個時間之前不能出下一招
  count: 0,       // 這一套踩準了幾下
  bonus: 0,       // 正在揮的這一招多幾點傷害
  kept: false,    // 這一套中間踩拍按過 B：多讓一格，連段不斷
  bT: -9,         // 按 B 的時間；-9 = 沒有待處理的
  slow: false,    // 上一格是不是子彈時間
  jud: { s: '', good: false, t: 0 }, // 頭上的判定字
  st: { n: 0, good: 0 },             // 這一局按了幾下、踩準幾下
};

export function beatReset() {
  Object.assign(beat, { t: 0, tryT: -9, pressT: -9, good: false, prev: -9, lock: 0, count: 0, bonus: 0, kept: false, bT: -9, slow: false });
  beat.jud = { s: '', good: false, t: 0 };
  beat.st = { n: 0, good: 0 };
}

/** 時鐘往前走。跨過一條格線時回傳那一格的編號，否則 -1 */
export function beatTick(dt: number): number {
  const a = Math.floor(beat.t / BEAT.grid + 1e-6);
  beat.t += dt; beat.jud.t -= dt;
  const b = Math.floor(beat.t / BEAT.grid + 1e-6);
  return b > a ? b : -1;
}

/** 判定這一下（預設是現在）踩得準不準，並留下頭上的字 */
export function beatJudge(spam: boolean, at = beat.t): boolean {
  const x = (at - beat.off) / BEAT.grid, err = (x - Math.round(x)) * BEAT.grid;
  const good = !spam && Math.abs(err) <= BEAT.win;
  if (!spam) beat.off = Math.min(BEAT.offMax, Math.max(BEAT.offMin, beat.off + err * BEAT.adapt));
  beat.st.n++; if (good) beat.st.good++;
  beat.jud = { s: spam ? '太快' : good ? '準' : err < 0 ? '早' : '晚', good, t: 0.4 };
  return good;
}

/** 按下 A。回傳有沒有踩準（實際出招由玩家狀態機決定） */
export function beatPress() {
  const spam = beat.t - beat.tryT < BEAT.spam;
  beat.tryT = beat.pressT = beat.t;
  beat.good = beatJudge(spam);
}

/** 一拍走到哪裡，0～1。0 是落地的那一刻。shift 是往後錯開幾格（反拍的敵人用 1） */
export const beatPhase = (shift = 0) => { const w = BEAT.grid * BEAT.whole; return ((beat.t + shift * BEAT.grid) % w) / w; };
/**
 * 拍子的表現。身體是預告：慢慢下沉，最低點就是拍點，站直的那一刻是半拍。
 * 影子像鐘擺：每一拍擺到一邊的盡頭、拉得最長，半拍經過正中、最短。亮度不跟著拍子變，久看才不會不舒服。
 */
export const sink = (shift = 0) => {
  const u = beatPhase(shift);
  return beat.vis * (u < 0.5 ? (1 - u * 2) ** 2 : (u * 2 - 1) ** 1.6);
};
/**
 * 試作（主選單「敵人踩拍」）：敵人不上下沉，改成一拍走一步。走路的速度集中在每拍落地前的 STEP.w（拍子的比例），
 * 落地那一刻停下，平均速度不變（120 BPM 時一步大約一格）。shift 同 beatPhase，反拍的敵人在反拍落腳
 */
export const STEP = { w: 0.45 };
export const stepPulse = (shift = 0) => {
  const s = (beatPhase(shift) - (1 - STEP.w)) / STEP.w;
  return s > 0 ? Math.PI / 2 / STEP.w * Math.sin(Math.PI * s) : 0;
};
/** 鐘擺的位置（-1～1）：拍點時在盡頭，下一拍換另一邊 */
export const sway = () => beat.vis * Math.cos(beat.t / (BEAT.grid * BEAT.whole) * Math.PI);
/** 影子拉長多少（0～1）：拍點最長、半拍最短 */
export const stretch = () => beat.vis * Math.cos(beat.t / (BEAT.grid * BEAT.whole) * Math.PI) ** 2;

/** 從現在起大約 sec 秒後，最接近的落點（至少一格後）。every、phase 見 RHYTHM */
export function beatLand(sec: number, every: number = BEAT.whole, phase = 0): number {
  const at = (n: number) => (n * every + phase) * BEAT.grid;
  let n = Math.round(((beat.t + sec) / BEAT.grid - phase) / every);
  while (at(n) < beat.t + BEAT.grid) n++;
  return at(n) + BEAT.late;
}
/** 想預告 wind 秒：回傳落點；現在開始的話長度會差太多（超過 ±25%）就回傳 null，等一下再出手 */
export function beatPlan(wind: number, every: number, phase: number): number | null {
  const n = Math.ceil(((beat.t + wind * 0.75) / BEAT.grid - phase) / every - 1e-6);
  const at = (n * every + phase) * BEAT.grid;
  return at > beat.t + wind * 1.25 + 1e-6 ? null : at + BEAT.late;
}
