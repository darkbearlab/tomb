/** 畫面的內部座標系：W×H 個「遊戲像素」，每個是 s 個實體像素（整數倍） */
export const view = { W: 225, H: 488, s: 5, dpr: 3, safeT: 0, safeB: 0 };

export const DX = [1, 0.7071, 0, -0.7071, -1, -0.7071, 0, 0.7071];
export const DY = [0, 0.7071, 1, 0.7071, 0, -0.7071, -1, -0.7071];

/** 把任意向量吸附到八方向（0=右，順時針，2=下） */
export const snap8 = (dx: number, dy: number) =>
  ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
