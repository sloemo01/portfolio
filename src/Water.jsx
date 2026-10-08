import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Moon, Sun } from 'lucide-react'
import SplitFlapText from './SplitFlapText.jsx'

// ================================================================
// Water — just moving water for the pond area of the card.
// Animated heightfield → normals → refraction shimmer, sky
// reflection, sun glint with soft glow, pointer ripple rings.
// Single fullscreen triangle, one shader, no assets.
// ================================================================

const RIPPLE_N = 10

const VERT_SRC = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`

const FRAG_TEMPLATE = (rippleN) => `#version 300 es
precision highp float;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uSun;
uniform vec2 uPointer;                 // (-1,-1) when idle
uniform float uDayT;                   // 0..1 day phase (0=midnight, .5=noon)
uniform vec4 uRipples[${rippleN}];     // xy center, z start time, w strength (0 = off)

const int RIPPLE_N = ${rippleN};

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(11.3, 7.7); a *= 0.5; }
  return v;
}

/* ---- day cycle: phase weights from uDayT ----
   morning 6-10.5h, afternoon 10.5-17h, evening 17-19.5h, night 19.5-6h.
   wM/wA/wE/wN are smooth weights summing to 1. */
void dayPhase(float dayT, out float wM, out float wA, out float wE, out float wN) {
  float h = mod(dayT * 24.0, 24.0);   // wrap 24 -> 0 (End of slider = midnight)
  // trapezoid members: center, half-width, ramp
  // morning centered 8.25 (6-10.5), afternoon 13.75 (10.5-17),
  // evening 18.25 (17-19.5), night 0.75 (wrapped 21-3 ramp zone)
  float m = smoothstep(4.5, 6.0, h) * (1.0 - smoothstep(9.75, 11.25, h));
  float a = smoothstep(9.75, 11.25, h) * (1.0 - smoothstep(16.25, 17.75, h));
  float e = smoothstep(16.25, 17.75, h) * (1.0 - smoothstep(18.75, 20.25, h));
  float n = smoothstep(18.75, 20.25, h) + (1.0 - smoothstep(4.5, 6.0, h));
  n = clamp(n, 0.0, 1.0);
  float sum = m + a + e + n + 1e-4;
  wM = m / sum; wA = a / sum; wE = e / sum; wN = n / sum;
}

/* expanding rings from taps / pointer moves */
float ringField(vec2 p, float t) {
  float h = 0.0;
  for (int i = 0; i < RIPPLE_N; i++) {
    vec4 r = uRipples[i];
    if (r.z <= 0.0) continue;
    float age = t - r.z;
    if (age < 0.0 || age > 4.0) continue;
    float rad = age * 0.22;
    float d = length(p - r.xy);
    float w = exp(-abs(d - rad) * 90.0) * exp(-age * 3.2) * (1.0 - smoothstep(0.9, 1.6, age));
    h += sin((d - rad) * 42.0) * w * 1.1 * r.w;
  }
  return h;
}

/* ---- ocean wave trains ----
   Directional swells: sharp crests (pow), soft troughs, constant phase
   speed so the waves visibly travel. Height-only version feeds the
   heightfield; a separate foam mask marks breaking crests. */
float waveHeight(vec2 p, float t) {
  float h = 0.0;
  // dominant swell: crest lines CURVE (phase warped by a slow fbm) and the
  // wavelength breathes slightly — no geometric lattice
  float warp = fbm(p * 1.1 + vec2(t * 0.015, 0.0)) - 0.5;
  float ph1 = dot(p, vec2(0.93, 0.36)) * 3.2 - t * 0.9 + warp * 5.0;
  h += pow(0.5 + 0.5 * sin(ph1), 2.0) * 0.024;
  // whisper of chop (barely directional)
  float ph2 = dot(p, vec2(0.64, -0.77)) * 8.0 - t * 1.1;
  h += pow(0.5 + 0.5 * sin(ph2), 5.0) * 0.004;
  return h;
}

/* foam mask: white where crests break (peak of each train), trailing
   slightly behind the crest, broken up by noise so it's patchy */
float waveFoam(vec2 p, float t) {
  float warp = fbm(p * 1.1 + vec2(t * 0.015, 0.0)) - 0.5;
  float ph1 = dot(p, vec2(0.93, 0.36)) * 3.2 - t * 0.9 + warp * 5.0;
  // sparse foam: only the strongest crests break, softly (no visible rows)
  float crest = pow(0.5 + 0.5 * sin(ph1), 6.0);
  float foam = smoothstep(0.80, 0.99, crest) * 0.55;
  // faint trailing residue, very soft
  float lag = pow(0.5 + 0.5 * sin(ph1 - 1.2), 6.0);
  foam = max(foam, smoothstep(0.82, 0.99, lag) * 0.20);
  // foam micro-texture: strong erosion (holes + lacy filaments), directional
  // wake fade (foam decays down-swell), ragged edges
  vec2 along = vec2(0.93, 0.36);         // crest direction
  vec2 down = vec2(0.36, -0.93);         // travel direction
  float alongC = dot(p, along) * 2.4;
  float downC = dot(p, down) * 0.9;
  float wakeFade = 1.0;
  float bubbles = fbm(vec2(alongC, downC) * 22.0 + vec2(t * 0.10, 0.0));
  float holes = smoothstep(0.35, 0.70, fbm(vec2(alongC, downC) * 18.0 + vec2(-t * 0.06, 0.0)));
  foam *= (0.45 + 0.75 * bubbles) * (1.0 - holes * 0.6);
  foam *= wakeFade;
  return clamp(foam, 0.0, 1.0);
}

/* the water surface: ambient wavelets + fbm chop + rings */
float height(vec2 p, float t) {
  float h = 0.0;
  // pure multi-octave fbm waves: animated, organic, NO fixed directions
  // (fixed-direction sines are what produced the parallel banding)
  vec2 pw = p + (vec2(fbm(p * 1.6 + vec2(t * 0.05, 0.0)),
                      fbm(p * 1.6 + vec2(3.3, -t * 0.04))) - 0.5) * 0.30;
  h += (fbm(pw * 6.0 + vec2(t * 0.30, t * 0.18)) - 0.5) * 0.075;   // broad swells
  h += (fbm(pw * 13.0 + vec2(-t * 0.22, t * 0.30)) - 0.5) * 0.038; // mid chop
  h += (fbm(pw * 26.0 + vec2(t * 0.4, -t * 0.5)) - 0.5) * 0.006;   // fine texture (reduced)
  h += sin(length(pw - vec2(0.9, 0.5)) * 30.0 - t * 2.2) * 0.004 * fbm(pw * 3.0); // faint irregular swell pulse
  h += waveHeight(pw, t) * 1.3;
  h += ringField(p, t) * 0.040;
  return h;
}

/* shimmering light bands just under the surface */
float underShimmer(vec2 p, float t) {
  // pure fbm shimmer — no directional sines (they alias into streak lines)
  vec2 w = vec2(fbm(p * 1.4 + vec2(0.0, t * 0.10)), fbm(p * 1.4 + vec2(5.2, t * 0.08))) - 0.5;
  vec2 q = p * 4.0 + w * 3.0;
  float c = fbm(q + vec2(0.0, t * 0.06));
  float c2 = fbm(q * 2.1 + vec2(9.1, -t * 0.05));
  return pow(clamp(c * 0.65 + c2 * 0.35, 0.0, 1.0), 4.0);
}

/* random drift field (declared first, used by cloudShadow) */
vec2 drift(vec2 p, float t) {
  return vec2(sin(t * 0.05 + p.y * 0.8), cos(t * 0.04 + p.x * 0.6)) * 0.5
       + vec2(sin(t * 0.023 + 1.7), cos(t * 0.036 + 0.4)) * 0.5;
}

/* ---- cloud shadows ----
   Big soft cloud masses drifting high above the water. Their
   shadows are LARGE (clouds are far away), soft-edged, and move
   randomly (two independent drifts + slow swirl). The field is
   biased to keep away from the sun glare. */
/* ---- cloud shadow ----
   Drifting soft cloud-shadow masses dimming the water. */
float cloudShadow(vec2 p, float t) {
  // random cloud drift: layered wander + slow swirl
  vec2 q = p + drift(p, t) * 0.18 + drift(p * 0.5, t * 0.7) * 0.15;
  q = q + vec2(sin(q.y * 1.7 + t * 0.05), cos(q.x * 1.3 + t * 0.04)) * 0.05;  // swirl
  // broad cloud masses (big & soft) — lower threshold so they also
  // populate the right side of the frame, not just the sun side
  float clumps = fbm(q * 1.35 + vec2(t * 0.008, -t * 0.006) + 4.7);
  float clumps2 = fbm(q * 0.85 + vec2(-t * 0.006, t * 0.009) + 19.3);
  float broad = max(smoothstep(0.42, 0.75, clumps),
                    smoothstep(0.48, 0.78, clumps2) * 0.85);
  // internal density variation (billows) — slightly deeper cores
  float billow = fbm(q * 3.0 + vec2(-t * 0.01, t * 0.008));
  float sh = broad * (0.60 + 0.40 * billow);
  sh += smoothstep(0.50, 0.95, sh) * 0.26335;   // darker cores inside
  sh = min(sh, 0.80);                           // merged belts stay mid-gray, never near-black
  // frame fade: clouds never clip at the left/top edges (p.x in [0,aspect],
  // p.y in [0,1]); also keep the sun corner clear of shadow masses
  float edgeFadeX = smoothstep(0.0, 0.45, p.x);
  float edgeFadeY = smoothstep(1.0, 0.62, p.y);
  sh *= edgeFadeX * edgeFadeY;
  // glare clearance: no shadow may enter the sun's halo — kills the hard
  // spike tips that otherwise poke into the bright area
  float sunClear = smoothstep(0.30, 0.55, distance(p, uSun));
  sh *= sunClear;
  return sh;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float aspect = uResolution.x / uResolution.y;
  float t = uTime;
  vec2 p = vec2(uv.x * aspect, uv.y);
  vec2 sun = uSun;
  // day-cycle phase weights
  float wM, wA, wE, wN;
  dayPhase(uDayT, wM, wA, wE, wN);

  // cloud shadow offset (parallax — shadows sit beside their masses)
  vec2 shOff = normalize(p - sun + 1e-4) * 0.045;

  // surface normal (central difference)
  float e = 0.004;
  float hC = height(p, t);
  float hX = height(p + vec2(e, 0.0), t);
  float hY = height(p + vec2(0.0, e), t);
  vec3 N = normalize(vec3(-(hX - hC) / e * 0.06, -(hY - hC) / e * 0.06, 1.0));

  // base water #0986BC with a gentle depth gradient + organic tint drift
  // day-cycle palettes (morning / afternoon / evening / night)
  // morning: pale golden aqua; afternoon: the classic vivid sea;
  // evening: deep teal warmed by amber; night: dark blue-teal
  vec3 deepM   = vec3(0.14, 0.34, 0.44);
  vec3 waterM  = vec3(0.30, 0.56, 0.66);
  vec3 deepA   = vec3(0.020, 0.34, 0.50);
  vec3 waterA  = vec3(0.035, 0.525, 0.737);
  vec3 deepE   = vec3(0.022, 0.10, 0.15);
  vec3 waterE  = vec3(0.055, 0.20, 0.27);
  vec3 deepN   = vec3(0.012, 0.07, 0.12);
  vec3 waterN  = vec3(0.03, 0.14, 0.22);
  vec3 deep  = deepM*wM + deepA*wA + deepE*wE + deepN*wN;
  vec3 water = waterM*wM + waterA*wA + waterE*wE + waterN*wN;
  vec3 col = mix(water, deep, smoothstep(0.0, 1.0, 1.0 - uv.y) * 0.55);
  float tintN = fbm(p * 1.1 + vec2(t * 0.012, 0.0));
  float tintN2 = fbm(p * 0.6 + vec2(7.7, t * 0.008));
  // teal -> green drift (morning keeps it minimal — no olive cast)
  col = mix(col, col * vec3(0.88, 1.02, 0.96), smoothstep(0.35, 0.75, tintN) * 0.30 * (1.0 - wM * 0.8));
  // morning global warm grade: golden cast, stronger on the sun side
  float sunSide = exp(-length(p - sun) * 0.9);
  col = mix(col, col * vec3(1.30, 1.02, 0.66), wM * (0.50 + 0.38 * sunSide));
  col += vec3(0.16, 0.075, 0.012) * wM * (0.35 + 0.45 * sunSide);
  // sunlit light patches (the light side of the imperfect sea)
  float litN = fbm(p * 1.5 + vec2(2.9, -t * 0.009) + 13.7);
  col = mix(col, col * vec3(1.10, 1.06, 0.98), smoothstep(0.58, 0.82, litN) * 0.30);
  // warm khaki shallows (sparse)
  col = mix(col, col * vec3(1.05, 1.0, 0.82), smoothstep(0.62, 0.85, tintN2) * 0.35);
  // warm the water adjacent to the sun
  vec3 warmCol = vec3(0.42, 0.26, 0.08)*wM + vec3(0.26, 0.14, 0.03)*wA
               + vec3(0.55, 0.24, 0.05)*wE + vec3(0.03, 0.08, 0.12)*wN;
  col += warmCol * exp(-dot(p - sun, p - sun) * 3.0);

  // shimmer bands refracted by the normal
  vec2 refr = N.xy * 0.038;
  float shim = underShimmer(p + refr, t);
  col += vec3(0.28, 0.55, 0.68) * shim * 0.20 * (0.7*wM + 1.0*wA + 0.7*wE + 0.35*wN);

  // micro ripple texture: thin bright capillary flecks driven by fine height
  float micro = sin((p.x * 0.7 + p.y * 1.3) * 95.0 + t * 3.4 + hC * 220.0);
  micro *= sin((p.x * 1.9 - p.y * 0.8) * 61.0 - t * 2.6 + hC * 140.0);
  col += vec3(0.30, 0.52, 0.62) * pow(max(micro, 0.0), 3.0) * 0.045 * (0.7*wM + 1.0*wA + 0.7*wE + 0.30*wN);

  // cloud shadow: dims the water (before first use — fresnel references it)
  float shade = cloudShadow(p + shOff * 2.0, t);

  // sky reflection via fresnel
  float fres = pow(1.0 - N.z, 2.0);
  vec3 fresCol = vec3(0.80, 0.68, 0.56)*wM + vec3(0.45, 0.72, 0.84)*wA
               + vec3(0.62, 0.42, 0.28)*wE + vec3(0.05, 0.10, 0.16)*wN;
  col = mix(col, fresCol, fres * (0.24 + 0.14 * wM + 0.10 * wE) * (1.0 - shade * 0.7));

  // cloud shadow: dims the water; glint masked harder inside clouds
  float shadeDim = 0.38*wM + 0.52*wA + 0.42*wE + 0.20*wN;
  col *= 1.0 - shade * shadeDim;
  // sunflecks: light bursting through gaps in the cover
  vec3 fleckCol = vec3(1.0, 0.80, 0.45)*wM + vec3(1.0, 0.96, 0.80)*wA
                + vec3(1.0, 0.58, 0.26)*wE + vec3(0.75, 0.85, 0.95)*wN;
  float fleckGain = 3.0*wM + 2.4*wA + 1.8*wE + 0.9*wN;
  col += fleckCol * shade * (1.0 - shade) * fleckGain;


  // breaking-wave foam: white crests riding the wave trains
  float foamAmt = waveFoam(p, t);
  foamAmt *= 1.0 - shade * 0.55;                     // dimmer under clouds
  vec3 foamCol = vec3(0.86, 0.91, 0.93);
  // foam catches a little sun glow near the glare
  foamCol += vec3(0.10, 0.08, 0.02) * exp(-dot(p - sun, p - sun) * 2.0);
  col = mix(col, foamCol, foamAmt * 0.32);


  // sun glint + soft glow
  vec3 L = normalize(vec3(sun - p, 0.85));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), 110.0);
  float halo = pow(max(dot(N, H), 0.0), 26.0);
  float glow = pow(max(dot(N, H), 0.0), 8.0);
  // glitter: RANDOM twinkling sparkles scattered around the sun.
  // Each candidate cell sparkles only during a short random time window
  // (staggered), so the field twinkles here-and-there instead of the same
  // fixed cells pulsing forever. Distribution spreads across the sun side.
  vec2 toSun = normalize(sun - p + 1e-4);
  // wandering sample point: the sparkle grid itself drifts like the surface
  vec2 gp = p + vec2(fbm(p * 2.0 + vec2(t * 0.10, 0.0)),
                     fbm(p * 2.0 + vec2(7.7, -t * 0.08))) * 0.20 - refr * 2.0;
  float cellRand = hash(floor(gp * 300.0));
  // staggered twinkle: each cell gets a random phase + cycle length
  float twPhase = hash(vec2(cellRand * 91.7, 3.1)) * 6.28318;
  float twCycle = 1.6 + hash(vec2(cellRand * 57.3, 8.8)) * 2.8;
  float tw = 0.5 + 0.5 * sin(t * 6.28318 / twCycle + twPhase);
  float crest = max(0.0, sin(hC * 110.0 + t * 4.5));
  // slow, gentle twinkle envelope (long soft pulses, not fast flashes)
  float twinkle = smoothstep(0.55, 0.95, tw);
  float sunFall = exp(-length(p - sun) * 0.42);
  // symmetric around the sun: mild falloff with distance, no directional
  // stretch, so left and right of the sun sparkle equally
  float d = length(p - sun);
  float density = sunFall * (0.55 + 0.45 * crest);
  float cluster = fbm(p * 3.2 + vec2(t * 0.01, 0.0));
  // clusters only where the field is genuinely dense — no dust-field fallback
  density *= 0.55 + 0.9 * smoothstep(0.35, 0.75, cluster);
  float thresh = mix(0.9990, 0.978, clamp(density, 0.0, 1.0));
  float sparkCell = step(thresh, cellRand);
  float gBright = 1.2 + 2.2 * hash(vec2(cellRand * 91.7, p.x));
  float glitter = sparkCell * twinkle
                * smoothstep(2.4, 0.8, d);
  vec3 glintCol = vec3(1.0, 0.97, 0.90)*wM + vec3(1.0, 0.99, 0.95)*wA
                + vec3(1.0, 0.70, 0.38)*wE + vec3(0.85, 0.92, 1.0)*wN;
  float glintGain = 1.0*wM + 1.0*wA + 1.1*wE + 0.55*wN;
  col += glintCol * glitter * gBright * (0.55 + 0.45 * sunFall) * (1.0 - shade * 0.9) * glintGain;
  // textured glare core (micro-glints merge into the bloom)
  vec3 specCol = vec3(1.0, 0.84, 0.58)*wM + vec3(1.0, 0.98, 0.92)*wA
               + vec3(1.0, 0.62, 0.28)*wE + vec3(0.92, 0.96, 1.0)*wN;
  float specGain = 1.15*wM + 2.0*wA + 1.3*wE + 0.9*wN;
  float haloGain = 0.22*wM + 0.42*wA + 0.30*wE + 0.20*wN;
  float glowGain = 0.11*wM + 0.26*wA + 0.18*wE + 0.14*wN;
  col += specCol * spec * specGain * (0.72 + 0.28 * fbm(p * 26.0 + vec2(0.0, t * 0.4))) * (1.0 - shade * 0.9) * (1.0 - foamAmt * 0.7);
  col += specCol * halo * haloGain * (1.0 - shade * 0.9) * (1.0 - foamAmt * 0.6);
  col += specCol * glow * glowGain * (1.0 - shade * 0.8) * (1.0 - foamAmt * 0.5);

  // soft edge falloff to sit into the card
  vec2 vig = uv - 0.5;
  col *= 1.0 - dot(vig, vig) * 0.28;
  col = col / (col + vec3(0.90)) * 1.85;
  col = pow(col, vec3(1.0));

  // ---- final day-cycle grade (post-tonemap, survives bloom) ----
  // morning: amber-gold cast, peach shadows; evening: deep copper; night: cool
  float sunSide2 = exp(-length(p - sun) * 0.8);
  vec3 morningGrade = vec3(1.18, 0.94, 0.68) + vec3(0.12, 0.0, -0.10) * sunSide2;
  vec3 eveningGrade = vec3(0.96, 0.74, 0.52);
  vec3 nightGrade  = vec3(0.82, 0.92, 1.10);
  vec3 grade = morningGrade * wM + vec3(1.0) * wA + eveningGrade * wE + nightGrade * wN;
  col *= grade;
  // peach into the midtones at morning/evening (shadows stay teal-dark)
  vec3 peach = vec3(1.16, 0.88, 0.66);
  float mid = 1.0 - smoothstep(0.35, 0.9, max(col.r, max(col.g, col.b)));
  col = mix(col, col * peach, (wM * 0.9 + wE * 0.75) * mid * (1.0 - wN));

  // de-olive the dark zones: pull green out of the shadows toward warm
  // gray-brown so the vignette/corner falloff doesn't read khaki
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float dark = 1.0 - smoothstep(0.06, 0.45, lum);
  vec3 warmGray = vec3(lum * 1.06, lum * 0.98, lum * 0.92);
  col = mix(col, warmGray, dark * (wM * 0.75 + wE * 0.55));
  fragColor = vec4(col, 1.0);
}
`

function compile(gl, type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    return { sh: null, log: gl.getShaderInfoLog(sh) }
  }
  return { sh, log: null }
}

function makeProgram(gl, vsSrc, fsSrc) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc)
  if (!vs.sh || !fs.sh) return { prog: null, err: (vs.log || '') + (fs.log || '') }
  const prog = gl.createProgram()
  gl.attachShader(prog, vs.sh)
  gl.attachShader(prog, fs.sh)
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    return { prog: null, err: gl.getProgramInfoLog(prog) }
  }
  return { prog, err: null }
}

function clockDayT() {
  const now = new Date()
  return (now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600) / 24
}

function FlapClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const ss = String(now.getSeconds()).padStart(2, '0')
  return (
    <SplitFlapText
      text={`${hh}:${mm}:${ss}`}
      charset="numeric"
      flipsPerChar={6}
      flipDuration={0.09}
      stagger={0.03}
      cycleDelay={100000}
      tileColor="#0d1b24"
      textColor="#eef6f9"
      tileRadius={5}
      gap={3}
      fontSize={20}
      padTo={8}
      loop={false}
      style={{ opacity: 0.92 }}
    />
  )
}

export default function Water({ hidden = false }) {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const [err, setErr] = useState(null)
  const qsT = (() => {
    const qs = new URLSearchParams(window.location.search).get('t')
    const v = qs === null ? NaN : parseFloat(qs)
    return isNaN(v) ? null : Math.min(1439, Math.max(0, Math.round(v * 60)))
  })()
  const [dayOverride, setDayOverride] = useState(qsT)   // null = real time
  const dayTRef = useRef(qsT === null ? clockDayT() : qsT / 1439)
  const dayOverrideRef = useRef(qsT)
  const sliderRef = useRef(null)
  const [touched, setTouched] = useState(false)
  useEffect(() => { dayOverrideRef.current = dayOverride }, [dayOverride])

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return

    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
    })
    if (!gl) { setErr('WebGL2 unavailable'); return }

    const lowEnd = (navigator.hardwareConcurrency || 8) <= 4
    const dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1 : 1.25)

    const mk = makeProgram(gl, VERT_SRC, FRAG_TEMPLATE(RIPPLE_N))
    let prog = mk.prog
    const perr = mk.err
    if (!prog) { setErr((perr || 'shader error').slice(0, 200)); return }
    gl.useProgram(prog)

    const u = {}
    for (const name of ['uResolution', 'uTime', 'uSun', 'uPointer', 'uRipples', 'uDayT']) {
      u[name] = gl.getUniformLocation(prog, name)
    }

    const resize = () => {
      const r = wrap.getBoundingClientRect()
      canvas.width = Math.max(1, Math.round(r.width * dpr))
      canvas.height = Math.max(1, Math.round(r.height * dpr))
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    resize()

    const rippleData = new Float32Array(RIPPLE_N * 4)
    let rippleIdx = 0
    let start = performance.now()
    const addRipple = (x, y, strength = 1) => {
      rippleData[rippleIdx * 4] = x
      rippleData[rippleIdx * 4 + 1] = y
      rippleData[rippleIdx * 4 + 2] = (performance.now() - start) / 1000
      rippleData[rippleIdx * 4 + 3] = strength
      rippleIdx = (rippleIdx + 1) % RIPPLE_N
    }

    let mouse = { x: -1, y: -1 }
    let mouseActive = false
    const toWorld = (e) => {
      const rect = canvas.getBoundingClientRect()
      const a = rect.width / Math.max(1, rect.height)
      // WebGL uv origin is BOTTOM-left; flip y so ripples follow the cursor
      return {
        x: ((e.clientX - rect.left) / rect.width) * a,
        y: 1.0 - (e.clientY - rect.top) / rect.height,
      }
    }
    const onMove = (e) => {
      mouse = toWorld(e)
      mouseActive = true
    }
    const onDown = (e) => {
      const w = toWorld(e)
      mouse = w
      mouseActive = true
      addRipple(w.x, w.y, 2.2)   // strong click ripple
    }
    const onLeave = () => { mouseActive = false }

    let raf = 0
    let last = performance.now()
    let running = true

    const frame = (now) => {
      const t = (now - start) / 1000
      last = now
      const r = wrap.getBoundingClientRect()
      const aspect = r.width / Math.max(1, r.height)
      gl.uniform2f(u.uResolution, canvas.width, canvas.height)
      gl.uniform1f(u.uTime, t)
      // day-cycle: uDayT from real time (or slider override), sun path follows
      // single source of truth: the slider DOM value itself.
      // - user touches it (input/drag/keys/click) -> it IS the time
      // - untouched -> RAF keeps it tracking the clock (and scene follows)
      const sl = sliderRef.current
      if (sl) {
        const userTouched = sl.dataset.touched === '1'
        if (userTouched) {
          dayTRef.current = Number(sl.value) / 1439
        } else {
          const v = Math.round(clockDayT() * 1439)
          if (Math.abs(Number(sl.value) - v) > 1) sl.value = v
          dayTRef.current = v / 1439
        }
      }
      const dayT = dayTRef.current
      gl.uniform1f(u.uDayT, dayT)
      const h = dayT * 24.0
      // keyframes: midnight(0), 6h, 8.25h, 13.75h, 18.25h, 20h, 24h
      // sun y: below horizon at night, low at rise/set, high at noon
      const keys = [
        [0,    0.30, 0.22, 0.0],  // deep night: moon low
        [6,    0.24, 0.34, 0.5],  // sunrise: low warm
        [9,    0.28, 0.58, 0.5],  // morning: climbing, golden
        [12,   0.32, 0.76, 0.5],  // noon: highest, white
        [16,   0.34, 0.70, 0.5],  // afternoon: still high
        [18.25, 0.42, 0.42, 0.5], // evening: low amber
        [20,   0.36, 0.28, 0.0],  // dusk: gone
        [24,   0.30, 0.22, 0.0],  // wrap to deep night
      ]
      let k0 = keys[0], k1 = keys[keys.length-1]
      for (let i = 0; i < keys.length - 1; i++) {
        if (h >= keys[i][0] && h <= keys[i+1][0]) { k0 = keys[i]; k1 = keys[i+1]; break }
      }
      const span = Math.max(1e-4, k1[0] - k0[0])
      const f = Math.min(1, Math.max(0, (h - k0[0]) / span))
      const sunX = k0[1] + (k1[1] - k0[1]) * f
      const sunY = k0[2] + (k1[2] - k0[2]) * f
      gl.uniform2f(u.uSun, sunX * aspect, sunY)
      gl.uniform2f(u.uPointer, mouseActive ? mouse.x : -1, mouseActive ? mouse.y : -1)
      gl.uniform4fv(u.uRipples, rippleData)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const render = (now) => {
      if (!running) return
      frame(now)
      raf = requestAnimationFrame(render)
    }

    canvas.addEventListener('mousemove', onMove)
    canvas.addEventListener('mousedown', onDown)
    canvas.addEventListener('mouseleave', onLeave)
    const ro = new ResizeObserver(() => resize())
    ro.observe(wrap)

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) frame(performance.now())
    else raf = requestAnimationFrame(render)

    const onLost = (e) => { e.preventDefault(); running = false; cancelAnimationFrame(raf) }
    const onRestored = () => {
      // every GL resource died with the context: rebuild the program + the
      // uniform table, or the resumed frames would draw with dead handles
      try {
        const r2 = makeProgram(gl, VERT_SRC, FRAG_TEMPLATE(RIPPLE_N))
        if (r2.prog) {
          prog = r2.prog
          gl.useProgram(prog)
          for (const name of ['uResolution', 'uTime', 'uSun', 'uPointer', 'uRipples', 'uDayT']) {
            u[name] = gl.getUniformLocation(prog, name)
          }
          resize()
        }
      } catch { /* noop */ }
      running = true
      start = performance.now(); last = start
      raf = requestAnimationFrame(render)
    }
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)

    return () => {
      running = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('mousemove', onMove)
      canvas.removeEventListener('mousedown', onDown)
      canvas.removeEventListener('mouseleave', onLeave)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
    }
  }, [])

  // placement via state — survives re-renders, no imperative style loss
  const [pillPos, setPillPos] = useState(null)
  const pillPosRef = useRef(null)
  const pillRef = useRef(null)
  useEffect(() => {
    const place = () => {
      const card = document.querySelector('.card')
      if (!card || card.offsetWidth === 0) return
      // align the pill with the card's right edge on mobile (flush, like nav);
      // desktop keeps the +10 breathing offset the user approved
      const mobile = window.matchMedia('(max-width: 1400px)').matches
      const rightPad = mobile ? 0 : 10
      // CONSISTENT gap: measure the pill's own height and sit it exactly
      // `gap` px above the card — a fixed offset + clamp made the gap
      // depend on the window height (11px short windows, 35px tall ones)
      const gap = mobile ? 12 : 16
      const minTop = mobile ? 12 : 28
      const pill = pillRef.current
      const pillH = pill?.offsetHeight || (mobile ? 28 : 37)
      const pillW = pill?.offsetWidth || 0
      // Placement is pure LAYOUT math in the pill's own containing-block
      // space (body): offsetTop/offsetLeft/offsetWidth only. No
      // getBoundingClientRect and — importantly — no viewport width: the
      // desktop composition is scaled with `zoom`, so viewport px and
      // zoomed px are different spaces and mixing them misplaces the pill.
      let top = 0
      let left = 0
      let node = card
      while (node && node !== document.body) {
        top += node.offsetTop
        left += node.offsetLeft
        node = node.offsetParent
      }
      const next = {
        top: Math.max(minTop, top - pillH - gap),
        left: left + card.offsetWidth - rightPad - pillW,
      }
      // only touch React state when the position actually changed — otherwise
      // the style re-render lands in the same commit as the is-blurred class
      // change and iOS Safari skips the transition (no blur-out)
      const prev = pillPosRef.current
      if (!prev || prev.top !== next.top || prev.left !== next.left) {
        pillPosRef.current = next
        setPillPos(next)
      }
    }
    place()
    const ro = new ResizeObserver(place)
    const card = document.querySelector('.card')
    if (card) ro.observe(card)
    window.addEventListener('resize', place)
    // re-place once layout/fonts settle — the first run can see a stale rect.
    // signal the design scene once this LATE placement has run: it waits for
    // it before measuring (a fast reload could otherwise catch the pill a few
    // px off and draw the top widgets' bounds wrong)
    const t = setTimeout(() => {
      place()
      // performance.now(): the design scene compares this against its own
      // performance.now() — Date.now() made the delta hugely negative and
      // the guard burned every retry before its cap on each load
      try { window.__bdsWidgetsSettled = performance.now() } catch { /* noop */ }
    }, 500)
    window.addEventListener('load', place)
    return () => {
      ro.disconnect(); clearTimeout(t)
      window.removeEventListener('resize', place)
      window.removeEventListener('load', place)
    }
  }, [])

  const sliderEl = (
    <div
      ref={pillRef}
      className={`day-slider${hidden ? ' is-blurred' : ''}`}
      style={pillPos ? { position: 'absolute', top: pillPos.top, left: pillPos.left } : { position: 'absolute', top: -100, left: 10, opacity: 0 }}
    >
      <button
        className="day-live"
        style={touched ? undefined : { opacity: 0.45, cursor: 'default' }}
        onClick={() => {
          const sl = sliderRef.current
          if (sl) { sl.dataset.touched = ''; sl.value = Math.round(clockDayT() * 1439) }
          setTouched(false)
        }}
      >LIVE</button>
      <Moon className="day-label" size={13} strokeWidth={1.75} />
      <input ref={sliderRef}
        type="range" min="0" max="1439" step="1" defaultValue={qsT === null ? Math.round(clockDayT() * 1439) : qsT}
        onInput={(e) => { e.target.dataset.touched = '1'; setTouched(true) }}
      />
      <Sun className="day-label" size={13} strokeWidth={1.75} />
    </div>
  )

  return (
    <div ref={wrapRef} className="water-wrap">
      {createPortal(sliderEl, document.body)}
      <canvas ref={canvasRef} className="water-canvas" />
      {err ? <div className="water-status">{err}</div> : null}
      <FlapClock />
    </div>
  )
}