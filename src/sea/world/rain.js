// Rain as drops that are really there: each has its own place and distance, and
// is drawn as the streak it leaves while the eye blinks. Near ones are long and
// quick, far ones close up into a fine haze. Everything happens on the graphics
// card; the page only says how far the rain has fallen and been blown.
import * as THREE from 'three'
import { LENS, WAVES } from '../waves.js'

const DROPS = 3400, RINGS = 900

export class Rain extends THREE.Group {
  constructor() {
    super()
    const u = this.u = {
      uFall: { value: 0 }, uBlow: { value: 0 }, uVel: { value: new THREE.Vector2(-2, -8) }, uAspect: { value: 2 }, uH: { value: 500 }, uRain: { value: 0 },
      uCol: { value: new THREE.Color() }, uT: { value: 0 }, uStorm: { value: 0 },
    }
    const seeds = (n) => { const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return new THREE.InstancedBufferAttribute(a, 4) }
    const quad = (n) => {
      const g = new THREE.InstancedBufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3])
      g.setAttribute('seed', seeds(n)); g.instanceCount = n
      return g
    }
    const look = { transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u }
    this.streaks = new THREE.Mesh(quad(DROPS), new THREE.ShaderMaterial({
      ...look,
      vertexShader: `
        attribute vec4 seed; uniform float uFall, uBlow, uAspect, uH, uRain; uniform vec2 uVel; varying vec2 vC; varying float vA;
        void main() {
          float z = 1.7 + 27.0 * pow(seed.z, 1.25), own = 0.86 + 0.28 * seed.w;
          float wide = uAspect * ${LENS.toFixed(3)} * z + 3.0, tall = 1.6 + 0.6 * ${LENS.toFixed(3)} * z;
          vec2 at = vec2(mod(seed.x * wide + uBlow * own, wide) - wide * 0.5, mod(seed.y * tall - uFall * own, tall));
          vec2 along = normalize(uVel); float len = length(uVel) * own * 0.040;
          // never thinner than the screen can show: it gets fainter instead
          float px = z * ${LENS.toFixed(3)} / uH, w = max(0.0036, 0.62 * px);
          at += -along * len * position.y + vec2(-along.y, along.x) * w * position.x;
          vC = position.xy;
          vA = uRain * mix(0.62, 0.30, smoothstep(2.0, 14.0, z)) * pow(0.0036 / w, 0.42) * (0.55 + 0.45 * seed.w) * exp(-z * 0.030);
          gl_Position = projectionMatrix * viewMatrix * vec4(at, -z, 1.0);
        }`,
      // brightest just above the falling end
      fragmentShader: `
        uniform vec3 uCol; varying vec2 vC; varying float vA;
        void main() { float a = smoothstep(0.0, 0.10, vC.y) * pow(1.0 - vC.y, 1.3) * (1.0 - vC.x * vC.x); gl_FragColor = vec4(uCol, a * vA); }`,
    }))
    // where they land: a ring that widens, and a drop thrown up in the middle
    this.rings = new THREE.Mesh(quad(RINGS), new THREE.ShaderMaterial({
      ...look,
      vertexShader: `
        attribute vec4 seed; uniform float uAspect, uH, uRain, uT, uStorm; varying vec2 vC; varying float vK, vA, vF, vJ;
        ${WAVES}
        float rnd(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        void main() {
          float beat = uT * (1.5 + seed.w) + seed.x * 9.0, n = floor(beat);
          vK = fract(beat);
          float z = 1.9 + 11.0 * pow(rnd(vec2(n, seed.y * 91.0)), 1.5), x = (rnd(vec2(n + 7.0, seed.z * 77.0)) - 0.5) * (uAspect * ${LENS.toFixed(3)} * z + 0.5);
          float big = 0.45 + 0.75 * seed.w * seed.w, r = big * (0.022 + 0.085 * vK), h = 0.085 * big;
          vF = h / (r / sqrt(1.0 + z * z)); vJ = step(0.55, fract(seed.w * 7.3));      // a ring lies flat, so it looks as thin as the water does there
          vC = vec2(position.x, position.y);
          vec3 at = vec3(x + position.x * r, swell(vec2(x, z), length(vec3(x, z, 1.0)), uStorm) + 0.012 + (position.y - 0.25) * h, -z);
          vA = uRain * exp(-z * 0.12) * (0.35 + 0.65 * seed.w);
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uCol; varying vec2 vC; varying float vK, vA, vF, vJ;
        void main() {
          float flat_ = length(vec2(vC.x, (vC.y - 0.25) * vF));
          float ring = smoothstep(0.20, 0.0, abs(flat_ - 0.78)) * (1.0 - vK) * (1.0 - vK) * 0.62;
          float up = 0.25 + 0.72 * sin(vK * 3.1416) * step(vK, 0.98);
          float jet = smoothstep(0.13, 0.0, abs(vC.x) * (0.6 + 0.9 * vK)) * step(0.25, vC.y) * smoothstep(up, up - 0.22, vC.y) * (1.0 - vK);
          gl_FragColor = vec4(uCol, max(ring, jet * 0.42 * vJ) * vA);
        }`,
    }))
    for (const m of [this.streaks, this.rings]) { m.frustumCulled = false; m.renderOrder = 6; this.add(m) }
    this.visible = false
  }

  step(dt, t, storm, aspect, h, color) {
    const k = Math.max(0, Math.min(1, (storm - 0.52) / 0.42)), u = this.u
    this.visible = k > 0.01
    if (!this.visible) return
    // the wind leans on it in gusts
    const gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.83 + 1), vx = -(1.0 + 1.5 * k + 1.5 * gust * k), vy = -8.4
    u.uVel.value.set(vx, vy); u.uFall.value -= vy * dt; u.uBlow.value += vx * dt
    u.uRain.value = k; u.uAspect.value = aspect; u.uH.value = h; u.uT.value = t; u.uStorm.value = storm
    u.uCol.value.copy(color).lerp(new THREE.Color(1, 1, 1), 0.28)
    this.streaks.geometry.instanceCount = Math.round(DROPS * (0.25 + 0.75 * k) * Math.min(1, 0.45 + aspect * 0.3))
    this.rings.geometry.instanceCount = Math.round(RINGS * (0.3 + 0.7 * k) * Math.min(1, 0.35 + aspect * 0.35))
  }
}
