// The Kraken. Every arm has two shapes: the one its muscles aim for, a line that
// starts upright and bends a little more at every step, and the one it has, a
// heavy rope that is pulled after it. The gap between them is what makes it
// look alive. A round body is laid over the rope.
import * as THREE from 'three'
import { sheet } from './shapes.js'
import { std } from './skins.js'

const { PI, sin, cos, min, max, exp, pow } = Math
const ramp = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const mix = (a, b, t) => a + (b - a) * t
const ALONG = 64, ROUND = 14

// x along the ship, z toward us; job: what it does once it is up
const ARMS = [
  { x: -5.6, z: 2.9, len: 14.5, r: 0.60, late: 0.0, job: 'over', skew: 1.02 },
  { x: 5.4, z: 2.8, len: 13.5, r: 0.56, late: 0.8, job: 'over', skew: -1.05 },
  { x: -0.6, z: 2.8, len: 19.0, r: 0.56, late: 0.7, job: 'mast', skew: 0.2 },
  { x: 2.9, z: -2.9, len: 18.0, r: 0.56, late: 0.3, job: 'mast', skew: 0.1 },
  { x: -3.4, z: -3.1, len: 16.0, r: 0.62, late: 0.5, job: 'over', skew: 0.35 },
  { x: 0.9, z: -3.2, len: 16.5, r: 0.60, late: 1.0, job: 'over', skew: -0.40 },
  { x: -8.6, z: 0.6, len: 13.0, r: 0.62, late: 0.2, job: 'lash', skew: 0 },
  { x: 8.8, z: 0.2, len: 13.5, r: 0.62, late: 1.1, job: 'lash', skew: PI },
]
export const LENGTH = 17          // seconds from the first bubbles to still water

export class Kraken extends THREE.Group {
  constructor(dark) {
    super()
    const rim = [0.10, 0.27, 0.29]
    this.arms = ARMS.map((a, i) => {
      const g = sheet(ALONG, ROUND, (u, v) => [u * a.len, cos(v * PI * 2) * this.girth(a, u), sin(v * PI * 2) * this.girth(a, u)])
      g.setAttribute('loc', g.attributes.position.clone()); g.setAttribute('locn', g.attributes.normal.clone())
      const ix = g.index.array
      for (let k = 0; k < ix.length; k += 3) { const q = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = q }
      const m = new THREE.Mesh(g, std({}, { skin: 'arm', seed: i * 1.7 + 1, wet: true, sinks: true, rim, dark }))
      m.frustumCulled = false; m.receiveShadow = true
      this.add(m)
      return { ...a, i, g, pos: g.attributes.position, nor: g.attributes.normal, tip: new THREE.Vector3(), goal: new Float32Array((ALONG + 1) * 3), inner: new Float32Array((ALONG + 1) * 3), at: new Float32Array((ALONG + 1) * 3), v: new Float32Array((ALONG + 1) * 3), fresh: true, hold: 0 }
    })
    this.head = new THREE.Group()
    // the bag of its body, drawn in under the eyes and spreading into the arms
    const eyes = [[-0.98, 0.95, 1.22], [0.98, 0.95, 1.22]]
    const wide = [[-2.2, 2.9], [-1.2, 2.35], [-0.3, 1.78], [0.5, 1.62], [1.3, 1.86], [2.3, 2.18]]
    const at = (y) => { if (y > 2.3) return 2.18 * Math.sqrt(max(0, 1 - ((y - 2.3) / 2.8) ** 2)); for (let i = 1; i < wide.length; i++) if (y <= wide[i][0]) { const [a, p] = wide[i - 1], [b, q] = wide[i]; return mix(p, q, ramp(a, b, y)) } return 2.18 }
    const body = sheet(72, 56, (u, v) => {
      const a = u * PI * 2, y = mix(-2.2, 5.1, 1 - (1 - v) ** 2), r = at(y) * (1 + 0.035 * sin(a * 5 + y * 2.1) * ramp(0, 2, y))
      const p = [sin(a) * r * 1.06, y, cos(a) * r * 0.92 - 0.24 * max(0, y - 0.8) ** 1.25]
      for (const e of eyes) { const d = (p[0] - e[0]) ** 2 + ((p[1] - e[1] - 0.12) * 0.9) ** 2 + (p[2] - e[2]) ** 2, k = 0.52 * exp(-d * 2.1); p[0] += Math.sign(e[0]) * k * 0.35; p[1] += k * 0.35; p[2] += k }
      return p
    })
    const skin = (g, o) => { g.setAttribute('loc', g.attributes.position.clone()); g.setAttribute('locn', g.attributes.normal.clone()); return new THREE.Mesh(g, std(o.side ? { side: o.side } : {}, { wet: true, sinks: true, rim, dark, ...o.m })) }
    this.head.add(skin(body, { m: { skin: 'hide', seed: 4 } }))
    this.eyes = eyes.map(([x, y, z]) => { const m = skin(new THREE.SphereGeometry(0.50, 28, 20), { m: { skin: 'eye', rim: [0, 0, 0] } }); m.position.set(x * 1.06, y + 0.08, z + 0.24); m.rotation.y = Math.sign(x) * 0.22; this.head.add(m); return m })
    this.head.scale.setScalar(1.62)
    this.add(this.head)
    this.visible = false
  }

  girth(a, s) { return a.r * pow(1 - s, 0.82) + 0.035 }

  // k: seconds since it woke; sink: how far the ship has been pulled under
  pose(k, t, ship, sink) {
    this.visible = k !== null && k > 0.8 && k < 17
    if (!this.visible) { this.then = null; for (const a of this.arms) a.fresh = true; return }
    const dt = this.then === null ? 0 : max(0, k - this.then)
    this.then = k
    // the ship may face either way; its near side is ours all the same
    const lean = Math.atan(Math.tan(ship.yaw)), s0 = ship.size / 1.55
    this.position.set(ship.x, 0, -ship.z); this.rotation.set(0, lean, 0); this.scale.setScalar(s0)
    const her = { deep: ship.deep / s0, roll: ship.lean * Math.sign(cos(ship.yaw)) }
    for (const a of this.arms) { this.aim(a, k, t, sink); this.swing(a, dt, t, her); this.flesh(a, t) }
    // it comes up behind her as she goes, looks at us, and follows
    const up = ramp(6.6, 9.4, k) * (1 - ramp(13.6, 15.8, k))
    this.head.position.set(0.5 + sin(t * 0.5) * 0.2, -9.2 * (1 - up) + 0.35 + 1.3 * ramp(11.4, 12.8, k) + sin(t * 1.1) * 0.12, -4.2 + 1.4 * ramp(10, 12, k))
    this.head.rotation.set(-0.06 + 0.05 * sin(t * 0.9), 0.14 * sin(t * 0.43) - lean, 0.05 * sin(t * 0.7))
    this.head.visible = up > 0.01
    for (const e of this.eyes) e.rotation.x = 0.10 + 0.05 * sin(t * 0.6)
  }

  // Where the muscles want the arm to be. An octopus reaches by unrolling: the
  // arm comes up coiled and the coil runs out along it to the tip. Then it is
  // drawn back a little, and falls on what it wants.
  aim(a, k, t, sink) {
    const up = ramp(1.0 + a.late, 3.4 + a.late, k), at = 3.9 + a.late * 0.7, grab = ramp(at, at + 1.5, k), lash = a.job === 'lash'
    const under = lash ? ramp(11.3 + a.late * 0.4, 13.9 + a.late * 0.4, k) : 0
    const y0 = -a.len * (1 - up) - 0.5 - (lash ? under * (a.len + 3) : sink * (a.len + 3))          // all of it goes under, to the last tip
    const side = a.z > 0 ? -1 : 1                       // toward the ship
    const n = ALONG, ds = a.len / n, G = a.goal, D = a.inner
    let x = a.x, y = y0, z = a.z
    const slow = t * 0.95 + a.i * 2.3
    const roll = ramp(1.6 + a.late, 5.0 + a.late, k) * 1.25, coil = 5.4 * (1 - ramp(4.4 + a.late, 6.2 + a.late, k))
    const back = ramp(at - 0.9, at - 0.1, k) * (1 - ramp(at, at + 0.6, k))                    // the wind-up
    const pull = grab * (1 - sink) * (0.5 + 0.5 * sin(k * 2.7 + a.i)) ** 3                    // and the hauling, in heaves
    // two that beat the water: up, held a moment, down hard
    const beat = lash ? (k * 0.42 + a.i * 0.31) % 1 : 0, last = ramp(10.1, 10.8, k), whip = lash ? grab * max(last, (1 - last) * (ramp(0.30, 0.44, beat) - ramp(0.62, 0.98, beat))) : 0      // at the end both come down on her and stay
    for (let i = 0; i <= n; i++) {
      const s = i / n
      // slow waves that run out to the tip, never the same on two arms
      let bend = (0.30 * sin(slow - s * 4.2) + 0.13 * sin(slow * 2.3 - s * 9.5 + a.i)) * s - 0.55 * back * s
      let turn = a.skew + (0.42 * sin(slow * 0.63 - s * 3.4 + a.i * 1.3) + 0.16 * sin(slow * 1.7 - s * 8)) * s
      bend -= coil * ramp(roll - 0.30, roll + 0.32, s) * ramp(0.12, 0.5, s) * up
      if (a.job === 'over') { bend += grab * (3.0 * ramp(0.20, 0.76, s) + 1.5 * ramp(0.80, 1, s)); bend += 0.22 * pull * sin(s * 5 - k * 3) }
      else if (a.job === 'mast') { bend += grab * (0.42 * ramp(0.10, 0.34, s) + 0.96 * ramp(0.40, 0.50, s)) - 0.20 * pull * ramp(0.05, 0.3, s); turn += 11.5 * ramp(0.42, 1, s) * ramp(s * 0.55, s * 0.55 + 0.45, grab) }      // it winds on from the root out
      else bend += mix(-0.55, 1.75, whip) * ramp(0.08, 0.8, s) + (1 - whip) * -2.6 * ramp(0.62, 1, s) * grab
      // the last bit is never still: it curls, feels about, and opens again
      if (a.job !== 'mast') bend += (0.9 * sin(slow * 1.35 + a.i * 2) + 0.55) * ramp(0.72, 1, s) * (lash ? 1 : 0.7) * up
      // straight across for most; the outer two swing along her length
      const hx = lash ? cos(turn) : sin(turn), hz = lash ? sin(turn) * 0.2 : cos(turn) * side, c = cos(bend), q = sin(bend), o = i * 3
      G[o] = x; G[o + 1] = y; G[o + 2] = z
      D[o] = c * hx; D[o + 1] = -q; D[o + 2] = c * hz                                          // its underside, where the suckers are
      x += q * hx * ds; y += c * ds; z += q * hz * ds
    }
    a.hold = grab
  }

  // The body: a heavy rope that is pulled along by those muscles, strongly at the
  // root and hardly at the tip, so the end always comes late, swings past and
  // settles. It cannot stretch, and it cannot pass through the ship.
  swing(a, dt, t, ship) {
    const X = a.at, V = a.v, G = a.goal, n = ALONG, ds = a.len / n
    if (a.fresh || dt > 0.12) { X.set(G); V.fill(0); a.fresh = false; return }
    if (dt <= 0) return                                  // time stands still in an impact frame
    const steps = max(1, Math.ceil(dt / 0.012)), h = dt / steps
    const co = cos(-ship.roll), si = sin(-ship.roll)
    for (let q = 0; q < steps; q++) {
      X[0] = G[0]; X[1] = G[1]; X[2] = G[2]
      for (let i = 1; i <= n; i++) {
        const s = i / n, o = i * 3, wet = X[o + 1] < 0, w = mix(11.5, 3.7, pow(s, 0.7)), kk = w * w, c = 2 * w * (wet ? 0.85 : 0.36)
        for (let d = 0; d < 3; d++) {
          // neighbours drag each other along: that is what carries a swing outward
          const even = i < n ? (V[o - 3 + d] + V[o + 3 + d]) / 2 - V[o + d] : V[o - 3 + d] - V[o + d]
          V[o + d] += ((G[o + d] - X[o + d]) * kk - V[o + d] * c - (d === 1 && !wet ? 5.5 * s : 0)) * h + even * min(0.5, 14 * h)
        }
      }
      for (let i = 1; i <= n; i++) {
        const o = i * 3, was = [X[o], X[o + 1], X[o + 2]]
        let x = was[0] + V[o] * h, y = was[1] + V[o + 1] * h, z = was[2] + V[o + 2] * h
        // her hull and deck: it lies on her, and drags
        if (a.job !== 'lash') {
          const r = this.girth(a, i / n) * 0.8, lx = x * co - (y - ship.deep) * si, ly = x * si + (y - ship.deep) * co, u = lx / 5.7
          if (u * u < 1 && ly > -1.4) {
            const wide = 1.35 * Math.sqrt(1 - u * u) + r, deck = 1.75 + 0.75 * u * u + r
            if (Math.abs(z) < wide && ly < deck) {
              const over = deck - ly, out = wide - Math.abs(z)
              if (over < out * 1.6) { y += over; if (V[o + 1] < 0) V[o + 1] = 0 } else { z += Math.sign(z || a.z) * out; V[o + 2] *= 0.2 }
              V[o] *= 0.9; V[o + 2] *= 0.9
            }
          }
        }
        const dx = x - X[o - 3], dy = y - X[o - 2], dz = z - X[o - 1], l = ds / (Math.hypot(dx, dy, dz) || 1)
        X[o] = X[o - 3] + dx * l; X[o + 1] = X[o - 2] + dy * l; X[o + 2] = X[o - 1] + dz * l
        const f = 0.65                                    // what the rope takes away, it takes from the speed too
        V[o] += ((X[o] - was[0]) / h - V[o]) * f; V[o + 1] += ((X[o + 1] - was[1]) / h - V[o + 1]) * f; V[o + 2] += ((X[o + 2] - was[2]) / h - V[o + 2]) * f
        const v = Math.hypot(V[o], V[o + 1], V[o + 2]); if (v > 32) { V[o] *= 32 / v; V[o + 1] *= 32 / v; V[o + 2] *= 32 / v }
      }
    }
  }

  // and the flesh over it
  flesh(a, t) {
    const X = a.at, D = a.inner, P = a.pos.array, N = a.nor.array, n = ALONG
    let px = 0, py = 1, pz = 0, ox = D[0], oy = D[1], oz = D[2]
    for (let i = 0; i <= n; i++) {
      const o = i * 3, b = max(0, i - 1) * 3, f = min(n, i + 1) * 3, s = i / n
      let tx = X[f] - X[b], ty = X[f + 1] - X[b + 1], tz = X[f + 2] - X[b + 2]
      let l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l
      // the underside turns with the muscles, but slowly from one ring to the next
      let nx = ox * 0.6 + D[o] * 0.4, ny = oy * 0.6 + D[o + 1] * 0.4, nz = oz * 0.6 + D[o + 2] * 0.4
      const k = nx * tx + ny * ty + nz * tz; nx -= tx * k; ny -= ty * k; nz -= tz * k
      l = Math.hypot(nx, ny, nz)
      if (l < 0.05) { const m = ox * tx + oy * ty + oz * tz; nx = ox - tx * m; ny = oy - ty * m; nz = oz - tz * m; l = Math.hypot(nx, ny, nz) || 1 }
      nx /= l; ny /= l; nz /= l; ox = nx; oy = ny; oz = nz
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx
      // muscle thickens where it bends, and squeezes outward while it hauls
      const curve = min(1, Math.hypot(tx - px, ty - py, tz - pz) * n / a.len * 1.4); px = tx; py = ty; pz = tz
      const r = this.girth(a, s) * (1 + 0.16 * curve + 0.07 * sin(s * 17 - t * 3.4 + a.i) * a.hold * (1 - s) + 0.03 * sin(s * 46 - t * 5))
      for (let j = 0; j <= ROUND; j++) {
        const g = j / ROUND * PI * 2, cf = cos(g), sf = sin(g), q = (i * (ROUND + 1) + j) * 3
        const dx = nx * cf + bx * sf, dy = ny * cf + by * sf, dz = nz * cf + bz * sf, w = cf > 0 ? r * (1 - 0.22 * cf) : r * (1 + 0.05 * cf)
        P[q] = X[o] + dx * w; P[q + 1] = X[o + 1] + dy * w; P[q + 2] = X[o + 2] + dz * w
        N[q] = dx; N[q + 1] = dy; N[q + 2] = dz
      }
    }
    a.tip.set(X[n * 3], X[n * 3 + 1], X[n * 3 + 2])
    a.pos.needsUpdate = a.nor.needsUpdate = true
  }

  // where water runs off an arm that has just come up: a place in the world
  drip() {
    const a = this.arms[Math.random() * this.arms.length | 0], i = (0.15 + Math.random() * 0.85) * ALONG | 0, o = i * 3
    if (a.at[o + 1] < 0.8) return null
    const v = new THREE.Vector3(a.at[o], a.at[o + 1] - this.girth(a, i / ALONG), a.at[o + 2])
    return { p: this.localToWorld(v), vx: a.v[o] * 0.5, vy: a.v[o + 1] * 0.4, vz: a.v[o + 2] * 0.5 }
  }
}
