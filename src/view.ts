/** 整個畫面是 W×H 個遊戲像素，每個是 s 個實體像素；世界和介面共用這一套 */
export const view = { W: 225, H: 487, s: 5, dpr: 3, safeT: 0, safeB: 0 };

/** 熱區（GBA SP 螢幕的位置）：貼著瀏海下緣，全寬，高 160。不裁切畫面，只是擺放與鏡頭的基準 */
export const viewport = () => ({ x: 0, y: view.safeT + 2, w: view.W, h: 160 });

export const DX = [1, 0.7071, 0, -0.7071, -1, -0.7071, 0, 0.7071];
export const DY = [0, 0.7071, 1, 0.7071, 0, -0.7071, -1, -0.7071];

/** 把任意向量吸附到八方向（0=右，順時針，2=下） */
export const snap8 = (dx: number, dy: number) =>
  ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
