// Builds every agent network in this repository with the agentify-website skill's
// build_network.mjs, so each .network.json is exactly what the browser loads.
//
//   node scripts/build.mjs           build and write
//   node scripts/build.mjs --check   check only, write nothing
//
// The skill's builder checks one network per manifest: networks[0]. Karo Desk publishes
// two (karo_desk for its own page, ke_school_fees for other sites), so ke_school_fees is
// checked against a temporary copy of the manifest that puts it first and lists only its
// actions. The real manifest is built last, so its discovery and bridge files win.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILDER = path.join(ROOT, "tools", "agentify-website", "scripts", "build_network.mjs");
const CHECK = process.argv.includes("--check");

function build(hocon, manifest, extra = []) {
  const args = [BUILDER, hocon, "--manifest", manifest, ...extra, ...(CHECK ? ["--check"] : [])];
  const run = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8" });
  process.stdout.write(run.stdout);
  process.stderr.write(run.stderr);
  if (run.status !== 0) {
    throw new Error(`Build failed: ${path.relative(ROOT, hocon)}`);
  }
}

/**
 * Build a second network of a site against a manifest copy that names it first. The
 * copy is built in a scratch folder, so the discovery files it writes there never touch
 * the site's own, and only the network file comes back. With --check, the fresh network
 * file is compared with the site's copy instead.
 */
function buildSecondary(siteDir, networkName, actions) {
  const manifest = JSON.parse(readFileSync(path.join(siteDir, "agent-manifest.json"), "utf8"));
  const entry = manifest.networks.find((network) => network.name === networkName);
  const copy = {
    ...manifest,
    networks: [entry],
    agent_mcp: { ...manifest.agent_mcp, network: entry.name, front_man: entry.front_man },
    actions: { ...manifest.actions, agentTools: actions },
  };
  const scratch = mkdtempSync(path.join(os.tmpdir(), `${networkName}-`));
  const hocon = path.join(scratch, `${networkName}.hocon`);
  const built = path.join(scratch, `${networkName}.network.json`);
  const target = path.join(siteDir, `${networkName}.network.json`);
  copyFileSync(path.join(siteDir, `${networkName}.hocon`), hocon);
  writeFileSync(path.join(scratch, "agent-manifest.json"), `${JSON.stringify(copy, null, 2)}\n`);
  try {
    const run = spawnSync(process.execPath, [BUILDER, hocon, "--manifest", path.join(scratch, "agent-manifest.json"), "--out", built, "--runtime", path.join(siteDir, "runtime")], { cwd: ROOT, encoding: "utf8" });
    process.stdout.write(run.stdout);
    process.stderr.write(run.stderr);
    if (run.status !== 0) {
      throw new Error(`Build failed: ${path.relative(ROOT, path.join(siteDir, `${networkName}.hocon`))}`);
    }
    if (!CHECK) {
      copyFileSync(built, target);
    } else if (readFileSync(built, "utf8") !== readFileSync(target, "utf8")) {
      throw new Error(`${path.relative(ROOT, target)} is out of date. Run node scripts/build.mjs.`);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const karo = path.join(ROOT, "sites", "karo");
buildSecondary(karo, "ke_school_fees", ["check_fee_structure", "get_fee_rules"]);
build(path.join(karo, "karo_desk.hocon"), path.join(karo, "agent-manifest.json"));

const school = path.join(ROOT, "sites", "tausi-ridge");
// Each site is deployed on its own, so the school's site carries a copy of the scripted
// demo model. Karo Desk's copy is the one to edit.
if (!CHECK) {
  copyFileSync(path.join(karo, "api", "_lib", "scripted-model.js"), path.join(school, "api", "_lib", "scripted-model.js"));
}
if (existsSync(path.join(school, "tausi_ridge.hocon"))) {
  build(path.join(school, "tausi_ridge.hocon"), path.join(school, "agent-manifest.json"));
}
console.log(CHECK ? "All networks check out." : "All networks built.");
