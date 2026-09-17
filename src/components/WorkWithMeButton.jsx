import { useEffect, useRef } from 'react'
import { armDizzy, onDizzy, eyeOffsets, ovalShake, DIZZY } from './eyeDizzy.js'

// Self-contained "work with me" button — the eyes from the home card
// (dark ovals, white glints) with blink, cursor-follow (desktop),
// random wander (touch), and blush on hover/touch. Scoped wwm- classes
// so it never touches the home page's .work-with-me styles.
// `static` renders the idle preview (no animation loop) — the same
// pattern as PenSlider's SlideToDesign.
export default function WorkWithMeButton({ static: isStatic = false }) {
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
  const blushTimer = useRef(null)       // click → blush → 5s → fade out
  const dizzy = useRef(0)               // 0..1 — how hard it was shaken
  const spin = useRef(0)                // dizzy roll clock (radians)
  const spinT = useRef(0)               // last roll tick (ms)
  const shake = useRef(0)               // oval rattle phase (radians)
  const ovalL = useRef(null)
  const ovalR = useRef(null)

  // Components-page behavior: NO mailto. Clicking blooms the blush and
  // fades it out 5 seconds later (the home page button keeps its mailto).
  const onBlushClick = () => {
    const btn = root.current && root.current.closest('.wwm-button')
    if (!btn) return
    btn.classList.add('is-touched')
    clearTimeout(blushTimer.current)
    blushTimer.current = setTimeout(() => {
      btn.classList.remove('is-touched')
    }, 2500)
  }

  useEffect(() => {
    if (isStatic) return   // preview: no animation loop
    coarse.current = window.matchMedia('(pointer: coarse)').matches
    reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    blinkNext.current = 2500 + Math.random() * 2500   // first blink after 2.5–5s
    // dizzy: shake the phone and the eyes come loose (desktop: throw the
    // cursor around). Shared singleton — the preview never subscribes.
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
        // blush only for a touch ON the button: this listener is on
        // window, so it fires for taps anywhere on the page
        const btn = root.current && root.current.closest('.wwm-button')
        if (btn) {
          const r = btn.getBoundingClientRect()
          const inside = t.clientX >= r.left && t.clientX <= r.right &&
                         t.clientY >= r.top && t.clientY <= r.bottom
          if (inside) btn.classList.add('is-touched')
        }
      }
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
        // dizzy so the eyes stay wide open and dazed.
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
        // dizzy: at 0 this is EXACTLY the old single shared transform, so
        // a still device renders identically to before. While dizzy the two
        // eyes counter-rotate and stop matching each other.
        const d = dizzy.current
        const dtSpin = Math.min(64, now - spinT.current)
        spinT.current = now
        spin.current += (dtSpin / 1000) * (DIZZY.SPIN_MIN + DIZZY.SPIN_MAX * d)
        shake.current += (dtSpin / 1000) * DIZZY.SHAKE_SPEED
        const off = eyeOffsets(d, spin.current, dir.current)
        // the OVALS rattle left-right, damping with the same dizzy value,
        // so it shakes and then goes back to normal on its own. Gate at 2%
        // so a tap (dizzy ~0.003) never touches the DOM.
        if (d > 0.02) {
          const sx = `translateX(${ovalShake(d, shake.current)}px)`
          if (ovalL.current) ovalL.current.style.transform = sx
          if (ovalR.current) ovalR.current.style.transform = sx
        } else if (ovalL.current && ovalL.current.style.transform) {
          ovalL.current.style.transform = ''
          ovalR.current.style.transform = ''
        }
        // centered glint: -50% offsets + the orbit — symmetric travel
        elL.style.transform = `translate(calc(-50% + ${off.left.x + ax}px), calc(-50% + ${off.left.y + ay}px))`
        elR.style.transform = `translate(calc(-50% + ${off.right.x + ax}px), calc(-50% + ${off.right.y + ay}px))`
      }
      raf = requestAnimationFrame(tick)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('touchstart', onTouch, { passive: true })
    raf = requestAnimationFrame(tick)
    return () => {
      offDizzy()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('touchstart', onTouch)
      clearTimeout(blushTimer.current)
      cancelAnimationFrame(raf)
    }
  }, [isStatic])

  return (
    <button type="button" className="wwm-button" onClick={onBlushClick}>
      <span className="wwm-eyes" ref={root} aria-hidden="true">
        <span className="wwm-eye">
          <span className="wwm-eye-oval" ref={ovalL} />
          <span className="wwm-glint" ref={glintL} />
        </span>
        <span className="wwm-eye">
          <span className="wwm-eye-oval" ref={ovalR} />
          <span className="wwm-glint" ref={glintR} />
        </span>
        <span className="wwm-blush left" />
        <span className="wwm-blush right" />
      </span>
      <span>work with me</span>
    </button>
  )
}
