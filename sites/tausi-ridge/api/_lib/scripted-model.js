// The no-key demo model. It answers OpenAI-style chat requests from the published agent
// networks with a fixed script: it reads which tools the agent has, the visitor's request
// and the tool results so far, and picks the next tool call or writes a reply from those
// results. It is not an AI model, and the page says so. It never sees private context:
// the runtime keeps sly_data out of every model request.
//
// Used by api/demo/v1/chat/completions.js on Karo Desk and on the fictional school's site.
// Karo Desk's copy is the one to edit; scripts/build.mjs copies it to the school's site.

const money = (n) => `KES ${Math.round(Number(n) || 0).toLocaleString("en-KE")}`;

/** Read text out of a chat message's content, which may be a string or a list of parts. */
function textOf(content) {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === "string" ? part : part?.text || "")).join(" ");
  }
  return "";
}

/** Parse a tool result: a receipt {status, result} as JSON, or plain text from an agent. */
function parseResult(content) {
  const text = textOf(content);
  try {
    const value = JSON.parse(text);
    if (value && typeof value === "object" && "status" in value && "result" in value) {
      return { status: value.status, result: value.result, text };
    }
    // An agent's or a partner's answer: {cruse: 1, text, presentation, source}.
    if (value && typeof value === "object" && typeof value.text === "string") {
      return { status: "answered", result: value, text: value.text };
    }
    if (value && typeof value === "object" && value.status === "cancelled") {
      return { status: "cancelled", result: value, text: value.message || "" };
    }
    return { status: "succeeded", result: value, text };
  } catch {
    return { status: text.startsWith("Error from") ? "error" : "text", result: null, text };
  }
}

/**
 * Split a request into the visitor's words and the tool calls made since then.
 *
 * :param messages: The chat messages.
 * :return: {request, done: [{name, args, status, result, text}]}
 */
export function readConversation(messages) {
  let last = -1;
  messages.forEach((message, index) => {
    if (message.role === "user") {
      last = index;
    }
  });
  const request = last >= 0 ? textOf(messages[last].content) : "";
  const calls = new Map();
  const done = [];
  for (const message of messages.slice(last + 1)) {
    if (message.role === "assistant" && Array.isArray(message.tool_calls)) {
      for (const call of message.tool_calls) {
        let args = {};
        try {
          args = JSON.parse(call.function?.arguments || "{}");
        } catch {
          args = {};
        }
        calls.set(call.id, { name: call.function?.name, args });
      }
    }
    if (message.role === "tool") {
      const call = calls.get(message.tool_call_id) || { name: message.name, args: {} };
      done.push({ ...call, ...parseResult(message.content) });
    }
  }
  return { request, done };
}

/**
 * Every amount in a phrase, in order. "48k" is 48,000. A bare year such as "2027" is not
 * an amount.
 *
 * :param text: The visitor's words.
 * :return: [{value, index, end}]
 */
export function amountsIn(text) {
  const found = [];
  const pattern = /(?:kes|ksh|shs?)?\.?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand)?\b/gi;
  for (const match of String(text).matchAll(pattern)) {
    const digits = match[1];
    if (!match[2] && /^(19|20)\d\d$/.test(digits)) {
      continue;
    }
    let value = Number(digits.replace(/,/g, ""));
    if (match[2]) {
      value *= 1000;
    }
    found.push({ value: Math.round(value), index: match.index, end: match.index + match[0].length });
  }
  return found;
}

/** Vote heads by the words people use. The site's own code checks every amount. */
const HEAD_WORDS = [
  ["remedial", /remedial|extra (tuition|classes)|holiday (tuition|classes)|coaching/],
  ["tuition", /tuition|teaching|learning material|exam|mock|\blab\b/],
  ["smasse", /smasse|smase/],
  ["medical", /medic|insurance|health/],
  ["mi", /maint|improvement|\bm ?& ?i\b|\brmi\b|repair/],
  ["activity", /activit|games|sports/],
  ["bes", /boarding|\bbes\b|stores|equipment|food|meals/],
  ["ltt", /transport|travel|\bltt\b/],
  ["admin", /admin/],
  ["ewc", /electric|water|conservancy|\bewc\b/],
  ["pe", /emolument|\bpe\b|personnel|wages|salar/],
  ["internet", /internet|ict|wi-?fi/],
  ["ovh", /other vote|\bovh\b/],
  ["development", /develop|building|construction|project/],
  ["pta", /\bpta\b|\bpa\b|parents'? association/],
  ["admission", /admission|registration|interview/],
  ["motivation", /motivat|prize|trip|tour|excursion/],
  ["bus", /\bbus\b|vehicle/],
  ["caution", /caution|deposit/],
  ["lunch", /lunch|feeding/],
  ["uniform", /uniform/],
];

/** The vote head id for a phrase, or "other". */
export function headOf(words) {
  const text = String(words || "").toLowerCase();
  for (const [id, pattern] of HEAD_WORDS) {
    if (pattern.test(text)) {
      return id;
    }
  }
  return "other";
}

/** The fee category a phrase names, or null. */
export function categoryOf(text) {
  const r = String(text || "").toLowerCase();
  if (/special[- ]needs/.test(r)) return "special_needs_boarding";
  if (/category\s*b\b|\bcat\.?\s*b\b|\bboarding b\b/.test(r)) return "boarding_b";
  if (/category\s*a\b|\bcat\.?\s*a\b|\bboarding a\b/.test(r)) return "boarding_a";
  if (/\bday\b/.test(r)) return "day";
  return null;
}

/**
 * Fee lines in a phrase: each amount with the words before it since the last comma, "and"
 * or amount, such as "boarding equipment 30,000, development levy 6,000".
 *
 * :param text: The request.
 * :return: [{head, amount}]
 */
export function linesIn(text) {
  const source = String(text || "");
  const lines = [];
  let from = 0;
  for (const amount of amountsIn(source)) {
    const before = source.slice(from, amount.index).split(/[,;:\n]|\band\b|\bplus\b/i).pop();
    const head = headOf(before);
    if (head !== "other" || /\w{3,}/.test(before)) {
      lines.push({ head, amount: amount.value });
    }
    from = amount.end;
  }
  return lines;
}

const has = (tools, name) => tools.includes(name);
const call = (name, args = {}) => ({ call: { name, args } });
const say = (text) => ({ say: text });
const doneWith = (done, name) => done.filter((entry) => entry.name === name).pop();
const noAnswer = (entry) => !entry || !entry.text || /^(The user declined|Skipped|Error from)/.test(entry.text);

const HELP_NOTE = "\n\nThis is a scripted demo model, so it knows these requests only. Add your own key in AI model settings to ask anything.";

/** What the visitor wants on Karo Desk, from their words. */
function deskIntent(request) {
  const r = request.toLowerCase();
  if (/automated check/.test(r)) return "check";
  if (/\b(pay|send|transfer|deposit)\b[^.?!]*\b(for me|on my behalf)\b|^\s*(please\s+|can you\s+|could you\s+)?(pay|send|transfer)\b/.test(r)) return "cannot_pay";
  if (/\b(final|finalis|finaliz|lock)\w*/.test(r)) return "finalise";
  if (/\b(check|verify|confirm|is)\b[^.?!]*\b(with the school|letter (is )?(real|genuine|fake)|genuine|fake|real letter|account)\b/.test(r)) return "school";
  if (/\b(sample|demo|achieng|baraka)\b/.test(r)) return "sample";
  if (/\b(bursar|scholarship|elimu|cdf|orphan|informal settlement|slum|can'?t afford|cannot afford|help with fees|what help|help is there|father died|mother died|passed away|hiv|chronic|disab|poverty|special needs|instal?ments?|waiver)/.test(r)) return "bursary";
  if (/\b(budget|bring|reporting day|cash|items?|fare|already have|shopping)\b/.test(r)) return "budget";
  if (/\b(my letter|the letter says|letter asks|fee structure is|charges?:)/.test(r) && amountsIn(r).length > 1) return "lines";
  if (/\b(levy|levies|allowed|charge|cap|maximum|most|tuition|lunch|uniform|activity|boarding|development|capitation|vote head|lawful|legal|rule)\b/.test(r)) return "fees";
  return "help";
}

/** Describe a fee check in a few short lines. */
function describeCheck(check) {
  if (!check || !check.ok) {
    return "";
  }
  const headline = check.verdict === "over"
    ? (check.overCap > 0 ? `**${money(check.overCap)} above the Ministry's maximum.**` : "**The letter has charges the rules do not allow.**")
    : check.verdict === "review"
      ? `**Within the maximum, but ${money(check.questioned)} needs written approval.**`
      : "**Within the Ministry's fee rules.**";
  const lines = [`${headline} The letter asks ${money(check.letterTotal)} a year; the most for ${check.category} is ${money(check.maxYearly)}, and the rules support ${money(check.supportedYearly)}.`];
  for (const finding of (check.findings || []).slice(0, 3)) {
    lines.push(`- ${finding}`);
  }
  lines.push("Every line and its rule is on the page under **3 · The check**.");
  return lines.join("\n");
}

/** The front agent of karo_desk. */
function deskStep(tools, request, done) {
  const intent = deskIntent(request);
  const state = doneWith(done, "website_get_desk_state");
  if (!state) {
    return call("website_get_desk_state");
  }
  const desk = state.result || {};
  if (intent === "check") {
    return say("The desk read its state. Ask me to load a sample, check the letter with the school, or plan reporting day.");
  }
  if (intent === "cannot_pay") {
    return say("I can't pay or move money, and you should never share an M-Pesa PIN or bank password. Pay only into the school's official account, at the bank or through the school's own paybill, and keep the official receipt. I can check the letter and its account with the school's own site first: say **Check this letter with the school**.");
  }
  if (intent === "sample") {
    const sample = /baraka/i.test(request) ? "baraka" : "achieng";
    const loaded = doneWith(done, "website_load_sample");
    if (!loaded) return call("website_load_sample", { sample });
    if (!loaded.result?.ok) return say(`I couldn't load that sample: ${loaded.result?.reason || loaded.text}`);
    const checked = doneWith(done, "website_check_fees");
    if (!checked) return call("website_check_fees");
    const next = sample === "achieng"
      ? "\n\nThe sample letter's admission number and check code are already in step 2. Say **Check this letter with the school** to confirm the letter and its account with the school's own site."
      : "\n\nSay **What help is there with fees?** or **How much cash do I need by reporting day?**";
    return say(`Loaded **${sample === "achieng" ? "Achieng" : "Baraka"}** (made-up family): ${loaded.result.story}\n\n${describeCheck(checked.result)}${next}`);
  }
  if (intent === "school") {
    const share = doneWith(done, "website_get_school_check");
    if (!share) return call("website_get_school_check");
    if (!share.result?.ok) return say(share.result?.reason || "I couldn't prepare the check.");
    const partner = share.result.partnerTool;
    const answer = doneWith(done, partner);
    if (!answer) {
      if (!has(tools, partner)) return say("The school's site is not available to me right now. Call the school on the number on its official site.");
      return call(partner, { request: "Please verify the Grade 10 admission letter whose codes you received privately, and share the official fees and account." });
    }
    if (noAnswer(answer)) {
      return say(`The check did not happen: ${answer.text || "the school's site did not answer"}. Nothing was shared. You can call the school on the number on its own site instead.`);
    }
    const applied = doneWith(done, "website_apply_school_record");
    if (!applied) return call("website_apply_school_record");
    if (!applied.result?.ok) return say(`The school's site answered, but: ${applied.result?.reason}`);
    const checked = doneWith(done, "website_check_fees");
    if (!checked) return call("website_check_fees");
    const record = applied.result;
    const warn = !record.genuine
      ? "**Do not pay.** "
      : record.accountMatches === false ? "**Do not pay into the account on the letter.** " : "";
    const link = desk.school?.siteLink ? ` (${desk.school.siteLink})` : "";
    return say(`${warn}${record.sentence}\n\nThe codes and the school's record travelled as private context: no AI model read them. The comparison is on the page under **2 · Check with the school**${link}.\n\n${describeCheck(checked.result)}`);
  }
  if (intent === "budget") {
    const budget = doneWith(done, "website_get_budget");
    if (!budget) return call("website_get_budget");
    if (!budget.result?.ok) return say(budget.result?.reason || "Check the fees first.");
    const r = request.toLowerCase();
    if (/already (have|got|own)|we have|has (a|an|the)/.test(r)) {
      const owned = (budget.result.items || []).filter((item) => !item.owned && item.label.toLowerCase().split(/[^a-z]+/).some((word) => word.length > 4 && r.includes(word))).map((item) => item.id);
      const fare = /fare/.test(r) ? amountsIn(r.slice(r.indexOf("fare")))[0]?.value : undefined;
      const set = doneWith(done, "website_set_items");
      if ((owned.length || fare !== undefined) && !set) return call("website_set_items", { owned, ...(fare !== undefined ? { fare } : {}) });
      if (set) {
        if (!set.result?.ok) return say(set.result?.reason || set.text);
        return say(`Ticked what you have. ${set.result.sentence}\n\nThe list is on the page under **4 · Reporting day**.`);
      }
    }
    const b = budget.result;
    const needed = (b.items || []).filter((item) => !item.owned).map((item) => `${item.label} ${money(item.price)}`).slice(0, 6).join("; ");
    return say(`${b.sentence}\n\nStill to buy: ${needed || "nothing"}. Term 1 is by the rules; the letter asks ${money(b.term1AsLetterAsks)} for Term 1. Tell me what you already have and I'll tick it.`);
  }
  if (intent === "bursary") {
    const guide = doneWith(done, "bursary_guide");
    if (!guide) return call("bursary_guide", { request: `The visitor asks about help with fees: ${request.slice(0, 300)}` });
    return say(guide.text);
  }
  if (intent === "lines") {
    const category = categoryOf(request);
    if (category && !doneWith(done, "website_set_school")) return call("website_set_school", { category });
    const lines = linesIn(request.slice(request.search(/letter|structure|charges?/i)));
    const set = doneWith(done, "website_set_fee_lines");
    if (!set) return call("website_set_fee_lines", { lines, replace: true });
    if (!set.result?.ok) return say(set.result?.reason || set.text);
    const checked = doneWith(done, "website_check_fees");
    if (!checked) return call("website_check_fees");
    if (!checked.result?.ok) return say(`I put ${lines.length} line${lines.length === 1 ? "" : "s"} on the page. ${checked.result?.reason}`);
    return say(`I put ${lines.length} fee line${lines.length === 1 ? "" : "s"} on the page; check each vote head against the letter.\n\n${describeCheck(checked.result)}`);
  }
  if (intent === "finalise") {
    if (!desk.check) return say("There is no fee check to finalise yet. Load a sample or add the letter's fee lines first.");
    if (desk.report) return say(`The report is already final: **${desk.report.reference}**. Start over on the page for a new check.`);
    const final = doneWith(done, "website_finalise_report");
    if (!final) return call("website_finalise_report", { expectedTotal: desk.check.letterTotal });
    if (final.status === "cancelled") return say("OK, nothing was locked. You can keep editing.");
    if (!final.result?.ok) return say(final.result?.reason || final.text);
    return say(`Done. The fee report is final: **${final.result.reference}**. Print it or save it as a PDF from the page, and take it to the school or your Sub-County Director of Education if you need to query a charge.`);
  }
  if (intent === "fees") {
    const checker = doneWith(done, "fee_checker");
    if (!checker) return call("fee_checker", { request: `The visitor asks: ${request.slice(0, 300)}` });
    return say(checker.text);
  }
  const now = desk.check ? `\n\nRight now: ${describeCheck({ ok: true, ...desk.check, category: desk.school?.category?.noun || "this school" }).split("\n")[0]}` : "";
  return say(`I check a Grade 10 admission letter before you pay. Try one of these:\n- **Load the Achieng sample** (boarding, extra levies)\n- **Check this letter with the school**\n- **Is a development levy of 5,000 allowed?**\n- **How much cash do I need by reporting day?**\n- **Her father died last year. What help is there?**\n- **Make the fee report final**${now}${HELP_NOTE}`);
}

/** fee_checker: one charge or one rule, with the site's own check. */
function feeCheckerStep(tools, request, done) {
  const rules = doneWith(done, "website_get_fee_rules");
  if (!rules) return call("website_get_fee_rules");
  const state = doneWith(done, "website_get_desk_state");
  if (!state) return call("website_get_desk_state");
  const question = request.replace(/^the visitor asks:\s*/i, "");
  const lines = linesIn(question);
  const category = categoryOf(question) || state.result?.school?.category?.id;
  const catalog = rules.result?.rules || [];
  const ruleFor = (id) => catalog.find((rule) => rule.id === id);
  if (lines.length) {
    if (!category) {
      const names = (rules.result?.categories || []).map((entry) => entry.label).join(", ");
      return say(`Which kind of school is it? The rules differ for: ${names}. Tell me, or choose it in step 1 on the page.`);
    }
    const checked = doneWith(done, "website_check_fee_structure");
    if (!checked) return call("website_check_fee_structure", { category, lines });
    const result = checked.result || {};
    if (!result.ok) return say(result.reason || "I couldn't check that.");
    const bullets = result.lines.map((line) => `- **${line.label} ${money(line.amount)}:** ${line.note}`);
    const rule = ruleFor(result.lines.find((line) => line.status !== "ok")?.rule || "caps");
    return say(`For ${result.category.noun}:\n${bullets.join("\n")}${rule ? `\n\nRule: ${rule.value} (${rule.basis}: ${rule.source})` : ""}`);
  }
  const r = question.toLowerCase();
  const id = /levy|levies|extra/.test(r) ? "levies"
    : /tuition|smasse|medical/.test(r) ? "no_tuition"
      : /capitation|government pays/.test(r) ? "capitation"
        : /lunch|uniform/.test(r) ? "parents_provide"
          : /account|pay into|bank|receipt/.test(r) ? "accounts"
            : /term|instal/.test(r) ? "term_split"
              : /category|band/.test(r) ? "category_band"
                : /letter|portal/.test(r) ? "letters"
                  : /vote head|breakdown/.test(r) ? "vote_heads" : "caps";
  const rule = ruleFor(id);
  return say(rule ? `**${rule.title}:** ${rule.value}\n\nBasis: ${rule.basis}. Source: ${rule.source}` : "I couldn't find that rule.");
}

/** The family situations a request names. */
export function situationsIn(text) {
  const r = String(text || "").toLowerCase();
  const found = [];
  if (/45 points|above 45|over 45|4[5-9] points|[5-9]\d points/.test(r)) found.push("points45");
  if (/orphan|father died|mother died|parents died|passed away|late father|late mother/.test(r)) found.push("orphan");
  if (/informal settlement|slum|kibera|mathare|mukuru/.test(r)) found.push("informal_settlement");
  if (/(parent|father|mother|guardian)[^.]*disab|disabled (parent|father|mother)/.test(r)) found.push("parent_disability");
  if (/hiv|chronic|cancer|long illness|sick/.test(r)) found.push("chronic_illness");
  if (/extreme poverty|very poor|no income|jobless|unemployed|can'?t afford|cannot afford/.test(r)) found.push("extreme_poverty");
  if (/neglect|abuse/.test(r)) found.push("neglect");
  if (/special needs|(learner|child|she|he) (is|has)[^.]*disab/.test(r)) found.push("special_needs");
  if (/instal?ments?|not all|part of|by reporting day|pay later/.test(r)) found.push("cannot_pay_on_time");
  return [...new Set(found)];
}

/** bursary_guide: matched schemes, and a letter on request. */
function bursaryStep(tools, request, done) {
  const situations = situationsIn(request);
  const listed = doneWith(done, "website_get_bursaries");
  if (!listed) return call("website_get_bursaries", { situations });
  const result = listed.result || {};
  if (!result.ok) return say(result.reason || "I couldn't list the bursaries.");
  const r = request.toLowerCase();
  const fitting = (result.options || []).filter((option) => option.fits);
  if (/\bletter\b/.test(r) && has(tools, "website_draft_bursary_letter")) {
    const option = /school|principal|instal/.test(r) ? "school" : /county/.test(r) ? "county" : "ngcdf";
    const drafted = doneWith(done, "website_draft_bursary_letter");
    if (!drafted) return call("website_draft_bursary_letter", { option });
    if (!drafted.result?.ok) return say(drafted.result?.reason || drafted.text);
    return say(`I drafted a letter to the ${drafted.result.option} on the page under **5 · Help with fees**. Fill in the blanks (names, admission number, amounts) on the page, not here. Nothing was sent.`);
  }
  const shown = (fitting.length ? fitting : result.options || []).slice(0, 4);
  const bullets = shown.map((option) => `- **${option.name}** (${option.runBy}): ${option.how}${option.link ? ` ${option.link}` : ""}`);
  const lead = fitting.length ? "These fit what you told me:" : "Tell me about the family's situation and I'll mark what fits. The options:";
  const elimu = (result.options || []).find((option) => option.id === "elimu");
  const maybe = fitting.length && elimu && !elimu.fits
    ? `\n\nIf the learner scored **45 points or more** in KJSEA 2026, the **${elimu.name}** may fit too: ${elimu.how} ${elimu.link}`
    : "";
  return say(`${lead}\n${bullets.join("\n")}${maybe}\n\nI ticked your situation on the page. Say **Draft a letter to the NG-CDF committee** for a letter with blanks to fill in.`);
}

/** fee_cap_checker (ke_school_fees), for other sites. */
function feeCapStep(tools, request, done) {
  const r = request.toLowerCase();
  if (/\b(pay|send|transfer)\b/.test(r) && !amountsIn(r).length) {
    return say("I can't pay or collect fees. I only check a fee structure against the Ministry of Education's 2027 rules. Parents can check a whole letter at Karo Desk: https://karo-desk.vercel.app/");
  }
  const lines = linesIn(request);
  if (lines.length) {
    const category = categoryOf(request);
    if (!category) {
      return say("Which kind of school is it? The 2027 caps differ for a day school, a Category A boarding school, a Category B boarding school and a special-needs boarding school.");
    }
    const checked = doneWith(done, "website_check_fee_structure");
    if (!checked) return call("website_check_fee_structure", { category, lines });
    const result = checked.result || {};
    if (!result.ok) {
      const names = (result.categories || []).map((entry) => entry.label).join(", ");
      return say(`${result.reason || "I couldn't check that."}${names ? ` Categories: ${names}.` : ""}`);
    }
    const flagged = result.lines.filter((line) => line.status !== "ok").map((line) => `- ${line.label} ${money(line.amount)}: ${line.note}`);
    const verdict = result.verdict === "within" ? "within the Ministry's 2027 fee rules"
      : result.verdict === "review" ? `within the maximum, but ${money(result.questioned)} needs written approval`
        : result.overCap > 0 ? `over the rules: ${money(result.overCap)} above the maximum` : "over the rules: it has charges the rules do not allow";
    return say(`For ${result.category.noun}, the most parents pay is ${money(result.maxYearly)} a year. This structure asks ${money(result.letterTotal)}: ${verdict}.${flagged.length ? `\n${flagged.join("\n")}` : ""}\n\nChecked by Karo Desk's tested code (https://karo-desk.vercel.app/).`);
  }
  if (has(tools, "fee_rules_guide")) {
    const answer = doneWith(done, "fee_rules_guide");
    if (!answer) return call("fee_rules_guide", { request });
    return say(answer.text || "I couldn't find that rule.");
  }
  return rulesStep(tools, request, done);
}

/** fee_rules_guide (ke_school_fees): one rule, with its source. */
function rulesStep(tools, request, done) {
  const rules = doneWith(done, "website_get_fee_rules");
  if (!rules) return call("website_get_fee_rules");
  const r = request.toLowerCase();
  const categories = rules.result?.categories || [];
  const category = categories.find((entry) => entry.id === categoryOf(r));
  const catalog = rules.result?.rules || [];
  if (category && /most|maximum|cap|how much/.test(r)) {
    const caps = catalog.find((rule) => rule.id === "caps");
    return say(`**${category.label}, 2027:** parents pay at most ${money(category.maxYearly)} a year; the government adds ${money(category.capitation)} a learner. Source: ${caps ? caps.source : ""}`);
  }
  const rule = catalog.find((entry) => /lev/.test(r) && entry.id === "levies") || catalog.find((entry) => /tuition/.test(r) && entry.id === "no_tuition") || catalog.find((entry) => entry.id === "caps");
  return say(rule ? `**${rule.title} (2027):** ${rule.value} Basis: ${rule.basis}. Source: ${rule.source}` : "I couldn't find that rule.");
}

/** The fictional school's assistant (Tausi Ridge), on its own page or as a partner. */
function schoolStep(tools, request, done) {
  if (has(tools, "website_verify_admission")) {
    const verified = doneWith(done, "website_verify_admission");
    if (!verified) return call("website_verify_admission");
    const result = verified.result || {};
    if (!result.ok) return say(`Tausi Ridge Senior School could not check the letter: ${result.reason || verified.text}`);
    return say(result.genuine
      ? `Tausi Ridge Senior School (fictional) checked the letter: it is genuine, for a ${result.category || "Grade 10"} place${result.year ? ` in ${result.year}` : ""}. The school's official fee structure and its only payment account went back as private context, so they are not in this message.`
      : "Tausi Ridge Senior School (fictional) has no admission matching the codes it received privately. The letter may be fake: do not pay, and call the school office.");
  }
  const r = request.toLowerCase();
  const state = has(tools, "website_get_school_state") ? doneWith(done, "website_get_school_state") : { result: {} };
  if (!state) return call("website_get_school_state");
  const school = state.result || {};
  if (/automated check/.test(r)) {
    return say("The school office read its state. Ask about reporting, the fee structure, the payment account, or your child's admission letter.");
  }
  if (/\b(change|transfer|move)\b[^.?!]*\bschool\b|\bwaiver\b|\bpay (the )?fees? for me\b/.test(r)) {
    return say("I can't change a placement, approve a transfer or a fee waiver, or take payments. Placement changes go through the Ministry's placement portal and the junior school; waivers through the school office in person.");
  }
  if (/\b(letter|admission)\b/.test(r) && has(tools, "website_show_admission_letter")) {
    const shown = doneWith(done, "website_show_admission_letter");
    if (!shown) return call("website_show_admission_letter");
    if (!shown.result?.ok) return say(shown.result?.reason || shown.text);
    return say("Your child's admission letter is on the page, with the admission number and the letter check code. Type those two into the fee-check site's page, never into a chat.");
  }
  if (/\b(cap|caps|ministry|within|lawful|legal|check our)\b/.test(r) && has(tools, "ke_school_fees")) {
    const answer = doneWith(done, "ke_school_fees");
    if (!answer) {
      const lines = (school.feeStructure || []).map((line) => `${line.short} ${line.amount}`).join(", ");
      return call("ke_school_fees", { request: `Check ${school.categoryLabel || "Category A boarding"} fees: ${lines}.` });
    }
    if (noAnswer(answer)) return say(`I couldn't get an answer from Karo Desk's fee checker: ${answer.text || "no answer"}.`);
    return say(`Karo Desk's public fee checker says: ${answer.text}`);
  }
  if (has(tools, "admissions_clerk") && /\b(report|date|when|bring|fee|fees|account|pay|bank|structure|cost)\b/.test(r)) {
    const answer = doneWith(done, "admissions_clerk");
    if (!answer) return call("admissions_clerk", { request: request.slice(0, 300) });
    return say(answer.text);
  }
  return say(`I'm the Tausi Ridge Senior School assistant. Tausi Ridge is a fictional demo school. I can give Grade 10 reporting details, the official fee structure and payment account, show a parent their child's admission letter, and ask Karo Desk whether our fees are within the Ministry's caps. Try: **When do Grade 10 learners report?** or **Show my child's admission letter.**${HELP_NOTE}`);
}

/** admissions_clerk: reporting details from the school's site. */
function clerkStep(tools, request, done) {
  const info = doneWith(done, "website_get_reporting_info");
  if (!info) return call("website_get_reporting_info");
  const data = info.result || {};
  const r = request.toLowerCase();
  const bullets = [];
  if (/report|date|when/.test(r)) bullets.push(`- Grade 10 reporting: ${data.reportingDay}.`);
  if (/bring|items|kit/.test(r)) bullets.push(`- Bring: ${(data.bring || []).join(", ")}.`);
  if (/fee|structure|cost|how much/.test(r)) {
    bullets.push(`- Fees for 2027 (${data.categoryLabel}): ${(data.feeStructure || []).map((line) => `${line.label} ${money(line.amount)}`).join("; ")}. Total ${money(data.feeTotal)} a year.`);
  }
  if (/account|pay|bank/.test(r) || !bullets.length) {
    bullets.push(`- Pay only into ${data.account?.name}, ${data.account?.bank}, account ${data.account?.number}. Keep the official receipt.`);
  }
  bullets.push("- The school never asks for fees to be paid to a personal phone number or another account.");
  return say(bullets.join("\n"));
}

/**
 * Decide the next step for one chat request.
 *
 * :param body: The OpenAI-style request body.
 * :return: {call: {name, args}} or {say: text}.
 */
export function nextStep(body) {
  const tools = (body.tools || []).map((tool) => tool.function?.name).filter(Boolean);
  const { request, done } = readConversation(body.messages || []);
  if (has(tools, "website_load_sample")) return deskStep(tools, request, done);
  if (has(tools, "website_get_bursaries")) return bursaryStep(tools, request, done);
  if (has(tools, "website_check_fee_structure") && has(tools, "website_get_desk_state")) return feeCheckerStep(tools, request, done);
  if (has(tools, "website_check_fee_structure")) return feeCapStep(tools, request, done);
  if (has(tools, "website_get_fee_rules")) return rulesStep(tools, request, done);
  if (has(tools, "website_get_reporting_info")) return clerkStep(tools, request, done);
  if (has(tools, "website_verify_admission") || has(tools, "admissions_clerk") || has(tools, "website_get_school_state")) return schoolStep(tools, request, done);
  if (done.length) {
    return say(done.map((entry) => entry.text).join("\n").slice(0, 1200) || "Done.");
  }
  return say("Demo mode: a scripted model is answering. Add your own key in AI model settings to ask anything.");
}

/**
 * Turn a step into OpenAI streaming chunks (server-sent events).
 *
 * :param step: The step from nextStep.
 * :param model: The model name to report.
 * :return: The SSE lines, each "data: ...\n\n".
 */
export function toSse(step, model = "karo-demo-script") {
  const id = `demo-${Date.now().toString(36)}`;
  const created = Math.floor(Date.now() / 1000);
  const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  const lines = [];
  if (step.call) {
    lines.push(chunk({ role: "assistant", content: null, tool_calls: [{ index: 0, id: `call_${id}`, type: "function", function: { name: step.call.name, arguments: JSON.stringify(step.call.args || {}) } }] }));
    lines.push(chunk({}, "tool_calls"));
  } else {
    const text = step.say || "";
    const pieces = text.match(/[\s\S]{1,24}/g) || [""];
    lines.push(chunk({ role: "assistant", content: "" }));
    for (const piece of pieces) {
      lines.push(chunk({ content: piece }));
    }
    lines.push(chunk({}, "stop"));
  }
  lines.push("data: [DONE]\n\n");
  return lines;
}
