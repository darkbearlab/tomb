import {
  TILE, DEPTH, BREADTH, SIZES, PLAYER, PLAYER_HP, HEAL, COMBO, MIRACLE_NEED,
  AURA_R, EDEF, EType, atkKind, massOf, BODY, bodyR, hurtR, ONLY, type PatternId, PRECISE, THREAT, WAVE, STAGGER, AIM, DROP, CAM, VIEW_H, PROJ_SPEED, CARRY, CLEAR_DELAY, DEATH, FINISH, LAVA, TEST, TESTROOM_KEY, RANK, CLASSIC, TUT, type SizeK, type RTag, COFFIN_DMG, coffinDmg, GORE, SHARD, shardDrop } from './config';
import { hasSprite, animOf, facingOf } from './sprites';
import { spawnDeath, tickDeaths, flushDeaths, type DeathKind, type World } from './gore';
import { input, layout } from './input';
import { sfx } from './audio';
import { DX, DY, snap8, clamp, view, viewport } from './view';
import { recAtk, recRoom, recSample, clearStats, type AtkK } from './stats';
import { settings, setBtnScale, setVolume, resetPositions, saveSettings, BtnKey, BTN_STEP, BTN_MIN, BTN_MAX } from './settings';
import { Dir4, OPP, Room, Run, Item, newRun, roomDistances, desecration, roomPx, newStat, type Stat, tagRoom, carryRoutes, defaultDest, nextDest } from './map';
import { STORY } from './story';
import { saveRun, loadRun, clearRun, setSaveDisabled, setSaveMode, BEAT_KEY, hasSaved } from './save';
import {
  coffinPx, tileAt, setTile, blocked, pushOutTiles, clearLine, freeSpot, nextStep, blocksShot, bumpLayout,
  T_FLOOR, T_BREAK, T_LAVA, T_PIT, T_VOID, T_WALL, type Mover, applyTemplate, templateError, tileCenter, templateDoors, buildLayout } from './layout';
import {
  RELICS, MAX_RELICS, Mods, baseMods, calcMods, relicDef, SAINTS, COFFINS,
  saintDef, coffinDef, BKind, BCFG, AURA,
  type Swing,
} from './relics';
import { beat, BEAT, beatReset, beatTick, beatPress, beatJudge, beatLand, beatPlan, RHYTHM, BEAT_POOL, stepPulse } from './beat';

export type Screen = 'stats' | 'title' | 'beat' | 'saint' | 'coffin' | 'play' | 'pause' | 'layout' | 'map' | 'relics' | 'clear' | 'dying' | 'over' | 'win' | 'revive' | 'story' | 'tutend';
export type Phase = 'intro' | 'combat' | 'prep';
type PState = 'idle' | 'swing' | 'dash' | 'charge' | 'guard' | 'ghost' | 'stagger';
type EState = 'hold' | 'wait' | 'spawn' | 'enter' | 'chase' | 'windup' | 'recover' | 'stun' | 'charge';

export interface Enemy {
  t: EType; x: number; y: number; hp: number; st: EState; tm: number; dir: number;
  thP: number; thC: number; tx: number; ty: number; kx: number; ky: number; flash: number; cd: number;
  md: number; // 目前的移動方向（八方向），-1 = 還沒決定
  bt: number; // 在焚香光環裡累積的時間
  aim?: 'p' | 'c'; // 這一次出手的目標：玩家還是聖棺（決定打到聖棺算瞄準還是波及）
  id?: number;  // 流水號（召喚者用來數自己生了幾隻）
  own?: number; // 是誰召喚出來的（召喚者的 id）
  hit?: boolean; // 衝撞中：這一趟已經撞過玩家了
  wd?: number;  // 這一次預告總共幾秒（節拍試作會為了對拍子而伸縮）
  at?: number;  // 節拍試作：要在世界拍子走到幾秒時打下去
  left?: number; // 節拍試作：上一格看到的剩餘時間
  hop?: boolean; // 節拍試作：跳段子彈的射手變體
}
/** push：打中時推開（負數拉近）；turn：每秒轉幾弧度（彎曲的子彈） */
/** cd：打到聖棺扣幾盞（0 = 被聖棺擋下，不扣） */
export interface Proj { x: number; y: number; vx: number; vy: number; dmg: number; cd: number; life: number; push?: number; turn?: number;
  /** 跳段子彈：at 下一次落地的時間（拍子時鐘）、hops 還能跳幾次 */
  at?: number; hops?: number }
/** 留在地上的持續傷害區 */
export interface Pool { x: number; y: number; r: number; life: number; tick: number; tt: number; dmg: number; col: string }
export interface Fx { k: 'ring' | 'spark' | 'slash'; x: number; y: number; t: number; life: number; dir: number; r: number; col: string }
export interface Wave { dist: number; groups: { door: Dir4 | null; types: EType[] }[] }
export interface Interactable { kind: 'brazier' | 'door' | 'font' | 'relic' | 'coffin'; x: number; y: number; i?: number; dir?: Dir4; item?: Item }

export const COFFIN_R = 11;

/** 暫停選單的版面（畫面和點擊判定共用） */
export const MENU_TABS = ['狀態', '聖物', '設定'] as const;
export const setRows = () => beat.on ? 7 : 6; // 節拍版多一列「回到標題」
export function menuGeom() {
  const { W, safeT } = view;
  return { tabY: safeT + 8, tabH: 20, tabW: W / 3, rowY: safeT + 50, rowH: 30, minusX: W - 86, plusX: W - 24 };
}

export const G = {
  screen: 'title' as Screen,
  run: null as Run | null,
  phase: 'prep' as Phase,
  now: 0, hitstop: 0, bullet: 0, flash: 0, shake: 0, coffinFlash: 0,
  cam: { x: 0, y: 0, tx: 0, ty: 0 }, // 攝影機對準的房間座標（視窗中心）
  p: {
    x: 0, y: 0, dir: 2, st: 'idle' as PState, t: 0, step: 0, endAt: -9, buf: 0, hitDone: false,
    inv: 0, dashCd: 0, ddir: 0, precise: false, holdT: 0, chargeT: 0, cued: false, cueT: 0, spinN: -1, aim: 0,
    bAt: -9,   // B 按下的時間（防禦型判斷精準用）
    stagT: 0,  // 破綻／被震開的剩餘時間
    emp: 0,    // 強化型態剩餘時間（無敵型）
    mendT: 0,  // 慈愛光環的回血計時
    kx: 0, ky: 0, // 被擊退／拉近的速度
  },
  enemies: [] as Enemy[], projs: [] as Proj[], fx: [] as Fx[], pools: [] as Pool[], eid: 0,
  waves: [] as Wave[], waveIdx: -1, gap: 0, gapOn: false, introT: 0,
  warn: [] as { door: Dir4; n: number }[],
  banner: { s: '', t: 0 },
  /** 吸到殘段時頭上的提示：n/3（蠟燭）m 支 */
  pop: { t: 0, n: 0, m: 0 },
  prompt: '',
  // out：從目前房間哪一側抬出去；via：最後從哪個方向進到目的地（穿過好幾間時兩者可能不同）
  trans: null as null | { t: number; to: number; out: Dir4; via: Dir4; done: boolean; bx: number; by: number },
  carry: null as null | { x: number; y: number; horiz: boolean }, // 抬棺動畫中聖棺的位置和擺向
  overWhy: '', overWord: '', endT: 0,
  /** 最後一擊的慢動作。t 演了幾秒（真實時間）、s 慢動作裡過了幾秒；演完後留著，讓敗北畫面維持倒下的樣子 */
  finish: null as null | { k: 'win' | 'saint' | 'coffin'; t: number; s: number; why: string; done: boolean },
  lastKill: { x: 0, y: 0, vx: 0, vy: 0, r: 6, col: '#fff', spr: false }, // 最後倒下的敵人，慢動作裡畫牠飛出去
  stat: newStat(),   // 這間房這一場戰鬥的數據
  statPage: 0,       // 統計畫面看哪位聖徒（-1＝看全部的說明）
  statClear: false,  // 統計畫面：再按一次 A 才清除
  clearT: 0,         // 打完後倒數幾秒跳出結算畫面
  lavaT: 0,          // 站在岩漿上：距離下一次受傷還有幾秒（不在岩漿上時是 -1）
  tut: null as null | { step: number; a: number; b: number; wait: number }, // 教學房的進度（見 tutTick）
  story: 0,          // 開場故事翻到第幾頁
  mode: 'normal',    // 遊戲模式：決定敗北、打完一間房時走哪一套流程（見 MODES）
  prepAt: -9, // 進入整備階段的時間；剛打完的瞬間不接受互動，避免連打 A 誤觸
  mapPick: null as null | { to: number; path: Dir4[] }, // 出門確認：要去的房間，和依序經過的門
  mapChoose: false,         // 從聖棺開的地圖：可以用方向改選要去哪一間
  mapT: 0,
  hasSave: loadRun() !== null,
  mods: baseMods() as Mods, // 身上聖物合起來的數值修正
  sceneT: 0,                // 選角色、選棺材、復活等場景已經顯示多久
  pick: { saint: 0, coffin: 0 },
  titleSel: 0,              // 主選單選到第幾項
  prevDir: -1, nav: -1,     // 選單用：方向「剛被推到」哪一邊
  /** 聖物畫面：view 整理、pick 撿起地上的、wash 洗滌 */
  pm: { tab: 0, sel: 0, t: 0 },             // 暫停選單：分頁、選到第幾列
  drag: null as BtnKey | null,              // 編輯按鈕位置時正在拖的那一顆
  menu: { mode: 'view' as 'view' | 'pick' | 'wash', sel: 0, item: null as Item | null, confirm: false, t: 0 },
};

/** 聖物改變後重新計算數值修正 */
export function recalc() {
  const run = G.run;
  G.mods = run ? calcMods(run.relics) : baseMods();
  if (run) run.charge = Math.min(run.charge, miracleNeed());
}
export const miracleNeed = () => clamp(MIRACLE_NEED + G.mods.need, 1, 6);
export const auraR = () => AURA_R * G.mods.aura;
export const saint = () => saintDef(G.run ? G.run.saintId : SAINTS[G.pick.saint].id);
export const coffin = () => coffinDef(G.run ? G.run.coffinId : COFFINS[G.pick.coffin].id);
export const coffinMax = () => coffin().hp;
/** 光環內敵人的速度倍率：只有緩速聖棺有基本效果，聖物的修正對每具聖棺都有效 */
export const auraSlow = () => clamp((coffin().aura === 'slow' ? AURA.slow : 1) + G.mods.auraSlow, 0.3, 1);
export const empowered = () => G.p.emp > 0;
const healAmt = () => Math.max(1, HEAL + G.mods.heal);

/** 聖物畫面每一列的位置（畫面和點擊判定共用） */
export function relicRows() {
  const y0 = view.safeT + (G.menu.mode === 'pick' ? 118 : 62);
  return { y0, h: 30 };
}

export const cur = (): Room => G.run!.rooms[G.run!.cur];
export const dims = () => roomPx(cur());
/** 聖棺中心的像素座標（每個房間的格局自己決定棺位） */
/** 聖棺的位置。抬棺出發的動畫中跟著 G.carry 走 */
export const cpos = () => G.carry ?? coffinPx(cur());

/** 讓物體留在房間裡、推出障礙物和聖棺。fly = 會飛（坑擋不住） */
function solve(o: { x: number; y: number }, r: number, fly: Mover = false) {
  const { rw, rh } = dims();
  const c = cpos();
  o.x = clamp(o.x, TILE + r, rw - TILE - r);
  o.y = clamp(o.y, TILE + r, rh - TILE - r);
  pushOutTiles(cur(), o, r, fly);
  pushOut(o, c.x, c.y, r);
}

/** 打壞一格可破壞物：變成地板，有機會掉蠟燭 */
function breakTile(tx: number, ty: number) {
  const room = cur();
  if (tileAt(room, tx, ty) !== T_BREAK) return false;
  setTile(room, tx, ty, T_FLOOR);
  const x = tx * TILE + TILE / 2, y = ty * TILE + TILE / 2;
  addFx('ring', x, y, 0.25, 12, '#b08a5a');
  if (Math.random() < DROP.crate) room.items.push({ t: 'shard', x, y });
  sfx.kill();
  return true;
}

/** 打壞一個範圍內的可破壞物。hit(x, y) 判斷格子中心有沒有被打到 */
function breakIn(x0: number, y0: number, x1: number, y1: number, hit: (x: number, y: number) => boolean) {
  for (let ty = Math.floor(y0 / TILE); ty <= Math.floor(y1 / TILE); ty++)
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor(x1 / TILE); tx++)
      if (tileAt(cur(), tx, ty) === T_BREAK && hit(tx * TILE + TILE / 2, ty * TILE + TILE / 2)) breakTile(tx, ty);
}

export function doorPos(dir: Dir4, rw: number, rh: number) {
  switch (dir) {
    case 'n': return { x: rw / 2, y: TILE / 2 };
    case 's': return { x: rw / 2, y: rh - TILE / 2 };
    case 'w': return { x: TILE / 2, y: rh / 2 };
    default: return { x: rw - TILE / 2, y: rh / 2 };
  }
}
const INWARD: Record<Dir4, [number, number]> = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] };

export function interactables(): Interactable[] {
  const room = cur();
  const { rw, rh } = dims();
  const out: Interactable[] = [];
  room.lamps.forEach((t, i) => { if (!room.lampOn[i]) out.push({ kind: 'brazier', ...tileCenter(t), i }); });
  if (room.font) out.push({ kind: 'font', ...tileCenter(room.fontAt) });
  for (const it of room.items) if (it.t === 'relic') out.push({ kind: 'relic', x: it.x, y: it.y, item: it });
  for (const d of Object.keys(room.doors) as Dir4[]) {
    const p = doorPos(d, rw, rh);
    out.push({ kind: 'door', x: p.x + INWARD[d][0] * 10, y: p.y + INWARD[d][1] * 10, dir: d });
  }
  // 聖棺：抬棺選去向。排在最後，旁邊有別的東西（聖物、聖泉）時那些優先
  if (G.phase === 'prep') { const c = cpos(); out.push({ kind: 'coffin', x: c.x, y: c.y }); }
  return out;
}

const banner = (s: string, t = 1.4) => { G.banner.s = s; G.banner.t = t; };
const addFx = (k: Fx['k'], x: number, y: number, life: number, r = 8, col = '#fff', dir = 0) =>
  G.fx.push({ k, x, y, t: 0, life, dir, r, col });

// ───────────── 開局、讀檔、換房間 ─────────────

function resetRoomState() {
  G.enemies = []; G.projs = []; G.fx = []; G.warn = []; G.pools = [];
  flushDeaths();
  G.bullet = 0; G.hitstop = 0; G.gapOn = false; G.prompt = ''; G.finish = null;
  const p = G.p;
  p.st = 'idle'; p.step = 0; p.buf = 0; p.inv = 0; p.dashCd = 0; p.holdT = 0; p.endAt = -9;
  p.stagT = 0; p.emp = 0; p.mendT = 0; p.kx = 0; p.ky = 0;
}

/**
 * 攝影機：對準點會被畫在熱區（GBA SP 螢幕的位置）的中心。畫面本身是全版的，
 * 熱區不裁切任何東西。玩家在熱區內移動時鏡頭不動；走到離熱區邊緣 CAM.margin
 * 以內，鏡頭才跟著推，讓玩家留在熱區裡。房間比熱區小就固定對著房間中央。
 * snap = 換房間時直接到位。
 */
function updateCam(dt: number, snap = false) {
  const { rw, rh } = dims();
  const cam = G.cam, p = G.p;
  const axis = (pos: number, cur: number, size: number, v: number, dz: number) => {
    if (size <= v) return size / 2;
    let t = cur;
    if (pos > t + dz) t = pos - dz; else if (pos < t - dz) t = pos + dz;
    return clamp(t, v / 2, size - v / 2);
  };
  if (snap) { cam.tx = rw / 2; cam.ty = rh / 2; bumpLayout(); }
  cam.tx = axis(p.x, cam.tx, rw, view.W, view.W / 2 - CAM.marginX);
  cam.ty = axis(p.y, cam.ty, rh, VIEW_H, VIEW_H / 2 - CAM.margin);
  const k = snap ? 1 : Math.min(1, dt * CAM.ease);
  cam.x += (cam.tx - cam.x) * k;
  cam.y += (cam.ty - cam.y) * k;
}

function placePlayer(via?: Dir4) {
  const { rw, rh } = dims();
  if (via) {
    // 進房間：聖棺已經安放好了，聖人就站在它旁邊（抬棺時走在前面的那一側）。
    // 那一側被牆或坑擋住的話，改站聖棺附近最近的空地
    const from = OPP[via];
    const c = coffinPx(cur());
    const fx = c.x + INWARD[from][0] * 18, fy = c.y + INWARD[from][1] * 18;
    if (!blocked(cur(), fx, fy, PLAYER.radius + 1)) { G.p.x = fx; G.p.y = fy; }
    else {
      const s = freeSpot(cur(), (x, y) => { const q = Math.hypot(x - c.x, y - c.y); return q < 44 && q > 18; }, 0);
      G.p.x = s.x; G.p.y = s.y;
    }
    G.p.dir = snap8(INWARD[from][0], INWARD[from][1]);
  } else {
    // 開局：站在聖棺附近的空地
    const c = cpos();
    const s = freeSpot(cur(), (x, y) => Math.hypot(x - c.x, y - c.y) < 44 && Math.hypot(x - c.x, y - c.y) > 20, 0);
    G.p.x = s.x; G.p.y = s.y; G.p.dir = 2;
  }
  void rw; void rh;
  updateCam(0, true);
}

export function startNew() {
  if (beat.on) beatReset();
  G.mode = 'normal'; G.tut = null;
  G.run = newRun(DEPTH, BREADTH, SAINTS[G.pick.saint].id, COFFINS[G.pick.coffin].id);
  G.now = 0;
  recalc();
  resetRoomState();
  placePlayer();
  G.screen = 'play';
  startCombat();
}

/** 主選單的項目 */
export const titleItems = () => [
  ...(hasSaved(BEAT_KEY) ? [{ id: 'beatResume', label: '繼續' }, { id: 'beat', label: '重新開始' }] : [{ id: 'beat', label: '開始' }]),
  { id: 'tut', label: '教學' },
  { id: 'auto', label: `自動駕駛：${settings.auto ? '開' : '關'}` },
  { id: 'steps', label: `敵人踩拍：${settings.steps ? '開' : '關'}` },
  // 封存的正式模式
  ...(!CLASSIC ? [] : G.hasSave ? [{ id: 'resume', label: '舊版：繼續' }, { id: 'new', label: '舊版：重新開始' }] : [{ id: 'new', label: '舊版（無節拍）' }]),
];
export const titleGeom = () => ({ y0: Math.round(view.H * 0.3) + 48, h: 20 });

/** 進出節拍版。節拍版和封存的舊版各有自己的存檔 */
function setBeat(on: boolean) {
  if (beat.on === on) return;
  beat.on = on; beatReset();
  setSaveMode(on);
  setSaveDisabled(TEST.on);
  G.hasSave = loadRun() !== null;
}

/** 給機器人用：每一格 update 開頭先呼叫（見 bot.ts） */
export const hooks: { pre?: () => void; auto?: (on: boolean) => void } = {};

/**
 * 模擬用：用指定的聖徒開一局節拍版，把目前這間房改成指定大小、重抽格局，
 * 放進指定的敵人直接開打（不存檔、沒有援軍）。reachK 會再乘在揮擊距離上
 */
export function simRoom(saintId: string, size: SizeK, types: EType[], reachK = 1, doorShare = 0) {
  setBeat(true);
  setSaveDisabled(true); // 模擬不能蓋掉真正的存檔
  G.pick.saint = Math.max(0, SAINTS.findIndex(s => s.id === saintId));
  startNew();
  const run = G.run!, room = cur();
  for (const r of run.rooms) if (r.id !== room.id) r.opened = false;
  room.size = size; room.lit = false; room.looted = true; // 不掉寶，免得撿東西改變數值
  buildLayout(room, Math.random); tagRoom(room); bumpLayout();
  resetRoomState(); placePlayer();
  G.mods.reach *= reachK;
  beat.pressT = 1e9;
  G.stat = newStat(); G.clearT = 0;
  // doorShare：後面這一份當成援軍，第二波從門口進來（實際玩的時候援軍是成群走門的）
  const nDoor = Math.round(types.length * doorShare), doors = Object.keys(room.doors) as Dir4[];
  const native = types.slice(0, types.length - nDoor), extra = types.slice(types.length - nDoor);
  G.waves = [];
  if (native.length) G.waves.push({ dist: 0, groups: [{ door: null, types: native }] });
  if (extra.length && doors.length) G.waves.push({ dist: 1, groups: [{ door: doors[Math.floor(Math.random() * doors.length)], types: extra }] });
  else if (extra.length) G.waves.push({ dist: 0, groups: [{ door: null, types: extra }] });
  G.waveIdx = -1;
  G.phase = 'intro'; G.introT = 0.9;
  G.screen = 'play';
}

/** 教學房：和正式進度無關的一間房，一步一步教拍子、B、點燈和抬棺（見 tutTick） */
function startTutorial() {
  beatReset();
  setSaveDisabled(true); // 教學不存檔，免得蓋掉正式的進度
  G.mode = 'tut'; G.tut = { step: 0, a: 0, b: 0, wait: 0 };
  G.run = newRun(2, 1, SAINTS[G.pick.saint].id, COFFINS[0].id);
  G.run.coffin = Math.max(G.run.coffin, cur().lamps.length + SHARD.keep);
  G.now = 0;
  recalc();
  resetRoomState();
  placePlayer();
  G.screen = 'play';
  startCombat();
}
/** 教學的進度：做到了才進下一步。第 5 步在抬棺出門時結束（見 g.trans） */
function tutTick() {
  const t = G.tut!, room = cur(), was = t.step;
  if (t.step === 0 && G.phase === 'combat') t.step = 1;
  if (t.step === 1 && t.a >= TUT.a) t.step = 2;
  if (t.step === 2 && t.b >= TUT.b) t.step = 3;
  if (t.step === 3 && G.phase === 'prep') t.step = room.lamps.length && !room.lit ? 4 : 5;
  if (t.step === 4 && room.lit) t.step = 5;
  if (t.step !== was && was > 0) sfx.pickup();
}

/** 試玩模式：用編輯器交過來的模板當第一間房，直接開打。回傳有沒有成功 */
export function startTest(): boolean {
  let t: { size: SizeK; rows: string[] } | null = null;
  try { t = JSON.parse(localStorage.getItem(TESTROOM_KEY) ?? 'null'); } catch { /* 讀不到就當沒有 */ }
  if (!t || !(t.size in SIZES) || templateError(t.size, t.rows)) return false;
  setSaveDisabled(true); G.hasSave = false;
  const si = SAINTS.findIndex(x => x.id === TEST.saint), ci = COFFINS.findIndex(x => x.id === TEST.coffin);
  if (si >= 0) G.pick.saint = si;
  if (ci >= 0) G.pick.coffin = ci;
  // 兩層深、一間寬：第一間是要試的房間，後面還有一間，所以打完會回到整備而不是直接破關
  G.run = newRun(2, 1, SAINTS[G.pick.saint].id, COFFINS[G.pick.coffin].id);
  const room = cur();
  room.size = t.size; applyTemplate(room, t.rows); tagRoom(room);
  // 模板北邊沒有門的話，把通往下一間的門改到它有的那一邊
  const open = templateDoors(t.rows);
  if (!open.includes('n') && open.length) { room.doors = { [open[0]]: room.doors.n }; }
  if (TEST.budget > 0) room.budget = TEST.budget;
  bumpLayout();
  G.now = 0;
  recalc();
  resetRoomState();
  placePlayer();
  G.screen = 'play';
  startCombat();
  return true;
}

export function resume() {
  const r = loadRun();
  if (!r) { startNew(); return; }
  G.run = r;
  if (r.candles > 0) { r.coffin += r.candles; r.candles = 0; } // 舊存檔：身上的蠟燭併進聖棺
  G.now = 0;
  recalc();
  resetRoomState();
  placePlayer();
  G.screen = 'play';
  // 存檔點都在「打完之後」，所以讀回來直接是整備階段
  if (cur().looted) {
    G.phase = 'prep'; G.waves = []; G.waveIdx = -1;
    banner('回到存檔點：上一個打完的房間', 2.5);
  } else startCombat();
}

function enterRoom(to: number, via: Dir4) {
  const run = G.run!;
  // 聖棺只帶得走上限那麼多根，多的拆回殘段留在這間（下次回來還能拿）
  const extra = run.coffin - coffinMax();
  if (extra > 0) {
    run.coffin = coffinMax();
    const from = run.rooms[run.cur], c = tileCenter([from.cx, from.cy]);
    for (let i = 0; i < extra * SHARD.per; i++) from.items.push({ t: 'shard', x: c.x + (i % 6 - 2.5) * 5, y: c.y + 22 + Math.floor(i / 6) * 5 });
  }
  run.cur = to;
  run.turn = (run.turn ?? 0) + 1;
  if (!run.rooms[to].opened) { run.rooms[to].opened = true; run.rooms[to].openT = run.turn; }
  resetRoomState();
  placePlayer(via);
  startCombat();
}

// ───────────── 波次 ─────────────

/**
 * 抽一波敵人：在預算內一隻一隻抽，直到剩下的預算買不起任何一種、或數量到上限為止。
 * 能不能出現看深度和房間標籤（needs／avoid）；機率看權重，房間有敵人喜歡的標籤就加乘（likes）。
 */
export function pickWave(budget: number, depth: number, tags: RTag[]): EType[] {
  const out: EType[] = [];
  // 越高階的聖人，殘黨越多、強敵越早出現
  const rk = RANK[coffin().rank] ?? RANK[0];
  let left = budget * rk.budget;
  depth += rk.early;
  while (out.length < WAVE.cap) {
    const opts: [EType, number][] = [];
    let total = 0;
    for (const t of Object.keys(EDEF) as EType[]) {
      const d = EDEF[t];
      if (d.cost > left) continue;
      if (ONLY) { if (!ONLY.includes(t)) continue; } // 測試：只出指定的種類
      else if (depth < (beat.on ? BEAT_POOL[t] ?? 99 : d.minDepth) || !d.needs.every(x => tags.includes(x)) || d.avoid.some(x => tags.includes(x))) continue;
      let w = d.weight;
      for (const x of tags) w *= d.likes[x] ?? 1;
      opts.push([t, w]); total += w;
    }
    if (!opts.length) break;
    let roll = Math.random() * total, pick = opts[0][0];
    for (const [t, w] of opts) { roll -= w; if (roll <= 0) { pick = t; break; } }
    out.push(pick); left -= EDEF[pick].cost;
  }
  if (!out.length) out.push(ONLY ? ONLY[0] : 'grunt'); // 預算再少也至少來一隻
  return out;
}

function startCombat() {
  beat.pressT = 1e9; // 整備時就按著的 A 不算蓄力
  G.stat = newStat(); G.clearT = 0;
  if (G.tut) {
    // 教學：一次一隻雜兵，開打前先看幾拍心跳
    G.waves = [{ dist: 0, groups: [{ door: null, types: ['grunt'] }] }]; G.waveIdx = -1;
    G.phase = 'intro'; G.introT = TUT.intro;
    return;
  }
  const run = G.run!;
  const room = cur();
  const depth = room.row + 1;
  const des = desecration(run);
  const waves: Wave[] = [];

  // 第 0 波：未點亮的房間本身有原生敵人
  if (!room.lit) {
    waves.push({ dist: 0, groups: [{ door: null, types: pickWave(room.budget * (1 + WAVE.nativeDes * des), depth, room.tags) }] });
  }
  // 之後：其他已開啟未點亮的房間，依距離由近到遠各派一波
  const dist = roomDistances(run, room.id);
  const byD = new Map<number, Wave['groups']>();
  for (const r of run.rooms) {
    if (!r.opened || r.lit || r.id === room.id) continue;
    const info = dist.get(r.id);
    if (!info) continue;
    // 援軍是那間房派來的：用那間房的預算（打折）、深度和標籤
    if (!byD.has(info.d)) byD.set(info.d, []);
    byD.get(info.d)!.push({ door: info.first, types: pickWave(r.budget * WAVE.farShare * (1 + WAVE.farDes * des), r.row + 1, r.tags) });
  }
  for (const d of [...byD.keys()].sort((a, b) => a - b)) waves.push({ dist: d, groups: byD.get(d)! });

  G.waves = waves;
  G.waveIdx = -1;
  if (!waves.length) {
    G.phase = 'prep';
    saveRun(run); G.hasSave = true;
    banner('這裡很安全');
    return;
  }
  G.phase = 'intro';
  G.introT = 0.9;
  setWarn(waves[0]);
  banner('聖棺安放', 0.9);
}

function setWarn(w: Wave) {
  G.warn = w.groups.filter(g => g.door).map(g => ({ door: g.door!, n: g.types.length }));
  if (G.warn.length) sfx.warn();
}

function mkEnemy(t: EType, x: number, y: number, st: EState, tm: number, tx = x, ty = y): Enemy {
  const d = EDEF[t];
  const depth = cur().row + 1;
  return {
    t, x, y, st, tm, tx, ty, dir: 2, kx: 0, ky: 0, flash: 0, cd: 0, md: -1, bt: 0, id: ++G.eid, own: 0,
    hp: Math.round(d.hp * (1 + 0.12 * (depth - 1)) * (RANK[coffin().rank]?.hp ?? 1)),
    thP: d.thP, thC: d.thC,
    hop: beat.on && t === 'spitter' && Math.random() < BEAT.hopShare,
  };
}

function spawnWave(w: Wave) {
  const { rw, rh } = dims();
  for (const g of w.groups) {
    if (!g.door) {
      // 房間原生的敵人：分批傳送進來，每批最多 WAVE.batch 隻
      g.types.forEach((t, i) =>
        G.enemies.push(mkEnemy(t, 0, 0, 'hold', Math.floor(i / WAVE.batch) * WAVE.batchGap + (i % WAVE.batch) * 0.15)));
    } else {
      const d = doorPos(g.door, rw, rh);
      const [ix, iy] = INWARD[g.door];
      g.types.forEach((t, i) => {
        // 援軍不一定走門：一部分直接傳送到房間裡
        if (EDEF[t].still || Math.random() < WAVE.teleport) { G.enemies.push(mkEnemy(t, 0, 0, 'hold', 0.6 + i * 0.5)); return; }
        const j = (Math.random() - 0.5) * 20;
        G.enemies.push(mkEnemy(t, d.x, d.y, 'wait', i * 0.4, d.x + ix * 26 + iy * j, d.y + iy * 26 + ix * j));
      });
    }
  }
}

function genLoot(room: Room) {
  const { rw, rh } = roomPx(room);
  const c = coffinPx(room);
  const put = (t: Item['t']) => {
    const { x, y } = freeSpot(room, (x, y) => Math.hypot(x - c.x, y - c.y) > 26, 6);
    room.items.push({ t, x, y });
  };
  // 殘段：大小的花費 × 3（深處的房間點燈多要一根，所以會越來越緊，見 LAMP）。戰鬥中看不到，打完才浮起來
  for (let i = 0; i < SIZES[room.size].cost * SHARD.perCost; i++) put('shard');
  if (Math.random() < 0.35) put('heart');
  // 聖物：這一局還沒出現過的才會掉（身上的、留在地上的都算出現過），所以不會重複
  if (Math.random() < DROP.relic) {
    const run = G.run!;
    const seen = new Set<string>(run.relics.map(h => h.id));
    for (const r of run.rooms) for (const it of r.items) if (it.t === 'relic') seen.add(it.id!);
    const pool = RELICS.filter(r => !seen.has(r.id));
    if (pool.length) {
      put('relic');
      const it = room.items[room.items.length - 1];
      it.id = pool[Math.floor(Math.random() * pool.length)].id; it.washed = false;
    }
  }
}

function endCombat() {
  const run = G.run!;
  const room = cur();
  if (G.mode !== 'tut') recRoom(saint().id, G.stat.time, G.stat.hurt, G.stat.coffinHurt, G.stat.kills);
  G.phase = 'prep'; G.prepAt = G.now;
  G.bullet = 0; G.projs = []; G.warn = [];
  if (!room.looted) { room.looted = true; genLoot(room); }
  sfx.clear();
  if (room.row === run.depth - 1) {
    clearRun(); G.hasSave = false;
    G.screen = 'win'; G.endT = 0; G.sceneT = 0;
    return;
  }
  saveRun(run); G.hasSave = true;
  MODES[G.mode].roomClear();
}

/**
 * 模式的鉤子：一局裡「打完一間房」和「敗北」要走什麼流程。
 * 之後加別的模式（無盡、每日挑戰、教學……）就在 MODES 加一組，把 G.mode 指過去。
 */
export interface ModeHooks {
  roomClear(): void;          // 打倒一間房最後一個敵人之後
  defeat(why: string): void;  // 聖人倒下或聖棺被毀
}
const MODES: Record<string, ModeHooks> = {
  normal: {
    // 稍等一下再跳出這間房的結算，按下確認才回到整備
    roomClear() { G.clearT = CLEAR_DELAY; banner('淨空'); },
    // 死亡字樣 → 轉黑 → 整局結算
    defeat(why) {
      clearRun(); G.hasSave = false;
      G.overWhy = why; G.overWord = why.includes('聖棺') ? '燭滅' : '殉道';
      G.screen = 'dying'; G.endT = 0;
      G.shake = 0; G.hitstop = 0; G.flash = 0; G.bullet = 0;
      sfx.over();
    },
  },
  tut: {
    roomClear() { banner('淨空'); },
    // 教學不會輸：補滿再來
    defeat() {
      G.finish = null; G.run!.hp = PLAYER_HP; G.run!.coffin = coffinMax();
      G.p.st = 'idle'; G.p.inv = 1.5; banner('再試一次', 1.5);
    },
  },
};

function gameOver(why: string) {
  if (G.finish || G.screen === 'dying' || G.screen === 'over') return; // 已經在演了，不要重複觸發
  startFinish(why.includes('聖棺') ? 'coffin' : 'saint', why);
}

/** 最後一擊：整個世界放慢，演完才進結算或敗北畫面。這段期間誰都不會再受傷，也不收操作 */
function startFinish(k: 'win' | 'saint' | 'coffin', why = '') {
  G.finish = { k, t: 0, s: 0, why, done: false };
  G.bullet = 0; G.prompt = ''; G.banner.t = 0;
  G.shake = Math.max(G.shake, 0.2);
  sfx.finish(k === 'win');
}
function finishTick(dt: number) {
  const f = G.finish!, win = f.k === 'win', T = win ? FINISH.win : FINISH.lose;
  f.t += dt;
  const k = Math.min(1, f.t / T), s = dt * (FINISH.from + (FINISH.to - FINISH.from) * k * k);
  f.s += s;
  // 不收操作：已經揮出去的動作會慢慢做完，但不能再移動或出招
  input.dir = -1; input.aP = input.bP = false;
  G.p.buf = 0; G.p.inv = Math.max(G.p.inv, 0.01);
  G.now += s;
  if (f.k !== 'saint') updatePlayer(s);
  updateCam(dt);
  updateEnemies(s); updateProjs(s);
  for (const x of G.fx) x.t += s;
  G.fx = G.fx.filter(x => x.t < x.life);
  tickDeaths(s, goreWorld);
  if (f.t < T) return;
  f.done = true;
  if (win) { G.finish = null; endCombat(); } else MODES[G.mode].defeat(f.why);
}

const addStat = (k: keyof Stat, v: number) => { G.stat[k] += v; G.run!.stats[k] += v; };

// ───────────── 傷害 ─────────────

/** 精準 B 成功的共通演出：停頓、閃白、神蹟充能 +1（三種角色都一樣） */
function preciseFx(col: string) {
  const p = G.p;
  G.hitstop = 0.09; G.flash = 0.16;
  G.run!.charge = Math.min(miracleNeed(), G.run!.charge + 1);
  addFx('ring', p.x, p.y, 0.35, 26, col);
  sfx.precise();
}

/** 節拍試作的射擊是「拍上瞬間命中」：沿著方向走到牆、掩體或聖棺為止，回傳長度和碰到什麼 */
export function beamEnd(e: Enemy): { len: number; hit: '' | 'wall' | 'coffin' } {
  const room = cur(), c = cpos(), max = Math.min(BEAT.beam, PROJ_SPEED * EDEF[e.t].shot);
  for (let i = 3; i < max; i += 3) {
    const x = e.x + Math.cos(e.dir * Math.PI / 4) * i, y = e.y + Math.sin(e.dir * Math.PI / 4) * i;
    if (blocksShot(tileAt(room, Math.floor(x / TILE), Math.floor(y / TILE)))) return { len: i, hit: 'wall' };
    if (Math.hypot(x - c.x, y - c.y) < COFFIN_R + 1) return { len: i, hit: 'coffin' };
  }
  return { len: max, hit: '' };
}

/** 敵人 e 這一下出手會不會打到 (x, y) 半徑 r 的東西。近戰看攻擊框，遠程看射線 */
function strikeHits(e: Enemy, x: number, y: number, r: number): boolean {
  const d = EDEF[e.t];
  const ux = DX[e.dir], uy = DY[e.dir];
  const rx = x - e.x, ry = y - e.y;
  const along = rx * ux + ry * uy, perp = Math.abs(rx * uy - ry * ux);
  const k = atkKind(e.t);
  if (k === 'summon') return false;
  if (k === 'lob') return Math.hypot(x - e.tx, y - e.ty) <= d.lob!.radius + r;
  if (k === 'charge') return along > -r && along <= d.charge!.dist + r && perp <= d.r + r;
  // 跳段子彈出手時只是出現在槍口，真正的威脅在它跳的時候（見 projNear）
  if (d.shot > 0) return along > 0 && along <= (!beat.on ? PROJ_SPEED * d.shot : e.hop ? 8 : beamEnd(e).len) + r && perp <= 5 + r;
  return along > -r && along <= d.reach + hurtR(e.t) + r && perp <= d.wid / 2 + r; // 從自己的受擊範圍邊緣量起
}

/** 敵人預告的最後一小段：這時候按 B 就是精準 */
export const inWindow = (e: Enemy) => e.st === 'windup' && e.tm <= PRECISE.window;
/** 快打到玩家的子彈：這時候按 B 也是精準 */
export const projNear = (b: Proj) => {
  if (b.at !== undefined) {
    // 跳段子彈：快要落地，而且玩家在它這一跳的路上
    if (b.at - beat.t > PRECISE.window) return false;
    const v = Math.hypot(b.vx, b.vy), ux = b.vx / v, uy = b.vy / v, rx = G.p.x - b.x, ry = G.p.y - b.y;
    const s = clamp(rx * ux + ry * uy, 0, BEAT.seg);
    return Math.hypot(rx - ux * s, ry - uy * s) < PLAYER.radius + 6;
  }
  const dx = G.p.x - b.x, dy = G.p.y - b.y, d = Math.hypot(dx, dy);
  return d < PRECISE.projDist && dx * b.vx + dy * b.vy > 0;
};

/** 機器人用：現在按 B 會不會算精準（不會動到子彈） */
export const threatened = () => G.enemies.some(e => inWindow(e) && strikeHits(e, G.p.x, G.p.y, PLAYER.hurt + 2)) || G.projs.some(projNear);

/** 現在按 B 算不算精準：有敵人的預告走到最後一小段而且會打到玩家，或有子彈快打到 */
function threatNow(): boolean {
  const p = G.p;
  let hit = false;
  for (const e of G.enemies) if (inWindow(e) && strikeHits(e, p.x, p.y, PLAYER.hurt + 2)) hit = true;
  // 用精準 B 接下的子彈直接消失
  const before = G.projs.length;
  G.projs = G.projs.filter(b => !projNear(b));
  return hit || G.projs.length < before;
}

/**
 * 三種 B 鍵。每一種掛三個鉤子：
 *   press    按下 B 的瞬間。回傳有沒有真的發動（冷卻中就是 false）
 *   precise  在精準時機按下時的獎勵（三種角色共用同一個判定：敵人預告的最後一小段）
 *   onHit    玩家被打到時先問它：'pass' 攻擊穿過去、'block' 被擋下（攻擊消失）、null 照常受傷
 * 持續中的行為（移動、結束）在 updatePlayer 的狀態機裡。
 */
const B_KITS: Record<BKind, {
  press(): boolean; precise(): void; onHit(dmg: number, fx: number, fy: number): 'pass' | 'block' | null;
}> = {
  dash: {
    press() {
      const p = G.p;
      if (p.dashCd > 0 || p.st === 'dash') return false;
      p.st = 'dash'; p.t = 0; p.step = 0; p.precise = false;
      p.ddir = input.dir >= 0 ? input.dir : p.dir;
      p.dir = p.ddir;
      sfx.dash();
      return true;
    },
    precise() {
      // 精準衝刺 → 子彈時間
      G.bullet = Math.max(0.6, PLAYER.bulletTime + G.mods.bullet);
      preciseFx('#9fe8ff');
    },
    onHit() {
      const p = G.p;
      if (p.st !== 'dash') return null;
      p.inv = Math.max(p.inv, 0.3);
      return 'pass';
    },
  },
  guard: {
    press() {
      const p = G.p;
      if (p.st === 'stagger' || p.st === 'guard') return false;
      p.st = 'guard'; p.t = 0; p.step = 0; p.bAt = G.now;
      if (input.dir >= 0) p.dir = input.dir;
      sfx.cue();
      return true;
    },
    precise() {
      // 精準防禦 → 一閃：對正面的敵人高傷害反擊
      const p = G.p, c = BCFG.guard;
      preciseFx('#ffe08a');
      // 面向正要打過來的那個敵人
      let near: Enemy | null = null, nd = 1e9;
      for (const e of G.enemies) if (inWindow(e)) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < nd) { nd = d; near = e; } }
      if (near) p.dir = snap8(near.x - p.x, near.y - p.y);
      const ux = DX[p.dir], uy = DY[p.dir];
      let hits = 0;
      for (const e of G.enemies) {
        const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
        if (d > c.counterReach + hurtR(e.t)) continue;
        if (d > 8 && (dx * ux + dy * uy) / d < 0.2) continue;
        killKind = GORE.counter; if (damageEnemy(e, c.counterDmg, dx / d, dy / d, 150, 0.8)) hits++; killKind = GORE.other;
      }
      recAtk(saint().id, 'counter', hits);
      addFx('slash', p.x + ux * 18, p.y + uy * 18, 0.18, 22, '#fff3c4', p.dir);
      sfx.heavy();
    },
    onHit(dmg, fx, fy) {
      const p = G.p, c = BCFG.guard;
      if (p.st !== 'guard') return null;
      // 只擋得住正面（面向的方向和左右各一格）
      const from = snap8(fx - p.x, fy - p.y);
      const diff = Math.min((from - p.dir + 8) % 8, (p.dir - from + 8) % 8);
      if (diff > 1) return null;
      if (dmg >= 2) {
        // 重擊擋得住，但會被震開，露出破綻
        p.st = 'stagger'; p.stagT = c.breakStun;
        const kd = snap8(p.x - fx, p.y - fy);
        p.x += DX[kd] * 8; p.y += DY[kd] * 8;
        G.shake = Math.max(G.shake, 0.15); sfx.coffin();
      } else {
        const kd = snap8(p.x - fx, p.y - fy);
        p.x += DX[kd] * 3; p.y += DY[kd] * 3;
        addFx('spark', p.x + DX[p.dir] * 6, p.y + DY[p.dir] * 6, 0.15, 6, '#ffe08a');
        sfx.deny();
      }
      return 'block';
    },
  },
  ghost: {
    press() {
      const p = G.p;
      if (p.dashCd > 0 || p.st === 'ghost' || p.st === 'stagger') return false;
      p.st = 'ghost'; p.t = 0; p.step = 0; p.precise = false;
      sfx.dash();
      return true;
    },
    precise() {
      // 精準無敵 → 代幣 +1，集滿直接進入強化型態
      const p = G.p, c = BCFG.ghost, run = G.run!;
      preciseFx('#e0a0ff');
      run.tokens++;
      if (run.tokens >= c.tokens) {
        run.tokens = 0; p.emp = c.empTime; p.inv = Math.max(p.inv, c.empInv);
        addFx('ring', p.x, p.y, 0.5, 60, '#e0a0ff');
        banner('強化型態', 1.2); sfx.miracle();
      }
    },
    onHit() {
      const p = G.p;
      if (p.st !== 'ghost') return null;
      p.precise = true; // 有擋到東西就不算按空
      p.inv = Math.max(p.inv, 0.3);
      return 'pass';
    },
  },
};

/** 回傳 true = 這次攻擊被用掉了（打中或被擋下）；false = 沒打到，攻擊繼續存在 */
/** push：打中時把玩家推開幾像素（負數＝往來源拉過去）。0 就只是原本的小退一步 */
function hurtPlayer(dmg: number, fromX: number, fromY: number, push = 0): boolean {
  if (G.finish) return false;
  const p = G.p;
  const r = B_KITS[saint().b].onHit(dmg, fromX, fromY);
  if (r) return r === 'block';
  if (p.inv > 0) return false;
  G.run!.hp -= dmg; addStat('hurt', dmg);
  p.inv = PLAYER.hurtInv * G.mods.inv;
  G.shake = 0.2; G.hitstop = 0.06;
  const kd = snap8(p.x - fromX, p.y - fromY);
  if (push) {
    // 速度每秒衰減到 0.2%，所以總位移＝初速 ÷ 6.2
    const sg = Math.sign(push), v = Math.abs(push) * 6.2;
    p.kx = DX[kd] * v * sg; p.ky = DY[kd] * v * sg;
  } else { p.x += DX[kd] * 8; p.y += DY[kd] * 8; }
  if (p.st !== 'idle') { p.st = 'idle'; p.step = 0; }
  beat.count = 0;
  sfx.hurt();
  if (G.run!.hp <= 0) gameOver('聖人倒下了');
  return true;
}

function hurtCoffin(dmg: number) {
  if (G.finish) return;
  if (dmg <= 0) { const c = cpos(); addFx('spark', c.x, c.y - 10, 0.15, 5, '#cfc9ba'); sfx.step(); return; } // 波及：聖棺擋下，不扣
  G.run!.coffin -= dmg; addStat('coffinHurt', dmg);
  G.coffinFlash = 0.25; G.shake = Math.max(G.shake, 0.12);
  { const c = cpos(); addFx('spark', c.x, c.y - 14, 0.3, 9, '#ffb347'); }
  sfx.coffin();
  if (G.run!.coffin <= 0) gameOver('聖棺的燭火熄滅了');
}

/** quiet = 光環的持續傷害：不擊退、不累積仇恨 */
/** 死法：攻擊的人在呼叫 damageEnemy 前設定，打死就用這一種 */
let killKind: DeathKind = GORE.other;
/** 網址加 ?death=burst|gore|slump：全部用這一種死法（測試用） */
const FORCE_DEATH = (new URLSearchParams(location.search).get('death') as DeathKind | null) || null;
/** 死亡特效查地面：0 地板、1 擋住、2 掉下去 */
const goreWorld: World = (x, y) => { const ch = tileAt(cur(), Math.floor(x / TILE), Math.floor(y / TILE)); return ch === T_WALL || ch === T_BREAK ? 1 : ch === T_PIT || ch === T_LAVA || ch === T_VOID ? 2 : 0; };
function damageEnemy(e: Enemy, dmg: number, kx: number, ky: number, kb: number, stun = 0.25, quiet = false) {
  if (e.st === 'hold' || e.st === 'wait' || e.st === 'spawn' || e.hp <= 0) return false;
  addStat('dmg', Math.min(dmg, e.hp)); // 超過剩餘血量的部分不算
  e.hp -= dmg;
  e.flash = 0.12;
  if (!quiet) e.thP += THREAT.perDmg * dmg; // 被打會累積對玩家的仇恨
  if (!quiet && dmg >= (EDEF[e.t].armor ? STAGGER.armor : STAGGER.min) && !EDEF[e.t].still) {
    const kd = snap8(kx, ky); // 擊退也只走八方向
    e.st = 'stun'; e.tm = stun; e.kx = DX[kd] * kb; e.ky = DY[kd] * kb; e.md = -1;
  }
  addFx('spark', e.x, e.y, 0.15, 6, '#fff');
  if (e.hp <= 0) {
    sfx.kill(); addStat('kills', 1);
    if (hasSprite(e.t)) { // 有 sprite 的敵人：照死法留下屍體和血
      const d = EDEF[e.t], dir = Math.abs(kx) > 0.15 ? Math.sign(kx) : (Math.random() < 0.5 ? -1 : 1), { rw, rh } = dims();
      spawnDeath(e.t, animOf(e, d), e.x, e.y + d.r, facingOf(e), dir, FORCE_DEATH ?? killKind, d.blood ?? GORE.blood, d.tissue ?? GORE.tissue, cur(), rw, rh, goreWorld);
    }
    { const m = Math.hypot(kx, ky) || 1, v = Math.max(90, kb); G.lastKill = { x: e.x, y: e.y, vx: kx / m * v, vy: ky / m * v, r: EDEF[e.t].r, col: EDEF[e.t].col, spr: hasSprite(e.t) }; }
    addFx('ring', e.x, e.y, 0.25, 12, EDEF[e.t].col);
    const { rw, rh } = dims();
    const r = Math.random();
    const t: Item['t'] | null = r < DROP.heart ? 'heart' : r < DROP.heart + shardDrop(cur().row) ? 'shard' : null;
    // 死在坑上方（會飛的敵人）就不掉東西，不然撿不到
    if (t && tileAt(cur(), Math.floor(e.x / TILE), Math.floor(e.y / TILE)) === T_FLOOR)
      cur().items.push({ t, x: clamp(e.x, TILE + 6, rw - TILE - 6), y: clamp(e.y, TILE + 6, rh - TILE - 6) });
  }
  return true;
}

function castMiracle() {
  G.run!.charge = 0;
  const p = G.p;
  p.st = 'idle'; p.step = 0; p.buf = 0;
  let hits = 0;
  for (const e of G.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
    killKind = GORE.miracle; if (damageEnemy(e, 3, (e.x - p.x) / d, (e.y - p.y) / d, 120, 1.5)) hits++; killKind = GORE.other;
    if (e.hp > 0 && e.st !== 'hold' && e.st !== 'wait' && e.st !== 'spawn') { e.st = 'stun'; e.tm = 1.5; }
  }
  recAtk(saint().id, 'miracle', hits);
  G.projs = [];
  G.flash = 0.3; G.hitstop = 0.15; G.shake = 0.3;
  addFx('ring', p.x, p.y, 0.5, 120, '#ffe9a8');
  sfx.miracle();
}

// ───────────── 玩家 ─────────────

function beginSwing(step: number) {
  const p = G.p;
  // 節拍試作可能在打中之前就接下一招，先把這一下打完
  if (beat.on && p.st === 'swing' && !p.hitDone) { p.hitDone = true; applySwing(p.step); }
  p.st = 'swing'; p.step = step; p.t = 0; p.hitDone = false; p.buf = 0;
  if (input.dir >= 0) p.dir = input.dir; // 按下 A 的瞬間鎖定方向
  autoAim(saint().swings[step]!);
  if (step >= 3) sfx.heavy(); else sfx.swing();
}

/** 這一下打得到 (dx, dy) 方向（距離 d）嗎：正面、背後、或前後兩道 */
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** 這一刀的方向（弧度，p.aim）：先照面向，再對準附近最正、最近的敵人（AIM） */
function autoAim(sw: Swing) {
  const p = G.p;
  p.aim = p.dir * Math.PI / 4;
  if (!AIM.on || sw.arc >= 6) return;
  const base = p.aim, backs = sw.side === 'back' ? [Math.PI] : sw.side === 'both' ? [0, Math.PI] : [0];
  let best = 1e9, pick = base;
  for (const e of G.enemies) {
    if (e.hp <= 0 || e.st === 'hold' || e.st === 'wait' || e.st === 'spawn') continue;
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
    if (d > sw.reach * G.mods.reach + hurtR(e.t) + AIM.slack) continue;
    const a = Math.atan2(dy, dx);
    for (const off of backs) {
      const diff = angDiff(a, base + off);
      if (diff > AIM.ang) continue;
      const score = diff * 30 + d; // 偏一點點 ≈ 遠 30 像素
      if (score < best) { best = score; pick = a - off; }
    }
  }
  p.aim = pick;
  p.dir = snap8(Math.cos(pick), Math.sin(pick));
}

function inArc(sw: Swing, dx: number, dy: number, d: number) {
  if (sw.arc >= 6 || d <= 8) return true;
  const ux = Math.cos(G.p.aim), uy = Math.sin(G.p.aim);
  const cos = clamp((dx * ux + dy * uy) / d, -1, 1);
  const front = Math.acos(cos) <= sw.arc / 2, back = Math.acos(-cos) <= sw.arc / 2;
  return sw.side === 'back' ? back : sw.side === 'both' ? front || back : front;
}

function applySwing(step: number, spin?: Swing) {
  const p = G.p;
  const sw = spin ?? saint().swings[step]!;
  let hits = 0;
  for (const e of G.enemies) {
    const dx = e.x - p.x, dy = e.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > sw.reach * G.mods.reach + hurtR(e.t)) continue;
    if (!inArc(sw, dx, dy, d)) continue;
    const dmg = (step >= 3 ? Math.max(1, sw.dmg + G.mods.heavy) : sw.dmg) // 收尾、重擊、突刺
      + (beat.on && step >= 3 ? beat.bonus + (step === 4 ? BEAT.heavyAdd : 0) : 0)
      + (empowered() ? BCFG.ghost.empDmg : 0);
    killKind = step >= 3 ? GORE.finisher : GORE.swing; // 收尾、重擊、突刺打死的是腰斬，一般連打是噴濺
    if (damageEnemy(e, dmg, dx / d, dy / d, sw.kb)) hits++;
    killKind = GORE.other;
  }
  // 可破壞物也會被揮到
  const reach = sw.reach * G.mods.reach;
  breakIn(p.x - reach, p.y - reach, p.x + reach, p.y + reach, (x, y) => {
    const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) || 1;
    if (d > reach + 4) return false;
    return inArc(sw, dx, dy, d);
  });
  if (G.mode !== 'tut') recAtk(saint().id, (spin ? 'spin' : String(step)) as AtkK, hits);
  if (hits) { G.hitstop = step >= 3 ? 0.07 : 0.04; G.shake = Math.max(G.shake, step >= 3 ? 0.12 : 0.05); sfx.hit(); }
}

/**
 * 節拍試作的出招：下一招看「這次按 A 和上一招隔了幾格」，取最接近的格數，所以稍微偏掉也會出。
 *   第一下之後隔 1～2 格 → 第二下；第二下之後隔 1 格 → 收尾、隔 2 格 → 重擊；其他都從頭來
 */
function beatSwing() {
  const p = G.p;
  let gap = Math.max(1, Math.round((beat.pressT - beat.prev) / BEAT.grid));
  if (beat.kept && gap === 3) gap = 2; // 中間踩拍按過 B，多讓一格
  let next = 1;
  if (p.step === 1 && gap <= 2) next = 2;
  else if (p.step === 2 && gap <= 2) next = gap === 1 ? 3 : 4;
  if (next === 1) beat.count = 0;
  beatMove(next, beat.good, beat.pressT);
}
/** 出這一招，並累計踩準的次數；收尾的招式（3、4、5）把次數換成額外傷害 */
function beatMove(step: number, good: boolean, at: number) {
  if (good) { beat.count++; sfx.onBeat(); if (G.tut?.step === 1) G.tut.a++; }
  beginSwing(step); // 會先把上一招打完，所以加成要在這之後才換成新的
  beat.prev = at; beat.kept = false;
  // 下一招最早的時間照世界的格子算，不是照這次按下的時間，所以按得再快也快不過譜面
  const slot = Math.round(Math.max(at, beat.lock) / BEAT.grid);
  beat.lock = (slot + (BEAT.lock[step] ?? 1)) * BEAT.grid - BEAT.early;
  beat.bonus = 0;
  if (step >= 3) {
    beat.bonus = Math.min(BEAT.maxBonus, beat.count); beat.count = 0;
    if (beat.bonus) addFx('ring', G.p.x, G.p.y, 0.25, 14 + beat.bonus * 6, '#ffd76a');
  }
}
/** A 一直按著、已經過了一格：開始蓄力 */
const beatHolding = () => beat.on && G.phase !== 'prep' && input.a && beat.t - beat.pressT >= BEAT.grid;

function updatePlayer(dt: number) {
  const p = G.p;
  if (p.kx || p.ky) {
    // 被擊退或拉近：滑一段，撞到牆會被 solve 擋下
    p.x += p.kx * dt; p.y += p.ky * dt;
    const f = Math.pow(0.002, dt); p.kx *= f; p.ky *= f;
    if (Math.hypot(p.kx, p.ky) < 6) p.kx = p.ky = 0;
    solve(p, PLAYER.radius, 'player');
  }
  const combat = G.phase !== 'prep';
  const run = G.run!;
  const sd = saint();
  const emp = empowered();
  const speed = PLAYER.speed * sd.speed * G.mods.move * (emp ? BCFG.ghost.empMove : 1);
  if (combat && p.emp > 0) p.emp -= dt;
  p.inv -= dt; p.dashCd -= dt; p.buf -= dt; p.cueT -= dt;
  p.holdT = input.a ? p.holdT + dt : 0;

  if (combat && (input.aP || input.bP) && input.a && input.b
    && Math.abs(input.aAt - input.bAt) < 0.12 && run.charge >= miracleNeed()) {
    castMiracle();
    return;
  }
  if (input.bP) beat.bT = beat.t;
  const stepWas = p.step, bNow = beat.on ? beat.bT >= 0 : input.bP, bAt = beat.bT;
  beat.bT = -9;
  if (bNow && B_KITS[sd.b].press() && combat) {
    const sharp = threatNow();
    if (sharp) {
      // 在敵人預告的最後一小段按下 B = 精準。這一下一定躲得掉
      p.precise = true; addStat('precise', 1);
      p.inv = Math.max(p.inv, PRECISE.window + 0.2);
      B_KITS[sd.b].precise();
    }
    if (beat.on) {
      // 踩拍（或精準）的 B 佔掉譜上的一格，連段不斷；亂按就從頭來
      const good = beatJudge(false, bAt);
      if ((good || sharp) && G.tut?.step === 2) G.tut.b++;
      if ((good || sharp) && stepWas > 0 && stepWas < 3) { p.step = stepWas; beat.kept = true; if (good) beat.count++; }
      else { p.step = 0; beat.count = 0; }
    }
  }
  if (combat && input.aP) { p.buf = COMBO.buffer; if (beat.on) beatPress(); }

  let mx = 0, my = 0;
  if (p.st === 'dash') {
    p.t += dt;
    mx = DX[p.ddir] * PLAYER.dashSpeed; my = DY[p.ddir] * PLAYER.dashSpeed;
    if (p.t >= PLAYER.dashTime) { p.st = 'idle'; p.dashCd = (beat.on ? BEAT.dashCd : PLAYER.dashCd) * G.mods.dashCd; p.endAt = -9; }
  } else if (p.st === 'guard') {
    // 舉盾：放開 B 就收起來。可以轉向、慢慢移動
    if (!input.b) p.st = 'idle';
    else if (input.dir >= 0) { p.dir = input.dir; mx = DX[p.dir] * speed * BCFG.guard.move; my = DY[p.dir] * speed * BCFG.guard.move; }
  } else if (p.st === 'ghost') {
    // 無敵窗口很短；沒有東西打過來就是按空，露出破綻
    p.t += dt;
    if (input.dir >= 0) { p.dir = input.dir; mx = DX[p.dir] * speed * 0.6; my = DY[p.dir] * speed * 0.6; }
    if (p.t >= BCFG.ghost.time) {
      p.dashCd = BCFG.ghost.cd * G.mods.dashCd; p.endAt = -9;
      // 節拍試作：連段中踩拍按的，按空也不露破綻，不然規則會只對這位聖徒失效（冷卻照算）
      if (p.precise || (beat.on && beat.kept)) p.st = 'idle'; else { p.st = 'stagger'; p.stagT = BCFG.ghost.whiff; }
    }
  } else if (p.st === 'stagger') {
    p.stagT -= dt;
    if (p.stagT <= 0) p.st = 'idle';
  } else if (p.st === 'swing') {
    const sw = sd.swings[p.step]!;
    p.t += dt * G.mods.atkSpd * (emp ? BCFG.ghost.empAtk : 1);
    if (p.t < 0.1) { mx = Math.cos(p.aim) * (sw.lunge ?? 40); my = Math.sin(p.aim) * (sw.lunge ?? 40); }
    if (!p.hitDone && p.t >= sw.hit) { p.hitDone = true; applySwing(p.step); }
    if (beat.on) {
      if (p.buf > 0 && beat.t >= beat.lock) beatSwing();
      else if (beatHolding() && p.hitDone && p.step !== 5) { p.st = 'charge'; p.chargeT = beat.t - beat.pressT; p.spinN = -1; }
      else if (p.t >= sw.dur) { p.st = 'idle'; p.endAt = G.now; if (p.step >= 3) p.step = 0; }
    } else if (p.buf > 0 && p.step < 3 && p.t >= sw.dur * COMBO.cancel) beginSwing(p.step + 1);
    else if (p.t >= sw.dur) {
      p.st = 'idle'; p.endAt = G.now; p.cued = false;
      if (p.step >= 3) p.step = 0;
    }
  } else if (p.st === 'charge') {
    const before = p.chargeT;
    p.chargeT = beat.on ? beat.t - beat.pressT : p.chargeT + dt;
    const full = beat.on ? BEAT.hold * BEAT.grid : COMBO.chargeFull;
    if (before < full && p.chargeT >= full) sfx.charged();
    // 鞭子：按著就一直甩圈，每拍打一次（舊模式每 0.45 秒）
    if (sd.spin) {
      const per = beat.on ? BEAT.grid * BEAT.whole : 0.45;
      const n = Math.floor((beat.on ? beat.t : p.chargeT) / per);
      if (n !== p.spinN) { if (p.spinN >= 0) { applySwing(0, sd.spin); addFx('ring', p.x, p.y, 0.2, sd.spin.reach * G.mods.reach, '#e0a0ff'); sfx.swing(); } p.spinN = n; }
    }
    if (input.dir >= 0) { p.dir = input.dir; mx = DX[p.dir] * speed * 0.4; my = DY[p.dir] * speed * 0.4; }
    if (!input.a && beat.on) {
      // 放開的那一刻也要踩拍。早放最多半格還是會出招
      if (p.chargeT >= (BEAT.hold - 0.5) * BEAT.grid) beatMove(5, beatJudge(false), beat.t); else p.st = 'idle';
    } else if (!input.a) { if (p.chargeT >= COMBO.chargeFull) beginSwing(5); else p.st = 'idle'; }
  } else {
    const since = G.now - p.endAt;
    // 第二下之後過了連段窗口：提示「現在按是重擊」
    if (!beat.on && p.step === 2 && !p.cued && since > COMBO.chain) { p.cued = true; p.cueT = 0.12; sfx.cue(); }
    if (beat.on) { if (p.step > 0 && beat.t - beat.prev > BEAT.grid * (beat.kept ? 3.5 : 2.5) + COMBO.buffer) { p.step = 0; beat.count = 0; } }
    else if (p.step > 0 && since > COMBO.delayEnd) p.step = 0;
    if (beat.on && combat && p.buf > 0 && beat.t >= beat.lock) beatSwing();
    else if (!beat.on && combat && p.buf > 0) {
      let next = 1;
      if (p.step === 1 && since <= COMBO.chain) next = 2;
      else if (p.step === 2) next = since <= COMBO.chain ? 3 : 4;
      beginSwing(next);
    } else {
      if (beat.on) { if (combat && beatHolding()) { p.st = 'charge'; p.chargeT = beat.t - beat.pressT; p.spinN = -1; } }
      else if (combat && p.holdT >= COMBO.holdToCharge) { p.st = 'charge'; p.chargeT = 0; p.step = 0; p.spinN = -1; }
      if (input.dir >= 0) { p.dir = input.dir; mx = DX[p.dir] * speed; my = DY[p.dir] * speed; }
    }
  }

  p.x += mx * dt; p.y += my * dt;
  const { rw, rh } = dims();
  const r = PLAYER.radius;
  solve(p, r, 'player');
  void rw; void rh;
}

/** 聖棺的碰撞是長方形（半寬 7、半高 11）。用長方形，貼著它滑動時才會是直的 */
// 聖棺的碰撞是膠囊形（兩個半圓夾一段直線）：半徑 7、中段半長 4，和畫面上 14×22 的棺材差不多。
// 圓角讓人和敵人繞著它走時會滑過去，不會被四個角頂住。抬著往左右走時整個橫過來
const COFFIN_CR = 7, COFFIN_SEG = 4;
/** 從聖棺中軸上最近的點指向 (x, y) 的向量和距離 */
function coffinGap(x: number, y: number, cx: number, cy: number) {
  const horiz = !!G.carry && G.carry.horiz;
  const ax = horiz ? clamp(x, cx - COFFIN_SEG, cx + COFFIN_SEG) : cx;
  const ay = horiz ? cy : clamp(y, cy - COFFIN_SEG, cy + COFFIN_SEG);
  const dx = x - ax, dy = y - ay;
  return { dx, dy, d: Math.hypot(dx, dy) };
}
const inCoffin = (x: number, y: number, r: number, cx: number, cy: number) =>
  coffinGap(x, y, cx, cy).d < COFFIN_CR + r;

/** 把物體推出聖棺：沿著離中軸最近的方向推出去 */
function pushOut(o: { x: number; y: number }, cx: number, cy: number, r: number) {
  const g = coffinGap(o.x, o.y, cx, cy), need = COFFIN_CR + r;
  if (g.d >= need) return;
  if (g.d > 0.01) { o.x += g.dx / g.d * (need - g.d); o.y += g.dy / g.d * (need - g.d); }
  else o.x += need; // 剛好在中軸上：隨便挑一邊
}

/** 玩家現在能不能穿過敵人：位移中（衝刺）、無敵型的無敵、以及受傷後的無敵時間 */
const phasing = () => G.p.st === 'dash' || G.p.st === 'ghost' || G.p.inv > 0;

// ───────────── 敵人 ─────────────

/**
 * 彈幕樣式：給定發射的人、方向、傷害，回傳這一次要射出的子彈。
 * 要加新樣式就在這裡加一個函式，再把代號加進 config 的 PatternId。
 */
const PATTERNS: Record<PatternId, (e: Enemy, ang: number, dmg: number, life: number, push: number) => Proj[]> = {
  single: (e, a, dmg, life, push) => [shot(e, a, dmg, life, push)],
  // 扇形三發
  fan3: (e, a, dmg, life, push) => [-0.33, 0, 0.33].map(o => shot(e, a + o, dmg, life, push)),
  // 兩發往外張開再彎回來的弧線
  curve2: (e, a, dmg, life, push) => [-1, 1].map(sg => ({ ...shot(e, a + sg * 0.6, dmg, life, push), turn: -sg * 0.9 })),
};
const shot = (e: Enemy, a: number, dmg: number, life: number, push: number): Proj =>
  ({ x: e.x + Math.cos(a) * 6, y: e.y + Math.sin(a) * 6, vx: Math.cos(a) * PROJ_SPEED, vy: Math.sin(a) * PROJ_SPEED, dmg, life, push,
    cd: e.aim === 'c' ? coffinDmg(e.t, true) : COFFIN_DMG.splashShot });

/** 預告結束、出手。回傳 true 表示這一招自己接管了後續狀態（例如衝撞），不要進硬直 */
function strike(e: Enemy): boolean {
  const d = EDEF[e.t];
  const dmg = d.dmg + Math.floor(cur().row / 5);
  const ux = DX[e.dir], uy = DY[e.dir];
  const kind = atkKind(e.t), push = d.push ?? 0;
  const c = cpos();
  const cd = coffinDmg(e.t, e.aim === 'c'); // 對聖棺另外算，不吃深度加成
  if (kind === 'shot' && beat.on && !e.hop) {
    // 拍上命中：整條線一次結算。玩家擋在前面就由玩家吃下，後面的聖棺沒事
    const end = beamEnd(e);
    let len = end.len, hit = end.hit;
    const rx = G.p.x - e.x, ry = G.p.y - e.y, m = Math.hypot(ux, uy), along = (rx * ux + ry * uy) / m, perp = Math.abs(rx * uy - ry * ux) / m;
    if (along > 0 && along <= len + PLAYER.hurt && perp < PLAYER.hurt + 1 && hurtPlayer(dmg, e.x, e.y, push)) { len = along; hit = ''; }
    const ca = Math.cos(e.dir * Math.PI / 4), sa = Math.sin(e.dir * Math.PI / 4);
    addFx('slash', e.x + ca * len / 2, e.y + sa * len / 2, 0.14, len / 2, '#d8ffd0', e.dir); sfx.swing();
    if (G.screen === 'play' && hit === 'coffin') { if (e.aim === 'c') hurtCoffin(cd); else { addFx('spark', e.x + ca * len, e.y + sa * len, 0.15, 5, '#cfc9ba'); sfx.step(); } }
    if (hit === 'wall') breakTile(Math.floor((e.x + ca * len) / TILE), Math.floor((e.y + sa * len) / TILE));
    return false;
  }
  if (kind === 'shot' && beat.on) {
    const w = BEAT.grid * BEAT.whole;
    for (const b of PATTERNS.single(e, e.dir * Math.PI / 4, dmg, d.shot, push))
      G.projs.push({ ...b, at: beatLand(w * (G.bullet > 0 ? 1 / PLAYER.bulletScale : 1)), hops: Math.max(1, Math.round(d.shot / w)) });
    return false;
  }
  if (kind === 'shot') {
    G.projs.push(...PATTERNS[d.pattern ?? 'single'](e, e.dir * Math.PI / 4, dmg, d.shot, push));
    return false;
  }
  if (kind === 'summon') {
    // 在自己附近生出小兵（有傳送預告），不佔預算
    const sm = d.summon!;
    const have = G.enemies.filter(m => m.own === e.id && m.hp > 0).length;
    for (let i = 0; i < Math.min(sm.n, sm.max - have); i++) {
      const sp = freeSpot(cur(), (x, y) => { const q = Math.hypot(x - e.x, y - e.y); return q > 14 && q < 44; });
      const m = mkEnemy(sm.type, sp.x, sp.y, 'spawn', WAVE.tpWarn);
      m.own = e.id; G.enemies.push(m);
    }
    addFx('ring', e.x, e.y, 0.4, 26, d.col); sfx.warn();
    return false;
  }
  if (kind === 'lob') {
    // 落點爆開：範圍內的玩家和聖棺受傷，掩體被炸壞
    const L = d.lob!, x = e.tx, y = e.ty;
    addFx('ring', x, y, 0.3, L.radius, d.col); sfx.heavy();
    // 從落點中心往外推；剛好站在正中央就往遠離投擲者的方向推
    const mid = Math.hypot(G.p.x - x, G.p.y - y) < 5;
    if (Math.hypot(G.p.x - x, G.p.y - y) <= L.radius + PLAYER.hurt) hurtPlayer(dmg, mid ? e.x : x, mid ? e.y : y, push);
    if (G.screen === 'play' && Math.hypot(c.x - x, c.y - y) <= L.radius + COFFIN_R) hurtCoffin(cd);
    breakIn(x - L.radius, y - L.radius, x + L.radius, y + L.radius, (bx, by) => Math.hypot(bx - x, by - y) <= L.radius + 4);
    if (L.pool > 0) G.pools.push({ x, y, r: L.radius, life: L.pool, tick: L.tick, tt: L.tick, dmg, col: d.col });
    return false;
  }
  if (kind === 'charge') {
    e.st = 'charge'; e.tm = d.charge!.dist / d.charge!.spd; e.hit = false; e.md = -1;
    sfx.swing();
    return true;
  }
  const inBox = (tx: number, ty: number, tr: number) => strikeHits(e, tx, ty, tr);
  addFx('slash', e.x + ux * d.reach / 2, e.y + uy * d.reach / 2, 0.12, d.reach / 2, '#ffd0c0', e.dir);
  if (inBox(G.p.x, G.p.y, PLAYER.hurt)) hurtPlayer(dmg, e.x, e.y, push);
  if (G.screen === 'play' && inBox(c.x, c.y, COFFIN_R)) hurtCoffin(cd);
  // 敵人的攻擊也會打壞掩體
  breakIn(e.x - d.reach - 8, e.y - d.reach - 8, e.x + d.reach + 8, e.y + d.reach + 8, (x, y) => inBox(x, y, 6));
  return false;
}

/**
 * 敵人只能朝八方向移動。朝 (dx, dy) 的方向走一步；換方向有遲滯，
 * 避免在兩個方向的交界來回抖動。
 */
function step8(e: Enemy, dx: number, dy: number, spd: number, dt: number, sticky = true) {
  const m = Math.hypot(dx, dy);
  if (m < 0.5) return;
  const ang = Math.atan2(dy, dx);
  let d = snap8(dx, dy);
  // sticky：換方向有遲滯。跟著流場走的時候關掉，路徑點一換就要馬上轉
  if (sticky && e.md >= 0 && d !== e.md) {
    const c = e.md * Math.PI / 4;
    const diff = Math.atan2(Math.sin(ang - c), Math.cos(ang - c));
    if (Math.abs(diff) < Math.PI / 8 + 0.2) d = e.md;
  }
  const step = Math.min(spd * dt, m);
  // 前面被聖棺或障礙物擋住，就改走相鄰的方向繞過去（先試偏向目標的那一側），仍然只走八方向。
  // 往前多看幾個像素，還沒撞上就先轉，才不會頂著牆不動
  const c = cpos(), room = cur();
  const def = EDEF[e.t], r = def.r;
  const look = Math.max(step, 3);
  const side = Math.atan2(Math.sin(ang - d * Math.PI / 4), Math.cos(ang - d * Math.PI / 4)) >= 0 ? 1 : -1;
  for (const o of [0, side, -side, 2 * side, -2 * side]) {
    const dd = (d + o + 8) % 8;
    const lx = e.x + DX[dd] * look, ly = e.y + DY[dd] * look;
    if (inCoffin(lx, ly, r, c.x, c.y) || blocked(room, lx, ly, r - 1.5, def.fly)) continue;
    e.md = dd;
    e.x += DX[dd] * step; e.y += DY[dd] * step;
    return;
  }
  e.md = -1;
}

/**
 * 朝目標前進，用流場：從目標往外算出每一格離目標幾步，敵人永遠往步數比較小的鄰格走，
 * 所以會自己繞過障礙物，不會直直撞上去。只有已經貼近目標（中間確定沒東西）才直接走過去。
 * 兩種情況都只走八方向。
 */
function moveToward(e: Enemy, tx: number, ty: number, spd: number, dt: number) {
  const d = EDEF[e.t], room = cur();
  const dist = Math.hypot(tx - e.x, ty - e.y);
  if (dist < TILE * 1.6 && clearLine(room, e.x, e.y, tx, ty, d.r, d.fly)) { step8(e, tx - e.x, ty - e.y, spd, dt); return; }
  const n = nextStep(room, e.x, e.y, tx, ty, d.fly);
  step8(e, n.x - e.x, n.y - e.y, spd, dt, false);
}

/** 開始預告。節拍試作裡照這種敵人的節奏（RHYTHM）落下；現在開始對不上就先不出手，等下一格再試 */
function startWind(e: Enemy) {
  const r = RHYTHM[e.t], w = beat.on && r?.wind ? r.wind : EDEF[e.t].wind;
  if (beat.on) {
    // 子彈時間裡預告走得慢，所以落點抓遠一點；畫面上的長度還是原本的
    const slow = G.bullet > 0 ? 1 / PLAYER.bulletScale : 1;
    const at = beatPlan(w * slow, r?.every ?? BEAT.whole, r?.phase ?? 0);
    if (at === null) return;
    e.at = at; e.left = at - beat.t;
    e.tm = e.wd = e.left / slow;
  } else e.tm = e.wd = w;
  e.st = 'windup';
}
/** 節拍試作：預告的剩餘時間直接從拍子算，打擊停頓或子彈時間之後也還是落在拍子上 */
function beatWind(e: Enemy) {
  const left = Math.max(0, e.at! - beat.t);
  e.tm = e.left! > 0 ? e.tm * left / e.left! : 0;
  e.left = left;
}
/** 子彈時間開始或結束：重新挑一個落點，速度才會跟著變 */
function beatRetime() {
  const slow = G.bullet > 0;
  if (slow === beat.slow) return;
  beat.slow = slow;
  for (const e of G.enemies) if (e.st === 'windup' && e.at !== undefined) {
    // 三拍的敵人這時候先求近，落在最近的整拍就好，不然會突然差很久
    e.at = beatLand(e.tm * (slow ? 1 / PLAYER.bulletScale : 1), BEAT.whole, RHYTHM[e.t]?.phase ?? 0); e.left = e.at - beat.t;
  }
  for (const b of G.projs) if (b.at !== undefined) b.at = beatLand((b.at - beat.t) * (slow ? 1 / PLAYER.bulletScale : PLAYER.bulletScale));
}

function updateEnemies(dt: number) {
  if (beat.on) beatRetime();
  const { x: cx, y: cy } = cpos();
  const room = cur();
  const p = G.p;
  const anyActive = G.enemies.some(e => e.st !== 'hold');
  for (const e of G.enemies) {
    const d = EDEF[e.t];
    e.flash -= dt; e.cd -= dt;
    if (e.st === 'hold') {
      // 還沒到場。時間到了才決定傳送到哪裡：避開聖棺和玩家身邊。
      // 場上已經沒有敵人時，下一批會提早來，不讓玩家乾等
      e.tm -= dt * (anyActive ? 1 : 4);
      if (e.tm <= 0) {
        const sp = freeSpot(room, (x, y) => Math.hypot(x - cx, y - cy) > 40 && Math.hypot(x - p.x, y - p.y) > 44);
        e.x = sp.x; e.y = sp.y;
        e.st = 'spawn'; e.tm = WAVE.tpWarn; sfx.warn();
      }
      continue;
    }
    if (e.st === 'wait') { e.tm -= dt; if (e.tm <= 0) e.st = 'enter'; continue; }
    if (e.st === 'spawn') { e.tm -= dt; if (e.tm <= 0) e.st = 'chase'; continue; }
    const inAura = Math.hypot(e.x - cx, e.y - cy) < auraR();
    // 試作「敵人踩拍」：戰鬥中走路的速度集中在每拍落地前（平均不變），會飛的照舊
    const stepK = beat.on && settings.steps && G.phase === 'combat' && !d.fly ? stepPulse(RHYTHM[e.t]?.phase ?? 0) : 1;
    const spd = d.spd * (inAura ? auraSlow() : 1) * stepK;
    // 焚香聖棺：光環內的敵人每隔一段時間受傷
    if (inAura && coffin().aura === 'burn') {
      e.bt += dt;
      if (e.bt >= AURA.burnEvery) { e.bt = 0; damageEnemy(e, AURA.burnDmg, 0, 0, 0, 0, true); addFx('spark', e.x, e.y - 4, 0.25, 6, '#ff8a5a'); }
    }

    if (e.st === 'enter') {
      const dx = e.tx - e.x, dy = e.ty - e.y, dist = Math.hypot(dx, dy);
      // 從門外走進來：這一段人還在牆的範圍裡，所以直接走、不做障礙判定
      // （用一般的走法會因為四周都是牆而原地不動）。走太久也直接放行，免得卡在門口
      e.tm -= dt; // 進場前的等待已經倒數到 0，接著往負的數，當成進場計時
      if (dist < 3 || e.tm < -2.5) e.st = 'chase';
      else { const s = Math.min(spd * 1.4 * dt, dist); e.x += dx / dist * s; e.y += dy / dist * s; e.md = snap8(dx, dy); }
      continue;
    }
    if (e.st === 'stun') {
      e.x += e.kx * dt; e.y += e.ky * dt;
      const f = Math.pow(0.002, dt); e.kx *= f; e.ky *= f;
      e.tm -= dt; if (e.tm <= 0) e.st = 'chase';
    } else if (e.st === 'windup') {
      if (beat.on) beatWind(e); else e.tm -= dt;
      if (e.tm <= 0) { if (!strike(e)) { e.st = 'recover'; e.tm = d.rec; } e.cd = 0; }
    } else if (e.st === 'charge') {
      // 衝撞中：直直往前。撞到玩家造成傷害（一趟只算一次）；撞到聖棺、牆、掩體就停
      const ch = d.charge!, ux = DX[e.dir], uy = DY[e.dir];
      const v = ch.spd * (inAura ? auraSlow() : 1) * dt;
      const nx = e.x + ux * v, ny = e.y + uy * v;
      const dmg = d.dmg + Math.floor(room.row / 5);
      let stop = false;
      if (inCoffin(nx, ny, bodyR(e.t), cx, cy)) { hurtCoffin(coffinDmg(e.t, e.aim === 'c')); stop = true; }
      else if (blocked(room, nx, ny, d.r - 1, d.fly)) { breakIn(nx - d.r - 2, ny - d.r - 2, nx + d.r + 2, ny + d.r + 2, () => true); stop = true; }
      else { e.x = nx; e.y = ny; }
      if (!e.hit && Math.hypot(p.x - e.x, p.y - e.y) < hurtR(e.t) + PLAYER.hurt - 2) { e.hit = true; hurtPlayer(dmg, e.x - ux * 8, e.y - uy * 8, d.push ?? 0); }
      e.tm -= dt;
      if (stop || e.tm <= 0) { e.st = 'recover'; e.tm = d.rec; if (stop) { G.shake = Math.max(G.shake, 0.1); addFx('spark', nx, ny, 0.2, 8, '#fff'); } }
    } else if (e.st === 'recover') {
      e.tm -= dt; if (e.tm <= 0) e.st = 'chase';
    } else {
      if (e.thP > d.thP) e.thP = Math.max(d.thP, e.thP - THREAT.decay * dt);
      const onPlayer = e.thP >= e.thC; // 仇恨高的那邊就是目標
      e.aim = onPlayer ? 'p' : 'c';
      const tx = onPlayer ? p.x : cx, ty = onPlayer ? p.y : cy, tr = onPlayer ? PLAYER.hurt : COFFIN_R;
      const dx = tx - e.x, dy = ty - e.y, dist = Math.hypot(dx, dy) || 1;
      const kind = atkKind(e.t);
      const ang = Math.atan2(dy, dx);
      const sn = snap8(dx, dy);
      const err = Math.atan2(Math.sin(ang - sn * Math.PI / 4), Math.cos(ang - sn * Math.PI / 4));
      if (d.still) {
        // 固定不動的：只能等目標進到打得到的地方
        if (kind === 'summon') {
          if (G.enemies.filter(m => m.own === e.id && m.hp > 0).length < d.summon!.max) { startWind(e); }
        } else if (dist <= d.far && Math.abs(err) < 0.3 && clearLine(room, e.x, e.y, tx, ty, 0, true, true)) {
          e.dir = sn; startWind(e);
        } else e.dir = sn;
      } else if (kind === 'lob') {
        // 投擲：不用看得到目標，進射程就丟。落點在預告開始時就定下來
        if (dist > d.far) moveToward(e, tx, ty, spd, dt);
        else { e.tx = tx; e.ty = ty; e.dir = sn; startWind(e); }
      } else if (kind === 'shot' || kind === 'charge') {
        // 衝撞要的是「走得過去」，射擊要的是「子彈打得到」
        const los = kind === 'charge' ? clearLine(room, e.x, e.y, tx, ty, d.r - 1, d.fly) : clearLine(room, e.x, e.y, tx, ty, 0, true, true);
        // 太近就後退；但被逼到牆邊退不了太久（cd 很負）就照樣出手
        if (d.near > 0 && dist < d.near && e.cd > -2.5) step8(e, -dx, -dy, spd, dt);
        else if (dist > d.far || !los) moveToward(e, tx, ty, spd, dt);
        else if (Math.abs(err) > 0.12 && e.cd > -2.5) {
          // 只能朝八方向射：走到「和目標對齊在八方向線上」的那個位置
          step8(e, tx - DX[sn] * dist - e.x, ty - DY[sn] * dist - e.y, spd, dt);
        } else if (e.cd <= 0) { e.dir = sn; startWind(e); }
      } else if (dist <= d.reach * 0.75 + hurtR(e.t) + tr && clearLine(room, e.x, e.y, tx, ty, 0, true, true)) {
        e.dir = snap8(dx, dy); startWind(e);
      } else moveToward(e, tx, ty, spd, dt);
    }
  }

  const live = G.enemies.filter(e => e.hp > 0);
  // 玩家對敵人：玩家永遠撞不贏，被推開的是玩家。位移或無敵中直接穿過去。
  // 例外：持盾的聖徒舉盾時站得住，換成敵人被擋在外面。會飛的敵人不算（牠在頭上）
  if (!phasing()) {
    const hold = p.st === 'guard';
    for (const e of live) {
      if (e.st === 'wait' || e.st === 'hold' || e.st === 'spawn' || e.st === 'enter' || EDEF[e.t].fly) continue;
      const min = bodyR(e.t) + PLAYER.radius;
      let dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy);
      if (d >= min) continue;
      if (d < 0.01) { dx = DX[(e.dir + 4) % 8]; dy = DY[(e.dir + 4) % 8]; d = Math.hypot(dx, dy); }
      const push = Math.min(min - d, BODY.playerPush * dt);
      if (hold && !EDEF[e.t].still && e.st !== 'charge') { e.x -= dx / d * push; e.y -= dy / d * push; }
      else { p.x += dx / d * push; p.y += dy / d * push; }
    }
    solve(p, PLAYER.radius, 'player');
  }
  const mass = (e: Enemy) => massOf(e.t) * (e.st === 'charge' ? BODY.chargeMass : 1);
  for (let i = 0; i < live.length; i++) {
    const a = live[i];
    if (a.st === 'wait' || a.st === 'hold') continue;
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j];
      if (b.st === 'wait' || b.st === 'hold') continue;
      const min = bodyR(a.t) + bodyR(b.t);
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d < min && d > 0.01) {
        // 依重量分配：輕的被推開比較多。固定不動的（無限重）完全不動，由另一隻全部讓開
        const ma = mass(a), mb = mass(b);
        if (ma === Infinity && mb === Infinity) continue;
        const fa = ma === Infinity ? 0 : mb === Infinity ? 1 : mb / (ma + mb);
        const k = (min - d) / d;
        a.x -= dx * k * fa; a.y -= dy * k * fa;
        b.x += dx * k * (1 - fa); b.y += dy * k * (1 - fa);
      }
    }
    if (a.st !== 'enter') {
      solve(a, EDEF[a.t].r, EDEF[a.t].fly);
    }
  }
  G.enemies = live;
}

/** 跳段子彈：平常停著不傷人，到了拍上往前跳一段，這一段路上碰到的才算打中。回傳還在不在 */
function hopProj(b: Proj): boolean {
  if (beat.t < b.at!) return true;
  const room = cur(), c = cpos(), v = Math.hypot(b.vx, b.vy), ux = b.vx / v, uy = b.vy / v;
  let tested = false;
  for (let i = 0; i < BEAT.seg; i += 2) {
    b.x += ux * 2; b.y += uy * 2;
    const tx = Math.floor(b.x / TILE), ty = Math.floor(b.y / TILE);
    if (blocksShot(tileAt(room, tx, ty))) { breakTile(tx, ty); return false; }
    if (Math.hypot(b.x - c.x, b.y - c.y) < COFFIN_R + 1) {
      if (b.cd > 0) hurtCoffin(b.cd); else { addFx('spark', b.x, b.y, 0.15, 5, '#cfc9ba'); sfx.step(); }
      return false;
    }
    if (!tested && Math.hypot(b.x - G.p.x, b.y - G.p.y) < PLAYER.hurt + 1) {
      tested = true;
      if (hurtPlayer(b.dmg, b.x - b.vx, b.y - b.vy, b.push ?? 0)) return false;
    }
  }
  b.at = beatLand(BEAT.grid * BEAT.whole * (G.bullet > 0 ? 1 / PLAYER.bulletScale : 1) - BEAT.late);
  return --b.hops! > 0;
}

function updateProjs(dt: number) {
  const room = cur(), c = cpos();
  G.projs = G.projs.filter(b => {
    if (b.at !== undefined) return hopProj(b);
    if (b.turn) { const a = b.turn * dt, cs = Math.cos(a), sn = Math.sin(a), vx = b.vx; b.vx = vx * cs - b.vy * sn; b.vy = vx * sn + b.vy * cs; }
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.life <= 0) { addFx('spark', b.x, b.y, 0.15, 5, '#9cff8a'); return false; }
    // 牆和可破壞物擋子彈（可破壞物會被打壞）；坑不擋
    const tx = Math.floor(b.x / TILE), ty = Math.floor(b.y / TILE);
    if (blocksShot(tileAt(room, tx, ty))) { breakTile(tx, ty); return false; }
    if (Math.hypot(b.x - c.x, b.y - c.y) < COFFIN_R + 1) {
      // 衝著聖棺來的才扣燭火；打玩家的流彈被聖棺擋下
      if (b.cd > 0) hurtCoffin(b.cd); else { addFx('spark', b.x, b.y, 0.15, 5, '#cfc9ba'); sfx.step(); }
      return false;
    }
    // 來源取子彈後方的一點，這樣推開是順著子彈飛的方向、拉近是往射手那邊
    if (Math.hypot(b.x - G.p.x, b.y - G.p.y) < PLAYER.hurt + 1) return !hurtPlayer(b.dmg, b.x - b.vx, b.y - b.vy, b.push ?? 0);
    return true;
  });
  // 地上的持續傷害區：站在裡面每隔一段時間受傷一次
  G.pools = G.pools.filter(o => {
    o.life -= dt; o.tt -= dt;
    if (o.tt <= 0) {
      o.tt = o.tick;
      if (Math.hypot(G.p.x - o.x, G.p.y - o.y) <= o.r + PLAYER.radius - 2) hurtPlayer(o.dmg, o.x, o.y);
    }
    return o.life > 0;
  });
}

// ───────────── 階段流程 ─────────────

function updateFlow(dt: number) {
  if (G.phase === 'combat') {
    addStat('time', dt);
    // 統計：每 0.25 秒看一次敵人有多擠
    if (G.mode !== 'tut' && Math.floor(G.stat.time / 0.25) !== Math.floor((G.stat.time - dt) / 0.25)) {
      const p = G.p, live = G.enemies.filter(e => e.hp > 0 && e.st !== 'spawn');
      if (live.length) {
        const near = live.filter(e => Math.hypot(e.x - p.x, e.y - p.y) <= 32).length;
        let nn: number | null = null;
        if (live.length > 1) {
          let s = 0;
          for (const a of live) { let m = 1e9; for (const b of live) if (a !== b) m = Math.min(m, Math.hypot(a.x - b.x, a.y - b.y)); s += m; }
          nn = s / live.length;
        }
        recSample(saint().id, near, nn);
      }
    }
  }
  // 岩漿：腳下那一格是岩漿就持續受傷。擋不掉，但衝刺和無敵時間內不算
  {
    const p = G.p, run = G.run!;
    if (tileAt(cur(), Math.floor(p.x / TILE), Math.floor(p.y / TILE)) === T_LAVA) {
      if (G.lavaT < 0) G.lavaT = LAVA.first;
      G.lavaT -= dt;
      if (G.lavaT <= 0) {
        G.lavaT = LAVA.tick;
        if (p.inv <= 0 && p.st !== 'dash' && p.st !== 'ghost') {
          run.hp -= LAVA.dmg; addStat('hurt', LAVA.dmg);
          p.inv = LAVA.inv; G.shake = Math.max(G.shake, 0.1);
          addFx('spark', p.x, p.y + 3, 0.25, 7, '#ff8a3a'); sfx.hurt();
          if (run.hp <= 0) { gameOver('聖人倒下了'); return; }
        }
      }
    } else G.lavaT = -1;
  }
  // 慈愛聖棺：戰鬥中站在光環裡緩慢回復愛心
  if (G.phase === 'combat' && coffin().aura === 'mend') {
    const c = cpos(), p = G.p, run = G.run!;
    if (Math.hypot(p.x - c.x, p.y - c.y) < auraR() && run.hp < PLAYER_HP) {
      p.mendT += dt;
      if (p.mendT >= AURA.mendEvery) { p.mendT = 0; run.hp++; addFx('ring', p.x, p.y, 0.4, 14, '#8ae0a0'); sfx.pickup(); }
    }
  }
  if (G.phase === 'intro') {
    G.introT -= dt;
    if (G.introT <= 0) { G.phase = 'combat'; G.waveIdx = 0; G.warn = []; spawnWave(G.waves[0]); }
  } else if (G.phase === 'combat' && G.enemies.length === 0) {
    if (G.tut && G.tut.step < 3) {
      // 教學：還沒學會就再派一隻
      if ((G.tut.wait += dt) >= TUT.respawn) { G.tut.wait = 0; spawnWave(G.waves[0]); }
    } else if (G.waveIdx + 1 < G.waves.length) {
      if (!G.gapOn) { G.gapOn = true; G.gap = WAVE.gap; setWarn(G.waves[G.waveIdx + 1]); banner('援軍接近', 1.2); }
      G.gap -= dt;
      if (G.gap <= 0) { G.gapOn = false; G.warn = []; G.waveIdx++; spawnWave(G.waves[G.waveIdx]); }
    } else startFinish('win');
  } else if (G.phase === 'prep') prepTick(dt);
}

/** 戰鬥結束後，地上的殘段和愛心先發光浮起 RISE 秒，再花約 FLY 秒飛到玩家身上 */
const ABSORB = { rise: 0.4, fly: 0.5, stagger: 0.04 };
/** 加殘段：滿 3 段變成聖棺的一根蠟燭（房間裡可以超過上限，離開時多的留在原地） */
function addShards(n: number) {
  const run = G.run!;
  run.shards = (run.shards ?? 0) + n;
  while (run.shards >= SHARD.per) { run.shards -= SHARD.per; run.coffin++; }
  G.pop = { t: 1.4, n: run.shards, m: run.coffin };
}

function prepTick(dt: number) {
  const run = G.run!;
  const room = cur();
  const p = G.p;
  let changed = false;
  let k = 0;
  room.items = room.items.filter(it => {
    if (it.t === 'relic') return true; // 聖物要按 A 才撿，不會自己飛過來
    if (it.t === 'heart' && run.hp >= PLAYER_HP) { it.ft = undefined; return true; } // 滿血就留在原地
    it.ft = (it.ft ?? -ABSORB.stagger * k++) + dt; // 一個接一個飛，不要同時到
    if (it.ft < ABSORB.rise) return true;
    const dx = p.x - it.x, dy = p.y - (it.y + 0) - 4, d = Math.hypot(dx, dy);
    const v = (60 + 500 * Math.min(1, (it.ft - ABSORB.rise) / ABSORB.fly)) * dt;
    if (d > Math.max(6, v)) { it.x += dx / d * v; it.y += dy / d * v; return true; }
    if (it.t === 'heart') run.hp = Math.min(PLAYER_HP, run.hp + healAmt());
    else addShards(it.t === 'shard' ? 1 : SHARD.per); // 舊存檔的蠟燭、燭火各算一根
    sfx.pickup(); changed = true;
    return false;
  });

  let best: Interactable | null = null, bd = 22;
  for (const it of interactables()) {
    // 聖棺比較大，從邊緣算距離；而且只在附近沒有別的東西可互動時才輪到它
    const d = Math.hypot(it.x - p.x, it.y - p.y) - (it.kind === 'coffin' ? COFFIN_R : 0);
    if (it.kind === 'coffin' ? !best && d < 14 : d < bd) { bd = d; best = it; }
  }
  G.prompt = '';
  // 剛打完的瞬間、或 A 還在連打中，都不算互動，避免最後一擊順手按出門
  const ready = G.now - G.prepAt > 0.45 && input.aGap > 0.4;
  if (best) {
    if (best.kind === 'brazier') {
      const total = room.lamps.length, placed = room.lampOn.filter(Boolean).length;
      G.prompt = `A：放上蠟燭（${placed}/${total}，聖棺 ${run.coffin} 根）`;
      if (input.aP && ready) {
        if (run.coffin > SHARD.keep) {
          run.coffin--; room.lampOn[best.i!] = true; changed = true;
          if (room.lampOn.every(Boolean)) {
            // 全部放滿：整間點亮，每個蠟燭點各放一圈光
            room.lit = true;
            for (const t of room.lamps) { const q = tileCenter(t); addFx('ring', q.x, q.y, 0.7, 90, '#ffe9a8'); }
            sfx.light(); banner('房間已點亮');
          } else {
            addFx('ring', best.x, best.y, 0.45, 46, '#ffd27a');
            sfx.step(); banner(`蠟燭 ${placed + 1}/${total}`);
          }
        } else { sfx.deny(); banner(run.coffin > 0 ? '聖棺只剩最後一根蠟燭' : '蠟燭不足'); }
      }
    } else if (best.kind === 'font') {
      const dirty = run.relics.some(h => !h.washed);
      G.prompt = room.font === 2 ? '聖泉已經乾了' : dirty ? 'A：在聖泉洗滌聖物（只能洗一件）' : '聖泉（身上沒有需要洗滌的聖物）';
      if (input.aP && ready) {
        if (room.font === 1 && dirty) openRelics('wash', null); else sfx.deny();
      }
    } else if (best.kind === 'relic') {
      const d = relicDef(best.item!.id!);
      G.prompt = best.item!.washed ? `A：撿起 ${d.name}` : `A：查看聖物「${d.verse}」`;
      if (input.aP && ready) openRelics('pick', best.item!);
    } else if (best.kind === 'coffin') {
      // 和聖棺互動：開地圖選目的地，已點亮的房間可以一路穿過去
      const routes = carryRoutes(run), first = defaultDest(run, routes);
      if (first !== null) {
        G.prompt = 'A：抬棺，選擇去向';
        if (input.aP && ready) {
          G.mapPick = { to: first, path: routes.get(first)! }; G.mapChoose = true;
          G.mapT = 0; G.screen = 'map'; sfx.cue();
        }
      }
    } else {
      const to = run.rooms[room.doors[best.dir!]!];
      G.prompt = `A：抬棺前往 深度 ${to.row + 1}${to.opened ? (to.lit ? '（已點亮）' : '（未點亮）') : '（未開啟）'}`;
      // 出門要確認：先開地圖標出目的地，再按一次 A 才走
      if (input.aP && ready) { G.mapPick = { to: to.id, path: [best.dir!] }; G.mapChoose = false; G.mapT = 0; G.screen = 'map'; sfx.cue(); }
    }
  }
  if (changed) saveRun(run);
}

// ───────────── 聖物畫面 ─────────────

export function openRelics(mode: 'view' | 'pick' | 'wash', item: Item | null) {
  const run = G.run!;
  let sel = 0;
  if (mode === 'wash') sel = Math.max(0, run.relics.findIndex(h => !h.washed));
  G.menu = { mode, sel, item, confirm: false, t: 0 };
  G.screen = 'relics';
  sfx.cue();
}

function relicsTick(dt: number) {
  const run = G.run!, m = G.menu, room = cur();
  m.t += dt;
  const close = () => { G.screen = 'play'; G.prepAt = G.now - 0.2; };
  const n = run.relics.length;
  const full = n >= MAX_RELICS;
  // 選擇：推方向，或直接點那一列
  const rows = relicRows();
  let sel = m.sel;
  if (G.nav === 6) sel--; else if (G.nav === 2) sel++;
  if (input.downP && input.downY >= rows.y0 && input.downY < rows.y0 + rows.h * MAX_RELICS)
    sel = Math.floor((input.downY - rows.y0) / rows.h);
  sel = clamp(sel, 0, Math.max(0, n - 1));
  if (sel !== m.sel) { m.sel = sel; m.confirm = false; sfx.cue(); }

  if (input.bP || input.startP || input.selectP) { close(); return; }
  if (!(input.aP && m.t > 0.35 && input.aGap > 0.3)) return;

  if (m.mode === 'pick') {
    const it = m.item!;
    if (full) {
      // 滿了：和選到的那一件交換，舊的留在地上
      const old = run.relics[m.sel];
      run.relics[m.sel] = { id: it.id!, washed: !!it.washed };
      it.id = old.id; it.washed = old.washed;
    } else {
      run.relics.push({ id: it.id!, washed: !!it.washed });
      room.items = room.items.filter(x => x !== it);
    }
    recalc(); saveRun(run); sfx.pickup();
    banner(run.relics.some(h => !h.washed) ? '未洗滌的聖物帶著詛咒' : '取得聖物', 2);
    close();
  } else if (m.mode === 'wash') {
    const h = run.relics[m.sel];
    if (!h || h.washed || room.font !== 1) { sfx.deny(); return; }
    h.washed = true; room.font = 2;
    recalc(); saveRun(run); sfx.light();
    banner(`${relicDef(h.id).name}：${relicDef(h.id).blessText}`, 3);
    close();
  }
}

/** 丟掉選到的那一件（要按兩次），會留在這個房間的地上 */
function discardSelected() {
  const run = G.run!, m = G.menu, room = cur();
  const h = run.relics[m.sel];
  if (!h) return;
  if (!m.confirm) { m.confirm = true; sfx.cue(); return; }
  run.relics.splice(m.sel, 1);
  const { rw, rh } = dims();
  room.items.push({
    t: 'relic', id: h.id, washed: h.washed,
    x: clamp(G.p.x, TILE + 10, rw - TILE - 10), y: clamp(G.p.y + 12, TILE + 10, rh - TILE - 10),
  });
  // 腳下那一格如果是障礙物，就放在玩家站的位置
  const dropped = room.items[room.items.length - 1];
  if (blocked(room, dropped.x, dropped.y, 3)) { dropped.x = G.p.x; dropped.y = G.p.y; }
  m.confirm = false; m.sel = clamp(m.sel, 0, Math.max(0, run.relics.length - 1));
  recalc(); saveRun(run); sfx.door();
}

// ───────────── 暫停選單 ─────────────

export function openMenu() {
  G.screen = 'pause';
  G.pm.t = 0; G.pm.sel = 0;
  G.menu.mode = 'view'; G.menu.sel = 0; G.menu.confirm = false;
}

function menuTick(dt: number) {
  const pm = G.pm, run = G.run!, g = menuGeom();
  pm.t += dt;
  if (pm.t > 0.2 && (input.startP || input.bP)) { G.screen = 'play'; G.prepAt = G.now - 0.2; return; }

  // 換分頁：推左右、按另一顆選單鍵，或直接點分頁
  let tab = pm.tab;
  const n = MENU_TABS.length;
  if (G.nav === 0 || input.selectP) tab = (tab + 1) % n;
  else if (G.nav === 4) tab = (tab + n - 1) % n;
  if (input.downP && input.downY >= g.tabY - 4 && input.downY < g.tabY + g.tabH + 4) tab = clamp(Math.floor(input.downX / g.tabW), 0, n - 1);
  if (tab !== pm.tab) { pm.tab = tab; pm.sel = 0; G.menu.sel = 0; G.menu.confirm = false; sfx.cue(); return; }

  const a = input.aP && pm.t > 0.3 && input.aGap > 0.25;
  const tapRow = (y0: number, h: number, count: number) =>
    input.downP && input.downY >= y0 && input.downY < y0 + h * count
      ? Math.floor((input.downY - y0) / h) : -1;

  if (pm.tab === 1) {
    // 聖物：檢視說明；整備階段可以丟棄，戰鬥中只能看
    const m = G.menu, rows = relicRows();
    let sel = m.sel;
    if (G.nav === 6) sel--; else if (G.nav === 2) sel++;
    const t = tapRow(rows.y0, rows.h, MAX_RELICS);
    if (t >= 0) sel = t;
    sel = clamp(sel, 0, Math.max(0, run.relics.length - 1));
    if (sel !== m.sel) { m.sel = sel; m.confirm = false; sfx.cue(); }
    if (a) { if (G.phase === 'prep') discardSelected(); else sfx.deny(); }
  } else if (pm.tab === 2) {
    let sel = pm.sel;
    if (G.nav === 6) sel--; else if (G.nav === 2) sel++;
    const t = tapRow(g.rowY, g.rowH, setRows());
    if (t >= 0) sel = t;
    sel = clamp(sel, 0, setRows() - 1);
    if (sel !== pm.sel) { pm.sel = sel; sfx.cue(); }
    // 點 －／＋ 調整；按 A 則是往上加，到頂後繞回最小
    const near = (x: number) => t >= 0 && Math.abs(input.downX - x) < 20;
    const step = near(g.minusX) ? -1 : near(g.plusX) ? 1 : 0;
    if (pm.sel === 0) {
      if (step) setVolume(settings.vol + step * 0.25);
      else if (a) setVolume(settings.vol >= 1 ? 0 : settings.vol + 0.25);
      if (step || a) sfx.cue();
    } else if (pm.sel === 1) {
      if (step) setBtnScale(settings.btn + step * BTN_STEP);
      else if (a) setBtnScale(settings.btn >= BTN_MAX - 0.01 ? BTN_MIN : settings.btn + BTN_STEP);
      if (step || a) sfx.cue();
    } else if (pm.sel === 2 && (a || (t === 2 && input.downX > view.W * 0.5))) {
      G.screen = 'layout'; G.drag = null; G.sceneT = 0; sfx.cue();
    } else if (pm.sel === 3 && (a || (t === 3 && input.downX > view.W * 0.5))) {
      resetPositions(); sfx.light(); banner('按鈕位置已恢復預設');
    } else if (pm.sel === 4 && (a || step || (t === 4 && input.downX > view.W * 0.5))) {
      settings.stats = !settings.stats; saveSettings(); sfx.cue();
    } else if (pm.sel === 5 && (a || (t === 5 && input.downX > view.W * 0.5))) {
      G.screen = 'stats'; G.sceneT = 0; G.statPage = SAINTS.findIndex(s => s.id === saint().id); sfx.cue();
    } else if (pm.sel === 6 && (a || (t === 6 && input.downX > view.W * 0.5))) {
      setBeat(false); G.screen = 'title'; G.sceneT = 0; sfx.cue();
    }
  }
}

/** 編輯按鈕位置：直接拖曳搖桿、A、B 三顆 */
function layoutTick() {
  if (G.sceneT > 0.3 && (input.startP || input.selectP)) { G.drag = null; saveSettings(); G.screen = 'pause'; return; }
  if (input.downP && !input.startP && !input.selectP) {
    const L = layout();
    let best: BtnKey | null = null, bd = 1e9;
    for (const k of ['pad', 'A', 'B'] as BtnKey[]) {
      const d = Math.hypot(input.downX - L[k].x, input.downY - L[k].y) - L[k].r;
      if (d < 16 && d < bd) { bd = d; best = k; }
    }
    G.drag = best;
  }
  if (G.drag && input.held) {
    const k = G.drag, o = settings.pos[k];
    let L = layout();
    o.x += input.px - L[k].x; o.y += input.py - L[k].y;
    // 版面會把位置夾在螢幕下半部裡；把夾掉的部分從位移扣回來，才不會越拖越遠
    L = layout();
    o.x += L[k].x - input.px; o.y += L[k].y - input.py;
  } else if (G.drag) { G.drag = null; saveSettings(); }
}

/** 選擇畫面：推左右，或點卡片的左右兩側來切換。回傳 -1、0、1 */
function pickNav(): number {
  if (G.nav === 0) return 1;
  if (G.nav === 4) return -1;
  if (input.tapP) return input.downX < view.W * 0.3 ? -1 : input.downX > view.W * 0.7 ? 1 : 0;
  return 0;
}

// ───────────── 主更新 ─────────────

export function update(dt: number) {
  hooks.pre?.();
  const g = G;
  if (g.banner.t > 0) g.banner.t -= dt;
  if (g.pop.t > 0) g.pop.t -= dt;
  if (g.flash > 0) g.flash -= dt;

  // 選單用的方向：只在「剛推過去」的那一格算一次
  g.nav = input.dir !== g.prevDir && input.dir >= 0 ? input.dir : -1;
  g.prevDir = input.dir;
  if (input.leftP) g.nav = 4; else if (input.rightP) g.nav = 0;
  g.sceneT += dt;
  const go = (s: Screen) => { if (s === 'title') { setBeat(false); g.mode = 'normal'; g.tut = null; } g.screen = s; g.sceneT = 0; sfx.cue(); };
  const ok = g.sceneT > 0.35 && (input.aP || input.startP);

  if (g.screen === 'title') {
    if (g.sceneT < 0.35) return;
    const items = titleItems(), tg = titleGeom();
    g.titleSel = Math.min(g.titleSel, items.length - 1);
    if (g.nav === 2 || g.nav === 6) { g.titleSel = (g.titleSel + (g.nav === 2 ? 1 : items.length - 1)) % items.length; sfx.cue(); }
    const row = input.downP ? Math.floor((input.downY - tg.y0) / tg.h) : -1;
    const tap = input.downP && Math.abs(input.downX - view.W / 2) < 66 && row >= 0 && row < items.length;
    if (tap) g.titleSel = row;
    if (tap || input.aP || input.startP) {
      const id = items[g.titleSel].id;
      if (id === 'resume') resume();
      else if (id === 'beatResume') { setBeat(true); setSaveDisabled(TEST.on); resume(); }
      else if (id === 'tut') { setBeat(true); startTutorial(); }
      else if (id === 'steps') { settings.steps = !settings.steps; saveSettings(); sfx.cue(); }
      else if (id === 'auto') { settings.auto = !settings.auto; hooks.auto?.(settings.auto); sfx.cue(); }
      else { setBeat(id === 'beat'); setSaveDisabled(TEST.on); g.story = 0; go(id === 'beat' ? 'story' : 'saint'); }
    }
    return;
  }
  if (g.screen === 'beat') {
    // 節拍試作的說明：拍子已經在走，可以先看著跟
    const n = beatTick(dt);
    beat.vis = 1;
    if (n >= 0) sfx.heart(n % BEAT.whole === 0, 1, 0);
    if (ok || (g.sceneT > 0.35 && input.tapP)) { sfx.door(); startNew(); } else if (input.bP) go('coffin');
    return;
  }
  if (g.screen === 'story') {
    // 開場故事：A 翻頁，B 略過
    if (ok) { if (++g.story >= STORY.length) go('saint'); else { g.sceneT = 0; sfx.cue(); } }
    else if (input.bP) go('saint');
    return;
  }
  if (g.screen === 'tutend') {
    if (g.sceneT > 0.8 && (input.aP || input.tapP || input.startP)) go('title');
    return;
  }
  if (g.screen === 'saint') {
    // 目前只有一位聖人，左右切換先留著
    const d = pickNav();
    if (d) { g.pick.saint = (g.pick.saint + d + SAINTS.length) % SAINTS.length; sfx.cue(); }
    if (ok) go('coffin'); else if (input.bP) go('title');
    return;
  }
  if (g.screen === 'coffin') {
    const d = pickNav();
    if (d) { g.pick.coffin = (g.pick.coffin + d + COFFINS.length) % COFFINS.length; sfx.cue(); }
    if (ok && beat.on) go('beat'); else if (ok) { sfx.door(); startNew(); } else if (input.bP) go('saint');
    return;
  }
  if (g.screen === 'clear') {
    // 這間房的結算：按下確認才回到整備。確認後 A 要重新算間隔，免得順手按到互動
    if (g.sceneT > 0.5 && (input.aP || input.tapP || input.startP)) { g.screen = 'play'; g.prepAt = g.now; sfx.cue(); }
    return;
  }
  if (g.screen === 'dying') {
    // 敗北演出：字樣停一下、轉黑，然後進整局結算
    g.endT += dt;
    if (g.endT >= DEATH.hold + DEATH.fade + DEATH.black) { g.screen = 'over'; g.endT = 0; }
    return;
  }
  if (g.screen === 'over') {
    g.endT += dt;
    if (g.endT > 0.8 && (input.aP || input.tapP || input.startP)) go('title');
    return;
  }
  if (g.screen === 'win') {
    // 過關 → 棺中的聖人復活
    g.endT += dt;
    if (g.endT > 0.8 && (input.aP || input.tapP || input.startP)) { go('revive'); sfx.miracle(); }
    return;
  }
  if (g.screen === 'revive') {
    if (g.sceneT > 4.2 && (input.aP || input.tapP || input.startP)) go('title');
    return;
  }
  if (g.screen === 'relics') { relicsTick(dt); return; }
  if (g.screen === 'pause') { menuTick(dt); return; }
  if (g.screen === 'layout') { layoutTick(); return; }
  if (g.screen === 'stats') {
    // 戰鬥統計：左右換聖徒，A 兩次清除，B 或選單鍵回去
    if (g.nav === 0 || g.nav === 4) { g.statPage = (g.statPage + (g.nav === 0 ? 1 : SAINTS.length - 1)) % SAINTS.length; g.statClear = false; sfx.cue(); }
    if (g.sceneT > 0.3 && input.aP) { if (g.statClear) { clearStats(); g.statClear = false; sfx.light(); banner('統計已清除'); } else { g.statClear = true; sfx.cue(); } }
    if (g.sceneT > 0.3 && (input.bP || input.startP || input.selectP)) { g.statClear = false; g.screen = 'pause'; sfx.cue(); }
    return;
  }
  if (g.screen === 'map') {
    g.mapT += dt;
    if (g.mapPick && g.mapChoose && g.nav >= 0 && g.nav % 2 === 0) {
      // 從聖棺開的：推方向改選。地圖上方是深處，所以上＝北
      const dir = (['e', 's', 'w', 'n'] as Dir4[])[g.nav / 2];
      const routes = carryRoutes(g.run!), to = nextDest(g.run!, routes.keys(), g.mapPick.to, dir);
      if (to !== null) { g.mapPick = { to, path: routes.get(to)! }; sfx.cue(); } else sfx.deny();
    }
    if (g.mapPick) {
      // 出門確認：A 確認、B 或選單鍵取消。剛開啟的一瞬間不收 A，避免連按直接確認
      if (input.aP && g.mapT > 0.35 && input.aGap > 0.4) {
        // 抬棺出發：聖人站到聖棺前面（要去的那一側），帶著它一步一步走
        const c0 = coffinPx(cur());
        const path = g.mapPick.path, out = path[0];
        g.trans = { t: 0, to: g.mapPick.to, out, via: path[path.length - 1], done: false, bx: c0.x, by: c0.y };
        g.carry = { x: c0.x, y: c0.y, horiz: out === 'e' || out === 'w' };
        g.p.st = 'idle'; g.prompt = '';
        g.mapPick = null; g.screen = 'play'; sfx.door();
      } else if (input.bP || input.startP || input.selectP) { g.mapPick = null; g.screen = 'play'; }
    } else if (input.startP || input.selectP || input.aP || input.bP) g.screen = 'play';
    return;
  }

  if (g.tut && g.screen === 'play') tutTick();

  // 拍子一直走，打擊停頓也不停；開選單才會停。只有戰鬥中聽得到；打完放慢、變弱，剩燭火和影子微微起伏
  if (beat.on) {
    const fight = g.phase !== 'prep', n = beatTick(g.finish ? dt * 0.3 : fight ? dt : dt * BEAT.calmRate);
    if (n >= 0 && fight && !g.finish) {
      sfx.heart(n % BEAT.whole === 0, clamp(g.run!.coffin / coffinMax(), 0, 1), clamp(desecration(g.run!) / BEAT.swayDes, 0, 1));
      if (n % (BEAT.whole * 4) === 0) sfx.toll();
    }
    beat.vis = fight ? Math.min(1, beat.vis + dt / 0.4) : Math.max(BEAT.calmVis, beat.vis - dt / 1.2);
  }

  if (g.trans) {
    const tr = g.trans, walk = CARRY.steps * CARRY.stepT;
    const before = Math.floor(Math.min(tr.t, walk) / CARRY.stepT);
    tr.t += dt;
    if (!tr.done) {
      // 一步＝前半段往前挪、後半段停住；走完三步才轉暗
      const tt = Math.min(tr.t, walk), k = Math.floor(tt / CARRY.stepT);
      const off = (Math.min(CARRY.steps, k) + (k < CARRY.steps ? Math.min(1, (tt - k * CARRY.stepT) / (CARRY.stepT * 0.5)) : 0)) * CARRY.stepLen;
      const ox = -INWARD[tr.out][0], oy = -INWARD[tr.out][1];
      g.carry = { x: tr.bx + ox * off, y: tr.by + oy * off, horiz: ox !== 0 };
      g.p.x = g.carry.x + ox * 17; g.p.y = g.carry.y + oy * 17; g.p.dir = snap8(ox, oy);
      if (k > before && k <= CARRY.steps) sfx.step();
      if (tr.t >= walk + CARRY.fade) {
        tr.done = true; g.carry = null;
        if (g.tut) { g.trans = null; g.screen = 'tutend'; g.sceneT = 0; sfx.miracle(); return; } // 教學到此結束
        enterRoom(tr.to, tr.via);
      }
    }
    if (tr.t >= walk + CARRY.fade * 2) g.trans = null;
    return;
  }
  if (g.clearT > 0) {
    g.clearT -= dt;
    if (g.clearT <= 0 && g.screen === 'play') { g.screen = 'clear'; g.sceneT = 0; }
  }
  // 戰鬥中兩顆選單鍵都只是暫停；整備階段才看得到地圖
  if (g.phase === 'prep') {
    if (input.selectP) { g.mapPick = null; g.screen = 'map'; return; }
    if (input.startP) { openMenu(); return; }
  } else if (!g.finish && (input.startP || input.selectP)) { openMenu(); return; }

  if (g.shake > 0) g.shake -= dt;
  if (g.coffinFlash > 0) g.coffinFlash -= dt;
  if (g.hitstop > 0) {
    g.hitstop -= dt;
    // 節拍試作：停頓時拍子還在走，這時按的也要算，不然踩準的會被吃掉
    if (beat.on && input.aP && g.phase !== 'prep') { beatPress(); g.p.buf = COMBO.buffer; }
    if (beat.on && input.bP) beat.bT = beat.t;
    return;
  }
  if (g.finish) { finishTick(dt); return; }

  g.now += dt;
  const edt = dt * (g.bullet > 0 ? PLAYER.bulletScale : 1);
  if (g.bullet > 0) g.bullet -= dt;

  updatePlayer(dt);
  updateCam(dt);
  if (g.screen !== 'play' || g.finish) return;
  updateEnemies(edt);
  if (g.screen !== 'play' || g.finish) return;
  updateProjs(edt);
  if (g.screen !== 'play' || g.finish) return;
  updateFlow(dt);
  for (const f of g.fx) f.t += dt;
  g.fx = g.fx.filter(f => f.t < f.life);
  tickDeaths(edt, goreWorld);
}
