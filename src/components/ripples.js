// Rings on the water of a button. Each drop is one short train of waves worked
// out from its age, so it is sharp on every screen and equally fast on every
// phone. It bounces off the top and bottom edge: a bounce is the same wave
// coming from a mirrored drop. Only its light and shade are drawn, over the
// button's own background. Without WebGL, or with reduced motion, nothing is.
const MOST = 4, LASTS = 2.1      // drops at once, seconds

const VERTEX = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }'
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float dpr;
uniform vec4 drops[${MOST}];     // x, y, age, strength
uniform vec3 tints[${MOST}];

// the slope and height that one drop adds at p
vec3 wave(vec2 p, vec2 from, float age, float loss) {
  vec2 d = p - from;
  float r = length(d) + 0.001;
  float front = 118.0 * age * (1.0 - 0.12 * age), wide = 8.0 + 7.0 * age, x = r - front;
  float k = 6.2832 / (14.0 + 6.0 * age);
  float amp = loss * exp(-x * x / (wide * wide)) * exp(-age * 1.55) / sqrt(1.0 + r / 40.0);
  float slope = amp * (-k * sin(k * x) - 2.0 * x / (wide * wide) * cos(k * x));
  return vec3(d / r * slope * smoothstep(0.0, 5.0, r), amp * cos(k * x));
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y) / dpr;
  vec3 light = vec3(0.0);
  float shade = 0.0;
  for (int i = 0; i < ${MOST}; i++) {
    vec4 d = drops[i];
    if (d.w <= 0.0) continue;
    vec3 w = wave(p, d.xy, d.z, 1.0)
      + wave(p, vec2(d.x, -d.y), d.z, 0.5) + wave(p, vec2(d.x, 2.0 * size.y - d.y), d.z, 0.5)
      + wave(p, vec2(d.x, 2.0 * size.y + d.y), d.z, 0.22) + wave(p, vec2(d.x, d.y - 2.0 * size.y), d.z, 0.22);
    w *= d.w * smoothstep(0.0, 0.07, d.z) * smoothstep(${LASTS.toFixed(1)}, 1.2, d.z);
    float lit = dot(w.xy, normalize(vec2(0.45, 1.0))) * 2.6;      // light from the top left
    light += tints[i] * (max(lit, 0.0) * 0.8 + max(w.z, 0.0) * 0.5);
    shade += max(-lit, 0.0) * 0.5;
  }
  light = 1.0 - exp(-light);
  shade = min(shade, 0.45);
  gl_FragColor = vec4(light, max(shade, max(light.r, max(light.g, light.b))));
}`

export function createRipples(el) {
  let gl = null, canvas = null, at = null, raf = 0, dead = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let drops = []

  const stop = () => { cancelAnimationFrame(raf); raf = 0 }
  const lose = () => { stop(); dead = true; canvas?.remove(); canvas = null }

  function init() {
    if (dead || gl) return !dead
    canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:-1;border-radius:inherit;pointer-events:none'
    gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true })
    if (!gl) { lose(); return false }
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('ripples:', gl.getProgramInfoLog(program)); lose(); return false }
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.bindAttribLocation(program, 0, 'at')
    const where = gl.getAttribLocation(program, 'at')
    gl.enableVertexAttribArray(where)
    gl.vertexAttribPointer(where, 2, gl.FLOAT, false, 0, 0)
    at = Object.fromEntries(['size', 'dpr', 'drops', 'tints'].map((n) => [n, gl.getUniformLocation(program, n)]))
    canvas.addEventListener('webglcontextlost', lose)
    el.appendChild(canvas)
    return true
  }

  function draw(now) {
    raf = 0
    drops = drops.filter((d) => now - d.born < LASTS * 1000)
    const w = el.clientWidth, h = el.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1)
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    const places = new Float32Array(MOST * 4), tints = new Float32Array(MOST * 3)
    drops.forEach((d, i) => { places.set([d.x, d.y, Math.max(0, now - d.born) / 1000, d.strength], i * 4); tints.set(d.tint, i * 3) })
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(at.size, w, h)
    gl.uniform1f(at.dpr, dpr)
    gl.uniform4fv(at.drops, places)
    gl.uniform3fv(at.tints, tints)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (drops.length) raf = requestAnimationFrame(draw)      // still water costs nothing
  }

  return {
    // x and y in pixels from the button's top left; tint as [r, g, b] from 0 to 1
    drop(x, y, tint = [1, 1, 1], strength = 1) {
      if (!init()) return
      drops = [...drops, { x, y, tint, strength, born: performance.now() }].slice(-MOST)
      raf ||= requestAnimationFrame(draw)
    },
    destroy() {
      stop()
      canvas?.removeEventListener('webglcontextlost', lose)
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
      canvas?.remove()
      dead = true
    },
  }
}
