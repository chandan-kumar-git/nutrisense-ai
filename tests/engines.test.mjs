// Run: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLabel, trafficLights } from '../src/engine/labelParse.js'
import { validBarcode } from '../src/engine/barcode.js'
import { toProduct, productFood } from '../src/services/products.js'
import { FOODS } from '../src/data/foods.js'

test('Indian label: per 100 g column, energy in kcal', () => {
  const r = parseLabel('NUTRITIONAL INFORMATION (Approx.)\nPer 100 g   Per serve (30 g)\nEnergy (kcal) 482 145\nProtein (g) 8.0 2.4\nCarbohydrate (g) 66.7 20\nof which Total Sugars (g) 21.7 6.5\nAdded Sugars (g) 20.1 6.0\nTotal Fat (g) 20.0 6.0\nSaturated Fat (g) 10.0 3.0\nTrans Fat (g) 0.1 0\nSodium (mg) 400 120')
  assert.deepEqual(r.values, { kcal: 482, protein: 8, carbs: 66.7, sugar: 21.7, addedSugar: 20.1, fat: 20, satFat: 10, transFat: 0.1, sodium: 400 })
  assert.equal(r.per, 100)
  assert.equal(r.serving, 30)
  assert.deepEqual(r.warnings, [])
})
test('units after the number, kJ with kcal, comma decimals', () => {
  const r = parseLabel('Per 100 ml\nEnergy 268 kJ / 64 kcal\nProtein 3,2 g\nCarbohydrate 4,7 g\nFat 3,6 g\nSodium 0.05 g')
  assert.equal(r.values.kcal, 64)
  assert.equal(r.values.protein, 3.2)
  assert.equal(r.values.sodium, 50)
  assert.equal(r.unit, 'ml')
})
test('energy only in kJ is converted', () => assert.equal(parseLabel('per 100g\nEnergy (kJ) 1840').values.kcal, 440))
test('serving column first', () => {
  const r = parseLabel('Per serving (25 g) Per 100 g\nEnergy (kcal) 120 480\nProtein (g) 2 8')
  assert.equal(r.values.kcal, 480)
  assert.equal(r.values.protein, 8)
})
test('serving-only label keeps its basis', () => {
  const r = parseLabel('Serving size 40 g\nEnergy 152 kcal\nProtein 4.6 g')
  assert.equal(r.per, 40)
})
test('nonsense gives nothing', () => {
  assert.equal(parseLabel('hello world 123').found, 0)
  assert.equal(parseLabel('Protein (g) 820').values.protein, undefined)
})
test('lost decimal points are repaired only when the energy then adds up, and it says so', () => {
  const r = parseLabel('Per 100 g\nEnergy (kcal) 384\nProtein (g) 82\nCarbohydrate (g) 596\nTotal Fat (g) 125'.replace('596', '59.6'))
  assert.deepEqual([r.values.protein, r.values.carbs, r.values.fat], [8.2, 59.6, 12.5])
  assert.ok(r.warnings.some((w) => /Protein/.test(w)))
  const bad = parseLabel('Per 100 g\nEnergy (kcal) 384\nProtein (g) 30\nCarbohydrate (g) 90\nTotal Fat (g) 60')
  assert.equal(bad.balanced, false)
  assert.ok(bad.warnings.length)
})
test('"7g" read as 79 is repaired', () => {
  const r = parseLabel('Per 12 cookies (56.4 g)\nCalories 260\nFat 79 9%\nCarbohydrate 44g\nProtein 4g')
  assert.equal(r.values.fat, 7)
  assert.equal(r.per, 56.4)
})
test('an unreadable basis is never assumed', () => assert.equal(parseLabel('Energy 260 kcal\nProtein 4 g').per, null))
test('columns are identified by their ratio when the heading is lost', () => {
  const r = parseLabel('If a serve is 70 g\nEnergy (kcal) 384 269\nProtein (g) 8.2 5.7\nSodium (mg) 1028.3 719.8')
  assert.equal(r.per, 100)
  assert.equal(r.values.kcal, 384)
})
test('impossible parts are dropped, not shown', () => assert.equal(parseLabel('Per 100 g\nEnergy (kcal) 300\nTotal Fat (g) 5\nSaturated Fat (g) 40').values.satFat, undefined))
test('"(g)" misread as "(9)" is not a value', () => assert.equal(parseLabel('Per 100 g\nCarbohydrate (9) 66.7 20.0').values.carbs, 66.7))
test('% RDA is not read as an amount', () => assert.equal(parseLabel('per 100 g\nProtein 12% 6.1 g').values.protein, 6.1))

test('barcode check digit', () => {
  assert.ok(validBarcode('8901058851298'))
  assert.ok(!validBarcode('8901058851299'))
  assert.ok(!validBarcode('12345'))
})
test('traffic lights', () => {
  assert.equal(trafficLights({ sugar: 40, fat: 30, satFat: 2, sodium: 10 }).verdict, 'limit')
  assert.equal(trafficLights({ sugar: 12 , fat: 0 }, 'ml').verdict, 'ok')
  assert.equal(trafficLights({ sugar: 1 }).verdict, null)
})
test('Open Food Facts units, unknowns stay unknown', () => {
  const p = toProduct({ code: '1', product_name: 'X', serving_quantity: 50, quantity: '200 g', nutriments: { 'energy-kj_100g': 1840, proteins_100g: 10, calcium_100g: 0.15, 'vitamin-b12_100g': 0.0000012 }, allergens_tags: ['en:milk', 'en:peanuts'], ingredients_analysis_tags: ['en:vegetarian'] })
  assert.equal(p.values.kcal, 440)
  const f = productFood(p)
  assert.equal(f.n.kcal, 220)
  assert.equal(f.n.calcium, 75)
  assert.equal(f.n.b12, 0.6)
  assert.equal(f.n.iron, null)
  assert.deepEqual([f.diet, ...f.allergens], ['veg', 'dairy', 'nuts'])
})
test('every dish points at foods that exist', async () => {
  const { DISHES } = await import('../src/data/dishes.js')
  const ids = new Set(FOODS.map((f) => f.id))
  for (const d of Object.values(DISHES)) for (const f of d.foods) assert.ok(ids.has(f), `${d.id} -> ${f}`)
})
