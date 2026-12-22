// The things on the page: painted blocks, cut numerals, pieces, boards, a phone, sheets of paper.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import GLYPHS from "../assets/glyphs.js";
import { clamp, E, hash } from "./engine.js";

export const INK = { karo: "#2b388f", school: "#d9940f", wait: "#c8324a", beech: "#d8b384", bone: "#f3ead9", dark: "#1c2350", paper: "#eef2f7" };
const cache = new Map(), once = (k, make) => { if (!cache.has(k)) cache.set(k, make()); return cache.get(k); };
export const loading = [];

function canvas(w, h, draw, { srgb = true, repeat } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
/** Long, faint streaks: brushed paint over wood. */
const grain = () => once("grain", () => canvas(1024, 256, (g, w, h) => {
  g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { const v = hash(i), x = hash(i + 1e3) * w, y = hash(i + 2e3) * h, l = 80 + hash(i + 3e3) * 700; g.strokeStyle = `rgba(${v > 0.5 ? "0,0,0" : "255,255,255"},${0.02 + hash(i + 4e3) * 0.07})`; g.lineWidth = 0.6 + hash(i + 5e3) * 1.8; for (const s of [0, -w]) { g.beginPath(); g.moveTo(x + s, y); g.bezierCurveTo(x + s + l / 3, y + 3, x + s + l / 1.5, y - 3, x + s + l, y); g.stroke(); } }
}, { repeat: [1, 1] }));
export const paint = (colour, rough = 0.55) => once(`p${colour}${rough}`, () => new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: 0, map: grain(), bumpMap: grain(), bumpScale: 0.6 }));

export function box(w, h, d, colour, round = 0.04) {
  const geo = new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2.2, h / 2.2, d / 2.2)), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Math.max(0.2, w / 6) + hash(w * 9.7) * 3);
  const m = new THREE.Mesh(geo, paint(colour)); m.castShadow = m.receiveShadow = true; return m;
}

/** Squared exercise-book paper. One square is one second, along x. */
export function page({ cell = 1, heavy = 10, x0 = 0, size = 600, tint = "#eef2f7", rule = "#8fb0d6", margin } = {}) {
  const g = new THREE.Group(), S = 2048, n = heavy;
  const map = canvas(S, S, (c) => {
    c.fillStyle = tint; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${hash(i) > 0.5 ? "90,110,150" : "255,255,255"},${hash(i + 9e4) * 0.09})`; c.fillRect(hash(i + 1e4) * S, hash(i + 2e4) * S, 1 + hash(i + 3e4) * 9, 1 + hash(i + 4e4) * 2); }
    c.fillStyle = rule; for (let i = 0; i < n; i++) { const at = Math.round((i * S) / n), w = i ? 7 : 15; c.globalAlpha = i ? 0.62 : 0.95; c.fillRect(at - w / 2, 0, w, S); if (!i) c.fillRect(S - w / 2, 0, w, S); c.globalAlpha = 0.62; c.fillRect(0, at - 3.5, S, 7); if (!i) c.fillRect(0, S - 3.5, S, 7); }
  }, { repeat: [size / (cell * heavy), size / (cell * heavy)] });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map, roughness: 0.96 })); m.rotation.x = -Math.PI / 2; m.position.x = x0; m.receiveShadow = true; g.add(m);
  if (margin !== undefined) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.09 * cell, size), new THREE.MeshStandardMaterial({ color: "#e4788a", roughness: 0.95 })); l.rotation.x = -Math.PI / 2; l.position.set(margin, 0.004, 0); l.receiveShadow = true; g.add(l); }
  return g;
}

/** Words cut out of wood. Origin: left end of the baseline; they stand up and face +z. */
export function cut(text, size, depth, colour, { bevel = 0.012, track = 0 } = {}) {
  const k = size / GLYPHS.cap, shapes = []; let x = 0;
  for (const ch of text) {
    const [adv, ops] = GLYPHS.glyphs[ch] || GLYPHS.glyphs[" "], p = new THREE.ShapePath(), X = (q) => (x + q[0]) * k, Y = (q) => q[1] * k;
    for (const [op, a] of ops) {
      if (op === "moveTo") p.moveTo(X(a[0]), Y(a[0])); else if (op === "lineTo") p.lineTo(X(a[0]), Y(a[0]));
      else if (op === "curveTo") p.bezierCurveTo(X(a[0]), Y(a[0]), X(a[1]), Y(a[1]), X(a[2]), Y(a[2]));
      else if (op === "qCurveTo") for (let i = 0; i < a.length - 1; i++) { const c = a[i], n = a[i + 1], e = i === a.length - 2 ? n : [(c[0] + n[0]) / 2, (c[1] + n[1]) / 2]; p.quadraticCurveTo(X(c), Y(c), X(e), Y(e)); }
    }
    shapes.push(...p.toShapes(false)); x += adv + track;
  }
  const geo = new THREE.ExtrudeGeometry(shapes, { depth, curveSegments: 10, bevelEnabled: true, bevelSize: size * bevel, bevelThickness: size * bevel, bevelSegments: 2 }); geo.translate(0, 0, -depth / 2);
  const m = new THREE.Mesh(geo, once(`cut${colour}`, () => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6 }))); m.castShadow = m.receiveShadow = true; m.userData.wide = x * k; return m;
}

/** A turned wooden piece with a beech head. Red: the parent. Navy and ochre: the two agents. */
export function piece(colour, tall = 1.6) {
  const g = new THREE.Group(), s = tall / 1.6, pts = [[0, 0], [0.4, 0], [0.42, 0.03], [0.42, 0.1], [0.38, 0.15], [0.3, 0.45], [0.21, 0.85], [0.19, 0.98], [0.25, 1.02], [0.25, 1.06], [0.14, 1.1], [0, 1.1]].map(([x, y]) => new THREE.Vector2(x * s, y * s));
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), paint(colour, 0.45)), head = new THREE.Mesh(new THREE.SphereGeometry(0.29 * s, 48, 32), paint(INK.beech, 0.6)); head.position.y = 1.32 * s;
  for (const m of [body, head]) { m.castShadow = m.receiveShadow = true; g.add(m); } return g;
}

export function picture(src, crop) {
  const t = new THREE.Texture(); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  const img = new Image(); loading.push(new Promise((ok, no) => { img.onload = () => { t.image = img; t.needsUpdate = true; ok(); }; img.onerror = () => no(new Error(`no picture: ${src}`)); })); img.src = src;
  if (crop) { t.offset.set(crop[0], crop[1]); t.repeat.set(crop[2], crop[3]); } return t;
}
const screen = (w, h, map, light) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(light, light, light), fog: false }));
/** A website, standing up. Its front is an unedited picture of the real page. */
export function board(src, w, h, crop, foot = INK.beech) {
  const g = new THREE.Group(), slab = box(w + 0.24, h + 0.24, 0.22, INK.bone, 0.08); slab.position.y = h / 2 + 0.3; g.add(slab);
  const s = screen(w, h, picture(src, crop), 0.86); s.position.set(0, h / 2 + 0.3, 0.114); g.add(s);
  for (const x of [-w * 0.36, w * 0.36]) { const f = box(0.34, 0.34, 1.5, foot, 0.05); f.position.set(x, 0.17, 0); g.add(f); } return g;
}
export function phone(src, w, h, light = 0.9) {
  const g = new THREE.Group(), b = new THREE.Mesh(new RoundedBoxGeometry(w + 0.16, h + 0.44, 0.16, 5, 0.075), new THREE.MeshStandardMaterial({ color: "#20232e", roughness: 0.35 })); b.castShadow = true; g.add(b);
  const s = screen(w, h, picture(src), light); s.position.z = 0.0815; g.add(s); g.userData.screen = { w, h }; return g;
}
/** A sheet with a slight curl; `draw(ctx, w, h)` prints it. */
export function sheet(w, h, draw, { curl = 0.05, px = 1024 } = {}) {
  const geo = new THREE.PlaneGeometry(w, h, 40, 40), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w, y = p.getY(i) / h; p.setZ(i, curl * (Math.max(0, x + y - 0.35) ** 2 * 3 + Math.max(0, -x - y - 0.55) ** 2 * 2) + 0.012); } geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: canvas(px, Math.round((px * h) / w), draw), roughness: 0.92, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; return m;
}
/** Words printed flat on the page. */
export function print(text, size, colour, font = "700 200px Barlow", align = "left") {
  const probe = document.createElement("canvas").getContext("2d"); probe.font = font; const px = Number(font.match(/(\d+)px/)[1]), wide = Math.ceil(probe.measureText(text).width) + 20, k = size / px;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wide * k, px * 1.4 * k), new THREE.MeshStandardMaterial({ map: canvas(wide, Math.round(px * 1.4), (c) => { c.font = font; c.fillStyle = colour; c.textBaseline = "middle"; c.fillText(text, 10, px * 0.72); }), transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.receiveShadow = true;
  m.userData.wide = wide * k; m.geometry.translate(align === "left" ? (wide * k) / 2 : align === "right" ? (-wide * k) / 2 : 0, 0, 0); return m;
}

/** The spans of one chat as blocks: x is time, z is the row in Sentry's list. */
export function blocks(rows, { pitch, thick, label = 0, thin = 0.06, inset = () => 0 }) {
  return rows.map((r, i) => {
    const w = Math.max(r.seconds, thin * (thick / 0.47)), m = box(w, thick, thick, INK[r.site], thick * 0.085); m.position.set(r.from + w / 2, thick / 2, i * pitch); m.userData = { ...r, w, i };
    if (label) { const p = print(r.label, label, r.site === "school" ? "#3a2500" : "#fff6e6"); if (p.userData.wide < w - thick * 0.5) { p.position.set(-w / 2 + thick * 0.35 + inset(r), 0, thick / 2 + 0.004); m.add(p); } } return m;
  });
}
/** Drop a thing onto the page so that it lands at time `at`. */
export function drop(m, rest, t, at, high = 2.6, long = 0.28) {
  const k = clamp((t - (at - long)) / long), after = t - at; m.visible = t > at - long;
  m.position.y = rest + high * (1 - E.in(k)) + (after > 0 ? high * 0.018 * Math.exp(-13 * after) * Math.abs(Math.sin(after * 26)) : 0);
}
