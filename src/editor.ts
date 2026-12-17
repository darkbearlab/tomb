// 房間模板編輯器（電腦用，獨立頁面 editor.html）。
// 畫好的模板存在這台電腦的 localStorage；「試玩」把目前這張圖交給遊戲本體開一場戰鬥。

import { SIZES, EDEF, TESTROOM_KEY, type SizeK, type EType } from './config';
import {
  TEMPLATES, TEMPLATE_KEY, T_FLOOR, T_WALL, T_BREAK, T_PIT, T_LAVA, T_VOID,
  doorCells, reach, applyTemplate, templateDoors, templateError, roomTags, loadSavedTemplates, type SavedTemplate,
} from './layout';
import { SAINTS, COFFINS } from './relics';
import type { Room, Dir4 } from './map';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const CELL = 30;

const BRUSHES: { ch: string; name: string; col: string; note: string }[] = [
  { ch: T_FLOOR, name: '地板', col: '#3b3846', note: '' },
  { ch: T_WALL, name: '牆／柱', col: '#6b6680', note: '擋路、擋子彈、打不壞' },
  { ch: T_BREAK, name: '可破壞物', col: '#9a6f3a', note: '擋路、擋子彈，打得壞' },
  { ch: T_PIT, name: '坑', col: '#07060a', note: '擋路，子彈和飛行敵人可過' },
  { ch: T_LAVA, name: '岩漿', col: '#b8401c', note: '玩家可走但受傷；地面敵人不進去' },
  { ch: 'C', name: '聖棺', col: '#c9a84a', note: '剛好一個；點了會搬過去' },
  { ch: T_VOID, name: '虛空', col: '#1c1a24', note: '房間外面，用來挖出不規則形狀' },
  { ch: 'L', name: '蠟燭點', col: '#ffb347', note: '數量看房間大小；不夠的自動補' },
  { ch: 'F', name: '聖泉', col: '#5ec8f0', note: '最多一個；不擺就自動放右上' },
];
const UNIQUE = ['C', 'F']; // 整張圖只能有一個的東西
const DIR_NAME: Record<Dir4, string> = { n: '北', s: '南', w: '西', e: '東' };
const SIZE_NAME: Record<SizeK, string> = { S: '小', M: '中', T: '直長', L: '大' };
const TAG_NAME: Record<string, string> = { tight: '狹小', vast: '寬廣', open: '空曠', walled: '牆柱多', cover: '有掩體', pits: '有坑', lava: '有岩漿' };
const ENEMY_NAME: Record<EType, string> = {
  grunt: '雜兵', defiler: '褻瀆者', spitter: '吐酸者', bat: '蝙蝠', bomber: '投彈者', fouler: '投毒者',
  charger: '衝撞者', basher: '擊退者', hooker: '拉近者', nest: '巢穴', barrager: '彈幕者', turret: '砲台',
};

// ───────────── 狀態 ─────────────

let saved: SavedTemplate[] = loadSavedTemplates();
let size: SizeK = 'M';
let grid: string[][] = [];
let curId: string | null = null; // 正在編輯的是哪一份「我的模板」；null = 還沒存過
let brush = T_WALL;
let dirty = false;
const history: string[][] = [];

const dims = () => ({ iw: SIZES[size].w - 2, ih: SIZES[size].h - 2 });
const rows = () => grid.map(r => r.join(''));
const blank = (s: SizeK): string[] => {
  const iw = SIZES[s].w - 2, ih = SIZES[s].h - 2;
  const g = Array.from({ length: ih }, () => Array<string>(iw).fill(T_FLOOR));
  g[Math.floor(ih / 2)][Math.floor(iw / 2)] = 'C';
  return g.map(r => r.join(''));
};

function load(s: SizeK, r: string[], name: string, id: string | null) {
  size = s; grid = r.map(x => [...x]); curId = id; dirty = false; history.length = 0;
  $<HTMLInputElement>('name').value = name;
  refresh();
}
const say = (s: string, bad = false) => { const m = $('msg'); m.textContent = s; m.style.color = bad ? '#ff8a7a' : '#8ae0a0'; };
function leaveOk() { return !dirty || confirm('目前這張圖還沒儲存，要放棄修改嗎？'); }
function pushHistory() { history.push(rows()); if (history.length > 100) history.shift(); dirty = true; }
const persist = () => localStorage.setItem(TEMPLATE_KEY, JSON.stringify(saved));

// ───────────── 分析 ─────────────

/** 遊戲裡實際會用的樣子：聖棺、燈台、聖泉底下是地板，門口強制清成地板；燈台和聖泉沒擺的話算出自動位置 */
function effective() {
  const room = { size } as Room;
  applyTemplate(room, rows());
  return { g: room.grid.map(r => [...r]), room };
}
/** 分析：從聖棺走不到的地板、哪些門口連不到聖棺 */
function analyse() {
  const { g, room } = effective();
  const { iw, ih } = dims();
  const ok = reach(room.grid, room.cx - 1, room.cy - 1);
  const bad = new Set<string>();
  for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) if (g[y][x] === T_FLOOR && !ok.has(`${x},${y}`)) bad.add(`${x},${y}`);
  const cells = doorCells(iw, ih);
  const open = templateDoors(rows());
  const cut = (Object.keys(cells) as Dir4[]).filter(d => !open.includes(d));
  const mouths = open.flatMap(d => cells[d]); // 會被清成地板的格子
  return { g, room, bad, cut, open, mouths };
}

// ───────────── 畫面 ─────────────

function draw() {
  const { iw, ih } = dims();
  const cv = $<HTMLCanvasElement>('grid'), c = cv.getContext('2d')!;
  cv.width = (iw + 2) * CELL; cv.height = (ih + 2) * CELL;
  c.fillStyle = '#2a2733'; c.fillRect(0, 0, cv.width, cv.height);
  // 外牆和四個門
  c.fillStyle = '#4a4658';
  c.fillRect(0, 0, cv.width, CELL); c.fillRect(0, cv.height - CELL, cv.width, CELL);
  c.fillRect(0, 0, CELL, cv.height); c.fillRect(cv.width - CELL, 0, CELL, cv.height);
  c.fillStyle = '#8a6a3a';
  c.fillRect(cv.width / 2 - CELL, 0, CELL * 2, CELL); c.fillRect(cv.width / 2 - CELL, cv.height - CELL, CELL * 2, CELL);
  c.fillRect(0, cv.height / 2 - CELL, CELL, CELL * 2); c.fillRect(cv.width - CELL, cv.height / 2 - CELL, CELL, CELL * 2);

  const { bad, room, cut, mouths } = analyse();
  // 不能用的門：畫回牆的顏色，打叉
  c.fillStyle = '#4a4658';
  for (const d of cut) {
    if (d === 'n') c.fillRect(cv.width / 2 - CELL, 0, CELL * 2, CELL);
    if (d === 's') c.fillRect(cv.width / 2 - CELL, cv.height - CELL, CELL * 2, CELL);
    if (d === 'w') c.fillRect(0, cv.height / 2 - CELL, CELL, CELL * 2);
    if (d === 'e') c.fillRect(cv.width - CELL, cv.height / 2 - CELL, CELL, CELL * 2);
  }
  for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) {
    const ch = grid[y][x], px = (x + 1) * CELL, py = (y + 1) * CELL;
    c.fillStyle = (x + y) % 2 ? '#3b3846' : '#373442'; c.fillRect(px, py, CELL, CELL);
    if (ch === T_WALL) { c.fillStyle = '#6b6680'; c.fillRect(px + 1, py + 1, CELL - 2, CELL - 2); c.fillStyle = '#55506a'; c.fillRect(px + 1, py + CELL - 7, CELL - 2, 6); }
    else if (ch === T_BREAK) { c.fillStyle = '#5a4020'; c.fillRect(px + 4, py + 5, CELL - 8, CELL - 9); c.fillStyle = '#9a6f3a'; c.fillRect(px + 6, py + 7, CELL - 12, CELL - 13); }
    else if (ch === T_PIT) { c.fillStyle = '#07060a'; c.fillRect(px, py, CELL, CELL); }
    else if (ch === T_VOID) {
      c.fillStyle = '#2a2733'; c.fillRect(px, py, CELL, CELL);
      const below = grid[y + 1]?.[x];
      if (below !== undefined && below !== T_VOID) { c.fillStyle = '#4a4658'; c.fillRect(px, py + CELL - 10, CELL, 10); }
    }
    else if (ch === T_LAVA) { c.fillStyle = '#b8401c'; c.fillRect(px, py, CELL, CELL); c.fillStyle = '#f08a2a'; c.fillRect(px + 5, py + 7, 10, 4); c.fillStyle = '#ffc24a'; c.fillRect(px + 14, py + 18, 8, 4); }
    else if (ch === 'C') {
      c.fillStyle = '#8a6a3a'; c.fillRect(px + 8, py + 2, CELL - 16, CELL - 4);
      c.fillStyle = '#c9a84a'; c.fillRect(px + 10, py + 4, CELL - 20, CELL - 8);
      c.fillStyle = '#5a4320'; c.fillRect(px + 14, py + 8, 2, 12); c.fillRect(px + 11, py + 12, 8, 2);
    }
    if (bad.has(`${x},${y}`)) { c.fillStyle = '#ff5a4a'; c.beginPath(); c.arc(px + CELL / 2, py + CELL / 2, 3, 0, 7); c.fill(); }
  }
  // 燈台和聖泉：自己擺的畫實心，自動決定的畫半透明
  const fixture = (t: [number, number], col: string, placed: boolean, label: string) => {
    const px = t[0] * CELL, py = t[1] * CELL;
    c.globalAlpha = placed ? 1 : 0.45;
    c.fillStyle = '#55504a'; c.fillRect(px + 6, py + 6, CELL - 12, CELL - 12);
    c.fillStyle = col; c.fillRect(px + 10, py + 10, CELL - 20, CELL - 20);
    c.globalAlpha = 1;
    c.fillStyle = '#fff'; c.font = '10px system-ui'; c.textAlign = 'center';
    c.fillText(label + (placed ? '' : '?'), px + CELL / 2, py + CELL - 1);
  };
  const has = (ch: string) => grid.some(r => r.includes(ch));
  const mine = new Set<string>();
  grid.forEach((r, y) => r.forEach((ch, x) => { if (ch === 'L') mine.add(`${x + 1},${y + 1}`); }));
  for (const t of room.lamps) fixture(t, '#ffb347', mine.has(t.join()), '燭');
  fixture(room.fontAt, '#5ec8f0', has('F'), '泉');
  // 強制清空的格子：藍色虛線框
  c.strokeStyle = '#5ec8f0'; c.lineWidth = 1; c.setLineDash([3, 3]);
  for (const [x, y] of mouths) c.strokeRect((x + 1) * CELL + 1.5, (y + 1) * CELL + 1.5, CELL - 3, CELL - 3);
  c.setLineDash([]);
  // 格線
  c.strokeStyle = 'rgba(0,0,0,0.25)';
  for (let x = 1; x <= iw + 1; x++) { c.beginPath(); c.moveTo(x * CELL + 0.5, CELL); c.lineTo(x * CELL + 0.5, cv.height - CELL); c.stroke(); }
  for (let y = 1; y <= ih + 1; y++) { c.beginPath(); c.moveTo(CELL, y * CELL + 0.5); c.lineTo(cv.width - CELL, y * CELL + 0.5); c.stroke(); }
}

function info() {
  const { g, bad, cut, open, mouths } = analyse();
  const all = g.map(r => r.join('')).join('');
  const n = (ch: string) => all.split(ch).length - 1;
  const tags = roomTags({ size, grid: g.map(r => r.join('')) } as Room);
  const err = templateError(size, rows());
  const lost = mouths.filter(([x, y]) => grid[y][x] !== T_FLOOR).length;
  $('info').innerHTML = [
    `<div>${err ? `<span class="bad">✗ ${err}</span>` : '<span class="ok">✓ 格式正確</span>'}</div>`,
    `<div>${!open.length ? '<span class="bad">✗ 沒有任何一邊的門能用，這張圖不會被抽到</span>'
      : cut.length ? `<span class="warn">● 能用的門：${open.map(d => DIR_NAME[d]).join('、')}。只會配給門在這幾邊的房間（鏡射也算）</span>`
      : '<span class="ok">✓ 四邊的門都能用</span>'}</div>`,
    `<div>${bad.size ? `<span class="bad">✗ 有 ${bad.size} 格地板從聖棺走不到（紅點）</span>` : '<span class="ok">✓ 所有地板都走得到</span>'}</div>`,
    lost ? `<div class="bad">✗ 有 ${lost} 格畫在門口（藍色虛線），進遊戲會變成地板</div>` : '',
    `<div style="margin-top:6px">地形標籤：${tags.length ? tags.map(t => `<span class="tag">${TAG_NAME[t] ?? t}</span>`).join('') : '<span class="hint">（沒有）</span>'}</div>`,
    `<div class="hint">地板 ${n(T_FLOOR)}　牆 ${n(T_WALL)}　可破壞 ${n(T_BREAK)}　坑 ${n(T_PIT)}　岩漿 ${n(T_LAVA)}　虛空 ${n(T_VOID)}　基礎預算 ${SIZES[size].budget}</div>`,
    `<div class="hint">蠟燭點和聖泉在遊戲裡一律放在聖棺左右（模板畫的 L、F 不再使用）。這個大小的房間有 ${SIZES[size].cost} 個蠟燭點（深層的中、大房多 1 個）。把門口六格（三格寬、兩格深）都畫成虛空＝這一邊沒有門。</div>`,
  ].join('');
  $('sizeLabel').textContent = `${SIZE_NAME[size]}（${dims().iw}×${dims().ih}）${curId ? '' : '・尚未儲存'}${dirty ? '・已修改' : ''}`;
  $<HTMLTextAreaElement>('io').value = exportText();
}

const exportText = () =>
  `// ${SIZE_NAME[size]}（${size}）${$<HTMLInputElement>('name').value || '未命名'}\n[\n${rows().map(r => `  '${r}',`).join('\n')}\n],`;

function lists() {
  const mine = $('mine'); mine.innerHTML = '';
  if (!saved.length) mine.innerHTML = '<span class="hint">還沒有。畫好後按「儲存」。</span>';
  for (const t of saved) {
    const el = document.createElement('div');
    el.className = 'item' + (t.id === curId ? ' cur' : '');
    el.innerHTML = `<input type="checkbox" title="加入遊戲抽選" ${t.use ? 'checked' : ''}><span class="nm"></span><small>${SIZE_NAME[t.size]}</small>`;
    el.querySelector('.nm')!.textContent = t.name;
    el.querySelector('input')!.addEventListener('click', e => { e.stopPropagation(); t.use = (e.target as HTMLInputElement).checked; persist(); });
    el.addEventListener('click', () => { if (leaveOk()) load(t.size, t.rows, t.name, t.id); });
    mine.appendChild(el);
  }
  const bi = $('builtin'); bi.innerHTML = '';
  for (const s of Object.keys(TEMPLATES) as SizeK[]) TEMPLATES[s].forEach((r, i) => {
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = `<span class="nm">${SIZE_NAME[s]} ${i + 1}</span><small>${r.join('').includes(T_LAVA) ? '岩漿' : ''}</small>`;
    el.addEventListener('click', () => { if (leaveOk()) load(s, r, `${SIZE_NAME[s]} ${i + 1} 的副本`, null); });
    bi.appendChild(el);
  });
}

function brushes() {
  const box = $('brushes'); box.innerHTML = '';
  BRUSHES.forEach((b, i) => {
    const el = document.createElement('button');
    el.className = 'brush' + (b.ch === brush ? ' on' : '');
    el.innerHTML = `<span class="sw" style="background:${b.col}"></span><span>${b.name}</span><small class="hint">${b.note}</small><kbd>${i + 1}</kbd>`;
    el.addEventListener('click', () => { brush = b.ch; brushes(); });
    box.appendChild(el);
  });
}

function refresh() { draw(); info(); lists(); }

// ───────────── 操作 ─────────────

function paint(x: number, y: number, ch: string) {
  const { iw, ih } = dims();
  if (x < 0 || y < 0 || x >= iw || y >= ih || grid[y][x] === ch) return;
  if (grid[y][x] === 'C') return; // 聖棺不能被蓋掉，要用聖棺筆刷把它搬走
  if (ch === 'L' && grid.flat().filter(v => v === 'L').length >= SIZES[size].cost) { say(`這個大小的房間最多 ${SIZES[size].cost} 個蠟燭點，先用右鍵擦掉一個`, true); return; }
  if (UNIQUE.includes(ch)) for (const r of grid) for (let i = 0; i < r.length; i++) if (r[i] === ch) r[i] = T_FLOOR; // 只能有一個：搬過去
  grid[y][x] = ch;
  draw(); info();
}

function setup() {
  const cv = $<HTMLCanvasElement>('grid');
  let down = 0; // 1 = 左鍵畫、2 = 右鍵擦
  const at = (e: MouseEvent) => {
    const r = cv.getBoundingClientRect();
    return [Math.floor((e.clientX - r.left) / CELL) - 1, Math.floor((e.clientY - r.top) / CELL) - 1] as const;
  };
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('mousedown', e => {
    down = e.button === 2 ? 2 : 1; pushHistory();
    const [x, y] = at(e); paint(x, y, down === 2 ? T_FLOOR : brush);
  });
  cv.addEventListener('mousemove', e => { if (down) { const [x, y] = at(e); paint(x, y, down === 2 ? T_FLOOR : brush); } });
  window.addEventListener('mouseup', () => { if (down) { down = 0; lists(); } });

  for (const s of Object.keys(SIZES) as SizeK[]) {
    const b = document.createElement('button');
    b.textContent = `${SIZE_NAME[s]} ${SIZES[s].w - 2}×${SIZES[s].h - 2}`;
    b.addEventListener('click', () => { if (leaveOk()) load(s, blank(s), '', null); });
    $('newBtns').appendChild(b);
  }

  const undo = () => { const h = history.pop(); if (h) { grid = h.map(r => [...r]); draw(); info(); } };
  const store = (asNew: boolean) => {
    const err = templateError(size, rows());
    if (err) { say(`不能儲存：${err}`, true); return; }
    const name = $<HTMLInputElement>('name').value.trim() || '未命名';
    const old = !asNew && curId ? saved.find(t => t.id === curId) : undefined;
    if (old) { old.name = name; old.rows = rows(); old.size = size; }
    else { curId = `t${Date.now().toString(36)}`; saved.push({ id: curId, name, size, rows: rows(), use: false }); }
    persist(); dirty = false; say(`已儲存「${name}」`); refresh();
  };

  $('undo').addEventListener('click', undo);
  $('save').addEventListener('click', () => store(false));
  $('saveAs').addEventListener('click', () => store(true));
  $('del').addEventListener('click', () => {
    const t = saved.find(x => x.id === curId);
    if (!t) { say('這張圖還沒存過，沒有東西可以刪', true); return; }
    if (!confirm(`確定刪除「${t.name}」？刪掉就救不回來。`)) return;
    saved = saved.filter(x => x.id !== curId); persist();
    say(`已刪除「${t.name}」`); load(size, blank(size), '', null);
  });
  $('flipX').addEventListener('click', () => { pushHistory(); grid = grid.map(r => [...r].reverse()); draw(); info(); });
  $('flipY').addEventListener('click', () => { pushHistory(); grid.reverse(); draw(); info(); });
  $('clear').addEventListener('click', () => { pushHistory(); grid = grid.map(r => r.map(ch => (ch === 'C' ? 'C' : T_FLOOR))); draw(); info(); });
  $('name').addEventListener('input', () => { dirty = true; info(); });

  $('copy').addEventListener('click', async () => {
    const ta = $<HTMLTextAreaElement>('io');
    try { await navigator.clipboard.writeText(ta.value); say('已複製到剪貼簿'); }
    catch { ta.select(); say('自動複製失敗，文字已經選起來了，請按 Ctrl+C', true); }
  });
  $('import').addEventListener('click', () => {
    // 一列一行；引號、逗號、註解、中括號都忽略
    const lines = $<HTMLTextAreaElement>('io').value.split('\n')
      .map(l => l.replace(/\/\/.*$/, '').replace(/['",\[\]\s]/g, '')).filter(Boolean);
    const s = (Object.keys(SIZES) as SizeK[]).find(k => SIZES[k].h - 2 === lines.length && lines.every(l => l.length === SIZES[k].w - 2));
    if (!s) { say('匯入失敗：列數和每列格數對不上任何一種房間大小', true); return; }
    const err = templateError(s, lines);
    if (err) { say(`匯入失敗：${err}`, true); return; }
    if (leaveOk()) { load(s, lines, '匯入的模板', null); dirty = true; say('已匯入，記得按儲存'); info(); }
  });

  const saint = $<HTMLSelectElement>('saint'), coffin = $<HTMLSelectElement>('coffin');
  for (const x of SAINTS) saint.add(new Option(`${x.name}（${x.type}）`, x.id));
  for (const x of COFFINS) coffin.add(new Option(x.name, x.id));
  const en = $('enemies');
  for (const t of Object.keys(EDEF) as EType[]) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" value="${t}"> ${ENEMY_NAME[t]} <small class="hint">${EDEF[t].cost}</small>`;
    en.appendChild(l);
  }
  $('play').addEventListener('click', () => {
    const err = templateError(size, rows());
    if (err) { say(`不能試玩：${err}`, true); return; }
    localStorage.setItem(TESTROOM_KEY, JSON.stringify({ size, rows: rows() }));
    const q = new URLSearchParams({ testroom: '1', saint: saint.value, coffin: coffin.value });
    const only = [...en.querySelectorAll<HTMLInputElement>('input:checked')].map(x => x.value);
    if (only.length) q.set('only', only.join(','));
    const b = $<HTMLInputElement>('budget').value;
    if (b) q.set('budget', b);
    window.open(`./index.html?${q}`, 'tomb-test');
    say('已在另一個分頁開啟試玩（重複按會重新開始）');
  });

  window.addEventListener('keydown', e => {
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); store(false); return; }
    if (e.target instanceof Element && e.target.matches('input, textarea, select')) return;
    const i = Number(e.key) - 1;
    if (BRUSHES[i]) { brush = BRUSHES[i].ch; brushes(); }
  });
  window.addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
}

setup();
brushes();
load('M', blank('M'), '', null);
