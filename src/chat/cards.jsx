import { Atom } from './gpui.jsx'
import { Bar, useMindContext } from './useMind.jsx'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, CloudLightning, Copy, Download, FileText, Globe, Moon, Package, Scale, Radio, Send, Sun, Sunrise, Sunset } from 'lucide-react'
import WaterButton from '../components/WaterButton.jsx'
import PenSlider from '../components/PenSlider.jsx'
import WorkWithMeButton from '../components/WorkWithMeButton.jsx'
import AddToCartButton from '../components/AddToCartButton.jsx'
import ModelPicker from '../components/ModelPicker.jsx'
import { note, play, setSound, useSound } from '../sound.js'
import { reflections } from '../sea/reflect.js'
import BobFace from '../components/BobFace.jsx'
import { downloadComponent } from '../components/downloads.js'
import { EMAIL } from './brain.js'
import { GitHubMark, WorkWithMe, XMark } from './bits.jsx'
import dioramaMp4 from '../assets/work/diorama.mp4'
import dioramaJpg from '../assets/work/diorama.jpg'
import wakelyMp4 from '../assets/work/wakely.mp4'
import wakelyJpg from '../assets/work/wakely.jpg'
import isoMp4 from '../assets/work/isom3trics.mp4'
import isoJpg from '../assets/work/isom3trics.jpg'
import atomCover from '../assets/work/atom.webp'
import typeCover from '../assets/work/typography.webp'
import figma from '../assets/icons/figma.svg'
import photoshop from '../assets/icons/photoshop.svg'
import illustrator from '../assets/icons/illustrator.svg'
import vscode from '../assets/icons/vscode.svg'
import procreate from '../assets/procreate.svg'

const TOOLS = [['figma', figma, '#a259ff'], ['photoshop', photoshop, '#31a8ff'], ['illustrator', illustrator, '#ff9a00'], ['procreate', procreate, '#f0608a'], ['vs code', vscode, '#2aa9f3']]
const LANGS = ['rust', 'python', 'html', 'css', 'java', 'javascript', 'typescript', 'react', 'sql', 'c++']

const GH = 'https://github.com/sloemo01'
const PROJECTS = [
  {
    id: 'harness', name: 'DeepSeek Harness GPUI', tag: 'rust · gpui · in progress', art: 'harness',
    desc: 'A native Rust rewrite of the open source agent harness: backend, desktop app and browser version.',
    repo: `${GH}/deepseek-harness-gpui`,
  },
  {
    id: 'diorama', name: 'Diorama', tag: 'three.js · code kit', video: dioramaMp4, poster: dioramaJpg,
    desc: 'A playbook and kit for tiny staged scenes on a slab, in pixel art or stroked toon.',
    repo: `${GH}/diorama`, pkg: 'https://www.npmjs.com/package/@sloemo/diorama',
  },
  {
    id: 'wakely', name: 'Wakely', tag: 'swift · macOS', video: wakelyMp4, poster: wakelyJpg,
    desc: 'A menu bar app that keeps your Mac working with the lid closed.',
    repo: `${GH}/wakely`, site: 'https://wake-ly.app',
  },
  {
    id: 'isometrics', name: 'isom3trics', tag: 'three.js · mechanisms', video: isoMp4, poster: isoJpg,
    desc: 'Interactive figures of objects and machines you can turn and operate.',
    repo: `${GH}/isom3trics`, pkg: 'https://www.npmjs.com/package/isom3trics',
  },
  {
    id: 'bob', name: 'bob', tag: 'character · react library', art: 'bob',
    desc: 'A morphing character with 24 faces. He built this page while you watched.',
    repo: `${GH}/bob`, pkg: 'https://www.npmjs.com/package/@sloemo/bob',
  },
  {
    id: 'portfolio', name: 'This portfolio', tag: 'react · webgl · open source', art: 'site',
    desc: 'The page you are on: the chat, the 3D sea, the ghost ship and bob. Take it apart and use what you like.',
    repo: `${GH}/sloemo-portfolio`, license: `${GH}/sloemo-portfolio/blob/main/LICENSE`,
  },
]

// a silent loop that only plays while it's on screen
function Loop({ src, poster, label }) {
  const ref = useRef(null)
  useEffect(() => {
    const v = ref.current
    if (!v || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const io = new IntersectionObserver(([e]) => { e.isIntersecting ? v.play().catch(() => {}) : v.pause() }, { threshold: 0.3 })
    io.observe(v)
    return () => io.disconnect()
  }, [])
  return <video ref={ref} src={src} poster={poster} muted loop playsInline preload="none" aria-label={label} />
}

// the harness, drawn small: the same three parts this page is made of
function HarnessArt() {
  return (
    <div className="mini" aria-hidden="true">
      <div className="mini-side"><i /><b /><b /><b className="on" /><b /></div>
      <div className="mini-main">
        <span className="mini-me" /><span className="mini-l w80" /><span className="mini-l w60" />
        <span className="mini-tool"><em />cargo build --release</span><span className="mini-l w70" />
        <div className="mini-box"><i /></div>
      </div>
    </div>
  )
}

function Project({ p, wide }) {
  return (
    <article className={`work${wide ? ' is-wide' : ''}`}>
      <a className={`work-art is-${p.art || 'video'}`} href={p.site || p.repo} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden="true">
        {p.video ? <Loop src={p.video} poster={p.poster} label={p.name} /> : p.art === 'bob' ? <BobFace /> : p.art === 'site' ? <LiveSea /> : <HarnessArt />}
      </a>
      <div className="work-text">
        <h3>{p.name}</h3>
        <span className="work-tag">{p.tag}</span>
        <p>{p.desc}</p>
        <div className="work-links">
          <a href={p.repo} target="_blank" rel="noreferrer"><GitHubMark size={15} />code</a>
          {p.site ? <a href={p.site} target="_blank" rel="noreferrer"><Globe size={15} />site</a> : null}
          {p.pkg ? <a href={p.pkg} target="_blank" rel="noreferrer"><Package size={15} />npm</a> : null}
          {p.license ? <a href={p.license} target="_blank" rel="noreferrer"><Scale size={15} />MIT license</a> : null}
        </div>
      </div>
    </article>
  )
}

const BEHANCE = 'https://www.behance.net'
const CRAFTS = [
  { id: 'brand', name: 'branding', what: 'Atom brand identity', href: `${BEHANCE}/gallery/252735627/Atom-Brand-Identity-Guidelines`, img: atomCover },
  { id: 'type', name: 'typography', what: 'lettering and type', href: `${BEHANCE}/gallery/214319029/typography`, img: typeCover },
]

// fetched and decoded while the answer is still being typed, so that they come
// in with their tile and not after it
const held = []
export const warm = (kind) => {
  if ((kind !== 'about' && kind !== 'crafts') || held.length) return
  for (const { img } of CRAFTS) { const i = new Image(); i.src = img; i.decode().catch(() => {}); held.push(i) }
}

// The sea at the top of the page through a second window that follows Bob.
// He isn't part of the 3D picture, so his drawing is copied along with it.
function LiveSea() {
  const ref = useRef(null), twin = useRef(null)
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d')
    let seen = false, n = 0, mid = null, drawn = ''
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting })
    io.observe(c)
    const look = (sea) => {
      if (!seen || n++ % 2 || !sea.width) return
      const w = Math.min(640, Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1))), h = Math.round(w * c.clientHeight / c.clientWidth)
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
      const S = sea.getBoundingClientRect(), k = c.clientHeight / S.height, wide = Math.min(S.width, c.clientWidth / k)
      const bob = document.querySelector('.float-bob'), B = bob?.getBoundingClientRect()
      const want = Math.max(wide / 2, Math.min(S.width - wide / 2, B ? B.left + B.width / 2 - S.left : S.width * 0.62))
      mid = mid === null ? want : mid + (want - mid) * 0.12
      const left = Math.max(0, Math.min(S.width - wide, mid - wide / 2)), px = sea.width / S.width
      g.drawImage(sea, left * px, 0, wide * px, sea.height, 0, 0, w, h)
      const t = twin.current, skin = bob?.querySelector('.float-bob-skin')
      if (!skin) return
      if (skin.outerHTML !== drawn) t.innerHTML = drawn = skin.outerHTML
      t.style.cssText = `width:${bob.offsetWidth}px;height:${bob.offsetHeight}px;visibility:${bob.style.visibility};--dry:${bob.style.getPropertyValue('--dry')};transform:translate(${((B.left - S.left - left) * k).toFixed(2)}px,${((B.top - S.top) * k).toFixed(2)}px) scale(${k.toFixed(4)})`
    }
    reflections.add(look)
    return () => { reflections.delete(look); io.disconnect() }
  }, [])
  return <><canvas ref={ref} /><span className="twin-bob" ref={twin} aria-hidden="true" /></>
}

const WEATHER = [['sea-sunset', 'sunset'], ['sea-night', 'night'], ['sea-storm', 'a storm'], ['sea-calm', 'live']]
function Crafts({ setSky }) {
  const [at, setAt] = useState(0)
  return (
    <div className="deeds">
      {CRAFTS.map((c) => (
        <a className={`deed is-${c.id}`} key={c.id} href={c.href} target="_blank" rel="noreferrer">
          <span className="deed-art"><img src={c.img} alt="" draggable="false" /></span>
          <strong>{c.name}<ArrowUpRight size={15} /></strong><small>{c.what}</small>
        </a>
      ))}
      <button type="button" className="deed is-3d" onClick={() => { setSky(WEATHER[at][0]); setAt((at + 1) % WEATHER.length) }}>
        <span className="deed-art"><LiveSea /><span className="deed-try">try {WEATHER[at][1]}</span></span>
        <strong>3D</strong><small>this portfolio is the example</small>
      </button>
    </div>
  )
}

// The stack is also an instrument: every name is a key. Run along the row with
// the mouse, press one, or drag a finger across.
function useKeys() {
  const M = useRef({ down: false, last: null, rang: 0 }).current
  const ring = (el, light) => {
    if (!el) return
    M.last = el; M.rang = performance.now()
    note(+el.dataset.note, el.dataset.on, light ? { emphasis: 'subtle' } : undefined)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const dip = (key, by) => key?.querySelector('.cap').animate([{ transform: 'none' }, { transform: `translateY(${by}px)`, offset: 0.22 }, { transform: `translateY(${-by * 0.3}px)`, offset: 0.6 }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
    dip(el, light ? 4 : 6)
    for (const li of [el.parentNode.previousElementSibling, el.parentNode.nextElementSibling]) dip(li?.firstElementChild, 1.5)
    el.querySelector('.cap').animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], { duration: 620, pseudoElement: '::after' })
  }
  const keyAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('.key')
  const up = () => { M.down = false; M.last = null }
  return {
    onPointerDown: (e) => { M.down = true; if (e.pointerType === 'mouse') ring(e.target.closest('.key')) },
    onPointerMove: (e) => {
      const el = keyAt(e)
      if (e.pointerType === 'mouse') {
        // a page that scrolls under a resting mouse isn't somebody playing
        if (el && el !== M.last && (e.movementX || e.movementY) && navigator.userActivation?.hasBeenActive !== false) ring(el, !M.down)
        else if (!el) M.last = null
      } else if (M.down && el && el !== M.last && (M.last || Math.abs(e.movementX) > 1)) ring(el)
    },
    onPointerUp: (e) => { M.down = false; if (e.pointerType !== 'mouse') M.last = null }, onPointerCancel: up, onPointerLeave: up,
    onClick: (e) => { if (performance.now() - M.rang > 350) ring(e.target.closest('.key')) },      // a tap, or the keyboard
  }
}

function Stack() {
  const keys = useKeys(), sound = useSound()
  return (
    <div className="panel stack keys" {...keys}>
      <div className="stack-head">
        <span className="label">app stack</span>
        <span className="stack-hint">
          {sound ? <><span className="by-mouse">hover or click, they all play</span><span className="by-touch">tap or slide, they all play</span></> : <button type="button" onClick={() => setSound(true)}>turn the sound on to play these</button>}
          <svg viewBox="0 0 34 30" width="34" height="30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path pathLength="1" d="M2 7C12 1 27 4 25 25" /><path pathLength="1" d="M18.5 19.5 25 26l5-7.5" /></svg>
        </span>
      </div>
      <ul className="tools">
        {TOOLS.map(([name, src, color], i) => <li key={name}><button type="button" className="key" style={{ '--c': color }} data-note={i} data-on="glass"><span className="cap"><img src={src} alt="" draggable="false" />{name}</span></button></li>)}
      </ul>
      <span className="label">language stack</span>
      <ul className="langs">{LANGS.map((l, i) => <li key={l}><button type="button" className="key" data-note={i} data-on="marimba"><span className="cap">{l}</span></button></li>)}</ul>
    </div>
  )
}

// The pen slider plays a scale: a note for every tenth, up and down.
const boing = () => note(0, 'plank')
function PenToy() {
  const at = useRef(0), runs = useRef([])
  useEffect(() => () => runs.current.forEach(clearTimeout), [])
  const slide = useCallback((value) => {
    const to = Math.floor(value / 10 + 0.001), from = at.current, way = Math.sign(to - from)
    if (!way) return
    at.current = to
    runs.current.forEach(clearTimeout)
    // a jump runs through the notes in between, as the handle glides past them
    runs.current = Array.from({ length: Math.abs(to - from) }, (_, i) => {
      const n = from + way * (i + 1)
      return setTimeout(() => { note(n, 'marimba', { emphasis: 'subtle' }); if (n === 10) note(5, 'glass') }, i * 32)
    })
  }, [])
  return <PenSlider onSlide={slide} onBounce={boing} />
}

const feel = { pick: () => play('select'), star: () => note(7, 'glass'), unstar: () => note(2, 'glass'), slide: (n) => note(n + 1, 'glass'), fast: () => play('toggle'), team: () => play('toggle'), open: () => play('open', { emphasis: 'subtle' }), close: () => play('close', { emphasis: 'subtle' }) }
const Picker = () => <ModelPicker onFeel={(what, n) => feel[what]?.(n)} />
const TOYS = [
  ['picker', 'model picker', 'from deepseek harness', Picker],
  ['water', 'water button', 'webgl ripples', WaterButton],
  ['pen', 'pen slider', 'rubber-band physics', PenToy],
  ['wwm', 'work with me', 'eyes · blush · blink', WorkWithMeButton],
  ['atc', 'add to cart', 'waapi timeline', AddToCartButton],
]
const Play = () => (
  <div className="toys">
    {TOYS.map(([key, name, tag, Toy]) => (
      <section className={`toy is-${key}`} key={key} aria-label={name}>
        <header>
          <h3>{name}</h3><span>{tag}</span>
          <button type="button" onClick={() => downloadComponent(key)} aria-label={`Download the ${name} source`} title="Download source (MIT)"><Download size={15} /></button>
        </header>
        <div className="toy-stage"><Toy /></div>
      </section>
    ))}
  </div>
)

function CopyEmail() {
  const [done, setDone] = useState(false)
  useEffect(() => { if (done) { const t = setTimeout(() => setDone(false), 1800); return () => clearTimeout(t) } }, [done])
  return (
    <button type="button" className="pill" onClick={() => navigator.clipboard?.writeText(EMAIL).then(() => setDone(true), () => {})}>
      {/* both labels lie in the same place, so the button never changes size */}
      <span className={`swap${done ? ' is-done' : ''}`}><span className="swap-a"><Copy size={16} />{EMAIL}</span><span className="swap-b" aria-live="polite" aria-hidden={!done}><Check size={16} />copied</span></span>
    </button>
  )
}
const Contact = () => (
  <div className="row">
    <WorkWithMe />
    <a className="pill" href="https://x.com/sloemo_dzn" target="_blank" rel="noreferrer"><XMark size={14} /><span>DM on X</span></a>
    <CopyEmail />
  </div>
)

const Resume = () => (
  <div className="panel resume">
    <span className="resume-icon"><FileText size={22} strokeWidth={1.6} /></span>
    <span className="resume-name">Nehal Kanak, resume<small>PDF, 1 page</small></span>
    <a className="pill is-solid" href="/Nehal-Kanak-Resume.pdf" target="_blank" rel="noreferrer">open<ArrowUpRight size={15} /></a>
    <a className="round" href="/Nehal-Kanak-Resume.pdf" download aria-label="Download the resume"><Download size={17} /></a>
  </div>
)

const SKIES = [['sea-dawn', 'sunrise', Sunrise], ['sea-noon', 'noon', Sun], ['sea-sunset', 'sunset', Sunset], ['sea-night', 'night', Moon], ['sea-storm', 'storm', CloudLightning], ['sea-calm', 'live', Radio]]
const Skies = ({ setSky }) => (
  <div className="row">
    {SKIES.map(([id, name, Icon]) => <button type="button" className="pill" key={id} onClick={() => setSky(id)}><Icon size={16} />{name}</button>)}
  </div>
)

// no answer was written: offer Bob's brain, where the device can run it
function Wake({ question, onWake }) {
  const m = useMindContext()
  if (m.state === 'waking') return <div className="wake"><span>{m.progress ? `Waking up Bob’s brain, ${Math.round(m.progress * 100)}%` : 'Waking up Bob’s brain'}</span><Bar value={m.progress} /></div>
  if (m.state !== 'asleep') return null
  return (
    <div className="wake">
      <button type="button" className="pill is-solid" onClick={() => onWake(question)}><Atom />let bob try</button>
      <small>Wakes up a small AI on your device. One download, about {m.size}.</small>
    </div>
  )
}

const Forward = ({ question, onWake }) => (
  <>
  <Wake question={question} onWake={onWake} />
  <div className="row">
    <a className={`pill${useMindContext().state === 'asleep' ? '' : ' is-solid'}`} href={`mailto:${EMAIL}?subject=${encodeURIComponent('A question from your portfolio')}&body=${encodeURIComponent(question)}`}>
      <Send size={15} />email it to Nehal
    </a>
    <a className="pill" href="https://x.com/sloemo_dzn" target="_blank" rel="noreferrer"><XMark size={14} /><span>DM on X</span></a>
  </div>
  </>
)

export default function Card({ kind, question, setSky, onWake }) {
  if (kind === 'work') return <div className="works">{PROJECTS.map((p, i) => <Project p={p} key={p.id} wide={i === 0 || p.art === 'site'} />)}</div>
  if (kind.startsWith('work:')) return <div className="works"><Project p={PROJECTS.find((p) => p.id === kind.slice(5))} wide /></div>
  if (kind === 'about') return <div className="about"><Crafts setSky={setSky} /><Stack /></div>
  if (kind === 'crafts') return <Crafts setSky={setSky} />
  if (kind === 'stack') return <Stack />
  if (kind === 'play') return <Play />
  if (kind === 'contact') return <Contact />
  if (kind === 'resume') return <Resume />
  if (kind === 'sea') return <Skies setSky={setSky} />
  if (kind === 'forward') return <Forward question={question} onWake={onWake} />
  return null
}
