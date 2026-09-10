/**
 * WaterRipples — vanilla ES module port of sirxemic/jquery.ripples (MIT).
 * Source: https://github.com/sirxemic/jquery.ripples (vendored in
 * vendor/jquery.ripples for provenance; this file is the production port).
 *
 * Production optimizations over the original:
 *  - No jQuery: the wrapper is plain DOM/CSS reads (~50 lines replaced).
 *  - Lazy init: no WebGL context, canvas, or shaders until the first drop().
 *  - Idle pause: the rAF loop runs only while a wave is alive (~1.5s after
 *    the last drop), then stops entirely — zero idle cost.
 *  - Resolution: 256 desktop, 128 on small screens / low-end devices.
 *  - prefers-reduced-motion: effect disabled; drop() is a silent no-op.
 *  - Capability gate: missing WebGL or OES_texture_float → silent no-op
 *    (the button stays fully functional without the effect).
 *  - Shader tweaks: faster wave damping (0.98) + horizontal edge fade so
 *    the wave dies before the left/right borders (no specular flash).
 */

const DEFAULTS = {
  imageUrl: null,
  resolution: null, // auto: 256 desktop, 128 mobile / low-end
  dropRadius: 20,
  perturbance: 0.03,
  crossOrigin: '',
}

// --- tiny helpers (ported verbatim) ---

function isPercentage(str) {
  return str[str.length - 1] === '%'
}

function extractUrl(value) {
  const urlMatch = /url\(["']?([^"']*)["']?\)/.exec(value)
  return urlMatch == null ? null : urlMatch[1]
}

function isDataUri(url) {
  return /^data:/.test(url)
}

function createImageData(width, height) {
  try {
    return new ImageData(width, height)
  } catch (e) {
    const canvas = document.createElement('canvas')
    return canvas.getContext('2d').createImageData(width, height)
  }
}

function translateBackgroundPosition(value) {
  const parts = value.split(' ')
  if (parts.length === 1) {
    switch (value) {
      case 'center':
        return ['50%', '50%']
      case 'top':
        return ['50%', '0']
      case 'bottom':
        return ['50%', '100%']
      case 'left':
        return ['0', '50%']
      case 'right':
        return ['100%', '50%']
      default:
        return [value, '50%']
    }
  }
  return parts.map((part) => {
    switch (value) {
      case 'center':
        return '50%'
      case 'top':
      case 'left':
        return '0'
      case 'right':
      case 'bottom':
        return '100%'
      default:
        return part
    }
  })
}

// --- WebGL capability probe (cached once per page) ---

let probed = false
let cachedConfig = null

function probeConfig() {
  if (probed) return cachedConfig
  probed = true

  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl')
  if (!gl) return (cachedConfig = null)

  const extensions = {}
  for (const name of [
    'OES_texture_float',
    'OES_texture_half_float',
    'OES_texture_float_linear',
    'OES_texture_half_float_linear',
  ]) {
    const extension = gl.getExtension(name)
    if (extension) extensions[name] = extension
  }
  if (!extensions.OES_texture_float) return (cachedConfig = null)

  const configs = []
  function createConfig(type, glType, arrayType) {
    const name = 'OES_texture_' + type
    const nameLinear = name + '_linear'
    const linearSupport = nameLinear in extensions
    const configExtensions = [name]
    if (linearSupport) configExtensions.push(nameLinear)
    return { type: glType, arrayType, linearSupport, extensions: configExtensions }
  }
  configs.push(createConfig('float', gl.FLOAT, Float32Array))
  if (extensions.OES_texture_half_float) {
    configs.push(createConfig('half_float', extensions.OES_texture_half_float.HALF_FLOAT_OES, null))
  }

  const texture = gl.createTexture()
  const framebuffer = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  for (const config of configs) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 32, 32, 0, gl.RGBA, config.type, null)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
      return (cachedConfig = config)
    }
  }
  return (cachedConfig = null)
}

function createProgram(gl, vertexSource, fragmentSource) {
  function compileSource(type, source) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error('compile error: ' + gl.getShaderInfoLog(shader))
    }
    return shader
  }

  const program = {}
  program.id = gl.createProgram()
  gl.attachShader(program.id, compileSource(gl.VERTEX_SHADER, vertexSource))
  gl.attachShader(program.id, compileSource(gl.FRAGMENT_SHADER, fragmentSource))
  gl.linkProgram(program.id)
  if (!gl.getProgramParameter(program.id, gl.LINK_STATUS)) {
    throw new Error('link error: ' + gl.getProgramInfoLog(program.id))
  }

  program.uniforms = {}
  program.locations = {}
  gl.useProgram(program.id)
  gl.enableVertexAttribArray(0)
  const regex = /uniform (\w+) (\w+)/g
  const shaderCode = vertexSource + fragmentSource
  let match
  while ((match = regex.exec(shaderCode)) != null) {
    program.locations[match[2]] = gl.getUniformLocation(program.id, match[2])
  }
  return program
}

function bindTexture(gl, texture, unit) {
  gl.activeTexture(gl.TEXTURE0 + (unit || 0))
  gl.bindTexture(gl.TEXTURE_2D, texture)
}

const transparentPixels = createImageData(32, 32)

class WaterRipples {
  constructor(el, options) {
    this.el = el
    this.options = { ...DEFAULTS, ...options }
    this.perturbance = this.options.perturbance
    this.dropRadius = this.options.dropRadius
    this.crossOrigin = this.options.crossOrigin
    this.imageUrl = this.options.imageUrl

    this.inited = false
    this.disabled = false
    this.destroyed = false
    this.running = false
    this.visible = true
    this._settleTimer = null
    this._rafId = null
    this._pendingDrop = null
    this._resizeObserver = null
    this._windowResizeBound = false
    this._boundUpdateSize = this.updateSize.bind(this)
    // Perf: fast phase at 60fps, then a 30fps render tail; early-out once
    // the wave is visually flat.
    this._fastDuration = 1200
    this._elapsed = 0
    this._steps = 0
    this._frameSkip = false
    this._lastDropStrength = 0.3
    // Active drops for the gradient map: each click keeps its own
    // position (ripple texture coords), hue, and start time, so multiple
    // clicks each carry their own gradient that dies with their wave.
    this._drops = []

    // Resolution: 256 desktop, 128 on small screens / low-end devices.
    let resolution = 256
    if (window.matchMedia('(max-width: 600px)').matches) resolution = 128
    const deviceMemory = navigator.deviceMemory
    const cores = navigator.hardwareConcurrency
    if ((deviceMemory && deviceMemory < 4) || (cores && cores < 4)) resolution = 128
    this.resolution = this.options.resolution || resolution
    this.textureDelta = new Float32Array([1 / this.resolution, 1 / this.resolution])
    // Specular tint for the ripple sheen — white by default, changed per
    // verdict via setColor() (green = success, red = failure).
    this.specularColor = new Float32Array([1, 1, 1])

    // prefers-reduced-motion: the effect is decoration — skip it entirely.
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // Exposed for debugging/tests.
    el._ripples = this
  }

  // Warm up: create the WebGL context and load the background texture
  // without dropping a ripple. Safe to call any time; a no-op once inited
  // or unsupported. Lets the verdict ripple fire instantly (no first-drop
  // latency) while keeping the effect off until the user interacts.
  init() {
    return this.ensureInit()
  }

  // Tint the ripple sheen. Call BEFORE drop(). Success: green
  // #4ADE80 (0.29, 0.87, 0.5). Failure: red #F87171 (0.97, 0.44, 0.44).
  setColor(r, g, b) {
    this.specularColor = new Float32Array([r, g, b])
  }

  // Lazy init: everything WebGL happens here, on the first drop().
  ensureInit() {
    if (this.disabled || this.destroyed) return false
    // A context loss is permanent for this instance — stay degraded.
    if (this._contextLost) {
      this.disabled = true
      return false
    }
    if (this.inited) return true
    if (this.reducedMotion) {
      this.disabled = true
      return false
    }
    const config = probeConfig()
    if (!config) {
      this.disabled = true
      return false
    }
    this.config = config

    const el = this.el
    const canvas = document.createElement('canvas')
    canvas.width = el.clientWidth
    canvas.height = el.clientHeight
    Object.assign(canvas.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      right: '0',
      bottom: '0',
      zIndex: '-1',
      // Hidden until the first wave render: the element's CSS background
      // stays visible during the (possibly long) processing hold. If the
      // canvas showed through while transparent, the button would read as
      // white. Faded in (opacity transition) in start(), faded out in
      // clear(). Revealed in start().
      visibility: 'hidden',
      opacity: '0',
    })
    el.appendChild(canvas)
    this.canvas = canvas
    this.context = canvas.getContext('webgl') || canvas.getContext('experimental-webgl')
    config.extensions.forEach((name) => this.context.getExtension(name))

    // Context-loss resilience: if the browser reclaims the GPU context
    // (memory pressure, backgrounded tab, old devices), tear the effect
    // down cleanly and restore the CSS background — the button degrades
    // to the plain version instead of freezing on a dead canvas.
    this._onContextLost = (e) => {
      e.preventDefault()
      this._contextLost = true
      this.pause()
      this.restoreCssBackground()
      if (this.canvas) this.canvas.remove()
      this.canvas = null
      this.context = null
      this.inited = false
    }
    canvas.addEventListener('webglcontextlost', this._onContextLost, false)

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(this._boundUpdateSize)
      this._resizeObserver.observe(el)
    } else {
      window.addEventListener('resize', this._boundUpdateSize)
      this._windowResizeBound = true
    }

    // Init render targets for ripple data (ping-pong float textures).
    this.textures = []
    this.framebuffers = []
    this.bufferWriteIndex = 0
    this.bufferReadIndex = 1
    const arrayType = config.arrayType
    const textureData = arrayType ? new arrayType(this.resolution * this.resolution * 4) : null
    for (let i = 0; i < 2; i++) {
      const texture = this.context.createTexture()
      const framebuffer = this.context.createFramebuffer()
      this.context.bindFramebuffer(this.context.FRAMEBUFFER, framebuffer)
      this.context.bindTexture(this.context.TEXTURE_2D, texture)
      this.context.texParameteri(
        this.context.TEXTURE_2D,
        this.context.TEXTURE_MIN_FILTER,
        config.linearSupport ? this.context.LINEAR : this.context.NEAREST
      )
      this.context.texParameteri(
        this.context.TEXTURE_2D,
        this.context.TEXTURE_MAG_FILTER,
        config.linearSupport ? this.context.LINEAR : this.context.NEAREST
      )
      this.context.texParameteri(this.context.TEXTURE_2D, this.context.TEXTURE_WRAP_S, this.context.CLAMP_TO_EDGE)
      this.context.texParameteri(this.context.TEXTURE_2D, this.context.TEXTURE_WRAP_T, this.context.CLAMP_TO_EDGE)
      this.context.texImage2D(
        this.context.TEXTURE_2D,
        0,
        this.context.RGBA,
        this.resolution,
        this.resolution,
        0,
        this.context.RGBA,
        config.type,
        textureData
      )
      this.context.framebufferTexture2D(
        this.context.FRAMEBUFFER,
        this.context.COLOR_ATTACHMENT0,
        this.context.TEXTURE_2D,
        texture,
        0
      )
      this.textures.push(texture)
      this.framebuffers.push(framebuffer)
    }

    this.quad = this.context.createBuffer()
    this.context.bindBuffer(this.context.ARRAY_BUFFER, this.quad)
    this.context.bufferData(
      this.context.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
      this.context.STATIC_DRAW
    )

    this.initShaders()
    this.initTexture()
    this.setTransparentTexture()
    this.loadImage()

    this.context.clearColor(0, 0, 0, 0)
    this.context.blendFunc(this.context.SRC_ALPHA, this.context.ONE_MINUS_SRC_ALPHA)

    this.inited = true
    return true
  }

  loadImage() {
    const newImageSource =
      this.imageUrl ||
      extractUrl(this.originalCssBackgroundImage) ||
      extractUrl(getComputedStyle(this.el).backgroundImage)
    if (newImageSource === this.imageSource) return
    this.imageSource = newImageSource

    if (!newImageSource) {
      this.setTransparentTexture()
      this.backgroundWidth = 1
      this.backgroundHeight = 1
      this._flushPendingDrop()
      return
    }

    const image = new Image()
    image.onload = () => {
      const gl = this.context
      function isPowerOfTwo(x) {
        return (x & (x - 1)) === 0
      }
      const wrapping = isPowerOfTwo(image.width) && isPowerOfTwo(image.height) ? gl.REPEAT : gl.CLAMP_TO_EDGE
      gl.bindTexture(gl.TEXTURE_2D, this.backgroundTexture)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapping)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapping)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
      this.backgroundWidth = image.width
      this.backgroundHeight = image.height
      // NOTE: the CSS background-image is intentionally NOT hidden. The
      // ripple canvas (position:absolute; z-index:-1) paints ABOVE the
      // element's own background, so once the wave renders it covers the
      // flat artwork — and while the canvas is hidden/transparent (the
      // processing hold), the CSS background keeps the button dark.
      this._flushPendingDrop()
    }
    image.onerror = () => {
      this.setTransparentTexture()
      this.backgroundWidth = 1
      this.backgroundHeight = 1
      this._flushPendingDrop()
    }
    image.crossOrigin = isDataUri(this.imageSource) ? null : this.crossOrigin
    image.src = this.imageSource
  }

  _flushPendingDrop() {
    if (!this._pendingDrop) return
    const d = this._pendingDrop
    this._pendingDrop = null
    this.drop(d.x, d.y, d.radius, d.strength, d.hue)
  }

  // The rAF loop runs ONLY while a wave is alive. Fast phase at 60fps;
  // once the wave is low-amplitude (~1.2s), render at 30fps (the sim still
  // advances at 60fps). Self-terminates via early-out once the estimated
  // amplitude drops below the visual threshold.
  start() {
    if (!this.inited || this.destroyed || this.running) return
    this.running = true
    // Hide the CSS background: the canvas is now the ONLY layer showing
    // the texture. If both showed, the flat text and the refracted text
    // would appear at once — a duplicate image.
    this.hideCssBackground()
    // Reveal the canvas INSTANTLY: the wave is already moving on the
    // first frame, and a fade-in would briefly show the flat background
    // through the semi-transparent canvas — a ghost double image.
    if (this.canvas) {
      this.canvas.style.transition = 'none'
      this.canvas.style.visibility = 'visible'
      this.canvas.style.opacity = '1'
    }
    this._lastFrameTime = performance.now()
    const loop = (now) => {
      if (!this.running || this.destroyed) return
      const dt = now - this._lastFrameTime
      this._lastFrameTime = now
      this._elapsed += dt
      this._steps++

      // Tail: render every other frame (30fps); the sim still advances.
      if (this._elapsed > this._fastDuration) {
        this._frameSkip = !this._frameSkip
        if (this._frameSkip) {
          this.update()
          this._rafId = requestAnimationFrame(loop)
          return
        }
      }

      this.step()

      // The wave runs its full course — out, weak bounce-back, weaker
      // bounces, then it dies. No early fade, no crossfade, no second
      // layer. The early-out fires only when the wave is truly sub-pixel
      // (est < 0.008, real amplitude even lower thanks to edge damping),
      // so the swap to the flat background is invisible.
      const est = this._lastDropStrength * Math.pow(0.995, this._steps)
      if (est < 0.008) {
        this.pause()
        this.clear()
        clearTimeout(this._settleTimer)
        return
      }

      this._rafId = requestAnimationFrame(loop)
    }
    this._rafId = requestAnimationFrame(loop)
  }

  pause() {
    if (!this.running) return
    this.running = false
    if (this._rafId) {
      cancelAnimationFrame(this._rafId)
      this._rafId = null
    }
  }

  step() {
    if (!this.visible) return
    this.computeTextureBoundaries()
    if (this.running) this.update()
    this.render()
  }

  drawQuad() {
    const gl = this.context
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLE_FAN, 0, 4)
  }

  render() {
    const gl = this.context
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.enable(gl.BLEND)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.useProgram(this.renderProgram.id)
    bindTexture(gl, this.backgroundTexture, 0)
    bindTexture(gl, this.textures[0], 1)
    gl.uniform1f(this.renderProgram.locations.perturbance, this.perturbance)
    gl.uniform2fv(this.renderProgram.locations.topLeft, this.renderProgram.uniforms.topLeft)
    gl.uniform2fv(this.renderProgram.locations.bottomRight, this.renderProgram.uniforms.bottomRight)
    gl.uniform2fv(this.renderProgram.locations.containerRatio, this.renderProgram.uniforms.containerRatio)
    gl.uniform1i(this.renderProgram.locations.samplerBackground, 0)
    gl.uniform1i(this.renderProgram.locations.samplerRipples, 1)
    gl.uniform3fv(this.renderProgram.locations.specularColor, this.specularColor)
    // Upload the active drops (up to 6) for the gradient map.
    const drops = this._drops
    const now = performance.now()
    const positions = new Float32Array(12)
    const hues = new Float32Array(6)
    const ages = new Float32Array(6)
    for (let i = 0; i < 6; i++) {
      if (i < drops.length) {
        positions[i * 2] = drops[i].x
        positions[i * 2 + 1] = drops[i].y
        hues[i] = drops[i].hue
        ages[i] = (now - drops[i].start) / 1000
      } else {
        positions[i * 2] = 0.5
        positions[i * 2 + 1] = 0.5
        hues[i] = 0
        ages[i] = 999
      }
    }
    gl.uniform2fv(this.renderProgram.locations.clickPositions, positions)
    gl.uniform1fv(this.renderProgram.locations.clickHues, hues)
    gl.uniform1fv(this.renderProgram.locations.clickAges, ages)
    this.drawQuad()
    gl.disable(gl.BLEND)
  }

  update() {
    const gl = this.context
    gl.viewport(0, 0, this.resolution, this.resolution)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffers[this.bufferWriteIndex])
    bindTexture(gl, this.textures[this.bufferReadIndex])
    gl.useProgram(this.updateProgram.id)
    this.drawQuad()
    this.swapBufferIndices()
  }

  swapBufferIndices() {
    this.bufferWriteIndex = 1 - this.bufferWriteIndex
    this.bufferReadIndex = 1 - this.bufferReadIndex
  }

  computeTextureBoundaries() {
    const el = this.el
    const cs = getComputedStyle(el)
    const backgroundSize = cs.backgroundSize
    const backgroundAttachment = cs.backgroundAttachment
    const backgroundPosition = translateBackgroundPosition(cs.backgroundPosition)
    const rect = el.getBoundingClientRect()
    const pageX = window.pageXOffset
    const pageY = window.pageYOffset

    let container
    if (backgroundAttachment === 'fixed') {
      container = { left: pageX, top: pageY, width: window.innerWidth, height: window.innerHeight }
    } else {
      container = { left: rect.left + pageX, top: rect.top + pageY, width: el.clientWidth, height: el.clientHeight }
    }

    let backgroundWidth
    let backgroundHeight
    if (backgroundSize === 'cover') {
      const scale = Math.max(container.width / this.backgroundWidth, container.height / this.backgroundHeight)
      backgroundWidth = this.backgroundWidth * scale
      backgroundHeight = this.backgroundHeight * scale
    } else if (backgroundSize === 'contain') {
      const scale = Math.min(container.width / this.backgroundWidth, container.height / this.backgroundHeight)
      backgroundWidth = this.backgroundWidth * scale
      backgroundHeight = this.backgroundHeight * scale
    } else {
      const parts = backgroundSize.split(' ')
      backgroundWidth = parts[0] || ''
      backgroundHeight = parts[1] || backgroundWidth
      if (isPercentage(backgroundWidth)) {
        backgroundWidth = (container.width * parseFloat(backgroundWidth)) / 100
      } else if (backgroundWidth !== 'auto') {
        backgroundWidth = parseFloat(backgroundWidth)
      }
      if (isPercentage(backgroundHeight)) {
        backgroundHeight = (container.height * parseFloat(backgroundHeight)) / 100
      } else if (backgroundHeight !== 'auto') {
        backgroundHeight = parseFloat(backgroundHeight)
      }
      if (backgroundWidth === 'auto' && backgroundHeight === 'auto') {
        backgroundWidth = this.backgroundWidth
        backgroundHeight = this.backgroundHeight
      } else {
        if (backgroundWidth === 'auto') {
          backgroundWidth = this.backgroundWidth * (backgroundHeight / this.backgroundHeight)
        }
        if (backgroundHeight === 'auto') {
          backgroundHeight = this.backgroundHeight * (backgroundWidth / this.backgroundWidth)
        }
      }
    }

    let backgroundX = backgroundPosition[0]
    let backgroundY = backgroundPosition[1]
    if (isPercentage(backgroundX)) {
      backgroundX = container.left + ((container.width - backgroundWidth) * parseFloat(backgroundX)) / 100
    } else {
      backgroundX = container.left + parseFloat(backgroundX)
    }
    if (isPercentage(backgroundY)) {
      backgroundY = container.top + ((container.height - backgroundHeight) * parseFloat(backgroundY)) / 100
    } else {
      backgroundY = container.top + parseFloat(backgroundY)
    }

    const elementOffset = { left: rect.left + pageX, top: rect.top + pageY }
    this.renderProgram.uniforms.topLeft = new Float32Array([
      (elementOffset.left - backgroundX) / backgroundWidth,
      (elementOffset.top - backgroundY) / backgroundHeight,
    ])
    this.renderProgram.uniforms.bottomRight = new Float32Array([
      this.renderProgram.uniforms.topLeft[0] + el.clientWidth / backgroundWidth,
      this.renderProgram.uniforms.topLeft[1] + el.clientHeight / backgroundHeight,
    ])
    const maxSide = Math.max(this.canvas.width, this.canvas.height)
    this.renderProgram.uniforms.containerRatio = new Float32Array([
      this.canvas.width / maxSide,
      this.canvas.height / maxSide,
    ])
  }

  initShaders() {
    const gl = this.context
    const vertexShader = [
      'attribute vec2 vertex;',
      'varying vec2 coord;',
      'void main() {',
      'coord = vertex * 0.5 + 0.5;',
      'gl_Position = vec4(vertex, 0.0, 1.0);',
      '}',
    ].join('\n')

    this.dropProgram = createProgram(
      gl,
      vertexShader,
      [
        'precision highp float;',
        'const float PI = 3.141592653589793;',
        'uniform sampler2D texture;',
        'uniform vec2 center;',
        'uniform float radius;',
        'uniform float strength;',
        'varying vec2 coord;',
        'void main() {',
        'vec4 info = texture2D(texture, coord);',
        'float drop = max(0.0, 1.0 - length(center * 0.5 + 0.5 - coord) / radius);',
        'drop = 0.5 - cos(drop * PI) * 0.5;',
        'info.r += drop * strength;',
        'gl_FragColor = info;',
        '}',
      ].join('\n')
    )

    // Damp pass: multiplies the existing wave field by a factor. Used on
    // a new click so old ripples shrink quickly instead of colliding with
    // the new wave into a messy interference pattern.
    this.dampProgram = createProgram(
      gl,
      vertexShader,
      [
        'precision highp float;',
        'uniform sampler2D texture;',
        'uniform float factor;',
        'varying vec2 coord;',
        'void main() {',
        'vec4 info = texture2D(texture, coord);',
        'gl_FragColor = info * factor;',
        '}',
      ].join('\n')
    )

    this.updateProgram = createProgram(
      gl,
      vertexShader,
      [
        'precision highp float;',
        'uniform sampler2D texture;',
        'uniform vec2 delta;',
        'varying vec2 coord;',
        'void main() {',
        'vec4 info = texture2D(texture, coord);',
        'vec2 dx = vec2(delta.x, 0.0);',
        'vec2 dy = vec2(0.0, delta.y);',
        'float average = (',
        'texture2D(texture, coord - dx).r +',
        'texture2D(texture, coord - dy).r +',
        'texture2D(texture, coord + dx).r +',
        'texture2D(texture, coord + dy).r',
        ') * 0.25;',
        'info.g += (average - info.r) * 2.0;',
        // Edge damping: light extra damping in the outer 1.5% so the wave
        // REFLECTS at the border (the clamp boundary reflects naturally)
        // but loses energy on each pass — the bounce-back is clearly
        // weaker, and each subsequent bounce weaker still. The band is
        // narrow so the first/last letters of every line still get the
        // wave. 0.99 base damping = ~6s, one clean bounce, smooth tail.
        'float edgeAbsorb = mix(0.92, 1.0, smoothstep(0.0, 0.015, coord.x)) * mix(0.92, 1.0, smoothstep(1.0, 0.985, coord.x)) * mix(0.92, 1.0, smoothstep(0.0, 0.015, coord.y)) * mix(0.92, 1.0, smoothstep(1.0, 0.985, coord.y));',
        'info.g *= 0.99 * edgeAbsorb;',
        'info.r += info.g;',
        'gl_FragColor = info;',
        '}',
      ].join('\n')
    )
    gl.uniform2fv(this.updateProgram.locations.delta, this.textureDelta)

    this.renderProgram = createProgram(
      gl,
      [
        'precision highp float;',
        'attribute vec2 vertex;',
        'uniform vec2 topLeft;',
        'uniform vec2 bottomRight;',
        'uniform vec2 containerRatio;',
        'varying vec2 ripplesCoord;',
        'varying vec2 backgroundCoord;',
        'void main() {',
        'backgroundCoord = mix(topLeft, bottomRight, vertex * 0.5 + 0.5);',
        'backgroundCoord.y = 1.0 - backgroundCoord.y;',
        'ripplesCoord = vec2(vertex.x, -vertex.y) * containerRatio * 0.5 + 0.5;',
        'gl_Position = vec4(vertex.x, -vertex.y, 0.0, 1.0);',
        '}',
      ].join('\n'),
      [
        'precision highp float;',
        'uniform sampler2D samplerBackground;',
        'uniform sampler2D samplerRipples;',
        'uniform vec2 delta;',
        'uniform float perturbance;',
        'uniform vec3 specularColor;',
        'uniform vec2 clickPositions[6];',
        'uniform float clickHues[6];',
        'uniform float clickAges[6];',
        'varying vec2 ripplesCoord;',
        'varying vec2 backgroundCoord;',
        // Fun 3-stop palette: hot pink -> violet -> cyan. baseHue rotates
        // the palette per click, so every ripple is a different but
        // cohesive wash — never a full rainbow.
        'vec3 palette(float t) {',
        '  vec3 c1 = vec3(1.0, 0.30, 0.55);',
        '  vec3 c2 = vec3(0.49, 0.36, 1.0);',
        '  vec3 c3 = vec3(0.18, 0.90, 0.84);',
        '  t = fract(t);',
        '  if (t < 0.5) return mix(c1, c2, t * 2.0);',
        '  return mix(c2, c3, (t - 0.5) * 2.0);',
        '}',
        'void main() {',
        // Edge fade: kills ONLY the border specular flash. The refraction
        // (height) is NOT faded — the wave reaches the very first and
        // last letters of every line.
        'float edgeFade = smoothstep(0.01, 0.03, ripplesCoord.x) * smoothstep(0.99, 0.97, ripplesCoord.x);',
        'float height = texture2D(samplerRipples, ripplesCoord).r;',
        'float heightX = texture2D(samplerRipples, vec2(ripplesCoord.x + delta.x, ripplesCoord.y)).r;',
        'float heightY = texture2D(samplerRipples, vec2(ripplesCoord.x, ripplesCoord.y + delta.y)).r;',
        'vec3 dx = vec3(delta.x, heightX - height, 0.0);',
        'vec3 dy = vec3(0.0, heightY - height, delta.y);',
        'vec2 offset = -normalize(cross(dy, dx)).xz;',
        'float specular = pow(max(0.0, dot(offset, normalize(vec2(-0.6, 1.0)))), 4.0) * edgeFade;',
        'vec4 bg = texture2D(samplerBackground, backgroundCoord + offset * perturbance);',
        // BLURRED height for the COLOUR: a 5-tap soft average over the
        // wave around the pixel, so the tint diffuses into a soft glow
        // instead of hugging the wave crest in a hard painted band.
        // The refraction (offset above) keeps the sharp wave — only the
        // colour smears.
        'float colorH = (texture2D(samplerRipples, ripplesCoord).r'
        + ' + texture2D(samplerRipples, ripplesCoord + vec2(0.015, 0.0)).r'
        + ' + texture2D(samplerRipples, ripplesCoord + vec2(-0.015, 0.0)).r'
        + ' + texture2D(samplerRipples, ripplesCoord + vec2(0.0, 0.015)).r'
        + ' + texture2D(samplerRipples, ripplesCoord + vec2(0.0, -0.015)).r) / 5.0;',
        // Moving gradient map: each pixel uses its NEAREST drop's position
        // and hue, so every click keeps its own gradient that radiates
        // from its own click point and dies with its own wave.
        'float bestDist = 1e9;',
        'vec2 bestPos = clickPositions[0];',
        'float bestHue = clickHues[0];',
        'float bestAge = clickAges[0];',
        'for (int i = 0; i < 6; i++) {',
        '  float d = length(ripplesCoord - clickPositions[i]);',
        '  if (d < bestDist) { bestDist = d; bestPos = clickPositions[i]; bestHue = clickHues[i]; bestAge = clickAges[i]; }',
        '}',
        'float dist = bestDist;',
        'float angle = atan(ripplesCoord.y - bestPos.y, ripplesCoord.x - bestPos.x);',
        'float t = dist * 1.8 - bestAge * 0.12 + angle * 0.03 + bestHue;',
        'vec3 gradColor = palette(t);',
        // Tint rides the BLURRED height with a wider, softer ramp: a
        // gentle low-smoothstep so the colour blooms around the wave
        // and breathes out instead of being painted on in a hard band.
        'float ageFade = 1.0 - smoothstep(6.0, 10.0, bestAge);',
        'float colorMix = pow(smoothstep(-0.2, 0.15, colorH), 1.4) * 0.5 * ageFade;',
        // Colored drop shadow: a soft copy of the glyphs below-right,
        // tinted with the gradient color and displaced by the wave so it
        // lags the text. Only appears while the wave is alive.
        'vec2 shadowUV = backgroundCoord + vec2(-0.012, 0.03) + offset * perturbance * 0.5;',
        'float shadowA = 0.5 * (texture2D(samplerBackground, shadowUV).a + texture2D(samplerBackground, shadowUV + vec2(-0.008, 0.02)).a);',
        'float shadowMix = pow(smoothstep(-0.2, 0.15, colorH), 1.4) * 0.3 * shadowA * ageFade;',
        'vec3 rgb = mix(bg.rgb, gradColor, colorMix) + specular * specularColor;',
        'vec3 outRgb = mix(rgb, gradColor * 0.55, shadowMix);',
        'float outA = max(bg.a, shadowMix);',
        'gl_FragColor = vec4(outRgb, outA);',
        '}',
      ].join('\n')
    )
    gl.uniform2fv(this.renderProgram.locations.delta, this.textureDelta)
  }

  initTexture() {
    const gl = this.context
    this.backgroundTexture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.backgroundTexture)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  }

  setTransparentTexture() {
    const gl = this.context
    gl.bindTexture(gl.TEXTURE_2D, this.backgroundTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, transparentPixels)
  }

  hideCssBackground() {
    const current = this.el.style.backgroundImage
    if (current === 'none') return
    this.originalInlineCss = current
    this.el.style.backgroundImage = 'none'
  }

  restoreCssBackground() {
    if (this.originalInlineCss !== undefined) {
      this.el.style.backgroundImage = this.originalInlineCss
      this.originalInlineCss = undefined
    }
  }

  // Swap the CSS background texture (resize re-bakes). If a wave is
  // running, keep the background hidden — the canvas is the only layer.
  setBackgroundImage(uri) {
    this.el.style.backgroundImage = `url("${uri}")`
    if (this.running) {
      this.originalInlineCss = this.el.style.backgroundImage
      this.el.style.backgroundImage = 'none'
    }
  }

  /**
   * Drop a ripple at element-relative coordinates (x, y).
   * No-op when WebGL is unavailable, reduced motion is set, or the
   * instance is destroyed.
   */
  drop(x, y, radius, strength, hue) {
    if (!this.ensureInit()) return
    if (!this.visible) return
    // Context was lost at some point — the effect is gone; stay degraded.
    if (this._contextLost) return
    // Reset the perf trackers for this wave.
    this._elapsed = 0
    this._steps = 0
    this._frameSkip = false
    this._lastDropStrength = strength || 0.3
    // Re-click during a wave: the canvas is already the only layer —
    // nothing to reset. The new drop just replaces the old wave.
    this.hideCssBackground()
    const elWidth = this.el.clientWidth
    const elHeight = this.el.clientHeight
    const longestSide = Math.max(elWidth, elHeight)
    // Gradient map state for this click — each drop keeps its own, so
    // rapid multi-clicks each carry their own gradient.
    this._drops.push({
      x: (x / elWidth - 0.5) * (elWidth / longestSide) + 0.5,
      y: (0.5 - y / elHeight) * (elHeight / longestSide) + 0.5,
      hue: hue || 0,
      start: performance.now(),
    })
    if (this._drops.length > 6) this._drops.shift()
    if (!this.backgroundWidth) {
      // Image still loading — apply the drop once it's ready.
      this._pendingDrop = { x, y, radius, strength, hue }
      return
    }

    const gl = this.context
    radius = radius / longestSide

    const dropPosition = new Float32Array([
      (2 * x - elWidth) / longestSide,
      (elHeight - 2 * y) / longestSide,
    ])

    // Damp the existing wave field first: old ripples shrink to 35% so
    // the new click takes over cleanly — no wave-on-wave pile-up.
    gl.viewport(0, 0, this.resolution, this.resolution)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffers[this.bufferWriteIndex])
    bindTexture(gl, this.textures[this.bufferReadIndex])
    gl.useProgram(this.dampProgram.id)
    gl.uniform1f(this.dampProgram.locations.factor, 0.35)
    this.drawQuad()
    this.swapBufferIndices()

    gl.viewport(0, 0, this.resolution, this.resolution)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffers[this.bufferWriteIndex])
    bindTexture(gl, this.textures[this.bufferReadIndex])
    gl.useProgram(this.dropProgram.id)
    gl.uniform2fv(this.dropProgram.locations.center, dropPosition)
    gl.uniform1f(this.dropProgram.locations.radius, radius)
    gl.uniform1f(this.dropProgram.locations.strength, strength)
    this.drawQuad()
    this.swapBufferIndices()

    // Run the sim, then pause once the wave has settled (~2.8s) and clear
    // the ripple textures so the surface is perfectly flat — no frozen
    // wave residue behind the idle label.
    this.start()
    clearTimeout(this._settleTimer)
    this._settleTimer = setTimeout(() => {
      // Safety net only — the early-out normally ends the wave first.
      if (this.running) {
        this.pause()
        this.clear()
      }
    }, 12000)
  }

  // Zero out both ping-pong ripple textures — the surface goes perfectly
  // flat (no residual wave).
  clear() {
    if (!this.inited) return
    const gl = this.context
    gl.clearColor(0, 0, 0, 0)
    for (const framebuffer of this.framebuffers) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    // The wave is flat — bring the element's own background back
    // (identical texture) and hide the canvas instantly. The swap is
    // invisible because the wave has fully dissipated.
    this.restoreCssBackground()
    if (this.canvas) {
      this.canvas.style.visibility = 'hidden'
    }
  }

  updateSize() {
    const newWidth = this.el.clientWidth
    const newHeight = this.el.clientHeight
    if (newWidth !== this.canvas.width || newHeight !== this.canvas.height) {
      this.canvas.width = newWidth
      this.canvas.height = newHeight
    }
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    clearTimeout(this._settleTimer)
    this.pause()
    if (this._resizeObserver) this._resizeObserver.disconnect()
    if (this._windowResizeBound) window.removeEventListener('resize', this._boundUpdateSize)
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this._onContextLost, false)
      this.canvas.remove()
    }
    this.restoreCssBackground()
    if (this.el._ripples === this) delete this.el._ripples
  }
}

export function createRipples(el, options) {
  return new WaterRipples(el, options)
}
