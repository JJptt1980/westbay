// App 和網站看同一份紀錄。合併和防互蓋用同步工具（core/sync-kit/，從 ~/Projects/sync-kit 抄來，不要在這裡改）。
// 存檔格式不變：每一筆「什麼時候改的、刪了誰」另外記在 team-stats.sync，不塞進備份檔。
import { merge, parseSnapshot, sameData } from './sync-kit/core.js';
import { createNas } from './sync-kit/nas.js';
import { syncWith } from './sync-kit/sync.js';
import * as store from './store.js';

const SIDE = 'team-stats.sync', APP = 'team-stats', NEVER = 36500, OPT = { app: APP, schema: 1, keepDeletedDays: NEVER };
const text = (x) => JSON.stringify(x);
const hash = (s) => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
const readSide = (s) => { try { const x = JSON.parse(s.getItem(SIDE)); if (x?.seen && x.deleted) return x; } catch { /* 沒有或壞了就重記 */ } return { seen: {}, deleted: {}, at: 0 }; };
const rows = (db) => ({ games: db.games, players: db.players, videos: db.videos, team: [{ id: 'team', name: db.team.name }] });

/** 把現在的存檔變成同步用的樣子，順便記下哪幾筆剛改過、刪掉了誰 */
export function snapshot(db, side, now) {
  const seen = {}, deleted = { ...side.deleted }, collections = {}, first = !Object.keys(side.seen).length;
  for (const [name, list] of Object.entries(rows(db))) collections[name] = list.map((x) => {
    const h = hash(text(x)), old = side.seen[x.id];
    // 第一次同步：比賽有自己的時間，隊名沒改過就讓別台的贏，其他算 1
    const t = old?.h === h ? old.t : first ? (name === 'games' ? x.updatedAt || 1 : name === 'team' && x.name === '我們' ? 0 : 1) : now;
    seen[x.id] = { h, t }; delete deleted[x.id]; return { id: x.id, updatedAt: t, data: x };
  });
  for (const id of Object.keys(side.seen)) if (!seen[id]) deleted[id] = now;
  return { snap: { app: APP, schema: 1, ts: now, collections, deleted }, side: { ...side, seen, deleted } };
}

/** 每台第一次打開都會自己放一批背號，同一個背號會有兩個編號：留有上過場的那個，都有就留編號小的，比賽裡跟著換 */
export function oneEach(snap) {
  const c = snap.collections, played = text((c.games || []).map((g) => g.data)) + text((c.videos || []).map((v) => v.data)), swap = [], keep = new Map();
  const better = (a, b) => (played.includes(text(b.id)) - played.includes(text(a.id))) || (b.data.active - a.data.active) || (a.id < b.id ? -1 : 1);
  for (const p of [...(c.players || [])].sort(better)) { const k = keep.get(p.data.num); if (!k) keep.set(p.data.num, p); else if (k.data.active && p.data.active) swap.push([p, k]); }
  if (!swap.length) return snap;
  const up = (r) => ({ ...r, updatedAt: r.updatedAt + 1 });   // 改過的要比別台那份新，不然兩邊會一直互相蓋
  const gone = new Set(swap.map(([p]) => p.id)), fix = (r) => { let s = text(r); for (const [p, k] of swap) s = s.split(text(p.id)).join(text(k.id)); return s === text(r) ? r : up(JSON.parse(s)); };
  const nick = new Map(swap.filter(([p, k]) => p.data.nick && !k.data.nick).map(([p, k]) => [k.id, p.data.nick]));
  return { ...snap, collections: { ...c, games: (c.games || []).map(fix), videos: (c.videos || []).map(fix), players: c.players.filter((p) => !gone.has(p.id)).map((p) => (nick.has(p.id) ? up({ ...p, data: { ...p.data, nick: nick.get(p.id) } }) : p)) } };
}

const toDB = (snap, db) => { const l = (k) => (snap.collections[k] || []).map((x) => x.data); return store.validate({ ...db, games: l('games'), players: l('players'), videos: l('videos'), team: { ...db.team, name: l('team')[0]?.name || db.team.name } }); };
const sideOf = (snap, at) => ({ seen: Object.fromEntries(Object.values(snap.collections).flat().map((x) => [x.id, { h: hash(text(x.data)), t: x.updatedAt }])), deleted: snap.deleted, at });

/** remote：同步工具的接頭；get()：現在的存檔；put(db)：換上合併好的，回 false＝現在不方便換（正在記），下次再來
 *  回傳 { changed, at }；連不到會丟錯誤，由叫的人安靜處理 */
export async function run(remote, file, get, put, storage = localStorage, clock = Date.now) {
  let s = snapshot(get(), readSide(storage), clock()); storage.setItem(SIDE, text(s.side));
  const tidy = { get: (f) => remote.get(f), put: (f, d, o) => remote.put(f, oneEach(d), o) };
  const got = await syncWith(tidy, s.snap, { file, now: clock(), ...OPT });
  // 等網路的時候可能又記了幾筆：拿最新的存檔再合一次，才不會蓋掉
  s = snapshot(get(), readSide(storage), clock());
  const all = oneEach(merge(s.snap, parseSnapshot(got.snapshot, OPT), clock(), { keepDeletedDays: NEVER }).snapshot), at = clock();
  if (sameData(all, s.snap)) { storage.setItem(SIDE, text({ ...s.side, at })); return { changed: false, at }; }
  // 只有時間記號不一樣、內容一樣：不用換，畫面才不會一直重新載入
  const next = toDB(all, get()); if (text(next) === text(get())) { storage.setItem(SIDE, text(sideOf(all, at))); return { changed: false, at }; }
  if (put(next) === false) return { changed: false, waiting: true, at };
  storage.setItem(SIDE, text(sideOf(all, at))); return { changed: true, at };
}

export const lastAt = (storage = localStorage) => readSide(storage).at || 0;
/** 哪裡可以同步：手機 App 由外殼告訴我們；網頁只有自己家的那兩個網址。其他地方（測試、以後公開的網站）不同步 */
export function where() {
  const u = globalThis.TeamStatsApp?.syncUrl?.(); if (u) return u;
  if (['5190', '8444'].includes(location.port)) return new URL('sync/team.json', location.href).href;
  try { return localStorage.getItem('team-stats.sync-test'); } catch { return null; }
}
/** 開著的時候自己同步：一打開、改完 1.5 秒、回到畫面、網路回來、每 20 秒看一次 */
export function start({ get, put, done = () => {} }) {
  const u = where(); if (!u) return { poke() {}, on: false };
  const cut = u.lastIndexOf('/') + 1, remote = createNas({ folderUrl: u.slice(0, cut), user: 'team', password: '', timeoutMs: 8000 }), file = u.slice(cut);
  let busy = false, again = false, t;
  const go = async () => {
    if (busy) { again = true; return; } busy = true;
    try { done({ ok: true, ...await run(remote, file, get, put) }); } catch (e) { done({ ok: false, error: e.message, at: lastAt() }); }
    busy = false; if (again) { again = false; go(); }
  };
  const poke = () => { clearTimeout(t); t = setTimeout(go, 1500); };
  addEventListener('online', go); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') go(); });
  setInterval(() => { if (document.visibilityState === 'visible') go(); }, 20000); go();
  return { poke, now: go, on: true };
}
