// BobFace — the projects-page thumbnail: bob himself, live.
//
// The card used to show a static PNG of bob's face; this renders the real
// character from the site's own engine (the same clock + Stage the intro and
// the typing scenes use), cycling through all 24 faces with real morphs.
// Sized by CSS (.projects-pfp), so the SVG scales to the container.
//
// NOTE: the portfolio's Stage takes individual props (faceIdx, morph, ...),
// NOT the bob app's snap object — the snapshot is destructured here.

import { useEffect, useRef, useState } from "react";
import Stage from "./Stage";
import { createClock } from "../engine/clock";
import DATA from "../data.json";

export default function BobFace() {
  const clockRef = useRef(null);
  if (!clockRef.current) clockRef.current = createClock({});

  const [snap, setSnap] = useState(() => clockRef.current.snapshot());
  // ms since the current face landed — drives the held micro-animations
  // (the dots bounce on the typing face, the Z's float, ...). Only face 1
  // (the typing face, 0-based) uses it here, same as the typing scene.
  const holdRef = useRef({ i: -1, t0: performance.now() });

  useEffect(() => {
    let raf;
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(80, now - last);
      last = now;
      const s = clockRef.current.step(dt);
      const h = holdRef.current;
      if (s.i !== h.i || s.phase === "morph") { h.i = s.i; h.t0 = now; }
      setSnap(s);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const faceIdx = snap.i | 0;
  const morph = snap.phase === "morph"
    ? { kind: "face", j: snap.j, t: snap.t }
    : null;
  const dotsT = faceIdx === 1 && !morph ? performance.now() - holdRef.current.t0 : 0;

  return (
    <span className="projects-pfp" aria-hidden="true">
      <Stage
        faceIdx={faceIdx}
        color={DATA.faces[faceIdx].color}
        bodyFill={DATA.faces[faceIdx].color}
        gaze={snap.gaze}
        blink={snap.blink}
        morph={morph}
        bodyScale={1}
        dotsT={dotsT}
        bodyFrom="circle"
        bodyKey="circle"
        bodyT={1}
        uid="proj"
      />
    </span>
  );
}
