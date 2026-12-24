// 球場記分：打者拖到哪個壘 → 選怎麼到的 → 從最前面的跑者開始，一個一個問到哪。不可能的不列。
//只用原本的資料格式，
// 「一安＋2 失誤」存成 res:'1B'、moves.B:3，多出來的壘數就是失誤。
import { RESULTS, defaultMoves, canUse, HOME, OUT } from './engine.js';

export const PLACE = ['出局', '一壘', '二壘', '三壘', '本壘'];
/** 這個結果本來會停在幾壘（安打看壘數，保送、失誤、野手選擇是一壘） */
const base = (res) => RESULTS[res].hit || 1;

/** 結果加上最後跑到哪裡，變成一句話 */
export function resLabel(res, dest) {
  const { label, hit, out } = RESULTS[res], more = dest - base(res);
  if (dest === undefined || (out && !dest)) return label;
  if (out) return `${label}，但球被漏接`;
  if (dest === 0) return `${label}，再往前跑時出局`;
  if (more <= 0) return label;
  return res === 'E' ? `${label}，跑到${PLACE[dest]}` : `${label}＋${more} 個失誤`;
}

/** 打者最後到 dest（0 出局、1～3 壘、4 回本壘得分）的可能經過，常見的排前面 */
export function waysTo(dest, bases, outs) {
  const list = dest === 0
    ? ['GO', 'FO', 'K', 'SF', '1B', '2B', '3B']
    : [...['1B', '2B', '3B', 'HR'].slice(0, dest).reverse(), ...(dest === 1 ? ['BB', 'E', 'FC', 'CI', 'SF'] : ['E', 'BB', 'FC'])];
  return list.filter((res) => canUse(res, bases, outs) && ask(res, dest, bases, outs)).map((res) => ({ res, dest, label: resLabel(res, dest) }));
}

/** 不用問跑者的：全壘打全部回來；保送、妨礙打擊只有被擠的人動；三振和兩出局後的出局，跑者不動 */
const noAsk = (res, dest, outs) => res === 'HR' || (['BB', 'CI'].includes(res) && dest === 1) || res === 'K' || (outs === 2 && dest === OUT && !!RESULTS[res].out);

/** 第 i 個壘的跑者可以去哪。m 是已經決定的人 */
function choices(res, dest, bases, outs, m, i) {
  if (res === 'SF' && i === 2) return [HOME];              // 沒有人回來就不是高飛犧牲
  const ahead = bases.slice(i + 1).map((p) => m[p]).filter((d) => d > 0);
  const top = Math.min(9, ...ahead.map((d) => (d === HOME ? 9 : d)));   // 不能超過前面的人，也不能同壘
  const list = [];
  for (let d = i + 1; d <= HOME; d++) if (d < top && (d > dest || d === HOME)) list.push(d);   // 打者已經站的壘，前面的人一定更前面
  if (outs + Object.values(m).filter((d) => d === OUT).length < 3) list.push(OUT);
  return list;
}
/** 從第 i 個壘往後，還排不排得出來 */
const works = (res, dest, bases, outs, m, i) => i < 0 || (!bases[i] ? works(res, dest, bases, outs, m, i - 1)
  : choices(res, dest, bases, outs, m, i).some((d) => works(res, dest, bases, outs, { ...m, [bases[i]]: d }, i - 1)));

/** 照已經選的（picks：[[球員, 去哪]…]）往下走。
 *  還有人要問 → { moves, ask, from, list }，最可能的排第一；都定了 → { moves }；排不出來 → null */
export function ask(res, dest, bases, outs, picks = []) {
  if (noAsk(res, dest, outs)) return { moves: { ...defaultMoves(res, bases, outs), B: dest } };
  const moves = { B: dest }, picked = new Map(picks), guess = defaultMoves(res, bases, outs);
  for (const i of [2, 1, 0]) {
    const p = bases[i]; if (!p) continue;
    const list = choices(res, dest, bases, outs, moves, i).filter((d) => works(res, dest, bases, outs, { ...moves, [p]: d }, i - 1));
    if (!list.length) return null;
    if (list.length === 1) { moves[p] = list[0]; continue; }
    if (picked.has(p) && list.includes(picked.get(p))) { moves[p] = picked.get(p); continue; }
    // 野手選擇已經有人出局，就不再猜第二個；猜的那個不可能時，拿最近的
    let g = guess[p]; if (g === OUT && Object.values(moves).includes(OUT)) g = i + 2;
    const best = list.includes(g) ? g : list.find((d) => d >= g) ?? list[0];
    return { moves, ask: p, from: i + 1, list: [best, ...list.filter((d) => d !== best)] };
  }
  return { moves };
}

/** 每個人的位置合不合理：不同壘、後面的人沒有超過前面的人 */
export function fits(moves, bases) {
  const safe = [moves.B, ...bases.map((p) => p && moves[p])].filter((d) => d > 0);
  return safe.every((d, i) => !i || d > safe[i - 1] || (d === HOME && safe[i - 1] === HOME));
}
