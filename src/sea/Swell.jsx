// The Effort slider from DeepSeek Harness GPUI (effort_slider.rs, Figma
// "Effort Slider"), put to work on the ocean: how rough the sea is. The filled
// part is a field of square dots that flow from the thumb to the left edge and
// flicker. At the top level a small bob swims through them.
import { useEffect, useRef } from 'react'
import { knock, note } from '../sound.js'

export const SWELLS = [
  { name: 'Calm', storm: 0, color: [154, 154, 154], life: 0.35 },
  { name: 'Breezy', storm: 0.25, color: [217, 166, 46], life: 0.55 },
  { name: 'Choppy', storm: 0.48, color: [226, 121, 47], life: 0.72 },
  { name: 'Rough', storm: 0.72, color: [224, 70, 59], life: 0.87 },
  { name: 'Storm', storm: 1, color: [59, 130, 246], life: 1 },
]
const H = 36, THUMB_W = 40, INSET = 4, DOT = 2.6, PITCH = 3.7
const LAST = SWELLS.length - 1

const hash = (x, y, z) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const pulse = (p) => Math.max(0, 1 - Math.abs((p % 1) - 0.5) * 2) ** 6

export default function Swell({ level, onLevel }) {
  const canvas = useRef(null)
  const thumb = useRef(null)
  const track = useRef(null)
  const drag = useRef(null)
  const now = useRef(level)
  now.current = level

  useEffect(() => {
    const c = canvas.current
    const g = c.getContext('2d')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = track.current.clientWidth
    c.width = w * dpr
    c.height = H * dpr
    let pos = now.current / LAST, life = SWELLS[now.current].life, surge = 0, flow = 0, blink = 0, swim = 0, guest = 0
    let color = [...SWELLS[now.current].color], tone = now.current, last = performance.now(), raf = 0
    const frame = (time) => {
      const dt = Math.min(0.05, (time - last) / 1000)
      last = time
      const near = drag.current === null ? now.current : Math.round(drag.current * LAST)
      const goal = SWELLS[near]
      const k = still ? 1 : 1 - Math.exp(-dt * 22)
      pos = drag.current ?? pos + (now.current / LAST - pos) * k
      color = color.map((v, i) => v + (goal.color[i] - v) * k)
      life += (goal.life - life) * k
      if (near !== tone) { surge = 1; tone = near }
      surge *= Math.exp(-dt * 3.2)
      guest += ((near === LAST ? 1 : 0) - guest) * (1 - Math.exp(-dt * 4))
      const boost = 1 + 1.5 * surge
      flow += dt * 24 * (1 + 3 * life) * boost
      blink += dt * (0.7 + 2.6 * life) * boost
      swim += dt
      const left = INSET + pos * (w - 2 * INSET - THUMB_W)
      thumb.current.style.transform = `translateX(${left}px)`

      const end = left + THUMB_W / 2
      const rows = Math.floor((H - 3) / PITCH), top = (H - rows * PITCH) / 2
      const shift = flow % PITCH, base = Math.floor(flow / PITCH)
      const rgb = color.map(Math.round).join(' ')
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, H)
      // the field runs out under the thumb, so it has no edge to see
      const wash = g.createLinearGradient(0, 0, end + 12, 0), full = 0.22 + 0.2 * life
      const at = Math.max(0.01, (end - 14) / (end + 12))
      wash.addColorStop(0, `rgb(${rgb} / 0)`)
      wash.addColorStop(at, `rgb(${rgb} / ${full * Math.min(1, end / 60)})`)
      wash.addColorStop(1, `rgb(${rgb} / 0)`)
      g.fillStyle = wash
      g.fillRect(0, 0, end + 12, H)
      // the guest swims from the thumb to the left edge in eight seconds
      const gx = end + 16 - ((swim / 8) % 1) * (end + 34), gy = H / 2 + Math.sin(swim * 2.1) * 4
      for (let col = 0; col * PITCH < end; col++) {
        const x = col * PITCH + PITCH - shift
        if (x < 3 || x + DOT > end) continue
        const d = x / end
        const edge = Math.min(1, (x - 2) / 14) * Math.min(1, Math.max(0, (end + 6 - x) / 18))
        for (let r = 0; r < rows; r++) {
          const id = col + base        // a dot keeps its identity while it travels
          const y = top + r * PITCH + 0.55
          const dx = x + 1.3 - gx, dy = y + 1.3 - gy
          const eye = Math.min(Math.hypot(dx + 6, dy + 1), Math.hypot(dx - 1, dy + 1)) < 2.1
          const body = Math.hypot(dx, dy) < 12.5 && !eye ? guest : 0
          if (hash(id, r, 7) > 0.24 + 0.76 * d && body < 0.25) continue
          const flare = pulse(blink * (0.6 + 0.8 * hash(id, r, 11)) + hash(id, r, 13))
          const lit = Math.min(1, (0.26 + 0.6 * d) * (0.6 + 0.4 * hash(id, r, 17)) + flare * (0.35 + 0.65 * life) * (0.4 + 0.6 * d) + body * 0.85)
          const white = Math.min(0.85, flare * 0.45 * life + body * 0.7)
          g.fillStyle = `rgb(${color.map((v) => Math.round(v + (255 - v) * white)).join(' ')} / ${(lit * edge).toFixed(2)})`
          g.fillRect(x, y, DOT, DOT)
        }
      }
      if (!still) raf = requestAnimationFrame(frame)
    }
    const paint = () => frame(performance.now())
    paint()
    const id = still ? setInterval(paint, 120) : 0
    return () => { cancelAnimationFrame(raf); clearInterval(id) }
  }, [])

  const at = (e) => {
    const r = track.current.getBoundingClientRect()
    return Math.min(1, Math.max(0, (e.clientX - r.left - INSET - THUMB_W / 2) / (r.width - 2 * INSET - THUMB_W)))
  }
  // the rougher the sea, the deeper the note
  const pick = (n) => {
    if (n === now.current) return
    n === LAST ? knock(0) : note(8 - 2 * n)
    onLevel(n)
  }
  const move = (e) => {
    drag.current = at(e)
    pick(Math.round(drag.current * LAST))
  }
  return (
    <div className="swell">
      <div className="swell-names" aria-hidden="true">
        {SWELLS.map((s, i) => <span key={s.name} className={i === level ? 'is-on' : ''} style={{ left: `calc(${INSET + THUMB_W / 2}px + (100% - ${2 * INSET + THUMB_W}px) * ${i / LAST})` }}>{s.name}</span>)}
      </div>
      <div
        className="swell-track" ref={track} role="slider" tabIndex={0} aria-label="How rough the sea is"
        aria-valuemin={0} aria-valuemax={LAST} aria-valuenow={level} aria-valuetext={SWELLS[level].name}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e) }}
        onPointerMove={(e) => { if (drag.current !== null) move(e) }}
        onPointerUp={() => { drag.current = null }}
        onPointerCancel={() => { drag.current = null }}
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
          if (step) { e.preventDefault(); pick(Math.min(LAST, Math.max(0, level + step))) }
          else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(e.key === 'End' ? LAST : 0) }
        }}
      >
        <canvas ref={canvas} />
        <i className="swell-thumb" ref={thumb}><b /><b /><b /></i>
      </div>
    </div>
  )
}
