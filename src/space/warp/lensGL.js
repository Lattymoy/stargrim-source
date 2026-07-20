// ── THE LENS, PER PIXEL ──────────────────────────────────────────────────
//
// Mac: "instead of it chopping the screen into frames. Everything visual and
// detailed distorts."
//
// He was describing exactly what a ring-based warp is. Drawing N concentric
// copies of the frame, each at its own scale, means N discrete steps — the eye
// reads them as bands, because that is what they are. No amount of adding
// rings fixes it; it only makes the steps smaller. A continuous warp has to be
// computed PER PIXEL, and the honest way to do that at full detail and full
// frame rate is on the GPU.
//
// So: the captured frame goes up as a texture, a fullscreen quad comes back
// through a fragment shader that solves the lens for every fragment. Bilinear
// sampling is free (the hardware does it), clamp-to-edge means the frame can
// never show a hole, and the cost is one quad — nothing the performance law
// would notice.
//
// THE LENS ITSELF. With r the destination radius normalised so r = 1 at the
// frame's furthest corner:
//
//   source = r^(1/(1+a))
//
// which fixes the corner (1 → 1) and draws everything inside it outward from
// further away — light falling inward, the frame staying full. `a` rises with
// the collapse. Swirl decays as (1-r)^1.25 so the border never rotates (a
// rotating border samples off-image), and the camera push divides the sample
// radius, magnifying as it drives in.
//
// This is the first WebGL in the tree. It is confined to this file, it is only
// ever used for this transition, and a 2D fallback stands behind it.

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uHole;     // singularity, in uv
uniform float uAspect;  // W/H, so the lens is round and not an ellipse
uniform float uMaxR;    // aspect-corrected distance to the furthest corner
uniform float uPull;    // lens strength, rises with the collapse
uniform float uTwist;   // radians of swirl at the centre
uniform float uZoom;    // camera push into the hole
uniform float uHorizon; // event-horizon radius
uniform vec3 uHot;      // the rim colour
uniform float uAber;    // chromatic separation

// Where a destination radius samples from. The corner is FIXED (rn=1 -> 1) and
// everything inside is drawn outward from further away: light falling in, the
// frame staying full. Taking this as a function lets the three colour channels
// each solve it at their own strength, which is what disperses them.
vec2 lensSample(float rn, float ang, float pull, float tw) {
  float srcN = pow(rn, 1.0 / (1.0 + pull));
  float srcR = (srcN * uMaxR) / uZoom;
  vec2 s = vec2(cos(ang - tw), sin(ang - tw)) * srcR;
  s.x /= uAspect;
  return clamp(uHole + s, 0.0, 1.0);
}

void main() {
  vec2 d = vUv - uHole;
  d.x *= uAspect;
  float r = length(d);
  float ang = atan(d.y, d.x);
  float rn = clamp(r / uMaxR, 0.0, 1.0);

  // the swirl, dying at the frame edge (a rotating border samples off-image)
  float tw = uTwist * pow(1.0 - rn, 1.25);

  // CHROMATIC ABERRATION. A real lens does not bend every wavelength equally,
  // and neither does gravity in any picture anyone has seen of one — the split
  // is what makes a warp read as LENSING rather than as a smeared image. Each
  // channel solves the lens at its own strength, separating hardest where the
  // gradient is steepest, which is near the hole. Free at the edge, where the
  // three strengths converge.
  float sep = uAber * pow(1.0 - rn, 2.0);
  vec3 col;
  col.r = texture2D(uTex, lensSample(rn, ang, uPull * (1.0 + sep), tw)).r;
  col.g = texture2D(uTex, lensSample(rn, ang, uPull, tw)).g;
  col.b = texture2D(uTex, lensSample(rn, ang, uPull * (1.0 - sep * 0.8), tw)).b;

  // THE PHOTON RING. Light that grazes the horizon at exactly the right angle
  // orbits before escaping, so a thin, very bright ring sits just outside the
  // shadow. It is the single most recognisable feature of a black hole, and it
  // costs one exponential.
  float ringR = uHorizon * 1.28;
  float ring = exp(-pow((r - ringR) / max(0.0012, uHorizon * 0.10), 2.0));

  // the shadow itself, eating outward from the singularity
  col *= smoothstep(uHorizon * 0.55, uHorizon * 2.1, r);
  // the piled-up light at the rim, plus the ring riding just outside it
  float rim = exp(-pow((r - uHorizon) / max(0.0015, uHorizon * 0.22), 2.0));
  col += uHot * (rim * 0.45 + ring * 0.85);

  gl_FragColor = vec4(col, 1.0);
}`;

let _cv = null;
/** @type {WebGLRenderingContext|null} */
let _gl = null;
let _prog = null;
let _tex = null;
let _u = null;
let _failed = false;
let _uploaded = false; // has a frame been uploaded against the CURRENT context?
let _lastSrc = null; // kept so a restored context can re-upload without the caller knowing

/**
 * @param {WebGLRenderingContext} gl
 * @param {number} type
 * @param {string} src
 */
function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

/**
 * Build the context, or rebuild it after a loss.
 *
 * CONTEXT LOSS IS NOT HYPOTHETICAL ON MOBILE — backgrounding the app or memory
 * pressure takes it, and this game is mobile-first. Without this check `_gl`
 * stays non-null after a loss, `lensReady()` keeps answering true, and every
 * frame draws nothing for the rest of the session. Now a lost context reports
 * as unavailable (the caller falls back to the 2D path that frame) and the next
 * call rebuilds from scratch.
 */
function ensure() {
  if (_gl && !_gl.isContextLost()) return true;
  if (_gl && _gl.isContextLost()) {
    // drop everything built against the dead context and start over
    _gl = null;
    _prog = null;
    _tex = null;
    _u = null;
    _uploaded = false;
  }
  if (_failed || typeof document === 'undefined') return false;
  _cv = document.createElement('canvas');
  // `experimental-webgl` widens the return to RenderingContext, so the cast is
  // explicit rather than implied — the guard below is what actually proves it.
  _gl = /** @type {WebGLRenderingContext|null} */ (
    _cv.getContext('webgl', { premultipliedAlpha: false, antialias: false }) ||
      _cv.getContext('experimental-webgl', { premultipliedAlpha: false, antialias: false })
  );
  if (!_gl) {
    _failed = true;
    return false;
  }
  const gl = _gl;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) {
    _failed = true;
    _gl = null;
    return false;
  }
  _prog = gl.createProgram();
  gl.attachShader(_prog, vs);
  gl.attachShader(_prog, fs);
  gl.linkProgram(_prog);
  if (!gl.getProgramParameter(_prog, gl.LINK_STATUS)) {
    _failed = true;
    _gl = null;
    return false;
  }
  gl.useProgram(_prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(_prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  _tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, _tex);
  // CLAMP_TO_EDGE is what guarantees no black: a sample that lands outside the
  // frame returns the border pixel instead of nothing. LINEAR is the bilinear
  // filtering that makes the warp smooth rather than steppy, for free.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

  // a lost context must not be treated as a permanent failure: swallow the
  // default (which would block restoration) and let ensure() rebuild
  _cv.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    _uploaded = false;
  });

  _u = {};
  for (const n of [
    'uTex',
    'uHole',
    'uAspect',
    'uMaxR',
    'uPull',
    'uTwist',
    'uZoom',
    'uHorizon',
    'uHot',
  ])
    _u[n] = gl.getUniformLocation(_prog, n);
  return true;
}

/** Is the GPU path available? */
export function lensReady() {
  return ensure();
}

/**
 * Upload the frame ONCE, at the start of the sequence.
 *
 * THE SOURCE NEVER CHANGES DURING A COLLAPSE — it is a still capture — so
 * re-uploading it every frame is pure waste, and not a small one: a 430x800
 * canvas is ~1.4 MB per frame across the bus. Measured under software WebGL it
 * took the render to a 4.5 SECOND frame. Static work never runs per frame; that
 * is the performance law, and this is exactly the case it exists for.
 * @param {HTMLCanvasElement|HTMLImageElement} src
 */
export function lensUpload(src) {
  if (!ensure()) return false;
  const gl = _gl;
  gl.bindTexture(gl.TEXTURE_2D, _tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  _lastSrc = src;
  _uploaded = true;
  return true;
}

/**
 * Warp the UPLOADED frame and return the canvas holding the result, or null if
 * WebGL is unavailable (the caller then uses its own fallback). Per frame this
 * is a handful of uniforms and one triangle — no upload, no readback.
 * @param {number} W @param {number} H  the view size
 * @param {object} p  { hx, hy, pull, twist, zoom, horizon, hot:[r,g,b], aber }
 */
export function lensWarp(W, H, p) {
  if (!ensure()) return null;
  const gl = _gl;
  // a rebuilt context has an empty texture — put the frame back before drawing,
  // so a loss mid-sequence costs a frame rather than the rest of the jump
  if (!_uploaded && _lastSrc) lensUpload(_lastSrc);
  if (!_uploaded) return null;
  if (_cv.width !== W || _cv.height !== H) {
    _cv.width = W;
    _cv.height = H;
  }
  gl.viewport(0, 0, W, H);
  gl.bindTexture(gl.TEXTURE_2D, _tex);

  const aspect = W / H;
  // the furthest corner, in the same aspect-corrected space the shader uses
  const dx = Math.max(p.hx, 1 - p.hx) * aspect;
  const dy = Math.max(p.hy, 1 - p.hy);
  gl.uniform1i(_u.uTex, 0);
  gl.uniform2f(_u.uHole, p.hx, 1 - p.hy); // uv is y-up after the flip
  gl.uniform1f(_u.uAspect, aspect);
  gl.uniform1f(_u.uMaxR, Math.hypot(dx, dy));
  gl.uniform1f(_u.uPull, p.pull);
  gl.uniform1f(_u.uTwist, p.twist);
  gl.uniform1f(_u.uZoom, Math.max(0.001, p.zoom));
  gl.uniform1f(_u.uHorizon, p.horizon);
  gl.uniform3f(_u.uHot, p.hot[0], p.hot[1], p.hot[2]);
  gl.uniform1f(_u.uAber, p.aber == null ? 0 : p.aber);

  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return _cv;
}
