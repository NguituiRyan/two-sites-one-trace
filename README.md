# Two sites, one trace

One visitor message, two websites, two AI agents, one [Sentry](https://sentry.io) trace.

**Karo Desk** helps Kenyan parents check a school's fee letter. When a parent agrees, its agent asks the school's own agent whether the letter is real. Both agents run in the parent's browser, on the parent's own AI key. This repo traces that handoff with Sentry Agent Tracing, shows what was wrong with it, and fixes it.

Three of the first twelve test chats never answered, and none of the three was in Sentry as a chat: a span is sent when it ends. The traces also showed a consent card that promised 45 to 65 times too little, and a bank account number in a model's reply.

Read [the post on DEV](https://dev.to/nguitui/the-chats-that-hung-were-the-ones-missing-from-sentry-one-trace-across-two-websites-2m53) or watch [the two-minute film](https://youtu.be/GVL2p09i0hs).

Karo Desk's live site: https://karo-desk.vercel.app. The school, Tausi Ridge, is fictional, and so is every family and letter.

## What is here

| Path | What it is |
| --- | --- |
| `tracing/agent-tracing.js` | Turns the agent runtime's events into Sentry spans, in both sites |
| `tracing/redact.js` | Masks codes, account numbers, phone numbers and PINs before a span is made |
| `scripts/run.mjs` | Sends 12 real messages through both sites in headless Chrome, on a real model |
| `scripts/report.mjs` | Works out promised and spent tokens from the same spans Sentry receives |
| `scripts/tree.mjs` | Prints one trace as a tree |
| `sites/` | Copies of Karo Desk and Tausi Ridge, with the tracing in them |
| `scripts/compare.mjs`, `scripts/per-message.mjs` | Print the before-and-after numbers below, for one handoff and for a whole message |
| `scripts/send.mjs` | Sends recorded envelopes on to a Sentry project |
| `scripts/check.mjs` | Checks the two scripted-model chats that `.github/workflows/check.yml` runs in a real browser |
| `scripts/arrived.mjs` | Asks Sentry whether every span got there, and prints the trace links |
| `film/` | The new film, in 3D: every block stands for a recorded span. `film/README.md` says how to make it again |
| `video/` | The first film: its script, the page it is drawn from, and the renderer. `data.mjs` takes the chart shapes from the recorded spans |
| `runs/` | Each measured run: its results, and every envelope it sent |

## How one trace crosses two sites

1. The parent's message opens a new trace: `chat turn`.
2. Karo Desk's agent, its model calls and its tools are `gen_ai.*` spans under it.
3. The consent card is a span too (`human.consent`), so the parent's reading time is never blamed on an agent.
4. The school's agent is fetched and runs in the same page. Its spans sit under `agent.handoff`, tagged with the school's name.
5. The school's own tools run in a hidden frame on the school's origin. `sentry-trace` and `baggage` normally travel as HTTP headers. Here they travel inside the `postMessage` that calls the tool, and the frame continues the trace.

Browsers have no `AsyncLocalStorage`, so nothing here relies on an "active" span. Every span names its parent.

![One chat in Sentry: 29 spans, from the parent's message on Karo Desk to the clerk on the school's site. Two captures of one page, joined.](shots/sentry-trace.png)

## What it found

Twelve messages to each release, on Claude Haiku 5.5. The commit tagged `before` has the old release of both sites. The tracing that missed the hung chats is one commit earlier, `8003c22`.

| | Before | After |
| --- | --- | --- |
| Messages answered | 9 of 12 | 12 of 12 |
| Slowest first opening of the school's page (answered chats only) | 7.8 s | 21.7 s |
| Median length of a chat turn (answered chats only) | 25.5 s | 30.5 s |
| Median tokens the school's agent spent | 12,725 | 6,465 |
| Most tokens the school's agent spent | 16,067 | 9,601 |
| Median cost of one handoff | 0.19 US cents | 0.09 US cents |
| What the card told the parent | about 260 | up to 30,000 |
| Handoffs that also asked the clerk | 9 of 9 | 0 of 12 |
| Handoffs with an account number in a model's text | 8 of 9 | 0 of 12 |

- **Chats that hung.** Reading the school's tool list could fall back to asking the parent to open the school's window, with no time limit. The tracing now closes such a turn as an error, because a span that never ends is never sent.
- **A promise 45 to 65 times too low.** The consent card guessed from the length of the question. It now states a limit, and `runtime/allowance.js` does not make a call that might pass it.
- **An account number in a model's text.** One sentence in Karo Desk's instructions asked the school for it.

The new release ran with a limit of 30,000 tokens. It was lowered to 15,000 afterwards, because no chat needed more than 9,601. The old chats all ran first, and the laptop was busier for the new ones.

The whole message did not get cheaper. Both sites together used a median of 54,494 tokens before and 54,962 after: the school's agent spends half as much, and Karo Desk's own agent now makes most of the calls. `node scripts/per-message.mjs before after` prints that.

One wait is still not explained. On the new release Karo Desk waits a median of 5.6 seconds for the school's check of the letter, and the school's page runs that check in 2 milliseconds. On the old release the wait was 0.3 seconds.

`node scripts/compare.mjs before after` prints this table from the envelopes in `runs/envelopes/`. `slow-frame-before`, `slow-frame-after` and `low-limit` are single forced tests (`SLOW_FRAME_MS=12000`, `TOKEN_LIMIT=5000`).

## Release 2.1.0: the tracing

The real-model runs in `runs/` were made before this release, so their spans do not show these changes. The agents and the consent card are the same as in 2.0.0. `runs/envelopes/scripted-model-allow` and `scripted-model-hang` are two test chats on this release, from `.github/workflows/check.yml`. A script answered in them, not an AI model, and one was made to hang.

- **One conversation.** Every span has a `gen_ai.conversation.id`. It crosses to the school's frame with the trace headers.
- **Failed tool calls are errors.** The runtime closes some of them as "ok", because the model does get a text back. `tracing/failures.js` finds them. A "not found" is still an answer.
- **A chat that hangs opens an issue.** One error, "Chat never answered", tied to the chat's trace. A visitor who closes the page does not open one.
- **A turn is announced when it starts.** `ui.chat.started` is sent at once, so started minus finished counts the chats whose tab died.
- **A tool call is counted once.** The school's side of a call is now `agent.frame.tool`, not a second `gen_ai.execute_tool`.
- **A gap in the mask is closed.** Inside JSON, a code at the start of a new line was not masked. No recorded envelope holds one: `npm test` looks.

## Release 2.1.1: gaps found by reading the tracing again

No measured number changes: the two recorded turns that the tracing closed had really hung, and no recorded envelope holds a private code (`npm test` looks). The first three gaps have tests that failed before the fix.

- **A slow reader is not a hung chat.** The runtime stops its 90-second clock while the consent card is open. The tracing's own 100 seconds did not, so a parent who took long over the card could open a false "Chat never answered" issue.
- **The mask reads what people type.** It missed codes in small letters, a letter code without its dash, and phone numbers written `+254 712 345 678`.
- **Late steps stay in their trace.** What a page still did after its turn was closed as hung would have started a trace of its own.
- **Errors have better names.** A hung chat is now `Timeout`, and a visitor who closed the page is `VisitorLeft`. Both were `AgentError`.
- **Attributes.** `gen_ai.tool.type` is gone, because Sentry has deprecated it. A model's reply no longer shows empty arguments for the tools it called. The real ones are on each tool's span.
- **The check checks its own run.** The `check` workflow made two new chats and then read the older recordings kept in this repo, so it could not fail. It now reads what it has just recorded, and stops if that comes from another release.

## Run it

You need Node 22 or later, Google Chrome and an Anthropic API key. A Sentry DSN is optional: without one, the envelopes are only kept in `runs/raw/`.

```sh
npm install
cp .env.example .env     # add ANTHROPIC_API_KEY, and SENTRY_DSN if you have one
npm run build            # bundles the tracing into both sites
npm test
node scripts/run.mjs mine --only 0
node scripts/tree.mjs mine
```

With no key, `node scripts/run.mjs mine --scripted --only 0` uses the sites' own scripted demo model. That checks the tracing, not the agents, so its files are named `scripted-model-…`. The `check` workflow does this on GitHub, once with an answer and once with a model that never replies.

`npm run dev` serves both sites, so you can click through them yourself.

The page never holds the real key. A small relay on this computer adds it. Chrome must be able to open `*.localhost` addresses, which it does by default.

## Credits and licence

- The agent runtime in `sites/*/runtime` is a changed copy of [nsdeploy](https://github.com/cognizant-ai-lab/nsdeploy) (Apache 2.0). `sites/*/runtime/README.md` lists the changes made before this repo. This repo's changes are in its own commits.
- Karo Desk and Tausi Ridge were started on 21 December 2026 by the same author. They are here as they were that day, so the first commit has the bugs the traces found.
- Everything here is under the Apache License 2.0 (`LICENSE.txt`).
- AI disclosure: Claude Code, an AI agent, built the tracing, ran the tests and wrote the post. Codex, another AI agent, checked the numbers.
