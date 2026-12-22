// Reads the envelopes one run sent (runs/envelopes/ or runs/raw/<name>.jsonl) and works out what each handoff
// promised and what it cost. These are the same spans Sentry has, so the numbers must agree.
//
//   node scripts/report.mjs <name>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * The runs behind the post are kept in runs/envelopes. New ones go to runs/raw, which git ignores.
 * When both folders have the name, the kept one is read. "raw/<name>" asks for the new one.
 */
const recording = (name) => name.startsWith("raw/") ? path.join(ROOT, "runs", `${name}.jsonl`) : ["envelopes", "raw"].map((folder) => path.join(ROOT, "runs", folder, `${name}.jsonl`)).find(existsSync);

/** The text of every envelope a run sent, and the origin that sent it: { origin, envelope }. */
export const envelopesOf = (name) => readFileSync(recording(name), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));

/** Everything inside some envelopes: { origin, type, body }. */
function* itemsIn(envelopes) {
  for (const { origin, envelope } of envelopes) {
    const [, ...rows] = envelope.split("\n");
    for (let i = 0; i + 1 < rows.length; i += 2) yield { origin, type: JSON.parse(rows[i] || "{}").type, body: JSON.parse(rows[i + 1] || "{}") };
  }
}

/** Every span in some envelopes: { trace, id, parent, op, name, seconds, origin, data }. */
export function spansIn(envelopes) {
  const spans = [];
  for (const { origin, type, body } of itemsIn(envelopes)) {
    if (type === "transaction") {
      const root = body.contexts.trace;
      spans.push({ trace: root.trace_id, id: root.span_id, parent: root.parent_span_id, op: root.op, name: body.transaction, seconds: body.timestamp - body.start_timestamp, origin, data: root.data || {}, status: root.status });
      for (const s of body.spans || []) spans.push({ trace: s.trace_id, id: s.span_id, parent: s.parent_span_id, op: s.op, name: s.description, seconds: s.timestamp - s.start_timestamp, origin, data: s.data || {}, status: s.status });
    } else if (type === "span") {
      for (const s of body.items || [body]) {
        const data = Object.fromEntries(Object.entries(s.attributes || {}).map(([k, v]) => [k, v?.value ?? v]));
        spans.push({ trace: s.trace_id, id: s.span_id, parent: s.parent_span_id, op: data["sentry.op"], name: s.name, seconds: s.end_timestamp - s.start_timestamp, start: s.start_timestamp, origin, data, status: s.status });
      }
    }
  }
  return spans;
}

/** The errors in some envelopes. Sentry opens an issue for each group of them. */
export const errorsIn = (envelopes) => [...itemsIn(envelopes)].filter((item) => item.type === "event").map((item) => item.body);

export const spansOf = (name) => spansIn(envelopesOf(name));

/**
 * The tool calls, each once. Before release 2.1.0 the school's frame recorded its side of a call
 * as a second gen_ai.execute_tool, and only that one has `bridge.caller`.
 */
export const toolCallsIn = (spans) => spans.filter((s) => s.op === "gen_ai.execute_tool" && !s.data["bridge.caller"]);

const sum = (list) => list.reduce((a, b) => a + b, 0);
const at = (list, q) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.max(0, Math.ceil(q * s.length) - 1)] : null; };
const range = (list) => ({ n: list.length, min: at(list, 0), median: at(list, 0.5), p95: at(list, 0.95), max: at(list, 1) });
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

export function report(name) {
  const envelopes = envelopesOf(name);
  const spans = spansIn(envelopes);
  const byId = new Map(spans.map((s) => [s.id, s]));
  // The seconds each hidden frame under a handoff took to open.
  const under = (s, top) => { for (let p = byId.get(s.parent); p; p = byId.get(p.parent)) if (p.id === top.id) return true; return false; };
  const framesIn = (h) => spans.filter((s) => s.op === "agent.frame.open" && s.trace === h.trace && under(s, h)).map((s) => s.seconds);
  const clerkIn = (h) => spans.filter((s) => s.op === "gen_ai.invoke_agent" && s.name.endsWith("admissions_clerk") && s.trace === h.trace).map((s) => s.data["spend.total"] || 0);
  const replyOf = (h) => spans.filter((s) => s.op === "gen_ai.chat" && byId.get(s.parent)?.parent === h.id).map((s) => s.data["gen_ai.output.messages"] || "").join("");
  const handoffs = spans.filter((s) => s.op === "agent.handoff").map((h) => ({
    trace: h.trace, promised: h.data["handoff.promised"], limit: h.data["handoff.limit"], spent: h.data["spend.total"], in: h.data["spend.in"], out: h.data["spend.out"],
    calls: h.data["spend.model_calls"], times: h.data["handoff.times_promise"], seconds: round(h.seconds), frameSeconds: round(sum(framesIn(h))), frames: framesIn(h).length,
    // Questions the school's agent put to its own clerk, what they cost, and whether an account
    // number (masked in the trace) stood in the text the school sent back for a model to read.
    clerk: sum(clerkIn(h)), account: replyOf(h).includes("[account]"), stopped: h.data["handoff.stopped"],
  }));
  const runs = spans.filter((s) => s.op === "ui.chat.turn").map((r) => ({
    trace: r.trace, input: r.data["chat.input"], seconds: round(r.seconds), spent: r.data["spend.total"], own: r.data["spend.own_site"], others: r.data["spend.other_sites"],
    calls: r.data["spend.model_calls"], humanMs: r.data["human.wait_ms"], silent: r.data["chat.silent"], unanswered: r.data["chat.unanswered"], spans: spans.filter((s) => s.trace === r.trace).length,
    // Did the span from the school's own origin arrive, and does its parent exist in this trace?
    schoolFrame: spans.some((s) => s.trace === r.trace && s.origin.includes("tausi") && byId.has(s.parent)),
  }));
  const chats = spans.filter((s) => s.op === "gen_ai.chat");
  const tools = toolCallsIn(spans);
  // Release 2.1.0 says at once that a turn began. Older recordings have none of these.
  const started = spans.filter((s) => s.op === "ui.chat.started").length;
  return {
    handoffs, runs,
    totals: {
      traces: new Set(spans.map((s) => s.trace)).size, spans: spans.length,
      chatSpans: chats.length, input: sum(chats.map((s) => s.data["gen_ai.usage.input_tokens"] || 0)), output: sum(chats.map((s) => s.data["gen_ai.usage.output_tokens"] || 0)),
      handoffSpend: range(handoffs.map((h) => h.spent)), handoffsThatAskedTheClerk: handoffs.filter((h) => h.clerk).length, clerkShareOfHandoffSpend: round(sum(handoffs.map((h) => h.clerk)) / (sum(handoffs.map((h) => h.spent)) || 1), 3),
      handoffsWithAnAccountNumberInTheText: handoffs.filter((h) => h.account).length, timesPromise: range(handoffs.map((h) => h.times).filter(Boolean)), handoffSeconds: range(handoffs.map((h) => h.seconds)), frameSecondsPerHandoff: range(handoffs.map((h) => h.frameSeconds)),
      turnSeconds: range(runs.map((r) => r.seconds)), shareSpentByOtherSite: round(sum(runs.map((r) => r.others || 0)) / (sum(runs.map((r) => r.spent || 0)) || 1), 3),
      unansweredTurns: runs.filter((r) => r.unanswered).length, askedToOpenAWindow: spans.filter((s) => s.op === "human.window").length,
      toolCalls: tools.length, failedToolCalls: tools.filter((s) => s.status === "error").length,
      startedTurns: started, turnsNobodyHeardFrom: started ? started - runs.length : null, errorsSent: errorsIn(envelopes).length,
      silentTurns: runs.filter((r) => r.silent).length, turnsWithSchoolFrameSpan: runs.filter((r) => r.schoolFrame).length,
    },
  };
}

if (process.argv[1]?.endsWith("report.mjs")) {
  const result = report(process.argv[2] || "run");
  console.table(result.handoffs.map(({ trace, ...h }) => h));
  console.table(result.runs.map(({ trace, input, ...r }) => ({ input: input?.slice(0, 40), ...r })));
  console.log(JSON.stringify(result.totals, null, 1));
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(result, null, 1));
}
