import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Home, User, Component, Archive, Mail, Eye, X } from 'lucide-react'
import photo from './assets/photo.png'
import Water from './Water.jsx'
import WaterButton, { buttonSvgUri } from './components/WaterButton.jsx'
import PenSlider, { PenIcon, TrackChevrons, SlideToDesign } from './components/PenSlider.jsx'
import WorkWithMeButton from './components/WorkWithMeButton.jsx'

const NAV_ITEMS = [
  { icon: Home, label: 'home' },
  { icon: User, label: 'about' },
  { icon: Component, label: 'components' },
  { icon: Archive, label: 'archive' },
  { icon: Mail, label: 'contact me' },
]

// Two eyes from the Figma design (node 1:19) — tall dark ovals with a
// white highlight. Both glints share ONE direction (from the eyes'
// midpoint to the cursor) and orbit at a fixed radius — circular motion,
// perfectly in sync. Smoothed per frame + a slow circular idle drift.
function FollowEyes() {
  const glintL = useRef(null)
  const glintR = useRef(null)
  const root = useRef(null)
  const target = useRef({ x: 0, y: 0 })
  const dir = useRef({ x: 0, y: 0 })   // shared smoothed direction
  const idleT = useRef(0)
  const coarse = useRef(false)          // touch device (no cursor)
  const reduced = useRef(false)
  const wanderNext = useRef(0)          // next saccade time (mobile)
  const blinkNext = useRef(0)           // next blink time
  const blinking = useRef(false)

  useEffect(() => {
    coarse.current = window.matchMedia('(pointer: coarse)').matches
    reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    blinkNext.current = 2500 + Math.random() * 2500   // first blink after 2.5–5s

    const onMove = (e) => {
      if (coarse.current) return   // touch devices wander instead
      target.current = { x: e.clientX, y: e.clientY }
    }
    const onTouch = (e) => {
      const t = e.touches ? e.touches[0] : null
      if (t) {
        // eyes roll to where you touched
        target.current = { x: t.clientX, y: t.clientY }
        const btn = root.current && root.current.closest('.work-with-me')
        if (btn) btn.classList.add('is-touched')   // blush blooms
      }
    }
    const onTouchEnd = () => {
      const btn = root.current && root.current.closest('.work-with-me')
      if (btn) btn.classList.remove('is-touched')
    }

    let raf = 0
    const tick = (now) => {
      const elL = glintL.current
      const elR = glintR.current
      if (elL && elR) {
        // reference = the EYES' rects (fixed) — not the glints' (they
        // move with the transform, which created a feedback loop)
        const eyeL = elL.parentElement.getBoundingClientRect()
        const eyeR = elR.parentElement.getBoundingClientRect()
        const cx = (eyeL.left + eyeL.width / 2 + eyeR.left + eyeR.width / 2) / 2
        const cy = (eyeL.top + eyeL.height / 2 + eyeR.top + eyeR.height / 2) / 2

        // mobile: random saccades — re-roll the target every 1.5–3.5s so
        // the eyes scan around like real eyes (no cursor involved)
        if (coarse.current && !reduced.current && now > wanderNext.current) {
          wanderNext.current = now + 1500 + Math.random() * 2000
          const a = Math.random() * Math.PI * 2
          const r = 30 + Math.random() * 40
          target.current = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }
        }

        // blink: random 2.5–5s interval, closed for 300ms
        if (!reduced.current && now > blinkNext.current && !blinking.current) {
          blinking.current = true
          blinkNext.current = now + 2500 + Math.random() * 2500
          if (root.current) root.current.classList.add('is-blinking')
          setTimeout(() => {
            blinking.current = false
            if (root.current) root.current.classList.remove('is-blinking')
          }, 300)
        }

        const dx = target.current.x - cx
        const dy = target.current.y - cy
        const dist = Math.max(1, Math.hypot(dx, dy))
        // normalize → pure direction (this is what makes it circular)
        const dirX = dx / dist
        const dirY = dy / dist
        // smooth the direction toward the target
        const ease = 0.15
        dir.current.x += (dirX - dir.current.x) * ease
        dir.current.y += (dirY - dir.current.y) * ease
        // slow circular idle drift — same for both eyes
        idleT.current += 0.015
        const drift = 0.4
        const ax = Math.cos(idleT.current) * drift
        const ay = Math.sin(idleT.current) * drift
        // orbit radius — big enough to sweep the WHOLE eye edge to edge
        const R = 7
        const fx = dir.current.x * R + ax
        const fy = dir.current.y * R + ay
        // centered glint: -50% offsets + the orbit — symmetric travel
        const t = `translate(calc(-50% + ${fx}px), calc(-50% + ${fy}px))`
        elL.style.transform = t
        elR.style.transform = t
      }
      raf = requestAnimationFrame(tick)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('touchstart', onTouch, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    raf = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('touchstart', onTouch)
      window.removeEventListener('touchend', onTouchEnd)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <span className="follow-eyes" ref={root} aria-hidden="true">
      <span className="follow-eye">
        <span className="follow-glint" ref={glintL} />
      </span>
      <span className="follow-eye">
        <span className="follow-glint" ref={glintR} />
      </span>
      {/* blush ovals per the Figma (1:19) — fade in on hover / touch */}
      <span className="follow-blush left" />
      <span className="follow-blush right" />
    </span>
  )
}

function HomeCard({ hidden = false }) {
  return (
    <div className="card">
      {/* light top */}
      <div className="card-top" />
      {/* dark bottom */}
      <div className="card-bottom" />

      {/* moving water in the top area */}
      <div className="koi-zone">
        <Water hidden={hidden} />
      </div>

      {/* photo tile straddling the boundary */}
      <div className="photo-tile">
        <img src={photo} alt="sloemo" />
      </div>

      {/* socials — below the banner on desktop, bottom right on mobile */}
      <div className="home-socials">
        <a
          className="home-social"
          href="https://x.com/sloemo_dzn"
          target="_blank"
          rel="noreferrer"
          aria-label="X (Twitter)"
        >
          <img src="https://cdn.simpleicons.org/x/ffffff" alt="X" />
        </a>
        <a
          className="home-social"
          href="https://github.com/sloemo01"
          target="_blank"
          rel="noreferrer"
          aria-label="GitHub"
        >
          <img src="https://cdn.simpleicons.org/github/ffffff" alt="GitHub" />
        </a>
      </div>

      {/* work with me — bottom right, eyes follow the cursor */}
      <a className="work-with-me" href="mailto:sloemodzn@gmail.com">
        <FollowEyes />
        <span>work with me</span>
      </a>

      {/* content */}
      <div className="content">
        <div className="name-block">
          <span className="name">sloemo</span>
          <span className="role">design · motion · code</span>
        </div>
        <p className="tagline">
          Hey, I design and build playful, tactile user interfaces, 3D
          stuff and brand related works that you won't forget!
        </p>
        <div className="meta-row">
          <span className="meta">IN</span>
          <span className="meta">open to work</span>
          <span className="meta">2026</span>
        </div>
      </div>
    </div>
  )
}

const TOOLS = [
  { name: 'figma', src: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/figma/figma-original.svg' },
  { name: 'photoshop', src: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/photoshop/photoshop-plain.svg' },
  { name: 'illustrator', src: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/illustrator/illustrator-plain.svg' },
  { name: 'procreate', src: '/src/assets/procreate.svg' },
  { name: 'blender', src: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/blender/blender-original.svg' },
  { name: 'vs code', src: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/vscode/vscode-original.svg' },
  { name: 'hermes agent', src: 'https://api.iconify.design/thesvg:nousresearch-hermes.svg' },
]

const LANGS = ['python', 'html', 'css', 'java', 'javascript', 'react', 'sql', 'c++']

const SKILLS = [
  {
    author: 'emilkowalski',
    skill: 'improve-animations',
    desc: 'Surveys a codebase\'s animation and motion code as a senior motion advisor, then produces prioritized audits and self-contained implementation plans.',
    repo: 'https://github.com/emilkowalski/skills',
    avatar: 'https://github.com/emilkowalski.png?size=80',
  },
  {
    author: 'shadcn',
    skill: 'improve',
    desc: 'Surveys any codebase as a senior advisor and produces prioritized, self-contained implementation plans for other agents to execute.',
    repo: 'https://github.com/shadcn/improve',
    avatar: 'https://github.com/shadcn.png?size=80',
  },
  {
    author: 'nextlevelbuilder',
    skill: 'ui-ux-pro-max',
    desc: 'Comprehensive UI/UX design intelligence — 50+ styles, 97 palettes, 119 UX guidelines and 9 technology stacks for professional interfaces.',
    repo: 'https://github.com/nextlevelbuilder/ui-ux-pro-max-skill',
    avatar: 'https://github.com/nextlevelbuilder.png?size=80',
  },
  {
    author: 'wshobson',
    skill: 'interaction-design',
    desc: 'Designs and implements microinteractions, motion design, transitions and user feedback patterns for delightful user experiences.',
    repo: 'https://github.com/wshobson/agents',
    avatar: 'https://github.com/wshobson.png?size=80',
  },
  {
    author: 'Leonxlnx',
    skill: 'taste-skill',
    desc: 'Senior UI/UX frontend skill that enforces anti-slop design decisions, motion quality and architecture discipline for landing pages and portfolios.',
    repo: 'https://github.com/Leonxlnx/taste-skill',
    avatar: 'https://github.com/Leonxlnx.png?size=80',
  },
]

function AboutPage() {
  return (
    <div className="about-page">
      <div className="about-head">
        <span className="about-kicker">about me</span>
        <h2 className="about-title">
          Designer &amp; design engineer
        </h2>
      </div>

      <p className="about-bio">
        I'm Nehal Kanak, also known as sloemo — a designer and design
        engineer working across design, code, and visual experimentation.
        I take products from Figma to production, crafting interfaces,
        interactions, and immersive web experiences with modern frontend
        technologies, motion, WebGL, and 3D.
      </p>
      <p className="about-bio">
        I'm also an illustrator, graphic designer, developer, and Blender
        artist, with a focus on creating digital experiences where design
        and technology feel seamlessly connected.
      </p>

      <div className="about-stack">
        <span className="stack-label">app stack</span>
        <div className="about-tools">
          {TOOLS.map(({ name, src }) => (
            <div className="tool-tile" key={name}>
              <span className="tool-icon">
                <img src={src} alt={name} />
              </span>
              <span className="tool-name">{name}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="lang-stack">
        <span className="stack-label">language stack</span>
        <div className="lang-buttons">
          {LANGS.map((lang) => (
            <button type="button" className="lang-btn" key={lang}>
              {lang}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function ComponentsPage() {
  const [expanded, setExpanded] = useState(null) // 'water' | 'pen' | null
  const [phase, setPhase] = useState('idle') // idle | opening | open | closing
  const [active, setActive] = useState(null) // component actually running
  const gridRef = useRef(null)
  const pageRef = useRef(null)
  const cardRefs = useRef({})
  const origRects = useRef({})
  const phaseRef = useRef('idle')
  const setPhaseBoth = (p) => {
    phaseRef.current = p
    setPhase(p)
  }

  // Split-task box morph (the ONLY pattern this engine animates — both
  // endpoints must be inline numeric values; class/percentage targets
  // freeze at t=0). Inline styles pin the card to its small rect with
  // transitions OFF (no "click" from the containing-block jump), then a
  // separate task writes the full-page numeric targets inline — the base
  // transition animates pin → page. No transform → border stays a real
  // 1px, corners stay real throughout.
  const open = (key) => {
    if (phaseRef.current !== 'idle') return
    const card = cardRefs.current[key]
    const grid = gridRef.current
    const page = pageRef.current
    if (!card || !grid || !page) return
    const from = card.getBoundingClientRect()
    const to = page.getBoundingClientRect()
    origRects.current[key] = from
    // keep the grid's height stable while the card leaves flow
    grid.style.minHeight = `${grid.getBoundingClientRect().height}px`
    // pin the grid rows so the siblings never move while the morphing
    // card leaves flow (auto rows collapse / stretch — the "blink down"
    // jump). Mobile: 3 single-column rows. Desktop: 2 rows (row 1 holds
    // water + pen, row 2 holds wwm).
    if (window.matchMedia('(max-width: 768px)').matches) {
      const rows = ['water', 'pen', 'wwm'].map((k) => {
        const el = cardRefs.current[k]
        return el ? `${el.getBoundingClientRect().height}px` : 'auto'
      })
      grid.style.gridTemplateRows = rows.join(' ')
    } else {
      const h1 = Math.max(
        cardRefs.current.water?.getBoundingClientRect().height ?? 0,
        cardRefs.current.pen?.getBoundingClientRect().height ?? 0
      )
      const h2 = cardRefs.current.wwm?.getBoundingClientRect().height ?? 0
      grid.style.gridTemplateRows = `${h1}px ${h2}px`
    }
    // pin WITHOUT transition — the containing block changes (grid → page)
    card.style.transition = 'none'
    card.style.position = 'absolute'
    card.style.top = `${from.top - to.top}px`
    card.style.left = `${from.left - to.left}px`
    card.style.width = `${from.width}px`
    card.style.height = `${from.height}px`
    card.style.zIndex = 20
    // commit the pin, then write the full-page targets in a SEPARATE task
    void card.offsetWidth
    card.style.transition = ''
    setTimeout(() => {
      card.style.top = '0px'
      card.style.left = '0px'
      card.style.width = `${to.width}px`
      card.style.height = `${to.height}px`
      setExpanded(key)
      setPhaseBoth('opening')
    }, 0)
    setTimeout(() => {
      setPhaseBoth('open')
      setActive(key) // NOW the component starts working
    }, 500)
  }

  const close = (key) => {
    if (phaseRef.current !== 'open' || expanded !== key) return
    setActive(null) // stop the component first
    const card = cardRefs.current[key]
    const grid = gridRef.current
    const orig = origRects.current[key]
    if (!card || !grid || !orig) return
    const page = pageRef.current
    const to = page ? page.getBoundingClientRect() : { top: 0, left: 0 }
    // write the cell targets in a separate task — the transition animates
    // page → cell
    setTimeout(() => {
      card.style.top = `${orig.top - to.top}px`
      card.style.left = `${orig.left - to.left}px`
      card.style.width = `${orig.width}px`
      card.style.height = `${orig.height}px`
      setExpanded(null)
      setPhaseBoth('closing')
    }, 0)
    setTimeout(() => {
      // snap back into flow (already at the cell coords — no visual jump)
      card.style.transition = 'none'
      card.style.position = ''
      card.style.removeProperty('top')
      card.style.removeProperty('left')
      card.style.removeProperty('width')
      card.style.removeProperty('height')
      card.style.removeProperty('z-index')
      void card.offsetWidth
      card.style.transition = ''
      grid.style.minHeight = ''
      grid.style.gridTemplateRows = ''   // release the row pin
      setPhaseBoth('idle')
    }, 500)
  }

  const onEye = (key) => {
    if (phaseRef.current === 'opening' || phaseRef.current === 'closing') return
    if (phaseRef.current === 'open') {
      if (expanded === key) {
        close(key)
        return
      }
      // switching: close the open one, then open the clicked one once
      // the close has fully landed (poll — timers can be throttled)
      const prev = expanded
      close(prev)
      const tryOpen = () => {
        if (phaseRef.current === 'idle') open(key)
        else setTimeout(tryOpen, 100)
      }
      setTimeout(tryOpen, 480)
      return
    }
    open(key)
  }

  const isOpen = (key) => (phase === 'open' || phase === 'opening') && expanded === key
  const isMorphing = phase === 'opening' || phase === 'closing'

  return (
    <div className="components-page" ref={pageRef}>
      <div className="about-head">
        <span className="about-kicker">components</span>
        <h2 className="about-title">
          Little things that
          <br />
          feel alive
        </h2>
      </div>

      <p className="about-bio">
        Small interactive pieces I've built — each one is a self-contained
        experiment in motion, physics, and feel. Tap the eye to open one.
      </p>

      <div className="components-grid" ref={gridRef}>
        <div
          className={`component-card${isOpen('water') ? ' is-expanded' : ''}${isMorphing ? ' is-morphing' : ''}`}
          ref={(el) => (cardRefs.current.water = el)}
        >
          <div className="component-head">
            <span className="component-name">water button</span>
            <div className="component-head-right">
              <span className="component-tag">webgl ripples</span>
              <button
                type="button"
                className="component-eye"
                onClick={() => onEye('water')}
                aria-label={isOpen('water') ? 'Close water button' : 'Open water button'}
              >
                {isOpen('water') ? <X size={16} strokeWidth={2} /> : <Eye size={16} strokeWidth={2} />}
              </button>
            </div>
          </div>
          {active === 'water' ? (
            <WaterButton />
          ) : (
            <div className="component-preview">
              {/* the preview mirrors the REAL component's idle state —
                  same classes, same sizing — so the swap at the land
                  step is invisible */}
              <div className="wb-column">
                <div className="wb-toggle" role="group" aria-label="Payment scenario">
                  <span className="wb-toggle-option active">Success</span>
                  <span className="wb-toggle-option">Failure</span>
                  <span className="wb-toggle-thumb success" aria-hidden="true" />
                </div>
                <div
                  className="wb-water-button"
                  style={{ backgroundImage: `url("${buttonSvgUri}")` }}
                >
                  <span className="wb-pay-label">Click to pay</span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div
          className={`component-card${isOpen('pen') ? ' is-expanded' : ''}${isMorphing ? ' is-morphing' : ''}`}
          ref={(el) => (cardRefs.current.pen = el)}
        >
          <div className="component-head">
            <span className="component-name">pen slider</span>
            <div className="component-head-right">
              <span className="component-tag">rubber-band physics</span>
              <button
                type="button"
                className="component-eye"
                onClick={() => onEye('pen')}
                aria-label={isOpen('pen') ? 'Close pen slider' : 'Open pen slider'}
              >
                {isOpen('pen') ? <X size={16} strokeWidth={2} /> : <Eye size={16} strokeWidth={2} />}
              </button>
            </div>
          </div>
          {active === 'pen' ? (
            <PenSlider />
          ) : (
            <div className="component-preview">
              {/* the pen preview mirrors the REAL component (same ps-
                  classes, same structure) so the swap is invisible */}
              <div className="ps-slider-wrap">
                <div className="ps-slide-text-wrap">
                  <SlideToDesign static />
                </div>
                <div className="ps-shell">
                  <div className="ps-track">
                    <div className="ps-chevron-fade">
                      <TrackChevrons />
                    </div>
                    <div className="ps-handle" style={{ left: '1.87%' }}>
                      <PenIcon size={130} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div
          className={`component-card${isOpen('wwm') ? ' is-expanded' : ''}${isMorphing ? ' is-morphing' : ''}`}
          ref={(el) => (cardRefs.current.wwm = el)}
        >
          <div className="component-head">
            <span className="component-name">work with me</span>
            <div className="component-head-right">
              <span className="component-tag">eyes · blush · blink</span>
              <button
                type="button"
                className="component-eye"
                onClick={() => onEye('wwm')}
                aria-label={isOpen('wwm') ? 'Close work with me' : 'Open work with me'}
              >
                {isOpen('wwm') ? <X size={16} strokeWidth={2} /> : <Eye size={16} strokeWidth={2} />}
              </button>
            </div>
          </div>
          {active === 'wwm' ? (
            <WorkWithMeButton />
          ) : (
            <div className="component-preview">
              <WorkWithMeButton static />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ArchivePage() {
  return (
    <div className="archive-page">
      <div className="about-head">
        <span className="about-kicker">archive</span>
        <h2 className="about-title">
          Skills worth
          <br />
          keeping
        </h2>
      </div>

      <p className="about-bio">
        Design and motion skills I've collected — each one sharpens how my
        agents design. Click the arrow to open the repository.
      </p>

      <div className="archive-list">
        {SKILLS.map(({ author, skill, desc, repo, avatar }) => (
          <div className="archive-toast" key={skill}>
            <img className="archive-pfp" src={avatar} alt={author} />
            <div className="archive-body">
              <span className="archive-author">{author}</span>
              <span className="archive-skill">{skill}</span>
              <p className="archive-desc">{desc}</p>
            </div>
            <a
              className="archive-arrow"
              href={repo}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${skill} repository`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </a>
          </div>
        ))}
      </div>
    </div>
  )
}

function ContactPage() {
  return (
    <div className="contact-page">
      <div className="contact-head">
        <div className="contact-head-text">
          <span className="about-kicker">contact me</span>
          <h2 className="about-title">
            Let's build something
            <br />
            worth remembering
          </h2>
        </div>
        <a
          className="dm-x-btn"
          href="https://x.com/sloemo_dzn"
          target="_blank"
          rel="noreferrer"
          aria-label="DM me on X"
        >
          <img
            src="https://cdn.simpleicons.org/x/ffffff"
            alt="X logo"
          />
        </a>
      </div>

      <p className="about-bio">
        Got a project, an idea, or just want to say hi? My inbox is always
        open — drop a message and I'll get back to you.
      </p>

      <form
        className="contact-form"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="contact-row">
          <label className="contact-field">
            <span className="contact-label">name</span>
            <input type="text" placeholder="your name" />
          </label>
          <label className="contact-field">
            <span className="contact-label">email</span>
            <input type="email" placeholder="you@email.com" />
          </label>
        </div>
        <label className="contact-field">
          <span className="contact-label">message</span>
          <div className="contact-textarea-wrap">
            <textarea rows={4} placeholder="tell me about your project..." />
          </div>
        </label>
        <button type="submit" className="contact-send">
          send message
        </button>
      </form>
    </div>
  )
}

export default function App() {
  const [active, setActive] = useState(0) // 'home' selected on refresh
  const navRef = useRef(null)
  const itemRefs = useRef([])
  const [glint, setGlint] = useState({ left: 0, width: 0 })

  // Measure the active item's real position and park the glint exactly over
  // it — the CSS transition then SLIDES it there on every click.
  const placeGlint = useCallback(() => {
    const nav = navRef.current
    const item = itemRefs.current[active]
    if (!nav || !item) return
    const nr = nav.getBoundingClientRect()
    const ir = item.getBoundingClientRect()
    setGlint({
      left: ir.left - nr.left + 3,
      width: ir.width - 6,
    })
  }, [active])

  useLayoutEffect(() => {
    placeGlint()
    const raf = requestAnimationFrame(placeGlint) // after fonts/layout settle
    window.addEventListener('resize', placeGlint)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', placeGlint)
    }
  }, [placeGlint])

  return (
    <div className="page">
      {/* home stays mounted so the water + slider survive page switches;
          it's hidden with a blur-out when another page is active */}
      <div className={active === 0 ? 'home-slot' : 'home-slot is-hidden'}>
        <HomeCard hidden={active !== 0} />
      </div>
      {active === 1 ? <AboutPage /> : null}
      {active === 2 ? <ComponentsPage /> : null}
      {active === 3 ? <ArchivePage /> : null}
      {active === 4 ? <ContactPage /> : null}

      {/* bottom nav bar — icons always visible, glossy indicator SLIDES to
          the active item on click */}
      <nav className="nav-bar" ref={navRef} aria-label="site navigation">
        <div className="nav-items">
          {NAV_ITEMS.map(({ icon: Icon, label }, i) => (
            <button
              key={label}
              ref={(el) => {
                itemRefs.current[i] = el
              }}
              type="button"
              className={`nav-item${active === i ? ' is-active' : ''}`}
              onClick={() => setActive(i)}
              title={label}
            >
              <Icon size={24} strokeWidth={1.6} />
              <span className="nav-item-label">{label}</span>
            </button>
          ))}
        </div>
        {/* single glossy indicator — slides to the active item */}
        <div
          className="nav-glint"
          style={{ left: glint.left, width: glint.width }}
          aria-hidden="true"
        />
      </nav>
    </div>
  )
}
