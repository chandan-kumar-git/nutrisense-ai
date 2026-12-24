// The offline list of Indian packaged foods: lookup, search, matching and data quality.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { loadCatalog, catalogProduct, searchCatalog, sameProduct, betterOptions, slips } from '../src/services/catalog.js'
import { findProduct, productFood } from '../src/services/products.js'
import { ballot, validBarcode } from '../src/engine/barcode.js'

const { rows } = await loadCatalog(async () => JSON.parse(fs.readFileSync(new URL('../public/products/india.json', import.meta.url), 'utf8')))
const has = (list, re, n = 3) => list.slice(0, n).some((p) => re.test(`${p.brand} ${p.name}`))

test('every shipped product is sane', () => {
  assert.ok(rows.length > 30000)
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length)
  for (const r of rows) {
    assert.ok(validBarcode(r[0]), r[0])
    if (!r[10]) continue
    const [kcal, protein, carbs, fat, fiber] = r[10]
    const est = 4 * protein + 4 * carbs + 9 * fat - 2 * (fiber || 0)
    assert.ok(Math.abs(est - kcal) <= Math.max(27, 0.21 * Math.max(est, kcal)), `${r[0]} ${r[1]}`) // slightly wider than the builder: values are rounded
  }
})

const BRANDS = { 'good day': /good ?day/i, maggi: /maggi/i, yippee: /yippee/i, 'parle g': /parle/i, lays: /lay.?s/i, kurkure: /kurkure/i, 'haldiram bhujia': /bhujia/i, bourbon: /bourbon/i, 'marie gold': /marie/i, 'hide and seek': /hide/i, 'amul butter': /amul.*butter|butter.*amul/i, 'bingo mad angles': /mad angles/i, horlicks: /horlicks/i, bournvita: /bournvita/i, 'thums up': /thums/i, frooti: /frooti/i, maaza: /maaza/i, 'dark fantasy': /dark fantasy/i, monaco: /monaco/i, kissan: /kissan/i, 'top ramen': /ramen/i, munch: /munch/i, kitkat: /kit ?kat/i, 'dairy milk': /dairy milk/i, oreo: /oreo/i, bikaji: /bikaji/i, 'nutri choice': /nutri ?choice/i, tropicana: /tropicana/i, '5 star': /5 ?star/i, 'little hearts': /little hearts/i, saffola: /saffola/i, patanjali: /patanjali/i, 'paper boat': /paper ?boat/i, balaji: /balaji/i, 'too yumm': /too ?yumm/i, mtr: /mtr/i, aashirvaad: /aashir?vaad/i, 'red label': /red label/i, knorr: /knorr/i, chocos: /chocos/i }
test('popular Indian brands are found by name, with values', async () => {
  const missing = []
  for (const [q, re] of Object.entries(BRANDS)) {
    const r = await searchCatalog(q)
    if (!has(r, re, 1) || !r.some((p) => p.usable && re.test(`${p.brand} ${p.name}`))) missing.push(`${q} -> ${r[0]?.name}`)
  }
  assert.deepEqual(missing, [])
})
test('categories go by whole words', () => {
  const wrong = rows.filter((r) => r[7] === 'yogurt' && /classic (cola|coffee|dust|instant)|nescafe/i.test(r[1]))
  assert.deepEqual(wrong.map((r) => r[1]), [])
  assert.ok(rows.every((r) => !r[10] || !['biscuit', 'chips'].includes(r[7]) || r[10][0] >= 300))
})
test('misspellings still find the product', async () => {
  const bad = []
  for (const [q, re] of Object.entries({ 'goodday bsuicuit': /good ?day/i, maggie: /maggi/i, yuppie: /yippee/i, yipee: /yippee/i, 'parleg': /parle/i, kurkre: /kurkure/i, bourban: /bourbon/i, haldirams: /haldiram/i, bornvita: /bournvita/i, 'dairymilk': /dairy ?milk/i, 'thumsup': /thums/i, 'hide n seek': /hide/i, britania: /britann?ia/i })) {
    const r = await searchCatalog(q)
    if (!has(r, re)) bad.push(`${q} -> ${r.slice(0, 3).map((p) => p.name)}`)
  }
  assert.deepEqual(bad, [])
})
test('nonsense finds nothing', async () => assert.equal((await searchCatalog('zzqxw')).length, 0))
test('slips counts typing mistakes', () => {
  assert.equal(slips('maggie', 'maggi', 2), 1)
  assert.equal(slips('yuppie', 'yippee', 2), 2)
  assert.equal(slips('bsicuit', 'biscuit', 2), 1)
  assert.equal(slips('milk', 'soap', 2), 3)
})
test('lookup works offline; the user’s own entry wins', async () => {
  const code = rows.find((r) => r[10])[0]
  assert.equal((await findProduct(code)).code, code)
  assert.equal((await findProduct(code, { [code]: { code, mine: true } })).mine, true)
  assert.equal(await catalogProduct('8909998887773'), null)
})
test('a pack without values offers the same product in another size', async () => {
  const noValues = rows.filter((r) => !r[10] && r[0].startsWith('890')).slice(0, 400)
  let helped = 0
  for (const r of noValues) if ((await sameProduct({ code: r[0], brand: r[2], name: r[1] })).length) helped++
  console.log(`  same-product match for ${helped} of the ${noValues.length} most scanned packs without values`)
  assert.ok(helped > 50)
})
test('better options have fewer warnings, and respect diet and allergies', async () => {
  const p = await catalogProduct(rows.find((r) => r[10] && r[7] === 'biscuit' && r[10][5] > 25 && r[10][6] > 6 && r[10][7] != null)[0])
  const b = await betterOptions(p, { diet: 'veg', allergies: ['nuts'] })
  assert.ok(b.length)
  for (const x of b) {
    assert.equal(x.category, 'biscuit')
    assert.ok(x.values.kcal >= p.values.kcal * 0.6)
    assert.ok(x.high.length < p.high.length && x.diet !== 'nonveg' && !x.allergens.includes('nuts'))
  }
})
test('amount scales the values', () => {
  const f = productFood({ code: '1', name: 'x', unit: 'g', values: { kcal: 500, protein: 8 } }, 30)
  assert.equal(f.n.kcal, 150)
  assert.equal(f.n.iron, null)
})
test('a barcode misread cannot win on one or two lucky views', () => {
  const a = ballot()
  assert.equal(a('8901063014312'), false)
  assert.equal(a('8901063014312'), true)
  const b = ballot()
  assert.deepEqual(['981803014312', '981803014312', '8901063014312', '8901063014312', '8901063014312', '8901063014312'].map(b), [false, false, false, false, false, true])
})
test('online values that are too low for a biscuit carry a warning; a failed lookup keeps the name', async () => {
  const code = rows.find((r) => r[7] === 'biscuit' && !r[10])[0]
  const real = globalThis.fetch
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ status: 1, product: { product_name: 'Test', nutriments: { 'energy-kcal_100g': 100, proteins_100g: 2, carbohydrates_100g: 14, fat_100g: 4 } } }))
    assert.match((await findProduct(code)).warning, /too low/)
    globalThis.fetch = async () => { throw new Error('no internet') }
    const p = await findProduct(code)
    assert.equal(p.code, code)
    assert.equal(p.usable, false)
  } finally {
    globalThis.fetch = real
  }
})
