// The life of everything around bob, in the world's own units: x to the right,
// y up, z away from the eye, which stands 1 above the water. What floats is
// lifted and tilted by the same swell the shader paints.
import { HORIZON, LENS, project, swell, unproject } from './waves.js'

const G = 5.2
const ease = (k, dt) => 1 - Math.exp(-dt * k)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
export const OMEN = -3.4                            // the Kraken's clock starts before anything can be seen of it
const near = (down) => 1 / (LENS * down)

const mulQ = (q, ax, az, ang) => {                 // roll the ball: turn q about a level axis
  const s = Math.sin(ang / 2), c = Math.cos(ang / 2), x = ax * s, z = az * s
  const [a, b, d, w] = q
  const n = [c * a + x * w - z * b, c * b + z * a - x * d, c * d + z * w + x * b, c * w - x * a - z * d], l = Math.hypot(...n)
  return n.map((v) => v / l)
}

const PLANKS = [{ at: 0.24, d: 0.135, yaw: 0.22 }, { at: 0.40, d: 0.215, yaw: -0.14 }, { at: 0.84, d: 0.195, yaw: 0.34 }]
export const L = 1.52, W = 0.35, T = 0.085

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const berth = (w) => (w < 560 ? 0.57 : 0.55)        // where the raft is built, in open water: a share of the width

export function makeToys({ ripple, fx, onHit }) {
  const body = (o) => ({ x: null, y: 0, z: near(o.d), vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, vyaw: 0, vpitch: 0, vroll: 0, L: 0.3, W: 0.3, draft: 0, kick: 1, wake: 0, apart: 0, drag: null, home: null, homeZ: near(o.d), yaw0: o.yaw || 0, ...o })
  const planks = PLANKS.map((p, i) => ({ ...body({ ...p, kind: 'plank', L, W, draft: 0.018 }), i, mix: 0, show: {} }))
  const ball = { ...body({ at: 0.52, d: 0.115, kind: 'ball', L: 0.4, W: 0.4, draft: 0.15 }), q: [0.2, 0.1, 0.1, 0.96], spin: { x: 0, y: 0, z: 0, w: 1 }, r: 0.27 }
  const bottle = body({ at: 0.75, d: 0.165, yaw: 0.6, kind: 'bottle', L: 0.45, W: 0.2, draft: 0.035 })
  const raft = body({ at: 0.5, d: 0.2, kind: 'raft', L: 1.5, W: 1.1, draft: 0.022 })
  const S = {
    planks, ball, bottle, raft, rafted: false, lash: 0, scale: 1, w: 1, h: 1, storm: 0, bob: null, mouse: null,
    ship: { u: 0.24, pace: 0.0088, kind: 0, on: 1, x: 0, y: 0, z: 30, yaw: 0, roll: 0 },
    ghost: { u: null, on: 0, back: 0, dir: 1, size: 1.6, x: 0, y: 0, z: 20, yaw: 0, roll: 0, pitch: 0, kick: 0, pass: 0, sink: 0 },
    diveAt: 9,
    kraken: { boil: 0, sink: 0, k: null, x: 0, z: 20, yaw: 0, size: 1.6, foam: 0 },
    plane: { u: null, next: 2.5, on: false, dir: 1, trick: 0, lift: 0, x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0 },
    gulls: Array.from({ length: 7 }, (_, i) => ({
      i, x: null, y: 6, z: 14, v: 3.6, vy: 0, yaw: 0, bank: 0, roll: 0, pitch: 0, beat: i * 1.7, work: 1, flap: true, turnAt: 0.3, fright: 0, dive: null, on: false,
      size: 1.05 + (i * 37 % 10) / 30, way: i % 3 ? 1 : -1, wide: [6.4, 5.0, 7.6, 4.2, 6.9, 5.6, 8.2][i], off: [[0, 0], [2.5, 1.0], [-3, -1.2], [1, 1.8], [-1.5, 0.8], [4, -0.8], [-4.5, 1.4]][i],
    })),
    shot: null,
    quest: null,                                     // bob needs a raft: where it goes, and since when
    built: null,
  }
  const floating = [...planks, ball, bottle]
  const wave = (x, z) => swell(x, z, S.t, S.storm)
  const stir = (x, z, amount, r, froth) => { const p = project(x, 0, z, S.w, S.h); ripple(p.x, p.y, amount, r, froth) }
  const owner = (o) => (S.rafted && o.kind === 'plank' ? raft : o)

  // the three places in the raft he asks for
  const seat = (i) => { const q = S.quest, k = (i - 1) * (W + 0.012) * S.scale; return { x: q.x + Math.sin(q.yaw) * k, z: q.z - Math.cos(q.yaw) * k } }
  const free = () => [1, 0, 2].filter((i) => !planks.some((o) => o.dock === i))
  function dock(o, i) { o.dock = i; o.home = null; o.kick = S.t + 1e6; stir(o.x, o.z, 0.03, 0.3, 0.3) }
  const undock = (o) => { o.dock = null; o.kick = S.t + 1 }

  function lash() {
    S.rafted = true
    S.order = [...planks].sort((p, q) => q.z - p.z)
    const mid = (k) => planks.reduce((n, o) => n + o[k], 0) / 3, held = planks.find((o) => o.drag), b = planks[1]
    Object.assign(raft, { x: mid('x'), y: mid('y'), z: mid('z'), yaw: mid('yaw'), yaw0: 0.10, roll: b.roll, pitch: b.pitch, vx: 0, vy: 0, vz: 0, vyaw: 0, vroll: 0, vpitch: 0, home: null, drag: held?.drag || null })
    planks.forEach((o) => { o.mix = 0; o.drag = null; if (o.dock != null) undock(o) })
    stir(raft.x, raft.z, 0.07, 0.4, 0.6); fx()?.splash(raft.x, raft.y, raft.z, S.quest ? 1.6 : 0.6)
    if (S.quest) { S.built = { at: S.t, secs: Math.max(1, Math.round((performance.now() - S.quest.since) / 1000)) }; S.quest = null }
  }

  function slot(o) {                                // where a plank lies in the raft
    const k = (S.order.indexOf(o) - 1) * (W + 0.012) * S.scale, c = Math.cos(raft.yaw), s = Math.sin(raft.yaw)
    // the raft's own right hand side, tilted with it
    return { x: raft.x + s * k, z: raft.z - c * k, y: raft.y - Math.sin(raft.pitch) * k, yaw: raft.yaw, roll: raft.roll, pitch: raft.pitch }
  }

  function move(o, dt) {
    const m = S.scale, l = o.L * m / 2, w = o.W * m / 2, c = Math.cos(o.yaw), s = Math.sin(o.yaw)
    const hf = wave(o.x + c * l, o.z + s * l), hb = wave(o.x - c * l, o.z - s * l), hr = wave(o.x + s * w, o.z - c * w), hl = wave(o.x - s * w, o.z + c * w)
    const rest = (hf + hb + hr + hl) / 4 + o.draft * m, t = S.t, storm = S.storm
    o.rest = rest
    if (o.drag) {
      const p = o.drag, up = 1 - p.y / S.h, down = HORIZON - up
      let tz = o.z, ty
      // over the water it goes near and far; over the horizon it is lifted
      if (down > 0.07) { tz = clamp(near(down), 2.35, 11); ty = rest + 0.03 * m } else ty = 1 + (up - HORIZON) * LENS * o.z
      const tx = unproject(p.x, tz, S.w, S.h), k = Math.min(1, dt * 22)
      const nx = o.x + (tx - o.x) * k, ny = o.y + (Math.max(ty, rest) - o.y) * k, nz = o.z + (tz - o.z) * k
      const d = Math.max(dt, 0.004), v = Math.min(1, dt * 18)
      o.vx += ((nx - o.x) / d - o.vx) * v; o.vy += ((ny - o.y) / d - o.vy) * v; o.vz += ((nz - o.z) / d - o.vz) * v
      o.x = nx; o.y = ny; o.z = nz
      if (o.kind !== 'ball') o.vyaw += (clamp(-o.vx * 0.10, -0.5, 0.5) + o.yaw0 * 0.3 - o.yaw) * 14 * dt
    } else {
      if (o.y > rest + 0.05 * m || o.vy > 0.9) {
        const was = o.y
        o.vy -= G * dt * (o.kind === 'ball' ? 0.62 : 1)
        o.y += o.vy * dt
        if (o.y <= rest && was > rest - 0.2 && o.vy < 0) {
          const hit = -o.vy
          if (hit > 0.5) { stir(o.x, o.z, Math.min(0.13, 0.020 + hit * 0.022) * (0.5 + o.L * 0.4), 0.22 + o.L * 0.10, hit > 1.6 ? 1 : 0.4); fx()?.splash(o.x, rest, o.z, Math.min(2, hit * 0.4 * (0.5 + o.L * 0.4))) }
          o.vy = o.kind === 'ball' && hit > 1 ? hit * 0.48 : -hit * 0.25
          o.vroll += (Math.random() - 0.5) * hit * 1.6; o.vyaw += (Math.random() - 0.5) * hit * 0.6
        }
      } else {
        o.vy += ((rest - o.y) * 70 - o.vy * 9) * dt
        o.y += o.vy * dt
        const pull = o.home === null ? 0 : 0.28
        if (o.dock != null && S.quest) {                 // it knows its place, and swims there
          const g = seat(o.dock), dx = g.x - o.x, dz = g.z - o.z, k = Math.min(1, 1.1 / Math.max(0.001, Math.hypot(dx, dz)))
          o.vx += (dx * k * 16 - o.vx * 4) * dt; o.vz += (dz * k * 16 - o.vz * 4) * dt
          o.vyaw += (wrap(S.quest.yaw - o.yaw) * 14 - o.vyaw * 5) * dt
        }
        // it slides down the face of a wave, and the wind works on it
        const loose = o.dock == null ? 1 : 0.12
        o.vx += loose * ((((o.home ?? 0) - 0.5) * S.w / S.h * LENS * o.z - o.x) * pull - (hf - hb) / l * c * 0.6 - (hr - hl) / w * s * 0.25 + Math.sin(t * 0.3 + o.at * 20) * 0.05 + storm * Math.sin(t * 0.8 + o.at * 9) * 0.5) * dt
        o.vz += ((o.homeZ - o.z) * (o.home === null ? 0 : 0.35) + storm * Math.sin(t * 0.7 + o.at * 13) * 0.25) * dt
        const drag = Math.exp(-dt * (o.kind === 'ball' ? 0.9 : 1.5)); o.vx *= drag; o.vz *= drag
        if (o.dock == null) o.vyaw += ((o.yaw0 - o.yaw) * 0.8 + Math.sin(t * 0.23 + o.at * 30) * 0.05) * dt
        if (storm > 0.62 && t > o.kick) { o.kick = t + 1.2 + Math.random() * 2.6; o.vy = (0.6 + Math.random() * 0.7) * storm; o.vx += (Math.random() - 0.5) * 1.1 * storm; o.vyaw += (Math.random() - 0.5) * 2 * storm; o.vroll += (Math.random() - 0.5) * 3 * storm }
      }
      o.x += o.vx * dt; o.z += o.vz * dt
    }
    const side = S.w / S.h * 0.5 * LENS * o.z - l * 0.7
    if (Math.abs(o.x) > side) { o.x = Math.sign(o.x) * Math.max(0, side); o.vx *= -0.5 }
    if (o.z < 2.3) { o.z = 2.3; o.vz = Math.abs(o.vz) * 0.4 } else if (o.z > 11) { o.z = 11; o.vz = -Math.abs(o.vz) * 0.4 }
    // lie on the wave; in the air, tumble freely
    const wet = o.y < rest + 0.06 * m
    const roll = Math.atan2(hf - hb, 2 * l), pitch = -Math.atan2(hr - hl, 2 * w) * 0.8
    if (wet || o.drag) { o.vroll += ((roll - o.roll) * 60 - o.vroll * 8) * dt; o.vpitch += ((pitch - o.pitch) * 60 - o.vpitch * 8) * dt }
    if (o.drag && !wet) { o.vroll += clamp(-o.vx * 0.12, -0.6, 0.6) * 50 * dt }
    o.vyaw *= Math.exp(-dt * 1.6)
    o.roll += o.vroll * dt; o.pitch += o.vpitch * dt; o.yaw += o.vyaw * dt
    if (o.kind === 'ball') {
      const v = Math.hypot(o.vx, o.vz)
      if (v > 0.001) o.q = mulQ(o.q, -o.vz / v, -o.vx / v, v * dt / o.r * (wet ? 0.45 : 1))
      Object.assign(o.spin, { x: o.q[0], y: o.q[1], z: o.q[2], w: o.q[3] })
    }
    // a wake for as long as it is pushed through the water
    const v = Math.hypot(o.vx, o.vz)
    o.wake -= dt
    if (wet && o.wake < 0) {
      o.wake = v > 0.14 ? 0.034 : 0.5
      stir(o.x + Math.sign(o.vx) * l * 0.8 * Math.abs(c), o.z - 0.04, Math.min(0.055, 0.004 + v * 0.013), 0.14 + o.W * 0.18, v > 1.5 ? 0.5 : 0)
    }
  }

  const api = {
    S, floating,
    owner,
    raft: () => {
      if (!S.rafted) return null
      const top = project(raft.x, raft.y + (T / 2 + 0.005) * S.scale, raft.z, S.w, S.h), q = LENS * raft.z
      return { x: top.x, top: top.y, half: raft.L * 0.42 * S.scale / q * S.h, z: raft.z, tilt: -raft.roll * 57.3, moving: !!raft.drag }
    },
    // footprints for the shadows on the water (shader.js)
    floats: () => {
      const m = S.scale, big = (o, L2, W2, tall, on) => ({ x: o.x, z: o.z, hl: L2, hw: W2, c: Math.cos(o.yaw), s: Math.sin(o.yaw), low: 0, top: tall, round: W2 * 0.95, on })
      return [
        ...floating.map((o) => {
          const b = o.kind === 'plank' ? o.show : o, low = Math.max(0, b.y - (o.rest ?? 0)), k = o.kind === 'plank' ? 1 : o.kind === 'ball' ? 0.62 : 0.8
          const hw = o.W * k * m / 2
          return { x: b.x, z: b.z, hl: o.L * k * m / 2, hw, c: Math.cos(b.yaw), s: Math.sin(b.yaw), low, top: low + (o.kind === 'ball' ? 0.42 : o.kind === 'plank' ? 0.075 : 0.13) * m, round: o.kind === 'plank' ? 0.015 : hw * 0.98, on: 0.95 }
        }),
        big(S.ship, S.ship.kind ? 13 : 2.6, S.ship.kind ? 2 : 0.8, S.ship.kind ? 5 : 3, S.ship.on),
        S.ghost.u === null ? null : big(S.ghost, 3.7 * S.ghost.size, 1.0 * S.ghost.size, 4.5 * S.ghost.size, S.ghost.on * (1 - S.ghost.sink)),
      ]
    },
    breakUp: () => {
      if (!S.rafted) return
      S.rafted = false; S.built = null
      planks.forEach((o) => { const at = slot(o), k = S.order.indexOf(o) - 1; Object.assign(o, at, { vx: k * 0.9 + (Math.random() - 0.5), vz: -k * 0.7, vy: 1.3 + Math.random(), vroll: (Math.random() - 0.5) * 5, vyaw: (Math.random() - 0.5) * 3, vpitch: 0, mix: 0, apart: 2.5, home: null, drag: null }) })
      raft.drag = null
      fx()?.splash(raft.x, raft.y, raft.z, 1.6)
    },
    // bob asks for a raft; the planks may be dragged there or just pressed
    quest: (on) => {
      if (!on) { planks.forEach((o) => { if (o.dock != null) undock(o) }); S.quest = null; return }
      if (S.rafted || S.quest) return
      const z = near(0.2)
      S.built = null
      S.quest = { z, x: (berth(S.w) - 0.5) * S.w / S.h * LENS * z, yaw: 0.10, since: performance.now() }
    },
    // for the drawing over the water: the empty places, and the way to one
    plan: () => {
      if (!S.quest) return null
      const c = Math.cos(S.quest.yaw), s = Math.sin(S.quest.yaw), l = L * S.scale / 2, w = W * S.scale / 2, open = free()
      const at = (x, z) => { const p = project(x, wave(x, z) + 0.05 * S.scale, z, S.w, S.h); return [p.x, p.y] }
      const seats = [0, 1, 2].map((i) => { const g = seat(i); return open.includes(i) ? [[-l, -w], [l, -w], [l, w], [-l, w]].map(([u, v]) => at(g.x + c * u + s * v, g.z + s * u - c * v)) : null })
      const g = seat(open[0] ?? 1), left = planks.filter((o) => o.dock == null).sort((a, b) => !!b.drag - !!a.drag || Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z))
      return { seats, done: 3 - open.length, from: left[0] && at(left[0].x, left[0].z), to: at(g.x, g.z), near: !!left[0] && Math.hypot(left[0].x - g.x, left[0].z - g.z) < 0.7 * S.scale }
    },
    press: (o) => { if (S.quest && o.kind === 'plank' && o.dock == null && !S.rafted) dock(o, free()[0]); const b = owner(o); b.vy = 1.75; b.vroll += (Math.random() < 0.5 ? -1 : 1) * 2.4; if (o.kind === 'ball') { b.vy = 2.6; b.vx += (Math.random() - 0.5) * 2 } },
    drop: (o) => { const b = owner(o); b.drag = null; b.vx = clamp(b.vx, -5, 5); b.vz = clamp(b.vz, -4, 4); b.vy = clamp(b.vy, -4, 4.6); b.home = null
      if (S.quest && b.kind === 'plank') {                // near enough is good enough
        const open = free().map((i) => { const g = seat(i); return [Math.hypot(g.x - b.x, g.z - b.z), i] }).sort((p, q) => p[0] - q[0])[0]
        if (open && open[0] < 1.25 * S.scale) { b.vx *= 0.3; b.vz *= 0.3; b.vy = Math.min(b.vy, 0); dock(b, open[1]) }
      } },
    fire: () => {
      const g = S.ghost
      if (g.u === null || g.on < 0.35 || S.shot || !S.bob || S.kraken.k !== null) return
      const s = Math.sign(Math.sin(g.yaw)) || 1, gx = g.x, gz = g.z - 2.0, gy = 1.15
      g.kick = 1
      for (let i = 0; i < 7; i++) fx()?.puff(gx + (Math.random() - 0.5) * 0.8, gy + Math.random() * 0.3, gz - 0.4 - i * 0.12, { size: 1.6 + Math.random(), vx: (Math.random() - 0.5) * 1.2, vy: 0.35, life: 2.0, color: [0.80, 0.95, 0.90], opacity: 0.8 })
      void s
      const b = S.bob, x1 = b.x + (Math.random() < 0.5 ? -1 : 1) * (b.r + 0.45)
      S.shot = { k: 0, x0: gx, y0: gy, z0: gz, x1, z1: b.z - 0.25, x: gx, y: gy, z: gz }
    },
    // where to stare while it is up
    terror: () => { const K = S.kraken; return K.k !== null && K.k > -2.4 && K.k < 16 ? project(K.x, 3 * ramp(1.2, 4, K.k), K.z, S.w, S.h) : null },
    // called up from the chat: she comes at once, and so does it
summon: () => { const g = S.ghost; if (S.kraken.k !== null) return; if (g.u === null) g.asked = true; else { g.pass = 2; g.called = true } },
    toot: () => { const s = S.ship; for (let i = 0; i < 5; i++) fx()?.puff(s.x - (s.kind ? 11 : 0), s.kind ? 6 + i * 0.5 : 2.2, s.z, { size: s.kind ? 4 : 1.6, vx: -1.5, vy: 1.2 + i * 0.3, life: 2.4, opacity: 0.6 }) },
    roll: () => { if (S.plane.trick <= 0) S.plane.trick = 1 },
    step: (dt, t, storm, w, h, night, bob) => {
      const m = clamp(h / 440, 0.52, 1.1) * 440 / h * (w < 560 ? 0.88 : 1)
      Object.assign(S, { t, storm, w, h, bob, scale: m })
      const wide = w / h
      for (const o of floating) if (o.x === null) { o.home = w < 560 && o.kind === 'plank' ? [0.24, 0.36, 0.80][o.i] : o.at; o.x = (o.home - 0.5) * wide * LENS * o.z; o.y = wave(o.x, o.z); o.yaw = o.yaw0 }

      /* afloat */
      if (S.rafted) move(raft, dt)
      S.lash += ((S.rafted ? 1 : 0) - S.lash) * ease(S.rafted ? 5 : 30, dt)
      for (const o of planks) {
        o.apart = Math.max(0, o.apart - dt)
        if (o.dock != null && o.drag?.moved) undock(o)
        if (!S.rafted) { move(o, dt); Object.assign(o.show, { x: o.x, y: o.y, z: o.z, yaw: o.yaw, roll: o.roll, pitch: o.pitch }); continue }
        o.mix += (1 - o.mix) * ease(9, dt)
        const at = slot(o)
        for (const k of ['x', 'y', 'z', 'yaw', 'roll', 'pitch']) o.show[k] = o[k] + (at[k] - o[k]) * o.mix
        o.rest = raft.rest
      }
      move(ball, dt); move(bottle, dt)

      // three planks side by side are lashed into a raft
      if (!S.rafted && storm < 0.85 && planks.every((o) => o.apart === 0 && o.y < (o.rest ?? 0) + 0.25)) {
        const close = (a, b) => Math.abs(a.x - b.x) < 0.85 * m && Math.abs(a.z - b.z) < 0.95 * m
        const [a, b, c] = planks
        if (S.quest ? planks.every((o) => { if (o.dock == null) return false; const g = seat(o.dock); return Math.hypot(g.x - o.x, g.z - o.z) < 0.16 * m && Math.abs(wrap(S.quest.yaw - o.yaw)) < 0.12 }) : [[a, b], [b, c], [a, c]].filter(([p, q]) => close(p, q)).length >= 2) lash()
      }
      if (S.rafted && storm > 0.9) api.breakUp()

      // solid things keep apart: the ball bounces off bob, planks slide off him
      let hit = null
      if (bob) {
        const dx = ball.x - bob.x, dy = ball.y - bob.y, dz = (ball.z - bob.z) * 0.6, reach = bob.r + ball.r * m, gap = Math.hypot(dx, dy, dz)
        if (!ball.drag && gap < reach && gap > 0) {
          const speed = Math.hypot(ball.vx, ball.vy, ball.vz)
          ball.x += dx / gap * (reach - gap); ball.vx = dx / gap * Math.max(0.7, speed * 0.7)
          if (ball.y > (ball.rest ?? 0) + 0.1) ball.vy = Math.max(1.2, Math.abs(ball.vy) * 0.6)
          if (speed > 0.6) hit = { hit: speed * 110, from: Math.sign(dx) }
        }
        for (const o of [...(S.rafted ? [] : planks.filter((p) => p.dock == null)), bottle]) {
          const ox = o.x - bob.x, half = o.L * m * 0.5 * Math.abs(Math.cos(o.yaw)) + bob.r * 0.7
          if (!o.drag && Math.abs(ox) < half && o.z < bob.z + 0.7 && o.z > bob.z - 1.5) { o.vx += Math.sign(ox || 1) * (half - Math.abs(ox)) * 3.5 * dt; if (o.home !== null) o.home += Math.sign(ox || 1) * dt * 0.02 }
        }
      }

      const spooky = night || storm > 0.9
      /* the ship on the horizon */
      const s = S.ship
      // bad weather or the dark: it makes for the edge under full sail and is
      // lost in the haze. Later the next one comes in from the other side.
      if (!spooky && s.on < 0.04) s.u = -0.16
      s.on += ((spooky ? 0 : 1) - s.on) * ease(spooky ? 0.42 : 1.4, dt)
      s.pace += ((spooky ? 0.075 : s.u < 0.12 ? 0.040 : s.kind ? 0.0062 : 0.0088) - s.pace) * ease(0.9, dt)
      s.u += dt * s.pace
      s.z = s.kind ? 74 : 31
      if (s.u > 1.25) { s.u = -0.25; s.kind = 1 - s.kind }
      s.x = (s.u - 0.5) * wide * LENS * s.z
      s.yaw = s.kind ? -0.20 : -0.42
      s.y = wave(s.x, s.z) * (s.kind ? 0.6 : 1.4) + (s.kind ? 0 : 0.05)
      s.roll = Math.sin(t * 0.7) * (0.012 + storm * (s.kind ? 0.03 : 0.10)); s.pitch = -(s.kind ? 0 : 0.10 + storm * 0.22) + Math.sin(t * 0.9 + 1) * (0.012 + storm * 0.05)

      /* the ghost ship comes out of the mist, far off, and bears down on us */
      const g = S.ghost
      // She passes once. If she dares a second time the Kraken has her, and
      // after that there is no ship left to come.
      const K = S.kraken
      const ready = fx()?.ready            // not before she and the Kraken are loaded
      if (g.asked && ready && g.u === null) { g.asked = false; g.dir = Math.random() < 0.5 ? 1 : -1; g.u = 0.20; g.on = 0; g.pass = 2; g.called = true }
      if (ready && spooky && g.u === null && g.pass < 2 && t > g.back) { g.dir = Math.random() < 0.5 ? 1 : -1; g.u = 0; g.pass++ }
      if (g.u !== null) {
        g.u += dt / 62 * (K.k === null ? 1 : 1 - ramp(-3.2, 0.5, K.k))
        const leaving = K.k !== null ? K.k > 12.6 : (!spooky && !g.called) || g.u > 0.93
        g.on += ((leaving ? 0 : 1) - g.on) * ease(leaving ? 1.5 : 0.75, dt)
        const way = (u) => { const z = 33 - 13 * Math.sin(Math.min(1, u * 1.15) * Math.PI / 2); return [g.dir * (-0.31 + 0.60 * u) * wide * LENS * z, z] }
        const [x, z] = way(g.u), [x2, z2] = way(g.u + 0.01)
        g.x = x; g.z = z; g.yaw = Math.atan2(z2 - z, x2 - x)
        g.size = 1.55 * Math.min(1.15, m)
        g.kick *= Math.exp(-dt * 3)
        g.sink = K.k === null ? 0 : ramp(6.4, 12.4, K.k) ** 1.35
        const tug = K.k === null ? 0 : ramp(4.4, 5.4, K.k) * (1 - g.sink)
        g.y = wave(x, z) * 1.2 - 0.02 - tug * (0.5 + 0.35 * Math.sin(t * 3.1)) - g.sink * 9.6 * g.size
        g.roll = Math.sin(t * 0.55) * (0.020 + storm * 0.05) + 0.62 * g.sink ** 0.7 + tug * 0.07 * Math.sin(t * 2.3); g.pitch = Math.sin(t * 0.42 + 2) * (0.035 + storm * 0.07) + g.kick * 0.09 + tug * 0.13 * Math.sin(t * 2.7) + 0.25 * g.sink
        if (K.k === null && g.pass === 2 && g.on > 0.9 && g.u > 0.22) K.k = OMEN
        if (K.k !== null) Object.assign(K, { x: g.x, z: g.z, yaw: g.yaw, size: g.size, sink: g.sink, deep: g.y, lean: g.roll })      // its own depth: she is gone before it is
        if (leaving && g.on < 0.02) { if (K.k === null && g.pass === 2) g.pass = 1; g.u = null; g.on = 0; g.sink = 0; g.called = false; g.back = t + 26 + Math.random() * 14 }
      }
      if (K.k !== null) {
        const was = K.k, spray = (x, z, size, up, n = 1) => { for (let i = 0; i < n; i++) fx()?.puff(x + (Math.random() - 0.5) * size, 0.2 + Math.random() * 0.5, z, { size: size * (0.9 + Math.random() * 0.8), vx: (Math.random() - 0.5) * 1.6, vy: up * (0.5 + Math.random()), life: 1.1 + Math.random() * 0.7, color: [0.80, 0.88, 0.88], opacity: 0.38 }) }
        K.k += dt; K.foam -= dt
        const heavy = K.k < 5 ? 0.62 * ramp(OMEN, 1, K.k) : K.k < 13 ? 1 : 1 - ramp(13, 16, K.k), R = K.size
        if (K.foam < 0 && heavy > 0.02) {               // the water boils
          K.foam = 0.07
          const a = Math.random() * 6.283, d = Math.random() ** 0.5, x = K.x + Math.cos(a) * 5.6 * R * d, z = K.z + Math.sin(a) * 2.4 * R * d
          stir(x, z, 0.05 * heavy, 1.5 + Math.random() * 1.6, 0.75 * heavy)
          if (Math.random() < 0.5 * heavy) spray(x, z - 0.4, 1.7 * heavy + 0.5, 1.6)
        }
        const at = (s) => was < s && K.k >= s
        K.boil = heavy
        for (const [i, x] of [[0, -3.9], [0.5, 1.2], [0.9, 4.6], [0.2, -8.6], [1.1, 8.8]]) if (at(1.5 + i)) { stir(K.x + x * R * 0.65, K.z - 2, 0.12, 1.6, 1); spray(K.x + x * R * 0.65, K.z - 2.6, 2.2, 3.2, 3) }
        for (const s of [5.2, 7.4, 9.7]) if (at(s)) for (const x of [-4.6, 4.6]) { stir(K.x + x * R * 0.65, K.z - 1.5, 0.14, 2.2, 1); spray(K.x + x * R * 0.65, K.z - 2.4, 2.4, 3.4, 3) }
        if (at(10.7)) for (const x of [-3.4, 3.4]) { stir(K.x + x, K.z - 1.5, 0.16, 2.6, 1); spray(K.x + x, K.z - 2.4, 3, 4.6, 4); fx()?.splash(K.x + x, 0, K.z - 2, 2) }
        if (at(11.6)) { stir(K.x, K.z - 1, 0.18, 5, 1); spray(K.x, K.z - 2, 3.4, 7, 9); fx()?.splash(K.x, 0, K.z - 3, 3) }     // the last of her
        if (at(12.3)) { stir(K.x, K.z - 1, 0.12, 7, 1); spray(K.x, K.z - 2, 4.5, 3, 5) }
        if (at(15.0)) { stir(K.x, K.z - 1, 0.14, 4, 1); spray(K.x, K.z - 1, 2.8, 3.4, 4) }
        if (K.k > 17.5) { K.k = null; g.pass = 2 }
      }
      const b = S.shot
      if (b) {
        b.k += dt / 1.05
        const k = Math.min(1, b.k)
        b.x = b.x0 + (b.x1 - b.x0) * k; b.z = b.z0 + (b.z1 - b.z0) * k; b.y = b.y0 * (1 - k) + Math.sin(Math.PI * k) * 4.2
        if (k >= 1) {
          S.shot = null
          stir(b.x1, b.z1, 0.16, 0.42, 1); fx()?.splash(b.x1, 0.02, b.z1, 2.6)
          for (let i = 0; i < 3; i++) fx()?.puff(b.x1, 0.15, b.z1, { size: 0.55, vy: 0.7, life: 0.9, opacity: 0.55 })
          if (bob && Math.abs(bob.x - b.x1) < 1.4) onHit(300, Math.sign(b.x1 - bob.x) || 1)
        }
      }

      /* the airliner keeps out of a storm */
      const p = S.plane, fair = storm < 0.7
      if (p.u === null) { p.on = false; if (!fair) p.next = t + 5; else if (t > p.next) { p.u = 0; p.lift = 0; p.dir = Math.random() < 0.7 ? 1 : -1 } }
      if (p.u !== null) {
        p.on = true
        p.u += dt / (fair ? 19 : 7)
        p.lift += (fair ? 0 : 9) * dt
        const way = (u) => { const z = 98 - 58 * u; return [p.dir * ((-0.5 + u) * wide * 1.0 - 0.22 + u * 0.55) * LENS * z, z] }
        const [x, z] = way(p.u), [x2, z2] = way(p.u + 0.01)
        p.x = x; p.z = z; p.y = 16.5 + p.lift + Math.sin(t * 0.5) * 0.2
        p.yaw = Math.atan2(z2 - z, x2 - x); p.trick = Math.max(0, p.trick - dt / 2.1)
        const e = 1 - p.trick
        p.pitch = -p.dir * 0.10 + Math.sin(t * 0.6) * 0.03 + (p.trick > 0 ? e * e * (3 - 2 * e) * Math.PI * 2 : 0); p.roll = 0.045 + (fair ? 0 : 0.16)
        if (p.u > 1) { p.u = null; p.next = t + 12 + Math.random() * 14 }
      }

      /* Gulls. Each flies for itself: it circles its own patch of air, leans
         into the turn, beats its wings to climb and rests on them to come
         down. Now and then one goes down to look at the water. They clear off
         at night and in storms, and from a cursor that comes too near. */
      const mo = S.mouse && performance.now() - S.mouse.at < (S.mouse.touch ? 700 : 1e9) ? S.mouse : null
      const away = night || storm > 0.62, half = wide * LENS * 7.5, room = Math.min(1, half / 11)
      const cz = 15 + 2.5 * Math.sin(t * 0.05), cx = away ? -half * 2.6 : half * (0.08 + 0.42 * Math.sin(t * 0.045))
      if (t > S.diveAt) { S.diveAt = t + 13 + Math.random() * 16; const o = S.gulls[Math.random() * (w < 560 ? 4 : 7) | 0]; if (o.on && !away) o.dive = t }
      S.gulls.forEach((o, i) => {
        if (w < 560 && i > 3) { o.on = false; return }
        const R = o.wide * room, ox = cx + o.off[0] * room, oz = cz + o.off[1]
        if (o.x === null) { const a = i * 2.4; o.x = ox + Math.cos(a) * R; o.z = oz + Math.sin(a) * R * 0.6; o.yaw = a + o.way * Math.PI / 2; o.y = 1 + (1 - HORIZON - 0.27) * LENS * o.z }
        const dx = o.x - ox, dz = (o.z - oz) * 1.5, d = Math.hypot(dx, dz), from = Math.atan2(dz, dx)
        // round the circle, and back to it when blown off
        let want = from + o.way * (Math.PI / 2 + clamp((d - R) / R, -0.8, 1) * 1.25)
        const at = project(o.x, o.y, o.z, w, h)
        if (mo) {
          const mx = at.x - mo.x, my = at.y - mo.y, near = Math.hypot(mx, my)
          if (near < 110) { o.fright = 1; o.flee = mx >= 0 ? 0.25 * o.way : Math.PI - 0.25 * o.way }
        }
        o.fright *= Math.exp(-dt * 0.8)
        if (o.fright > 0.35) want = o.flee
        // it leans first; the lean is what turns it
        const turn = ((want - o.yaw + Math.PI * 5) % (Math.PI * 2)) - Math.PI
        o.bank += (clamp(turn * 1.1, -0.85, 0.85) - o.bank) * ease(1.7 + 3 * o.fright, dt)
        o.yaw += o.bank * 1.05 * dt
        // down to the water and up again
        const down = o.dive === null ? 0 : Math.sin(clamp((t - o.dive) / 6.5, 0, 1) * Math.PI) ** 1.5
        if (o.dive !== null && t > o.dive + 3.2 && !o.dipped) { o.dipped = true; if (o.y < 1.5) stir(o.x, o.z, 0.03, 0.4, 0.3) }
        if (o.dive !== null && t > o.dive + 6.5) { o.dive = null; o.dipped = false }
        const high = 1 + (1 - HORIZON - 0.27) * LENS * o.z + o.off[1] * 0.55 + 0.6 * Math.sin(t * 0.21 + i * 1.9), goal = high * (1 - down) + 0.75 * down
        if (o.fright > 0.3 || (o.flap ? o.y < goal + o.turnAt : o.y < goal - o.turnAt)) { if (!o.flap) o.turnAt = 0.15 + Math.random() * 0.45; o.flap = true }
        else { if (o.flap) o.turnAt = 0.15 + Math.random() * 0.45; o.flap = false }
        const climb = down > 0.05 ? clamp((goal - o.y) * 1.4, -2.6, 2.2) : o.flap ? 0.75 + 1.9 * o.fright : -0.42
        o.vy += (climb - o.vy) * ease(1.8, dt); o.y = Math.max(0.55, o.y + o.vy * dt)
        o.v += (3.5 - o.vy * 0.55 + o.fright * 3 + (away ? 1.5 : 0) - o.v) * ease(1.2, dt)
        o.work += ((o.flap ? 1 : 0) - o.work) * ease(o.flap ? 7 : 4, dt)
        o.beat += dt * (10.5 + (i % 3) * 0.6 + o.fright * 8 + Math.max(0, o.vy) * 1.5)
        o.x += Math.cos(o.yaw) * o.v * dt; o.z = clamp(o.z + Math.sin(o.yaw) * o.v * dt, 8, 27)
        o.on = at.x > -w * 0.12 && at.x < w * 1.12 && at.y > -h * 0.15
        // pitch turns a model about its length, roll about its wings
        o.pitch = -o.bank * 0.95; o.roll = Math.atan2(o.vy, o.v) * 0.75 + 0.05
      })
      return hit
    },
    // the buttons that lie over things: [left, top, width, height] in px
    box: (what) => {
      const b = what.show || what, m = S.scale, at = (x, y, z) => project(x, y, Math.max(1, z), S.w, S.h)
      const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0)
      const [l, lo, hi] = what === S.ghost ? [4.0 * what.size, 0, 7.4 * what.size] : what === S.plane ? [8, -1.6, 3.6] : what === S.ship ? (what.kind ? [13.5, 0, 8] : [3.2, 0, 8.3]) : what.kind === 'ball' ? [0.27 * m, -0.27 * m, 0.27 * m] : what.kind === 'bottle' ? [0.22 * m, -0.12, 0.26 * m] : [L * m / 2, -T, T]
      const p = [at(b.x - c * l, b.y + lo, b.z - s * l), at(b.x + c * l, b.y + lo, b.z + s * l), at(b.x - c * l, b.y + hi, b.z - s * l), at(b.x + c * l, b.y + hi, b.z + s * l)]
      const xs = p.map((q) => q.x), ys = p.map((q) => q.y), pad = 9
      const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad
      return [x0, y0, Math.max(...xs) + pad - x0, Math.max(...ys) + pad - y0]
    },
  }
  return api
}
