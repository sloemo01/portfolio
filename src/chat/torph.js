// Which parts of a text stay, roll, come and go when it turns into another one.
// Ported from morph.rs in DeepSeek Harness GPUI, after Torph (torph.dev).
//   parts: [start, end, from]  from = index in the old text | 'roll' | 'new'
//   gone:  [start, end, rolls]
const split = (text) => {
  const kind = (c) => (/\d/.test(c) ? 1 : /\p{L}/u.test(c) ? 2 : 0)
  const out = []
  let last = 0, at = 0
  for (const c of text) {
    const k = kind(c)
    if (k && k === last) out[out.length - 1][1] = at + c.length
    else out.push([at, at + c.length])
    last = k
    at += c.length
  }
  return out
}

export function diff(old, next) {
  const a = split(old), b = split(next)
  const A = a.map(([s, e]) => old.slice(s, e)), B = b.map(([s, e]) => next.slice(s, e))
  const weight = (w) => (w.trim() ? 1 + 4 * w.length : 1)     // spaces count little
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], A[i] === B[j] ? best[i + 1][j + 1] + weight(A[i]) : 0)
  }
  const parts = [], gone = []
  const keep = (s, e, from) => {
    if (s === e) return
    const p = parts[parts.length - 1]
    if (p && typeof p[2] === 'number' && p[1] === s && p[2] + p[1] - p[0] === from) p[1] = e
    else parts.push([s, e, from])
  }
  const word = ([s, e], [t, f]) => {
    const x = old.slice(s, e), y = next.slice(t, f)
    if (/^\d+$/.test(x) && /^\d+$/.test(y)) {                 // the ones stand under the ones
      const n = Math.min(x.length, y.length)
      for (let i = s; i < e - n; i++) gone.push([i, i + 1, true])
      for (let i = t; i < f - n; i++) parts.push([i, i + 1, 'roll'])
      for (let k = n; k > 0; k--) {
        if (old[e - k] === next[f - k]) keep(f - k, f - k + 1, e - k)
        else { gone.push([e - k, e - k + 1, true]); parts.push([f - k, f - k + 1, 'roll']) }
      }
      return
    }
    const n = Math.min(x.length, y.length)
    let head = 0, tail = 0
    while (head < n && x[head] === y[head]) head++
    while (tail < n - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++
    if (head + tail === 0 || (head + tail) * 2 < n) { gone.push([s, e, false]); parts.push([t, f, 'new']); return }
    keep(t, t + head, s)
    if (e - tail > s + head) gone.push([s + head, e - tail, false])
    if (f - tail > t + head) parts.push([t + head, f - tail, 'new'])
    keep(f - tail, f, e - tail)
  }
  const replace = (was, is) => {
    if (was.length === is.length) was.forEach((w, k) => word(w, is[k]))
    else {
      for (const [s, e] of was) gone.push([s, e, false])
      for (const [s, e] of is) parts.push([s, e, 'new'])
    }
  }
  let i = 0, j = 0, was = 0, is = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && A[i] === B[j] && best[i][j] === best[i + 1][j + 1] + weight(A[i])) {
      replace(a.slice(was, i), b.slice(is, j))
      keep(b[j][0], b[j][1], a[i][0])
      was = ++i; is = ++j
    } else if (j >= b.length || (i < a.length && best[i + 1][j] >= best[i][j + 1])) i++
    else j++
  }
  replace(a.slice(was), b.slice(is))
  return { parts, gone }
}

const number = (t) => parseFloat(t.match(/\d[\d.,]*/)?.[0].replaceAll(',', ''))
export const grows = (old, next) => !(number(next) < number(old))
