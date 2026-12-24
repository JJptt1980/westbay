// 賽制：兩局連打、一局得分上限。只決定「現在輪到哪個半局、新的一筆要放在哪裡」，不改引擎和資料格式：
// 事件永遠照正常棒球的局序存（1 上、1 下、2 上…），所以比完的紀錄用原本的引擎、網站、舊版 App 打開都一樣。
// 賽制本身是這支手機的設定（team-stats.rule），不在比賽資料裡。
import { replay as core } from './core/engine.js';

const KEY = 'team-stats.rule', NONE = { double: false, cap: 0 };
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const lastRule = () => ({ ...NONE, ...read().last });
export const ruleOf = (g) => ({ ...NONE, ...read().games?.[g.id] });
/** 這場用什麼賽制；下次開新比賽就先帶這個 */
export function setRule(id, rule) { const r = read(); try { localStorage.setItem(KEY, JSON.stringify({ last: rule, games: { ...r.games, [id]: rule } })); } catch { /* 存不了就照一般賽制 */ } }

/** 連打到第幾局：7 局制是前 6 局 */
export const doubled = (R) => Math.min(6, R - (R % 2));
const sum = (a) => (a || []).reduce((x, y) => x + (y || 0), 0);
const IN_HALF = new Set(['PA', 'RUN', 'PR', 'END']);
const sideOf = (ev) => (ev.t === 'END' ? ev.side : 'us');

/** 跟引擎的 replay 一樣，另外多給：at＝新的一筆要插在哪裡、now＝剛剛記的那一筆 */
export function replay(g, rule = ruleOf(g)) {
  const full = core(g);
  if (!rule.double || g.endedAt) return Object.assign(full, { at: g.events.length, now: full.log.at(-1) ?? null });
  const R = g.innings || 7, D = doubled(R), order = g.first === 'them' ? ['them', 'us'] : ['us', 'them'];
  const canon = (inn, side) => inn * 2 + order.indexOf(side);                                    // 存檔的順序
  const seq = (inn, side) => (inn <= D ? ((inn - 1) >> 1) * 4 + order.indexOf(side) * 2 + ((inn - 1) % 2) : (inn - 1) * 2 + order.indexOf(side)); // 現場的順序
  const half = (p) => (p < D * 2 ? [(p >> 2) * 2 + 1 + (p % 2), order[(p % 4) >> 1]] : [(p >> 1) + 1, order[p % 2]]);

  let p = -1; for (const ev of g.events) if (IN_HALF.has(ev.t)) p = Math.max(p, seq(ev.inn, sideOf(ev)));
  if (p < 0) p = 0;
  else {
    const [i, sd] = half(p), mine = full.log.filter((e) => IN_HALF.has(e.ev.t) && e.ev.inn === i && sideOf(e.ev) === sd);
    if (mine.some((e) => e.ev.t === 'END') || mine.at(-1).outsAfter >= 3) p++;
  }
  const [inn, side] = half(p), next = g.events.findIndex((ev) => IN_HALF.has(ev.t) && canon(ev.inn, sideOf(ev)) > canon(inn, side));
  const at = next < 0 ? g.events.length : next;
  let s;
  if (side === 'us') {
    const events = g.events.slice(0, at); s = core({ ...g, events });
    if (s.side !== 'us' || s.inn !== inn) s = core({ ...g, events: [...events, { id: '', t: 'END', at: 0, inn: inn - 1, side: 'them' }] });   // 對手那局還沒打，先跳過
  } else s = { ...full, outs: 0, bases: [null, null, null], done: false };
  const ev = side === 'us' ? g.events[at - 1] : g.events.reduce((a, b) => (!a || b.at >= a.at ? b : a), null);
  const score = { us: full.score.us, them: sum(g.opp) }, lead = score.us - score.them, second = side === order[1], ahead = order[1] === 'us' ? lead : -lead;
  return {
    ...s, inn, side, at, score, line: full.line, log: full.log, stats: full.stats, now: full.log.find((e) => e.ev === ev) ?? null,
    warns: full.warns.filter((w) => w.id || seq(w.inn, 'us') < p),
    toWin: order[1] === 'us' && side === 'us' && inn >= R ? 1 - lead : 0,
    suggestEnd: (inn > R && !second && lead !== 0) || (inn >= R && second && ahead > 0) ? 'done' : inn > R && !second && !s.outs && lead === 0 ? 'tie' : null,
  };
}

/** 加一筆。換人、跳棒這類在對手半局按的，放最後面 */
export function insert(g, ev, s = replay(g)) { g.events.splice(IN_HALF.has(ev.t) || s.side === 'us' ? s.at : g.events.length, 0, ev); }
/** 這一局得分到上限：記一筆「手動換局」，跟自己按提早換局一樣 */
export function closeAtCap(g, uid) {
  const { cap } = ruleOf(g); if (!cap) return;
  const s = replay(g); if (s.side === 'us' && (s.line.us[s.inn - 1] || 0) >= cap) insert(g, { id: uid(), t: 'END', at: Date.now(), inn: s.inn, side: 'us' }, s);
}
