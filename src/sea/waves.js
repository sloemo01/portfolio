// The swell, twice: in GLSL for the picture and in JS for what floats on it.
// Both must stay the same, or a plank would tilt on a wave nobody sees.
// x is to the right, z is away from the eye, which is 1 above the water.
export const HORIZON = 0.42   // share of the canvas height that is water
export const LENS = 1.15      // ray spread
const NEAR = 5                // octaves that lift things; the rest only shades

export const WAVES = `
const int OCTAVES = 15;
// directional waves. Each octave rolls to a new heading and drags the sample
// point along its own slope, which sharpens the crests. xy = slope, z = height
vec3 waves(vec2 p, float dist, int octaves) {
  float freq = 1.05, amp = 1.0, speed = 1.15, ang = 0.35, sum = 0.0;
  vec3 r = vec3(0.0);
  for (int i = 0; i < OCTAVES; i++) {
    if (i >= octaves) break;
    float keep = 1.0 / (1.0 + dist * freq * 0.030);   // far ripples average out
    vec2 dir = vec2(cos(ang), sin(ang));
    float x = dot(dir, p) * freq + uT * speed + float(i) * 1.7;
    float w = exp(sin(x) - 1.0);
    float dw = w * cos(x);
    r.xy += dir * dw * freq * amp * keep;
    r.z += w * amp * keep;
    p -= dir * dw * amp * 0.16;
    sum += amp;
    freq *= 1.27; amp *= 0.79; speed *= 1.085; ang += 2.399;
  }
  return r / sum;
}
float swell(vec2 p, float dist, float storm) { return (waves(p, dist, ${NEAR}).z - 0.42) * mix(0.16, 0.52, storm); }
`

export function swell(x, z, t, storm) {
  const dist = Math.hypot(x, z, 1)
  let freq = 1.05, amp = 1, speed = 1.15, ang = 0.35, sum = 0, h = 0
  for (let i = 0; i < NEAR; i++) {
    const c = Math.cos(ang), s = Math.sin(ang)
    const a = (c * x + s * z) * freq + t * speed + i * 1.7
    const w = Math.exp(Math.sin(a) - 1), dw = w * Math.cos(a)
    h += w * amp / (1 + dist * freq * 0.03)
    x -= c * dw * amp * 0.16; z -= s * dw * amp * 0.16
    sum += amp
    freq *= 1.27; amp *= 0.79; speed *= 1.085; ang += 2.399
  }
  return (h / sum - 0.42) * (0.16 + 0.36 * storm)
}

// between px on the stage (w by h) and the world
export const project = (x, y, z, w, h) => ({ x: x / (LENS * z) * h + w / 2, y: (1 - HORIZON - (y - 1) / (LENS * z)) * h })
export const unproject = (px, z, w, h) => (px - w / 2) / h * LENS * z
