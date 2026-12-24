// NAS WebDAV 接頭（抄 password-book lib/core/webdav.dart 的防互蓋寫法）：
// 讀檔記下 ETag，寫檔帶 If-Match；第一次上傳帶 If-None-Match:*；NAS 回 412 代表被別台改過。
import { RemoteAuthError, RemoteChangedError } from './drive.js';

const b64 = (s) => (typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'));

export function createNas({ folderUrl, user, password, fetch: f = globalThis.fetch, timeoutMs = 10000 } = {}) {
  const folder = folderUrl.endsWith('/') ? folderUrl : folderUrl + '/';
  const auth = { Authorization: 'Basic ' + b64(user + ':' + password) };
  const url = (name) => folder + encodeURIComponent(name);

  async function req(name, opt = {}) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const t = ctl && setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await f(url(name), { ...opt, headers: { ...auth, ...(opt.headers || {}) }, ...(ctl ? { signal: ctl.signal } : {}) });
      if (r.status === 401) throw new RemoteAuthError('NAS 帳號或密碼不對');
      if (r.status === 403) throw new Error('這個帳號沒有權限寫這個資料夾');
      if (r.status === 412) throw new RemoteChangedError('NAS 上的檔案剛被別台裝置改過');
      return r;
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('連不上 NAS（逾時）');
      throw e;
    } finally { if (t) clearTimeout(t); }
  }
  const check = (r) => { if (r.status >= 400) throw new Error('NAS 回應錯誤（' + r.status + '）'); };

  return {
    kind: 'nas',
    async get(name) {
      const r = await req(name, { method: 'GET' });
      if (r.status === 404) return null;
      check(r);
      return { data: JSON.parse(await r.text()), version: r.headers?.get?.('etag') || null };
    },
    async put(name, data, { version, mustNotExist } = {}) {
      const headers = { 'Content-Type': 'application/json' };
      if (version) headers['If-Match'] = version;
      if (mustNotExist) headers['If-None-Match'] = '*';
      check(await req(name, { method: 'PUT', headers, body: JSON.stringify(data) }));
    },
    /** 測試連線（設定頁「測試」按鈕） */
    async test() { const r = await req('.sync-kit-test', { method: 'HEAD' }); if (r.status !== 404) check(r); },
  };
}
