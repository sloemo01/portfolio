// The Kraken's impact frames, drawn like an animator would: for a sixth of a
// second time stops and the picture is redrawn in two flat colours. The ship
// and the beast become cut-outs lit from one side, on a page of speed lines
// that all run to the point of the blow.
import * as THREE from 'three'

// ink, paper; the third one is the colour the eye keeps
const LOOKS = [[[0.0015, 0.0015, 0.003], [1, 1, 1]], [[1, 1, 1], [0.0015, 0.0015, 0.003]], [[0.002, 0.0005, 0.001], [0.72, 0.012, 0.022]]]

export class Ink {
  constructor() {
    this.u = { uInk: { value: new THREE.Color() }, uPaper: { value: new THREE.Color() }, uAt: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 2 }, uSeed: { value: 0 }, uSea: { value: 0.42 } }
    this.page = new THREE.Scene()
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 q; uniform vec3 uInk, uPaper; uniform vec2 uAt; uniform float uAspect, uSeed, uSea;
        float h(float n) { return fract(sin(n * 127.1 + uSeed * 311.7) * 43758.5453); }
        // one ring of brush strokes: thin at the point, broad at the edge
        float rays(float a, float r, float n, float s, float from, float fat) {
          float x = a * n, id = floor(x), c = fract(x) - 0.5, k = h(id + s), start = from + 0.42 * h(id + s + 40.0);
          float w = fat * k * smoothstep(start, start + 0.85, r) + 0.02 * step(start, r);
          return step(0.35, k) * step(abs(c + 0.25 * (h(id + s + 9.0) - 0.5)), w);
        }
        void main() {
          vec2 p = (q - uAt) * vec2(uAspect, 1.0); float r = length(p), a = atan(p.y, p.x) / 6.28318 + 0.5;
          float on = max(rays(a, r, 38.0, 1.0, 0.24, 0.42), rays(a, r, 131.0, 70.0, 0.34, 0.40));
          // the burst behind the blow
          float tooth = fract(a * 26.0), spike = 0.27 + (0.05 + 0.20 * h(floor(a * 26.0) + 200.0)) * (1.0 - abs(tooth * 2.0 - 1.0));
          // around it a ring that stays empty, or the shape would drown in the lines
          on = max(on * step(spike + 0.035, r), step(r, spike));
          // the water: flat slashes, closer together further away
          float d = uSea - q.y;
          if (d > 0.0) { float row = floor(pow(d / uSea, 0.45) * 22.0), x = q.x * uAspect * 1.6 + h(row) * 9.0; on = step(0.60, h(row * 3.0 + floor(x) + 500.0)) * step(abs(fract(pow(d / uSea, 0.45) * 22.0) - 0.5), 0.30 * sin(fract(x) * 3.14159)); }
          gl_FragColor = vec4(mix(uInk, uPaper, on), 1.0);
          #include <colorspace_fragment>
        }`,
    }))
    quad.frustumCulled = false
    this.page.add(quad)
    // two tones and nothing between: what faces the light is paper, the rest ink,
    // with a thin line of paper round every edge so shapes part from the page
    this.cut = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: 'varying vec3 vN, vE; varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; vec4 e = viewMatrix * w; vN = normalMatrix * normal; vE = -e.xyz; gl_Position = projectionMatrix * e; }',
      fragmentShader: `varying vec3 vN, vE; varying float vY; uniform vec3 uInk, uPaper;
        void main() { if (vY < 0.0) discard; vec3 n = normalize(vN), e = normalize(vE); if (dot(n, e) < 0.0) n = -n;
          float lit = dot(n, normalize(vec3(-0.55, 0.75, 0.12))), rim = 1.0 - dot(n, e);
          gl_FragColor = vec4(mix(uInk, uPaper, max(step(0.74, lit), step(0.93, rim))), 1.0);
          #include <colorspace_fragment>
        }`,
    })
    this.warm = new THREE.Scene(); this.warm.add(new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), this.cut))
  }

  // look: 1, 2 or 3; at: where the blow lands, in shares of the picture
  draw(r, scene, eye, things, look, at, aspect, sea) {
    const [ink, paper] = LOOKS[look - 1], u = this.u
    u.uInk.value.setRGB(...ink); u.uPaper.value.setRGB(...paper); u.uAt.value.set(at.x, 1 - at.y); u.uAspect.value = aspect; u.uSeed.value = look * 3.7 + at.x; u.uSea.value = sea
    r.render(this.page, eye); r.clearDepth()
    const was = scene.children.map((o) => o.visible)
    scene.children.forEach((o) => { o.visible = o.visible && things.has(o) })
    scene.overrideMaterial = this.cut
    r.render(scene, eye)
    scene.overrideMaterial = null
    scene.children.forEach((o, i) => { o.visible = was[i] })
  }

  dispose() { this.page.children[0].geometry.dispose(); this.page.children[0].material.dispose(); this.warm.children[0].geometry.dispose(); this.cut.dispose() }
}
