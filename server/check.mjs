// node server/check.mjs <address> <folder with one subfolder per dish> [photos per dish]
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DISHES } from '../src/data/dishes.js'

const [url, dir, per = 2] = process.argv.slice(2)
const jobs = readdirSync(dir).filter((d) => DISHES[d]?.foods.length).flatMap((d) => readdirSync(join(dir, d)).filter((f) => f.endsWith('.jpg')).sort().slice(0, Number(per)).map((f) => [d, join(dir, d, f)]))
const bad = {}
let right = 0
let failed = 0
for (const [dish, file] of jobs) {
  const t = Date.now()
  const r = await fetch(`${url}/scan`, { method: 'POST', body: `data:image/jpeg;base64,${readFileSync(file).toString('base64')}` }).catch(() => null)
  if (!r?.ok) failed++
  else {
    const { foods } = await r.json()
    if (foods.some((f) => DISHES[dish].foods.includes(f.id))) right++
    else (bad[dish] ??= []).push(foods.map((f) => f.id).join('+') || 'nothing')
  }
  await new Promise((ok) => setTimeout(ok, Math.max(0, 7600 - (Date.now() - t)))) // stay under the per-minute limit
}
console.log(`${right} of ${jobs.length - failed} answered photos had the right food; ${failed} requests failed`)
console.log(bad)
