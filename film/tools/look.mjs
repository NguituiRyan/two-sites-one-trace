// Draws chosen moments of the film: node film/tools/look.mjs <samples> <seconds,seconds,...|scene:step> [out folder]
import http from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const FILM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), OUT = path.join(FILM, "out"), [samples = "12", what = "0"] = process.argv.slice(2);
const WINDOWS = process.platform === "win32"; // elsewhere, Chrome draws in software: slow, but the same picture
const TYPES = { html: "text/html", js: "text/javascript", png: "image/png", woff2: "font/woff2" }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = http.createServer((q, a) => { try { const f = path.join(FILM, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(FILM)) throw 0; const b = readFileSync(f); a.writeHead(200, { "content-type": TYPES[f.split(".").pop()] || "application/octet-stream" }); a.end(b); } catch { a.writeHead(404); a.end(); } }).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const profile = mkdtempSync(path.join(os.tmpdir(), "film-")), port = 9377, child = spawn(WINDOWS ? path.join(process.env.LOCALAPPDATA, "Google/Chrome/Application/chrome.exe") : "google-chrome", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1920,1080", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio", ...(WINDOWS ? ["--use-angle=d3d11", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"]), "about:blank"], { stdio: "ignore" });
try {
  let tab; for (let i = 0; i < 80 && !tab; i++) { tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json(), () => null); if (!tab) await sleep(250); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = new Map(); let n = 0; await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++n, [ok, no]); ws.send(JSON.stringify({ id: n, method, params })); });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } else if (m.method === "Runtime.exceptionThrown") console.log("PAGE", (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 700)); else if (m.method === "Runtime.consoleAPICalled" && m.params.type !== "log") console.log("PAGE", m.params.type, m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 600)); };
  const run = async (e) => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await send("Runtime.enable"); await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/index.html` }); for (let i = 0; i < 200 && !(await run("!!window.film").catch(() => 0)); i++) await sleep(150);
  await run("film.ready.then(() => 1)"); console.log("drawn by", await run(`(() => { const g = document.createElement("canvas").getContext("webgl2"), e = g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); })()`));
  writeFileSync(path.join(FILM, "assets/hits.json"), JSON.stringify(await run("film.HITS.map((h) => [+h.t.toFixed(3), h.kind, h.gain])")) + "\n"); // where each sound belongs
  const plan = await run("film.film.map((f) => [f.name, f.start, f.length])"), LENGTH = await run("film.LENGTH");
  let times; if (what.includes(":")) { const [s, step] = what.split(":"), f = plan.find((p) => p[0] === s) || ["all", 0, LENGTH]; times = []; for (let t = f[1] + 0.02; t < f[1] + f[2]; t += Number(step)) times.push(t); } else times = what.split(",").map(Number);
  // TITLE="first line|second line" node film/tools/look.mjs 64 0.05   draws the thumbnail
  if (process.env.TITLE) await run(`(() => { document.getElementById("glass").style.opacity = 0; const d = document.createElement("div"); d.style.cssText = "position:absolute;right:84px;top:70px;text-align:right;font:400 118px/1.02 'Archivo Black',sans-serif;letter-spacing:-.025em;color:#1c2350"; ${JSON.stringify(process.env.TITLE.split("|"))}.forEach((w, i) => { const s = document.createElement("div"); s.textContent = w; if (i) s.style.color = "#c8324a"; d.append(s); }); document.getElementById("root").append(d); })()`);
  mkdirSync(OUT, { recursive: true }); const files = [];
  for (const t of times) { const a = performance.now(); const name = await run(`film.draw(${t}, ${samples})`); const shot = Buffer.from((await send("Page.captureScreenshot", { format: "jpeg", quality: 92 })).data, "base64"), file = path.join(OUT, `f-${t.toFixed(2).padStart(6, "0")}.jpg`); writeFileSync(file, shot); files.push(file); console.log(name, t.toFixed(2), `${Math.round(performance.now() - a)} ms`); }
  if (files.length > 1) { const cols = files.length > 9 ? 4 : files.length > 4 ? 3 : 2, w = Math.floor(1920 / cols), rows = Math.ceil(files.length / cols); execFileSync("ffmpeg", ["-v", "error", "-y", ...files.flatMap((f) => ["-i", f]), "-filter_complex", files.map((_, i) => `[${i}]scale=${w}:-2,setsar=1[s${i}]`).join(";") + ";" + files.map((_, i) => `[s${i}]`).join("") + `xstack=inputs=${files.length}:layout=${files.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * Math.round((w * 9) / 16)}`).join("|")}:fill=white`, "-frames:v", "1", path.join(OUT, "sheet.jpg")]); console.log("sheet", files.length, rows); }
} finally { child.kill(); server.close(); for (let i = 0; i < 6; i++) { await sleep(400); try { rmSync(profile, { recursive: true, force: true }); break; } catch {} } process.exit(0); }
