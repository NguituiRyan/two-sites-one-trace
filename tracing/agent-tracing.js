// Turns the browser agent runtime's own trace events into Sentry Agent Tracing spans.
//
// Two websites are involved. Karo Desk's agent runs in the visitor's page. When the visitor
// agrees, it calls the school's agent: the runtime fetches the school's published agent and
// runs it in the same page, and the school's own tools run in a hidden frame on the school's
// origin. This file is loaded by both origins, so one visitor message is one trace:
//
//   chat turn                                karo      ui.chat.turn
//   ├ chat started                           karo      ui.chat.started    (sent at once)
//   └ invoke_agent karo_desk                 karo      gen_ai.invoke_agent
//     ├ chat claude-haiku-5-5                karo      gen_ai.chat
//     └ execute_tool tausi_ridge             karo      gen_ai.execute_tool
//       ├ consent card                       visitor   human.consent      (time and promise)
//       ├ fetch the school's agent           karo      agent.handoff.fetch
//       └ handoff tausi_ridge                school    agent.handoff      (promise against bill)
//         └ invoke_agent school_office       school    gen_ai.invoke_agent
//           ├ chat claude-haiku-5-5          school    gen_ai.chat
//           └ execute_tool website_verify…   school    gen_ai.execute_tool
//             └ run verify_admission         school's origin, in its frame (postMessage)
//                                                      agent.frame.tool
import * as Sentry from "@sentry/browser";
import { errorType, toolError } from "./failures.js";
import { redact } from "./redact.js";

const PROVIDERS = { "api.anthropic.com": "anthropic", "api.openai.com": "openai" };
const cfg = globalThis.__TRACING__ || {};
const site = cfg.site || location.host;
// How long a turn may go without an answer, not counting the time a consent card is open. The
// runtime stops its own agents after 90 seconds, counted in the same way.
const WATCH_MS = cfg.watchMs || 100_000;
const LEFT = "the visitor left the page";

export const client = cfg.dsn
  ? Sentry.init({
      dsn: cfg.dsn,
      tunnel: cfg.tunnel || undefined,
      release: cfg.release,
      environment: cfg.environment || "local",
      tracesSampleRate: 1.0,
      // Spans come only from the agent runtime. Page loads and clicks are not recorded.
      defaultIntegrations: false,
      initialScope: { tags: { site } },
    })
  : null;

// One ID for all the chat turns of one page visit. The school's frame is a page of its own, so it
// takes the caller's ID from the trace headers instead (see `serve`).
let conversation = `chat-${crypto.randomUUID()}`;
const CONVERSATION = /^chat-[0-9a-f-]{36}$/;
// Sentry.setConversationId needs an integration that defaultIntegrations: false leaves out, and
// that one only marks gen_ai.* spans. Here every span gets the ID as it starts.
client?.on("spanStart", (span) => { if (conversation) span.setAttribute("gen_ai.conversation.id", conversation); });

const spans = new Map(); // runtime span id -> { span, kind, site, bill }
const pending = { messages: null, tools: null };

/** A site's short name in the trace, from its URL or host. Unknown sites keep their host. */
const siteName = (value) => {
  let name = String(value || "");
  // "karo.localhost:8192" on its own parses as a URL with the scheme "karo.localhost:".
  if (name.includes("://")) name = new URL(name).host;
  return cfg.names?.[name] || name;
};
const parts = (text) => [{ type: "text", content: redact(text) }];

/** Our message format for one OpenAI-style chat message. */
function toMessage(m) {
  if (m.role === "tool") {
    return { role: "tool", parts: [{ type: "tool_call_response", id: m.tool_call_id, name: m.name, content: redact(m.content) }] };
  }
  const list = m.content ? parts(m.content) : [];
  for (const call of m.tool_calls || []) {
    list.push({ type: "tool_call", id: call.id, name: call.function?.name, arguments: redact(call.function?.arguments || "{}") });
  }
  return { role: m.role, parts: list };
}

/** Every span above this one, nearest first. */
function* ancestors(id) {
  for (let entry = spans.get(id); entry; entry = spans.get(entry.parent)) yield entry;
}

const nearest = (id, kind) => {
  for (const entry of ancestors(id)) if (entry.kind === kind) return entry;
  return null;
};

/** The model that answers. The site's demo mode ignores the model it is asked for. */
const modelName = (e) => (e.mock ? "scripted model" : e.model);

const LABELS = {
  run: () => ["chat turn", "ui.chat.turn"],
  agent: (e) => [`invoke_agent ${e.agent}`, "gen_ai.invoke_agent"],
  model_call: (e) => [`chat ${modelName(e)}`, "gen_ai.chat"],
  tool: (e) => [`execute_tool ${e.tool}`, "gen_ai.execute_tool"],
  remote_fetch: (e) => [`fetch agent from ${siteName(e.peerOrigin)}`, "agent.handoff.fetch"],
  remote_call: (e) => [`handoff ${e.network}`, "agent.handoff"],
};

function open(e) {
  const label = LABELS[e.kind]?.(e);
  if (!label) return;
  const [name, op] = label;
  const above = spans.get(e.parent);
  // Whose agent is this? A handoff belongs to the site it goes to, and so does all below it.
  const owner = siteName(e.kind === "remote_call" ? e.peerOrigin : above && e.kind !== "run" ? above.site : e.origin);
  const attributes = { "agent.site": owner, "sentry.op": op };
  if (op.startsWith("gen_ai.")) attributes["gen_ai.operation.name"] = op.slice(7);
  const agent = e.kind === "agent" ? e.agent : nearest(e.parent, "agent")?.agent;
  if (agent) attributes["gen_ai.agent.name"] = agent;
  if (e.kind === "run") attributes["chat.input"] = redact(e.input);
  if (e.kind === "agent" && above?.kind === "run") {
    attributes["gen_ai.input.messages"] = JSON.stringify([{ role: "user", parts: parts(above.input) }]);
  }
  if (e.kind === "tool") {
    attributes["gen_ai.tool.name"] = e.tool;
    attributes["gen_ai.tool.call.id"] = e.callId;
    attributes["gen_ai.tool.call.arguments"] = redact(e.args);
  }
  if (e.kind === "model_call") {
    attributes["gen_ai.provider.name"] = e.mock ? "scripted" : PROVIDERS[cfg.provider || e.routerHost] || cfg.provider || e.routerHost;
    attributes["gen_ai.request.model"] = modelName(e);
    attributes["gen_ai.response.streaming"] = true;
    if (pending.messages) {
      const system = pending.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      attributes["gen_ai.system_instructions"] = redact(system); // each site writes its own, so they are checked like any other text
      attributes["gen_ai.input.messages"] = JSON.stringify(pending.messages.filter((m) => m.role !== "system").map(toMessage));
      attributes["gen_ai.tool.definitions"] = JSON.stringify((pending.tools || []).map((t) => ({ name: t.function.name, description: t.function.description })));
      attributes["prompt.system_chars"] = system.length;
      attributes["prompt.tools_chars"] = JSON.stringify(pending.tools || []).length;
      attributes["prompt.messages_chars"] = JSON.stringify(pending.messages).length - system.length;
    }
  }
  if (e.kind === "remote_call") {
    const card = [...spans.values()].reverse().find((s) => s.kind === "consent" && s.parent === e.parent);
    attributes["handoff.peer"] = e.peerOrigin;
    if (card?.promise) attributes["handoff.promised"] = card.promise;
    if (e.limit) attributes["handoff.limit"] = e.limit;
  }
  const options = { name, op, attributes, parentSpan: above?.span ?? null };
  const span = e.kind === "run"
    ? Sentry.startNewTrace(() => Sentry.startInactiveSpan({ ...options, forceTransaction: true }))
    : Sentry.startInactiveSpan(options);
  spans.set(e.id, { id: e.id, kind: e.kind, parent: e.parent, span, site: owner, agent: e.agent, input: e.input, at: performance.now(), promise: attributes["handoff.promised"], bill: { in: 0, out: 0, calls: 0 }, bySite: new Map() });
  if (e.kind === "run") {
    announce(span, owner);
    watch(e.id);
  }
}

/**
 * Say at once that a turn began. The watchdog below lives in the tab it watches, so a tab that
 * crashes takes it along, and the turn is never sent. This small span has left by then: turns
 * started minus turns finished is the number of chats nobody heard from.
 */
function announce(run, owner) {
  Sentry.startInactiveSpan({ name: "chat started", op: "ui.chat.started", parentSpan: run, attributes: { "agent.site": owner } }).end();
  void Sentry.flush(2000);
}

/** Give up on a turn after WATCH_MS. The time that a consent card is open belongs to the visitor. */
function watch(id, wait = WATCH_MS) {
  const run = spans.get(id);
  run.watch = setTimeout(() => {
    const now = performance.now();
    const card = [...spans.values()].find((s) => s.kind === "consent" && !s.done && nearest(s.id, "run") === run);
    const left = WATCH_MS - (now - run.at) + (run.waited || 0) + (card ? now - card.at : 0);
    if (left > 0) watch(id, left); else giveUp(id, `still waiting after ${WATCH_MS / 1000} seconds`);
  }, wait);
}

/** End a span as an error. */
function fail(span, message) {
  span.setAttribute("error.type", errorType(message));
  span.setStatus({ code: 2, message: redact(message).slice(0, 200) });
}

function close(e) {
  const entry = spans.get(e.id);
  if (!entry || entry.done) return;
  entry.done = true;
  clearTimeout(entry.watch);
  const { span } = entry;
  if (e.kind === "model_call") {
    const input = e.usage?.prompt_tokens;
    const output = e.usage?.completion_tokens;
    span.setAttributes({
      "gen_ai.response.model": e.respModel || e.model,
      "gen_ai.response.finish_reasons": JSON.stringify([e.finishReason || e.status]),
      "gen_ai.output.messages": JSON.stringify([{ role: "assistant", parts: [
        ...(entry.text ? parts(entry.text) : []),
        // Only the names are known here. The arguments are on each call's own span.
        ...(e.toolCalls || []).map((name) => ({ type: "tool_call", name })),
      ] }]),
      "reply.chars": e.contentChars ?? 0,
      ...(entry.first ? { "gen_ai.response.time_to_first_chunk": (entry.first - entry.at) / 1000 } : {}),
      ...(Number.isFinite(input) ? { "gen_ai.usage.input_tokens": input, "gen_ai.usage.output_tokens": output, "gen_ai.usage.total_tokens": input + output } : {}),
    });
    // An agent's answer is the text of its last model call. (The runtime announces the answer
    // too, but only after it has closed the agent's span.)
    const caller = spans.get(entry.parent);
    if (caller?.kind === "agent" && !e.toolCalls?.length) caller.reply = entry.text || "";
    // Add this call to the bill of everything above it, and to the turn's bill by site.
    for (const up of ancestors(entry.parent)) {
      up.bill.in += input || 0; up.bill.out += output || 0; up.bill.calls += 1;
      up.bySite.set(entry.site, (up.bySite.get(entry.site) || 0) + (input || 0) + (output || 0));
    }
  }
  if (e.kind === "tool") span.setAttribute("gen_ai.tool.call.result", redact(e.resultPreview || ""));
  if (e.kind === "agent" && entry.reply !== undefined) {
    span.setAttribute("gen_ai.output.messages", JSON.stringify([{ role: "assistant", parts: parts(entry.reply) }]));
  }
  if (e.kind === "agent" || e.kind === "run" || e.kind === "remote_call") {
    // "token" in a custom attribute name can be scrubbed by Sentry's server, so these say "spend".
    span.setAttributes({ "spend.in": entry.bill.in, "spend.out": entry.bill.out, "spend.total": entry.bill.in + entry.bill.out, "spend.model_calls": entry.bill.calls });
  }
  if (e.kind === "remote_call" && entry.promise) {
    span.setAttribute("handoff.times_promise", Math.round(((entry.bill.in + entry.bill.out) / entry.promise) * 10) / 10);
  }
  if (e.kind === "run") {
    const own = entry.bySite.get(entry.site) || 0;
    const total = entry.bill.in + entry.bill.out;
    span.setAttributes({
      "spend.own_site": own,
      "spend.other_sites": total - own,
      "human.wait_ms": Math.round(entry.waited || 0),
      "chat.reply_chars": (e.answerPreview || "").trim().length,
      "chat.silent": e.status !== "error" && !(e.answerPreview || "").trim(),
    });
  }
  // The runtime closes some failed tool calls as "ok" (tracing/failures.js).
  const failure = e.status === "error" ? e.error || "error" : e.kind === "tool" ? toolError(e.resultPreview) : null;
  if (failure) fail(span, failure); else span.setStatus({ code: 1 });
  span.end();
  if (e.kind === "run") {
    for (const [id, s] of spans) if (s.done && !s.hung) spans.delete(id);
    void Sentry.flush(2000);
  }
}

/**
 * Close a turn that has no answer. A span is only sent when it ends, so a chat that hangs would
 * otherwise leave no `chat turn` behind: the worst failure would be the one nobody sees.
 */
function giveUp(id, why) {
  const run = spans.get(id);
  if (!run || run.done) return;
  const below = [...spans.values()].filter((s) => !s.done && [...ancestors(s.id)].includes(run));
  run.span.setAttribute("chat.unanswered", why);
  // The page may still finish some of these. They are kept, so that what it does then lands in
  // this trace and not in a new one of its own.
  for (const s of below) s.hung = true;
  // A chat that hung in front of a waiting visitor is a fault to look into, so it opens an issue.
  // A visitor may close the page at any time and for any reason, so leaving does not.
  if (why !== LEFT) openIssue(run, below.at(-1), why);
  for (const s of below.reverse()) close({ id: s.id, kind: s.kind, status: "error", error: `No answer: ${why}` });
}

/**
 * Send one Sentry error for a turn that hung. A span with an error status is not an issue, so
 * without this nobody is told. It is tied to the turn's span, so the issue links to the trace. It
 * holds none of the chat's text. The SDK adds the release, and `site` is a tag on everything.
 */
function openIssue(run, waitingFor, why) {
  Sentry.withActiveSpan(run.span, () => Sentry.captureEvent({
    message: "Chat never answered",
    level: "error",
    fingerprint: ["chat-never-answered", run.site],
    contexts: { chat: { unanswered: why, waiting_for: waitingFor.kind, waiting_for_site: waitingFor.site, conversation } },
  }));
}

/** Follow one runtime TraceBus. `chat` is LlmClient.prototype, wrapped to see each prompt. */
export function follow({ trace, engine, LlmClient }) {
  if (!client) return;
  const original = LlmClient.prototype.chat;
  LlmClient.prototype.chat = function tracedChat(options) {
    // chat() opens its trace event before its first await, so these are still set then.
    pending.messages = options.messages;
    pending.tools = options.tools;
    const result = original.call(this, options);
    pending.messages = pending.tools = null;
    return result;
  };
  trace.addEventListener("event", ({ detail: e }) => {
    if (e.phase === "start") open(e);
    else if (e.phase === "end") close(e);
    else if (e.phase === "update" && e.streamChunk) {
      const entry = spans.get(e.id);
      if (entry) { entry.first ??= performance.now(); entry.text = (entry.text || "") + e.streamChunk; }
    } else if (e.phase === "note" && e.kind === "allowance_reached") {
      spans.get(e.parent)?.span.setAttribute("handoff.stopped", true);
    }
  });
  addEventListener("pagehide", () => { for (const s of [...spans.values()]) if (s.kind === "run") giveUp(s.id, LEFT); });
  // The time a consent card is open belongs to the visitor, so it is a span of its own.
  const ask = engine.onConsent;
  engine.onConsent = async (info) => {
    const id = `consent-${crypto.randomUUID()}`;
    const above = spans.get(info.parentSpan);
    const span = Sentry.startInactiveSpan({
      name: `consent card for ${info.peerLabel}`, op: "human.consent", parentSpan: above?.span ?? null,
      attributes: {
        "agent.site": "visitor", "consent.peer": info.peerOrigin, "consent.request": redact(info.requestText || ""),
        "consent.promised": info.est?.totalTokens || 0, ...(info.est?.limit ? { "consent.limit": info.est.limit } : {}),
      },
    });
    const shown = performance.now();
    const entry = { id, kind: "consent", parent: info.parentSpan, span, site: "visitor", at: shown, promise: info.est?.totalTokens, limit: info.est?.limit, bill: {}, bySite: new Map() };
    spans.set(id, entry);
    try {
      const decision = await ask(info);
      span.setAttribute("consent.decision", decision || "allow");
      return decision;
    } finally {
      entry.done = true;
      span.end();
      const run = nearest(info.parentSpan, "run");
      if (run) run.waited = (run.waited || 0) + performance.now() - shown;
    }
  };
}

// The two hooks the postMessage bridge uses. sentry-trace and baggage normally travel as HTTP
// headers; here they travel inside the message to the school's frame, with the conversation ID.
globalThis.__agentTracing = client && {
  headersFor(parentSpan) {
    const span = spans.get(parentSpan)?.span;
    return span ? { ...Sentry.getTraceData({ span }), conversation } : null;
  },
  /** The wait for a partner's hidden frame, or for the visitor to open its window instead. */
  frame(parentSpan, peer, how = "frame") {
    const above = spans.get(parentSpan);
    if (!above) return null;
    const asked = how === "window";
    const span = Sentry.startInactiveSpan({
      name: asked ? `ask the visitor to open a window on ${siteName(peer)}` : `open frame on ${siteName(peer)}`,
      op: asked ? "human.window" : "agent.frame.open", parentSpan: above.span,
      attributes: { "agent.site": asked ? "visitor" : above.site },
    });
    const id = `frame-${crypto.randomUUID()}`;
    spans.set(id, { id, kind: "frame", parent: parentSpan, span, site: above.site, bill: {}, bySite: new Map() });
    return { end: () => close({ id, kind: "frame", status: "ok" }) };
  },
  /**
   * Run one action in this site's frame, inside the caller's trace. The caller's span is the
   * gen_ai.execute_tool. This one is the same call seen from the other side, so it has an op of
   * its own: with the same op, Sentry would count the call twice. (Sentry's list of ops does the
   * same for MCP: gen_ai.execute_tool for the call, mcp.server for the side that serves it.)
   */
  serve(headers, action, caller, run) {
    if (!headers) return run();
    // The ID comes from another website, so anything that is not in our own form is ignored.
    conversation = CONVERSATION.test(headers.conversation) ? headers.conversation : null;
    return Sentry.continueTrace({ sentryTrace: headers["sentry-trace"], baggage: headers.baggage }, () =>
      Sentry.startSpan({
        name: `run ${action}`, op: "agent.frame.tool",
        attributes: { "frame.action": action, "agent.site": site, "bridge.caller": caller },
      }, async (span) => {
        // An action that answers "not found" returns. Only one that throws has failed.
        try { return await run(); } catch (error) { fail(span, String(error?.message || error)); throw error; }
      }));
  },
  flush: () => Sentry.flush(2000),
};
