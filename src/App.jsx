import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import photo from './assets/photo.png'
import Sea from './sea/Sea.jsx'
import { SWELLS } from './sea/Swell.jsx'
import { FACE } from './sea/FloatingBob.jsx'
import BobCrew from './components/BobCrew.jsx'
import NotFoundPage from './NotFoundPage.jsx'
import { Composer, Status, Thread, words } from './chat/Chat.jsx'
import { Icon } from './chat/gpui.jsx'
import BobFace from './components/BobFace.jsx'
import { GitHubMark, Sheet, WorkWithMe, XMark } from './chat/bits.jsx'
import { answer, FALLBACK, GREETING, topic, topicFromHash, TOPICS } from './chat/brain.js'
import { guarded, plain } from './chat/mind.js'
import { MindContext, useMind } from './chat/useMind.jsx'
import { listen } from './sound.js'

const readHash = () => window.location.hash.replace(/^#\/?/, '')
const known = (h) => h === '' || h === 'home' || !!topicFromHash(h)
const CALM = window.matchMedia('(prefers-reduced-motion: reduce)').matches

// A link like #work opens the chat and asks that question once the intro has
// finished. The intro always designs the home view, so the hash is parked.
const LANDING = topicFromHash(readHash())
const LOST = !known(readHash())
if (LANDING) window.history.replaceState(null, '', window.location.pathname + window.location.search + '#home')
// the scene module raises __bdsIntro; there is no intro on the 404 or for
// people who asked their system for less motion
const INTRO = !LOST && !CALM
if (!INTRO) window.__bdsIntro = false

const NAV = [
  { id: 'home', icon: 'new-chat-outline', label: 'New chat' },
  { id: 'about', icon: 'user-outline', label: 'About' },
  { id: 'work', icon: 'folder-open-outline', label: 'Work' },
  { id: 'play', icon: 'cube-outline', label: 'Play' },
  { id: 'contact', icon: 'mail-unread-outline', label: 'Contact' },
]

const hello = (typed) => ({ id: 'hello', say: [GREETING], next: ['about', 'work', 'sea-night'], first: true, typed })
let serial = Date.now()      // new numbers even when this file is swapped while the page is open

// Keep the app exactly as tall as the part of the screen you can see. Phones
// shrink that when the keyboard opens, and dvh alone doesn't notice.
function useVisibleHeight() {
  useLayoutEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    const fit = () => {
      // Safari 26 shrinks innerHeight with the keyboard too; the page's own height stays
      const keyboard = Math.max(root.clientHeight, window.innerHeight) - vv.height > 140 && vv.scale < 1.05
      root.classList.toggle('has-keyboard', keyboard || (window.innerHeight < 430 && window.innerWidth < 560))
      if (keyboard) {
        root.style.setProperty('--app-h', `${Math.round(vv.height)}px`)
        root.style.setProperty('--app-y', `${Math.round(vv.offsetTop)}px`)
      } else {
        root.style.removeProperty('--app-h')
        root.style.removeProperty('--app-y')
      }
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit) }
  }, [])
}

// Each item asks its question. A pill slides to the one you last asked. Its
// dim twin waits underneath it, slides out to the item you point at, and goes
// back under. It stands in the sidebar, and lies along the bottom of a phone.
function NavBar({ active, onPick }) {
  const items = useRef([])
  const [glint, setGlint] = useState(null)
  const [ghost, setGhost] = useState(null)    // the item it is out at
  const place = (i) => {
    const el = items.current[i]
    return { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }
  }
  useLayoutEffect(() => {
    const i = NAV.findIndex((n) => n.id === active)
    const move = (still) => setGlint((g) => (i < 0 ? g && { ...g, opacity: 0 } : { ...place(i), opacity: 1, transition: still ? 'none' : undefined }))
    move()
    let first = true                          // an observer always reports once at the start
    const ro = new ResizeObserver(() => { if (first) first = false; else move(true) })
    ro.observe(items.current[0])
    ro.observe(items.current[0].parentElement)
    return () => ro.disconnect()
  }, [active])
  const under = glint && { ...glint, opacity: undefined, transition: undefined }
  return (
    <nav className="nav-bar" aria-label="Quick questions" onMouseLeave={() => setGhost(null)}>
      <div className={`nav-ghost${ghost === null ? '' : ' is-on'}`} style={(ghost === null ? under : place(ghost)) || undefined} aria-hidden="true" />
      <div className="nav-glint" style={glint || undefined} aria-hidden="true" />
      {NAV.map(({ id, icon, label }, i) => (
        <button
          type="button" key={id} ref={(el) => { items.current[i] = el }} title={label}
          className={`nav-item${active === id ? ' is-active' : ''}`} aria-current={active === id || undefined}
          onClick={() => { setGhost(null); onPick(id) }}
          onMouseEnter={() => setGhost(id !== active && window.matchMedia('(hover: hover)').matches ? i : null)}
        >
          <Icon name={icon} size={18} /><span className="nav-item-label">{label}</span>
        </button>
      ))}
    </nav>
  )
}

// clicked through fast, the menu would leave a pile of questions nobody waited for
const unstarted = (ms) => {
  const i = ms.findLastIndex((m) => m.text)
  return i >= 0 && ms[i].picked && ms.slice(i + 1).every((m) => !m.say) ? ms.slice(0, i) : ms
}

function Portfolio({ onRoute }) {
  const sea = useRef(null)
  const timers = useRef([])
  const landing = useRef(LANDING || topicFromHash(readHash()))   // the latter: coming from the 404
  const [messages, setMessages] = useState(() => [hello(CALM || !!landing.current)])
  const log = useRef(messages)
  log.current = messages
  const [active, setActive] = useState('home')
  const [chatting, setChatting] = useState(false)
  const [afloat, setAfloat] = useState(CALM)     // Bob surfaces once he's done typing
  const [face, setFace] = useState(null)
  const [draft, setDraft] = useState(false)
  const [swell, setSwellLevel] = useState(0)
  const [folded, setFolded] = useState(false)
  // the greeting waits: the crew draws the page, then one of them types it
  const [drawing, setDrawing] = useState(() => INTRO && !!window.__bdsIntro)     // not again when coming back from the 404
  useEffect(() => {
    const done = () => setDrawing(false)
    window.addEventListener('bds:intro-done', done)
    return () => window.removeEventListener('bds:intro-done', done)
  }, [])

  const mind = useMind()
  const brain = useRef(mind)
  brain.current = mind
  const waiting = useRef(null)                  // the question that woke Bob's brain
  const show = useRef(null)                     // glides the transcript to a question

  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)) }
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }
  useEffect(() => clear, [])
  useVisibleHeight()

  const setSwell = useCallback((n) => { setSwellLevel(n); sea.current.setStorm(SWELLS[n].storm) }, [])
  const setSky = useCallback((id) => {
    const s = topic(id).sea
    const wild = s === 'storm' || s === 'kraken'
    setSwell(wild ? SWELLS.length - 1 : 0)
    if (!wild) sea.current.setHour(s === 'live' ? null : s)
    if (s === 'kraken') sea.current.kraken()
  }, [setSwell])

  // Bob thinks: his reply goes up empty, and the words arrive once they're checked
  const ponder = useCallback((question) => {
    const id = ++serial
    setMessages((ms) => [...ms, { id, say: null, next: FALLBACK.next, face: 'idea', topic: 'mind', question, at: Date.now(), step: 'think', typed: false }])
    brain.current.think(question).then((r) => {
      setMessages((ms) => ms.map((m) => (m.id === id && !m.say ? { ...m, ...r, step: 'type', card: ['ai', 'online', 'busy'].includes(r.how) ? null : 'contact', typed: CALM, ms: CALM ? Date.now() - m.at : undefined } : m)))
    })
  }, [])

  const wake = useCallback((question) => { waiting.current = question; brain.current.wake() }, [])

  const ask = useCallback((text, id, picked) => {
    clear()
    brain.current.hush()
    waiting.current = null
    let t = id ? topic(id) : answer(text)
    if (t === FALLBACK && guarded(text)) t = topic(guarded(text))
    const lost = t === FALLBACK
    const think = lost && (brain.current.state === 'awake' || brain.current.state === 'online')
    if (lost && brain.current.state === 'waking') waiting.current = text
    if (lost && brain.current.state === 'asleep') brain.current.known().then((yes) => { if (yes) wake(text) })
    const you = { id: ++serial, text, at: Date.now(), picked: picked && t.id }
    const reply = { id: ++serial, say: CALM ? t.say : null, will: t.say, card: t.card, next: t.next, face: t.face, topic: t.id, question: text, at: Date.now(), step: 'read', typed: CALM }
    // anything still being typed lands at once, so you never have to wait
    // and one picked from the menu that he hasn't started on makes way for the next
    setMessages((ms) => [...unstarted(ms).map((m) => (m.text || m.typed ? m : { ...m, say: m.say || m.will || plain(m.question), how: m.say ? m.how : 'stopped', typed: true, ms: Date.now() - m.at })), you])
    setChatting(true)
    setDraft(false)
    setFace(null)
    setAfloat(CALM)                               // he dives to go and type it
    if (t.sea !== undefined) setSky(t.id)
    setActive(NAV.some((n) => n.id === t.id) ? t.id : null)
    window.history.replaceState(null, '', `#${t.hash || 'home'}`)
    onRoute(t.id)
    // read it, match it, type it: each step shows for as long as it takes to see
    const step = (to) => setMessages((ms) => ms.map((m) => (m.id === reply.id && !m.typed ? { ...m, ...to } : m)))
    if (think) { later(() => ponder(text), CALM ? 0 : 480); return }
    later(() => setMessages((ms) => [...ms, { ...reply, at: Date.now() }]), CALM ? 0 : 420)
    if (CALM) return
    later(() => step({ step: 'match' }), 1120)
    later(() => step({ step: 'type', say: t.say }), 1850)
  }, [onRoute, setSky, ponder, wake])

  // the menu: every area is asked for once, and after that it leads back there
  const visit = useCallback((id) => {
    const had = log.current.findLast((m) => m.picked === id)
    if (!had) { ask(topic(id).ask, id, true); return }
    show.current(had.id)
    setActive(id)
    window.history.replaceState(null, '', `#${topic(id).hash || 'home'}`)
    onRoute(id)
  }, [ask, onRoute])

  const typed = useCallback((id) => {
    setMessages((ms) => ms.map((m) => (m.id === id && !m.typed ? { ...m, typed: true, ms: Date.now() - m.at } : m)))
    setAfloat(true)
  }, [])

  // awake: he jumps, and takes the question he was woken for
  useEffect(() => {
    if (mind.state !== 'awake') return
    sea.current?.throwBob()
    const q = waiting.current
    waiting.current = null
    if (q) later(() => { setAfloat(CALM); ponder(q) }, CALM ? 0 : 900)
  }, [mind.state, ponder])

  // the face that goes with an answer, worn for a moment when he's back up
  const newest = messages[messages.length - 1]
  useEffect(() => {
    if (!newest.typed || !newest.face) return
    setFace(FACE[newest.face])
    const t = setTimeout(() => setFace(null), 3400)
    return () => clearTimeout(t)
  }, [newest.id, newest.typed])

  // a deep link asks its question once the intro is over; its greeting is already there
  useEffect(() => {
    if (!landing.current || !messages[0].typed) return
    const t = landing.current
    let id = 0
    const go = () => { id = setTimeout(() => { landing.current = null; ask(t.ask, t.id) }, 700) }
    if (window.__bdsIntro) window.addEventListener('bds:intro-done', go, { once: true })
    else go()
    return () => { clearTimeout(id); window.removeEventListener('bds:intro-done', go) }
  }, [messages[0].typed, ask])

  // the bottle asks something you haven't asked yet
  const bottle = useCallback(() => {
    const had = new Set(log.current.map((m) => m.topic))
    const left = TOPICS.filter((t) => t.ask && t.sea === undefined && !had.has(t.id))
    const t = left[Math.floor(Math.random() * left.length)] || topic('about')
    later(() => ask(t.ask, t.id), CALM ? 0 : 420)
  }, [ask])

  const home = useCallback(() => {
    clear()
    brain.current.hush()
    waiting.current = null
    setMessages([hello(true)])
    setChatting(false)
    setActive('home')
    setFace(null)
    setAfloat(true)
    window.history.replaceState(null, '', '#home')
    onRoute('home')
  }, [onRoute])

  useEffect(() => {
    const onHash = () => {
      const h = readHash()
      if (h === '' || h === 'home') home()
      else if (topicFromHash(h)) { const t = topicFromHash(h); ask(t.ask, t.id) }
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [ask, home])

  const asked = messages.filter((m) => m.text)
  const typedWords = messages.reduce((n, m) => n + (m.say && m.typed ? words(m) : 0), 0)

  return (
    <MindContext value={mind}>
    <div className={`card${chatting ? ' is-chatting' : ''}${folded ? ' is-folded' : ''}${drawing ? ' is-drawing' : ''}`}>
      <aside className="side">
        <div className="brand">
          <span className="brand-bob"><BobFace /></span>
          <span className="brand-name">sloemo</span><code>PORTFOLIO</code>
          <button type="button" className="act fold-side" aria-label={folded ? 'Open the sidebar' : 'Fold the sidebar'} aria-expanded={!folded} onClick={() => setFolded(!folded)}><Icon name="panel-left-outline" /></button>
        </div>
        <NavBar active={active} onPick={(id) => (id === 'home' ? home() : visit(id))} />
        <div className="turns">
          <h2>This chat</h2>
          {asked.length
            ? <ul>{asked.map((m) => <li key={m.id}><button type="button" onClick={() => show.current(m.id)}>{m.text}</button></li>)}</ul>
            : <p>Your questions show up here.</p>}
        </div>
        <button type="button" className="side-foot" onClick={() => ask(topic('harness').ask, 'harness')}>Chat design from my DeepSeek Harness GPUI</button>
      </aside>

      <main className="main">
        <Sea ref={sea} afloat={afloat} rough={swell > 0} quest={swell === 3} onLive={() => setSwell(0)} onBottle={bottle} bobProps={{ face, lookDown: draft }} />

        <header className="who">
          <div className="photo-tile"><img src={photo} alt="Nehal Kanak" /></div>
          <div className="name-block">
            <h1 className="name">Nehal <span className="nick">&ldquo;Sloemo&rdquo; </span>Kanak</h1>
            <span className="role">design engineer<span className="role-more"> · Figma to production</span></span>
          </div>
          <div className="actions">
            <a className="view-resume" href="/Nehal-Kanak-Resume.pdf" target="_blank" rel="noreferrer">
              <Sheet /><span><span className="view">view </span>resume</span>
            </a>
            <div className="home-socials">
              <a className="home-social" href="https://x.com/sloemo_dzn" target="_blank" rel="noreferrer" aria-label="X (Twitter)"><XMark size={15} /></a>
              <a className="home-social" href="https://github.com/sloemo01" target="_blank" rel="noreferrer" aria-label="GitHub"><GitHubMark size={18} /></a>
            </div>
            <WorkWithMe />
          </div>
        </header>

        <Thread messages={messages} handle={show} onTyped={typed} onAsk={ask} setSky={setSky} onWake={wake} />

        <div className="dock">
          <Composer
            onSend={ask} swell={swell} setSwell={setSwell}
            onDraft={(n) => { setDraft(n > 0); if (n > 0) sea.current?.splash(0.45) }}
            onFocus={(on) => { if (!on) setDraft(false) }}
          />
          <Status turns={asked.length} step={newest.question && !newest.typed ? newest.step : null} since={newest.at} typed={typedWords} draft={draft} />
        </div>
      </main>
    </div>
    </MindContext>
  )
}

export default function App() {
  useEffect(listen, [])
  const [lost, setLost] = useState(LOST)
  const [route, setRoute] = useState(LOST ? '404' : 'home')
  useEffect(() => {
    const onHash = () => {
      const ok = known(readHash())
      setLost(!ok)
      setRoute(ok ? topicFromHash(readHash())?.id || 'home' : '404')
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  // Offline shows the 404. Safari can say it is offline when it isn't, so the
  // server is asked first (the service worker leaves HEAD requests alone).
  useEffect(() => {
    if (navigator.onLine) return
    let on = true
    fetch('/', { method: 'HEAD', cache: 'no-store' }).catch(() => { if (on) { setLost(true); setRoute('404') } })
    return () => { on = false }
  }, [])
  // Vercel only tracks pushState, so each topic is reported as its own page
  const path = `/${route}`
  return (
    <>
      {lost ? <NotFoundPage /> : <Portfolio onRoute={setRoute} />}
      {INTRO && !lost ? <BobCrew /> : null}
      <Analytics route={path} path={path} />
      <SpeedInsights route={path} />
    </>
  )
}
