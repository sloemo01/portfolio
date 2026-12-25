// Building blocks. Everything is baked down to one mesh per material, and each
// vertex remembers where it was on its own part (loc), which the skins read.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const V = (x, y, z) => new THREE.Vector3(x, y, z)

// a grid of points, f(u, v) -> [x, y, z], both from 0 to 1
export function sheet(nu, nv, f) {
  const pos = [], uv = [], idx = []
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { pos.push(...f(i / nu, j / nv)); uv.push(i / nu, j / nv) }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// a round body along x through [x, centre y, radius y, radius z]
export function tube(st, seg = 28) {
  const g = sheet(st.length - 1, seg, (u, v) => {
    const [x, c, ry, rz] = st[Math.round(u * (st.length - 1))], a = v * Math.PI * 2
    return [x, c + Math.cos(a) * ry, Math.sin(a) * rz]
  })
  // the first and last column are the same place: share their normal
  const n = g.attributes.normal
  for (let i = 0; i < st.length; i++) {
    const a = i * (seg + 1), b = a + seg, m = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize()
    n.setXYZ(a, m.x, m.y, m.z); n.setXYZ(b, m.x, m.y, m.z)
  }
  return g
}

// a wing through stations { x (leading edge), y, z, chord, thick }
export function foil(st, seg = 20) {
  return sheet(st.length - 1, seg, (u, v) => {
    const s = st[Math.round(u * (st.length - 1))], a = v * Math.PI * 2
    const c = 0.5 - 0.5 * Math.cos(a)                                   // 0 at the nose, 1 at the tail
    const t = s.thick * 2.6 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4)
    return [s.x - c * s.chord, s.y + (a < Math.PI ? 1 : -1) * t * s.chord, s.z]
  })
}

// a ship's hull: beam(u), keel(u) and sheer(u) from stern to bow
export function hull({ len, beam, keel, sheer, full = 0.55, nu = 80, nv = 26 }) {
  const at = (u, s) => {                                                // s: -1 port rail, 0 keel, 1 starboard rail
    const a = Math.abs(s), b = beam(u), k = keel(u)
    return [(u - 0.5) * len + a * a * 0.05 * len * Math.max(0, u - 0.8) * 5, k + (sheer(u) - k) * a ** 1.25, Math.sign(s) * b * Math.sin(a * Math.PI / 2) ** full]
  }
  return { at, skin: sheet(nu, nv, (u, v) => at(u, v * 2 - 1)) }
}

export class Kit {
  constructor() { this.parts = new Map() }
  add(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], color) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone()
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
    g.setAttribute('loc', g.attributes.position.clone())
    g.setAttribute('locn', g.attributes.normal.clone())
    if (mat.vertexColors) {
      const c = new Float32Array(g.attributes.position.count * 3)
      for (let i = 0; i < c.length; i += 3) c.set(color, i)
      g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    }
    const s = Array.isArray(scale) ? scale : [scale, scale, scale]
    const m = new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), V(...s))
    g.applyMatrix4(m)
    if (m.determinant() < 0) {                                          // a mirrored part is inside out: turn its faces
      for (const a of Object.values(g.attributes)) {
        const n = a.itemSize, d = a.array
        for (let i = 0; i < d.length; i += n * 3) for (let k = 0; k < n; k++) { const x = d[i + n + k]; d[i + n + k] = d[i + n * 2 + k]; d[i + n * 2 + k] = x }
      }
    }
    if (!this.parts.has(mat)) this.parts.set(mat, [])
    this.parts.get(mat).push(g)
    return this
  }
  // a round bar from a to b
  bar(a, b, r0, r1, mat, seg = 8) {
    const d = V(...b).sub(V(...a)), g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1)
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()), e = new THREE.Euler().setFromQuaternion(q, 'YXZ')
    return this.add(g, mat, V(...a).addScaledVector(d, 0.5).toArray(), [e.x, e.y, e.z])
  }
  rail(points, r, mat, seg = 6, closed = false) {
    const c = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed)
    return this.add(new THREE.TubeGeometry(c, points.length * 4, r, seg, closed), mat)
  }
  build(shadow = true) {
    const out = new THREE.Group()
    for (const [mat, list] of this.parts) {
      const m = new THREE.Mesh(mergeGeometries(list), mat)
      m.castShadow = shadow && !mat.transparent; m.receiveShadow = shadow
      list.forEach((g) => g.dispose())
      out.add(m)
    }
    return out
  }
}

// rigging: thin lines, all in one go
export function lines(pairs, mat) {
  const pos = new Float32Array(pairs.flat(2)), g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('loc', new THREE.BufferAttribute(pos.slice(), 3))
  g.setAttribute('locn', new THREE.BufferAttribute(new Float32Array(pos.length), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2))
  return new THREE.LineSegments(g, mat)
}
