---
title: "The chats that hung were the ones missing from Sentry: one trace across two websites"
published: true
tags: devchallenge, sentrychallenge
cover_image: https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/cover.png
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

{% youtube fnctimqDBFU %}

You can try the live site at [karo-desk.vercel.app](https://karo-desk.vercel.app). It does not send traces, because a parent's chat is not my test data. When I published this post, it still ran the old version, with the bugs below. The three fixes went live there the same day. The traced copy is in the repo and runs on your own computer with your own key.

## Code

{% github NguituiRyan/two-sites-one-trace %}

The commit tagged `before` has every bug in this post.

## How I Traced My Agent with Sentry

I used `@sentry/browser` 11.29 with hand-made `gen_ai.*` spans, because no Sentry integration knows this runtime. The runtime already announces what it does on a small event bus, so one file, [`tracing/agent-tracing.js`](https://github.com/NguituiRyan/two-sites-one-trace/blob/main/tracing/agent-tracing.js), turns those events into spans:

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

Before a span is made, [`tracing/redact.js`](https://github.com/NguituiRyan/two-sites-one-trace/blob/main/tracing/redact.js) replaces letter codes, account numbers, phone numbers and PINs with labels such as `[account]`. A test fails if a recorded envelope holds one. That choice turned out to find a bug.

One thing about how the data got to Sentry. A small tunnel on my laptop kept a copy of every envelope the browser sent, and I sent those copies on to Sentry afterwards with [`scripts/send.mjs`](https://github.com/NguituiRyan/two-sites-one-trace/blob/main/scripts/send.mjs). The spans are the original ones, with their original times. The same envelopes are in the repo, so you can check every number below without an account.

## What the Traces Showed

I sent the same 12 messages to the old and the new release, in English and Swahili, on the real model. A script plays the parent. It takes 1.5 seconds to click **Allow**.

### 1. The worst failure left no trace

On the old release, three of the 12 chats never answered. When I went to look at them, they were not there. Each had a few finished model calls, and no `chat turn` to hold them together.

The reason is simple once you see it. **A span is sent when it ends.** A chat that hangs never ends. So a dashboard built on finished turns would have shown nine healthy chats out of nine.

Sentry's own Agents page shows the gap, if you know to look. It covers all 27 chats behind this post. The first tool ran 27 times, but `karo_desk` has only 24 runs. The other three are the chats that hung.

![Sentry's Agents page: 24 runs of karo_desk, 23 of school_office, 9 of admissions_clerk, and 27 calls of the first tool](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-agents.png)

I fixed the tracing first. A turn with no answer after 100 seconds is now closed with an error status and a `chat.unanswered` attribute, and so is a turn whose visitor closes the tab. I also gave the hidden frame its own span. Then I made the school's frame slow on purpose, by 12 seconds, and the hang explained itself:

![The hung chat in Sentry: a chat turn of 1.67 minutes, a hidden page that took 10.01 seconds, then 1.43 minutes of asking the visitor to open a window](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-hang.png)

Sentry's waterfall does not mark this turn as failed, and it opens no issue: the header says **Issues 0**. A span with an error status is not an issue. The length gives it away, and so does the attribute.

The frame had 10 seconds to open. On a busy laptop it sometimes needs more: in the 12 chats on the new release, four frames took between 11 and 22 seconds. The runtime then fell back to asking the parent to open the school's window "so you can check and finish this there". There was nothing to check and nothing to finish: it only wanted a list of the school's tools. And it waited for that click with no time limit.

![The chat with two cards: the first says Allowed, the second says the school will open its own window, with an Open button and a Cancel button](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/second-card-before.png)

**The fix:** reading a list never asks the parent for anything. The frame gets 25 seconds. If that is not enough, the call fails and the agent says it could not reach the school.

### 2. The card promised 250 tokens. The other agent spent 12,700

The consent card tells the parent what they are agreeing to: `est. ~252 tokens`. Because the promise and the spending sit on the same `agent.handoff` span, they were easy to compare.

| | Promised | Really spent |
| --- | --- | --- |
| Smallest of 9 handoffs | 264 | 11,772 |
| Median | 266 | 12,725 |
| Largest | 248 | 16,067 |

The estimate was the length of the question. It left out everything the school's agent did next: its instructions, its tools and four or five model calls. It was wrong by **45 to 65 times**, every time.

In money this is small. At Haiku's prices ($0.10 per million input tokens, $0.50 per million output) a handoff costs about a fifth of a US cent. But it is the parent's key, the other website decides how much to spend, and nothing would have stopped it at 16,067, or at a million.

**The fix:** nobody can know the cost before the other agent runs, so the card no longer guesses. It states a limit, and the runtime keeps it. A call that might go over is not made. The 12 chats on the new release ran with a limit of 30,000. The most any of them needed was 9,601, so I then lowered it to 15,000.

I also forced a limit that was too low, 5,000, to see what the parent would be told: *"I could not confirm the letter. Tausi Ridge's site stopped at its 5,000-token limit before it answered, so the school has not verified the letter."*

### 3. My privacy mask was in the wrong place

The school's agent has a clear rule: never repeat an account number. The account travels to Karo Desk by a private route that no model reads.

But in 8 of the 9 handoffs, the school's reply contained `[account]`. That label is my own mask. For it to appear there, the full account number must have been in the text that a model wrote. (The school is made up, and so is its account. A real school's would not be.)

One sentence in **Karo Desk's** instructions was to blame. It told the agent to ask the school for "the school's official fee structure and payment account", which the private route delivers anyway. So the school's agent went to its clerk, in all nine handoffs, to fetch something it was not allowed to say. Then it said it. The clerk alone was 41% of what the school spent.

It also copied out the whole fee table, which travels privately too. In one trace it typed KES 12,345 for a line that is really KES 30,385, and corrected itself a paragraph later.

**The fix:** one sentence on each site. Karo Desk asks only whether the letter is genuine, and the school's agent answers that without the clerk.

### Before and after

| | Before | After |
| --- | --- | --- |
| Messages answered | 9 of 12 | 12 of 12 |
| Slowest wait for the school's page (answered chats only) | 7.8 s | 21.7 s |
| Median time to an answer (answered chats only) | 27.6 s | 33.0 s |
| Median tokens the school's agent spent | 12,725 | 6,465 |
| Most tokens the school's agent spent | 16,067 | 9,601 |
| Median cost of one handoff | 0.19 US cents | 0.09 US cents |
| What the card told the parent | about 260 | up to 30,000 |
| Handoffs that also asked the clerk | 9 of 9 | 0 of 12 |
| Handoffs with an account number in a model's text | 8 of 9 | 0 of 12 |

With the same 12-second frame, the old release waited until I gave up on it. The new one answered in 30 seconds.

### What I would not claim

- **It did not get faster.** The median answer took 33.0 seconds on the new release and 27.6 on the old. The old figure leaves out its three worst chats, because they never finished. I also ran all the old chats first and the new ones after them, and the laptop was busier by then. I wanted to run both again, taking turns, but my API key had reached its monthly limit.
- **Twelve messages are not a benchmark.** They were enough to find these bugs and to see the fixes work.
- **The parent is a script.** The 1.5 seconds on the consent card are mine, not a person's.
- **I can't prove why the first three chats hung.** Their traces stop at the same place as the forced one, right after **Allow**, and the tracing did not cover that step yet.
- **The slow wait is still there.** I could open the school's frame while the parent reads the card, and hide most of it. I chose not to: that would contact the school's website before the parent said yes.

## Traces and Screenshots

All of these are the recorded chats, in Sentry. The first and the last are too tall for my screen, so each is two captures of one page, joined.

**One question, two websites, one trace.** Everything from `agent.handoff` down to the last `chat` of `school_office` belongs to the school's site.

![A full trace of 29 spans: chat turn, karo_desk, the consent card, the handoff, school_office and admissions_clerk](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-trace.png)

**A chat that hung, before I fixed the tracing.** Six finished spans, and nothing above them. The page is titled "chat turn", but the tree has no `chat turn` span. The last thing Sentry heard about was the parent clicking **Allow**.

![A trace of 6 spans with no parent, ending with the consent card](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-missing.png)

**The promise and the bill, on one span.** `handoff.promised` is 252. `spend.total` is 12686. (Also two captures, joined.)

![The details of an agent.handoff span: promised 252, times_promise 50.3, spend total 12686](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-promise.png)

**My mask, in the school's reply.** The last line is the one that gave it away: `account number [account]`.

![The school's last model call, with a fee table and the line Official payment account, account number account in brackets](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-mask.png)

**The same slow page, on the new release.** The hidden page took 18.94 seconds. The parent waited, and got an answer after 30.17.

![A trace of 21 spans on release 2.0.0, 30.17 seconds long, with an answer](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-fixed.png)

## What I learned

- **Look for what is missing.** I would have trusted a clean dashboard. My test script now counts the messages it sent against the answers it got.
- **Put the promise on the same span as the result.** Neither number looked odd alone.
- **Give the human a span.** Without it, the parent's reading time would have been blamed on an agent, and the request for a second window would have stayed invisible.

*AI disclosure: Claude Code, an AI agent, built the tracing, ran the tests and wrote this post for me. Every number comes from the recorded runs in the repo.*
