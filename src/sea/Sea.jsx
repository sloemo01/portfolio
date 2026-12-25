import { reflect } from './reflect.js'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Moon, Sun, X } from 'lucide-react'
import { cheer, knock, note } from '../sound.js'
import SplitFlapText from '../SplitFlapText.jsx'
import FloatingBob from './FloatingBob.jsx'
import Toys from './Toys.jsx'
import { OMEN } from './toys.js'
import { FRAG, VERT, FLOATS } from './shader.js'
import { HORIZON, LENS, project, swell, unproject } from './waves.js'
import { clockHour, moonAt, moonPhase, paletteAt, sunAt } from './palette.js'
import { makeWater } from './water.js'

const SEA_PIXELS = 520000    // the shader's cost is per pixel, so cap the pixels
const PIXELS = 2300000       // the models are cheap, and need sharp edges
const UNIFORMS = ['uRes', 'uT', 'uSun', 'uMoon', 'uDay', 'uPhase', 'uZenith', 'uHaze', 'uSunCol', 'uLit', 'uShade', 'uDeep', 'uShallow', 'uNight', 'uStorm', 'uFlash', 'uWater', 'uMirror', 'uFloatA', 'uFloatB', 'uFloatC', 'uLight', 'uBolt']

// the finished sea, enlarged onto the canvas
const COPY = `#version 300 es
precision highp float; uniform sampler2D uSea; uniform vec2 uSize; out vec4 c;
void main() { c = vec4(texture(uSea, gl_FragCoord.xy / uSize).rgb, 1.0); }`

const idle = () => new Promise((r) => { if (window.requestIdleCallback) requestIdleCallback(r, { timeout: 700 }); else setTimeout(r, 60) })
const wait = (ms) => new Promise((r) => { setTimeout(r, ms) })

// asking whether a shader is ready makes the page wait for it, so ask only once
// the browser says it is done
async function program(gl, frag) {
  const prog = gl.createProgram(), par = gl.getExtension('KHR_parallel_shader_compile')
  const parts = [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]].map(([type, src]) => {
    const sh = gl.createShader(type)
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    gl.attachShader(prog, sh)
    return sh
  })
  gl.linkProgram(prog)
  while (par && !gl.isContextLost() && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) await wait(12)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(parts.map((sh) => gl.getShaderInfoLog(sh)).join(' ') || 'shader error')
  return prog
}

async function build(gl) {
  const [prog, copy] = await Promise.all([program(gl, FRAG), program(gl, COPY)]), u = { prog, copy }
  gl.useProgram(prog)
  for (const n of UNIFORMS) u[n] = gl.getUniformLocation(prog, n)
  gl.uniform1i(u.uWater, 0)
  gl.uniform1i(u.uMirror, 1)
  gl.uniform1f(u.uPhase, moonPhase())
  gl.useProgram(copy)
  gl.uniform1i(gl.getUniformLocation(copy, 'uSea'), 0)
  u.uSize = gl.getUniformLocation(copy, 'uSize')
  // the sea is painted small, into a picture of its own
  u.sea = texture(gl); u.fbo = gl.createFramebuffer()
  u.empty = texture(gl); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  return u
}

function texture(gl) {
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  return tex
}

// the ripples' texture: half floats, which every WebGL2 device can smooth
function pool(gl, water) {
  const tex = texture(gl)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, water.cols, water.rows, 0, gl.RGBA, gl.FLOAT, water.data)
  return tex
}

function FlapClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  const text = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
  return (
    <SplitFlapText
      text={text} charset="numeric" flipsPerChar={6} flipDuration={0.09} stagger={0.03}
      cycleDelay={100000} tileColor="#0d1b24" textColor="#eef6f9" tileRadius={5} gap={3}
      fontSize={16} padTo={8} loop={false}
    />
  )
}

// The Kraken's score, on its own clock: when the picture is hit, how hard, and
// what the sky does. 'mast': lightning strikes the ship. 'back': behind it all.
const CUES = [
  [-3.3, 0.12], [-1.6, 0.22], [0.2, 0.35], [1.4, 0.95, 'back'], [2.1, 0.55], [2.7, 0.5],
  [5.2, 0.9, 'mast'], [7.4, 0.75, 'back'], [8.6, 0.5], [9.7, 0.7], [10.7, 1.15, 'back'], [11.6, 1.5, 'ink'], [12.6, 0.7], [15.0, 0.4],
]
const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// the slider runs from dawn (5:00) through the day to the end of the night
const toSlider = (h) => Math.round(((h - 5 + 24) % 24) * 60)

const urlHour = () => {
  const v = parseFloat(new URLSearchParams(window.location.search).get('t'))
  return Number.isFinite(v) ? Math.min(23.99, Math.max(0, v)) : null
}

const isNight = (h) => h > 20.2 || h < 5.2

// The sea band: canvas, what floats on it, the clock and the day slider.
// Imperative handle: splash(), setHour(hour | null), setStorm(0..1), throwBob().
// Rough water: bob would like something to stand on. Three pips fill up as the
// planks come in; it goes away by itself, or when it's told to.
const ASKS = ['Bob is getting seasick. Drag or tap a plank to build him a raft', 'One plank in. Two to go', 'Last plank. Hold on, bob']
const SHORT = ['Build Bob a raft', 'Two to go', 'Last one']
function RaftAsk({ state, onClose }) {
  if (!state) return null
  const won = state.startsWith('won'), n = won ? 3 : +state, secs = state.slice(4)
  return (
    <div className={`raft-ask${won ? ' is-won' : ''}`} role="status">
      <span className="pips" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={i < n ? 'is-in' : ''} />)}</span>
      <span className="long" key={`l${state}`}>{won ? `Raft built in ${secs} seconds. Bob owes you one` : ASKS[n]}</span>
      <span className="short" key={`s${state}`}>{won ? `Built in ${secs}s!` : SHORT[n]}</span>
      {won ? null : <button type="button" data-quiet onClick={onClose} aria-label="Bob can swim, hide this"><X size={13} /></button>}
    </div>
  )
}

const Sea = forwardRef(function Sea({ bobProps, afloat, rough, quest, onLive, onBottle }, ref) {
  const stageRef = useRef(null)
  const canvasRef = useRef(null)
  const sliderRef = useRef(null)
  const bobRef = useRef(null)
  const things = useRef(null)
  const [live, setLive] = useState(() => urlHour() === null)
  const [failed, setFailed] = useState(false)
  const [raftState, setRaftState] = useState('')
  const onQuest = useRef((state) => {
    if (state.startsWith('won')) cheer(); else if (+state > 0) knock(+state * 2 - 2)
    setRaftState(state)
  }).current
  // once the sea has got rough, and never while there's a raft already
  useEffect(() => {
    if (!quest) return
    const t = setInterval(() => { if (things.current && S.world?.landed) { clearInterval(t); things.current.quest(true) } }, 1300)
    return () => { clearInterval(t); things.current?.quest(false) }
  }, [quest])
  const won = raftState.startsWith('won')
  useEffect(() => { if (won) { const t = setTimeout(() => setRaftState(''), 6500); return () => clearTimeout(t) } }, [won])

  // everything the frame loop reads; React never re-renders for these
  const S = useRef({
    hour: urlHour() ?? clockHour(), target: urlHour(), storm: 0, stormTo: 0, flash: 0, nextFar: 0, nextHit: 0,
    water: makeWater(), t: 0, w: 1, h: 1,
  }).current

  // stir the water at a point of the stage; r is on the water, not on screen
  const ripple = (x, y, amount, r, froth) => S.water.push(x / S.h, HORIZON - (1 - y / S.h), amount, r, froth)

  useImperativeHandle(ref, () => ({
    splash: (strength = 2) => {
      const p = bobRef.current?.position()
      if (p) ripple(p.x, p.y, strength * 0.02, 0.16)
    },
    setHour: (h) => { S.target = h; setLive(h === null) },
    setStorm: (v) => { S.stormTo = v },
    throwBob: () => bobRef.current?.hop(),
    kraken: () => things.current?.summon(),
  }), [])

  useEffect(() => {
    const stage = stageRef.current
    const canvas = canvasRef.current
    let gl = null
    let u = null
    let tex = null
    let raf = 0
    let last = performance.now()
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    try {
      gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, stencil: false })
    } catch (e) { console.warn('sea:', e.message); gl = null }
    if (!gl) setFailed(true)

    // First the sea alone. The models come once the page has been drawn, so
    // they never take a moment from the intro.
    let gone = false
    const start = async () => {
      try { const made = await build(gl); if (gone) return; u = made; tex = null; resize() } catch (e) { console.warn('sea:', e.message); if (!gone) setFailed(true); return }
      try {
        const load = import('./world/World.js')
        if (window.__bdsIntro) await new Promise((r) => { window.addEventListener('bds:intro-done', r, { once: true }); setTimeout(r, 12000) })
        const { World } = await load
        await idle()
        if (gone || gl.isContextLost()) return
        const world = new World(canvas, gl)
        world.start(mood())
        S.world = world
        if (import.meta.env.DEV) window.__sea = { S, toys: things.current.S, samples: gl.getParameter(gl.SAMPLES) }
        resize()
      } catch (e) { console.warn('sea:', e.message) }
    }

    const resize = () => {
      S.w = stage.clientWidth || 1
      S.h = stage.clientHeight || 1
      const area = S.w * S.h, dpr = window.devicePixelRatio || 1
      const sharp = Math.min(dpr, 3, Math.sqrt(PIXELS / area)), soft = Math.min(dpr, 1.5, Math.sqrt(SEA_PIXELS / area))
      const cw = Math.max(1, Math.round(S.w * sharp)), ch = Math.max(1, Math.round(S.h * sharp))
      if (S.world) S.world.size(cw, ch)
      else { canvas.width = cw; canvas.height = ch }
      S.sw = Math.max(1, Math.round(S.w * soft)); S.sh = Math.max(1, Math.round(S.h * soft))
      const fresh = S.water.resize(S.w / S.h)
      if (!u || gl.isContextLost()) return
      gl.bindTexture(gl.TEXTURE_2D, u.sea)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S.sw, S.sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, u.fbo)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, u.sea, 0)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      if (fresh || !tex) { gl.deleteTexture(tex); tex = pool(gl, S.water) }
    }

    const fa = new Float32Array(FLOATS * 4), fb = new Float32Array(FLOATS * 4), fc = new Float32Array(FLOATS * 2)
    const bolt = { x: 0, y: 0, z: 0 }
    let struck = -1e6, lit = -1e6, glare = 1, soot = 0, impact = ''
    let stirred = false
    // bob is drawn over the canvas, but he has a place on the water
    const bobZ = () => 1 / (LENS * Math.min(HORIZON * 0.40, 58 / S.h))
    const level = (px) => { const z = bobZ(), x = unproject(px, z, S.w, S.h); return project(x, swell(x, z, S.t, S.storm), z, S.w, S.h).y }
    const bobInWorld = (raft) => {
      const b = bobRef.current?.position()
      if (!b) return null
      const z = b.aboard && raft ? raft.z : bobZ()
      return { x: unproject(b.x, z, S.w, S.h), y: 1 + (1 - HORIZON - b.cy / S.h) * LENS * z, z, r: b.r / S.h * LENS * z }
    }
    // the hour's light and colours, for the sea and for the models
    const mood = () => {
      const pal = paletteAt(S.hour), k = S.storm ** 1.4, day = 1 - pal.night * 0.75
      // a storm pulls every colour toward slate
      const dim = (c, r, g, b, f) => c.map((v, i) => v + ([r, g, b][i] * day - v) * k * f)
      return {
        pal, sun: sunAt(S.hour, HORIZON), moon: moonAt(S.hour, HORIZON), wide: S.w / S.h, storm: S.storm, flash: S.flash,
        colors: {
          zenith: dim(pal.zenith, 0.11, 0.14, 0.19, 0.92), haze: dim(pal.haze, 0.34, 0.39, 0.43, 0.88),
          lit: dim(pal.lit, 0.40, 0.44, 0.49, 0.9), shade: dim(pal.shade, 0.10, 0.12, 0.16, 0.94),
          deep: dim(pal.deep, 0.025, 0.07, 0.10, 0.85), shallow: dim(pal.shallow, 0.13, 0.25, 0.28, 0.85),
        },
      }
    }
    const draw = () => {
      if (!u || gl.isContextLost()) return
      if (S.ink && S.world?.ready) { gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); S.world.frame(S.ink, S.inkAt, canvas.width, canvas.height); return }
      const now = mood(), { pal, sun, moon, wide, colors } = now
      let mirror = null
      if (S.world) {
        S.world.light(now)
        mirror = S.world.reflect(S.t, S.storm, wide)
      }
      gl.bindVertexArray(null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, u.fbo)
      gl.viewport(0, 0, S.sw, S.sh)
      for (const k of [gl.DEPTH_TEST, gl.BLEND, gl.CULL_FACE, gl.SCISSOR_TEST, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(k)
      gl.colorMask(true, true, true, true)
      gl.useProgram(u.prog)
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mirror || u.empty)
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex)
      if (stirred) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, S.water.cols, S.water.rows, gl.RGBA, gl.FLOAT, S.water.data)
      stirred = false
      gl.uniform2f(u.uRes, S.sw, S.sh)
      gl.uniform1f(u.uT, S.t)
      gl.uniform2f(u.uSun, sun.x * wide, sun.y)
      gl.uniform2f(u.uMoon, moon.x * wide, moon.y)
      gl.uniform1f(u.uDay, sun.on)
      gl.uniform3fv(u.uZenith, colors.zenith)
      gl.uniform3fv(u.uHaze, colors.haze)
      gl.uniform3fv(u.uSunCol, pal.sun)
      gl.uniform3fv(u.uLit, colors.lit)
      gl.uniform3fv(u.uShade, colors.shade)
      gl.uniform3fv(u.uDeep, colors.deep)
      gl.uniform3fv(u.uShallow, colors.shallow)
      gl.uniform1f(u.uNight, moon.on)
      gl.uniform1f(u.uStorm, S.storm)
      gl.uniform1f(u.uFlash, S.flash)
      const raft = things.current.raft(), b = bobRef.current?.position(), at = b && bobInWorld(raft)
      const under = at ? at.y - at.r - swell(at.x, at.z, S.t, S.storm) : 0
      const list = [
        at && !b.aboard ? { x: at.x, z: at.z, hl: at.r * 0.92, hw: at.r * 0.92, c: 1, s: 0, low: Math.max(0, under), top: Math.max(0, under) + at.r * 1.4, round: at.r * 0.92, on: under > 0 ? 0.9 : b.wet } : null,
        ...(S.world?.landed ? things.current.floats() : []),
      ]
      for (let i = 0; i < FLOATS; i++) {
        const f = list[i]
        fa.set(f ? [f.x, f.z, f.hl, f.hw] : [0, 0, 0, 0], i * 4)
        fb.set(f ? [f.c, f.s, f.low, f.top] : [0, 0, 0, 0], i * 4)
        fc.set(f ? [f.round, f.on] : [0, 0], i * 2)
      }
      gl.uniform4fv(u.uFloatA, fa); gl.uniform4fv(u.uFloatB, fb); gl.uniform2fv(u.uFloatC, fc)
      // the sun and the moon stand in front of us, so shadows fall toward us
      const lamp = moon.on > 0.5 ? moon : sun, high = Math.max(0.35, (lamp.y - HORIZON) * 2.6)
      gl.uniform3f(u.uLight, -(lamp.x - 0.5) * wide * 0.8 / high, -0.55 / high, (moon.on > 0.5 ? 0.75 * moon.on : sun.on) * (1 - 0.55 * S.storm))
      gl.uniform3f(u.uBolt, bolt.x, bolt.y, bolt.z)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.useProgram(u.copy)
      gl.uniform2f(u.uSize, canvas.width, canvas.height)
      gl.bindTexture(gl.TEXTURE_2D, u.sea)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      S.world?.draw(u.sea, canvas.width, canvas.height)
    }

    // The impact frames: one drawn as a negative, one in hard black and white,
    // then the picture shakes itself loose. Two flashes at most, seconds apart.
    let jolt = 0, quake = 0, slam = 0, seen = null, ink = -1e6
    const card = stage.closest('.card'), dread = stage.querySelector('.dread')
    const aim = (x, z) => { bolt.x = S.w / S.h / 2 + x / (LENS * z) + (Math.random() - 0.5) * 0.16; bolt.y = 0.95 }
    const share = (x, y, z) => { const p = project(x, y, z, S.w, S.h); return { x: p.x / S.w, y: p.y / S.h } }
    // the beast's blows: black page, white page, red page, a twelfth, a twentieth, a twelfth of a second
    const page = (now) => { const s = (now - ink) / 1000; return s < 0 || s > 0.215 ? 0 : s < 0.085 ? 1 : s < 0.135 ? 2 : 3 }
    const hit3 = (since) => {
      const next = since < 0.055 ? 'negative' : since < 0.115 ? 'ink' : ''
      if (next !== impact) { impact = next; if (next) stage.dataset.impact = next; else delete stage.dataset.impact }
      jolt = since < 0.6 ? Math.exp(-since * 7) : 0
    }
    // The camera: it jumps when he is struck, and while the Kraken is up it
    // leans in on the ship and shakes. On the hardest hits the whole window does.
    const camera = (now, dt) => {
      const K = things.current.S.kraken, k = still ? null : K.k
      if (k !== null) {
        const was = seen ?? OMEN - 1
        for (const [at, force, sky] of CUES) {
          if (!(was < at && k >= at)) continue
          quake = Math.max(quake, force)
          if (force > 0.85) slam = Math.max(slam, force)
          const to = (K.x + (Math.random() - 0.5) * 6)
          if (sky === 'mast') { S.flash = 0.7; lit = now; glare = 1; aim(K.x, K.z); S.inkAt = share(K.x, 6.2 * K.size / 1.55, K.z); S.world?.strike(K.x - 0.3, 9.6 * K.size / 1.55, K.z - 0.3, bolt.x * LENS - S.w / S.h / 2 * LENS, 1 + (bolt.y - HORIZON) * LENS * K.z, 0.7); ink = now }
          if (sky === 'back') { S.flash = 0.5; lit = now; glare = 1; aim(to * 1.5, 38); S.world?.strike(to * 1.7, 0, 38, bolt.x * LENS - S.w / S.h / 2 * LENS, 1 + (bolt.y - HORIZON) * LENS * 38, 0.5) }
          if (sky === 'ink') { S.flash = 0.5; ink = now; S.inkAt = share(K.x, 1.6, K.z) }
        }
        S.omen = ramp(OMEN, 0.6, k) * (1 - ramp(13.6, 17, k))
        const p = project(K.x, 2.4, K.z, S.w, S.h)
        stage.style.transformOrigin = `${p.x.toFixed(0)}px ${p.y.toFixed(0)}px`
        dread.style.setProperty('--at', `${p.x.toFixed(0)}px ${p.y.toFixed(0)}px`)
      } else S.omen = (S.omen || 0) * Math.exp(-dt * 3)
      seen = k
      quake *= Math.exp(-dt * 2.4); slam *= Math.exp(-dt * 4.2)
      S.ink = page(now)
      if (S.ink !== (S.inkWas || 0)) { S.inkWas = S.ink; if (S.ink) stage.dataset.ink = S.ink; else { delete stage.dataset.ink; quake = Math.max(quake, 1.7); slam = Math.max(slam, 1.3) } }
      const q = now / 1000, rumble = k === null ? 0 : 0.13 * ramp(OMEN, 1, k) * (1 - ramp(12.5, 15.5, k)), big = Math.min(13, S.h * 0.034) * (quake + rumble)
      const wave = (a, b) => 0.62 * Math.sin(q * a) + 0.38 * Math.sin(q * b + 1.7)
      const x = Math.sin((now - struck) * 0.088) * 9 * jolt + wave(51, 83) * big, y = Math.cos((now - struck) * 0.071) * 7 * jolt + wave(58, 97) * big * 0.8
      const zoom = 1 + Math.max(0.045, 20 / S.h) * jolt + 0.13 * S.omen ** 2 + big * 2.2 / Math.min(S.w, S.h)
      if (S.ink) { const n = S.ink; stage.style.transform = `translate(${[0, 5, -8, 3][n]}px, ${[0, -4, 5, 0][n]}px) scale(${[0, 1.30, 1.42, 1.22][n]}) rotate(${[0, -2.2, 1.6, -0.8][n]}deg)`; return }      // each page is framed anew
      const calm = zoom < 1.0008 && Math.abs(x) + Math.abs(y) < 0.05
      stage.style.transform = calm ? '' : `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${zoom.toFixed(4)}) rotate(${(wave(37, 61) * big * 0.035).toFixed(3)}deg)`
      if (calm && stage.style.transformOrigin) stage.style.transformOrigin = ''
      dread.style.opacity = S.omen.toFixed(2)
      if (card) card.style.translate = slam > 0.04 ? `${(wave(47, 79) * 5 * slam).toFixed(1)}px ${(wave(55, 91) * 5 * slam).toFixed(1)}px` : ''
    }
    // Most lightning is far off: a stroke on the horizon, or only a cloud lit up
    // from inside. Bob is hit once when the storm has built up, then rarely.
    const thunder = () => {
      const wide = S.w / S.h, z = 32 + Math.random() * 34, at = (0.08 + 0.84 * Math.random()) * wide
      const inside = Math.random() < 0.4
      bolt.x = at; bolt.y = inside ? 0.62 + Math.random() * 0.26 : 0.80 + Math.random() * 0.12
      lit = performance.now(); glare = inside ? 0.75 : 0.6
      S.flash = 0.16
      if (!inside) S.world?.strike((at - wide / 2) * LENS * z, 0, z, (at - wide / 2) * LENS + (Math.random() - 0.5) * 0.12, 1 + (bolt.y - HORIZON) * LENS * z, 0.34)
    }
    const frame = (now) => {
      const real = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      // a strike stops time for a moment
      const since = (now - struck) / 1000, froze = since < 0.13
      const blow = (now - ink) / 1000
      const dt = froze || page(now) ? 0 : blow < 0.75 ? real * (0.18 + 0.82 * ramp(0.25, 0.75, blow)) : real      // and it comes out of it in slow motion
      S.t += dt * (1 + S.storm * 0.55)
      hit3(since)
      // hours glide the short way round the clock
      const goal = S.target ?? clockHour()
      let gap = ((goal - S.hour + 36) % 24) - 12
      S.hour = (S.hour + gap * (1 - Math.exp(-dt * 2.6)) + 24) % 24
      S.storm += (Math.max(S.stormTo, 0.92 * (S.omen || 0)) - S.storm) * (1 - Math.exp(-dt * 1.5))
      S.flash *= Math.exp(-dt * 7)
      const dark = (now - lit) / 1000
      // a cloud flickers a couple of times after its stroke
      bolt.z = dark < 0.9 ? glare * Math.max(0, Math.exp(-dark * 4) * (0.65 + 0.35 * Math.sin(dark * 46))) : 0
      if (S.stormTo > 0.9 && S.storm > 0.72 && !still) {
        if (!S.nextFar) { S.nextFar = S.t + 4; S.nextHit = Math.max(S.nextHit, S.t + 14) }
        const b = bobRef.current?.position()
        // not while he is still dropping in: he has to lie in the water first
        S.settled = b?.up && (b.aboard || Math.abs(b.cy - b.y) < b.r * 0.8) ? (S.settled || 0) + dt : 0
        if (S.t > S.nextHit && S.settled > 0.7) {
          S.nextHit = S.t + 130 + Math.random() * 90; S.nextFar = S.t + 16 + Math.random() * 16
          S.flash = 0.7
          const at = bobInWorld(things.current.raft())
          // out of the cloud right above him
          bolt.x = b.x / S.h + (Math.random() - 0.5) * 0.10; bolt.y = 0.97
          S.world?.strike(at.x, at.y + at.r * 0.9, at.z, (bolt.x - S.w / S.h / 2) * LENS, 1 + (bolt.y - HORIZON) * LENS * at.z)
          stage.style.setProperty('--hit-x', `${b.x}px`); stage.style.setProperty('--hit-y', `${b.cy}px`)
          struck = lit = now; glare = 1
          hit3(0)
          bobRef.current.shock()
          ripple(b.x, b.y, 0.09, 0.3, 1)
        } else if (S.t > S.nextFar) { S.nextFar = S.t + 14 + Math.random() * 20; thunder() }
      } else if (S.stormTo < 0.9) S.nextFar = 0
      // he smokes for a while after
      if (since > 0.7 && since < 3.6 && now > soot) {
        soot = now + 130 + since * 60
        const at = bobInWorld(things.current.raft())
        if (at) S.world?.puff(at.x + (Math.random() - 0.5) * at.r, at.y + at.r * 0.85, at.z, { size: at.r * (0.9 + Math.random() * 0.6), vx: 0.16, vy: 0.55, life: 1.7, color: [0.52, 0.53, 0.56], opacity: 0.62 * (1 - since / 4.2) })
      }
      const sl = sliderRef.current
      if (sl && document.activeElement !== sl) sl.value = toSlider(S.hour)
      const night = isNight(S.hour)
      if (night !== S.night) {
        S.night = night
        if (night) bobRef.current?.bed()          // straight to sleep
      }
      const hit = things.current.step(dt, S.t, S.storm, S.w, S.h, night, bobInWorld(things.current.raft()))
      if (hit) bobRef.current.bump(hit.hit, hit.from)
      camera(now, dt)
      const terror = things.current.terror()
      if (terror) bobRef.current?.watch(terror.x, terror.y)
      const raft = things.current.raft()
      bobRef.current?.step(dt, S.t, S.storm, S.w, S.h, S.world ? raft : null, level)
      S.world?.pose(things.current.S, dt, S.t, S.storm, bobInWorld(raft))
      if (S.water.step(dt)) stirred = true
      draw()
      reflect(canvas)
      if (!still) raf = requestAnimationFrame(frame)
    }

    resize()
    if (gl) start()
    // resizing a canvas clears it, so paint again before the browser does
    const ro = new ResizeObserver(() => { resize(); if (still) frame(performance.now()); else draw() })
    ro.observe(stage)
    raf = requestAnimationFrame(frame)
    const stillTimer = still ? setInterval(() => frame(performance.now()), 400) : 0

    const onLost = (e) => { e.preventDefault(); S.world?.dispose(); S.world = null; u = null }
    const onRestored = () => start()
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    return () => {
      gone = true
      S.world?.dispose(); S.world = null
      cancelAnimationFrame(raf)
      if (card) card.style.translate = ''
      clearInterval(stillTimer)
      ro.disconnect()
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
    }
  }, [])

  // The cursor leaves a light wake. Held down it is a hand in the water: the
  // faster it goes, the higher the waves and the whiter the foam behind it.
  const hand = useRef({ x: 0, y: 0, at: 0, held: false }).current
  const local = (e) => {
    const r = stageRef.current.getBoundingClientRect(), k = S.w / r.width
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }
  }
  const onMove = (e) => {
    if (e.pointerType === 'touch' && !hand.held) return
    const p = local(e), now = performance.now()
    const dx = p.x - hand.x, dy = p.y - hand.y, far = Math.hypot(dx, dy)
    if (far < 5) return
    const speed = Math.min(1, far / Math.max(8, now - hand.at) / 1.6)       // px per ms
    if (now - hand.at < 120) {
      const steps = Math.min(24, Math.ceil(far / 7))
      for (let i = 1; i <= steps; i++) {
        const x = hand.x + dx * i / steps, y = hand.y + dy * i / steps
        if (hand.held) ripple(x, y, 0.016 + 0.040 * speed, 0.15, 0.14 + 0.6 * speed * speed)
        else ripple(x, y, 0.006 + 0.012 * speed, 0.11)
      }
    }
    Object.assign(hand, p, { at: now })
  }
  const onDown = (e) => {
    const p = local(e)
    Object.assign(hand, p, { at: performance.now(), held: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    if (p.y > S.h * (1 - HORIZON)) ripple(p.x, p.y, 0.075, 0.17, 0.35)
  }
  const onUp = () => { hand.held = false }

  return (
    <div className={`sea${failed ? ' is-flat' : ''}`}>
      <div className="sea-stage" ref={stageRef} onPointerMove={onMove} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onUp}>
        <canvas ref={canvasRef} className="sea-canvas" aria-hidden="true" />
        <Toys ref={things} onRipple={ripple} onOpen={onBottle} onHit={(v, from) => bobRef.current?.bump(v, from)} onQuest={onQuest} fx={() => (S.world?.landed ? S.world : null)} />
        <FloatingBob ref={bobRef} afloat={afloat} onRipple={ripple} night={() => isNight(S.hour)} {...bobProps} />
        <i className="dread" aria-hidden="true" />
        <i className="impact" aria-hidden="true" />
      </div>
      <div className="sea-ui">
        <FlapClock />
        <RaftAsk state={raftState} onClose={() => things.current.quest(false)} />
        {/* rough weather hides the sun and the moon, so there is no day to
            slide through: only the way back is left */}
        <div className={`day-slider${rough ? ' is-shut' : ''}`}>
          <button
            type="button"
            className={`day-live${live && !rough ? ' is-live' : ''}`}
            onClick={() => { S.target = null; setLive(true); onLive() }}
            aria-pressed={live && !rough}
            title={rough ? 'Back to calm water and your local time' : 'Follow your local time'}
          >LIVE</button>
          <span className="day-range" inert={rough ? '' : undefined}><span>
            <Sun className="day-label" size={13} strokeWidth={1.75} aria-hidden="true" />
            <input
              ref={sliderRef} type="range" min="0" max="1439" step="1"
              defaultValue={toSlider(S.hour)}
              aria-label="Time of day over the sea, from dawn to night"
              onInput={(e) => {
                const was = Math.floor(S.hour), h = (Number(e.target.value) / 60 + 5) % 24
                // a note for every hour it passes, highest at noon
                if (Math.floor(h) !== was) note(Math.round(10 - Math.abs(h - 12) * 0.8), 'marimba', { emphasis: 'subtle' })
                S.target = S.hour = h
                setLive(false)
              }}
              onPointerUp={(e) => e.target.blur()}
            />
            <Moon className="day-label" size={13} strokeWidth={1.75} aria-hidden="true" />
          </span></span>
        </div>
      </div>
    </div>
  )
})

export default Sea
