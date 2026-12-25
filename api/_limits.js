// How much of Bob's AI anyone can use. The counts live in one small Redis
// database that every server instance shares (Upstash, added from Vercel's
// Storage tab, which also sets the two variables below).
// It fails closed: online without that database, or when it doesn't answer,
// nobody gets the AI and Bob keeps to the written answers.
import { createHash } from 'node:crypto'

export const LIMITS = {
  visitorMinute: 5,
  visitorDay: 30,       // online only: on your own computer you can test all day
  siteMinute: 40,
  siteDay: 1000,        // about a third of Cloudflare's free day, at the usual answer length
}

const env = process.env
const store = () => ({ url: env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL, token: env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN })
export const counting = () => !env.VERCEL || !!(store().url && store().token)     // on your own computer, memory will do

// One visitor. An IPv6 connection owns a whole /64, so that counts as one.
// Only a hash is kept, a new one every day.
export function visitor(req, day) {
  const ip = String(req.headers['x-forwarded-for'] || 'local').split(',')[0].trim()
  let who = ip
  if (ip.includes(':') && !ip.includes('.')) {
    const [head, tail] = ip.split('::'), a = head.split(':').filter(Boolean), b = tail ? tail.split(':') : []
    const full = ip.includes('::') ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a
    who = full.slice(0, 4).map((p) => parseInt(p, 16).toString(16)).join(':')
  }
  return createHash('sha256').update(`${day} ${store().token || ''} ${who}`).digest('hex').slice(0, 20)
}

// All or nothing, in one step: a question that is turned away isn't counted,
// so nobody can use up the site's day with questions that got no answer.
const TAKE = `for i = 1, #KEYS do if tonumber(redis.call('GET', KEYS[i]) or '0') >= tonumber(ARGV[2 * i - 1]) then return i end end
for i = 1, #KEYS do if redis.call('INCR', KEYS[i]) == 1 then redis.call('EXPIRE', KEYS[i], ARGV[2 * i]) end end
return 0`

const memory = new Map()
function takeHere(rows) {
  if (memory.size > 5000) memory.clear()
  const hit = rows.findIndex(([k, max]) => (memory.get(k) || 0) >= max)
  if (hit < 0) for (const [k] of rows) memory.set(k, (memory.get(k) || 0) + 1)
  return hit + 1
}

// -> null when the question may go through, or which limit stopped it:
//    'visitorMinute' | 'visitorDay' | 'siteMinute' | 'siteDay' | 'broken'
export async function take(req, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10), minute = Math.floor(now / 60000), who = visitor(req, day)
  const rows = [
    [`bob:v:${who}:${minute}`, LIMITS.visitorMinute, 120],
    [`bob:v:${who}:${day}`, env.VERCEL ? LIMITS.visitorDay : LIMITS.siteDay, 90000],
    [`bob:s:${minute}`, LIMITS.siteMinute, 120],
    [`bob:s:${day}`, LIMITS.siteDay, 90000],
  ]
  const { url, token } = store()
  let hit
  if (url && token) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(['EVAL', TAKE, rows.length, ...rows.map((r) => r[0]), ...rows.flatMap((r) => [r[1], r[2]])]),
        signal: AbortSignal.timeout(2500),
      })
      hit = res.ok ? (await res.json()).result : NaN
    } catch { hit = NaN }
    if (!Number.isInteger(hit) || hit < 0 || hit > rows.length) return 'broken'
  } else if (!counting()) return 'broken'
  else hit = takeHere(rows)
  return hit ? Object.keys(LIMITS)[hit - 1] : null
}
