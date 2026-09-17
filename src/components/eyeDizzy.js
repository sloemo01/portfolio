// Dizzy eyes — the "work with me" eyes come loose when the device is
// shaken or the cursor is thrown around.
//
// Not gaze tracking: the eyes are being acted upon, not choosing to look
// somewhere. Motion dumps energy into one 0..1 `dizzy` value, and that
// value does three things at once: the eyes roll in a bigger ellipse,
// they roll faster, and — the part that actually reads as dizzy — they
// COUNTER-ROTATE, so the two eyes stop matching each other. A person who
// has just spun in circles does not point both eyes the same way.
//
// Pure maths at the top (unit-tested), one shared singleton at the
// bottom (accelerometer + cursor + one rAF that only runs while there is
// energy to spend).

export const DIZZY = {
  // --- accelerometer: separating movement from orientation ---
  LP: 0.85,          // gravity low-pass. Slow tilts move the baseline;
                     // only real movement shows up in `lin`.
  GAIN: 0.05,        // deviation from gravity → energy (m/s²)
  FLOOR: 9.0,        // m/s² of deviation from gravity before anything
                     // counts. Tried at the user's request after 5.5 and
                     // 6.0 both felt too eager.
                     //
                     // History, so nobody re-treads it: 0.35 on a
                     // frame-to-frame (jerk) signal fired on tiny
                     // movements; that signal was replaced by this
                     // amplitude one because a slow hard shake read as
                     // nothing; 4.0 worked but was too easy; 7.0 was
                     // reported as not working, though the motion
                     // permission was broken at that time too, so that
                     // report does NOT prove 7.0 was too high.
                     //
                     // ?dizzydebug=1 prints the peak of the last shake
                     // next to this number. If a shake stops landing, that
                     // reading says whether the floor is above the phone's
                     // actual amplitude, which is the only way to know.
                     //
                     // Measured, per frame:
                     //   hand tremor 2.48, walking 3.47, a tap 5.1,
                     //   gentle 0.6g shake 4.88 -> silent
                     //   easy 0.9g shake 8.28    -> just under this floor
                     //   2g shake 20+            -> fully dizzy

  // --- desktop: cursor shaking ---
  C_GAIN: 0.12,      // jerk → energy (px/ms)
  C_FLOOR: 5.0,      // normal mousing never crosses this. Measured: a
                     // floor of 1.2 let ordinary mouse activity feed the
                     // effect (the eyes were fully dizzy while the user
                     // was just moving the pointer around), so the floor
                     // is set well above hand tremor and stray jumps.
                     // A deliberate back-and-forth shake clears it easily.

  // --- energy ---
  DECAY: 0.962,      // per 16.67ms frame. ~1s tail after the motion stops
                     // (0.90 settled in 0.4s, which read as a switch
                     // rather than the eyes slowly coming back to senses)
  FULL: 1.0,         // energy that counts as fully dizzy
  MAX: 3.0,          // clamp: a dropped phone must not break it

  // --- rendering ---
  R: 6,              // the eyes' existing sober orbit radius
  ROLL_RX: 4.5,      // dizzy roll, ELLIPTICAL: 4.5 x 11 on a 16x30 eye.
  ROLL_RY: 11,       // The glint is not clipped, it's white-on-white —
                     // a circular roll would carry it outside the dark
                     // oval and the eye would look empty at the extremes.
  SPIN_MIN: 0.8,     // rad/s when barely dizzy
  SPIN_MAX: 7.0,     // rad/s at full dizzy (~1.1 turns/sec)
  COUNTER: true,     // one eye clockwise, the other anticlockwise

  // --- the ovals themselves rattle side to side ---
  OVAL_SHAKE: 4,     // max horizontal px. The oval's semi-axis is 8 and
                     // the glint's is 5.85, so 4 keeps the highlight
                     // solidly inside the dark shape at the extremes.
  SHAKE_SPEED: 28,   // rad/s ≈ 4.5Hz — about 4-5 left-right swings
                     // across the decay tail before it settles

  // --- reduced motion ---
  REDUCED_CAP: 0.35, // vestibular safety: a gentle sway, not a windmill.
                     // Set to 0 to disable the effect entirely there.
}

/* ------------------------------------------------------------------ */
/* pure maths                                                          */
/* ------------------------------------------------------------------ */

// Estimate gravity, subtract it, and report how far the device has been
// pushed AWAY from gravity, in m/s².
//
// Amplitude, deliberately, NOT the frame-to-frame change. A change-based
// measure scales with shake frequency: shake the phone hard but slowly
// and the per-frame delta stays small, so it reads as nothing at all.
// How far the acceleration deviates from gravity is what "aggressive
// movement" actually means, and it reads the same at any speed.
export function stepGravity(prev, a, cfg = DIZZY) {
  const g0 = prev.g
  if (!g0) {
    // First reading IS gravity. Starting the estimate at zero instead
    // makes the filter converge from nothing, which banks a phantom
    // shake — the eyes would go dizzy the moment the page opened.
    return { g: { x: a.x, y: a.y, z: a.z }, lin: { x: 0, y: 0, z: 0 }, mag: 0 }
  }
  const g = {
    x: g0.x * cfg.LP + a.x * (1 - cfg.LP),
    y: g0.y * cfg.LP + a.y * (1 - cfg.LP),
    z: g0.z * cfg.LP + a.z * (1 - cfg.LP),
  }
  const lin = { x: a.x - g.x, y: a.y - g.y, z: a.z - g.z }
  return { g, lin, mag: Math.hypot(lin.x, lin.y, lin.z) }
}

// Frame-rate independent energy decay.
export function decayEnergy(energy, dtMs, cfg = DIZZY) {
  return energy * Math.pow(cfg.DECAY, dtMs / 16.67)
}

export function dizzyFrom(energy, cfg = DIZZY) {
  return Math.min(1, Math.max(0, energy / cfg.FULL))
}

// How much of a reading to bank as energy (deadzone applied). Used for
// both sources: accelerometer deviation in m/s², cursor jerk in px/ms.
export function energyFrom(v, floor, gain) {
  return Math.max(0, v - floor) * gain
}

// Vestibular safety: cap the effect when the OS asks for less motion.
export function capForReduced(dizzy, reduced, cfg = DIZZY) {
  return reduced ? Math.min(dizzy, cfg.REDUCED_CAP) : dizzy
}

// The per-eye offsets. At dizzy = 0 this returns gaze*R for BOTH eyes —
// byte-identical to the pre-dizzy build — and everything scales in from
// there, so a phone sitting still is untouched.
//
// While dizzy the sober gaze fades out (a dizzy person is not tracking
// anything), which also keeps the glint inside the oval instead of
// stacking the two offsets together.
export function eyeOffsets(dizzy, spin, gaze, cfg = DIZZY) {
  const d = Math.min(1, Math.max(0, dizzy))
  const gazeW = 1 - d
  const gx = gaze.x * cfg.R * gazeW
  const gy = gaze.y * cfg.R * gazeW
  const rx = cfg.ROLL_RX * d
  const ry = cfg.ROLL_RY * d
  const rSpin = cfg.COUNTER ? -spin : spin + Math.PI * d
  return {
    left: { x: gx + Math.cos(spin) * rx, y: gy + Math.sin(spin) * ry },
    right: { x: gx + Math.cos(rSpin) * rx, y: gy + Math.sin(rSpin) * ry },
  }
}

// The dark ovals rattle left and right on top of the glints' roll — the
// eyes being physically shaken. The amplitude rides the SAME dizzy value,
// so it damps to nothing by itself and needs no separate timeline: it
// shakes, it slows, it goes back to normal. Phase-continuous, so there is
// no snap when it reaches zero.
export function ovalShake(dizzy, phase, cfg = DIZZY) {
  const d = Math.min(1, Math.max(0, dizzy))
  return Math.sin(phase) * cfg.OVAL_SHAKE * d
}

/* ------------------------------------------------------------------ */
/* the singleton                                                       */
/* ------------------------------------------------------------------ */

let subs = new Set()
let energy = 0
let gravState = {}       // { g, lin } for the accelerometer
let dizzy = 0
let loopId = 0
let reduced = false
let armed = false
let motionGranted = false  // permission was given at some point
let listeningMotion = false
let cursorPrev = null    // { x, y, t, vx, vy }
let motionEvents = 0     // devicemotion events actually received
let peakMag = 0          // decaying peak of the recent motion amplitude
// unknown | granted | denied | unavailable | error
let permState = 'unknown'

function emit() {
  const d = capForReduced(dizzy, reduced)
  subs.forEach((cb) => cb(d))
}

// One rAF, alive only while there is energy to spend.
function ensureLoop() {
  if (loopId) return
  let last = performance.now()
  const tick = (now) => {
    const dt = Math.min(64, now - last)
    last = now
    energy = decayEnergy(energy, dt)
    dizzy = dizzyFrom(energy)
    emit()
    if (energy < 0.002) {
      energy = 0
      dizzy = 0
      loopId = 0
      emit()
      return
    }
    loopId = requestAnimationFrame(tick)
  }
  loopId = requestAnimationFrame(tick)
}

function bank(v, floor, gain) {
  const add = energyFrom(v, floor, gain)
  if (add <= 0) return
  energy = Math.min(DIZZY.MAX, energy + add)
  ensureLoop()
}

/* --- accelerometer (phones/tablets) --- */

function onMotion(e) {
  const a = e.accelerationIncludingGravity
  if (!a || (a.x == null && a.y == null && a.z == null)) return
  motionEvents++
  const st = stepGravity(gravState, { x: a.x || 0, y: a.y || 0, z: a.z || 0 })
  gravState = { g: st.g, lin: st.lin }
  // decaying peak of the motion amplitude: what the last shake actually
  // reached, in m/s², so the floor can be set against a real reading
  // instead of a guess. Drains in a couple of seconds.
  peakMag = Math.max(st.mag, peakMag - 0.15)
  // No frame-rate normalisation: this is an amplitude in m/s², so a 120Hz
  // sensor and a 60Hz sensor report the same number for the same shake.
  bank(st.mag, DIZZY.FLOOR, DIZZY.GAIN)
}

function startMotion() {
  if (listeningMotion) return
  listeningMotion = true
  // Re-seed gravity from the next reading. The phone has probably been
  // moved while the tab was hidden, and comparing against the OLD gravity
  // estimate would show that as one enormous deviation.
  gravState = {}
  window.addEventListener('devicemotion', onMotion)
}

function stopMotion() {
  if (!listeningMotion) return
  listeningMotion = false
  window.removeEventListener('devicemotion', onMotion)
}

/* --- cursor (desktop) --- */

function onMouse(e) {
  const t = e.timeStamp || performance.now()
  // Fresh start whenever the cursor has been quiet for a moment. Without
  // this, a JUMP (window refocus, viewport/emulation change, or simply
  // coming back to the window) reads as a huge velocity change and fires
  // the effect with no shake at all — measured as the eyes still rolling
  // -18px three seconds after a shake had ended.
  if (!cursorPrev || t - cursorPrev.t > 200) {
    cursorPrev = { x: e.clientX, y: e.clientY, t, vx: 0, vy: 0 }
    return
  }
  const dt = Math.min(64, Math.max(4, t - cursorPrev.t))
  const vx = (e.clientX - cursorPrev.x) / dt
  const vy = (e.clientY - cursorPrev.y) / dt
  // the velocity CHANGE is the shake signal: normal mousing holds a
  // steady velocity, a shake reverses direction several times a second
  const jerk = Math.hypot(vx - cursorPrev.vx, vy - cursorPrev.vy) * (16.67 / dt)
  cursorPrev = { x: e.clientX, y: e.clientY, t, vx, vy }
  bank(jerk, DIZZY.C_FLOOR, DIZZY.C_GAIN)
}

/* --- public --- */

// Called from a user gesture. iOS refuses motion access otherwise; no
// prompt is ever shown by us, the OS one appears on the first tap.
//
// iOS asks ONCE per site, ever. If that dialog is dismissed or denied it
// never returns and the sensor is dead for good, so the one attempt we
// get has to land. 'denied' is therefore kept distinct from 'error': an
// error means iOS never actually gave an answer, and a later tap can
// still legitimately ask again.
export async function enableDizzy() {
  const DME = window.DeviceMotionEvent
  if (!DME) { permState = 'unavailable'; return false }
  try {
    if (typeof DME.requestPermission === 'function') {
      const res = await DME.requestPermission()
      if (res !== 'granted') { permState = 'denied'; return false }
    }
    permState = 'granted'
    motionGranted = true
    startMotion()
    return true
  } catch {
    permState = 'error'
    return false
  }
}

// For debugging on a device: window.__dizzyState() from the console, or
// the on-screen panel (?dizzydebug=1). Reports exactly which link in the
// chain is broken: permission never asked / asked and refused / granted
// but no events arriving / events arriving but below the threshold.
export function dizzyState() {
  return {
    permission: permState,
    listening: listeningMotion,
    armed,
    dizzy,
    energy: +energy.toFixed(3),
    motionEvents,
    peakMag: +peakMag.toFixed(2),
  }
}

// Wire up whichever source this device has. Desktop needs no permission,
// so cursor shaking is live immediately; touch devices get motion access
// requested silently on the first tap — the easter egg is never announced.
export function armDizzy() {
  if (armed || typeof window === 'undefined') return
  armed = true
  // Reachable from a console on the device (Safari -> Web Inspector):
  // window.__dizzyState() reports whether motion access was granted,
  // denied, or never answered. Exactly the question you cannot otherwise
  // ask on a phone.
  window.__dizzyState = dizzyState
  reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (window.matchMedia('(pointer: fine)').matches) {
    window.addEventListener('mousemove', onMouse, { passive: true })
  }
  const coarse = window.matchMedia('(pointer: coarse)').matches
  if (coarse && 'DeviceMotionEvent' in window) {
    // iOS and Android differ here, and it is worth branching.
    //
    // iOS gates motion behind a prompt that can only be raised from a
    // gesture, and only ever asks ONCE per site — so the ask has to be
    // timed carefully. A shake cannot ask for itself either, since
    // detecting a shake is exactly what the permission gates. So we ask
    // at the EARLIEST possible touch: pointerdown/touchstart fire at the
    // start of the very first interaction.
    //
    // Chrome on Android also exposes requestPermission(), but access is
    // granted by default there, so it resolves 'granted' with no dialog.
    // Making those users tap before the sensors wake up is pointless, so
    // it starts immediately and only falls back to the gesture path if
    // the attempt errored (a site whose motion-sensors setting is "ask").
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

    const askOnGesture = () => {
      let asking = false
      const EVENTS = ['pointerdown', 'touchstart', 'pointerup', 'click']
      const attempt = async () => {
        if (asking) return
        asking = true
        const ok = await enableDizzy()
        asking = false
        if (ok || permState === 'denied' || permState === 'unavailable') {
          EVENTS.forEach((n) => document.removeEventListener(n, attempt))
        }
      }
      EVENTS.forEach((n) => document.addEventListener(n, attempt, { passive: true }))
    }

    if (isIOS && typeof window.DeviceMotionEvent.requestPermission === 'function') {
      askOnGesture()
    } else {
      enableDizzy().then((ok) => {
        if (!ok && permState === 'error') askOnGesture()
      })
    }
  }
  document.addEventListener('visibilitychange', () => {
    // Resume on the GRANT, not on the current listener state: stopMotion()
    // clears listeningMotion, so checking it here meant that once the tab
    // had been hidden a single time, motion never came back.
    if (document.hidden) stopMotion()
    else if (motionGranted) startMotion()
  })
}

export function onDizzy(cb) {
  subs.add(cb)
  return () => subs.delete(cb)
}
