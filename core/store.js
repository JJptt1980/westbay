// 資料存取：全部存在這支手機，沒有網路也能用。格式說明在 docs/資料格式.md
export const KEY = 'team-stats.v1';
const UNDO = 'team-stats.undo';
const BROKEN = 'team-stats.broken-';   // 讀不出來的存檔另存在這裡，後面接時間，只增加、不蓋掉
export const FORMAT = 'team-stats', VERSION = 1;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const emptyDB = () => ({ format: FORMAT, v: VERSION, team: { name: '我們' }, players: [], games: [], videos: [], lastBackup: null });

/** 檢查是不是我們的資料。有問題丟出白話錯誤 */
export function validate(db) {
  if (!db || db.format !== FORMAT) throw new Error('這不是球隊成績的備份檔');
  if (db.v > VERSION) throw new Error('這份備份是新版 App 存的，請先更新 App');
  for (const k of ['players', 'games', 'videos']) if (!Array.isArray(db[k])) throw new Error('備份檔不完整');
  const ids = new Set(db.players.map((p) => p.id));
  for (const g of db.games) {
    if (!g.id || !/^\d{4}-\d{2}-\d{2}$/.test(g.date) || !Array.isArray(g.events) || !Array.isArray(g.lineup) || !g.lineup.length) throw new Error('備份檔裡有一場比賽不完整');
    const used = [...g.lineup, ...g.events.flatMap((e) => [e.batter, e.in, e.out]).filter(Boolean)];
    if (used.some((p) => !ids.has(p))) throw new Error('備份檔裡有比賽用到不在名單上的球員');
    if (g.oppEvents) {                                      // 對手逐打席（12-23 加的，可以沒有）
      const opp = new Set((g.oppLineup || []).map((p) => p.id));
      if (!Array.isArray(g.oppEvents) || g.oppEvents.flatMap((e) => [e.batter, e.in, e.out]).filter(Boolean).some((p) => !opp.has(p))) throw new Error('備份檔裡有一場比賽的對手紀錄不完整');
    }
  }
  return db;
}

export function load(storage = localStorage) {
  const raw = storage.getItem(KEY);
  if (!raw) return emptyDB();
  return validate(JSON.parse(raw)); // 壞掉就讓畫面講清楚，不可以默默給空的蓋掉舊資料
}
/** 存檔讀不出來時：先把壞檔原封不動另存，再挑出還讀得到的比賽。這裡不動原本的存檔，也不會丟錯誤。
 *  saved：另存成功的名稱（沒有就不可以往下走）；db：救得回來的；lost：救不回來幾場（null＝不知道） */
export function rescue(storage = localStorage) {
  const r = { raw: null, saved: null, newer: false, db: emptyDB(), lost: null };
  try { r.raw = storage.getItem(KEY); } catch { return r; }
  if (!r.raw) return r;
  let d = null; try { d = JSON.parse(r.raw); } catch { /* 整份都讀不懂 */ }
  if (d?.format === FORMAT && d.v > VERSION) { r.newer = true; return r; }   // 沒有壞，只是 App 太舊
  try {
    r.saved = brokenKeys(storage).find((k) => storage.getItem(k) === r.raw) || null;
    if (!r.saved) {
      let t = Date.now(); while (storage.getItem(BROKEN + t) !== null) t++;
      storage.setItem(BROKEN + t, r.raw);
      if (storage.getItem(BROKEN + t) === r.raw) r.saved = BROKEN + t;
    }
  } catch { r.saved = null; }
  if (d?.format !== FORMAT) return r;
  const good = (part) => { try { validate({ ...emptyDB(), players: r.db.players, ...part }); return true; } catch { return false; } };
  const list = (x) => (Array.isArray(x) ? x : []);
  if (typeof d.team?.name === 'string') r.db.team = d.team;
  r.db.players = list(d.players).filter((p) => p && typeof p.id === 'string' && typeof p.num === 'string');
  r.db.videos = list(d.videos).filter((v) => v && typeof v === 'object');
  r.db.games = list(d.games).filter((g) => good({ games: [g] }));
  if (Array.isArray(d.games)) r.lost = d.games.length - r.db.games.length;
  return r;
}
/** 另存起來的壞檔，舊到新 */
export function brokenKeys(storage = localStorage) {
  const out = []; for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k.startsWith(BROKEN)) out.push(k); }
  return out.sort();
}
export function save(db, storage = localStorage) {
  const raw = JSON.stringify(db); storage.setItem(KEY, raw);
  if (!globalThis.indexedDB || storage !== globalThis.localStorage) return;
  const n = (+storage.getItem(SEQ) || 0) + 1; storage.setItem(SEQ, n);
  mirror({ n, raw, undo: storage.getItem(UNDO) });
}

/* localStorage 不會每一筆都馬上寫進手機：12-24 Y21 實測，連記 12 筆後 Chrome 突然被關掉，重開剩 0 筆（先回桌面再關就都在）。
   所以每次存檔另外放一份保證寫好的副本，開 App 時誰的號碼大就用誰。格式一模一樣，不影響備份檔。 */
const SEQ = 'team-stats.seq';
let conn, next, busy;
const idb = () => (conn ||= new Promise((ok, no) => {
  const r = indexedDB.open('team-stats', 1); r.onupgradeneeded = () => r.result.createObjectStore('copy');
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); conn = null; }; ok(r.result); }; r.onerror = () => { conn = null; no(r.error); };
}));
/** 一次寫一份；寫的時候又有新的，只寫最新那份 */
async function mirror(copy) {
  next = copy; if (busy) return; busy = true;
  try {
    while (next) {
      const c = next; next = null; const d = await idb();
      await new Promise((ok, no) => { const t = d.transaction('copy', 'readwrite', { durability: 'strict' }); t.objectStore('copy').put(c, 'last'); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
    }
  } catch { /* 副本放不進去，原本的存檔還在 */ } finally { busy = false; }
}
/** 開 App 先跑：副本比較新就接回來。回傳有沒有接回東西 */
export async function recover(storage = localStorage) {
  if (!globalThis.indexedDB) return false;
  const read = async () => { const d = await idb(); return new Promise((ok, no) => { const r = d.transaction('copy').objectStore('copy').get('last'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  try {
    const c = await Promise.race([read(), new Promise((ok) => setTimeout(ok, 1500))]);
    if (!newer(c, storage)) return false;
    storage.setItem(KEY, c.raw); if (c.undo) storage.setItem(UNDO, c.undo); else storage.removeItem(UNDO); storage.setItem(SEQ, c.n); return true;
  } catch { return false; }
}
export function newer(c, storage) {
  if (!c || !(c.n > (+storage.getItem(SEQ) || 0)) || c.raw === storage.getItem(KEY)) return false;
  try { validate(JSON.parse(c.raw)); return true; } catch { return false; }
}

/** 復原：動手前先存一份那場比賽，最多 30 步，關掉重開還在 */
export function pushUndo(game, storage = localStorage) {
  const u = readUndo(storage);
  const steps = u.id === game.id ? u.steps : [];
  steps.push(JSON.stringify(game));
  storage.setItem(UNDO, JSON.stringify({ id: game.id, steps: steps.slice(-30) }));
}
export function popUndo(gameId, storage = localStorage) {
  const u = readUndo(storage);
  if (u.id !== gameId || !u.steps.length) return null;
  let g = null; try { g = JSON.parse(u.steps.pop()); } catch { /* 這一步壞了 */ }
  storage.setItem(UNDO, JSON.stringify(u));                 // 壞的那一步丟掉，下次按才不會又卡在同一步
  return g?.id === gameId && Array.isArray(g.events) && Array.isArray(g.lineup) ? g : null;
}
export const undoCount = (gameId, storage = localStorage) => { const u = readUndo(storage); return u.id === gameId ? u.steps.length : 0; };
function readUndo(storage) {
  try { const u = JSON.parse(storage.getItem(UNDO)); if (Array.isArray(u?.steps)) return u; } catch { /* 壞了就當沒有 */ }
  return { id: null, steps: [] };
}

/** 匯入時合併：同一場留比較新的，不會刪掉手機上原有的比賽。回傳新的資料，不改原本的 */
export function merge(mine, theirs) {
  const pick = (a, b, newer) => {
    const m = new Map(a.map((x) => [x.id, x]));
    let added = 0, updated = 0;
    for (const x of b) {
      const old = m.get(x.id);
      if (!old) { m.set(x.id, x); added++; } else if (newer(x, old)) { m.set(x.id, x); updated++; }
    }
    return { list: [...m.values()], added, updated };
  };
  const g = pick(mine.games, theirs.games, (n, o) => (n.updatedAt || 0) > (o.updatedAt || 0));
  // 還沒用過的背號跟備份裡同號，就用備份那一個，不然新手機還原後會變成兩份
  const used = new Set([...mine.games.flatMap((x) => [...x.lineup, ...x.events.flatMap((e) => [e.batter, e.in, e.out])]), ...mine.videos.map((v) => v.playerId)]);
  const theirNums = new Set(theirs.players.map((x) => x.num)), theirIds = new Set(theirs.players.map((x) => x.id));
  const p = pick(mine.players.filter((x) => used.has(x.id) || theirIds.has(x.id) || !theirNums.has(x.num)), theirs.players, () => false);
  const v = pick(mine.videos, theirs.videos, () => false);
  const team = mine.games.length ? mine.team : theirs.team;
  return { db: { ...mine, team, games: g.list, players: p.list, videos: v.list }, added: g.added, updated: g.updated };
}

/** 要放上網站的版本：拿掉暱稱、地點、影片檔名、打席時間，只留背號 */
export function toPublic(db) {
  return {
    format: FORMAT, v: VERSION, public: true, demo: !!db.demo, team: { name: db.team.name },
    players: db.players.map(({ id, num }) => ({ id, num })),
    videos: db.videos.filter((v) => v.url && v.public),
    games: db.games.filter((g) => g.endedAt).map((g) => ({
      id: g.id, demo: !!g.demo, date: g.date, startedAt: 0, endedAt: 1, opponent: g.opponent, first: g.first, innings: g.innings, ...(g.forfeit ? { forfeit: g.forfeit } : {}),
      lineup: g.lineup, opp: g.opp, events: g.events.map(({ at, ...e }) => e),
    })),
  };
}
