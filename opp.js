// 對手逐打席。把一場比賽「鏡像」過來：對手當成打擊的一方，就能用同一套球場、規則和引擎。
// 只多存兩個欄位：oppLineup（[{ id, num, sub? }]，背號可以留空；sub＝後來才上場的人）、oppEvents（寫法同 events）。
// 每局總分 opp 照樣存，由逐打席算出來，所以舊版 App 和網站看到的比分一樣。沒逐打席記的局，照舊只有總分。
import { replay as core } from './core/engine.js';
import * as H from './halves.js';

const PLAY = new Set(['PA', 'RUN']);
const flip = (side) => (side === 'us' ? 'them' : 'us');
/** 對手逐打席記過哪幾局 */
export const oppInns = (g) => new Set((g.oppEvents || []).filter((e) => PLAY.has(e.t)).map((e) => e.inn));

export const mirror = (g) => ({
  them: true, real: g, id: g.id, date: g.date, innings: g.innings, endedAt: g.endedAt, first: flip(g.first),
  lineup: (g.oppLineup || []).filter((p) => !p.sub).map((p) => p.id), events: g.oppEvents || [], opp: [],
});

/** 跟 halves.js 的 replay 一樣；拿到鏡像就算對手的 */
export function replay(g) {
  if (!g.them) return H.replay(g);
  const r = H.replay(g.real), inn = r.inn, ours = Array.from(r.line.us, (n) => n || 0).slice(0, g.first === 'us' ? inn - 1 : inn);
  const m = { ...g, opp: ours }, full = core(m), done = oppInns(g.real);
  let s = full;
  if (s.side !== 'us' || s.inn !== inn) {                  // 這半局還沒有紀錄，先走到這個半局
    const prev = g.first === 'us' ? inn - 1 : inn;
    if (prev > 0) s = core({ ...m, events: [...g.events, { id: '', t: 'END', at: 0, inn: prev, side: 'them' }] });
  }
  return { ...s, inn, side: r.side === 'them' ? 'us' : 'them', at: g.events.length, now: full.log.at(-1) ?? null, log: full.log, stats: full.stats, line: full.line,
    warns: full.warns.filter((w) => w.id || (done.has(w.inn) && w.inn < inn)), suggestEnd: r.suggestEnd };
}
export function insert(g, ev, s) { if (g.them) g.events.push(ev); else H.insert(g, ev, s); }
export function closeAtCap(g, uid) { if (!g.them) H.closeAtCap(g, uid); }   // 對手的上限在 sync 一起處理

/** 對手的紀錄改過以後：重算那幾局的總分；三出局或到得分上限就換我們打。before＝改之前有逐打席的局 */
export function sync(g, uid, before = new Set()) {
  const s = core({ ...mirror(g), opp: [] }), now = oppInns(g);
  for (const inn of new Set([...before, ...now])) {
    while (g.opp.length < inn) g.opp.push(0);
    g.opp[inn - 1] = now.has(inn) ? s.line.us[inn - 1] || 0 : 0;
  }
  const r = H.replay(g), last = s.log.filter((e) => PLAY.has(e.ev.t) && e.ev.inn === r.inn).at(-1), { cap } = H.ruleOf(g);
  if (r.side === 'them' && last && (last.outsAfter >= 3 || (cap && g.opp[r.inn - 1] >= cap))) H.insert(g, { id: uid(), t: 'END', at: Date.now(), inn: r.inn, side: 'them' }, r);
}

/** 這個半局要不要逐打席：這局已經有就是；使用者剛選過聽他的；不然跟上一個對手半局一樣 */
export function byPA(g, choice) {
  if (!g.oppLineup?.length || g.endedAt) return false;
  const s = H.replay(g); if (s.side !== 'them') return false;
  const inns = oppInns(g); if (inns.has(s.inn)) return true;
  if (choice && choice.id === g.id && choice.inn === s.inn) return choice.on;
  const last = g.events.filter((e) => e.t === 'END' && e.side === 'them').sort((a, b) => a.at - b.at).at(-1);
  return !last || inns.has(last.inn);
}

/** 對手第幾棒。後來才上場的回 0 */
export const slotOf = (g, id) => (g.oppLineup || []).filter((p) => !p.sub).findIndex((p) => p.id === id) + 1;
/** 多一個對手球員，回傳 id */
export function newMan(g, num = '', sub = true) {
  g.oppLineup ??= []; g.oppEvents ??= [];
  const id = 'o' + (Math.max(0, ...g.oppLineup.map((p) => +p.id.slice(1))) + 1);
  g.oppLineup.push({ id, num, ...(sub ? { sub: true } : {}) }); return id;
}
