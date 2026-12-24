// Text reading with Tesseract, on the device. The language data ships with the app.
import { readTable, mergeTables } from './labelParse'

let loading = null

async function getWorker() {
  loading ??= (async () => {
    const [{ createWorker }, worker, core] = await Promise.all([
      import('tesseract.js').then((m) => (m.createWorker ? m : m.default)),
      import('tesseract.js/dist/worker.min.js?url'),
      import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
    ])
    const abs = (u) => new URL(u, document.baseURI).href
    const w = await createWorker('eng', 1, { workerPath: abs(worker.default), corePath: abs(core.default), langPath: abs(`${import.meta.env.BASE_URL}ocr`), gzip: false, workerBlobURL: false })
    await w.setParameters({ preserve_interword_spaces: '1' })
    return w
  })().catch((e) => {
    loading = null
    throw e
  })
  return loading
}

async function toCanvas(src, width) {
  const img = await new Promise((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = () => rej(new Error('unreadable image'))
    i.src = src
  })
  const k = Math.min(3, width / img.naturalWidth)
  const c = document.createElement('canvas')
  c.width = Math.round(img.naturalWidth * k)
  c.height = Math.round(img.naturalHeight * k)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0, c.width, c.height)
  return c
}

function greyOf(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  const y = new Float32Array(c.width * c.height)
  for (let i = 0; i < y.length; i++) y[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]
  return y
}

function paint(y, w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  const d = g.createImageData(w, h)
  for (let i = 0; i < y.length; i++) {
    d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = y[i]
    d.data[i * 4 + 3] = 255
  }
  g.putImageData(d, 0, 0)
  return c
}

// Whole-image contrast stretch: best for flat, evenly lit labels.
export function stretched(y, w, h) {
  const hist = new Uint32Array(256)
  for (const v of y) hist[Math.round(v)]++
  let lo = 0
  let hi = 255
  for (let s = 0; lo < 255 && (s += hist[lo]) < y.length * 0.02; ) lo++
  for (let s = 0; hi > 0 && (s += hist[hi]) < y.length * 0.02; ) hi--
  const range = Math.max(30, hi - lo)
  return paint(y.map((v) => Math.max(0, Math.min(255, ((v - lo) / range) * 255))), w, h)
}

// Each pixel relative to its neighbourhood: removes shadows, glare and creases on shiny packs.
export function flattened(y, w, h) {
  const r = Math.round(w / 24)
  const sum = new Float64Array((w + 1) * (h + 1))
  for (let j = 0; j < h; j++) for (let i = 0, row = 0; i < w; i++) sum[(j + 1) * (w + 1) + i + 1] = sum[j * (w + 1) + i + 1] + (row += y[j * w + i])
  const out = new Float32Array(y.length)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x0 = Math.max(0, i - r), x1 = Math.min(w, i + r + 1), y0 = Math.max(0, j - r), y1 = Math.min(h, j + r + 1)
      const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0))
      out[j * w + i] = Math.max(0, Math.min(255, 255 - Math.max(0, (mean * 0.93 - y[j * w + i]) / Math.max(20, mean)) * 900))
    }
  return paint(out, w, h)
}

// Reads the label several ways until the numbers agree with each other (at most four passes).
const PASSES = [[stretched, '6'], [flattened, '6'], [stretched, '4'], [flattened, '11']]

export async function readLabel(src) {
  const [w, c] = await Promise.all([getWorker(), toCanvas(src, 1500)])
  const y = greyOf(c)
  const tables = []
  let out = null
  for (const [prep, mode] of PASSES) {
    await w.setParameters({ tessedit_pageseg_mode: mode })
    const { data } = await w.recognize(prep(y, c.width, c.height))
    tables.push(readTable(data.text))
    out = mergeTables(tables)
    if (out.balanced && out.per && out.found >= 6) break
  }
  return out
}
