// Pieces carried over from DeepSeek Harness GPUI: its icon set, the atom that
// turns while something is being worked out, and the light that passes over a
// running line.
import { useEffect, useRef } from 'react'

const FILES = import.meta.glob('../assets/gpui/*.svg', { query: '?raw', import: 'default', eager: true })
const ART = Object.fromEntries(Object.entries(FILES).map(([p, s]) => [p.split('/').pop().replace('.svg', ''), s]))

export const Icon = ({ name, size = 16, className = '' }) => (
  <span className={`icon ${className}`} style={{ width: size, height: size }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ART[name] }} />
)

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// think_mark.rs: one turn in 2.6 s, in which each ring flips twice about its
// long side and the nucleus swells three times
const TAU = Math.PI * 2
export function Atom({ size = 14 }) {
  const ref = useRef(null)
  useEffect(() => {
    if (calm()) return
    const [a, b, dot] = ref.current.children
    const t0 = performance.now()
    let raf = 0
    const frame = (now) => {
      const at = ((now - t0) / 2600) % 1
      for (const [el, angle] of [[a, Math.PI / 4], [b, -Math.PI / 4]]) {
        const open = Math.cos(angle + 2 * TAU * at) ** 2
        el.setAttribute('ry', Math.sqrt(0.36 + (4.531 ** 2 - 0.36) * open).toFixed(3))
        el.setAttribute('transform', `rotate(${((angle + TAU * at) * 360 / TAU).toFixed(2)})`)
      }
      dot.setAttribute('r', (0.861 * (1 + 0.45 * (1 - Math.cos(3 * TAU * at)))).toFixed(3))
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <svg className="atom" ref={ref} width={size} height={size} viewBox="-7.25 -7.25 14.5 14.5" fill="none" stroke="currentColor" aria-hidden="true">
      <ellipse rx="6.87" ry="3.232" transform="rotate(45)" />
      <ellipse rx="6.87" ry="3.232" transform="rotate(-45)" />
      <circle r="0.861" fill="currentColor" stroke="none" />
    </svg>
  )
}

// flight.rs: a sent message starts as the field and the text typed in it, and
// becomes its bubble on the way up. It is in line (0.44 s) before it is up
// (0.56 s), so its path bends. The target is read every frame, because the
// page is still making room while the message is in the air.
let origin = null
export const launchFrom = (field, box) => { origin = { text: field.getBoundingClientRect(), box: box.getBoundingClientRect() } }
// spring.rs with a bounce of 0.08
const spring = (t, lasts) => {
  const z = 0.92, w = TAU / lasts, d = w * Math.sqrt(1 - z * z)
  return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + (z * w / d) * Math.sin(d * t))
}
export function fly(bubble) {
  const from = origin
  queueMicrotask(() => { origin = null })   // StrictMode runs the effect twice
  if (!from || calm()) return () => {}
  const seat = bubble.getBoundingClientRect()
  const ghost = document.createElement('div')
  ghost.className = 'flight'
  ghost.setAttribute('aria-hidden', 'true')
  const text = document.createElement('p')
  text.textContent = bubble.textContent
  text.style.width = `${seat.width - 32}px`
  ghost.append(text)
  document.body.append(ghost)
  bubble.style.visibility = 'hidden'
  const t0 = performance.now()
  let raf = 0
  const end = () => { cancelAnimationFrame(raf); ghost.remove(); bubble.style.visibility = '' }
  const mix = (a, b, t) => a + (b - a) * t
  const frame = (now) => {
    const s = (now - t0) / 1000
    if (s >= 0.72) { end(); return }
    const to = bubble.getBoundingClientRect()
    const x = spring(s, 0.44), y = spring(s, 0.56)
    const left = mix(from.box.left, to.left, x), top = mix(from.box.top, to.top, y)
    ghost.style.transform = `translate(${left}px, ${top}px)`
    ghost.style.width = `${mix(from.box.right, to.right, x) - left}px`
    ghost.style.height = `${mix(from.box.bottom, to.bottom, y) - top}px`
    ghost.style.borderRadius = `${mix(28, 20, Math.min(1, y))}px`
    ghost.style.setProperty('--there', Math.min(1, s / 0.16).toFixed(3))
    // the text leaves from the very place it was typed in
    text.style.transform = `translate(${mix(from.text.left + 18, to.left + 16, x) - left}px, ${mix(from.text.top + 6, to.top + 10, y) - top}px)`
    raf = requestAnimationFrame(frame)
  }
  frame(t0)
  return end
}
