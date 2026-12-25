import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { aboutNehal, honest, notesFor, plain, prompt, unpack } from './mind.js'
import { wantsCode } from './brain.js'

// Bob's brain. Online it's a free AI service behind api/bob.js, ready on any
// device. On the device it's asleep until a visitor wakes it.
//   state  none (neither) | online | asleep | waking | awake | failed
const MODEL = 'onnx-community/Qwen3-0.6B-ONNX-OPT'
const MIND = createContext({ state: 'none' })
export const MindContext = MIND.Provider
export const useMindContext = () => useContext(MIND)

// Computers with a real graphics chip only. Phones report WebGPU too, but
// Safari there closes a page that uses this much memory.
async function able() {
  if (!navigator.gpu || matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/.test(navigator.userAgent) || navigator.deviceMemory < 4) return null
  const gpu = await navigator.gpu.requestAdapter().catch(() => null)
  if (!gpu || gpu.info?.isFallbackAdapter) return null
  return gpu.features.has('shader-f16') ? { dtype: 'q4f16', size: '390 MB' } : { dtype: 'q4', size: '440 MB' }
}

// said instead of an answer when a limit is what stopped it
const WAIT = {
  busy: "That's a lot of questions at once. Give me a minute, then ask me again.",
  resting: "I've answered all I can for now. Ask me about Nehal's work, I always know that.",
}

export const ABLE = able().catch(() => null)          // asked once, as the page loads
// who answers online, or null when no service is set up
const ONLINE = fetch('/api/bob').then((r) => (r.ok ? r.json() : null)).then((r) => r?.by || null).catch(() => null)

const remember = (on) => { try { on ? localStorage.setItem('bob-awake', '1') : localStorage.removeItem('bob-awake') } catch { /* private window */ } }
// woken before, and the weights are still on this device
async function known() {
  try {
    if (!localStorage.getItem('bob-awake')) return false
    return (await (await caches.open('transformers-cache')).keys()).some((r) => r.url.includes(MODEL) && r.url.includes('.onnx_data'))
  } catch { return false }
}

export function useMind() {
  const [state, setState] = useState('none')
  const [progress, setProgress] = useState(0)
  const [kit, setKit] = useState(null)
  const [by, setBy] = useState(null)
  const online = useRef(null)
  const asking = useRef(null)
  const worker = useRef(null)
  const jobs = useRef(new Map())
  const serial = useRef(0)
  const nap = useRef(0)

  useEffect(() => {
    let on = true
    Promise.all([ABLE, ONLINE]).then(([k, who]) => {
      if (!on) return
      online.current = who
      setBy(who)
      setKit(k)
      if (who || k) setState(who ? 'online' : 'asleep')
    })
    return () => { on = false; clearTimeout(nap.current); worker.current?.terminate(); worker.current = null }
  }, [])

  const end = useCallback((next) => {
    worker.current?.terminate()
    worker.current = null
    for (const j of jobs.current.values()) j.reject(new Error('asleep'))
    jobs.current.clear()
    setProgress(0)
    setState(online.current ? 'online' : next)
  }, [])

  // Leaving the site frees the model, and so does half a minute in another tab.
  // It stays on this device, so the next question for it wakes him again.
  useEffect(() => {
    let away = 0
    const leave = () => { if (worker.current) end('asleep') }
    const look = () => {
      clearTimeout(away)
      if (document.hidden && state === 'awake') away = setTimeout(leave, 30000)
    }
    look()
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', look)
    return () => { clearTimeout(away); window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', look) }
  }, [state, end])

  const wake = useCallback(() => {
    if (worker.current || !kit) return
    setState('waking')
    const w = new Worker(new URL('./mind.worker.js', import.meta.url), { type: 'module' })
    worker.current = w
    w.onerror = () => end('failed')
    w.onmessage = ({ data }) => {
      const job = jobs.current.get(data.id)
      if (data.progress) setProgress(data.progress)
      else if (data.ready) { remember(true); setState('awake') }
      else if (data.text && job) job.text += data.text
      else if (data.done && job) { jobs.current.delete(data.id); job.resolve(job.text) }
      else if (data.error) { console.error('mind:', data.error); end('failed') }
    }
    w.postMessage({ load: { model: MODEL, dtype: kit.dtype } })
  }, [kit, end])

  const sleep = useCallback(() => { remember(false); end('asleep') }, [end])

  // -> { say, how, notes }. The whole reply is checked before anyone sees it.
  const think = useCallback(async (question) => {
    const notes = aboutNehal(question) ? notesFor(question).length : null
    if (notes === 0) return { say: plain(question), how: 'none', notes }
    const settle = ({ say, code }, how) => (say && honest(say, question) ? { say: [say], code, how, notes } : { say: plain(question), how: 'dropped', notes })
    if (!worker.current || state !== 'awake') {
      const stop = asking.current = new AbortController()
      const late = setTimeout(() => stop.abort(), 25000)
      try {
        const r = await fetch('/api/bob', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: question.slice(0, 400) }), signal: stop.signal })
        if (!r.ok) {
          const { rest } = await r.json().catch(() => ({}))
          // no more AI for now: the written answers take over, and it's tried again later
          if (rest) {
            online.current = null
            setBy(null)
            setState((s) => (s === 'online' ? (kit ? 'asleep' : 'none') : s))
            clearTimeout(nap.current)
            nap.current = setTimeout(() => { online.current = by; setBy(by); setState((s) => (s === 'asleep' || s === 'none' ? 'online' : s)) }, 15 * 60000)
          }
          const how = rest ? 'resting' : r.status === 429 ? 'busy' : 'failed'
          return { say: notes === null && WAIT[how] ? [WAIT[how]] : plain(question), how, notes }
        }
        return { ...settle(await r.json(), 'online'), by }
      } catch {
        return { say: plain(question), how: 'failed', notes }
      } finally { clearTimeout(late) }
    }
    const id = ++serial.current
    const slow = setTimeout(() => worker.current?.postMessage({ stop: true }), 20000)
    try {
      const raw = await new Promise((resolve, reject) => {
        jobs.current.set(id, { text: '', resolve, reject })
        worker.current.postMessage({ id, messages: prompt(question), most: wantsCode(question) ? 400 : 120 })
      })
      return settle(unpack(raw, question), 'ai')
    } catch {
      return { say: plain(question), how: 'failed', notes }
    } finally { clearTimeout(slow) }
  }, [state, by, kit])
  const hush = useCallback(() => { asking.current?.abort(); if (jobs.current.size) worker.current?.postMessage({ stop: true }) }, [])

  return useMemo(() => ({ state, by, progress, size: kit?.size, wake, sleep, think, hush, known }), [state, by, progress, kit, wake, sleep, think, hush])
}

const pct = (p) => `${Math.round(p * 100)}%`
export const brainLabel = (m) => ({ online: 'Online', asleep: 'Asleep', waking: m.progress ? pct(m.progress) : 'Waking', awake: 'Awake', failed: "Won't start" })[m.state]

export const Bar = ({ value }) => (
  <div className={`bar${value ? '' : ' is-waiting'}`} role="progressbar" aria-label="Waking up Bob's brain" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${value || 0.08})` }} /></div>
)

export function BrainMenu() {
  const m = useMindContext()
  if (m.state === 'online') return (
    <>
      <header>Bob&rsquo;s brain<small>{m.by}</small></header>
      <p>Bob answers what I never wrote an answer for, and he can be wrong. Those questions are sent to {m.by}, an outside AI service, so keep anything private out of them.</p>
      {m.size ? <><p>He can also run on your device. That&rsquo;s one download, about {m.size}, and what you type stays here.</p><button type="button" className="pill" onClick={m.wake}>run him on my device</button></> : null}
    </>
  )
  return (
    <>
      <header>Bob&rsquo;s brain<small>Qwen3 0.6B</small></header>
      <p>{m.state === 'awake'
        ? 'Awake and running on your device. Bob answers what I never wrote an answer for, and he can be wrong. He goes back to sleep when you leave.'
        : `A small AI for questions I never wrote an answer for. It downloads once, about ${m.size}, and runs on your device, so what you type stays here.`}</p>
      {m.state === 'waking' ? <Bar value={m.progress} /> : null}
      {m.state === 'failed' ? <p className="is-bad">It couldn&rsquo;t start on this device. The written answers still work.</p> : null}
      {m.state === 'asleep' || m.state === 'failed'
        ? <button type="button" className="pill is-solid" onClick={m.wake}>{m.state === 'failed' ? 'try again' : 'wake him up'}</button>
        : <button type="button" className="pill" onClick={m.sleep}>{m.state === 'waking' ? 'cancel' : 'put him to sleep'}</button>}
    </>
  )
}
