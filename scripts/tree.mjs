// Prints one recorded trace as a tree.   node scripts/tree.mjs <run> [trace id]
import { spansOf } from "./report.mjs";

const [run = "run", wanted] = process.argv.slice(2);
const spans = spansOf(run);
const trace = wanted || spans[0].trace;
const own = spans.filter((s) => s.trace === trace);
const ids = new Set(own.map((s) => s.id));
const show = (parent, depth) => own.filter((s) => (parent ? s.parent === parent : !ids.has(s.parent))).forEach((s) => {
  const d = s.data;
  const tokens = d["gen_ai.usage.input_tokens"] ? `  ${d["gen_ai.usage.input_tokens"]} in / ${d["gen_ai.usage.output_tokens"]} out` : "";
  const extra = d["handoff.promised"] ? `  promised ${d["handoff.promised"]}, spent ${d["spend.total"]} (${d["handoff.times_promise"]}x)` : "";
  console.log(`${"  ".repeat(depth)}${s.name}  ${s.seconds.toFixed(2)}s${tokens}${extra}  [${d["agent.site"]}]`);
  show(s.id, depth + 1);
});
show(null, 0);
