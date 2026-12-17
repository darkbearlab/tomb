// 玩家可調的設定，存在手機上，和存檔分開。

const KEY = 'tomb.settings.v1';
export const BTN_MIN = 0.8, BTN_MAX = 1.5, BTN_STEP = 0.1;

export type BtnKey = 'pad' | 'A' | 'B';
type Off = { x: number; y: number };

export const settings = {
  btn: 1.3, // 按鈕大小倍率
  vol: 1,   // 音量 0～1
  stats: true, // 記錄戰鬥統計（設定裡可以關）
  auto: false, // 自動駕駛（主選單的開關；不讀回來，重新開遊戲一定是關的）
  steps: false, // 試作：敵人一拍走一步、不上下沉（主選單的開關，會記住）
  // 按鈕位置：相對於預設位置的位移（遊戲像素）
  pos: { pad: { x: 0, y: 0 }, A: { x: 0, y: 0 }, B: { x: 0, y: 0 } } as Record<BtnKey, Off>,
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s && typeof s.btn === 'number') settings.btn = clamp(s.btn, BTN_MIN, BTN_MAX);
  if (s && typeof s.vol === 'number') settings.vol = clamp(s.vol, 0, 1);
  if (s && typeof s.stats === 'boolean') settings.stats = s.stats;
  if (s && typeof s.steps === 'boolean') settings.steps = s.steps;
  for (const k of ['pad', 'A', 'B'] as BtnKey[]) {
    const o = s?.pos?.[k];
    if (o && Number.isFinite(o.x) && Number.isFinite(o.y)) settings.pos[k] = { x: o.x, y: o.y };
  }
} catch { /* 用預設值 */ }

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 略過 */ }
}

export function setBtnScale(v: number) {
  settings.btn = Math.round(clamp(v, BTN_MIN, BTN_MAX) * 10) / 10;
  saveSettings();
}

export function setVolume(v: number) {
  settings.vol = Math.round(clamp(v, 0, 1) * 4) / 4;
  saveSettings();
}

export function resetPositions() {
  for (const k of ['pad', 'A', 'B'] as BtnKey[]) settings.pos[k] = { x: 0, y: 0 };
  saveSettings();
}
