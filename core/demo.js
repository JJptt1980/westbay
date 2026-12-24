// 示範資料：全部是亂數產生的假比賽，不是任何人的真實成績。每次產生的結果都一樣。
import { canUse, defaultMoves, replay } from './engine.js';

export function demoDB() {
  let seed = 20261223;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const nums = ['18', '7', '3', '21', '33', '9', '45', '11', '77', '51', '2'];
  const skill = nums.map((_, i) => 0.62 - i * 0.022);
  const players = nums.map((num) => ({ id: 'd' + num, num, nick: '', active: true }));
  const games = [];
  const dates = ['2025-03-09', '2025-04-20', '2025-05-18', '2025-07-06', '2025-09-14', '2025-11-02', '2026-03-15', '2026-04-26', '2026-06-07', '2026-08-23', '2026-10-18', '2026-12-06'];
  dates.forEach((date, gi) => {
    const lineup = players.slice(0, 10).map((p) => p.id);
    if (gi % 3 === 2) lineup[9] = 'd2';
    const g = { id: 'demo' + (gi + 1), demo: true, date, startedAt: gi, endedAt: 1, updatedAt: 1, opponent: '示範對手 ' + 'ABCDEF'[gi % 6], place: '', first: gi % 2 ? 'them' : 'us', innings: 7, lineup, opp: [], events: [], clips: [] };
    let n = 0;
    for (let inn = 1; inn <= 7; inn++) {
      const them = () => { const r = rnd(); g.opp[inn - 1] = r < 0.45 ? 0 : r < 0.7 ? 1 : r < 0.86 ? 2 : r < 0.95 ? 3 : 5; g.events.push({ id: 'e' + n++, t: 'END', at: 0, inn, side: 'them' }); };
      if (g.first === 'them') them();
      for (let k = 0; k < 14; k++) {
        const s = replay(g);
        if (s.side !== 'us' || s.inn !== inn) break;
        const hit = rnd() < skill[nums.indexOf(s.batter.slice(1))] * 0.82, r = rnd();
        let res = hit ? (r < 0.66 ? '1B' : r < 0.86 ? '2B' : r < 0.91 ? '3B' : 'HR') : r < 0.13 ? 'BB' : r < 0.23 ? 'E' : r < 0.31 ? 'FC' : r < 0.38 ? 'SF' : r < 0.66 ? 'GO' : r < 0.95 ? 'FO' : 'K';
        if (!canUse(res, s.bases, s.outs)) res = 'FO';
        g.events.push({ id: 'e' + n++, t: 'PA', at: 0, inn, batter: s.batter, res, moves: defaultMoves(res, s.bases, s.outs), rbi: null });
      }
      if (replay(g).side === 'us' && replay(g).inn === inn) g.events.push({ id: 'e' + n++, t: 'END', at: 0, inn, side: 'us' });
      if (g.first === 'us') them();
    }
    games.push(g);
  });
  return { format: 'team-stats', v: 1, demo: true, team: { name: '示範球隊' }, players, games, videos: [], lastBackup: null };
}
