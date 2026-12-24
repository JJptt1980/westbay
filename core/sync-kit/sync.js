// 和任一接頭（drive / nas）同步：讀雲端 → 合併 → 有差異才寫回；被別台搶先寫入就重讀重合併。
import { merge, sameData, parseSnapshot } from './core.js';

/**
 * @param remote createDrive() 或 createNas() 的結果
 * @param local 這台的快照
 * @param opt {file, app, schema, now, retries=3, keepDeletedDays}
 * @returns {snapshot, localChanged, remoteChanged}
 */
export async function syncWith(remote, local, { file, app, schema, now = Date.now(), retries = 3, keepDeletedDays } = {}) {
  for (let i = 0; ; i++) {
    const got = await remote.get(file);
    if (!got) {
      try { await remote.put(file, local, { mustNotExist: true }); return { snapshot: local, localChanged: false, remoteChanged: true }; }
      catch (e) { if (e.name === 'RemoteChangedError' && i < retries) continue; throw e; }
    }
    const theirs = parseSnapshot(got.data, { app, schema });
    const { snapshot } = merge(local, theirs, now, { keepDeletedDays });
    const localChanged = !sameData(snapshot, local);
    const remoteChanged = !sameData(snapshot, theirs);
    if (remoteChanged) {
      try { await remote.put(file, snapshot, { version: got.version }); }
      catch (e) { if (e.name === 'RemoteChangedError' && i < retries) continue; throw e; }
    }
    return { snapshot, localChanged, remoteChanged };
  }
}
