// Indian packaged foods that ship with the app, so common packs work offline and by name.
// Data: Open Food Facts (ODbL), checked and packed by ml/scripts/build_indian_products.py.
import { trafficLights } from '../engine/labelParse.js'

const KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'satFat', 'sodium']
let loading = null

// Row -> the same shape as a live Open Food Facts product.
export function fromRow([code, name, brand, quantity, ml, pack, serving, category, diet, allergens, nums]) {
  const values = Object.fromEntries(KEYS.map((k, i) => [k, nums ? nums[i] : null]))
  const unit = ml ? 'ml' : 'g'
  const known = serving || (pack && pack <= 100 ? pack : 0)
  return {
    code, name, brand, quantity, unit, pack: pack || null, serving: known || 100, servingKnown: !!known, values, usable: !!nums, category,
    diet: diet || 'unknown', allergens: allergens ? allergens.split(',') : [], nutriscore: null, image: null, source: 'Open Food Facts', bundled: true, ...trafficLights(values, unit),
  }
}

export function loadCatalog(read = () => fetch(`${import.meta.env.BASE_URL}products/india.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('missing'))))) {
  loading ??= read()
    .then(({ rows }) => ({ rows, index: new Map(rows.map((r, i) => [r[0], i])), words: vocabulary(rows) }))
    .catch((e) => {
      loading = null
      throw e
    })
  return loading
}

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const SIZE = /^\d+(g|gm|gms|kg|ml|l|rs|n|pcs)?$|^(g|gm|gms|kg|ml|ltr|rs|pack|of|the|and|new|family|flavou?r|pc|pcs|india|original)$/
const tokens = (s) => new Set(norm(s).split(' ').filter((t) => t && !SIZE.test(t)))

// word -> rows that contain it. Neighbouring words are also stored joined, so "goodday" finds "Good Day".
function vocabulary(rows) {
  const words = new Map()
  const add = (w, i) => {
    const list = words.get(w)
    if (!list) words.set(w, [i])
    else if (list[list.length - 1] !== i) list.push(i)
  }
  rows.forEach((r, i) => {
    const w = norm(`${r[2]} ${r[1]}`).split(' ')
    w.forEach((x, k) => {
      if (x) add(x, i)
      if (w[k + 1] && x.length + w[k + 1].length < 13) add(x + w[k + 1], i)
    })
  })
  return words
}

// Number of typing slips between two words (wrong, missing, extra or swapped letter), up to `max`.
export function slips(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev2 = []
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let low = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1)
      low = Math.min(low, cur[j])
    }
    if (low > max) return max + 1
    prev2 = prev
    prev = cur
  }
  return prev[b.length]
}

export async function catalogProduct(code) {
  const c = await loadCatalog()
  const i = c.index.get(code) ?? c.index.get(code.padStart(13, '0'))
  return i == null ? null : fromRow(c.rows[i])
}

// Finds products by name and forgives spelling. Rows are sorted Indian and most scanned first, which breaks ties.
export async function searchCatalog(query, limit = 40) {
  const q = [...new Set(norm(query).split(' ').filter(Boolean))].slice(0, 6)
  if (q.join('').length < 2) return []
  const { rows, words } = await loadCatalog()
  const score = new Map()
  const matched = new Map()
  for (const t of q) {
    const best = new Map()
    const max = t.length < 4 ? 0 : t.length < 6 ? 1 : 2
    for (const [w, list] of words) {
      let s = 0
      if (w === t) s = 3
      else if (w.startsWith(t)) s = 2.8
      else if (max && w.length > 3) {
        const d = slips(t, w, max)
        if (d <= max) s = 2.8 - 0.5 * d
      }
      if (s) for (const i of list) if ((best.get(i) || 0) < s) best.set(i, s)
    }
    for (const [i, s] of best) {
      score.set(i, (score.get(i) || 0) + s)
      matched.set(i, (matched.get(i) || 0) + 1)
    }
  }
  // Prefer rows that match every word; if none does, those that match the most.
  let most = 0
  for (const m of matched.values()) most = Math.max(most, m)
  if (most < q.length / 2) return []
  return [...score].filter(([i]) => matched.get(i) === most)
    .map(([i, s]) => [s / q.length + (rows[i][10] ? 0.4 : 0) - (i / rows.length) * 0.6, i])
    .sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, i]) => fromRow(rows[i]))
}

// The pack has no values, but another size of the same product does.
export async function sameProduct(p, limit = 3) {
  const mine = tokens(`${p.brand} ${p.name}`)
  if (mine.size < 2) return []
  const { rows, words } = await loadCatalog()
  const shared = new Map()
  for (const t of mine) for (const i of words.get(t) || []) shared.set(i, (shared.get(i) || 0) + 1)
  const out = []
  for (const [i, n] of shared) {
    if (n < mine.size * 0.6 || !rows[i][10] || rows[i][0] === p.code) continue
    const t = tokens(`${rows[i][2]} ${rows[i][1]}`)
    const both = [...mine].filter((x) => t.has(x)).length
    const like = both / (mine.size + t.size - both)
    if (like >= 0.6) out.push([like, i])
  }
  return out.sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, limit).map(([, i]) => fromRow(rows[i]))
}

// Same kind of food with fewer "high" warnings for sugar, fat, saturated fat or salt.
export async function betterOptions(p, { diet, allergies = [] } = {}, limit = 3) {
  if (!p.category || !p.usable || !p.high?.length) return []
  const full = (v) => v.sugar != null && v.satFat != null && v.sodium != null
  if (!full(p.values)) return []
  const { rows } = await loadCatalog()
  const mine = tokens(`${p.brand} ${p.name}`)
  const seen = new Set()
  const out = []
  for (const r of rows) {
    if (r[7] !== p.category || !r[10] || r[0] === p.code) continue
    const x = fromRow(r)
    if (x.unit !== p.unit || !full(x.values) || x.high.length >= p.high.length || x.values.kcal < p.values.kcal * 0.6) continue // far less energy usually means mistyped values
    if (diet !== 'nonveg' && x.diet === 'nonveg') continue
    if (x.allergens.some((a) => allergies.includes(a))) continue
    const t = [...tokens(`${x.brand} ${x.name}`)].sort().join(' ')
    if (seen.has(t) || t === [...mine].sort().join(' ')) continue
    seen.add(t)
    out.push(x)
    if (out.length >= 40) break // the 40 most scanned are enough to choose from
  }
  return out.sort((a, b) => a.high.length - b.high.length).slice(0, limit)
}
