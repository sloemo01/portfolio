import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Torph } from '../chat/TorphText.jsx'

// The model picker of DeepSeek Harness GPUI, rebuilt for the web. The app
// draws it in Rust (model_menu.rs, effort_slider.rs); the sizes, colours and
// the maths of the dots are taken from there. Search, star, pick with the
// mouse or the arrow keys, then slide how hard the model thinks. At the top
// levels something swims by.
//
// <ModelPicker onPick={({ model, effort }) => …} onFeel={(what, n) => …} />

const LOGOS = {
  deepseek: 'M23.748 4.482c-.254-.124-.364.113-.512.234-.051.039-.094.09-.137.136-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.156-.708-.311-.955-.65-.172-.241-.219-.51-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.093.172.187.129.323-.082.28-.18.552-.266.833-.055.179-.137.217-.329.14a5.526 5.526 0 01-1.736-1.18c-.857-.828-1.631-1.742-2.597-2.458a11.365 11.365 0 00-.689-.471c-.985-.957.13-1.743.388-1.836.27-.098.093-.432-.779-.428-.872.004-1.67.295-2.687.684a3.055 3.055 0 01-.465.137 9.597 9.597 0 00-2.883-.102c-1.885.21-3.39 1.102-4.497 2.623C.082 8.606-.231 10.684.152 12.85c.403 2.284 1.569 4.175 3.36 5.653 1.858 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.133-.284 4.994-1.86.47.234.962.327 1.78.397.63.059 1.236-.03 1.705-.128.735-.156.684-.837.419-.961-2.155-1.004-1.682-.595-2.113-.926 1.096-1.296 2.746-2.642 3.392-7.003.05-.347.007-.565 0-.845-.004-.17.035-.237.23-.256a4.173 4.173 0 001.545-.475c1.396-.763 1.96-2.015 2.093-3.517.02-.23-.004-.467-.247-.588zM11.581 18c-2.089-1.642-3.102-2.183-3.52-2.16-.392.024-.321.471-.235.763.09.288.207.486.371.739.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.167-1.361-.802-2.5-1.86-3.301-3.307-.774-1.393-1.224-2.887-1.298-4.482-.02-.386.093-.522.477-.592a4.696 4.696 0 011.529-.039c2.132.312 3.946 1.265 5.468 2.774.868.86 1.525 1.887 2.202 2.891.72 1.066 1.494 2.082 2.48 2.914.348.292.625.514.891.677-.802.09-2.14.11-3.054-.614zm1-6.44a.306.306 0 01.415-.287.302.302 0 01.2.288.306.306 0 01-.31.307.303.303 0 01-.304-.308zm3.11 1.596c-.2.081-.399.151-.59.16a1.245 1.245 0 01-.798-.254c-.274-.23-.47-.358-.552-.758a1.73 1.73 0 01.016-.588c.07-.327-.008-.537-.239-.727-.187-.156-.426-.199-.688-.199a.559.559 0 01-.254-.078c-.11-.054-.2-.19-.114-.358.028-.054.16-.186.192-.21.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.391.451.462.576.685.914.176.265.336.537.445.848.067.195-.019.354-.25.452z',
  anthropic: 'M13.827 3.52h3.603L24 20h-3.603l-6.57-16.48zm-7.258 0h3.767L16.906 20h-3.674l-1.343-3.461H5.017l-1.344 3.46H0L6.57 3.522zm4.132 9.959L8.453 7.687 6.205 13.48H10.7z',
  openai: 'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z',
}
const STAR = 'M9 2.7L10.9125 6.5775L15.1875 7.2L12.09 10.215L12.825 14.475L9 12.45L5.175 14.475L5.91 10.215L2.8125 7.2L7.0875 6.5775L9 2.7Z'

// what each level looks like: its colour, and how lively the dots are
const TONES = {
  off: ['Off', [242, 242, 242], 0], low: ['Low', [154, 154, 154], 0.35], medium: ['Medium', [217, 166, 46], 0.55],
  high: ['High', [226, 121, 47], 0.72], xhigh: ['Extra high', [224, 70, 59], 0.87], max: ['Max', [59, 130, 246], 1],
  ultra: ['Ultra', [139, 92, 246], 1], persistent: ['Persistent', [45, 212, 191], 1],
}
const PROVIDERS = [
  { id: 'deepseek', name: 'DeepSeek', models: [['v4-pro', 'DeepSeek V4 Pro', 'off high max'], ['v41-flash', 'DeepSeek V4.1 Flash', 'off high max']] },
  { id: 'anthropic', name: 'Anthropic', models: [['opus', 'Claude Opus 5.6', 'low medium high xhigh max'], ['sonnet', 'Claude Sonnet 5.6', 'low medium high max']] },
  { id: 'openai', name: 'OpenAI', models: [['astra', 'GPT-6.3 Astra', 'low medium high xhigh ultra persistent'], ['sol', 'GPT-6.2 Sol', 'low medium high xhigh']] },
]
const ALL = PROVIDERS.flatMap((p) => p.models.map(([id, name, levels]) => ({ id, name, provider: p, levels: levels.split(' ').filter(Boolean) })))

/* ---------- the slider ---------- */
const DOT = 2.6, PITCH = 3.7, H = 36, THUMB_W = 40, THUMB_H = 28, INSET = 4, GAP = 6
const { min, max, abs, sin, cos, exp, floor, hypot, sqrt, PI } = Math
const clamp = (v, a = 0, b = 1) => max(a, min(b, v))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const hash = (x, y, salt) => {
  let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ Math.imul(salt, 0xc2b2ae3d)
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12
  return (h & 0xffff) / 65535
}
const pulse = (phase) => max(0, 1 - abs((phase % 1) - 0.5) * 2) ** 6

// A humpback seen from the side, swimming from the thumb to the left edge in
// eight seconds: it only says how lit a dot at (x, y) is.
const SWIM = 8, BEAT = 2.6
function whale(end, t) {
  const L = max(H * 3.6, 60), tall = H * 0.66, travel = end + L * 1.3
  const headAt = (s) => end + L * 0.1 - ((s / SWIM) % 1 + sin(s * BEAT) * 0.004) * travel
  const midAt = (s) => H / 2 + sin(s * 0.7) * H * 0.09
  const head = headAt(t), mid = midAt(t), tilt = cos(t * 0.7) * 0.7 * H * 0.09 / (travel / SWIM), sweep = sin(t * 1.6)
  // water: a spout once a pass, spray off the flukes, bubbles from the mouth
  const drops = []
  const drop = (from, v, g, age, life, k) => { if (age >= 0 && age < life) drops.push([from[0] + v[0] * age, from[1] + v[1] * age + g * age * age / 2, k * (1 - age / life)]) }
  const pass = floor(t / SWIM), blow = pass * SWIM + SWIM * 0.35
  if (t > blow && t < blow + 1.6) for (let k = 0; k < 18; k++) { const a = hash(k, pass, 21), b = hash(k, pass, 23); drop([headAt(blow) + L * 0.13, midAt(blow) - tall * 0.36], [(a - 0.5) * 26, -(16 + 20 * b)], 34, t - blow - a * 0.15, 1.4, 1) }
  const every = 2 * PI / BEAT, stroke = floor(t / every), start = (stroke + 0.25) * every
  if (t > start && t < start + 0.9) for (let k = 0; k < 8; k++) { const a = hash(k, stroke, 31), b = hash(k, stroke, 33); drop([headAt(start) + L * 1.08, midAt(start) + tall * 0.1], [10 + 22 * a, -(4 + 16 * b)], 26, t - start - b * 0.1, 0.9, 0.7) }
  for (let k = 0; k < 4; k++) { const born = floor((t - k * 0.325) / 1.3) * 1.3 + k * 0.325, age = t - born; drop([headAt(born) + L * 0.06 + sin(age * 6 + k) * 1.5, midAt(born) + tall * 0.1], [0, -13], 0, age, 1.3, 0.6) }

  return (x, y) => {
    const line = mid + tilt * (head + L * 0.4 - x), u = (x - head) / L
    const v = (y - line) / tall - sin(t * BEAT - u * 2) * 0.14 * clamp((u - 0.45) / 0.55) ** 2 - sin(t * BEAT - u * 5) * 0.025 * clamp(u)
    let body = 0
    if (u >= 0 && u < 0.86) {
      const g = u <= 0.3 ? sqrt(max(0, 1 - ((0.3 - u) / 0.3) ** 2)) : max(0, 1 - clamp((u - 0.3) / 0.55) ** 1.35 * 0.88)
      let top = -0.4 * g * (0.86 + 0.14 * smooth(0.06, 0.26, u))
      if (u >= 0.6 && u < 0.7) top -= 0.1 * (1 - min(1, abs((u - 0.66) / 0.04))) * (u > 0.66 ? 1 : 0.6)
      body = smooth(top - 0.06, top + 0.02, v) * smooth(0.47 * g + 0.06, 0.47 * g - 0.02, v)
    }
    if (u >= 0.82 && u < 1.1) {                       // the flukes, tilting as the tail beats
      const k = (u - 0.82) / 0.28, half = 0.035 + 0.13 * max(0, sin(PI * k ** 0.8)) * (1 - 0.35 * k)
      body = max(body, smooth(half + 0.05, half - 0.01, abs(v - (-0.12 + sin(t * 2.6 - 2) * 0.22) * k)))
    }
    const ax = 0.27 * L, ay = 0.28 * tall, bx = (0.19 - 0.03 * sweep) * L, by = (0.38 + 0.1 * sweep) * tall, px = x - head - ax, py = y - line - ay
    const f = clamp((px * bx + py * by) / (bx * bx + by * by)), fin = (3.2 * (1 - f) + 1) * (H / 40)
    body = max(body, smooth(fin + 1.2, fin - 0.6, hypot(px - bx * f, py - by * f)))
    if (body > 0) {
      if (hypot((u - 0.15) * L, (v - 0.04) * tall) < 2.4) body *= 0.15                                       // its eye
      if (u > 0.01 && u < 0.19 && abs((v - 0.13 - 0.06 * u / 0.19) * tall) < 1.1) body *= 0.35              // its mouth
      if (u > 0.05 && u < 0.42 && v > 0.17) body *= 0.72 + 0.28 * abs(sin(v * tall / 2.6 * PI))             // the pleats of its throat
      body *= 0.78 + 0.22 * clamp(0.5 - v)
    }
    for (const [dx, dy, k] of drops) if (abs(x - dx) < 2.6) body = max(body, k * smooth(2.6, 0.8, hypot(x - dx, y - dy)))
    const behind = u - 1.1
    const wake = behind > 0 && behind < 1.8 ? max(0, sin(behind * 13 - t * 6)) * exp(-behind * 1.6) * exp(-(((y - mid) / tall) ** 2) * 4) * 0.8 : 0
    return [min(1, body), wake]
  }
}

// for "Persistent": a light that runs round an infinity sign and never stops
function infinity(end, drawn, t) {
  const across = min(H * 1.75, end * 0.4), n = 96, pts = []
  for (let i = 0; i < Math.round(n * clamp(drawn)); i++) { const a = PI / 2 + i / n * 2 * PI, s = sin(a), c = cos(a), d = 1 + s * s; pts.push([end / 2 - across * c / d, H / 2 + H * 0.95 * s * c / d, i / n]) }
  const head = (t / 3.2) % 1
  return (x, y) => {
    let lit = 0
    for (const [px, py, at] of pts) {
      if (abs(x - px) > 3.8 || abs(y - py) > 3.8) continue
      lit = max(lit, smooth(3.8, 2, hypot(x - px, y - py)) * (0.5 + 0.5 * exp(-(((head - at) % 1 + 1) % 1) * 5)))
    }
    return lit
  }
}

// Every name under its stop, unless it would touch the next one or leave the
// card: then they shrink to 9px at most, and the neighbours share the shift.
function arrange(widths, centres, room) {
  const space = max(0, room - GAP * (widths.length - 1)), scale = clamp(space / widths.reduce((a, b) => a + b, 0), 9 / 11, 1)
  const sizes = widths.map((v) => v * scale)
  const ideal = centres.map((c, i) => c - sizes[i] / 2)
  const right = (l) => { let edge = 0; return l.map((x, i) => { const at = max(x, edge); edge = at + sizes[i] + GAP; return at }) }
  const left = (l) => { let edge = room; const out = [...l]; for (let i = l.length - 1; i >= 0; i--) { out[i] = min(l[i], edge - sizes[i]); edge = out[i] - GAP } return out }
  const one = left(right(ideal)), two = right(left(ideal))
  return { size: 11 * scale, spots: one.map((x, i) => [(x + two[i]) / 2, sizes[i]]) }
}

function EffortSlider({ levels, value, onChange }) {
  const track = useRef(null), canvas = useRef(null), thumb = useRef(null), names = useRef(null)
  const now = useRef({}), M = useRef({ pos: null, drag: null, seen: true }).current
  now.current = { levels, value }
  const last = levels.length - 1

  // the names find their places
  useEffect(() => {
    const place = () => {
      const row = names.current
      if (!row) return
      const w = row.clientWidth, els = [...row.children], step = (w - 2 * INSET - THUMB_W) / max(1, last)
      const pen = document.createElement('canvas').getContext('2d')
      pen.font = `500 11px ${getComputedStyle(row).fontFamily}`
      const { size, spots } = arrange(els.map((e) => Math.ceil(pen.measureText(e.textContent).width) + 1), els.map((_, i) => INSET + THUMB_W / 2 + i * step), w)
      spots.forEach(([x, wide], i) => { Object.assign(els[i].style, { left: `${x.toFixed(2)}px`, width: `${wide.toFixed(2)}px`, fontSize: `${size.toFixed(2)}px` }) })
    }
    place()
    document.fonts?.ready.then(place)
    const ro = new ResizeObserver(place); ro.observe(names.current)
    return () => ro.disconnect()
  }, [levels.join()])

  useEffect(() => {
    const c = canvas.current, g = c.getContext('2d'), still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // the light around a dot, drawn once for every strength
    const halos = Array.from({ length: 8 }, () => document.createElement('canvas'))
    let dpr = 1, w = 0, raf = 0, then = performance.now(), color = null, life = 0, flow = 0, blink = 0, surge = 0, swim = 1.2, guest = 0, sign = 0, tone = null, tint = '', wasFor = ''
    const size = () => { dpr = min(3, window.devicePixelRatio || 1); w = track.current.clientWidth; c.width = w * dpr; c.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); tint = '' }
    // only the shadow of a rounded box, as the app paints it
    const glowing = (to, x, y, bw, bh, r, blur, rgba) => {
      to.save(); to.shadowColor = rgba; to.shadowBlur = blur * dpr; to.shadowOffsetX = 4000 * dpr; to.fillStyle = '#000'
      to.beginPath(); if (to.roundRect) to.roundRect(x - 4000, y, bw, bh, min(r, bw / 2, bh / 2)); else to.rect(x - 4000, y, bw, bh)
      to.fill(); to.restore()
    }
    const paint = (time) => {
      const { levels: L, value: at } = now.current, n = max(1, L.length - 1)
      const dt = min(0.05, (time - then) / 1000), k = still ? 1 : 1 - exp(-dt * 22)
      then = time
      const goal = M.drag ?? at / n, near = L[M.drag === null ? at : Math.round(M.drag * n)] || L[0], [, rgb, lively] = TONES[near]
      if (M.pos === null) { M.pos = goal; color = [...rgb]; life = lively }
      M.pos = M.drag ?? M.pos + (goal - M.pos) * k
      color = color.map((v, i) => v + (rgb[i] - v) * k)
      life += (lively - life) * k
      if (near !== tone) { if (tone && near !== 'off' && wasFor === L.join()) surge = 1; tone = near; wasFor = L.join() }
      surge *= exp(-dt * 3.2)
      const boost = 1 + 1.5 * surge, hot = min(1.3, life + 0.5 * surge)
      flow += dt * 24 * (1 + 3 * life) * boost; blink += dt * (0.7 + 2.6 * life) * boost; swim += dt
      const slow = still ? 1 : 1 - exp(-dt * 4)
      guest += ((near === 'max' || near === 'ultra' ? 1 : 0) - guest) * slow; sign += ((near === 'persistent' ? 1 : 0) - sign) * slow

      const left = INSET + M.pos * max(1, w - 2 * INSET - THUMB_W), end = left + THUMB_W / 2
      thumb.current.style.transform = `translateX(${left.toFixed(2)}px)`
      g.clearRect(0, 0, w, H)
      const css = color.map(Math.round).join(' ')
      thumb.current.style.color = `rgb(${css})`
      if (M.pos <= 0.01 && near === 'off') return
      if (css !== tint) {
        tint = css
        halos.forEach((c, i) => {
          const glow = (i + 1) / 8, spread = 0.5 + glow, to = c.getContext('2d')
          c.width = c.height = 28 * dpr; to.scale(dpr, dpr)
          glowing(to, 14 - DOT / 2 - spread, 14 - DOT / 2 - spread, DOT + 2 * spread, DOT + 2 * spread, 1 + spread, 3 + 5 * glow, `rgb(${css})`)
        })
      }
      // a soft wash under the field, and a hotter bloom just behind the thumb
      if (end > 8 && M.pos > 0.01) {
        glowing(g, H / 2 + 6, H * 0.3 - 2, max(1, end - H / 2 - 12) + 4, H * 0.4 + 4, H * 0.2 + 2, 16, `rgb(${css} / ${min(0.32, 0.16 + 0.14 * hot)})`)
        const wide = clamp(end * 0.35, 12, 120)
        glowing(g, max(2, end - wide) - 4, H * 0.2 - 4, wide + 8, H * 0.6 + 8, H * 0.3 + 4, 22, `rgb(${css} / ${min(0.55, 0.22 + 0.3 * hot)})`)
      }

      const rows = floor((H - 3) / PITCH), top = (H - rows * PITCH) / 2, shift = flow % PITCH, base = floor(flow / PITCH), fade = M.pos < 0.01 ? 0 : 1
      let lights = 0
      const swims = guest > 0.01 ? whale(end, swim) : null, loops = sign > 0.01 ? infinity(end, sign * 1.02, swim) : null
      const reach = H / 2 - 1.5
      for (let col = 0; col * PITCH < end; col++) {
        const x = col * PITCH + PITCH - shift
        if (x < 3 || x + DOT > end) continue
        const d = x / end, seen = 0.48 + 0.52 * d ** 1.3, id = col + base          // a dot keeps its identity while it travels
        for (let r = 0; r < rows; r++) {
          const y = top + r * PITCH + (PITCH - DOT) / 2
          if (x < H / 2 && hypot(H / 2 - x, y + DOT / 2 - H / 2) + DOT / 2 > reach) continue
          let body = 0, wake = 0
          if (swims) { [body, wake] = swims(x + DOT / 2, y + DOT / 2); body *= guest; wake *= guest }
          if (loops) body = max(body, loops(x + DOT / 2, y + DOT / 2))
          if (hash(id, r, 7) > seen && body < 0.25) continue
          const flare = pulse(blink * (0.6 + 0.8 * hash(id, r, 11)) + hash(id, r, 13)) * (1 - 0.7 * sign)
          const own = (0.26 + 0.6 * d + 0.25 * clamp((d - 0.82) / 0.18)) * (0.6 + 0.4 * hash(id, r, 17)) * (1 - 0.55 * sign)
          const lit = min(1, own + flare * (0.35 + 0.65 * hot) * (0.4 + 0.6 * d) + body * 0.85 + wake * 0.45), glow = max(flare * hot * d, body * 0.9)
          if (glow > 0.18 && lights < 240 && x > H / 2 + 4) { lights++; g.globalAlpha = min(0.8, glow * 0.75) * fade; g.drawImage(halos[min(7, Math.round(glow * 8) - 1)], x + DOT / 2 - 14, y + DOT / 2 - 14, 28, 28) }
          const white = min(0.85, flare * 0.45 * hot + body * 0.55 + wake * 0.2)
          g.globalAlpha = lit * fade
          g.fillStyle = `rgb(${color.map((v) => Math.round(v + (255 - v) * white)).join(' ')})`
          if (g.roundRect) { g.beginPath(); g.roundRect(x, y, DOT, DOT, 0.8); g.fill() } else g.fillRect(x, y, DOT, DOT)
        }
      }
      g.globalAlpha = 1
    }
    const frame = (time) => { paint(time); if (M.seen) raf = requestAnimationFrame(frame) }
    size()
    const ro = new ResizeObserver(() => { size(); paint(performance.now()) }); ro.observe(track.current)
    // it rests while it is off the screen
    const io = still ? null : new IntersectionObserver(([e]) => { M.seen = e.isIntersecting; cancelAnimationFrame(raf); if (M.seen) { then = performance.now(); raf = requestAnimationFrame(frame) } })
    io?.observe(track.current)
    const slow = still ? setInterval(() => paint(performance.now()), 150) : 0
    return () => { cancelAnimationFrame(raf); clearInterval(slow); ro.disconnect(); io?.disconnect() }
  }, [])

  const at = (e) => { const r = track.current.getBoundingClientRect(); return clamp((e.clientX - r.left - INSET - THUMB_W / 2) / max(1, r.width - 2 * INSET - THUMB_W)) }
  const move = (e) => { M.drag = at(e); const n = Math.round(M.drag * last); if (n !== now.current.value) onChange(n) }
  const drop = () => { M.drag = null }
  const text = TONES[levels[value]][0]
  return (
    <div className="mp-effort">
      <div className="mp-names" ref={names} aria-hidden="true">{levels.map((l, i) => <span key={l} className={i === value ? 'is-on' : ''}>{TONES[l][0]}</span>)}</div>
      <div
        className="mp-track" ref={track} role="slider" tabIndex={0} aria-label="Effort" aria-valuemin={0} aria-valuemax={last} aria-valuenow={value} aria-valuetext={text}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e) }}
        onPointerMove={(e) => { if (M.drag !== null) move(e) }}
        onPointerUp={drop} onPointerCancel={drop} onLostPointerCapture={drop}
        onKeyDown={(e) => {
          const to = { ArrowRight: value + 1, ArrowUp: value + 1, ArrowLeft: value - 1, ArrowDown: value - 1, Home: 0, End: last }[e.key]
          if (to === undefined) return
          e.preventDefault()
          if (clamp(to, 0, last) !== value) onChange(clamp(to, 0, last))
        }}
      >
        <canvas ref={canvas} />
        <i className="mp-thumb" ref={thumb} style={{ width: THUMB_W, height: THUMB_H }} />
      </div>
    </div>
  )
}

/* ---------- the picker ---------- */
const Logo = ({ id, size }) => <svg className="mp-logo" viewBox="0 0 24 24" width={size} height={size} fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={LOGOS[id]} /></svg>
const Bolt = ({ on, size = 18 }) => <svg viewBox="0 0 20 20" width={size} height={size} fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true"><path d="M11.1 2.9 4.9 11.1h4.3l-.5 6 6.4-8.4h-4.4l.4-5.8Z" /></svg>
const Team = ({ size = 18 }) => (
  <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path strokeWidth="1.7" d="M10 16.9167C7.66667 15.3333 3 12.1667 3 8C2.91916 7.13447 3.14847 6.26838 3.647 5.55624C4.14553 4.8441 4.88086 4.33225 5.72179 4.112C6.56273 3.89176 7.45456 3.97745 8.23817 4.35379C9.02177 4.73013 9.64619 5.37263 10 6.16667C10.3538 5.37263 10.9782 4.73013 11.7618 4.35379C12.5454 3.97745 13.4373 3.89176 14.2782 4.112C15.1191 4.33225 15.8545 4.8441 16.353 5.55624C16.8515 6.26838 17.0808 7.13447 17 8C17 12.1667 12.3333 15.3333 10 16.9167Z" />
    <path strokeWidth="1.6" d="M5.5 10.3333L7.83333 8.33333L9.58333 9.5C10 9.75 10.5 9.75 10.8333 9.41667L11.1667 9.08333M14.5 10.3333L12.1667 8.33333" />
    <path strokeWidth="1.5" d="M8 11.1667L9.08333 12.0833M9.33333 10.5L10.6667 11.6667M10.9167 10.1667L12.0833 11.1667" />
  </svg>
)
const Star = ({ on, size = 16 }) => <svg className="mp-staricon" viewBox="0 0 18 18" width={size} height={size} fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d={STAR} /></svg>

// Surfaces grow in and shrink away on a spring (surface.rs): seconds, bounce
// and the size they start from. Their text is readable before they are full size.
const MENU = { in: [0.28, 0.1], out: [0.18, 0], from: 0.84 }, BUBBLE = { in: [0.36, 0.14], out: [0.26, 0], from: 0.94 }
function grow(el, how, shown) {
  const [seconds, bounce] = shown ? how.in : how.out, w = 2 * PI / seconds, z = 1 - bounce, wd = w * sqrt(1 - z * z), lasts = seconds * 1.5
  const frames = Array.from({ length: 31 }, (_, i) => {
    const t = i / 30 * lasts, x = i === 30 ? 1 : 1 - exp(-z * w * t) * (wd ? cos(wd * t) + z * w / wd * sin(wd * t) : 1 + w * t)
    const v = shown ? x : 1 - x
    return { opacity: smooth(0, 1, v * 1.5), transform: `scale(${how.from + (1 - how.from) * v})` }
  })
  return el.animate(frames, { duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : lasts * 1000, fill: 'both' })
}

// The tooltip of hint.rs: above its button, or below when there is no room,
// and always 12px from the edges of the window.
function Tip({ up, anchor, title, text }) {
  const el = useRef(null)
  const [here, setHere] = useState(false)
  if (up && !here) setHere(true)
  useLayoutEffect(() => {
    if (!up || !el.current) return
    const b = el.current, a = anchor.current.getBoundingClientRect()
    b.style.maxWidth = `${min(300, window.innerWidth / 2)}px`
    const w = b.offsetWidth, h = b.offsetHeight, above = a.top - 8 - h
    b.style.left = `${max(12, min(a.left + a.width / 2 - w / 2, window.innerWidth - 12 - w))}px`
    b.style.top = `${above >= 12 ? above : a.bottom + 8}px`
  })
  useLayoutEffect(() => {
    if (!el.current) return
    const run = grow(el.current, BUBBLE, up)
    if (!up) run.onfinish = () => setHere(false)
    return () => { run.onfinish = null }
  }, [up, here])
  return here ? createPortal(<div className="mp-tip" ref={el} aria-hidden="true"><b>{title}</b><span>{text}</span></div>, document.body) : null
}

// A switch that is only its mark, as in the app: lit while it is on. What it
// does shows on hover, on focus, and for a moment after a tap.
function Tool({ name, on, label, title, text, onToggle, children }) {
  const button = useRef(null), wait = useRef(0)
  const [up, setUp] = useState(false)
  const later = (show, ms) => { clearTimeout(wait.current); if (ms) wait.current = setTimeout(() => setUp(show), ms); else setUp(show) }
  useEffect(() => () => clearTimeout(wait.current), [])
  useEffect(() => {
    if (!up) return
    const away = () => setUp(false)
    window.addEventListener('scroll', away, true); window.addEventListener('resize', away)
    return () => { window.removeEventListener('scroll', away, true); window.removeEventListener('resize', away) }
  }, [up])
  return (
    <>
      <button
        type="button" className={`mp-tool is-${name}`} ref={button} role="switch" aria-checked={on} aria-label={label} aria-description={text}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') later(true, 300) }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') later(false) }}
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) later(true) }} onBlur={() => later(false)}
        onClick={(e) => { onToggle(); if (e.nativeEvent.pointerType === 'touch') { setUp(true); later(false, 3500) } }}
      >{children}</button>
      <Tip up={up} anchor={button} title={title} text={text} />
    </>
  )
}

export default function ModelPicker({ onPick, onFeel }) {
  const [query, setQuery] = useState('')
  const [starred, setStarred] = useState(['opus'])
  const [picked, setPicked] = useState('astra')
  const [effort, setEffort] = useState({ astra: 4 })       // every model remembers its own level
  const [fast, setFast] = useState(false)
  const [team, setTeam] = useState(false)
  const [open, setOpen] = useState(true)
  const [at, setAt] = useState(-1)
  const list = useRef(null)

  const model = ALL.find((m) => m.id === picked)
  const level = min(effort[picked] ?? min(2, model.levels.length - 1), model.levels.length - 1)
  const caption = model.levels.length ? TONES[model.levels[level]][0] : ''

  const sections = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const hit = (m) => words.every((w) => `${m.name} ${m.provider.name}`.toLowerCase().includes(w))
    const top = ALL.filter((m) => starred.includes(m.id) && hit(m))
    return [
      top.length ? { key: 'starred', name: 'Favorites', rows: top } : null,
      ...PROVIDERS.map((p) => ({ key: p.id, logo: p.id, name: p.name, rows: ALL.filter((m) => m.provider === p && !starred.includes(m.id) && hit(m)) })),
    ].filter((s) => s && s.rows.length)
  }, [query, starred])
  const rows = sections.flatMap((s) => s.rows.map((m) => ({ key: `${s.key}-${m.id}`, m })))

  // a shade along each edge with rows beyond it, a fill behind the heading that
  // stays, and the bar
  const bar = useRef(null)
  const edges = () => {
    const l = list.current
    if (!l) return
    const { scrollTop: y, clientHeight: h, scrollHeight: all } = l
    l.parentNode.classList.toggle('has-above', y > 0.5); l.parentNode.classList.toggle('has-below', y + h < all - 0.5)
    for (const s of l.children) if (s.tagName === 'SECTION') s.classList.toggle('is-stuck', s.offsetTop < y && s.offsetTop + s.offsetHeight > y)
    const long = max(24, h * h / all)
    Object.assign(bar.current.style, { display: all - h > 0.5 ? '' : 'none', height: `${long}px`, transform: `translateY(${(h - long) * clamp(y / max(1, all - h))}px)` })
  }
  useEffect(edges, [sections])

  const pick = (m) => { setPicked(m.id); onFeel?.('pick', ALL.indexOf(m)); onPick?.({ model: m.id, effort: m.levels[effort[m.id] ?? 0] ?? null }) }
  // a starred model lives under Favorites only, so the rows slide to their new places
  const was = useRef(null)
  const places = () => new Map([...list.current.querySelectorAll('[data-row]')].map((el) => [el.dataset.row, el]))
  useLayoutEffect(() => {
    const w = was.current
    was.current = null
    if (!w) return
    const l = list.current, now = places(), still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (w.focus) now.get(w.id)?.querySelector('.mp-star').focus({ preventScroll: true })
    if (still) return
    for (const [id, el] of now) {
      const from = w.tops.get(id), by = from === undefined ? 0 : from - el.getBoundingClientRect().top + l.getBoundingClientRect().top
      if (from === undefined) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
      else if (by) {
        const lift = id === w.id ? { position: 'relative', zIndex: 1 } : {}
        el.animate([{ transform: `translateY(${by}px)`, ...lift }, { transform: 'none', ...lift }], { duration: 380, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' })
      }
    }
  }, [starred])
  const star = (m, focus) => { const on = starred.includes(m.id), top = list.current.getBoundingClientRect().top; was.current = { id: m.id, focus, tops: new Map([...places()].map(([id, el]) => [id, el.getBoundingClientRect().top - top])) }; setAt(-1); setStarred(on ? starred.filter((s) => s !== m.id) : [...starred, m.id]); onFeel?.(on ? 'unstar' : 'star', 0) }
  const slide = (n) => { setEffort({ ...effort, [picked]: n }); onFeel?.('slide', n); onPick?.({ model: picked, effort: model.levels[n] }) }
  const walk = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!rows.length) return
      const to = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length + (at < 0 && e.key === 'ArrowUp' ? 1 : 0)) % rows.length, l = list.current, el = l.querySelectorAll('.mp-row')[to]
      setAt(to)
      // only the list scrolls, never the page around it
      const a = l.getBoundingClientRect(), b = el.getBoundingClientRect()
      if (b.top < a.top + 34) l.scrollTop -= a.top + 34 - b.top; else if (b.bottom > a.bottom - 8) l.scrollTop += b.bottom - a.bottom + 8
    } else if (e.key === 'Enter' && rows[at]) { e.preventDefault(); pick(rows[at].m) } else if (e.key === 'Escape' && query) { e.preventDefault(); setQuery('') }
  }

  const card = useRef(null), first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return }
    const run = grow(card.current, MENU, open)
    if (open) run.onfinish = () => run.cancel()      // nothing left on it, so its glass keeps working
  }, [open])

  let index = -1
  return (
    <div className="mp">
      <div className={`mp-card${open ? '' : ' is-shut'}`} ref={card} inert={open ? undefined : ''}>
        <label className="mp-search">
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.07" aria-hidden="true"><path d="M6.587 11.859a5.366 5.366 0 1 0 0-10.732 5.366 5.366 0 0 0 0 10.732ZM10.299 10.393l4.479 4.48" /></svg>
          <input
            value={query} onChange={(e) => { setQuery(e.target.value); setAt(e.target.value ? 0 : -1); if (list.current) list.current.scrollTop = 0 }} onKeyDown={walk}
            placeholder="Search models…" aria-label="Search models" role="combobox" aria-expanded="true" aria-controls="mp-list" aria-activedescendant={rows[at] ? `mp-${rows[at].key}` : undefined} autoComplete="off" spellCheck="false"
          />
          {query ? <button type="button" className="mp-clear" aria-label="Clear the search" onClick={() => setQuery('')}><svg viewBox="1 1 14 14" width="14" height="14" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" /></svg></button> : null}
        </label>
        <div className="mp-scroll">
          <div className="mp-list" id="mp-list" role="listbox" aria-label="Models" ref={list} onScroll={edges} onPointerLeave={() => setAt(-1)}>
            {sections.map((s) => (
              <section key={s.key}>
                <h4 data-row={s.key}>{s.logo ? <Logo id={s.logo} size={12} /> : <Star on size={12} />}{s.name}</h4>
                {s.rows.map((m) => {
                  const i = ++index, on = starred.includes(m.id)
                  return (
                    <div key={m.id} data-row={m.id} id={`mp-${s.key}-${m.id}`} role="option" aria-selected={m.id === picked} className={`mp-row${m.id === picked ? ' is-picked' : ''}${i === at ? ' is-at' : ''}`} onPointerMove={(e) => { if (e.pointerType === 'mouse' && i !== at) setAt(i) }} onClick={() => pick(m)}>
                      <Logo id={m.provider.id} size={16} />
                      <span className="mp-name">{m.name}<small>{m.provider.name}</small></span>
                      <button type="button" className={`mp-star${on ? ' is-on' : ''}`} aria-label={on ? `Remove ${m.name} from favorites` : `Add ${m.name} to favorites`} aria-pressed={on} onClick={(e) => { e.stopPropagation(); star(m, e.detail === 0) }}><Star on={on} /></button>
                    </div>
                  )
                })}
              </section>
            ))}
            {rows.length ? null : <p className="mp-none">No models match your search.</p>}
          </div>
          <i className="mp-bar-y" ref={bar} />
        </div>
        <div className="mp-controls">
          <div className="mp-bar">
            <span>Effort</span>
            <Tool name="fast" on={fast} label="Fast mode" title={`Speed · ${fast ? 'Fast' : 'Standard'}`} text="Priority processing; speed varies by model; higher Credits use" onToggle={() => { setFast(!fast); onFeel?.('fast', fast ? 0 : 1) }}><Bolt on={fast} /></Tool>
            <Tool name="team" on={team} label="Agent teamwork" title="Enable agent teamwork" text="Coordinate work and progress across agents with a shared task board for better results on complex tasks, with correspondingly higher token costs." onToggle={() => { setTeam(!team); onFeel?.('team', team ? 0 : 1) }}><Team /></Tool>
          </div>
          {model.levels.length ? <EffortSlider levels={model.levels} value={level} onChange={slide} /> : null}
        </div>
      </div>
      <button type="button" className="mp-chip" aria-expanded={open} aria-label={`${[model.name, caption, fast && 'Fast mode', team && 'Agent teamwork'].filter(Boolean).join(', ')}`} onClick={() => { setOpen(!open); onFeel?.(open ? 'close' : 'open', 0) }}>
        <Torph text={model.name} />{caption ? <em><Torph text={caption} /></em> : null}
        <span className={`mp-mark is-fast${fast ? ' is-on' : ''}`}><Bolt on size={13} /></span><span className={`mp-mark is-team${team ? ' is-on' : ''}`}><Team size={14} /></span>
        <svg viewBox="1 1 14 14" width="12" height="12" fill="none" stroke="currentColor" aria-hidden="true"><path d="M4 6l3.293 3.293a1 1 0 0 0 1.414 0L12 6" /></svg>
      </button>
    </div>
  )
}
