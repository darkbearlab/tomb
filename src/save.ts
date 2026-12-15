import { placeFixtures } from './layout';
import { tagRoom, newStat, type Run } from './map';

// 地圖方向改過（往上是深入），舊存檔不相容，所以換新的 key
const KEY = 'tomb.save.v7';

// 試玩模式（從編輯器開的）不讀也不寫存檔，免得蓋掉正式的進度
let off = false;
export const setSaveDisabled = (v: boolean) => { off = v; };

export function saveRun(run: Run) {
  if (off) return;
  try { localStorage.setItem(KEY, JSON.stringify(run)); } catch { /* 無痕模式等情況下存不了，略過 */ }
}

export function loadRun(): Run | null {
  if (off) return null;
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return null;
    const r = JSON.parse(s) as Run;
    if (r && typeof r.tokens !== 'number') r.tokens = 0; // 舊存檔沒有這一欄
    if (r && !r.stats) r.stats = newStat();
    if (r && Array.isArray(r.rooms)) for (const x of r.rooms) if (Array.isArray(x.grid) && (!Array.isArray(x.tags) || typeof x.budget !== 'number')) tagRoom(x); // 舊存檔沒有標籤和預算
    if (r && Array.isArray(r.rooms)) for (const x of r.rooms) if (Array.isArray(x.grid) && x.grid.length) { const old = (x as { lamp?: [number, number] }).lamp; if (Array.isArray(old) && !x.lamps) x.lamps = [old]; placeFixtures(x); } // 舊存檔只有一個燈台，或沒有位置
    return r && r.v === 2 && Array.isArray(r.rooms) && Array.isArray(r.relics) && r.rooms.every(x => Array.isArray(x.grid) && x.grid.length > 0) ? r : null;
  } catch { return null; }
}

export function clearRun() {
  if (off) return;
  try { localStorage.removeItem(KEY); } catch { /* 同上 */ }
}
