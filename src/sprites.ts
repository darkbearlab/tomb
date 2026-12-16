// 角色美術：PoseCard 產的 32×32 朝右 sprite，往左時鏡像。`tools/pack_enemy.py` 打包，每列一個動作，腳底在第 30 列
type Ctx = CanvasRenderingContext2D;

const CELL = 32, FOOT = 30;
const ROWS: Record<string, Record<string, number>> = { grunt: { walk: 0, attack: 1 } };
const off = new URLSearchParams(location.search).has('blocks');

interface Sheet { img: HTMLImageElement; white: HTMLCanvasElement | null; ok: boolean }
const sheets: Record<string, Sheet> = {};
if (!off) for (const t of Object.keys(ROWS)) {
  const s: Sheet = { img: new Image(), white: null, ok: false };
  s.img.onload = () => {
    // 受擊閃白用的白色剪影
    const w = document.createElement('canvas'); w.width = s.img.width; w.height = s.img.height;
    const x = w.getContext('2d')!; x.drawImage(s.img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, w.width, w.height);
    s.white = w; s.ok = true;
  };
  s.img.src = `enemies/${t}.png`;
  sheets[t] = s;
}
export const hasSprite = (t: string) => !!sheets[t]?.ok;

/** 畫一格：(x, y) 是腳底，right = 朝右 */
export function drawSprite(c: Ctx, t: string, row: string, frame: number, x: number, y: number, right: boolean, flash = false) {
  const s = sheets[t]; if (!s?.ok) return;
  const src = flash ? s.white! : s.img, sy = ROWS[t][row] * CELL;
  c.save(); c.translate(Math.round(x), Math.round(y) - FOOT);
  if (!right) c.scale(-1, 1);
  c.drawImage(src, frame * CELL, sy, CELL, CELL, -CELL / 2, 0, CELL, CELL);
  c.restore();
}

/** 面向：只看水平分量，幾乎正上或正下時維持原本的朝向 */
const facing = new WeakMap<object, boolean>();
export function faceRight(e: object, dx: number) {
  let r = facing.get(e) ?? true;
  if (dx > 0.35) r = true; else if (dx < -0.35) r = false;
  facing.set(e, r); return r;
}
