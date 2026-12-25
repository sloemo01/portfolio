// BobFace — the projects-page thumbnail: bob himself, live.
//
// The card used to show a static PNG of bob's face; this renders the real
// character from the site's own engine (the same clock + Stage the intro and
// the typing scenes use), cycling through all 24 faces with real morphs.
// Sized by CSS (.projects-pfp), so the SVG scales to the container.
//
// NOTE: the portfolio's Stage takes individual props (faceIdx, morph, ...),
// NOT the bob app's snap object — the snapshot is destructured here.

import { useEffect, useId, useRef, useState } from "react";
import Stage from "./Stage";
import { createClock, DOTS_SPIN } from "../engine/clock";
import { ellipsePath, lerpColor } from "../engine/geom";
import DATA from "../data.json";

// the spinning face starts from its orbit, not from the typing row
const ORBIT = Object.fromEntries(DOTS_SPIN.map((p, k) => ["dots#" + k, ellipsePath(p[0], p[1], 52, 52)]));

export default function BobFace() {
  const uid = useId().replace(/:/g, "");   // several can be on screen at once
  const clockRef = useRef(null);
  if (!clockRef.current) clockRef.current = createClock({});

  const [snap, setSnap] = useState(() => clockRef.current.snapshot());

  useEffect(() => {
    let raf;
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(80, now - last);
      last = now;
      setSnap(clockRef.current.step(dt));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const faceIdx = snap.i | 0;
  // the raw time: Stage does the easing
  const morph = snap.phase === "morph"
    ? { kind: "face", j: snap.j, t: snap.tRaw }
    : null;
  // a morph leaves from what is on screen: the gaze, and the pose of whatever
  // the face is holding. One object per morph, so it is worked out once.
  const left = useRef(null);
  if (!morph) left.current = null;
  else if (!left.current) {
    left.current = { ...snap.frozenGaze, ...snap.frozenZzz, ...snap.frozenTear, ...snap.frozenChev, ...snap.frozenPen, ...snap.frozenTool, ...snap.frozenMag, ...snap.frozenClock };
    snap.frozenDots?.forEach((p, k) => { left.current["dots#" + k] = ellipsePath(p[0], p[1], 52, 52); });
  }
  const pose = snap.zzz || snap.tear || snap.chev5 || snap.pen || snap.tool || snap.mag || snap.needle;
  const ink = morph ? lerpColor(DATA.faces[faceIdx].color, DATA.faces[morph.j].color, morph.t) : DATA.faces[faceIdx].color;
  const dots = snap.dots.pos.map((p, k) => [p[0], p[1] + snap.dots.bob[k]]);

  return (
    <span className="projects-pfp" aria-hidden="true">
      <Stage
        faceIdx={faceIdx}
        color={ink}
        bodyFill={ink}
        pose={pose}
        from={left.current}
        to={morph && morph.j === 2 ? ORBIT : null}
        gaze={snap.gaze}
        blink={snap.blink}
        morph={morph}
        bodyScale={1}
        dots={dots}
        bodyFrom="circle"
        bodyKey="circle"
        bodyT={1}
        uid={uid}
      />
    </span>
  );
}
