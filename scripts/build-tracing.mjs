// Bundles tracing/agent-tracing.js, with the Sentry SDK, into one file for each site.
import { build } from "esbuild";
import { statSync } from "node:fs";

for (const site of ["karo", "tausi-ridge"]) {
  const outfile = `sites/${site}/tracing/agent-tracing.js`;
  await build({ entryPoints: ["tracing/agent-tracing.js"], outfile, bundle: true, format: "esm", minify: true, target: "es2022", legalComments: "linked" });
  console.log(`${outfile} ${(statSync(outfile).size / 1024).toFixed(0)} KB`);
}
