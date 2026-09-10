import { useEffect, useRef } from 'react'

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

    const onMove = (e) => {
      if (coarse.current) return   // touch devices wander instead
      target.current = { x: e.clientX, y: e.clientY }
    }
    const onTouch = (e) => {
      const t = e.touches ? e.touches[0] : null
      if (t) {
        // eyes roll to where you touched
        target.current = { x: t.clientX, y: t.clientY }
        const btn = root.current && root.current.closest('.wwm-button')
        if (btn) btn.classList.add('is-touched')   // blush blooms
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
        // (scaled with the eye: 6px on a 16px-wide eye ≈ 7px on 20px)
        const R = 6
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
    raf = requestAnimationFrame(tick)
    return () => {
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
          <span className="wwm-eye-oval" />
          <span className="wwm-glint" ref={glintL} />
        </span>
        <span className="wwm-eye">
          <span className="wwm-eye-oval" />
          <span className="wwm-glint" ref={glintR} />
        </span>
        <span className="wwm-blush left" />
        <span className="wwm-blush right" />
      </span>
      <span>work with me</span>
    </button>
  )
}
