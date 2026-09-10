import { useEffect, useRef, useState } from 'react'
import { createRipples } from './components/ripples404.js'

// The ink color the baked texture is drawn with — must match the CSS
// --ink color on .nf-ripple-text (the DOM text is transparent once the
// texture is live; the glyphs come from the canvas texture).
const INK = '#f2ede4'

// Render the heading's exact layout into an offscreen canvas at 2x:
// same font, same ink, plus a faint grain so the wave has detail to
// refract even between the glyphs. The data URL becomes the element's
// background-image AND the ripple engine's texture.
function bakeTexture(el) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = el.clientWidth
  const h = el.clientHeight
  if (!w || !h) return null

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  const ctx = canvas.getContext('2d')
  ctx.scale(dpr, dpr)

  const cs = getComputedStyle(el)
  const lineHeight = parseFloat(cs.lineHeight)
  ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
  ctx.fillStyle = INK
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'center'

  const textNode = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)
  if (!textNode) return null
  const text = textNode.textContent
  const elRect = el.getBoundingClientRect()

  // Measure EACH word's own line box, then group words by line top.
  // (A union rect of a growing range collapses everything to one line.)
  const words = text.split(' ')
  const wordRects = []
  let offset = 0
  for (const word of words) {
    const range = document.createRange()
    range.setStart(textNode, offset)
    range.setEnd(textNode, offset + word.length)
    const rect = range.getBoundingClientRect()
    wordRects.push({ word, rect })
    offset += word.length + 1
  }

  const lines = []
  for (const { word, rect } of wordRects) {
    const top = Math.round(rect.top)
    const last = lines[lines.length - 1]
    if (last && last.top === top) {
      last.words.push(word)
    } else {
      lines.push({ top, left: rect.left, words: [word] })
    }
  }

  for (const line of lines) {
    const lineText = line.words.join(' ')
    const m = ctx.measureText(lineText)
    const ascent = m.actualBoundingBoxAscent
    const descent = m.actualBoundingBoxDescent
    const baseline = line.top - elRect.top + (lineHeight - ascent - descent) / 2 + ascent
    ctx.fillText(lineText, w / 2, baseline)
  }

  // Faint per-pixel grain — invisible when still, but it gives the wave
  // something to refract across the whole surface. Deterministic (seeded
  // by pixel position) so re-bakes are pixel-stable.
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  for (let i = 3; i < d.length; i += 4) {
    const x = (i / 4) % canvas.width
    const y = Math.floor(i / 4 / canvas.width)
    const seed = (x * 374761393 + y * 668265263) | 0
    const rnd = ((seed * 1274126177) ^ (seed >> 13)) / 4294967296
    d[i] = Math.max(0, Math.min(255, d[i] + (rnd - 0.5) * 14))
  }
  ctx.putImageData(img, 0, 0)

  return canvas.toDataURL('image/png')
}

export default function NotFoundPage() {
  const rippleRef = useRef(null)
  const ripplesRef = useRef(null)
  const resizeTimerRef = useRef(null)
  // 'booting' → texture baking / engine warming; 'ripple' → live;
  // 'plain' → WebGL or fonts failed, show the text as-is.
  const [mode, setMode] = useState('booting')

  useEffect(() => {
    let ripples = null
    let cancelled = false

    const arm = async () => {
      try {
        await Promise.all([
          document.fonts.load('400 170px Fraunces'),
          document.fonts.load('600 170px Fraunces'),
        ])
        await document.fonts.ready
      } catch {
        // Fallback font is fine — the bake uses whatever rendered.
      }
      if (cancelled) return
      const el = rippleRef.current
      if (!el) return

      const uri = bakeTexture(el)
      if (!uri) {
        setMode('plain')
        return
      }
      el.style.backgroundImage = `url("${uri}")`

      try {
        ripples = createRipples(el, {
          imageUrl: uri,
          perturbance: 0.05,
          resolution: null, // auto: 256 desktop, 128 mobile / low-end
        })
        ripples.init()
        if (ripples.disabled) {
          ripples.destroy()
          ripples = null
          el.style.backgroundImage = 'none'
          setMode('plain')
          return
        }
        ripplesRef.current = ripples
        setMode('ripple')
        // Welcome ripple — proves the surface is liquid the moment the
        // page lands (a warm amber hue, center of the numbers).
        const r = el.getBoundingClientRect()
        ripples.drop(r.width / 2, r.height / 2, 90, 0.32, 0.09)
      } catch (err) {
        console.warn('Ripples unavailable:', err)
        el.style.backgroundImage = 'none'
        setMode('plain')
      }
    }

    arm()

    // Re-bake on resize so the texture always matches the live layout.
    const onResize = () => {
      clearTimeout(resizeTimerRef.current)
      resizeTimerRef.current = setTimeout(() => {
        if (cancelled) return
        const el = rippleRef.current
        const r = ripplesRef.current
        if (!el || !r) return
        const uri = bakeTexture(el)
        if (!uri) return
        r.setBackgroundImage(uri)
        r.imageUrl = uri
        r.loadImage()
      }, 200)
    }
    window.addEventListener('resize', onResize)

    return () => {
      cancelled = true
      clearTimeout(resizeTimerRef.current)
      window.removeEventListener('resize', onResize)
      ripples?.destroy()
      ripplesRef.current = null
    }
  }, [])

  const handleClick = (e) => {
    const el = rippleRef.current
    const r = ripplesRef.current
    if (!el || !r || mode !== 'ripple') return
    const rect = el.getBoundingClientRect()
    // Random base hue per click — every ripple wears its own colour.
    r.drop(e.clientX - rect.left, e.clientY - rect.top, 90, 0.3, Math.random())
  }

  const go = (hash) => {
    window.location.hash = hash
  }

  return (
    <div className="notfound-page">
      <div className="nf-head">
        <span className="about-kicker">error · 404</span>
      </div>

      <p
        ref={rippleRef}
        className={`nf-ripple-text${mode === 'ripple' ? ' ripple' : ''}`}
        onClick={handleClick}
      >
        404
      </p>

      <p className="nf-caption">this page drifted out of reach</p>
      <p className="nf-body">
        the link you followed leads to open water — nothing anchors here.
        the harbour is just below, and the work is still wet.
      </p>

      <div className="nf-actions">
        <button type="button" className="nf-home" onClick={() => go('#home')}>
          back home
        </button>
        <button type="button" className="nf-ghost" onClick={() => go('#components')}>
          explore the components
        </button>
      </div>

      <p className="nf-hint">
        {mode === 'ripple'
          ? 'click the 404 — it ripples like the bay at dusk'
          : mode === 'booting'
            ? 'warming up…'
            : 'webgl unavailable — the page is still lost, just calmer'}
      </p>
    </div>
  )
}
