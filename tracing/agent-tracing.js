// Turns the browser agent runtime's own trace events into Sentry Agent Tracing spans.
//
// Two websites are involved. Karo Desk's agent runs in the visitor's page. When the visitor
// agrees, it calls the school's agent: the runtime fetches the school's published agent and
// runs it in the same page, and the school's own tools run in a hidden frame on the school's
// origin. This file is loaded by both origins, so one visitor message is one trace:
//
//   chat turn                                karo      ui.chat.turn
//   └ invoke_agent karo_desk                 karo      gen_ai.invoke_agent
//     ├ chat claude-haiku-5-5                karo      gen_ai.chat
//     └ execute_tool tausi_ridge             karo      gen_ai.execute_tool
//       ├ consent card                       visitor   human.consent      (time and promise)
//       ├ fetch the school's agent           karo      agent.handoff.fetch
//       └ handoff tausi_ridge                school    agent.handoff      (promise against bill)
//         └ invoke_agent school_office       school    gen_ai.invoke_agent
//           ├ chat claude-haiku-5-5          school    gen_ai.chat
//           └ execute_tool website_verify…   school    gen_ai.execute_tool
//             └ verify_admission             school's origin, in its frame (postMessage)
import * as Sentry from "@sentry/browser";
import { redact } from "./redact.js";

const PROVIDERS = { "api.anthropic.com": "anthropic", "api.openai.com": "openai" };
const cfg = globalThis.__TRACING__ || {};
const site = cfg.site || location.host;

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

const conversation = `chat-${crypto.randomUUID()}`;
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

const LABELS = {
  run: () => ["chat turn", "ui.chat.turn"],
  agent: (e) => [`invoke_agent ${e.agent}`, "gen_ai.invoke_agent"],
  model_call: (e) => [`chat ${e.model}`, "gen_ai.chat"],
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
    attributes["gen_ai.tool.type"] = e.toolKind;
    attributes["gen_ai.tool.call.id"] = e.callId;
    attributes["gen_ai.tool.call.arguments"] = redact(e.args);
  }
  if (e.kind === "model_call") {
    attributes["gen_ai.provider.name"] = PROVIDERS[cfg.provider || e.routerHost] || cfg.provider || e.routerHost;
    attributes["gen_ai.request.model"] = e.model;
    attributes["gen_ai.response.streaming"] = true;
    if (pending.messages) {
      const system = pending.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      attributes["gen_ai.system_instructions"] = system;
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
  if (e.kind === "run") watch(e.id);
}

/** A message gets 90 seconds, not counting the time a consent card is open. */
function watch(id) {
  const run = spans.get(id);
  run.watch = setTimeout(() => {
    const cardOpen = [...spans.values()].some((s) => s.kind === "consent" && !s.done);
    if (cardOpen) watch(id); else giveUp(id, "still waiting after 100 seconds");
  }, 100_000);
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
        ...(e.toolCalls || []).map((name) => ({ type: "tool_call", id: name, name, arguments: "{}" })),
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
  if (e.status === "error") {
    span.setAttribute("error.type", "AgentError");
    span.setStatus({ code: 2, message: redact(e.error || "error").slice(0, 200) });
  } else {
    span.setStatus({ code: 1 });
  }
  span.end();
  if (e.kind === "run") {
    for (const [id, s] of spans) if (s.done) spans.delete(id);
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
  for (const s of below.reverse()) close({ id: s.id, kind: s.kind, status: "error", error: `No answer: ${why}` });
}

/** Follow one runtime TraceBus. `chat` is LlmClient.prototype, wrapped to see each prompt. */
export function follow({ trace, engine, LlmClient }) {
  if (!client) return;
  Sentry.setConversationId(conversation);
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
  addEventListener("pagehide", () => { for (const s of [...spans.values()]) if (s.kind === "run") giveUp(s.id, "the visitor left the page"); });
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
    const entry = { id, kind: "consent", parent: info.parentSpan, span, site: "visitor", promise: info.est?.totalTokens, limit: info.est?.limit, bill: {}, bySite: new Map() };
    spans.set(id, entry);
    const shown = performance.now();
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
// headers; here they travel inside the message to the school's frame.
globalThis.__agentTracing = client && {
  headersFor(parentSpan) {
    const span = spans.get(parentSpan)?.span;
    return span ? Sentry.getTraceData({ span }) : null;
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
  serve(headers, action, caller, run) {
    if (!headers) return run();
    return Sentry.continueTrace({ sentryTrace: headers["sentry-trace"], baggage: headers.baggage }, () =>
      Sentry.startSpan({
        name: `execute_tool ${action}`, op: "gen_ai.execute_tool",
        attributes: { "gen_ai.operation.name": "execute_tool", "gen_ai.tool.name": action, "agent.site": site, "bridge.caller": caller },
      }, run));
  },
  flush: () => Sentry.flush(2000),
};
