// Real ripples: the wave equation on a small grid that lies over the water as
// you see it. A row further away is seen from flatter, so its waves are slower
// on screen, and slower still in depth. That alone turns circles into the
// ellipses they should be. The shader gets the slopes, and foam, as a texture.
import { HORIZON, LENS } from './waves.js'

const ROWS = 96, STEP = 1 / 120, SPEED = 1.05

export function makeWater() {
  let nx = 0, h, v, foam, data, sx, sy, owed = 0, busy = 0, aspect = 1
  const dy = HORIZON / ROWS
  const size = (a) => {
    const want = Math.max(64, Math.min(320, Math.round(a * 110)))
    aspect = a
    if (want === nx) return false
    nx = want
    h = new Float32Array(nx * ROWS); v = new Float32Array(nx * ROWS); foam = new Float32Array(nx * ROWS)
    data = new Float32Array(nx * ROWS * 4)
    return true
  }
  const measure = () => {
    const dx = aspect / nx
    sx = new Float32Array(ROWS); sy = new Float32Array(ROWS)
    for (let j = 0; j < ROWS; j++) {
      const d = (j + 0.5) * dy
      sx[j] = Math.min(0.66, SPEED * d * STEP / dx) ** 2
      sy[j] = Math.min(0.66, SPEED * LENS * d * d * STEP / dy) ** 2
    }
  }
  return {
    get cols() { return nx }, rows: ROWS, get data() { return data }, get busy() { return busy > 0 },
    resize(a) { const fresh = size(a); measure(); return fresh },
    // x in heights from the left, down in heights below the horizon, r on the water
    push(x, down, amount, r = 0.16, froth = 0) {
      if (!(down > 0.012) || !nx || !Number.isFinite(x + amount)) return   // one bad number would spread over the whole sea
      const dx = aspect / nx
      const rx = Math.max(1.4, r * down / dx), ry = Math.max(1.2, r * down * down * LENS / dy)
      const cx = x / dx, cy = down / dy
      for (let j = Math.max(1, Math.floor(cy - ry * 2.2)); j <= Math.min(ROWS - 2, cy + ry * 2.2); j++) {
        for (let i = Math.max(1, Math.floor(cx - rx * 2.2)); i <= Math.min(nx - 2, cx + rx * 2.2); i++) {
          const q = ((i + 0.5 - cx) / rx) ** 2 + ((j + 0.5 - cy) / ry) ** 2
          if (q > 4.8) continue
          const e = Math.exp(-q)
          h[j * nx + i] += amount * (1 - q) * e
          if (froth) foam[j * nx + i] = Math.min(1, foam[j * nx + i] + froth * e)
        }
      }
      busy = 5
    },
    // true when the texture changed
    step(dt) {
      if (busy <= 0) return false
      busy -= dt
      owed = Math.min(owed + dt, STEP * 4)
      while (owed >= STEP) {
        owed -= STEP
        for (let j = 1; j < ROWS - 1; j++) {
          const X = sx[j], Y = sy[j], keep = 0.9935 - 0.05 * Math.max(0, 1 - j / 14)
          for (let k = j * nx + 1, end = k + nx - 2; k < end; k++) {
            const c = h[k]
            v[k] = (v[k] + (h[k - 1] + h[k + 1] - 2 * c) * X + (h[k - nx] + h[k + nx] - 2 * c) * Y) * keep
          }
        }
        for (let k = 0; k < h.length; k++) h[k] = (h[k] + v[k]) * 0.9985
      }
      const dx = aspect / nx, fade = Math.exp(-dt * 0.85)
      for (let j = 1; j < ROWS - 1; j++) {
        const d = (j + 0.5) * dy, kx = d / (2 * dx), kz = -d * d * LENS / (2 * dy)
        for (let i = 1; i < nx - 1; i++) {
          const k = j * nx + i, o = k * 4
          foam[k] *= fade
          data[o] = (h[k + 1] - h[k - 1]) * kx
          data[o + 1] = (h[k + nx] - h[k - nx]) * kz
          data[o + 2] = foam[k]
          data[o + 3] = h[k]
        }
      }
      if (busy <= 0) { h.fill(0); v.fill(0); foam.fill(0); data.fill(0); busy = 0 }
      return true
    },
  }
}
