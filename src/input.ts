import { view } from './view';
import { unlockAudio } from './audio';
import { settings } from './settings';

/** aP/bP/aR… 是「這一格剛發生」的邊緣訊號，每格結束由 endFrame 清掉 */
export const input = {
  dir: -1, // 八方向，-1 為放開
  a: false, b: false,
  aP: false, bP: false, aR: false,
  startP: false, selectP: false, tapP: false,
  downP: false, downX: 0, downY: 0, // 任何一次觸碰的位置（選單用）
  leftP: false, rightP: false, // 鍵盤左右（選單用）
  aAt: 0, bAt: 0, // 按下的時間（秒），用來判斷 A+B 同按
  aGap: 9, // 這次按 A 距離上一次按 A 隔了幾秒；很短代表正在連打
  held: false, px: 0, py: 0, // 有沒有手指壓著、最後一根手指的位置（編輯按鈕位置用）
};

export function layout() {
  const { W, H, safeB } = view;
  const by = H - safeB;
  const sc = settings.btn;
  const pr = 38 * sc, br = 19 * sc;
  const ax = W - 8 - br, ay = by - 32 - br * 2.6;
  // 玩家可以在設定裡拖曳調整位置；位移存在 settings.pos，這裡夾在螢幕下半部以內
  const at = (k: 'pad' | 'A' | 'B', x: number, y: number, r: number) => ({
    x: Math.min(W - r, Math.max(r, x + settings.pos[k].x)),
    y: Math.min(by - 22 - r, Math.max(H * 0.5 + r, y + settings.pos[k].y)),
    r,
  });
  return {
    pad: at('pad', 10 + pr, by - 34 - pr, pr),
    A: at('A', ax, ay, br),
    B: at('B', ax - br * 1.7, ay + br * 1.6, br),
    sel: { x: W / 2 - 22, y: by - 16, w: 34, h: 12 },
    sta: { x: W / 2 + 22, y: by - 16, w: 34, h: 12 },
  };
}

const DEAD = 7;
const STICK_R = 26; // 搖桿可拖的半徑（乘上按鈕大小設定）
const HYST = 0.14; // 弧度；超過交界這麼多才換方向，避免抖動

function stickDir(dx: number, dy: number, cur: number): number {
  if (Math.hypot(dx, dy) < DEAD * settings.btn) return -1;
  const ang = Math.atan2(dy, dx);
  const idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  if (cur >= 0 && idx !== cur) {
    const c = cur * Math.PI / 4;
    const d = Math.atan2(Math.sin(ang - c), Math.cos(ang - c));
    if (Math.abs(d) < Math.PI / 8 + HYST) return cur;
  }
  return idx;
}

type Role = 'stick' | 'btn' | 'none';
// ox/oy：搖桿的中心。手指落下的地方就是中心，之後往哪邊拖才是方向
const ptrs = new Map<number, { role: Role; x: number; y: number; ox: number; oy: number }>();
const stick = { active: false, ox: 0, oy: 0, x: 0, y: 0 };
const keys = new Set<string>();
let touchDir = -1;

// ───────────── 遊戲手把 ─────────────
// 標準配置：左搖桿或十字鍵＝移動；下、左兩顆（Xbox 的 A/X、PS 的 ✕/□）＝A 攻擊；
// 右、上兩顆（Xbox 的 B/Y、PS 的 ○/△）＝B；Start＝暫停選單；Select/Back＝地圖
const PAD_DEAD = 0.35;
/** 機器人的按鍵（bot.ts）：on 的時候和手把一樣併進輸入 */
const botPad = { on: false, dir: -1, a: false, b: false };
export function setBot(on: boolean, dir = -1, a = false, b = false) {
  if (botPad.on === on && botPad.dir === dir && botPad.a === a && botPad.b === b) return;
  botPad.on = on; botPad.dir = dir; botPad.a = a; botPad.b = b; recompute();
}
const pad = { dir: -1, a: false, b: false, start: false, select: false, used: false };

/** 每一格畫面開始時呼叫：讀手把狀態。手把沒有事件，只能自己輪詢 */
export function pollPad() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  let dir = -1, a = false, b = false, start = false, select = false, any = false;
  for (const g of list) {
    if (!g || !g.connected) continue;
    const on = (i: number) => !!g.buttons[i] && g.buttons[i].pressed;
    const dx = (on(15) ? 1 : 0) - (on(14) ? 1 : 0), dy = (on(13) ? 1 : 0) - (on(12) ? 1 : 0);
    if (dx || dy) dir = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
    else {
      const ax = g.axes[0] || 0, ay = g.axes[1] || 0;
      if (Math.hypot(ax, ay) > PAD_DEAD) {
        // 和觸控搖桿一樣有遲滯，方向交界處不會抖
        const ang = Math.atan2(ay, ax);
        let idx = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
        if (pad.dir >= 0 && idx !== pad.dir) {
          const c = pad.dir * Math.PI / 4;
          if (Math.abs(Math.atan2(Math.sin(ang - c), Math.cos(ang - c))) < Math.PI / 8 + HYST) idx = pad.dir;
        }
        dir = idx;
      }
    }
    a = a || on(0) || on(2); b = b || on(1) || on(3);
    start = start || on(9); select = select || on(8);
    if (dir >= 0 || a || b || start || select) any = true;
  }
  if (start && !pad.start) input.startP = true;
  if (select && !pad.select) input.selectP = true;
  const changed = dir !== pad.dir || a !== pad.a || b !== pad.b;
  pad.dir = dir; pad.a = a; pad.b = b; pad.start = start; pad.select = select;
  if (any) { if (!pad.used) unlockAudio(); pad.used = true; }
  if (changed) recompute();
}
/** 最近一次操作是不是來自手把（是的話畫面上的觸控按鈕會淡掉） */
export const padActive = () => pad.used;

function setA(v: boolean) {
  if (v && !input.a) {
    const t = performance.now() / 1000;
    input.aGap = t - input.aAt; input.aP = true; input.aAt = t;
  }
  if (!v && input.a) input.aR = true;
  input.a = v;
}
function setB(v: boolean) {
  if (v && !input.b) { input.bP = true; input.bAt = performance.now() / 1000; }
  input.b = v;
}

function keyDir(): number {
  const l = keys.has('ArrowLeft') || keys.has('KeyA');
  const r = keys.has('ArrowRight') || keys.has('KeyD');
  const u = keys.has('ArrowUp') || keys.has('KeyW');
  const d = keys.has('ArrowDown') || keys.has('KeyS');
  const x = (r ? 1 : 0) - (l ? 1 : 0);
  const y = (d ? 1 : 0) - (u ? 1 : 0);
  if (!x && !y) return -1;
  return ((Math.round(Math.atan2(y, x) / (Math.PI / 4)) % 8) + 8) % 8;
}

function recompute() {
  const L = layout();
  let sd = -1, a = false, b = false, hasStick = false;
  for (const p of ptrs.values()) {
    if (p.role === 'stick') {
      // 拖超過搖桿半徑時，中心跟著手指走，回頭只要拖一小段就能換方向
      const R = STICK_R * settings.btn;
      const dx = p.x - p.ox, dy = p.y - p.oy, m = Math.hypot(dx, dy);
      if (m > R) { p.ox = p.x - dx / m * R; p.oy = p.y - dy / m * R; }
      sd = stickDir(p.x - p.ox, p.y - p.oy, touchDir);
      stick.active = true; stick.ox = p.ox; stick.oy = p.oy; stick.x = p.x; stick.y = p.y;
      hasStick = true;
    }
    else if (p.role === 'btn') {
      const dA = Math.hypot(p.x - L.A.x, p.y - L.A.y);
      const dB = Math.hypot(p.x - L.B.x, p.y - L.B.y);
      // 拇指壓在兩顆中間 → 同按（給 A+B 神蹟用）
      if (Math.abs(dA - dB) < 9 * settings.btn) { a = true; b = true; } else if (dA < dB) a = true; else b = true;
    }
  }
  touchDir = sd;
  input.held = ptrs.size > 0;
  if (!hasStick) stick.active = false;
  const kd = keyDir();
  input.dir = sd >= 0 ? sd : kd >= 0 ? kd : botPad.on && botPad.dir >= 0 ? botPad.dir : pad.dir;
  setA(a || pad.a || botPad.a || keys.has('KeyJ') || keys.has('KeyZ'));
  setB(b || pad.b || botPad.b || keys.has('KeyK') || keys.has('KeyX'));
}

const inRect = (x: number, y: number, r: { x: number; y: number; w: number; h: number }, pad = 7) =>
  Math.abs(x - r.x) <= r.w / 2 + pad && Math.abs(y - r.y) <= r.h / 2 + pad;

export function initInput(el: HTMLElement) {
  const pos = (e: PointerEvent) => ({ x: e.clientX * view.dpr / view.s, y: e.clientY * view.dpr / view.s });

  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    unlockAudio();
    pad.used = false;
    const { x, y } = pos(e);
    const L = layout();
    let role: Role = 'none';
    input.downP = true; input.downX = x; input.downY = y;
    if (inRect(x, y, L.sel)) input.selectP = true;
    else if (inRect(x, y, L.sta)) input.startP = true;
    // 搖桿在哪一半邊，那一半邊就是搖桿區（按鈕位置可以改，左右手都能用）
    else if (y > view.H * 0.5) role = (x < view.W * 0.5) === (L.pad.x < view.W * 0.5) ? 'stick' : 'btn';
    else input.tapP = true;
    ptrs.set(e.pointerId, { role, x, y, ox: x, oy: y });
    input.px = x; input.py = y;
    recompute();
  });
  el.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const { x, y } = pos(e);
    p.x = x; p.y = y;
    input.px = x; input.py = y;
    recompute();
  });
  const up = (e: PointerEvent) => { ptrs.delete(e.pointerId); recompute(); };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);

  for (const ev of ['contextmenu', 'gesturestart', 'dblclick', 'touchstart', 'touchmove'])
    document.addEventListener(ev, e => e.preventDefault(), { passive: false });

  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    unlockAudio();
    keys.add(e.code);
    if (e.code === 'Enter') input.startP = true;
    if (e.code === 'ArrowLeft') input.leftP = true;
    if (e.code === 'ArrowRight') input.rightP = true;
    if (e.code === 'Tab' || e.code === 'KeyM') { input.selectP = true; e.preventDefault(); }
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    recompute();
  });
  window.addEventListener('keyup', e => { keys.delete(e.code); recompute(); });
  window.addEventListener('blur', () => { keys.clear(); ptrs.clear(); recompute(); });
}

export function endFrame() {
  input.aP = input.bP = input.aR = input.startP = input.selectP = input.tapP = false;
  input.downP = input.leftP = input.rightP = false;
}

/** 目前搖桿被壓的方向（畫按鍵用） */
export const stickState = () => touchDir;
/** 搖桿目前的中心和手指位置（畫按鍵用） */
export const stickVis = () => ({ ...stick, r: STICK_R * settings.btn });
