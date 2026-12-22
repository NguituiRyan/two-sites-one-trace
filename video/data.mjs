// Writes video/data.json: the shapes the film draws, taken from the recorded spans.
import { writeFileSync } from "node:fs";
import { spansOf } from "../scripts/report.mjs";

const LABEL = { "gen_ai.chat": "model call", "human.consent": "parent reads the card", "agent.handoff.fetch": "fetch the school's agent", "agent.frame.open": "open the school's hidden page", "human.window": "wait for the parent to open a window", "agent.handoff": "the school's agent works", "ui.chat.turn": "chat turn" };
function trace(run, pick = (t) => t) {
  const all = spansOf(run), turn = pick(all.filter((s) => s.op === "ui.chat.turn"))[0];
  const own = all.filter((s) => s.trace === turn.trace), rows = [];
  const walk = (parent, depth) => own.filter((s) => s.parent === parent).sort((a, b) => a.start - b.start).forEach((s) => {
    rows.push({ depth, label: LABEL[s.op] || s.name.replace("execute_tool ", "").replace("invoke_agent ", "agent ").replaceAll("website_", ""), from: s.start - turn.start, seconds: s.seconds, site: s.op.startsWith("human") ? "visitor" : s.data["agent.site"], op: s.op });
    walk(s.id, depth + 1);
  });
  rows.push({ depth: 0, label: "chat turn", from: 0, seconds: turn.seconds, site: "karo-desk", op: turn.op });
  walk(turn.id, 1);
  return { id: turn.trace, total: turn.seconds, rows };
}
const before = spansOf("before"), count = (op) => before.filter((s) => s.op === op).length;
writeFileSync(new URL("data.json", import.meta.url), JSON.stringify({
  whole: trace("before"), hang: trace("slow-frame-before"), fixed: trace("slow-frame-after"),
  traces: new Set(before.map((s) => s.trace)).size, finished: count("ui.chat.turn"),
}, null, 1));
