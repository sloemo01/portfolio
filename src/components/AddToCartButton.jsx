import { useCallback, useEffect, useRef } from 'react'

/**
 * AddToCartButton — off-black embossed button.
 * On click: the cart exits the left edge (masked by the button), the label
 * morphs "Add to Cart" → "Added!" (blur crossfade, centered), morphs back,
 * then the cart returns from the right edge.
 *
 * EVERYTHING runs on the Web Animations API as one deterministic 3s timeline
 * per element — clicks cancel + restart cleanly, so spam can never desync
 * the tick from the text, overlap the two texts, or leave anything stuck.
 * Icon: Lucide "shopping-cart" (ISC — free for commercial use), mirrored left.
 *
 * Scoped atc- classes (styles in styles.css). `static` renders the idle
 * preview (no click handler) — same pattern as WorkWithMeButton.
 */
const T = 3000
const FADE = 'cubic-bezier(.4,0,.2,1)'
const EXIT = 'cubic-bezier(.4,0,.7,.2)'
const RETURN = 'cubic-bezier(.3,.9,.35,1)'

export default function AddToCartButton({ static: isStatic = false }) {
  const btnRef = useRef(null)
  const morphRef = useRef(null)
  const cartRef = useRef(null)

  // fixed label width = "Add to Cart" width → button never resizes;
  // cart travels the full button width → keep the mask size in sync
  const measure = useCallback(() => {
    const btn = btnRef.current
    const morph = morphRef.current
    if (!btn || !morph) return
    const t1 = morph.querySelector('.atc-t1')
    btn.style.setProperty('--label-w', t1.offsetWidth + 'px')
    btn.style.setProperty('--btn-w', btn.offsetWidth + 'px')
    btn.style.setProperty('--shift-x', (12 + 26) / 2 + 'px')
  }, [])

  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])

  const handleClick = () => {
    if (isStatic) return
    measure()
    const btn = btnRef.current
    const cart = cartRef.current
    const morph = morphRef.current
    if (!btn || !cart || !morph) return

    const shiftX =
      parseFloat(getComputedStyle(btn).getPropertyValue('--shift-x')) || 19

    // ---- cart: exit left → hold off-screen → return from the right ----
    cart.getAnimations().forEach((a) => a.cancel())
    cart.animate(
      [
        { transform: 'translateX(0) rotate(0)', offset: 0, easing: EXIT },
        { transform: 'translateX(calc(-1 * var(--btn-w))) rotate(-12deg)', offset: 0.1833, easing: 'linear' },
        { transform: 'translateX(calc(-1 * var(--btn-w))) rotate(-12deg)', offset: 0.7, easing: 'linear' },
        { transform: 'translateX(var(--btn-w)) rotate(10deg)', offset: 0.7001, easing: RETURN },
        { transform: 'translateX(0) rotate(0)', offset: 0.9667, easing: 'linear' },
        { transform: 'translateX(0) rotate(0)', offset: 1 },
      ],
      { duration: T, fill: 'forwards' }
    )

    // ---- text: one deterministic timeline per element ----
    const t1 = morph.querySelector('.atc-t1')
    const t2 = morph.querySelector('.atc-t2')
    const check = morph.querySelector('.atc-check')
    ;[t1, t2, check, morph].forEach((el) =>
      el.getAnimations().forEach((a) => a.cancel())
    )

    // "Add to Cart": fade out (0–450ms), hidden, fade back in (2100–2550ms)
    t1.animate(
      [
        { opacity: 1, filter: 'blur(0px)', offset: 0, easing: FADE },
        { opacity: 0, filter: 'blur(7px)', offset: 0.15, easing: 'linear' },
        { opacity: 0, filter: 'blur(7px)', offset: 0.7, easing: FADE },
        { opacity: 1, filter: 'blur(0px)', offset: 0.85, easing: 'linear' },
        { opacity: 1, filter: 'blur(0px)', offset: 1 },
      ],
      { duration: T, fill: 'forwards' }
    )

    // "Added!": hidden, fade in (500–950ms), hold, fade out (1600–2050ms)
    t2.animate(
      [
        { opacity: 0, filter: 'blur(7px)', offset: 0, easing: 'linear' },
        { opacity: 0, filter: 'blur(7px)', offset: 0.1667, easing: FADE },
        { opacity: 1, filter: 'blur(0px)', offset: 0.3167, easing: 'linear' },
        { opacity: 1, filter: 'blur(0px)', offset: 0.5333, easing: FADE },
        { opacity: 0, filter: 'blur(7px)', offset: 0.6833, easing: 'linear' },
        { opacity: 0, filter: 'blur(7px)', offset: 1 },
      ],
      { duration: T, fill: 'forwards' }
    )

    // tick: same timeline as "Added!" — can never desync
    check.animate(
      [
        { opacity: 0, transform: 'scale(0) rotate(-25deg)', offset: 0, easing: 'linear' },
        { opacity: 0, transform: 'scale(0) rotate(-25deg)', offset: 0.1667, easing: FADE },
        { opacity: 1, transform: 'scale(1) rotate(0deg)', offset: 0.3167, easing: 'linear' },
        { opacity: 1, transform: 'scale(1) rotate(0deg)', offset: 0.5333, easing: FADE },
        { opacity: 0, transform: 'scale(0) rotate(-25deg)', offset: 0.6833, easing: 'linear' },
        { opacity: 0, transform: 'scale(0) rotate(-25deg)', offset: 1 },
      ],
      { duration: T, fill: 'forwards' }
    )

    // label: instant jump to center at 500ms, instant jump back at 2100ms
    // (both happen while the text is fully invisible)
    morph.animate(
      [
        { transform: 'translateX(0px)', offset: 0, easing: 'linear' },
        { transform: 'translateX(0px)', offset: 0.1667, easing: 'linear' },
        { transform: `translateX(${shiftX}px)`, offset: 0.1668, easing: 'linear' },
        { transform: `translateX(${shiftX}px)`, offset: 0.7, easing: 'linear' },
        { transform: 'translateX(0px)', offset: 0.7001, easing: 'linear' },
        { transform: 'translateX(0px)', offset: 1 },
      ],
      { duration: T, fill: 'forwards' }
    )
  }

  return (
    <span className="atc-wrap" onClick={handleClick}>
      <button ref={btnRef} className="atc-btn" type="button">
        <span className="atc-morph" ref={morphRef}>
          <span className="atc-t1">Add to Cart</span>
          <span className="atc-t2" aria-hidden="true">
            <svg
              className="atc-check"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
            Added!
          </span>
        </span>
        <span className="atc-cart" ref={cartRef}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ transform: 'scaleX(-1)' }}
          >
            <circle cx="8" cy="21" r="1" />
            <circle cx="19" cy="21" r="1" />
            <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
          </svg>
        </span>
      </button>
    </span>
  )
}
