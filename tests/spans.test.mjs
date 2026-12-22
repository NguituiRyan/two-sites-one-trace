// What Sentry is sent for one chat, on both origins. The runtime's own event bus, tool calls and
// action receipts run here, with the real Sentry SDK, and without a browser. Run: npm test
import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { Worker } from "node:worker_threads";
import { errorsIn, report, spansIn, spansOf, toolCallsIn } from "../scripts/report.mjs";
import { ActionRegistry } from "../sites/karo/runtime/actions.js";
import { LlmClient } from "../sites/karo/runtime/llm.js";
import { executeToolCalls } from "../sites/karo/runtime/runner.js";
import { TraceBus } from "../sites/karo/runtime/trace.js";
import { toolError } from "../tracing/failures.js";
import { KARO, openPage, TAUSI } from "./page.mjs";

const HERE = "karo.localhost:8192", THERE = "tausi.localhost:8193";
const trace = new TraceBus();
const engine = { onConsent: async () => "allow" };
const registry = new ActionRegistry();
const school = { base: TAUSI, network: "tausi_ridge" };
let page, frame, spans, errors;

/** Ask the school's frame, as runtime/action-transport.js does: the trace goes in the message. */
async function askFrame(name, traceParent) {
  frame.postMessage(structuredClone({ name, caller: KARO, trace: page.bridge.headersFor(traceParent) }));
  const [reply] = await once(frame, "message");
  page.sent.push(...reply.sent);
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
}

const action = (name, run, more) => registry.register(school, { name, description: name, effect: "read", availability: "bridge", inputSchema: { type: "object", properties: {} }, ...more }, run);

before(async () => {
  page = await openPage(KARO);
  frame = new Worker(new URL("./school-frame.mjs", import.meta.url));
  page.follow({ trace, engine, LlmClient });
  const refs = {
    website_verify_admission: action("verify_admission", (args, { traceParent }) => askFrame("verify_admission", traceParent)),
    website_get_reporting_info: action("get_reporting_info", (args, { traceParent }) => askFrame("get_reporting_info", traceParent)),
    website_slow: action("slow", () => new Promise(() => {}), { timeoutMs: 100 }),
  };

  // One chat with a consent card, a handoff, and four tool calls: an honest "not found", an action
  // that throws on the school's side, one that never answers, and a tool that does not exist.
  const run = trace.start("run", { origin: HERE, input: "Check this letter with the school." });
  const agent = trace.start("agent", { parent: run, origin: HERE, agent: "karo_desk" });
  const model = new LlmClient({ baseUrl: "browser://mock", trace, mock: true });
  await model.chat({ model: "claude-haiku-5-5", messages: [{ role: "user", content: "Check this letter." }], tools: [], origin: HERE, parentSpan: agent });
  await engine.onConsent({ parentSpan: agent, peerLabel: "the school", peerOrigin: THERE, requestText: "Is it real?", est: { limit: 15000 } });
  const fetching = trace.start("remote_fetch", { parent: agent, origin: HERE, peerOrigin: THERE });
  page.bridge.frame(fetching, THERE).end();
  trace.end(fetching);
  const handoff = trace.start("remote_call", { parent: agent, origin: HERE, peerOrigin: THERE, network: "tausi_ridge", limit: 15000 });
  const office = trace.start("agent", { parent: handoff, origin: THERE, agent: "school_office" });
  const ctx = { trace, displayOrigin: THERE, actions: registry, baseOrigin: TAUSI, network: { name: "tausi_ridge" }, isTop: false, manifest: { actions: { agentTools: ["verify_admission", "get_reporting_info", "slow"] } } };
  for (const name of [...Object.keys(refs), "website_get_school_state"]) {
    await executeToolCalls(ctx, [{ id: name, name, args: {}, entry: refs[name] && { kind: "website", ref: refs[name] } }], office, []);
  }
  trace.end(office);
  trace.end(handoff);
  trace.end(agent);
  trace.end(run, { answerPreview: "The school does not know this letter." });
  await page.bridge.flush();
  spans = spansIn(page.sent);
  errors = errorsIn(page.sent);
});
after(() => frame.terminate());

const named = (name) => spans.find((s) => s.name === name);

test("every span on both origins carries the same conversation ID", () => {
  assert.deepEqual([...new Set(spans.map((s) => s.origin))].sort(), [KARO, TAUSI]);
  assert.deepEqual([...new Set(spans.map((s) => s.op))].sort(), [
    "agent.frame.open", "agent.frame.tool", "agent.handoff", "agent.handoff.fetch", "gen_ai.chat",
    "gen_ai.execute_tool", "gen_ai.invoke_agent", "human.consent", "ui.chat.started", "ui.chat.turn",
  ]);
  const ids = new Set(spans.map((s) => s.data["gen_ai.conversation.id"]));
  assert.equal(ids.size, 1, `ids: ${[...ids]}`);
  assert.match([...ids][0], /^chat-[0-9a-f-]{36}$/);
  assert.equal(new Set(spans.map((s) => s.trace)).size, 1);
});

test("the school's frame does not take a stranger's text as the conversation ID", async () => {
  frame.postMessage({ name: "verify_admission", caller: KARO, trace: { conversation: "call 0712 345 678" } });
  const [{ sent }] = await once(frame, "message");
  assert.equal(spansIn(sent)[0].data["gen_ai.conversation.id"], undefined);
});

test("a failed tool call is an error with a type, on both origins", () => {
  const failed = Object.fromEntries(spans.filter((s) => s.status === "error").map((s) => [s.name, s.data["error.type"]]));
  assert.deepEqual(failed, {
    "execute_tool website_get_reporting_info": "AgentError", "run get_reporting_info": "AgentError",
    "execute_tool website_slow": "Timeout", "execute_tool website_get_school_state": "UnknownTool",
  });
  assert.match(named("run get_reporting_info").data["sentry.status.message"], /records are closed/);
});

test("an honest \"not found\" is an answer, not a failure", () => {
  const call = named("execute_tool website_verify_admission");
  assert.match(call.data["gen_ai.tool.call.result"], /"genuine":false/);
  assert.deepEqual([call.status, named("run verify_admission").status], ["ok", "ok"]);
});

test("the three failed calls in the 24 recorded chats are found, and no others", () => {
  const failed = ["before", "after"].flatMap((run) => toolCallsIn(spansOf(run))).filter((s) => toolError(s.data["gen_ai.tool.call.result"]));
  assert.deepEqual(failed.map((s) => s.data["gen_ai.tool.name"]).sort(), ["website_get_reporting_info", "website_get_school_state", "website_get_school_state"]);
});

test("one tool call is one gen_ai.execute_tool, and the frame's side is its child", () => {
  const calls = spans.filter((s) => s.op === "gen_ai.execute_tool");
  assert.equal(calls.length, 4);
  const inside = spans.filter((s) => s.op === "agent.frame.tool");
  assert.deepEqual(inside.map((s) => s.parent), [named("execute_tool website_verify_admission").id, named("execute_tool website_get_reporting_info").id]);
  assert.ok(inside.every((s) => Object.keys(s.data).filter((k) => k.startsWith("gen_ai.")).join() === "gen_ai.conversation.id"));
});

test("older recordings count each tool call once too", () => {
  assert.deepEqual(["before", "after"].map((run) => report(run).totals.toolCalls), [79, 73]);
});

test("the site's demo model is never recorded as a real one", () => {
  const call = named("chat scripted model");
  assert.deepEqual([call.data["gen_ai.request.model"], call.data["gen_ai.provider.name"]], ["scripted model", "scripted"]);
});

test("an answered chat opens no issue", () => assert.deepEqual(errors, []));
