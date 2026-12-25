import { HORIZON, LENS, WAVES } from './waves.js'

// The sea: one fullscreen triangle, one fragment shader, no assets.
// Everything above the horizon is sky and clouds, everything below is a flat
// plane of water seen in perspective. The palette is mixed in JS (palette.js)
// and arrives as uniforms, so the shader itself knows nothing about time.

export const FLOATS = 8

export const VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`

export const FRAG = `#version 300 es
precision highp float;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uT;
uniform vec2 uSun, uMoon;   // x in heights from the left, y in heights
uniform vec3 uZenith, uHaze, uSunCol, uLit, uShade, uDeep, uShallow;
uniform float uDay, uNight, uStorm, uFlash, uPhase;   // uDay, uNight: how much of the sun and the moon is there
uniform sampler2D uMirror;  // what stands on the water, seen upside down; x runs backwards
uniform sampler2D uWater;   // ripples: slope x, slope z, foam
// what floats, in the world: where (x, z) and half its length and width; which
// way it points, its underside and top above the water; how round, how strong
uniform vec4 uFloatA[${FLOATS}], uFloatB[${FLOATS}];
uniform vec2 uFloatC[${FLOATS}];
uniform vec3 uLight;        // how far a shadow slides per unit of height (x, z), and how hard the light is
uniform vec3 uBolt;         // where lightning leaves the clouds, and how bright

const float HOR = ${HORIZON.toFixed(3)};
const float LENS = ${LENS.toFixed(3)};

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = ROT * p * 2.03 + 17.3; a *= 0.5; }
  return v;
}
// rounded lumps rather than smoke: this is what makes a cloud a cumulus
float puffs(vec2 p) {
  float v = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++) {
    float n = noise(p);
    v += a * (1.0 - abs(2.0 * n - 1.0));
    p = ROT * p * 2.1 + 9.1; a *= 0.48;
  }
  return v;
}

vec3 skyBase(float e) {
  return mix(uHaze, uZenith, pow(clamp(e, 0.0, 1.0), 0.62));
}

// the bank standing on the horizon: a slow skyline with lumps cut into it
float bankField(vec2 q) {
  float line = 0.05 + 0.40 * pow(fbm(vec2(q.x * 1.15 + uT * 0.006, 3.7)), 1.5) * (1.0 + 0.6 * uStorm);
  float lump = puffs(vec2(q.x * 3.4 + uT * 0.010, q.y * 4.6 - uT * 0.004));
  return (line - q.y) * 5.2 + (lump - 0.55) * 1.25;
}

// the moon, in tonight's phase: a ball lit from the side, with its dark seas,
// a few craters that catch the light on one rim, and a thin halo
vec3 moon(vec3 col, vec2 p, float d, float up) {
  const float R = 0.058;
  col += vec3(0.55, 0.66, 0.92) * (exp(-d * 7.0) * 0.20 + exp(-max(d - R, 0.0) * 30.0) * 0.20) * up;
  if (d > R * 1.05) return col;
  vec2 q = (p - uMoon) / R;
  float z = sqrt(max(0.0, 1.0 - dot(q, q)));
  vec3 n = vec3(q, z);
  vec3 L = normalize(vec3(sin(uPhase), 0.22, -cos(uPhase)));
  vec2 m = q / (0.55 + 0.45 * z) + 3.7;                 // wrapped round the ball
  float seas = smoothstep(0.44, 0.64, fbm(m * 1.5 + 1.9));
  float grain = fbm(m * 6.0);
  float rim = 0.0;
  for (int i = 0; i < 7; i++) {
    float k = float(i);
    vec2 c = vec2(hash(vec2(k, 1.7)), hash(vec2(k, 5.3))) * 1.5 - 0.75;
    float r = 0.07 + 0.13 * hash(vec2(k, 9.1));
    vec2 o = q - c;
    float e = length(o) / r;
    rim += smoothstep(1.25, 1.0, e) * smoothstep(0.62, 1.0, e) * dot(o / (length(o) + 1e-4), L.xy) * 0.30 - smoothstep(1.0, 0.5, e) * 0.05;
  }
  float lit = smoothstep(-0.06, 0.34, dot(n, L) + rim * 0.3);
  vec3 face = mix(vec3(0.97, 0.96, 0.91), vec3(0.62, 0.66, 0.74), seas * 0.72) * (0.86 + 0.24 * grain) + rim * 0.5;
  face *= 0.80 + 0.20 * z;
  vec3 dark = col * 0.80 + vec3(0.030, 0.038, 0.060) * (1.0 - seas * 0.4);   // earthshine
  return mix(col, mix(dark, face, lit), smoothstep(1.02, 0.97, length(q)) * up);
}

vec3 sky(vec2 p, float aspect) {
  float e = (p.y - HOR) / (1.0 - HOR);
  vec3 col = skyBase(e);
  float d = length(p - uSun);
  float up = smoothstep(HOR - 0.10, HOR + 0.04, uSun.y) * uDay;
  float dm = length(p - uMoon);
  float mup = smoothstep(HOR - 0.06, HOR + 0.06, uMoon.y) * uNight * (1.0 - uStorm);

  // stars, thinning toward the horizon
  if (uNight > 0.01) {
    vec2 g = p * 62.0;
    vec2 id = floor(g);
    float h = hash(id);
    vec2 o = vec2(hash(id + 3.1), hash(id + 7.7)) * 0.7 + 0.15;
    float tw = 0.65 + 0.35 * sin(uT * (0.6 + h * 2.0) + h * 40.0);
    float s = smoothstep(0.085, 0.0, length(fract(g) - o)) * step(0.93, h);
    col += vec3(0.85, 0.92, 1.0) * s * tw * uNight * smoothstep(0.05, 0.6, e) * (1.0 - uStorm);
  }

  // the sun: a small clear disc and a glow that never whites out
  float glow = exp(-d * 5.5) * 0.42 + exp(-d * 16.0) * 0.38;
  col += uSunCol * glow * up * (1.0 - 0.75 * uStorm);
  col = mix(col, uSunCol * 1.15 + 0.12, smoothstep(0.044, 0.036, d) * up * (1.0 - uStorm));
  if (mup > 0.002) col = moon(col, p, dm, mup);

  // high thin cloud, streaked by the wind and foreshortened by the plane
  float pe = max(e, 0.0) + 0.16;
  vec2 hp = vec2((p.x - 0.5 * aspect) / pe, 1.0 / pe);
  float hi = fbm(hp * vec2(0.55, 1.5) + vec2(uT * 0.012, 2.0));
  float hiA = smoothstep(0.50, 0.80, hi) * 0.42 * smoothstep(0.02, 0.35, e);
  col = mix(col, uLit, hiA * mix(1.0, 0.35, uNight));

  // drifting cumulus
  float pc = max(e, 0.0) * 0.50 + 0.50;                // gentler foreshortening keeps them round
  vec2 cp = vec2((p.x - 0.5 * aspect) * 1.60 / pc, 2.6 / pc) + vec2(uT * 0.020, 0.0);
  float shape = fbm(cp * 1.15 + 11.0);
  float body = shape * 0.74 + puffs(cp * 2.3) * 0.27;
  float cover = mix(0.555, 0.40, uStorm);
  float a = smoothstep(cover, cover + 0.085, body) * smoothstep(0.03, 0.22, e);
  if (a > 0.001) {
    vec2 toSun = normalize(mix(uSun, uMoon, uNight) - p + vec2(0.0, 0.12));
    float b2 = fbm((cp + toSun * vec2(0.20, -0.26)) * 1.15 + 11.0) * 0.74
             + puffs((cp + toSun * vec2(0.07, -0.09)) * 2.3) * 0.27;
    float light = clamp(0.55 + (body - b2) * 4.6, 0.0, 1.0);
    float thick = smoothstep(cover, cover + 0.30, body);
    vec3 c = mix(uShade, uLit, light * (1.0 - 0.42 * thick));
    c += uSunCol * (1.0 - thick) * exp(-d * 4.0) * 0.45 * up * (1.0 - uStorm);
    c += vec3(0.5, 0.6, 0.85) * (1.0 - thick * 0.6) * exp(-dm * 7.0) * 0.55 * mup;
    col = mix(col, c, a * 0.96);
  }

  // the bank on the horizon, in front of everything
  vec2 q = vec2(p.x, e);
  float f = bankField(q);
  float ba = smoothstep(0.0, 0.22, f);
  if (ba > 0.001) {
    vec2 toSun = normalize(mix(uSun, uMoon, uNight) - p + vec2(0.0, 0.15));
    float f2 = bankField(q + toSun * 0.055);
    float light = clamp(0.46 + (f - f2) * 0.95, 0.0, 1.0);
    vec3 c = mix(uShade, uLit, light);
    c = mix(c, uHaze, smoothstep(0.22, 0.0, e) * 0.72);
    col = mix(col, c, ba * mix(0.94, 0.88, uNight));
  }
  // the cloud a stroke leaves is lit from inside
  if (uBolt.z > 0.0) {
    float bd = length((p - uBolt.xy) * vec2(1.0, 1.5));
    col += vec3(0.62, 0.70, 1.0) * uBolt.z * (exp(-bd * 9.0) * 1.5 + exp(-bd * 3.2) * 0.55) * (0.45 + 0.9 * smoothstep(0.35, 0.75, body));
  }
  return col + uFlash * vec3(0.45, 0.5, 0.62) * (0.35 + 0.65 * smoothstep(0.7, 0.0, e));
}

${WAVES}
float footprint(vec2 v, vec4 a, vec4 b, float r) {
  vec2 q = abs(vec2(dot(v, b.xy), dot(v, vec2(-b.y, b.x)))) - a.zw + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// x: sunlight kept out of the water, y: sky kept out, right under the edge
vec2 shadows(vec2 pos, vec2 slope) {
  vec2 s = vec2(0.0);
  for (int i = 0; i < ${FLOATS}; i++) {
    vec4 a = uFloatA[i], b = uFloatB[i];
    vec2 c = uFloatC[i];
    if (c.y <= 0.0) continue;
    vec2 v = pos + slope * (0.05 + 0.10 * a.w) - a.xy;
    float reach = max(a.z, a.w) + b.w * length(uLight.xy) + 1.5 * a.w + 0.6;
    if (dot(v, v) > reach * reach) continue;
    // the part of it, between underside and top, whose shadow would fall here
    float at = clamp(dot(v, uLight.xy) / max(dot(uLight.xy, uLight.xy), 1e-4), b.z, b.w);
    float up = (at - b.z) / max(b.w - b.z, 1e-3);
    float soft = 0.025 + at * 0.30;
    float shade = smoothstep(soft, -soft, footprint(v - uLight.xy * at, a, b, c.x)) * (1.0 - 0.75 * up) / (1.0 + b.z * 0.9);
    float d = max(footprint(v, a, b, c.x), 0.0);
    float edge = exp(-d / (0.03 + a.w * 0.30)) / (1.0 + b.z * 9.0);
    s = max(s, vec2(shade * uLight.z, edge) * c.y);
  }
  return s;
}
vec3 sea(vec2 p, float aspect) {
  float down = max(HOR - p.y, 0.0008);
  vec3 rd = normalize(vec3((p.x - 0.5 * aspect) * LENS, -down * LENS, 1.0));
  // the ray meets the water where the swell stands, not on a flat floor: near
  // crests rise in front of the troughs behind them
  float dist = 1.0 / -rd.y;
  for (int i = 0; i < 3; i++) dist = mix(dist, (1.0 - swell(rd.xz * dist, dist, uStorm)) / -rd.y, 0.8);
  vec2 pos = rd.xz * dist;
  vec3 w = waves(pos, dist, OCTAVES);
  vec4 own = texture(uWater, vec2(p.x / aspect, down / HOR));   // what the visitor stirs up
  vec2 slope = w.xy * mix(0.34, 0.74, uStorm) + own.xy;
  // pitted by the rain
  float pit = smoothstep(0.55, 0.98, uStorm) / (1.0 + dist * 0.25);
  if (pit > 0.0) slope += (vec2(noise(pos * 34.0 + uT * 7.0), noise(pos * 31.0 - uT * 8.0)) - 0.5) * 0.17 * pit;
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

  float ndv = clamp(dot(N, -rd), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 R = reflect(rd, N);
  R.y = abs(R.y);

  vec3 refl = skyBase(R.y * 1.5);
  refl = mix(refl, uLit, 0.34 * smoothstep(0.42, 0.68, fbm(R.xz / (R.y + 0.35) * 0.9 + uT * 0.01)));
  float near = smoothstep(0.0, HOR, down);
  vec3 body = mix(uShallow, uDeep, 0.36 + 0.55 * near);
  // light that comes through a crest from behind, greener than the rest
  float thin = smoothstep(0.38, 0.90, w.z) * (0.45 + 0.55 * clamp(-slope.y * 1.6, 0.0, 1.0));
  body += (uShallow * vec3(0.85, 1.12, 0.98)) * thin * 0.62 * (1.0 - 0.6 * uNight);
  body *= 0.82 + 0.30 * smoothstep(0.15, 0.75, w.z);
  // a shadow on water is only light missing from inside it: the sky still
  // lies on top, so it is clear up close and gone in the distance
  vec2 dark = shadows(pos, slope);
  body *= (1.0 - 0.72 * dark.x) * (1.0 - 0.55 * dark.y);
  vec3 col = mix(body, refl, clamp(fres * 0.90, 0.0, 0.92) * (1.0 - 0.70 * dark.y) * (1.0 - 0.30 * dark.x));
  // the mirror image of what floats and sails, bent by the slope of the wave
  vec2 mv = vec2(1.0 - p.x / aspect + slope.x * 0.045 / aspect, p.y - abs(slope.y) * 0.05 - slope.y * 0.03);
  vec4 mir = texture(uMirror, mv) * 0.5 + texture(uMirror, mv - vec2(0.0, 0.007)) * 0.3 + texture(uMirror, mv - vec2(0.0, 0.016)) * 0.2;
  col = mix(col, pow(max(mir.rgb / max(mir.a, 0.001), 0.0), vec3(0.4545)), mir.a * clamp(0.16 + fres * 1.1, 0.0, 0.82));

  // the road of the sun and the moon: a true mirror, broken into glints
  float grit = 0.55 + 0.9 * noise(pos * 26.0 + uT * 1.6);
  vec3 sd = normalize(vec3((uSun.x - 0.5 * aspect) * LENS, max(uSun.y - HOR, 0.015) * LENS, 1.0));
  float m = max(dot(R, sd), 0.0);
  float up = smoothstep(HOR - 0.10, HOR + 0.04, uSun.y) * (1.0 - 0.85 * uStorm) * uDay;
  col += uSunCol * (pow(m, 520.0) * 2.0 * grit + pow(m, 48.0) * 0.15) * up * (1.0 - 0.8 * max(dark.x, dark.y));
  vec3 md = normalize(vec3((uMoon.x - 0.5 * aspect) * LENS, max(uMoon.y - HOR, 0.015) * LENS, 1.0));
  float mm = max(dot(R, md), 0.0);
  float mup = smoothstep(HOR - 0.06, HOR + 0.06, uMoon.y) * (1.0 - 0.9 * uStorm) * uNight;
  col += vec3(0.72, 0.80, 0.98) * (pow(mm, 460.0) * 1.1 * grit + pow(mm, 40.0) * 0.10) * mup;

  // foam: torn white where a crest is steep and high, and in a wake
  float lace = smoothstep(0.30, 0.74, noise(pos * 7.0 + uT * 0.25) * 0.6 + noise(pos * 19.0 - uT * 0.3) * 0.4);
  float crest = smoothstep(mix(0.72, 0.46, uStorm), 0.92, w.z) * lace;
  vec3 white = mix(uLit, uHaze, 0.25);
  col = mix(col, white, crest * mix(0.26, 0.72, uStorm) * exp(-dist * 0.045));
  col = mix(col, white, clamp(own.z * (0.25 + 0.95 * lace), 0.0, 0.85));

  // the ghost ship's own light, green on the water round her
  if (uFloatC[${FLOATS - 1}].y > 0.0) {
    vec4 a = uFloatA[${FLOATS - 1}];
    float d = max(footprint(pos + slope * 2.0 - a.xy, a, uFloatB[${FLOATS - 1}], uFloatC[${FLOATS - 1}].x), 0.0);
    col += vec3(0.05, 0.34, 0.24) * uFloatC[${FLOATS - 1}].y * exp(-d * 0.42) * (0.16 + 0.55 * smoothstep(0.35, 0.8, w.z));
  }

  // haze closes the gap at the horizon
  col = mix(col, uHaze, exp(-down * 26.0) * 0.62);
  return col + uFlash * vec3(0.10, 0.12, 0.16);
}

void main() {
  vec2 p = gl_FragCoord.xy / uRes.y;
  float aspect = uRes.x / uRes.y;
  float px = 1.0 / uRes.y;
  vec3 col;
  float k = smoothstep(-px, px, p.y - HOR);
  if (k >= 1.0) col = sky(p, aspect);
  else if (k <= 0.0) col = sea(p, aspect);
  else col = mix(sea(p, aspect), sky(p, aspect), k);
  col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))) * 0.92, col, 1.0 - 0.45 * uStorm);
  // curtains of rain far off; the drops themselves are drawn over this (rain.js)
  float rain = smoothstep(0.55, 0.98, uStorm);
  if (rain > 0.0) {
    float shaft = fbm(vec2((p.x + p.y * 0.20) * 4.2 + uT * 0.10, p.y * 0.55 - uT * 0.22));
    col = mix(col, uHaze * 1.04, rain * smoothstep(0.36, 0.72, shaft) * 0.42 * exp(-abs(p.y - HOR) * 4.2));
  }
  // soft shoulder: only what is above 0.8 rolls off, so clouds stay white
  vec3 over = max(col - 0.8, 0.0);
  col = min(col, 0.8) + 0.2 * (1.0 - exp(-over / 0.2));
  col += (hash(gl_FragCoord.xy + fract(uT)) - 0.5) / 200.0;
  fragColor = vec4(col, 1.0);
}
`
