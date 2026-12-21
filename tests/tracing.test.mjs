// The tracing layer must never put a family's private details in a span, and the report must
// add up. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { redact } from "../tracing/redact.js";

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

test("no recorded envelope holds the sample family's codes or an API key", { skip: !existsSync("runs/raw") }, () => {
  for (const file of readdirSync("runs/raw").filter((f) => f.endsWith(".jsonl"))) {
    const text = readFileSync(`runs/raw/${file}`, "utf8");
    assert.doesNotMatch(text, /TRS\/G10\/27\/0417|TR-K7Q4|sk-ant-/, file);
  }
});
