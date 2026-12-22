// The tracing layer must never put a family's private details in a span, and the report must
// add up. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { redact } from "../tracing/redact.js";
import { readdress } from "../scripts/send.mjs";

test("admission numbers, letter codes, phones, accounts and PINs are masked", () => {
  const typed = "Adm TRS/G10/27/0417, code TR-K7Q4, pay 1180 2266 4471 or 118022664471, call 0712 345 678 or +254712345678. My M-Pesa PIN is 4821.";
  const masked = redact(typed);
  for (const secret of ["0417", "K7Q4", "2266", "4471", "345", "4821"]) assert.ok(!masked.includes(secret), `${secret} survived: ${masked}`);
});

test("fees, dates and vote heads stay readable", () => {
  const text = "KES 53,554 a year. Report on 11 January 2027. Development levy 5000.";
  assert.equal(redact(text), text);
});

test("objects are written as JSON before they are masked", () => {
  assert.equal(redact({ code: "TR-K7Q4", fee: 53554 }), '{"code":"[letter code]","fee":53554}');
});

const recordings = ["runs/envelopes", "runs/raw"].filter((d) => existsSync(d))
  .flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".jsonl")).map((f) => `${d}/${f}`));

test("no recorded envelope holds the sample family's codes, an account number, a phone number or an API key", () => {
  assert.ok(recordings.length >= 5);
  for (const file of recordings) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /TRS\/G10\/27\/0417|TR-K7Q4|sk-ant-/, file);
    assert.doesNotMatch(text, /(?<![\d.a-f-])\d{4} \d{4} \d{4}(?!\d)/, file);
    assert.doesNotMatch(text, /\+254\d{9}|(?<![\d.a-f])07\d{2} ?\d{3} ?\d{3}(?!\d)/, file);
  }
});

test("sending a recorded run changes the address, and nothing about the spans", () => {
  const { envelope } = JSON.parse(readFileSync("runs/envelopes/low-limit.jsonl", "utf8").split("\n")[0]);
  const { url, body } = readdress(envelope, "https://abc123@o42.ingest.de.sentry.io/77", new Date(0));
  assert.equal(url, "https://o42.ingest.de.sentry.io/api/77/envelope/?sentry_key=abc123&sentry_version=7");
  const [before, after] = [envelope, body].map((e) => e.split("\n").map((l) => l && JSON.parse(l)));
  assert.equal(after[0].sent_at, "1970-01-01T00:00:00.000Z");
  assert.deepEqual([after[0].trace.public_key, after[0].trace.org_id], ["abc123", "42"]);
  assert.equal(after[0].trace.trace_id, before[0].trace.trace_id);
  assert.deepEqual(after[2].items, before[2].items);
  assert.equal(after[2].ingest_settings.infer_ip, "never");
});
