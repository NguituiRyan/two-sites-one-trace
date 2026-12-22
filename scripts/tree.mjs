// Prints one recorded trace as a tree.   node scripts/tree.mjs <run> [trace id]
import { envelopesOf, errorsIn, spansIn } from "./report.mjs";

const [run = "run", wanted] = process.argv.slice(2);
const envelopes = envelopesOf(run);
const spans = spansIn(envelopes);
const trace = wanted || spans[0].trace;
const own = spans.filter((s) => s.trace === trace);
const ids = new Set(own.map((s) => s.id));
const show = (parent, depth) => own.filter((s) => (parent ? s.parent === parent : !ids.has(s.parent))).forEach((s) => {
  const d = s.data;
  const tokens = d["gen_ai.usage.input_tokens"] ? `  ${d["gen_ai.usage.input_tokens"]} in / ${d["gen_ai.usage.output_tokens"]} out` : "";
  const extra = d["handoff.promised"] ? `  promised ${d["handoff.promised"]}, spent ${d["spend.total"]} (${d["handoff.times_promise"]}x)` : "";
  const failed = s.status === "error" ? `  ERROR ${d["error.type"]}: ${d["sentry.status.message"]}` : "";
  console.log(`${"  ".repeat(depth)}${s.name}  ${s.seconds.toFixed(2)}s${tokens}${extra}  [${d["agent.site"]}]${failed}`);
  show(s.id, depth + 1);
});
if (own.some((s) => s.data["sentry.environment"] === "scripted-model")) console.log("Scripted model: a script answered here, not an AI model.\n");
show(null, 0);
for (const e of errorsIn(envelopes)) if (e.contexts.trace.trace_id === trace) console.log(`\nError event: "${e.message}", ${JSON.stringify(e.contexts.chat)}`);
