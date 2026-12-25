// The things in the sea are drawn on the canvas, but they are still buttons:
// this lays an unseen one over each, for the pointer, the keyboard and readers.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { makeToys } from './toys.js'

const LABEL = { plank: 'A wooden plank. Drag three together to build a raft.', ball: 'A beach ball. Throw it.', bottle: 'A message in a bottle. Press to open it.' }

const Toys = forwardRef(function Toys({ onRipple, onOpen, onHit, onQuest, fx }, ref) {
  const box = useRef(null), els = useRef([])
  const T = useRef(null)
  const plan = useRef(null), told = useRef('')
  T.current ||= makeToys({ ripple: onRipple, fx, onHit })
  const { S, floating } = T.current
  const over = [...floating, S.ship, S.ghost, S.plane]

  useEffect(() => {
    const move = (e) => {
      const r = box.current.getBoundingClientRect()
      S.mouse = { x: e.clientX - r.left, y: e.clientY - r.top, at: performance.now(), touch: e.pointerType === 'touch' }
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerdown', move, { passive: true, capture: true })
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', move, true) }
  }, [])

  useImperativeHandle(ref, () => ({
    ...T.current,
    step: (...a) => {
      const hit = T.current.step(...a)
      over.forEach((o, i) => {
        const el = els.current[i], on = !fx() ? false : o === S.ship || o === S.ghost ? o.on > 0.3 : o === S.plane ? o.on : true
        const [x, y, w, h] = on ? T.current.box(o) : [0, 0, 0, 0]
        el.style.cssText = on ? `transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px);width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;z-index:${o.kind && o !== S.ship ? (S.quest && o.kind === 'plank' ? 190 : 90) - Math.round((o.show || o).z) : o === S.ghost ? 2 : 1}` : 'visibility:hidden'
      })
      // the plan of the raft, drawn on the water
      const svg = plan.current, p = fx() ? T.current.plan() : null, [p1, p2, p3, way, dot] = svg.children, pt = (q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`
      svg.classList.toggle('is-on', !!p)
      if (p) {
        ;[p1, p2, p3].forEach((el, i) => { el.style.opacity = p.seats[i] ? 1 : 0; if (p.seats[i]) el.setAttribute('d', `M${p.seats[i].map(pt).join('L')}Z`) })
        const go = p.from && !p.near
        way.style.opacity = dot.style.opacity = go ? 1 : 0
        if (go) {
          const [x0, y0] = p.from, [x1, y1] = p.to, cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - 14 - Math.abs(x1 - x0) * 0.16, k = (performance.now() / 1500) % 1, e = k * k * (3 - 2 * k), m = (u, v, w) => (1 - e) ** 2 * u + 2 * e * (1 - e) * v + e * e * w
          way.setAttribute('d', `M${pt(p.from)}Q${pt([cx, cy])} ${pt(p.to)}`)
          dot.setAttribute('cx', m(x0, cx, x1).toFixed(1)); dot.setAttribute('cy', m(y0, cy, y1).toFixed(1)); dot.setAttribute('opacity', Math.sin(k * Math.PI).toFixed(2))
        }
      }
      const state = S.quest ? `${p?.done ?? 0}` : S.built ? `won ${S.built.secs}` : ''
      if (state !== told.current) { told.current = state; onQuest(state) }
      return hit
    },
  }), [])

  const point = (e) => { const r = box.current.getBoundingClientRect(), k = box.current.offsetWidth / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k } }
  const press = (o) => { T.current.press(o); if (o.kind === 'bottle') onOpen() }
  return (
    <div className="toys-over" ref={box}>
      <svg className="raft-plan" ref={plan} aria-hidden="true"><path /><path /><path /><path className="way" /><circle r="3.5" /></svg>
      {floating.map((o, i) => (
        <button
          type="button" key={i} className={`thing is-${o.kind}`} ref={(el) => { els.current[i] = el }} aria-label={LABEL[o.kind]} title={LABEL[o.kind]}
          onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); const p = point(e); T.current.owner(o).drag = { ...p, x0: p.x, y0: p.y, moved: false } }}
          onPointerMove={(e) => { const d = T.current.owner(o).drag; if (!d) return; const p = point(e); if (Math.hypot(p.x - d.x0, p.y - d.y0) > 6) d.moved = true; Object.assign(d, p) }}
          onPointerUp={() => { const d = T.current.owner(o).drag; if (!d) return; if (d.moved) T.current.drop(o); else { T.current.owner(o).drag = null; press(o) } }}
          onPointerCancel={() => { T.current.owner(o).drag = null }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(o) } }}
        />
      ))}
      {[['is-ship', 'A ship on the horizon. Press for its horn.', 'toot'], ['is-ghost', 'A ghost ship. Press to make it fire.', 'fire'], ['is-plane', 'An airliner. Press for a roll.', 'roll']].map(([c, label, act], i) => (
        <button type="button" key={c} className={`craft ${c}`} ref={(el) => { els.current[floating.length + i] = el }} aria-label={label} onPointerDown={(e) => e.stopPropagation()} onClick={() => T.current[act]()} />
      ))}
    </div>
  )
})
export default Toys
