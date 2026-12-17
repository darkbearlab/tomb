import { CARRY, DEATH, FINISH, TILE, SIZES, PLAYER, PLAYER_HP, COMBO, MIRACLE_NEED, AURA_R, HEAL, EDEF, PRECISE, PROJ_SPEED, atkKind, LAMP_GLOW, FAST_TRAVEL_DES, RANK, TUT } from './config';
import { STORY, ENDING, TUT_HINTS } from './story';
import { tilesReady, drawGround, wallRows, drawDoor, spr, type WallRow } from './tiles';
import { hasSprite, drawSprite, faceRight, facingOf, animOf, frameOf, hasSaint, drawSaint, drawSaintShadow, walkBeat, saintAnimLen, saintHit } from './sprites';
import { drawDecals, drawDeaths } from './gore';
import type { Enemy } from './game';
import { view, viewport, DX, DY, clamp as clampN } from './view';
import { input, layout, stickState, stickVis, padActive } from './input';
import { G, cur, dims, doorPos, interactables, COFFIN_R, auraR, miracleNeed, relicRows, menuGeom, MENU_TABS,
  saint, coffin, coffinMax, auraSlow, empowered, cpos, inWindow, projNear, beamEnd, titleItems, titleGeom } from './game';
import { T_WALL, T_BREAK, T_PIT, T_LAVA, T_VOID, tileCenter } from './layout';
import { MAX_RELICS, relicDef, relicText, SAINTS, COFFINS, BCFG, AURA } from './relics';
import { settings } from './settings';
import { statsBook, summary } from './stats';
import { beat, BEAT, CHARTS, sink, sway, stretch, RHYTHM, beatPhase } from './beat';
import { Dir4, desecration, carryRoutes, canFastTravel } from './map';

type Ctx = CanvasRenderingContext2D;
const FONT = '-apple-system, "PingFang TC", "Microsoft JhengHei", "Noto Sans TC", sans-serif';

function rect(c: Ctx, x: number, y: number, w: number, h: number, col: string) {
  c.fillStyle = col;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function text(c: Ctx, s: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'left') {
  c.font = `bold ${size}px ${FONT}`;
  c.textAlign = align; c.textBaseline = 'middle';
  c.fillStyle = col;
  c.fillText(s, Math.round(x), Math.round(y));
}
/** 一小朵火：輪流跳動；節拍試作裡火尖跟著影子反方向擺 */
function flame(c: Ctx, x: number, y: number, i: number) {
  const lean = beat.on && beat.vis > 0 ? Math.round(-sway() * 1.4) : 0;
  const h = Math.floor(performance.now() / 150 + i * 2.3) % 3 === 0 ? 4 : 3;
  rect(c, x - 1 + lean, y - h, 2, h - 1, '#ffa733');
  rect(c, x - 1, y - 2, 2, 2, '#ffa733'); rect(c, x - 1, y - 1, 2, 1, '#ffe9a8');
}
/**
 * 聖棺的燭火：蠟燭插在棺蓋邊緣一圈，一點耐久一根，所以抬棺時跟著走。
 * 被打一下就熄一根（從最後一根開始熄），熄掉的剩一截矮的殘蠟，看得出原本有幾根。
 */
function coffinCandles(c: Ctx, x: number, y: number, horiz: boolean, total: number, alive: number) {
  const hw = horiz ? 10 : 6, hh = horiz ? 6 : 10, len = 4 * (hw + hh);
  const at: [number, number, number][] = [];
  for (let i = 0; i < total; i++) {
    // 從上緣中央開始，順時針沿著棺蓋的邊均勻排
    let s = i * len / total;
    let px = 0, py = -hh;
    if (s <= hw) px = s;
    else if ((s -= hw) <= 2 * hh) { px = hw; py = -hh + s; }
    else if ((s -= 2 * hh) <= 2 * hw) { px = hw - s; py = hh; }
    else if ((s -= 2 * hw) <= 2 * hh) { px = -hw; py = hh - s; }
    else px = -hw + (s - 2 * hh);
    // 左右兩側是上下排的，會疊成一條，所以一根靠裡、一根靠外錯開
    if (Math.abs(px) === hw && Math.abs(py) < hh) px += Math.sign(px) * (i % 2 ? 2 : -1);
    at.push([Math.round(x + px), Math.round(y + py), i]);
  }
  at.sort((a, b) => a[1] - b[1]); // 前面的蓋住後面的
  for (const [px, py, i] of at) {
    if (i >= alive) { rect(c, px - 1, py - 1, 2, 2, '#6b5c48'); continue; }
    rect(c, px - 1, py - 2, 2, 3, '#efe4c8');
    flame(c, px, py - 2, i);
  }
}

/** 吸到殘段時玩家頭上：「n/3（蠟燭）m 支」 */
function drawPop(c: Ctx) {
  if (G.pop.t <= 0 || !G.run) return;
  const p = G.p, a = Math.min(1, G.pop.t / 0.3), y = p.y - 30 - Math.round((1.4 - G.pop.t) * 4);
  c.globalAlpha = a;
  const s1 = `${G.pop.n}/3`, s2 = `${G.pop.m}支`, w = (s1.length + s2.length) * 5 + 12;
  rect(c, p.x - w / 2 - 2, y - 6, w + 4, 12, 'rgba(0,0,0,0.55)');
  text(c, s1, p.x - w / 2, y, 8, '#e8e4d8');
  const ix = p.x - w / 2 + s1.length * 5 + 3;
  rect(c, ix, y - 2, 3, 6, '#f1ead8'); rect(c, ix + 1, y - 5, 1, 3, '#ffb347');
  text(c, s2, ix + 6, y, 8, '#ffcf5a');
  c.globalAlpha = 1;
}

// ───────────── 節拍試作：跟著拍子動 ─────────────
/** 以腳底為準往下沉：最低點就是拍點。drop 是會飛的敵人整隻往下掉幾像素。畫完要 c.restore() */
/** 聖徒 sprite 現在該畫哪一格：揮劍依進度換格（命中那一刻換到命中格並停一下），正手、反手交替；移動中播走路，站著停在第一格 */
let lastPX = 0, lastPY = 0, moveT = 0;
function saintAnim(p: typeof G.p): [string, number, boolean] {
  const moved = Math.hypot(p.x - lastPX, p.y - lastPY) > 0.05; lastPX = p.x; lastPY = p.y;
  if (moved) moveT = performance.now();
  if (p.st === 'swing') {
    const sw = saint().swings[p.step]!, k = Math.min(1, p.t / sw.dur), h = Math.min(0.9, sw.hit / sw.dur);
    // 命中前把前面的格子平均播完，命中那一刻換到命中格並停住一段（打擊感），之後才播收招的格子
    const id = saint().id, an = p.step % 2 === 0 ? 'back' : 'fore', n = saintAnimLen(id, an), H = saintHit(id, an), hold = 0.7 * (1 - h);
    const f = k < h ? Math.floor(k / h * H) : k < h + hold || H >= n - 1 ? H : H + 1 + Math.floor((k - h - hold) / (1 - h - hold) * (n - 1 - H));
    const cx = Math.cos(p.aim), right = Math.abs(cx) < 0.2 ? facingOf(p) : faceRight(p, cx);
    return [an, Math.min(n - 1, f), right];
  }
  const right = faceRight(p, DX[p.dir]);
  if (p.st === 'charge') return ['fore', 0, right];
  if (performance.now() - moveT < 80) return ['walk', walkBeat(), right];
  return ['walk', 0, right];
}
function pushSink(c: Ctx, x: number, foot: number, depth: number, shift = 0, drop = 0) {
  c.save();
  if (!beat.on || beat.vis <= 0) return;
  const k = sink(shift);
  c.translate(x, foot + drop * k); c.scale(1 + depth * 0.45 * k, 1 - depth * k); c.translate(-x, -foot);
}
const desK = () => G.run ? clampN(desecration(G.run) / BEAT.swayDes, 0, 1) : 0;
/** 這間房的影子擺多大 */
const swayAmt = () => !G.run ? 1 : cur().lit ? BEAT.swayLit : BEAT.swayMin + (BEAT.swayMax - BEAT.swayMin) * desK();
/** 東西被棺上的燭光照出的影子：永遠背向聖棺，像鐘擺一樣左右擺，擺到盡頭時最長 */
/** sprite 的影子：把這一格的剪影（腳邊收窄）轉到背向聖棺的方向、壓扁貼在地上。角度和長度跟色塊的影子一樣會擺 */
/** sprite 的投影：剪影從腳底 (x, y) 往背向聖棺的方向倒在地上；draw 在 (0, 0) 腳底、朝右畫剪影 */
function projShadow(c: Ctx, x: number, y: number, right: boolean, kx: number, ky: number, amt: number, draw: (c: Ctx) => void) {
  const d = Math.hypot(x - kx, y - ky);
  if (d < 6) return;
  const a = Math.atan2(y - ky, x - kx) + sway() * 0.42 * amt, L = 1 + 0.9 * amt * (beat.vis * BEAT.swayFloor + (1 - BEAT.swayFloor) * stretch());
  const k = Math.min(1.2, 0.35 + d / 70) * L * 0.8, ux = Math.cos(a), uy = Math.sin(a), sx = right ? 1 : -1;
  c.save(); c.globalAlpha = 0.45;
  c.translate(x, y); c.transform(-uy * sx, ux * sx, -ux * k, -uy * k, 0, 0);
  draw(c);
  c.restore();
}
function spriteShadow(c: Ctx, e: Enemy, kx: number, ky: number, amt: number) {
  const d0 = EDEF[e.t]; if (d0.fly) return; // 飛的：影子離開身體，只有地上一團（footAO）
  const fr = frameOf(e.t, ...animOf(e, d0)); if (!fr) return;
  projShadow(c, e.x, e.y + d0.r, facingOf(e), kx, ky, amt, x => x.drawImage(fr.taper, -fr.cell / 2, -fr.foot));
}
/** 腳底的環境陰影：每個人腳下一塊更深的橢圓，不跟拍子、一直都在 */
function footAO(c: Ctx, x: number, y: number, rx: number, a = 0.55) {
  c.save(); c.globalAlpha = a; c.fillStyle = '#050309'; c.beginPath(); c.ellipse(x, y, rx, Math.max(1.5, rx * 0.36), 0, 0, Math.PI * 2); c.fill(); c.restore();
}
/**
 * 面向光圈：腳底一圈扁橢圓，前緣一個箭頭。平常指搖桿（面向）方向；出招時指這一刀實際砍的方向（輔助瞄準之後的 p.aim）。
 * 顏色淡金、亮度固定（藍色留給精準時機、亮度不跟拍子）
 */
const RING = { rx: 11, ry: 4.5, col: '#f2e3b0' };
function facingRing(c: Ctx, p: typeof G.p) {
  if (p.st === 'ghost' || G.finish?.k === 'saint') return;
  const a = p.st === 'swing' || p.st === 'charge' ? p.aim : p.dir * Math.PI / 4, x = p.x, y = p.y + 6;
  const at = (t: number, k: number) => [x + Math.cos(t) * RING.rx * k, y + Math.sin(t) * RING.ry * k] as const;
  c.save(); c.strokeStyle = RING.col; c.fillStyle = RING.col; c.lineWidth = 1;
  c.globalAlpha = 0.6; c.beginPath(); c.ellipse(x, y, RING.rx, RING.ry, 0, 0, Math.PI * 2); c.stroke();
  const [tx, ty] = at(a, 1.55), [lx, ly] = at(a - 0.42, 1), [rx, ry] = at(a + 0.42, 1);
  c.globalAlpha = 0.9; c.beginPath(); c.moveTo(tx, ty); c.lineTo(lx, ly); c.lineTo(rx, ry); c.closePath(); c.fill();
  c.restore();
}
/** 這一格聖徒用哪個動作：影子和本體要同一格（saintAnim 會記移動，一格只能算一次） */
let saintNow: [string, number, boolean] | null = null;
/** 還沒點亮的房間：整間壓暗，放了蠟燭的點周圍留一圈亮的 */
// 先畫在小畫布上：整片壓暗再挖掉每一圈（圈和圈重疊的地方也是亮的；以前用 evenodd，重疊處會變回暗的）
let shadeCv: HTMLCanvasElement | null = null, shadeKey = '';
function unlitShade(c: Ctx, room: ReturnType<typeof cur>, rw: number, rh: number) {
  const h = rh + TILE, key = `${room.id},${rw},${rh},${room.lamps.join(';')},${room.lampOn.join()}`;
  if (!shadeCv || shadeKey !== key) {
    shadeCv ??= document.createElement('canvas');
    shadeCv.width = rw; shadeCv.height = h; shadeKey = key;
    const x = shadeCv.getContext('2d')!;
    x.fillStyle = 'rgba(14,12,28,0.45)'; x.fillRect(0, 0, rw, h);
    x.globalCompositeOperation = 'destination-out'; x.beginPath();
    for (const t of room.lamps.filter((_, i) => room.lampOn[i])) { const q = tileCenter(t), R = (LAMP_GLOW + 0.5) * TILE; x.moveTo(q.x + R, q.y + TILE); x.arc(q.x, q.y + TILE, R, 0, Math.PI * 2); }
    x.fill(); x.globalCompositeOperation = 'source-over';
  }
  c.drawImage(shadeCv, 0, -TILE);
}
/** 畫一列牆。地板上的壓暗（沒點亮、節拍的四周壓暗）也要壓在牆上，所以先在小畫布上只壓牆的像素再貼上去 */
let wallTmp: HTMLCanvasElement | null = null;
function drawWallRow(c: Ctx, r: WallRow, room: ReturnType<typeof cur>, rw: number, rh: number) {
  if (room.lit && !beat.on) { c.drawImage(r.cv, 0, r.top); return; }
  if (!wallTmp || wallTmp.width !== r.cv.width || wallTmp.height !== r.cv.height) { wallTmp = document.createElement('canvas'); wallTmp.width = r.cv.width; wallTmp.height = r.cv.height; }
  const x = wallTmp.getContext('2d')!;
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, wallTmp.width, wallTmp.height); x.drawImage(r.cv, 0, 0);
  x.globalCompositeOperation = 'source-atop'; x.translate(0, -r.top);
  if (!room.lit) unlitShade(x, room, rw, rh);
  if (beat.on) { const k = cpos(); drawDim(x, rw, rh, k.x, k.y); }
  x.globalCompositeOperation = 'source-over';
  c.drawImage(wallTmp, 0, r.top);
}
function castShadow(c: Ctx, x: number, y: number, w: number, kx: number, ky: number, len: number, amt: number) {
  const d = Math.hypot(x - kx, y - ky);
  if (d < 6) return;
  const a = Math.atan2(y - ky, x - kx) + sway() * 0.42 * amt, L = len * (1 + 0.9 * amt * (beat.vis * BEAT.swayFloor + (1 - BEAT.swayFloor) * stretch()));
  const ux = Math.cos(a), uy = Math.sin(a), wx = -uy * w / 2, wy = ux * w / 2;
  c.beginPath(); c.moveTo(x + wx, y + wy); c.lineTo(x - wx, y - wy);
  c.lineTo(x + ux * L - wx * 1.35, y + uy * L - wy * 1.35); c.lineTo(x + ux * L + wx * 1.35, y + uy * L + wy * 1.35);
  c.closePath(); c.fill();
}
/** 四周固定的暗：不跟拍子變。褻瀆越高越暗，燭火剩越少光圈越小 */
function drawDim(c: Ctx, rw: number, rh: number, kx: number, ky: number) {
  const left = clampN(G.run!.coffin / coffinMax(), 0, 1), a = cur().lit ? 0.1 : 0.2 + 0.3 * desK();
  const g = c.createRadialGradient(kx, ky, 8, kx, ky, 70 + 50 * left);
  g.addColorStop(0, `rgba(6,5,12,${a * 0.2})`); g.addColorStop(0.45, `rgba(6,5,12,${a * 0.55})`); g.addColorStop(1, `rgba(6,5,12,${a})`);
  c.fillStyle = g; c.fillRect(0, 0, rw, rh);
}
/** 譜面：一格一個記號，拍子走到的那一格會亮 */
function drawCharts(c: Ctx, x: number, y: number, gap: number, live: boolean) {
  for (const r of CHARTS) {
    const now = live ? Math.floor(beat.t / BEAT.grid + 0.5) % r.seq.length : -1;
    text(c, r.name, x, y, 9, '#ffe9a8'); text(c, r.note, x + 42, y, 8, '#8f897a');
    [...r.seq].forEach((ch, i) => {
      const px = x + 78 + i * 18, on = i === now;
      if (on) rect(c, px - 8, y - 8, 16, 16, 'rgba(255,233,168,0.22)');
      const col = on ? '#fff' : '#cfc9ba';
      if (ch === '●') disc(c, px, y, 4, col);
      else if (ch === '━') rect(c, px - 16, y - 1.5, 32, 3, col);
      else if (ch === '◇') { c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.arc(px, y, 4, 0, Math.PI * 2); c.stroke(); }
      else rect(c, px - 1, y - 1, 2, 2, '#6a6478');
    });
    y += gap;
  }
}
function drawBeatHelp(c: Ctx) {
  const { W, safeT } = view;
  let y = safeT + 26;
  text(c, '跟著心跳出招', W / 2, y, 16, '#ffe9a8', 'center');
  y += 24;
  // 示範：下沉的聖徒，影子在腳下左右擺
  c.fillStyle = '#2a2833'; castShadow(c, W / 2, y + 22, 9, W / 2, y - 10, 11, 1);
  pushSink(c, W / 2, y + 22, 0.3); rect(c, W / 2 - 5, y + 10, 10, 12, SAINTS[G.pick.saint].col); c.restore();
  for (const s of [-1, 1]) { rect(c, W / 2 + s * 20 - 1, y + 16, 2, 6, '#efe4c8'); flame(c, W / 2 + s * 20, y + 16, s + 1); }
  rect(c, W / 2 - 30, y + 22, 60, 1, '#4a4658');
  y += 40;
  for (const s of ['沉到最低、影子擺到底是一拍，站直是半拍', '一格＝半拍，照格數按 A 出招，按偏一點也會出', '踩在格子上，收尾那招會更痛'])
    { text(c, s, W / 2, y, 9, '#cfc9ba', 'center'); y += 13; }
  y += 8;
  drawCharts(c, 22, y, 20, true);
  y += 58;
  text(c, '●按　━按住　○空　圓圈＝放開', W / 2, y, 8, '#8f897a', 'center'); y += 13;
  for (const t of ['踩拍按 B 就是精準，而且連段不會斷（佔一格）', '雜兵、射手、投彈：整拍　蝙蝠：兩拍之間', '褻瀆者：三拍一次，腳下的點會倒數',
    '黃綠射手：子彈停著不傷人，到拍上才往前跳一段']) { text(c, t, W / 2, y, 9, '#9fe8ff', 'center'); y += 13; }
  y += 6;
  text(c, 'A：開始　B：返回', W / 2, y, 11, '#fff', 'center');
}

function disc(c: Ctx, x: number, y: number, r: number, col: string) {
  c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}

/** 房間外的黑暗：全版鋪滿，跟著攝影機一起捲動 */
function drawVoid(c: Ctx, ox: number, oy: number) {
  const { W, H } = view;
  const x0 = ((ox % 32) + 32) % 32 - 32, y0 = ((oy % 32) + 32) % 32 - 32;
  for (let y = y0; y < H; y += TILE)
    for (let x = x0; x < W; x += TILE)
      if (!tilesReady() && (Math.round((x - x0) / TILE) + Math.round((y - y0) / TILE)) & 1) rect(c, x, y, TILE, TILE, '#0f0d15');
}

export function render(c: Ctx) {
  const { W, H, s } = view;
  c.setTransform(s, 0, 0, s, 0, 0);
  c.imageSmoothingEnabled = false;
  rect(c, 0, 0, W, H, '#0b0a10');

  if (G.screen === 'saint') { drawSaintPick(c); drawControls(c); return; }
  if (G.screen === 'coffin') { drawCoffinPick(c); drawControls(c); return; }
  if (G.screen === 'beat') { drawBeatHelp(c); drawControls(c); return; }
  if (G.screen === 'revive' && G.run) { drawRevive(c); return; }
  if (G.screen === 'story') { drawStory(c); drawControls(c); return; }
  if (G.screen === 'title' || !G.run) { drawTitle(c); drawControls(c); return; }

  const sh = G.shake > 0 ? 2 : 0;
  const sx = sh ? Math.round((Math.random() - 0.5) * 2 * sh) : 0;
  const sy = sh ? Math.round((Math.random() - 0.5) * 2 * sh) : 0;
  // 畫面全版、不裁切。熱區（GBA SP 螢幕的位置）只決定攝影機把哪裡對準、
  // 以及重要的東西擺哪裡：攝影機的對準點落在熱區中心。
  const vp = viewport();
  const { rw, rh } = dims();
  const ox = Math.round(vp.w / 2 - G.cam.x), oy = Math.round(vp.y + vp.h / 2 - G.cam.y);
  drawVoid(c, ox, oy);
  c.save();
  c.translate(ox + sx, oy + sy);
  drawRoom(c, rw, rh);
  drawPop(c);
  c.restore();

  // 下一波的門被捲到螢幕上緣外時，在熱區上緣亮紅條提示
  const pulse = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(performance.now() / 90));
  for (const w of G.warn) {
    const d = doorPos(w.door, rw, rh);
    if (d.y + oy < view.safeT) {
      c.globalAlpha = pulse;
      rect(c, clampN(d.x + ox - 24, 0, W - 48), view.safeT + 2, 48, 3, '#ff3b30');
      c.globalAlpha = 1;
    }
  }

  if (G.bullet > 0) rect(c, 0, 0, W, H, 'rgba(90,170,255,0.10)');
  // 節拍框：螢幕外圍一圈白框，拍點亮起、很快淡掉（混亂中也抓得到世界節奏）。只在戰鬥中
  if (beat.on && beat.vis > 0 && G.screen === 'play' && G.phase === 'combat') {
    const u = beatPhase(), a = beat.vis * 0.7 * (1 - u) ** 5;
    if (a > 0.02) { c.globalAlpha = a; const t = 3; rect(c, 0, 0, W, t, '#ffffff'); rect(c, 0, H - t, W, t, '#ffffff'); rect(c, 0, t, t, H - 2 * t, '#ffffff'); rect(c, W - t, t, t, H - 2 * t, '#ffffff'); c.globalAlpha = 1; }
  }
  drawHud(c);
  if (G.banner.t > 0) {
    const y = vp.y + 36;
    c.globalAlpha = Math.min(1, G.banner.t * 3);
    const bw = Math.max(92, G.banner.s.length * 11 + 16);
    rect(c, W / 2 - bw / 2, y - 8, bw, 16, 'rgba(0,0,0,0.6)');
    text(c, G.banner.s, W / 2, y, 10, '#ffe9a8', 'center');
    c.globalAlpha = 1;
  }
  if (G.tut && G.screen === 'play' && !G.trans) {
    // 教學提示：熱區上緣，做到了才換下一句
    const t = G.tut, ls = [...TUT_HINTS[t.step]];
    if (t.step === 1) ls.push(`踩準拍子 ${t.a}/${TUT.a}`);
    if (t.step === 2) ls.push(`踩準 ${t.b}/${TUT.b}`);
    const y = vp.y + 6, h = ls.length * 12 + 6;
    rect(c, 6, y, W - 12, h, 'rgba(0,0,0,0.68)');
    ls.forEach((s, i) => text(c, s, W / 2, y + 9 + i * 12, 9, i ? '#cfc9ba' : '#ffe9a8', 'center'));
  }
  if (G.phase === 'prep' && G.prompt && G.screen === 'play') {
    const y = vp.y + vp.h + 12; // 熱區下緣外側：次要資訊
    rect(c, 6, y - 9, W - 12, 18, 'rgba(0,0,0,0.6)');
    text(c, G.prompt, W / 2, y, 9, '#fff', 'center');
  }
  // 用手把時觸控按鈕淡掉，不擋畫面（碰一下螢幕就恢復）
  c.globalAlpha = padActive() ? 0.3 : 1; drawControls(c); c.globalAlpha = 1;

  if (G.trans) {
    // 先走完抬棺的三步，才轉暗、換房間、再轉亮
    const t = G.trans.t - CARRY.steps * CARRY.stepT, f = CARRY.fade;
    c.globalAlpha = Math.max(0, t < f ? t / f : 1 - (t - f) / f);
    rect(c, 0, 0, W, H, '#000');
    c.globalAlpha = 1;
  }
  if (G.flash > 0) { c.globalAlpha = Math.min(0.7, G.flash * 4); rect(c, 0, 0, W, H, '#fff'); c.globalAlpha = 1; }

  if (G.screen === 'pause') { drawMenu(c); drawControls(c); }
  else if (G.screen === 'layout') drawLayoutEdit(c);
  else if (G.screen === 'stats') { drawStats(c); drawControls(c); }
  else if (G.screen === 'map') { drawMap(c); drawControls(c); } // 按鈕疊在上面，確認時看得到 A／B
  else if (G.screen === 'clear') {
    const st = G.stat;
    overlay(c, '淨空', [...statLines(st), '', 'A：繼續'], '#ffe9a8');
  } else if (G.screen === 'dying') drawDying(c);
  else if (G.screen === 'over') {
    // 全黑底的整局結算
    rect(c, 0, 0, W, H, '#000');
    overlay(c, G.overWhy, [`抵達深度 ${cur().row + 1} / ${G.run.depth}`, `點亮 ${G.run.rooms.filter(r => r.lit).length} 個房間`, '',
      ...statLines(G.run.stats), '', 'A：回到標題'], '#c0504a');
  }
  else if (G.screen === 'win') {
    const lit = G.run.rooms.filter(r => r.lit).length, opened = G.run.rooms.filter(r => r.opened).length;
    overlay(c, '抵達聖墓的最深處', [`深度 ${G.run.depth} 淨空`, `點亮 ${lit} / ${opened} 個房間`,
      `帶著 ${G.run.relics.length} 件聖物`, '', ...statLines(G.run.stats), '', 'A：開啟聖棺'], '#ffe9a8');
  } else if (G.screen === 'tutend') {
    overlay(c, '教學完成', ['每一間房都是這樣：', '打倒敵人 → 點亮房間 → 抬棺前往下一間', '', 'A：回到標題'], '#ffe9a8');
  } else if (G.screen === 'relics') { drawRelics(c); drawControls(c); }
}

function drawRoom(c: Ctx, rw: number, rh: number) {
  const room = cur();
  const art = tilesReady();

  if (art) {
    // 雜物不放在聖棺、蠟燭點、聖泉旁邊，也不放在門口
    const near = (x: number, y: number, t: [number, number], r: number) => Math.abs(x - t[0]) <= r && Math.abs(y - t[1]) <= r;
    const W2 = rw / TILE / 2, H2 = rh / TILE / 2;
    drawGround(c, room, rw, rh, (x, y) => !near(x, y, [room.cx, room.cy], 1) && !room.lamps.some(t => near(x, y, t, 0))
      && !(room.font && near(x, y, room.fontAt, 0)) && Math.abs(x + 0.5 - W2) > 1.5 && Math.abs(y + 0.5 - H2) > 1.5, desK());
  } else rect(c, 0, 0, rw, rh, room.lit ? '#4a4233' : '#2a2733');
  // 還沒放滿時，已經放了蠟燭的點先照亮周圍一圈（gx、gy 是牆內座標）
  const glow = room.lamps.filter((_, i) => room.lampOn[i]);
  const lit = (gx: number, gy: number) => room.lit || glow.some(t => Math.hypot(t[0] - 1 - gx, t[1] - 1 - gy) <= LAMP_GLOW);
  if (!art) for (let y = TILE; y < rh - TILE; y += TILE)
    for (let x = TILE; x < rw - TILE; x += TILE) {
      const on = lit(x / TILE - 1, y / TILE - 1);
      rect(c, x, y, TILE, TILE, ((x + y) / TILE) & 1 ? (on ? '#6a5f45' : '#3b3846') : (on ? '#63583f' : '#373442'));
    }

  // 節拍試作：柱子和掩體在棺上燭光裡的影子
  if (beat.on && beat.vis > 0) {
    const k = cpos();
    c.save(); c.beginPath(); c.rect(TILE, TILE, rw - TILE * 2, rh - TILE * 2); c.clip();
    const amt = swayAmt();
    c.fillStyle = 'rgba(8,6,14,0.34)';
    room.grid.forEach((row, gy) => { for (let gx = 0; gx < row.length; gx++) if (row[gx] === T_WALL || row[gx] === T_BREAK)
      castShadow(c, (gx + 1.5) * TILE, (gy + 1.5) * TILE, 13, k.x, k.y, 15, amt); });
    c.restore();
  }

  if (art) {
    drawDecals(c, room); // 血跡和屍體：在地板上、被牆蓋住（牆在後面和角色一起依深度畫）
    // 焦地：慢慢明暗起伏的熱光
    c.globalAlpha = 0.14 + 0.1 * Math.sin(performance.now() / 420); c.fillStyle = '#ff5a1a';
    room.grid.forEach((row, gy) => { for (let gx = 0; gx < row.length; gx++) if (row[gx] === T_LAVA) c.fillRect((gx + 1) * TILE, (gy + 1) * TILE, TILE, TILE); });
    c.globalAlpha = 1;
    // 還沒點亮：整間壓暗，只有放了蠟燭的點周圍亮一圈（牆在後面一列一列畫時各自壓）
    if (!room.lit) unlitShade(c, room, rw, rh);
  }
  // 格局：牆柱、可破壞物、坑
  if (!art) for (let gy = 0; gy < room.grid.length; gy++) {
    const row = room.grid[gy];
    for (let gx = 0; gx < row.length; gx++) {
      const ch = row[gx], x = (gx + 1) * TILE, y = (gy + 1) * TILE;
      const on = lit(gx, gy);
      if (ch === T_WALL) {
        rect(c, x, y, TILE, TILE, on ? '#3a3428' : '#211f29');
        rect(c, x + 1, y + 1, TILE - 2, TILE - 5, on ? '#8a7d5e' : '#56526a');
        rect(c, x + 1, y + 1, TILE - 2, 2, on ? '#a3956f' : '#6b6680');
      } else if (ch === T_VOID) {
        // 虛空：房間外面，和外牆同色。下面接著房間內部的話，畫出朝南的牆面
        rect(c, x, y, TILE, TILE, room.lit ? '#4a4233' : '#2a2733');
        const below = room.grid[gy + 1]?.[gx];
        if (below !== undefined && below !== T_VOID) {
          rect(c, x, y + TILE - 6, TILE, 6, on ? '#7a6e52' : '#4a4658');
          rect(c, x, y + TILE - 6, TILE, 1, on ? '#a3956f' : '#6b6680');
        }
      } else if (ch === T_BREAK) {
        rect(c, x + 2, y + 3, TILE - 4, TILE - 5, '#5a4020');
        rect(c, x + 3, y + 4, TILE - 6, TILE - 7, '#9a6f3a');
        rect(c, x + 3, y + 8, TILE - 6, 1, '#5a4020');
        rect(c, x + 7, y + 4, 1, TILE - 7, '#5a4020');
      } else if (ch === T_PIT) {
        rect(c, x, y, TILE, TILE, '#07060a');
        // 上緣畫一條陰影，看得出是往下凹
        if ((room.grid[gy - 1]?.[gx] ?? T_WALL) !== T_PIT) rect(c, x, y, TILE, 3, '#15131b');
      } else if (ch === T_LAVA) {
        // 岩漿：橘紅底，幾塊亮斑慢慢錯開閃動
        rect(c, x, y, TILE, TILE, '#b8401c');
        const ph = Math.floor(performance.now() / 260) + gx * 3 + gy * 5;
        rect(c, x + 2 + (ph % 3) * 3, y + 3, 5, 2, '#f08a2a');
        rect(c, x + 8 - (ph % 2) * 4, y + 10, 4, 2, '#ffc24a');
        if (ph % 4 === 0) rect(c, x + 6, y + 6, 2, 2, '#ffe9a8');
        if ((room.grid[gy - 1]?.[gx] ?? T_WALL) !== T_LAVA) rect(c, x, y, TILE, 1, '#5a1c0c');
      }
    }
  }

  // 節拍試作：四周固定壓暗。只壓地板和牆，門的警示、預告和角色都在這之後才畫，維持原本的亮度
  if (beat.on) { const k = cpos(); drawDim(c, rw, rh, k.x, k.y); }

  // 有高度的東西（牆的每一列、門、燭台、聖泉、聖棺、敵人、玩家）先收進清單，最後依腳底的深度由北往南畫，
  // 南邊的才會蓋住北邊的。同深度時牆先、門其次、其他最後。地上的東西（預告、池子、影子）在這之前直接畫
  const layer: [number, number, () => void][] = [];
  const late: (() => void)[] = []; // 一定要看得到的記號（驚嘆號、倒數），在全部之後畫
  if (art) for (const r of wallRows()) layer.push([r.key, 0, () => drawWallRow(c, r, room, rw, rh)]);
  // 門
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 90);
  for (const d of Object.keys(room.doors) as Dir4[]) layer.push([d === 'n' ? TILE : d === 's' ? rh : doorPos(d, rw, rh).y + TILE, 1, () => {
    const p = doorPos(d, rw, rh);
    const horiz = d === 'n' || d === 's';
    const w = horiz ? TILE * 3 : TILE, h = horiz ? TILE : TILE * 3;
    const to = G.run!.rooms[room.doors[d]!];
    if (art) drawDoor(c, d, to.opened, rw, rh);
    else {
      rect(c, p.x - w / 2, p.y - h / 2, w, h, to.opened ? (to.lit ? '#6a5f45' : '#17151d') : '#6b4a2a');
      if (!to.opened) rect(c, p.x - 2, p.y - 2, 4, 4, '#c9a84a');
    }
    // 戰鬥中門是封住的：畫上鐵柵，打完才消失
    if (G.phase !== 'prep') {
      for (let i = -12; i <= 12; i += 6)
        if (horiz) rect(c, p.x + i - 1, p.y - h / 2, 2, h, '#0b0a10'); else rect(c, p.x - w / 2, p.y + i - 1, w, 2, '#0b0a10');
    }
    const warn = G.warn.find(x => x.door === d);
    if (warn) {
      // 下一波要從這扇門進來：門框發紅，越多越亮
      c.globalAlpha = (0.35 + 0.65 * pulse) * Math.min(1, 0.45 + warn.n * 0.1);
      if (art) { c.strokeStyle = '#ff3b30'; c.lineWidth = 2; c.strokeRect(p.x - w / 2 - 1, p.y - h / 2 - 1, w + 2, h + 2); }
      else rect(c, p.x - w / 2 - 2, p.y - h / 2 - 2, w + 4, h + 4, '#ff3b30');
      c.globalAlpha = 1;
      if (!art) rect(c, p.x - w / 2 + 2, p.y - h / 2 + 2, w - 4, h - 4, '#17151d');
    }
  }]);

  // 聖棺光環（棺位由格局決定，不一定在正中央）
  const cf0 = cpos(), kx = cf0.x, ky = cf0.y;
  c.globalAlpha = 0.08; disc(c, kx, ky, auraR(), coffin().col); c.globalAlpha = 0.3;
  c.strokeStyle = coffin().col; c.lineWidth = 1;
  c.beginPath(); c.arc(kx, ky, auraR(), 0, Math.PI * 2); c.stroke();
  c.globalAlpha = 1;

  // 蠟燭點：放了的有燭火，沒放的是空燭台
  // 燭台和聖泉打完才出現，戰鬥中不畫（免得看起來擋路）
  const showFix = G.phase === 'prep' || G.mode === 'tut';
  if (showFix) room.lamps.forEach((t, i) => layer.push([tileCenter(t).y + 4, 2, () => {
    const { x: lx, y: ly } = tileCenter(t);
    if (art) {
      spr(c, room.lampOn[i] ? 'brazier_bowl_lit' : 'brazier_bowl_unlit', lx, ly + TILE / 2);
      if (room.lampOn[i]) { const fl = Math.floor(performance.now() / 180 + i * 1.7) % 2; rect(c, lx - 2, ly - 13 + fl, 4, 5 - fl, '#ffb347'); rect(c, lx - 1, ly - 11, 2, 3, '#fff3c4'); }
      return;
    }
    rect(c, lx - 5, ly - 5, 10, 10, '#55504a');
    if (room.lampOn[i]) {
      const flick = Math.floor(performance.now() / 180 + i * 1.7) % 2;
      rect(c, lx - 3, ly - 9 + flick, 6, 7 - flick, '#ffb347'); rect(c, lx - 1, ly - 7, 2, 4, '#fff3c4');
    } else rect(c, lx - 3, ly - 3, 6, 6, '#2a2733');
  }]));
  // 洗滌點（聖泉）。用過就乾了
  if (room.font && showFix) layer.push([tileCenter(room.fontAt).y + 4, 2, () => {
    const { x: fx, y: fy } = tileCenter(room.fontAt);
    if (art) {
      spr(c, 'font_holy_water', fx, fy + TILE / 2);
      if (room.font !== 1) { c.globalAlpha = 0.85; disc(c, fx, fy - 6, 4, '#2a2f36'); c.globalAlpha = 1; } // 乾了
    } else {
    rect(c, fx - 7, fy - 5, 14, 10, '#6f7a86');
    rect(c, fx - 5, fy - 3, 10, 6, room.font === 1 ? '#5ec8f0' : '#2a2f36');
    if (room.font === 1 && Math.floor(performance.now() / 400) % 2 === 0) rect(c, fx - 1, fy - 2, 2, 2, '#e8fbff');
    }
  }]);

  // 地上的道具：殘段和愛心戰鬥中看不到，打完才發光浮起來、飛到玩家身上；聖物戰鬥中淡淡的
  const prep = G.phase === 'prep';
  for (const it of room.items) {
    if (it.t === 'relic') { c.globalAlpha = prep ? 1 : 0.45; drawRelicIcon(c, it.x, it.y, !!it.washed); c.globalAlpha = 1; continue; }
    if (!prep) continue;
    const lift = it.ft === undefined ? 0 : Math.round(Math.min(1, Math.max(0, it.ft) / 0.4) * 6), y = it.y - lift;
    if (lift > 0) { c.globalAlpha = 0.35; disc(c, it.x, y, 5, '#ffe9a8'); c.globalAlpha = 1; }
    if (it.t === 'heart') { rect(c, it.x - 4, y - 3, 8, 5, '#e5484d'); rect(c, it.x - 2, y + 2, 4, 2, '#e5484d'); }
    else { rect(c, it.x - 1, y - 2, 3, 4, '#f1ead8'); rect(c, it.x, y - 4, 1, 2, '#ffb347'); } // 殘段：一小截蠟燭
  }

  // 敵人的攻擊預告（最多八個方向）
  for (const e of G.enemies) {
    if (e.st !== 'windup') continue;
    const d = EDEF[e.t];
    const wd = e.wd ?? d.wind, k = Math.min(1, Math.max(0, 1 - e.tm / wd));
    c.save();
    c.translate(e.x, e.y); c.rotate(e.dir * Math.PI / 4);
    // 預告的最後一小段是「精準時機」：這時候按 B 有獎勵。用亮藍色標出來
    const hot = inWindow(e);
    const kw = Math.max(0, 1 - PRECISE.window / wd); // 精準時機從進度條的哪裡開始
    const kind = atkKind(e.t);
    if (kind === 'lob') {
      // 投擲：預告畫在落點。紅圈由內往外長滿就是落地；最後一小段變藍
      c.restore();
      const R = d.lob!.radius;
      c.globalAlpha = 0.16 + 0.2 * k; disc(c, e.tx, e.ty, R, '#ff503c');
      c.globalAlpha = hot ? 0.85 : 0.6; disc(c, e.tx, e.ty, R * k, hot ? '#78e6ff' : '#ffe6c8');
      c.globalAlpha = 1;
      c.strokeStyle = hot ? '#fff' : d.col; c.lineWidth = 1;
      c.beginPath(); c.arc(e.tx, e.ty, R, 0, Math.PI * 2); c.stroke();
      continue;
    }
    if (kind === 'summon') {
      // 召喚：自己身上一圈往外擴
      c.restore();
      c.strokeStyle = d.col; c.lineWidth = 1; c.globalAlpha = 0.8;
      c.beginPath(); c.arc(e.x, e.y, d.r + 2 + 14 * k, 0, Math.PI * 2); c.stroke();
      c.globalAlpha = 1;
      continue;
    }
    if (kind === 'charge') {
      // 衝撞：整條路徑＋箭頭。路徑寬度就是牠的身體
      const len = d.charge!.dist, w = d.r * 2;
      c.fillStyle = `rgba(255,80,60,${0.16 + 0.3 * k})`; c.fillRect(0, -w / 2, len, w);
      c.fillStyle = hot ? 'rgba(120,230,255,0.9)' : 'rgba(255,230,200,0.6)'; c.fillRect(0, -w / 2, len * k, w);
      c.fillStyle = hot ? '#fff' : '#ffb0a0';
      for (const ax of [len * 0.35, len * 0.7, len]) {
        c.beginPath(); c.moveTo(ax, 0); c.lineTo(ax - 7, -w / 2 - 2); c.lineTo(ax - 4, 0); c.lineTo(ax - 7, w / 2 + 2); c.closePath(); c.fill();
      }
      c.restore();
      continue;
    }
    if (d.shot > 0) {
      const len = beat.on && !e.hop ? beamEnd(e).len : Math.min(140, PROJ_SPEED * d.shot);
      c.fillStyle = hot ? 'rgba(120,230,255,0.85)' : `rgba(255,80,60,${0.15 + 0.3 * k})`;
      c.fillRect(0, hot ? -2.5 : -1.5, len, hot ? 5 : 3);
    } else {
      c.fillStyle = `rgba(255,80,60,${0.18 + 0.4 * k})`; c.fillRect(0, -d.wid / 2, d.reach, d.wid);
      c.fillStyle = 'rgba(120,230,255,0.28)'; c.fillRect(d.reach * kw, -d.wid / 2, d.reach * (1 - kw), d.wid);
      c.fillStyle = hot ? 'rgba(120,230,255,0.9)' : 'rgba(255,230,200,0.6)'; c.fillRect(0, -d.wid / 2, d.reach * k, d.wid);
      if (hot) { c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(0.5, -d.wid / 2 + 0.5, d.reach - 1, d.wid - 1); }
    }
    c.restore();
  }

  // 地上的持續傷害區
  for (const o of G.pools) {
    const pulse = 0.22 + 0.08 * Math.sin(performance.now() / 120);
    c.globalAlpha = Math.min(1, o.life) * pulse; disc(c, o.x, o.y, o.r, o.col);
    c.globalAlpha = Math.min(1, o.life) * 0.7; c.strokeStyle = o.col; c.lineWidth = 1;
    c.beginPath(); c.arc(o.x, o.y, o.r, 0, Math.PI * 2); c.stroke();
    c.globalAlpha = 1;
  }

  // 節拍試作：人和敵人的影子背向聖棺；聖棺自己的影子壓在棺底，火一暗就往外擴
  if (beat.on && beat.vis > 0) {
    const amt = swayAmt();
    c.fillStyle = 'rgba(8,6,14,0.4)';
    if (hasSaint(saint().id) && G.p.st !== 'ghost') { const sa = saintNow = saintAnim(G.p); projShadow(c, G.p.x, G.p.y + 6, sa[2], kx, ky, amt, x => drawSaintShadow(x, saint().id, sa[0], sa[1])); }
    else castShadow(c, G.p.x, G.p.y + 5, 9, kx, ky, 11, amt);
    for (const e of G.enemies) if (e.st !== 'wait' && e.st !== 'hold' && e.st !== 'spawn' && e.hp > 0) {
      if (hasSprite(e.t)) spriteShadow(c, e, kx, ky, amt); else castShadow(c, e.x, e.y + EDEF[e.t].r - 1, EDEF[e.t].r * 1.7, kx, ky, 11, amt);
    }
    const h = !!(G.carry && G.carry.horiz), w = 4, sx = sway() * 4 * amt;
    c.beginPath(); c.ellipse(kx + sx, ky + 3, (h ? 11 : 7) + w, (h ? 7 : 11) + w * 0.8, 0, 0, Math.PI * 2); c.fill();
  }
  // 腳底的環境陰影（投影之上、角色之下）
  if (G.p.st !== 'ghost') footAO(c, G.p.x, G.p.y + 6, 7);
  facingRing(c, G.p);
  for (const e of G.enemies) if (e.st !== 'wait' && e.st !== 'hold' && e.st !== 'spawn' && e.hp > 0) {
    const d0 = EDEF[e.t];
    if (d0.fly) footAO(c, e.x, e.y + d0.r, 6, 0.35);
    else footAO(c, e.x, e.y + d0.r, hasSprite(e.t) ? (e.t === 'defiler' ? 10 : 7) : d0.r * 1.1);
  }

  // 聖棺
  const hz0 = !!(G.carry && G.carry.horiz);
  layer.push([ky + (hz0 ? 7 : 11), 2, () => {
  const cf = G.coffinFlash > 0;
  if (art) {
    // 安放時有棺座；抬著時沒有。被打到時疊一層亮光
    const hz = !!(G.carry && G.carry.horiz), name = G.carry ? (hz ? 'coffin_holy_carriedH' : 'coffin_holy_carriedV') : 'coffin_holy_resting';
    const by = ky + (hz ? TILE / 2 : TILE);
    spr(c, name, kx, by);
    if (cf) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.7; spr(c, name, kx, by); c.restore(); }
  } else if (G.carry && G.carry.horiz) {
    // 抬著往左右走：聖棺橫過來
    rect(c, kx - 11, ky - 7, 22, 14, '#8a6a3a');
    rect(c, kx - 9, ky - 5, 18, 10, '#c9a84a');
    rect(c, kx - 9, ky + 2, 18, 3, coffin().col);
    rect(c, kx - 6, ky - 1, 10, 2, '#5a4320');
    rect(c, kx - 3, ky - 3, 2, 6, '#5a4320');
  } else {
    rect(c, kx - 7, ky - 11, 14, 22, cf ? '#fff' : '#8a6a3a');
    rect(c, kx - 5, ky - 9, 10, 18, cf ? '#fff' : '#c9a84a');
    rect(c, kx - 5, ky + 6, 10, 3, cf ? '#fff' : coffin().col); // 底部一條顏色：哪一具聖棺
    rect(c, kx - 1, ky - 6, 2, 10, '#5a4320');
    rect(c, kx - 3, ky - 3, 6, 2, '#5a4320');
  }
  // 燭火插在棺蓋上
  coffinCandles(c, kx, ky, !!(G.carry && G.carry.horiz), coffinMax(), Math.max(0, G.run!.coffin));
  }]);

  // 正在死的敵人（屍體、血）
  drawDeaths(c, cur());
  // 敵人
  for (const e of G.enemies) if (e.st !== 'wait' && e.st !== 'hold') layer.push([e.y + EDEF[e.t].r, 2, () => {
    const d = EDEF[e.t];
    if (e.st === 'spawn') {
      const k = 1 - e.tm / 1.0;
      c.strokeStyle = d.col; c.lineWidth = 1;
      c.strokeRect(Math.round(e.x - d.r) + 0.5, Math.round(e.y - d.r) + 0.5, d.r * 2 - 1, d.r * 2 - 1);
      rect(c, e.x - d.r, e.y + d.r - d.r * 2 * k, d.r * 2, d.r * 2 * k, d.col);
      return;
    }
    pushSink(c, e.x, e.y + d.r, (settings.steps || hasSprite(e.t)) && !d.fly ? 0 : d.fly ? 0.1 : 0.2, RHYTHM[e.t]?.phase ?? 0, d.fly ? 4 : 0); // 反拍的敵人在反拍沉到最低
    const ecol = e.flash > 0 ? '#fff' : e.st === 'stun' ? '#7a7a8a' : e.hop ? BEAT.hopCol : d.col;
    const art = hasSprite(e.t);
    if (art) {
      // 動作：走路循環；預告先站好、後段舉刀；打下去後停在揮出那格，再收回（1-4-3-4-1）
      const [row, f] = animOf(e, d);
      if (e.st === 'stun') c.globalAlpha = 0.7;
      drawSprite(c, e.t, row, f, e.x, e.y + d.r, faceRight(e, DX8[row === 'walk' && e.md >= 0 ? e.md : e.dir]), e.flash > 0, e.hop ? BEAT.hopCol : undefined); // 跳段子彈的變體染成黃綠色
      c.globalAlpha = 1;
    } else if (d.fly) {
      // 會飛的：身體小一點、浮在空中，兩側有拍動的翅膀，地上有影子
      const flap = Math.floor(performance.now() / 110) % 2 ? 2 : -1;
      rect(c, e.x - 4, e.y + 7, 8, 2, 'rgba(0,0,0,0.35)');
      rect(c, e.x - 3, e.y - 5, 6, 7, ecol);
      rect(c, e.x - 9, e.y - 5 + flap, 6, 3, ecol); rect(c, e.x + 3, e.y - 5 + flap, 6, 3, ecol);
    } else rect(c, e.x - d.r, e.y - d.r, d.r * 2, d.r * 2, ecol);
    // 色塊上的小記號，分辨是哪一種基底（之後換成 sprite）
    const mk = '#1c1a24', ux = DX8[e.dir], uy = DY8[e.dir], kd = atkKind(e.t);
    if (art) { /* sprite 自己看得出是哪一種 */ }
    else if (d.still && kd === 'shot') { rect(c, e.x - d.r - 1, e.y + d.r - 2, d.r * 2 + 2, 3, mk); rect(c, e.x + ux * 5 - 1.5, e.y + uy * 5 - 1.5, 3, 3, mk); rect(c, e.x + ux * 9 - 1.5, e.y + uy * 9 - 1.5, 3, 3, ecol); } // 砲台：底座＋砲管
    else if (kd === 'summon') { rect(c, e.x - 4, e.y - 4, 8, 8, mk); rect(c, e.x - 1, e.y - 1, 2, 2, ecol); } // 巢穴：中間一個洞
    else if (kd === 'lob') disc(c, e.x, e.y, 2.5, d.lob!.pool > 0 ? '#d8ff7a' : mk); // 投擲：身上一顆彈
    else if (kd === 'charge') { rect(c, e.x + ux * d.r - 1 + uy * 3, e.y + uy * d.r - 1 + ux * 3, 3, 3, '#fff'); rect(c, e.x + ux * d.r - 1 - uy * 3, e.y + uy * d.r - 1 - ux * 3, 3, 3, '#fff'); } // 衝撞：前面兩支角
    else if (d.pattern && d.pattern !== 'single') { for (const o of [-3, 0, 3]) rect(c, e.x + o - 0.5, e.y - 0.5, 2, 2, mk); } // 彈幕：三個點
    else if ((d.push ?? 0) > 0) { c.strokeStyle = mk; c.lineWidth = 2; c.strokeRect(e.x - d.r + 1, e.y - d.r + 1, d.r * 2 - 2, d.r * 2 - 2); } // 擊退：粗框
    else if ((d.push ?? 0) < 0) { rect(c, e.x - 3, e.y - 1, 6, 2, mk); rect(c, e.x + 1, e.y - 3, 2, 3, mk); } // 拉近：鉤子
    if (e.st === 'charge') { c.globalAlpha = 0.35; rect(c, e.x - ux * 10 - d.r, e.y - uy * 10 - d.r, d.r * 2, d.r * 2, d.col); c.globalAlpha = 1; }
    // 衝著聖棺來的敵人頭上有驚嘆號（這一下打到聖棺會扣燭火）；打玩家的沒有記號。
    // 出手後目標就鎖定了，所以預告和衝撞中看 aim；還在走的時候看仇恨
    const locked = e.st === 'windup' || e.st === 'charge';
    const T = c.getTransform();
    if (kd !== 'summon' && (locked ? e.aim === 'c' : e.thP < e.thC)) late.push(() => {
      c.save(); c.setTransform(T);
      const hx = Math.round(e.x), hy = Math.round(art ? e.y + d.r + (frameOf(e.t, 'walk', 0)?.top ?? -26) - 1 : e.y - d.r - (d.fly ? 5 : 3)); // sprite 比色塊高，記號放在頭頂上
      // 預告中快閃，提醒這一下要來了
      const on = !locked || Math.floor(performance.now() / 90) % 2 === 0;
      rect(c, hx - 2, hy - 9, 4, 9, '#1c1a24');                       // 深色底，在亮的地板上也看得到
      rect(c, hx - 1, hy - 8, 2, 4, on ? '#ffcf5a' : '#fff');
      rect(c, hx - 1, hy - 3, 2, 2, on ? '#ffcf5a' : '#fff');
      c.restore();
    });
    c.restore();
    // 三拍的敵人：腳下三個點倒數，全滿就打下來
    if (beat.on && e.st === 'windup' && RHYTHM[e.t]?.every === 6) late.push(() => {
      const left = Math.ceil((e.left ?? 0) / (BEAT.grid * BEAT.whole) - 0.2);
      for (let i = 0; i < 3; i++) rect(c, e.x - 7 + i * 5, e.y + d.r + 3, 4, 3, i < 4 - left ? '#ffcf5a' : '#4a3a52');
    });
  }]);

  // 玩家
  const p = G.p;
  const blink = p.inv > 0 && p.st !== 'dash' && Math.floor(performance.now() / 60) % 2 === 0;
  if (p.st === 'swing') {
    const sd = saint(), sw = sd.swings[p.step]!;
    const k = p.t / sw.dur;
    const a0 = p.aim; // 輔助瞄準後的實際方向
    const reach = sw.reach * G.mods.reach; // 聖物會改變揮擊距離，顯示要跟著變
    const dirs = sw.side === 'back' ? [a0 + Math.PI] : sw.side === 'both' ? [a0, a0 + Math.PI] : [a0];
    c.fillStyle = `rgba(255,255,255,${(sd.weapon === 'whip' ? 0.25 : 0.5) * (1 - k)})`;
    for (const a of dirs) {
      c.beginPath(); c.moveTo(p.x, p.y);
      if (sw.arc >= 6) c.arc(p.x, p.y, reach, 0, Math.PI * 2);
      else c.arc(p.x, p.y, reach, a - sw.arc / 2, a + sw.arc / 2);
      c.closePath(); c.fill();
      if (sw.arc >= 6) break;
    }
    if (sd.weapon === 'whip') {
      // 鞭子：一條彎的線從手上甩出去，鞭梢掃過整個範圍
      const e = Math.min(1, k * 1.6);
      c.strokeStyle = `rgba(240,220,200,${1 - k})`; c.lineWidth = 1.5;
      for (const a of dirs) {
        const span = sw.arc >= 6 ? Math.PI * 2 : sw.arc;
        const ta = a - span / 2 + span * e, ca = ta - 0.6;
        c.beginPath(); c.moveTo(p.x, p.y);
        c.quadraticCurveTo(p.x + Math.cos(ca) * reach * 0.6, p.y + Math.sin(ca) * reach * 0.6, p.x + Math.cos(ta) * reach, p.y + Math.sin(ta) * reach);
        c.stroke();
      }
    }
  }
  if (p.st === 'dash') {
    rect(c, p.x - 5 - DX[p.ddir] * 10, p.y - 6 - DY[p.ddir] * 10, 10, 12, 'rgba(120,200,255,0.35)');
    rect(c, p.x - 5 - DX[p.ddir] * 20, p.y - 6 - DY[p.ddir] * 20, 10, 12, 'rgba(120,200,255,0.18)');
  }
  const fin = G.finish;
  layer.push([p.y + 6, 2, () => {
  if (fin?.k === 'saint') {
    // 聖人倒下：慢慢往一側倒，之後的敗北畫面也維持躺著
    const k = Math.min(1, fin.t / (FINISH.lose * 0.75)), e = k * k * (3 - 2 * k);
    c.save(); c.translate(p.x, p.y + 6); c.rotate(e * Math.PI / 2 * (DX[p.dir] < 0 ? 1 : -1));
    if (hasSaint(saint().id)) drawSaint(c, saint().id, 'walk', 0, 0, 0, facingOf(p), fin.t < 0.12 ? 'white' : undefined);
    else rect(c, -5, -12, 10, 12, fin.t < 0.12 ? '#fff' : saint().col);
    c.restore();
  } else if (!blink || fin) {
    pushSink(c, p.x, p.y + 6, hasSaint(saint().id) ? 0 : 0.3); // 有 sprite 的用走路格踩拍，不再上下沉
    const col = p.st === 'dash' ? '#bfe9ff' : p.cueT > 0 ? '#fff' : p.st === 'stagger' ? '#6b6680' : saint().col;
    if (empowered()) { // 強化型態：身上有一圈光
      c.globalAlpha = 0.35 + 0.25 * Math.sin(performance.now() / 80);
      rect(c, p.x - 8, p.y - 9, 16, 18, '#e0a0ff'); c.globalAlpha = 1;
    }
    if (p.st === 'ghost') c.globalAlpha = 0.45;
    if (hasSaint(saint().id)) {
      const [an, f, right] = saintNow ?? saintAnim(p); saintNow = null;
      // 站著不動時呼吸：一拍一次（拍點最低）；沒有節拍時用 1.1 秒一次
      const idle = an === 'walk' && f === 0 && (p.st === 'idle' || p.st === 'guard') && performance.now() - moveT >= 80;
      const br = !idle ? 0 : beat.on && beat.vis > 0 ? sink() : 0.5 - 0.5 * Math.cos(performance.now() / 1100 * Math.PI * 2);
      drawSaint(c, saint().id, an, f, p.x, p.y + 6, right, p.cueT > 0 ? 'white' : p.st === 'stagger' ? 'gray' : undefined, br);
    }
    else rect(c, p.x - 5, p.y - 6, 10, 12, col);
    c.globalAlpha = 1;
    if (p.st === 'ghost') { c.strokeStyle = '#e0a0ff'; c.lineWidth = 1; c.strokeRect(p.x - 7.5, p.y - 8.5, 15, 17); }
    if (p.st === 'guard') { // 盾：擋得住面向的方向和左右各一格
      const a = p.dir * Math.PI / 4;
      c.strokeStyle = '#ffe08a'; c.lineWidth = 3;
      c.beginPath(); c.arc(p.x, p.y, 11, a - 1.0, a + 1.0); c.stroke();
    }
    c.restore();
  }
  }]);
  layer.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const l of layer) l[2]();
  for (const f of late) f();
  // 節拍條：揮完第 1、2 下之後，游標從左跑到右。
  // 綠色區段按 A = 接下一下連段；金色區段按 A = 停頓後的重擊；灰色 = 按了會從頭來
  if (!beat.on && G.phase !== 'prep' && (p.step === 1 || p.step === 2) && (p.st === 'swing' || p.st === 'idle')) {
    const sw = saint().swings[p.step]!;
    const total = sw.dur + COMBO.delayEnd;
    const t = p.st === 'swing' ? p.t : sw.dur + (G.now - p.endAt);
    if (t <= total) {
      const bw = 30, bx = Math.round(p.x - bw / 2), by = Math.round(p.y + 10);
      const X = (v: number) => bx + Math.round(bw * Math.min(1, v / total));
      const g0 = Math.max(0, sw.dur * COMBO.cancel - COMBO.buffer), g1 = sw.dur + COMBO.chain;
      rect(c, bx - 1, by - 1, bw + 2, 5, 'rgba(0,0,0,0.55)');
      rect(c, bx, by, bw, 3, '#4a4658');
      rect(c, X(g0), by, X(g1) - X(g0), 3, '#6fe08a');
      if (p.step === 2) rect(c, X(g1), by, X(total) - X(g1), 3, '#ffcf5a');
      rect(c, X(t) - 1, by - 2, 2, 7, '#fff');
    }
  }
  if (p.st === 'charge') {
    const k = Math.min(1, p.chargeT / (beat.on ? BEAT.hold * BEAT.grid : COMBO.chargeFull));
    rect(c, p.x - 6, p.y - 11, 12, 2, '#222');
    rect(c, p.x - 6, p.y - 11, 12 * k, 2, k >= 1 ? '#fff' : '#ffb347');
  }

  if (beat.on) {
    // 這一套踩準了幾下（金點），和剛才那一下的判定
    for (let i = 0; i < Math.min(BEAT.maxBonus, beat.count); i++) rect(c, p.x - 4 + i * 5, p.y + 10, 3, 3, '#ffd76a');
    if (beat.jud.t > 0) {
      c.globalAlpha = Math.min(1, beat.jud.t * 5);
      text(c, beat.jud.s, p.x, p.y - 22 - (0.4 - beat.jud.t) * 10, 8, beat.jud.good ? '#ffd76a' : '#9aa0b8', 'center');
      c.globalAlpha = 1;
    }
  }

  for (const b of G.projs) {
    if (b.at !== undefined) {
      // 跳段子彈：先畫出下一跳的落點，圈縮到剛好就是落拍；跳的動作在拍上一瞬間完成
      const v = Math.hypot(b.vx, b.vy), ux = b.vx / v, uy = b.vy / v, left = b.at - beat.t, near = projNear(b);
      const nx = b.x + ux * BEAT.seg, ny = b.y + uy * BEAT.seg, col = near ? '#78e6ff' : '#9cff8a';
      c.globalAlpha = 0.35; c.strokeStyle = col; c.lineWidth = 6; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(nx, ny); c.stroke();
      c.globalAlpha = 0.9; c.lineWidth = 1; c.beginPath(); c.arc(nx, ny, 4 + 8 * Math.min(1, left / (BEAT.grid * BEAT.whole)), 0, Math.PI * 2); c.stroke();
      c.globalAlpha = 1;
      const k = clampN(1 - left / BEAT.late, 0, 1) * BEAT.seg, x = b.x + ux * k, y = b.y + uy * k;
      rect(c, x - 3, y - 3, 6, 6, col); rect(c, x - 1, y - 1, 2, 2, '#fff');
      continue;
    }
    const hot = projNear(b); // 快打到了：現在按 B 是精準
    if (hot) { c.strokeStyle = 'rgba(120,230,255,0.9)'; c.lineWidth = 1; c.strokeRect(b.x - 4.5, b.y - 4.5, 9, 9); }
    rect(c, b.x - 2, b.y - 2, 4, 4, hot ? '#78e6ff' : (b.push ?? 0) < 0 ? '#5ad8e0' : '#9cff8a'); rect(c, b.x - 1, b.y - 1, 2, 2, '#fff');
  }

  for (const f of G.fx) {
    const k = f.t / f.life;
    c.globalAlpha = 1 - k;
    if (f.k === 'ring') { c.strokeStyle = f.col; c.lineWidth = 2; c.beginPath(); c.arc(f.x, f.y, f.r * k, 0, Math.PI * 2); c.stroke(); }
    else if (f.k === 'spark') rect(c, f.x - f.r / 2, f.y - f.r / 2, f.r, f.r, f.col);
    else { c.save(); c.translate(f.x, f.y); c.rotate(f.dir * Math.PI / 4); c.fillStyle = f.col; c.fillRect(-f.r, -3, f.r * 2, 6); c.restore(); }
    c.globalAlpha = 1;
  }

  if (fin) drawFinish(c, rw, rh, kx, ky);

  // 整備階段：標出可以互動的地方
  if (G.phase === 'prep') {
    const bob = Math.round(Math.sin(performance.now() / 200) * 1.5);
    for (const it of interactables()) rect(c, it.x - 1, it.y - (it.kind === 'coffin' ? 20 : 14) + bob, 3, 3, '#ffe9a8');
  }
  void COFFIN_R;
}

/** 最後一擊的慢動作：四周壓暗，只留下那一擊的地方；敵人飛出去散掉、或聖棺的燭火冒煙 */
function drawFinish(c: Ctx, rw: number, rh: number, kx: number, ky: number) {
  const f = G.finish!, T = f.k === 'win' ? FINISH.win : FINISH.lose, k = Math.min(1, f.t / T);
  const v = G.lastKill, go = (1 - Math.pow(0.002, f.s)) / 6.2; // 和被擊退同一個衰減
  const x = f.k === 'win' ? v.x + v.vx * go : f.k === 'saint' ? G.p.x : kx, y = f.k === 'win' ? v.y + v.vy * go : f.k === 'saint' ? G.p.y : ky;
  // 勝利的話最後亮回來，接得上結算；敗北就一直暗著
  const a = 0.62 * Math.min(1, f.t / 0.15) * (f.k === 'win' ? Math.min(1, (1 - k) / 0.25) : 1);
  const g = c.createRadialGradient(x, y, 22, x, y, 92);
  g.addColorStop(0, 'rgba(4,3,8,0)'); g.addColorStop(1, `rgba(4,3,8,${a})`);
  c.fillStyle = g; c.fillRect(0, 0, rw, rh);
  if (f.k === 'win') {
    c.save(); c.translate(x, y); c.rotate(k * 0.9 * (v.vx < 0 ? -1 : 1));
    if (v.spr) { /* 有 sprite 的敵人用自己的死法，不畫色塊 */ }
    else if (k < 0.55) rect(c, -v.r, -v.r, v.r * 2, v.r * 2, f.t < 0.1 ? '#fff' : v.col);
    else {
      // 後半散成四塊淡掉
      const q = (k - 0.55) / 0.45, o = v.r / 2 + q * 7, w = v.r * (1 - q * 0.6);
      c.globalAlpha = 1 - q;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) rect(c, sx * o - w / 2, sy * o - w / 2, w, w, v.col);
    }
    c.restore();
  } else if (f.k === 'coffin') {
    // 最後的燭火熄了，一縷一縷的煙往上飄
    for (let i = 0; i < 7; i++) {
      const u = (k * 1.5 + i * 0.37) % 1, sx = kx + (i - 3) * 2.6 + Math.sin(u * 6 + i) * 2;
      c.globalAlpha = 0.55 * (1 - u); rect(c, sx - 1, ky - 8 - u * 26, 2 + u * 2, 3 + u * 2, '#b9b4c4');
    }
    c.globalAlpha = 1;
  }
}

/** 聖物圖示：洗滌過是金色，沒洗過是帶詛咒的紫色 */
function drawRelicIcon(c: Ctx, x: number, y: number, washed: boolean) {
  rect(c, x - 4, y - 4, 8, 8, washed ? '#8a6a1c' : '#3d2452');
  rect(c, x - 3, y - 3, 6, 6, washed ? '#ffd76a' : '#9b59d0');
  rect(c, x - 1, y - 2, 2, 4, washed ? '#fff7d6' : '#1d0f2a');
}

function drawHud(c: Ctx) {
  const run = G.run!;
  // 血條等資訊貼在熱區上緣的外側：一般房間的頂端就在熱區上緣，這樣不會蓋到房間
  const { W } = view;
  const vp = viewport();
  const y = vp.y - 22;
  // 只在左右兩角墊底色，中間留空：往上的門在正中央，不能被蓋住
  rect(c, 0, y - 15, 60, 37, 'rgba(0,0,0,0.5)');
  // 聖物欄位：金＝已洗滌、紫＝帶詛咒
  for (let i = 0; i < MAX_RELICS; i++) {
    const h = run.relics[i], x = 6 + i * 10;
    if (h) { rect(c, x, y - 12, 8, 8, h.washed ? '#ffd76a' : '#9b59d0'); rect(c, x + 3, y - 10, 2, 4, h.washed ? '#8a6a1c' : '#1d0f2a'); }
    else rect(c, x, y - 12, 8, 8, 'rgba(255,255,255,0.12)');
  }
  rect(c, W - 86, y - 3, 86, 25, 'rgba(0,0,0,0.5)');
  for (let i = 0; i < PLAYER_HP / 2; i++) {
    const x = 4 + i * 7, v = run.hp - i * 2; // 8 顆心要擠進左上角 60 寬的底色裡
    rect(c, x, y, 6, 7, '#3a1b1e');
    if (v >= 2) rect(c, x, y, 6, 7, '#e5484d'); else if (v === 1) rect(c, x, y, 3, 7, '#e5484d');
  }
  // 聖棺的燭火：小十字後面排一列小火焰，一點耐久一盞
  rect(c, 8, y + 11, 2, 8, '#c9a84a'); rect(c, 6, y + 13, 6, 2, '#c9a84a');
  // 蠟燭就是燭火：房間裡可以暫時超過上限（白色那幾根），離開時會留在原地
  for (let i = 0; i < Math.max(coffinMax(), run.coffin); i++) {
    const x = 15 + i * 4, over = i >= coffinMax();
    if (i < run.coffin) { rect(c, x, y + 12, 2, 5, over ? '#fff3c4' : '#ffa733'); rect(c, x, y + 15, 2, 2, over ? '#ffffff' : '#ffe9a8'); }
    else rect(c, x, y + 16, 2, 1, '#5a4320');
  }
  text(c, `深度 ${cur().row + 1}/${run.depth}`, W - 6, y + 4, 9, '#e8e4d8', 'right');
  const sub = G.phase === 'prep' ? `殘段 ${run.shards ?? 0}/3` : `第 ${Math.max(1, G.waveIdx + 1)}/${G.waves.length} 波　殘段 ${run.shards ?? 0}/3`;
  text(c, sub, W - 6, y + 15, 9, '#ffcf5a', 'right');
}

function drawControls(c: Ctx) {
  const L = layout();
  const sd = input.dir >= 0 ? input.dir : stickState();
  // 虛擬搖桿：手指落下的地方是中心，往哪邊拖才是方向。沒按的時候在預設位置顯示淡淡的提示
  const sc = settings.btn;
  const sv = stickVis();
  const bx = sv.active ? sv.ox : L.pad.x, by = sv.active ? sv.oy : L.pad.y;
  disc(c, bx, by, sv.r + 12 * sc, sv.active ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.06)');
  for (let i = 0; i < 8; i++) {
    const r = sv.r + 6 * sc, t = Math.round(4 * sc);
    rect(c, bx + DX[i] * r - t / 2, by + DY[i] * r - t / 2, t, t, i === sd ? '#fff' : 'rgba(255,255,255,0.2)');
  }
  disc(c, sv.active ? sv.x : bx, sv.active ? sv.y : by, 13 * sc, sv.active ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.16)');

  const prep = G.screen === 'play' && G.phase === 'prep';
  disc(c, L.A.x, L.A.y, L.A.r, input.a ? 'rgba(255,120,120,0.6)' : 'rgba(229,72,77,0.32)');
  text(c, 'A', L.A.x, L.A.y - 3, Math.round(12 * sc), '#fff', 'center');
  text(c, prep ? '互動' : '攻擊', L.A.x, L.A.y + L.A.r * 0.5, 7, 'rgba(255,255,255,0.7)', 'center');
  disc(c, L.B.x, L.B.y, L.B.r, input.b ? 'rgba(140,200,255,0.6)' : 'rgba(74,143,224,0.32)');
  text(c, 'B', L.B.x, L.B.y - 3, Math.round(12 * sc), '#fff', 'center');
  text(c, saint().bLabel, L.B.x, L.B.y + L.B.r * 0.5, 7, 'rgba(255,255,255,0.7)', 'center');
  // 無敵型：代幣（集滿進入強化型態）
  if (G.run && G.screen !== 'title' && saint().b === 'ghost') {
    const n = BCFG.ghost.tokens, tx = L.B.x, ty = L.B.y + L.B.r + 5;
    if (empowered()) {
      rect(c, tx - 14, ty, 28, 4, '#3a2148'); rect(c, tx - 14, ty, 28 * (G.p.emp / BCFG.ghost.empTime), 4, '#e0a0ff');
    } else for (let i = 0; i < n; i++)
      rect(c, tx + i * 8 - (n * 8) / 2 + 1, ty, 6, 6, i < G.run.tokens ? '#e0a0ff' : 'rgba(255,255,255,0.18)');
  }

  // 神蹟充能
  if (G.run && G.screen !== 'title') {
    const full = G.run.charge >= miracleNeed();
    const mx = L.B.x, my = L.A.y - L.A.r - 4;
    for (let i = 0; i < miracleNeed(); i++)
      rect(c, mx + i * 8 - (miracleNeed() * 8) / 2, my, 6, 6, i < G.run.charge ? '#ffe9a8' : 'rgba(255,255,255,0.18)');
    if (full && Math.floor(performance.now() / 300) % 2 === 0)
      text(c, 'A+B 神蹟', mx, my - 8, 7, '#ffe9a8', 'center');
  }

  for (const [b, label] of [[L.sel, prep ? '地圖' : '暫停'], [L.sta, '暫停']] as const) {
    rect(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 'rgba(255,255,255,0.16)');
    text(c, label, b.x, b.y, 7, 'rgba(255,255,255,0.75)', 'center');
  }
  void PLAYER;
}

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** 結算用的數據列（房間結算和整局結算共用） */
const statLines = (st: { time: number; dmg: number; precise: number; kills: number; hurt: number; coffinHurt: number }) => [
  `戰鬥時間　${mmss(st.time)}`,
  `造成傷害　${st.dmg}`,
  `擊倒敵人　${st.kills}`,
  `完美時機　${st.precise} 次`,
  `受到傷害　${st.hurt / 2} 顆心`,
  `聖棺受損　${st.coffinHurt} 盞`,
  ...(beat.on ? [`踩拍　${beat.st.n ? Math.round(beat.st.good / beat.st.n * 100) : 0}%（整局 ${beat.st.good}／${beat.st.n}）`,
    `按鍵延遲校正　${Math.round(beat.off * 1000)} 毫秒`] : []),
];

/** 敗北演出：畫面定住，兩個大字浮現，接著整個轉黑 */
function drawDying(c: Ctx) {
  const { W, H } = view;
  const t = G.endT;
  const dark = Math.min(1, Math.max(0, (t - DEATH.hold) / DEATH.fade));
  rect(c, 0, 0, W, H, `rgba(0,0,0,${0.45 + 0.55 * dark})`);
  const y = Math.round(H * 0.36);
  const a = Math.min(1, t / 0.35);
  // 一條橫過畫面的暗紅帶子，字壓在上面
  c.globalAlpha = a * 0.85; rect(c, 0, y - 22, W, 44, '#3a0d10'); c.globalAlpha = a;
  rect(c, 0, y - 23, W, 1, '#c0504a'); rect(c, 0, y + 22, W, 1, '#c0504a');
  const sp = 10 + (1 - a) * 14; // 兩個字從兩邊靠攏
  text(c, G.overWord[0] ?? '', W / 2 - sp - 6, y - 2, 26, '#f2d9c9', 'center');
  text(c, G.overWord[1] ?? '', W / 2 + sp + 6, y - 2, 26, '#f2d9c9', 'center');
  c.globalAlpha = Math.min(1, Math.max(0, (t - 0.5) / 0.4));
  text(c, G.overWhy, W / 2, y + 36, 10, '#c9a09a', 'center');
  c.globalAlpha = 1;
}

/** 戰鬥統計：一頁一位聖徒，左右換頁 */
function drawStats(c: Ctx) {
  const { W, H } = view;
  rect(c, 0, 0, W, H, 'rgba(0,0,0,0.86)');
  const sd = SAINTS[G.statPage] ?? SAINTS[0];
  let y = viewport().y + 30;
  text(c, '戰鬥統計', W / 2, y, 14, '#ffe9a8', 'center');
  text(c, `◀ ${sd.name} ▶`, W / 2, y + 20, 11, sd.col, 'center');
  y += 42;
  const lines = summary(statsBook()[sd.id]);
  if (!lines.length) text(c, '還沒有資料', W / 2, y, 10, '#8f897a', 'center');
  for (const s of lines) { text(c, s, 12, y, 8, '#e8e2d2'); y += 13; }
  y += 10;
  text(c, settings.stats ? '記錄中（設定裡可以關）' : '目前沒有記錄（設定裡可以打開）', W / 2, y, 8, '#8f897a', 'center');
  text(c, G.statClear ? '再按一次 A：清除全部統計' : 'A：清除　B：回去　截圖傳給 Claude 就可以', W / 2, y + 14, 8, G.statClear ? '#ff9b8a' : '#8f897a', 'center');
}

function overlay(c: Ctx, title: string, lines: string[], col = '#fff') {
  const { W, H } = view;
  rect(c, 0, 0, W, H, 'rgba(0,0,0,0.72)');
  const y = viewport().y + 36;
  text(c, title, W / 2, y, 16, col, 'center');
  lines.forEach((s, i) => text(c, s, W / 2, y + 24 + i * 14, 10, '#cfc9ba', 'center'));
}

function drawTitle(c: Ctx) {
  const { W, H } = view;
  const y = Math.round(H * 0.3);
  rect(c, W / 2 - 9, y - 58, 18, 28, '#8a6a3a');
  rect(c, W / 2 - 7, y - 56, 14, 24, '#c9a84a');
  rect(c, W / 2 - 1, y - 52, 2, 14, '#5a4320');
  rect(c, W / 2 - 4, y - 48, 8, 2, '#5a4320');
  text(c, '聖墓護棺', W / 2, y, 26, '#ffe9a8', 'center');
  text(c, '原型 v0.2', W / 2, y + 22, 9, '#8f897a', 'center');
  const tg = titleGeom();
  titleItems().forEach((it, i) => {
    const my = tg.y0 + i * tg.h + tg.h / 2, on = i === G.titleSel;
    if (on) rect(c, W / 2 - 62, my - 9, 124, 18, 'rgba(255,233,168,0.18)');
    text(c, it.label, W / 2, my, 11, on ? '#fff' : '#a09a8a', 'center');
  });
  text(c, '推上下選擇，A 或點選確認', W / 2, tg.y0 + titleItems().length * tg.h + 10, 8, '#8f897a', 'center');
}

function drawMap(c: Ctx) {
  const run = G.run!;
  const { W, H, safeT } = view;
  rect(c, 0, 0, W, H, 'rgba(0,0,0,0.88)');
  const pick = G.mapPick;
  text(c, pick ? (G.mapChoose ? '要把聖棺抬去哪裡？' : '要前往這個房間嗎？') : '地圖', W / 2, safeT + 14, 13, '#ffe9a8', 'center');
  // 褻瀆太高時變紅，並說明為什麼遠的房間選不到
  const free = canFastTravel(run);
  text(c, `褻瀆 ${desecration(run).toFixed(1)}／${FAST_TRAVEL_DES.toFixed(1)}　蠟燭 ${run.coffin}／${coffinMax()}`, W / 2, safeT + 30, 9, free ? '#cfc9ba' : '#ff8a7a', 'center');

  const top = safeT + 44;
  const ch = Math.min(22, Math.floor((H * 0.62 - top) / run.depth) + 0), cw = 30;
  const gh = Math.max(8, ch);
  const x0 = Math.round(W / 2 - (run.breadth * cw) / 2);
  // 越深的房間畫在越上面，和遊戲裡「往上走是深入」一致
  const cell = (r: { row: number; col: number }) => ({ x: x0 + r.col * cw + cw / 2, y: top + (run.depth - 1 - r.row) * gh + gh / 2 });
  const bw = cw - 10, bh = gh - 6;

  // 已知的門：兩端至少有一邊開啟過才畫
  for (const r of run.rooms) {
    for (const d of ['e', 'n'] as Dir4[]) {
      const id = r.doors[d];
      if (id === undefined) continue;
      const t = run.rooms[id];
      if (!r.opened && !t.opened) continue;
      const a = cell(r), b = cell(t);
      rect(c, Math.min(a.x, b.x) - 1, Math.min(a.y, b.y) - 1, Math.abs(a.x - b.x) + 2, Math.abs(a.y - b.y) + 2, '#6b6680');
    }
  }
  // 抬棺路線：從目前位置沿著經過的門畫到目的地
  if (pick) {
    let at = run.rooms[run.cur];
    for (const d of pick.path) {
      const nx = run.rooms[at.doors[d]!], a = cell(at), b = cell(nx);
      rect(c, Math.min(a.x, b.x) - 1.5, Math.min(a.y, b.y) - 1.5, Math.abs(a.x - b.x) + 3, Math.abs(a.y - b.y) + 3, '#ffcf5a');
      at = nx;
    }
  }
  const routes = pick && G.mapChoose ? carryRoutes(run) : null;
  for (const r of run.rooms) {
    const known = r.opened || Object.values(r.doors).some(id => run.rooms[id].opened);
    if (!known) continue;
    const p = cell(r);
    if (r.opened) {
      rect(c, p.x - bw / 2, p.y - bh / 2, bw, bh, r.lit ? '#c9a84a' : '#4a4658');
      const n = r.lamps.length; // 還沒點亮：一個蠟燭點一格，放了的是亮的
      if (!r.lit) for (let i = 0; i < n; i++) rect(c, p.x - (n * 4) / 2 + i * 4 + 1, p.y - 1, 2, 3, r.lampOn[i] ? '#ffb347' : '#a09a8a');
      if (r.font) rect(c, p.x + bw / 2 - 4, p.y - bh / 2 + 1, 3, 3, r.font === 1 ? '#5ec8f0' : '#2a2f36');
    } else {
      rect(c, p.x - bw / 2, p.y - bh / 2, bw, bh, '#1c1a24');
      text(c, '?', p.x, p.y, 8, '#6b6680', 'center');
      if (r.font) rect(c, p.x + bw / 2 - 4, p.y - bh / 2 + 1, 3, 3, '#5ec8f0'); // 隔著門看得到聖泉
    }
    if (r.id === run.cur) {
      c.strokeStyle = '#fff'; c.lineWidth = 1;
      c.strokeRect(Math.round(p.x - bw / 2) - 1.5, Math.round(p.y - bh / 2) - 1.5, bw + 3, bh + 3);
    }
    // 從聖棺選去向時，其他可以去的房間用暗金框標出來
    if (pick && r.id !== pick.to && routes?.has(r.id)) {
      c.strokeStyle = '#8a7434'; c.lineWidth = 1;
      c.strokeRect(Math.round(p.x - bw / 2) - 1.5, Math.round(p.y - bh / 2) - 1.5, bw + 3, bh + 3);
    }
    if (pick && r.id === pick.to && Math.floor(performance.now() / 250) % 2 === 0) {
      // 即將進入的房間：閃爍的金框
      c.strokeStyle = '#ffcf5a'; c.lineWidth = 2;
      c.strokeRect(Math.round(p.x - bw / 2) - 2, Math.round(p.y - bh / 2) - 2, bw + 4, bh + 4);
    }
  }
  const ly = top + run.depth * gh + 12;
  rect(c, W / 2 - 86, ly - 3, 8, 6, '#c9a84a'); text(c, '已點亮', W / 2 - 74, ly, 8, '#cfc9ba');
  rect(c, W / 2 - 30, ly - 3, 8, 6, '#4a4658'); text(c, '未點亮', W / 2 - 18, ly, 8, '#cfc9ba');
  text(c, '白框＝目前位置', W / 2 + 28, ly, 8, '#cfc9ba');
  rect(c, W / 2 - 86, ly + 9, 3, 3, '#5ec8f0'); text(c, '藍點＝聖泉（可洗滌聖物）', W / 2 - 74, ly + 11, 8, '#cfc9ba');
  if (pick) {
    const to = run.rooms[pick.to];
    const state = to.opened ? (to.lit ? '已點亮' : '打過、未點亮') : '還沒去過';
    text(c, `金框＝要去的房間：深度 ${to.row + 1}・${state}${pick.path.length > 1 ? `・穿過 ${pick.path.length - 1} 間` : ''}`, W / 2, ly + 26, 9, '#ffe9a8', 'center');
    if (!free && G.mapChoose) text(c, '褻瀆太重，不能穿過房間，只能到隔壁', W / 2, ly + 58, 9, '#ff8a7a', 'center');
    text(c, G.mapChoose ? '推方向改選　A：出發　B：取消' : 'A：確認出發　　B：取消', W / 2, ly + 42, 11, '#fff', 'center');
  } else {
    text(c, free ? '未點亮的房間會在每場戰鬥派出援軍' : '褻瀆太重：抬棺不能穿過已點亮的房間', W / 2, ly + 26, 8, free ? '#8f897a' : '#ff8a7a', 'center');
    text(c, '按任一鍵關閉', W / 2, ly + 40, 8, '#8f897a', 'center');
  }
}

// ───────────── 選角色／選棺材 ─────────────

function pickFrame(c: Ctx, step: string, title: string, name: string, sub: string, lines: string[], n: number) {
  const { W, H, safeT } = view;
  const y = Math.max(safeT + 20, Math.round(H * 0.1));
  text(c, step, W / 2, y, 9, '#8f897a', 'center');
  text(c, title, W / 2, y + 18, 16, '#ffe9a8', 'center');
  const cy = y + 44;
  rect(c, 20, cy, W - 40, 150, 'rgba(255,255,255,0.06)');
  c.strokeStyle = '#c9a84a'; c.lineWidth = 1; c.strokeRect(20.5, cy + 0.5, W - 41, 149);
  text(c, name, W / 2, cy + 78, 14, '#fff', 'center');
  text(c, sub, W / 2, cy + 94, 9, '#ffcf5a', 'center');
  lines.forEach((s, i) => text(c, s, W / 2, cy + 112 + i * 12, 9, '#cfc9ba', 'center'));
  if (n > 1) { text(c, '◀', 30, cy + 40, 12, '#fff', 'center'); text(c, '▶', W - 30, cy + 40, 12, '#fff', 'center'); }
  text(c, n > 1 ? '推左右，或點卡片兩側來切換' : '目前只有這一個可以選', W / 2, cy + 162, 8, '#8f897a', 'center');
  text(c, 'A：確定　　B：返回', W / 2, cy + 180, 11, '#fff', 'center');
  return cy;
}

/** 開場故事：一頁幾行字，慢慢浮現 */
function drawStory(c: Ctx) {
  const { W, H } = view;
  const page = STORY[Math.min(G.story, STORY.length - 1)], t = G.sceneT;
  const y0 = Math.round(H * 0.38) - page.length * 9;
  page.forEach((s, i) => {
    c.globalAlpha = clampN((t - i * 0.35) / 0.6, 0, 1);
    text(c, s, W / 2, y0 + i * 18, 11, '#e8dfc8', 'center');
  });
  c.globalAlpha = 1;
  text(c, `${G.story + 1} / ${STORY.length}`, W / 2, Math.round(H * 0.62), 8, '#6f6a5e', 'center');
  text(c, 'A：繼續　B：略過', W / 2, Math.round(H * 0.62) + 16, 10, '#fff', 'center');
}

function drawSaintPick(c: Ctx) {
  const d = SAINTS[G.pick.saint];
  const cy = pickFrame(c, '1 / 2', '選擇聖徒', d.name, d.type, d.lines, SAINTS.length);
  const x = view.W / 2, y = cy + 38, bob = Math.round(Math.sin(performance.now() / 300));
  rect(c, x - 9, y + 14, 18, 4, 'rgba(0,0,0,0.4)');
  rect(c, x - 8, y - 12 + bob, 16, 24, d.col);
  rect(c, x - 5, y - 20 + bob, 10, 9, '#f1d9b5');
  rect(c, x + 9, y - 6 + bob, 3, 16, '#e8e4d8');
}

function drawCoffinPick(c: Ctx) {
  const d = COFFINS[G.pick.coffin];
  const rk = RANK[d.rank];
  const sub = `${'★'.repeat(d.rank + 1)}${'☆'.repeat(RANK.length - 1 - d.rank)}　${rk.name}聖人，殘黨是${rk.foe}`;
  const cy = pickFrame(c, '2 / 2', '選擇要送回聖墓的聖人', d.name, sub, d.lines, COFFINS.length);
  const x = view.W / 2, y = cy + 36;
  c.globalAlpha = 0.14; disc(c, x, y, 30, d.col); c.globalAlpha = 1;
  rect(c, x - 9, y + 12, 18, 4, d.col);
  rect(c, x - 11, y - 18, 22, 36, '#8a6a3a');
  rect(c, x - 9, y - 16, 18, 32, '#c9a84a');
  rect(c, x - 1, y - 11, 2, 18, '#5a4320');
  rect(c, x - 5, y - 6, 10, 2, '#5a4320');
}

// ───────────── 聖人復活 ─────────────

function drawRevive(c: Ctx) {
  const { W, H } = view;
  const t = G.sceneT;
  const d = coffin();
  const x = W / 2, y = Math.round(H * 0.42);
  // 光柱從上方照下來
  const beam = Math.min(1, t / 1.2);
  c.globalAlpha = 0.10 + 0.14 * beam;
  rect(c, x - 30 * beam, 0, 60 * beam, y + 24, '#ffe9a8');
  c.globalAlpha = 0.18 * beam;
  rect(c, x - 14 * beam, 0, 28 * beam, y + 24, '#fff7d6');
  c.globalAlpha = 1;
  disc(c, x, y + 22, 34, 'rgba(255,220,140,0.10)');
  // 棺身
  rect(c, x - 13, y - 20, 26, 44, '#5a4320');
  rect(c, x - 11, y - 18, 22, 40, '#1d1710');
  // 聖人從棺中升起
  const rise = clampN((t - 2.2) / 1.2, 0, 1);
  if (rise > 0) {
    const ry = y + 6 - rise * 34;
    c.globalAlpha = rise;
    rect(c, x - 8, ry - 12, 16, 24, '#f1ead8');
    rect(c, x - 5, ry - 20, 10, 9, '#f1d9b5');
    rect(c, x - 9, ry - 24, 18, 2, '#ffd76a'); // 光環
    c.globalAlpha = 1;
  }
  // 棺蓋往旁邊滑開
  const open = clampN((t - 1.2) / 1.0, 0, 1);
  const lx = x - 11 + open * 30;
  rect(c, lx, y - 18, 22, 40, '#c9a84a');
  rect(c, lx + 10, y - 13, 2, 18, '#5a4320');
  rect(c, lx + 6, y - 8, 10, 2, '#5a4320');
  if (t > 2.2 && t < 2.5) { c.globalAlpha = (2.5 - t) / 0.3 * 0.7; rect(c, 0, 0, W, H, '#fff'); c.globalAlpha = 1; }

  if (t > 3.4) {
    c.globalAlpha = Math.min(1, (t - 3.4) / 0.6);
    text(c, `${d.saint}　復活了`, x, y + 60, 15, '#ffe9a8', 'center');
    ENDING.forEach((s, i) => text(c, s, x, y + 80 + i * 13, 9, '#cfc9ba', 'center'));
    c.globalAlpha = 1;
  }
  if (t > 4.2 && Math.floor(performance.now() / 500) % 2 === 0) text(c, 'A：回到標題', x, y + 120, 11, '#fff', 'center');
}

// ───────────── 聖物畫面 ─────────────

function drawRelics(c: Ctx) {
  const run = G.run!, m = G.menu;
  const { W, H, safeT } = view;
  rect(c, 0, 0, W, H, 'rgba(0,0,0,0.9)');
  const title = m.mode === 'pick' ? '發現聖物' : m.mode === 'wash' ? '聖泉：選一件洗滌' : '整理聖物';
  text(c, title, W / 2, safeT + 14, 13, '#ffe9a8', 'center');
  const full = run.relics.length >= MAX_RELICS;

  if (m.mode === 'pick' && m.item) {
    const d = relicDef(m.item.id!), w = !!m.item.washed;
    const y = safeT + 30;
    rect(c, 10, y, W - 20, 62, 'rgba(155,89,208,0.14)');
    drawRelicIcon(c, 24, y + 14, w);
    text(c, d.name, 36, y + 14, 12, '#fff');
    text(c, `「${d.verse}」`, 14, y + 32, 10, '#ffe9a8');
    text(c, w ? d.blessText : `詛咒：${d.curseText}`, 14, y + 48, 10, w ? '#ffd76a' : '#c79bf0');
    text(c, full ? '身上已經滿了，選一件交換' : `身上 ${run.relics.length} / ${MAX_RELICS}`, W / 2, y + 76, 9, '#cfc9ba', 'center');
  } else {
    text(c, m.mode === 'wash' ? '洗滌後詛咒會變成祝福。這口聖泉只能用一次' : '未洗滌的聖物帶著詛咒，洗滌後變成祝福',
      W / 2, safeT + 34, 8, '#cfc9ba', 'center');
  }

  const rows = relicRows();
  const selectable = m.mode !== 'pick' || full;
  relicList(c, selectable);

  const fy = rows.y0 + MAX_RELICS * rows.h + 10;
  const cur = run.relics[m.sel];
  let hint = 'B：返回';
  if (m.mode === 'pick') hint = full ? 'A：和選到的交換　　B：不拿' : 'A：帶走　　B：不拿';
  else if (m.mode === 'wash') hint = cur && !cur.washed ? 'A：洗滌這一件　　B：返回' : '這一件已經洗滌過了　　B：返回';
  else if (cur) hint = m.confirm ? '再按一次 A：丟在這個房間' : 'A：丟棄　　B：返回';
  else hint = '還沒有聖物　　B：返回';
  text(c, hint, W / 2, fy, 10, m.confirm ? '#ff9b8a' : '#fff', 'center');
  if (selectable && run.relics.length > 1) text(c, '推上下或直接點選', W / 2, fy + 14, 8, '#8f897a', 'center');
}

/** 身上聖物的清單（聖物畫面和暫停選單共用） */
function relicList(c: Ctx, selectable: boolean) {
  const run = G.run!, m = G.menu, { W } = view;
  const rows = relicRows();
  for (let i = 0; i < MAX_RELICS; i++) {
    const y = rows.y0 + i * rows.h, h = run.relics[i];
    const on = selectable && i === m.sel && !!h;
    rect(c, 10, y, W - 20, rows.h - 3, on ? 'rgba(255,233,168,0.20)' : 'rgba(255,255,255,0.05)');
    if (on) { c.strokeStyle = '#ffe9a8'; c.lineWidth = 1; c.strokeRect(10.5, y + 0.5, W - 21, rows.h - 4); }
    if (!h) { text(c, '（空）', 24, y + 13, 9, '#5e5a52'); continue; }
    const d = relicDef(h.id);
    drawRelicIcon(c, 20, y + 13, h.washed);
    text(c, d.name, 30, y + 8, 10, '#fff');
    if (!h.washed) text(c, `「${d.verse}」`, W - 14, y + 8, 8, '#a89f8a', 'right');
    text(c, relicText(h), 30, y + 20, 9, h.washed ? '#ffd76a' : '#c79bf0');
  }
}

// ───────────── 暫停選單 ─────────────

function drawMenu(c: Ctx) {
  const run = G.run!, pm = G.pm, g = menuGeom();
  const { W, H, safeT } = view;
  rect(c, 0, 0, W, H, 'rgba(0,0,0,0.9)');
  MENU_TABS.forEach((name, i) => {
    const on = i === pm.tab, x = i * g.tabW;
    rect(c, x + 2, g.tabY, g.tabW - 4, g.tabH, on ? 'rgba(255,233,168,0.22)' : 'rgba(255,255,255,0.06)');
    if (on) rect(c, x + 2, g.tabY + g.tabH - 2, g.tabW - 4, 2, '#ffe9a8');
    text(c, name, x + g.tabW / 2, g.tabY + g.tabH / 2, 11, on ? '#ffe9a8' : '#a09a8a', 'center');
  });
  // 頁尾說明跟在內容下方；螢幕夠高時才貼在中線上方。end = 這一頁內容畫到哪裡
  let end = 0;

  if (pm.tab === 0) {
    const sd = saint(), cd = coffin();
    const room = cur(), mo = G.mods;
    let y = safeT + 40;
    const line = (k: string, v: string, col = '#fff') => { text(c, k, 12, y, 9, '#a09a8a'); text(c, v, 58, y, 9, col); y += 12; };
    line('聖人', `${sd.name}（${sd.type}）`);
    line('聖棺', `${cd.name}・棺中：${cd.saint}`);
    line('生命', `愛心 ${run.hp / 2} / ${PLAYER_HP / 2}　蠟燭 ${run.coffin} / ${coffinMax()}`);
    line('進度', `深度 ${room.row + 1} / ${run.depth}　殘段 ${run.shards ?? 0}/3`);
    const opened = run.rooms.filter(r => r.opened).length, lit = run.rooms.filter(r => r.lit).length;
    line('聖墓', `已開啟 ${opened} 間　點亮 ${lit} 間　褻瀆 ${desecration(run).toFixed(1)}`);
    y += 3;
    rect(c, 10, y - 6, W - 20, 1, 'rgba(255,255,255,0.15)');
    y += 4;
    // 數值：聖物帶來的加成是綠色，懲罰是紅色。good = 數字變大是好事還是壞事
    const f1 = (v: number) => (Math.round(v * 100) / 100).toString();
    const stat = (k: string, base: number, now: number, unit: string, good: 1 | -1, x: number) => {
      const diff = Math.abs(now - base) > 1e-6;
      const col = !diff ? '#e8e4d8' : (now - base) * good > 0 ? '#7be08a' : '#ff8a80';
      text(c, k, x, y, 8, '#a09a8a');
      text(c, `${f1(now)}${unit}${diff ? (now > base ? ' ▲' : ' ▼') : ''}`, x + 100, y, 8, col, 'right');
    };
    const sw = sd.swings[1], hv = sd.swings[4];
    const rowsL: [string, number, number, string, 1 | -1][] = [
      ['移動速度', PLAYER.speed * sd.speed, PLAYER.speed * sd.speed * mo.move, '', 1],
      ['揮擊距離', sw.reach, sw.reach * mo.reach, '', 1],
      ['攻擊速度', 100, 100 * mo.atkSpd, '%', 1],
      ['重擊傷害', hv.dmg, Math.max(1, hv.dmg + mo.heavy), '', 1],
      sd.b === 'guard' ? ['一閃傷害', BCFG.guard.counterDmg, BCFG.guard.counterDmg, '', 1]
        : sd.b === 'ghost' ? ['無敵冷卻', BCFG.ghost.cd, BCFG.ghost.cd * mo.dashCd, '秒', -1]
        : ['衝刺冷卻', PLAYER.dashCd, PLAYER.dashCd * mo.dashCd, '秒', -1],
      ['受傷無敵', PLAYER.hurtInv, PLAYER.hurtInv * mo.inv, '秒', 1],
    ];
    const rowsR: [string, number, number, string, 1 | -1][] = [
      ['子彈時間', PLAYER.bulletTime, Math.max(0.6, PLAYER.bulletTime + mo.bullet), '秒', 1],
      ['神蹟需求', MIRACLE_NEED, miracleNeed(), '次', -1],
      ['光環範圍', AURA_R, auraR(), '', 1],
      ['光環內敵速', (cd.aura === 'slow' ? AURA.slow : 1) * 100, auraSlow() * 100, '%', -1],
      ['道具回復', HEAL / 2, Math.max(1, HEAL + mo.heal) / 2, '格', 1],
    ];
    const y0 = y;
    for (const r of rowsL) { stat(r[0], r[1], r[2], r[3], r[4], 12); y += 11; }
    y = y0;
    for (const r of rowsR) { stat(r[0], r[1], r[2], r[3], r[4], W / 2 + 4); y += 11; }
    y = y0 + 6 * 11 + 6;
    const good = run.relics.filter(h => h.washed).length, bad = run.relics.length - good;
    text(c, run.relics.length ? `聖物 ${run.relics.length} / ${MAX_RELICS}：祝福 ${good}、詛咒 ${bad}（綠＝加成　紅＝懲罰）` : '還沒有聖物，數值都是基本值',
      W / 2, y, 8, '#cfc9ba', 'center');
    end = y + 6;
    if (beat.on) { drawCharts(c, 22, y + 14, 14, false); end = y + 48; }
  } else if (pm.tab === 1) {
    text(c, '未洗滌的聖物帶著詛咒，在聖泉洗滌後變成祝福', W / 2, safeT + 40, 8, '#cfc9ba', 'center');
    relicList(c, true);
    const h = run.relics[G.menu.sel];
    const hint = !h ? '還沒有聖物' : G.phase !== 'prep' ? '戰鬥中只能檢視' : G.menu.confirm ? '再按一次 A：丟在這個房間' : 'A：丟棄選到的聖物';
    const rows = relicRows();
    end = rows.y0 + MAX_RELICS * rows.h + 8;
    text(c, hint, W / 2, end, 9, G.menu.confirm ? '#ff9b8a' : '#cfc9ba', 'center');
    end += 8;
  } else {
    const labels = ['音量', '按鈕大小', '按鈕位置', '按鈕位置', '戰鬥統計', '戰鬥統計', ...(beat.on ? ['離開'] : [])];
    for (let i = 0; i < labels.length; i++) {
      const y = g.rowY + i * g.rowH, on = i === pm.sel, my = y + (g.rowH - 3) / 2;
      rect(c, 10, y, W - 20, g.rowH - 3, on ? 'rgba(255,233,168,0.20)' : 'rgba(255,255,255,0.05)');
      if (on) { c.strokeStyle = '#ffe9a8'; c.lineWidth = 1; c.strokeRect(10.5, y + 0.5, W - 21, g.rowH - 4); }
      text(c, labels[i], 18, my, 10, '#fff');
      if (i < 2) {
        for (const [x, sgn] of [[g.minusX, '－'], [g.plusX, '＋']] as const) {
          rect(c, x - 13, my - 10, 26, 20, 'rgba(255,255,255,0.16)');
          text(c, sgn, x, my, 12, '#fff', 'center');
        }
        const v = i === 0 ? (settings.vol <= 0 ? '靜音' : `${Math.round(settings.vol * 100)}%`) : `${Math.round(settings.btn * 100)}%`;
        text(c, v, (g.minusX + g.plusX) / 2, my, 11, '#ffe9a8', 'center');
      } else {
        rect(c, W - 100, my - 10, 86, 20, 'rgba(255,255,255,0.16)');
        text(c, i === 2 ? '拖曳編輯' : i === 3 ? '恢復預設' : i === 4 ? (settings.stats ? '記錄中' : '關閉') : i === 5 ? '查看' : '回到標題', W - 57, my, 10, i === 4 && !settings.stats ? '#8f897a' : '#ffe9a8', 'center');
      }
    }
    end = g.rowY + labels.length * g.rowH + 8;
    text(c, '推上下選擇，A 或直接點選來調整', W / 2, end, 8, '#8f897a', 'center');
    end += 8;
  }
  text(c, '◀ ▶ 換分頁　　B 或選單鍵：回到遊戲', W / 2, Math.max(Math.round(H * 0.5) - 10, end + 8), 8, '#8f897a', 'center');
}

function drawLayoutEdit(c: Ctx) {
  const { W, H } = view;
  rect(c, 0, 0, W, H, 'rgba(0,0,0,0.82)');
  const y = viewport().y + 30;
  text(c, '編輯按鈕位置', W / 2, y, 14, '#ffe9a8', 'center');
  text(c, '直接拖曳搖桿、A、B 到順手的位置', W / 2, y + 22, 9, '#cfc9ba', 'center');
  text(c, '搖桿放在哪一邊，那半邊就是搖桿區', W / 2, y + 36, 9, '#cfc9ba', 'center');
  text(c, '按下方的選單鍵完成', W / 2, y + 56, 10, '#fff', 'center');
  // 可以放的範圍
  c.strokeStyle = 'rgba(255,233,168,0.35)'; c.lineWidth = 1;
  c.strokeRect(0.5, Math.round(H * 0.5) + 0.5, W - 1, Math.round(H * 0.5 - view.safeB - 22));
  // 用手把時觸控按鈕淡掉，不擋畫面（碰一下螢幕就恢復）
  c.globalAlpha = padActive() ? 0.3 : 1; drawControls(c); c.globalAlpha = 1;
  if (G.drag) {
    const b = layout()[G.drag];
    c.strokeStyle = '#ffe9a8'; c.lineWidth = 2;
    c.beginPath(); c.arc(b.x, b.y, b.r + 4, 0, Math.PI * 2); c.stroke();
  }
}

const DX8 = [1, 1, 0, -1, -1, -1, 0, 1], DY8 = [0, 1, 1, 1, 0, -1, -1, -1];
