// per-message.mjs: what a whole message cost, on both sites together, worked out from the
// recorded spans. compare.mjs looks at the handoff; this looks at everything.
//   node scripts/per-message.mjs before after
import { readFileSync } from "node:fs";
import { spansOf } from "./report.mjs";

// Claude Haiku 5.5, US dollars a token, prompts up to 100,000 tokens (Anthropic's price page, 22 December 2026).
const PRICE = { in: 0.10e-6, out: 0.50e-6 };
const sum = (list) => list.reduce((a, b) => a + b, 0);
const middle = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : NaN; };
const n0 = (x) => Math.round(x).toLocaleString("en");
const groups = (list, key) => { const all = new Map(); for (const x of list) all.set(x[key], [...(all.get(x[key]) ?? []), x]); return [...all.values()]; };

function side(name) {
  const turns = JSON.parse(readFileSync(new URL(`../runs/${name}.json`, import.meta.url), "utf8")).turns;
  const spans = spansOf(name), of = (op) => spans.filter((s) => s.op === op);
  // Only messages that were answered: a hung chat has no whole to add up.
  const done = new Set(of("ui.chat.turn").filter((s) => s.data["chat.reply_chars"] > 0).map((s) => s.trace));
  const calls = groups(of("gen_ai.chat").filter((s) => done.has(s.trace)), "trace");
  const used = (s) => s.data["gen_ai.usage.input_tokens"] + s.data["gen_ai.usage.output_tokens"];
  const own = (list) => list.filter((s) => s.data["gen_ai.agent.name"] === "karo_desk");
  const long = (op) => of(op).filter((s) => done.has(s.trace)).map((s) => s.seconds);
  return {
    "Messages added up": `${done.size}`,
    "Time to an answer, median": `${middle(turns.filter((t) => !t.timedOut).map((t) => t.seconds)).toFixed(1)} s`,
    "Tokens, both sites, median": n0(middle(calls.map((l) => sum(l.map(used))))),
    "Model calls, median": `${middle(calls.map((l) => l.length))}`,
    "Cost, median": `${middle(calls.map((l) => sum(l.map((s) => (s.data["gen_ai.usage.input_tokens"] * PRICE.in + s.data["gen_ai.usage.output_tokens"] * PRICE.out) * 100)))).toFixed(2)} US cents`,
    "Karo Desk's share of all tokens": `${Math.round((sum(calls.flatMap(own).map(used)) / sum(calls.flat().map(used))) * 100)}%`,
    "Karo Desk's model calls, median": `${middle(calls.map((l) => own(l).length))}`,
    "Tokens in Karo Desk's first call, median": n0(middle(calls.map((l) => own(l).sort((a, b) => a.start - b.start)[0].data["gen_ai.usage.input_tokens"]))),
    "Waiting for the school's page, median": `${middle(long("agent.handoff.fetch")).toFixed(1)} s`,
    "The school's agent at work, median": `${middle(long("agent.handoff")).toFixed(1)} s`,
    "The school's model at work, median": `${middle(calls.map((l) => sum(l.filter((s) => s.data["gen_ai.agent.name"] !== "karo_desk").map((s) => s.seconds)))).toFixed(1)} s`,
    "The school's check of the letter, as Karo Desk waits for it, median": `${middle(spans.filter((s) => s.name === "execute_tool website_verify_admission" && done.has(s.trace)).map((s) => s.seconds)).toFixed(1)} s`,
    "The same check, as the school's page runs it, median": `${(1000 * middle(spans.filter((s) => s.name === "execute_tool verify_admission" && done.has(s.trace)).map((s) => s.seconds))).toFixed(0)} ms`,
    "Karo Desk's model at work, median": `${middle(calls.map((l) => sum(own(l).map((s) => s.seconds)))).toFixed(1)} s`,
  };
}

const [before, after] = process.argv.slice(2, 4).map(side);
console.log("| | Before | After |\n| --- | --- | --- |");
for (const key of Object.keys(before)) console.log(`| ${key} | ${before[key]} | ${after[key]} |`);
