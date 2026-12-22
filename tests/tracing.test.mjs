// The tracing layer must never put a family's private details in a span, and the report must
// add up. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { redact } from "../tracing/redact.js";
import { privateIn } from "../scripts/private.mjs";
import { readdress } from "../scripts/send.mjs";

test("admission numbers, letter codes, phones, accounts and PINs are masked", () => {
  const typed = "Adm TRS/G10/27/0417, code TR-K7Q4, pay 1180 2266 4471 or 118022664471, call 0712 345 678 or +254712345678. My M-Pesa PIN is 4821.";
  const masked = redact(typed);
  for (const secret of ["0417", "K7Q4", "2266", "4471", "345", "4821"]) assert.ok(!masked.includes(secret), `${secret} survived: ${masked}`);
});

test("they are masked however a visitor types them", () => {
  for (const typed of ["trs/g10/27/0417", "tr-k7q4", "TRK7Q4", "+254 712 345 678", "+254-712-345-678", "254 712 345 678", "0712-345-678", "pin:4821"]) {
    assert.deepEqual(privateIn(redact(`It is ${typed}, thanks`)), [], typed);
    assert.match(redact(`It is ${typed}, thanks`), /\[.+\], thanks|\[secret\]/, typed);
  }
});

test("fees, dates and vote heads stay readable", () => {
  const text = "KES 53,554 a year. Report on 11 January 2027. Development levy 5000. Try https://school.ke/fees/2027/01/11, train, trip.";
  assert.equal(redact(text), text);
});

test("objects are written as JSON before they are masked", () => {
  assert.equal(redact({ code: "TR-K7Q4", fee: 53554 }), '{"code":"[letter code]","fee":53554}');
});

const recordings = ["runs/envelopes", "runs/raw"].filter((d) => existsSync(d))
  .flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".jsonl")).map((f) => `${d}/${f}`));

test("no recorded envelope holds a code, an account number, a phone number, a PIN or an API key", () => {
  assert.ok(recordings.length >= 5);
  const found = recordings.flatMap((file) => readFileSync(file, "utf8").split("\n").flatMap((line, i) => privateIn(line).map(({ kind }) => `${file} line ${i + 1}: ${kind}`)));
  assert.deepEqual(found, []);
});

test("the check above would find each of them, also deep inside JSON", () => {
  const private_ = {
    "admission number": "TRS/G10/27/0417", "letter code": "TR-K7Q4", "account number": "0100 2266 1180", "phone number": "0712 345 678",
    "PIN": "PIN is 4821", "API key": "sk-ant-api03-abc",
  };
  for (const [kind, text] of Object.entries(private_)) {
    let value = `Hello\n${text}\nbye`;
    for (let depth = 0; depth < 4; depth++, value = JSON.stringify({ value })) assert.deepEqual(privateIn(value).map((p) => p.kind), [kind], value);
  }
  assert.deepEqual(privateIn("118022664471, +254712345678").map((p) => p.kind), ["account number", "account number", "phone number"]);
  assert.deepEqual(privateIn('"requestId":"0bd98388-7939-4274-a1c0-a4d532cffd79:0", KES 53,554, 11 January 2027'), []);
});

test("a code on a new line is masked too, in text that is already JSON", () => {
  const typed = ["TRS/G10/27/0417", "TR-K7Q4", "0100 2266 1180", "118022664471", "0712 345 678", "+254712345678", "PIN 4821"].join("\n");
  assert.deepEqual(privateIn(redact(typed)), []);
  assert.deepEqual(privateIn(redact(JSON.stringify({ text: JSON.stringify({ typed: `\n${typed}\n` }) }))), []);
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
