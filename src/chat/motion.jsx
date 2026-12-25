// How things move in the chat, carried over from DeepSeek Harness GPUI.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { calm } from './gpui.jsx'

export { Torph } from './TorphText.jsx'

// stream.rs: a new row eases to its height, which moves everything under it.
export const Seat = ({ children, className = '', slow }) => (
  <div className={`seat${slow ? ' is-slow' : ''} ${className}`}><div>{children}</div></div>
)

// surface.rs: a menu springs out of its button and goes back into it. What it
// showed stays drawn until it is gone.
export function Pop({ open, className, children, ...rest }) {
  const [here, setHere] = useState(open)
  const kept = useRef(children)
  if (open) kept.current = children
  if (open && !here) setHere(true)
  useEffect(() => {
    if (open || !here) return
    const t = setTimeout(() => setHere(false), calm() ? 0 : 170)
    return () => clearTimeout(t)
  }, [open, here])
  return open || here
    ? <div className={`menu ${className}${open ? '' : ' is-leaving'}`} inert={(!open) ? '' : undefined} {...rest}>{kept.current}</div>
    : null
}

// A list that scrolls inside its frame: the thumb keeps clear of the round
// corners, and a shadow lies over an edge that hides more.
export function Scroll({ children, listRef, ...rest }) {
  const own = useRef(null)
  const list = listRef || own
  const thumb = useRef(null)
  const frame = useRef(null)
  const grip = useRef(null)
  useLayoutEffect(() => {
    const l = list.current
    const fit = () => {
      const more = l.scrollHeight - l.clientHeight
      const room = l.clientHeight - 24
      const size = Math.max(28, room * l.clientHeight / l.scrollHeight)
      thumb.current.style.display = more > 1 ? '' : 'none'
      thumb.current.style.height = `${size}px`
      thumb.current.style.transform = `translateY(${12 + (room - size) * (more > 1 ? l.scrollTop / more : 0)}px)`
      frame.current.style.setProperty('--above', Math.min(1, l.scrollTop / 24))
      frame.current.style.setProperty('--below', Math.min(1, Math.max(0, more - l.scrollTop) / 24))
    }
    fit()
    l.addEventListener('scroll', fit, { passive: true })
    const ro = new ResizeObserver(fit)
    ro.observe(l)
    const mo = new MutationObserver(fit)
    mo.observe(l, { childList: true })
    return () => { l.removeEventListener('scroll', fit); ro.disconnect(); mo.disconnect() }
  }, [])
  return (
    <div className="scroll" ref={frame}>
      <ul ref={list} {...rest}>{children}</ul>
      <i
        className="scroll-thumb" ref={thumb} aria-hidden="true"
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); grip.current = { y: e.clientY, top: list.current.scrollTop } }}
        onPointerMove={(e) => {
          if (!grip.current) return
          const l = list.current
          l.scrollTop = grip.current.top + (e.clientY - grip.current.y) * (l.scrollHeight - l.clientHeight) / (l.clientHeight - 24 - thumb.current.offsetHeight)
        }}
        onPointerUp={() => { grip.current = null }} onPointerCancel={() => { grip.current = null }}
      />
    </div>
  )
}
