// The spending limit: a partner's agents stop inside it, and the visitor's own agent does not
// feel it. Runs the real engine on two small made-up sites and a scripted model. Run: npm test
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { Allowance, PARTNER_TOKEN_LIMIT } from "../sites/karo/runtime/allowance.js";
import { Engine } from "../sites/karo/runtime/engine.js";

const LOOKUP = { name: "lookup", function: { description: "Look something up.", parameters: { type: "object", properties: { request: { type: "string" } } } }, instructions: "Reply with one fact." };
const servers = [];
let caller, partner, model;
let calls = [];
let greedy = false; // a partner agent that never stops asking its helper

const listen = (handler) => new Promise((resolve) => {
  const server = http.createServer(handler).listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}`));
  servers.push(server);
});
const site = (name, network, peers) => (req, res) => {
  const files = {
    "/agent-manifest.json": { networks: [{ name, hocon: `./${name}.json` }], llm_router: { base_url: model, mock: false }, allowed_peers: peers(), deployment: { mode: "static" } },
    [`/${name}.json`]: network(),
  };
  const file = files[req.url];
  res.writeHead(file ? 200 : 404, { "Content-Type": "application/json" }).end(JSON.stringify(file || {}));
};

/** The scripted model: it reads who is asking from the system prompt. */
async function scripted(req, res) {
  let raw = "";
  for await (const piece of req) raw += piece;
  const body = JSON.parse(raw);
  const who = body.messages[0].content.split(" ")[0];
  const answered = body.messages.some((m) => m.role === "tool");
  const usage = { prompt_tokens: Math.ceil(raw.length / 4), completion_tokens: 40 };
  calls.push({ who, max: body.max_completion_tokens, tokens: usage.prompt_tokens + 40 });
  const tool = who === "FRONT" && !answered ? "school" : who === "SCHOOL" && (greedy || !answered) ? "lookup" : null;
  const delta = tool
    ? { tool_calls: [{ index: 0, id: `c${calls.length}`, function: { name: body.tools.find((t) => t.function.name.includes(tool)).function.name, arguments: '{"request":"Is the letter real?"}' } }] }
    : { content: who === "FRONT" ? `ANSWER ${body.messages.filter((m) => m.role === "tool").at(-1)?.content}` : `${who} says yes. ${"detail ".repeat(200)}` };
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.end(`data: ${JSON.stringify({ model: "scripted", choices: [{ delta, finish_reason: tool ? "tool_calls" : "stop" }] })}\n\ndata: ${JSON.stringify({ choices: [], usage })}\n\ndata: [DONE]\n\n`);
}

before(async () => {
  model = await listen(scripted);
  partner = await listen(site("school", () => ({ llm_config: { model_name: "scripted" }, max_steps: 100, tools: [{ name: "office", function: LOOKUP.function, instructions: "SCHOOL office.", tools: ["lookup"] }, LOOKUP] }), () => []));
  caller = await listen(site("desk", () => ({ llm_config: { model_name: "scripted" }, max_steps: 100, tools: [{ name: "desk", function: { description: "Helps." }, instructions: "FRONT desk.", tools: [`${partner}/school`] }] }), () => [partner]));
});
after(() => servers.forEach((s) => { s.closeAllConnections(); s.close(); }));

async function ask() {
  calls = [];
  const engine = new Engine({ originUrl: caller, byokKey: "test", routerOverride: model, modelOverride: "scripted" });
  const cards = [];
  const notes = [];
  engine.onConsent = async (info) => { cards.push(info.est); return "allow"; };
  engine.trace.addEventListener("event", ({ detail }) => notes.push(detail));
  const result = await engine.runTurn("Check this letter with the school.");
  return { text: result.text, cards, notes, partnerTokens: calls.filter((c) => c.who !== "FRONT").reduce((sum, c) => sum + c.tokens, 0) };
}

test("an ordinary partner answers inside the limit the card states", async () => {
  greedy = false;
  const run = await ask();
  assert.deepEqual(run.cards.map((c) => c.limit), [PARTNER_TOKEN_LIMIT]);
  assert.equal(run.cards[0].totalTokens, undefined, "the card must not guess");
  assert.match(run.text, /says yes/);
  assert.ok(run.partnerTokens < PARTNER_TOKEN_LIMIT);
});

test("a partner that keeps calling its tools is stopped before the limit, and the visitor's agent hears why", async () => {
  greedy = true;
  const run = await ask();
  assert.ok(run.partnerTokens <= PARTNER_TOKEN_LIMIT, `spent ${run.partnerTokens}`);
  assert.ok(run.partnerTokens > PARTNER_TOKEN_LIMIT / 2, `stopped far too early, at ${run.partnerTokens}`);
  assert.match(run.text, /stopped at the limit of [\d,]+ tokens/);
  assert.equal(run.notes.filter((n) => n.kind === "allowance_reached").length, 1);
});

test("only the partner's replies are capped, each to the room that is left", async () => {
  greedy = false;
  await ask();
  assert.ok(calls.filter((c) => c.who === "FRONT").every((c) => c.max === undefined));
  const caps = calls.filter((c) => c.who !== "FRONT").map((c) => c.max);
  assert.ok(caps.length >= 3 && caps.every((max) => max > 0 && max < PARTNER_TOKEN_LIMIT));
});

test("a partner's own partner spends from the same allowance", () => {
  const outer = new Allowance(10000);
  outer.charge({ prompt_tokens: 6000, completion_tokens: 0 });
  const inner = new Allowance(10000, outer);
  assert.equal(inner.limit, 4000);
  inner.charge({ prompt_tokens: 1000, completion_tokens: 500 });
  assert.equal(outer.spent, 7500);
});

test("without the provider's count, a call is charged its cautious size, never nothing", () => {
  const allowance = new Allowance(10000);
  allowance.charge(null, [{ role: "user", content: "x".repeat(3000) }], [], "yes");
  assert.ok(allowance.spent > 1000);
});
