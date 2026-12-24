// Packaged food lookup in Open Food Facts (openfoodfacts.org, open database, ODbL licence).
// Only the barcode number leaves the device.
import { trafficLights } from '../engine/labelParse.js'
import { catalogProduct } from './catalog.js'

const FIELDS = 'code,product_name,product_name_en,brands,quantity,serving_size,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit,nutriments,allergens_tags,ingredients_analysis_tags,nutriscore_grade,nova_group,image_front_small_url'
const ALLERGEN = { milk: 'dairy', gluten: 'gluten', nuts: 'nuts', peanuts: 'nuts', eggs: 'egg', fish: 'seafood', crustaceans: 'seafood', molluscs: 'seafood', soybeans: 'soy' }

const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
const scale = (v, k, d = 2) => (v == null ? null : Math.round(v * k * 10 ** d) / 10 ** d)

// Values per 100 g/ml in the units the app uses. null = not on the label.
export function per100(n = {}) {
  const g = (k) => num(n[`${k}_100g`])
  const kj = g('energy-kj') ?? g('energy')
  return {
    kcal: g('energy-kcal') ?? (kj == null ? null : Math.round(kj / 4.184)),
    protein: g('proteins'), carbs: g('carbohydrates'), fat: g('fat'), fiber: g('fiber'),
    iron: scale(g('iron'), 1e3), calcium: scale(g('calcium'), 1e3, 0), vitD: scale(g('vitamin-d'), 1e6), b12: scale(g('vitamin-b12'), 1e6),
    vitC: scale(g('vitamin-c'), 1e3, 1), folate: scale(g('vitamin-b9') ?? g('folates'), 1e6, 0), zinc: scale(g('zinc'), 1e3), magnesium: scale(g('magnesium'), 1e3, 0), omega3: g('omega-3-fat'),
    sugar: g('sugars'), satFat: g('saturated-fat'), sodium: scale(g('sodium'), 1e3, 0),
  }
}

function dietOf(tags = []) {
  if (tags.includes('en:vegan')) return 'vegan'
  if (tags.includes('en:vegetarian')) return 'veg'
  if (tags.includes('en:non-vegetarian')) return 'nonveg'
  return 'unknown'
}

// Volunteers type these numbers, so some are wrong. Returns what looks off, or null.
export function doubt(v) {
  if (v.kcal == null || v.protein == null || v.carbs == null || v.fat == null) return null
  if (v.kcal > 905 || v.protein + v.carbs + v.fat > 103) return 'These amounts are impossible, so the entry is wrong.'
  const est = 4 * v.protein + 4 * v.carbs + 9 * v.fat - 2 * (v.fiber || 0)
  return Math.abs(est - v.kcal) > Math.max(25, 0.2 * Math.max(est, v.kcal)) ? 'The energy doesn’t fit the protein, carbs and fat, so a number in this entry is probably wrong.' : null
}

export function toProduct(p) {
  const values = per100(p.nutriments)
  const unit = /ml|cl|\bl\b/i.test(p.serving_quantity_unit || p.product_quantity_unit || p.quantity || '') ? 'ml' : 'g'
  const pack = num(p.product_quantity)
  let serving = num(p.serving_quantity)
  if (!(serving > 0 && serving <= 1000)) serving = pack > 0 && pack <= 100 ? pack : null
  const allergens = [...new Set((p.allergens_tags || []).map((t) => ALLERGEN[t.replace(/^\w\w:/, '')]).filter(Boolean))]
  return {
    code: p.code,
    name: (p.product_name_en || p.product_name || '').trim() || 'Unnamed product',
    brand: (p.brands || '').split(',')[0].trim(),
    quantity: p.quantity || '',
    unit,
    pack,
    serving: serving ?? 100,
    servingKnown: serving != null,
    values,
    usable: values.kcal != null,
    warning: doubt(values),
    diet: dietOf(p.ingredients_analysis_tags),
    allergens,
    nutriscore: /^[a-e]$/.test(p.nutriscore_grade || '') ? p.nutriscore_grade.toUpperCase() : null,
    image: p.image_front_small_url || null,
    source: 'Open Food Facts',
    ...trafficLights(values, unit),
  }
}

// The user's own entry first, then the list in the app, then Open Food Facts online.
export async function findProduct(code, mine = {}) {
  if (mine[code]) return mine[code]
  const local = await catalogProduct(code).catch(() => null)
  if (local?.usable) return local
  try {
    const live = await lookupProduct(code, local ? 4000 : 12000) // a known name shouldn't keep people waiting
    if (!live) return local
    const category = local?.category || ''
    // Biscuits and chips can't have this little energy: a per-serving value was typed in as per 100 g.
    const low = ['biscuit', 'chips'].includes(category) && live.usable && live.values.kcal < 300
    return { ...live, category, warning: live.warning || (low ? 'These values look too low for this kind of food.' : live.warning) }
  } catch (e) {
    if (local) return local // we at least know its name
    throw e
  }
}

// -> product, or null when the database does not have it. Throws 'offline' when it can't be reached.
export async function lookupProduct(code, wait = 12000) {
  let res
  try {
    res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${FIELDS}`, { signal: AbortSignal.timeout(wait) })
  } catch {
    throw new Error('offline')
  }
  if (res.status === 404) return null
  if (!res.ok) throw new Error('offline')
  const j = await res.json()
  return j.status === 1 || j.product ? toProduct({ code, ...j.product }) : null
}

// A product or label as a food the diary understands: one serving = `grams`.
export function productFood(p, grams = p.serving) {
  const k = grams / 100
  const n = {}
  for (const key of ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'iron', 'calcium', 'vitD', 'b12', 'vitC', 'folate', 'zinc', 'magnesium', 'omega3']) n[key] = scale(p.values[key] ?? null, k)
  const id = `x_${p.code || Date.now().toString(36)}_${Math.round(grams)}`
  return { id, name: p.name, category: 'packaged', grams, serving: `${Math.round(grams)} ${p.unit}`, n, diet: p.diet || 'unknown', allergens: p.allergens || [], color: '#E4E7DF', tags: ['packaged'], source: p.source, custom: true }
}
