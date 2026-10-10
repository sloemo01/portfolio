import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Home, User, Component, FolderOpen, Mail, Eye, X, Download, Package, FileText } from 'lucide-react'
import photo from './assets/photo.png'
import procreateSvg from './assets/procreate.svg'
import Water from './Water.jsx'
import WaterButton, { buttonSvgUri } from './components/WaterButton.jsx'
import PenSlider, { PenIcon, TrackChevrons, SlideToDesign } from './components/PenSlider.jsx'
import WorkWithMeButton from './components/WorkWithMeButton.jsx'
import { armDizzy, onDizzy, eyeOffsets, ovalShake, DIZZY } from './components/eyeDizzy.js'
import AddToCartButton from './components/AddToCartButton.jsx'
import NotFoundPage from './NotFoundPage.jsx'
import TypebobTyping from './components/TypebobTyping.jsx'
import BobFace from './components/BobFace.jsx'
import BobDesignsScene from './components/BobDesignsScene.jsx'
import { downloadComponent } from './components/downloads.js'
import { SpotifyProvider, useSpotify } from './SpotifyPlayer.jsx'
import PlayerOverlay from './PlayerOverlay.jsx'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'

// A fresh load (reload) ALWAYS lands on the main page: the intro designs
// the home, and every other page assumes the intro already ran. Runs at
// module scope, before React renders, so there is no flash of the deep
// page and no race with the scene's mount. Client-side nav is untouched.
try {
  const h = window.location.hash.replace(/^#\/?/, '')
  if (h && h !== 'home' && ['about', 'components', 'projects', 'contact'].includes(h)) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search + '#home')
  }
} catch { /* noop */ }

// `getBoundingClientRect()` returns DEVICE px, but the desktop composition
// scales `body` with `zoom: var(--fit)`. Any value we write back as an
// inline CSS px is consumed INSIDE that same scaled subtree, so it would
// be scaled a second time (the expanded card lands smaller than the page
// rectangle). Normalize rects to LAYOUT px by dividing the zoom out.
const zoomNow = () => {
  if (typeof window === 'undefined') return 1
  return parseFloat(getComputedStyle(document.body).zoom) || 1
}
const rect = (el) => {
  const r = el.getBoundingClientRect()
  const z = zoomNow()
  return {
    top: r.top / z,
    left: r.left / z,
    width: r.width / z,
    height: r.height / z,
  }
}

const NAV_ITEMS = [
  { icon: Home, label: 'home' },
  { icon: User, label: 'about' },
  { icon: Component, label: 'components' },
  { icon: FolderOpen, label: 'projects' },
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
  const dizzy = useRef(0)               // 0..1 — how hard it was shaken
  const spin = useRef(0)                // dizzy roll clock (radians)
  const spinT = useRef(0)               // last roll tick (ms)
  const shake = useRef(0)               // oval rattle phase (radians)
  const ovalL = useRef(null)
  const ovalR = useRef(null)

  useEffect(() => {
    coarse.current = window.matchMedia('(pointer: coarse)').matches
    reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    blinkNext.current = 2500 + Math.random() * 2500   // first blink after 2.5–5s
    // dizzy: shake the phone (or throw the cursor around on desktop) and
    // the eyes come loose. Silent easter egg — no prompt of our own.
    armDizzy()
    const offDizzy = onDizzy((d) => { dizzy.current = d })

    const onMove = (e) => {
      if (coarse.current) return   // touch devices wander instead
      target.current = { x: e.clientX, y: e.clientY }
    }
    const onTouch = (e) => {
      const t = e.touches ? e.touches[0] : null
      if (t) {
        // eyes roll to where you touched
        target.current = { x: t.clientX, y: t.clientY }
        // blush only blooms for a touch ON the button. This listener is on
        // window, so without the hit test every tap anywhere on the page
        // lit the button up.
        const btn = root.current && root.current.closest('.work-with-me')
        if (btn) {
          const r = btn.getBoundingClientRect()
          const inside = t.clientX >= r.left && t.clientX <= r.right &&
                         t.clientY >= r.top && t.clientY <= r.bottom
          if (inside) btn.classList.add('is-touched')
        }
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

        // blink: random 2.5–5s interval, closed for 300ms. Frozen while
        // dizzy — the eyes stay wide open and dazed instead of blinking
        // normally through it.
        if (!reduced.current && dizzy.current < 0.4 && now > blinkNext.current && !blinking.current) {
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
        // orbit radius lives in DIZZY.R now (6px — big enough to sweep the
        // WHOLE eye edge to edge; ≈7px on a 20px eye)
        //
        // dizzy: shake the device and the eyes come loose. At dizzy 0 this
        // is EXACTLY the old single shared transform — both eyes on
        // gaze*R — so a still phone renders identically to before.
        const d = dizzy.current
        const dtSpin = Math.min(64, now - spinT.current)
        spinT.current = now
        spin.current += (dtSpin / 1000) * (DIZZY.SPIN_MIN + DIZZY.SPIN_MAX * d)
        shake.current += (dtSpin / 1000) * DIZZY.SHAKE_SPEED
        const off = eyeOffsets(d, spin.current, dir.current)
        // the OVALS rattle left-right too, damping with the same dizzy
        // value, so it shakes and then goes back to normal on its own.
        // At rest the transform is CLEARED entirely (not left at 0px) so
        // a settled page carries no extra compositing layers.
        // Gate at 2% rather than 0.1%: a sharp tap or setting the phone
        // down produces a dizzy of ~0.003, which is a 0.01px offset. No
        // point writing transforms to the DOM for that.
        if (d > 0.02) {
          const sx = `translateX(${ovalShake(d, shake.current)}px)`
          if (ovalL.current) ovalL.current.style.transform = sx
          if (ovalR.current) ovalR.current.style.transform = sx
        } else if (ovalL.current && ovalL.current.style.transform) {
          ovalL.current.style.transform = ''
          ovalR.current.style.transform = ''
        }
        // centered glint: -50% offsets + the orbit — symmetric travel.
        // transform-driven (composited → smooth); no clip anywhere, so
        // the part poking out the oval is white-on-white on the button.
        // Two eyes, two transforms: while dizzy they counter-rotate, so
        // they stop matching each other — that IS the dizzy read.
        elL.style.transform = `translate(calc(-50% + ${off.left.x + ax}px), calc(-50% + ${off.left.y + ay}px))`
        elR.style.transform = `translate(calc(-50% + ${off.right.x + ax}px), calc(-50% + ${off.right.y + ay}px))`

        // snap the eyes container to the DEVICE pixel grid — the button
        // sits at fractional coords (right:2.6% / bottom:5% of the card),
        // and a sub-pixel origin makes the small ovals rasterize with
        // uneven AA (dark edge pixels against the white button).
        // Rounding to integer CSS px is NOT enough at browser zoom
        // (0.5 CSS px = 2.8 device px at 5.6x) — round to device px via
        // devicePixelRatio. Measured every frame from the UNTRANSFORMED
        // position (rect minus the current transform — no feedback loop,
        // converges in one frame), so the hover lift (-1px, fractional in
        // device px at zoom) is re-snapped too.
        const rootEl = root.current
        if (rootEl) {
          const rr = rootEl.getBoundingClientRect()
          const dpr = window.devicePixelRatio || 1
          // current transform offset (parse from the inline style)
          let curX = 0
          let curY = 0
          const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(rootEl.style.transform || '')
          if (m) {
            curX = parseFloat(m[1])
            curY = parseFloat(m[2])
          }
          const ux = rr.left - curX   // untransformed position
          const uy = rr.top - curY
          const ox = (Math.round(ux * dpr) / dpr) - ux
          const oy = (Math.round(uy * dpr) / dpr) - uy
          if (ox !== 0 || oy !== 0) {
            rootEl.style.transform = `translate(${ox}px, ${oy}px)`
          } else if (rootEl.style.transform) {
            rootEl.style.transform = ''
          }
        }
      }
      raf = requestAnimationFrame(tick)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('touchstart', onTouch, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    raf = requestAnimationFrame(tick)
    return () => {
      offDizzy()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('touchstart', onTouch)
      window.removeEventListener('touchend', onTouchEnd)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <span className="follow-eyes" ref={root} aria-hidden="true">
      <span className="follow-eye">
        <span className="follow-eye-oval" ref={ovalL} />
        <span className="follow-glint" ref={glintL} />
      </span>
      <span className="follow-eye">
        <span className="follow-eye-oval" ref={ovalR} />
        <span className="follow-glint" ref={glintR} />
      </span>
      {/* blush ovals per the Figma (1:19) — fade in on hover / touch */}
      <span className="follow-blush left" />
      <span className="follow-blush right" />
    </span>
  )
}

function HomeCard({ hidden = false }) {
  const { mode } = useSpotify()
  return (
    <div className={`card${mode === 'player' ? ' is-player' : ''}`}>
      {/* light top */}
      <div className="card-top" />
      {/* dark bottom */}
      <div className="card-bottom" />

      {/* moving water in the top area */}
      <div className="koi-zone">
        <Water hidden={hidden} />
      </div>

      {/* player mode overlay — replaces the content while music plays */}
      <PlayerOverlay />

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

      {/* bottom right: view resume (secondary) + work with me (primary) */}
      <div className="card-actions">
        <a
          className="view-resume"
          href="/Nehal-Kanak-Resume.pdf"
          target="_blank"
          rel="noreferrer"
        >
          <FileText size={15} strokeWidth={2} />
          <span>view resume</span>
        </a>
        <a className="work-with-me" href="mailto:sloemodzn@gmail.com">
          <FollowEyes />
          <span>work with me</span>
        </a>
      </div>

      {/* content */}
      <div className="content">
        <div className="name-block">
          <span className="name">Nehal &ldquo;Sloemo&rdquo; Kanak</span>
          <span className="role">design · motion · code</span>
        </div>
        {/* the tagline types itself out (typebob rides the write head) —
            it starts the moment design · motion · code has been designed */}
        <TypebobTyping earlyOnRole text="hey, I design and build playful, tactile user interfaces, sometimes a little 3D stuff and brand related works. This portfolio was mostly made in figma and taken to code and the sea thing at the top here, it's webgl and it works according to your time." />
        <div className="meta-row">
          <span className="meta">India</span>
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
  { name: 'procreate', src: procreateSvg },
  { name: 'vs code', src: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/vscode/vscode-original.svg' },
  { name: 'hermes agent', src: 'https://api.iconify.design/thesvg:nousresearch-hermes.svg' },
]

const LANGS = ['python', 'html', 'css', 'java', 'javascript', 'react', 'sql', 'c++']

const PROJECTS = [
  {
    name: 'bob',
    tag: 'character · react library',
    desc: 'A morphing character with 24 faces, built from Figma and published to npm. Every transition between faces is a real SVG shape morph. It opens this portfolio: bob rides the cursor and designs the site, then types it.',
    repo: 'https://github.com/sloemo01/bob',
    pkg: 'https://www.npmjs.com/package/@sloemo/bob',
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

      {/* both paragraphs type with ONE bob: it rides the first write head,
          rests as its period, lifts off, then types the second paragraph */}
      <TypebobTyping
        hostClass="about-bio"
        texts={[
          "I'm Nehal Kanak, also known as sloemo. I'm a designer and design engineer, which mostly means I move between design, code, and visual experimentation. I take products from Figma to production (this portfolio was 80 percent made in figma), building interfaces, interactions, and immersive web experiences with modern frontend technologies, motion, WebGL, and 3D.",
          "I'm also an illustrator, graphic designer, and developer. What connects all of it is the spot where design and technology meet: digital experiences where they feel like one thing.",
        ]}
      />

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
  const [expanded, setExpanded] = useState(null) // 'water' | 'pen' | 'wwm' | 'atc' | null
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
    // mobile: the grid is a hidden-scrollbar scrollport (4 cards don't
    // fit the 517px page). Bring the card into view BEFORE measuring.
    // The morphing card uses position:fixed (viewport coords) — fixed
    // escapes the grid's overflow clipping, so the scrollport NEVER
    // flips: scrollTop is preserved, siblings never move, and the card
    // is never clipped mid-morph.
    const mobile = window.matchMedia('(max-width: 1400px)').matches
    if (mobile) {
      // NO scrollIntoView / top-alignment: the morphing card is
      // position:fixed (viewport coords) — it escapes the grid's
      // scrollport clipping, so the morph works from the card's
      // CURRENT position. Scrolling the card into view first made it
      // jump ("moves to the top a bit" when clicking atc's eye).
      // remember the grid's scroll position — the close snap-back must
      // restore it so the card lands in flow at EXACTLY the viewport
      // position it was captured from (else the card jumps up/down at
      // the end of the close: the "suddenly goes up" bug)
      grid.dataset.scrollTop = String(grid.scrollTop)
      grid.dataset.cardOffset = String(card.offsetTop)
      // disable scroll-snap during the morph — with the card out of
      // flow, snap repositions the grid to the nearest snap point and
      // the scroll drifts (the card then lands elsewhere at snap-back)
      grid.dataset.snapType = grid.style.scrollSnapType || ''
      grid.style.scrollSnapType = 'none'
    }
    const from = rect(card)
    const to = rect(page)
    origRects.current[key] = from
    // keep the grid's height stable while the card leaves flow
    grid.style.minHeight = `${rect(grid).height}px`
    // pin the grid rows so the siblings never move while the morphing
    // card leaves flow (auto rows collapse / stretch — the "blink down"
    // jump). Mobile: 4 single-column rows. Desktop: 2 rows (row 1 holds
    // water + pen, row 2 holds wwm + atc).
    if (window.matchMedia('(max-width: 1400px)').matches) {
      const rows = ['water', 'pen', 'wwm', 'atc'].map((k) => {
        const el = cardRefs.current[k]
        return el ? `${rect(el).height}px` : 'auto'
      })
      grid.style.gridTemplateRows = rows.join(' ')
    } else {
      const h1 = Math.max(
        cardRefs.current.water ? rect(cardRefs.current.water).height : 0,
        cardRefs.current.pen ? rect(cardRefs.current.pen).height : 0
      )
      const h2 = Math.max(
        cardRefs.current.wwm ? rect(cardRefs.current.wwm).height : 0,
        cardRefs.current.atc ? rect(cardRefs.current.atc).height : 0
      )
      grid.style.gridTemplateRows = `${h1}px ${h2}px`
    }
    // pin WITHOUT transition — the containing block changes (grid → page)
    card.style.transition = 'none'
    // MOBILE: fixed (viewport coords) — escapes the grid's scrollport
    // clipping, so the scrollport never flips and scrollTop survives.
    // DESKTOP: absolute against the page (its overlay containing block).
    card.style.position = mobile ? 'fixed' : 'absolute'
    card.style.top = `${from.top - (mobile ? 0 : to.top)}px`
    card.style.left = `${from.left - (mobile ? 0 : to.left)}px`
    card.style.width = `${from.width}px`
    card.style.height = `${from.height}px`
    card.style.zIndex = 20
    // commit the pin, then write the full-page targets in a SEPARATE task
    void card.offsetWidth
    card.style.transition = ''
    setTimeout(() => {
      // DESKTOP: absolute against the page → targets are 0/0 (the
      // page's top-left IS the full-page rect). MOBILE: fixed against
      // the viewport → targets are the page's viewport coords.
      card.style.top = `${mobile ? to.top : 0}px`
      card.style.left = `${mobile ? to.left : 0}px`
      card.style.width = `${to.width}px`
      card.style.height = `${to.height}px`
      setExpanded(key)
      setPhaseBoth('opening')
    }, 0)
    setTimeout(() => {
      setPhaseBoth('open')
      setActive(key) // NOW the component starts working
    }, 600)
  }

  const close = (key) => {
    if (phaseRef.current !== 'open' || expanded !== key) return
    const card = cardRefs.current[key]
    const grid = gridRef.current
    const orig = origRects.current[key]
    if (!card || !grid || !orig) return
    const page = pageRef.current
    const to = page ? rect(page) : { top: 0, left: 0 }
    // swap the real component for the preview FIRST, while the card is
    // still expanded — the preview mounts at scale(1), centered, exactly
    // where the component was (invisible swap, mirrors open).
    setTimeout(() => setActive(null), 0)
    // NEXT tick: drop is-expanded + write the cell targets — the
    // preview transitions 1 → 0.35 in sync with the card box morph
    // (same 0.55s, same easing).
    setTimeout(() => {
      // MOBILE: fixed (viewport coords) — mirrors open. The card is
      // already fixed from the open; the targets are viewport coords.
      const mobile = window.matchMedia('(max-width: 1400px)').matches
      card.style.top = `${orig.top - (mobile ? 0 : to.top)}px`
      card.style.left = `${orig.left - (mobile ? 0 : to.left)}px`
      card.style.width = `${orig.width}px`
      card.style.height = `${orig.height}px`
      setExpanded(null)
      setPhaseBoth('closing')
    }, 50)
    setTimeout(() => {
      // restore the grid's scroll position FIRST — the card is still
      // fixed and the veil is still opaque, so the scroll jump is
      // INVISIBLE (the previews are already in their final positions
      // when the veil lifts — no "previews suddenly appear" pop).
      if (grid.dataset.scrollTop) {
        grid.scrollTop = Number(grid.dataset.scrollTop)
      }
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
      // re-enable scroll-snap (the morph disabled it so the scroll
      // couldn't drift to a snap point)
      if (grid.dataset.snapType !== undefined) {
        grid.style.scrollSnapType = grid.dataset.snapType
      }
      setPhaseBoth('idle')
    }, 600)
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
    <div className={`components-page${isMorphing ? ' is-morphing' : ''}`} ref={pageRef}>
      <div className="about-head">
        <span className="about-kicker">components</span>
        <h2 className="about-title">
          Little things that
          <br />
          feel alive
        </h2>
      </div>

      {/* the bio types itself out (typebob rides the write head) */}
      <TypebobTyping
        hostClass="about-bio"
        text="Small interactive pieces I've built — each one is a self-contained experiment in motion, physics, and feel. Tap the eye to open one, or download the source — every component is MIT licensed, free to use."
      />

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
                className="component-download"
                onClick={() => downloadComponent('water')}
                aria-label="Download water button source"
                title="Download source (MIT)"
              >
                <Download size={15} strokeWidth={2} />
              </button>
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
                className="component-download"
                onClick={() => downloadComponent('pen')}
                aria-label="Download pen slider source"
                title="Download source (MIT)"
              >
                <Download size={15} strokeWidth={2} />
              </button>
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
                className="component-download"
                onClick={() => downloadComponent('wwm')}
                aria-label="Download work with me source"
                title="Download source (MIT)"
              >
                <Download size={15} strokeWidth={2} />
              </button>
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

        <div
          className={`component-card${isOpen('atc') ? ' is-expanded' : ''}${isMorphing ? ' is-morphing' : ''}`}
          ref={(el) => (cardRefs.current.atc = el)}
        >
          <div className="component-head">
            <span className="component-name">add to cart</span>
            <div className="component-head-right">
              <span className="component-tag">waapi timeline</span>
              <button
                type="button"
                className="component-download"
                onClick={() => downloadComponent('atc')}
                aria-label="Download add to cart source"
                title="Download source (MIT)"
              >
                <Download size={15} strokeWidth={2} />
              </button>
              <button
                type="button"
                className="component-eye"
                onClick={() => onEye('atc')}
                aria-label={isOpen('atc') ? 'Close add to cart' : 'Open add to cart'}
              >
                {isOpen('atc') ? <X size={16} strokeWidth={2} /> : <Eye size={16} strokeWidth={2} />}
              </button>
            </div>
          </div>
          {active === 'atc' ? (
            <AddToCartButton />
          ) : (
            <div className="component-preview">
              <AddToCartButton static />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ProjectsPage() {
  return (
    <div className="projects-page">
      <div className="about-head">
        <span className="about-kicker">projects</span>
        <h2 className="about-title">
          Things I built
          <br />
          and shipped
        </h2>
      </div>

      {/* the bio types itself out (typebob rides the write head) */}
      <TypebobTyping
        hostClass="about-bio"
        text="Selected work — built end to end, from the first Figma frame to a production build. Source is open; go click around."
      />

      <div className="projects-list">
        {PROJECTS.map(({ name, tag, desc, repo, pkg }) => (
          <div className="projects-card" key={name}>
            <BobFace />
            <div className="projects-body">
              <span className="projects-author">{name}</span>
              <span className="projects-tag">{tag}</span>
              <p className="projects-desc">{desc}</p>
            </div>
            <div className="projects-links">
              <a
                className="projects-arrow"
                href={repo}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open the ${name} repository`}
                title="source on github"
              >
                <img
                  className="projects-glyph"
                  src="https://cdn.simpleicons.org/github/ffffff"
                  alt=""
                />
              </a>
              {pkg ? (
                <a
                  className="projects-arrow"
                  href={pkg}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Open ${name} on npm`}
                  title="npm package"
                >
                  <Package size={17} strokeWidth={2} />
                </a>
              ) : null}

            </div>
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

      {/* the bio types itself out (typebob rides the write head) */}
      <TypebobTyping
        hostClass="about-bio"
        text="Got a project, an idea, or just want to say hi? My inbox is always open — drop a message and I'll get back to you."
      />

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
  // ---- hash routing: #home #about #components #projects #contact ----
  // any other hash (#xyz, #/nope, stale bookmarks) → the 404 page.
  // The hash drives BOTH states: active (the visible page) and route
  // (the 404 flag). Nav clicks write the hash; hashchange syncs both.
  const ROUTES = { home: 0, about: 1, components: 2, projects: 3, contact: 4 }
  const parseHash = () => {
    const h = window.location.hash.replace(/^#\/?/, '')
    // bare URL (no hash — e.g. the Spotify OAuth redirect back) = home;
    // only a genuinely unknown hash shows the 404
    if (h === '') return 0
    return h in ROUTES ? ROUTES[h] : '404'
  }
  const [active, setActive] = useState(() => {
    const p = parseHash()
    return p === '404' ? 0 : p // 404 shows via route; page state stays home
  })
  const [route, setRoute] = useState(() => {
    // offline boot (no wifi, reloaded) → the custom 404 page
    if (!navigator.onLine) return '404'
    return parseHash()
  })
  const navRef = useRef(null)
  const itemRefs = useRef([])
  const [glint, setGlint] = useState({ left: 0, width: 0 })
  // hover preview: a low-opacity copy of the glint under the hovered item
  const [ghost, setGhost] = useState({ left: 0, width: 0 })
  const [ghostOn, setGhostOn] = useState(false)
  const [ghostIdx, setGhostIdx] = useState(-1)

  useEffect(() => {
    const onHash = () => {
      const p = parseHash()
      setRoute(p)
      setActive(p === '404' ? 0 : p) // keep the page in sync with the hash
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [ROUTES])

  // nav clicks: set the active page AND write the hash (keeps the two
  // in sync so the 404's "back home" buttons and the nav agree)
  const navClick = (i) => {
    setActive(i)
    const label = NAV_ITEMS[i].label.replace(/[^a-z]/g, '') // home about components projects contact
    window.location.hash = label === 'contactme' ? 'contact' : label
  }

  // Measure the active item's real position and park the glint exactly over
  // it — the CSS transition then SLIDES it there on every click.
  // Desktop: 3px inset each side (designed look — the glossy pill sits
  // subtly inside the item; the wide items make this nearly invisible).
  // Mobile: FLUSH — the items are ~71px wide, so a fixed 3px inset is
  // ~4% of the item and reads as "the glint's left edge doesn't align".
  const measureItem = useCallback((i) => {
    const nav = navRef.current
    const item = itemRefs.current[i]
    if (!nav || !item) return null
    const mobile = window.matchMedia('(max-width: 1400px)').matches
    const inset = mobile ? 0 : 3
    // LAYOUT-space measurement (offsetLeft/offsetWidth summed up to the
    // nav bar). The glint is a child of .nav-bar and is scaled by the
    // desktop composition zoom, so it must be given LAYOUT px:
    // getBoundingClientRect() returns zoomed px, which render a second
    // time too small/misaligned once re-applied as CSS px.
    let left = 0
    let node = item
    while (node && node !== nav) {
      left += node.offsetLeft
      node = node.offsetParent
    }
    return { left: left + inset, width: item.offsetWidth - inset * 2 }
  }, [])

  const placeGlint = useCallback(() => {
    const m = measureItem(active)
    if (m) setGlint(m)
  }, [active, measureItem])

  // hover preview: parks a low-opacity copy of the glint under the item the
  // pointer is over so the click's landing spot is predictable before you
  // commit. Hovering the ACTIVE item shows nothing extra, and it clears
  // whenever the page changes. Hover-capable pointers only.
  const onItemEnter = useCallback((i) => {
    if (window.matchMedia && !window.matchMedia("(hover: hover)").matches) return
    if (i === active) { setGhostOn(false); setGhostIdx(-1); return }
    const m = measureItem(i)
    if (m) { setGhost(m); setGhostOn(true); setGhostIdx(i) }
  }, [active, measureItem])
  const onNavLeave = useCallback(() => { setGhostOn(false); setGhostIdx(-1) }, [])
  useEffect(() => { setGhostOn(false); setGhostIdx(-1) }, [active])

  useLayoutEffect(() => {
    placeGlint()
    const raf = requestAnimationFrame(placeGlint) // after fonts/layout settle
    window.addEventListener('resize', placeGlint)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', placeGlint)
    }
  }, [placeGlint])

  // UNIVERSAL FIT — every viewport above the phone tier gets one screen.
  // Tablets (769-1400) used to have no scaler at all (this was desktop-
  // only): their composition (card 580-680 + chrome) outgrows any window
  // shorter than ~919, so an iPad Air in landscape scrolled with the nav
  // half off-screen and a 1366×768 laptop overflowed by 123px. The fit
  // now measures the actual composition instead of assuming the desktop
  // arithmetic: strip --fit first (so `#root`'s min-height: 100dvh/--fit
  // can't perturb the reading — the old trap where the second run
  // measured its own output and cancelled the scaling), read the natural
  // layout, then set the zoom. All in one task, so nothing paints in
  // between and there is no flicker.
  useLayoutEffect(() => {
    const html = document.documentElement
    let svhProbe = null
    const fit = () => {
      // Phones keep their fixed safe-area geometry (the Safari floating
      // bar dance): never zoom there.
      if (window.matchMedia("(max-width: 768px)").matches) {
        html.style.removeProperty("--fit")
        document.body.classList.remove("is-scaled")
        return
      }
      html.style.removeProperty("--fit")
      document.body.classList.remove("is-scaled")
      const de = document.documentElement
      const docH = Math.max(de.scrollHeight, de.offsetHeight || 0)
      // STABLE HEIGHT REFERENCE: iPadOS Safari's innerHeight changes as
      // its toolbar auto-hides/restores, and refitting on every change
      // zoom-jumped the whole composition mid-intro ("when bob designs
      // it the screen moves"). 100svh is the SMALL viewport — constant
      // regardless of the toolbar state — so the fit never jumps. On
      // desktop svh === the window height, so nothing changes there.
      if (!svhProbe) {
        svhProbe = document.createElement("div")
        svhProbe.style.cssText =
          "position:fixed;top:0;left:0;width:0;height:100svh;pointer-events:none;visibility:hidden"
        document.body.appendChild(svhProbe)
      }
      const zNow = parseFloat(getComputedStyle(document.body).zoom) || 1
      let vpH = svhProbe.getBoundingClientRect().height / zNow
      if (!(vpH > 0)) vpH = window.innerHeight
      // 1px of headroom: any overflow at all would show a scrollbar.
      // SCALE_CAP reins in the composition on big PC windows (where it
      // would otherwise sit at 100%): everything shrinks by the same
      // factor, so all proportions hold — it just breathes more.
      const SCALE_CAP = 0.93
      const s = Math.min(SCALE_CAP, (vpH - 1) / Math.max(1, docH))
      if (s < 0.999) {
        html.style.setProperty("--fit", String(s))
        document.body.classList.add("is-scaled")
      }
    }
    // No rAF here: requestAnimationFrame is paused in a background tab, so
    // a resize while the tab is hidden would silently skip the fit (the
    // layout would stay unscaled until the next visible resize). fit() is
    // one query + arithmetic, so calling it directly is cheap.
    fit()
    window.addEventListener("resize", fit)
    // SETTLE, DON'T JUMP: the first fit measures before the fonts settle,
    // so a later refit can find a different scale. Applying that late
    // change rescales the WHOLE composition while bob is mid-design — on
    // tablets the video showed the card snapping ~10% smaller at 1.4s
    // ("when bob designs it the screen moves"). Small drift (<=1.5%) is
    // imperceptible and applies immediately; a bigger change while the
    // intro is running is stashed and applied at the handoff instead.
    let pendingFit = false
    const settleFit = () => {
      const prev = html.style.getPropertyValue("--fit")
      const had = document.body.classList.contains("is-scaled")
      fit()
      const next = html.style.getPropertyValue("--fit")
      const a = parseFloat(prev) || 1
      const b = parseFloat(next) || 1
      if (window.__bdsIntro && Math.abs(b / a - 1) > 0.015) {
        if (prev) html.style.setProperty("--fit", prev)
        else html.style.removeProperty("--fit")
        document.body.classList.toggle("is-scaled", had)
        pendingFit = true
      }
    }
    const onIntroDone = () => {
      if (pendingFit) {
        pendingFit = false
        fit()
      }
    }
    window.addEventListener("bds:intro-done", onIntroDone)
    const t = setTimeout(settleFit, 900)
    let t2 = null
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        t2 = setTimeout(settleFit, 250)
      })
    }
    return () => {
      clearTimeout(t)
      if (t2) clearTimeout(t2)
      window.removeEventListener("resize", fit)
      window.removeEventListener("bds:intro-done", onIntroDone)
      if (svhProbe) {
        svhProbe.remove()
        svhProbe = null
      }
    }
  }, [])

  // Vercel Analytics labels — one clean route per page so the dashboard
  // breaks this SPA down by page instead of lumping everything under "/".
  // Normalized (not the raw hash) so a junk hash doesn't create
  // high-cardinality rows; the 404 gets its own bucket. Path mirrors the
  // route: the dashboard's Pages table renders the path URL-encoded, so
  // passing "/#about" would show up as "/%23about".
  const analyticsName =
    route === '404'
      ? '404'
      : Object.keys(ROUTES).find((k) => ROUTES[k] === active) || 'home'
  const analyticsRoute = `/${analyticsName}`

  return (
    <SpotifyProvider>
      <div className="page">
      {/* home stays mounted so the water + slider survive page switches;
          it's hidden with a blur-out when another page is active — and on
          the 404 route too (mobile: the card would otherwise sit above it) */}
      <div className={active === 0 && route !== '404' ? 'home-slot' : 'home-slot is-hidden'}>
        <HomeCard hidden={active !== 0 || route === '404'} />
      </div>
      {active === 1 ? <AboutPage /> : null}
      {active === 2 ? <ComponentsPage /> : null}
      {active === 3 ? <ProjectsPage /> : null}
      {active === 4 ? <ContactPage /> : null}
      {route === '404' ? <NotFoundPage /> : null}

      {/* bottom nav bar — icons always visible, glossy indicator SLIDES to
          the active item on click */}
      <nav className="nav-bar" ref={navRef} aria-label="site navigation" onMouseLeave={onNavLeave}>
        <div className="nav-items">
          {NAV_ITEMS.map(({ icon: Icon, label }, i) => (
            <button
              key={label}
              ref={(el) => {
                itemRefs.current[i] = el
              }}
              type="button"
              className={`nav-item${active === i ? ' is-active' : ''}${ghostOn && ghostIdx === i ? ' is-preview' : ''}`}
              onClick={() => navClick(i)}
              onMouseEnter={() => onItemEnter(i)}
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
        {/* hover preview — the glint's low-opacity twin */}
        <div
          className={`nav-ghost${ghostOn ? ' is-on' : ''}`}
          style={{ left: ghost.left, width: ghost.width }}
          aria-hidden="true"
        />
      </nav>

      {/* the opening: bob + the cursor draw the site, then it hands off */}
      <BobDesignsScene />
      </div>
      {/* Vercel Web Analytics. This is a HASH-routed SPA (#home, #about, …)
          and the insights script only auto-tracks pushState/popstate — a
          hash change is invisible to it, so all five pages would collapse
          into a single pageview. Passing `route` switches the script's
          auto-tracking off (the package does this itself when `route` is
          defined) and `route`/`path` are reported explicitly on every
          change, so each page is measurable on its own. */}
      <Analytics route={analyticsRoute} path={analyticsRoute} />
      {/* Speed Insights needs the same `route` for the same reason: its script
          only auto-tracks pushState/popstate, so a hash change is invisible to
          it and every page would collapse into one path in the performance
          breakdown. The hash route is passed explicitly so the breakdown keeps
          the five pages separate. */}
      <SpeedInsights route={analyticsRoute} />
    </SpotifyProvider>
  )
}
