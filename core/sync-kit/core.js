// sync-kit 共用核心：純函式，不碰網路與 DOM。Node 18+ 與瀏覽器皆可用。

const DAY = 86400000;

/** 格式錯誤（訊息給使用者看） */
export class SyncFormatError extends Error {
  constructor(message) { super(message); this.name = 'SyncFormatError'; }
}

const clone = (o) => JSON.parse(JSON.stringify(o));

/** 比對 beforeIds 與現在，消失的 id 記進 deleted[id]=now */
export function recordDeletes(snapshot, beforeIds, now) {
  const out = clone(snapshot);
  out.deleted = out.deleted || {};
  for (const [name, ids] of Object.entries(beforeIds || {})) {
    const nowIds = new Set((out.collections?.[name] || []).map((r) => r.id));
    for (const id of ids) if (!nowIds.has(id)) out.deleted[id] = now;
  }
  return out;
}

/** 依 id 合併兩份快照；回傳相對於 a 的變動筆數 */
export function merge(a, b, now, { keepDeletedDays = 30 } = {}) {
  // 刪除紀錄：取聯集，同 id 取較晚時間
  const deleted = { ...(a.deleted || {}) };
  for (const [id, t] of Object.entries(b.deleted || {})) {
    if (!(id in deleted) || t > deleted[id]) deleted[id] = t;
  }
  const names = new Set([...Object.keys(a.collections || {}), ...Object.keys(b.collections || {})]);
  const collections = {};
  let added = 0, updated = 0, removed = 0;
  for (const name of names) {
    const listA = a.collections?.[name] || [];
    const listB = b.collections?.[name] || [];
    const mapA = new Map(listA.map((r) => [r.id, r]));
    const map = new Map(mapA);
    for (const r of listB) {
      const cur = map.get(r.id);
      if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) map.set(r.id, r);
    }
    const result = [];
    for (const [id, r] of map) {
      if (id in deleted) {
        // 記錄比刪除時間晚 → 刪後又新增，保留並移除刪除紀錄
        if ((r.updatedAt || 0) > deleted[id]) delete deleted[id];
        else continue;
      }
      result.push(clone(r));
    }
    for (const r of result) {
      const old = mapA.get(r.id);
      if (!old) added++;
      else if (JSON.stringify(old) !== JSON.stringify(r)) updated++;
    }
    const ids = new Set(result.map((r) => r.id));
    for (const id of mapA.keys()) if (!ids.has(id)) removed++;
    collections[name] = result;
  }
  // 清掉過期的刪除紀錄
  const limit = now - keepDeletedDays * DAY;
  for (const [id, t] of Object.entries(deleted)) if (t < limit) delete deleted[id];
  const tsA = a.ts || 0, tsB = b.ts || 0;
  const snapshot = { ...clone(a), ts: Math.max(tsA, tsB), collections, deleted };
  const meta = tsB > tsA ? b.meta : a.meta;
  if (meta !== undefined) snapshot.meta = clone(meta); else delete snapshot.meta;
  return { snapshot, added, updated, removed };
}

/** 還原用：只新增 local 沒有的 id，不覆蓋、不刪除、不引入 incoming 的 deleted */
export function addOnly(local, incoming, now) {
  const out = clone(local);
  out.collections = out.collections || {};
  let added = 0;
  for (const [name, list] of Object.entries(incoming.collections || {})) {
    const target = out.collections[name] || (out.collections[name] = []);
    const ids = new Set(target.map((r) => r.id));
    for (const r of list) {
      if (!ids.has(r.id)) { target.push(clone(r)); ids.add(r.id); added++; }
    }
  }
  if (added) out.ts = Math.max(out.ts || 0, now);
  return { snapshot: out, added };
}

const norm = (s) => {
  const c = {};
  for (const name of Object.keys(s.collections || {}).sort()) {
    c[name] = [...s.collections[name]].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)).map(sortKeys);
  }
  return JSON.stringify({ c, d: sortKeys(s.deleted || {}) });
};
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = sortKeys(v[k]);
    return o;
  }
  return v;
}

/** 不看 ts，比較 collections 與 deleted（順序無關） */
export function sameData(a, b) { return norm(a) === norm(b); }

/** 是否該提醒備份 */
export function needsBackupReminder(lastBackupAt, lastChangeAt, now, days) {
  if (!(days > 0)) return false;
  if (!lastChangeAt) return false;
  if (lastBackupAt && lastChangeAt <= lastBackupAt) return false;
  const since = lastBackupAt || lastChangeAt;
  return now - since > days * DAY;
}

/** 驗證快照格式；缺 updatedAt 補 0 */
export function parseSnapshot(obj, { app, schema } = {}) {
  if (!obj || typeof obj !== 'object') throw new SyncFormatError('備份檔格式不正確，無法讀取。');
  if (app !== undefined && obj.app !== app) throw new SyncFormatError(`這份備份屬於「${obj.app ?? '未知'}」，不是這個 App 的資料。`);
  if (schema !== undefined && (obj.schema || 0) > schema) throw new SyncFormatError('這份備份來自較新版本的 App，請先更新 App 再還原。');
  const cols = obj.collections;
  if (!cols || typeof cols !== 'object' || Array.isArray(cols)) throw new SyncFormatError('備份檔缺少資料內容。');
  const out = clone(obj);
  for (const [name, list] of Object.entries(out.collections)) {
    if (!Array.isArray(list)) throw new SyncFormatError(`備份檔中的「${name}」格式不正確。`);
    for (const r of list) {
      if (!r || typeof r !== 'object' || r.id === undefined || r.id === null || r.id === '') throw new SyncFormatError(`備份檔中的「${name}」有一筆資料缺少編號。`);
      if (typeof r.updatedAt !== 'number') r.updatedAt = 0;
    }
  }
  out.deleted = out.deleted && typeof out.deleted === 'object' ? out.deleted : {};
  return out;
}
