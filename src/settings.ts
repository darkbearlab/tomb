// 玩家可調的設定，存在手機上，和存檔分開。

const KEY = 'tomb.settings.v1';
export const BTN_MIN = 0.8, BTN_MAX = 1.5, BTN_STEP = 0.1;

export const settings = { btn: 1.3 }; // 按鈕大小倍率

try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s && typeof s.btn === 'number') settings.btn = Math.min(BTN_MAX, Math.max(BTN_MIN, s.btn));
} catch { /* 用預設值 */ }

export function setBtnScale(v: number) {
  settings.btn = Math.round(Math.min(BTN_MAX, Math.max(BTN_MIN, v)) * 10) / 10;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 略過 */ }
}
