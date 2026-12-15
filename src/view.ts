/** 整個畫面是 W×H 個遊戲像素，每個是 s 個實體像素；世界和介面共用這一套 */
export const view = { W: 225, H: 487, s: 5, dpr: 3, safeT: 0, safeB: 0 };

/**
 * 熱區：全寬、高 160，中心落在螢幕從上算起五分之二的位置。
 * 不裁切畫面，只是擺放與鏡頭的基準。上方至少留 26 像素給血條。
 */
export const viewport = () => ({
  x: 0, w: view.W, h: 160,
  y: Math.max(view.safeT + 26, Math.round(view.H * 0.4) - 80),
});

export const DX = [1, 0.7071, 0, -0.7071, -1, -0.7071, 0, 0.7071];
export const DY = [0, 0.7071, 1, 0.7071, 0, -0.7071, -1, -0.7071];

/** 把任意向量吸附到八方向（0=右，順時針，2=下） */
export const snap8 = (dx: number, dy: number) =>
  ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
