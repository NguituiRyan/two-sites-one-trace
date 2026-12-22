// What lies on the glass, not in the room: the real Sentry pages (unedited, facing the lens),
// a red pencil, a few printed lines, and the counters.
import { clamp, E, hash, ramp } from "./engine.js";

const NS = "http://www.w3.org/2000/svg", glass = () => document.getElementById("glass");
const div = (css, parent = glass()) => { const d = document.createElement("div"); d.style.cssText = `position:absolute;left:0;top:0;${css}`; parent.append(d); return d; };
const curve = (p) => p.map(([x, y], i) => { if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`; const [a, b] = p[i - 1]; return `Q${a.toFixed(1)} ${b.toFixed(1)} ${((a + x) / 2).toFixed(1)} ${((b + y) / 2).toFixed(1)}`; }).join("");
export const ring = (x, y, rx, ry, seed = 1) => curve([...Array(40)].map((_, i) => { const a = -2.2 + (i / 39) * 6.9, k = 1 + (hash(seed + i * 0.3) - 0.5) * 0.05 + i * 0.0022; return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]; }));
export const under = (x0, x1, y, seed = 1) => curve([...Array(14)].map((_, i) => [x0 + ((x1 - x0) * i) / 13, y + (hash(seed + i) - 0.5) * 3 + Math.sin(i / 4) * 1.5]));

function pencil(parent, w, h, d, width) {
  const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); s.setAttribute("viewBox", `0 0 ${w} ${h}`); s.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;overflow:visible`;
  for (const [k, v] of Object.entries({ d, fill: "none", stroke: "#e0324c", "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round", filter: "url(#pencil)", pathLength: 1, "stroke-dasharray": "1 1" })) p.setAttribute(k, v);
  s.append(p); parent.append(s); return { s, draw: (k) => { s.style.opacity = k > 0 ? 1 : 0; p.setAttribute("stroke-dashoffset", 1 - E.io(k)); } };
}

/** A square bracket: down from the top, open to the left. */
export const bracket = (x, top, bottom, deep = 16) => `M${x - deep} ${top}Q${x} ${top - 1} ${x} ${top + 5}Q${x + 2.5} ${(top + bottom) / 2} ${x} ${bottom - 5}Q${x} ${bottom + 1} ${x - deep} ${bottom}`;

/** A real page, `k` times its size, with its top left at x, y. Marks are in the picture's own pixels. */
/** `zoom` = { at, long, by, on: [px, py], to: [x, y] }: after a moment at rest, push in on a point of the picture. */
export function real(src, w, h, { k, x, y, from, to, enter = "wipe", long = 0.7, push = 0, about = [0.5, 0.5], zoom, marks = [] }) {
  const d = div(`width:${w}px;height:${h}px;transform-origin:0 0;will-change:transform,clip-path;box-shadow:0 24px 70px #0b10304d;border-radius:8px;overflow:hidden`);
  const img = document.createElement("img"); img.src = src; img.width = w; img.height = h; img.style.display = "block"; d.append(img);
  const m = marks.map((q) => ({ ...q, pen: pencil(d, w, h, q.d, q.width || 4) }));
  const edge = enter === "wipe" ? div("width:5px;height:1080px;background:#f7f3ea;box-shadow:-14px 0 34px #0b103066") : null;
  return (t) => {
    const on = t >= from && t < to; d.style.visibility = on ? "visible" : "hidden"; if (edge) edge.style.visibility = "hidden"; if (!on) return;
    const e = ramp(t, from, long), z = zoom ? E.io(ramp(t, zoom.at, zoom.long)) : 0, s = k * (1 + push * E.io(ramp(t, from + long, to - from - long))) * (zoom ? zoom.by ** z : 1), [px, py] = zoom ? zoom.on : [w * about[0], h * about[1]];
    const ox = x + px * k + (zoom ? (zoom.to[0] - x - px * k) * z : 0), oy = y + py * k + (zoom ? (zoom.to[1] - y - py * k) * z : 0); let tx = ox - px * s, ty = oy - py * s;
    if (enter === "slide") ty += (1 - E.land(e)) * 1150; else if (enter === "side") tx += (1 - E.land(e)) * 1000;
    d.style.transform = `translate(${tx}px,${ty}px) scale(${s})`; d.style.clipPath = enter === "wipe" ? `inset(0 ${(1 - E.io(e)) * 100}% 0 0)` : "none";
    if (edge && e < 1) { edge.style.visibility = "visible"; edge.style.transform = `translate(${x + w * k * E.io(e) - 2}px,0)`; edge.style.clipPath = `inset(${Math.max(0, y)}px 0 ${Math.max(0, 1080 - y - h * k)}px 0)`; }
    for (const q of m) q.pen.draw(ramp(t, q.at, q.long || 0.5));
  };
}
/** A pencil mark that follows a point of the room. `where(t)` gives its place on the frame and its size. */
export function mark(shape, where, { at, to, long = 0.5, width = 7 }) {
  const pen = pencil(glass(), 1, 1, shape, width);
  return (t) => { const on = t >= at && t < to; pen.s.style.visibility = on ? "visible" : "hidden"; if (!on) return; const [x, y, s = 1] = where(t); pen.s.style.transform = `translate(${x}px,${y}px) scale(${s})`; pen.draw(ramp(t, at, long)); };
}
/** One printed line. The paper and its words arrive together, then nothing moves until it leaves. */
export function say(text, { x, y, size = 46, colour = "#1c2350", from, to, align = "left", weight = 700, font = "Barlow", paper = true, tag = false, pad = "12px 26px 14px" }) {
  const d = div(`font:${weight} ${size}px/1.2 ${font},sans-serif;color:${colour};white-space:pre;letter-spacing:-.005em;${tag ? `background:#1c2350;padding:${pad};box-shadow:0 10px 26px #0b103038;` : paper ? `background:#f7f3ea;padding:${pad};box-shadow:0 10px 26px #0b103038;` : ""}`), side = align === "center" ? -50 : align === "right" ? -100 : 0; d.textContent = text;
  return (t) => { const on = t >= from && t < to; d.style.visibility = on ? "visible" : "hidden"; if (!on) return; const k = E.out(ramp(t, from, 0.18)), out = ramp(t, to - 0.14, 0.14); d.style.opacity = Math.min(k, 1 - out); d.style.transform = `translate(${x}px,${y + (1 - k) * 14}px) translate(${side}%,0)`; };
}
/** A big number that counts. `value(t)` is the number itself, never a guess. */
export function count(value, { x, y, size = 150, colour = "#c8324a", from, to, unit = "", digits = 1 }) {
  const d = div(`font:400 ${size}px/1 "Archivo Black",sans-serif;color:${colour};white-space:nowrap;letter-spacing:-.02em`), n = document.createElement("span"), u = document.createElement("span"); u.textContent = unit; u.style.cssText = `font-size:${size * 0.5}px;margin-left:.18em`; n.style.cssText = "display:inline-block;text-align:right"; d.append(n, u); d.style.transform = `translate(${x}px,${y}px)`;
  return (t) => { const on = t >= from && t < to; d.style.visibility = on ? "visible" : "hidden"; if (on) { n.textContent = value(t).toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits }); d.style.opacity = clamp((to - t) / 0.12); } };
}
