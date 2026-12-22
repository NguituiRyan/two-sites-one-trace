// Writes film/assets/data.js: every block the film draws, taken from the recorded spans.
import { writeFileSync } from "node:fs";
import { spansOf } from "../../scripts/report.mjs";

const LABEL = { "gen_ai.chat": "model call", "human.consent": "parent reads the card", "agent.handoff.fetch": "fetch the school's agent", "agent.frame.open": "hidden page", "human.window": "wait for a click", "agent.handoff": "the school's agent works", "ui.chat.turn": "chat turn" };
const label = (s) => LABEL[s.op] || s.name.replace("execute_tool ", "").replace("invoke_agent ", "agent ").replaceAll("website_", "");
/** The spans of one trace, in the order Sentry's waterfall shows them. */
function tree(own, zero) {
  const ids = new Set(own.map((s) => s.id)), rows = [];
  const walk = (list, depth) => list.sort((a, b) => a.start - b.start).forEach((s) => {
    rows.push({ depth, label: label(s), from: s.start - zero, seconds: s.seconds, site: s.op.startsWith("human") ? "wait" : s.data["agent.site"] === "karo-desk" ? "karo" : "school", op: s.op });
    walk(own.filter((c) => c.parent === s.id), depth + 1);
  });
  walk(own.filter((s) => !ids.has(s.parent)), 0);
  return rows;
}
function traces(run) {
  const by = Map.groupBy(spansOf(run), (s) => s.trace);
  return [...by.values()].map((own) => {
    const zero = Math.min(...own.map((s) => s.start));
    return { id: own[0].trace, zero, total: Math.max(...own.map((s) => s.start + s.seconds)) - zero, done: own.some((s) => s.op === "ui.chat.turn"), rows: tree(own, zero) };
  }).sort((a, b) => a.zero - b.zero);
}
const before = traces("before"), after = traces("after");
const data = { before, after, whole: before.find((t) => t.id.startsWith("4c662b09bdf6")), hang: traces("slow-frame-before")[0], fixed: traces("slow-frame-after")[0], loose: before.find((t) => t.id.startsWith("ab7e7e4229fa")) };
for (const [k, v] of Object.entries(data)) console.log(k, Array.isArray(v) ? v.map((t) => `${t.done ? "" : "no turn "}${t.rows.length}/${t.total.toFixed(1)}`).join(" ") : `${v.id.slice(0, 12)} ${v.rows.length} rows ${v.total.toFixed(2)} s`);
writeFileSync(new URL("../assets/data.js", import.meta.url), `export default ${JSON.stringify(data, (k, v) => (typeof v === "number" && k !== "zero" ? Math.round(v * 1e4) / 1e4 : k === "zero" ? undefined : v))};\n`);
