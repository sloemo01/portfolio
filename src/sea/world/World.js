// Draws everything solid into the sea's own canvas. The sea is painted first;
// this eye is the same as the shader's: 1 above the water, looking level, with
// the picture shifted so the horizon lies where the shader has it. In three.js
// "away" is -z, so a place z in the simulation is at -z here.
import * as THREE from 'three'
import { HORIZON, LENS } from '../waves.js'
import { airliner, ball, bottle, flag, freighter, galleon, gull, lashing, plank, yacht } from './models.js'
import { Kit } from './shapes.js'
import { shared, std } from './skins.js'
import { Kraken } from './kraken.js'
import { Rain } from './rain.js'
import { Fog } from './fog.js'
import { Ink } from './ink.js'

const srgb = (c, k = 1) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace).multiplyScalar(k)
const MIRROR = [640, 320]
const DROPS = 260

// light in the air round a stroke: bright through the middle, nothing at the edge
function glow(color, opacity) {
  const m = new THREE.MeshBasicMaterial({ color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  m.onBeforeCompile = (p) => {
    p.vertexShader = 'varying vec3 vN, vE;\n' + p.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvN = normalMatrix * normal; vE = -mvPosition.xyz;')
    p.fragmentShader = 'varying vec3 vN, vE;\n' + p.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a *= pow(max(0.0, dot(normalize(vN), normalize(vE))), 3.0);\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => 'glow'
  return m
}

function smokeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4, r = Math.sqrt(i / 46) * 34, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, s = 14 + (i * 7 % 13)
    const f = g.createRadialGradient(x, y, 0, x, y, s)
    f.addColorStop(0, `rgb(255 255 255 / ${0.20 - r / 300})`); f.addColorStop(1, 'rgb(255 255 255 / 0)')
    g.fillStyle = f; g.fillRect(0, 0, 128, 128)
  }
  return new THREE.CanvasTexture(c)
}

export class World {
  constructor(canvas, gl) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, context: gl })
    r.autoClear = false
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.shadowMap.autoUpdate = false
    this.scene = new THREE.Scene()
    this.eye = new THREE.PerspectiveCamera()
    this.eye.position.set(0, 1, 0)
    this.eye.updateMatrixWorld()
    // the mirror image: the same eye below the water. Turning up and down over
    // would turn every face inside out, so left and right are turned over too.
    this.under = new THREE.PerspectiveCamera()
    this.under.matrixAutoUpdate = this.under.matrixWorldAutoUpdate = false
    this.under.matrixWorld.makeScale(1, -1, 1).multiply(this.eye.matrixWorld)
    this.under.matrixWorldInverse.copy(this.under.matrixWorld).invert()
    this.under.layers.enable(1)
    this.back = new THREE.ExternalTexture()
    shared.uBack.value = this.back
    this.mirror = new THREE.WebGLRenderTarget(...MIRROR, { type: THREE.HalfFloatType, depthBuffer: true })

    this.key = new THREE.DirectionalLight(0xffffff, 3)
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048)
    this.key.shadow.bias = -0.0006; this.key.shadow.normalBias = 0.02; this.key.shadow.radius = 2.5
    Object.assign(this.key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 80 })
    this.fill = new THREE.DirectionalLight(0xffffff, 0.6)
    this.fill.position.set(0.3, 0.5, 1)
    this.bolt = new THREE.PointLight(0xbfd4ff, 0, 60, 1.2)
    this.scene.add(this.key, this.key.target, this.fill, this.bolt)
    this.skyScene()

    this.dark = { value: 0 }
    this.veil = { value: 0 }
    const S = this.scene, add = (o) => { S.add(o); return o }
    this.planks = [0, 1, 2].map((i) => add(plank(i)))
    this.ropes = add(lashing())
    this.flag = add(flag())
    this.ink = new Ink()
    this.ball = add(ball()); this.bottle = add(bottle())
    const kit = {}
    this.gulls = Array.from({ length: 7 }, () => add(gull(kit)))
    this.plane = add(airliner(this.dark))
    this.ships = [add(yacht()), add(freighter(this.dark))]
    this.ghost = add(galleon(this.veil))
    this.kraken = add(new Kraken(this.dark))
    this.shot = add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshStandardMaterial({ color: 0x14181a, emissive: 0x1c7a5e, emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.4 })))

    // bob is drawn over the canvas; here he only casts his shadow and stands
    // in the mirror
    const round = new THREE.SphereGeometry(1, 32, 24)
    this.bob = add(new THREE.Group())
    const caster = new THREE.Mesh(round, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); caster.castShadow = true
    const image = new Kit().add(round, std({ color: 0xb4b4b4, roughness: 0.9 }, { wet: true, fade: { value: 0.72 } })).build(false).children[0]; image.layers.set(1)
    this.bob.add(caster, image)

    // smoke, mist and lamps are pictures that face the eye
    this.smoke = smokeTexture()
    this.puffs = Array.from({ length: 48 }, () => { const s = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smoke, transparent: true, depthWrite: false, opacity: 0 }))); s.visible = false; s.userData = { life: 0 }; return s })
    this.fog = add(new Fog())
    // halos round her stern lanterns, and moonlight that finds her sails
    this.halos = [-0.5, 0, 0.5].map((z) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smoke, color: 0xffb24a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.position.set(-3.85, z ? 2.72 : 2.95, z); s.scale.setScalar(1.15); this.ghost.add(s); return s })
    this.lamps = this.plane.userData.lamps.map(([x, y, z, c]) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smoke, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.position.set(x, y, z); this.plane.add(s); return s })
    this.trails = [1, -1].map((s) => add(this.trail(s)))

    const pos = new THREE.BufferAttribute(new Float32Array(DROPS * 3).fill(-9), 3), size = new THREE.BufferAttribute(new Float32Array(DROPS), 1)
    this.drops = { list: Array.from({ length: DROPS }, () => ({ life: 0 })), next: 0, pos, size }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('size', size)
    this.dropMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uCol: { value: new THREE.Color(1, 1, 1) }, uH: { value: 1 } },
      vertexShader: 'attribute float size; uniform float uH; varying float vS; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; vS = size; gl_PointSize = min(24.0, size * uH / max(0.5, -p.z)); }',
      fragmentShader: 'uniform vec3 uCol; varying float vS; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5 || vS <= 0.0) discard; gl_FragColor = vec4(uCol * (0.8 + 0.6 * smoothstep(0.30, 0.0, length(gl_PointCoord - vec2(0.38, 0.32)))), smoothstep(0.5, 0.25, d) * 0.85); }',
    })
    const pts = this.drips = add(new THREE.Points(g, this.dropMat)); pts.frustumCulled = false
    this.rain = add(new Rain())
    this.strokes = []
    this.ghost.visible = this.plane.visible = this.shot.visible = false
  }

  // what shiny things reflect, drawn from the hour's own colours
  skyScene() {
    this.pm = new THREE.PMREMGenerator(this.renderer)
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, s: { value: new THREE.Color() }, d: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: 'varying vec3 v; void main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 v; uniform vec3 a, b, c, s, d; void main() { vec3 n = normalize(v); vec3 k = mix(b, a, pow(clamp(n.y, 0.0, 1.0), 0.55)); k = mix(k, c, smoothstep(0.02, -0.10, n.y)); float m = max(dot(n, d), 0.0); k += s * (pow(m, 300.0) * 22.0 + pow(m, 14.0) * 0.5); gl_FragColor = vec4(k, 1.0); }',
    })
    this.sky = new THREE.Scene()
    this.sky.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), this.skyMat))
    this.envAt = -1
  }

  // a vapour trail: a long soft strip behind each engine
  trail(side) {
    const n = 40, g = new THREE.BufferGeometry(), p = [], a = [], ix = []
    for (let i = 0; i <= n; i++) for (const w of [-1, 0, 1]) { const u = i / n, wide = 0.12 + u * 1.5; p.push(-0.6 - u * 62, -0.93 + w * wide * 0.7, 2.55 * side + w * wide * 0.7); a.push(w === 0 ? Math.min(1, u * 9) * (1 - u) ** 1.4 : 0) }
    for (let i = 0; i < n; i++) for (const k of [0, 1]) { const q = i * 3 + k; ix.push(q, q + 3, q + 1, q + 1, q + 3, q + 4) }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(a, 1)); g.setIndex(ix)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uCol: { value: new THREE.Color() }, uO: { value: 0 } }, vertexShader: 'attribute float a; varying float v; void main() { v = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float v; uniform float uO; uniform vec3 uCol; void main() { gl_FragColor = vec4(uCol, v * uO); }' }))
    m.frustumCulled = false
    return m
  }

  // Shaders are compiled off to the side, but some browsers finish the work only
  // when one is first drawn with. All at once would freeze a phone for seconds,
  // so things arrive one by one, nearest first, each fading in. Their mirror
  // images need shaders of their own and follow, and the big ships come last.
  start(sky) {
    this.renderer.resetState()
    this.light(sky)
    this.lens(2)
    const float = [...this.planks, this.ball, this.bottle, this.ropes, this.flag], big = [this.ships[1], this.ghost, this.kraken]
    const rest = [this.ships[0], this.plane, ...this.gulls], lights = new Set([this.key, this.key.target, this.fill, this.bolt])
    const soft = this.scene.children.filter((o) => !lights.has(o) && ![...float, ...big, ...rest].includes(o))
    for (const o of [...soft, ...float, ...rest, ...big]) {
      o.userData.show = 0
      o.traverse((m) => { if (m.isMesh || m.isLine) m.onBeforeRender = () => { shared.uShow.value = o.userData.show * (o.userData.veil ?? 1) } })
    }
    this.unseen = new Set([...soft, ...float, ...rest, ...big]); this.unmirrored = new Set(this.unseen)
    const arrive = async () => {
      for (const o of float) await this.compile(o, this.eye, null, this.unseen)
      this.landed = true
      for (const o of [...rest, ...soft]) await this.compile(o, this.eye, null, this.unseen)
      for (const o of [...float, ...soft, ...rest]) await this.compile(o, this.under, this.mirror, this.unmirrored)
      for (const o of big) { await this.compile(o, this.under, this.mirror, this.unmirrored); await this.compile(o, this.eye, null, this.unseen) }
      this.ready = true
      for (const o of [this.ink.page, this.ink.warm]) { this.renderer.resetState(); this.renderer.compile(o, this.eye); this.renderer.resetState() }      // nothing waits for these
    }
    arrive().catch((e) => { if (!this.gone) console.warn('sea:', e.message) })
  }

  async compile(o, eye, target, waiting) {
    if (this.gone) throw new Error('left')
    const r = this.renderer
    r.resetState()
    r.setRenderTarget(target)
    const done = r.compileAsync(o, eye, this.scene)
    r.setRenderTarget(null)
    r.resetState()
    const t0 = performance.now()
    await done
    waiting.delete(o)
    if (performance.now() - t0 > 4) await new Promise((f) => { setTimeout(f, 34) })   // one new shader a frame
  }

  // draw without the things that are not ready
  paint(eye, waiting) {
    const out = [...waiting].filter((o) => o.visible)
    for (const o of out) o.visible = false
    this.renderer.render(this.scene, eye)
    for (const o of out) o.visible = true
  }

  lens(aspect) {
    const n = 0.1, f = 260, w = 0.5 * aspect * LENS * n
    this.eye.projectionMatrix.makePerspective(-w, w, (1 - HORIZON) * LENS * n, -HORIZON * LENS * n, n, f)
    this.eye.projectionMatrixInverse.copy(this.eye.projectionMatrix).invert()
    this.under.projectionMatrix.makeScale(-1, 1, 1).multiply(this.eye.projectionMatrix)
    this.under.projectionMatrixInverse.copy(this.under.projectionMatrix).invert()
  }

  light({ pal, sun, moon, wide, storm, flash, colors }) {
    const night = moon.on, k = 1 - storm * 0.82
    const at = night > 0.5 ? moon : sun
    const dir = new THREE.Vector3((at.x - 0.5) * wide * LENS * 1.1, Math.max(0.42, (at.y - HORIZON) * LENS * 1.5 + 0.25), -0.12).normalize()
    const up = Math.max(0, Math.min(1, (at.y - HORIZON + 0.08) / 0.2))
    this.key.position.copy(dir).multiplyScalar(40).add(this.key.target.position.set(0, 0, -11)); this.key.target.updateMatrixWorld()
    this.key.color.copy(night > 0.5 ? new THREE.Color(0.55, 0.68, 1) : srgb(pal.sun))
    this.key.intensity = (night > 0.5 ? 1.25 * night : 3.5 * sun.on) * up * k + flash * 2
    this.fill.color.copy(srgb(colors.haze)); this.fill.intensity = 0.9 * (1 - 0.4 * storm) + flash * 1.5
    this.scene.environmentIntensity = 1.15 + pal.night * 1.1
    this.dark.value = Math.max(pal.night, storm * 0.7)
    shared.uHaze.value = 0.0030 + storm * 0.010
    shared.uFoam.value.setRGB(...colors.lit)
    this.dropMat.uniforms.uCol.value.setRGB(...colors.lit)
    this.wide = wide; this.haze = srgb(colors.haze)
    this.level = 1 - 0.72 * pal.night - 0.35 * storm * (1 - pal.night) + flash * 0.4
    // the reflections follow, but not on every frame
    const now = performance.now(), sum = pal.zenith[0] + pal.haze[0] * 3 + pal.sun[1] * 2 + sun.x + moon.x + storm * 2
    if (this.envAt < 0 || (now - this.envAt > 180 && Math.abs(sum - this.envSum) > 0.02)) {
      const u = this.skyMat.uniforms
      u.a.value.copy(srgb(colors.zenith)); u.b.value.copy(srgb(colors.haze)); u.c.value.copy(srgb(colors.deep)); u.s.value.copy(this.key.color).multiplyScalar(up * k * (night > 0.5 ? 0.12 : 1)); u.d.value.copy(dir)
      const old = this.env
      this.env = this.pm.fromScene(this.sky, 0, 0.1, 100)
      this.scene.environment = this.env.texture
      old?.dispose()
      this.envAt = now; this.envSum = sum
    }
  }

  puff(x, y, z, { size = 1, vx = 0, vy = 0.5, life = 1.6, color = [1, 1, 1], opacity = 0.8 } = {}) {
    const s = this.puffs.reduce((a, b) => (a.userData.life <= b.userData.life ? a : b))
    s.position.set(x, y, -z); s.visible = true
    s.material.color.setRGB(...color.map((c) => c * (0.35 + 0.65 * this.level))); s.material.rotation = Math.random() * 6
    s.userData = { life, full: life, size, vx, vy, opacity }
  }

  splash(x, y, z, force) {
    const D = this.drops
    for (let i = 0, n = Math.min(70, 10 + force * 34 | 0); i < n; i++) {
      const o = D.list[D.next], a = Math.random() * 6.283, v = 0.25 + Math.random() * 0.75
      Object.assign(o, { x, y: y + 0.02, z: -z, vx: Math.cos(a) * v * 0.75 * force ** 0.5, vz: Math.sin(a) * v * 0.6 * force ** 0.5, vy: (1.2 + Math.random() * 2.1) * force ** 0.6, life: 1.5, floor: y - 0.03, size: 0.010 + Math.random() ** 2 * 0.026 })
      D.next = (D.next + 1) % DROPS
    }
  }

  // a stroke of lightning down to (x, y, z), with two branches
  strike(x, y, z, slant, high, thick = 1) {
    const jag = (a, b, rough) => {
      let pts = [a, b]
      for (let n = 0; n < 6; n++, rough *= 0.53) pts = pts.flatMap((p, i) => (i ? [pts[i - 1].clone().lerp(p, 0.5).add(new THREE.Vector3((Math.random() - 0.5) * rough, (Math.random() - 0.5) * rough * 0.35, (Math.random() - 0.5) * rough * 0.4)), p] : [p]))
      return pts
    }
    const end = new THREE.Vector3(x, y, -z), top = new THREE.Vector3(slant * z, high, -z)
    const main = jag(top, end, z * 0.17), limbs = [[main, 1]]
    for (const at of [0.22, 0.40, 0.62]) { const p = main[main.length * at | 0]; limbs.push([jag(p, p.clone().add(new THREE.Vector3((Math.random() < 0.5 ? -1 : 1) * z * (0.15 + Math.random() * 0.14), (end.y - p.y) * 0.55, -0.5)), z * 0.13), 0.5]) }
    const g = new THREE.Group()
    for (const [pts, w] of limbs) {
      const soft = pts.filter((_, n) => n % 6 === 0 || n === pts.length - 1)   // the glow follows the stroke without its kinks
      for (const [r, c, o, path, sides] of [[0.026, 0xffffff, 1, pts, 6], [0.11, 0xa9c2ff, 0.55, soft, 14], [0.42, 0x5b7dff, 0.30, soft, 18]]) {
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path, false, 'centripetal'), pts.length * 2, r * w * thick * z / 7, sides), sides > 6 ? glow(c, o) : new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })))
      }
    }
    g.traverse((m) => { if (m.material) m.userData.o = m.material.opacity })
    this.scene.add(g); this.strokes.push({ g, life: 0.55 })
    if (thick === 1) { this.bolt.position.set(x, y + 1.2, -z + 0.8); this.bolt.userData.life = 0.55 }
  }

  // poses come from the simulation (toys.js)
  pose(sim, dt, t, storm, bob) {
    const put = (o, b, s = 1) => { o.position.set(b.x, b.y, -b.z); o.rotation.set(b.pitch || 0, b.yaw || 0, b.roll || 0, 'YXZ'); o.scale.setScalar(s) }
    const m = sim.scale
    sim.planks.forEach((b, i) => put(this.planks[i], b.show, m))
    this.ropes.visible = sim.lash > 0.01
    if (this.ropes.visible) { put(this.ropes, sim.raft, m); this.ropes.scale.z *= 1.25 - 0.25 * sim.lash }
    this.flag.visible = !!sim.built && sim.rafted
    if (this.flag.visible) { const k = Math.min(1, (t - sim.built.at) / 0.7); put(this.flag, sim.raft, m); this.flag.scale.y *= k === 1 ? 1 : 1 - (1 - k) ** 3 * Math.cos(k * 9) }
    put(this.ball, sim.ball, m); this.ball.quaternion.copy(sim.ball.spin)
    put(this.bottle, sim.bottle, m); this.bottle.rotateZ(-0.62)
    this.bob.visible = !!bob
    if (bob) { this.bob.position.set(bob.x, bob.y, -bob.z); this.bob.scale.setScalar(bob.r) }

    sim.gulls.forEach((b, i) => {
      const g = this.gulls[i]
      g.visible = b.on
      if (!b.on) return
      put(g, b, m * b.size)
      // Down with the wing spread, up with the wrist folded and swept back; and
      // while it glides, the shallow M a gull holds.
      const f = b.work, sin = Math.sin(b.beat), rise = Math.max(0, Math.cos(b.beat - 0.35)), fall = Math.max(0, -Math.cos(b.beat - 0.35)), hold = 1 - f, trim = 0.05 * Math.sin(t * 1.7 + i * 3)
      g.position.y -= 0.05 * m * b.size * sin * f
      for (const w of g.userData.wings) {
        w.arm.rotation.set(-w.s * (0.13 * f + 0.55 * sin * f + (0.20 + trim * w.s) * hold), -w.s * (0.14 * rise * f - 0.05 * hold), 0.20 * Math.cos(b.beat) * f)
        w.hand.rotation.set(-w.s * ((0.20 * fall - 0.62 * rise) * f - 0.30 * hold), -w.s * ((0.10 + 0.55 * rise) * f + 0.30 * hold), 0)
      }
    })
    const p = sim.plane
    this.plane.visible = p.on
    this.trails.forEach((s) => { s.visible = p.on })
    if (p.on) {
      put(this.plane, p)
      for (const s of this.trails) { s.position.copy(this.plane.position); s.rotation.set(0, p.yaw, p.roll, 'YXZ'); s.material.uniforms.uO.value = 0.42 * this.level * (1 - storm); s.material.uniforms.uCol.value.setScalar(0.55 + 0.45 * this.level) }
      const beat = t % 1.1
      this.lamps.forEach((l, i) => { const on = i < 2 ? 0.8 : i === 2 ? (beat < 0.07 || (beat > 0.16 && beat < 0.22) ? 1 : 0) : (t + 0.5) % 1.1 < 0.1 ? 1 : 0; l.material.opacity = on * (0.25 + 0.75 * this.dark.value); l.scale.setScalar((i < 2 ? 1.0 : 2.2) * (0.6 + this.dark.value)) })
    }
    this.ships.forEach((g, i) => { g.visible = sim.ship.kind === i && sim.ship.on > 0.01; if (g.visible) { put(g, sim.ship); g.userData.veil = sim.ship.on } })
    const gh = sim.ghost, dry = Math.max(0, 1 - gh.sink * 2.4)      // fog, smoke and lamps go out as she is pulled under
    this.ghost.visible = gh.on > 0.01
    if (this.ghost.visible) {
      this.veil.value = gh.on * (0.90 + 0.05 * Math.sin(t * 1.3))
      put(this.ghost, gh, gh.size)
      this.halos.forEach((s, i) => { s.material.opacity = gh.on * dry * (0.55 + 0.12 * Math.sin(t * 9 + i * 7) * Math.sin(t * 5.3)) })
    }
    if (this.haze) this.fog.step(dt, t, storm, gh, gh.on * dry, sim.kraken.k === null ? 0 : sim.kraken.boil, this.level, this.haze)
    this.kraken.pose(sim.kraken.k, t, sim.kraken, sim.kraken.sink)
    // water streams off its arms, most of all while they are coming up
    if (this.kraken.visible && dt > 0) for (let i = 0, n = sim.kraken.k < 6 ? 5 : 2; i < n; i++) {
      const d = this.kraken.drip(), D = this.drops
      if (!d) continue
      Object.assign(D.list[D.next], { x: d.p.x, y: d.p.y, z: d.p.z, vx: d.vx + (Math.random() - 0.5) * 0.5, vy: d.vy, vz: d.vz, life: 2.2, floor: 0, size: 0.03 + Math.random() ** 2 * 0.07 })
      D.next = (D.next + 1) % DROPS
    }
    this.rain.step(dt, t, storm, this.wide || 2, this.tall || 500, this.dropMat.uniforms.uCol.value)
    this.shot.visible = !!sim.shot
    if (sim.shot) this.shot.position.set(sim.shot.x, sim.shot.y, -sim.shot.z)

    for (const s of this.puffs) {
      const d = s.userData
      if (d.life <= 0) continue
      d.life -= dt
      const k = 1 - Math.max(0, d.life) / d.full
      s.position.x += d.vx * dt * (1 - k * 0.7); s.position.y += d.vy * dt * (1 - k * 0.5)
      s.scale.setScalar(d.size * (0.35 + 1.5 * Math.sqrt(k))); s.material.opacity = d.opacity * Math.min(1, k * 12) * (1 - k) ** 1.3
      if (d.life <= 0) s.visible = false
    }
    const D = this.drops
    D.list.forEach((o, i) => {
      if (o.life <= 0) return
      o.life -= dt; o.vy -= 6 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt
      if (o.y < o.floor && o.vy < 0) o.life = 0
      D.pos.setXYZ(i, o.x, o.y, o.z); D.size.setX(i, o.life > 0 ? o.size : 0)
    })
    D.pos.needsUpdate = D.size.needsUpdate = true
    this.strokes = this.strokes.filter((s) => {
      s.life -= dt
      const k = Math.max(0, s.life / 0.55)
      s.g.traverse((o) => { if (o.material) o.material.opacity = o.userData.o * Math.min(1, k * 1.7) })
      if (s.life > 0) return true
      this.scene.remove(s.g); s.g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() })
      return false
    })
    this.bolt.userData.life = Math.max(0, (this.bolt.userData.life || 0) - dt)
    this.bolt.intensity = 60 * (this.bolt.userData.life / 0.55) ** 2
  }

  // before the sea is painted: shadows and the mirror image
  reflect(t, storm, aspect) {
    const r = this.renderer
    r.resetState()
    this.lens(aspect)
    shared.uT.value = t; shared.uStorm.value = storm; shared.uMirrored.value = 1
    r.shadowMap.needsUpdate = true
    r.setRenderTarget(this.mirror); r.setClearColor(0, 0); r.clear()
    const soft = [this.rain, this.drips, this.fog, ...this.puffs, ...this.lamps, ...this.halos]
    const was = soft.map((s) => s.visible); soft.forEach((s) => { s.visible = false })
    this.paint(this.under, this.unmirrored)
    soft.forEach((s, i) => { s.visible = was[i] })
    r.setRenderTarget(null)
    return r.properties.get(this.mirror.texture).__webglTexture
  }

  // after it: the things themselves
  draw(back, w, h) {
    const r = this.renderer
    r.resetState()
    this.back.sourceTexture = back
    shared.uCanvas.value.set(w, h); shared.uMirrored.value = 0
    this.dropMat.uniforms.uH.value = h / LENS; this.tall = h
    for (const o of this.scene.children) if (o.userData.show < 1 && !this.unseen.has(o)) o.userData.show = Math.min(1, o.userData.show + 0.04)
    r.setViewport(0, 0, w, h)
    r.clearDepth()
    this.paint(this.eye, this.unseen)
    r.resetState()
  }

  // an impact frame instead of the picture
  frame(look, at, w, h) {
    const r = this.renderer
    r.resetState(); r.setViewport(0, 0, w, h); r.clearDepth()
    this.ink.draw(r, this.scene, this.eye, new Set([this.ghost, this.kraken, this.ball, this.bottle, ...this.planks, ...this.strokes.map((s) => s.g)].filter((o) => !this.unseen.has(o))), look, at, w / h, HORIZON)
    r.resetState()
  }

  size(w, h) { this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false) }
  dispose() {
    this.gone = true
    this.scene.traverse((o) => { o.geometry?.dispose(); if (o.material) o.material.dispose() })
    this.ink.dispose(); this.env?.dispose(); this.pm.dispose(); this.mirror.dispose(); this.smoke.dispose(); this.renderer.dispose()
  }
}
