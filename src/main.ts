import { view } from './view';
import { VIEW_W } from './config';
import { initInput, endFrame } from './input';
import { update, G } from './game';
import { render } from './render';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
const safeEl = document.getElementById('safe')!;

/**
 * 畫面全版鋪滿。內部解析度不是固定值：寬約 216 個遊戲像素，
 * 取「一個遊戲像素 = 整數個實體像素」，所以在每支手機上都是銳利的。
 * iPhone 11 Pro：1125×2436 實體像素 → 5 倍 → 225×487。
 */
function resize() {
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.round(window.innerWidth * dpr);
  const ph = Math.round(window.innerHeight * dpr);
  const s = Math.max(1, Math.floor(Math.min(pw / 208, ph / 400)));
  canvas.width = pw; canvas.height = ph;
  view.dpr = dpr; view.s = s;
  view.z = Math.max(1, Math.floor(pw / VIEW_W));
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
  while (acc >= STEP) { update(STEP); endFrame(); acc -= STEP; }
  render(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => {
  if (document.hidden && G.screen === 'play') G.screen = 'pause';
  last = performance.now();
});

(window as any).__G = G; // 除錯用
