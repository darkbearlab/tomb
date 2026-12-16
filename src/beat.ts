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
  depth: 4, breadth: 3, // 試作的地城大小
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
  off: 0.03,      // 玩家的按鍵平均慢幾秒（觸控和螢幕的延遲），會自己慢慢校正
  tryT: -9,       // 上一次按 A（不管有沒有出招）
  pressT: -9,     // 這一次按 A 的時間
  good: false,    // 這一次按 A 有沒有踩準
  prev: -9,       // 上一招是什麼時候按的（下一招看和它隔幾格）
  lock: 0,        // 這個時間之前不能出下一招
  count: 0,       // 這一套踩準了幾下
  bonus: 0,       // 正在揮的這一招多幾點傷害
  slow: false,    // 上一格是不是子彈時間
  jud: { s: '', good: false, t: 0 }, // 頭上的判定字
  st: { n: 0, good: 0 },             // 這一局按了幾下、踩準幾下
};

export function beatReset() {
  Object.assign(beat, { t: 0, tryT: -9, pressT: -9, good: false, prev: -9, lock: 0, count: 0, bonus: 0, slow: false });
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

/** 判定現在這一下踩得準不準，並留下頭上的字 */
export function beatJudge(spam: boolean): boolean {
  const x = (beat.t - beat.off) / BEAT.grid, err = (x - Math.round(x)) * BEAT.grid;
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

/** 一拍走到哪裡，0～1。0 是落地的那一刻 */
export const beatPhase = () => { const w = BEAT.grid * BEAT.whole; return (beat.t % w) / w; };
/** 從現在起大約 sec 秒後，最接近的整拍（至少一格後） */
export function beatLand(sec: number): number {
  const w = BEAT.grid * BEAT.whole;
  let n = Math.round((beat.t + sec) / w);
  while (n * w < beat.t + BEAT.grid) n++;
  return n * w + BEAT.late;
}
