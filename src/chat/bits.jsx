import { useEffect, useRef } from 'react'
import { armDizzy, onDizzy, eyeOffsets, ovalShake, DIZZY } from '../components/eyeDizzy.js'
import { EMAIL } from './brain.js'

const X = 'M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z'
const GITHUB = 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12'
const Mark = ({ d, size = 18 }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d={d} /></svg>
export const XMark = (p) => <Mark d={X} {...p} />
export const GitHubMark = (p) => <Mark d={GITHUB} {...p} />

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
        // the glint stays inside its oval, with a thin dark rim left all
        // round: past the edge it is white on a white button, and the eye
        // looks bitten off
        const eye = elL.parentElement, fit = Math.min(1, eye.offsetWidth / 16)
        const roomX = (eye.offsetWidth - elL.offsetWidth) / 2 - 0.5, roomY = (eye.offsetHeight - elL.offsetHeight) / 2 - 0.9
        const inside = ({ x, y }) => {
          const u = (x + ax) / DIZZY.R, v = (y + ay) / DIZZY.R, k = Math.max(1, Math.hypot(u, v))
          return `translate(calc(-50% + ${(u / k * roomX).toFixed(2)}px), calc(-50% + ${(v / k * roomY).toFixed(2)}px))`
        }
        // the OVALS rattle left-right too, damping with the same dizzy
        // value, so it shakes and then goes back to normal on its own.
        // At rest the transform is CLEARED entirely (not left at 0px) so
        // a settled page carries no extra compositing layers.
        // Gate at 2% rather than 0.1%: a sharp tap or setting the phone
        // down produces a dizzy of ~0.003, which is a 0.01px offset. No
        // point writing transforms to the DOM for that.
        if (d > 0.02) {
          const sx = `translateX(${ovalShake(d, shake.current) * fit}px)`
          if (ovalL.current) ovalL.current.style.transform = sx
          if (ovalR.current) ovalR.current.style.transform = sx
        } else if (ovalL.current && ovalL.current.style.transform) {
          ovalL.current.style.transform = ''
          ovalR.current.style.transform = ''
        }
        // Two eyes, two transforms: while dizzy they counter-rotate, so
        // they stop matching each other — that IS the dizzy read.
        elL.style.transform = inside(off.left)
        elR.style.transform = inside(off.right)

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

// a sheet of paper that slides out of its button and gets written on
export const Sheet = () => <span className="sheet" aria-hidden="true"><i /><i /><i /></span>

export const WorkWithMe = () => (
  <a className="work-with-me" href={`mailto:${EMAIL}`}>
    <FollowEyes />
    <span>work with me</span>
  </a>
)
