// Renders video/film.html to video/out/film.mp4: headless Chrome draws each frame, ffmpeg joins them.
//   node video/render.mjs            the film
//   node video/render.mjs --stills   one picture near the end of each scene
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chrome, Page } from "../scripts/run.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, "out"), FPS = 25;
const names = JSON.parse(readFileSync(path.join(HERE, "script.json"), "utf8")).map(([name]) => name);
const wav = (name) => path.join(HERE, "voice", `${name}.wav`);
const length = (file) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }));
let at = 0;
const plan = names.map((name, i) => { const long = length(wav(name)) + (i === names.length - 1 ? 2.4 : 0.8), row = [name, at, long]; at += long; return row; });

mkdirSync(OUT, { recursive: true });
const quit = await chrome({ width: 1920, height: 1080 });
try {
  const page = await Page.open();
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await page.goto(pathToFileURL(path.join(HERE, "film.html")).href);
  await page.eval(`ready(${readFileSync(path.join(HERE, "data.json"), "utf8")}).then(() => { setPlan(${JSON.stringify(plan)}); return 1; })`);
  const draw = async (t, format = "jpeg") => { await page.eval(`seek(${t}), 1`); return Buffer.from((await page.send("Page.captureScreenshot", { format, ...(format === "jpeg" ? { quality: 94 } : {}) })).data, "base64"); };
  if (process.argv.includes("--stills")) {
    for (const [name, start, long] of plan) writeFileSync(path.join(OUT, `${name}.png`), await draw(start + long - 0.4, "png"));
  } else {
    // Each line starts 0.3 s into its scene.
    const inputs = plan.flatMap(([name]) => ["-i", wav(name)]);
    const mix = plan.map(([, start], i) => `[${i + 1}]adelay=${Math.round((start + 0.3) * 1000)}:all=1[a${i}]`).join(";") + `;${plan.map((_, i) => `[a${i}]`).join("")}amix=inputs=${plan.length}:normalize=0,loudnorm=I=-16:TP=-1.5[a]`;
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", ...inputs, "-filter_complex", mix, "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-t", at.toFixed(2), "-movflags", "+faststart", path.join(OUT, "film.mp4")], { stdio: ["pipe", "inherit", "inherit"] });
    for (let f = 0; f < at * FPS; f++) { const frame = await draw(f / FPS); if (!ff.stdin.write(frame)) await new Promise((r) => ff.stdin.once("drain", r)); }
    ff.stdin.end();
    await new Promise((r) => ff.on("close", r));
  }
  await page.close();
} finally { await quit(); }
console.log(`${plan.length} scenes, ${at.toFixed(1)} s`);
