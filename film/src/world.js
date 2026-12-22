// The film: one page of squared paper, one square a second. Times are seconds from each scene's start.
import * as THREE from "three";
import DATA from "../assets/data.js";
import PLAN from "../assets/plan.js";
import { clamp, E, Engine, hash, mix, path, pose, project, ramp } from "./engine.js";
import { blocks, board, box, cut, drop, INK, loading, page, phone, piece, print, sheet } from "./parts.js";
import { bracket, count, mark, real, ring, say, under } from "./overlay.js";

const TAG = (from, to, right = false) => ({ x: right ? 1830 : 90, y: 90, size: 46, colour: "#ffffff", tag: true, align: right ? "right" : "left", from, to });
const V = (x) => x + 0.35; // the voice starts 0.35 s into a scene
export const HITS = []; let scene = "";
const hit = (t, kind, gain = 1) => HITS.push({ scene, t, kind, gain });
const engine = new Engine(document.getElementById("room")), at = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.y = (ry * Math.PI) / 180; return m; };
const room = (...things) => { const g = new THREE.Group(); g.visible = false; for (const m of things) g.add(m); engine.scene.add(g); return g; };

const MORNING = { key: { az: -52, el: 46, soft: 9, color: "#ffe6c8", power: 2.7 }, sky: { cool: "#cfdfff", warm: "#fff0dc", power: 2.1 }, back: "#dde6f0", warm: 0.35, fill: 0.3 };
const NOON = { key: { az: -30, el: 52, soft: 7, color: "#fff4e2", power: 2.5 }, sky: { cool: "#d6e4ff", warm: "#ffffff", power: 2.3 }, back: "#e3eaf3", warm: 0.1, fill: 0.3 };
const EVENING = { key: { az: -64, el: 15, soft: 6, color: "#ff9d52", power: 4.2 }, sky: { cool: "#8fa6de", warm: "#ffcfa6", power: 1.8 }, back: "#e9b58c", warm: 0.6, fill: 0.25 };
const blend = (a, b, k) => { const c = (x, y) => `#${new THREE.Color(x).lerp(new THREE.Color(y), k).getHexString()}`; return { key: { az: mix(a.key.az, b.key.az, k), el: mix(a.key.el, b.key.el, k), soft: mix(a.key.soft, b.key.soft, k), color: c(a.key.color, b.key.color), power: mix(a.key.power, b.key.power, k) }, sky: { cool: c(a.sky.cool, b.sky.cool), warm: c(a.sky.warm, b.sky.warm), power: mix(a.sky.power, b.sky.power, k) }, back: c(a.back, b.back), warm: mix(a.warm, b.warm, k), fill: mix(a.fill, b.fill, k) }; };

// ---- the long wait, drawn at the shape Sentry draws it: 7.14 px a second, 24.03 px a row ----
const BIG = { pitch: 3.37, thick: 2.38 }, WAIT = 11, zw = WAIT * BIG.pitch, hang = blocks(DATA.hang.rows, { ...BIG, label: 1.05, inset: (r) => (r.seconds > 60 && r.site !== "wait" ? 14.6 - r.from : 0) });
const long = room(page({ margin: 0 }), ...hang);
const floor = new THREE.Group(); for (let s = 10; s <= 100; s += 10) { const p = print(`${s} s`, 1.5, "#5f7fb4"); p.rotation.x = -Math.PI / 2; p.position.set(s + 0.3, 0.01, zw + 3.4); floor.add(p); }
long.add(floor); const at20 = floor.children[1]; // gives way to the red label beside it
const span = new THREE.Group(); { const z = zw + 1.95; for (const [x, w, d] of [[(14.44 + 100.01) / 2, 85.57, 0.16], [14.44, 0.16, 1], [100.01, 0.16, 1]]) { const b = box(w, 0.05, d, INK.wait, 0.02); b.position.set(x, 0.025, z); span.add(b); } const p = print("from 14.4 s", 1.5, INK.wait); p.rotation.x = -Math.PI / 2; p.position.set(14.6, 0.01, zw + 3.4); span.add(p); long.add(span); }
const parent = at(piece(INK.wait, 4.6), 103.4, 0, zw), n85 = at(cut("85 s", 5.4, 1.5, INK.bone), 27, BIG.thick + 0.06, zw), card2 = at(board("assets/shots/second-card-before.png", 12.4, 6.16, [834 / 1262, 1 - 616 / 804, 346 / 1262, 172 / 804]), 109, 0, zw); long.add(parent, n85, card2);

/** From the old release's chat to the new one's, on the same slow page: the real lengths of both. */
const SAME = [[0, "chat turn"], [1, "agent karo_desk"], [7, "tausi_ridge"], [9, "fetch the school's agent"], [10, "hidden page"]].map(([i, l]) => [hang[i], DATA.fixed.rows.find((r) => r.label === l)]);
function shrink(k) { hang[9].children.forEach((c) => (c.visible = k === 0)); for (const [m, to] of SAME) { const w = mix(m.userData.w, to.seconds, k); m.scale.x = w / m.userData.w; m.position.x = mix(m.userData.from, to.from, k) + w / 2; m.children.forEach((c) => c.scale.set(1 / m.scale.x, 1, 1)); } }

// ---- the desk: a letter, a phone, two websites and the way between them ----
const letterSheet = sheet(6.4, 9, (c, w, h) => {
  c.fillStyle = "#fdfcf8"; c.fillRect(0, 0, w, h); c.fillStyle = "#6b1f3a"; c.fillRect(0, 0, w, 20); c.textAlign = "center"; c.fillStyle = "#3b1a28"; c.font = "700 50px Georgia"; c.fillText("Tausi Ridge Senior School", w / 2, 110); c.font = "italic 30px Georgia"; c.fillText("Category A boarding (fictional school)", w / 2, 156); c.fillRect(80, 186, w - 160, 3);
  c.textAlign = "left"; c.fillStyle = "#222"; c.font = "700 38px Georgia"; c.fillText("Grade 10 admission, January 2027", 80, 256); c.font = "30px Georgia"; c.fillText("Fee structure, per year (KES)", 80, 312);
  const rows = [["Boarding Equipment & Stores (B.E.S)", 30385], ["Electricity, Water & Conservancy", 9000], ["Personal Emoluments (BOM staff)", 8500], ["Administration", 2871], ["R.M.I", 2000], ["Activity", 798], ["Remedial classes", 4000], ["Development levy", 5000], ["Lab & exam fee", 1500], ["Motivation & prize-giving", 1200]];
  rows.forEach(([a, b], i) => { const y = 380 + i * 66; c.font = "31px Georgia"; c.fillStyle = "#222"; c.fillText(a, 80, y); c.textAlign = "right"; c.fillText(b.toLocaleString("en"), w - 80, y); c.textAlign = "left"; c.fillStyle = "#ccc3b4"; c.fillRect(80, y + 18, w - 160, 2); });
  c.fillStyle = "#222"; c.font = "700 38px Georgia"; c.fillText("Total", 80, 1068); c.textAlign = "right"; c.fillText("65,254", w - 80, 1068); c.textAlign = "left"; c.font = "italic 28px Georgia"; c.fillText("Pay into the account given below.", 80, 1150);
}, { curl: 0.5 });
const WEB = [0, 0, 0.982, 1], karo = at(board("assets/pages/karo.png", 14.7, 10, WEB), 34, 0, 0), tausi = at(board("assets/pages/tausi.png", 14.7, 10, WEB), 63, 0, 0);
const wayA = box(11, 0.4, 1.3, INK.karo, 0.08), wayB = box(11, 0.4, 1.3, INK.school, 0.08), agentK = piece(INK.karo, 3.4), agentS = at(piece(INK.school, 3.4), 62.6, 0, 3.6), mother = at(piece(INK.wait, 3), 1.9, 0, 2.6), slip = sheet(1.5, 2.1, (c, w, h) => { c.fillStyle = "#fdfcf8"; c.fillRect(0, 0, w, h); c.fillStyle = "#6b1f3a"; c.fillRect(0, 0, w, 40); c.fillStyle = "#555"; for (let i = 0; i < 12; i++) c.fillRect(90, 160 + i * 95, w - 180 - hash(i) * 260, 22); }, { curl: 0.1, px: 512 });
const pocket = at(phone("assets/shots/card-before.png", 5, 7), 9.6, 3.9, 0), desk = room(page({ margin: -8 }), letterSheet, mother, pocket, karo, tausi, wayA, wayB, agentK, agentS, slip);
letterSheet.rotation.set(-Math.PI / 2, 0, 0.12);
const ask = cut("Is it real?", 1.15, 0.4, INK.wait, { track: 20 }); at(ask, 59.3 - ask.userData.wide / 2, 0, 7.5); desk.add(ask);

// ---- one chat, 29 blocks, at the shape of Sentry's page: 36.26 px a second, 24.03 px a row ----
const ONE = { pitch: 24.03 / 36.26, thick: 17 / 36.26 }, whole = blocks(DATA.whole.rows, ONE), ticks = new THREE.Group(), trace = room(page({ margin: 0 }), ...whole, ticks);
for (let s = 0; s <= 20; s += 5) { const p = print(`${s} s`, 0.5, "#5f7fb4"); p.rotation.x = -Math.PI / 2; p.position.set(s + 0.12, 0.01, -1.05); ticks.add(p); }
const TRACE_AT = whole.map((m) => 0.55 + 4.3 * (m.userData.from / DATA.whole.total) + m.userData.i * 0.006);

// ---- twelve chats. Each lane shows a chat's own steps in order; the chat itself is the roof ----
const steps = (rows) => rows.filter((r, i) => { const up = (() => { for (let j = i - 1; j >= 0; j--) if (rows[j].depth === r.depth - 1) return rows[j]; })(), open = (q) => q && (q.label === "tausi_ridge" || (q.label.startsWith("fetch") && DEEP)); const base = rows[0].op === "ui.chat.turn" ? 2 : 0; return !(open(r) && rows[i + 1]?.depth === r.depth + 1) && (r.depth === base || (r.depth > base && open(up) && (r.depth === base + 1 || up.label.startsWith("fetch")))); });
let DEEP = false;
function lanes(list, T = 0.95, gap = 2.6) {
  const g = room(page({ margin: 0 })), all = list.map((c, i) => {
    const row = steps(c.rows).map((r) => { const w = Math.max(r.seconds, 0.09), m = box(w, T, T, INK[r.site], 0.07); m.position.set(r.from + w / 2, T / 2, i * gap); m.userData = { ...r, w }; g.add(m); return m; });
    const roof = c.done ? box(c.total, T * 0.7, T * 1.25, INK.karo, 0.08) : null; if (roof) { roof.position.set(c.total / 2, T + T * 0.35, i * gap); g.add(roof); } return { c, row, roof, z: i * gap };
  });
  for (let s = 10; s <= 40; s += 10) { const p = print(`${s} s`, 0.9, "#5f7fb4"); p.rotation.x = -Math.PI / 2; p.position.set(s + 0.2, 0.01, list.length * gap - 0.4); g.add(p); }
  return { g, all, T };
}
const L1 = lanes(DATA.before), L2 = lanes(DATA.after), CORNER = [37, 0, 5], nine = at(cut("9 of 12", 3.2, 1, INK.karo, { track: 34 }), ...CORNER), twelve = at(cut("12 of 12", 3.2, 1, INK.karo, { track: 34 }), ...CORNER); L1.g.add(nine); L2.g.add(twelve);
const LOST = DATA.before.findIndex((c) => c.id === DATA.loose.id);

// ---- tokens: one disc is the 252 tokens the card promised; one square of the wall is 1,000 ----
const DISC = 0.252;
function tower(tokens, colour, x, r = 1.5) { const n = tokens / 252, g = new THREE.Group(); g.position.set(x, 0, 0); for (let i = 0; i < Math.ceil(n); i++) { const h = DISC * Math.min(1, n - i), m = disc(r, h, colour); m.position.set((hash(i * 3.3 + x) - 0.5) * 0.09, i * DISC, (hash(i * 5.1 + x) - 0.5) * 0.09); m.rotation.y = hash(i) * 6; g.add(m); } return g; }
function disc(r, h, colour) { const b = Math.min(0.045, h / 3), pts = [[0, 0], [r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h]].map(([x, y]) => new THREE.Vector2(x, y)), m = new THREE.Mesh(new THREE.LatheGeometry(pts, 72).toNonIndexed(), box(1, 1, 1, colour).material); m.geometry.computeVertexNormals(); m.castShadow = m.receiveShadow = true; return m; }
function wall(g, right = 1) { const w = page({}); w.rotation.x = Math.PI / 2; w.position.z = -2.6; g.add(w); for (const k of [5, 10, 15]) { const p = print(`${k},000`, 0.62, "#5f7fb4", "700 200px Barlow", right > 0 ? "left" : "right"); p.position.set(right * 9.3, k + 0.42, -2.58); g.add(p); } }
const money = room(page({})); wall(money, -1);
const promised = disc(1.5, DISC, INK.karo); promised.position.set(-4.6, 0, 0); const spent = tower(12686, INK.school, 1.6), n252 = at(cut("252", 0.85, 0.34, INK.karo), -6.6, DISC, 0.2), n12k = at(cut("12,686", 1.4, 0.5, INK.school), -8.1, 11.35, -2.3); n12k.add(at(cut("tokens", 0.8, 0.3, INK.school), 0.05, -1.45, 0)); const pocket3 = at(phone("assets/shots/card-before.png", 2.5, 3.5), -1.55, 1.98, 0.9); money.add(promised, spent, n252, n12k, pocket3);
const pair = room(page({})); wall(pair, -1); pair.add(tower(12725, INK.school, -2.7), tower(6465, INK.school, 3.3), at(cut("12,725", 1.05, 0.4, INK.school), -4.9, 13.75, -2.3), at(cut("6,465", 1.05, 0.4, INK.school), 1.5, 7.5, -2.3), at(cut("before", 0.95, 0.3, INK.karo), -4.75, 0, 2.2), at(cut("after", 0.95, 0.3, INK.karo), 1.95, 0, 2.2));
const gate = room(page({})); wall(gate, 1); const used = tower(9601, INK.school, 2.6), bar = new THREE.Group(); { const top = box(5.6, 0.5, 0.9, INK.karo, 0.06); top.position.y = 15.25; bar.add(top); for (const x of [-2.55, 2.55]) { const l = box(0.5, 15, 0.9, INK.karo, 0.06); l.position.set(x, 7.5, 0); bar.add(l); } bar.position.x = 2.6; } const n15 = cut("limit 15,000", 0.95, 0.4, INK.karo), n96 = cut("9,601", 0.95, 0.4, INK.school), pocket2 = at(phone("assets/shots/card-after.png", 4.4, 6.16), -4.2, 3.5, 6.5); at(n15, 2.6 - n15.userData.wide / 2, 15.85, 0); at(n96, 2.6 - n96.userData.wide / 2, 10.15, 0); gate.add(used, bar, n15, n96, pocket2);

// ---- the school's reply, and the sentence that asked for it ----
const reply = room(page({})), said = sheet(30, 8.4, (c, w, h) => { c.fillStyle = "#fdfcf8"; c.fillRect(0, 0, w, h); const s = 158; c.fillStyle = "#23262f"; c.textBaseline = "alphabetic"; let x = 190; const put = (font, text, y) => { c.font = font; c.fillText(text, x, y); x += c.measureText(text).width; }; put(`700 ${s}px Georgia`, "Official payment account:", 330); put(`${s}px Georgia`, " Tausi Ridge", 330); x = 190; put(`${s}px Georgia`, "Senior School Boarding Account, Mfano", 580); x = 190; put(`${s}px Georgia`, "Bank (fictional), Ridge Road branch,", 830); x = 190; put(`${s}px Georgia`, "account number", 1075); }, { curl: 0, px: 4096 });
said.rotation.x = -Math.PI / 2; const tape = new THREE.Group(); { const b = box(7.4, 0.12, 1.5, "#22252f", 0.05); b.position.y = 0.06; const p = print("[account]", 1.18, "#ffffff"); p.rotation.x = -Math.PI / 2; p.position.set(-p.userData.wide / 2, 0.125, 0); tape.add(b, p); } reply.add(said, tape);
const asked = sheet(27, 7, (c, w, h) => { c.fillStyle = "#fdfcf8"; c.fillRect(0, 0, w, h); c.fillStyle = "#23262f"; c.font = "150px Georgia"; c.fillText("…to verify the admission letter whose codes it", 180, 330); c.fillText("received privately, and to share the school's official", 180, 570); c.fillText("fee structure and payment account.", 180, 810); }, { curl: 0, px: 4096 }); asked.rotation.x = -Math.PI / 2; asked.position.z = 60; reply.add(asked);

// ---- none of twelve; slower; the two waits; the last card ----
const zero = cut("0 account numbers", 1.7, 0.7, INK.karo); const none = room(page({}), at(zero, -zero.userData.wide / 2, 0, 0)), slow = room(page({ margin: 0 }));
[[25.5, 0, "before"], [30.5, 5.4, "after"]].forEach(([s, z, word]) => { const b = box(s, 1.9, 1.9, INK.karo, 0.14); b.position.set(s / 2, 0.95, z); const p = print(word, 1.05, "#fff6e6"); p.position.set(-s / 2 + 0.7, 0, 0.955); b.add(p); slow.add(b, at(cut(`${s.toFixed(1)} s`, 1.9, 0.6, INK.karo, { track: 24 }), s + 1.5, 0, z + 0.4)); });
DEEP = true;
const TALL = 6, two = room(page({ margin: 0 })), rows2 = [DATA.hang, DATA.fixed].map((c, i) => steps(c.rows).map((r) => { const T = TALL, w = Math.max(r.seconds, 0.12), m = box(w, T, T, INK[r.site], 0.16); m.position.set(r.from + w / 2, T / 2, i * 16); m.userData = { ...r, w }; const word = r.site === "wait" && r.seconds > 60 ? "before: waiting for a click" : r.label === "hidden page" && i ? "after" : null; if (word) { const p = print(word, 3.7, "#fff6e6"); p.position.set(-w / 2 + 1.2, 0, T / 2 + 0.005); m.add(p); } two.add(m); return m; })), n30 = at(cut("30 s", 4.6, 1.5, INK.karo), 32.6, 0, 19.5), n100 = at(cut("no answer", 3.2, 1.2, INK.wait), 102, 0, 1); two.add(n30, n100);
for (let s = 10; s <= 100; s += 10) { const p = print(`${s} s`, 2.2, "#5f7fb4"); p.rotation.x = -Math.PI / 2; p.position.set(s + 0.3, 0.01, 6); two.add(p); }
const LINES = [["One trace.", INK.karo], ["Two websites.", INK.school], ["Three bugs.", INK.wait]].map(([w, c]) => cut(w, 1.75, 0.62, c)), last = room(page({}), ...LINES);

const LIGHTS = (at_, size) => ({ box: { at: at_, size } });
const follow = (c, size) => ({ cam: c, box: { at: c.at, size: size || Math.min(75, 1500 / c.px) } });
const cardPlace = (cam, p, w, h, px, py, iw, ih) => { const [x, y] = project(cam, [p.x + (px / iw - 0.5) * w, p.y + (0.5 - py / ih) * h, p.z + 0.09]); return [x, y, (cam.px * w) / iw]; };

/** Each scene: which room is lit, what moves, and what is on the glass. */
const SCENES = {
  hook() {
    const cam = path([[0, { at: [36, 4.1, zw], px: 60, az: -58, el: 7, fov: 46, f: 0.16 }], [2.5, { at: [58, 3.6, zw], px: 58, az: -64, el: 7, fov: 48 }], [4.7, { at: [93, 4.3, zw], px: 55, az: -34, el: 10, fov: 38, f: 0.12 }], [8.9, { at: [48, 0, 19], px: 14.4, az: -19, el: 47, fov: 28, f: 0 }]]);
    const ride = (t) => mix(27, 81, E.io(ramp(t, 0.15, 4.5))); hit(0.02, "low", 0.9); hit(4.65, "clack", 0.7); hit(5.1, "air", 0.5);
    return { room: long, glass: [say("85 s, waiting for a click nobody needed", { x: 120, y: 925, size: 54, from: 0.35, to: 5.2 }), say("One recorded chat. 1 square = 1 second", { x: 1800, y: 925, size: 50, align: "right", from: 6.0, to: 8.75 })], at: (t) => { shrink(0); hang[WAIT].position.y = BIG.thick / 2; span.visible = true; at20.visible = false; floor.visible = t > 6; n85.position.set(ride(t), BIG.thick + 0.06, zw); n85.visible = parent.visible = true; card2.visible = false; return { ...MORNING, key: { ...MORNING.key, az: mix(-14, -40, E.io(ramp(t, 4.7, 3))), el: 40 }, fill: 0.42, ...follow(cam(t)), fog: [70, 260] }; } };
  },
  letter() {
    const cam = path([[0, { at: [-2.6, 0.2, 0.4], px: 92, az: -26, el: 50, fov: 32, f: 0.3 }], [2, { at: [-1.4, 0.6, 0.6], px: 104, az: -14, el: 42 }], [4.6, { at: [9.6, 3.9, 0.08], px: 126, az: 0, el: 0, fov: 26, f: 0.16 }], [6.7, { at: [9.6, 3.9, 0.08], px: 128, az: 0, el: 0 }], [7.7, { at: [36, 5.2, 1.6], px: 64, az: -9, el: 9, fov: 32, f: 0.1 }], [9.9, { at: [60.5, 5.2, 1.6], px: 64, az: 6, el: 9 }], [11.6, { at: [61.5, 5.2, 1.6], px: 68, az: 7, el: 8 }]]);
    hit(0.62, "paper", 1); hit(1.5, "clack", 0.8); hit(6.55, "click", 0.9); hit(6.95, "air", 0.6); hit(9.75, "clack", 0.9);
    return { room: desk, glass: [mark(ring(0, 0, 44, 25, 3), (t) => cardPlace(cam(t), pocket.position, 5, 7, 65.5, 512, 400, 560), { at: 5.85, to: 6.85, long: 0.45, width: 4 }), say("The school, the family and the letter are made up", { x: 120, y: 945, size: 40, from: 1.0, to: 3.5 }), say("A parent asks\nKaro Desk:\nis it real?", { x: 110, y: 420, size: 50, from: 4.75, to: 6.8 }), say("Karo Desk's agent asks the school's agent", { x: 120, y: 965, size: 46, from: 7.75, to: 11.45 })], at: (t) => {
      const k = E.out(ramp(t, 0.05, 0.6)); letterSheet.position.set(mix(-7, -3.2, k), mix(4.2, 0.01, k), mix(-3, 0, k)); letterSheet.rotation.set(-Math.PI / 2 + (1 - k) * 0.7, 0, mix(0.6, 0.12, k)); drop(mother, 0, t, 1.5, 3); slip.visible = ask.visible = false;
      const go = E.io(ramp(t, 7.35, 2.35)), x = mix(40.6, 58.6, go); at(agentK, x, 0.4, 3.6); const a = clamp((x + 1 - 39) / 11), b = clamp((x + 1 - 50) / 11); wayA.scale.x = Math.max(0.001, a); wayA.position.set(39 + 5.5 * a, 0.2, 3.6); wayB.visible = b > 0; wayB.scale.x = Math.max(0.001, b); wayB.position.set(50 + 5.5 * b, 0.2, 3.6);
      return { ...MORNING, ...follow(cam(t), 16), fog: [60, 200] }; } };
  },
  trace() {
    const k = 1.06, x = (1920 - 1461 * k) / 2, y = (1080 - 991 * k) / 2, mx = ((960 - x) / k - 725.3) / 36.26, mz = (((540 - y) / k - 294.5) / 24.03) * ONE.pitch, S = 36.26 * k;
    const cam = path([[0, { at: [2.2, 0.3, 3.4], px: 118, az: -34, el: 24, fov: 36, f: 0.16 }], [2.4, { at: [8.8, 0.2, 7.6], px: 76, az: -22, el: 34, fov: 34, f: 0.12 }], [3.4, { at: [12, 0.2, 9.6], px: 70, az: -9, el: 33, fov: 28, f: 0.06 }], [4.7, { at: [12, 0.2, 9.8], px: 71, az: -8, el: 34, fov: 26, f: 0 }], [5.8, { at: [mx, ONE.thick, mz], px: S, az: 0, el: 90, fov: 5 }], [9, { at: [mx, ONE.thick, mz], px: S, az: 0, el: 90, fov: 5 }]]);
    let lastHit = -1; whole.map((m, i) => TRACE_AT[i]).sort((a, b) => a - b).forEach((t) => { if (t - lastHit > 0.115) { hit(t, "clack", 0.35 + 0.3 * hash(t)); lastHit = t; } }); hit(5.95, "slide", 0.7);
    return { room: trace, glass: [real("assets/shots/sentry-trace.png", 1461, 991, { k, x, y, from: 5.95, to: 9.02, long: 0.85, push: 0.02, about: [0.75, 0.45], marks: [{ d: bracket(1344, 294.5 + 24.03 * 9.6, 294.5 + 24.03 * 23.4), at: 6.95, long: 0.5 }] }), say("Every block is one step that Sentry recorded", { x: 120, y: 925, size: 46, from: 0.25, to: 2.2 }), say("Blue: Karo Desk.  Orange: the school's agent.", { x: 120, y: 925, size: 46, from: 2.3, to: 5.2 }), say("This part\nis the\nschool's agent", { x: 1636, y: 676, size: 32, from: 7.2, to: 9.0 })], at: (t) => { ticks.visible = t < 6.85; whole.forEach((m, i) => drop(m, ONE.thick / 2, t, TRACE_AT[i], 2.4)); return { ...MORNING, ...follow(cam(t), 17), fog: [60, 220] }; } };
  },
  missing() {
    const lane = L1.all[LOST], k = 1.25, w = 1461, h = 460, x = (1920 - w * k) / 2, y = (1080 - h * k) / 2, P = 162.8, pitch = 24.03 / P, thin = 17 / P, z0 = lane.z - 2.5 * pitch, mx = ((960 - x) / k - 730) / P, mz = z0 + (((540 - y) / k - 294.5) / 24.03) * pitch;
    const cam = path([[0, { at: [12, 0, 14.5], px: 40, az: -34, el: 30, fov: 34, f: 0.12 }], [2.6, { at: [16.5, 0, 17.2], px: 34, az: -24, el: 40, fov: 30 }], [5.9, { at: [16.4, 0, 17.2], px: 36, az: -22, el: 41, fov: 30 }], [7.08, { at: [mx, 0.1, mz], px: P * k, az: 0, el: 90, fov: 5, f: 0 }], [11.5, { at: [mx, 0.1, mz], px: P * k, az: 0, el: 90, fov: 5 }]]);
    const done = L1.all.filter((l) => l.roof), order = done.map((l, i) => [l, 2.15 + i * 0.1]); order.forEach(([, t]) => hit(t, "clack", 0.75)); for (let i = 0; i < 12; i++) hit(0.5 + i * 0.13, "tick", 0.5); hit(3.05, "clack", 0.9); hit(7.1, "clack", 1);
    return { room: L1.g, glass: [real("assets/shots/sentry-missing.png", w, h, { k, x, y, from: 7.1, to: 11.42, enter: "cut", zoom: { at: 8.25, long: 1, by: 1.7, on: [440, 330], to: [960, 470] }, marks: [{ d: ring(1352, 73, 48, 21, 4), at: 7.4, width: 4 }, { d: under(66, 330, 283, 5), at: 9.1, long: 0.5, width: 3 }] }), say("3 chats never reached the list", { x: 1800, y: 925, size: 50, align: "right", from: 4.9, to: 6.5 }), say("Six finished steps. The chat itself never arrived.", { x: 120, y: 905, size: 50, from: 8.6, to: 11.3 }), ...L1.all.filter((l) => !l.roof).map((l, i) => mark(ring(0, 0, 100, 44, 20 + i), (t) => { const u = l.row.at(-1).userData, [x0, y0] = project(cam(t), [0, 0.5, l.z]), [x1, y1] = project(cam(t), [u.from + u.w, 0.5, l.z]); return [(x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 150]; }, { at: V(3.9) + i * 0.22, to: 6.05, long: 0.35, width: 6 }))], at: (t) => {
      L1.all.forEach((l, i) => l.row.forEach((m) => { m.scale.set(1, 1, 1); m.position.z = l.z; drop(m, L1.T / 2, t, 0.5 + i * 0.13 + m.userData.from * 0.012, 2.4); }));
      for (const [l, a] of order) { const q = E.out(ramp(t, a - 0.5, 0.5)); l.roof.visible = q > 0; l.roof.position.x = l.c.total / 2 - (1 - q) * 60; } nine.visible = t > 2.8 && t < 5; drop(nine, 0, t, 3.05, 4);
      const s = E.io(ramp(t, 6.25, 0.8)); lane.row.forEach((m, i) => { m.position.z = mix(lane.z, z0 + i * pitch, s); if (s > 0) { const q = mix(1, thin / L1.T, s); m.scale.set(1, q, q); m.position.y = (L1.T * q) / 2; } });
      if (t > 7.6) { nine.visible = false; for (const l of L1.all) { for (const m of l.row) m.visible = false; if (l.roof) l.roof.visible = false; } } // only the paper is left behind the real page
      return { ...NOON, ...follow(cam(t), t < 5 ? 34 : 12), fog: [80, 260] }; } };
  },
  hang() {
    const z10 = 10 * BIG.pitch, head = (t) => 4.43 + 10.01 * E.io(ramp(t, V(8.55), 2.55)) + 85.57 * E.io(ramp(t, V(11.5), 3.7)), k = 1.26, x = (1920 - 1461 * k) / 2, y = (1080 - 600 * k) / 2;
    const cam = path([[0, { at: [20, 2, 6], px: 33, az: -40, el: 24, fov: 36, f: 0.14 }], [2.9, { at: [15, 1.4, 14], px: 30, az: -26, el: 30 }], [5.2, { at: [9.4, 1.2, z10], px: 66, az: -16, el: 26, fov: 30 }], [8.7, { at: [6.6, 1.6, z10 + 1], px: 72, az: -34, el: 16, fov: 36, f: 0.14 }], [11.45, { at: [15.4, 1.8, z10 + 2], px: 72, az: -40, el: 14, fov: 38 }], [12.6, { at: [30, 2.4, zw], px: 58, az: -58, el: 10, fov: 48, f: 0.1 }], [14.6, { at: [86, 2.6, zw], px: 58, az: -58, el: 10, fov: 48 }], [15.9, { at: [109, 3.4, zw + 0.11], px: 90, az: 0, el: 0, fov: 30, f: 0.2 }], [19.2, { at: [109, 3.4, zw + 0.11], px: 92, az: 0, el: 0, fov: 30 }]]);
    hit(2.75, "low", 0.8); hit(V(8.6), "tick", 0.7); hit(V(11.5), "low", 0.8); hit(16.75, "clack", 1);
    return { room: long, glass: [say("Bug 1: the hang", TAG(0.15, 2.7)), say("The page is delayed by 12 s. The app gave up at 10.", { x: 120, y: 925, size: 46, from: 3.9, to: 7.0 }), say("Waiting for a click: 1.43 min, over 85 s", { x: 1800, y: 945, size: 46, align: "right", from: 17.4, to: 19.15 }), say("opening a hidden page", { x: 120, y: 262, size: 46, from: V(8.55), to: V(11.5) }), say("waiting for a click", { x: 120, y: 262, size: 46, from: V(11.5), to: 15.5 }), count((t) => head(t) - 4.43, { x: 120, y: 96, colour: INK.karo, from: V(8.55), to: V(11.5), unit: "s" }), count((t) => Math.max(0, head(t) - 14.44), { x: 120, y: 96, from: V(11.5), to: 15.5, unit: "s" }), mark(ring(0, 0, 156, 18.5, 6), (t) => cardPlace(cam(t), new THREE.Vector3(109, 3.38, zw + 0.02), 12.4, 6.16, 171, 111, 346, 172), { at: 16.0, to: 16.75, long: 0.4, width: 2 }), real("assets/shots/sentry-hang.png", 1461, 600, { k, x, y, from: 16.75, to: 19.22, enter: "cut", zoom: { at: 17.2, long: 0.7, by: 1.55, on: [965, 520], to: [890, 775] }, marks: [{ d: ring(822, 534.5, 62, 17, 7), at: 16.95, long: 0.3 }, { d: ring(1425, 558.5, 32, 16, 8), at: 17.75, long: 0.35 }] }), ...[["hidden page", 804], ["waiting for a click", 851]].map(([w, y]) => say(w, { x: 416, y: y - 21, size: 28, align: "right", pad: "2px 14px 6px", from: 17.95, to: 19.15 }))], at: (t) => {
      shrink(0); const q = E.io(ramp(t, 0.3, 2.45)); hang[0].position.x = DATA.hang.total / 2 - (1 - q) * 130; hang[WAIT].position.y = BIG.thick / 2; n85.visible = parent.visible = false; card2.visible = span.visible = floor.visible = true; at20.visible = false;
      return { ...blend(MORNING, EVENING, E.io(ramp(t, 5, 9)) * 0.75 + 0.25), ...follow(cam(t)), fog: [60, 240] }; } };
  },
  promise() {
    const cam = path([[0, { at: [-2.9, 1.75, 0.9], px: 196, az: 9, el: 9, fov: 32, f: 0.12 }], [1.15, { at: [-2.9, 1.75, 0.9], px: 200, az: 8, el: 9 }], [2.35, { at: [-1.75, 1.42, 0.99], px: 470, az: 3, el: 2, f: 0.1 }], [3.3, { at: [-1.75, 1.42, 0.99], px: 480, az: 2, el: 2, f: 0.1 }], [4.25, { at: [-3.1, 1.7, 0.9], px: 200, az: 5, el: 8, f: 0.12 }], [5.2, { at: [-0.4, 2.4, 0], px: 96, az: 4, el: 6, fov: 38, f: 0.08 }], [6.8, { at: [-1.6, 6.6, 0], px: 71, az: -6, el: 2, fov: 32 }], [7.75, { at: [5.9, 6.3, 0], px: 67, az: 0, el: 3, fov: 24, f: 0 }], [9.7, { at: [5.9, 6.3, 0], px: 67, az: 0, el: 3, fov: 24 }]]);
    const N = spent.children.length, when = spent.children.map((_, i) => 4.75 + 2.1 * (i / N) ** 0.72); hit(0.45, "clack", 0.8); hit(2.4, "scratch", 0.7); hit(3.95, "clack", 0.8); let l = 0; when.forEach((t, i) => { if (t - l > 0.075) { hit(t, "tick", 0.55 + (i / N) * 0.35); l = t; } }); hit(6.95, "low", 0.9); hit(7.2, "slide", 0.6);
    const k = 1.62, y = (1080 - 625 * k) / 2;
    return { room: money, glass: [mark(ring(0, 0, 44, 13, 13), (t) => cardPlace(cam(t), pocket3.position, 2.5, 3.5, 216, 390, 400, 560), { at: 2.35, to: 3.75, long: 0.45, width: 2.6 }), say("Bug 2: the wrong promise", TAG(0.1, 3.65)), say("1 disc = the 252 tokens the card promised", { x: 90, y: 100, size: 42, from: 3.75, to: 6.3 }), real("assets/shots/sentry-promise.png", 551, 625, { k, x: 985, y, from: 7.15, to: 9.72, enter: "side", long: 0.5, marks: [{ d: ring(247, 172.5, 26, 13, 9), at: 7.65, long: 0.3, width: 3 }, { d: ring(253, 567.5, 34, 13, 10), at: 7.95, long: 0.3, width: 3 }] })], at: (t) => {
      drop(promised, 0, t, 0.45, 2); drop(n252, 0, t, 3.95, 2); spent.children.forEach((m, i) => drop(m, i * DISC, t, when[i], 3, 0.22)); drop(n12k, 11.35, t, 6.95, 1.6, 0.24); return { ...NOON, ...follow(cam(t), t < 4.6 ? 7 : 13), fog: [80, 300] }; } };
  },
  mask() {
    const cam = path([[0, { at: [-9.5, 0, -2.2], px: 104, az: -20, el: 40, fov: 30, f: 0.45 }], [4.75, { at: [-5.1, 0, 1.4], px: 101, az: -7, el: 47, fov: 30, f: 0.25 }]]), cam2 = path([[8.75, { at: [0, 0, 60], px: 66, az: 0, el: 74, fov: 26, f: 0.05 }], [12, { at: [0, 0, 60], px: 68, az: 0, el: 77, fov: 26 }]]);
    const k = 1.31, x = (1920 - 1461 * k) / 2, y = (1080 - 726 * k) / 2; hit(2.25, "clack", 1); hit(4.75, "clack", 0.8); hit(8.75, "paper", 0.9); hit(10.4, "scratch", 0.8);
    const pen = document.createElement("canvas").getContext("2d"), wide = (s) => ((pen.font = "150px Georgia"), pen.measureText(s).width);
    const p = (t, px, py) => project(cam2(t), [(px / 4096 - 0.5) * 27, 0.02, 60 + (py / 1062 - 0.5) * 7]), line = (a, b, py) => (t) => { const [x0, y0] = p(t, a, py), [x1] = p(t, b, py); return [x0, y0, (x1 - x0) / 1000]; };
    return { room: reply, glass: [say("Bug 3: the account number", TAG(0.1, 4.7)), real("assets/shots/sentry-mask.png", 1461, 726, { k, x, y, from: 4.75, to: 8.75, enter: "cut", zoom: { at: 5.9, long: 1, by: 1.8, on: [1160, 690], to: [960, 850] }, marks: [{ d: ring(1284, 699, 86, 16, 11), at: 5.3, long: 0.5 }] }), say("[account] is my mask. The model wrote a number here.", { x: 120, y: 982, size: 46, from: 6.4, to: 8.7 }), say("My own instruction to Karo Desk's agent", { x: 120, y: 925, size: 46, from: 8.95, to: 11.9 }), mark(under(0, 1000, 0, 3), line(180 + wide("received privately, "), 180 + wide("received privately, and to share the school's official"), 520), { at: 10.4, to: 12.1, long: 0.45, width: 12 }), mark(under(0, 1000, 0, 4), line(180, 180 + wide("fee structure and payment account"), 760), { at: 10.85, to: 12.1, long: 0.5, width: 9 })], at: (t) => {
      const a = [-15 + (190 / 4096) * 30 + 9.2, 0, -4.2 + (1022 / 1147) * 8.4]; tape.position.set(a[0] + 3.2, 0, a[2]); drop(tape, 0.02, t, 2.25, 2); said.visible = t < 8.7; asked.visible = t >= 8.7; return { ...MORNING, ...follow(t < 8.7 ? cam(t) : cam2(t), 15), fog: [80, 300] }; } };
  },
  fixes() {
    const a = path([[0, { at: [50, 2, 30], px: 18, az: -30, el: 26, fov: 32, f: 0 }], [2.2, { at: [48, 2, 30], px: 18.5, az: -28, el: 28, fov: 32 }], [4.0, { at: [20, 1, 26.5], px: 47, az: -22, el: 37, fov: 32 }], [4.65, { at: [20, 1, 26.5], px: 47.5, az: -21.5, el: 37, fov: 32 }]]), b = path([[4.65, { at: [-2.6, 4.2, 6.5], px: 124, az: 0, el: 0, fov: 32, f: 0.3 }], [6.0, { at: [-2.6, 4.2, 6.5], px: 126, az: 0, el: 0, fov: 32, f: 0.3 }], [7.3, { at: [0.9, 7.95, 0], px: 50, az: -8, el: 5, fov: 32, f: 0.12 }], [7.8, { at: [0.9, 7.95, 0], px: 50, az: -8, el: 5, fov: 32, f: 0.12 }]]), c = path([[7.77, { at: [49, 4.2, 2.4], px: 46, az: -9, el: 14, fov: 32, f: 0.06 }], [9.9, { at: [59, 1.6, 4.6], px: 130, az: 3, el: 23, fov: 32, f: 0.1 }], [12, { at: [59, 1.6, 4.6], px: 133, az: 6, el: 22, fov: 32 }]]);
    hit(1.45, "air", 0.6); hit(4.65, "clack", 0.8); hit(7.0, "clack", 0.9); hit(9.65, "tick", 0.8); hit(10.15, "clack", 0.9);
    return { room: (t) => (t < 4.65 ? long : t < 7.77 ? gate : desk), glass: [mark(under(0, 1000, 0, 5), (t) => { const [x, y, s] = cardPlace(b(t), pocket2.position, 4.4, 6.16, 35, 413, 400, 560); return [x, y, (s * 160) / 1000]; }, { at: 5.0, to: 6.1, long: 0.5, width: 12 }), say("Fix 1: no click to wait for", TAG(0.95, 4.62, true)), say("Same slow page. No window to open.", { x: 1830, y: 192, size: 42, align: "right", from: 2.6, to: 4.62 }), say("Fix 2: a limit that holds", TAG(4.68, 7.74, true)), say("The card now says:\nup to 15,000 tokens.\nMost used: 9,601.", { x: 90, y: 290, size: 42, from: 6.2, to: 7.74 }), say("Fix 3: told to ask one thing", TAG(7.85, 11.8, true))], at: (t) => {
      if (t < 4.65) { const u = E.in(ramp(t, 1.45, 1.3)) * 170; hang[WAIT].position.y = BIG.thick / 2 + u; n85.position.set(50, BIG.thick + 0.06 + u, zw); n85.visible = u < 168; hang[WAIT].visible = u < 168; span.visible = t < 1.6; at20.visible = !span.visible; floor.visible = true; parent.visible = false; card2.visible = false; shrink(E.io(ramp(t, 2.35, 1.3))); return { ...NOON, ...follow(a(t), 60), fog: [90, 300] }; }
      if (t < 7.77) { drop(bar, 0, t, 7.0, 9, 0.4); drop(n15, 15.85, t, 7.0, 9, 0.4); return { ...NOON, ...follow(b(t), 14), fog: [80, 300] }; }
      letterSheet.visible = true; mother.visible = true; ask.visible = t > 9.8; drop(ask, 0, t, 10.15, 3); const go = E.io(ramp(t, 7.95, 1.75)), x = mix(41, 57.8, go); at(agentK, x, 0.4, 3.6); slip.visible = true; slip.position.set(x + 2.1, 1.75, 4.3); slip.rotation.set(-0.12, 0.15, -0.08); wayA.scale.x = wayB.scale.x = 1; wayA.position.set(44.5, 0.2, 3.6); wayB.visible = true; wayB.position.set(55.5, 0.2, 3.6); return { ...MORNING, ...follow(c(t), 17), fog: [60, 200] }; } };
  },
  after() {
    const P = 3.2, N = 5.75, S = 7.18, F = 10.2; // the shots change with the voice: tokens, account numbers, time, the end
    const a = path([[0, { at: [18.5, 0, 15.4], px: 30, az: -24, el: 40, fov: 30 }], [P + 0.1, { at: [19.2, 0, 15.6], px: 29.6, az: -21, el: 41, fov: 30 }]]), b = path([[P, { at: [0.6, 7.5, 0], px: 57, az: -10, el: 5, fov: 30 }], [N, { at: [0.6, 7.5, 0], px: 58, az: -5, el: 5, fov: 30 }]]), c = path([[N - 0.1, { at: [0, 0.6, 0], px: 1, az: -9, el: 20, fov: 30, f: 0.1 }], [S, { at: [0, 0.6, 0], px: 1.03, az: -6, el: 19, fov: 30 }]].map(([t, k]) => [t, { ...k, px: (k.px * 1560) / zero.userData.wide }])), d = path([[S - 0.1, { at: [19.5, 0.8, 2.6], px: 36, az: -18, el: 31, fov: 30, f: 0.06 }], [F, { at: [21.5, 0.8, 2.6], px: 37, az: -11, el: 33, fov: 30 }]]);
    for (let i = 0; i < 12; i++) hit(1.0 + i * 0.09, "clack", 0.7); hit(2.15, "clack", 0.9); hit(P, "clack", 0.8); hit(N + 0.06, "clack", 0.9); hit(S, "clack", 0.8);
    return { room: (t) => (t < P ? L2.g : t < N ? pair : t < S ? none : slow), glass: [say("The school's agent: median tokens", { x: 1810, y: 180, size: 42, align: "right", from: P + 0.08, to: N }), say("The whole chat, both sites: no change,\nabout 55,000", { x: 1810, y: 275, size: 42, align: "right", from: P + 1.0, to: N }), say("in 12 replies", { x: 960, y: 800, size: 54, align: "center", from: N + 0.02, to: S }), say("Not faster: the median answered chat, in its trace", { x: 120, y: 925, size: 46, from: S + 0.1, to: F - 0.1 })], at: (t) => {
      if (t < P) { L2.all.forEach((l, i) => { const q = E.out(ramp(t, 0.5 + i * 0.09, 0.5)); l.roof.visible = q > 0; l.roof.position.x = l.c.total / 2 - (1 - q) * 70; }); drop(twelve, 0, t, 2.15, 4); return { ...NOON, ...follow(a(t), 34), fog: [80, 260] }; }
      if (t < N) return { ...NOON, ...follow(b(t), 13), fog: [80, 300] }; if (t < S) { drop(zero, 0, t, N + 0.06, 1.2, 0.16); return { ...MORNING, ...follow(c(t), 12), fog: [60, 200] }; } return { ...MORNING, ...follow(d(t), 26), fog: [80, 260] }; } };
  },
  end() {
    const a = path([[0, { at: [57, 1, 6.5], px: 13.9, az: -9, el: 30, fov: 28, f: 0 }], [3.95, { at: [59, 1, 6.5], px: 13.7, az: -6, el: 33, fov: 28, f: 0 }]]), b = path([[5.5, { at: [0, 0, 1.5], px: 78, az: 0, el: 56, fov: 26, f: 0 }], [13.3, { at: [0, 0, 1.5], px: 78, az: 0, el: 56, fov: 26 }]]), k = 1.26, x = (1920 - 1461 * k) / 2, y = (1080 - 799 * k) / 2, when = [5.72, 6.68, 7.66];
    rows2[1].forEach((m, i) => { if (m.userData.seconds > 0.4) hit(0.7 + m.userData.from * 0.075, "clack", 0.6); }); hit(3.0, "clack", 0.9); when.forEach((t) => hit(t, "clack", 1)); hit(when[2], "low", 0.7);
    LINES.forEach((m, i) => { m.rotation.x = -0.62; m.position.set(-m.userData.wide / 2, 0, -2.5 + i * 2.95); });
    return { room: (t) => (t < 5.45 ? two : last), glass: [say("One chat, slow page: now it answers", { x: 120, y: 890, size: 58, from: 0.3, to: 3.9 }), real("assets/shots/sentry-fixed.png", 1461, 799, { k, x, y, from: 3.95, to: 5.45, enter: "cut", zoom: { at: 4.45, long: 0.6, by: 1.7, on: [1271, 73], to: [1440, 260] }, marks: [{ d: ring(1271, 73, 38, 18, 12), at: 4.15, long: 0.35 }] }), say("github.com/NguituiRyan/two-sites-one-trace", { x: 960, y: 812, size: 46, align: "center", from: 8.7, to: 14, paper: false }), say("Real runs on Claude Haiku 5.5, traced with Sentry. The school, the family and the letter are made up.", { x: 960, y: 896, size: 31, align: "center", from: 9.2, to: 14, colour: "#3c4a78", paper: false }), say("Built and filmed by Claude Code, an AI agent, for Ryan Nguitui. Synthetic voice: Kokoro. Music made in code.", { x: 960, y: 942, size: 31, align: "center", from: 9.5, to: 14, colour: "#3c4a78", paper: false })], at: (t) => {
      if (t < 5.45) { rows2[0].forEach((m) => (m.visible = true)); rows2[1].forEach((m) => drop(m, TALL / 2, t, 0.7 + m.userData.from * 0.075, 5)); drop(n30, 0, t, 3.0, 4); return { ...MORNING, ...follow(a(t), 50), fog: [80, 280] }; }
      LINES.forEach((m, i) => drop(m, 0.75, t, when[i], 2.4)); return { ...MORNING, ...follow(b(t), 12), fog: [80, 300] }; } };
  },
};

const film = PLAN.map(([name, start, length]) => { scene = name; const s = SCENES[name](); return { name, start, length, ...s }; });
for (const h of HITS) h.t += film.find((f) => f.name === h.scene).start;
const rooms = [long, desk, trace, L1.g, L2.g, money, pair, gate, reply, none, slow, two, last];
export const LENGTH = film.at(-1).start + film.at(-1).length;

export function draw(t, samples = 24) {
  t = clamp(t, 0, LENGTH - 0.001); const f = film.findLast((q) => t >= q.start), here = t - f.start;
  for (const q of film) for (const g of q.glass) g(q === f ? here : -1);
  const lit = typeof f.room === "function" ? f.room(here) : f.room; for (const g of rooms) g.visible = g === lit;
  engine.frame((u) => f.at(clamp(u - f.start, 0, f.length)), t, samples, 0.36); return f.name;
}
export const ready = Promise.all(loading).then(() => Promise.all([...document.images].map((i) => i.decode())));
export { film };
