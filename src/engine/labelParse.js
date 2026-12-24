// Turns OCR text from a nutrition table into numbers. Pure functions, tested in tests/engines.test.mjs.
const ROWS = [
  ['satFat', /satur|satuated|\bsfa\b/i, 'g'],
  ['transFat', /\btrans/i, 'g'],
  ['addedSugar', /added\s*sug/i, 'g'],
  ['sugar', /sug[ao]r/i, 'g'],
  ['kcal', /energy|calorie|\bkcal\b/i, 'kcal'],
  ['protein', /prote[il1]n/i, 'g'],
  ['carbs', /carboh|carbo|\bcarbs?\b/i, 'g'],
  ['fiber', /fib(re|er)/i, 'g'],
  ['sodium', /sod[il1]um/i, 'mg'],
  ['calcium', /calc[il1]um/i, 'mg'],
  ['iron', /\biron\b/i, 'mg'],
  ['fat', /\bfat\b|total\s*fat|\blipid/i, 'g'],
]
// highest believable amount per 100 g
const MAX = { kcal: 905, protein: 100, carbs: 100, sugar: 100, addedSugar: 100, fat: 100, satFat: 100, transFat: 100, fiber: 100, sodium: 40000, calcium: 5000, iron: 200 }

function numbers(s) {
  return [...s.replace(/(\d)\s*[,·]\s*(\d)/g, '$1.$2').replace(/(\d)\s+\.\s*(\d)/g, '$1.$2').matchAll(/(<\s*)?(\d+(?:\.\d+)?)\s*(kcal|cal|kj|mg|mcg|[µu]g|g\b|%)?/gi)].map((m) => ({ v: Number(m[2]), unit: (m[3] || '').toLowerCase() }))
}

const near = (a, b, tol) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * tol)
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

// Reads one OCR pass. -> { values, per, unit, serving }; per is null when the pack's basis wasn't readable.
export function readTable(text) {
  const lines = text.split(/\n+/).map((l) => l.replace(/\{/g, '(').replace(/\}/g, ')').replace(/[|\[\]_~]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const all = lines.join('\n')
  const per100 = /\b100\s*(g|gm|gram|ml)/i.exec(all)
  const serv = /(?:serv\w*|portion|size)[^\d\n]{0,18}(\d+(?:\.\d+)?)\s*(g|gm|ml)\b/i.exec(all) || /\bper\b[^\n(]{0,30}\(\s*(\d+(?:\.\d+)?)\s*(g|gm|ml)\b/i.exec(all)
  const serving = serv && Number(serv[1]) !== 100 ? Number(serv[1]) : null
  const rows = []
  for (const line of lines) {
    for (const [key, re, unit] of ROWS) {
      const m = re.exec(line)
      if (!m) continue
      if (rows.some((r) => r.key === key)) break
      const rest = line.slice(m.index + m[0].length).replace(/[({]\s*[g9q0]\s*[)}]/gi, ' (g) ').replace(/^[a-z\s/éè]*\(\s*(kcal|kj|g|mg|mcg|µg)\s*\)/i, (x) => (/kj/i.test(x) ? ' KJHEAD ' : ' '))
      let nums = numbers(rest.replace('KJHEAD', '')).filter((n) => n.unit !== '%')
      if (key === 'kcal') {
        const withK = nums.filter((n) => n.unit === 'kcal' || n.unit === 'cal')
        if (withK.length) nums = withK
        else if (rest.includes('KJHEAD') || nums[0]?.unit === 'kj') nums = nums.map((n) => ({ v: Math.round(n.v / 4.184), unit: 'kcal' }))
      }
      const vals = nums.map((n) => Math.round((unit === 'mg' && n.unit === 'g' ? n.v * 1000 : unit === 'g' && n.unit === 'mg' ? n.v / 1000 : n.v) * 100) / 100)
      if (vals.length) rows.push({ key, vals, bare: unit === 'g' && !nums[0].unit && !/\(\s*g\s*\)/i.test(line) })
      break // a line describes one nutrient
    }
  }
  // Two columns: the ratio between them shows which one is per 100 g, even if the heading is unreadable.
  const ratios = rows.filter((r) => r.vals.length > 1 && r.vals[0] > 0 && r.vals[1] > 0).map((r) => r.vals[1] / r.vals[0])
  const ratio = ratios.length ? median(ratios) : null
  let col = 0
  let basis = per100 ? 100 : null
  if (serving && ratio && near(ratio, 100 / serving, 0.08)) [col, basis] = [1, 100]
  else if (serving && ratio && near(ratio, serving / 100, 0.08)) basis = 100
  else if (!per100 && serving) basis = serving
  const values = {}
  const glued = [] // grams printed after the number, but no unit was read: a final 9 is probably that "g"
  for (const { key, vals, bare } of rows) {
    const v = vals[Math.min(col, vals.length - 1)]
    // Slightly too large may be a lost decimal point; mergeTables decides. Anything else is noise.
    if (v <= MAX[key] || (Number.isInteger(v) && v < 1000 && ['protein', 'carbs', 'fat'].includes(key))) values[key] = v
    if (bare && v % 10 === 9) glued.push(key)
  }
  return { values, glued, per: basis, unit: /ml/i.test((per100 || serv || [])[per100 ? 1 : 2] || '') ? 'ml' : 'g', serving }
}

// What a printed number may have looked like before OCR: "8.2" loses its point (82), "7g" becomes "79".
function readings(v, glued = false) {
  const out = [[v, 0]]
  if (Number.isInteger(v) && v >= 10) {
    out.push([v / 10, 1])
    if (glued) out.push([(v - 9) / 10, 0.5])
  }
  return out
}

// Merges passes. Energy must roughly equal 4·protein + 4·carbs + 9·fat, which exposes misread digits.
export function mergeTables(tables) {
  const votes = {}
  for (const t of tables) for (const [k, v] of Object.entries(t.values)) (votes[k] ??= new Map()).set(v, (votes[k].get(v) || 0) + 1)
  const most = (k) => (votes[k] ? [...votes[k]].sort((a, b) => b[1] - a[1] || String(b[0]).length - String(a[0]).length)[0][0] : undefined) // on a tie, OCR drops digits more often than it adds them
  const bases = tables.map((t) => t.per).filter(Boolean)
  const per = bases.length ? [...new Set(bases)].sort((a, b) => bases.filter((x) => x === b).length - bases.filter((x) => x === a).length)[0] : null
  const values = Object.fromEntries(Object.keys(votes).map((k) => [k, most(k)]))
  const warnings = []
  const repaired = []
  const limit = per || 100

  const isGlued = (k) => tables.some((t) => t.glued.includes(k))
  const core = ['kcal', 'protein', 'carbs', 'fat']
  let balanced = false
  if (core.every((k) => votes[k])) {
    const options = (k) => {
      const m = new Map()
      for (const [v, n] of votes[k]) for (const [r, cost] of k === 'kcal' ? [[v, 0]] : readings(v, isGlued(k) && v % 10 === 9)) m.set(r, Math.min(m.get(r) ?? 99, cost + 0.4 * (tables.length - n)))
      return [...m]
    }
    let best = null
    for (const [e, ce] of options('kcal'))
      for (const [p, cp] of options('protein'))
        for (const [c, cc] of options('carbs'))
          for (const [f, cf] of options('fat')) {
            if (e <= 0 || p + c + f > limit * 1.03) continue
            const off = Math.abs(p * 4 + c * 4 + f * 9 - e) / Math.max(e, 20)
            // A repair must match closely; unrepaired numbers may differ more (fibre, rounding).
            const changed = [['protein', p], ['carbs', c], ['fat', f]].some(([k, v]) => !votes[k].has(v))
            if (off > (changed ? 0.05 : 0.12)) continue
            const cost = ce + cp + cc + cf + off * 4
            if (!best || cost < best.cost) best = { cost, kcal: e, protein: p, carbs: c, fat: f }
          }
    if (best) {
      balanced = true
      for (const k of core) {
        if (![...votes[k].keys()].includes(best[k])) repaired.push(k)
        values[k] = best[k]
      }
    }
  }
  for (const k of core)
    if (values[k] > MAX[k]) {
      delete values[k]
      warnings.push(`${NAMES[k]} was unreadable. Please type it in.`)
    }
  // parts can't exceed the whole
  for (const [part, whole] of [['sugar', 'carbs'], ['addedSugar', 'sugar'], ['satFat', 'fat'], ['transFat', 'fat']]) {
    if (values[part] == null || values[whole] == null || values[part] <= values[whole] * 1.02) continue
    const fit = [...votes[part].keys()].flatMap((v) => readings(v, isGlued(part) && v % 10 === 9)).filter(([v]) => v <= values[whole] * 1.02).sort((a, b) => a[1] - b[1])[0]
    if (balanced && fit) {
      values[part] = fit[0]
      repaired.push(part)
    } else {
      delete values[part]
      warnings.push(`${NAMES[part]} was unreadable. Please type it in.`)
    }
  }
  if (repaired.length) warnings.push(`${repaired.map((k) => NAMES[k]).join(', ')}: a digit or decimal point was unclear, so I used the value that fits the energy. Please check.`)
  if (!balanced && Object.keys(values).length) warnings.push(core.every((k) => values[k] != null) ? 'These numbers don’t add up to the stated energy, so at least one was misread. Compare each with the pack.' : 'Some values are missing, so I couldn’t cross-check the rest. Compare each with the pack.')
  if (values.sodium > limit * 50) {
    delete values.sodium
    warnings.push('Sodium was unreadable. Please type it in.')
  }
  // fields the user should look at first: passes disagreed, or the value was repaired
  const unsure = Object.keys(values).filter((k) => votes[k]?.size > 1 || repaired.includes(k) || (repaired.length > 0 && Number.isInteger(values[k]) && values[k] >= 10 && k !== 'kcal'))
  const withUnit = tables.find((t) => t.per) || tables[0]
  return { values, per, unit: withUnit?.unit || 'g', serving: tables.map((t) => t.serving).find(Boolean) ?? null, found: Object.keys(values).length, balanced, unsure, warnings }
}

const NAMES = { kcal: 'Energy', protein: 'Protein', carbs: 'Carbs', fat: 'Fat', sugar: 'Sugar', addedSugar: 'Added sugar', satFat: 'Saturated fat', transFat: 'Trans fat' }

export const parseLabel = (text) => mergeTables([readTable(text)])

// Front-of-pack thresholds published by the UK Food Standards Agency (per 100 g; drinks per 100 ml).
export function trafficLights({ sugar, fat, satFat, sodium }, unit = 'g') {
  const t = unit === 'ml' ? { sugar: 11.25, fat: 8.75, satFat: 2.5, sodium: 300 } : { sugar: 22.5, fat: 17.5, satFat: 5, sodium: 600 }
  const known = { sugar, fat, satFat, sodium }
  const high = Object.keys(t).filter((k) => known[k] != null && known[k] > t[k])
  const have = Object.values(known).filter((v) => v != null).length
  return { high, verdict: have < 2 ? null : high.length === 0 ? 'good' : high.length === 1 ? 'ok' : 'limit' }
}

export const LIGHT_LABEL = { sugar: 'sugar', fat: 'fat', satFat: 'saturated fat', sodium: 'salt' }
