// The fee check: reads fee lines from a letter and checks them against the Ministry of
// Education's rules for the school's category. Plain functions with no DOM, so the page,
// the agents' actions, the action bridge and the Node tests share one set of sums.
//
// Every amount is whole shillings a year. A vote head is one of the closed list in
// FeeRules.VOTE_HEADS: text from a letter never travels further than this file, except as
// a vote head id, so words on a letter cannot reach a model.
import { FeeRules } from "./fee-rules.js";

const MAX_LINES = 24;
const MAX_AMOUNT = 10000000;

export class FeeCheck {
  /**
   * Find the vote head a letter's wording means.
   *
   * :param words: The wording on the letter, such as "B.E.S" or "Development levy".
   * :return: A vote head id from FeeRules.VOTE_HEADS; "other" when none matches.
   */
  static headFor(words) {
    const text = String(words || "").toLowerCase().replace(/[^a-z0-9&/ ]+/g, " ").replace(/\s+/g, " ").trim();
    for (const head of FeeRules.VOTE_HEADS) {
      if (head.patterns.some((pattern) => pattern.test(text))) {
        return head.id;
      }
    }
    return "other";
  }

  /**
   * The vote head of a line another agent sent: read from its wording by the page's own
   * patterns when the wording names one, else the id it gave, else "other". So a model
   * that picks the wrong id for "Boarding equipment and stores" cannot change the result.
   */
  static lineHead(entry) {
    const fromWording = typeof entry?.wording === "string" && entry.wording.trim() ? FeeCheck.headFor(entry.wording.slice(0, 120)) : "other";
    if (fromWording !== "other") {
      return fromWording;
    }
    return typeof entry?.head === "string" && entry.head ? entry.head : "other";
  }

  /** The vote head with this id, or the catch-all "other". */
  static head(id) {
    return FeeRules.VOTE_HEADS.find((head) => head.id === id) || FeeRules.OTHER_HEAD;
  }

  /**
   * Read a pasted fee table. Each line with an amount becomes a fee line. A line with
   * three amounts is read as terms 1 to 3; with four, as three terms and a total. Lines
   * that look like totals or balances are skipped.
   *
   * :param text: The pasted text.
   * :return: {lines: [{head, amount, words}], skipped: [text]}
   */
  static readText(text) {
    const lines = [];
    const skipped = [];
    for (const raw of String(text || "").split(/\r?\n/).slice(0, 80)) {
      const line = raw.trim();
      if (!line) {
        continue;
      }
      // A year such as 2027 is not an amount, but "2,000" or a lone "2000" after a vote head is.
      const found = [...line.matchAll(/(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?/g)]
        .map((match) => ({ value: Number(match[1].replace(/,/g, "")), index: match.index, year: /^20(2\d|30)$/.test(match[1]) }));
      const yearLine = /\b(year|intake|class of|fee structure|academic)\b/i.test(line);
      const amounts = found.filter((amount) => !amount.year || (!yearLine && found.length === 1));
      if (!amounts.length || /\b(total|balance|grand|sum)\b/i.test(line)) {
        skipped.push(line.slice(0, 80));
        continue;
      }
      const words = line.slice(0, amounts[0].index).replace(/\b(kes|ksh|kshs|shs?)\.?\s*$/i, "").replace(/[\s:.\-–=|]+$/, "").trim();
      let amount = amounts[amounts.length - 1].value;
      if (amounts.length === 3) {
        amount = amounts.reduce((sum, entry) => sum + entry.value, 0);
      } else if (amounts.length === 4) {
        const terms = amounts[0].value + amounts[1].value + amounts[2].value;
        amount = Math.abs(terms - amounts[3].value) <= 3 ? amounts[3].value : terms + amounts[3].value;
      }
      if (!words || amount > MAX_AMOUNT) {
        skipped.push(line.slice(0, 80));
        continue;
      }
      lines.push({ head: FeeCheck.headFor(words), amount: Math.round(amount), words: words.slice(0, 60) });
      if (lines.length >= MAX_LINES) {
        break;
      }
    }
    return { lines, skipped };
  }

  /**
   * Check fee lines against the category's rules.
   *
   * :param input: {category: id, lines: [{head, amount}]}
   * :return: The check, or {ok: false, reason} for a missing category or bad lines.
   */
  static check(input) {
    const category = FeeRules.category(input?.category);
    if (!category) {
      return {
        ok: false,
        reason: "Choose the school's category first.",
        categories: FeeRules.CATEGORIES.map((entry) => ({ id: entry.id, label: entry.label })),
      };
    }
    const given = Array.isArray(input.lines) ? input.lines : [];
    if (!given.length) {
      return { ok: false, reason: "Add the fee lines from the letter: each vote head and its yearly amount." };
    }
    if (given.length > MAX_LINES) {
      return { ok: false, reason: `A fee structure has at most ${MAX_LINES} lines here.` };
    }
    for (const [index, entry] of given.entries()) {
      if (!entry?.head && !(typeof entry?.wording === "string" && entry.wording.trim())) {
        return { ok: false, reason: `Line ${index + 1} needs its wording from the letter or a vote head.` };
      }
      const amount = Number(entry?.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT) {
        return { ok: false, reason: `Line ${index + 1} needs an amount in shillings between 0 and ${MAX_AMOUNT.toLocaleString("en-KE")}.` };
      }
    }
    // The Ministry caps the parents' share by vote head group, so lines in one group
    // share its cap, in the order the letter lists them.
    const left = { ...(category.heads || {}) };
    const lines = given.map((entry, index) => FeeCheck.checkLine(category, FeeCheck.head(FeeCheck.lineHead(entry)), Math.round(Number(entry.amount)), index + 1, left));
    const sum = (filter) => lines.filter(filter).reduce((total, line) => total + line.amount, 0);
    const letterTotal = sum(() => true);
    const allowedTotal = lines.reduce((total, line) => total + line.allowed, 0);
    const supported = Math.min(allowedTotal, category.maxYearly);
    const overCap = Math.max(0, letterTotal - category.maxYearly);
    const questioned = letterTotal - supported;
    const levyLines = lines.filter((line) => line.status === "levy" || line.status === "check");
    const badLines = lines.filter((line) => line.status === "not_allowed" || line.status === "over");
    const verdict = overCap > 0 || badLines.length ? "over" : levyLines.length ? "review" : "within";
    const term1 = Math.round(supported * category.term1Share);
    return {
      ok: true,
      year: FeeRules.YEAR,
      category: { id: category.id, label: category.label, noun: category.noun, boarding: category.boarding, maxYearly: category.maxYearly, capitation: category.capitation, rule: category.rule },
      lines,
      letterTotal,
      maxYearly: category.maxYearly,
      overCap,
      supportedYearly: supported,
      questioned,
      term1: { share: category.term1Share, supported: term1 },
      verdict,
      findings: FeeCheck.findings(category, lines, { letterTotal, overCap, supported, questioned, term1 }),
    };
  }

  /**
   * Check one line.
   *
   * :param category: The school's category.
   * :param head: The line's vote head.
   * :param amount: The yearly amount.
   * :param number: The line's number on the letter.
   * :param left: What is left of each vote head group's cap; this call uses some of it.
   * :return: {n, head, label, amount, allowed, status, note, rule}
   */
  static checkLine(category, head, amount, number, left = {}) {
    const base = { n: number, head: head.id, label: head.label, amount, rule: head.rule };
    if (amount === 0) {
      return { ...base, allowed: 0, status: "ok", note: "Nothing charged." };
    }
    if (head.kind === "not_allowed") {
      return { ...base, allowed: 0, status: "not_allowed", note: head.note };
    }
    if (head.boardingOnly && !category.boarding) {
      return { ...base, allowed: 0, status: "not_allowed", note: "A day school may not charge boarding costs." };
    }
    if (head.kind === "levy") {
      return { ...base, allowed: 0, status: "levy", note: head.note };
    }
    if (head.kind === "other" || head.kind === "parent_cost") {
      return { ...base, allowed: 0, status: "check", note: head.note };
    }
    const group = head.group;
    const cap = category.heads ? category.heads[group] : undefined;
    if (cap === undefined) {
      return { ...base, allowed: amount, status: "ok", note: "A vote head in the Ministry's fee guidelines." };
    }
    const groupName = FeeCheck.GROUPS[group] || group;
    const room = Math.max(0, left[group] ?? cap);
    const allowed = Math.min(amount, room);
    left[group] = room - allowed;
    if (cap === 0) {
      return { ...base, allowed: 0, status: "over", note: `Parents pay nothing for ${groupName} at ${category.noun}: the government's capitation covers it.`, cap };
    }
    if (allowed < amount) {
      const shared = room < cap ? ` (other lines on the letter already use KES ${(cap - room).toLocaleString("en-KE")} of it)` : "";
      return { ...base, allowed, status: "over", note: `The parents' share for ${groupName} is at most KES ${cap.toLocaleString("en-KE")} a year${shared}. This line is KES ${(amount - allowed).toLocaleString("en-KE")} over.`, cap };
    }
    return { ...base, allowed, status: "ok", note: `Within the parents' share of KES ${cap.toLocaleString("en-KE")} a year for ${groupName}.`, cap };
  }

  /** Names of the Ministry's vote head groups, for notes. */
  static GROUPS = {
    mi: "maintenance and improvement",
    activity: "activity",
    bes: "boarding equipment and stores",
    ovh: "other vote heads (transport, administration, electricity and water, personnel, internet)",
  };

  /** Short findings for the parent, biggest first. */
  static findings(category, lines, totals) {
    const kes = (n) => `KES ${Math.round(n).toLocaleString("en-KE")}`;
    const found = [];
    if (totals.overCap > 0) {
      found.push({ kind: "money", text: `The letter asks for ${kes(totals.letterTotal)} a year, ${kes(totals.overCap)} more than the Ministry's maximum of ${kes(category.maxYearly)} for ${category.noun}.` });
    }
    for (const line of lines.filter((entry) => entry.status === "not_allowed")) {
      found.push({ kind: "money", text: `${line.label} (${kes(line.amount)}): ${line.note}` });
    }
    for (const line of lines.filter((entry) => entry.status === "over")) {
      found.push({ kind: "money", text: `${line.label}: ${line.note}` });
    }
    const levies = lines.filter((entry) => entry.status === "levy" || entry.status === "check");
    if (levies.length) {
      const total = levies.reduce((sum, line) => sum + line.amount, 0);
      found.push({ kind: "check", text: `${levies.length === 1 ? "One charge is" : `${levies.length} charges are`} not in the Ministry's fee guidelines (${kes(total)}): ${levies.map((line) => line.label).join(", ")}. ${FeeRules.LEVY_ADVICE}` });
    }
    if (category.capitation > 0) {
      found.push({ kind: "info", text: `The government also pays the school ${kes(category.capitation)} a year for each learner (capitation), so parents do not pay tuition.` });
    }
    if (!found.some((entry) => entry.kind !== "info")) {
      found.unshift({ kind: "good", text: `Every line is a Ministry vote head and the total is within the ${kes(category.maxYearly)} maximum for ${category.noun}.` });
    }
    if (totals.supported > 0) {
      found.push({ kind: "info", text: `By the rules, Term 1 should be about ${kes(totals.term1)} (${Math.round(category.term1Share * 100)}% of ${kes(totals.supported)}).` });
    }
    return found;
  }
}
