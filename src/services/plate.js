// "Whole plate" photo check: sends one small copy of the photo to our Cloudflare server (server/), which
// names every food it sees. Used only if the user chose it; the caller falls back to the model on the device.
import { SCAN_URL } from '../data/app.js'
import { FOOD_BY_ID } from '../data/foods.js'

export const ADULT = 18
export const onlineOffered = !!SCAN_URL
export const usesOnline = (state) => onlineOffered && state.settings.photoCheck === 'online' && !!state.consent?.online && state.profile?.age >= ADULT

// Redrawing the photo also drops everything the camera hid in the file, such as the place it was taken.
async function smallCopy(src, max = 896) {
  const img = new Image()
  img.src = src
  await img.decode()
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.round(img.naturalWidth * k)
  c.height = Math.round(img.naturalHeight * k)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}

// Never trust the network: unknown foods are dropped and odd amounts corrected.
export function readPlate(a) {
  const items = []
  for (const f of Array.isArray(a?.foods) ? a.foods : []) {
    if (!f || !Object.hasOwn(FOOD_BY_ID, f.id) || items.some((x) => x.foodId === f.id)) continue
    items.push({ foodId: f.id, servings: f.servings >= 0.5 && f.servings <= 4 ? f.servings : 1 })
  }
  const other = (Array.isArray(a?.other) ? a.other : []).filter((x) => typeof x === 'string' && x).map((x) => x.slice(0, 30))
  return { items: items.slice(0, 8), other: other.slice(0, 4) }
}

export async function checkPlate(src) {
  if (navigator.onLine === false) throw new Error('offline')
  const body = await smallCopy(src)
  const r = await fetch(`${SCAN_URL}/scan`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body, signal: AbortSignal.timeout(25000) })
  if (!r.ok) throw new Error(`server ${r.status}`)
  return readPlate(await r.json())
}
