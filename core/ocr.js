// 照片轉文字：整個在手機上做，照片和名字都不會傳出去。
// 用 Tesseract（Apache-2.0）和官方繁體中文字庫，檔案放在 ocr/。
const dir = new URL('../ocr/', import.meta.url).href;
export const FILES = ['tesseract.esm.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'chi_tra.traineddata.gz'].map((f) => dir + f);

/** 有網路時先存好，到球場沒網路也能用（sw.js 會收進 team-ocr） */
export async function warm() {
  if (!navigator.serviceWorker?.controller || !navigator.onLine) return;
  for (const f of FILES) if (!(await caches.match(f))) await fetch(f).then((r) => r.arrayBuffer()).catch(() => {});
}

/** 縮到好認的大小、轉灰階、深色截圖反白、拉開對比 */
async function prepare(file) {
  const img = await createImageBitmap(file), k = Math.min(3, 1800 / Math.max(img.width, 1), 3000 / Math.max(img.height, 1));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); img.close();
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, hist = new Uint32Array(256); let sum = 0;
  for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 | 0; p[i] = g; hist[g]++; sum += g; }
  const n = p.length / 4, inv = sum / n < 115, at = (q) => { let s = 0; for (let v = 0; v < 256; v++) { s += hist[v]; if (s >= n * q) return v; } return 255; };
  const lo = at(0.01), span = Math.max(30, at(0.99) - lo);
  for (let i = 0; i < p.length; i += 4) { let g = Math.max(0, Math.min(255, (p[i] - lo) / span * 255)); if (inv) g = 255 - g; p[i] = p[i + 1] = p[i + 2] = g; p[i + 3] = 255; }
  eraseLines(p, c.width, c.height); x.putImageData(d, 0, 0); return c;
}

/** 表格的格線會害字認不出來：很長的一直線就擦掉 */
function eraseLines(p, w, h) {
  const dark = (i) => p[i * 4] < 150, wipe = [];
  const scan = (outer, inner, at, min) => { for (let a = 0; a < outer; a++) for (let b = 0, from = -1; b <= inner; b++) { if (b < inner && dark(at(a, b))) { if (from < 0) from = b; } else { if (from >= 0 && b - from > min) for (let k = from; k < b; k++) wipe.push(at(a, k)); from = -1; } } };
  scan(h, w, (y, x) => y * w + x, w * 0.2); scan(w, h, (x, y) => y * w + x, h * 0.15);
  if (wipe.length > w * h * 0.15) return;                            // 擦太多就是整片深色，不是格線
  for (const i of wipe) for (const j of [i, i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < w * h) p[j * 4] = p[j * 4 + 1] = p[j * 4 + 2] = 255;
}

const CJK = '\\u3400-\\u9fff';
/** 辨認出來的中文字中間會多空白，表格線會變成直線符號 */
export const tidy = (t) => t.normalize('NFKC').split('\n').map((l) => l.replace(/[|_「」『』\[\]{}]/g, ' ').replace(new RegExp(`(?<=[${CJK}]) +(?=[${CJK}])`, 'g'), '').replace(/ {2,}/g, ' ').trim()).filter((l) => /[\d\u3400-\u9fff]/.test(l)).join('\n');

/** 回傳幾種排版假設各自讀到的文字，由呼叫的人挑認得最多人的那份 */
export async function readPhoto(file, onProgress = () => {}) {
  const canvas = await prepare(file), T = await import(FILES[0]), { createWorker } = T.default || T;
  const w = await createWorker('chi_tra', 1, { workerPath: FILES[1], corePath: FILES[2], langPath: dir.replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none', logger: (m) => { if (m.status === 'recognizing text') onProgress(m.progress); } });
  try {
    const out = [];
    for (const mode of ['6', '4']) { await w.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: '1' }); out.push(tidy((await w.recognize(canvas)).data.text)); }
    return out;
  } finally { await w.terminate(); }
}
