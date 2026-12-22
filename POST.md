---
title: "The chats that hung were the ones missing from Sentry: one trace across two websites"
published: true
tags: devchallenge, sentrychallenge, ai, observability
cover_image: https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/cover.png
---

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02)*

I sent my AI agent 12 test messages. Three never got an answer. For the other nine, Sentry had a healthy `chat turn`, the span that covers one whole message. For those three it had only this:

[![Six loose spans in Sentry: three model calls, two tool calls and a consent card, with no chat turn above them](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-missing-crop.png)](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-missing.png)
*Six finished steps, and nothing above them. The last thing Sentry heard was the parent clicking **Allow**.*

**A span is sent when it ends, and a chat that hangs never ends.** Count the chats that finished, and you get nine out of nine.

One trace across two websites showed me three things:

1. **The worst failure looked like nothing at all.** No error, no slow chat, just one span that wasn't there.
2. **A consent card promised about 250 tokens. The other site's agent spent about 12,700.**
3. **My own privacy mask gave away a leak**, by turning up in a reply that should never hold a private number.

## What I Built

A Kenyan parent gets a Grade 10 admission letter. Is it real? Are the fees legal? Is that bank account really the school's?

[Karo Desk](https://karo-desk.vercel.app) helps them check. Its agent reads the letter, compares the fees with the rules, and then asks: *may I ask the school's own website?* If the parent clicks **Allow**, the school's agent joins in.

- **The agents:** `karo_desk` from one website, and `school_office` with its `admissions_clerk` from another. The school, the families and the letters are all made up.
- **The model:** Claude Haiku 5.5, on the parent's own API key.
- **The harness:** a changed copy of [nsdeploy](https://github.com/cognizant-ai-lab/nsdeploy), an agent runtime that runs entirely in the browser. There is no agent server. Karo Desk's page fetches the school's agent and runs it. The school's tools run in a hidden page on the school's own site.

So two websites' agents work on one question, in one browser tab, with somebody else's key.

## Demo

{% youtube fnctimqDBFU %}

Try it at [karo-desk.vercel.app](https://karo-desk.vercel.app). No key is needed: without one, a scripted demo model walks through the same agents and tools. The live site has the three fixes below. It does not send traces, because a parent's chat is not my test data. The traced copy is in the repo.

## Code

{% github NguituiRyan/two-sites-one-trace %}

## How I Traced My Agent with Sentry

No Sentry integration knows this runtime, so I used `@sentry/browser` 11.29 with hand-made `gen_ai.*` spans. The runtime announces what it does on a small event bus, and one file, [`tracing/agent-tracing.js`](https://github.com/NguituiRyan/two-sites-one-trace/blob/main/tracing/agent-tracing.js), turns those events into spans:

| In the trace | Span | What it holds |
| --- | --- | --- |
| One message from the parent | `chat turn` | The site, and what the whole message cost |
| An agent, a model call, a tool | `gen_ai.*` | Names, tokens, messages, results |
| The parent reading the consent card | `human.consent` | What the card promised, and the answer |
| The school's agent | `agent.handoff` | Promised tokens, and tokens really spent |
| The hidden page opening | `agent.frame.open` | How long the parent waited for it |

[![The middle of one trace: the consent card, the handoff, school_office with its model calls and tools, and admissions_clerk inside it](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-trace-crop.png)](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-trace.png)
*The handoff, from the middle of a trace of 29 spans. Everything under `agent.handoff` is the school's agent. `verify_admission` and `get_reporting_info` ran on the school's own site. Click for the whole trace (two captures of one page, joined).*

**Crossing to the other website was the hard part.** `sentry-trace` and `baggage` normally travel as HTTP headers. Here there is no HTTP request to put them on, because the two pages talk through `postMessage`. So they travel inside the message:

```js
// Karo Desk's page: send the trace along with the tool call
executor.request("execute", { name, args, requestId, slyData, trace: headersFor(traceParent) });

// The school's hidden page: carry on with the same trace
Sentry.continueTrace({ sentryTrace: trace["sentry-trace"], baggage: trace.baggage }, () => runTool());
```

Before a span is made, [`tracing/redact.js`](https://github.com/NguituiRyan/two-sites-one-trace/blob/main/tracing/redact.js) replaces letter codes, account numbers, phone numbers and PINs with labels such as `[account]`.

A small tunnel on my laptop kept a copy of every envelope the browser sent, and [`scripts/send.mjs`](https://github.com/NguituiRyan/two-sites-one-trace/blob/main/scripts/send.mjs) sent those copies on to Sentry afterwards, with their original times. The same envelopes are in the repo, so you can check every number here without an account.

## What the Traces Showed

I sent the same 12 messages, eleven in English and one in Swahili, to the old release and to the fixed one, on the real model. A script plays the parent. It takes 1.5 seconds to click **Allow**.

### 1. The chats that hung had no chat turn

I fixed the tracing first. A turn that goes 100 seconds with no answer is now closed with an error status. The time a consent card is open does not count. The hidden page has its own span. Then I made that page slow on purpose, by 12 seconds, and the hang explained itself:

[![A hung chat: the hidden page takes 10.01 seconds, then a purple bar, ask the visitor to open a window, runs for 1.43 minutes to the end of the trace](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-hang-crop.png)](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-hang.png)
*Look at the last two bars: 10 seconds opening the hidden page, then 1.43 minutes waiting for a click that nobody needed.*

The hidden page had 10 seconds to open. On a busy laptop it sometimes needs more. The runtime then asked the parent to open the school's window instead, "so you can check and finish this there". The parent had nothing to do there. The runtime only wanted a list of the school's tools, and it waited for that click with no time limit.

**The fix:** reading a list never asks the parent for anything. The page gets 25 seconds. If that is not enough, the agent says it could not reach the school. With the same 12-second delay, the new release answered in 30 seconds.

### 2. The card promised 250 tokens. The other agent spent 12,700

The consent card tells the parent what they are agreeing to: `est. ~252 tokens`. The promise and the spending sit on the same `agent.handoff` span, so they were easy to compare.

![The details of an agent.handoff span: promised 252, times_promise 50.3, spend total 12686](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-promise.png)
*`handoff.promised` is 252. `spend.total` is 12686. (Two captures, joined.)*

Over nine handoffs the estimate was too low by **45 to 65 times**. It was worked out from little more than the length of the question. It left out everything the school's agent did next: its instructions, its tools and four or five model calls.

In money this is small, about a fifth of a US cent. But it is the parent's key, and the other website decides how much to spend. The runtime limited its steps and its time, and not its tokens.

**The fix:** nobody can know the cost before the other agent runs, so the card no longer guesses. It states a limit: 30,000 tokens in these 12 messages, and 15,000 since then. A model call that might pass it is not made. I also forced a limit that was too low, to see what the parent would be told: *"I could not confirm the letter. Tausi Ridge's site stopped at its 5,000-token limit before it answered, so the school has not verified the letter."*

### 3. My privacy mask was in the wrong place

Parents pay fees into that account, so one wrong digit sends the money to somebody else. That is why the school's agent has a clear rule: never write an account number. Plain code carries it to Karo Desk and compares it with the letter. But look at the last line of the agent's reply:

![The school's last model call, with a fee table and the line Official payment account, account number account in brackets](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-mask-crop.png)

`[account]` is my own mask. For it to appear there, a model must have written out the full account number. That happened in 8 of the 9 handoffs, and in two of them Karo Desk's agent then wrote it to the parent too. In the ninth, the clerk's tool had timed out.

It started with one sentence in **Karo Desk's** instructions. It told the agent to ask for "the school's official fee structure and payment account", which the code delivers anyway. So the school's agent sent its clerk to fetch something it was not allowed to say. Then it said it.

**The fix:** one sentence on each site. Karo Desk is told to ask only about the letter, and the school's agent to answer without the clerk. The first half works badly: 6 of the 12 new requests still mention fees or the account. The second half held every time. The clerk, who has the number, was never asked, and no number came back. It is still only an instruction, and the mask in the trace is what will tell me if it breaks.

### Before and after

| | Before | After |
| --- | --- | --- |
| Messages answered | 9 of 12 | 12 of 12 |
| Handoffs with an account number in a model's text | 8 of 9 | 0 of 12 |
| Tokens the school's agent spent, median (most) | 12,725 (16,067) | 6,465 (9,601) |
| **Whole message**, both sites, median tokens | 54,494 | 54,962 |
| Whole message, median cost | 0.67 US cents | 0.59 US cents |
| Length of the `chat turn` span, median (answered chats only) | 25.5 s | 30.5 s |

**Who spends the money?** Mostly Karo Desk: 77% of the tokens in answered chats before, 87% after. My fixes halved what the school's agent spends. They did not bring down the total.

**Who is slow?** The hidden page. On the new release a message waits a median of 8.0 seconds for it to open. Then the school's agent takes 10.8, the same as before, although its model calls fell from 8.7 seconds to 3.9. Its check of the letter ate the difference: 5.6 seconds, for work that takes 2 milliseconds. No span shows what it was waiting for, so that is the next one to add.

[`scripts/compare.mjs`](https://github.com/NguituiRyan/two-sites-one-trace/blob/main/scripts/compare.mjs) and [`scripts/per-message.mjs`](https://github.com/NguituiRyan/two-sites-one-trace/blob/main/scripts/per-message.mjs) print these numbers from the recorded spans.

### What I would not claim

- **It did not get faster.** The old median leaves out its three worst chats, because they never finished. I also ran all the old chats first, and the laptop was busier for the new ones. I wanted to run both again, taking turns, but my API key had reached its monthly limit.
- **Twelve messages are not a benchmark,** and the parent is a script.
- **I can't prove why the first three chats hung.** Their traces stop where the forced one does, right after **Allow**, and that step had no span yet. The same 10-second limit did run out once with no delay added, in a chat that was answered.

## Traces and Screenshots

The same slow page on the new release. It took 18.94 seconds to open, and the parent had an answer after 30.17:

[![The new release with the slow page: the frame takes 18.94 seconds, then the school's agent answers in 2.92](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-fixed-crop.png)](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-fixed.png)

Sentry's Agents page shows the hung chats too, if you know where to look. I ran 27 chats in all. The first tool ran 27 times, but only 24 runs of `karo_desk` ever ended:

![Sentry's Agents page: 24 runs of karo_desk, 23 of school_office, 9 of admissions_clerk, and 27 calls of the first tool](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-agents-crop.png)

## Bonus

**Wasted tokens.** The clerk was 41% of what the school's agent spent, fetching something it was not allowed to say. Two changed sentences ended those calls. One waste remains: each of Karo Desk's five or six model calls carries the same 5,400 or so tokens, nearly all of them instructions and tool definitions, for a one-line question.

**Broken calls that looked fine.** The forced hang was marked as an error, and Sentry still said **Issues 0**, because an error on a span is not an issue. And three failed tool calls had been sent as `ok`: two for a tool that does not exist, and one that ran out of time.

So the tracing has a new release, 2.1.0:

- A chat that hangs in front of the parent sends one error, `Chat never answered`, tied to its trace.
- A tiny `ui.chat.started` span goes out the moment a chat starts. A start with no `ui.chat.turn` is a chat that died with its tab, where no watchdog could close it.
- Failed tool calls are errors.
- Every span carries one conversation ID, on both websites.

![A Sentry issue called Chat never answered, linked to the trace of the chat that hung](https://raw.githubusercontent.com/NguituiRyan/two-sites-one-trace/main/shots/sentry-issue.png)
*A test of the tracing, not of the agents: a scripted model that never replies made this chat hang, in [a check that runs on GitHub](https://github.com/NguituiRyan/two-sites-one-trace/actions/workflows/check.yml), and I sent its envelopes on to Sentry. The numbers above are all from the real model, before this release.*

## What I learned

- **Put the promise on the same span as the result.** Neither number looked odd alone.
- **Give the human a span.** Without it, the parent's reading time would have been blamed on an agent.
- **Count what you sent.** My test script now counts the messages that never got an answer.

How do you count the runs that never finished? I would like to know what other people do.

*I started Karo Desk on 21 December for another event. The tracing, the measurements and the fixes here are new, and made for this challenge. Claude Code, an AI agent, built the tracing, ran the tests and wrote this post for me. Codex, another AI agent, checked the numbers in it. Every measurement comes from the recorded runs in the repo, and the costs use Anthropic's list prices.*
