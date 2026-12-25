import { words } from './words.js';
import { buildStats, leaders, BOARDS, avg, obp, slg, ops, fmtRate, minPA, yearOf, inningsShown } from './core/stats.js';
import { RESULTS, replay as core } from './core/engine.js';
import { mirror } from './opp.js';
import * as store from './core/store.js';
import * as share from './core/share.js';
import { demoDB } from './core/demo.js';
import { card, STAR } from './card.js';
import { tabs, day } from './tabs.js';
import { watchScroll } from './core/scroll.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const root = document.getElementById('root'), src = new URLSearchParams(location.search).get('src');

// 自己家的網址和手機 App：跟記分用同一份紀錄，球員顯示名字。其他地方（以後公開的網站）只有背號，沒有紀錄就用示範資料。兩種絕對不會混在一起
// 公開版（tools/publish.mjs 產生）：只讀旁邊的 data.json，沒有記分、沒有名字、不能改
const pub = document.documentElement.dataset.public;
const own = !pub && src !== 'demo' && !!share.where();
let mine = null, bad = false;
if (pub) mine = await fetch(pub, { cache: 'no-cache' }).then((r) => r.json()).catch(() => null);
else { await store.recover(); try { mine = store.load(); } catch { bad = true; } }
const isTest = (g) => /^測試/.test(g.opponent || '');       // 測試用的比賽不上正式畫面，紀錄本身不動
const hasMine = !!mine?.games.some((g) => g.endedAt && (src || !isTest(g)));
const useDemo = !pub && (src === 'demo' || (src !== 'me' && !hasMine && !own)), waiting = own && !hasMine && !bad;   // waiting：第一次打開，紀錄還在路上
const raw = useDemo ? demoDB() : { ...(mine || store.emptyDB()), games: (mine?.games || []).filter((g) => src || !isTest(g)) };
// 成績一律用「公開版」資料算，名字另外拿，只有自己家的網址才有
const db = { ...store.toPublic(raw), videos: raw.videos }, nick = own ? Object.fromEntries(raw.players.map((p) => [p.id, p.nick])) : {};
root.classList.toggle('named', !!Object.values(nick).some(Boolean));   // 有名字的欄位要寬一點
const st = buildStats(db);
const num = (id) => esc(st.players[id]?.player.num ?? '?');
/** 旁邊已經有背號就只寫名字；單獨出現就「18 名字」。沒有名字寫「18 號」 */
const name = (id) => (nick[id] ? esc(nick[id]) : `${num(id)} 號`), full = (id) => (nick[id] ? `${num(id)} ${esc(nick[id])}` : `${num(id)} 號`);
const anyName = Object.values(nick).some(Boolean);
/** label：旁邊有背號圓圈的，還沒有名字就寫「未命名」，不把號碼寫兩次；公開版大家都沒名字，照寫幾號。tag：表格裡背號小一點、灰一點 */
const label = (id) => (anyName && !nick[id] ? '<span class="nn">未命名</span>' : name(id)), tag = (id) => (nick[id] ? `<small class="no">${num(id)}</small>${esc(nick[id])}` : full(id));
const yearsAll = st.years.length ? st.years : [String(new Date().getFullYear())];
let year = yearsAll[0];

const WLT = { W: '勝', L: '敗', T: '和' };
const pct = (s) => fmtRate(s && s.w + s.l ? s.w / (s.w + s.l) : null);
const route = () => location.hash.slice(2).split('/');
const byNum = (a, b) => Number(a.num) - Number(b.num);
const COLS = [['場', 'g'], ['打席', 'pa'], ['打數', 'ab'], ['安打', 'h'], ['二安', 'b2'], ['三安', 'b3'], ['全壘打', 'hr'], ['打點', 'rbi'], ['得分', 'r'], ['保送', 'bb'], ['三振', 'k'], ['打擊率', avg], ['上壘率', obp], ['長打率', slg], ['OPS', ops]];
const KEY = { 打擊率: 'avg', 上壘率: 'obp', 長打率: 'slg', OPS: 'ops' }, keyOf = ([h, k]) => (typeof k === 'function' ? KEY[h] : k), valOf = ([, k], l) => (typeof k === 'function' ? k(l) : l[k]);
/** 手機的大表先放最常看的；電腦照大聯盟的順序 */
const PHONE = ['avg', 'h', 'rbi', 'r', 'hr', 'ops'], tableCols = () => (matchMedia('(max-width: 1023px)').matches ? [...PHONE.map((k) => COLS.find((c) => keyOf(c) === k)), ...COLS.filter((c) => !PHONE.includes(keyOf(c)))] : COLS);
const cells = (l, cols = COLS) => cols.map(([h, k]) => `<td class="c-${keyOf([h, k])}">${typeof k === 'function' ? fmtRate(k(l)) : l[k]}</td>`).join('');
const heads = (cols = COLS) => cols.map((c) => `<th class="c-${keyOf(c)}">${c[0]}</th>`).join('');
const ic = (n) => `<i class="ic ic-${n}"></i>`;
const wrap = (x) => `<div class="wrap">${x}</div>`;
const sec = (t, more, to) => `<div class="sec"><h2>${t}</h2>${more ? `<a href="#/${to}">${more}${ic('next')}</a>` : ''}</div>`;
const team = () => esc(db.team.name);
const wl = (s) => `${s.w} 勝 ${s.l} 敗${s.t ? ` ${s.t} 和` : ''}`;
const empty = `<p class="none" ${waiting ? 'data-wait' : ''}>${waiting ? '正在讀取球隊紀錄…' : '還沒有打完的比賽。記完一場、按「結束比賽」，成績就會出現在這裡。'}</p>`;
const pickYear = (all) => `<select aria-label="年份">${yearsAll.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('')}${all ? `<option value="all" ${year === 'all' ? 'selected' : ''}>生涯</option>` : ''}</select>`;
const banner = () => (bad ? '<p class="note-bar">你們的存檔讀不出來，資料還在手機裡。<a href="index.html">回記分處理</a></p>' : '') + (useDemo ? `<p class="note-bar">示範資料，全部是假的${hasMine ? '<a href="site.html">看我們的成績</a>' : ''}</p>` : '');
const back = (to, label) => `<a class="back" href="#/${to}" aria-label="返回${label}">${ic('back')}${label}</a>`;
const lost = (to, label, t) => wrap(`${back(to, label)}<p class="none">${t}</p>`);
const title = (t, side = '') => `<div class="title"><h1>${t}</h1>${side}</div>`;
/** 背號圓標；有照片的放照片，照片讀不到就換回背號 */
const badge = (p, k = '') => (!useDemo && p.num === STAR.num ? `<i class="bd num ${k}"><img src="${k === 'huge' ? STAR.photo : STAR.small}" alt="" onerror="this.parentElement.textContent='${STAR.num}'">${k === 'huge' ? '' : `<em>${STAR.num}</em>`}</i>` : `<i class="bd num ${k}">${esc(p.num)}</i>`);
const shown = () => st.games.filter((g) => year === 'all' || yearOf(g.game) === year);
const opp = (g) => esc(g.opponent || '對手');
const side = (n, v, w) => `<div class="${w ? 'win' : ''}"><span>${n}</span><b class="num">${v}</b></div>`;
const vs = ({ game: g, s, out }) => `<div class="vs">${side(team(), s.score.us, out === 'W')}<i>${g.forfeit ? '棄權判定' : '比賽結束'}</i>${side(opp(g), s.score.them, out === 'L')}</div>`;

/** 最上面的比分列：最近的比賽，點進去看 */
const scores = () => (st.games.some((x) => x.out) ? `<div class="scores"><div class="wrap">${st.games.filter((x) => x.out).slice(0, 12).map(({ game: g, s, out }) => `<a href="#/g/${g.id}"><span>${+g.date.slice(5, 7)}/${+g.date.slice(8)}</span><p class="${out === 'W' ? 'win' : ''}">${team()} <b class="num">${s.score.us}</b></p><p class="${out === 'L' ? 'win' : ''}">${opp(g)} <b class="num">${s.score.them}</b></p><span>結束</span></a>`).join('')}</div></div>` : '');
/** 對手的逐打席（有記才有）：只有背號 */
function foe(id) {
  const g = raw.games.find((x) => x.id === id); if (!g?.oppEvents?.some((e) => e.t === 'PA')) return null;
  const r = core({ ...mirror(g), opp: Array.from(core(g).line.us, (n) => n || 0) });
  return { stats: r.stats, log: r.log, list: g.oppLineup, num: (p) => { const i = g.oppLineup.findIndex((x) => x.id === p), n = g.oppLineup[i]?.num; return n ? esc(n) : `第 ${i + 1} 棒`; } };
}
const hits = (stats) => Object.values(stats).reduce((t, l) => t + l.h, 0);
/** 逐局比分表 */
function lineScore({ game: g, s }) {
  if (g.forfeit) return '';
  const them = foe(g.id), cols = [...Array(inningsShown(g, s)).keys()];
  const row = (name, l, t, h) => `<tr><td>${name}</td>${cols.map((i) => `<td>${l[i] ?? '—'}</td>`).join('')}<td><b>${t}</b></td>${them ? `<td>${h}</td>` : ''}</tr>`;
  const us = row(team(), s.line.us, s.score.us, hits(s.stats)), th = row(opp(g), s.line.them, s.score.them, them ? hits(them.stats) : 0);
  return `<div class="scroll line"><table><tr><th></th>${cols.map((i) => `<th>${i + 1}</th>`).join('')}<th>得分</th>${them ? '<th>安打</th>' : ''}</tr>${g.first === 'us' ? us + th : th + us}</table></div>`;
}
const filmText = (v) => `<b>${esc(v.title || `${v.year} 年度精華`)}</b><span>${v.year}${v.playerId ? `・${full(v.playerId)}` : ''}</span>`;
/** 影片放在記分的電腦上，手機 App 也跟同一個網址拿，加新影片不用重裝 App */
const media = (u) => (share.where() ? new URL('../' + u, share.where()).href : u);
/** 一進頁面只放封面，按下才建播放器。離開、換頁、重畫之前先停掉換回封面，電腦的聲音才會放掉 */
const stopClips = () => document.querySelectorAll('.clip video').forEach((v) => { v.pause(); v.replaceWith(v.cover); v.removeAttribute('src'); v.load(); });
function playClip(cover) {
  stopClips(); const v = document.createElement('video'); v.cover = cover; v.controls = v.playsInline = true; v.poster = cover.querySelector('img').src; v.setAttribute('aria-label', cover.getAttribute('aria-label').slice(3)); v.src = cover.dataset.play;
  cover.replaceWith(v); v.focus(); v.play().catch(() => { /* 瀏覽器不讓自動播就等他按 */ });
}
addEventListener('pagehide', stopClips);
const films = (list) => (list.length ? `<section>${sec('精華影片')}<div class="films">${list.map((v) => `${/^private\/[\w-]+\.mp4$/.test(v.url) ? `<figure class="clip"><button class="cover" data-play="${esc(media(v.url))}" aria-label="播放 ${esc(v.title)}"><img src="${esc(media(v.url.replace('.mp4', '.jpg')))}" alt="">${ic('play')}</button><figcaption>${filmText(v)}</figcaption></figure>` : `<a class="film" href="${esc(v.url)}" target="_blank" rel="noopener">${ic('play')}<div>${filmText(v)}</div></a>`}`).join('')}</div></section>` : '');

/** 頁首：深色底，右邊放球隊的圖（art/） */
const band = (t, img) => `<header class="band ${img}">${wrap(`<h1>${t}</h1><img src="art/${img}.webp" alt="">`)}</header>`;

/* 首頁：只講球隊 */
function home() {
  const s = st.seasons[year], x = shown().find((g) => g.out);
  if (!s || !x) return wrap(title(team()) + empty);
  const leads = ['avg', 'h', 'rbi', 'r', 'hr'].map((k) => {
    const l = leaders(st, k, year).slice(0, 3), v = (r) => (BOARDS[k].rate ? fmtRate(r.v) : r.v); if (!l.length) return '';
    return `<div class="lead"><h3><a href="#/stats/${k}">${BOARDS[k].label}</a></h3>${l.map((r, i) => `<a class="${i ? '' : 'top'}" href="#/p/${r.player.id}" aria-label="${full(r.player.id)}"><em class="num">${r.rank}</em>${badge(r.player, i ? '' : 'big')}${nick[r.player.id] ? `<span>${name(r.player.id)}</span>` : ''}<b class="num">${v(r)}</b></a>`).join('')}</div>`;
  }).join('');
  const t = s.team, facts = [['戰績', wl(s)], ['勝率', pct(s)], ['得分', s.rs], ['失分', s.ra], ['打擊率', fmtRate(avg(t))], ['上壘率', fmtRate(obp(t))], ['長打率', fmtRate(slg(t))], ['安打', t.h]];
  return `<header class="hero">${wrap(`<img class="crest" src="art/crest.webp" alt="West Bay 隊徽" width="720" height="718"><div class="hero-t"><h1>${team()}</h1><p>${year} 球季・${wl(s)}</p><p class="when">最近一場　${day(x.game.date)}</p></div><div class="last">${vs(x)}${lineScore(x)}<a class="go" href="#/g/${x.game.id}">看這場比賽</a></div>`)}</header>
    ${wrap(`<section>${sec('隊內排行', '全部成績', 'stats')}<div class="leads">${leads}</div></section>
    <section>${sec('球隊成績', '歷年', 'stats/team')}<dl class="facts">${facts.map(([n, v]) => `<div><dt>${n}</dt><dd class="num">${v}</dd></div>`).join('')}</dl></section>
    ${films(db.videos.filter((v) => v.year === year && (v.kind === 'season' || v.gameId)))}`)}`;
}
/* 成績：一張大表，點欄位排序；切換球員／球隊 */
let order = { k: 'avg', up: false };
function stats(what) {
  const isTeam = what === 'team', seg = `<div class="seg pick"><a href="#/stats" class="${isTeam ? '' : 'on'}">球員</a><a href="#/stats/team" class="${isTeam ? 'on' : ''}">球隊</a></div>`;
  if (isTeam) {
    const C = COLS.slice(1).filter(([h]) => h !== '得分');
    return band('成績', 'uniform') + wrap(`<div class="bar">${seg}</div>${st.years.length ? `<div class="scroll big"><table id="team"><tr><th>年</th><th>場</th><th>勝</th><th>敗</th><th>和</th><th>勝率</th><th>得分</th><th>失分</th>${heads(C)}</tr>${st.years.map((y) => { const s = st.seasons[y]; return `<tr><td><b>${y}</b></td><td>${s.w + s.l + s.t}</td><td>${s.w}</td><td>${s.l}</td><td>${s.t}</td><td>${pct(s)}</td><td>${s.rs}</td><td>${s.ra}</td>${cells(s.team, C)}</tr>`; }).join('')}</table></div>` : empty}`);
  }
  const rate = Object.values(KEY).includes(order.k), n = year === 'all' ? Object.values(st.seasons).reduce((t, s) => t + s.games, 0) : st.seasons[year]?.games || 0, col = COLS.find((c) => keyOf(c) === order.k);
  const all = Object.values(st.players).map((p) => ({ p: p.player, l: year === 'all' ? p.career : p.seasons[year] })).filter((r) => r.l?.pa), rows = all.filter((r) => !rate || r.l.pa >= minPA(n));
  rows.sort((a, b) => ((valOf(col, b.l) ?? -1) - (valOf(col, a.l) ?? -1)) * (order.up ? -1 : 1) || b.l.pa - a.l.pa || byNum(a.p, b.p));
  return band('成績', 'uniform') + wrap(`<div class="bar">${seg}${pickYear(true)}</div>${all.length ? `<div class="one"><div class="chips">${['avg', 'h', 'rbi', 'r', 'ops', 'hr', 'b2', 'b3', 'bb', 'k', 'obp', 'slg'].map((k) => `<button data-sort="${k}" class="${k === order.k ? 'on' : ''}">${COLS.find((c) => keyOf(c) === k)[0]}</button>`).join('')}</div>${rows.map((r) => { const v = valOf(col, r.l); return `<a href="#/p/${r.p.id}"><em class="num">${rows.findIndex((q) => valOf(col, q.l) === v) + 1}</em>${badge(r.p)}<span>${label(r.p.id)}</span><b class="num">${rate ? fmtRate(v) : v}</b></a>`; }).join('')}<h2>完整成績</h2><p class="tip">左右滑看全部欄位</p></div><div class="scroll big"><table id="stats"><tr><th>球員</th>${tableCols().map((c) => { const k = keyOf(c), on = k === order.k; return `<th class="${on ? 'on' : ''}" aria-sort="${on ? (order.up ? 'ascending' : 'descending') : 'none'}"><button data-sort="${k}">${c[0]}${on ? `<i>${order.up ? '▲' : '▼'}</i>` : ''}</button></th>`; }).join('')}</tr>
    ${rows.map((r) => `<tr><td><a href="#/p/${r.p.id}">${badge(r.p)}<b>${label(r.p.id)}</b></a></td>${tableCols().map((c) => `<td class="${keyOf(c) === order.k ? 'on' : ''}">${typeof c[1] === 'function' ? fmtRate(valOf(c, r.l)) : valOf(c, r.l)}</td>`).join('')}</tr>`).join('')}</table></div>
    <p class="tip">點欄位名稱可以排序。${rate && rows.length < all.length ? `比率類要滿 ${minPA(n)} 個打席才列入。` : ''}</p>${words()}` : empty}`);
}
/* 球員名單 */
function players() {
  const list = db.players.filter((p) => st.players[p.id].games.length).sort(byNum);
  return `${band('球員', 'jersey')}${wrap(`${list.length ? `<div class="roster">${list.map((p) => { const c = st.players[p.id].career; return `<a href="#/p/${p.id}">${badge(p, 'big')}<div><b>${label(p.id)}</b><span class="num">${c.g} 場・打擊率 ${fmtRate(avg(c))}</span></div>${ic('next')}</a>`; }).join('')}</div>` : empty}${pub ? '' : `<a class="to-list" href="index.html#/team">改球員名單${ic('next')}</a>`}`)}`;
}
/* 個人頁：橫幅、今年和生涯、球員卡、歷年、每場 */
const NOW = [['場', 'g'], ['打數', 'ab'], ['打擊率', avg], ['全壘打', 'hr'], ['打點', 'rbi'], ['得分', 'r'], ['OPS', ops]];
const LOG = COLS.slice(1, 12);
function player(id) {
  const p = st.players[id]; if (!p) return lost('players', '球員', '找不到這位球員。');
  const ys = Object.keys(p.seasons).sort().reverse(), c = p.career, star = !useDemo && p.player.num === STAR.num, y0 = ys[0];
  const pc = star ? card({ esc, name: nick[id], team: db.team.name, line: p.seasons[y0]?.pa ? p.seasons[y0] : null, year: y0, total: c.pa ? c : null, years: ys.filter((y) => p.seasons[y].pa).map((y) => ({ y, l: p.seasons[y] })) }) : '';
  const now = y0 ? `<div class="scroll now ${ys.length > 1 ? '' : 'solo'}"><h2>${y0} 球季</h2><table><tr><th>成績</th>${heads(NOW)}</tr><tr><td>${y0} 球季</td>${cells(p.seasons[y0], NOW)}</tr>${ys.length > 1 ? `<tr><td>生涯</td>${cells(c, NOW)}</tr>` : ''}</table></div>` : empty;
  return `<header class="who ${star ? 'shot' : ''}">${star ? `<img class="wide" src="private/banner-18.jpg" alt="" onerror="this.parentElement.classList.remove('shot');this.remove()">` : ''}${wrap(`${back('players', '球員')}<div class="who-in">${badge(p.player, 'huge')}<div><h1>${name(id)}</h1><p>${nick[id] ? `${num(id)} 號・` : ''}${team()}</p></div></div>`)}</header>
    ${wrap(`<div class="p-top">${now}${pc ? `<section class="p-card">${pc}</section>` : ''}${y0 ? `<section class="p-years">${sec('歷年成績')}<div class="scroll big"><table id="years"><tr><th>年</th>${heads()}</tr>${ys.map((y) => `<tr><td><b>${y}</b></td>${cells(p.seasons[y])}</tr>`).join('')}<tr class="total"><td>生涯</td>${cells(c)}</tr></table></div></section>` : ''}</div>
    ${y0 ? `<section class="p-log">${sec('每場紀錄')}<div class="scroll big"><table><tr><th>日期</th><th>對手</th><th>比分</th>${heads(LOG)}</tr>${p.games.map(({ game, s, out, line: l }) => `<tr><td><a href="#/g/${game.id}">${game.date.replaceAll('-', '/')}</a></td><td>${opp(game)}</td><td>${WLT[out]} ${s.score.us}：${s.score.them}</td>${cells(l, LOG)}</tr>`).join('')}</table></div></section>` : ''}
    ${films(db.videos.filter((v) => v.playerId === id).sort((a, b) => b.year - a.year))}`)}`;
}
/* 比賽：每場一列，比分、逐局、這場打得最好的人 */
const best = (stats) => Object.entries(stats).filter(([, l]) => l.h).sort(([, a], [, b]) => b.h - a.h || b.tb - a.tb || b.rbi - a.rbi).slice(0, 3)
  .map(([p, l]) => `<li><b>${tag(p)}</b><span>${[`${l.ab} 打數 ${l.h} 安打`, l.hr && `${l.hr} 全壘打`, l.rbi && `${l.rbi} 打點`].filter(Boolean).join('、')}</span></li>`).join('');
function games() {
  const row = (n, v, w) => `<p class="${w ? 'win' : ''}"><span>${n}</span><b class="num">${v}</b></p>`, gs = shown();
  const t = { w: 0, l: 0, t: 0, rs: 0, ra: 0 }; for (const y of year === 'all' ? st.years : [year]) for (const k in t) t[k] += st.seasons[y]?.[k] || 0;
  return wrap(`${title('比賽', pickYear(true)).replace('title', 'title near')}${gs.length ? `<p class="sum"><b>${year === 'all' ? '歷年' : `${year} 球季`}</b><span>${wl(t)}</span><span>得分 ${t.rs}</span><span>失分 ${t.ra}</span></p><div class="g-list">${gs.map(({ game: g, s, out }) => { const top = g.forfeit ? '' : best(s.stats), us = row(team(), s.score.us, out === 'W'), them = row(opp(g), s.score.them, out === 'L'); return `<a class="g-row" href="#/g/${g.id}"><div class="g-d"><span>${day(g.date)}</span><em class="wlt ${out || ''}">${g.forfeit ? '棄權判定・' : ''}${WLT[out] || ''}</em></div><div class="g-in"><div class="g-s">${g.first === 'us' ? us + them : them + us}</div>${lineScore({ game: g, s })}${top ? `<div class="g-top"><h3>本隊打得最好</h3><ol>${top}</ol></div>` : ''}</div><div class="g-go">看這場比賽${ic('next')}</div></a>`; }).join('')}</div>` : empty}`);
}
/* 單場：各局比分、兩隊打擊、逐打席 */
let half = 'us';
function game(id) {
  const x = st.games.find((g) => g.game.id === id); if (!x) return lost('games', '比賽', '找不到這場比賽，可能還沒按「結束比賽」。');
  const { game: g, s } = x, them = foe(id), BC = ['ab', 'r', 'h', 'rbi', 'bb', 'k'].map((k) => COLS.find((c) => c[1] === k)).concat([COLS[11], COLS[14]]), sum = (look) => { const t = {}; for (const l of Object.values(look)) for (const k in l) t[k] = (t[k] || 0) + l[k]; return t; };
  /** 二安、三安、全壘打寫在表格下面，跟大聯盟的打擊表一樣 */
  const extra = (list, name, look) => [['二壘安打', 'b2'], ['三壘安打', 'b3'], ['全壘打', 'hr']].map(([t, k]) => { const l = list.filter((p) => look[p][k]); return l.length ? `<p><b>${t}：</b>${l.map((p) => name(p) + (look[p][k] > 1 ? ` ${look[p][k]} 支` : '')).join('、')}</p>` : ''; }).join('');
  const box = (k, list, name, look, t) => `<div class="b-side ${k === (half === 'them' && them ? 'foe' : 'box') ? '' : 'off'}"><div class="scroll big"><table id="${k}"><tr><th>${t}</th>${heads(BC)}</tr>${list.map((p) => `<tr><td>${name(p)}</td>${cells(look[p], BC)}</tr>`).join('')}<tr class="total"><td>全隊</td>${cells(sum(look), BC)}</tr></table></div><div class="extra">${extra(list, name, look)}</div></div>`;
  const ids = [...new Set([...g.lineup, ...Object.keys(s.stats)])].filter((p) => s.stats[p]);
  const run = { us: 0, them: 0 }, who = (nm, p) => (nm === num ? tag(p) : /^\d/.test(nm(p)) ? `${nm(p)} 號` : nm(p));
  const plays = [...Array(inningsShown(g, s)).keys()].flatMap((i) => (g.first === 'us' ? ['us', 'them'] : ['them', 'us']).map((k) => {
    const from = k === 'us' ? s : them, nm = k === 'us' ? num : them?.num, got = (k === 'us' ? s.line.us : s.line.them)[i] || 0;
    const list = (from?.log || []).filter((e) => e.inn === i + 1 && ['PA', 'RUN'].includes(e.ev.t)); if (!list.length) { run[k] += got; return ''; }
    return `<div class="p-half"><h3>第 ${i + 1} 局・${k === 'us' ? team() : opp(g)}${got ? `<em>得 ${got} 分</em>` : ''}</h3><ol>${list.map((e) => { const n = e.scorers.length; run[k] += n; return `<li><b>${e.ev.t === 'PA' ? who(nm, e.ev.batter) : ''}</b><span>${e.ev.t === 'PA' ? RESULTS[e.res ?? e.ev.res].label : '跑者推進'}${n ? `，${e.scorers.map((p) => who(nm, p)).join('、')}回來得分` : ''}</span>${n ? `<em class="num">${run.us}：${run.them}</em>` : ''}</li>`; }).join('')}</ol></div>`;
  })).join('');
  return `<header class="hero board">${wrap(`<div class="b-top">${back('games', '比賽')}<span class="when">${day(g.date)}</span></div>${vs(x)}${lineScore(x)}`)}</header>
    ${g.forfeit ? '' : wrap(`<div class="g-cols"><section>${sec('打擊成績')}${them ? `<div class="seg pick"><button data-half="us" class="${half === 'us' ? 'on' : ''}">${team()}</button><button data-half="them" class="${half === 'them' ? 'on' : ''}">${opp(g)}</button></div>` : ''}<div class="boxes ${them ? 'both' : ''}">${box('box', ids, (p) => `<a href="#/p/${p}">${tag(p)}</a>`, s.stats, team())}${them ? box('foe', them.list.map((p) => p.id).filter((p) => them.stats[p]?.pa), (p) => who(them.num, p), them.stats, opp(g)) : ''}</div>${words()}</section>
    ${plays ? `<section>${sec('逐打席紀錄')}<div class="plays">${plays}</div></section>` : ''}</div>${films(db.videos.filter((v) => v.gameId === id))}`)}`;
}

function render() {
  let [a, b] = route(); a ||= 'home';
  if (a === 'n') { const p = db.players.find((x) => x.num === b); a = 'p'; b = p?.id; }  // 用背號當網址：#/n/18
  if (a === 'rank') a = 'stats';
  if (a === 'home' && year === 'all') year = yearsAll[0];
  const body = { home, stats: () => stats(b), players, p: () => player(b), games, g: () => game(b) }[a] || home;
  const links = tabs({ p: 'players', g: 'games' }[a] || a, 'site.html', !!pub);
  stopClips(); root.innerHTML = `${scores()}<div class="topbar"><div class="wrap"><a class="brand" href="#/"><img src="art/crest-s.webp" alt="" width="40" height="40">${team()}</a><nav>${links}</nav></div></div>${banner()}<main>${body()}</main><nav class="tabbar"><div>${links}</div></nav>`;
  const box = root.querySelector('.scroll.big'), on = box?.querySelector('th.on'); if (on && on.offsetLeft + on.offsetWidth > box.clientWidth) box.scrollLeft = on.offsetLeft + on.offsetWidth - box.clientWidth + 40;  // 正在排序的那一欄要看得到
  watchScroll();
}
/** 從首頁點某一項排行進來，成績表先照那一項排 */
const sortFromUrl = () => { const [a, b] = route(); if (['stats', 'rank'].includes(a) && COLS.some((c) => keyOf(c) === b)) order = { k: b, up: false }; };
document.addEventListener('click', (e) => {
  const c = e.target.closest?.('[data-play]'); if (c) return playClip(c);
  const s = e.target.closest?.('[data-sort]'), h = e.target.closest?.('[data-half]'); if (!s && !h) return;
  const left = document.querySelector('.scroll.big')?.scrollLeft || 0, chips = document.querySelector('.chips')?.scrollLeft || 0, y = scrollY;
  if (s) order = { k: s.dataset.sort, up: !s.closest('.chips') && order.k === s.dataset.sort && !order.up }; else half = h.dataset.half;
  render(); scrollTo(0, y); if (s) { if (!s.closest('.chips')) document.querySelector('.scroll.big').scrollLeft = left; document.querySelector('.chips').scrollLeft = chips; }
});
document.addEventListener('change', (e) => { if (e.target.matches('select[aria-label="年份"]')) { year = e.target.value; try { navigator.vibrate?.(8); } catch { /* 不支援就算了 */ } render(); } });
// 影片檔不在這台上就整塊收起來，不留一個壞掉的框
document.addEventListener('error', (e) => { if (e.target.matches?.('.clip :is(video, img)')) { const s = e.target.closest('section'); e.target.closest('.clip').remove(); if (!s.querySelector('.clip, .film')) s.remove(); } }, true);
addEventListener('hashchange', () => { sortFromUrl(); half = 'us'; render(); scrollTo(0, 0); });
// App 剛記的比賽會自己進來；資料變了就重畫整頁，停在原本的地方
if (mine && !pub && src !== 'demo') share.start({ get: () => mine, put(d) { store.save(d); mine = d; sessionStorage.setItem('y', scrollY); location.reload(); },
  done(r) { if (!waiting || r.changed) return; const el = document.querySelector('[data-wait]'); if (el) el.textContent = r.ok ? '還沒有打完的比賽。' : '紀錄暫時讀不到，連上後會自己出現。'; } });
// 分頁一直開著也要問有沒有新版（回到畫面、每 5 分鐘）；有新版時由 sw.js 叫這一頁重新載入
if (!pub && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then((r) => {
  const ask = () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); };
  document.addEventListener('visibilitychange', ask); setInterval(ask, 300000);
}).catch(() => {});
sortFromUrl(); render();
const y = sessionStorage.getItem('y'); if (y) { sessionStorage.removeItem('y'); scrollTo(0, +y); }
