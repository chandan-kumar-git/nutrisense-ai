// Barcode reading on the device with ZXing-C++ (WebAssembly).
let engine = null

function load() {
  engine ??= Promise.all([import('zxing-wasm/reader'), import('zxing-wasm/reader/zxing_reader.wasm?url')])
    .then(async ([m, wasm]) => {
      await m.prepareZXingModule({ overrides: { locateFile: () => wasm.default }, fireImmediately: true })
      return m.readBarcodes
    })
    .catch((e) => {
      engine = null
      throw e
    })
  return engine
}
export const warmUpBarcode = () => load().catch(() => {})

// EAN/UPC check digit, so a misread or mistyped number is not looked up.
export function validBarcode(code) {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false
  const d = code.split('').map(Number)
  const check = d.pop()
  const sum = d.reverse().reduce((a, v, i) => a + v * (i % 2 ? 1 : 3), 0)
  return (10 - (sum % 10)) % 10 === check
}

// No UPC-E: Indian packs don't use it, and part of a blurred EAN-13 often passes for one.
const OPTIONS = { formats: ['EAN13', 'EAN8', 'UPCA'], tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 2, minLineCount: 3 }

// Every valid code in one canvas. UPC-A is an EAN-13 with a leading zero.
async function decode(read, canvas) {
  const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height)
  const found = await read(data, OPTIONS)
  return found.filter((f) => f.isValid && validBarcode(f.text)).map((f) => (f.text.length === 13 && f.text[0] === '0' ? f.text.slice(1) : f.text))
}

function draw(source, w, h, { crop = 1, maxW = 1100, turn = 0 } = {}) {
  const sw = w * crop
  const sh = h * crop
  const k = Math.min(1.5, maxW / sw)
  const dw = Math.round(sw * k)
  const dh = Math.round(sh * k)
  const c = document.createElement('canvas')
  const size = turn ? Math.ceil(Math.hypot(dw, dh)) : 0
  c.width = size || dw
  c.height = size || dh
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingQuality = 'high'
  if (turn) {
    g.translate(size / 2, size / 2)
    g.rotate((turn * Math.PI) / 180)
    g.translate(-dw / 2, -dh / 2)
  }
  g.drawImage(source, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, dw, dh)
  return c
}

const PASSES = [{ maxW: 1100 }, { maxW: 800 }, { crop: 0.7 }, { maxW: 1800 }, { turn: 45 }, { crop: 0.7, turn: 40 }, { crop: 0.45 }, { maxW: 500 }, { crop: 0.7, turn: 22 }, { crop: 0.7, turn: -22 }]

// A blurred barcode can decode to another number that still passes the check digit, which would show the wrong
// product and its allergens. So a number counts only when it leads every other by two views; misreads mostly
// start with 0 (12 digits here), so those need three.
export function ballot() {
  const votes = new Map()
  return (code) => {
    votes.set(code, (votes.get(code) || 0) + 1)
    const rival = Math.max(0, ...[...votes].filter(([c]) => c !== code).map(([, n]) => n))
    return votes.get(code) - rival >= (code.length === 12 ? 3 : 2)
  }
}

export async function readBarcodeFromImage(src) {
  const read = await load()
  const img = await new Promise((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = () => rej(new Error('unreadable image'))
    i.src = src
  })
  const wins = ballot()
  for (const pass of PASSES) {
    for (const code of await decode(read, draw(img, img.naturalWidth, img.naturalHeight, pass))) {
      if (wins(code)) return code
    }
  }
  return null
}

// Watches a live <video> until enough frames agree. Returns a stop function.
export function watchBarcode(getVideo, onCode) {
  let live = true
  let n = 0
  let quiet = 0
  let wins = ballot()
  const views = [{ maxW: 900 }, { crop: 0.65, maxW: 900 }, { maxW: 900 }, { crop: 0.65, maxW: 900, turn: 45 }]
  ;(async () => {
    const read = await load()
    while (live) {
      const v = getVideo()
      if (v?.videoWidth) {
        const [code] = await decode(read, draw(v, v.videoWidth, v.videoHeight, views[n++ % views.length])).catch(() => [])
        if (!live) return
        if (code && wins(code)) {
          live = false
          onCode(code)
          return
        }
        // nothing seen for a while: the phone has moved to another pack
        quiet = code ? 0 : quiet + 1
        if (quiet > 10) wins = ballot()
      }
      await new Promise((ok) => setTimeout(ok, 100))
    }
  })().catch(() => {})
  return () => {
    live = false
  }
}
