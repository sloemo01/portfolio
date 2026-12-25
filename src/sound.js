// The site's sounds, made in the browser by ruido (github.com/AnaArsonist/ruido,
// MIT). Nothing plays before the first press, and one button turns it all off.
import { useSyncExternalStore } from 'react'

const read = () => { try { return localStorage.getItem('sound') !== 'off' } catch { return true } }
const subs = new Set()
let on = read(), kit = null, loading = null

// a scale with no wrong notes, so running along a row is always a tune
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]

function load() {
  loading ||= Promise.all([import('@anaarsonist/ruido'), import('@anaarsonist/ruido/themes/wood'), import('@anaarsonist/ruido/layers')])
    .then(([r, { wood }, { struck, noise }]) => {
      r.setVolume(0.55)
      const hit = (material, frequency, decay, peak) => r.defineCue({ retrigger: 'stack', room: 0.5, layers: [struck({ frequency, material, decay, peak }), noise({ type: 'bandpass', frequency: 2400, decay: 0.012, peak: 0.03 })] })
      kit = { r, wood, marimba: hit('marimba', 330, 0.42, 0.16), glass: hit('glass', 523, 0.7, 0.07), plank: hit('wood', 175, 0.2, 0.3) }
    })
    .catch((e) => { loading = null; console.warn('sound:', e.message) })
  return loading
}

// a sound that arrives long after its press is worse than none
const now = (fn) => {
  if (!on) return
  if (kit) { fn(kit); return }
  const t0 = performance.now()
  load().then(() => { if (on && kit && performance.now() - t0 < 250) fn(kit) })
}
export const play = (cue, options) => now((k) => k.r.play(cue, options))
export const note = (n, material = 'marimba', options) => now((k) => k.r.play(k[material], { pitch: SCALE[n % SCALE.length], ...options }))
export const knock = (n = 0) => now((k) => k.r.play(k.plank, { pitch: SCALE[n], emphasis: 'strong' }))
export const cheer = () => now((k) => k.r.play('success', { theme: k.wood, emphasis: 'strong' }))

export function setSound(value) {
  on = value
  try { localStorage.setItem('sound', on ? 'on' : 'off') } catch { /* private window */ }
  if (on) load().then(() => { kit?.r.setEnabled(true); kit?.r.unlock(); play('toggle') })
  else kit?.r.setEnabled(false)
  subs.forEach((f) => f())
}
export const useSound = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => on)

// what a press sounds like, by what was pressed: the first line that fits
const PRESS = [
  ['[data-quiet], .mp, .keys, .thing, .craft, .float-bob', null],
  ['.nav-item', () => play('select')],
  ['.plus, .picker', (el) => play(el.getAttribute('aria-expanded') === 'true' ? 'close' : 'open', { emphasis: 'subtle' })],
  ['.commands li, .next button, .turns button', () => play('select', { emphasis: 'subtle' })],
  ['.atc-wrap', () => { play('tap'); setTimeout(() => play('success', { emphasis: 'subtle' }), 620) }],
  ['.wb-stage button, .send', () => play('tap', { emphasis: 'strong' })],
  ['a, button', () => play('tap', { emphasis: 'subtle' })],
]
export function listen() {
  // the browser lets sound start with a press, so that's when it is fetched
  const events = ['pointerup', 'click', 'keydown']
  const stop = () => events.forEach((n) => window.removeEventListener(n, first, true))
  const first = () => { if (!on) return; if (kit) { kit.r.unlock(); stop() } else load() }      // it has to be asked for inside a press
  const press = (e) => {
    const line = PRESS.find(([where]) => e.target.closest?.(where))
    line?.[1]?.(e.target.closest(line[0]))
  }
  events.forEach((n) => window.addEventListener(n, first, true))
  document.addEventListener('click', press, true)
  const t = setTimeout(() => { if (on) load() }, 6000)
  return () => { clearTimeout(t); stop(); document.removeEventListener('click', press, true) }
}
