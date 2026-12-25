import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import Stage from '../components/Stage.jsx'
import DATA from '../data.json'
import { gazeField, gazePupils, heldPose } from '../engine/clock'
import { lerpColor } from '../engine/geom'

// Bob as a float. One small physics step (gravity, buoyancy, drag) makes the
// bobbing, the dive when a message is sent, the pop back up, and what happens
// when you pick him up and throw him. The weather only pushes him: what he
// does about it comes out of the same step.
export const FACE = { idle: 0, typing: 1, squint: 4, puzzled: 5, look: 6, fix: 7, idea: 8, read: 9, draw: 10, sleep: 11, blush: 13, sweat: 14, clock: 15, heart: 16, wink: 17, done: 21, dizzy: 22 }
const G = 1150
const MORPH_S = 0.46, BED_S = 0.85
const SHOCK_S = 0.9, DAZE_S = 2.6         // struck by lightning, and what it leaves behind

// Current running over a ball of radius 27: arcs that crawl along its skin,
// some that jump off it, and two that run out over the water. Never twice alike.
const arcs = (r, line) => {
  const R = Math.random, d = []
  const jag = (x0, y0, x1, y1, rough, n = 5) => {
    let out = `M${x0.toFixed(1)} ${y0.toFixed(1)}`
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l
    for (let i = 1; i <= n; i++) { const k = i / n, o = i === n ? 0 : (R() - 0.5) * rough; out += `L${(x0 + (x1 - x0) * k + nx * o).toFixed(1)} ${(y0 + (y1 - y0) * k + ny * o).toFixed(1)}` }
    d.push(out)
  }
  for (let i = 0; i < 4; i++) {
    const a = R() * 6.283, b = a + (0.5 + R() * 0.9) * (R() < 0.5 ? -1 : 1), k = r * (0.72 + R() * 0.32), q = r * (0.9 + R() * 0.16)
    jag(Math.cos(a) * k, Math.sin(a) * k, Math.cos(b) * q, Math.sin(b) * q, 9)
  }
  for (let i = 0; i < 2; i++) { const a = -R() * 3.14, k = r * (1.25 + R() * 0.55); jag(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a + 0.3) * k, Math.sin(a + 0.3) * k, 7, 4) }
  if (line < r * 1.1) for (const s of [-1, 1]) if (R() < 0.7) jag(s * r * 0.9, line, s * r * (1.5 + R() * 0.7), line + 2 + R() * 4, 5, 6)
  return d.join('')
}

// where the pupils go to look along (dx, dy): all the way round the eye
const lookAlong = (face, dx, dy, close = 90) => {
  const f = gazeField(DATA.faces[face]), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / close)
  return { x: f.x + (dx / d) * f.rx * k, y: f.y + (dy / d) * f.ry * k }
}

const FloatingBob = forwardRef(function FloatingBob({ afloat, face = null, lookDown = false, onRipple, onPoke, night }, ref) {
  const el = useRef(null)
  const spin = useRef(null)
  const core = useRef(null), halo = useRef(null)
  const props = useRef({})
  props.current = { afloat, face, lookDown }
  const B = useRef({
    x: null, y: 0, vx: 0, vy: 0, a: 0, va: 0, r: 27, wl: 0, wet: 0, shown: false, drag: null, wasWet: true,
    faceIdx: 0, held: 0, morph: null, gaze: { x: 54, y: 65 }, blink: 0, blinkAt: 2, blinkT: -1, to: null, wander: 0, dazed: 0, awake: 0,
    shock: -9, arc: 0, watch: null, hold: 0, mean: NaN, kick: 0, wake: 0, aboard: false, leap: null, hop: 0, t: 0,
  }).current
  const [view, setView] = useState({ faceIdx: 0, morph: null, gaze: { x: 54, y: 65 }, blink: 0, pose: null, shock: 0, soot: 0 })

  // he watches the cursor, or the finger, all the way round
  useEffect(() => {
    const onMove = (e) => {
      B.to = { x: e.clientX, y: e.clientY }
      B.wander = e.pointerType === 'mouse' ? Infinity : B.t + 2.2
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onMove, { passive: true, capture: true })
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerdown', onMove, true) }
  }, [])

  useImperativeHandle(ref, () => ({
    position: () => (B.shown ? { cy: B.y, aboard: B.aboard, x: B.x, y: B.aboard ? B.y : B.wl + B.r * 0.12, r: B.r, vx: B.vx, wet: B.aboard ? 0 : B.wet, up: props.current.afloat && B.wet + B.aboard > 0.3 && !B.drag } : null),
    hop: () => { B.vy = -430; B.va = 260 },
    shock: () => { B.morph = null; B.faceIdx = FACE.squint; B.held = B.t; B.shock = B.t; B.vy = Math.min(0, B.vy) - 40; B.va = 0; B.awake = B.t + 6 },
    // something out there he cannot look away from
    watch: (x, y) => { B.watch = { x, y, until: B.t + 0.3 }; B.awake = Math.max(B.awake, B.t + 3) },
    bed: () => { B.awake = 0; B.dazed = 0; B.sleepy = true },
    bump: (speed, from) => { speed *= 1 - 0.75 * B.hold; B.vx -= from * Math.min(260, speed * 0.5); B.va -= from * 200; if (speed > 160) { B.dazed = B.t + 1; B.awake = B.t + 5 } },
    step: (dt, t, storm, w, h, raft, level) => {
      const node = el.current
      if (!node) return
      const p = props.current
      B.t = t
      B.r = node.offsetWidth / 2
      const home = raft ? raft.x : w * (w < 560 ? 0.70 : 0.63)
      if (B.x === null) { B.x = home; B.y = level(home) + B.r * 4 }
      // When the sea grows or shrinks he stays where he was in it: as deep as
      // before, not at the same number of pixels from the top.
      if (B.h && (B.h !== h || B.w !== w)) {
        const deep = B.y - B.wl, calm = B.mean - B.wl
        if (!B.drag) B.x *= w / B.w
        B.wl = level(B.x); B.mean = B.wl + calm
        if (!B.drag && !B.aboard && !B.leap) B.y = B.wl + deep
      }
      B.w = w; B.h = h
      // In a storm he keeps his head down: the sea heaves past him, he holds on.
      B.hold += ((storm > 0.86 ? 1 : 0) - B.hold) * (1 - Math.exp(-dt * 2))
      const surface = level(B.x)
      B.mean += (surface - B.mean) * (1 - Math.exp(-dt * 0.5))
      if (!Number.isFinite(B.mean)) B.mean = surface
      B.wl = surface + (B.mean - surface) * 0.86 * B.hold
      const struck = t - B.shock

      // the weather: a breeze pulls at him, chop bounces him, rough water
      // throws him about and pushes him under
      const free = p.afloat && !B.drag && struck > SHOCK_S
      if (free && !B.aboard && B.wet > 0.2 && t > B.kick) {
        const side = Math.random() < 0.5 ? -1 : 1, k = storm
        if (k > 0.84) B.kick = t + 0.4
        else if (k > 0.62) {
          B.kick = t + 0.7 + Math.random() * 1.1
          if (Math.random() < 0.3) B.vy = 420 * k
          else B.vy = -(170 + Math.random() * 230) * k
          B.vx += side * (110 + Math.random() * 230) * k
          B.va += side * (200 + Math.random() * 380) * k
          onRipple(B.x, B.wl, 0.05 * k, 0.2, 0.7)
        } else if (k > 0.38) {
          B.kick = t + 1.1 + Math.random() * 1.2
          B.vy = -(80 + Math.random() * 90); B.va += side * 130
          onRipple(B.x, B.wl, 0.03, 0.18, 0.25)
        } else B.kick = t + 0.5
      }

      // Through the air to the raft, or off it into the water. The raft can lie
      // nearer or further away than the water he swims in, so on screen it can
      // be below him as well as above: a jump is timed to where it lands.
      const deck = () => raft.top - B.r * 0.94
      const goal = () => (B.leap.raft && raft ? deck() : B.wl)
      const leap = (to, x, vy) => {
        B.aboard = false
        B.leap = { raft: to, x, left: 0 }
        const end = goal(), up = vy ?? -Math.sqrt(2 * G * (B.y - Math.min(B.y, end) + B.r * 1.8))
        B.vy = up
        B.leap.left = (-up + Math.sqrt(up * up + 2 * G * Math.max(0, end - B.y))) / G
      }
      if (B.drag) { B.leap = null; B.aboard = false }
      else if (B.aboard && !raft) leap(false, B.x)                                      // it broke up under him
      else if (B.aboard && !p.afloat) { leap(false, B.x + (B.x < w / 2 ? 1 : -1) * 110); B.va = 200 }
      else if (B.aboard && B.vy < 0) leap(true, null, B.vy)                             // poked: up, and down onto it again
      else if (raft && free && !B.leap && !B.aboard && Math.abs(B.x - raft.x) < raft.half && B.y < deck() && B.y + B.r < B.wl) leap(true, null, B.vy)   // let go above it
      else if (raft && free && !B.leap && !B.aboard && !raft.moving && B.wet > 0.2 && t > B.hop) {
        B.hop = t + 1.7
        onRipple(B.x, B.wl, 0.05, 0.18, 0.5)
        leap(true, null)
      }

      // physics in two half steps, so a hard throw stays stable
      for (let i = 0; i < 2; i++) {
        const s = dt / 2
        if (B.drag) {
          B.vx = (B.drag.x - B.x) * 16; B.vy = (B.drag.y - B.y) * 16
        } else if (B.leap) {
          B.leap.left -= s
          B.vy += G * s
          B.vx = ((B.leap.raft && raft ? raft.x : B.leap.x ?? B.x) - B.x) / Math.max(B.leap.left, 0.05)
        } else if (B.aboard) {
          B.vx += ((raft.x - B.x) * 9 - B.vx * 5) * s
        } else {
          const sunk = Math.max(0, Math.min(1, (B.y + B.r - B.wl) / (2 * B.r)))   // 0 dry, 1 under
          let ay = G
          if (p.afloat) ay -= (G * sunk) / 0.34
          else ay += sunk < 1 ? 900 : 0
          B.vy += ay * s
          if (sunk === 1 && p.afloat) B.vy = Math.max(B.vy, -110)      // he comes up like someone swimming, not like a cork
          B.vy *= Math.exp(-s * (p.afloat ? 4.6 : 2.4) * sunk)
          B.vx += ((home + Math.sin(t * 0.21) * w * 0.035 * (1 - 0.8 * B.hold) - B.x) * 2.2 + Math.sin(t * 0.55) * 150 * Math.min(0.5, storm) * (1 - B.hold) - B.vx * 4 * B.hold) * sunk * s
          B.vx *= Math.exp(-s * 1.6 * (0.25 + sunk))
        }
        B.x += B.vx * s
        B.y += B.vy * s
        if (B.x < B.r) { B.x = B.r; B.vx = Math.abs(B.vx) * 0.6 }
        if (B.x > w - B.r) { B.x = w - B.r; B.vx = -Math.abs(B.vx) * 0.6 }
        if (B.leap && B.vy >= 0 && B.y >= goal()) {
          B.aboard = B.leap.raft && !!raft
          B.leap = null
          if (B.aboard) { B.va += 90; onRipple(B.x, raft.top + 14, 0.05, 0.3, 0.4) }
        }
        // the raft holds him, also while it is dragged about
        if (B.aboard) { B.y = deck(); B.vy = 0; B.x = Math.max(raft.x - raft.half, Math.min(raft.x + raft.half, B.x)) }
        const floor = B.wl + B.r * (p.afloat ? 2.6 : 3.4)
        if (!B.leap && !B.aboard && B.y > floor) { B.y = floor; B.vy = Math.min(0, B.vy) }
      }
      if (!Number.isFinite(B.x + B.y + B.vx + B.vy)) Object.assign(B, { x: w * 0.63, y: level(w * 0.63), vx: 0, vy: 0, leap: null, aboard: false })
      // lean with the swell and with sideways speed; wobble back upright
      // on the raft he stands as it lies; in the water he leans with the wave
      const lean = (B.aboard && raft ? raft.tilt : Math.atan2(level(B.x + B.r) - level(B.x - B.r), 2 * B.r) * 57.3 * 1.6 * (1 - 0.8 * B.hold) + Math.sin(t * 1.05 + 0.6) * 3) + B.vx * 0.05
      B.va += ((lean - B.a) * 60 - B.va * 5) * dt
      B.a += B.va * dt

      const dry = B.aboard || !!B.leap                 // out of his water, whatever its height on screen
      const wetNow = !dry && B.y + B.r > B.wl
      if (wetNow !== B.wasWet) {
        const hit = Math.min(3, Math.abs(B.vy) / 190)
        if (hit > 0.35 && !dry) onRipple(B.x, B.wl, 0.028 * hit, 0.16 + 0.03 * hit, hit > 1.4 ? 0.9 : 0.25)
        if (wetNow && B.vy > 520) B.dazed = t + 1.5
        B.wasWet = wetNow
      }
      // his own small rings, and a wake when he is dragged through the water
      const push = Math.hypot(B.vx, B.vy * 0.5)
      B.wake -= dt
      if (wetNow && B.wake < 0 && B.y < B.wl + B.r) { B.wake = push > 30 ? 0.03 : 0.42; onRipple(B.x, B.wl, Math.min(0.035, 0.007 + push / 22000), 0.12, push > 300 ? 0.4 : 0) }
      const above = dry ? 2 * B.r + 8 : Math.max(-6, Math.min(2 * B.r + 8, Math.max(surface, B.wl - B.r * 0.7) - (B.y - B.r)))
      B.shown = above > -5
      B.wet = wetNow && B.shown ? Math.min(1, Math.max(0, above / B.r)) : 0
      node.style.transform = `translate(${(B.x - B.r).toFixed(2)}px, ${(B.y - B.r).toFixed(2)}px)`
      node.style.setProperty('--dry', `${above.toFixed(1)}px`)
      node.style.visibility = B.shown ? 'visible' : 'hidden'
      const shaking = struck >= 0 && struck < SHOCK_S
      if (spin.current) spin.current.style.transform = `translate(${shaking ? (Math.sin(struck * 95) * 2.6).toFixed(1) : 0}px, 0) rotate(${B.a.toFixed(2)}deg)`
      node.classList.toggle('is-struck', shaking)
      if (shaking && t > B.arc) {
        B.arc = t + 0.05
        const d = Math.random() < 0.12 ? '' : arcs(B.r, above - B.r)
        core.current?.setAttribute('d', d); halo.current?.setAttribute('d', d)
      }
      if (!B.shown) return

      // which face: struck > thrown > told > weather > asleep at night > idle
      const wander = () => { const a = Math.random() * Math.PI * 2, k = 30 + Math.random() * 60; return { dx: Math.cos(a) * k, dy: Math.sin(a) * k } }
      if (B.wander !== Infinity && t > B.wander) { B.wander = t + 1.3 + Math.random() * 2.2; B.idle = wander(); B.to = null }
      if (p.lookDown || B.drag) B.awake = t + 5
      const scared = B.watch && B.watch.until > t && !B.drag ? B.watch : null
      let want = FACE.idle
      if (struck >= 0 && struck < SHOCK_S) want = FACE.squint
      else if (struck >= 0 && struck < SHOCK_S + DAZE_S) want = FACE.dizzy
      else if (B.dazed > t || B.drag) want = FACE.squint
      else if (scared) want = FACE.sweat
      else if (p.face !== null) want = p.face
      else if (storm > 0.62) want = FACE.sweat
      else if (storm > 0.42) want = FACE.puzzled
      else if (night() && t > B.awake) want = FACE.sleep

      const q = B.to && el.current.getBoundingClientRect()
      const at = scared ? { dx: scared.x - B.x, dy: scared.y - B.y } : p.lookDown ? { dx: -40, dy: 100 } : q ? { dx: B.to.x - q.left - q.width / 2, dy: B.to.y - q.top - q.height / 2 } : B.idle || { dx: 0, dy: 0 }
      if (B.morph) {
        const raw = Math.min(1, B.morph.t + dt / (B.morph.j === FACE.sleep ? BED_S : MORPH_S))
        B.morph = { ...B.morph, t: raw }             // Stage eases it
        if (raw >= 1) { B.faceIdx = B.morph.j; B.gaze = B.morph.gaze; B.held = t; B.morph = null }
      } else if (want !== B.faceIdx && B.blinkT < 0) {
        // it leaves from what is on screen, and lands on where he will look
        const gaze = lookAlong(want, at.dx, at.dy)
        B.morph = {
          kind: 'face', j: want, t: 0, gaze,
          from: { ...gazePupils(DATA.faces[B.faceIdx], B.gaze), ...heldPose(B.faceIdx, (t - B.held) * 1000) },
          to: gazePupils(DATA.faces[want], gaze),
        }
      }
      if (!B.morph) {
        const g = lookAlong(B.faceIdx, at.dx, at.dy), k = 1 - Math.exp(-dt * 11)
        B.gaze = { x: B.gaze.x + (g.x - B.gaze.x) * k, y: B.gaze.y + (g.y - B.gaze.y) * k }
      }
      if (B.blinkT < 0 && t > B.blinkAt && !B.morph) B.blinkT = 0
      if (B.blinkT >= 0) {
        B.blinkT += dt / 0.16
        B.blink = Math.sin(Math.PI * Math.min(1, B.blinkT))
        if (B.blinkT >= 1) { B.blinkT = -1; B.blink = 0; B.blinkAt = t + 2.2 + Math.random() * 3.4 }
      }
      // white hot for a moment, then sooty, and the sea washes it off
      const shock = shaking ? Math.round(20 * Math.max(Math.exp(-struck * 7), 0.55 * Math.max(0, Math.sin(struck * 34)) * (1 - struck / SHOCK_S))) / 20 : 0
      const soot = struck >= 0 && struck < 7 ? Math.round(40 * Math.min(1, struck / SHOCK_S) * Math.min(1, (7 - struck) / 4)) / 40 : 0
      const pose = B.morph ? null : heldPose(B.faceIdx, (t - B.held) * 1000)
      setView((v) => (
        v.faceIdx === B.faceIdx && v.morph === B.morph && v.blink === B.blink && !pose && !v.pose && v.shock === shock && v.soot === soot
        && Math.abs(v.gaze.x - B.gaze.x) + Math.abs(v.gaze.y - B.gaze.y) < 0.4
          ? v : { faceIdx: B.faceIdx, morph: B.morph, gaze: B.gaze, blink: B.blink, pose, shock, soot }
      ))
    },
  }), [])

  const point = (e) => {
    const box = el.current.parentElement, r = box.getBoundingClientRect(), k = box.offsetWidth / r.width      // the picture may be zoomed in
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }
  }
  const color = lerpColor(lerpColor(DATA.faces[view.faceIdx].color, '#77787d', view.soot), '#ffffff', view.shock)
  return (
    <button
      type="button" ref={el} className="float-bob" aria-label="Bob, floating. Press to make him jump."
      data-asks-motion
      onPointerDown={(e) => {
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        const p = point(e)
        B.drag = { ...p, x0: p.x, y0: p.y, t0: performance.now(), moved: false }
      }}
      onPointerMove={(e) => {
        if (!B.drag) return
        const p = point(e)
        if (Math.hypot(p.x - B.drag.x0, p.y - B.drag.y0) > 6) B.drag.moved = true
        Object.assign(B.drag, p)
      }}
      onPointerUp={() => {
        const d = B.drag
        B.drag = null
        if (d && !d.moved) { B.vy = -430; B.va = (Math.random() < 0.5 ? -1 : 1) * 260; onPoke?.() }
        else { B.vx = Math.max(-900, Math.min(900, B.vx)); B.vy = Math.max(-820, Math.min(820, B.vy)) }
      }}
      onPointerCancel={() => { B.drag = null }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); B.vy = -430; onPoke?.() } }}
    >
      <span className="float-bob-skin"><span className="float-bob-spin" ref={spin}>
        <Stage
          uid="sea" faceIdx={view.faceIdx} color={color} bodyFill={color}
          gaze={view.gaze} blink={view.blink} morph={view.morph} dotsT={0}
          pose={view.pose} from={view.morph?.from} to={view.morph?.to}
        />
      </span></span>
      <svg className="arcs" viewBox="-60 -60 120 120" aria-hidden="true"><path className="arcs-halo" ref={halo} /><path ref={core} /></svg>
    </button>
  )
})

export default FloatingBob
