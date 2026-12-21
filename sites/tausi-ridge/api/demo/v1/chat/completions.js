// POST /api/demo/v1/chat/completions: the site's no-key demo router (llm_router.base_url,
// with mock: true). It streams OpenAI-style chunks from the scripted model. It takes no key
// and calls no AI provider, so it costs nothing and needs no secret. A visitor who adds
// their own key goes to their provider instead, never here.
import { nextStep, toSse } from "../../../_lib/scripted-model.js";

const MAX_BODY = 400000;

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  let raw = typeof req.body === "string" ? req.body : "";
  if (!raw) {
    for await (const piece of req) {
      raw += piece;
      if (raw.length > MAX_BODY) {
        throw new Error("too large");
      }
    }
  }
  return JSON.parse(raw || "{}");
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "text/plain");
    res.end("Use POST.");
    return;
  }
  let body;
  try {
    body = await readBody(req);
  } catch {
    res.statusCode = 400;
    res.setHeader("Content-Type", "text/plain");
    res.end("The request was not valid JSON, or was too large.");
    return;
  }
  const step = nextStep(body);
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Nsdeploy-LLM-Route", "mock");
  for (const line of toSse(step)) {
    res.write(line);
    if (step.say) {
      await new Promise((resolve) => setTimeout(resolve, 18));
    }
  }
  res.end();
}
