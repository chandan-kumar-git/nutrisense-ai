import { question, readAnswer, validImage, MAX_IMAGE } from './plate.js'

const HEADERS = {
  'access-control-allow-origin': '*', // the Android app and the website both call this; no cookies are used
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store',
}
const reply = (body, status = 200) => Response.json(body, { status, headers: HEADERS })

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS })
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/scan') return reply({ error: 'not found' }, 404)
    const { success } = await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') || 'unknown' })
    if (!success) return reply({ error: 'too many photos' }, 429)
    if (Number(request.headers.get('content-length')) > MAX_IMAGE) return reply({ error: 'photo too large' }, 413)
    const image = await request.text()
    if (!validImage(image)) return reply({ error: 'send one JPEG photo' }, 400)
    try {
      const answer = readAnswer(await env.AI.run(env.MODEL, question(image)))
      return answer ? reply(answer) : reply({ error: 'unclear answer' }, 502)
    } catch {
      // includes the free daily allowance being used up; the app then checks the photo itself
      return reply({ error: 'unavailable' }, 503)
    }
  },
}
