// npm run check-key: asks each AI one question with the keys in .env.local and
// says what's wrong, if anything. It never prints a key.
import { loadEnv } from 'vite'
const env = loadEnv('development', process.cwd(), '')
for (const k of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'TYPHOON_API_KEY', 'GROQ_API_KEY']) if (env[k]) process.env[k] = env[k].trim()
const { services } = await import('../api/bob.js')
const { prompt } = await import('../src/chat/mind.js')

const id = process.env.CLOUDFLARE_ACCOUNT_ID, token = process.env.CLOUDFLARE_API_TOKEN
if (!id || !token) { console.log(`Not yet: ${[!id && 'CLOUDFLARE_ACCOUNT_ID', !token && 'CLOUDFLARE_API_TOKEN'].filter(Boolean).join(' and ')} ${!id && !token ? 'are' : 'is'} empty in .env.local. Paste, save the file, and run this again.`); process.exit(1) }
if (!/^[0-9a-f]{32}$/i.test(id)) console.log('The account ID looks wrong. It should be 32 letters and digits.')
const WHY = { 400: 'the account ID or the request is wrong', 401: 'the token is wrong', 403: "the token isn't allowed to use Workers AI", 404: 'the account ID is wrong', 429: "today's free allowance is used up" }
let bad = 0
for (const s of services()) {
  const t = Date.now()
  try {
    const r = await fetch(s.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.key === true ? token : s.key}` }, body: JSON.stringify({ ...s.body, messages: prompt('why should i pick you over an agency?') }), signal: AbortSignal.timeout(20000) })
    const d = await r.json().catch(() => ({})), say = d.choices?.[0]?.message?.content
    if (r.ok && say) console.log(`OK   ${s.by}, ${s.body.model} (${Date.now() - t} ms, ${d.usage?.completion_tokens ?? '?'} tokens): ${say.trim()}`)
    else { bad++; console.log(`FAIL ${s.by}, ${s.body.model}: ${r.ok ? 'it came back empty' : `${r.status}, ${WHY[r.status] || 'the service had a problem'}`}${d.errors?.[0]?.message ? ` (${d.errors[0].message})` : ''}`) }
  } catch (e) { bad++; console.log(`FAIL ${s.by}, ${s.body.model}: ${e.name === 'TimeoutError' ? 'no answer in 20 seconds' : e.message}`) }
}
process.exitCode = bad ? 1 : 0
