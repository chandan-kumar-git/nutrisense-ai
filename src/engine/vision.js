// Food photo recognition. Runs the trained network (ml/vision) on the device with ONNX Runtime:
// the photo never leaves the phone.
const BASE = import.meta.env.BASE_URL
const REJECT = new Set(['not_food', 'other_food'])

let loading = null

export function loadVision() {
  loading ??= (async () => {
    const [ort, wasm, meta] = await Promise.all([
      import('onnxruntime-web/wasm'),
      import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'),
      fetch(`${BASE}models/food_classifier.json`).then((r) => {
        if (!r.ok) throw new Error('model info missing')
        return r.json()
      }),
    ])
    ort.env.wasm.numThreads = 1 // threads need cross-origin isolation, which a WebView does not have
    ort.env.wasm.wasmPaths = { wasm: wasm.default }
    const session = await ort.InferenceSession.create(`${BASE}models/food_classifier.onnx`, { executionProviders: ['wasm'] })
    return { ort, session, meta }
  })().catch((e) => {
    loading = null // let the next scan try again
    throw e
  })
  return loading
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('unreadable image'))
    img.src = src
  })
}

// Same steps as eval_tf in train_food_classifier.py: centre square -> 224x224 -> ImageNet normalisation.
// Shrinks by halves first, because one big canvas downscale skips pixels.
function toTensor(img, meta, ort) {
  const n = meta.input
  const side = Math.min(img.naturalWidth, img.naturalHeight)
  let size = Math.max(n, Math.min(side, 1792))
  let c = document.createElement('canvas')
  c.width = c.height = size
  let g = c.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size)
  while (size > n) {
    const next = Math.max(n, Math.ceil(size / 2))
    const d = document.createElement('canvas')
    d.width = d.height = next
    g = d.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(c, 0, 0, size, size, 0, 0, next, next)
    c = d
    size = next
  }
  const px = c.getContext('2d').getImageData(0, 0, n, n).data
  const out = new Float32Array(3 * n * n)
  for (let i = 0; i < n * n; i++) for (let k = 0; k < 3; k++) out[k * n * n + i] = (px[i * 4 + k] / 255 - meta.mean[k]) / meta.std[k]
  return new ort.Tensor('float32', out, [1, 3, n, n])
}

function softmax(logits, temperature) {
  const z = Array.from(logits, (v) => v / temperature)
  const top = Math.max(...z)
  const e = z.map((v) => Math.exp(v - top))
  const sum = e.reduce((a, b) => a + b, 0)
  return e.map((v) => v / sum)
}

// -> { status: 'named' | 'unsure' | 'none', top: [{ id, conf }], ms }
export async function classify(src, { onStage } = {}) {
  onStage?.(0)
  const { ort, session, meta } = await loadVision()
  onStage?.(1)
  const tensor = toTensor(await loadImage(src), meta, ort)
  onStage?.(2)
  const t0 = performance.now()
  const { logits } = await session.run({ image: tensor })
  const ms = Math.round(performance.now() - t0)
  onStage?.(3)
  const ranked = softmax(logits.data, meta.temperature).map((conf, i) => ({ id: meta.classes[i], conf })).sort((a, b) => b.conf - a.conf)
  const dishes = ranked.filter((r) => !REJECT.has(r.id)).slice(0, 4)
  const best = ranked[0]
  const status = best.id === 'not_food' && best.conf >= 0.5 ? 'none' : REJECT.has(best.id) || best.conf < meta.minConfidence ? 'unsure' : 'named'
  return { status, top: dishes, raw: best, ms }
}
