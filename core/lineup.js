// 打序：把貼上的文字認成打序；照歷年成績建議打序。
import { emptyLine } from './engine.js';
import { addLine, avg, obp, ops, slg } from './stats.js';

const CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const cnNum = (t) => (t.length === 1 ? CN[t] : t[0] === '十' ? 10 + CN[t[1]] : null);
// 行首的棒次：「1.」「1、」「1棒」「第1棒」「第一棒」「(1)」
const MARK = /^\s*(?:第?\s*(\d{1,2}|[一二三四五六七八九十]{1,2})\s*棒[\s.:、)]*|\(?(\d{1,2})\s*[.、:)]\s*)/;
const POS = /(?:投手|捕手|一壘手?|二壘手?|三壘手?|游擊手?|自由手?|左外野手?|右外野手?|中外野手?|左外|右外|中外|指定打擊|指打|\b(?:P|C|1B|2B|3B|SS|SF|LF|CF|RF|LCF|RCF|EP|EH|DH|FP)\b)/gi;
const HEADER = /\d{1,4}\s*[/月:]\s*\d|vs|對戰|https?:|棒次|背號|姓名|守位|^(先發)?(打序|打線|order|lineup|名單)/i;

/**
 * 回傳 [{ raw 原文, id 對到的球員或 null, num, name }]，照棒次順序。
 * 看得懂：「1. 18 小明 游擊」「第一棒 #29」「2棒 小華(56)」「18 29 0 56」
 */
export function parseOrder(text, players) {
  const active = players.filter((p) => p.active);
  const lines = text.normalize('NFKC').split(/\r?\n/).map((t) => t.trim()).filter(Boolean);
  let rows = [];
  for (const raw of lines) {
    if (/^(替補|板凳|候補|預備|請假|不克)/.test(raw)) break; // 後面是沒先發的人
    const m = raw.match(MARK);
    const order = m ? (m[1] ? (/\d/.test(m[1]) ? +m[1] : cnNum(m[1])) : +m[2]) : null;
    rows.push({ raw, order, rest: (m ? raw.slice(m[0].length) : raw).trim() });
  }
  const marked = rows.filter((r) => r.order && r.rest && !HEADER.test(r.raw));
  if (marked.length >= 3) rows = marked.sort((a, b) => a.order - b.order); // 有寫棒次就只看這幾行
  else {
    rows = rows.filter((r) => !HEADER.test(r.raw));
    // 沒有標點的「1 18 小明」：每行第一個數字剛好是 1、2、3…
    const lead = rows.map((r) => r.raw.match(/^(\d{1,2})\s+(\S.*)$/));
    const seq = []; // 照片會多讀到雜訊行，跳過也算
    lead.forEach((m, i) => { if (m && +m[1] === seq.length + 1) seq.push({ ...rows[i], rest: m[2] }); });
    if (seq.length >= 3 && seq.length >= rows.length * 0.7) rows = seq;
    else {
      rows = rows.flatMap((r) => {
        const nums = r.raw.match(/\d{1,3}/g) || [];
        if (/^[\d\s,、#\->/]+$/.test(r.raw) && nums.length > 1) return nums.map((n) => ({ raw: n, rest: n })); // 一行一串背號
        return [{ ...r, rest: r.raw }];
      });
    }
  }
  return rows.map(({ raw, rest }) => {
    const clean = rest.replace(POS, ' ');
    const explicit = clean.match(/#\s*(\d{1,3})|(\d{1,3})\s*號|\((\d{1,3})\)/);
    const nums = clean.match(/\d{1,3}/g) || [];
    const find = (n) => active.find((p) => p.num === n) || active.find((p) => Number(p.num) === Number(n));
    const byName = active.filter((p) => p.nick && clean.toLowerCase().includes(p.nick.toLowerCase())).sort((a, b) => b.nick.length - a.nick.length)[0];
    const num = explicit ? explicit[1] ?? explicit[2] ?? explicit[3] : nums[0] ?? null;
    // 名字在前、數字在後的「阿德 6」，6 可能是守位，不拿來當背號
    const numFirst = /^\D{0,2}\d/.test(clean.trim());
    const hit = explicit ? find(num) : byName || (numFirst ? find(nums[0]) : null);
    const name = clean.replace(/#?\s*\d{1,3}\s*號?/g, ' ').replace(/[()[\]\-:.、,/|]/g, ' ').trim().split(/\s+/)[0] || '';
    return { raw, id: hit ? hit.id : null, num: hit ? hit.num : explicit || numFirst ? num : null, name: name.slice(0, 8) };
  });
}

/** 打席少的人先往球隊平均拉，避免 1 打席 1 安打的人排到第一棒。相當於先給每人 10 個平均打席 */
const PRIOR = 10;
export function estimate(line, team) {
  const mix = (v, base, n) => ((v ?? 0) * n + base * PRIOR) / (n + PRIOR);
  const o = mix(obp(line), obp(team) ?? 0, line.pa);
  const s = mix(slg(line), slg(team) ?? 0, line.ab);
  return { obp: o, slg: s, ops: o + s };
}

/**
 * 建議打序。ids 是今天來的人。
 * 第 4 棒長打最強，第 1、2 棒最會上壘，第 3、5 棒接著選火力，後面照整體火力往下排，沒成績的排最後。
 */
export function suggestOrder(st, ids) {
  const team = Object.values(st.players).reduce((t, p) => addLine(t, p.career), emptyLine());
  if (!team.pa) return null;
  const all = ids.map((id) => {
    const line = st.players[id]?.career || emptyLine();
    return { id, line, e: estimate(line, team) };
  });
  const pool = all.filter((x) => x.line.pa > 0);
  const fresh = all.filter((x) => !x.line.pa);
  const slots = [];
  const take = (k, slot, why) => {
    if (!pool.length) return;
    const best = pool.reduce((a, b) => (b.e[k] > a.e[k] + 1e-9 ? b : a));
    pool.splice(pool.indexOf(best), 1);
    slots[slot - 1] = { ...best, why };
  };
  take('slg', Math.min(4, pool.length), '長打最強，把人打回來');
  if (!slots[0]) take('obp', 1, '最會上壘');
  if (!slots[1]) take('obp', 2, '很會上壘');
  if (!slots[2]) take('ops', 3, '會上壘也有長打');
  take('slg', 5, '長打好，接在第 4 棒後');
  const order = slots.filter(Boolean);
  pool.sort((a, b) => b.e.ops - a.e.ops).forEach((x) => order.push({ ...x, why: '照整體火力往下排' }));
  fresh.forEach((x) => order.push({ ...x, why: '還沒有成績' }));
  return order.map(({ e, ...x }) => ({ ...x, avg: avg(x.line), ops: ops(x.line), few: x.line.pa > 0 && x.line.pa < PRIOR }));
}
