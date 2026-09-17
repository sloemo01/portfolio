import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DIZZY,
  stepGravity,
  decayEnergy,
  dizzyFrom,
  energyFromJerk,
  capForReduced,
  eyeOffsets,
  ovalShake,
} from '../src/components/eyeDizzy.js'

const STILL = { x: 0, y: 9.81, z: 0 }   // held still, screen up
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`)

/* ---------------- the sensor: movement, not orientation ---------------- */

test('a phone sitting still produces no jerk', () => {
  let st = {}
  for (let i = 0; i < 60; i++) st = stepGravity(st, STILL)
  assert.ok(st.jerk < 1e-6, `jerk ${st.jerk}`)
})

test('a SLOW TILT does not trigger it — gravity is filtered, not movement', () => {
  // walk the gravity vector 90deg over 2s: this is a tilt, not a shake
  let st = {}
  let maxJerk = 0
  for (let i = 0; i < 120; i++) {
    const f = i / 120
    st = stepGravity(st, { x: 0, y: 9.81 * (1 - f), z: 9.81 * f })
    maxJerk = Math.max(maxJerk, st.jerk)
  }
  const energy = energyFromJerk(maxJerk, DIZZY.FLOOR, DIZZY.GAIN)
  assert.equal(energy, 0, `a tilt must bank nothing, got ${energy}`)
})

test('a shake banks real energy', () => {
  let st = {}
  let banked = 0
  for (let i = 0; i < 30; i++) {
    const a = i % 2 ? { x: 18, y: 9.81, z: 0 } : { x: -18, y: 9.81, z: 0 }
    st = stepGravity(st, a)
    banked += energyFromJerk(st.jerk, DIZZY.FLOOR, DIZZY.GAIN)
  }
  assert.ok(banked > 0.5, `shake should bank energy, got ${banked}`)
})

test('energy converges to a dizzy level, then decays back to nothing', () => {
  let st = {}
  let energy = 0
  for (let i = 0; i < 30; i++) {                       // shake
    const a = i % 2 ? { x: 18, y: 9.81, z: 0 } : { x: -18, y: 9.81, z: 0 }
    st = stepGravity(st, a)
    energy = Math.min(DIZZY.MAX, energy + energyFromJerk(st.jerk, DIZZY.FLOOR, DIZZY.GAIN))
  }
  assert.ok(dizzyFrom(energy) > 0.5, `should be dizzy, got ${dizzyFrom(energy)}`)

  for (let i = 0; i < 150; i++) energy = decayEnergy(energy, 16.67)   // 2.5s still
  assert.ok(dizzyFrom(energy) < 0.05, `should recover, got ${dizzyFrom(energy)}`)
})

test('energy is clamped so a dropped phone cannot blow it up', () => {
  let energy = 0
  for (let i = 0; i < 600; i++) energy = Math.min(DIZZY.MAX, energy + energyFromJerk(400, DIZZY.FLOOR, DIZZY.GAIN))
  assert.ok(energy <= DIZZY.MAX + 1e-9)
  assert.ok(dizzyFrom(energy) <= 1)
})

test('decay is frame-rate independent', () => {
  const run = (dt, n) => { let e = DIZZY.MAX; for (let i = 0; i < n; i++) e = decayEnergy(e, dt); return e }
  const at60 = run(16.67, 60)     // 1 second
  const at120 = run(8.33, 120)    // 1 second
  assert.ok(Math.abs(at60 - at120) / at60 < 0.05, `${at60} vs ${at120}`)
})

/* ---------------- reduced motion ---------------- */

test('reduced motion caps the effect instead of windmilling', () => {
  near(capForReduced(1.0, true), DIZZY.REDUCED_CAP)
  near(capForReduced(0.2, true), 0.2)          // already gentle, untouched
  near(capForReduced(1.0, false), 1.0)         // normal motion: full effect
})

/* ---------------- the eyes ---------------- */

test('at rest both eyes are aligned and EXACTLY on the old transform', () => {
  const o = eyeOffsets(0, 1.234, { x: 1, y: 0 })
  assert.deepEqual(o.left, o.right)                       // perfectly aligned
  assert.deepEqual(o.left, { x: DIZZY.R, y: 0 })          // the pre-dizzy build
})

test('counter-rotating: the eyes mirror, so they stop matching', () => {
  // Counter-rotation on an ELLIPSE mirrors across the horizontal axis:
  // the two eyes share a horizontal phase and oppose vertically. (On a
  // circle that would be full point-opposition; the ellipse changes
  // nothing about the read, one glint up while the other goes down.)
  for (const spin of [0.5, 1.9, 3.3, 5.1]) {
    const o = eyeOffsets(1, spin, { x: 0, y: 0 })
    near(o.right.x, o.left.x, 1e-9)
    near(o.right.y, -o.left.y, 1e-9)
  }

  // And the separation actually swings: measured over a full roll, the
  // two gazes must reach full opposition, and spend MOST of the cycle
  // more than 90 degrees apart. That is the "not aligned" read.
  const sep = (spin) => {
    const o = eyeOffsets(1, spin, { x: 0, y: 0 })
    const dot = o.left.x * o.right.x + o.left.y * o.right.y
    const mag = Math.hypot(o.left.x, o.left.y) * Math.hypot(o.right.x, o.right.y)
    return Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180 / Math.PI
  }
  let max = 0, wide = 0
  const N = 96
  for (let i = 0; i < N; i++) {
    const s = sep((i / N) * Math.PI * 2)
    max = Math.max(max, s)
    if (s > 90) wide++
  }
  assert.ok(max > 170, `should reach full opposition, got ${max.toFixed(1)}deg`)
  assert.ok(wide / N > 0.6, `should be >90deg apart for most of the roll, got ${(100 * wide / N).toFixed(0)}%`)
})

test('the roll stays INSIDE the eye — the glint never leaves the oval', () => {
  // eye is 16x30 (semi-axes 8 x 15), glint 73% x 34% (semi-axes 5.85 x 5.1).
  // The glint is white-on-white outside the oval, so if the roll carried it
  // clear of the dark, the eye would look empty.
  const EYE_RX = 8, EYE_RY = 15, GLINT_RX = 5.85, GLINT_RY = 5.1
  for (let i = 0; i < 72; i++) {
    const spin = (i / 72) * Math.PI * 2
    const o = eyeOffsets(1, spin, { x: 0, y: 0 })
    const dx = Math.abs(o.left.x), dy = Math.abs(o.left.y)
    assert.ok(dx <= EYE_RX + GLINT_RX, `x ${dx} fully outside`)
    assert.ok(dy <= EYE_RY + GLINT_RY, `y ${dy} fully outside`)
    // and it must still OVERLAP the oval, i.e. be visible
    assert.ok(dx < EYE_RX + GLINT_RX, 'glint must overlap the oval in x')
    assert.ok(dy < EYE_RY + GLINT_RY, 'glint must overlap the oval in y')
  }
  // worst case (fully sideways, with the gaze faded) keeps a solid sliver
  const side = eyeOffsets(1, 0, { x: 0, y: 0 })
  const visible = EYE_RX - (Math.abs(side.left.x) - GLINT_RX)
  assert.ok(visible > 3, `only ${visible.toFixed(2)}px of glint visible sideways`)
})

test('the roll grows with the dizzy level, never shrinks', () => {
  const amp = (d) => { const o = eyeOffsets(d, 1.1, { x: 0, y: 0 }); return Math.hypot(o.left.x, o.left.y) }
  assert.ok(amp(0.25) < amp(0.5))
  assert.ok(amp(0.5) < amp(1))
})

test('the sober gaze fades out as dizziness takes over', () => {
  const g = { x: 1, y: 0 }
  // x carries gaze*R*(1-d) plus the roll's cos term; compare at spin=0
  const a = eyeOffsets(0, 0, g).left.x
  const b = eyeOffsets(1, 0, g).left.x
  assert.ok(Math.abs(b) < Math.abs(a), `gaze should fade, ${a} -> ${b}`)
  assert.ok(Math.abs(b) < DIZZY.R, `${b} should be roll-dominated`)
})

test('dizzy level is clamped on both ends', () => {
  const o = eyeOffsets(4, 0, { x: 0, y: 0 })          // >1
  const p = eyeOffsets(-3, 0, { x: 0, y: 0 })         // <0
  assert.deepEqual(p.left, p.right)                    // -3 behaves as 0
  assert.ok(Number.isFinite(o.left.x) && Number.isFinite(o.left.y))
  const full = eyeOffsets(1, 0, { x: 0, y: 0 })
  assert.deepEqual(o.left, full.left)                  // 4 behaves as 1
})

/* ---------------- desktop cursor calibration ---------------- */

test('normal mouse movement never triggers it', () => {
  // a steady hand: 2-3 px/ms with small frame-to-frame wobble. Against a
  // floor of 1.2 this DID feed the effect — the eyes went fully dizzy
  // while the user was merely moving the pointer — which is why the floor
  // is 5.0. This test exists so a future tweak cannot quietly undo that.
  let e = 0
  const v = [2.0, 2.4, 1.8, 2.6, 2.1, 2.9, 2.2, 1.7, 3.0, 2.3]
  for (let rep = 0; rep < 40; rep++) {
    for (let i = 1; i < v.length; i++) {
      e = Math.min(DIZZY.MAX, e + energyFromJerk(Math.abs(v[i] - v[i - 1]), DIZZY.C_FLOOR, DIZZY.C_GAIN))
      e = decayEnergy(e, 16.67)
    }
  }
  assert.equal(e, 0, `normal mousing must bank nothing, got ${e}`)
})

test('a deliberate cursor shake still banks plenty', () => {
  let e = 0
  for (let i = 0; i < 40; i++) {
    const jerk = i % 6 === 0 ? 16 : 1.5      // reverses ~every 6 frames
    e = Math.min(DIZZY.MAX, e + energyFromJerk(jerk, DIZZY.C_FLOOR, DIZZY.C_GAIN))
    e = decayEnergy(e, 16.67)
  }
  assert.ok(dizzyFrom(e) > 0.5, `a real shake must register, got ${dizzyFrom(e)}`)
})

/* ---------------- the ovals rattle ---------------- */

test('the ovals swing both ways and settle back to exactly zero', () => {
  assert.ok(ovalShake(1, Math.PI / 2) > 0)             // swings left
  assert.ok(ovalShake(1, -Math.PI / 2) < 0)            // and right
  assert.equal(ovalShake(0, 1.0), 0)                   // rest = dead still
  assert.equal(ovalShake(1, 0), 0)                     // phase 0 = centred
  // fully settled, whatever the phase happens to be — no snap left over
  assert.equal(ovalShake(0, 2.7), 0)
})

test('the rattle never throws the glint out of the oval', () => {
  // oval semi-axis 8, glint semi-axis 5.85
  const EYE_RX = 8, GLINT_RX = 5.85
  for (let i = 0; i < 400; i++) {
    const s = ovalShake(1, i * 0.05)
    assert.ok(Math.abs(s) <= DIZZY.OVAL_SHAKE + 1e-9, `amplitude ${s}`)
    const overlap = (EYE_RX - Math.abs(s) + GLINT_RX) / (2 * GLINT_RX)
    assert.ok(overlap > 0.5, `only ${(100 * overlap).toFixed(0)}% of the glint left`)
  }
})

test('the rattle damps with the dizzy level', () => {
  const at = (d) => Math.abs(ovalShake(d, Math.PI / 2))
  assert.ok(at(0.25) < at(0.5))
  assert.ok(at(0.5) < at(1))
  assert.ok(at(0.05) < 0.3)                            // last wobbles are tiny
})
