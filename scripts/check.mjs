// Checks the two scripted-model runs that .github/workflows/check.yml makes in a real browser: one
// chat that is answered, and one that hangs. It stops with an error at the first thing that is wrong.
//
//   node scripts/check.mjs scripted-model-allow scripted-model-hang
import assert from "node:assert/strict";
import { privateIn } from "./private.mjs";
import { envelopesOf, errorsIn, report, spansIn } from "./report.mjs";

/** What must be true of any run. Returns its parts for the checks that differ. */
function read(name) {
  const envelopes = envelopesOf(name);
  const spans = spansIn(envelopes);
  const ids = new Set(spans.map((s) => s.data["gen_ai.conversation.id"]));
  assert.ok(ids.size === 1 && !ids.has(undefined), `${name}: every span needs the one conversation ID, found ${[...ids]}`);
  assert.ok(spans.every((s) => s.data["sentry.environment"] === "scripted-model"), `${name}: every span must say that the model is scripted`);
  assert.deepEqual(envelopes.flatMap((e) => privateIn(e.envelope)), [], `${name}: something private is in an envelope`);
  const { totals } = report(name);
  assert.deepEqual([totals.startedTurns, totals.turnsNobodyHeardFrom], [1, 0], `${name}: one turn started, and it was heard from`);
  return { spans, totals, errors: errorsIn(envelopes), turn: spans.find((s) => s.op === "ui.chat.turn") };
}

const [answered, hung] = process.argv.slice(2);

const good = read(answered);
assert.equal(good.turn.status, "ok");
assert.ok(good.turn.data["chat.reply_chars"] > 0, "the chat got no reply");
assert.equal(good.errors.length, 0, "an answered chat must not open an issue");
assert.ok(good.spans.some((s) => s.op === "human.consent") && good.spans.some((s) => s.op === "agent.handoff"), "the chat never reached the school");
const inside = good.spans.filter((s) => s.op === "agent.frame.tool");
assert.ok(inside.length > 0, "no span came from the school's frame");
for (const s of inside) {
  assert.match(s.origin, /tausi/);
  assert.equal(good.spans.find((p) => p.id === s.parent)?.op, "gen_ai.execute_tool", `${s.name} has lost its caller`);
}
assert.equal(good.totals.failedToolCalls, 0);

const bad = read(hung);
assert.deepEqual([bad.turn.status, bad.totals.unansweredTurns], ["error", 1]);
assert.equal(bad.errors.length, 1, "a chat that hangs must send one error");
assert.deepEqual([bad.errors[0].contexts.trace.trace_id, bad.errors[0].contexts.trace.span_id], [bad.turn.trace, bad.turn.id], "the error must be tied to the chat's trace");

console.log(`Scripted model, not an AI model. ${answered}: ${good.spans.length} spans, ${good.totals.toolCalls} tool calls, no error. ${hung}: ${bad.spans.length} spans, closed as unanswered, one error, waiting for ${bad.errors[0].contexts.chat.waiting_for} (${bad.errors[0].contexts.chat.waiting_for_site}).`);
