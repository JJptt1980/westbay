// App 和網站同一組分頁、同一個順序。頁面說明見 docs/地圖.md
const TABS = [['home', '首頁', 'site.html#/', 'house'], ['games', '比賽', 'site.html#/games', 'calendar'], ['stats', '成績', 'site.html#/stats', 'rank'], ['players', '球員', 'site.html#/players', 'people'], ['score', '記分', 'index.html#/', 'chart']];
/** open：公開版，沒有「記分」 */
export const tabs = (on, here = '', open = false) => TABS.filter(([k]) => !open || k !== 'score').map(([k, n, to, i]) => `<a href="${here && to.startsWith(here) ? to.slice(here.length) : to}" class="${k === on ? 'on' : ''}"><i class="ic ic-${i}"></i>${n}</a>`).join('');
/** 日期只有一種寫法；不是今年才加年份 */
export const day = (d) => { const [y, m, n] = d.split('-').map(Number); return `${y === new Date().getFullYear() ? '' : y + '年'}${m}月${n}日（週${'日一二三四五六'[new Date(y, m - 1, n).getDay()]}）`; };
