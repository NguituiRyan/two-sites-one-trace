// compare.mjs: the before-and-after table, worked out from the recorded spans.
//   node scripts/compare.mjs before after      (each side can be several runs: a,b)
// A chat that never finished counts as a chat: messages come from the driver's own record,
// not from the traces, because a hung chat may have no finished span at all.
import { readFileSync } from "node:fs";
import { spansOf } from "./report.mjs";

// Claude Haiku 5.5, US dollars a token, prompts up to 100,000 tokens (Anthropic's price page, 22 December 2026).
const PRICE = { in: 0.10e-6, out: 0.50e-6 };

const sum = (list) => list.reduce((a, b) => a + b, 0);
const sorted = (list) => [...list].sort((a, b) => a - b);
const middle = (list) => { const s = sorted(list); return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : NaN; };
const n0 = (x) => Math.round(x).toLocaleString("en");
const cents = (h) => (h.data["spend.in"] * PRICE.in + h.data["spend.out"] * PRICE.out) * 100;

function side(names) {
  const turns = [], spans = [];
  for (const name of names.split(",")) {
    turns.push(...JSON.parse(readFileSync(new URL(`../runs/${name}.json`, import.meta.url), "utf8")).turns);
    spans.push(...spansOf(name));
  }
  const of = (op) => spans.filter((s) => s.op === op);
  const handoffs = of("agent.handoff"), spent = handoffs.map((h) => h.data["spend.total"]);
  const byId = new Map(spans.map((s) => [s.id, s]));
  const wrote = (h) => of("gen_ai.chat").filter((s) => byId.get(s.parent)?.parent === h.id).map((s) => s.data["gen_ai.output.messages"] || "").join("");
  const clerk = (h) => of("gen_ai.invoke_agent").filter((s) => s.trace === h.trace && s.name.endsWith("admissions_clerk"));
  // The first frame opens before the school's agent runs. It is the one that could time out.
  const first = of("agent.handoff.fetch").map((f) => f.seconds);
  const answered = turns.filter((t) => !t.timedOut);
  return {
    "Messages answered": `${answered.length} of ${turns.length}`,
    "Slowest first opening of the school's page (answered chats only)": `${Math.max(...first).toFixed(1)} s`,
    "Median length of a chat turn (answered chats only)": `${middle(of("ui.chat.turn").filter((s) => s.data["chat.reply_chars"] > 0).map((s) => s.seconds)).toFixed(1)} s`,
    "Median tokens the school's agent spent": n0(middle(spent)),
    "Most tokens the school's agent spent": n0(Math.max(...spent)),
    "Median cost of one handoff": `${middle(handoffs.map(cents)).toFixed(2)} US cents`,
    "What the card told the parent": handoffs[0].data["handoff.limit"] ? `up to ${n0(handoffs[0].data["handoff.limit"])}` : `about ${n0(middle(handoffs.map((h) => h.data["handoff.promised"])))}`,
    "Handoffs that also asked the clerk": `${handoffs.filter((h) => clerk(h).length).length} of ${handoffs.length}`,
    "Handoffs with an account number in a model's text": `${handoffs.filter((h) => wrote(h).includes("[account]")).length} of ${handoffs.length}`,
  };
}

const [before, after] = process.argv.slice(2, 4).map(side);
console.log("| | Before | After |\n| --- | --- | --- |");
for (const key of Object.keys(before)) console.log(`| ${key} | ${before[key]} | ${after[key]} |`);
