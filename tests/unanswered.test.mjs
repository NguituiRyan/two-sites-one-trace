// What Sentry is sent when a chat gets no answer. The wait is cut to 0.3 seconds. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { errorsIn, spansIn } from "../scripts/report.mjs";
import { privateIn } from "../scripts/private.mjs";
import { LlmClient } from "../sites/karo/runtime/llm.js";
import { TraceBus } from "../sites/karo/runtime/trace.js";
import { KARO, openPage } from "./page.mjs";

const trace = new TraceBus();
const page = await openPage(KARO, { watchMs: 300 });
const engine = { onConsent: () => sleep(500) }; // a parent who reads the card for longer than the limit
page.follow({ trace, engine, LlmClient });

/** A turn whose model never replies. Returns a function that takes what has been sent so far. */
function hang() {
  page.sent.length = 0;
  const run = trace.start("run", { origin: "karo.localhost:8192", input: "My PIN is 4821 and my number is 0712 345 678." });
  const agent = trace.start("agent", { parent: run, origin: "karo.localhost:8192", agent: "karo_desk" });
  trace.start("model_call", { parent: agent, model: "claude-haiku-5-5", routerHost: "api.anthropic.com" });
  hang.agent = agent;
  return () => ({ spans: spansIn(page.sent), errors: errorsIn(page.sent), text: page.sent.map((s) => s.envelope).join("\n") });
}
const turnIn = (spans) => spans.find((s) => s.op === "ui.chat.turn");

test("a turn is announced at once, before anything else about it is known", async () => {
  const sent = hang();
  await sleep(20);
  const { spans } = sent();
  assert.deepEqual(spans.map((s) => s.op), ["ui.chat.started"], "a tab that dies now has still been counted");
  await sleep(500);
  const turn = turnIn(sent().spans);
  assert.deepEqual([spans[0].trace, spans[0].parent], [turn.trace, turn.id]);
});

test("a chat that hangs sends one error, tied to its trace, with nothing the visitor typed", async () => {
  const [first, second] = [hang, hang].map((start) => async () => { const sent = start(); await sleep(600); return sent(); });
  const { spans, errors, text } = await first();
  const turn = turnIn(spans);
  assert.equal(errors.length, 1);
  const [error] = errors;
  assert.deepEqual([error.message, error.level, error.release, error.tags.site], ["Chat never answered", "error", "karo-desk@test", "karo-desk"]);
  assert.deepEqual([error.contexts.trace.trace_id, error.contexts.trace.span_id], [turn.trace, turn.id]);
  assert.deepEqual([error.contexts.chat.waiting_for, error.contexts.chat.unanswered], ["model_call", "still waiting after 0.3 seconds"]);
  assert.equal(error.contexts.chat.conversation, turn.data["gen_ai.conversation.id"]);
  assert.doesNotMatch(JSON.stringify(error), /PIN|0712|number is/);
  assert.deepEqual(privateIn(text), []);
  assert.deepEqual([turn.status, turn.data["error.type"]], ["error", "Timeout"]);
  // The next one joins the same issue.
  assert.deepEqual((await second()).errors.map((e) => e.fingerprint), [error.fingerprint]);
});

test("a visitor who leaves gets an unanswered turn in the trace, and no issue", async () => {
  const sent = hang();
  page.leave();
  await sleep(600);
  const { spans, errors } = sent();
  assert.deepEqual([turnIn(spans).data["chat.unanswered"], turnIn(spans).status], ["the visitor left the page", "error"]);
  assert.deepEqual(errors, []);
});

test("the time a consent card is open does not count towards the limit", async () => {
  const sent = hang();
  await engine.onConsent({ parentSpan: hang.agent, peerLabel: "Tausi Ridge" });
  await sleep(200); // 0.7 seconds since the start, and 0.2 without the card
  assert.equal(turnIn(sent().spans), undefined, "a slow reader is not a hung chat");
  await sleep(500);
  assert.equal(sent().errors.length, 1, "it hung after the card was closed");
});

test("what a hung chat does later stays in its trace", async () => {
  const sent = hang();
  await sleep(600);
  trace.end(trace.start("tool", { parent: hang.agent, tool: "late_tool", args: {} }), { status: "ok", resultPreview: "done" });
  await sleep(50);
  await page.flush();
  const { spans } = sent(), late = spans.find((s) => s.op === "gen_ai.execute_tool");
  assert.equal(late.trace, turnIn(spans).trace);
});
