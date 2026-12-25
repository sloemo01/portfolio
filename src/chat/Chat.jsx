import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import TypebobTyping from '../components/TypebobTyping.jsx'
import Swell, { SWELLS } from '../sea/Swell.jsx'
import Card, { warm } from './cards.jsx'
import { TOPICS, topic } from './brain.js'
import { BrainMenu, brainLabel, useMindContext } from './useMind.jsx'
import { Atom, calm, fly, Icon, launchFrom } from './gpui.jsx'
import { setSound, useSound } from '../sound.js'
import { Pop, Scroll, Seat, Torph } from './motion.jsx'

const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
export const words = (m) => m.say.join(' ').split(' ').length

function CopyButton({ text }) {
  const [done, setDone] = useState(false)
  useEffect(() => { if (done) { const t = setTimeout(() => setDone(false), 1000); return () => clearTimeout(t) } }, [done])
  return (
    <button type="button" className="act" aria-label={done ? 'Copied' : 'Copy'} onClick={() => navigator.clipboard?.writeText(text).then(() => setDone(true), () => {})}>
      <Icon name={done ? 'check-outline' : 'copy-outline'} />
    </button>
  )
}

// a script from Bob's AI, under what he typed
function Code({ lang, text }) {
  return (
    <figure className="code">
      <figcaption>{lang}<CopyButton text={text} /></figcaption>
      <pre tabIndex={0} aria-label={`${lang} code`}><code>{text}</code></pre>
    </figure>
  )
}

// What Bob is doing, one step at a time in one line that turns into the next.
// When he is done it reads "Took 3.2s" and unfolds into what really happened.
const STEPS = {
  read: { icon: 'search-outline', say: () => 'Reading your question' },
  match: { icon: 'goal-outline', say: (m) => (m.topic === 'fallback' || m.topic === 'mind' ? 'Looking for an answer that fits' : `Matching it to ${m.topic}`) },
  think: { say: () => 'Bob is thinking' },
  type: { icon: 'edit-outline', say: () => 'Typing it out' },
}
function Process({ m }) {
  const [open, setOpen] = useState(false)
  const step = m.typed ? null : m.step
  if (m.typed && !m.ms) return null
  return (
    <div className={`process${step ? '' : ' is-done'}`}>
      <button type="button" aria-expanded={open} disabled={!!step} onClick={() => setOpen(!open)}>
        <span className="step" aria-hidden="true">{step ? <span key={step} className={`does-${step}`}>{STEPS[step].icon ? <Icon name={STEPS[step].icon} /> : <Atom size={16} />}</span> : null}</span>
        <Torph className={step ? 'shimmer' : ''} text={step ? STEPS[step].say(m) : `Took ${(m.ms / 1000).toFixed(1)}s`} />
        <Icon name="chevron-down-outline" size={14} className={open ? 'is-open' : ''} />
      </button>
      <div className={`fold${open ? ' is-open' : ''}`}><ul>
        <li><Icon name="search-outline" size={14} />Read <q>{m.question}</q></li>
        <li><Icon name="goal-outline" size={14} />{m.topic === 'fallback' || m.topic === 'mind' ? 'Found no written answer that fits' : <>Matched it to <code>{m.topic}</code></>}</li>
        {m.notes ? <li><Icon name="folder-open-outline" size={14} />Picked {m.notes} of Nehal&rsquo;s notes to answer from</li> : null}
        <li><Icon name="edit-outline" size={14} />{(m.how === 'online' && `${m.by} wrote it, an outside AI service`) || HOW[m.how] || (m.say ? `Bob typed ${words(m)} words, no AI involved` : '')}</li>
      </ul></div>
    </div>
  )
}

const HOW = {
  ai: 'Qwen3 0.6B wrote it on your device',
  dropped: "Dropped what the AI wrote, it wasn't good enough",
  none: "Nothing in the notes, so the AI wasn't asked",
  failed: "The AI couldn't answer",
  busy: 'Too many questions at once for the AI, so this one is written',
  resting: "The AI has reached its limit, so it's written answers for now",
  stopped: 'You asked something else first',
}

// one of Nehal's messages. Bob types it once, then the typing scene unmounts
// and plain text takes its exact place, so a long thread costs nothing. What
// comes after the text makes room for itself instead of appearing.
const Reply = memo(function Reply({ m, last, onTyped, onAsk, setSky, onWake }) {
  useEffect(() => warm(m.card), [m.card])
  const text = (
    <div className="msg-text">
      {m.typed
        ? m.say.map((s, i) => <p key={i}>{s}</p>)
        : m.say && (
          <>
            <span className="sr-only">{m.say.join(' ')}</span>
            <TypebobTyping texts={m.say} hostClass="msg-typing" earlyOnRole={m.first} onDone={() => onTyped(m.id)} />
          </>
        )}
    </div>
  )
  return (
    <div className="msg from-nehal">
      {m.question ? <Seat><Process m={m} /></Seat> : null}
      {text}
      {m.typed && m.code ? <Seat slow className="msg-card"><Code {...m.code} /></Seat> : null}
      {m.typed && m.card ? <Seat slow className="msg-card"><Card kind={m.card} question={m.question} setSky={setSky} onWake={onWake} /></Seat> : null}
      {m.typed && m.question ? (
        <Seat>
          <div className="acts">
            <CopyButton text={[...m.say, ...(m.code ? [m.code.text] : [])].join('\n\n')} />
            <time>{clock(m.at)}</time>
            {m.how === 'ai' || m.how === 'online' ? <span className="by-ai">Bob&rsquo;s AI, can be wrong</span> : null}
          </div>
        </Seat>
      ) : null}
      {m.typed && m.next ? (
        <Seat className={last ? '' : 'is-shut'}>
          <div className="next" inert={(!last) ? '' : undefined}>
            {m.next.map((id) => <button type="button" key={id} onClick={() => onAsk(topic(id).ask, id)}>{topic(id).ask}</button>)}
          </div>
        </Seat>
      ) : null}
    </div>
  )
})

const Mine = memo(function Mine({ m }) {
  const ref = useRef(null)
  useLayoutEffect(() => fly(ref.current), [])
  return (
    <div className="msg from-you" id={`ask-${m.id}`}>
      <p className="bubble" ref={ref}>{m.text}</p>
      <div className="acts"><time>{clock(m.at)}</time><CopyButton text={m.text} /></div>
    </div>
  )
})

// One glide moves the transcript, and it has one goal: the newest line at the
// bottom, or your question at the top once the answer is taller than the
// window. The goal is read every frame, so whatever still grows is followed.
export function Thread({ messages, handle, onTyped, onAsk, setSky, onWake }) {
  const scroller = useRef(null)
  const inner = useRef(null)
  const goal = useRef(null)               // an id to keep in sight | 'end' | null: the reader scrolls
  const stir = useRef(() => {})
  const lastAsk = messages.findLast((m) => m.text)?.id

  useEffect(() => {
    const s = scroller.current
    let raf = 0, at = 0, then = 0
    const frame = (now) => {
      raf = 0
      if (goal.current === null) return
      const end = s.scrollHeight - s.clientHeight
      const q = goal.current === 'end' ? null : document.getElementById(`ask-${goal.current}`)
      const to = Math.max(0, q ? Math.min(end, q.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop - 14) : end)
      if (Math.abs(at - s.scrollTop) > 1.5) at = s.scrollTop
      at += (to - at) * (calm() ? 1 : 1 - Math.exp(-Math.min(0.05, (now - then) / 1000) * 11))
      then = now
      if (Math.abs(to - at) < 0.4) { s.scrollTop = to; return }
      s.scrollTop = at
      raf = requestAnimationFrame(frame)
    }
    stir.current = () => { if (!raf) { then = performance.now() - 16; at = s.scrollTop; raf = requestAnimationFrame(frame) } }
    const ro = new ResizeObserver(() => stir.current())
    ro.observe(inner.current)
    ro.observe(s)
    // From here on the reader scrolls. Coming back down to the end hands it over
    // again, but only on the way down, or the first small step up would be undone.
    let was = s.scrollTop
    const take = () => { goal.current = null }
    const off = new AbortController(), opts = { passive: true, signal: off.signal }
    s.addEventListener('scroll', () => {
      if (goal.current === null && s.scrollTop > was && s.scrollHeight - s.scrollTop - s.clientHeight < 25) goal.current = 'end'
      was = s.scrollTop
    }, opts)
    s.addEventListener('touchmove', take, opts)
    s.addEventListener('pointerdown', (e) => { if (e.target === s && e.offsetX >= s.clientWidth) take() }, opts)   // its scroll bar
    // the wheel works from anywhere in the window, not just over the messages
    const card = s.closest('.card')
    card.addEventListener('wheel', (e) => {
      if (e.ctrlKey || s.contains(e.target)) { take(); return }
      for (let n = e.target; n && n !== card; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      take()
      s.scrollTop += e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? s.clientHeight : 1)
    }, opts)
    card.addEventListener('keydown', (e) => {
      const page = { PageUp: -1, PageDown: 1 }[e.key]
      if (s.contains(e.target)) { if (page || /^(Arrow|Home|End)/.test(e.key)) take() } else if (page && !e.defaultPrevented) { e.preventDefault(); take(); s.scrollBy({ top: page * s.clientHeight * 0.85, behavior: calm() ? 'auto' : 'smooth' }) }
    }, { signal: off.signal })
    return () => { cancelAnimationFrame(raf); ro.disconnect(); off.abort() }
  }, [])
  useLayoutEffect(() => { goal.current = lastAsk ?? 'end'; stir.current() }, [lastAsk])
  handle.current = (id) => { goal.current = id; stir.current() }

  return (
    <div className="thread" ref={scroller} role="log" aria-label="Chat with Nehal" tabIndex={-1}>
      <div className="column" ref={inner}>
        {messages.map((m, i) => (m.text
          ? <Mine key={m.id} m={m} />
          : <Reply key={m.id} m={m} last={i === messages.length - 1} onTyped={onTyped} onAsk={onAsk} setSky={setSky} onWake={onWake} />))}
      </div>
    </div>
  )
}

// The line under the message box: how far the chat has come, or what goes on now.
export function Status({ turns, step, since, typed, draft }) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!step) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [!step, since])
  const secs = Math.max(0, Math.round((now - since) / 1000))
  const doing = { read: 'reading', match: 'finding the answer', think: 'thinking', type: 'typing' }[step]
  const text = doing ? `Turn ${turns} · Bob is ${doing}${secs ? ` · ${secs}s` : ''}`
    : draft ? `Turn ${turns + 1} · you're typing`
      : turns ? `${turns} ${turns === 1 ? 'turn' : 'turns'} · ${typed} words`
        : 'Bob is listening'
  return (
    <div className="status">
      {doing ? <span className="busy" aria-hidden="true"><i /><i /><i /></span> : null}
      <Torph text={text} />
    </div>
  )
}

// sits next to send, where a chat keeps its voice
function SoundButton() {
  const on = useSound()
  return (
    <button type="button" className={`sound${on ? '' : ' is-off'}`} data-quiet aria-pressed={on} aria-label="Sound" title={on ? 'Turn the sound off' : 'Turn the sound on'} onClick={() => setSound(!on)}>
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6.5 8.8H3.5v6.4h3L11 19z" /><path className="near" d="M14.6 9.2a4 4 0 0 1 0 5.6" /><path className="far" d="M17.4 6.4a8 8 0 0 1 0 11.2" /><path className="cross" d="M15.4 9.4l5.2 5.2M20.6 9.4l-5.2 5.2" />
      </svg>
    </button>
  )
}

const COMMANDS = TOPICS.filter((t) => t.ask)

// what "/" and the plus button open: every question the chat can answer
function Commands({ rows, at, setAt, onPick }) {
  const list = useRef(null)
  useEffect(() => {
    const l = list.current, li = l.children[at]
    if (!li) return
    if (li.offsetTop - 6 < l.scrollTop) l.scrollTop = li.offsetTop - 6
    else if (li.offsetTop + li.offsetHeight + 6 > l.scrollTop + l.clientHeight) l.scrollTop = li.offsetTop + li.offsetHeight + 6 - l.clientHeight
  }, [at])
  return (
    <>
      <Scroll listRef={list} role="listbox" aria-label="Questions" id="commands">
        {rows.map((t, i) => (
          <li
            key={t.id} role="option" aria-selected={i === at} id={`command-${i}`} className={i === at ? 'is-at' : ''}
            onPointerMove={() => setAt(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => onPick(t)}
          ><code>/{t.id}</code><span>{t.ask}</span></li>
        ))}
      </Scroll>
      <div className="menu-keys" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd>Move</span><span><kbd>↵</kbd>Ask</span><span><kbd>esc</kbd>Close</span></div>
    </>
  )
}

const DARES = ['bob is relaxed', 'bob likes the wind', 'bob holds on', 'bob is not having fun', 'bob, get out of the water']

export function Composer({ onSend, onDraft, onFocus, swell, setSwell }) {
  const [text, setText] = useState('')
  const mind = useMindContext()
  const [menu, setMenu] = useState(null)      // 'commands' | 'swell' | 'brain' | null
  const [at, setAt] = useState(0)
  const ref = useRef(null)
  const root = useRef(null)
  const query = text.startsWith('/') ? text.slice(1).toLowerCase().trim() : null
  const rows = useMemo(() => COMMANDS.filter((t) => !query || ` ${t.id.replace('-', ' ')} ${t.ask.toLowerCase()}`.includes(` ${query}`)), [query])
  const listing = (menu === 'commands' || (query !== null && menu !== 'closed')) && rows.length > 0

  const change = (v) => {
    setText(v)
    setAt(0)
    if (!v.startsWith('/') || menu === 'commands') setMenu(null)
    onDraft(v.length)
  }
  const send = (v, id) => {
    if (!v) { ref.current.focus(); return }
    launchFrom(ref.current, root.current)
    root.current.classList.add('is-sent')         // the hint waits until the text has left
    setTimeout(() => root.current?.classList.remove('is-sent'), 260)
    setMenu(null)
    change('')
    onSend(v, id)
  }
  const pick = (t) => send(t.ask, t.id)

  // grow with the text, up to about five lines
  useLayoutEffect(() => {
    const el = ref.current
    const was = el.offsetHeight
    el.style.transition = 'none'
    el.style.height = 'auto'
    const to = Math.min(el.scrollHeight, 132)
    el.style.height = `${was}px`
    if (was !== to) void el.offsetHeight
    el.style.transition = ''
    el.style.height = `${to}px`
  }, [text])
  useEffect(() => {
    // "/" or any letter starts a message from anywhere on the page
    const onKey = (e) => {
      if (e.key === 'Escape') setMenu('closed')
      if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1 || e.key === ' ' || window.__bdsIntro) return
      if (e.target.closest?.('input, textarea, select, [role=slider]')) return
      ref.current.focus()
    }
    // caught on the way down, because Bob and the sea keep their presses to themselves
    const onOutside = (e) => { if (!e.target.closest?.('.menu, .plus, .picker')) setMenu('closed') }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onOutside, true)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onOutside, true) }
  }, [])

  const ready = text.trim() && !(listing && query !== null)
  return (
    <form className="composer" ref={root} onSubmit={(e) => { e.preventDefault(); send(text.trim()) }}>
      <Pop open={listing} className="commands"><Commands rows={rows} at={Math.min(at, rows.length - 1)} setAt={setAt} onPick={pick} /></Pop>
      <Pop open={menu === 'swell'} className="swell-menu"><header>Sea<Torph text={DARES[swell]} /></header><Swell level={swell} onLevel={setSwell} /></Pop>
      <Pop open={menu === 'brain'} className="brain-menu"><BrainMenu /></Pop>
      <textarea
        ref={ref} rows={1} value={text} maxLength={500} placeholder="Message Nehal, or / for questions" aria-label="Message Nehal" enterKeyHint="send"
        aria-controls={listing ? 'commands' : undefined} aria-activedescendant={listing ? `command-${at}` : undefined}
        onChange={(e) => change(e.target.value)}
        onFocus={() => onFocus(true)} onBlur={() => onFocus(false)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (listing && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            setAt((at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length)
          } else if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            if (listing) pick(rows[Math.min(at, rows.length - 1)])
            else send(text.trim())
          }
        }}
      />
      <div className="composer-row">
        <button type="button" className={`plus${listing ? ' is-open' : ''}`} aria-label="All questions" aria-expanded={listing} onClick={() => { setAt(0); setMenu(listing ? 'closed' : 'commands'); ref.current.focus({ preventScroll: true }) }}><Icon name="plus-outline" size={14} /></button>
        <button type="button" className="picker" aria-expanded={menu === 'swell'} onClick={() => setMenu(menu === 'swell' ? null : 'swell')}>
          Sea<Torph text={SWELLS[swell].name} /><Icon name="chevron-down-outline" size={14} className={menu === 'swell' ? 'is-open' : ''} />
        </button>
        {mind.state === 'none' ? null : (
          <button type="button" className={`picker brain is-${mind.state}`} aria-label={`Brain ${brainLabel(mind)}`} aria-expanded={menu === 'brain'} onClick={() => setMenu(menu === 'brain' ? null : 'brain')}>
            Brain<Torph text={brainLabel(mind)} /><Icon name="chevron-down-outline" size={14} className={menu === 'brain' ? 'is-open' : ''} />
          </button>
        )}
        <SoundButton />
        <button type="submit" className={`send${ready ? ' is-ready' : ''}`} aria-label="Send" onPointerDown={(e) => e.preventDefault()}><Icon name="composer-send-exact" size={18} /></button>
      </div>
    </form>
  )
}
