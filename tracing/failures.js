// Which finished tool calls failed. The runtime closes some failed calls as "ok", because the
// model does get a text back: the error. In Sentry they must count as errors.

/** Why this tool call failed, read from the start of its result. Null when it did not. */
export function toolError(result) {
  const text = String(result || "");
  // The runtime's own error texts: a tool that does not exist, a REST call, an MCP server.
  if (/^(Error: |Error calling |MCP tool error: )/.test(text)) return text;
  // A website action answers with a receipt. "unknown" means that the action threw, or that
  // nobody answered in time. "succeeded" is an answer, even when the answer is "not found",
  // and "cancelled" is the visitor's own choice. The result may be cut short, so it is not JSON.
  const receipt = text.match(/^\{"action":"[^"]*","requestId":"[^"]*","status":"unknown","error":"((?:[^"\\]|\\.)*)/);
  return receipt ? receipt[1] || "no reason given" : null;
}

/** A short, fixed name for error.type, so that failures of one kind can be counted together. */
export function errorType(message) {
  if (/unknown tool/i.test(message)) return "UnknownTool";
  // A partner's frame that does not open in time says "bridge unavailable". "Still waiting" is
  // our own watchdog, which closed a chat that hung.
  if (/timed out|bridge unavailable|still waiting/i.test(message)) return "Timeout";
  if (/the visitor left/i.test(message)) return "VisitorLeft";
  return "AgentError";
}
