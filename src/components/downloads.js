// Component source downloads — MIT-licensed, self-contained .jsx files.
//
// Each download is generated AT BUILD TIME from the real source (?raw
// imports — never a hand-copied snapshot, always in sync with the repo):
//   - MIT license header (Copyright (c) 2026 sloemo)
//   - the component's full source, byte-identical
//   - dependencies INLINED so the file works standalone:
//       WaterButton  → ripples.js (WebGL engine) + button.svg
//       PenSlider    → none (react only)
//       WorkWithMe   → none (react only)
//       AddToCart    → none (react only)
//   - the component's scoped CSS (extracted from styles.css by section
//     markers) as a clearly-marked section to paste into your stylesheet
//
// The generated file is a plain .jsx — drop it into any Vite + React
// project and it works as-is.

import waterSrc from './WaterButton.jsx?raw'
import penSrc from './PenSlider.jsx?raw'
import wwmSrc from './WorkWithMeButton.jsx?raw'
import atcSrc from './AddToCartButton.jsx?raw'
import ripplesSrc from './ripples.js?raw'
import buttonSvg from './button.svg?raw'
import stylesSrc from '../styles.css?raw'

const MIT_HEADER = `/*
 * MIT License
 *
 * Copyright (c) 2026 sloemo
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */
`

// ---- scoped CSS extraction (by section markers in styles.css) ----
const WB_MARKER = '/* ============ WATER BUTTON (scoped wb-) ============ */'
const PS_MARKER = '/* ============ PEN SLIDER (scoped ps-) ============ */'
const WWM_MARKER = '/* ============ WORK WITH ME COMPONENT (components page) ============'
const ATC_MARKER = '/* ============ AddToCartButton (scoped atc-) ============ */'
const MOBILE_MARKER = '/* ============ COMPONENTS PAGE — MOBILE ============ */'
const PHOTO_MARKER = '/* ============ PHOTO TILE ============ */'

function extractSection(marker, endMarker) {
  const start = stylesSrc.indexOf(marker)
  if (start === -1) return ''
  const end = endMarker ? stylesSrc.indexOf(endMarker, start) : -1
  return stylesSrc.slice(start, end === -1 ? undefined : end).trim()
}

const CSS = {
  water: extractSection(WB_MARKER, PS_MARKER),
  pen: extractSection(PS_MARKER, MOBILE_MARKER),
  wwm: extractSection(WWM_MARKER, PHOTO_MARKER),
  atc: extractSection(ATC_MARKER, null),
}

// ---- WaterButton: inline ripples.js + button.svg, strip the imports ----
const ripplesInlined = ripplesSrc.replace(
  'export function createRipples',
  'function createRipples'
)

const waterInlined = waterSrc
  .replace("import buttonSvg from './button.svg?raw'\n", '')
  .replace("import('./ripples.js')", 'Promise.resolve({ createRipples })')

const WATER_DEPS = `// ============================================================
// Inlined dependency: ripples.js — WebGL ripple engine
// (same-origin data-URI image refraction; capability-gated)
// ============================================================
${ripplesInlined}
export { createRipples }

// ============================================================
// Inlined dependency: button.svg — the button body texture
// ============================================================
const buttonSvg = \`${buttonSvg}\`
`

function buildComponent(key) {
  const specs = {
    water: {
      filename: 'WaterButton.jsx',
      source: waterInlined,
      deps: WATER_DEPS,
      css: CSS.water,
      note: 'WebGL ripple payment button — idle → processing → success/failed → retry → home.',
    },
    pen: {
      filename: 'PenSlider.jsx',
      source: penSrc,
      deps: '',
      css: CSS.pen,
      note: 'Rubber-band pen slider — over-drag stretches both axes, springs back with a bounce.',
    },
    wwm: {
      filename: 'WorkWithMeButton.jsx',
      source: wwmSrc,
      deps: '',
      css: CSS.wwm,
      note: 'Work-with-me button — cursor-following eyes (blink, wander, blush).',
    },
    atc: {
      filename: 'AddToCartButton.jsx',
      source: atcSrc,
      deps: '',
      css: CSS.atc,
      note: 'Add-to-cart button — cart exits left, label morphs to "Added!", cart returns. Web Animations API timeline.',
    },
  }
  const s = specs[key]
  if (!s) return null

  const cssBlock = s.css
    ? `\n// ============================================================\n// Scoped styles — paste into your styles.css (or a CSS module)\n// ============================================================\n/*\n${s.css}\n*/\n`
    : ''

  const content = `${MIT_HEADER}
// ${s.note}
// Self-contained: ${s.deps ? 'dependencies inlined, ' : ''}drop into any Vite + React project.

${s.deps}${s.source}${cssBlock}
`
  return { filename: s.filename, content }
}

export function downloadComponent(key) {
  const built = buildComponent(key)
  if (!built) return
  const blob = new Blob([built.content], { type: 'text/javascript' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = built.filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
