// The ghost ship's fog. It belongs to the sea, not to the ship: she gives it
// off, then the air has it, so it stays where it was left, drifts with the wind
// and thins out behind her. All the pieces are cut from one field of noise that
// hangs still in the world, which is what makes them one bank of fog instead of
// a row of soft balls.
import * as THREE from 'three'
import { WAVES } from '../waves.js'
import { NOISE } from './skins.js'

const N = 76, SMOKE = 22
const HOLES = [[-3.2, 1.7], [-1.9, 0.95], [-0.7, 1.1], [0.4, 0.95], [1.5, 1.1], [2.5, 1.35]]   // hatches and gun ports

export class Fog extends THREE.Mesh {
  constructor() {
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3])
    const at = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), as = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4)
    g.setAttribute('at', at); g.setAttribute('as', as); g.instanceCount = N
    super(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uStorm: { value: 0 }, uCol: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uShip: { value: new THREE.Vector2() }, uWind: { value: 0 } },
      vertexShader: `
        attribute vec4 at, as; varying vec2 vC; varying vec3 vW; varying float vA, vK;
        void main() { vC = position.xy; vA = as.z; vK = as.w; vec3 p = vec3(at.x + position.x * as.x, at.y + position.y * as.y, at.z); vW = vec3(p.xy, -p.z); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `
        uniform float uT, uStorm, uWind; uniform vec3 uCol, uGlow; uniform vec2 uShip; varying vec2 vC; varying vec3 vW; varying float vA, vK;
        ${NOISE}
        ${WAVES}
        void main() {
          float r = dot(vC, vC);
          if (r > 1.0 || vA < 0.004) discard;
          vec3 q = vec3(vW.x - uWind, vW.y, vW.z);
          // slow folds, and threads the wind pulls out of them
          float fold = f3(vec3(q.x * 0.34, q.y * 0.80 - uT * 0.05, q.z * 0.40 + uT * 0.05));
          float wisp = f3(vec3(q.x * 1.05 + fold * 2.2, q.y * 2.1 - uT * 0.13, q.z * 0.8 + uT * 0.08) + 7.0);
          float body = (1.0 - r) * (1.0 - r);
          float thick = smoothstep(0.20 + 0.20 * vK, 0.64 + 0.10 * vK, fold * 0.62 + wisp * 0.48 + body * 0.30 - 0.10) * smoothstep(0.0, 0.45, body);
          // fog lies on the water: thickest just over it, with no edge where they meet
          float up = vW.y - swell(vec2(vW.x, vW.z), 20.0, uStorm);
          float low = mix(exp(-max(up, 0.0) * 0.95), 1.0, vK) * smoothstep(-0.10, 0.22, up);
          float near = exp(-pow(length((vW.xz - uShip) * vec2(0.20, 0.30)), 2.0));
          vec3 col = uCol * (0.72 + 0.55 * wisp) + uGlow * near * (0.55 + 0.45 * exp(-max(up, 0.0) * 0.6));
          gl_FragColor = vec4(col, vA * thick * low);
        }`,
    }))
    this.frustumCulled = false; this.renderOrder = 4; this.visible = false      // over her hull, which is see-through itself
    this.bits = Array.from({ length: N }, (_, i) => ({ life: 0, smoke: i < SMOKE, wait: Math.random() * (i < SMOKE ? 7 : 9) }))
    this.cold = true; this.at = at; this.as = as
  }

  // on: how much of the ship is there; torn: how hard the water boils round her
  step(dt, t, storm, gh, on, torn, level, haze) {
    const u = this.material.uniforms, wind = 0.16 + 0.35 * storm, c = Math.cos(gh.yaw), s = Math.sin(gh.yaw), R = gh.size, lit = 0.42 + 0.58 * level
    u.uT.value = t; u.uStorm.value = storm; u.uWind.value += wind * dt; u.uShip.value.set(gh.x, gh.z)
    u.uCol.value.setRGB(0.48 * lit + haze.r * 0.3, 0.60 * lit + haze.g * 0.3, 0.74 * lit + haze.b * 0.3); u.uGlow.value.setRGB(0, 0.11, 0.09).multiplyScalar(on)
    let any = false
    this.bits.forEach((b, i) => {
      if (b.life <= 0) {
        b.wait -= this.cold ? 99 : dt
        if (on < 0.12 || torn > 0.3 || b.wait > 0) { this.as.setZ(i, 0); return }
        const h = b.smoke ? HOLES[i % HOLES.length] : null, x = (h ? h[0] : -5.0 + Math.random() * 9.6) * R, z = (h ? (i % 2 ? 0.7 : -0.6) : (Math.random() < 0.68 ? 1 : -1) * (0.9 + Math.random() * 1.5) * Math.sign(c || 1)) * R
        Object.assign(b, {
          x: gh.x + c * x - s * -z, z: gh.z + s * x + c * -z, y: h ? h[1] * R : 0.35 + Math.random() * 0.3, full: b.smoke ? 6 + Math.random() * 3 : 9 + Math.random() * 6,
          w: (b.smoke ? 0.7 : 2.6 + Math.random() * 2.4) * R, h: (b.smoke ? 0.7 : 0.95 + Math.random() * 0.75) * R, vx: (Math.random() - 0.5) * 0.12, a: b.smoke ? 0.9 : 0.7 + Math.random() * 0.25,
        })
        b.life = this.cold ? b.full * Math.random() : b.full; b.wait = Math.random() * 0.8
      }
      any = true
      b.life -= dt * (1 + 2.2 * torn)
      const k = 1 - Math.max(0, b.life) / b.full
      b.x += (wind + b.vx + (b.x - gh.x) * 0.25 * torn) * dt
      if (b.smoke) b.y += (0.62 - 0.40 * k) * dt
      const grow = b.smoke ? 0.7 + 3.0 * k ** 0.7 : 0.85 + 0.5 * k
      this.at.setXYZW(i, b.x, b.y + (b.smoke ? 0 : 0.35 * k), -b.z, 0)
      this.as.setXYZW(i, b.w * grow, b.h * grow, b.a * Math.min(1, k * (b.smoke ? 6 : 5)) * (1 - k) ** (b.smoke ? 1.2 : 0.8) * Math.max(0, 1 - 0.5 * torn), b.smoke ? 1 : 0)
    })
    this.cold = on < 0.12 && !any
    this.visible = any
    this.at.needsUpdate = this.as.needsUpdate = true
  }
}
