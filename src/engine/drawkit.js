// drawkit — helpers for the stroke-reveal drawing (bob designs the portfolio).
//
// Shapes are authored with absolute M/L/C/Z only, sampled to polylines so the
// dash that renders a partial stroke and the pen tip that rides it can never
// disagree (the tip is the dash end, walked on the same points).

export function densePoints(d, seg = 24) {
  const toks = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
  const pts = [];
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = "M";
  const push = (px, py) => {
    const l = pts[pts.length - 1];
    if (!l || Math.hypot(px - l[0], py - l[1]) > 1e-4) pts.push([px, py]);
  };
  while (i < toks.length) {
    const t = toks[i];
    if (/[A-Za-z]/.test(t)) {
      cmd = t; i += 1;
      if (cmd === "Z" || cmd === "z") { push(sx, sy); x = sx; y = sy; }
      continue;
    }
    if (cmd === "C") {
      const a = toks.slice(i, i + 6).map(Number); i += 6;
      for (let k = 1; k <= seg; k++) {
        const u = k / seg, m = 1 - u;
        push(
          m * m * m * x + 3 * m * m * u * a[0] + 3 * m * u * u * a[2] + u * u * u * a[4],
          m * m * m * y + 3 * m * m * u * a[1] + 3 * m * u * u * a[3] + u * u * u * a[5],
        );
      }
      x = a[4]; y = a[5];
    } else {
      const a = toks.slice(i, i + 2).map(Number); i += 2;
      push(a[0], a[1]);
      if (cmd === "M") { sx = a[0]; sy = a[1]; }
      x = a[0]; y = a[1];
    }
  }
  return pts;
}

export function polyLen(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}

// point at arc-length fraction p (0..1), walking the polyline
export function tipAt(pts, p) {
  if (!pts.length) return [0, 0];
  const L = polyLen(pts);
  if (L <= 0) return pts[0];
  let want = Math.min(1, Math.max(0, p)) * L;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1];
    const seg = Math.hypot(dx, dy);
    if (seg >= want) {
      const u = seg > 0 ? want / seg : 0;
      return [pts[i - 1][0] + dx * u, pts[i - 1][1] + dy * u];
    }
    want -= seg;
  }
  return pts[pts.length - 1];
}

// rounded rectangle as an M/L/C/Z path (cubic corners, k = 0.5523)
export function roundRectPath(x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  const k = 0.5522847498307936 * rr;
  const x0 = x, y0 = y, x1 = x + w, y1 = y + h;
  const f = (v) => v.toFixed(2);
  return [
    `M ${f(x0 + rr)} ${f(y0)}`,
    `L ${f(x1 - rr)} ${f(y0)}`,
    `C ${f(x1 - rr + k)} ${f(y0)} ${f(x1)} ${f(y0 + rr - k)} ${f(x1)} ${f(y0 + rr)}`,
    `L ${f(x1)} ${f(y1 - rr)}`,
    `C ${f(x1)} ${f(y1 - rr + k)} ${f(x1 - rr + k)} ${f(y1)} ${f(x1 - rr)} ${f(y1)}`,
    `L ${f(x0 + rr)} ${f(y1)}`,
    `C ${f(x0 + rr - k)} ${f(y1)} ${f(x0)} ${f(y1 - rr + k)} ${f(x0)} ${f(y1 - rr)}`,
    `L ${f(x0)} ${f(y0 + rr)}`,
    `C ${f(x0)} ${f(y0 + rr - k)} ${f(x0 + rr - k)} ${f(y0)} ${f(x0 + rr)} ${f(y0)}`,
    "Z",
  ].join(" ");
}
