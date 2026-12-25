import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../api/bob.js'
import { LIMITS, visitor } from '../api/_limits.js'

const KEYS = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'TYPHOON_API_KEY', 'GROQ_API_KEY']
let ip = 0
const page = (from = `10.0.0.${++ip}`) => ({ 'x-forwarded-for': from, host: 'site.test', origin: 'https://site.test' })
async function call(method, q, { keys = [], net = () => { throw new Error('no network') }, headers = page() } = {}) {
  KEYS.forEach((k) => delete process.env[k])
  keys.forEach((k) => { process.env[k] = 'test' })
  const real = globalThis.fetch, warn = console.warn, went = []
  console.warn = () => {}
  globalThis.fetch = async (url, init) => { went.push([url, JSON.parse(init.body)]); return net(url) }
  const out = { went }
  const res = { setHeader() {}, status(c) { out.code = c; return res }, json(b) { out.body = b; return res } }
  try { await handler({ method, headers, body: { q } }, res) } finally { globalThis.fetch = real; console.warn = warn }
  return out
}
const says = (content) => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) })
const ALL = KEYS

test('without keys it is off', async () => {
  assert.equal((await call('GET')).body.by, null)
  assert.equal((await call('POST', 'does nehal know rust?')).code, 503)
})
test('names the first service that has a key', async () => {
  assert.equal((await call('GET', '', { keys: ALL })).body.by, 'Cloudflare')
  assert.equal((await call('GET', '', { keys: ['TYPHOON_API_KEY'] })).body.by, 'Typhoon')
  assert.equal((await call('GET', '', { keys: ['CLOUDFLARE_API_TOKEN'] })).body.by, null)
})
test('a good reply comes back with who wrote it', async () => {
  const r = await call('POST', 'does nehal write rust?', { keys: ALL, net: () => says('Yes, Nehal writes Rust.') })
  assert.deepEqual(r.body, { say: 'Yes, Nehal writes Rust.', code: null, by: 'Cloudflare' })
  assert.equal(r.went.length, 1)
})
test('a busy service hands over to the next', async () => {
  const r = await call('POST', 'does nehal write rust?', { keys: ALL, net: (u) => (u.includes('cloudflare') ? { ok: false, status: 429 } : says('Yes, Nehal writes Rust.')) })
  assert.equal(r.body.by, 'Typhoon')
  assert.equal(r.went.length, 3)
})
test('an empty reply goes to the next model', async () => {
  let n = 0
  const r = await call('POST', 'does nehal write rust?', { keys: ALL, net: () => says(n++ ? 'Yes, Nehal writes Rust.' : '') })
  assert.equal(r.body.say, 'Yes, Nehal writes Rust.')
  assert.deepEqual(r.went.map(([, b]) => b.model.split('/')[1]), ['google', 'meta'])
})
test('a question that hangs is asked once more, then goes to the next model', async () => {
  const hang = () => { throw Object.assign(new Error('late'), { name: 'TimeoutError' }) }
  let n = 0
  const once = await call('POST', 'does nehal write rust?', { keys: ALL, net: () => (n++ ? says('Yes, Nehal writes Rust.') : hang()) })
  assert.deepEqual(once.went.map(([, b]) => b.model.split('/')[1]), ['google', 'google'])
  assert.equal(once.body.say, 'Yes, Nehal writes Rust.')
  const always = await call('POST', 'does nehal write rust?', { keys: ALL, net: hang })
  assert.deepEqual(always.went.slice(0, 3).map(([, b]) => b.model.split('/')[1]), ['google', 'google', 'meta'])
  assert.equal(always.went.length, 5)
})
test('an invented claim is not passed on', async () => {
  assert.equal((await call('POST', 'does nehal write rust?', { keys: ALL, net: () => says('Yes, Nehal wrote Rust at Google for 12 years.') })).body.say, null)
})
test('questions with a written answer, or no note, never leave', async () => {
  for (const q of ['how old is nehal?', 'what does nehal charge? $500?', 'was nehal ever in paris?', '', 'x'.repeat(401)]) {
    const r = await call('POST', q, { keys: ALL, net: () => says('hi.') })
    assert.equal(r.code, 400, q); assert.equal(r.went.length, 0, q)
  }
})
test('only this site can ask', async () => {
  const good = () => says('That is 4.')
  assert.equal((await call('POST', 'what is 2 plus 2?', { keys: ALL, headers: { ...page(), origin: 'https://evil.test' }, net: good })).code, 403)
  assert.equal((await call('POST', 'what is 2 plus 2?', { keys: ALL, headers: { host: 'site.test' }, net: good })).code, 403)
  assert.equal((await call('POST', 'what is 2 plus 2?', { keys: ALL, net: good })).code, 200)
})
test('one visitor is stopped after a few a minute, and it is not the end of the day', async () => {
  const codes = []
  let last
  for (let i = 0; i < LIMITS.visitorMinute + 2; i++) { last = await call('POST', 'what is 2 plus 2?', { keys: ALL, headers: page('1.2.3.4'), net: () => says('That is 4.') }); codes.push(last.code) }
  assert.deepEqual(codes, [...Array(LIMITS.visitorMinute).fill(200), 429, 429])
  assert.equal(last.body.rest, false)
  assert.equal(last.went.length, 0)
  assert.equal((await call('POST', 'what is 2 plus 2?', { keys: ALL, net: () => says('That is 4.') })).code, 200)   // someone else still can
})
test('an IPv6 visitor cannot hop between their own addresses', () => {
  const v = (a) => visitor({ headers: { 'x-forwarded-for': a } }, 'today')
  assert.equal(v('2001:db8:1:2:aaaa::1'), v('2001:db8:1:2:bbbb:0:0:9'))
  assert.equal(v('2001:db8::1'), v('2001:db8:0:0::7'))
  assert.notEqual(v('2001:db8:1:2::1'), v('2001:db8:1:3::1'))
  assert.ok(!v('1.2.3.4').includes('1.2.3.4'))
})

// online, with the shared counter
async function online(redis, env = { KV_REST_API_URL: 'https://redis.test', KV_REST_API_TOKEN: 'test' }, method = 'POST') {
  Object.assign(process.env, { VERCEL: '1' }, env)
  try { return await call(method, 'what is 2 plus 2?', { keys: ALL, net: (u) => (u.includes('redis') ? redis() : says('That is 4.')) }) } finally { for (const k of ['VERCEL', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) delete process.env[k] }
}
const result = (n) => () => ({ ok: true, json: async () => ({ result: n }) })
test('online it asks the shared counter first', async () => {
  const r = await online(result(0))
  assert.equal(r.code, 200)
  assert.equal(r.went[0][0], 'https://redis.test')
  assert.equal(r.went[0][1][0], 'EVAL')
})
test('the day is over for the visitor or the site', async () => {
  for (const n of [2, 4]) { const r = await online(result(n)); assert.equal(r.code, 429); assert.equal(r.body.rest, true); assert.equal(r.went.length, 1) }
  for (const n of [1, 3]) assert.equal((await online(result(n))).body.rest, false)
})
test('no counter, or a broken one, means no AI', async () => {
  const none = await online(result(0), {})
  assert.equal(none.code, 503); assert.equal(none.went.length, 0)
  assert.equal((await online(result(0), {}, 'GET')).body.by, null)
  for (const bad of [() => { throw new Error('down') }, () => ({ ok: false, status: 500 }), result(undefined), result('0'), result(9)]) {
    const r = await online(bad)
    assert.equal(r.code, 503); assert.equal(r.body.rest, false); assert.equal(r.went.length, 1)
  }
})

test('a script gets more room and comes back with its code', async () => {
  const r = await call('POST', 'write me a python script', { keys: ALL, net: () => says('This says hi.\n```python\nprint("hi")\n```') })
  assert.deepEqual(r.body, { say: 'This says hi.', code: { lang: 'python', text: 'print("hi")' }, by: 'Cloudflare' })
  assert.equal(r.went[0][1].max_completion_tokens, 700)
})

test('one bad reply or a busy moment never ends the AI for the visitor', async () => {
  const q = 'write me smth in c++'
  const odd = await call('POST', q, { keys: ALL, net: () => says('') })
  assert.equal(odd.code, 200); assert.equal(odd.body.say, null); assert.ok(!odd.body.rest)
  const cut = await call('POST', q, { keys: ALL, net: () => ({ ok: true, json: async () => ({ choices: [{ finish_reason: 'length', message: { content: 'Here:\nint main() {' } }] }) }) })
  assert.equal(cut.body.say, null); assert.ok(!cut.body.rest)
  const fail = (status, text) => () => ({ ok: false, status, text: async () => text })
  assert.equal((await call('POST', q, { keys: ALL, net: fail(500, 'oops') })).body.rest, false)
  assert.equal((await call('POST', q, { keys: ALL, net: fail(429, 'Capacity temporarily exceeded') })).body.rest, false)
  assert.equal((await call('POST', q, { keys: ALL, net: () => { throw new Error('timeout') } })).body.rest, false)
  assert.equal((await call('POST', q, { keys: ALL, net: fail(429, 'you have used up your daily free allocation of 10,000 neurons') })).body.rest, true)
})
