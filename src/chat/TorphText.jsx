import { useEffect, useLayoutEffect, useRef } from 'react'
import { diff, grows } from './torph.js'

const TORPH_EASE = 'cubic-bezier(0.19, 1, 0.22, 1)', TORPH_LASTS = 400

// morph.rs: one line of text that turns into its next value. Shared parts
// slide, new ones fade in, old ones fade out, digits roll, the width follows.
export function Torph({ text, className = '' }) {
  const root = useRef(null)
  const rest = useRef(null)
  const was = useRef(text)
  const ends = useRef(null)
  useLayoutEffect(() => {
    const old = was.current
    was.current = text
    if (old === text || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !root.current.offsetWidth) return
    const box = root.current
    const wide = box.getBoundingClientRect().width            // mid-motion, this is what shows
    const alive = new Map()                                   // where each kept part is right now
    const left = box.getBoundingClientRect().left
    for (const el of box.querySelectorAll('i[data-at]')) alive.set(+el.dataset.at, [el.textContent.length, el.getBoundingClientRect().left - left, +getComputedStyle(el).opacity])
    ends.current?.()

    const pen = document.createElement('canvas').getContext('2d')
    const css = getComputedStyle(box)
    pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`
    const wideOf = (s) => pen.measureText(s).width
    const spot = (i) => {                                     // x and opacity of the old text at i
      for (const [at, [len, x, o]] of alive) if (i >= at && i < at + len) return [x + wideOf(old.slice(at, i)), o]
      return [wideOf(old.slice(0, i)), 1]
    }
    const { parts, gone } = diff(old, text)
    const layer = document.createElement('span')
    layer.className = 'torph-layer'
    layer.setAttribute('aria-hidden', 'true')
    const put = (s, x) => { const el = document.createElement('i'); el.textContent = s; el.style.left = `${x}px`; layer.append(el); return el }
    const way = grows(old, text) ? 1 : -1
    let lead = 0
    const run = []
    for (const [s, e, from] of parts) {
      const x = wideOf(text.slice(0, s))
      const el = put(text.slice(s, e), x)
      el.dataset.at = s
      if (typeof from === 'number') {
        const [x0, o] = spot(from)
        lead = x0 - x
        run.push([el, [{ transform: `translateX(${lead}px)` }, { transform: 'none' }], { easing: TORPH_EASE }], [el, [{ opacity: o }, { opacity: 1 }], {}])
      } else if (from === 'roll') {
        run.push([el, [{ transform: `translateY(${way * 0.7}em)` }, { transform: 'none' }], { easing: TORPH_EASE }], [el, [{ opacity: 0 }, { opacity: 1 }], { duration: TORPH_LASTS * 0.35 }])
      } else {
        run.push([el, [{ transform: `translateX(${lead / 2}px) scale(0.92)` }, { transform: 'none' }], { easing: TORPH_EASE }], [el, [{ opacity: 0 }, { opacity: 1 }], { delay: TORPH_LASTS * 0.15, duration: TORPH_LASTS * 0.45 }])
      }
    }
    for (const [s, e, roll] of gone) {
      const [x, o] = spot(s)
      const el = put(old.slice(s, e), x)
      run.push([el, [{ opacity: o, transform: 'none' }, { opacity: 0, transform: roll ? `translateY(${-way * 0.7}em)` : 'scale(0.92)' }], { duration: TORPH_LASTS * 0.35 }])
    }
    box.append(layer)
    rest.current.style.visibility = 'hidden'
    const going = run.map(([el, frames, how]) => el.animate(frames, { duration: TORPH_LASTS, fill: 'both', ...how }))
    going.push(box.animate([{ width: `${wide}px` }, { width: `${wideOf(text)}px` }], { duration: TORPH_LASTS, easing: TORPH_EASE }))
    const end = () => {
      clearTimeout(timer)
      going.forEach((g) => g.cancel())
      layer.remove()
      if (rest.current) rest.current.style.visibility = ''
      ends.current = null
    }
    const timer = setTimeout(end, TORPH_LASTS)
    ends.current = end
  }, [text])
  useEffect(() => () => ends.current?.(), [])
  return <span className={`torph ${className}`} ref={root}><span ref={rest}>{text}</span></span>
}
