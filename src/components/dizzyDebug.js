// TEMPORARY on-screen diagnostic for the dizzy-eyes motion permission.
//
// Open the site with ?dizzydebug=1 on a phone and it prints exactly which
// link in the chain is broken:
//   permission never asked / asked and refused / granted but no events
//   arriving / events arriving but below the threshold.
//
// Nothing renders without the query param, so it is invisible to visitors.
// Delete this file and its import in main.jsx once the issue is settled.
import { enableDizzy, dizzyState, DIZZY } from './eyeDizzy.js'

const FLOOR_SHOWN = DIZZY.FLOOR

const on = typeof location !== 'undefined' && location.search.includes('dizzydebug')
if (on) {
  const box = document.createElement('div')
  box.style.cssText = [
    'position:fixed', 'left:0', 'right:0', 'bottom:0', 'z-index:2147483647',
    'background:rgba(0,0,0,.86)', 'color:#fff', 'padding:10px 12px',
    'font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace',
    'white-space:pre-wrap', 'word-break:break-word', '-webkit-user-select:text',
  ].join(';')
  document.body.appendChild(box)

  const btn = document.createElement('button')
  btn.textContent = 'ask permission now'
  btn.style.cssText = [
    'display:block', 'margin:8px 0', 'padding:9px 14px', 'font:inherit',
    'background:#fff', 'color:#000', 'border:0', 'border-radius:8px',
  ].join(';')
  let answer = '(not asked from here)'
  btn.addEventListener('click', async () => {
    answer = 'asking...'
    const ok = await enableDizzy()
    answer = (ok ? 'granted' : 'refused') + '  -> ' + JSON.stringify(dizzyState())
  })
  box.appendChild(btn)

  const out = document.createElement('div')
  box.appendChild(out)

  const hasDME = typeof window.DeviceMotionEvent !== 'undefined'
  const env = [
    'ua: ' + navigator.userAgent,
    'https: ' + String(location.protocol === 'https:'),
    'DeviceMotionEvent: ' + String(hasDME),
    'requestPermission fn: ' + String(hasDME && typeof window.DeviceMotionEvent.requestPermission === 'function'),
    'pointer coarse/fine: ' + matchMedia('(pointer: coarse)').matches + ' / ' + matchMedia('(pointer: fine)').matches,
    'reduced motion: ' + matchMedia('(prefers-reduced-motion: reduce)').matches,
    'onLine: ' + String(navigator.onLine),
  ].join('\n')

  let taps = 0
  const countTap = () => { taps++ }
  document.addEventListener('pointerup', countTap)
  document.addEventListener('click', countTap)

  const render = () => {
    const s = dizzyState()
    out.textContent =
      env +
      '\ntaps seen: ' + taps +
      '\nask result: ' + answer +
      '\n\n === shake numbers ===' +
      '\nmotionEvents: ' + s.motionEvents + '   (0 = iOS never gave us the sensor)' +
      '\nPEAK of your last shake: ' + s.peakMag + ' m/s2' +
      '\nfloor needed to trigger: ' + FLOOR_SHOWN + ' m/s2' +
      '\nenergy: ' + s.energy + '   dizzy: ' + s.dizzy +
      '\n\nshake it and read PEAK above'
  }
  render()
  setInterval(render, 250)
}
