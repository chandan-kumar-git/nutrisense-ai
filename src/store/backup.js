// Reads a file made with Privacy > Export. The file may be old, edited or not ours at all, so every part is
// checked and anything unknown is left out. Nothing is changed if the profile can't be read.
import { ACTIVITY, GOALS, DIETS, ALLERGENS } from '../engine/nutrition.js'
import { APP_NAME } from '../data/app.js'

export const initial = {
  schema: 2,
  onboarded: false,
  sample: false, // demo data loaded
  customFoods: {}, // packaged products the user logged
  myProducts: {}, // barcode -> values the user read from a label
  profile: null,
  consent: null,
  logs: {},
  water: {},
  weights: [],
  plan: null,
  chat: [],
  scanCount: 0,
  lastDetection: null,
  readNotifs: [],
  settings: { reminders: false, hinglish: true, units: 'metric', photoCheck: 'device' },
  createdAt: null,
}

// Version 1 stored switches that did nothing (reminders, analytics) and kept the last scanned photo.
export function migrate(saved) {
  if (saved.schema === 2) return saved
  const { analytics, ...consent } = saved.consent || {}
  const { shareAnalytics, ...settings } = saved.settings || {}
  return { ...saved, schema: 2, consent: saved.consent ? consent : null, settings: { ...initial.settings, ...settings, reminders: false }, lastDetection: null }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const num = (x, lo, hi) => (typeof x === 'number' && x >= lo && x <= hi ? x : null)
const str = (x, max = 120) => (typeof x === 'string' ? x.slice(0, max) : null)
const oneOf = (x, list, other) => (list.some((o) => o.id === x) ? x : other)
const days = (map, read) => Object.fromEntries(Object.entries(isObj(map) ? map : {}).filter(([k]) => DAY.test(k)).map(([k, v]) => [k, read(v)]).filter(([, v]) => v != null))

function readProfile(p) {
  if (!isObj(p)) return null
  const age = num(p.age, 13, 120)
  const heightCm = num(p.heightCm, 100, 250)
  const weightKg = num(p.weightKg, 25, 300)
  if (!age || !heightCm || !weightKg) return null
  return {
    name: str(p.name, 24) || 'Friend', age, heightCm, weightKg,
    gender: p.gender === 'male' ? 'male' : 'female',
    activity: oneOf(p.activity, ACTIVITY, 'light'), diet: oneOf(p.diet, DIETS, 'veg'), goal: oneOf(p.goal, GOALS, 'maintain'),
    allergies: ALLERGENS.map((a) => a.id).filter((id) => Array.isArray(p.allergies) && p.allergies.includes(id)),
    kcalOverride: num(p.kcalOverride, 800, 6000),
  }
}

function readEntry(e) {
  if (!isObj(e) || !str(e.id) || !str(e.foodId)) return null
  const servings = num(e.servings, 0, 100)
  if (servings == null) return null
  return {
    id: str(e.id), foodId: str(e.foodId), servings, slot: ['breakfast', 'lunch', 'snack', 'dinner'].includes(e.slot) ? e.slot : 'snack',
    time: /^\d{2}:\d{2}$/.test(e.time) ? e.time : '12:00', source: str(e.source, 20) || 'manual', groupId: str(e.groupId) || str(e.id), groupName: str(e.groupName) || 'Meal',
    ...(e.sample ? { sample: true } : {}),
  }
}

const numbers = (o, max = 100000) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k, v]) => /^[a-zA-Z0-9]{1,16}$/.test(k) && (v === null || num(v, 0, max) != null)))
const words = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string').map((x) => x.slice(0, 40)).slice(0, 20) : [])

function readFood(f) {
  if (!isObj(f) || !/^x_/.test(f.id) || !str(f.name) || !isObj(f.n)) return null // never replaces a built-in food
  return {
    id: str(f.id, 60), name: str(f.name), category: 'packaged', grams: num(f.grams, 1, 5000) || 100, serving: str(f.serving, 40) || '100 g', n: numbers(f.n),
    diet: str(f.diet, 12) || 'unknown', allergens: words(f.allergens), color: '#E4E7DF', tags: ['packaged'], source: str(f.source, 60) || 'backup', custom: true,
  }
}

function readProduct(code, p) {
  if (!/^\d{8,14}$/.test(code) || !isObj(p) || !str(p.name) || !isObj(p.values)) return null
  return {
    code, name: str(p.name), brand: str(p.brand, 60) || '', quantity: str(p.quantity, 40) || '', unit: p.unit === 'ml' ? 'ml' : 'g', serving: num(p.serving, 1, 5000) || 100, servingKnown: !!p.servingKnown,
    values: numbers(p.values), high: words(p.high), verdict: ['good', 'ok', 'limit'].includes(p.verdict) ? p.verdict : null, diet: str(p.diet, 12) || 'unknown', allergens: words(p.allergens),
    category: str(p.category, 20) || '', source: str(p.source, 60) || 'label', usable: num(p.values.kcal, 0, 1000) != null, warning: null, image: null, mine: true,
  }
}

const keep = (map, read) => Object.fromEntries(Object.entries(isObj(map) ? map : {}).map(([k, v]) => [k, read(k, v)]).filter(([k, v]) => v && k !== '__proto__'))

// -> a complete state for the app. Throws an Error whose message can be shown.
export function readBackup(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error(`This isn’t a ${APP_NAME} backup file.`)
  }
  const profile = isObj(raw) ? readProfile(raw.profile) : null
  if (!profile || !isObj(raw.logs)) throw new Error(`This isn’t a ${APP_NAME} backup file.`)
  const s = migrate(raw)
  const logs = days(s.logs, (list) => (Array.isArray(list) ? list.map(readEntry).filter(Boolean) : null))
  const c = isObj(s.consent) ? s.consent : {}
  return {
    ...initial,
    onboarded: true,
    sample: Object.values(logs).flat().some((e) => e.sample),
    profile,
    consent: { terms: c.terms === true, processing: c.processing === true, medical: c.medical === true, at: str(c.at, 40), version: str(c.version, 8) || '1.0', withdrawnAt: str(c.withdrawnAt, 40) },
    logs,
    water: days(s.water, (v) => num(v, 0, 20)),
    weights: (Array.isArray(s.weights) ? s.weights : []).filter((w) => isObj(w) && DAY.test(w.date) && num(w.kg, 25, 300)).map((w) => ({ date: w.date, kg: w.kg })),
    customFoods: keep(s.customFoods, (k, f) => (isObj(f) && f.id === k ? readFood(f) : null)),
    myProducts: keep(s.myProducts, readProduct),
    scanCount: num(s.scanCount, 0, 1e6) || 0,
    settings: { ...initial.settings, hinglish: s.settings?.hinglish !== false }, // reminders need permission on this phone again
    createdAt: num(s.createdAt, 0, 1e14),
  }
}
