import { setBotOn, runSim, type SimOpts } from './bot';
import { bumpLayout } from './layout';
import { view } from './view';
import { VIEW_W, TEST } from './config';
import { initInput, endFrame, pollPad } from './input';
import { update, G, openMenu, startTest } from './game';
import { render } from './render';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
const safeEl = document.getElementById('safe')!;

/**
 * 畫面寬約 225 個遊戲像素，取「一個遊戲像素 = 整數個實體像素」，
 * 所以在每支手機上都是銳利的。iPhone 11 Pro：1125×2436 → 5 倍 → 225×487。
 */
function resize() {
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.round(window.innerWidth * dpr);
  const ph = Math.round(window.innerHeight * dpr);
  const s = Math.max(1, Math.min(Math.round(pw / VIEW_W), Math.floor(ph / 400)));
  canvas.width = pw; canvas.height = ph;
  view.dpr = dpr; view.s = s;
  view.W = Math.floor(pw / s); view.H = Math.floor(ph / s);
  const cs = getComputedStyle(safeEl);
  view.safeT = Math.ceil((parseFloat(cs.paddingTop) || 0) * dpr / s);
  view.safeB = Math.ceil((parseFloat(cs.paddingBottom) || 0) * dpr / s);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();
initInput(canvas);

const STEP = 1 / 60;
let last = performance.now(), acc = 0;
function frame(t: number) {
  acc += Math.min(0.1, (t - last) / 1000);
  last = t;
  pollPad();
  while (acc >= STEP) { update(STEP); endFrame(); acc -= STEP; }
  render(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => {
  if (document.hidden && G.screen === 'play') openMenu();
  last = performance.now();
});

(window as any).__G = G; // 除錯用
// 機器人與模擬（bot.ts）：__bot(true) 接手目前這局；__sim({ sizes: ['S','M','L'], reach: [1, 0.8] }) 跑完把結果放在 __simOut
{
  const w = window as any;
  w.__bot = (on = true, god = false) => setBotOn(on, god);
  w.__sim = (o?: SimOpts) => { w.__simOut = null; w.__simProgress = 'start'; runSim(o).then(r => { w.__simOut = r; }, e => { w.__simProgress = 'error: ' + e; }); };
}
if (TEST.on) startTest(); // 從編輯器按「試玩」開的
(window as unknown as { __step: (n: number) => void }).__step = n => { for (let i = 0; i < n; i++) { update(STEP); endFrame(); } }; // 測試用：直接推進 n 格，不用等畫面
(window as unknown as { __bump: () => void }).__bump = bumpLayout; // 測試用：手動改了格局之後讓尋路快取失效
