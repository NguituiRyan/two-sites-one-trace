// arrived.mjs: asks Sentry whether every span of a run got there, and prints the trace links.
//
//   node scripts/arrived.mjs before after     needs SENTRY_ORG and SENTRY_AUTH_TOKEN (read only) in .env
//
// SENTRY_API is the API's address, when the organisation's data is not in the US region.
import { env } from "./dev.mjs";
import { spansOf } from "./report.mjs";

const org = env("SENTRY_ORG"), token = env("SENTRY_AUTH_TOKEN");
if (!org || !token) throw new Error("Put SENTRY_ORG and SENTRY_AUTH_TOKEN in .env.");
const api = env("SENTRY_API") || "https://sentry.io";

/** How many spans of this trace Sentry can find. */
async function arrived(trace) {
  const query = new URLSearchParams([["dataset", "spans"], ["field", "count(span.duration)"], ["query", `trace:${trace}`], ["statsPeriod", "14d"], ["project", "-1"]]);
  const res = await fetch(`${api}/api/0/organizations/${org}/events/?${query}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Sentry answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()).data?.[0]?.["count(span.duration)"] ?? 0;
}

for (const run of process.argv.slice(2)) {
  const sent = new Map();
  for (const s of spansOf(run)) sent.set(s.trace, (sent.get(s.trace) || 0) + 1);
  const found = await Promise.all([...sent.keys()].map(arrived));
  [...sent].forEach(([trace, count], i) => console.log(`${run}  ${found[i]} of ${count} spans${found[i] === count ? "" : "  <-- not the same"}  https://${org}.sentry.io/explore/traces/trace/${trace}/`));
}
