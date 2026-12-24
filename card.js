// 18 號球員卡：卡框是 Gemini 畫的（art/），照片只放在自己的電腦和手機（private/，不進 git）。點一下翻面，手指滑過有反光。
import { avg, fmtRate } from './core/stats.js';
export const STAR = { num: '18', photo: 'private/star-18.jpg', small: 'private/star-18-s.jpg' };

/** o：{ esc, name（沒有就寫背號）, team, year, line（這一年的成績，沒有就 null）, years:[{y,l}]（新的在前）, total（生涯，沒有就 null） }。背面照傳統球員卡：逐年成績和生涯合計 */
export function card(o) {
  const { esc, line, years, total } = o, who = o.name ? esc(o.name) : `${STAR.num} 號`, cols = ['g', 'ab', 'r', 'h', 'b2', 'b3', 'hr', 'rbi'], ROWS = 9;
  const tr = (n, l, k = '') => `<tr class="${k}"><th>${n}</th>${cols.map((x) => `<td>${l[x]}</td>`).join('')}<td>${fmtRate(avg(l))}</td></tr>`;
  const show = years.slice(0, ROWS - 2).reverse(), blank = ROWS - 1 - show.length - (total ? 1 : 0);   // 舊的在上面，下面留空格等著印下一年
  return `<div class="pc" data-card><div class="pc-in" role="button" tabindex="0" aria-label="${STAR.num} 號球員卡，點一下翻面">
    <div class="pc-f"><img class="pc-ph" src="${STAR.photo}" alt="" onerror="this.closest('section').remove()"><i class="pc-fr"></i>
      <b class="pc-no">${STAR.num}</b><div class="pc-nm"><b>${who}</b><span class="pc-av">${line ? `<i>打擊率</i><b class="num">${fmtRate(avg(line))}</b>` : ''}</span></div>
      <div class="pc-lt">${esc(o.team)}${o.year ? `　${o.year}` : ''}</div><i class="pc-sh"></i></div>
    <div class="pc-b"><i class="pc-fr"></i><b class="pc-t">${who}</b><b class="pc-n2">${STAR.num}</b><b class="pc-h1">歷年成績</b><div class="pc-tb"><table><tr><th>年</th>${['場', '打數', '得分', '安打', '二安', '三安', '全壘', '打點', '打擊率'].map((h) => `<td>${h}</td>`).join('')}</tr>${show.map((r) => tr(esc(r.y), r.l)).join('')}${total ? tr('合計', total, 'sum') : ''}${`<tr>${'<td></td>'.repeat(10)}</tr>`.repeat(blank)}</table></div><i class="pc-sh"></i></div></div></div>`;
}
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const flip = (e) => { const el = e.target.closest?.('.pc-in'); if (el) el.classList.toggle('back'); return el; };
addEventListener('click', flip);
addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && flip(e)) e.preventDefault(); });
const tilt = (el, x, y) => { if (calm.matches) return; el.style.setProperty('--x', x.toFixed(2)); el.style.setProperty('--y', y.toFixed(2)); };
const unit = (v) => Math.max(-1, Math.min(1, v));
addEventListener('pointermove', (e) => { const el = e.target.closest?.('.pc-in'); if (!el) return; const r = el.getBoundingClientRect(); tilt(el, unit((e.clientX - r.left) / r.width * 2 - 1), unit((e.clientY - r.top) / r.height * 2 - 1)); });
addEventListener('deviceorientation', (e) => { const el = document.querySelector('.pc-in'); if (el && e.gamma !== null) tilt(el, unit(e.gamma / 30), unit((e.beta - 45) / 30)); });
