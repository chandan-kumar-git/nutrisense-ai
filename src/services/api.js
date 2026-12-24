// The app's engine room. Everything here runs on the device, except the packaged-food lookup, which
// sends a barcode number to Open Food Facts. The activity log records what really ran and how long it took.
import { classify, loadVision } from '../engine/vision'
import { readBarcodeFromImage } from '../engine/barcode'
import { readLabel } from '../engine/ocr'
import { findProduct } from './products'
import { checkPlate } from './plate'
import { searchCatalog, sameProduct, betterOptions } from './catalog'
import { coachReply } from '../engine/brain'
import { generatePlan } from '../engine/recommend'
import { FOODS } from '../data/foods'
import { DISHES } from '../data/dishes'
import { fitsDiet } from '../engine/nutrition'

export const STAGES = [
  { id: 'load', label: 'Loading the model' },
  { id: 'pre', label: 'Preparing the photo' },
  { id: 'net', label: 'Recognising the dish' },
]

const listeners = new Set()
const log = []

export function onApiLog(fn) {
  listeners.add(fn)
  fn([...log])
  return () => listeners.delete(fn)
}

function record(where, what, ok, ms, note) {
  log.unshift({ id: Math.random().toString(36).slice(2), where, what, ok, ms: Math.round(ms), note, at: new Date() })
  if (log.length > 12) log.pop()
  listeners.forEach((fn) => fn([...log]))
}

async function run(where, what, fn, note) {
  const t0 = performance.now()
  try {
    const out = await fn()
    record(where, what, true, performance.now() - t0, note?.(out))
    return out
  } catch (e) {
    record(where, what, false, performance.now() - t0, e.message)
    throw e
  }
}

const pctOf = (v) => `${Math.round(v * 100)}%`

export const api = {
  warmUp() {
    loadVision().catch(() => {}) // the scan itself reports a failure
  },

  // -> { status: 'named' | 'unsure' | 'none', picks: [{ id, name, foods, conf }], ms }
  async detectFood(image, onStage) {
    const r = await run('device', 'Food recognition', () => classify(image, { onStage }), (x) => (x.status === 'none' ? 'no food in the photo' : `${DISHES[x.top[0].id].name} ${pctOf(x.top[0].conf)}${x.status === 'unsure' ? ' · not sure' : ''}`))
    return { status: r.status, ms: r.ms, picks: r.top.map((t) => ({ ...DISHES[t.id], conf: t.conf })) }
  },

  // -> { items: [{ foodId, servings }], other: [name] }
  checkPlate: (image) => run('internet', 'Whole plate check', () => checkPlate(image), (x) => `${x.items.length} foods named`),

  findBarcode: (image) => run('device', 'Barcode reading', () => readBarcodeFromImage(image), (c) => c || 'no barcode found'),
  async findProduct(code, mine) {
    const t0 = performance.now()
    try {
      const p = await findProduct(code, mine)
      const local = p?.mine || p?.bundled
      record(local ? 'device' : 'internet', local ? 'Product list' : 'Open Food Facts', true, performance.now() - t0, p ? p.name : `${code} not found`)
      return p
    } catch (e) {
      record('internet', 'Open Food Facts', false, performance.now() - t0, e.message)
      throw e
    }
  },
  searchProducts: searchCatalog,
  sameProduct,
  betterOptions,
  readLabel: (image) => run('device', 'Label reading (OCR)', () => readLabel(image), (l) => `${l.found} values read`),
  askCoach: (message, ctx) => run('device', 'Coach', async () => coachReply(message, ctx), (r) => r.intent),
  generatePlan: (profile, targets, gaps, seed) => run('device', 'Meal planner', async () => generatePlan(profile, targets, gaps, seed), () => '7 days'),

  searchFoods(q, { category = 'all', profile, onlyFit = false } = {}) {
    const s = q.trim().toLowerCase()
    return FOODS.filter((f) => (category === 'all' || f.category === category) && (!s || f.name.toLowerCase().includes(s) || f.tags.some((t) => t.includes(s))) && (!onlyFit || fitsDiet(f, profile)))
  },
}
