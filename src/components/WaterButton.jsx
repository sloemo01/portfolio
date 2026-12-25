import { useEffect, useRef, useState } from 'react'
import buttonSvg from './button.svg?raw'

// The button body (dark rounded rect + faint noise) as a same-origin data
// URI — exactly what the ripples engine refracts via its WebGL shaders.
export const buttonSvgUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buttonSvg)}`

// States: idle → processing → success | failed → idle
const STATE = { IDLE: 'idle', PROCESSING: 'processing', SUCCESS: 'success', FAILED: 'failed' }

export default function WaterButton() {
  const btnRef = useRef(null)
  const ripplesRef = useRef(null)
  const enginePromiseRef = useRef(null)
  const [scenario, setScenario] = useState('success') // 'success' | 'failure'
  const [state, setState] = useState(STATE.IDLE)
  const [retryArmed, setRetryArmed] = useState(false) // failed → "Try again"
  const [homeArmed, setHomeArmed] = useState(false) // success → "Continue to home"
  const [view, setView] = useState('payment') // 'payment' | 'home'

  // The engine is code-split: not parsed, not loaded, not even fetched
  // until the first click. Zero cost on page load.
  const getEngine = () => {
    if (!enginePromiseRef.current) {
      enginePromiseRef.current = import('./ripples.js')
    }
    return enginePromiseRef.current
  }

  // The press itself: a ripple from where the finger landed (the middle,
  // for a keyboard).
  const press = async (el, x, y) => {
    try {
      const { createRipples } = await getEngine()
      if (!el.isConnected) return
      if (!ripplesRef.current) {
        // Capability-gated internally (WebGL + OES_texture_float) and
        // prefers-reduced-motion aware: a silent no-op in all fallback
        // cases, and the button stays fully functional.
        ripplesRef.current = createRipples(el, {
          imageUrl: buttonSvgUri,
          dropRadius: 20,
          perturbance: 0.05,
          resolution: null, // auto: 256 desktop, 128 mobile / low-end
        })
      }
      ripplesRef.current.setColor(0.75, 0.88, 1)
      ripplesRef.current.drop(x, y, el.clientWidth * 0.07, 0.14)
    } catch (err) {
      // Engine failed to load or init: the payment still goes on.
      console.warn('Ripples unavailable:', err)
    }
  }

  const handleClick = (e) => {
    const isRetry = state === STATE.FAILED && retryArmed
    const isHome = state === STATE.SUCCESS && homeArmed
    if (state !== STATE.IDLE && !isRetry && !isHome) return
    const el = btnRef.current
    if (!el) return

    if (isHome) {
      // "Continue to home": leave the payment screen for the home view.
      setHomeArmed(false)
      setState(STATE.IDLE)
      setView('home')
      return
    }

    const box = el.getBoundingClientRect()
    const ripple = () => press(el, e.detail ? e.clientX - box.left : box.width / 2, e.detail ? e.clientY - box.top : box.height / 2)

    if (isRetry) {
      // "Try again": re-run the payment with the armed scenario. The
      // engine instance persists — the verdict ripple fires again.
      ripple()
      setRetryArmed(false)
      setState(STATE.PROCESSING)
      return
    }

    ripple()
    setState(STATE.PROCESSING)
  }

  // Processing holds for the "payment duration" (the real API hook point:
  // await the payment request here). On the verdict, the single ripple
  // fires behind the result label as it blurs in.
  useEffect(() => {
    if (state !== STATE.PROCESSING) return
    const t = setTimeout(() => {
      const el = btnRef.current
      try {
        if (el && ripplesRef.current) {
          // Init here, at the verdict — 2.5s of processing gave the
          // chunk+context+texture time to be ready; the 200ms bloom
          // hides any last-frame init.
          ripplesRef.current.init()
          const rect = el.getBoundingClientRect()
          // Tint the ripple to the verdict color, then fire it behind the
          // result label as it blurs in. Green = success, red = failure.
          if (scenario === 'success') {
            ripplesRef.current.setColor(0.29, 0.87, 0.5) // #4ADE80
          } else {
            ripplesRef.current.setColor(0.97, 0.44, 0.44) // #F87171
          }
          ripplesRef.current.drop(rect.width / 2, rect.height / 2, rect.width * 0.1, 0.3)
        }
      } catch (err) {
        // A failed ripple must never brick the flow — the verdict lands
        // regardless.
        console.warn('Verdict ripple failed:', err)
      }
      // The ripple establishes first (~120ms), then the result label
      // blurs in over the wave — cause, then effect.
      setTimeout(() => {
        setState(scenario === 'success' ? STATE.SUCCESS : STATE.FAILED)
      }, 120)
    }, 2500)
    return () => clearTimeout(t)
  }, [state, scenario])

  // After "Payment failed" lands, arm the "Try again" affordance.
  useEffect(() => {
    if (state !== STATE.FAILED) return
    const t = setTimeout(() => setRetryArmed(true), 1500)
    return () => clearTimeout(t)
  }, [state])

  // After "Payment complete" lands, arm the "Continue to home" affordance.
  useEffect(() => {
    if (state !== STATE.SUCCESS) return
    const t = setTimeout(() => setHomeArmed(true), 1500)
    return () => clearTimeout(t)
  }, [state])

  // Auto-reset: both terminal states hold ~6s so the affordance has time
  // to be clicked (retry re-enters the flow; continue returns home).
  useEffect(() => {
    if (state !== STATE.SUCCESS && state !== STATE.FAILED) return
    const t = setTimeout(() => {
      setRetryArmed(false)
      setHomeArmed(false)
      setState(STATE.IDLE)
    }, 6000)
    return () => clearTimeout(t)
  }, [state])

  useEffect(() => {
    return () => {
      ripplesRef.current?.destroy()
      ripplesRef.current = null
    }
  }, [])

  // The payment column remounts on view change — the engine is bound to
  // the old button element. Tear it down so the next click re-creates it
  // on the fresh button (the code-split chunk stays cached).
  useEffect(() => {
    ripplesRef.current?.destroy()
    ripplesRef.current = null
  }, [view])

  const busy = state === STATE.PROCESSING

  // Switching the scenario mid-terminal dismisses the affordance and
  // resets to idle — the button is never a dead end.
  const chooseScenario = (s) => {
    if (state === STATE.SUCCESS || state === STATE.FAILED) {
      setRetryArmed(false)
      setHomeArmed(false)
      setState(STATE.IDLE)
    }
    setScenario(s)
  }

  return (
    <div className="wb-stage">
      {view === 'home' ? (
        <div className="wb-home-view">
          <svg className="wb-home-view-icon" viewBox="0 0 64 64" aria-hidden="true">
            <path
              d="M9 30 L32 9 L55 30"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M15 27 V55 H49 V27"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M27 55 V37 H37 V55"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <p className="wb-home-title">You're home</p>
          <p className="wb-home-sub">Payment complete — see you next time.</p>
          <button
            type="button"
            className="wb-home-back"
            onClick={() => setView('payment')}
          >
            Back to payment
          </button>
        </div>
      ) : (
        <div className="wb-column">
        {/* Scenario toggle */}
        <div className={`wb-toggle${busy ? ' busy' : ''}`} role="group" aria-label="Payment scenario">
          <button
            type="button"
            className={`wb-toggle-option${scenario === 'success' ? ' active' : ''}`}
            disabled={busy}
            onClick={() => chooseScenario('success')}
          >
            Success
          </button>
          <button
            type="button"
            className={`wb-toggle-option${scenario === 'failure' ? ' active' : ''}`}
            disabled={busy}
            onClick={() => chooseScenario('failure')}
          >
            Failure
          </button>
          <span className={`wb-toggle-thumb ${scenario}`} aria-hidden="true" />
        </div>

        {/* Button */}
        <button
          ref={btnRef}
          type="button"
          className={`wb-water-button ${state}${retryArmed ? ' retry' : ''}${homeArmed ? ' home' : ''}`}
          onPointerEnter={getEngine}
          onClick={handleClick}
          aria-label={homeArmed ? 'Continue to home' : retryArmed ? 'Try again' : 'Click to pay'}
          style={{ backgroundImage: `url("${buttonSvgUri}")` }}
        >
          <span className="wb-pay-label">Click to pay</span>

          <span className="wb-processing-label">
            <span className="wb-spinner" aria-hidden="true" />
            <span className="wb-shimmer-text">Payment processing</span>
          </span>

          <span className="wb-complete-label wb-result-label">
            <svg className="wb-tick" viewBox="0 0 32 32" width="18" height="18" aria-hidden="true">
              <circle cx="16" cy="16" r="14.5" fill="none" stroke="#4ADE80" strokeWidth="2.2" />
              <path
                d="M9.5 16.4 L14 21 L22.5 12"
                fill="none"
                stroke="#fff"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Payment complete</span>
          </span>

          <span className="wb-failed-label wb-result-label">
            <svg className="wb-tick" viewBox="0 0 32 32" width="18" height="18" aria-hidden="true">
              <circle cx="16" cy="16" r="14.5" fill="none" stroke="#F87171" strokeWidth="2.2" />
              <path
                d="M11.5 11.5 L20.5 20.5 M20.5 11.5 L11.5 20.5"
                fill="none"
                stroke="#fff"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
            <span>Payment failed</span>
          </span>

          <span className="wb-retry-label">
            <svg className="wb-retry-icon" viewBox="0 0 32 32" width="17" height="17" aria-hidden="true">
              <path
                d="M25.5 16a9.5 9.5 0 1 1-2.8-6.7"
                fill="none"
                stroke="#fff"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path
                d="M25.5 4.5v6h-6"
                fill="none"
                stroke="#fff"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Try again</span>
          </span>

          <span className="wb-home-label">
            <svg className="wb-home-icon" viewBox="0 0 32 32" width="17" height="17" aria-hidden="true">
              <path
                d="M4.5 15 L16 4.5 L27.5 15"
                fill="none"
                stroke="#fff"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M7.5 13.5 V27.5 H24.5 V13.5"
                fill="none"
                stroke="#fff"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M13.5 27.5 V19.5 H18.5 V27.5"
                fill="none"
                stroke="#fff"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Continue to home</span>
          </span>
        </button>
        </div>
      )}
    </div>
  )
}
