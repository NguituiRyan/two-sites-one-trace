// Draws one frame as the average of many pictures. Each picture is taken from another point on
// the lens, at another moment of the shutter, under another point of the lamp and of the sky.
// The average has real depth of field, motion blur, soft shadows and dark corners.
import * as THREE from "three";

export const W = 1920, H = 1080, FPS = 30;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const ramp = (t, at, long) => clamp((t - at) / long);
export const E = { // eases by role
  in: (x) => x * x * x, out: (x) => 1 - (1 - x) ** 3, land: (x) => 1 - (1 - x) ** 5,
  io: (x) => x * x * x * (x * (6 * x - 15) + 10),
};
export const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Monotone cubic through [time, value] keys: smooth, no overshoot, at rest at both ends. */
export function through(keys) {
  const n = keys.length, m = new Array(n).fill(0), d = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const h0 = keys[i][0] - keys[i - 1][0], h1 = keys[i + 1][0] - keys[i][0], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (t > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], s = (t - keys[i][0]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * keys[i][1] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * keys[i + 1][1] + (s3 - s2) * h * m[i + 1];
  };
}

/**
 * A camera path. Each key is [time, { at: [x,y,z], px, az, el, fov, f }]:
 * `px` is how many pixels one unit fills at the point looked at, so framing survives a lens change;
 * `f` is the lens opening in units (0 = all sharp); `focus` moves the sharp plane from `at`.
 */
export function path(keys) {
  const full = []; let last = { roll: 0, f: 0, focus: 0 };
  for (const [t, k] of keys) full.push([t, (last = { ...last, ...k })]);
  const one = (get) => through(full.map(([t, k]) => [t, get(k)]));
  const x = one((k) => k.at[0]), y = one((k) => k.at[1]), z = one((k) => k.at[2]), px = one((k) => Math.log(k.px)), fov = one((k) => Math.log(k.fov));
  const az = one((k) => k.az), el = one((k) => k.el), roll = one((k) => k.roll), f = one((k) => k.f), focus = one((k) => k.focus);
  return (t) => ({ at: [x(t), y(t), z(t)], px: Math.exp(px(t)), fov: Math.exp(fov(t)), az: az(t), el: el(t), roll: roll(t), f: f(t), focus: focus(t) });
}

const RAD = Math.PI / 180, V = (a) => new THREE.Vector3(...a);
/** Turn a camera description into a position and a frame of reference. */
export function pose(c) {
  const a = c.az * RAD, e = c.el * RAD, dist = H / (2 * c.px * Math.tan((c.fov * RAD) / 2));
  const back = new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
  let right = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), up = new THREE.Vector3().crossVectors(back, right);
  if (c.roll) { const q = new THREE.Quaternion().setFromAxisAngle(back, c.roll * RAD); right.applyQuaternion(q); up.applyQuaternion(q); }
  return { eye: V(c.at).addScaledVector(back, dist), right, up, back, dist };
}
/** Where a point of the world lands on the frame, in pixels. */
export function project(c, p) {
  const { eye, right, up, back } = pose(c), v = V(p).sub(eye), depth = -v.dot(back), k = H / 2 / Math.tan((c.fov * RAD) / 2) / depth;
  return [W / 2 + v.dot(right) * k, H / 2 - v.dot(up) * k];
}

const FULL = "varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }";
export class Engine {
  constructor(canvas) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }));
    r.setPixelRatio(1); r.setSize(W, H, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.autoClear = false;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0xffffff, 100, 400);
    this.cam = new THREE.PerspectiveCamera(35, W / H, 0.1, 2000); this.cam.matrixAutoUpdate = false;
    const lamp = () => { const l = new THREE.DirectionalLight(0xffffff, 1); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.03; this.scene.add(l, l.target); return l; };
    this.key = lamp(); this.sky = lamp(); this.sky.shadow.mapSize.set(1024, 1024); this.key.shadow.radius = 1.5; this.sky.shadow.radius = 3;
    this.fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.2); this.scene.add(this.fill);
    const rt = (type, depth) => new THREE.WebGLRenderTarget(W, H, { type, depthBuffer: depth, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const wide = r.extensions.has("EXT_float_blend") && r.extensions.has("EXT_color_buffer_float") ? THREE.FloatType : THREE.HalfFloatType;
    this.one = rt(THREE.HalfFloatType, true); this.sum = rt(wide, false);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.flat = new THREE.Camera();
    this.add = new THREE.ShaderMaterial({ uniforms: { a: { value: this.one.texture }, w: { value: 1 } }, vertexShader: FULL, fragmentShader: "varying vec2 u; uniform sampler2D a; uniform float w; void main(){ gl_FragColor = vec4(min(texture2D(a, u).rgb, 8.) * w, w); }", blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false });
    this.look = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: FULL,
      uniforms: { a: { value: this.sum.texture }, frame: { value: 0 }, exposure: { value: 1 }, warm: { value: 0 }, vignette: { value: 0.1 } },
      fragmentShader: `varying vec2 u; uniform sampler2D a; uniform float frame, exposure, warm, vignette;
        // Khronos PBR Neutral: keeps painted colours as they are, and only rolls off the brightest.
        vec3 tone(vec3 c){ float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < .76) return c; float d = .24, n = 1. - d * d / (p + d - .76); c *= n / p; float g = 1. - 1. / (.15 * (p - n) + 1.); return mix(c, vec3(n), g); }
        float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        void main(){
          vec3 c = texture2D(a, u).rgb * exposure; vec2 d = (u - .5) * vec2(1.25, 1.); c *= 1. - vignette * smoothstep(.18, .62, dot(d, d) * 1.6);
          c = tone(c); float l = dot(c, vec3(.2126, .7152, .0722));
          c = mix(c, c * vec3(.97, .99, 1.04), (1. - smoothstep(0., .45, l)) * .5); c = mix(c, c * vec3(1.05, 1.0, .92), warm * smoothstep(.1, .9, l));
          c = mix(vec3(l), c, .98);
          c = mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
          float n = h(gl_FragCoord.xy + frame * 17.) + h(gl_FragCoord.xy + frame * 31. + 91.) - 1.; c += n * .016 * (1. - .5 * l);
          gl_FragColor = vec4(c, 1.); }` });
  }

  /** `shot(t)` moves the world to time t and returns its camera and light. */
  frame(shot, t, samples, shutter = 0.5) {
    const { r, cam, key, sky, scene } = this, g = 1.0815, // solves x^9 = x + 1: an even spread in 8 dimensions
      q = (i, d) => (0.5 + (i + 1) * g ** -(d + 1)) % 1;
    r.setRenderTarget(this.sum); r.setClearColor(0, 0); r.clear();
    let s;
    for (let i = 0; i < samples; i++) {
      s = shot(samples > 1 ? t + (((i + 0.5) / samples - 0.5) * shutter) / FPS : t);
      const c = s.cam, { eye, right, up, back, dist } = pose(c), j = (i * 7) % samples; // the shutter runs in order; the lens and lamps do not
      const lr = Math.sqrt(q(j, 0)) * c.f, la = q(j, 1) * Math.PI * 2, dx = samples > 1 ? lr * Math.cos(la) : 0, dy = samples > 1 ? lr * Math.sin(la) : 0, F = dist + c.focus;
      cam.fov = c.fov; cam.near = Math.max(0.05, dist * 0.02); cam.far = dist + 900; cam.updateProjectionMatrix();
      const m = cam.projectionMatrix.elements; m[8] -= (m[0] * dx) / F + ((q(j, 2) - 0.5) * 2) / W; m[9] -= (m[5] * dy) / F + ((q(j, 3) - 0.5) * 2) / H; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      cam.matrix.makeBasis(right, up, back).setPosition(eye.clone().addScaledVector(right, dx).addScaledVector(up, dy)); cam.matrixWorldNeedsUpdate = true;
      const box = s.box || { at: c.at, size: 30 };
      const aim = (l, dir, size) => { l.target.position.set(...box.at); l.position.set(...box.at).addScaledVector(dir, box.size * 3); const k = l.shadow.camera; k.left = k.bottom = -size; k.right = k.top = size; k.near = box.size * 0.2; k.far = box.size * 6; k.updateProjectionMatrix(); };
      const ka = (s.key.az + (q(j, 4) - 0.5) * s.key.soft) * RAD, ke = (s.key.el + (q(j, 5) - 0.5) * s.key.soft) * RAD;
      key.color.set(s.key.color); key.intensity = s.key.power; aim(key, new THREE.Vector3(Math.cos(ke) * Math.sin(ka), Math.sin(ke), Math.cos(ke) * Math.cos(ka)), box.size);
      const y = 0.12 + 0.88 * ((j + 0.5) / samples), sa = j * 2.39996 + 0.7, side = Math.cos(sa - 2.2) * 0.5 + 0.5;
      sky.color.set(s.sky.cool).lerp(new THREE.Color(s.sky.warm), side); sky.intensity = s.sky.power; aim(sky, new THREE.Vector3(Math.sqrt(1 - y * y) * Math.sin(sa), y, Math.sqrt(1 - y * y) * Math.cos(sa)), box.size * 1.3);
      this.fill.color.set(s.sky.cool); this.fill.groundColor.set(s.bounce || s.back); this.fill.intensity = s.fill ?? 0.35;
      scene.fog.color.set(s.back); const far = Math.max(0, dist - 60); scene.fog.near = far + (s.fog?.[0] ?? 80); scene.fog.far = far + (s.fog?.[1] ?? 260); // the haze belongs to the room, not to a long lens
      r.setRenderTarget(this.one); r.setClearColor(s.back, 1); r.clear(); r.render(scene, cam);
      this.quad.material = this.add; this.add.uniforms.w.value = 1 / samples; r.setRenderTarget(this.sum); r.render(this.quad, this.flat);
    }
    const u = this.look.uniforms; u.frame.value = Math.round(t * FPS) % 997; u.exposure.value = s.exposure ?? 1.12; u.warm.value = s.warm ?? 0; u.vignette.value = s.vignette ?? 0.12;
    this.quad.material = this.look; r.setRenderTarget(null); r.render(this.quad, this.flat);
    return s;
  }
}
