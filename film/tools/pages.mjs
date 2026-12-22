// Takes a sharp picture of each site's front page, as it was in the runs (release "before").
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chrome, Page } from "../../scripts/run.mjs";
import { KARO, start, TAUSI } from "../../scripts/dev.mjs";
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/pages");
const stop = await start(), quit = await chrome({ width: 1280, height: 800 });
try {
  for (const [name, url] of [["karo", KARO], ["tausi", TAUSI]]) {
    const page = await Page.open();
    await page.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 600, deviceScaleFactor: 2, mobile: false });
    await page.goto(`${url}/`); await new Promise((r) => setTimeout(r, 1500));
    await page.shot(path.join(OUT, `${name}.png`));
    console.log(name, await page.eval(`document.title`));
    await page.close();
  }
} finally { await quit(); await stop?.(); process.exit(0); }
