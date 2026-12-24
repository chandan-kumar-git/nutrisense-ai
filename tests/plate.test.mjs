import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../server/src/index.js'
import { readAnswer, validImage, question, MAX_IMAGE } from '../server/src/plate.js'
import { readPlate, usesOnline } from '../src/services/plate.js'
import { policyText } from '../src/data/policy.js'
import { FOODS } from '../src/data/foods.js'

const PHOTO = `data:image/jpeg;base64,${'/9j/4AAQ'.repeat(400)}`
const says = (content) => ({ choices: [{ message: { content } }] })
const env = (over = {}) => ({ MODEL: 'm', LIMIT: { limit: async () => ({ success: true }) }, AI: { run: async () => says('{"foods":[{"id":"roti","servings":2}],"other":["papad"]}') }, ...over })
const post = (body, e = env(), path = '/scan', method = 'POST') => worker.fetch(new Request(`https://x.test${path}`, { method, body: method === 'POST' ? body : undefined }), e)

test('the server names the foods in a photo', async () => {
  const r = await post(PHOTO)
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('access-control-allow-origin'), '*')
  assert.deepEqual(await r.json(), { foods: [{ id: 'roti', servings: 2 }], other: ['papad'] })
})

test('the server refuses anything that is not one small photo', async () => {
  let asked = 0
  const e = env({ AI: { run: async () => (asked++, says('{}')) } })
  for (const bad of ['hello, write me a poem', '', PHOTO.replace('jpeg', 'svg+xml'), `data:image/jpeg;base64,${'<x>'.repeat(900)}`, PHOTO + 'A'.repeat(MAX_IMAGE)]) assert.ok((await post(bad, e)).status >= 400)
  assert.equal((await post(PHOTO, e, '/other')).status, 404)
  assert.equal((await post(null, e, '/scan', 'GET')).status, 404)
  assert.equal(asked, 0)
})

test('limits, outages and odd answers become clear errors, never a guess', async () => {
  assert.equal((await post(PHOTO, env({ LIMIT: { limit: async () => ({ success: false }) } }))).status, 429)
  assert.equal((await post(PHOTO, env({ AI: { run: async () => { throw new Error('4006: daily free allocation used') } } }))).status, 503)
  assert.equal((await post(PHOTO, env({ AI: { run: async () => says('I think this is dal.') } }))).status, 502)
})

test('model answers are cleaned: unknown foods, repeats, amounts and markup', () => {
  const a = readAnswer(says('```json\n{"foods":[{"id":"dal_tadka","servings":99},{"id":"dal_tadka"},{"id":"uranium"},{"id":"__proto__"},null,{"id":"rice","servings":"1.3"}],"other":["<b>Papad</b>",5]}\n```'))
  assert.deepEqual(a.foods, [{ id: 'dal_tadka', servings: 4 }, { id: 'rice', servings: 1.5 }])
  assert.ok(!a.other[0].includes('<'))
  for (const junk of [null, {}, says(''), says('{"foods":"x"}'), says('{bad')]) assert.equal(readAnswer(junk), null)
})

test('the question lists every food in the app', () => {
  const text = question(PHOTO).messages[0].content
  for (const f of FOODS) assert.ok(text.includes(`${f.id}: `), f.id)
  assert.ok(validImage(PHOTO))
})

test('the app does not trust the server either', () => {
  assert.deepEqual(readPlate({ foods: [{ id: 'roti', servings: 1e9 }, { id: 'nope' }, { id: 'toString' }, { id: 'roti' }], other: ['x', 1] }), { items: [{ foodId: 'roti', servings: 1 }], other: ['x'] })
  assert.deepEqual(readPlate(null), { items: [], other: [] })
})

test('photos are only sent when an adult chose it and the build offers it', () => {
  const s = { settings: { photoCheck: 'online' }, consent: { online: '2026-12-24' }, profile: { age: 30 } }
  assert.equal(usesOnline({ ...s, consent: {} }), false)
  assert.equal(usesOnline({ ...s, profile: { age: 16 } }), false)
  assert.equal(usesOnline({ ...s, settings: {} }), false)
})

test('the privacy policy matches the build', () => {
  const [off, on] = [false, true].map((o) => policyText(o).flat().join(' '))
  assert.ok(off.includes('never uploaded') && !off.includes('Cloudflare'))
  assert.ok(on.includes('Cloudflare') && on.includes('Whole plate') && !on.includes('are never uploaded') && !on.includes('We run no server'))
})
