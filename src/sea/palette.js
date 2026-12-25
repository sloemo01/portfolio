// The day, as keyframes. Every colour is linear-ish display RGB; the shader
// just receives the mix for the current hour.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const K = (h, zenith, haze, sun, lit, shade, deep, shallow, night) => ({
  h, night,
  c: [zenith, haze, sun, lit, shade, deep, shallow].map(hex),
})

//        hour  zenith     haze       sun        cloud lit  shade      deep       shallow   night
const KEYS = [
  K(0,    '#070d1f', '#16233f', '#a9bfe6', '#3a4a6b', '#121b33', '#040a18', '#0e2440', 1),
  K(4.6,  '#0b1530', '#273456', '#a9bfe6', '#46557a', '#18223d', '#050c1c', '#122a48', 1),
  K(5.8,  '#2c3f74', '#d99a8c', '#ffb489', '#f0b3a2', '#5a5480', '#0e1f3a', '#3a5674', 0.35),
  K(6.8,  '#5585bd', '#ffc9a0', '#ffc27d', '#ffe3cb', '#a5899f', '#123456', '#4c8197', 0),
  K(9,    '#3b8bcb', '#cfe7ef', '#fff0cc', '#fffaf0', '#a9c0d4', '#0b4066', '#2c91ab', 0),
  K(13,   '#2380cf', '#bfe4f3', '#fff8e4', '#ffffff', '#a3c1db', '#07406f', '#1d97b8', 0),
  K(16.2, '#2f7fc4', '#dbe6df', '#ffe9b8', '#fff7e6', '#a6b6cb', '#0a3f67', '#2b8ea6', 0),
  K(17.9, '#4870ab', '#ffc58a', '#ffb45e', '#ffdcb0', '#93799a', '#12304f', '#4d7487', 0),
  K(18.8, '#38407c', '#f58f6c', '#ff8a4e', '#f8a184', '#5b4777', '#11203f', '#4a4a6e', 0.08),
  K(19.8, '#182150', '#8f5a7d', '#ff9a78', '#7e5c86', '#2c2a55', '#091430', '#25305a', 0.6),
  K(21,   '#0a1229', '#1d2a4c', '#a9bfe6', '#3f4f74', '#141d38', '#050b1b', '#10273f', 1),
  K(24,   '#070d1f', '#16233f', '#a9bfe6', '#3a4a6b', '#121b33', '#040a18', '#0e2440', 1),
]

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const ease = (t) => t * t * (3 - 2 * t)

export function paletteAt(hour) {
  const h = ((hour % 24) + 24) % 24
  let i = 0
  while (i < KEYS.length - 2 && h >= KEYS[i + 1].h) i++
  const a = KEYS[i], b = KEYS[i + 1]
  const t = ease((h - a.h) / (b.h - a.h))
  const [zenith, haze, sun, lit, shade, deep, shallow] = a.c.map((c, k) => mix(c, b.c[k], t))
  return { zenith, haze, sun, lit, shade, deep, shallow, night: a.night + (b.night - a.night) * t }
}

// Where the sun and the moon hang: x as a share of the width, y as a share of
// the height, and how much of each is there. The sun crosses from 5:36 to
// 19:18. The moon comes up once it is dark and is gone before it is light, so
// the two are never in the sky together.
const arc = (h, from, to, peak, horizon) => {
  const t = (((h - from) % 24) + 24) % 24 / ((((to - from) % 24) + 24) % 24)
  return t <= 1 ? { x: 0.27 + 0.50 * t, y: horizon - 0.07 + Math.sin(Math.PI * t) * peak, on: 1 } : { x: 0.5, y: -1, on: 0 }
}
export const sunAt = (hour, horizon) => arc(hour, 5.4, 19.5, 0.54, horizon)
export function moonAt(hour, horizon) {
  const m = arc(hour, 19.6, 5.3, 0.44, horizon)
  const since = (hour - 19.6 + 24) % 24, left = (5.3 - hour + 24) % 24
  return { ...m, on: m.on * Math.min(1, since / 0.8, left / 0.6) }
}

// Tonight's phase as the angle of its light: 0 is new, pi is full. Near a new
// moon there would be nothing to see, so it never gets thinner than a sickle.
export function moonPhase(d = new Date()) {
  const p = (((d.getTime() / 864e5 - 10962.76) / 29.530588) % 1) * Math.PI * 2
  return p < Math.PI ? Math.max(0.95, p) : Math.min(Math.PI * 2 - 0.95, p)
}

export const clockHour = (d = new Date()) => d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600
