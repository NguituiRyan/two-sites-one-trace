---
title: "The chats that hung were the ones missing from Sentry: one trace across two websites"
published: false
tags: devchallenge, sentrychallenge
---

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02)*

## What I Built

A Kenyan parent gets a Grade 10 admission letter. Is the letter real? Are the fees legal? Is that bank account really the school's?

[Karo Desk](https://karo-desk.vercel.app) helps them check. Its agent reads the letter, compares the fees with the rules, and then asks one more question: *may I ask the school's own website?* If the parent clicks **Allow**, a second agent joins in. It belongs to the school's site, and it answers on the parent's behalf.

- **The agents:** `karo_desk` on one website, and `tausi_ridge` with its `admissions_clerk` on another. The school, the families and the letters are all made up.
- **The model:** Claude Haiku 5.5, on the parent's own API key.
- **The harness:** a changed copy of [nsdeploy](https://github.com/cognizant-ai-lab/nsdeploy), an agent runtime that runs entirely in the browser. There is no agent server at all.

That last point is what made this worth tracing. When two websites' agents work on one question, inside a browser tab, with somebody else's key, who is slow? Who spends the money? And who sees the private details?

I started Karo Desk on 21 December, for another event. The tracing, the measurements and the fixes in this post are new, and made for this challenge.

## Demo

{{VIDEO}}

You can try the live site at [karo-desk.vercel.app](https://karo-desk.vercel.app). It does not send traces, because a parent's chat is not my test data. The traced copy is in the repo and runs on your own computer with your own key.

## Code

{{REPO}}

The commit tagged `before` has every bug in this post.

## How I Traced My Agent with Sentry

I used `@sentry/browser` 11.29 with hand-made `gen_ai.*` spans, because no Sentry integration knows this runtime. The runtime already announces what it does on a small event bus, so one file, [`tracing/agent-tracing.js`]({{REPO}}/blob/main/tracing/agent-tracing.js), turns those events into spans:

| In the trace | Span | What it holds |
| --- | --- | --- |
| One message from the parent | `chat turn` | The site, and what the whole message cost |
| An agent | `gen_ai.invoke_agent` | Agent name, and which site it belongs to |
| A model call | `gen_ai.chat` | Model, input and output tokens, messages |
| A tool call | `gen_ai.execute_tool` | Tool name, arguments, result |
| The parent reading the consent card | `human.consent` | What the card promised, and the answer |
| The other site's agent | `agent.handoff` | Promised tokens, and tokens really spent |
| A hidden page opening on the other site | `agent.frame.open` | How long the visitor waited for it |

Two parts were harder than I expected.

**Crossing to the other website.** Normally `sentry-trace` and `baggage` travel as HTTP headers. Here there is no HTTP request to put them on: the school's tools run in a hidden frame on the school's own origin, and the two pages talk through `postMessage`. So the headers travel inside the message.

```js
// Karo Desk's page: send the trace along with the tool call
executor.request("execute", { name, args, requestId, slyData, trace: headersFor(traceParent) });

// The school's frame: carry on with the same trace
Sentry.continueTrace({ sentryTrace: trace["sentry-trace"], baggage: trace.baggage }, () => runTool());
```

**There is no "current span" in a browser.** Node has `AsyncLocalStorage`. Browsers do not, and here two agents can be busy at once. So nothing relies on an active span: every span is started with its parent named.

Before a span is made, [`tracing/redact.js`]({{REPO}}/blob/main/tracing/redact.js) replaces letter codes, account numbers, phone numbers and PINs with labels such as `[account]`. A test fails if a recorded envelope holds one. That choice turned out to find a bug.

## What the Traces Showed

I sent the same 12 messages to both releases, in English and Swahili, on the real model. A script plays the parent. It takes 1.5 seconds to click **Allow**.

### 1. The worst failure left no trace

Three of the first 12 chats never answered. When I went to look at them, they were not there. Each had a few finished model calls, and no `chat turn` to hold them together.

The reason is simple once you see it. **A span is sent when it ends.** A chat that hangs never ends. So a dashboard built on finished turns would have shown nine healthy chats out of nine.

I fixed the tracing first. A turn with no answer after 100 seconds is now closed as an error, with a `chat.unanswered` attribute, and so is a turn whose visitor closes the tab. I also gave the hidden frame its own span. Then I made the school's frame slow on purpose (12 seconds), and the hang explained itself:

```
chat turn                                      100.01s  error: no answer
  invoke_agent karo_desk
    execute_tool tausi_ridge                    97.26s
      consent card for Tausi Ridge               1.65s
      fetch agent from tausi-ridge              95.60s
        open frame on tausi-ridge               10.01s
        ask the visitor to open a window        85.57s
```

The frame had 10 seconds to open. On a busy laptop it sometimes needed more. The runtime then fell back to asking the parent to open the school's window "so you can check and finish this there". There was nothing to check and nothing to finish: it only wanted a list of the school's tools. And it waited for that click with no time limit.

{{SHOT second-card-before}}

**The fix:** reading a list never asks the parent for anything. The frame gets 25 seconds. If that is not enough, the call fails and the agent says it could not reach the school.

### 2. The card promised 250 tokens. The other agent spent 12,700

The consent card tells the parent what they are agreeing to: `est. ~252 tokens`. Because the promise and the spending sit on the same `agent.handoff` span, they were easy to compare.

| | Promised | Really spent |
| --- | --- | --- |
| Smallest of 9 handoffs | 264 | 11,772 |
| Middle | 266 | 12,725 |
| Largest | 248 | 16,067 |

The estimate was the length of the question. It left out everything the school's agent did next: its instructions, its tools and four or five model calls. It was wrong by **45 to 65 times**, every time.

In money this is small. At Haiku's prices ($0.10 per million input tokens, $0.50 per million output) a handoff costs about a fifth of a US cent. But it is the parent's key, the other website decides how much to spend, and nothing would have stopped it at 16,067, or at a million.

**The fix:** nobody can know the cost before the other agent runs, so the card no longer guesses. It states a limit, {{LIMIT}} tokens, and the runtime keeps it. A call that might go over is not made.

### 3. My privacy mask was in the wrong place

The school's agent has a clear rule: never repeat an account number. The account travels to Karo Desk by a private route that no model reads.

But in {{8 of 9}} handoffs, the school's reply contained `[account]`. That label is my own mask. For it to appear there, a real account number must have been in the text that a model wrote.

One sentence in **Karo Desk's** instructions was to blame. It told the agent to ask the school for "the school's official fee structure and payment account", which the private route delivers anyway. So the school's agent went to its clerk, in all nine handoffs, to fetch something it was not allowed to say. Then it said it. The clerk alone was 41% of what the school spent.

**The fix:** one sentence on each site. Karo Desk asks only whether the letter is genuine, and the school's agent answers that without the clerk.

### Before and after

{{TABLE}}

### What I would not claim

{{LIMITS}}

## Traces and Screenshots

{{SHOTS}}

## What I learned

- **Look for what is missing.** I would have trusted a clean dashboard. Counting messages sent against turns received is now part of my test script.
- **Put the promise on the same span as the result.** Neither number looked odd alone.
- **Give the human a span.** Without it, the parent's reading time would have been blamed on an agent, and the request for a second window would have stayed invisible.

*Built with help from Claude Code. Every number comes from the recorded runs in the repo.*
