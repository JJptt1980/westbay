// 影片對時間：用影片開始拍的時間，算出每個打席在影片的第幾秒。
import { RESULTS, replay } from './engine.js';

/** 從檔名讀開始拍的時間，例如 video_20250720_143407.mp4、VID20250720143407.mp4 */
export function timeFromName(name) {
  const m = name.match(/(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})[-_. T]?(\d{2})[-_.:]?(\d{2})[-_.:]?(\d{2})/);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  return new Date(y, mo - 1, d, h, mi, s).getTime();
}

/** 打席在影片的第幾秒。offsetSec＝拍攝手機的時鐘比記分手機「快」幾秒 */
export const secondIn = (clip, at) => (at - clip.startAt) / 1000 + (clip.offsetSec || 0);

/** 在影片裡看到某個打席出現在第 sec 秒，反推兩支手機差幾秒 */
export const offsetFrom = (clip, at, sec) => Math.round((sec - (at - clip.startAt) / 1000) * 10) / 10;

/** 剪輯清單。按下結果的時間通常比揮棒晚幾秒，所以前面多留一點 */
export function cutList(game, players, { pre = 15, post = 5 } = {}) {
  const num = Object.fromEntries(players.map((p) => [p.id, p.num]));
  const rows = [], missing = [];
  let prev = null;
  for (const e of replay(game).log) {
    if (e.ev.t !== 'PA') continue;
    const at = e.ev.at;
    const base = {
      num: num[e.ev.batter] ?? '?', inn: e.inn, res: RESULTS[e.res].label, rbi: e.rbi,
      scored: e.scorers.map((p) => num[p] ?? '?'), at,
      note: prev !== null && at - prev < 20000 ? '跟上一棒隔不到 20 秒，可能是補記，時間要核對' : '',
    };
    prev = at;
    const hits = (game.clips || []).filter((c) => { const t = secondIn(c, at); return t >= 0 && (!c.durSec || t <= c.durSec); });
    if (!hits.length) missing.push(base);
    for (const c of hits) {
      const t = secondIn(c, at);
      rows.push({ file: c.name, start: round(Math.max(0, t - pre)), end: round(c.durSec ? Math.min(c.durSec, t + post) : t + post), sec: round(t), ...base });
    }
  }
  return { rows, missing };
}
const round = (n) => Math.round(n * 10) / 10;

export const mmss = (sec) => {
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600);
  const p = (n) => String(n).padStart(2, '0');
  return `${h ? h + ':' : ''}${h ? p(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${p(s % 60)}`;
};

export function toCSV({ rows, missing }) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const out = [['影片檔名', '開始秒', '結束秒', '打席秒', '背號', '局', '結果', '打點', '回來得分', '備註']];
  rows.forEach((r) => out.push([r.file, r.start, r.end, r.sec, r.num, r.inn, r.res, r.rbi, r.scored.join(' '), r.note]));
  missing.forEach((r) => out.push(['', '', '', '', r.num, r.inn, r.res, r.rbi, r.scored.join(' '), '沒有對到影片']));
  return '\ufeff' + out.map((r) => r.map(q).join(',')).join('\r\n');
}
