import { tagRoom, newStat, type Run } from './map';

// 地圖方向改過（往上是深入），舊存檔不相容，所以換新的 key
const KEY = 'tomb.save.v7';

export function saveRun(run: Run) {
  try { localStorage.setItem(KEY, JSON.stringify(run)); } catch { /* 無痕模式等情況下存不了，略過 */ }
}

export function loadRun(): Run | null {
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return null;
    const r = JSON.parse(s) as Run;
    if (r && typeof r.tokens !== 'number') r.tokens = 0; // 舊存檔沒有這一欄
    if (r && !r.stats) r.stats = newStat();
    if (r && Array.isArray(r.rooms)) for (const x of r.rooms) if (Array.isArray(x.grid) && (!Array.isArray(x.tags) || typeof x.budget !== 'number')) tagRoom(x); // 舊存檔沒有標籤和預算
    return r && r.v === 2 && Array.isArray(r.rooms) && Array.isArray(r.relics) && r.rooms.every(x => Array.isArray(x.grid) && x.grid.length > 0) ? r : null;
  } catch { return null; }
}

export function clearRun() {
  try { localStorage.removeItem(KEY); } catch { /* 同上 */ }
}
