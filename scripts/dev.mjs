// Serves everything one traced run needs, on this machine only:
//
//   http://karo.localhost:8192/     Karo Desk, the parent's side
//   http://tausi.localhost:8193/    Tausi Ridge Senior School (fictional), another website
//   http://127.0.0.1:8198/v1        a model relay that adds the API key and streams the reply
//   http://127.0.0.1:8199/tunnel    a Sentry tunnel: keeps a copy of every envelope in
//                                   runs/raw/, then forwards it to the DSN, if one is set
//
// The copy lets us check the numbers in the post against what left the browser.
//
//   node scripts/dev.mjs            reads .env (see .env.example)
import http from "node:http";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const KARO = "http://karo.localhost:8192";
export const TAUSI = "http://tausi.localhost:8193";
export const MODEL_RELAY = "http://127.0.0.1:8198/v1";
const TUNNEL = "http://127.0.0.1:8199/tunnel";
// SITES names another copy of the sites folder, such as an older release to measure again.
const DIR = path.resolve(process.env.SITES || path.join(ROOT, "sites"));
const SITES = [
  { name: "karo", dir: path.join(DIR, "karo"), port: 8192 },
  { name: "tausi-ridge", dir: path.join(DIR, "tausi-ridge"), port: 8193 },
];
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
};
const WORKER_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
const PUBLIC = [/^\/agent-manifest\.json$/, /^\/[\w-]+\.network\.json$/, /^\/links\.json$/, /^\/agent-mcp\.json$/];

export function env(name) {
  if (process.env[name]) return process.env[name].trim();
  const file = path.join(ROOT, ".env");
  if (!existsSync(file)) return "";
  const line = readFileSync(file, "utf8").split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim() : "";
}

const release = () => JSON.parse(readFileSync(path.join(DIR, "release.json"), "utf8")).release;
// With no DSN the page still builds real envelopes; the tunnel then only keeps its copy.
const dsn = () => env("SENTRY_DSN") || "https://0123456789abcdef0123456789abcdef@o0.ingest.sentry.io/0";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };

/** The published files name the live sites. Here each one becomes the local copy. */
const localise = (text) => text
  .replaceAll("https://karo-desk.vercel.app", KARO)
  .replaceAll("https://tausi-ridge.vercel.app", TAUSI)
  .replaceAll("http://127.0.0.1:8092", KARO);

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function serveSite(site, req, res) {
  const url = new URL(req.url, "http://site");
  let name = decodeURIComponent(url.pathname);
  if (name.includes("..")) return res.writeHead(403).end();
  if (name === "/tracing/config.js") {
    const config = { site: site.name === "karo" ? "karo-desk" : site.name, dsn: dsn(), tunnel: TUNNEL, release: release(), environment: env("TRACE_ENV") || "local", provider: "api.anthropic.com", watchMs: Number(process.env.WATCH_MS) || undefined, names: { "karo.localhost:8192": "karo-desk", "tausi.localhost:8193": "tausi-ridge" } };
    return res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-store" }).end(`globalThis.__TRACING__ = ${JSON.stringify(config)};`);
  }
  if (name.startsWith("/api/")) return serveFunction(site, name, req, res);
  // SLOW_FRAME_MS makes the school's hidden frame slow, as on a busy or weak computer.
  if (name === "/bridge/action-bridge.html" && process.env.SLOW_FRAME_MS) await new Promise((r) => setTimeout(r, Number(process.env.SLOW_FRAME_MS)));
  let file = path.join(site.dir, name);
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
    const type = TYPES[path.extname(file)] || "application/octet-stream";
    let content = await readFile(file);
    if (/\.(json|js|html)$/.test(file) && !name.startsWith("/tracing/")) content = localise(content.toString("utf8"));
    // TOKEN_LIMIT forces a low limit on the other site's agent, to see it being stopped.
    if (name === "/runtime/allowance.js" && process.env.TOKEN_LIMIT) content = String(content).replace(/(PARTNER_TOKEN_LIMIT = )\d+/, `$1${Number(process.env.TOKEN_LIMIT)}`);
    const headers = { "Content-Type": type, "Cache-Control": "no-store" };
    if (PUBLIC.some((p) => p.test(name))) headers["Access-Control-Allow-Origin"] = "*";
    if (name === "/runtime/sandbox-worker.js") headers["Content-Security-Policy"] = WORKER_CSP;
    res.writeHead(200, headers).end(content);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found.");
  }
}

/**
 * HANG_SCHOOL_MODEL makes the scripted model never reply to the school's agent, which is the one
 * with the school's tool. The runtime stops a model itself after 90 seconds, so WATCH_MS has to
 * be shorter than that to see the tracing close the chat.
 */
const hangs = (body) => !!process.env.HANG_SCHOOL_MODEL && !!body?.tools?.some((t) => t.function?.name === "website_verify_admission");

/** The site's no-key demo model, as Vercel runs it: api/<path>.js with a default export. */
async function serveFunction(site, name, req, res) {
  const file = path.join(site.dir, `${name}.js`);
  if (!existsSync(file)) return res.writeHead(404).end();
  const raw = await body(req);
  try { req.body = raw.length ? JSON.parse(raw) : undefined; } catch { req.body = undefined; }
  if (hangs(req.body)) return;
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (value) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(value)); };
  res.send = (value) => res.end(value);
  const module = await import(pathToFileURL(file).href);
  await module.default(req, res);
}

/** What the relay saw, for checking Sentry's token counts against the provider's own. */
export const seen = [];

async function relayModel(req, res) {
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
  const sent = await body(req);
  const started = Date.now();
  const upstream = await fetch(`https://api.anthropic.com${req.url}`, {
    method: req.method,
    headers: { "Content-Type": "application/json", "anthropic-version": "2023-06-01", Authorization: `Bearer ${env("ANTHROPIC_API_KEY")}`, "x-api-key": env("ANTHROPIC_API_KEY") },
    body: req.method === "GET" ? undefined : sent,
  });
  res.writeHead(upstream.status, { ...cors, "Content-Type": upstream.headers.get("content-type") || "application/json" });
  let text = "";
  const decoder = new TextDecoder();
  for await (const chunk of upstream.body) {
    text += decoder.decode(chunk, { stream: true });
    res.write(chunk);
  }
  res.end();
  if (req.method === "POST") {
    const usage = [...text.matchAll(/"usage":(\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean).pop();
    seen.push({ at: started, ms: Date.now() - started, status: upstream.status, input: usage?.prompt_tokens, output: usage?.completion_tokens, ...(upstream.ok ? {} : { error: text.slice(0, 300) }) });
  }
}

let rawFile = "";
let forward = true;
/** Name the file the next envelopes are copied to. `send: false` keeps them on this computer. */
export function record(name, { send = true } = {}) {
  forward = send;
  mkdirSync(path.join(ROOT, "runs", "raw"), { recursive: true });
  rawFile = path.join(ROOT, "runs", "raw", `${name}.jsonl`);
}
export const forwarded = { ok: 0, failed: 0, errors: [] };

async function tunnel(req, res) {
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
  const envelope = await body(req);
  const origin = req.headers.origin || "";
  res.writeHead(200, cors).end("{}");
  if (rawFile) appendFileSync(rawFile, JSON.stringify({ at: Date.now(), origin, envelope: envelope.toString("utf8") }) + "\n");
  const real = forward && env("SENTRY_DSN");
  if (!real) return;
  const to = new URL(real);
  const answer = await fetch(`https://${to.host}/api/${to.pathname.slice(1)}/envelope/`, {
    method: "POST", body: envelope,
    headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${to.username}` },
  }).catch((error) => ({ ok: false, status: error.message, text: async () => "" }));
  if (answer.ok) forwarded.ok += 1;
  else { forwarded.failed += 1; forwarded.errors.push(`${answer.status} ${(await answer.text()).slice(0, 200)}`); }
}

export function start() {
  const servers = [];
  const listen = (port, handler) => servers.push(http.createServer((req, res) => handler(req, res).catch((error) => {
    console.error(error.message);
    if (!res.headersSent) res.writeHead(500, cors);
    res.end();
  })).listen(port, "127.0.0.1"));
  for (const site of SITES) listen(site.port, (req, res) => serveSite(site, req, res));
  listen(8198, relayModel);
  listen(8199, tunnel);
  return () => servers.forEach((s) => { s.closeAllConnections?.(); s.close(); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  record("dev");
  start();
  console.log(`Karo Desk     ${KARO}/\nTausi Ridge   ${TAUSI}/\nModel relay   ${MODEL_RELAY}\nSentry        ${env("SENTRY_DSN") ? "forwarding to your DSN" : "no DSN: envelopes are only kept in runs/raw/"}`);
}
