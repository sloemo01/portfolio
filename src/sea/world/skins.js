// What things are made of. No images: every surface is worked out from its own
// position, so wood has grain, ends and knots that belong to that very plank.
//
// material() takes a three.js material and adds, for all of them alike: the
// waterline (below it the sea already painted shows through), wet dark wood
// just above it, haze in the distance, and a fade.
import * as THREE from 'three'
import { WAVES } from '../waves.js'

export const shared = {
  uT: { value: 0 }, uStorm: { value: 0 }, uBack: { value: null }, uCanvas: { value: new THREE.Vector2(1, 1) },
  uMirrored: { value: 0 }, uShow: { value: 1 }, uHaze: { value: 0.004 }, uFoam: { value: new THREE.Color(1, 1, 1) },
}
const ONE = { value: 1 }

export const NOISE = `
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float f3(vec3 p) { return n3(p) * 0.52 + n3(p * 2.03 + 7.1) * 0.27 + n3(p * 4.1 + 3.7) * 0.14 + n3(p * 8.3) * 0.07; }
`

// Each skin sets the colour (linear), how rough it is, and a height that bends
// the light. p: place on the part, uv: its own coordinates, n: which way it faces.
export const SKIN = {
  // sawn and weathered softwood, the grain along x
  plank: `
    vec3 q = p + vec3(uSeed * 3.1, uSeed, uSeed * 1.7);
    // detail finer than a pixel is only noise, so on a small sea it fades out
    float px = length(fwidth(p)), fine = smoothstep(0.013, 0.004, px), lines = smoothstep(0.045, 0.012, px);
    float knots = 0.0, dark = 0.0;
    for (int i = 0; i < 3; i++) {
      float k = float(i) + uSeed * 5.0;
      vec2 c = vec2(h13(vec3(k, 1.0, 2.0)) - 0.5, h13(vec3(k, 4.0, 2.0)) - 0.5) * vec2(1.35, 0.24);
      vec2 d = (p.xz - c) * vec2(8.0, 20.0);
      float e = dot(d, d);
      knots += 5.0 * exp(-e * 0.55); dark += smoothstep(0.62, 0.20, e);
    }
    float warp = f3(vec3(q.x * 1.1, q.y * 3.0, q.z * 4.5));
    float ring = 0.5 + 0.5 * sin((q.z * 46.0 + q.y * 30.0 + warp * 15.0 + knots) * 1.5);
    ring = mix(0.42, pow(ring, 1.7), lines);
    float fibre = mix(0.5, n3(vec3(q.x * 7.0, q.y * 150.0, q.z * 170.0)), fine);
    float age = f3(vec3(q.x * 2.2, q.y * 5.0, q.z * 6.0) + 9.0);
    col = mix(vec3(0.40, 0.225, 0.100), vec3(0.150, 0.070, 0.028), ring * 0.70);
    col *= 0.72 + 0.50 * fibre;
    col = mix(col, vec3(0.290, 0.215, 0.145) * (0.65 + 0.6 * fibre), smoothstep(0.38, 0.78, age) * 0.42);
    col = mix(col, vec3(0.050, 0.024, 0.012), min(1.0, dark) * (n.y > 0.5 ? 0.85 : 0.35));
    float split = smoothstep(0.022, 0.0, abs(n3(vec3(q.x * 0.55, 3.0, q.z * 15.0)) - 0.5)) * smoothstep(0.35, 0.65, n3(q * vec3(1.6, 1.0, 5.0) + 4.0)) * step(0.5, n.y) * (0.35 + 0.65 * fine);
    col *= 1.0 - 0.80 * split;
    if (abs(n.x) > 0.7) { float r = length((p.zy + vec2(0.05, 0.12)) * vec2(1.0, 1.0)); col = mix(vec3(0.27, 0.17, 0.09), vec3(0.10, 0.055, 0.028), 0.5 + 0.5 * sin(r * 260.0 + warp * 9.0) * fine) * (0.7 + 0.5 * fibre); }
    // iron nails, and the rust they weep along the grain
    vec2 nl = vec2(abs(abs(p.x) - 0.655), abs(abs(p.z) - 0.10));
    float nail = smoothstep(0.0135, 0.0105, length(nl)) * step(0.5, n.y);
    col = mix(col, vec3(0.105, 0.032, 0.012), smoothstep(0.075, 0.0, nl.x) * smoothstep(0.022, 0.0, nl.y) * 0.62 * step(0.5, n.y));
    col = mix(col, vec3(0.045, 0.036, 0.034), nail);
    rough = 0.80 - 0.10 * ring + 0.10 * age;
    high = (-ring * 0.0016 + fibre * 0.0014 - split * 0.009 + nail * 0.004) * fine;`,
  // laid rope: uv.x runs along it
  rope: `
    float s = fract(uv.x * uSeed + uv.y);
    float strand = sin(s * 3.14159);
    col = mix(vec3(0.13, 0.085, 0.045), vec3(0.50, 0.385, 0.235), pow(strand, 0.7)) * (0.75 + 0.5 * n3(p * 130.0));
    rough = 0.95; high = strand * 0.007;`,
  ball: `
    vec3 d = normalize(p);
    float a = atan(d.z, d.x) / 6.28318 * 6.0;
    float i = mod(floor(a), 6.0), f = fract(a);
    vec3 pick = i < 0.5 ? vec3(0.78, 0.045, 0.055) : i < 1.5 ? vec3(0.88, 0.86, 0.80) : i < 2.5 ? vec3(0.93, 0.50, 0.03) : i < 3.5 ? vec3(0.88, 0.86, 0.80) : i < 4.5 ? vec3(0.03, 0.22, 0.72) : vec3(0.88, 0.86, 0.80);
    float cap = smoothstep(0.952, 0.956, abs(d.y));
    float seam = min(f, 1.0 - f) * sqrt(1.0 - d.y * d.y);
    col = mix(pick, vec3(0.90, 0.88, 0.82), cap);
    col *= 1.0 - 0.35 * smoothstep(0.022, 0.0, seam) * (1.0 - cap);
    col *= 0.90 + 0.14 * n3(p * 9.0);
    float plug = smoothstep(0.045, 0.038, length(p.xz - vec2(0.03, 0.0))) * step(0.0, p.y);
    col = mix(col, vec3(0.62, 0.62, 0.60), plug);
    rough = 0.30; high = n3(p * 14.0) * 0.0012;`,
  cork: `float a = f3(p * 90.0); col = mix(vec3(0.20, 0.105, 0.045), vec3(0.47, 0.30, 0.16), a); rough = 0.95; high = a * 0.004;`,
  paper: `
    float a = f3(p * vec3(34.0, 20.0, 34.0));
    col = mix(vec3(0.46, 0.33, 0.17), vec3(0.80, 0.70, 0.50), smoothstep(0.25, 0.7, a));
    col *= 0.55 + 0.45 * smoothstep(0.0, 0.22, fract(uv.x * 2.0 + uv.y * 0.35));
    col = mix(col, vec3(0.42, 0.020, 0.025), step(abs(p.y), 0.020));
    rough = 0.95; high = a * 0.003;`,
  // painted steel, streaked with rust from the deck down
  steel: `
    float run = f3(vec3(p.x * 2.6, p.y * 0.30, p.z * 2.6) + uSeed);
    float rust = smoothstep(0.52, 0.78, run) * smoothstep(-0.6, 1.2, p.y);
    col = p.y < 0.35 ? vec3(0.235, 0.030, 0.022) : tint;
    col = mix(col, vec3(0.80), smoothstep(0.05, 0.02, abs(p.y - 0.38)));
    col *= 0.82 + 0.3 * f3(p * vec3(1.0, 3.0, 1.0));
    col = mix(col, vec3(0.16, 0.058, 0.022), rust * 0.55);
    rough = 0.55 + rust * 0.3; high = -smoothstep(0.03, 0.0, abs(fract(p.x * 0.7) - 0.5)) * 0.01;`,
  crate: `
    float rib = abs(sin(p.x * 13.0)) * step(abs(n.x), 0.6) + abs(sin(p.z * 13.0)) * step(0.6, abs(n.x));
    col = tint * (0.68 + 0.34 * rib) * (0.8 + 0.35 * f3(p * 2.0));
    col = mix(col, vec3(0.14, 0.055, 0.025), smoothstep(0.60, 0.80, f3(p * vec3(1.6, 0.6, 1.6) + 5.0)) * 0.6);
    rough = 0.7; high = rib * 0.02;`,
  // rows of windows on a white house
  house: `
    vec2 w = vec2(fract((abs(n.x) > 0.6 ? p.z : p.x) * 1.9), fract(p.y * 1.25));
    float glass = step(0.24, w.x) * step(w.x, 0.76) * step(0.42, w.y) * step(w.y, 0.80) * step(abs(n.y), 0.4);
    col = mix(vec3(0.72, 0.71, 0.67) * (0.85 + 0.2 * f3(p * 2.0)), vec3(0.018, 0.030, 0.042), glass);
    rough = mix(0.6, 0.12, glass); glow = vec3(1.0, 0.62, 0.25) * glass * uDark * 1.4;`,
  gel: `col = tint * (0.94 + 0.1 * f3(p * 3.0)); rough = 0.24;`,
  canvas: `
    float seam = smoothstep(0.012, 0.0, abs(fract(uv.x * 7.0) - 0.5) / 7.0);
    col = tint * (0.86 + 0.18 * f3(vec3(uv * vec2(9.0, 5.0), uSeed))) * (1.0 - 0.18 * seam);
    rough = 0.9; high = f3(vec3(uv * 14.0, uSeed)) * 0.012 - seam * 0.004;`,
  // an airliner's body: windows, doors, cockpit, a painted belly
  fuselage: `
    col = vec3(0.80, 0.81, 0.82);
    col = mix(col, vec3(0.30, 0.33, 0.37), smoothstep(-0.20, -0.32, p.y));
    float sweep = smoothstep(0.0, 0.05, -p.x - 4.6 + p.y * 0.9);
    col = mix(col, vec3(0.012, 0.095, 0.30), sweep);
    col = mix(col, vec3(0.80, 0.10, 0.045), smoothstep(0.0, 0.05, -p.x - 4.2 + p.y * 0.9) * (1.0 - sweep));
    vec2 w = vec2(fract(p.x * 3.4) - 0.5, (p.y - 0.17) * 3.4);
    float side = step(0.35, abs(n.z));
    float win = smoothstep(0.24, 0.17, length(max(abs(w) - vec2(0.05, 0.12), 0.0)) + 0.06) * step(-4.9, p.x) * step(p.x, 5.6) * side;
    vec2 dr = vec2(min(abs(p.x - 5.95), abs(p.x + 5.25)), p.y - 0.08);
    float door = smoothstep(0.03, 0.0, abs(max(abs(dr.x) - 0.17, abs(dr.y) - 0.34))) * side;
    float cock = step(6.98, p.x) * step(p.x, 7.46) * smoothstep(0.02, 0.05, p.y - 0.10 + (p.x - 7.0) * 0.12) * smoothstep(0.02, -0.02, p.y - 0.44 + (p.x - 7.0) * 0.52) * step(0.02, abs(fract(abs(p.z) * 3.3) - 0.5));
    col = mix(col, vec3(0.020, 0.026, 0.034), max(win, cock));
    col *= 1.0 - 0.45 * door;
    float panel = smoothstep(0.02, 0.0, abs(fract(p.x * 0.62) - 0.5) / 0.62);
    col *= 1.0 - 0.10 * panel;
    rough = mix(0.32, 0.08, max(win, cock)); glow = vec3(1.0, 0.74, 0.42) * win * uDark * 1.7;`,
  wing: `
    col = mix(vec3(0.56, 0.58, 0.60), tint, step(0.5, uSeed));
    float flap = smoothstep(0.012, 0.0, abs(uv.y - 0.30)) + smoothstep(0.012, 0.0, abs(uv.y - 0.70));
    col *= (1.0 - 0.35 * min(1.0, flap)) * (0.90 + 0.14 * f3(p * vec3(2.0, 1.0, 1.0)));
    rough = 0.38;`,
  metal: `col = tint; rough = 0.30;`,
  gull: `
    // white below, slate on the back of the wings, black at the tips
    float tip = smoothstep(0.42, 0.50, abs(p.z) + uSeed);
    col = mix(vec3(0.82, 0.83, 0.84), vec3(0.33, 0.37, 0.42), step(0.1, n.y) * uWing);
    col = mix(col, vec3(0.022), tip * uWing);
    col *= 0.88 + 0.2 * n3(p * vec3(60.0, 20.0, 160.0));
    rough = 0.85;`,
  // the ghost ship's black oak: strakes along the hull, caulked, slimed, rotten
  oak: `
    float rows = uv.y * 46.0, row = floor(rows), fr = fract(rows);
    float butt = fract(uv.x * 5.0 + h13(vec3(row, 1.0, 5.0)));
    float gap = smoothstep(0.10, 0.0, min(fr, 1.0 - fr)) + smoothstep(0.004, 0.0, min(butt, 1.0 - butt));
    float tone = h13(vec3(row, floor(uv.x * 5.0 + h13(vec3(row, 1.0, 5.0))), 2.0));
    float grain = f3(vec3(p.x * 3.0, p.y * 34.0, p.z * 34.0));
    col = mix(vec3(0.050, 0.038, 0.030), vec3(0.230, 0.165, 0.110), grain) * (0.40 + 1.15 * tone);
    float slime = smoothstep(0.42, 0.75, f3(p * vec3(1.6, 0.8, 1.6) + 3.0)) * smoothstep(1.4, -0.1, p.y);
    col = mix(col, vec3(0.020, 0.075, 0.050), slime * 0.75);
    col *= 1.0 - 0.75 * min(1.0, gap);
    rough = 0.88 - slime * 0.4; high = grain * 0.010 - min(1.0, gap) * 0.022 + tone * 0.006;`,
  spar: `
    float grain = f3(p * vec3(26.0, 2.2, 26.0));
    col = mix(vec3(0.035, 0.027, 0.021), vec3(0.150, 0.110, 0.075), grain); rough = 0.9; high = grain * 0.008;`,
  // old sailcloth: stains, seams, and holes that are really holes
  rag: `
    float worn = f3(vec3(uv * vec2(7.0, 5.0), uSeed * 3.3));
    float foot = f3(vec3(uv.x * 11.0, uSeed * 2.0, 1.0));
    float hole = smoothstep(0.66, 0.70, f3(vec3(uv * vec2(4.6, 3.6), uSeed + 8.0)));
    float edge = min(min(uv.x, 1.0 - uv.x) * 3.0 + 0.10, 1.0 - uv.y + foot * 0.05);
    alpha = min(uv.y - 0.05 - (foot - 0.28) * 0.75, min(0.5 - hole, edge - worn * 0.12)) * 6.0 + 0.5;
    float seam = smoothstep(0.05, 0.0, abs(fract(uv.x * 8.0) - 0.5));
    col = mix(vec3(0.110, 0.115, 0.098), vec3(0.500, 0.500, 0.430), smoothstep(0.25, 0.75, worn)) * (1.0 - 0.3 * seam);
    col = mix(col, vec3(0.040, 0.085, 0.066), smoothstep(0.55, 0.8, f3(vec3(uv * 3.0, uSeed + 2.0))) * 0.7);
    rough = 0.95; high = worn * 0.02;`,
  roger: `
    vec2 q = (uv - vec2(0.46, 0.55)) * vec2(1.5, 1.0) * 2.5;
    float skull = max(smoothstep(0.52, 0.46, length(q * vec2(1.0, 1.05) - vec2(0.0, 0.10))), step(abs(q.x), 0.24) * step(abs(q.y + 0.38), 0.17));
    skull *= smoothstep(0.12, 0.16, length(q - vec2(0.19, 0.06))) * smoothstep(0.12, 0.16, length(q - vec2(-0.19, 0.06))) * smoothstep(0.05, 0.08, length(q - vec2(0.0, -0.13)));
    vec2 b = q + vec2(0.0, 0.52);
    float bones = max(smoothstep(0.08, 0.05, abs(b.x * 0.42 - b.y)), smoothstep(0.08, 0.05, abs(b.x * 0.42 + b.y))) * step(abs(b.x), 0.80);
    float worn = f3(vec3(uv * 8.0, 4.0));
    alpha = (1.0 - uv.x - worn * 0.34 + 0.06) * 8.0;
    col = mix(vec3(0.012, 0.014, 0.014), vec3(0.52, 0.54, 0.47), max(skull, bones)) * (0.6 + 0.6 * worn);
    rough = 0.95;`,
  // an octopus's hide: blotched, wet, paler where the suckers sit
  hide: `
    float blot = f3(p * 0.9 + uSeed), fine = f3(p * 4.2 + 2.0), wart = smoothstep(0.62, 0.80, n3(p * 5.5 + uSeed));
    col = mix(vec3(0.050, 0.010, 0.016), vec3(0.330, 0.062, 0.040), smoothstep(0.30, 0.68, blot));
    col = mix(col, vec3(0.42, 0.16, 0.085), smoothstep(0.52, 0.74, fine) * 0.45);
    col *= 1.0 - 0.45 * smoothstep(0.50, 0.36, fine);
    rough = 0.34 + 0.25 * fine; high = fine * 0.05 + wart * 0.05;`,
  arm: `
    float turn = uv.y * 6.28318, r = length(p.yz), blot = f3(vec3(p.x * 0.8, p.yz * 1.4) + uSeed), fine = f3(vec3(p.x * 3.0, p.yz * 4.0) + uSeed);
    col = mix(vec3(0.055, 0.011, 0.017), vec3(0.340, 0.066, 0.042), smoothstep(0.30, 0.68, blot));
    col = mix(col, vec3(0.42, 0.16, 0.085), smoothstep(0.52, 0.74, fine) * 0.4);
    col *= 0.80 + 0.35 * fine;
    float inner = smoothstep(0.30, 0.78, cos(turn));
    col = mix(col, vec3(0.50, 0.255, 0.190) * (0.75 + 0.4 * fine), inner * 0.85);
    rough = 0.32 + 0.2 * fine; high = fine * 0.03;
    // two rows of suckers, smaller toward the tip
    float a = turn > 3.14159 ? turn - 6.28318 : turn, row = step(0.0, a);
    float along = -log(max(0.02, 1.0 - uv.x * 0.93)) * 15.0 + row * 0.5, cell = fract(along) - 0.5;
    float pitch = (1.0 - uv.x * 0.93) * 1.02;
    float d = length(vec2(cell * pitch * 1.15, (abs(a) - 0.46) * r)) / max(0.02, r * 0.36);
    float cup = smoothstep(1.0, 0.86, d), pit = smoothstep(0.62, 0.40, d);
    col = mix(col, vec3(0.66, 0.42, 0.33), cup); col = mix(col, vec3(0.12, 0.030, 0.030), pit);
    high += cup * 0.05 - pit * 0.07;`,
  eye: `
    vec3 d = normalize(p);
    float iris = smoothstep(0.70, 0.76, d.z), ray = n3(vec3(atan(d.y, d.x) * 7.0, length(d.xy) * 5.0, 1.0)), ring = length(d.xy);
    float slit = smoothstep(0.02, -0.02, max(abs(d.y + 0.03) - 0.10 + d.x * d.x * 0.30, abs(d.x) - 0.44)) * step(0.0, d.z);
    col = mix(vec3(0.120, 0.045, 0.030), mix(vec3(0.42, 0.13, 0.015), vec3(0.95, 0.60, 0.10), ray * smoothstep(0.72, 0.20, ring) + 0.15), iris);
    col = mix(col, vec3(0.003), slit);
    // heavy lids, as dark as the rest of it
    float lid = max(smoothstep(0.26, 0.31, d.y + 0.10 * d.x * d.x), smoothstep(-0.50, -0.55, d.y));
    col = mix(col, vec3(0.110, 0.022, 0.022) * (0.7 + 0.6 * f3(p * 7.0)), lid);
    rough = mix(0.04, 0.4, lid); high = lid * 0.05;
    glow = vec3(1.0, 0.46, 0.06) * iris * (1.0 - slit) * (1.0 - lid) * (0.15 + 0.6 * ray) * 0.55;`,
  lamp: `col = tint; rough = 0.5; glow = tint * (4.5 + 1.2 * sin(uT * 9.0 + uSeed * 7.0) * sin(uT * 5.3));`,
}

let count = 0
// opts: skin, seed, tint, fade (a uniform), wet (it touches the water), ghost,
// blend (glass), flutter (cloth), wing
export function material(base, { skin, seed = 1, tint = [1, 1, 1], fade = ONE, wet = false, ghost = false, blend = false, flutter = 0, wing = 0, sinks = ghost, rim = null, dark = { value: 0 } } = {}) {
  const lit = !base.isMeshBasicMaterial && !base.isLineBasicMaterial
  base.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, { uSeed: { value: seed }, uTint: { value: new THREE.Vector3(...tint) }, uFade: fade, uFlutter: { value: flutter }, uWing: { value: wing }, uDark: dark, uRim: { value: new THREE.Vector3(...(rim || [0, 0, 0])) } })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 loc; attribute vec3 locn;
        varying vec3 vP, vPn, vW; varying vec2 vQ; uniform float uT, uStorm, uFlutter;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vP = loc; vPn = locn; vQ = uv;
        ${flutter ? 'transformed += normal * uFlutter * (sin(uT * 2.3 + uv.x * 7.0 + uv.y * 4.0) + 0.5 * sin(uT * 4.1 + uv.x * 13.0)) * sin(uv.x * 3.14159) * (1.15 - uv.y) * (1.0 + uStorm * 2.0);' : ''}
        ${flutter < 0 ? 'transformed += normal * uFlutter * -sin(uT * 4.0 - uv.x * 9.0) * uv.x * 4.0;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vW = (modelMatrix * vec4(transformed, 1.0)).xyz;`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vP, vPn, vW; varying vec2 vQ;
        uniform float uT, uStorm, uSeed, uFade, uShow, uMirrored, uHaze, uWing, uDark; uniform vec3 uTint, uFoam, uRim; uniform vec2 uCanvas; uniform sampler2D uBack;
        ${NOISE} ${wet ? WAVES : ''}
        float gHigh, gRough, gAbove, gAlpha; vec3 gGlow;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        gAbove = 9.0; gHigh = 0.0; gRough = roughness_(); gAlpha = 1.0; gGlow = vec3(0.0);
        ${wet ? 'gAbove = vW.y - swell(vec2(vW.x, -vW.z), length(vec3(vW.xz, 1.0)), uStorm); if (uMirrored > 0.5 && gAbove < 0.0) discard;' : ''}
        ${sinks ? (wet ? 'if (gAbove < -0.07) discard;' : 'if (vW.y < (uMirrored > 0.5 ? 0.0 : -0.05)) discard;') : ''}   // the sea is behind everything, so what goes under has to be cut off
        ${skin ? `{ vec3 p = vP, n = vPn, col = diffuseColor.rgb, glow = vec3(0.0), tint = uTint${base.vertexColors ? ' * vColor.rgb' : ''}; vec2 uv = vQ; float rough = gRough, high = 0.0, alpha = 1.0;
          ${SKIN[skin]}
          diffuseColor.rgb = col; gRough = rough; gHigh = high; gAlpha = alpha; gGlow = glow; }` : ''}
        ${wet ? 'float soak = smoothstep(0.075, 0.0, gAbove); diffuseColor.rgb *= 1.0 - 0.52 * soak; gRough = mix(gRough, 0.16, soak * 0.8);' : ''}
        ${base.alphaTest ? 'diffuseColor.a = clamp(gAlpha, 0.0, 1.0);' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRough, 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${skin ? `{ vec3 a = dFdx(-vViewPosition), b = dFdy(-vViewPosition);
          vec3 r1 = cross(b, normal), r2 = cross(normal, a); float det = dot(a, r1) * faceDirection;
          float face = smoothstep(0.10, 0.45, abs(dot(normal, normalize(vViewPosition))));
          normal = normalize(abs(det) * normal - sign(det) * face * (dFdx(gHigh) * r1 + dFdy(gHigh) * r2)); }` : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += gGlow;
        ${rim ? 'totalEmissiveRadiance += uRim * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0) * (0.35 + 0.65 * uDark) + diffuseColor.rgb * vec3(0.62, 0.78, 0.86) * (0.10 + 0.62 * uDark);' : ''}
        ${ghost ? `{ float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.2);
          float wisps = f3(vec3(vW.x * 0.9, vW.y * 0.8 - uT * 0.35, vW.z * 0.9));
          totalEmissiveRadiance += vec3(0.030, 0.250, 0.180) * (rim * 0.62 + 0.035 + smoothstep(0.50, 0.85, wisps) * 0.30 + 0.30 * smoothstep(1.6, 0.0, vW.y)) + diffuseColor.rgb * vec3(0.55, 1.05, 0.95) * 0.55; }` : ''}`)
      .replace('#include <premultiplied_alpha_fragment>', `#include <premultiplied_alpha_fragment>
        { float far = exp(-length(vW - vec3(0.0, uMirrored > 0.5 ? -1.0 : 1.0, 0.0)) * uHaze);
          float k = uFade * uShow * far;
          if (uMirrored > 0.5) { gl_FragColor = vec4(gl_FragColor.rgb * k, k${blend ? ' * gl_FragColor.a' : ''}); }
          else {
            ${wet ? 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uFoam, smoothstep(0.011, 0.0, abs(gAbove)) * smoothstep(0.30, 0.75, n3(vec3(vW.xz * 13.0, uT * 0.6))) * 0.22); k *= 1.0 - 0.93 * smoothstep(0.0, -0.11, gAbove);' : ''}
            ${rim ? 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uFoam * (1.0 - 0.6 * uDark), smoothstep(0.42, 0.0, gAbove + 0.30 * n3(vec3(vW.xz * 3.0, uT * 1.6)) - 0.12) * 0.72);' : ''}
            ${blend ? 'gl_FragColor.a *= k;' : 'gl_FragColor.rgb = mix(texture2D(uBack, gl_FragCoord.xy / uCanvas).rgb, gl_FragColor.rgb, k);'}
          } }`)
      .replace('roughness_()', lit ? 'roughness' : '1.0')
  }
  const key = `sea-${skin}-${wet}-${ghost}-${blend}-${flutter > 0 ? 1 : flutter < 0 ? -1 : 0}-${base.type}-${base.alphaTest > 0}-${sinks}-${!!rim}`
  base.customProgramCacheKey = () => key
  base.name = `${skin || 'plain'}${count++}`
  return base
}

export const std = (opts, o = {}) => material(new THREE.MeshStandardMaterial({ roughness: 0.8, ...opts }), o)
export const glossy = (opts, o = {}) => material(new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, ...opts }), o)
