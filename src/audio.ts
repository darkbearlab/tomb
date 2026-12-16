// 佔位音效：用 WebAudio 合成的短嗶聲，之後換成正式素材。

import { settings } from './settings';

let ac: AudioContext | null = null;

/** 手機瀏覽器要在使用者第一次觸碰後才能出聲 */
export function unlockAudio() {
  try {
    if (!ac) ac = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ac.state === 'suspended') void ac.resume();
  } catch { /* 沒有音效也能玩 */ }
}

function beep(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.05, slide = 0, delay = 0) {
  if (!ac || ac.state !== 'running' || settings.vol <= 0) return;
  vol *= settings.vol;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** iPhone 的瀏覽器沒有震動 API，包成 App 後才會有 */
export function buzz(ms: number) {
  try { (navigator as any).vibrate?.(ms); } catch { /* 略過 */ }
}

export const sfx = {
  swing: () => beep(520, 0.05, 'square', 0.03, -200),
  step: () => beep(95, 0.06, 'square', 0.035, -30), // 抬棺的腳步
  heavy: () => beep(300, 0.12, 'sawtooth', 0.05, -180),
  hit: () => { beep(190, 0.07, 'square', 0.06, -60); buzz(10); },
  kill: () => beep(140, 0.14, 'square', 0.06, -90),
  dash: () => beep(700, 0.06, 'triangle', 0.05, 300),
  precise: () => { beep(1320, 0.09, 'square', 0.06); beep(1760, 0.16, 'square', 0.06, 0, 0.08); buzz(30); },
  cue: () => beep(980, 0.04, 'triangle', 0.05),
  charged: () => beep(880, 0.08, 'triangle', 0.05, 400),
  hurt: () => { beep(110, 0.2, 'sawtooth', 0.08, -50); buzz(60); },
  coffin: () => { beep(90, 0.18, 'square', 0.07, -30); buzz(40); },
  warn: () => beep(240, 0.18, 'square', 0.04, 60),
  pickup: () => beep(1040, 0.06, 'square', 0.04, 300),
  light: () => { beep(520, 0.1, 'triangle', 0.06); beep(780, 0.1, 'triangle', 0.06, 0, 0.1); beep(1040, 0.2, 'triangle', 0.06, 0, 0.2); },
  clear: () => { beep(660, 0.1, 'square', 0.05); beep(880, 0.2, 'square', 0.05, 0, 0.1); },
  deny: () => beep(150, 0.1, 'square', 0.05),
  door: () => beep(200, 0.2, 'triangle', 0.06, -80),
  miracle: () => { beep(440, 0.4, 'sawtooth', 0.06, 880); beep(880, 0.5, 'triangle', 0.06, 440, 0.1); buzz(80); },
  // 節拍試作的心跳：整拍「咚」、半拍輕一點的「嗒」。手機喇叭放不出很低的音，所以從中音滑下去
  // power 0～1：聖棺的燭火剩越少越悶越小聲；deep 0～1：褻瀆越高越低沉
  heart: (lub: boolean, power: number, deep: number) => {
    const f = (lub ? 175 : 140) - 35 * deep;
    beep(f, lub ? 0.13 : 0.08, 'triangle', (lub ? 0.2 : 0.07) * (0.5 + 0.5 * power), -f * 0.65);
  },
  // 每四拍一聲遠遠的喪鐘
  toll: () => { beep(311, 1.3, 'sine', 0.016); beep(742, 0.7, 'sine', 0.006); },
  onBeat: () => beep(620, 0.06, 'triangle', 0.05, 60),
  // 最後一擊：一聲被拉長的低鳴
  finish: (win: boolean) => { beep(win ? 330 : 200, 1.0, 'triangle', 0.09, win ? -190 : -140); beep(win ? 120 : 90, 0.5, 'square', 0.05, -50); buzz(50); },
  over: () => { beep(220, 0.3, 'sawtooth', 0.07, -120); beep(110, 0.6, 'sawtooth', 0.07, -60, 0.3); },
};
