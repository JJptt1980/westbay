// Google Drive 接頭（drive.appdata，抄 metapulse/js/drive.js 的讀寫部分）。
// 只管讀寫檔案；登入（GIS 權杖）由 App 自己做，透過 getToken() 交進來。
// 介面與 nas.js 相同：get(name) → {data, version}|null；put(name, data, {version, mustNotExist})。

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

export class RemoteAuthError extends Error { constructor(m = 'Google Drive 需要重新登入') { super(m); this.name = 'RemoteAuthError'; } }
export class RemoteChangedError extends Error { constructor(m = '雲端檔案剛被別台裝置改過') { super(m); this.name = 'RemoteChangedError'; } }

export function createDrive({ getToken, fetch: f = globalThis.fetch } = {}) {
  const ids = new Map(); // 檔名 → Drive 檔案 id

  async function gfetch(url, opt = {}) {
    const tok = await getToken();
    if (!tok) throw new RemoteAuthError();
    const r = await f(url, { ...opt, headers: { Authorization: 'Bearer ' + tok, ...(opt.headers || {}) } });
    if (r.status === 401) throw new RemoteAuthError();
    if (r.status === 412) throw new RemoteChangedError();
    if (!r.ok) throw new Error('Google Drive 回應錯誤（' + r.status + '）');
    return r;
  }
  async function find(name) {
    if (ids.has(name)) return ids.get(name);
    const q = encodeURIComponent("name='" + name.replace(/'/g, "\\'") + "'");
    const j = await (await gfetch(API + '?spaces=appDataFolder&fields=files(id,modifiedTime)&q=' + q)).json();
    const id = j.files && j.files[0] ? j.files[0].id : null;
    if (id) ids.set(name, id);
    return id;
  }

  return {
    kind: 'drive',
    /** 讀檔；不存在回 null。version 用 Drive 的 ETag（可能沒有） */
    async get(name) {
      const id = await find(name);
      if (!id) return null;
      const r = await gfetch(API + '/' + id + '?alt=media');
      return { data: await r.json(), version: r.headers?.get?.('etag') || null };
    },
    /** 寫檔；有 version 時帶 If-Match，被別台改過丟 RemoteChangedError */
    async put(name, data, { version } = {}) {
      const body = JSON.stringify(data);
      const id = await find(name);
      if (id) {
        const headers = { 'Content-Type': 'application/json' };
        if (version) headers['If-Match'] = version;
        await gfetch(UPLOAD + '/' + id + '?uploadType=media', { method: 'PATCH', headers, body });
        return;
      }
      const bd = 'sk' + Date.now();
      const multi = '--' + bd + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name, parents: ['appDataFolder'] })
        + '\r\n--' + bd + '\r\nContent-Type: application/json\r\n\r\n' + body + '\r\n--' + bd + '--';
      const r = await gfetch(UPLOAD + '?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + bd }, body: multi });
      ids.set(name, (await r.json()).id);
    },
    /** 忘記檔案 id 快取（換帳號、中斷連線時用） */
    forget() { ids.clear(); },
  };
}
