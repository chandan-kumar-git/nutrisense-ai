// Restoring an exported file: a round trip keeps the diary, and a bad file can't harm the app.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { APP_NAME, APP_VERSION } from '../src/data/app.js'
import { readBackup, initial } from '../src/store/backup.js'
import { policyPage, POLICY } from '../src/data/policy.js'

const profile = { name: 'Riya', age: 21, gender: 'female', heightCm: 162, weightKg: 58, activity: 'light', diet: 'veg', goal: 'maintain', allergies: ['nuts'], kcalOverride: null }
const entry = { id: 'a1', foodId: 'idli', servings: 1.5, slot: 'breakfast', time: '08:30', source: 'manual', groupId: 'g1', groupName: 'Idli' }
const food = { id: 'x_8901_30', name: 'Good Day', category: 'packaged', grams: 30, serving: '30 g', n: { kcal: 150, iron: null }, diet: 'veg', allergens: ['gluten'], custom: true }
const product = { code: '8909998887773', name: 'Local biscuit', brand: '', unit: 'g', serving: 100, values: { kcal: 482, protein: 8, fiber: null }, high: ['fat'], verdict: 'ok', diet: 'unknown', allergens: [], usable: true, mine: true }
const full = { ...initial, onboarded: true, profile, consent: { terms: true, processing: true, medical: true, version: '1.0', at: '2026-12-24' }, logs: { '2026-12-24': [entry] }, water: { '2026-12-24': 4 }, weights: [{ date: '2026-12-24', kg: 58 }], customFoods: { [food.id]: food }, myProducts: { [product.code]: product } }
const file = (x) => JSON.stringify({ exportedAt: 'now', ...x })

test('an exported file comes back with everything the user entered', () => {
  const s = readBackup(file(full))
  assert.deepEqual(s.profile, profile)
  assert.deepEqual(s.logs, full.logs)
  assert.deepEqual(s.water, full.water)
  assert.deepEqual(s.weights, full.weights)
  assert.equal(s.customFoods[food.id].n.kcal, 150)
  assert.equal(s.myProducts[product.code].values.kcal, 482)
  assert.equal(s.consent.processing, true)
  assert.equal(s.sample, false)
  assert.deepEqual(readBackup(file(s)), s) // exporting again changes nothing
})
test('a version 1 export is accepted', () => {
  const s = readBackup(file({ ...full, schema: undefined, consent: { ...full.consent, analytics: true }, settings: { shareAnalytics: true, reminders: true } }))
  assert.equal(s.schema, 2)
  assert.equal(s.settings.reminders, false)
  assert.equal(s.consent.analytics, undefined)
})
test('other files are refused with a clear message', () => {
  for (const bad of ['', 'hello', '[]', '{}', 'null', '{"profile":{"age":"x"},"logs":{}}', file({ ...full, logs: null })]) assert.throws(() => readBackup(bad), /isn’t a .* backup file/)
})
test('withdrawn consent stays withdrawn', () => assert.equal(readBackup(file({ ...full, consent: { ...full.consent, processing: false } })).consent.processing, false))
test('damaged or hostile parts are dropped, the rest is kept', () => {
  const s = readBackup(file({
    ...full,
    logs: { '2026-12-24': [entry, { id: 'b' }, { ...entry, id: 'c', servings: 1e9 }, 'x'], '__proto__x': [entry], notadate: [entry] },
    customFoods: { idli: { ...food, id: 'idli' }, [food.id]: { ...food, n: { kcal: '<img>', protein: 5 } } },
    water: { '2026-12-24': 'many' }, weights: [{ date: 'x', kg: 1 }], surprise: 1,
  }))
  assert.equal(s.logs['2026-12-24'].length, 1)
  assert.deepEqual(Object.keys(s.logs), ['2026-12-24'])
  assert.deepEqual(Object.keys(s.customFoods), [food.id]) // a built-in food can't be replaced
  assert.deepEqual(s.customFoods[food.id].n, { protein: 5 })
  assert.deepEqual([s.water, s.weights, s.surprise], [{}, [], undefined])
})
test('the app name is the same everywhere', () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  assert.ok(read('index.html').includes(`<title>${APP_NAME}</title>`))
  assert.equal(JSON.parse(read('capacitor.config.json')).appName, APP_NAME)
  assert.ok(read('android/app/src/main/res/values/strings.xml').includes(`<string name="app_name">${APP_NAME}</string>`))
  assert.equal(JSON.parse(read('package.json')).version, APP_VERSION) // Android reads package.json
})
test('the public privacy page has every section and no placeholder contact', () => {
  const html = policyPage()
  assert.equal((html.match(/<h2>/g) || []).length, POLICY.length)
  assert.ok(!/\.example|undefined/.test(html))
})
