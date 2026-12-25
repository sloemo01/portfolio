// The models. In all of them x points forward, y up, and the waterline is y = 0.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Kit, V, foil, hull, lines, sheet, tube } from './shapes.js'
import { glossy, material, std } from './skins.js'

const { PI, sin, cos, min, max } = Math
const two = { side: THREE.DoubleSide }
const ramp = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const mix = (a, b, t) => a + (b - a) * t

/* ---------- afloat ---------- */

export const PLANK = { L: 1.52, W: 0.35, T: 0.085 }
export function plank(i) {
  const g = new RoundedBoxGeometry(PLANK.L, PLANK.T, PLANK.W, 3, 0.016)
  // sawn by hand: the ends are not square and the edges not quite straight
  const p = g.attributes.position
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), z = p.getZ(k), s = Math.sign(x)
    p.setX(k, x + s * sin(z * 17 + i * 2.1 + s) * 0.018 + z * 0.05 * (i - 1))
    p.setZ(k, z * (1 + 0.05 * sin(s * 1.7 + i * 2.3)))
  }
  return new Kit().add(g, std({}, { skin: 'plank', seed: i * 1.37 + 0.6, wet: true })).build()
}

// two lashings right round the three planks
export function lashing() {
  const kit = new Kit(), mat = std({}, { skin: 'rope', seed: 95, wet: true })
  const y = PLANK.T / 2 + 0.014, z = PLANK.W * 1.5 + 0.02
  for (const x of [-0.5, -0.465, 0.465, 0.5]) kit.rail([[x, y, -z + 0.05], [x + 0.008, y + 0.004, 0], [x, y, z - 0.05], [x, 0, z], [x, -y, z - 0.05], [x, -y, 0], [x, -y, -z + 0.05], [x, 0, -z]], 0.0165, mat, 8, true)
  for (const x of [-0.482, 0.482]) {
    kit.add(new THREE.TorusKnotGeometry(0.028, 0.013, 48, 8, 2, 3), mat, [x, y + 0.022, 0.3], [PI / 2, 0, 0])
    kit.rail([[x, y + 0.02, 0.32], [x + 0.05, y + 0.014, 0.38], [x + 0.03, y + 0.008, 0.45], [x + 0.09, y + 0.006, 0.47]], 0.011, mat)
  }
  return kit.build()
}

// the flag he runs up once the raft is built: a stick, and a cloth with his eyes
export function flag() {
  const kit = new Kit(), c = document.createElement('canvas'), x = -PLANK.L * 0.40, h = 0.98
  c.width = 256; c.height = 160
  const g = c.getContext('2d')
  g.fillStyle = '#f3efe4'; g.fillRect(0, 0, 256, 160)
  g.fillStyle = '#e4583c'; g.fillRect(0, 0, 256, 18); g.fillRect(0, 142, 256, 18)
  for (const e of [100, 156]) { g.fillStyle = '#111'; g.beginPath(); g.ellipse(e, 80, 20, 38, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(e + 6, 66, 7, 11, 0, 0, 7); g.fill() }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4
  kit.add(new THREE.CylinderGeometry(0.014, 0.021, h, 12), std({}, { skin: 'rope', seed: 12 }), [x, h / 2, 0.36])
  kit.add(new THREE.SphereGeometry(0.026, 16, 12), std({}, { skin: 'rope', seed: 13 }), [x, h, 0.36])
  kit.add(sheet(26, 12, (u, v) => [x + 0.015 + u * 0.56, h - 0.40 + v * 0.36 - 0.05 * u * u, 0.36 + 0.055 * sin(u * 7) * u]), std({ ...two, map, roughness: 0.9 }, { flutter: -0.022 }))
  return kit.build()
}

export const BALL = 0.27
export const ball = () => new Kit().add(new THREE.SphereGeometry(BALL, 56, 40), glossy({}, { skin: 'ball', wet: true })).build()

export function bottle() {
  const g = new THREE.Group(), kit = new Kit()
  const line = [[0, -0.30], [0.085, -0.30], [0.105, -0.285], [0.108, -0.25], [0.108, 0.03], [0.100, 0.085], [0.060, 0.140], [0.040, 0.175], [0.037, 0.255], [0.047, 0.258], [0.047, 0.283], [0.034, 0.285]]
  const curve = new THREE.CatmullRomCurve3(line.map(([r, y]) => V(r, y, 0)), false, 'catmullrom', 0.25).getPoints(60).map((p) => new THREE.Vector2(max(0, p.x), p.y))
  const glass = () => glossy({ color: 0x7fc7a4, transparent: true, opacity: 0.34, roughness: 0.04, depthWrite: false, envMapIntensity: 1.7 }, { wet: true, blend: true })
  const lathe = new THREE.LatheGeometry(curve, 40)
  for (const [side, order] of [[THREE.BackSide, 1], [THREE.FrontSide, 2]]) {
    const m = glass(); m.side = side
    const part = new Kit().add(lathe, m).build(false); part.children[0].renderOrder = order
    g.add(part)
  }
  kit.add(new THREE.CylinderGeometry(0.052, 0.052, 0.27, 20, 1), std({}, { skin: 'paper', wet: true }), [0.012, -0.10, 0.01], [0.10, 0, 0.12])
  kit.add(new THREE.CylinderGeometry(0.037, 0.030, 0.085, 16, 1), std({}, { skin: 'cork', wet: true }), [0, 0.292, 0])
  g.add(kit.build())
  return g
}

/* ---------- in the air ---------- */

export function gull(shared) {
  const make = shared.gull ||= (() => {
    const body = std(two, { skin: 'gull' }), feather = std(two, { skin: 'gull', wing: 1, seed: 0 }), far = std(two, { skin: 'gull', wing: 1, seed: 0.19 })
    const beak = std({}, { skin: 'metal', tint: [0.62, 0.30, 0.03] })
    const torso = new Kit()
      .add(tube([[0.27, 0.018, 0.001, 0.001], [0.255, 0.018, 0.022, 0.020], [0.22, 0.020, 0.036, 0.032], [0.18, 0.014, 0.036, 0.034], [0.12, 0, 0.048, 0.048], [0.03, -0.006, 0.058, 0.058], [-0.08, -0.002, 0.046, 0.046], [-0.17, 0.006, 0.026, 0.028], [-0.23, 0.010, 0.010, 0.016]], 14), body)
      .add(new THREE.ConeGeometry(0.012, 0.06, 8), beak, [0.29, 0.012, 0], [0, 0, -PI / 2])
      .add(sheet(3, 6, (u, v) => [-0.19 - u * 0.12, 0.008, (v - 0.5) * mix(0.035, 0.15, u)]), body)
    const inner = foil([{ x: 0.085, y: 0, z: 0.02, chord: 0.17, thick: 0.11 }, { x: 0.12, y: 0.012, z: 0.14, chord: 0.17, thick: 0.09 }, { x: 0.13, y: 0.012, z: 0.27, chord: 0.145, thick: 0.07 }], 10)
    const outer = foil([{ x: 0.13, y: 0, z: 0, chord: 0.145, thick: 0.07 }, { x: 0.10, y: 0.004, z: 0.13, chord: 0.115, thick: 0.05 }, { x: 0.02, y: 0.004, z: 0.27, chord: 0.07, thick: 0.04 }, { x: -0.06, y: 0, z: 0.36, chord: 0.012, thick: 0.04 }], 10)
    return { torso, wing: (s) => new Kit().add(inner, feather, [0, 0, 0], [0, 0, 0], [1, 1, s]), tip: (s) => new Kit().add(outer, far, [0, 0, 0], [0, 0, 0], [1, 1, s]) }
  })()
  const g = make.torso.build(false), wings = []
  for (const s of [1, -1]) {
    const arm = make.wing(s).build(false), hand = make.tip(s).build(false)
    hand.position.set(0, 0.012, 0.27 * s); arm.add(hand); g.add(arm); wings.push({ s, arm, hand })
  }
  g.userData.wings = wings
  return g
}

export function airliner(dark) {
  const g = new THREE.Group(), kit = new Kit()
  const st = []
  for (let i = 0; i <= 60; i++) {
    const u = i / 60, x = mix(-8, 8, u)
    const nose = Math.sqrt(max(0, 1 - max(0, (x - 5.7) / 2.3) ** 2.1)), tail = ramp(-8.4, -3.2, x)
    const r = 0.86 * min(nose, 0.06 + 0.94 * tail ** 0.8)
    st.push([x, 0.56 * (1 - tail) - 0.16 * (1 - nose), r, r])
  }
  kit.add(tube(st, 48), glossy({ ...two, clearcoat: 0.7 }, { skin: 'fuselage', dark }))
  const skin = std({ ...two, metalness: 0.25 }, { skin: 'wing', seed: 0.2 }), paint = std(two, { skin: 'wing', seed: 0.8, tint: [0.012, 0.095, 0.30] })
  const bare = std({ ...two, metalness: 0.85 }, { skin: 'metal', tint: [0.62, 0.63, 0.65] }), black = std(two, { skin: 'metal', tint: [0.012, 0.013, 0.015] })
  const wing = foil([{ x: 2.1, y: -0.46, z: 0.3, chord: 3.5, thick: 0.13 }, { x: 0.9, y: -0.30, z: 2.5, chord: 2.15, thick: 0.115 }, { x: -1.15, y: 0.10, z: 6.4, chord: 1.15, thick: 0.10 }, { x: -1.75, y: 0.25, z: 7.4, chord: 0.8, thick: 0.10 }, { x: -2.0, y: 0.42, z: 7.72, chord: 0.62, thick: 0.10 }, { x: -2.5, y: 1.15, z: 7.95, chord: 0.36, thick: 0.10 }], 26)
  const plane = foil([{ x: -5.9, y: 0.42, z: 0.15, chord: 1.6, thick: 0.10 }, { x: -7.25, y: 0.62, z: 2.75, chord: 0.72, thick: 0.09 }], 18)
  const fin = foil([{ x: -4.2, y: 0, z: 0.6, chord: 3.1, thick: 0.07 }, { x: -5.5, y: 0, z: 1.15, chord: 2.0, thick: 0.10 }, { x: -7.35, y: 0, z: 3.55, chord: 0.95, thick: 0.10 }], 18)
  const cowl = tube([[1.50, 0, 0.40, 0.40], [1.62, 0, 0.45, 0.45], [1.55, 0, 0.50, 0.50], [1.2, 0, 0.55, 0.55], [0.6, 0, 0.55, 0.55], [0.0, 0, 0.46, 0.46], [-0.35, 0, 0.38, 0.38]], 30)
  for (const s of [1, -1]) {
    const m = [1, 1, s]
    kit.add(wing, skin, [0, 0, 0], [0, 0, 0], m).add(plane, skin, [0, 0, 0], [0, 0, 0], m)
    const at = [0.75, -0.93, 2.55 * s]
    kit.add(cowl, paint, at)
      .add(tube([[1.63, 0, 0.44, 0.44], [1.66, 0, 0.47, 0.47], [1.58, 0, 0.505, 0.505]], 30), bare, at)
      .add(new THREE.CircleGeometry(0.42, 30), black, [at[0] + 1.36, at[1], at[2]], [0, PI / 2, 0])
      .add(new THREE.ConeGeometry(0.11, 0.22, 16), bare, [at[0] + 1.42, at[1], at[2]], [0, 0, -PI / 2])
      .add(new THREE.ConeGeometry(0.28, 0.95, 20), bare, [at[0] - 0.62, at[1], at[2]], [0, 0, PI / 2])
      .add(new THREE.BoxGeometry(1.7, 0.42, 0.10), skin, [at[0] + 0.05, at[1] + 0.60, at[2]], [0, 0, 0.09])
    for (let i = 0; i < 18; i++) kit.add(new THREE.BoxGeometry(0.03, 0.37, 0.055), bare, [at[0] + 1.38, at[1] + cos(i / 18 * 2 * PI) * 0.22, at[2] + sin(i / 18 * 2 * PI) * 0.22], [i / 18 * 2 * PI, 0.5, 0])
    for (const [z, x] of [[3.7, -1.55], [5.2, -2.0]]) kit.add(tube([[0.75, 0, 0.01, 0.01], [0.4, 0, 0.09, 0.07], [-0.2, 0, 0.09, 0.07], [-0.75, 0, 0.01, 0.01]], 10), skin, [x, -0.22 + z * 0.035, z * s])
  }
  // the fin is a wing stood on end
  kit.add(fin, paint, [0, 0, 0], [-PI / 2, 0, 0])
  g.add(kit.build(false))
  g.userData.lamps = [[-1.9, 0.44, 7.75, 0x2bff6a], [-1.9, 0.44, -7.75, 0xff2a22], [-8.0, 0.62, 0, 0xffffff], [0.4, -0.90, 0, 0xff2018]]
  return g
}

/* ---------- ships by day ---------- */

export function yacht() {
  const kit = new Kit(), white = glossy(two, { skin: 'gel', tint: [0.78, 0.78, 0.75], wet: true }), navy = glossy(two, { skin: 'gel', tint: [0.012, 0.030, 0.085], wet: true })
  const teak = std(two, { skin: 'spar', seed: 2 }), alu = std({ metalness: 0.7, ...two }, { skin: 'metal', tint: [0.55, 0.56, 0.58] }), glass = glossy(two, { skin: 'gel', tint: [0.012, 0.018, 0.024] })
  const beam = (u) => 0.86 * ramp(-0.35, 0.42, u) * (1 - ramp(0.45, 1.0, u) ** 1.5), sheer = (u) => 0.62 + 0.26 * u * u
  const h = hull({ len: 6.2, beam, keel: (u) => -0.42 + 0.5 * ramp(0.82, 1, u) + 0.32 * ramp(0.25, 0, u), sheer, full: 0.75 })
  kit.add(h.skin, white)
  kit.add(sheet(60, 2, (u, v) => { const p = h.at(u, 0.80 + v * 0.07); return [p[0], p[1], p[2] * 1.012 + 0.004] }), navy).add(sheet(60, 2, (u, v) => { const p = h.at(u, 0.80 + v * 0.07); return [p[0], p[1], -p[2] * 1.012 - 0.004] }), navy)
  kit.add(sheet(50, 6, (u, v) => [(u - 0.5) * 6.2 + 0.05 * 6.2 * max(0, u - 0.8) * 5, sheer(u) - 0.02 + 0.03 * sin(v * PI), (v * 2 - 1) * beam(u) * 0.97]), teak)
  kit.add(sheet(1, 16, (u, v) => { const p = h.at(0, v * 2 - 1); return [p[0], mix(p[1], sheer(0), u * 0), p[2] * (1 - u)] }), white)
  // the coachroof with its dark windows
  kit.add(tube([[1.55, 0.72, 0.01, 0.10], [1.3, 0.74, 0.16, 0.36], [0.5, 0.74, 0.27, 0.48], [-0.5, 0.72, 0.29, 0.50], [-0.75, 0.70, 0.27, 0.48], [-0.76, 0.70, 0.01, 0.01]], 24), white)
  for (const s of [1, -1]) kit.add(new THREE.BoxGeometry(1.35, 0.10, 0.03), glass, [0.25, 0.86, 0.445 * s], [0.42 * s, 0, 0.02])
  kit.bar([0.55, 0.8, 0], [0.45, 8.3, 0], 0.055, 0.035, alu, 12).bar([0.5, 1.55, 0], [-2.45, 1.48, 0.42], 0.05, 0.04, alu, 10)
  for (const y of [3.6, 6.0]) kit.bar([0.5, y, -0.45], [0.5, y, 0.45], 0.018, 0.018, alu, 6)
  // sails, filled by a wind from the side
  const cloth = std({ ...two }, { skin: 'canvas', tint: [0.80, 0.79, 0.74], flutter: 0.012 })
  kit.add(sheet(16, 22, (u, v) => { const c = 2.85 * (1 - v) ** 0.82 + 0.10, y = mix(1.62, 8.1, v); return [0.46 - u * c, y - u * 0.06, 0.42 * u * (1 - v) + 0.50 * sin(u * PI) * sin(min(1, v * 1.1 + 0.1) * PI) ** 0.6] }), cloth)
  kit.add(sheet(16, 22, (u, v) => { const y = mix(1.05, 7.3, v), l = mix(3.0, 0.55, v), c = 2.45 * (1 - v); return [l - u * c, y + u * 0.18 * (1 - v), 0.62 * u * (1 - v) + 0.42 * sin(u * PI) * sin(min(1, v + 0.12) * PI) ** 0.6] }), cloth)
  const g = kit.build(false)
  g.add(lines([[[3.05, 0.95, 0], [0.45, 8.2, 0]], [[-3.0, 0.7, 0], [0.45, 8.3, 0]], ...[1, -1].flatMap((s) => [[[0.4, 0.75, 0.72 * s], [0.5, 6, 0.45 * s]], [[0.5, 6, 0.45 * s], [0.45, 8.2, 0]], [[2.6, 1.15, 0.2 * s], [-2.9, 1.02, 0.55 * s]]])], material(new THREE.LineBasicMaterial({ color: 0x5a6066 }), {})))
  return g
}

export function freighter(dark) {
  const kit = new Kit(), steel = std(two, { skin: 'steel', tint: [0.018, 0.045, 0.085], seed: 3, wet: true })
  const crate = std({ vertexColors: true }, { skin: 'crate' }), house = std({}, { skin: 'house', dark }), grey = std(two, { skin: 'metal', tint: [0.22, 0.24, 0.25] }), orange = std({}, { skin: 'gel', tint: [0.75, 0.16, 0.02] })
  const beam = (u) => 2.05 * ramp(-0.12, 0.10, u) * (1 - ramp(0.80, 1.0, u) ** 1.7), sheer = (u) => 1.75 + 0.75 * ramp(0.86, 0.95, u) + 0.25 * ramp(0.12, 0.02, u)
  const h = hull({ len: 27, beam, keel: (u) => -0.8 + 0.6 * ramp(0.10, 0, u), sheer, full: 0.22, nu: 110 })
  kit.add(h.skin, steel)
  kit.add(sheet(90, 2, (u, v) => [(u - 0.5) * 27 + 0.05 * 27 * max(0, u - 0.8) * 5, sheer(u) - 0.12, (v * 2 - 1) * beam(u) * 0.98]), grey)
  kit.add(sheet(1, 16, (u, v) => { const p = h.at(0, v * 2 - 1); return [p[0], p[1], p[2] * (1 - u)] }), steel)
  const paint = [[0.42, 0.045, 0.03], [0.03, 0.14, 0.36], [0.50, 0.24, 0.02], [0.05, 0.24, 0.12], [0.40, 0.40, 0.37], [0.30, 0.055, 0.12], [0.03, 0.26, 0.30]]
  let n = 7
  const roll = () => (n = (n * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) for (let k = 0, top = 3 + (roll() * 3 | 0) - (i > 10 ? 1 : 0); k < top; k++) kit.add(new THREE.BoxGeometry(1.42, 0.58, 0.72), crate, [-6.2 + i * 1.5 + (i > 5 ? 0.25 : 0), 1.98 + k * 0.6, (j - 2) * 0.75], [0, 0, 0], 1, paint[roll() * paint.length | 0])
  kit.add(new THREE.BoxGeometry(2.1, 4.2, 3.2), house, [-9.1, 3.9, 0]).add(new THREE.BoxGeometry(1.7, 0.8, 4.3), house, [-8.9, 6.3, 0]).add(new THREE.BoxGeometry(2.3, 0.08, 3.5), grey, [-9.1, 6.0, 0])
  kit.add(new THREE.BoxGeometry(1.2, 2.6, 1.4), orange, [-11.2, 3.5, 0]).add(new THREE.BoxGeometry(1.22, 0.4, 1.42), grey, [-11.2, 4.6, 0])
  kit.bar([-8.9, 6.7, 0], [-8.9, 8.4, 0], 0.09, 0.05, grey).bar([-8.9, 7.7, -0.6], [-8.9, 7.7, 0.6], 0.04, 0.04, grey).bar([12.1, 2.5, 0], [12.1, 5.0, 0], 0.09, 0.05, grey)
  for (const s of [1, -1]) kit.add(new THREE.CapsuleGeometry(0.24, 0.8, 4, 12), orange, [-9.4, 3.1, 1.85 * s], [0, 0, PI / 2])
  return kit.build(false)
}

/* ---------- the ghost ship ---------- */

export function galleon(fade) {
  const kit = new Kit(), o = { ghost: true, fade }
  const oak = std(two, { skin: 'oak', wet: true, ...o }), spar = std(two, { skin: 'spar', ...o }), iron = std({ metalness: 0.5, ...two }, { skin: 'metal', tint: [0.030, 0.034, 0.034], ...o })
  const gilt = std({ metalness: 0.6 }, { skin: 'metal', tint: [0.24, 0.17, 0.05], ...o }), lamp = std({}, { skin: 'lamp', tint: [1.0, 0.72, 0.26], ...o }), hole = std({}, { skin: 'metal', tint: [0.004, 0.006, 0.006], ...o })
  const L = 7.4
  const beam = (u) => 1.02 * mix(0.72, 1, ramp(-0.05, 0.34, u)) * (1 - ramp(0.66, 1.0, u) ** 1.9)
  const sheer = (u) => 1.02 + 0.62 * ramp(0.335, 0.325, u) + 0.46 * ramp(0.165, 0.155, u) + 0.46 * ramp(0.775, 0.785, u) + 0.42 * max(0, 0.45 - u) + 0.36 * max(0, u - 0.6)
  const deck = (u) => sheer(u) - 0.20
  const h = hull({ len: L, beam, keel: (u) => -0.62 + 0.62 * ramp(0.80, 1, u) + 0.35 * ramp(0.12, 0, u), sheer, full: 0.50, nu: 170, nv: 40 })
  const X = (u) => (u - 0.5) * L
  kit.add(h.skin, oak)
  kit.add(sheet(170, 4, (u, v) => [h.at(u, 1)[0], deck(u), (v * 2 - 1) * beam(u) * 0.95]), oak)
  // the stern: a flat face with three rows of lit windows and a carved frame
  kit.add(sheet(6, 40, (u, v) => { const p = h.at(0, v * 2 - 1); return [p[0] - 0.03 * sin(u * PI), mix(p[1], 1.2, u), p[2] * (1 - u)] }), oak)
  for (const [y, n, w] of [[1.24, 4, 0.98], [1.72, 5, 1.12], [2.10, 3, 0.70]]) {
    for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * (w / n) * 1.12
      kit.add(new THREE.BoxGeometry(0.05, 0.27, 0.155), lamp, [X(0) - 0.03, y, z])
      for (const d of [-0.085, 0, 0.085]) kit.add(new THREE.BoxGeometry(0.03, 0.31, 0.016), gilt, [X(0) - 0.065, y, z + d])
      for (const d of [-0.15, 0, 0.15]) kit.add(new THREE.BoxGeometry(0.03, 0.016, 0.19), gilt, [X(0) - 0.065, y + d, z])
    }
    kit.add(new THREE.BoxGeometry(0.16, 0.05, w * 1.35), gilt, [X(0) - 0.07, y - 0.22, 0])
  }
  // wales and rails run the length of her
  for (const s of [1, -1]) {
    for (const [a, r, out] of [[1, 0.035, 1.0], [0.80, 0.030, 1.012], [0.62, 0.034, 1.012], [0.44, 0.030, 1.015]]) {
      const line = []
      for (let i = 0; i <= 90; i++) { const p = h.at(i / 90 * 0.985, a * s); line.push([p[0], p[1], p[2] * out]) }
      kit.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line.map((p) => V(...p))), 200, r, 6), a === 1 ? spar : oak)
    }
    // gun ports: a dark square, its lid hauled up, the gun run out
    for (let i = 0; i < 8; i++) {
      const u = 0.20 + i * 0.076, p = h.at(u, 0.72 * s), z = p[2], y = 0.66 + 0.10 * Math.abs(i - 3.5) / 3.5
      kit.add(new THREE.BoxGeometry(0.21, 0.19, 0.08), hole, [X(u), y, z * 1.0]).add(new THREE.BoxGeometry(0.23, 0.025, 0.20), oak, [X(u), y + 0.135, z + 0.10 * s], [-0.35 * s, 0, 0])
        .add(new THREE.CylinderGeometry(0.036, 0.052, 0.36, 12), iron, [X(u), y - 0.02, z + 0.13 * s], [PI / 2 * s, 0, 0]).add(new THREE.TorusGeometry(0.038, 0.013, 6, 14), iron, [X(u), y - 0.02, z + 0.31 * s])
    }
    // lit cabins under the poop, and the balusters above
    for (const u of [0.035, 0.085, 0.135]) { const p = h.at(u, 0.86 * s); kit.add(new THREE.BoxGeometry(0.16, 0.20, 0.05), lamp, [X(u), 1.70, p[2] * 1.0]).add(new THREE.BoxGeometry(0.21, 0.025, 0.07), gilt, [X(u), 1.83, p[2]]).add(new THREE.BoxGeometry(0.018, 0.21, 0.07), gilt, [X(u), 1.70, p[2]]) }
    for (let i = 0; i < 34; i++) { const u = 0.01 + i * 0.0275; if (u < 0.95) kit.bar([h.at(u, 1)[0], sheer(u) - 0.02, beam(u) * s], [h.at(u, 1)[0], sheer(u) + 0.15, beam(u) * s * 0.985], 0.013, 0.011, spar, 5) }
    const cap = []
    for (const [a, b] of [[0.005, 0.15], [0.17, 0.32], [0.345, 0.765], [0.79, 0.955]]) { cap.length = 0; for (let i = 0; i <= 10; i++) { const u = mix(a, b, i / 10); cap.push([h.at(u, 1)[0], sheer(u) + 0.155, beam(u) * s * 0.985]) } kit.rail(cap, 0.018, spar) }
  }
  // the beak, the bowsprit and a pale figure under it
  const tip = [6.05, 2.62, 0]
  kit.bar([2.7, 1.55, 0], tip, 0.085, 0.035, spar, 12)
  kit.add(tube([[4.75, 1.42, 0.02, 0.02], [4.4, 1.28, 0.08, 0.06], [3.9, 1.08, 0.15, 0.13], [3.3, 0.92, 0.22, 0.24], [2.8, 0.85, 0.26, 0.3]], 14), oak)
  kit.add(tube([[4.98, 1.78, 0.02, 0.02], [4.92, 1.76, 0.075, 0.065], [4.82, 1.70, 0.07, 0.06], [4.76, 1.60, 0.05, 0.07], [4.66, 1.46, 0.09, 0.10], [4.45, 1.25, 0.07, 0.07], [4.1, 1.0, 0.02, 0.02]], 14), gilt)

  // masts [x, foot, top, radius] with their yards [height, half width]
  const rig = [], sails = []
  const masts = [
    { x: 2.0, foot: 1.0, top: 6.1, r: 0.085, yards: [[2.55, 1.42], [4.10, 1.08], [5.45, 0.70]] },
    { x: 0.15, foot: 0.7, top: 7.3, r: 0.105, yards: [[2.45, 1.70], [4.50, 1.32], [6.35, 0.84]] },
    { x: -1.95, foot: 1.6, top: 5.7, r: 0.075, yards: [[3.45, 1.02], [4.95, 0.70]] },
  ]
  masts.forEach((m, k) => {
    const top = [m.x - 0.18, m.top, 0], on = (y) => m.x - 0.18 * (y - m.foot) / (m.top - m.foot)
    kit.bar([m.x, m.foot - 0.3, 0], top, m.r, m.r * 0.42, spar, 12)
    m.yards.forEach(([y, w], i) => {
      const x = on(y) + m.r + 0.02, turn = 0.16
      kit.bar([x, y, 0], [x - w * sin(turn), y - 0.03, w * cos(turn)], 0.045, 0.018, spar, 8).bar([x, y, 0], [x + w * sin(turn), y + 0.03, -w * cos(turn)], 0.045, 0.018, spar, 8)
      // each sail hangs from its yard to the one below, bellied by the wind
      const below = i ? m.yards[i - 1] : [m.foot + (k === 2 ? 0.55 : 0.75), w * 0.98], drop = y - below[0] - 0.12, wl = i ? below[1] * 0.93 : below[1]
      const mat = std({ ...two, alphaTest: 0.5, alphaToCoverage: true }, { skin: 'rag', seed: k * 3 + i + 1, flutter: 0.045, ...o })
      kit.add(sheet(22, 18, (u, v) => {
        const z = (u * 2 - 1) * mix(wl, w * 0.92, v), yy = y - 0.05 - (1 - v) * drop + 0.10 * (1 - v) * sin(u * PI)
        return [x + 0.05 - z * sin(turn) + 0.46 * drop / 1.6 * sin(min(1, (1 - v) * 0.86) * PI) * (0.55 + 0.45 * sin(u * PI)), yy, z * cos(turn)]
      }), mat)
      sails.push(mat)
      for (const s of [1, -1]) rig.push([[x - w * s * sin(turn), y, w * s * cos(turn)], [on(m.top), min(m.top, y + 0.75), 0]], [[x - w * s * sin(turn), y, w * s * cos(turn)], [m.x - 2.0, deck(max(0.02, (m.x - 1.6) / L + 0.5)) + 0.2, beam(max(0.02, (m.x - 1.6) / L + 0.5)) * s]])
    })
    // the top: a basket round the mast
    const ty = m.yards[1][0] - 0.36, tx = on(ty)
    kit.add(new THREE.CylinderGeometry(0.30, 0.22, 0.05, 18), oak, [tx, ty, 0]).add(new THREE.TorusGeometry(0.29, 0.016, 6, 20), spar, [tx, ty + 0.22, 0], [PI / 2, 0, 0])
    for (let i = 0; i < 10; i++) kit.bar([tx + cos(i * 0.628) * 0.27, ty, sin(i * 0.628) * 0.27], [tx + cos(i * 0.628) * 0.29, ty + 0.22, sin(i * 0.628) * 0.29], 0.010, 0.010, spar, 4)
    // shrouds, and the ratlines you climb
    for (const s of [1, -1]) {
      const feet = [0, 1, 2, 3, 4].map((i) => { const u = (m.x - 0.05 - i * 0.17) / L + 0.5; return [X(u), sheer(u) + 0.02, beam(u) * s * 1.03] }), head = [tx, ty, 0.20 * s]
      feet.forEach((f) => rig.push([f, head]))
      for (let j = 1; j < 15; j++) { const t = j / 16, p = (f) => f.map((v, i) => mix(v, head[i], t)); for (let i = 0; i < 4; i++) rig.push([p(feet[i]), p(feet[i + 1])]) }
      rig.push([[tx, ty + 0.1, 0.27 * s], [on(m.top - 0.4), m.top - 0.4, 0]])
    }
    if (k < 2) rig.push([[on(m.top - 0.3), m.top - 0.3, 0], k ? [2.0, 5.6, 0] : tip], [[on(m.yards[1][0]), m.yards[1][0], 0], k ? [2.0, 1.7, 0] : [4.8, 2.25, 0]])
    else rig.push([[on(m.top - 0.3), m.top - 0.3, 0], [0.1, 4.4, 0]])
  })
  // two jibs in front and a lateen behind
  const jib = (a, b, c, seed) => kit.add(sheet(14, 14, (u, v) => { const p = [0, 1, 2].map((i) => mix(mix(a[i], b[i], u), c[i], v)); p[2] += 0.30 * sin(u * PI) * sin((v * 0.9 + 0.05) * PI); return p }), std({ ...two, alphaTest: 0.5, alphaToCoverage: true }, { skin: 'rag', seed, flutter: 0.03, ...o }))
  jib([2.35, 2.05, 0.1], [5.75, 2.55, 0], [1.95, 5.3, 0], 11)
  jib([2.45, 1.75, -0.1], [4.6, 2.12, 0], [1.95, 3.9, 0], 13)
  kit.bar([-0.75, 1.95, 0.1], [-3.45, 4.35, 0.1], 0.04, 0.02, spar)
  jib([-3.5, 2.55, 0.1], [-0.95, 2.05, 0.1], [-3.3, 4.2, 0.1], 17)
  // her colours, and the lanterns on the poop
  kit.add(sheet(26, 10, (u, v) => [-0.03 - u * 1.25, 6.62 + v * 0.66 - u * 0.12, 0.10 * sin(u * 7) * u]), std({ ...two, alphaTest: 0.5, alphaToCoverage: true }, { skin: 'roger', flutter: -0.05, ...o }))
  for (const z of [-0.5, 0, 0.5]) {
    const y = z ? 2.72 : 2.95, x = X(0) - 0.10
    kit.bar([X(0) + 0.05, 2.25, z], [x, y - 0.13, z], 0.018, 0.014, iron, 6).add(new THREE.CylinderGeometry(0.075, 0.052, 0.17, 8), lamp, [x, y, z]).add(new THREE.ConeGeometry(0.10, 0.09, 8), iron, [x, y + 0.13, z]).add(new THREE.CylinderGeometry(0.062, 0.062, 0.02, 8), iron, [x, y - 0.095, z])
  }
  const g = kit.build()
  const rope = material(new THREE.LineBasicMaterial({ color: 0x3c5a50 }), { fade, sinks: true })
  g.add(lines(rig, rope))
  return g
}