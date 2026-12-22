// The school's hidden frame, in a thread of its own: its own globals and its own copy of the
// tracing. Like the real one, it only hears what the caller's page posts to it.
import { parentPort, workerData } from "node:worker_threads";
import { SchoolState } from "../sites/tausi-ridge/js/school-state.js";
import { openPage, TAUSI } from "./page.mjs";

const page = await openPage(TAUSI, workerData || {});
const actions = {
  verify_admission: () => SchoolState.verify({ admissionNumber: "NO/SUCH/LETTER", checkCode: "NONE" }),
  get_reporting_info: () => { throw new Error("The school's records are closed."); },
};
parentPort.on("message", async ({ trace, name, caller }) => {
  let reply;
  try { reply = { ok: true, value: await page.bridge.serve(trace, name, caller, actions[name]) }; } catch (error) { reply = { ok: false, error: error.message }; }
  await page.bridge.flush();
  parentPort.postMessage({ ...reply, sent: page.sent.splice(0) });
});
