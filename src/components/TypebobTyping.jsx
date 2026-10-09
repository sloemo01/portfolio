// TypebobTyping — typebob's typing scene, hosted in the portfolio.
//
// Ported from typebob (~/Desktop/typebob/app/src/App.jsx). A paragraph sits
// in its slot from the very first frame (every character already in layout,
// invisible), so the text block never reflows and never jiggles: typing just
// fades the characters in, and the caret GLIDES from slot to slot (including
// across line wraps). Bob sits at the write head (just right of the blinking
// caret where the next character spawns) and rides it as the paragraph
// grows, switching faces as the words come out. When only the final "." is
// left, bob slides onto the period's own spot and BECOMES it: every shape
// gathers into a circle of the period's exact ink size, colour and position.
// The paragraph is complete, the full stop rests, then the dot LIFTS OFF and
// the run loops.
//
// Portfolio adaptations:
//   - the run text arrives via props (one run by default)
//   - every rect read is normalized by the body zoom — the desktop fit
//     scaler divides rects, and a px value written back INSIDE the zoomed
//     subtree would scale a second time (same normalization as App.jsx)
//   - the demo body-switcher bar is removed
//   - styles live in ./typebob.css, scoped under .tb-scene

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Stage from "./Stage";
import DATA from "../data.json";
import { smooth5, lerpColor, parseColor } from "../engine/geom";
import { CLOUD_FILL, SQUARE_FILL, HEX_FILL, PEBBLE_FILL, TRI_FILL, SB_FILL, TRIGON_FILL, DROPLET_FILL, DIA_FILL } from "../engine/morph";
import "./typebob.css";

const VB = DATA.viewBox;

const DEFAULT_TEXT =
  "Hey, I design and build playful, tactile user interfaces, 3D stuff and brand related works that you won't forget.";
// THE FACE TOUR (1-based, all 24 faces exactly once). A run opens on face 1
// (idle); the moment typing begins bob morphs into face 2 (three dots) to
// announce he is typing, then walks the whole catalogue — one real face->face
// morph per face, each landing before the next starts, so no face is ever
// skipped. The final "." is bob's — never typed out.
const DEFAULT_FACES = [
  2,
  17, 8, 11, 7, 9, 14, 24, 21, 1,
  3, 4, 5, 6, 10, 12, 13, 15, 16, 18, 19, 20, 23,
  22,   // closes on the check — done
];

const TEXT_INK = "#f2f2f2";

// texts that have finished typing ONCE in this JS session. Switching pages
// unmounts/remounts the scene, but it must NOT retype what is already down —
// only a real reload re-initializes this module and replays the typing.
const TYPED_ONCE = new Set();
// debug probe (read-only): inspect the registry from the console
if (typeof window !== "undefined") window.__typedOnce = TYPED_ONCE;

// every body from the bob app, with its own fill (kept from typebob; the
// scene renders the plain circle unless a body morph is ever triggered)
const BODIES = [
  { key: "circle", fill: "#D9D9D9" },
  { key: "cloud", fill: CLOUD_FILL },
  { key: "square", fill: SQUARE_FILL },
  { key: "hexagon", fill: HEX_FILL },
  { key: "pebble", fill: PEBBLE_FILL },
  { key: "triangle", fill: TRI_FILL },
  { key: "starburst", fill: SB_FILL },
  { key: "trigon", fill: TRIGON_FILL },
  { key: "droplet", fill: DROPLET_FILL },
  { key: "diamond", fill: DIA_FILL },
];
// Two pacing sets. The INTRO (home page, while the design scene is running)
// keeps the original deliberate pace — bob is "writing" during the show and
// a blur there reads wrong. Everywhere else (page switches, other pages) it's
// fast: the text is already part of the design, nobody needs to watch it.
const PACE_SLOW = {
  WAKE_MS: 780,        // the bloom (period -> face) at the new write head
  IDLE_MS: 900,        // beat on the idle face before typing starts
  CPS: 24,             // characters per second
  FACE_MIN_MS: 150,    // shortest budget one face gets (morph + beat)
  CHAR_SETTLE_MS: 170, // beat after the last character lands, before the gather
  DOT_MS: 850,         // the gather (slide onto the period + collapse)
  DOT_HOLD: 1200,      // how long the full stop rests
  RELEASE_MS: 400,     // the TEXT fades fully around the resting period
  LIFT_MS: 640,        // the dot glides across to the next write head
  MOVE_MS: 700,        // the walk's duration before typing resumes
};
const PACE_FAST = {
  WAKE_MS: 600,
  IDLE_MS: 380,
  CPS: 140,            // characters per second
  FACE_MIN_MS: 95,     // shortest budget one face gets (morph + beat)
  CHAR_SETTLE_MS: 100,
  DOT_MS: 700,
  DOT_HOLD: 900,
  RELEASE_MS: 300,
  LIFT_MS: 520,
  MOVE_MS: 520,
};
const BODY_MORPH_MS = 800;  // a body switch is a real morph, never a snap
const GLIDE_TAU = 34;       // ms; the write head's glide, so the caret never jumps
const MOVE_TAU = 130;       // ms; the slowed glide while bob walks between paragraphs

// the desktop fit scaler puts `zoom: var(--fit)` on `body`: rect reads come
// back in zoomed device px, while any px written back inside the zoomed
// subtree is scaled again, so normalize every rect to layout px first.
const zoomNow = () =>
  typeof window === "undefined" ? 1 : parseFloat(getComputedStyle(document.body).zoom) || 1;
const rct = (el) => {
  const r = el.getBoundingClientRect();
  const z = zoomNow();
  return {
    left: r.left / z,
    top: r.top / z,
    bottom: r.bottom / z,
    width: r.width / z,
    height: r.height / z,
  };
};

export default function TypebobTyping({ text = DEFAULT_TEXT, texts = null, faces = DEFAULT_FACES, hostClass = "tagline", startDelay = 0, earlyOnRole = false }) {
  // the run list — computed before the state initializers so a scene whose
  // text already finished this session can OPEN on its settled pose
  const textsKey = Array.isArray(texts) && texts.length ? texts : [text];
  const doneKey = textsKey.join("\u0000");
  const doneAtMount = TYPED_ONCE.has(doneKey);
  const lastRunI = textsKey.length - 1;
  const lastRunChars = Math.max(0, textsKey[lastRunI].length - 1);
  // the intro is playing → bob types at the original pace (he is part of the
  // design show). Anywhere else → fast. Latched at mount: the pace must not
  // change mid-run when the intro hands off.
  const PACE = typeof window !== "undefined" && window.__bdsIntro ? PACE_SLOW : PACE_FAST;

  const shellRef = useRef(null);
  const lineRef = useRef(null);
  const caretRef = useRef(null);
  const glowRef = useRef(null);
  const blmRef = useRef(null);
  const bobRef = useRef(null);

  const [state, setState] = useState({
    phase: doneAtMount ? "dothold" : "wake",   // wake | idle | typing | dot | dothold | release
    run: doneAtMount ? lastRunI : 0,
    chars: doneAtMount ? lastRunChars : 0,   // chars revealed (final "." never counted)
    faceIdx: 0,      // 0-based; 0 = face 1, the idle face every run opens on
    morph: doneAtMount ? { kind: "dot", dir: "in", t: 1 } : null,
    bodyScale: 1,
    bodyFill: doneAtMount ? TEXT_INK : DATA.faces[0].color,
    dotR: 46,        // design units; recomputed per run from the real period
    dotsT: 0,        // ms since the held face landed (drives the typing bounce)
    bodyKey: "circle",   // the selected body
    bodyFrom: "circle",  // where the current body morph starts
    bodyT: 1,            // 0..1 progress of the body morph (1 = settled)
    gaze: { x: 0, y: 0 },
    blink: 0,
    restored: doneAtMount,
  });

  const ref = useRef({
    phase: doneAtMount ? "dothold" : "wake", phaseT0: performance.now(),
    run: doneAtMount ? lastRunI : 0,
    chars: doneAtMount ? lastRunChars : 0, charsDoneAt: 0,
    faceIdx: 0, morph: doneAtMount ? { kind: "dot", dir: "in", t: 1 } : null, bodyScale: 1,
    done: doneAtMount,
    bodyFill: doneAtMount ? TEXT_INK : DATA.faces[0].color,
    bodyKey: "circle", bodyFrom: "circle", bodyT: 1,
    ringFillFrom: "#D9D9D9", ringFillTo: "#D9D9D9", ringFill: "#D9D9D9", inkK: 0,
    holdT0: 0,
    blinkNext: performance.now() + 1600, blinkT0: 0, blinkOn: false,
    gazeNext: performance.now() + 1100, gazeT0: 0, gazeFrom: [0, 0], gazeTo: [0, 0], gazeDur: 400,
    caretX: null, caretY: null, caretH: 20, gap: 8, fontPx: 20, glowW: 140, glowH: 78,
    bobX: 0, bobY: 0, dotX0: 0, dotY0: 0,
    dotPos: { x: 0, y: 0 }, dotDia: 3, dotOffX: 0, dotOffY: 0, dotR: 46, endScale: 0.09,
    liftFrom: { x: 0, y: 0 }, glowKey: "",
    wakeInit: doneAtMount,
    restored: doneAtMount,
    q: -1,         // -1 = nothing toured yet · 0..n-1 = last entry started ·
                   // -2 = no tour (degenerate text), type straight through
    faceMs: 300,   // current face->face morph duration (armed per run)
    holdMs: 60,    // current beat between morphs (armed per run)
    rate: 140,     // effective chars/sec for this run (see armTour)
  });

  // the run list, readable from the rAF loop without re-arming it. `texts`
  // (array) makes ONE bob type several paragraphs in sequence: type, rest as
  // the period, lift off, type the next — no second bob spawns.
  const runsRef = useRef(textsKey.map((t) => ({ text: t, faces })));
  textsKey.forEach((t, i) => {
    if (runsRef.current[i]) {
      runsRef.current[i].text = t;
      runsRef.current[i].faces = faces;
    }
  });
  const runEls = useRef([]);

  // ---- measuring: the period's real ink, with the real text engine ---------
  const measureAll = () => {
    const R = ref.current;
    const lineEl = lineRef.current, caretEl = caretRef.current;
    if (!lineEl) return;
    const cs = getComputedStyle(lineEl);
    const fontPx = parseFloat(cs.fontSize) || 20;
    R.fontPx = fontPx;
    if (caretEl) R.caretH = caretEl.offsetHeight || fontPx * 1.1;
    R.gap = Math.max(6, Math.round(fontPx * 0.3));
    // the halo is sized from the line's own font (5.4em wide, 3em tall)
    R.glowW = Math.round(fontPx * 5.4);
    R.glowH = Math.round(fontPx * 3.0);
    const _glowEl = glowRef.current;
    if (_glowEl) { _glowEl.style.width = R.glowW + "px"; _glowEl.style.height = R.glowH + "px"; }
    // measure "." with canvas measureText: actualBoundingBox* give the glyph's
    // true INK box (an SVG getBBox returns the whole em box instead)
    try {
      const cv = document.createElement("canvas");
      const ctx = cv.getContext("2d");
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const m = ctx.measureText(".");
      const asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent;
      const lw = m.actualBoundingBoxLeft, rw = m.actualBoundingBoxRight;
      const inkW = lw + rw, inkH = asc + desc;
      if (inkW > 0 && inkH > 0 && isFinite(inkW) && isFinite(inkH)) {
        R.dotDia = Math.max(inkW, inkH);
        // ink centre relative to the glyph origin (x) / baseline (y, +down)
        R.dotOffX = (rw - lw) / 2;
        R.dotOffY = (desc - asc) / 2;
      } else {
        throw new Error("empty ink box");
      }
    } catch (err) {
      R.dotDia = fontPx * 0.11;
      R.dotOffX = fontPx * 0.03;
      R.dotOffY = -fontPx * 0.05;
    }
  };

  const recalcDot = () => {
    const R = ref.current;
    const bobEl = bobRef.current;
    const B = (bobEl && bobEl.offsetWidth) || 30;
    R.endScale = R.dotDia / B;
    R.dotR = (R.dotDia * VB) / (2 * B);
  };

  // the period's spot: glyph origin from its own span, baseline from the
  // zero-height marker that rides the text baseline
  const recalcDotPos = () => {
    const R = ref.current;
    const shellEl = shellRef.current;
    const lineEl = lineRef.current;
    const blm = blmRef.current;
    if (!shellEl || !lineEl || !blm) return;
    const total = runsRef.current[R.run % runsRef.current.length].text.length;
    const aEl = runEls.current[R.run];
    const els = (aEl || lineEl).querySelectorAll(".ch");
    const pEl = els[Math.min(total - 1, els.length - 1)];
    if (!pEl) return;
    const sr = rct(shellEl);
    const pr = rct(pEl);
    const br = rct(blm);
    R.dotPos = { x: pr.left + R.dotOffX - sr.left, y: br.bottom + R.dotOffY - sr.top };
  };

  // useLayoutEffect: a restored scene must be POSITIONED before the first
  // paint (bob's initial transform parks him off-screen)
  useLayoutEffect(() => {
    const measure = () => {
      measureAll(); recalcDot();
      // a restored scene places its resting dot immediately (the loop is
      // not ticking for it), re-anchoring on every resize
      if (ref.current.restored) {
        recalcDotPos();
        ref.current.bobX = ref.current.dotPos.x;
        ref.current.bobY = ref.current.dotPos.y;
        const bobEl = bobRef.current;
        if (bobEl) bobEl.style.transform = `translate(${ref.current.dotPos.x.toFixed(2)}px, ${ref.current.dotPos.y.toFixed(2)}px) translate(-50%, -50%)`;
        // dotR/endScale were just measured for the first time: push them to
        // the SVG so the resting dot renders at the period's real size
        setState((s) => (s.restored ? { ...s, dotR: ref.current.dotR, bodyScale: ref.current.endScale } : s));
      }
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    let raf, last = performance.now();
    const R = ref.current;
    const setPhase = (p, now) => { R.phase = p; R.phaseT0 = now; };
    // Arm the face tour for a run. The tour and the typing share ONE
    // duration: every face of run.faces gets an equal slice of the run's
    // time (a morph is ~60% of a slice, the rest is the beat where the face
    // reads), and the character walk is paced to that same duration — so bob
    // morphs THROUGH the typing and the last face lands with the last
    // character. When the natural typing time is shorter than the tour needs
    // (a face must never be a blur), the typing stretches to the tour —
    // not the other way around: morphing after the text has ended looks
    // broken, typing a beat slower does not.
    const armTour = (runObj) => {
      const li = Math.max(0, runObj.text.length - 1);
      R.q = -1;
      R.holdT0 = 0;
      if (li === 0 || !runObj.faces.length) { R.q = -2; R.rate = PACE.CPS; return; }
      const n = runObj.faces.length;
      const natural = (li / PACE.CPS) * 1000;
      const total = Math.max(natural, n * PACE.FACE_MIN_MS);
      R.rate = li / (total / 1000);
      const perFace = total / n;
      R.faceMs = Math.max(60, Math.min(560, Math.round(perFace * 0.6)));
      R.holdMs = Math.max(20, perFace - R.faceMs);
    };

    const loop = (now) => {
      const dt = Math.min(60, now - last);
      last = now;
      // a restored scene (already typed this session) only runs its rAF for
      // the resting dot's placement, never the phase machine
      if (R.restored) {
        const bobEl0 = bobRef.current;
        if (bobEl0) bobEl0.style.transform = `translate(${R.bobX.toFixed(2)}px, ${R.bobY.toFixed(2)}px) translate(-50%, -50%)`;
        raf = requestAnimationFrame(loop);
        return;
      }
      const run = runsRef.current[R.run % runsRef.current.length];
      const total = run.text.length;
      const lastIdx = total - 1;  // the period: bob becomes it

      if (R.dotDia == null) { measureAll(); recalcDot(); }

      // ---- body morph progress + fill ------------------------------------
      if (R.bodyT < 1) {
        R.bodyT = Math.min(1, R.bodyT + dt / BODY_MORPH_MS);
        if (R.bodyT >= 1) R.bodyFrom = R.bodyKey;  // settle back to plain keys
      }
      const baseOf = (k) => (k === "circle" ? DATA.faces[R.faceIdx].color : (BODIES.find((b) => b.key === k) || BODIES[0]).fill);
      const ringBase = R.bodyT < 1 ? lerpColor(R.ringFillFrom, R.ringFillTo, smooth5(R.bodyT)) : baseOf(R.bodyKey);
      R.ringFill = lerpColor(ringBase, TEXT_INK, R.inkK || 0);

      // every glow layer rides the body's own colour: write --glow-rgb on the
      // shell (cast light, hot ink and the caret halo all read it)
      const shellEl2 = shellRef.current;
      if (shellEl2) {
        const [gr, gg, gb] = parseColor(R.ringFill);
        const key2 = `${Math.round(gr)} ${Math.round(gg)} ${Math.round(gb)}`;
        if (key2 !== R.glowKey) {
          R.glowKey = key2;
          shellEl2.style.setProperty("--glow-rgb", key2);
        }
      }

      // ---- phase machine -------------------------------------------------
      if (R.phase === "wake") {
        if (!R.wakeInit) { measureAll(); recalcDot(); R.wakeInit = true; }
        const t = Math.min(1, (now - R.phaseT0) / PACE.WAKE_MS);
        const e = smooth5(t);
        R.morph = { kind: "dot", dir: "out", t: e };
        R.bodyScale = R.endScale + (1 - R.endScale) * e;
        R.bodyFill = lerpColor(TEXT_INK, DATA.faces[R.faceIdx].color, e);
        R.inkK = 1 - e;
        if (t >= 1) {
          R.morph = null; R.bodyScale = 1;
          R.bodyFill = DATA.faces[R.faceIdx].color;
          R.chars = 0; R.charsDoneAt = 0;
          R.holdT0 = now;
          setPhase("idle", now);
        }
      } else if (R.phase === "idle") {
        R.bodyFill = DATA.faces[R.faceIdx].color;
        if (now - R.phaseT0 > PACE.IDLE_MS) { armTour(run); setPhase("typing", now); }
      } else if (R.phase === "typing") {
        const want = Math.min(lastIdx, Math.floor(((now - R.phaseT0) / 1000) * R.rate));
        R.chars = want;
        // ---- the 24-face tour -------------------------------------------
        // Every face in the run's list is shown once — each a real morph that
        // LANDS before the next begins (no face is ever skipped, even when
        // the text finishes first). A face's morph is armed at the char the
        // slice says it should start on: the paragraph and the tour then run
        // out together, and the last face lands right at the last character.
        const n = run.faces.length;
        if (R.q !== -2 && n > 0 && R.chars > 0) {
          const li = Math.max(1, lastIdx);
          const wantQ = R.chars >= li ? n - 1 : Math.min(n - 1, Math.floor((R.chars / li) * n));
          const rested = R.q < 0 || now - R.holdT0 >= R.holdMs;
          if (!R.morph && R.q < wantQ && rested) {
            R.q += 1;
            R.morph = { kind: "face", j: run.faces[R.q] - 1, t: 0, prev: R.faceIdx };
          }
        }
        if (R.morph && R.morph.kind === "face") {
          R.morph.t = Math.min(1, R.morph.t + dt / Math.max(60, R.faceMs));
          if (R.morph.t >= 1) {
            R.faceIdx = R.morph.j; R.morph = null; R.holdT0 = now;
            // a settled plain circle wears the face's own colour
            R.bodyFill = DATA.faces[R.faceIdx].color;
            // the tour's LAST face just landed after the text already ended:
            // re-arm the settle so the final face gets its beat before the
            // gather into the period (it is the "done" face — it earned it)
            if (R.q >= n - 1 && R.chars >= lastIdx) R.charsDoneAt = now;
          }
        }
        if (R.chars >= lastIdx) {
          if (!R.charsDoneAt) R.charsDoneAt = now;
          // hold the gather until the tour has shown the LAST face and its
          // morph landed — the period is bob's final pose, not a cut-away
          const tourDone = R.q === -2 || R.q >= n - 1;
          if (tourDone && !R.morph && now - R.charsDoneAt >= PACE.CHAR_SETTLE_MS) {
            if (R.run < runsRef.current.length - 1) {
              // more paragraphs to go: bob does NOT gather into the period —
              // he walks over to the next paragraph's write head and keeps
              // typing. The finished paragraph stays put (no fade, no blink).
              R.run += 1;
              R.chars = 0; R.charsDoneAt = 0;
              setPhase("move", now);
            } else {
              R.dotX0 = R.bobX; R.dotY0 = R.bobY;
              measureAll(); recalcDot(); recalcDotPos();
              setPhase("dot", now);
            }
          }
        }
      } else if (R.phase === "move") {
        // the walk between paragraphs: bob stays a face the whole trip; the
        // caret's glide is slowed so the crossing reads as a real move
        R.bodyFill = DATA.faces[R.faceIdx].color;
        if (now - R.phaseT0 > PACE.MOVE_MS) { armTour(run); setPhase("typing", now); }
      } else if (R.phase === "dot") {
        const t = Math.min(1, (now - R.phaseT0) / PACE.DOT_MS);
        const e = smooth5(t);
        R.morph = { kind: "dot", dir: "in", t: e };
        R.bodyScale = 1 + (R.endScale - 1) * e;
        R.bodyFill = lerpColor(DATA.faces[R.faceIdx].color, TEXT_INK, e);
        R.inkK = e;
        if (t >= 1) setPhase("dothold", now);
      } else if (R.phase === "dothold") {
        // KEEP the collapsed pose rendered (morph = null would fall back to
        // the full face renderer): the period rests at the paragraph's end
        R.morph = { kind: "dot", dir: "in", t: 1 };
        R.bodyScale = R.endScale;
        R.bodyFill = TEXT_INK;
        R.inkK = 1;
        // a single-paragraph scene never releases: release fades the TEXT
        // out (it is the prelude to a retype). Entering it once just to mark
        // done made the finished text blink out and back.
        if (!R.done && R.run < runsRef.current.length - 1 && now - R.phaseT0 > PACE.DOT_HOLD) setPhase("release", now);
        // the last paragraph's dot has rested: this text is now "typed" for
        // the rest of the session, so a page switch restores it settled
        if (R.run >= runsRef.current.length - 1) TYPED_ONCE.add(doneKey);
      } else if (R.phase === "release") {
        // the TEXT fades around the resting period; the dot itself stays put
        // and stays visible (it is bob — he does not blink out with the words)
        R.morph = { kind: "dot", dir: "in", t: 1 };
        R.bodyScale = R.endScale;
        R.bodyFill = TEXT_INK;
        R.inkK = 1;
        if (now - R.phaseT0 > PACE.RELEASE_MS) {
          if (R.run >= runsRef.current.length - 1) {
            // the LAST paragraph: bob has become the final period — he rests
            // there. No retyping, no repeat. Register the text so a later
            // page switch remounts this scene straight into the settled pose.
            R.done = true;
            TYPED_ONCE.add(doneKey);
            setPhase("dothold", now);
          } else {
            // remember where the dot is resting: the lift starts from exactly
            // here, so there is no positional jump anywhere in the handoff
            R.liftFrom = { x: R.dotPos.x, y: R.dotPos.y };
            R.run = (R.run + 1) % runsRef.current.length;
            // a run always OPENS on the idle face; the typing face morphs in
            // when the first characters land (the list's first beats)
            R.faceIdx = 0;
            R.chars = 0; R.charsDoneAt = 0;
            R.caretX = null; R.caretY = null;   // snap the write head (invisible)
            R.wakeInit = false;
            setPhase("lift", now);
          }
        }
      } else if (R.phase === "lift") {
        // the dot LIFTS OFF the finished paragraph and glides across to the
        // next paragraph's write head — still the same tiny ink dot, no fade,
        // no respawn — then blooms into the idle face once it lands
        R.morph = { kind: "dot", dir: "in", t: 1 };
        R.bodyScale = R.endScale;
        R.bodyFill = TEXT_INK;
        R.inkK = 1;
        if (now - R.phaseT0 >= PACE.LIFT_MS) setPhase("wake", now);
      }

      // ---- write head + bob placement ------------------------------------
      const bobEl = bobRef.current, caretEl = caretRef.current;
      const shellEl = shellRef.current, lineEl = lineRef.current;
      if (bobEl && caretEl && shellEl && lineEl) {
        const sr = rct(shellEl);
        const lr = rct(lineEl);
        const B = bobEl.offsetWidth || 30;
        const aEl = runEls.current[R.run];
        const els = (aEl || lineEl).querySelectorAll(".ch");
        const head = els[Math.min(R.chars, els.length - 1)];
        const hr = head ? rct(head) : null;

        // the caret GLIDES toward the write slot — never a jump (across line
        // wraps too: it slides down-left to the start of the next line)
        let cx = R.caretX, cy = R.caretY;
        if (hr) {
          const tx0 = hr.left - lr.left;
          const ty0 = hr.top - lr.top + (hr.height - R.caretH) / 2;
          if (cx == null || cy == null) { cx = tx0; cy = ty0; }
          else {
            const k = 1 - Math.exp(-dt / (R.phase === "move" ? MOVE_TAU : GLIDE_TAU));
            cx += (tx0 - cx) * k;
            cy += (ty0 - cy) * k;
          }
        } else { cx = cx ?? 0; cy = cy ?? 0; }
        R.caretX = cx; R.caretY = cy;
        caretEl.style.transform = `translate(${cx.toFixed(2)}px, ${cy.toFixed(2)}px)`;

        // the write glow — a SMALL soft slab hugging the caret, casting a
        // fading light to its LEFT, right edge pinned under the bar
        const glowEl = glowRef.current;
        if (glowEl) {
          const ch = R.caretH || 20;
          const gw = Math.max(14, ch * 0.85);   // a tighter pool hugging the caret
          const gh = Math.max(22, ch * 1.25);
          const blur = Math.max(1.6, ch * 0.08);
          const cx0 = lr.left - sr.left + cx;
          const cy0 = lr.top - sr.top + cy + R.caretH / 2;
          glowEl.style.width = gw.toFixed(1) + "px";
          glowEl.style.height = gh.toFixed(1) + "px";
          glowEl.style.filter = `blur(${blur.toFixed(1)}px)`;
          glowEl.style.transform =
            `translate(${(cx0 + 3 - gw).toFixed(2)}px, ${(cy0 - gh / 2).toFixed(2)}px)`;
        }

        // the blink: ONE shared phase drives BOTH the caret bar and the cast
        // glow, so they pulse in step — the cursor's own 0.95s cadence
        const blinkOn = now % 950 < 513;
        const caretVisible = R.phase === "wake" || R.phase === "idle" || R.phase === "typing";
        const ciEl = caretEl.firstElementChild;
        if (ciEl) ciEl.style.opacity = caretVisible ? (blinkOn ? "1" : "0") : "";
        if (glowEl) glowEl.style.opacity = R.phase === "typing" ? (blinkOn ? "1" : "0") : "";

        // bob: a centre point in shell coordinates (the box carries
        // translate(-50%, -50%)), riding just right of the write head
        const lineX = lr.left - sr.left, lineY = lr.top - sr.top;
        const caretW = caretEl.offsetWidth || 2;
        let bx, by;
        if (R.phase === "dot" || R.phase === "dothold" || R.phase === "release") {
          const e = R.phase === "dot" ? smooth5(Math.min(1, (now - R.phaseT0) / PACE.DOT_MS)) : 1;
          bx = R.dotX0 + (R.dotPos.x - R.dotX0) * e;
          by = R.dotY0 + (R.dotPos.y - R.dotY0) * e;
        } else if (R.phase === "lift") {
          // the dot travels from the finished paragraph's full stop to the
          // new write head along an eased arc — a gentle lift, not a jump
          const e = smooth5(Math.min(1, (now - R.phaseT0) / PACE.LIFT_MS));
          const h0 = els[0];
          const h0r = h0 ? rct(h0) : null;
          let wx2, wy2;
          if (h0r) {
            const cx0 = h0r.left - lr.left;
            const cy0 = h0r.top - lr.top + (h0r.height - R.caretH) / 2;
            wx2 = lineX + cx0 + caretW + R.gap + R.dotDia / 2;
            wy2 = lineY + cy0 + R.caretH / 2;
          } else { wx2 = sr.width / 2; wy2 = sr.height / 2; }
          const arc = -20 * Math.sin(Math.PI * e);
          bx = R.liftFrom.x + (wx2 - R.liftFrom.x) * e;
          by = R.liftFrom.y + (wy2 - R.liftFrom.y) * e + arc;
        } else if (R.phase === "wake") {
          const e = smooth5(Math.min(1, (now - R.phaseT0) / PACE.WAKE_MS));
          const spawnX = lineX + cx + caretW + R.gap + R.dotDia / 2;
          const rideX = lineX + cx + caretW + R.gap + B / 2;
          bx = spawnX + (rideX - spawnX) * e;
          by = lineY + cy + R.caretH / 2;
        } else {
          bx = lineX + cx + caretW + R.gap + B / 2;
          by = lineY + cy + R.caretH / 2;
        }
        R.bobX = bx; R.bobY = by;
        bobEl.style.transform = `translate(${bx.toFixed(2)}px, ${by.toFixed(2)}px) translate(-50%, -50%)`;
      }

      // ---- eyes: gaze + blink, only while a face is actually shown ------
      if (!R.morph || R.morph.kind === "face") {
        if (now >= R.gazeNext) {
          R.gazeFrom = R.gazeTo;
          R.gazeTo = [(Math.random() * 2 - 1) * 34, (Math.random() * 2 - 1) * 26];
          R.gazeT0 = now; R.gazeDur = 380 + Math.random() * 260;
          R.gazeNext = now + 900 + Math.random() * 1600;
        }
        const gt = Math.min(1, (now - R.gazeT0) / R.gazeDur);
        const ge = gt * gt * (3 - 2 * gt);
        R.gazeX = R.gazeFrom[0] + (R.gazeTo[0] - R.gazeFrom[0]) * ge;
        R.gazeY = R.gazeFrom[1] + (R.gazeTo[1] - R.gazeFrom[1]) * ge;
        if (now >= R.blinkNext) { R.blinkOn = true; R.blinkT0 = now; R.blinkNext = now + 2200 + Math.random() * 3200; }
        if (R.blinkOn) {
          const bt = (now - R.blinkT0) / 150;
          R.blink = bt >= 1 ? 0 : Math.sin(Math.PI * Math.min(1, bt));
          if (bt >= 1) R.blinkOn = false;
        } else R.blink = 0;
      }

      setState({
        phase: R.phase,
        run: R.run,
        chars: R.chars,
        faceIdx: R.faceIdx,
        morph: R.morph,
        bodyScale: R.bodyScale,
        bodyFill: R.bodyFill,
        dotR: R.dotR,
        dotsT: R.faceIdx === 1 && !R.morph ? now - R.holdT0 : 0,
        bodyKey: R.bodyKey,
        bodyFrom: R.bodyFrom,
        bodyT: R.bodyT,
        ringFill: R.ringFill,
        gaze: { x: R.gazeX || 0, y: R.gazeY || 0 },
        blink: R.blink || 0,
      });
      raf = requestAnimationFrame(loop);
    };
    let waitTimer = 0;
    const startLoop = () => {
      last = performance.now();
      R.phase = "wake";
      R.phaseT0 = performance.now();
      R.blinkNext = performance.now() + 1600;
      R.gazeNext = performance.now() + 1100;
      raf = requestAnimationFrame(loop);
    };
    const begin = () => {
      if (startDelay > 0) waitTimer = window.setTimeout(startLoop, startDelay);
      else startLoop();
    };
    const onDone = () => {
      window.removeEventListener("bds:role-done", onDone);
      window.removeEventListener("bds:intro-done", onDone);
      clearTimeout(waitTimer);
      // the intro hides this scene until its handoff; typing early means
      // lifting that hide ourselves so the tagline is visible now
      const el = shellRef.current;
      if (el) {
        el.style.removeProperty("clip-path");
        el.style.removeProperty("opacity");
      }
      begin();
    };
    if (R.restored) {
      // already typed this session: nothing to start, no intro gate
      return () => {
        cancelAnimationFrame(raf);
      };
    }
    if (window.__bdsIntro) {
      // the intro is designing the site: bob types once the handoff lands.
      // On the home the tagline types EARLY: the moment the role
      // (design · motion · code) finishes being designed — the intro keeps
      // designing the rest of the page around it. intro-done stays as the
      // fallback (skip/click-through) and the safety net must OUTLAST the
      // whole intro (~19.5s + the handoff).
      if (earlyOnRole) window.addEventListener("bds:role-done", onDone);
      window.addEventListener("bds:intro-done", onDone);
      waitTimer = window.setTimeout(onDone, 26000);
    } else {
      begin();
    }
    return () => {
      window.removeEventListener("bds:role-done", onDone);
      window.removeEventListener("bds:intro-done", onDone);
      cancelAnimationFrame(raf);
      clearTimeout(waitTimer);
    };
  }, []);

  const run = runsRef.current[state.run % runsRef.current.length];
  const chars = state.chars;
  // caret shows at the write head except while the period holds/releases
  const caretOn = state.phase === "wake" || state.phase === "idle" || state.phase === "typing" || state.phase === "move";

  return (
    <div className={"tb-scene " + hostClass} ref={shellRef} data-phase={state.phase} data-run={state.run} data-face={state.faceIdx} data-body={state.bodyKey} data-restored={state.restored ? "1" : undefined}>
      {/* the write glow sits BEFORE #line in tree order: both are positioned
          siblings, so paint order is tree order — the text renders over the
          glow and stays crisp inside the pool of light */}
      <i id="glow" ref={glowRef} className={state.phase === "typing" ? "on" : ""} aria-hidden="true" />
      <div id="line" ref={lineRef}>
        {runsRef.current.map((r2, ri) => {
          const past = ri < state.run;
          const active = ri === state.run;
          // parked while bob lifts between runs (all spans hidden, like a
          // fresh run); finished paragraphs come back the moment it wakes
          const parked = state.phase === "wake" || state.phase === "lift";
          const revealed = (i) => !parked && (past || (active && i < chars));
          return (
            <div key={ri} className="tb-run" ref={(n) => { runEls.current[ri] = n; }}>
              {r2.text.split("").map((ch, i) => (
                <span key={i} className={"ch" + (revealed(i) && i < r2.text.length - 1 ? " on" : "")}>{ch}</span>
              ))}
              {active ? (
                <>
                  <i id="blm" ref={blmRef} aria-hidden="true" />
                  <span id="caret" ref={caretRef} className={caretOn ? "on" : ""} aria-hidden="true"><i /></span>
                </>
              ) : null}
            </div>
          );
        })}
      </div>
      <div id="bob" ref={bobRef} aria-hidden="true">
        <Stage
          faceIdx={state.faceIdx}
          color={DATA.faces[state.faceIdx].color}
          bodyFill={state.bodyFill}
          dotInk={TEXT_INK}
          dotR={state.dotR}
          gaze={state.gaze}
          blink={state.blink}
          morph={state.morph}
          bodyScale={state.bodyScale}
          dotsT={state.dotsT}
          bodyFrom={state.bodyFrom}
          bodyKey={state.bodyKey}
          bodyT={state.bodyT}
          ringFill={state.ringFill}
        />
      </div>
    </div>
  );
}
