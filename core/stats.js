// 成績公式。分母是 0 一律回 null，畫面顯示「—」，不顯示 0。
import { emptyLine, replay, outcome } from './engine.js';

const div = (a, b) => (b > 0 ? a / b : null);
/** 打擊率＝安打 ÷ 打數 */
export const avg = (l) => div(l.h, l.ab);
/** 上壘率＝（安打＋保送）÷（打數＋保送＋高飛犧牲打）。慢壘沒有觸身球保送 */
export const obp = (l) => div(l.h + l.bb, l.ab + l.bb + l.sf);
/** 長打率＝壘打數 ÷ 打數 */
export const slg = (l) => div(l.tb, l.ab);
/** OPS＝上壘率＋長打率（先加再四捨五入） */
export const ops = (l) => { const o = obp(l), s = slg(l); return o === null || s === null ? null : o + s; };

/** .333、1.000、— */
export function fmtRate(v) {
  if (v === null || v === undefined) return '—';
  const t = (Math.round((v + 1e-9) * 1000) / 1000).toFixed(3);
  return t.startsWith('0') ? t.slice(1) : t;
}

export function addLine(a, b) { for (const k in a) a[k] += b[k] || 0; return a; }
export const yearOf = (game) => game.date.slice(0, 4);

/** 把整隊資料算成網站和 App 共用的成績。只算已經按「結束比賽」的場次 */
export function buildStats(db) {
  const games = db.games.map((game) => ({ game, s: replay(game) }))
    .map((g) => ({ ...g, out: outcome(g.game, g.s) }))
    .sort((a, b) => b.game.date.localeCompare(a.game.date) || b.game.startedAt - a.game.startedAt);
  const seasons = {};
  const players = Object.fromEntries(db.players.map((p) => [p.id, { player: p, career: emptyLine(), seasons: {}, games: [] }]));
  for (const { game, s, out } of games) {
    if (!out) continue;
    const y = yearOf(game);
    const se = (seasons[y] ??= { year: y, w: 0, l: 0, t: 0, rs: 0, ra: 0, games: 0, team: emptyLine() });
    if (!game.forfeit) se.games++;                         // 棄權沒打，不算進排行榜的場數門檻
    se[out.toLowerCase()]++; se.rs += s.score.us; se.ra += s.score.them;
    if (game.forfeit) continue;                            // 棄權只算勝敗和得失分，不算個人成績
    for (const [pid, line] of Object.entries(s.stats)) {
      addLine(se.team, line);
      const p = players[pid];
      if (!p) continue;
      addLine(p.career, line);
      addLine((p.seasons[y] ??= emptyLine()), line);
      p.games.push({ game, s, out, line });
    }
  }
  return { games, seasons, players, years: Object.keys(seasons).sort().reverse() };
}

/** 比率類排行榜的門檻：打席數至少是球隊場數的 2 倍 */
/** 逐局比分要畫幾局：至少正規局數；打完的比賽，最後那個沒人打過的空局不畫 */
export function inningsShown(g, s) {
  let n = Math.max(g.innings, s.line.us.length, s.line.them.length);
  while (g.endedAt && n > g.innings && s.line.them[n - 1] == null && !s.log.some((e) => e.inn === n && e.ev.t === 'PA')) n--;
  return n;
}
export const minPA = (teamGames) => teamGames * 2;

export const BOARDS = {
  avg: { label: '打擊率', fn: avg, rate: true },
  ops: { label: 'OPS', fn: ops, rate: true },
  obp: { label: '上壘率', fn: obp, rate: true },
  slg: { label: '長打率', fn: slg, rate: true },
  h: { label: '安打', fn: (l) => l.h },
  hr: { label: '全壘打', fn: (l) => l.hr },
  rbi: { label: '打點', fn: (l) => l.rbi },
  r: { label: '得分', fn: (l) => l.r },
};

/** 排行榜。year 給 'all' 就是生涯。同分同名次 */
export function leaders(st, key, year) {
  const b = BOARDS[key];
  const teamGames = year === 'all' ? Object.values(st.seasons).reduce((n, s) => n + s.games, 0) : st.seasons[year]?.games || 0;
  const rows = Object.values(st.players)
    .map((p) => ({ player: p.player, line: year === 'all' ? p.career : p.seasons[year] }))
    .filter((r) => r.line && r.line.pa > 0 && (!b.rate || r.line.pa >= minPA(teamGames)))
    .map((r) => ({ ...r, v: b.fn(r.line) }))
    .filter((r) => r.v !== null && (b.rate || r.v > 0))
    .sort((x, y) => y.v - x.v || y.line.pa - x.line.pa);
  let rank = 0;
  rows.forEach((r, i) => { if (!i || Math.abs(r.v - rows[i - 1].v) > 1e-9) rank = i + 1; r.rank = rank; });
  return rows;
}
