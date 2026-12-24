import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

process.env.TZ = 'Asia/Kolkata'
// The engine uses import paths only the bundler understands, so bundle it first, as the app does.
const { outputFiles } = await build({
  stdin: { contents: "export * from './src/engine/recommend'; export { computeTargets } from './src/engine/nutrition'", resolveDir: process.cwd() },
  bundle: true, format: 'esm', write: false,
})
const { generatePlan, computeTargets } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`)

test('a plan made just after midnight in India starts today, not yesterday', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-24T19:30:00Z') }) // 01:00 on the 25th in India
  const profile = { age: 30, gender: 'female', heightCm: 162, weightKg: 58, activity: 'light', diet: 'veg', goal: 'maintain', allergies: [] }
  const plan = generatePlan(profile, computeTargets(profile), [], 1)
  assert.deepEqual(plan.days.map((d) => d.date).slice(0, 2), ['2026-12-25', '2026-12-26'])
})
