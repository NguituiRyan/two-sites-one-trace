// One page of a site, without a browser. It gives tracing/agent-tracing.js the few globals that it
// reads, and keeps every envelope that the real Sentry SDK tries to send. Nothing leaves this
// computer. Two pages in a browser share no memory, so each one here gets a thread or a process.
export const KARO = "http://karo.localhost:8192";
export const TAUSI = "http://tausi.localhost:8193";

export async function openPage(origin, settings = {}) {
  const sent = [];
  const listeners = {};
  globalThis.location = new URL(origin);
  globalThis.addEventListener = (type, run) => { (listeners[type] ||= []).push(run); };
  globalThis.fetch = async (url, { body }) => { sent.push({ origin, envelope: String(body) }); return new Response("{}"); };
  globalThis.__TRACING__ = {
    site: origin === KARO ? "karo-desk" : "tausi-ridge", names: { "karo.localhost:8192": "karo-desk", "tausi.localhost:8193": "tausi-ridge" },
    dsn: "https://0123456789abcdef0123456789abcdef@o0.ingest.sentry.io/0", release: "karo-desk@test", ...settings,
  };
  const { follow } = await import("../tracing/agent-tracing.js");
  return { sent, follow, bridge: globalThis.__agentTracing, flush: () => globalThis.__agentTracing.flush(), leave: () => listeners.pagehide.forEach((run) => run()) };
}
