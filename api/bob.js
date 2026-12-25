// Bob's brain in the cloud, for every device. A free AI service words the
// answer; its key stays here on the server and never reaches the page.
//   GET  -> { by }            the service that's set up, or null
//   POST { q } -> { say, code, by } a checked reply (code: { lang, text } or null), or { say: null }. With rest: true
//                 there's no more AI today, and the page stops asking
// Services are tried in order, and one without a key is skipped. With no keys
// at all the site works as before. Set them in Vercel, or in .env.local:
//   CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, TYPHOON_API_KEY, GROQ_API_KEY
// How many questions get through is set in _limits.js.
import { wantsCode } from '../src/chat/brain.js'
import { aboutNehal, guarded, honest, notesFor, prompt, unpack } from '../src/chat/mind.js'
import { counting, take } from './_limits.js'

const env = process.env
const cloudflare = (body) => ({
  by: 'Cloudflare', key: env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN,
  url: `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`,
  body,
})
export const services = () => [
  // the better writer; it can think first, which a short answer doesn't need
  cloudflare({ model: '@cf/google/gemma-4-26b-a4b-it', max_completion_tokens: 300, chat_template_kwargs: { enable_thinking: false } }),
  cloudflare({ model: '@cf/meta/llama-3.1-8b-instruct-fp8-fast', max_tokens: 120 }),
  {
    by: 'Typhoon', key: env.TYPHOON_API_KEY,
    url: 'https://api.opentyphoon.ai/v1/chat/completions',
    body: { model: 'typhoon-v2.5-30b-a3b-instruct', max_tokens: 120 },
  },
  {
    by: 'Groq', key: env.GROQ_API_KEY,
    url: 'https://api.groq.com/openai/v1/chat/completions',
    body: { model: 'openai/gpt-oss-20b', max_completion_tokens: 500, reasoning_effort: 'low', include_reasoning: false },   // it thinks first
  },
].filter((s) => s.key)

async function askOne(s, q) {
  const long = wantsCode(q)      // a script needs more room, and a little more time
  const room = long ? { [s.body.max_tokens ? 'max_tokens' : 'max_completion_tokens']: 700 } : {}
  const res = await fetch(s.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.key}` },
    body: JSON.stringify({ ...s.body, ...room, messages: prompt(q), temperature: long ? 0.7 : 0.3 }),
    signal: AbortSignal.timeout(long ? 12000 : 4500),
  })
  if (!res.ok) {
    const why = await res.text().catch(() => '')
    // a used-up day or a dead key won't get better by asking again; a busy moment will
    const spent = [401, 402, 403].includes(res.status) || (res.status === 429 && /3036|neuron|daily|per day|quota/i.test(why))
    throw Object.assign(new Error(`${s.by} ${res.status}`), { spent })
  }
  const pick = (await res.json()).choices?.[0]
  const reply = pick?.finish_reason === 'length' ? { say: '' } : unpack(pick?.message?.content || '', q)
  if (!reply.say) throw Object.assign(new Error(`${s.by}: nothing usable in the reply`), { odd: true })
  return reply
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const list = counting() ? services() : []
  if (req.method === 'GET') return res.status(200).json({ by: list[0]?.by || null })
  if (req.method !== 'POST') return res.status(405).json({ say: null })
  // browsers always say which site a POST comes from
  let from = null
  try { from = new URL(req.headers.origin).host } catch { /* not a page */ }
  if (from !== req.headers.host) return res.status(403).json({ say: null })
  const q = typeof req.body?.q === 'string' ? req.body.q.trim() : ''
  // the page checks these too, but anyone can call this address
  if (!q || q.length > 400 || guarded(q) || (aboutNehal(q) && !notesFor(q).length)) return res.status(400).json({ say: null })
  if (!list.length) return res.status(503).json({ say: null, rest: true })
  const full = await take(req)
  if (full) return res.status(full === 'broken' ? 503 : 429).json({ say: null, rest: full.endsWith('Day') })
  const went = []
  // now and then a question just hangs there; asked again, it takes a second
  const line = [...list]
  for (const s of line) {
    try {
      const reply = await askOne(s, q)
      return res.status(200).json({ ...(honest(reply.say, q) ? reply : { say: null, code: null }), by: s.by })
    } catch (e) {
      if (e.name === 'TimeoutError' && !went.length && !wantsCode(q)) line.splice(1, 0, s)
      went.push(e); console.warn('bob:', e.message)
    }   // busy, out of quota or down: the next one
  }
  // one bad reply is only that: the next question may go fine
  if (went.some((e) => e.odd)) return res.status(200).json({ say: null, code: null, by: list[0].by })
  return res.status(503).json({ say: null, rest: went.every((e) => e.spent) })
}
