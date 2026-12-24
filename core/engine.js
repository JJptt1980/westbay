// 記分規則：只存「發生了什麼事」，比分、局數、成績都由事件從頭重播算出來。
// 每筆事件都記下是第幾局，所以改前面的紀錄不會讓後面的局數全部跑掉。

/** 結果代碼。ab＝算打數、hit＝幾壘安打、out＝打者出局 */
export const RESULTS = {
  '1B': { label: '一壘安打', short: '一安', group: 'hit', ab: 1, hit: 1 },
  '2B': { label: '二壘安打', short: '二安', group: 'hit', ab: 1, hit: 2 },
  '3B': { label: '三壘安打', short: '三安', group: 'hit', ab: 1, hit: 3 },
  HR: { label: '全壘打', short: '全壘打', group: 'hit', ab: 1, hit: 4 },
  BB: { label: '保送', short: '保送', group: 'reach', ab: 0, hit: 0 },
  CI: { label: '妨礙打擊上壘', short: '妨礙打擊', group: 'reach', ab: 0, hit: 0 },   // 不算打數，也不進上壘率
  E: { label: '失誤上壘', short: '失誤上壘', group: 'reach', ab: 1, hit: 0 },
  FC: { label: '野手選擇', short: '野手選擇', group: 'special', ab: 1, hit: 0 },
  SF: { label: '高飛犧牲打', short: '高飛犧牲', group: 'special', ab: 0, hit: 0, out: 1 },
  GO: { label: '滾地出局', short: '滾地出局', group: 'out', ab: 1, hit: 0, out: 1 },
  FO: { label: '飛球出局', short: '飛球出局', group: 'out', ab: 1, hit: 0, out: 1 },
  K: { label: '三振', short: '三振', group: 'out', ab: 1, hit: 0, out: 1 },
};
export const OUT = 0, HOME = 4;

export const emptyLine = () => ({ g: 0, pa: 0, ab: 0, h: 0, b2: 0, b3: 0, hr: 0, tb: 0, bb: 0, k: 0, e: 0, fc: 0, sf: 0, r: 0, rbi: 0 });

/** 從一壘到第 n 壘都有人，第 n 壘的跑者才是被迫進壘 */
const forced = (bases, n) => bases.slice(0, n).every(Boolean);

/** 這個結果現在能不能選 */
export function canUse(res, bases, outs) {
  if (res === 'SF') return outs < 2 && !!bases[2];
  if (res === 'FC') return bases.some(Boolean);
  return true;
}

/** 按下結果後的預設跑壘。回傳 { B:打者去哪, 球員id:去哪 }，0＝出局、4＝回本壘 */
export function defaultMoves(res, bases, outs) {
  const m = {};
  const to = [1, 2, 3]; // 預設留在原壘
  const push = () => { for (let i = 0; i < 3; i++) if (forced(bases, i + 1)) to[i] = i + 2; };
  let B = 0;
  switch (res) {
    case '1B': B = 1; to[0] = 2; to[1] = HOME; to[2] = HOME; break;
    case '2B': B = 2; to[0] = 3; to[1] = HOME; to[2] = HOME; break;
    case '3B': B = 3; to.fill(HOME); break;
    case 'HR': B = HOME; to.fill(HOME); break;
    case 'BB': case 'CI': B = 1; push(); break;
    case 'E': B = 1; to[0] = 2; to[1] = 3; to[2] = HOME; break;
    case 'FC': {
      B = 1; push();
      const lead = bases[2] ? 2 : bases[1] ? 1 : 0;
      to[bases[0] ? 0 : lead] = OUT;
      break;
    }
    case 'SF': to[2] = HOME; break;
    case 'GO': if (outs < 2) push(); break;
  }
  m.B = B;
  bases.forEach((p, i) => { if (p) m[p] = to[i]; });
  return m;
}

/** 再見安打：預設只讓致勝分以前的人回來，其他人往前一個壘。全壘打照規則全部都算。s 是 replay 的結果 */
export function walkoffMoves(s, res, moves) {
  if (!(s.toWin > 0) || !['1B', '2B', '3B', 'E'].includes(res)) return moves;
  const m = { ...moves }, on = [2, 1, 0].filter((i) => s.bases[i]);
  if (on.filter((i) => m[s.bases[i]] === HOME).length <= s.toWin) return moves;
  let runs = 0, ahead = 4;
  for (const i of on) {
    const p = s.bases[i];
    if (m[p] === HOME && runs < s.toWin) { runs++; continue; }
    m[p] = i + 2; ahead = i + 2;
  }
  m.B = Math.min(m.B, ahead - 1);
  return m;
}

/** 有沒有需要記分員看一眼的跑者；不用的話按一下就直接存 */
export function needsConfirm(res, bases, outs) {
  if (!bases.some(Boolean)) return false;
  if (['HR', '3B', 'BB', 'CI', 'K'].includes(res)) return false;
  if (outs === 2 && (res === 'GO' || res === 'FO')) return false;
  return true;
}

/** 兩個跑者去同一壘就回傳那一壘，沒有衝突回傳 0 */
export function moveConflict(moves) {
  const seen = new Set();
  for (const d of Object.values(moves)) {
    if (d >= 1 && d <= 3) { if (seen.has(d)) return d; seen.add(d); }
  }
  return 0;
}

/** 第三個出局讓得分不算的情況 */
function runsVoided(res, outsBefore, bases, dest) {
  const outsNow = Object.values(dest).filter((d) => d === OUT).length;
  if (outsBefore + outsNow < 3) return false;
  if (!res) return false;                                  // 打席之間的跑壘：照記分員點的
  if (RESULTS[res].out && dest.B === OUT) {
    if (outsBefore === 2) return true;                     // 打者自己就是第三個出局
    return res === 'GO';                                   // 滾地雙殺
  }
  // 被迫進壘的跑者被封殺（失誤、野手選擇）
  return !RESULTS[res].hit && bases.some((p, i) => p && dest[p] === OUT && forced(bases, i + 1));
}

/** 自動打點：失誤、三振、滾地雙殺不給。打者只有全壘打才算自己；靠失誤多跑的那一段，回來的人也不算 */
function autoRbi(res, all, outsMade, batter, bases, outs, dest) {
  let scorers = res === 'HR' ? all : all.filter((p) => p !== batter);
  if (dest.B > (RESULTS[res].hit || 1)) { const def = defaultMoves(res, bases, outs); scorers = scorers.filter((p) => def[p] === HOME); }
  if (res === 'E' || res === 'K') return 0;
  if (res === 'GO' && outsMade >= 2) return 0;
  return scorers.length;
}

/** 套用跑壘。batter 是 null 代表打席之間的跑壘 */
function advance(res, batter, bases, outs, moves) {
  const def = res ? defaultMoves(res, bases, outs) : {};
  const dest = {};
  if (batter) dest.B = moves?.B ?? def.B;
  bases.forEach((p, i) => { if (p) dest[p] = moves?.[p] ?? def[p] ?? i + 1; });

  const nb = [null, null, null];
  const scorers = [], outIds = [];
  let conflict = false;
  const place = (pid, d) => {
    if (d >= HOME) { scorers.push(pid); return; }
    const held = nb[d - 1];
    nb[d - 1] = pid;
    if (held) { conflict = true; place(held, d + 1); }     // 前面的人被擠往下一壘
  };
  [2, 1, 0].forEach((i) => {
    const p = bases[i];
    if (!p) return;
    if (dest[p] === OUT) outIds.push(p); else place(p, dest[p]);
  });
  if (batter) { if (dest.B === OUT) outIds.push(batter); else place(batter, dest.B); }
  const voided = runsVoided(res, outs, bases, dest);
  return { bases: nb, scorers: voided ? [] : scorers, outIds, conflict, dest };
}

const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);

export function replay(game) {
  const R = game.innings || 7;
  const order = game.first === 'them' ? ['them', 'us'] : ['us', 'them'];
  const s = {
    inn: 1, side: order[0], outs: 0, bases: [null, null, null], done: false,
    lineup: [...game.lineup], next: 0,
    line: { us: [], them: [] }, hits: 0, stats: {}, log: [], warns: [],
  };
  const stat = (p) => (s.stats[p] ??= { ...emptyLine(), g: 1 });
  game.lineup.forEach(stat);

  const clear = () => { s.outs = 0; s.bases = [null, null, null]; s.done = false; };
  const checkHalf = (manual) => {
    if (s.side === 'us' && !manual && s.outs !== 3) s.warns.push({ inn: s.inn, text: `第 ${s.inn} 局記到 ${s.outs} 個出局` });
  };
  const step = (manual) => {                               // 換到下半局或下一局
    checkHalf(manual);
    if (s.side === order[0]) s.side = order[1]; else { s.side = order[0]; s.inn++; }
    clear();
  };
  const goto = (inn, side) => {
    const key = (i, sd) => i * 2 + order.indexOf(sd);
    if (key(s.inn, s.side) === key(inn, side)) return true;
    if (key(inn, side) < key(s.inn, s.side)) return false;
    while (key(s.inn, s.side) < key(inn, side)) step(false);
    return true;
  };

  for (const ev of game.events) {
    const entry = { ev, inn: ev.inn, outsBefore: s.outs, basesBefore: [...s.bases], scorers: [], outIds: [], rbi: 0 };
    if (ev.t === 'PA' || ev.t === 'RUN' || ev.t === 'PR') {
      goto(ev.inn, 'us');
      entry.outsBefore = s.outs; entry.basesBefore = [...s.bases];
    }
    switch (ev.t) {
      case 'PA': {
        let res = ev.res;
        const r = advance(res, ev.batter, s.bases, s.outs, ev.moves);
        // 前面的紀錄改過之後，犧牲打可能已經沒有人得分 → 照規則改算飛球出局
        if (res === 'SF' && (!r.scorers.length || s.outs >= 2)) {
          res = 'FO'; s.warns.push({ inn: ev.inn, id: ev.id, text: `第 ${ev.inn} 局的高飛犧牲打沒有人得分，先當飛球出局算` });
        }
        const def = RESULTS[res], b = stat(ev.batter);
        b.pa++; b.ab += def.ab;
        if (def.hit) { b.h++; b.tb += def.hit; s.hits++; }
        if (def.hit === 2) b.b2++; if (def.hit === 3) b.b3++; if (def.hit === 4) b.hr++;
        if (res === 'BB') b.bb++; if (res === 'K') b.k++; if (res === 'E') b.e++;
        if (res === 'FC') b.fc++; if (res === 'SF') b.sf++;
        entry.rbi = ev.rbi ?? autoRbi(res, r.scorers, r.outIds.length, ev.batter, s.bases, s.outs, r.dest);
        b.rbi += entry.rbi;
        entry.res = res;
        apply(r, entry, ev);
        const slot = s.lineup.indexOf(ev.batter);
        s.next = ((slot < 0 ? s.next : slot) + 1) % s.lineup.length;
        break;
      }
      case 'RUN': apply(advance(null, null, s.bases, s.outs, ev.moves), entry, ev); break;
      case 'PR': {                                         // 代跑：只換壘上的人，不動打序
        const i = s.bases.indexOf(ev.out);
        if (i >= 0) { s.bases[i] = ev.in; stat(ev.in); }
        break;
      }
      case 'SUB': {                                        // 換人、代打：接同一個棒次
        const i = s.lineup.indexOf(ev.out);
        if (i >= 0) { s.lineup[i] = ev.in; stat(ev.in); }
        const j = s.bases.indexOf(ev.out);
        if (j >= 0) s.bases[j] = ev.in;
        break;
      }
      case 'ADD': if (!s.lineup.includes(ev.in)) { s.lineup.push(ev.in); stat(ev.in); } break;
      case 'DROP': {
        const i = s.lineup.indexOf(ev.out);
        if (i >= 0 && s.lineup.length > 1) {
          s.lineup.splice(i, 1);
          if (i < s.next) s.next--;
          s.next %= s.lineup.length;
        }
        break;
      }
      case 'NEXT': { const i = s.lineup.indexOf(ev.batter); if (i >= 0) s.next = i; break; }
      case 'END': if (goto(ev.inn, ev.side)) step(true); break;
    }
    entry.outsAfter = s.outs;
    s.log.push(entry);
  }

  function apply(r, entry, ev) {
    s.bases = r.bases; s.outs = Math.min(3, s.outs + r.outIds.length); // 第四個出局（申訴）只是取消得分，還是算三出局
    r.scorers.forEach((p) => stat(p).r++);
    s.line.us[ev.inn - 1] = (s.line.us[ev.inn - 1] || 0) + r.scorers.length;
    Object.assign(entry, { scorers: r.scorers, outIds: r.outIds, dest: r.dest });
    if (r.conflict) s.warns.push({ inn: ev.inn, id: ev.id, text: `第 ${ev.inn} 局有兩個跑者在同一壘，請檢查` });
    s.done = s.outs >= 3;
  }

  if (s.side === 'us' && (s.done || (order[0] === 'us' && game.opp?.[s.inn - 1] != null))) step(false);
  for (let i = 0; i < s.inn; i++) {
    const past = i < s.inn - 1 || (s.side === 'them' && order[0] === 'us');
    if (past || (i === s.inn - 1 && s.side === 'us')) s.line.us[i] ??= 0;
    s.line.them[i] = game.opp?.[i] ?? (i < s.inn - 1 || (s.side === 'us' && order[0] === 'them') ? 0 : null);
  }
  s.score = game.forfeit ? { ...game.forfeit } : { us: sum(s.line.us), them: sum(s.line.them) };   // 棄權：比分是判的，不是打出來的

  // 要不要提醒「可以結束了」。只提醒，不會自己鎖住
  const lead = s.score.us - s.score.them;
  const secondUp = s.side === order[1];
  s.toWin = order[1] === 'us' && s.side === 'us' && s.inn >= R ? 1 - lead : 0;   // 再幾分就再見贏球；0 以下代表不適用
  const secondLead = order[1] === 'us' ? lead : -lead;
  s.suggestEnd = (s.inn > R && !secondUp && lead !== 0) || (s.inn >= R && secondUp && secondLead > 0) ? 'done'
    : s.inn > R && !secondUp && !s.outs && lead === 0 ? 'tie' : null;
  s.batter = s.lineup[s.next] ?? null;
  s.onDeck = s.lineup[(s.next + 1) % s.lineup.length] ?? null;
  return s;
}

/** 已結束比賽的勝敗：W／L／T，還沒結束回 null */
export function outcome(game, s = replay(game)) {
  if (!game.endedAt) return null;
  return s.score.us > s.score.them ? 'W' : s.score.us < s.score.them ? 'L' : 'T';
}
