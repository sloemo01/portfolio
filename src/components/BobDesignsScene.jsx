// BobDesignsScene — the opening: bob (with the Figma cursor) designs the REAL
// site, element by element, then steps away leaving the original untouched.
//
// Architecture: there is NO replica. The overlay is transparent and only
// carries the Figma UI (selection bounds, handles, radius dots, size chips),
// the cursor and bob. The page's pieces are hidden at first paint (clip +
// opacity, set in a layout effect so nothing ever flashes) and every beat then
// DRIVES THE REAL ELEMENT:
//   1. DRAG — clip-path opens from the element's top-left corner while the
//      selection UI rides the growing bounds and the size chip counts up.
//   2. ROUND — the element's own border-radius animates 0 -> its real value
//      (corner shapes); pills keep a round front while they stretch.
//   3. CRAFT — bob designs the INSIDE as SVG: every label is split into
//      character spans and written left-to-right under the cursor, the clock
//      tiles pop in one by one, the nav icons drop in with their labels, the
//      LIVE chip writes itself, and the Spotify glyph is pen-traced as a
//      stroke and then filled — a real vector draw on the real path.
// The cursor sweeps each piece while crafting it, and the run ends settling
// down next to the last element made. At the end every inline style is
// REMOVED — what remains is exactly the page the site rendered, so the
// handoff is seamless by construction. The rig comes from the Figma file
// "Untitled" node 0:3: cursor paths verbatim, bob LOCKED at his fixed offset
// from the cursor tip, riding rigid, no lag.
//
// Debug: load with ?bdsfix=<0..1> to freeze one static frame at that fraction
// of the timeline; ?bdsdebug=1 prints the DOM measurements on the page.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Stage from "./Stage";
import DATA from "../data.json";
import { smooth5 } from "../engine/geom";
import "./bobdesigns.css";

// The site's first paint belongs to the intro. This module is imported by App
// before any typing scene mounts, so the flag is already up when they check it
// (an effect-time flag loses the race). The intro clears it at the handoff and
// dispatches "bds:intro-done" — the typing starts only then.
if (typeof window !== "undefined") window.__bdsIntro = true;

// face numbers are 1-based in the tables; the engine indexes from 0
const FACE_DRAW = 10; // face 11: pen, he is drawing
const FACE_DONE = 21; // face 22: check, done

const BOB_BOX = 845.708;   // the engine's design box (Figma Ellipse 8 diameter)

// ---- Figma 0:3 geometry (verbatim from the downloaded node, do not round) --
const CURSOR_STROKE_D = "M2.41793 93.6625C-12.6764 34.4064 45.5982 -16.8173 102.208 5.2191L103.545 5.75328L588.902 204.725C650.621 230.027 654.165 316.1 594.735 346.39L398.034 446.644L271.379 627.48C233.112 682.116 148.369 666.627 131.903 601.988L2.41793 93.6625ZM87.9931 43.6898C62.1422 33.0923 35.2521 56.4672 42.1484 83.5414L171.635 591.867C179.445 622.529 219.644 629.876 237.796 603.959L365.022 422.308C368.496 417.349 373.133 413.318 378.527 410.569L576.118 309.861C604.089 295.604 602.652 255.299 574.031 242.948L573.351 242.661L87.9931 43.6898Z";
const CURSOR_FILL_D = "M42.1488 83.5416C35.2522 56.4673 62.1422 33.092 87.9933 43.6896L573.35 242.661C602.628 254.663 604.309 295.493 576.118 309.861L378.527 410.568C373.133 413.318 368.496 417.349 365.023 422.308L237.796 603.959C219.644 629.877 179.446 622.529 171.635 591.867L42.1488 83.5416Z";
const FIG_TIP = [59.5, 44.8];      // the cursor tip apex, Figma space
const BOB_OFF = [0.88536, 0.91885]; // bob centre offset from the tip, box fractions
const K45 = 0.2929;                 // 1 - cos45: how far the corner dot sits inside

const FIGMA_BLUE = "#0D99FF";
const CHAR_MS = 28; // one written character

// The beats, in choreography order: the card and its content top-to-bottom,
// then the bottom row, then the floating widgets above. [drag, round, craft] ms.
const BEATS = [
  { id: "card", sel: ".card", mode: "corner", ph: [820, 380, 180] },
  { id: "clock", sel: ".split-flap-text", mode: "edge", ph: [240, 0, 340] },
  { id: "tile", sel: ".photo-tile", mode: "corner", ph: [380, 220, 150] },
  { id: "name", sel: ".name", mode: "write", ph: [0, 0, 360] },
  { id: "role", sel: ".role", mode: "write", ph: [0, 0, 800] },
  { id: "meta", sel: ".meta-row", mode: "write", ph: [0, 0, 880] },
  { id: "resume", sel: ".view-resume", mode: "edge", ph: [350, 210, 620] },
  { id: "wwm", sel: ".work-with-me", mode: "edge", ph: [350, 210, 620] },
  { id: "socials", sel: ".home-socials", mode: "edge", ph: [300, 0, 280] },
  { id: "nav", sel: ".nav-bar", mode: "edge", ph: [420, 0, 0] },
  { id: "glint", sel: ".nav-glint", mode: "corner", ph: [260, 170, 0] },
  { id: "spotify", sel: ".spotify-btn", mode: "corner", ph: [290, 180, 780], derive: "day" },
  { id: "day", sel: ".day-slider", mode: "edge", ph: [390, 210, 800] },
];
const HIDE_EXTRA = [".tb-scene"]; // never seen during the intro; owned by the typing
const TRAVEL_MS = 260;   // the rig glides between elements
const LEAD_MS = 420;     // fade-in + settle before the first shape
const HOLD_MS = 1000;    // rest at the end while the check face lands
const HANDOFF_MS = 700;  // the Figma UI + rig fade away

const GAZE_0 = { x: 0, y: 0 };
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// "20px" / "50%" / "13.5px 13.5px 13.5px 13.5px" -> tokens; null when zero
function parseRadius(str) {
  if (!str) return null;
  const toks = str.trim().split(/\s+/).map((t) => {
    const m = t.match(/(-?[\d.]+)(px|%)?/);
    return m ? { v: parseFloat(m[1]), u: m[2] || "px" } : null;
  }).filter(Boolean);
  if (!toks.length || toks.every((t) => t.v === 0)) return null;
  return toks;
}
const radiusStr = (toks, f) => toks.map((t) => `${(t.v * f).toFixed(2)}${t.u}`).join(" ");
const radPxOf = (toks, w, h) => {
  const t = toks[0];
  return t.u === "%" ? (t.v / 100) * Math.min(w, h) : t.v;
};
const radiusCapStr = (toks, w, h, cap) => `${Math.min(radPxOf(toks, w, h), Math.max(0, cap)).toFixed(1)}px`;

// shared by the layout hide and the main effect: home = where the intro runs
const isHomeHash = () => {
  try {
    const h = window.location.hash.replace(/^#\/?/, "");
    return h === "" || h === "home";
  } catch {
    return true;
  }
};

export default function BobDesignsScene() {
  const rootRef = useRef(null);
  const cursorRef = useRef(null);
  const bobRef = useRef(null);
  const selRefs = useRef({});
  const selBoundsRefs = useRef({});
  const handleRefs = useRef({});
  const selChipRefs = useRef({});
  const dotRefs = useRef({});
  const liveSelRef = useRef(null);
  const dragChipRef = useRef(null);
  const dragChipTextRef = useRef(null);
  const rChipRef = useRef(null);
  const rChipTextRef = useRef(null);
  const sceneRef = useRef(null);
  const hiddenRef = useRef(null);
  const [scene, setScene] = useState(null);
  const [face, setFace] = useState({ idx: FACE_DRAW, morph: null });
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const [fix] = useState(() => {
    try { return new URLSearchParams(window.location.search).get("bdsfix"); } catch { return null; }
  });
  const [dbgOn] = useState(() => {
    try { return new URLSearchParams(window.location.search).has("bdsdebug"); } catch { return false; }
  });
  const [dbg, setDbg] = useState(null);

  // Hide the page's pieces BEFORE first paint, so the start is a clean sheet
  // and nothing ever flashes. The card's shadow is suppressed too: a clip-path
  // clips it away anyway, so it fades back in with the card's beat.
  useLayoutEffect(() => {
    // never hide anything when the scene mounts off-home: an HMR remount on
    // another page used to leave that page's nav + typing hidden forever
    if (!isHomeHash()) return;
    const hidden = [];
    const sels = BEATS.map((b) => b.sel).concat(HIDE_EXTRA);
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) continue;
      // remember the element's own inline opacity BEFORE the hide zeros it:
      // the craft capture (mkChars/mkFade) would otherwise read "0" and the
      // restore would write that 0 straight back — the name/role vanished
      // right after their write beats finished
      el.__bds0 = el.style.opacity || "";
      el.style.clipPath = "inset(0 100% 100% 0)";
      el.style.opacity = "0";
      hidden.push(el);
    }
    const cardEl = document.querySelector(".card");
    let shadow = null;
    if (cardEl) {
      const bs = getComputedStyle(cardEl).boxShadow || "";
      const mm = bs.match(/rgba?\(([\d.,\s]+)\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/);
      if (mm) {
        const parts = mm[1].split(",").map((v) => parseFloat(v));
        shadow = { rgb: `${parts[0]},${parts[1]},${parts[2]}`, a: parts.length > 3 ? parts[3] : 1, dx: parseFloat(mm[2]), dy: parseFloat(mm[3]), blur: parseFloat(mm[4]) };
      }
      cardEl.style.boxShadow = "none";
    }
    hiddenRef.current = { hidden, shadow, restores: [] };
    return () => {
      const h = hiddenRef.current;
      if (h) {
        for (const el of h.hidden) {
          el.style.removeProperty("clip-path");
          el.style.removeProperty("opacity");
          el.style.removeProperty("border-radius");
        }
        for (const r2 of h.restores) {
          if (r2.trace) {
            for (const p of ["stroke", "stroke-width", "stroke-dasharray", "stroke-dashoffset", "fill-opacity"]) r2.el.style.removeProperty(p);
            try { r2.el.removeAttribute("pathLength"); } catch { /* noop */ }
          } else if (r2.kids) {
            for (const k of r2.kids) {
              k.el.style.removeProperty("stroke-dasharray");
              k.el.style.removeProperty("stroke-dashoffset");
            }
          } else if (r2.wipe) {
            r2.el.style.removeProperty("clip-path");
          } else if (r2.node) {
            try { r2.el.remove(); } catch { /* noop */ }
          } else {
            if (r2.text != null) {
              r2.el.textContent = r2.text;
              r2.el.style.removeProperty("white-space");
            }
            // write the ORIGINAL inline opacity back ("" clears it): blindly
            // removing it wiped React-controlled values — the day-live button
            // carries `opacity: 0.45` until the slider is moved, and removing
            // it left the button white instead of greyed out
            if (r2.op !== undefined) r2.el.style.opacity = r2.op;
            else r2.el.style.removeProperty("opacity");
          }
        }
      }
      const c = document.querySelector(".card");
      if (c) c.style.removeProperty("box-shadow");
      hiddenRef.current = null;
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const fixMode = fix != null;

    // this intro belongs to the home page: a fresh load is redirected to
    // #home before render, and navigating away mid-intro ends it cleanly
    // (otherwise the cursor + frames would keep drawing over the new page)
    const onHomeNow = () => {
      const h = window.location.hash.replace(/^#\/?/, "");
      return h === "" || h === "home";
    };
    const standDown = () => {
      const h = hiddenRef.current;
      if (h) {
        for (const el of h.hidden) {
          el.style.removeProperty("clip-path");
          el.style.removeProperty("opacity");
          el.style.removeProperty("border-radius");
        }
        h.restores.length = 0;
      }
      const c0 = document.querySelector(".card");
      if (c0) c0.style.removeProperty("box-shadow");
      // release every typer: without this the intro flag stayed true and bob
      // never typed on the page the user landed on
      window.__bdsIntro = false;
      try { window.dispatchEvent(new Event("bds:intro-done")); } catch { /* noop */ }
    };
    // the ONE shared finish: the loop's end AND a mid-intro navigation both
    // go through it. A stalled/background rAF (loop paused) must never strand
    // the page half-hidden with the intro flag still set.
    const finishNow = () => {
      const s = sceneRef.current;
      if (!s || s.finished) return;
      s.finished = true;
      if (s.restoreAll) s.restoreAll(); else standDown();
      window.__bdsIntro = false;
      try { window.dispatchEvent(new Event("bds:intro-done")); } catch { /* noop */ }
      setLeaving(true);
      s.leaveTimer = window.setTimeout(() => setGone(true), HANDOFF_MS + 60);
    };
    if (!onHomeNow()) { standDown(); return; }
    const onHashAway = () => { if (!onHomeNow()) finishNow(); };
    window.addEventListener("hashchange", onHashAway);

    // ?bdsdump — visibility probe: reports both floating widgets (class,
    // inline opacity/clip, computed opacity/filter) through the title
    let dumpT = 0;
    try {
      if (new URLSearchParams(window.location.search).has("bdsdump")) {
        const st = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return sel + "=none";
          const c = getComputedStyle(el);
          return sel + (el.className.indexOf("is-blurred") >= 0 ? "|B" : "|-")
            + " io:" + (el.style.opacity === "" ? "-" : el.style.opacity)
            + " co:" + c.opacity
            + " f:" + (c.filter === "none" ? "-" : c.filter.slice(0, 24))
            + (el.style.clipPath ? " CP!" : "");
        };
        dumpT = window.setInterval(() => {
          try {
            const h = hiddenRef.current;
            const inH = (sel) => {
              const el = document.querySelector(sel);
              if (!el || !h) return "?";
              return h.hidden.indexOf(el) >= 0 ? "Y" : "N";
            };
            document.title = "DUMP " + st(".day-slider") + "|h" + inH(".day-slider")
              + " || " + st(".spotify-btn") + "|h" + inH(".spotify-btn")
              + " || nH:" + (h ? h.hidden.length : -1) + " " + st(".card");
          } catch { /* noop */ }
        }, 1200);
      }
    } catch { /* noop */ }

    const zNow = () => parseFloat(getComputedStyle(document.body).zoom) || 1;

    let raf = 0;
    // the floating widgets (spotify button, day slider) get their real positions
    // in their own effects plus a late re-place; measuring after that beats them
    let boot = 0;
    let bootTries = 0;
    const beginIntro = () => {
    if (!onHomeNow()) { standDown(); return; }
    // never measure a page that has not been laid out yet: on some reloads the
    // site's CSS lands AFTER this boot fires, every rect reads (0,0,~,20) and
    // all the frames draw stacked at the top-left ("once it designs the site
    // and then you reload it the tops of the figma bounds are off"). Wait for
    // the card to look real before building; give up after ~4s of tries.
    const c0 = document.querySelector(".card");
    const r0 = c0 ? c0.getBoundingClientRect() : null;
    // two cheap waits: the page must be laid out (unstyled reads ~20 tall)
    // and the day pill's late re-place (+500ms, spotify follows) must have
    // happened or timed out. NOTHING else — the fonts gate below already
    // covers the font swap. (A date-vs-performance clock mismatch here once
    // made every load burn the whole retry budget — never mix the clocks.)
    const settledAt = window.__bdsWidgetsSettled || 0;
    const widgetsReady = settledAt > 0 ? performance.now() - settledAt > 80 : performance.now() > 800;
    if ((!r0 || r0.height < 200 || r0.width < 200 || !widgetsReady) && bootTries++ < 40) {
      boot = window.setTimeout(beginIntro, 60);
      return;
    }
    // measure only once the webfonts are loaded: before the swap the canvas
    // returns fallback-font metrics and the glyph-hugging boxes miss
    const fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    fontsReady.then(() => requestAnimationFrame(() => {
    if (!onHomeNow()) { standDown(); return; }
    // every rect is a DOCUMENT coordinate: the overlay now scrolls with the
    // page, so the live scroll offset folds into the measurement (on phones
    // the page is scrolled during the intro; a viewport-locked overlay left
    // every frame pinned while its element scrolled away)
    const R = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const sx = window.scrollX || 0, sy = window.scrollY || 0;
      return { x: (r.left + sx) / zNow(), y: (r.top + sy) / zNow(), w: r.width / zNow(), h: r.height / zNow(), cx: (r.left + r.width / 2 + sx) / zNow(), cy: (r.top + r.height / 2 + sy) / zNow() };
    };
    const cs = (el) => getComputedStyle(el);

    const card = R(document.querySelector(".card"));
    if (!card) return;

    const dayR = R(document.querySelector(".day-slider"));
    const beats = [];
    for (const def of BEATS) {
      const el = document.querySelector(def.sel);
      if (!el) continue;
      let rect = R(el);
      if (def.derive === "day" && (!rect || rect.y < -60) && dayR) {
        rect = { x: dayR.x - 44, y: dayR.y + (dayR.h - 34) / 2, w: 34, h: 34, cx: dayR.cx - 27, cy: dayR.cy };
      }
      if (def.id === "glint" && rect) {
        // the glint slides in with a CSS transition; its live rect can be
        // caught mid-flight (29px at build!) — always trust the style's
        // final left/width against the nav's position instead
        const l2 = parseFloat(el.style.left || "0");
        const w2 = parseFloat(el.style.width || "0");
        const nvR = R(document.querySelector(".nav-bar"));
        if (w2 > 2 && nvR) {
          rect = { x: nvR.x + l2, y: rect.y, w: w2, h: rect.h, cx: nvR.x + l2 + w2 / 2, cy: rect.y + rect.h / 2 };
        }
      }
      if (!rect || rect.w < 2 || rect.h < 2 || rect.y < -60) continue;
      const rad = parseRadius(cs(el).borderRadius);
      beats.push({ ...def, el, x: rect.x, y: rect.y, w: rect.w, h: rect.h, rad, craft: [] });
    }

    // the write beats' selection should hug the GLYPHS, not the element's
    // line box (which carries leading above/below the text). WRAPPED text
    // (the phone name, two lines) hugs the REAL lines: a Range over the
    // element returns one rect per rendered line, while the canvas measure
    // below sees the whole string as ONE virtual line — 369px wide for a
    // block that renders ~270 — so the frame poked out of the card and the
    // size chip lied ("figma bounds when Nehal Sloemo Kanak is messed up
    // when it designs on phone, then it becomes like a two line").
    for (const b2 of beats) {
      if (b2.mode !== "write" || (b2.id !== "name" && b2.id !== "role")) continue;
      try {
        const el2 = b2.el;
        const cs2 = cs(el2);
        const r4 = R(el2);
        if (!r4) continue;
        const padX = Math.max(2, parseFloat(cs2.fontSize) * 0.09);
        b2.padX = padX;
        let lineRects = [];
        try {
          const rg = document.createRange();
          rg.selectNodeContents(el2);
          lineRects = Array.from(rg.getClientRects()).filter((r5) => r5.width > 1 && r5.height > 1);
        } catch { lineRects = []; }
        if (lineRects.length > 1) {
          const z2 = zNow();
          const sx2 = window.scrollX || 0;
          const lft = Math.min(...lineRects.map((r5) => r5.left + sx2)) / z2;
          const rgt = Math.max(...lineRects.map((r5) => r5.left + r5.width + sx2)) / z2;
          b2.x = lft - padX;
          b2.w = (rgt - lft) + padX * 2;
          b2.y = r4.y;
          b2.h = r4.h;
          b2.wrapped = true;
          continue;
        }
        const ctx2 = document.createElement("canvas").getContext("2d");
        ctx2.font = `${cs2.fontStyle} ${cs2.fontWeight} ${cs2.fontSize} ${cs2.fontFamily}`;
        let txt2 = (el2.textContent || "").replace(/\s+/g, " ").trim();
        if (!txt2) continue;
        if (cs2.textTransform === "uppercase") txt2 = txt2.toUpperCase();
        else if (cs2.textTransform === "lowercase") txt2 = txt2.toLowerCase();
        try {
          if ("letterSpacing" in ctx2) ctx2.letterSpacing = cs2.letterSpacing === "normal" ? "0px" : cs2.letterSpacing;
        } catch { /* noop */ }
        const m2 = ctx2.measureText(txt2);
        const asc = m2.actualBoundingBoxAscent;
        const dsc = m2.actualBoundingBoxDescent;
        if (!isFinite(asc) || !isFinite(dsc)) continue;
        const inkL = m2.actualBoundingBoxLeft || 0;
        const inkR = m2.actualBoundingBoxRight || m2.width;
        // a small proportional air beside the ink: hugging the glyphs with
        // the stroke straddling the edge reads as "the bound is on top of
        // the letter" (the user saw the right edge cross the final "o")
        b2.x = r4.x - inkL - padX;
        b2.w = inkL + inkR + padX * 2;
        // vertical: the element's OWN line box, like every other beat's frame
        // (and Figma's text-layer box). Hugging the ink vertically parked the
        // top ~4px below the element's top edge — the user kept seeing the
        // bounds "a bit off in the top". The side pads still keep the stroke
        // clear of the glyphs (the "bound on the o" fix).
        b2.y = r4.y;
        b2.h = r4.h;
      } catch { /* noop */ }
    }

    // the meta row is mostly padding — 25px of empty space above the text
    // (its own CSS). The frame wrapped the whole box, so its top edge sat
    // 25px above the visible text ("the bounds are off at the top, a bit
    // below"). Frame the VISIBLE text band — the union of the row's chunks —
    // instead; the width stays the row's (the write curtain sweeps it).
    for (const b3 of beats) {
      if (b3.mode !== "write" || b3.id !== "meta") continue;
      try {
        const kids = [...b3.el.children];
        const rs = kids.map((k) => k.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
        if (!rs.length) continue;
        const sy4 = window.scrollY || 0;
        const bandTop = (Math.min(...rs.map((r) => r.top)) + sy4) / zNow();
        const bandBot = (Math.max(...rs.map((r) => r.bottom)) + sy4) / zNow();
        const pad = Math.max(1.5, parseFloat(cs(b3.el).fontSize || "11") * 0.06);
        b3.y = bandTop - pad;
        b3.h = (bandBot - bandTop) + pad * 2;
      } catch { /* noop */ }
    }

    // ---- the craft: how bob designs each piece's INSIDE ------------------
    const mkFade = (steps, node, t0, dur) => {
      if (!node) return;
      // remember the element's own inline opacity before we touch it: some
      // hosts are React-controlled (the day-live button carries opacity
      // 0.45 until the slider moves) and a blind remove would wipe it.
      // Elements hidden at first paint carry their pre-hide value in __bds0
      // (their current inline opacity is our own "0").
      const op = node.__bds0 !== undefined ? node.__bds0 : node.style.opacity;
      node.style.opacity = "0";
      steps.push({ el: node, kind: "fade", op, t0, dur });
    };
    const mkChars = (steps, node, t0) => {
      if (!node) return 0;
      const text = node.textContent;
      if (!text || !text.trim()) return 0;
      node.textContent = "";
      // the characters live in ONE inline wrapper: flex/grid containers keep
      // their layout no matter how the text is split
      const wrap = document.createElement("span");
      // pre-wrap, NOT pre: all chars are in layout from the start (opacity 0
      // → 1), so the wrap points are computed ONCE with the full text — the
      // line breaks never move during the write. `pre` would refuse to wrap
      // at all: on narrow phones the name overflowed the card and got
      // clipped, then re-wrapped when the intro restored — a 34px jump.
      wrap.style.whiteSpace = "pre-wrap";
      const spans = [];
      for (const ch of text) {
        const s = document.createElement("span");
        s.textContent = ch;
        s.style.opacity = "0";
        wrap.appendChild(s);
        spans.push(s);
      }
      node.appendChild(wrap);
      const op0 = node.__bds0 !== undefined ? node.__bds0 : node.style.opacity;
      steps.push({ el: node, kind: "chars", spans, text, op: op0, t0, done: 0, dur: Math.max(140, spans.length * CHAR_MS) + 80 });
      return spans.length;
    };
    for (const b of beats) {
      const el = b.el;
      if (b.mode === "write") {
        if (b.id === "meta") {
          // the row is a flex of three word spans: write each word in place
          let off = 0;
          Array.from(el.querySelectorAll(".meta")).forEach((m) => {
            const n = mkChars(b.craft, m, off);
            off += n ? n * CHAR_MS + 150 : 0;
          });
        } else {
          const n = mkChars(b.craft, el, 0);
          // wrapped writes (the phone name): the characters sit on TWO
          // lines. Sample every character's box off the live layout (all
          // chars exist from the start, just transparent) so the pen can
          // ride the REAL line and step down to the second one, instead of
          // sweeping one long virtual line that ends in empty air.
          if (n > 1 && b.wrapped) {
            const st2 = b.craft[b.craft.length - 1];
            if (st2 && st2.kind === "chars") {
              try {
                const z3 = zNow();
                const sy3 = window.scrollY || 0;
                const pts = st2.spans.map((sp) => {
                  const r5 = sp.getBoundingClientRect();
                  return { x: r5.right / z3, y: (r5.top + r5.bottom) / 2 / z3 + sy3 / z3 };
                });
                const ys = [];
                for (const p of pts) if (!ys.some((v) => Math.abs(v - p.y) < 6)) ys.push(p.y);
                if (ys.length > 1) {
                  b.penPts = pts;
                  b.tipEnd = [pts[pts.length - 1].x + 3, pts[pts.length - 1].y];
                  // per-point times for the pen: uniform, EXCEPT the
                  // line-wrap leg which gets a real carriage-return beat.
                  // Without it the pen swept ~233px back to the left in
                  // ~17ms — an instant teleport ("bob and cursor moves to
                  // the left while designing").
                  {
                    const n2 = pts.length;
                    const tt2 = new Array(n2);
                    let acc = 0;
                    tt2[0] = 0;
                    const step = 1 / (n2 - 1);
                    for (let i2 = 1; i2 < n2; i2++) {
                      const wrap = Math.abs(pts[i2].y - pts[i2 - 1].y) > 6;
                      acc += wrap ? step * 12 : step;
                      tt2[i2] = acc;
                    }
                    for (let i2 = 0; i2 < n2; i2++) tt2[i2] /= acc;
                    b.penT = tt2;
                  }
                }
              } catch { /* noop */ }
            }
          }
        }
        continue;
      }
      if (b.id === "clock") {
        Array.from(el.querySelectorAll(".split-flap-text__tile")).forEach((t, i) => mkFade(b.craft, t, i * 50, 160));
      } else if (b.id === "wwm") {
        Array.from(el.querySelectorAll(".follow-eye-oval, .follow-glint")).forEach((n) => mkFade(b.craft, n, 50, 200));
        const lbl = Array.from(el.querySelectorAll("span")).find((s) => s.textContent.trim().length > 0);
        mkChars(b.craft, lbl, 210);
      } else if (b.id === "resume") {
        // the sheet icon fades in first, then the label writes under the pen
        Array.from(el.querySelectorAll("svg")).forEach((n) => mkFade(b.craft, n, 50, 200));
        const lbl = Array.from(el.querySelectorAll("span")).find((s) => s.textContent.trim().length > 0);
        mkChars(b.craft, lbl, 210);
      } else if (b.id === "socials") {
        Array.from(el.querySelectorAll("img")).forEach((im, i) => mkFade(b.craft, im, i * 90, 200));
      } else if (b.id === "glint") {
        // the glint IS the highlight rectangle: drawn as a real corner-beat
        // (drag from its top-left, bounds/handles/size-chip track it, corners
        // round). Its pop then SCRIPTs the cursor through the bar's items —
        // each icon traces under the sweep, each label writes under the head.
        const gR = R(el);
        const navEl = document.querySelector(".nav-bar");
        const rel = (n2) => {
          const r3 = R(n2);
          return { x: r3.x - gR.x, y: r3.y - gR.y, w: r3.w, h: r3.h, cy: r3.y - gR.y + r3.h / 2 };
        };
        const radPx = b.rad ? Math.min(radPxOf(b.rad, b.w, b.h), b.w / 2, b.h / 2) : 0;
        const path = [{ x: b.w - K45 * radPx, y: b.h - K45 * radPx, t: 0, lin: true }]; // where the round left the tip
        let ot = 70;
        if (navEl) {
          Array.from(navEl.querySelectorAll(".nav-item")).forEach((item) => {
            const svg = item.querySelector("svg");
            if (svg) {
              const ic = rel(svg);
              const kids = [];
              svg.querySelectorAll("path, circle, line, polyline, polygon, ellipse, rect").forEach((n) => {
                let len = 0;
                try {
                  len = n.getTotalLength();
                } catch {
                  // <rect> has no getTotalLength: compute the perimeter
                  if (n.tagName && n.tagName.toLowerCase() === "rect") {
                    const w2 = parseFloat(n.getAttribute("width") || "0");
                    const h2 = parseFloat(n.getAttribute("height") || "0");
                    const rx = Math.min(parseFloat(n.getAttribute("rx") || "0"), w2 / 2, h2 / 2);
                    len = 2 * (w2 + h2) - 8 * rx + 2 * Math.PI * rx;
                  }
                }
                if (!len) return;
                // +1 gap trick: the dash starts just PAST the path end, so not
                // even the round linecap dot shows while the icon is hidden
                n.style.strokeDasharray = `${len} ${len + 2}`;
                n.style.strokeDashoffset = String(len + 1);
                kids.push({ el: n, len });
              });
              const dur = 210;
              path.push({ x: ic.x - 5, y: ic.cy, t: ot, lin: true });
              path.push({ x: ic.x + ic.w + 5, y: ic.cy, t: ot + dur, lin: true });
              if (kids.length) b.craft.push({ kind: "traceKids", kids, t0: ot, dur });
              ot += dur + 70;
            }
            const lbl = item.querySelector(".nav-item-label");
            const lr = lbl ? rel(lbl) : null;
            const n = mkChars(b.craft, lbl, ot);
            if (n && lr) {
              const st = b.craft[b.craft.length - 1];
              path.push({ x: lr.x - 2, y: lr.cy, t: ot, lin: true });
              path.push({ x: lr.x + lr.w + 3, y: lr.cy, t: ot + st.dur, lin: true });
              ot += st.dur + 80;
            }
          });
        }
        path.push({ x: path[path.length - 1].x, y: path[path.length - 1].y, t: ot + 140, lin: true });
        b.navPath = path;
        b.ph[2] = Math.max(b.ph[2], ot + 180);
      } else if (b.id === "spotify") {
        const p = el.querySelector("svg path");
        if (p) {
          p.setAttribute("pathLength", "1");
          p.style.stroke = "#f2ede4";
          p.style.strokeWidth = "0.7";
          p.style.strokeDasharray = "1";
          p.style.strokeDashoffset = "1";
          p.style.fillOpacity = "0";
          b.craft.push({ el: p, kind: "trace", t0: 60, dur: 560, fillDur: 220 });
          b.hasTrace = true;
          try {
            const svgEl = p.ownerSVGElement;
            const tot = p.getTotalLength();
            const m2 = svgEl.getScreenCTM();
            const z2 = zNow();
            const s0 = [(m2.a * 0 + m2.c * 0 + m2.e) / z2, (m2.b * 0 + m2.d * 0 + m2.f) / z2];
            const st0 = p.getPointAtLength(0);
            b.traceMeta = {
              pathEl: p,
              svgEl,
              len: tot,
              start: [(m2.a * st0.x + m2.c * st0.y + m2.e) / z2, (m2.b * st0.x + m2.d * st0.y + m2.f) / z2],
            };
            void s0;
          } catch { /* noop */ }
        }
      } else if (b.id === "day") {
        // the live bar is scripted in real DOM order: the cursor writes LIVE,
        // traces the moon, DRAWS the slider (moving an exact-background cover
        // across it — a clip-path would slice the thumb, which overflows the
        // 3px input box), then traces the sun
        const bR = R(el);
        const rel = (n2) => {
          const r3 = R(n2);
          return { x: r3.x - bR.x, y: r3.y - bR.y, w: r3.w, h: r3.h, cy: r3.y - bR.y + r3.h / 2 };
        };
        const path = [{ x: 26, y: b.h / 2, t: 0, lin: true }];   // matches the glide-back landing
        let ot = 50;
        const measureKids = (svg) => {
          const kids = [];
          svg.querySelectorAll("path, circle, line, polyline, polygon, ellipse, rect").forEach((n) => {
            let len = 0;
            try {
              len = n.getTotalLength();
            } catch {
              if (n.tagName && n.tagName.toLowerCase() === "rect") {
                const w2 = parseFloat(n.getAttribute("width") || "0");
                const h2 = parseFloat(n.getAttribute("height") || "0");
                const rx = Math.min(parseFloat(n.getAttribute("rx") || "0"), w2 / 2, h2 / 2);
                len = 2 * (w2 + h2) - 8 * rx + 2 * Math.PI * rx;
              }
            }
            if (!len) return;
            // +1 gap trick: the dash starts just PAST the path end, so not
            // even the round linecap dot shows while the icon is hidden
            n.style.strokeDasharray = `${len} ${len + 2}`;
            n.style.strokeDashoffset = String(len + 1);
            kids.push({ el: n, len });
          });
          return kids;
        };
        Array.from(el.children).forEach((ch) => {
          if (!ch.tagName) return;
          const tag = ch.tagName.toLowerCase();
          if (ch.classList && ch.classList.contains("day-live")) {
            const lr = rel(ch);
            // hidden until now: the cursor PAINTS the button first, its
            // reveal edge tracking the tip across the pill
            ch.style.clipPath = "inset(0 100% 0 0)";
            const pdur = Math.max(190, Math.min(340, lr.w * 3.4));
            b.craft.push({ el: ch, kind: "wipeX", t0: ot, dur: pdur });
            path.push({ x: lr.x, y: lr.cy, t: ot, lin: true });
            path.push({ x: lr.x + lr.w, y: lr.cy, t: ot + pdur, lin: true });
            ot += pdur + 80;
            // then its own Figma frame comes on and the word writes inside it
            const n = mkChars(b.craft, ch, ot);
            if (n) {
              const st = b.craft[b.craft.length - 1];
              b.liveSel = { rx: lr.x, ry: lr.y, rw: lr.w, rh: lr.h, rel0: ot, rel1: ot + st.dur };
              path.push({ x: lr.x - 2, y: lr.cy, t: ot, lin: true });
              path.push({ x: lr.x + lr.w + 3, y: lr.cy, t: ot + st.dur, lin: true });
              ot += st.dur + 90;
            }
          } else if (tag === "svg") {
            const lr = rel(ch);
            const kids = measureKids(ch);
            const dur = 190;
            path.push({ x: lr.x - 4, y: lr.y + lr.h / 2, t: ot, lin: true });
            path.push({ x: lr.x + lr.w + 4, y: lr.y + lr.h / 2, t: ot + dur, lin: true });
            if (kids.length) b.craft.push({ kind: "traceKids", kids, t0: ot, dur });
            ot += dur + 80;
          } else if (tag === "input") {
            const rr = rel(ch);
            const dur = Math.max(240, Math.min(480, rr.w * 1.5));
            const cov = document.createElement("div");
            cov.style.cssText = "position:absolute;background:#191818;z-index:1;pointer-events:none;top:" + (rr.y + rr.h / 2 - 8).toFixed(1) + "px;height:16px;";
            cov.style.left = rr.x.toFixed(1) + "px";
            cov.style.width = rr.w.toFixed(1) + "px";
            el.appendChild(cov);
            b.craft.push({ kind: "cover", el: cov, x0: rr.x, w: rr.w, t0: ot, dur });
            path.push({ x: rr.x, y: rr.cy, t: ot, lin: true });
            path.push({ x: rr.x + rr.w, y: rr.cy, t: ot + dur, lin: true });
            ot += dur + 110;
          }
        });
        path.push({ x: path[path.length - 1].x, y: path[path.length - 1].y, t: ot + 120, lin: true });
        b.navPath = path;
        b.ph[2] = Math.max(b.ph[2], ot + 160);
      }
    }

    if (dbgOn) {
      const snap = () => {
        const one = (sel) => {
          const n = document.querySelector(sel);
          if (!n) return null;
          const r2 = n.getBoundingClientRect();
          return [Math.round(r2.left / zNow()), Math.round(r2.top / zNow()), Math.round(r2.width / zNow()), Math.round(r2.height / zNow())].join(",");
        };
        const tb = document.querySelector(".tb-scene");
        const glintProbe = (() => {
          const g2 = document.querySelector(".nav-glint");
          const n2 = document.querySelector(".nav-bar");
          if (!g2) return "noel";
          const gr = g2.getBoundingClientRect();
          const nr = n2 ? n2.getBoundingClientRect() : null;
          return `g:${Math.round(gr.left / zNow())},${Math.round(gr.top / zNow())},${Math.round(gr.width / zNow())},${Math.round(gr.height / zNow())} nav:${nr ? Math.round(nr.left / zNow()) + "," + Math.round(nr.top / zNow()) : "-"} st:${g2.style.width || "-"}/${g2.style.left || "-"}`;
        })();
        const tx = (sel) => {
          const n = document.querySelector(sel);
          if (!n) return "-";
          const op = getComputedStyle(n).opacity;
          return `${n.textContent.trim().slice(0, 24)}@${op}`;
        };
        return {
          card: one(".card"), day: one(".day-slider"),
          gl: glintProbe,
          tb: tb ? `${tb.dataset.phase}:${tb.textContent.trim().length}` : "none",
          nm: one(".name"), rl: one(".role"), mt: one(".meta-row"),
          name: tx(".name"), role: tx(".role"),
          meta: Array.from(document.querySelectorAll(".meta")).map((s) => `${s.textContent.trim()}@${getComputedStyle(s).opacity}`).join("|"),
        };
      };
      const dotState = () => beats
        .filter((x) => x.rad)
        .map((x) => {
          const dds = dotRefs.current[x.id];
          if (!dds || !dds.filter(Boolean).length) return `${x.id}:-`;
          const cs = dds.filter(Boolean).map((n2) => `${Math.round(+n2.getAttribute("cx"))},${Math.round(+n2.getAttribute("cy"))}`).join(";");
          return `${x.id}[${Math.round(x.x)},${Math.round(x.y)}]:${cs}`;
        })
        .join("  ");
      const emit = (extra) => setDbg((old) => {
        let base = {};
        try { base = JSON.parse(old || "{}"); } catch { base = {}; }
        let dstr = "";
        try { dstr = dotState(); } catch { dstr = "err"; }
        return JSON.stringify({
          beats: beats.map((b) => [b.id, Math.round(b.w), Math.round(b.h), b.rad ? "rad" : "-", (b.craft || []).length].join(":")),
          skipped: BEATS.filter((d) => !beats.some((b) => b.id === d.id)).map((d) => d.id).join(" ") || "-",
          shadow: hiddenRef.current && hiddenRef.current.shadow ? "parsed" : "none",
          ...base,
          dotsdump: dstr,
          ...extra,
        }, null, 1);
      });
      emit({ s0: snap() });
      setTimeout(() => emit({ s6: snap() }), 6000);
    }

    // the timeline: per beat travel -> drag -> round -> craft, then settle
    const segs = [];
    const starts = [];
    const restores = [];
    let t = 0;
    let prevTip = null;
    for (const b of beats) {
      // wrapped writes start at the FIRST real character (the phone name's
      // box centre sits between the two lines, in empty space)
      const origin = b.mode === "write"
        ? (b.penPts && b.penPts.length ? [b.penPts[0].x - 26, b.penPts[0].y] : [b.x - 26, b.y + b.h / 2])
        : [b.x, b.y];
      if (prevTip) {
        const dist = Math.hypot(origin[0] - prevTip[0], origin[1] - prevTip[1]);
        const dur = Math.max(240, Math.min(560, dist * 0.55));
        segs.push({ kind: "move", from: prevTip, to: origin, start: t, dur });
        t += dur;
      }
      starts.push(t);
      const [dD, dR, dP] = b.ph;
      if (b.mode === "write") {
        b.d0 = t; b.r0 = t; b.p0 = t;
        segs.push({ kind: "pop", b, start: t, dur: dP });
        t += dP;
      } else if (b.mode === "edge" && b.craft.length) {
        // draw the bar left-to-right, then GLIDE BACK along it (intentional,
        // the designer returns to place its contents) and sweep the craft —
        // the tip never teleports
        b.d0 = t; segs.push({ kind: "drag", b, start: t, dur: dD }); t += dD;
        const back = Math.max(200, dR + 120);
        segs.push({ kind: "move", from: [b.x + b.w, b.y + b.h / 2], to: [b.x + Math.min(26, b.w * 0.25), b.y + b.h / 2], start: t, dur: back });
        t += back;
        b.r0 = t - back; b.p0 = t;
        if (dP > 0) { segs.push({ kind: "pop", b, start: t, dur: dP }); t += dP; }
      } else {
        b.d0 = t; segs.push({ kind: "drag", b, start: t, dur: dD }); t += dD;
        b.r0 = t; if (dR > 0) { segs.push({ kind: "round", b, start: t, dur: dR }); t += dR; }
        b.p0 = t; if (dP > 0) { segs.push({ kind: "pop", b, start: t, dur: dP }); t += dP; }
      }
      for (const st of b.craft) {
        // carry `op` (the element's own inline opacity captured at craft time)
        // through to the restore entry: without it the restore wrote
        // removeProperty("opacity") and wiped React-controlled values — the
        // day-live button's `opacity: 0.45` went white after the intro
        if (st.kind === "chars") restores.push({ el: st.el, text: st.text, op: st.op });
        else if (st.kind === "trace") restores.push({ el: st.el, trace: true });
        else if (st.kind === "traceKids") restores.push({ kids: st.kids });
        else if (st.kind === "wipeX") restores.push({ el: st.el, wipe: true });
        else if (st.kind === "cover") restores.push({ el: st.el, node: true });
        else if (st.kind === "fade") restores.push({ el: st.el, op: st.op });
      }
      prevTip = b.navPath
        ? [b.x + b.navPath[b.navPath.length - 1].x, b.y + b.navPath[b.navPath.length - 1].y]
        : b.tipEnd ? b.tipEnd
        : b.mode === "corner" ? [b.x + b.w, b.y + b.h] : [b.x + b.w, b.y + b.h / 2];
    }
    // settle right beside the last piece he made — no long sweep away
    const drift = prevTip
      ? [Math.min(prevTip[0] + 90, card.x + card.w - 6), prevTip[1] + 84]
      : [card.x + card.w * 0.9, card.y + card.h * 0.9];
    segs.push({ kind: "move", from: prevTip, to: drift, start: t, dur: 520 });
    t += 520;
    const holdStart = t;
    segs.push({ kind: "hold", at: drift, start: t, dur: HOLD_MS });
    t += HOLD_MS;

    beats.forEach((b, i) => {
      b.selOut = i < beats.length - 1 ? starts[i + 1] : holdStart - 520;
    });
    // the glint's frame leaves the moment the rectangle is drawn — the nav
    // content craft that follows doesn't keep it on screen
    const glintB = beats.find((x) => x.id === "glint");
    if (glintB) glintB.selOut = glintB.p0 - 140;

    if (hiddenRef.current) hiddenRef.current.restores = restores;

    // when the role (design · motion · code) has been fully written: the
    // home's tagline typing starts there instead of after the whole intro
    const roleB = beats.find((x) => x.id === "role");
    const S = {
      segs, beats, total: t, holdStart, bobPx: 0, t0: performance.now(), skip: false,
      finished: false, bob: null, faceBucket: -1, leaveTimer: 0,
      roleEnd: roleB ? roleB.d0 + (roleB.ph ? roleB.ph[2] : 0) : null, roleSent: false,
      shadow: hiddenRef.current ? hiddenRef.current.shadow : null,
    };
    const dayB2 = beats.find((x) => x.id === "day");
    if (dayB2 && dayB2.liveSel) {
      S.liveSel = {
        x: dayB2.x + dayB2.liveSel.rx,
        y: dayB2.y + dayB2.liveSel.ry,
        w: dayB2.liveSel.rw,
        h: dayB2.liveSel.rh,
        t0: dayB2.p0 + dayB2.liveSel.rel0,
        t1: dayB2.p0 + dayB2.liveSel.rel1 + 150,
      };
    }
    sceneRef.current = S;
    setScene({ beats, liveSel: S.liveSel || null });

    const restoreAll = () => {
      const h = hiddenRef.current;
      if (h) {
        for (const el of h.hidden) {
          el.style.removeProperty("clip-path");
          el.style.removeProperty("opacity");
          el.style.removeProperty("border-radius");
        }
        for (const r2 of h.restores) {
          if (r2.trace) {
            for (const p of ["stroke", "stroke-width", "stroke-dasharray", "stroke-dashoffset", "fill-opacity"]) r2.el.style.removeProperty(p);
            try { r2.el.removeAttribute("pathLength"); } catch { /* noop */ }
          } else if (r2.kids) {
            for (const k of r2.kids) {
              k.el.style.removeProperty("stroke-dasharray");
              k.el.style.removeProperty("stroke-dashoffset");
            }
          } else if (r2.wipe) {
            r2.el.style.removeProperty("clip-path");
          } else if (r2.node) {
            try { r2.el.remove(); } catch { /* noop */ }
          } else {
            if (r2.text != null) {
              r2.el.textContent = r2.text;
              r2.el.style.removeProperty("white-space");
            }
            // write the ORIGINAL inline opacity back ("" clears it): blindly
            // removing it wiped React-controlled values — the day-live button
            // carries `opacity: 0.45` until the slider is moved, and removing
            // it left the button white instead of greyed out
            if (r2.op !== undefined) r2.el.style.opacity = r2.op;
            else r2.el.style.removeProperty("opacity");
          }
        }
      }
      const c = document.querySelector(".card");
      if (c) c.style.removeProperty("box-shadow");
    };
    S.restoreAll = restoreAll;

    // one source of truth for where the cursor-rig is at any time
    const tipState = (tt) => {
      let seg = null, segIdx = S.segs.length;
      for (let i = 0; i < S.segs.length; i++) {
        const sg = S.segs[i];
        if (tt < sg.start + sg.dur) { seg = sg; segIdx = i; break; }
      }
      let x = drift[0], y = drift[1];
      let dragB = null, roundB = null, dragP = 0, roundP = 0;
      if (segIdx < S.segs.length) {
        if (seg.kind === "drag") {
          dragB = seg.b;
          dragP = smooth5(clamp01((tt - seg.start) / seg.dur));
          x = seg.b.x + seg.b.w * dragP;
          y = seg.b.mode === "corner" ? seg.b.y + seg.b.h * dragP : seg.b.y + seg.b.h / 2;
        } else if (seg.kind === "round") {
          roundB = seg.b;
          roundP = smooth5(clamp01((tt - seg.start) / seg.dur));
          const full = Math.min(radPxOf(seg.b.rad, seg.b.w, seg.b.h), seg.b.w / 2, seg.b.h / 2);
          x = seg.b.x + seg.b.w - K45 * full * roundP;
          y = seg.b.y + seg.b.h - K45 * full * roundP;
        } else if (seg.kind === "pop") {
          const b = seg.b;
          const dp = smooth5(clamp01((tt - seg.start) / seg.dur));
          if (b.navPath) {
            const P = b.navPath;
            const pt = tt - seg.start;
            let i = 0;
            while (i < P.length - 2 && pt >= P[i + 1].t) i++;
            const a2 = P[i], c2 = P[i + 1];
            const q = clamp01((pt - a2.t) / Math.max(1, c2.t - a2.t));
            const qq = a2.lin || c2.lin ? q : smooth5(q);
            x = b.x + a2.x + (c2.x - a2.x) * qq;
            y = b.y + a2.y + (c2.y - a2.y) * qq;
          } else if (b.mode === "write") {
            if (b.penPts && b.penPts.length > 1) {
              // wrapped write (the phone name): the pen interpolates the REAL
              // characters — across line 1, then down through line 2. The
              // line-wrap leg runs on its own stretched time (b.penT) so the
              // carriage return is visible instead of an instant left jump.
              const f = clamp01(dp);
              const T = b.penT;
              let i0 = 0;
              if (T && T.length === b.penPts.length) {
                while (i0 < T.length - 2 && f > T[i0 + 1]) i0++;
                const fr0 = (f - T[i0]) / Math.max(1e-6, T[i0 + 1] - T[i0]);
                var fr = clamp01(fr0);
              } else {
                const f2 = f * (b.penPts.length - 1);
                i0 = Math.min(b.penPts.length - 2, Math.floor(f2));
                var fr = f2 - i0;
              }
              const p0 = b.penPts[i0], p1 = b.penPts[i0 + 1];
              const wrapLeg = Math.abs(p1.y - p0.y) > 6;
              const fq = wrapLeg ? smooth5(fr) : fr;
              x = p0.x + (p1.x - p0.x) * fq;
              y = p0.y + (p1.y - p0.y) * fq;
            } else {
              x = b.x + b.w * dp;
              y = b.y + b.h / 2;
            }
          } else if (b.hasTrace) {
            const tm = b.traceMeta;
            const st2 = b.craft.find((k) => k.kind === "trace");
            let px2 = b.x + b.w / 2;
            let py2 = b.y + b.h / 2;
            if (tm && st2) {
              const pr = clamp01((tt - (seg.start + st2.t0)) / st2.dur);
              try {
                const pt = tm.pathEl.getPointAtLength(pr * tm.len);
                const m2 = tm.svgEl.getScreenCTM();
                const z2 = zNow();
                px2 = (m2.a * pt.x + m2.c * pt.y + m2.e) / z2;
                py2 = (m2.b * pt.x + m2.d * pt.y + m2.f) / z2;
              } catch { /* noop */ }
            }
            // glide in from the round's end first, then ride the pen
            const pre = smooth5(clamp01((tt - seg.start) / 160));
            const radE2 = b.rad ? Math.min(radPxOf(b.rad, b.w, b.h), b.w / 2, b.h / 2) : 0;
            const brX = b.x + b.w - K45 * radE2;
            const brY = b.y + b.h - K45 * radE2;
            x = brX + (px2 - brX) * pre;
            y = brY + (py2 - brY) * pre;
          } else if (b.craft && b.craft.length) {
            x = b.x + b.w * dp;
            y = b.y + b.h * (b.mode === "corner" ? 0.55 : 0.5);
          } else {
            const full = b.rad ? radPxOf(b.rad, b.w, b.h) : 0;
            x = b.x + b.w - K45 * full;
            y = b.y + b.h - K45 * full;
          }
        } else if (seg.kind === "move") {
          const p = smooth5(clamp01((tt - seg.start) / seg.dur));
          x = seg.from[0] + (seg.to[0] - seg.from[0]) * p;
          y = seg.from[1] + (seg.to[1] - seg.from[1]) * p;
        } else {
          x = seg.at[0]; y = seg.at[1];
        }
      }
      return { x, y, dragB, roundB, dragP, roundP };
    };

    // walk the WHOLE timeline frame by frame and report any teleport
    if (dbgOn) {
      try {
        let prev = tipState(0);
        const bad = [];
        for (let t2 = 16; t2 <= S.total + 100; t2 += 16) {
          const cur = tipState(t2);
          const d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
          if (d > 65) bad.push(`${t2}:${Math.round(d)}`);
          prev = cur;
        }
        const jumps = bad.length ? bad.slice(0, 30).join(" ") : "-";
        const navsegs = S.segs
          .filter((sg) => sg.b)
          .map((sg) => `${sg.b.id}:${sg.kind}@${Math.round(sg.start)}+${Math.round(sg.dur)}`)
          .join(" ");
        const dotsdump = "-";
        setDbg((old) => {
          try {
            return JSON.stringify({
              ...JSON.parse(old || "{}"),
              jumps,
              total: Math.round(S.total),
              navsegs,
              dotsdump,
            }, null, 1);
          } catch { return old; }
        });
      } catch (e) {
        try { setDbg((old2) => old2 + " ERR:" + String(e).slice(0, 160)); } catch { /* noop */ }
      }
    }

    const frameAt = (tt) => {
      const st = tipState(tt);
      const tipX = st.x, tipY = st.y;
      const dragB = st.dragB, roundB = st.roundB, dragP = st.dragP, roundP = st.roundP;

      // drive the REAL page's pieces
      for (const b of S.beats) {
        const el = b.el;
        if (!el) continue;
        if (tt < b.d0) continue; // still hidden by the layout effect
        let g;
        if (b.mode === "write") {
          // the head sits exactly at the write point: bounds, tip and the
          // written characters all derive from the same character counter
          let due = 0, total = 0;
          for (const st of b.craft) {
            if (st.kind !== "chars") continue;
            const n = st.spans.length;
            st.pDue = tt >= b.p0 + st.t0 ? Math.min(n, Math.ceil(clamp01((tt - (b.p0 + st.t0)) / st.dur) * n)) : 0;
            due += st.pDue;
            total += n;
          }
          // the frame's curtain tracks the typed chars, lagging half a char so
          // it trails the pen - but it must land EXACTLY full at the end:
          // the old formula stopped at (n-0.5)/n, leaving the right edge
          // parked ~half a char inside the final glyph ("the bound is on
          // top of the o")
          g = total ? (due >= total ? 1 : Math.max(0, due - 0.5) / total) : 0;
          // wrapped writes (the phone name): the count-based width wiped
          // across empty air — half of line 1 sat OUTSIDE the box while
          // line 2's short run crawled the frame across nothing. Sweep the
          // right edge with the REVEALED characters instead (the max of
          // their right edges + air). Line 1 is the widest, so it still
          // lands exactly full the moment the write ends.
          if (b.penPts && b.penPts.length && due > 0 && due < total) {
            const upto = Math.min(due, b.penPts.length);
            let rr = b.x;
            for (let i2 = 0; i2 < upto; i2++) if (b.penPts[i2].x > rr) rr = b.penPts[i2].x;
            g = Math.min(1, Math.max(0, (rr + (b.padX || 0) - b.x) / b.w));
          }
          // wrapped writes, HEIGHT: the frame stayed two lines tall (68px)
          // while only "Nehal" was written, so it read as a tall empty box
          // around one word. Let the height hug the lines written so far
          // AND chase smoothly: half height while the pen is on line 1,
          // easing to full as it steps down (an instant 34px snap read as
          // jerky — "still kind of buggy").
          if (b.penPts && b.penPts.length > 1) {
            let hgT = 1;
            if (due > 0 && due < total) {
              const ys = b.penPts.map((p) => p.y);
              const y0 = ys[0];
              const yMax = Math.max(...ys);
              if (yMax > y0 + 6) {
                const penY = b.penPts[Math.min(due, b.penPts.length) - 1].y;
                hgT = 0.5 + 0.5 * clamp01((penY - y0) / (yMax - y0));
              }
            }
            b.hg = b.hg == null ? hgT : b.hg + (hgT - b.hg) * 0.16;
          }
          el.style.opacity = "1";
          el.style.clipPath = "none";
        } else {
          g = smooth5(clamp01((tt - b.d0) / b.ph[0]));
          el.style.opacity = "1";
          const cut = (100 * (1 - g)).toFixed(2);
          // RELEASE the clip once the reveal completes: an open inset(0) still
          // clips to the SQUARE border box, which squares off the element's
          // border-radius (the card's corners!) and clips the box-shadow
          // away. Released here, the radius round + the shadow fade (both
          // right after the drag) actually become visible mid-intro.
          el.style.clipPath = g >= 0.999
            ? "none"
            : (b.mode === "corner" ? `inset(0 ${cut}% ${cut}% 0)` : `inset(0 ${cut}% 0 0)`);
          if (b.rad) {
            if (b.mode === "corner") {
              const rE = b.ph[1] > 0 ? smooth5(clamp01((tt - b.r0) / b.ph[1])) : 0;
              el.style.borderRadius = radiusStr(b.rad, rE);
            } else {
              el.style.borderRadius = radiusCapStr(b.rad, b.w, b.h, (b.w * g) / 2);
            }
          }
          if (b.id === "card" && S.shadow) {
            const sP = smooth5(clamp01((tt - b.r0) / Math.max(1, b.ph[1] + b.ph[2])));
            el.style.boxShadow = sP > 0.01
              ? `rgba(${S.shadow.rgb},${(S.shadow.a * sP).toFixed(3)}) ${S.shadow.dx}px ${S.shadow.dy}px ${(S.shadow.blur * sP).toFixed(1)}px`
              : "none";
          }
        }
        const w2 = b.w * g, h2 = b.h * g;

        // the Figma UI riding it
        const sel = selRefs.current[b.id];
        if (sel) {
          const fadeIn = clamp01((tt - b.d0) / 120);
          const fadeOut = 1 - clamp01((tt - b.selOut) / 170);
          sel.setAttribute("opacity", Math.max(0, Math.min(fadeIn, fadeOut)).toFixed(3));
          const bh = b.mode === "corner" ? h2 : (b.hg != null ? b.h * b.hg : b.h);
          const br = selBoundsRefs.current[b.id];
          if (br) { br.setAttribute("width", w2.toFixed(1)); br.setAttribute("height", bh.toFixed(1)); }
          const hs = handleRefs.current[b.id];
          if (hs) {
            const hx = [b.x, b.x + w2 / 2, b.x + w2, b.x + w2, b.x + w2, b.x + w2 / 2, b.x, b.x];
            const hy = [b.y, b.y, b.y, b.y + bh / 2, b.y + bh, b.y + bh, b.y + bh, b.y + bh / 2];
            for (let i = 0; i < 8; i++) {
              if (hs[i]) { hs[i].setAttribute("x", (hx[i] - 3.5).toFixed(1)); hs[i].setAttribute("y", (hy[i] - 3.5).toFixed(1)); }
            }
          }
          const chip = selChipRefs.current[b.id];
          if (chip) {
            const chipAt = b.mode === "write" ? b.p0 + 140 : b.d0 + b.ph[0];
            chip.setAttribute("opacity", clamp01((tt - chipAt) / 100).toFixed(3));
          }
          const dots = dotRefs.current[b.id];
          if (dots && b.rad) {
            const rE = b.mode === "corner" && b.ph[1] > 0 ? smooth5(clamp01((tt - b.r0) / b.ph[1])) : 1;
            // the EFFECTIVE radius: CSS capsules carry huge radii (999px); the
            // browser clamps them to half the box — so must the radius dots
            const radE = Math.min(radPxOf(b.rad, b.w, b.h), b.w / 2, b.h / 2, Math.max(1, w2 / 2), Math.max(1, bh / 2));
            const dd = Math.max(6, K45 * radE * rE);
            const pos = [
              [b.x + dd, b.y + dd],
              [b.x + w2 - dd, b.y + dd],
              [b.x + dd, b.y + bh - dd],
              [b.x + w2 - dd, b.y + bh - dd],
            ];
            for (let i = 0; i < 4; i++) {
              if (dots[i]) { dots[i].setAttribute("cx", pos[i][0].toFixed(1)); dots[i].setAttribute("cy", pos[i][1].toFixed(1)); }
            }
          }
        }

        // craft the inside: piece by piece, under the cursor
        if (b.craft.length && tt >= b.p0) {
          for (const st of b.craft) {
            const c0 = b.p0 + st.t0;
            if (st.kind === "fade") {
              const op = smooth5(clamp01((tt - c0) / st.dur));
              st.el.style.opacity = op >= 1 ? "1" : op.toFixed(3);
            } else if (st.kind === "chars") {
              const due = st.pDue != null ? st.pDue : Math.min(st.spans.length, Math.ceil(clamp01((tt - c0) / st.dur) * st.spans.length));
              while (st.done < due) { st.spans[st.done].style.opacity = "1"; st.done++; }
            } else if (st.kind === "trace") {
              const p = clamp01((tt - c0) / st.dur);
              st.el.style.strokeDashoffset = (1 - p).toFixed(3);
              const f = clamp01((tt - (c0 + st.dur)) / st.fillDur);
              st.el.style.fillOpacity = f.toFixed(3);
            } else if (st.kind === "wipeX") {
              const p = clamp01((tt - c0) / st.dur);
              st.el.style.clipPath = `inset(0 ${((1 - p) * 100).toFixed(2)}% 0 0)`;
            } else if (st.kind === "cover") {
              const p = clamp01((tt - c0) / st.dur);
              if (p >= 1) {
                if (!st.covDone) { st.covDone = true; try { st.el.remove(); } catch { /* noop */ } }
              } else {
                st.el.style.left = (st.x0 + st.w * p).toFixed(1) + "px";
                st.el.style.width = (st.w * (1 - p)).toFixed(1) + "px";
              }
            } else if (st.kind === "traceKids") {
              const p = clamp01((tt - c0) / st.dur);
              for (const k of st.kids) k.el.style.strokeDashoffset = ((k.len + 1) * (1 - p)).toFixed(2);
            }
          }
        }
      }

      // the live size chip while dragging
      const dchip = dragChipRef.current;
      if (dchip) {
        if (dragB) {
          const raw = clamp01((tt - dragB.d0) / dragB.ph[0]);
          const op = Math.max(0, Math.min(clamp01((raw - 0.05) / 0.08), 1 - clamp01((raw - 0.9) / 0.1)));
          dchip.setAttribute("opacity", op.toFixed(2));
          dchip.setAttribute("transform", `translate(${(tipX + 14).toFixed(1)} ${(tipY - 36).toFixed(1)})`);
          const dw = Math.round(dragB.w * dragP);
          const dh = dragB.mode === "corner" ? Math.round(dragB.h * dragP) : Math.round(dragB.h);
          const txt = `${dw} × ${dh}`;
          if (dragChipTextRef.current && dragChipTextRef.current.textContent !== txt) dragChipTextRef.current.textContent = txt;
        } else {
          dchip.setAttribute("opacity", "0");
        }
      }
      // the radius chip while rounding
      const rchip = rChipRef.current;
      if (rchip) {
        if (roundB && roundB.rad) {
          const raw = clamp01((tt - roundB.r0) / roundB.ph[1]);
          const op = Math.max(0, Math.min(clamp01((raw - 0.05) / 0.08), 1 - clamp01((raw - 0.88) / 0.12)));
          rchip.setAttribute("opacity", op.toFixed(2));
          rchip.setAttribute("transform", `translate(${(tipX + 16).toFixed(1)} ${(tipY - 32).toFixed(1)})`);
          const txt = `R ${Math.round(Math.min(radPxOf(roundB.rad, roundB.w, roundB.h), roundB.w / 2, roundB.h / 2) * raw)}`;
          if (rChipTextRef.current && rChipTextRef.current.textContent !== txt) rChipTextRef.current.textContent = txt;
        } else {
          rchip.setAttribute("opacity", "0");
        }
      }

      const lvs = S.liveSel;
      if (lvs && liveSelRef.current) {
        const op1 = clamp01((tt - (lvs.t0 - 220)) / 140);
        const op2 = 1 - clamp01((tt - lvs.t1) / 140);
        liveSelRef.current.setAttribute("opacity", Math.max(0, Math.min(op1, op2)).toFixed(3));
      }
      S.lastTip = [Math.round(tipX), Math.round(tipY)];
      const cur = cursorRef.current;
      if (cur) {
        cur.setAttribute(
          "transform",
          `translate(${tipX.toFixed(2)} ${tipY.toFixed(2)}) scale(${(S.bobPx / BOB_BOX).toFixed(6)}) translate(${-FIG_TIP[0]} ${-FIG_TIP[1]})`,
        );
      }
      const tBx = tipX + BOB_OFF[0] * S.bobPx;
      const tBy = tipY + BOB_OFF[1] * S.bobPx;
      // bob rides RIGID with the cursor tip — one locked unit, no lag
      S.bob = [tBx, tBy];
      const bobEl = bobRef.current;
      if (bobEl) bobEl.style.transform = `translate(${(S.bob[0] - S.bobPx / 2).toFixed(2)}px, ${(S.bob[1] - S.bobPx / 2).toFixed(2)}px)`;
    };

    const setBobPx = () => {
      const cr = document.querySelector(".card");
      if (!cr) return;
      // the rig scales with the card, but CAPPED: on desktop the pure
      // proportion made bob + the cursor 140px+ — gigantic for something
      // that should read as a pointer (the typing bob is ~1.45em, ~35px)
      S.bobPx = Math.min(64, (170 / 1400) * (cr.getBoundingClientRect().width / zNow()));
      const bobEl = bobRef.current;
      if (bobEl) { bobEl.style.width = S.bobPx.toFixed(2) + "px"; bobEl.style.height = S.bobPx.toFixed(2) + "px"; }
    };
    setBobPx();

    if (fixMode) {
      const f = Math.max(0, Math.min(1, parseFloat(fix) || 1));
      try { document.title = "FX f=" + f + " T=" + Math.round(S.total) + " s=" + S.segs.length + " b=" + S.beats.length + " bob=" + Math.round(S.bobPx); } catch { /* noop */ }
      requestAnimationFrame(() => requestAnimationFrame(() => {
        let err = "-";
        try { frameAt(f * S.total); }
        catch (e) { err = String((e && e.stack) || e).slice(0, 150); }
        try {
          const bobT = bobRef.current ? bobRef.current.style.transform.slice(0, 60) : "-";
          const ls = S.liveSel ? Math.round(S.liveSel.w) + "x" + Math.round(S.liveSel.h) + "@" + Math.round(S.liveSel.t0) + "-" + Math.round(S.liveSel.t1) : "none";
          const lsOp = liveSelRef.current ? liveSelRef.current.getAttribute("opacity") : "noref";
          let lsr = "-";
          try {
            const br2 = liveSelRef.current && liveSelRef.current.firstChild;
            if (br2 && br2.getBoundingClientRect) {
              const q = br2.getBoundingClientRect();
              const cs2 = getComputedStyle(liveSelRef.current);
              lsr = `${Math.round(q.left)},${Math.round(q.top)},${Math.round(q.width)}x${Math.round(q.height)} o:${cs2.opacity} d:${cs2.display} v:${cs2.visibility}`;
            }
          } catch { /* noop */ }
          let nmr = "-";
          try {
            const nr = selBoundsRefs.current["name"];
            const rr = selRefs.current["name"];
            if (nr && nr.getBBox) {
              const bb = nr.getBBox();
              nmr = "w" + bb.width.toFixed(1) + "@x" + bb.x.toFixed(1) + " op" + (rr ? rr.getAttribute("opacity") : "?");
            }
          } catch { /* noop */ }
          document.title = "TIP:" + String(S.lastTip) + " ls:" + ls + " lsOp:" + lsOp + " nm:" + nmr + (err !== "-" ? " ERR:" + err : "");
        } catch { /* noop */ }
      }));
      return;
    }

    let last = performance.now();
    const loop = (now) => {
      if (S.finished) return; // finishNow already restored: never re-write the overrides
      last = now;
      let tt = now - S.t0 - LEAD_MS;
      if (tt < 0) tt = 0;
      if (S.skip) tt = S.total;
      try {
        frameAt(tt);
      } catch (e) {
        document.title = "LIVEERR t=" + Math.round(tt) + " " + String((e && e.stack) || e).slice(0, 150);
        return; // stop the loop so the freeze point stays visible
      }
      if (!S.roleSent && S.roleEnd != null && tt >= S.roleEnd) {
        S.roleSent = true;
        try { window.dispatchEvent(new Event("bds:role-done")); } catch { /* noop */ }
      }
      if (tt >= S.holdStart) {
        const mt = Math.min(1, (tt - S.holdStart) / 560);
        const bucket = Math.round(mt * 20);
        if (bucket !== S.faceBucket) {
          S.faceBucket = bucket;
          setFace(mt >= 1 ? { idx: FACE_DONE, morph: null } : { idx: FACE_DRAW, morph: { kind: "face", j: FACE_DONE, t: mt } });
        }
      }
      if (tt >= S.total && !S.finished) {
        // the page is already whole underneath: drop every override and let
        // the Figma UI + rig leave — the handoff is seamless by construction.
        // finishNow also STOPS the loop: frameAt writes opacity/clip-path
        // inline on every element it touches and one frame after the restore
        // would re-apply those overrides forever (an inline opacity:1 beats
        // the .is-blurred class, so the widgets could never blur away again).
        finishNow();
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    }));
    }; 
    // start once the tick settles; beginIntro itself waits for a REAL layout
    // (a reload can serve this before the site's CSS has applied)
    boot = window.setTimeout(beginIntro, 0);
    return () => {
      clearTimeout(boot);
      cancelAnimationFrame(raf);
      clearInterval(dumpT);
      window.removeEventListener("hashchange", onHashAway);
      const h = hiddenRef.current;
      if (h) {
        for (const el of h.hidden) {
          el.style.removeProperty("clip-path");
          el.style.removeProperty("opacity");
          el.style.removeProperty("border-radius");
        }
        for (const r2 of h.restores) {
          if (r2.trace) {
            for (const p of ["stroke", "stroke-width", "stroke-dasharray", "stroke-dashoffset", "fill-opacity"]) r2.el.style.removeProperty(p);
            try { r2.el.removeAttribute("pathLength"); } catch { /* noop */ }
          } else if (r2.kids) {
            for (const k of r2.kids) {
              k.el.style.removeProperty("stroke-dasharray");
              k.el.style.removeProperty("stroke-dashoffset");
            }
          } else if (r2.wipe) {
            r2.el.style.removeProperty("clip-path");
          } else if (r2.node) {
            try { r2.el.remove(); } catch { /* noop */ }
          } else {
            if (r2.text != null) {
              r2.el.textContent = r2.text;
              r2.el.style.removeProperty("white-space");
            }
            // write the ORIGINAL inline opacity back ("" clears it): blindly
            // removing it wiped React-controlled values — the day-live button
            // carries `opacity: 0.45` until the slider is moved, and removing
            // it left the button white instead of greyed out
            if (r2.op !== undefined) r2.el.style.opacity = r2.op;
            else r2.el.style.removeProperty("opacity");
          }
        }
      }
      const c = document.querySelector(".card");
      if (c) c.style.removeProperty("box-shadow");
      if (sceneRef.current && sceneRef.current.leaveTimer) clearTimeout(sceneRef.current.leaveTimer);
    };
  }, [fix]);

  if (gone) return null;

  // the svg's viewBox must be the root's LAYOUT size (viewport / zoom):
  // every drawn value is layout px, so 1 viewBox unit must equal 1 layout
  // px. With the raw device innerWidth the desktop fit-zoom made every
  // frame sit 1/z too far down/big ("bounds off from the top, a bit below").
  const zv = typeof window !== "undefined"
    ? (parseFloat(getComputedStyle(document.body).zoom) || 1)
    : 1;
  // the overlay lives in DOCUMENT space now (portaled to <body>, absolutely
  // positioned, so it scrolls WITH the page — a viewport-fixed layer left
  // every frame pinned while its element scrolled away on phones). Its
  // canvas is the whole document, so nothing below the fold gets clipped.
  const docW = typeof window !== "undefined" ? Math.max(window.innerWidth, document.documentElement.scrollWidth) / zv : 1440;
  const docH = typeof window !== "undefined" ? Math.max(window.innerHeight, document.documentElement.scrollHeight) / zv : 900;
  const chipLabel = (b) => `${Math.round(b.w)} × ${Math.round(b.h)}`;
  const chipW = (b) => Math.max(44, chipLabel(b).length * 6.2 + 14);

  return createPortal(
    <div
      ref={rootRef}
      className={"bobdesigns" + (leaving ? " is-leaving" : "") + (fix != null ? " is-fix" : "") + (scene ? " is-live" : "")}
      style={{ width: docW + "px", height: docH + "px" }}
      onClick={() => { if (sceneRef.current) sceneRef.current.skip = true; }}
    >
      <svg className="bds-svg" viewBox={`0 0 ${docW} ${docH}`} preserveAspectRatio="none" aria-hidden="true">
        {scene && scene.beats.map((b) => (
          <g key={"s" + b.id} ref={(n) => { selRefs.current[b.id] = n; }} opacity="0" style={{ pointerEvents: "none" }}>
            <rect ref={(n) => { selBoundsRefs.current[b.id] = n; }} x={b.x} y={b.y} width="0" height="0" fill="none" stroke={FIGMA_BLUE} strokeWidth="1.25" />
            {Array.from({ length: 8 }).map((_, i) => (
              <rect key={i} ref={(n) => { handleRefs.current[b.id] = handleRefs.current[b.id] || []; handleRefs.current[b.id][i] = n; }} width="7" height="7" rx="1" fill="#ffffff" stroke={FIGMA_BLUE} strokeWidth="1.25" />
            ))}
            {b.rad ? [0, 1, 2, 3].map((i) => (
              <circle key={i} ref={(n) => { dotRefs.current[b.id] = dotRefs.current[b.id] || []; dotRefs.current[b.id][i] = n; }} r="3.4" fill="#ffffff" stroke={FIGMA_BLUE} strokeWidth="1.25" />
            )) : null}
            <g ref={(n) => { selChipRefs.current[b.id] = n; }} opacity="0" transform={`translate(${(b.x + b.w / 2 - chipW(b) / 2).toFixed(1)} ${(b.y + b.h + 26 > docH - 4 ? b.y - 26 : b.y + b.h + 6).toFixed(1)})`}>
              <rect width={chipW(b)} height="20" rx="4" fill={FIGMA_BLUE} />
              <text x={chipW(b) / 2} y="14" textAnchor="middle" fontSize="10" fontWeight="600" fill="#ffffff" fontFamily="Inter, system-ui, sans-serif">{chipLabel(b)}</text>
            </g>
          </g>
        ))}
        {scene && scene.liveSel ? (
          <g ref={liveSelRef} opacity="0" style={{ pointerEvents: "none" }}>
            <rect x={scene.liveSel.x.toFixed(1)} y={scene.liveSel.y.toFixed(1)} width={scene.liveSel.w.toFixed(1)} height={scene.liveSel.h.toFixed(1)} fill="none" stroke={FIGMA_BLUE} strokeWidth="1.25" />
            {[[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]].map(([fx, fy], i) => (
              <rect key={i} x={(scene.liveSel.x + scene.liveSel.w * fx - 3.5).toFixed(1)} y={(scene.liveSel.y + scene.liveSel.h * fy - 3.5).toFixed(1)} width="7" height="7" rx="1" fill="#ffffff" stroke={FIGMA_BLUE} strokeWidth="1.25" />
            ))}
            <g transform={`translate(${(scene.liveSel.x + scene.liveSel.w / 2 - 30).toFixed(1)} ${(scene.liveSel.y + scene.liveSel.h + 6).toFixed(1)})`}>
              <rect width="60" height="20" rx="4" fill={FIGMA_BLUE} />
              <text x="30" y="14" textAnchor="middle" fontSize="10" fontWeight="600" fill="#ffffff" fontFamily="Inter, system-ui, sans-serif">{`${Math.round(scene.liveSel.w)} × ${Math.round(scene.liveSel.h)}`}</text>
            </g>
          </g>
        ) : null}
        <g ref={dragChipRef} opacity="0" style={{ pointerEvents: "none" }}>
          <rect width="72" height="20" rx="4" fill={FIGMA_BLUE} />
          <text ref={dragChipTextRef} x="36" y="14" textAnchor="middle" fontSize="10" fontWeight="600" fill="#ffffff" fontFamily="Inter, system-ui, sans-serif">0 × 0</text>
        </g>
        <g ref={rChipRef} opacity="0" style={{ pointerEvents: "none" }}>
          <rect width="40" height="20" rx="4" fill={FIGMA_BLUE} />
          <text ref={rChipTextRef} x="20" y="14" textAnchor="middle" fontSize="10" fontWeight="600" fill="#ffffff" fontFamily="Inter, system-ui, sans-serif">R 0</text>
        </g>
      </svg>
      <div ref={bobRef} className="bds-bob bds-rig" aria-hidden="true">
        <Stage
          uid="bds"
          faceIdx={face.idx}
          color={DATA.faces[face.idx].color}
          bodyFill={DATA.faces[face.idx].color}
          dotInk="#f2f2f2"
          dotR={46}
          gaze={GAZE_0}
          blink={0}
          morph={face.morph}
          bodyScale={1}
          dotsT={0}
          bodyFrom="circle"
          bodyKey="circle"
          bodyT={1}
          ringFill={DATA.faces[face.idx].color}
        />
      </div>
      <svg className="bds-svg" viewBox={`0 0 ${docW} ${docH}`} preserveAspectRatio="none" aria-hidden="true">
        <g ref={cursorRef} className="bds-rig">
          <path d={CURSOR_STROKE_D} fill="#554A4A" />
          <path d={CURSOR_FILL_D} fill="#D9D9D9" />
        </g>
      </svg>
      <div className="bds-hint">click to skip</div>
      {dbgOn && dbg ? <pre className="bds-debug">{dbg}</pre> : null}
    </div>,
    document.body,
  );
}
