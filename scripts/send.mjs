// send.mjs: sends recorded runs on to Sentry.
//
//   node scripts/send.mjs before after        needs SENTRY_DSN in .env
//
// The page sends its spans through a tunnel on this computer, which keeps a copy of each
// envelope. This sends those copies. The spans are not touched: same ids, times, names and
// numbers. Only the address on the outside changes (which project, and when it was posted), and
// Sentry is told not to look up an IP address. Sending a run twice would count it twice.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { env } from "./dev.mjs";

/** Put a new address on one envelope. The item lines stay as they are, apart from `infer_ip`. */
export function readdress(envelope, dsn, now = new Date()) {
  const to = new URL(dsn);
  const [first, ...rest] = envelope.split("\n");
  const header = JSON.parse(first);
  header.dsn = dsn;
  header.sent_at = now.toISOString();
  if (header.trace) {
    header.trace.public_key = to.username;
    const org = to.hostname.match(/^o(\d+)\./)?.[1];
    if (org) header.trace.org_id = org; else delete header.trace.org_id;
  }
  const url = `${to.protocol}//${to.host}/api${to.pathname}/envelope/?sentry_key=${to.username}&sentry_version=7`;
  return { url, body: [JSON.stringify(header), ...rest].join("\n").replaceAll('"infer_ip":"auto"', '"infer_ip":"never"') };
}

async function main() {
  const dsn = env("SENTRY_DSN");
  if (!dsn) throw new Error("Put SENTRY_DSN in .env.");
  for (const name of process.argv.slice(2)) {
    const records = readFileSync(new URL(`../runs/envelopes/${name}.jsonl`, import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const answers = {};
    for (const { envelope } of records) {
      const { url, body } = readdress(envelope, dsn);
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-sentry-envelope" }, body });
      answers[res.status] = (answers[res.status] || 0) + 1;
      // Sentry can answer 200 and still name the kinds of data it will drop. Stop there.
      const limits = res.headers.get("x-sentry-rate-limits");
      if (!res.ok || limits) throw new Error(`${name}: Sentry answered ${res.status}, limits ${limits}, after ${JSON.stringify(answers)}`);
    }
    console.log(`${name}: ${records.length} envelopes, answers ${JSON.stringify(answers)}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
