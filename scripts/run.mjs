// Drives both sites in headless Chrome on a real model and records every trace.
//
//   node scripts/run.mjs <name> [--rounds 2] [--only 0,3] [--model claude-haiku-5-5]
//                               [--decline] [--shot <folder>] [--scripted]
//
// It starts the servers in scripts/dev.mjs, sends each message in scripts/cases.mjs through the
// page's own chat, and answers the consent card the way a visitor would: by clicking it. The
// page only ever holds a stand-in key. The envelopes go to runs/raw/<name>.jsonl (git-ignored)
// and to Sentry when .env has a DSN. The visitor is a script, so its waiting time is not a
// person's; the post says so.
//
// --scripted needs no key. It uses the sites' own demo mode, where a script plays the model, to
// check the tracing. It says nothing about a real model, so its name starts with
// "scripted-model-", its spans say "scripted model", nothing is sent to Sentry, and its results
// stay in runs/raw/, away from the measured runs.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CASES } from "./cases.mjs";
import { env, forwarded, KARO, MODEL_RELAY, record, seen, start } from "./dev.mjs";
import { report } from "./report.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || (process.platform === "win32"
  ? path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe")
  : "google-chrome");
const PORT = 9361;
const STAND_IN = "sk-ant-standin-" + "0".repeat(48);
const CARD_MS = 1500; // how long the scripted visitor reads the consent card
const TURN_MS = 120000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A small Chrome DevTools Protocol client for one tab. */
export class Page {
  constructor(socket, id) {
    Object.assign(this, { socket, id, next: 1, pending: new Map(), errors: [] });
    socket.addEventListener("message", ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) {
        const { resolve, reject } = this.pending.get(m.id) || {};
        this.pending.delete(m.id);
        if (m.error) reject?.(new Error(m.error.message)); else resolve?.(m.result);
      } else if (m.method === "Runtime.exceptionThrown") {
        this.errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      } else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
        this.errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
      }
    });
  }

  static async open() {
    const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
    const socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    const page = new Page(socket, tab.id);
    await Promise.all([page.send("Runtime.enable"), page.send("Page.enable")]);
    return page;
  }

  send(method, params = {}) {
    const id = this.next++;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  async eval(expression) {
    const { result, exceptionDetails: bad } = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (bad) throw new Error(bad.exception?.description || bad.text);
    return result.value;
  }

  async waitFor(condition, ms = 30000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) {
      if (await this.eval(`!!(${condition})`).catch(() => false)) return true;
    }
    return false;
  }

  async goto(url) {
    await this.send("Page.navigate", { url });
    await sleep(300);
    if (!(await this.waitFor(`document.readyState === "complete" && location.href.startsWith(${JSON.stringify(url)})`))) throw new Error(`${url} did not load`);
  }

  async shot(file, options = {}) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png", ...options });
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(data, "base64"));
  }

  async close() {
    await fetch(`http://127.0.0.1:${PORT}/json/close/${this.id}`).catch(() => {});
    this.socket.close();
  }
}

export async function chrome({ width = 1280, height = 900 } = {}) {
  const profile = mkdtempSync(path.join(os.tmpdir(), "traced-run-"));
  const child = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-gpu", "--mute-audio", "about:blank"], { stdio: "ignore" });
  let failed = "";
  child.on("error", (error) => { failed = error.message; });
  for (let i = 0; !failed; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/json/version`).then(() => true, () => false)) break;
    if (i === 100) failed = "it did not answer in 20 seconds";
    await sleep(200);
  }
  if (failed) { child.kill(); throw new Error(`Chrome did not start (${CHROME}): ${failed}`); }
  return async () => {
    child.kill();
    for (let i = 0; i < 6; i++) { await sleep(400); try { rmSync(profile, { recursive: true, force: true }); return; } catch {} }
  };
}

/**
 * Open Karo Desk as a visitor who brought their own key, with the sample letter loaded. With no
 * model, the visitor has no key, and the site falls back to its scripted demo model.
 */
export async function openKaro(page, model) {
  await page.goto(`${KARO}/`);
  if (model) await page.eval(`sessionStorage.clear(), sessionStorage.setItem("nsweb-byok-tab-key", ${JSON.stringify(STAND_IN)}), sessionStorage.setItem("nsweb-byok-model", ${JSON.stringify(model)}), sessionStorage.setItem("nsweb-byok-router", ${JSON.stringify(MODEL_RELAY)}), 1`);
  else await page.eval(`sessionStorage.clear(), 1`);
  await page.goto(`${KARO}/`);
  if (!(await page.waitFor(`document.querySelector("#ns-input") && document.querySelector("#assistant-status")?.textContent.includes(${JSON.stringify(model ? "connected" : "scripted model")})`))) {
    throw new Error(`The assistant did not start: ${await page.eval(`document.querySelector("#assistant-status")?.textContent`)} ${page.errors.join(" | ")}`);
  }
  await page.eval(`document.querySelector('[data-sample="achieng"]').click()`);
}

/** Send one chat message and answer the consent card. */
export async function turn(page, say, { decline = false, onCard } = {}) {
  const bots = `[...document.querySelectorAll("#ns-msgs .ns-msg.bot")].filter((m) => !m.matches(".ns-turn-status, .ns-consent, .ns-linker"))`;
  const before = await page.eval(`${bots}.length`);
  await page.eval(`(() => { const i = document.querySelector("#ns-input"); i.value = ${JSON.stringify(say)}; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#ns-send").click(); })()`);
  const started = Date.now();
  const cards = [];
  let idle = 0;
  while (idle < 4 && Date.now() - started < TURN_MS) {
    const state = await page.eval(`(() => {
      const card = [...document.querySelectorAll("#ns-msgs .ns-consent")].find((c) => [...c.querySelectorAll("button")].some((b) => !b.disabled && b.offsetParent && b.textContent.trim() === "Allow"));
      return { card: card?.innerText || "", send: document.querySelector("#ns-send").textContent.trim() };
    })()`);
    if (state.card) {
      cards.push(state.card);
      await onCard?.(page);
      await sleep(CARD_MS);
      await page.eval(`[...document.querySelectorAll("#ns-msgs .ns-consent button")].find((b) => !b.disabled && b.textContent.trim() === ${JSON.stringify(decline ? "Decline" : "Allow")}).click()`);
      idle = 0;
    } else idle = state.send === "Send" ? idle + 1 : 0;
    await sleep(250);
  }
  await sleep(600); // the last spans leave the page after the reply shows
  return {
    say, cards, seconds: Math.round((Date.now() - started) / 100) / 10,
    reply: await page.eval(`${bots}.slice(${before}).map((m) => m.innerText).join("\\n---\\n")`),
    schoolResult: await page.eval(`document.querySelector("#school-result")?.innerText.slice(0, 200) || ""`),
    timedOut: Date.now() - started >= TURN_MS,
    // A dialog left open that this visitor did not expect, and what the status line said.
    dialog: await page.eval(`document.querySelector("dialog[open]")?.innerText || ""`),
    status: await page.eval(`document.querySelector(".ns-turn-status, .ns-status")?.innerText || ""`),
  };
}

async function main() {
  const [given = "run", ...args] = process.argv.slice(2);
  const flag = (f, fallback) => (args.includes(f) ? args[args.indexOf(f) + 1] : fallback);
  const scripted = args.includes("--scripted");
  const name = scripted ? `scripted-model-${given}` : given;
  const model = scripted ? null : flag("--model", "claude-haiku-5-5");
  if (scripted) process.env.TRACE_ENV = "scripted-model"; // the environment on every span
  const rounds = Number(flag("--rounds", 1));
  const only = flag("--only", "")?.split(",").filter(Boolean).map(Number);
  const shots = flag("--shot", "");
  if (!scripted && !env("ANTHROPIC_API_KEY")) throw new Error("Put ANTHROPIC_API_KEY in .env (see .env.example).");

  const list = CASES.map((say, i) => ({ say, i })).filter(({ i }) => !only.length || only.includes(i));
  rmSync(path.join(ROOT, "runs", "raw", `${name}.jsonl`), { force: true });
  record(name, { send: !scripted });
  const stop = start();
  const quit = await chrome().catch((error) => { stop(); throw error; });
  if (scripted) console.log("SCRIPTED MODEL: a script answers in place of an AI model. This checks the tracing, not the agents.");
  const turns = [];
  try {
    for (let round = 0; round < rounds; round++) {
      for (const { say, i } of list) {
        const page = await Page.open();
        try {
          await openKaro(page, model);
          const result = await turn(page, say, { decline: args.includes("--decline"), onCard: shots ? (p) => p.shot(path.resolve(shots, `card-${i}.png`)) : null });
          if (shots) await page.shot(path.resolve(shots, `reply-${i}.png`));
          const html = await page.eval(`document.documentElement.outerHTML + JSON.stringify({ ...sessionStorage, ...localStorage })`);
          if (!scripted && html.includes(env("ANTHROPIC_API_KEY"))) throw new Error("The real key reached the page.");
          turns.push({ case: i, round, ...result, errors: page.errors });
          console.log(`${String(turns.length).padStart(2)}  ${result.seconds}s  cards ${result.cards.length}  ${result.cards[0]?.match(/~[\d,]+ tokens|up to [\d,]+/)?.[0] || "-"}  ${result.reply.replace(/\s+/g, " ").slice(0, 90)}${page.errors.length ? `  ERR ${page.errors[0].slice(0, 200)}` : ""}`);
        } catch (error) {
          turns.push({ case: i, round, say, failed: error.message });
          console.log(`${String(turns.length).padStart(2)}  FAILED ${error.message}`);
        } finally { await page.close(); }
      }
    }
  } finally { await quit(); await sleep(500); stop(); }
  const spent = seen.reduce((s, c) => ({ calls: s.calls + 1, input: s.input + (c.input || 0), output: s.output + (c.output || 0) }), { calls: 0, input: 0, output: 0 });
  const summary = { name, when: new Date().toISOString(), model: model || "scripted model (a script, not an AI model)", visitor: "scripted: waits 1.5 s on the consent card", relay: { ...spent, failed: seen.filter((c) => c.status !== 200) }, sentry: forwarded, turns, ...report(name) };
  writeFileSync(path.join(ROOT, "runs", scripted ? "raw" : "", `${name}.json`), JSON.stringify(summary, null, 1));
  console.log(JSON.stringify({ relay: summary.relay, sentry: forwarded, totals: summary.totals }, null, 1));
}

if (process.argv[1]?.endsWith("run.mjs")) main().catch((error) => { console.error(error.message); process.exit(1); });
