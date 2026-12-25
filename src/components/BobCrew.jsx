// The opening: a crew of small bobs, each with his own body, face and cursor, draws
// the real page. There is no list of what to draw. The crew reads the page,
// and every box, line of text, icon and picture on it becomes a job, so
// nothing can be forgotten when the page changes. A job goes to the bob who
// gets it done first, and starts once the box it sits in is there.
//
// The page is only ever hidden with clip-path (and dashes on an icon's
// strokes), which nothing else on it uses, so handing it over means dropping
// those. The whole run is a function of time: ?bdsfix=0..1 freezes a moment.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Stage from './Stage'
import DATA from '../data.json'
import { lerpColor, smooth5 } from '../engine/geom'
import { CLOUD_FILL, DIA_FILL, DROPLET_FILL, HEX_FILL, PEBBLE_FILL, SB_FILL, SQUARE_FILL, TRI_FILL, TRIGON_FILL } from '../engine/morph'
import { heldPose } from '../engine/clock'
import { ABLE } from '../chat/useMind.jsx'
import './bobdesigns.css'

// up before anything that types mounts; it types once this comes down
if (typeof window !== 'undefined') window.__bdsIntro = true

// every one of bob's bodies, and a face for each
const CREW = [
  { body: 'cloud', color: CLOUD_FILL, face: 10 }, { body: 'square', color: SQUARE_FILL, face: 7 }, { body: 'droplet', color: DROPLET_FILL, face: 6 },
  { body: 'hexagon', color: HEX_FILL, face: 4 }, { body: 'pebble', color: PEBBLE_FILL, face: 9 }, { body: 'starburst', color: SB_FILL, face: 8 },
  { body: 'trigon', color: TRIGON_FILL, face: 17 }, { body: 'diamond', color: DIA_FILL, face: 14 }, { body: 'triangle', color: TRI_FILL, face: 15 },
]
const PLAIN = DATA.faces[0].color
const DONE = 21
const LEAD = 260          // they come in while the page is still empty
const GATHER = 460        // and leave together, to where bob starts typing
const HANDLES = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]]

// the cursor from the Figma file "Untitled", node 0:3, and where bob hangs on it
const CURSOR_RIM = 'M2.41793 93.6625C-12.6764 34.4064 45.5982 -16.8173 102.208 5.2191L103.545 5.75328L588.902 204.725C650.621 230.027 654.165 316.1 594.735 346.39L398.034 446.644L271.379 627.48C233.112 682.116 148.369 666.627 131.903 601.988L2.41793 93.6625ZM87.9931 43.6898C62.1422 33.0923 35.2521 56.4672 42.1484 83.5414L171.635 591.867C179.445 622.529 219.644 629.876 237.796 603.959L365.022 422.308C368.496 417.349 373.133 413.318 378.527 410.569L576.118 309.861C604.089 295.604 602.652 255.299 574.031 242.948L573.351 242.661L87.9931 43.6898Z'
const CURSOR_FILL = 'M42.1488 83.5416C35.2522 56.4673 62.1422 33.092 87.9933 43.6896L573.35 242.661C602.628 254.663 604.309 295.493 576.118 309.861L378.527 410.568C373.133 413.318 368.496 417.349 365.023 422.308L237.796 603.959C219.644 629.877 179.446 622.529 171.635 591.867L42.1488 83.5416Z'
const BOX = 845.708, TIP = [59.5, 44.8], HANG = [0.88536, 0.91885], REACH = 1.45

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const atHome = () => /^#?\/?(home)?$/.test(window.location.hash)

// drawn in one go, whatever is inside
const WHOLE = 'svg, img, input, textarea, .split-flap-text, .follow-eyes, .brand-bob'
const SKIP = '.sea-stage, .thread, .nav-ghost, .sr-only, .menu'

const seen = (c) => c && c !== 'transparent' && !/,\s*0\)$|\/\s*0\)$/.test(c)
function pieces(card) {
  const out = []
  const walk = (el, over) => {
    if (el.matches(SKIP)) return
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return
    const r = el.getBoundingClientRect()
    const box = { x: r.left, y: r.top, w: r.width, h: r.height }
    let job = null
    if (r.width > 1.5 && r.height > 1.5 && cs.display !== 'contents') {
      const words = [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim())
      if (el.matches(WHOLE)) {
        const strokes = el.tagName === 'svg' ? [...el.querySelectorAll('path, circle, line, polyline, rect, ellipse')].filter((n) => seen(getComputedStyle(n).stroke) && getComputedStyle(n).stroke !== 'none') : []
        job = strokes.length ? { kind: 'trace', strokes } : { kind: 'wipe' }
      } else if (words.length) {
        const range = document.createRange()
        const lines = []
        for (const n of words) {
          range.selectNodeContents(n)
          for (const q of range.getClientRects()) {
            const last = lines[lines.length - 1]
            if (last && Math.abs(last.y - (q.top - r.top)) < 4) last.x1 = Math.max(last.x1, q.right - r.left)
            else lines.push({ y: q.top - r.top, y1: q.bottom - r.top, x: q.left - r.left, x1: q.right - r.left })
          }
        }
        job = { kind: 'write', lines, count: words.reduce((n, w) => n + w.data.trim().length, 0) }
      } else if (seen(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' || parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) > 0) {
        job = { kind: 'frame', radius: Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.width / 2, r.height / 2) }
      }
    }
    if (job) { Object.assign(job, { el, box, over }); out.push(job); over = job }
    if (!el.matches(WHOLE)) for (const c of el.children) walk(c, over)
  }
  walk(card, null)
  return out
}

const lasts = (p) => (p.kind === 'frame' ? 100 + Math.sqrt(p.box.w * p.box.h) * 0.2
  : p.kind === 'write' ? 90 + Math.min(170, p.count * 7)
    : p.kind === 'trace' ? 130 : 110 + Math.min(110, p.box.w * 0.5))
const enter = (p) => (p.kind === 'frame' ? [p.box.x, p.box.y] : p.kind === 'write' ? [p.box.x + p.lines[0].x, p.box.y + (p.lines[0].y + p.lines[0].y1) / 2] : [p.box.x, p.box.y + p.box.h / 2])

// where the cursor is when the job is k done, and what of the piece is there
function work(p, k) {
  const { x, y, w, h } = p.box
  if (p.kind === 'frame') { const e = smooth5(k); return { at: [x + w * e, y + h * e], w: w * e, h: h * e } }
  if (p.kind === 'write') {
    const long = p.lines.reduce((n, l) => n + l.x1 - l.x, 0)
    let left = long * Math.ceil(k * p.count) / p.count
    let i = 0
    while (i < p.lines.length - 1 && left > p.lines[i].x1 - p.lines[i].x) { left -= p.lines[i].x1 - p.lines[i].x; i++ }
    const l = p.lines[i], to = Math.min(l.x + left, l.x1)
    return { at: [x + to, y + (l.y + l.y1) / 2], line: i, to, w: i ? w : to, h }
  }
  if (p.kind === 'trace') { const a = -Math.PI * 0.75 + k * Math.PI * 2; return { at: [x + w / 2 + Math.cos(a) * w * 0.55, y + h / 2 + Math.sin(a) * h * 0.55], w, h } }
  return { at: [x + w * k, y + h / 2], w: w * k, h }
}
const end = (p) => work(p, 1).at

function reveal(p, k) {
  const s = p.el.style
  if (k >= 1) {
    if (p.state === 2) return
    p.state = 2
    s.removeProperty('clip-path')
    p.strokes?.forEach((n) => { n.style.removeProperty('stroke-dasharray'); n.style.removeProperty('stroke-dashoffset') })
    return
  }
  if (k <= 0) {
    if (p.state === 0) return
    p.state = 0
    s.clipPath = 'inset(0 100% 100% 0)'
    return
  }
  p.state = 1
  const { w, h } = p.box
  if (p.kind === 'frame') { const e = smooth5(k); s.clipPath = `inset(0 ${(w * (1 - e)).toFixed(1)}px ${(h * (1 - e)).toFixed(1)}px 0 round ${(p.radius * e).toFixed(1)}px)` }
  else if (p.kind === 'write') {
    const now = work(p, k), l = p.lines[now.line]
    const top = now.line ? l.y : -4, low = now.line < p.lines.length - 1 ? l.y1 : h + 4, x = now.to.toFixed(1)
    s.clipPath = now.line ? `polygon(-4px -4px, ${w + 4}px -4px, ${w + 4}px ${top}px, ${x}px ${top}px, ${x}px ${low}px, -4px ${low}px)` : `polygon(-4px -4px, ${x}px -4px, ${x}px ${low}px, -4px ${low}px)`
  } else if (p.kind === 'trace') {
    s.removeProperty('clip-path')
    for (const n of p.strokes) {
      let len = 40
      try { len = n.getTotalLength() * Math.max(1, w / (p.el.viewBox?.baseVal?.width || w)) * 1.05 } catch { /* a shape without a length */ }
      n.style.strokeDasharray = `${len} ${len + 4}`
      n.style.strokeDashoffset = (len + 2) * (1 - k)
    }
  } else s.clipPath = `inset(-4px ${(100 * (1 - k)).toFixed(1)}% -4px -4px)`
}

// who does what, and when
function plan(jobs, crew, vw, vh) {
  const hands = Array.from({ length: crew }, (_, i) => {
    const side = i % 4
    const from = side === 0 ? [-24, vh * 0.2] : side === 1 ? [vw + 24, vh * (0.2 + 0.1 * i)] : side === 2 ? [vw * (0.15 + 0.1 * i), vh + 24] : [vw * (0.3 + 0.08 * i), -24]
    return { free: 0, at: from, from, jobs: [] }
  })
  const left = [...jobs]
  while (left.length) {
    let best = null
    for (const p of left) {
      if (p.over && p.over.t2 === undefined) continue
      const ready = p.over ? p.over.t2 - (p.over.t2 - p.over.t1) * 0.18 : LEAD
      const go = enter(p)
      for (const h of hands) {
        const way = Math.hypot(go[0] - h.at[0], go[1] - h.at[1])
        const travel = 40 + Math.min(200, way * 0.22)
        const t1 = Math.max(ready, h.free + travel)
        // big boxes first: they are what the rest waits for
        const score = t1 + way * 0.12 - (p.kind === 'frame' ? Math.min(160, Math.sqrt(p.box.w * p.box.h) * 0.3) : 0)
        if (!best || score < best.score) best = { score, p, h, t1, travel }
      }
    }
    const { p, h, t1, travel } = best
    Object.assign(p, { t1, t2: t1 + lasts(p), t0: Math.max(h.free, t1 - travel - 60), from: h.at })
    h.free = p.t2; h.at = end(p); h.jobs.push(p)
    left.splice(left.indexOf(p), 1)
  }
  return hands
}

export default function BobCrew() {
  const [crew, setCrew] = useState(null)
  const [tick, setTick] = useState({ t: 0, k: 0, turn: 0 })
  const [gone, setGone] = useState(false)
  const rigs = useRef([])
  const run = useRef(null)

  // a clean sheet before the first paint
  useLayoutEffect(() => {
    if (!atHome()) return
    const card = document.querySelector('.card')
    card?.style.setProperty('clip-path', 'inset(0 100% 100% 0)')
    return () => card?.style.removeProperty('clip-path')
  }, [])

  useEffect(() => {
    const fix = new URLSearchParams(window.location.search).get('bdsfix')
    const w0 = window.innerWidth, h0 = window.innerHeight
    let jobs = [], raf = 0, guard = 0, boot = 0, over = false
    // the one way out, for the end, a skip, a turned tablet, and any trouble
    const finish = () => {
      if (over) return
      over = true
      cancelAnimationFrame(raf)
      clearTimeout(guard)
      clearTimeout(boot)
      for (const p of jobs) reveal(p, 1)
      document.querySelector('.card')?.style.removeProperty('clip-path')
      window.__bdsIntro = false
      window.dispatchEvent(new Event('bds:intro-done'))
      setGone(true)
    }
    const onTurn = () => { if (Math.abs(window.innerWidth - w0) > 8 || Math.abs(window.innerHeight - h0) > 130) finish() }
    const onHash = () => { if (!atHome()) finish() }
    window.addEventListener('resize', onTurn)
    window.addEventListener('keydown', finish)
    window.addEventListener('pointerdown', finish)
    window.addEventListener('hashchange', onHash)

    let tries = 0
    const begin = () => {
      if (over) return
      const card = document.querySelector('.card')
      if ((!card || card.offsetHeight < 200) && tries++ < 40) { boot = setTimeout(begin, 50); return }
      try {
        const small = w0 < 640
        jobs = pieces(card)
        const n = small ? 5 : w0 < 1100 ? 6 : CREW.length
        const hands = plan(jobs, n, w0, h0)
        const drawn = Math.max(...jobs.map((p) => p.t2))
        const first = document.querySelector('.tb-scene')?.getBoundingClientRect()
        const meet = first ? [first.left + 10, first.top + 12] : [w0 / 2, h0 / 2]
        for (const p of jobs) reveal(p, 0)
        const S = { hands, drawn, total: drawn + 200 + GATHER, meet, size: small ? 26 : 32 }
        run.current = S
        window.__crew = { jobs: jobs.length, total: Math.round(S.total) }
        setCrew(hands.map((h, i) => ({ ...CREW[i], id: i })))
        requestAnimationFrame(() => {
          if (fix !== null) { const at = () => { if (!rigs.current[0]?.cursor) requestAnimationFrame(at); else draw(clamp(parseFloat(fix) || 0) * S.total) }; at(); return }
          guard = setTimeout(finish, S.total + 2500)      // a tab in the background gets no frames
          const t0 = performance.now()
          const loop = (now) => {
            if (over) return
            const t = now - t0
            if (t >= S.total) { finish(); return }
            try { draw(t) } catch (e) { console.error('intro:', e); finish(); return }
            raf = requestAnimationFrame(loop)
          }
          raf = requestAnimationFrame(loop)
        })
      } catch (e) { console.error('intro:', e); finish() }
    }

    const draw = (t) => {
      const S = run.current
      for (const p of jobs) reveal(p, clamp((t - p.t1) / (p.t2 - p.t1)))
      const out = clamp((t - S.drawn - 200) / GATHER)
      S.hands.forEach((h, i) => {
        const rig = rigs.current[i]
        if (!rig) return
        let at = h.from, p = null, k = 0
        for (const q of h.jobs) {
          if (t < q.t0) break
          p = q
          k = clamp((t - q.t1) / (q.t2 - q.t1))
          at = t < q.t1 ? mix(q.from, enter(q), smooth5(clamp((t - q.t0) / (q.t1 - q.t0)))) : work(q, k).at
        }
        const go = smooth5(clamp(out * 1.25 - i * 0.03))
        if (out) at = mix(at, S.meet, go)
        // he hangs down-right of the tip, and swings round it at an edge
        const near = (v, most) => smooth5(clamp((v - (most - S.size * REACH * 2)) / (S.size * REACH)))
        const dx = 1 - 2 * near(at[0], w0), dy = 1 - 2 * near(at[1], h0)
        const want = Math.abs(dx) + Math.abs(dy) < 0.05 ? h.swing || 0 : Math.atan2(dy, dx) * 180 / Math.PI - 45
        h.swing = h.swing === undefined ? want : h.swing + (((want - h.swing + 540) % 360) - 180) * 0.2
        const pop = smooth5(clamp((t - i * 22) / 200)), size = S.size * (1 - go * 0.75) * (0.2 + 0.8 * pop), a = h.swing * Math.PI / 180
        const ox = HANG[0] * size, oy = HANG[1] * size
        // whatever the cursor does, all of him stays on the screen
        const half = S.size / 2, keep = (v, most) => Math.min(most - half - 4, Math.max(half + 4, v)) - half
        rig.bob.style.transform = `translate(${keep(at[0] + ox * Math.cos(a) - oy * Math.sin(a), w0)}px, ${keep(at[1] + ox * Math.sin(a) + oy * Math.cos(a), h0)}px) scale(${size / S.size})`
        rig.cursor.setAttribute('transform', `translate(${at[0]} ${at[1]}) rotate(${h.swing}) scale(${size / BOX}) translate(${-TIP[0]} ${-TIP[1]})`)
        const show = String(pop * (1 - clamp((go - 0.7) / 0.3)))
        rig.bob.style.opacity = show
        rig.cursor.setAttribute('opacity', show)
        // the selection round what he is drawing
        const busy = p && t >= p.t1 && t < p.t2 + 90 && !out
        rig.sel.setAttribute('opacity', busy ? String(1 - clamp((t - p.t2) / 90)) : '0')
        if (!busy) return
        const now = work(p, k), { x, y } = p.box
        rig.box.setAttribute('x', x); rig.box.setAttribute('y', y)
        rig.box.setAttribute('width', now.w); rig.box.setAttribute('height', now.h)
        HANDLES.forEach(([fx, fy], j) => { rig.dots[j].setAttribute('x', x + now.w * fx - 2.5); rig.dots[j].setAttribute('y', y + now.h * fy - 2.5) })
        const label = p.kind === 'frame' && p.box.w > 60
        rig.chip.setAttribute('opacity', label ? '1' : '0')
        if (label) {
          rig.chip.setAttribute('transform', `translate(${clamp(x + now.w / 2 - 32, 4, w0 - 68)} ${y + now.h + 24 > h0 ? y + now.h - 24 : y + now.h + 6})`)
          rig.size.textContent = `${Math.round(now.w)} × ${Math.round(now.h)}`
        }
      })
      setTick({ t, k: clamp((t - S.drawn) / 260), turn: clamp((t - S.drawn - 200) / (GATHER * 0.7)) })
    }
    const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]

    if (!atHome()) finish()
    else Promise.all([document.fonts?.ready, Promise.race([ABLE, new Promise((r) => { setTimeout(r, 400) })])]).then(() => { boot = setTimeout(begin, 30) })
    return () => {
      over = true
      cancelAnimationFrame(raf); clearTimeout(guard); clearTimeout(boot)
      for (const p of jobs) { p.state = 1; reveal(p, 1) }
      window.removeEventListener('resize', onTurn)
      window.removeEventListener('keydown', finish)
      window.removeEventListener('pointerdown', finish)
      window.removeEventListener('hashchange', onHash)
    }
  }, [])

  if (gone) return null
  const size = run.current?.size || 32
  const rig = (i) => (rigs.current[i] ||= { dots: [] })
  return createPortal(
    <div className="bobdesigns" aria-hidden="true">
      {crew && (
        <>
          <svg className="bds-svg">
            {crew.map((c, i) => (
              <g key={c.id} ref={(n) => { rig(i).sel = n }} opacity="0" stroke={c.color} strokeWidth="1.25" fill="none">
                <rect ref={(n) => { rig(i).box = n }} />
                {HANDLES.map((_, j) => <rect key={j} ref={(n) => { rig(i).dots[j] = n }} width="5" height="5" rx="1" fill="#fff" />)}
                <g ref={(n) => { rig(i).chip = n }} stroke="none"><rect width="64" height="18" rx="4" fill={c.color} /><text ref={(n) => { rig(i).size = n }} x="32" y="12.5" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#fff" /></g>
              </g>
            ))}
          </svg>
          {crew.map((c, i) => {
            const k = tick.k
            return (
              <div key={c.id} className="bds-bob" ref={(n) => { rig(i).bob = n }} style={{ width: size, height: size, visibility: tick.t ? 'visible' : 'hidden' }}>
                <Stage
                  uid={`crew${i}`} faceIdx={k >= 1 ? DONE : c.face} color={PLAIN} bodyFill={PLAIN} ringFill={lerpColor(c.color, PLAIN, smooth5(tick.turn))}
                  bodyFrom={c.body} bodyKey={tick.turn > 0 ? 'circle' : c.body} bodyT={tick.turn > 0 ? tick.turn : 1}
                  gaze={{ x: 0, y: 0 }} blink={0} morph={k > 0 && k < 1 ? { kind: 'face', j: DONE, t: k } : null}
                  pose={k > 0 ? null : heldPose(c.face, tick.t + i * 170)} dotsT={0}
                />
              </div>
            )
          })}
          <svg className="bds-svg">
            {crew.map((c, i) => <g key={c.id} ref={(n) => { rig(i).cursor = n }} visibility={tick.t ? 'visible' : 'hidden'}><path d={CURSOR_RIM} fill="#fff" /><path d={CURSOR_FILL} fill={c.color} /></g>)}
          </svg>
        </>
      )}
      <div className="bds-hint">tap to skip</div>
    </div>,
    document.body,
  )
}
