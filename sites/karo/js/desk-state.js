// The desk's state and operations, with no DOM, so the page, the site actions and the Node
// tests share one set of rules. Every operation either changes the state and returns what
// it did, or refuses with {ok: false, reason} and changes nothing.
//
// Privacy: the letter's wording, the payment account, the admission number and the letter
// check code stay in this object. summary() and the results the agents read never contain
// them: agents see vote head ids, amounts and outcomes only.
import { Bursaries } from "./bursaries.js";
import { FeeCheck } from "./fee-check.js";
import { FeeRules } from "./fee-rules.js";
import { SampleData } from "./sample-data.js";

const MAX_LINES = 24;
const MAX_ITEMS = 30;
const KEY = "karo-desk";

/** The schools with their own agentic site that the desk can check a letter with. */
export const SCHOOL_SITES = [
  {
    id: "tausi",
    name: "Tausi Ridge Senior School (fictional)",
    tool: "tausi_ridge",
    category: "boarding_a",
  },
];

const kes = (n) => `KES ${Math.round(Number(n) || 0).toLocaleString("en-KE")}`;

export class DeskState {
  constructor(storage = null) {
    this.storage = storage;
    this.listeners = [];
    this.reset();
    this.restore();
  }

  /** Start from an empty desk. */
  reset() {
    this.sample = null;
    this.school = { site: "other", name: "", category: null };
    this.lines = [];
    this.payment = { bank: "", account: "" };
    this.items = [];
    this.fare = 0;
    this.situations = [];
    this.letter = null;
    this.schoolLink = { admissionNumber: "", checkCode: "" };
    this.schoolRecord = null;
    this.result = null;
    this.report = null;
    this.version = 0;
  }

  /**
   * Call a function after every change.
   *
   * :param listener: Receives this state.
   */
  onChange(listener) {
    this.listeners.push(listener);
  }

  /** Re-check the fees, save, and tell the listeners. */
  changed() {
    this.version += 1;
    this.result = this.school.category && this.lines.length
      ? FeeCheck.check({ category: this.school.category, lines: this.lines })
      : null;
    this.save();
    for (const listener of this.listeners) {
      listener(this);
    }
  }

  /** Keep the desk for this browser tab only. The two codes are never kept. */
  save() {
    if (!this.storage) {
      return;
    }
    const kept = {
      sample: this.sample,
      school: this.school,
      lines: this.lines,
      payment: this.payment,
      items: this.items,
      fare: this.fare,
      situations: this.situations,
      letter: this.letter,
      schoolRecord: this.schoolRecord,
      report: this.report,
    };
    this.storage.setItem(KEY, JSON.stringify(kept));
  }

  restore() {
    if (!this.storage) {
      return;
    }
    try {
      const kept = JSON.parse(this.storage.getItem(KEY) || "null");
      if (kept) {
        Object.assign(this, {
          sample: kept.sample ?? null,
          school: { ...this.school, ...kept.school },
          lines: Array.isArray(kept.lines) ? kept.lines.slice(0, MAX_LINES) : [],
          payment: { ...this.payment, ...kept.payment },
          items: Array.isArray(kept.items) ? kept.items.slice(0, MAX_ITEMS) : [],
          fare: Number(kept.fare) || 0,
          situations: Array.isArray(kept.situations) ? kept.situations : [],
          letter: kept.letter ?? null,
          schoolRecord: kept.schoolRecord ?? null,
          report: kept.report ?? null,
        });
        this.result = this.school.category && this.lines.length
          ? FeeCheck.check({ category: this.school.category, lines: this.lines })
          : null;
      }
    } catch {
      this.reset();
    }
  }

  /** The school site entry for the page's choice, or null for a school with no site. */
  schoolSite() {
    return SCHOOL_SITES.find((site) => site.id === this.school.site) || null;
  }

  /** Refuse changes once the report is final. */
  locked() {
    return this.report ? { ok: false, reason: `The report is final (${this.report.reference}). Start over for a new check.` } : null;
  }

  /**
   * The desk as the agents see it. No names, letter wording, codes or account numbers.
   *
   * :return: A plain object.
   */
  summary() {
    const site = this.schoolSite();
    const result = this.result && this.result.ok ? this.result : null;
    return {
      today: new Date().toISOString().slice(0, 10),
      year: FeeRules.YEAR,
      intake: FeeRules.INTAKE,
      sample: this.sample,
      school: {
        hasAgenticSite: Boolean(site),
        siteName: site ? site.name : null,
        category: this.school.category ? { id: this.school.category, label: FeeRules.category(this.school.category).label, noun: FeeRules.category(this.school.category).noun, maxYearly: FeeRules.category(this.school.category).maxYearly } : null,
      },
      feeLines: this.lines.map((line, index) => ({ n: index + 1, head: line.head, label: FeeCheck.head(line.head).label, amount: line.amount })),
      check: result ? {
        verdict: result.verdict,
        letterTotal: result.letterTotal,
        maxYearly: result.maxYearly,
        overCap: result.overCap,
        supportedYearly: result.supportedYearly,
        questioned: result.questioned,
        term1Supported: result.term1.supported,
        lines: result.lines.map(({ n, head, label, amount, status, note }) => ({ n, head, label, amount, status, note })),
        findings: result.findings.map((finding) => finding.text),
      } : null,
      paymentDetailsEntered: Boolean(this.payment.account),
      schoolCheck: {
        admissionCodesEntered: Boolean(this.schoolLink.admissionNumber && this.schoolLink.checkCode),
        checked: Boolean(this.schoolRecord),
        outcome: this.schoolRecord ? this.schoolRecordOutcome() : null,
      },
      budget: result ? this.budget().summary : null,
      situations: this.situations,
      bursaryLetterDrafted: this.letter ? this.letter.option : null,
      report: this.report ? { reference: this.report.reference, letterTotal: this.report.letterTotal, madeAt: this.report.madeAt } : null,
      samples: SampleData.FAMILIES.map(({ id, title }) => ({ id, title })),
      links: FeeRules.LINKS,
      cannot: "Karo Desk cannot pay or collect fees, apply for bursaries for you, contact the Ministry, a county office or a school other than through a school's own agentic site with your OK, or change what a school charges.",
    };
  }

  /** What the school check found, without any account number. */
  schoolRecordOutcome() {
    const record = this.schoolRecord;
    if (!record) {
      return null;
    }
    return {
      school: record.schoolName,
      genuine: record.genuine,
      categoryMatches: record.categoryMatches,
      accountMatches: record.accountMatches,
      feeDifferences: record.feeDifferences.map(({ head, label, letter, official }) => ({ head, label, letter, official })),
    };
  }

  /**
   * Load a made-up sample family's letter.
   *
   * :param id: A sample id from SampleData.FAMILIES.
   * :return: {ok, sample, story} or a refusal.
   */
  loadSample(id) {
    const family = SampleData.FAMILIES.find((entry) => entry.id === id);
    if (!family) {
      return { ok: false, reason: `There is no sample called "${id}". Try ${SampleData.FAMILIES.map((entry) => entry.id).join(" or ")}.` };
    }
    this.reset();
    this.sample = family.id;
    this.school = { ...family.school };
    this.lines = family.lines.map((line) => ({ ...line }));
    this.payment = { ...family.payment };
    this.items = family.items.map((item) => ({ ...item }));
    this.fare = family.fare;
    // The sample letter's two codes go into step 2 on the page. They stay in this object
    // and are never saved, shown to an agent or sent anywhere without the visitor's OK.
    this.schoolLink = { ...(family.codes || { admissionNumber: "", checkCode: "" }) };
    this.changed();
    return { ok: true, sample: family.id, title: family.title, story: family.story, school: this.schoolSite()?.name || family.school.name, category: FeeRules.category(family.school.category).label };
  }

  /**
   * Set the school's category, and optionally which school with a site it is.
   *
   * :param args: {category, site?, name?}
   * :return: {ok, category, maxYearly} or a refusal.
   */
  setSchool(args) {
    const lock = this.locked();
    if (lock) return lock;
    const category = args.category === undefined ? this.school.category : args.category;
    if (category !== null && !FeeRules.category(category)) {
      return { ok: false, reason: "Choose one of the Ministry's categories.", categories: FeeRules.CATEGORIES.map(({ id, label }) => ({ id, label })) };
    }
    if (args.site !== undefined && args.site !== "other" && !SCHOOL_SITES.some((site) => site.id === args.site)) {
      return { ok: false, reason: "That school has no agentic site the desk knows." };
    }
    this.school = {
      site: args.site ?? this.school.site,
      name: args.name !== undefined ? String(args.name).slice(0, 80) : this.school.name,
      category,
    };
    if (args.site !== undefined) {
      this.schoolRecord = null;
    }
    this.changed();
    const chosen = category ? FeeRules.category(category) : null;
    return { ok: true, category: chosen ? chosen.label : null, maxYearly: chosen ? chosen.maxYearly : null };
  }

  /**
   * Add or replace fee lines given by vote head and amount.
   *
   * :param args: {lines: [{head, amount}], replace}
   * :return: {ok, lines} or a refusal.
   */
  setFeeLines(args) {
    const lock = this.locked();
    if (lock) return lock;
    const given = Array.isArray(args.lines) ? args.lines : [];
    if (!given.length) {
      return { ok: false, reason: "Give at least one fee line: a vote head and its yearly amount." };
    }
    const next = args.replace ? [] : this.lines.map((line) => ({ ...line }));
    for (const entry of given) {
      const head = FeeCheck.head(entry.head);
      const amount = Number(entry.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) {
        return { ok: false, reason: `The amount for ${head.label} must be in shillings, between 0 and 10,000,000.` };
      }
      const existing = head.id === "other" ? -1 : next.findIndex((line) => line.head === head.id);
      const line = { head: head.id, amount: Math.round(amount), words: head.label };
      if (existing >= 0) {
        next[existing] = { ...next[existing], amount: line.amount };
      } else {
        next.push(line);
      }
    }
    if (next.length > MAX_LINES) {
      return { ok: false, reason: `A fee structure has at most ${MAX_LINES} lines here.` };
    }
    this.lines = next;
    this.changed();
    return { ok: true, lines: this.lines.map((line, index) => ({ n: index + 1, head: line.head, amount: line.amount })) };
  }

  /** Change one line from the page. */
  setLine(index, patch) {
    if (this.report || !this.lines[index]) {
      return;
    }
    const line = { ...this.lines[index] };
    if (patch.head !== undefined) {
      line.head = FeeCheck.head(patch.head).id;
    }
    if (patch.amount !== undefined) {
      const amount = Number(patch.amount);
      line.amount = Number.isFinite(amount) && amount >= 0 ? Math.min(Math.round(amount), 10000000) : 0;
    }
    this.lines[index] = line;
    this.changed();
  }

  /** Add an empty line from the page. */
  addLine() {
    if (this.report || this.lines.length >= MAX_LINES) {
      return;
    }
    this.lines.push({ head: "other", amount: 0, words: "" });
    this.changed();
  }

  /** Remove one line from the page. */
  removeLine(index) {
    if (this.report || !this.lines[index]) {
      return;
    }
    this.lines.splice(index, 1);
    this.changed();
  }

  /**
   * Replace the lines with a pasted fee table, from the page.
   *
   * :param text: The pasted text.
   * :return: {ok, read, skipped}
   */
  readPaste(text) {
    const lock = this.locked();
    if (lock) return lock;
    const { lines, skipped } = FeeCheck.readText(text);
    if (!lines.length) {
      return { ok: false, reason: "No line with an amount was found. Put one vote head and its amount on each line." };
    }
    this.lines = lines;
    this.changed();
    return { ok: true, read: lines.length, skipped: skipped.length };
  }

  /** Set the payment details as written on the letter, from the page. */
  setPayment(patch) {
    if (this.report) {
      return;
    }
    this.payment = {
      bank: patch.bank !== undefined ? String(patch.bank).slice(0, 60) : this.payment.bank,
      account: patch.account !== undefined ? String(patch.account).replace(/[^0-9A-Za-z -]/g, "").slice(0, 30) : this.payment.account,
    };
    if (this.schoolRecord) {
      this.schoolRecord = this.compareRecord(this.schoolRecord.official);
    }
    this.changed();
  }

  /**
   * The fee check, as the page shows it.
   *
   * :return: The check, or a refusal saying what is missing.
   */
  checkFees() {
    if (!this.school.category) {
      return { ok: false, reason: "Choose the school's category first (it is on the letter or the placement).", categories: FeeRules.CATEGORIES.map(({ id, label }) => ({ id, label })) };
    }
    if (!this.lines.length) {
      return { ok: false, reason: "Add the fee lines from the letter first: each vote head and its yearly amount." };
    }
    const result = this.result || FeeCheck.check({ category: this.school.category, lines: this.lines });
    if (!result.ok) {
      return result;
    }
    const findings = result.findings.map((finding) => finding.text);
    const outcome = this.schoolRecordOutcome();
    if (outcome) {
      findings.unshift(this.recordSentence(outcome));
    }
    return {
      ok: true,
      verdict: result.verdict,
      category: result.category.noun,
      letterTotal: result.letterTotal,
      maxYearly: result.maxYearly,
      overCap: result.overCap,
      supportedYearly: result.supportedYearly,
      questioned: result.questioned,
      term1Supported: result.term1.supported,
      lines: result.lines.map(({ n, label, amount, status, note }) => ({ n, label, amount, status, note })),
      findings,
    };
  }

  /** One sentence on what the school's own site said. */
  recordSentence(outcome) {
    if (!outcome.genuine) {
      return `${outcome.school} has no admission matching these codes. Treat the letter as possibly fake and call the school on the number on its own site before paying anything.`;
    }
    const parts = [`${outcome.school} confirmed the letter is genuine.`];
    if (outcome.accountMatches === false) {
      parts.push("The account on the letter is NOT the school's official account: do not pay into it.");
    } else if (outcome.accountMatches) {
      parts.push("The account on the letter is the school's official account.");
    }
    if (outcome.feeDifferences.length) {
      parts.push(`${outcome.feeDifferences.length} fee line${outcome.feeDifferences.length === 1 ? " differs" : "s differ"} from the school's own fee structure.`);
    }
    return parts.join(" ");
  }

  /**
   * The cash needed by reporting day.
   *
   * :return: {ok, items, ...totals, summary} or a refusal.
   */
  budget() {
    if (!this.result || !this.result.ok) {
      return { ok: false, reason: "Check the fees first: choose the category and add the fee lines." };
    }
    const needed = this.items.filter((item) => !item.owned);
    const itemsTotal = needed.reduce((sum, item) => sum + item.price, 0);
    const term1 = this.result.term1.supported;
    const term1Letter = Math.round(this.result.letterTotal * this.result.term1.share);
    const total = term1 + itemsTotal + this.fare;
    const notes = [...new Set(needed.map((item) => item.note).filter(Boolean))];
    const summary = {
      term1Supported: term1,
      term1AsLetterAsks: term1Letter,
      itemsStillNeeded: needed.length,
      itemsTotal,
      fare: this.fare,
      cashNeeded: total,
    };
    return {
      ok: true,
      items: this.items.map(({ id, label, price, owned, note }) => ({ id, label, price, owned, note: note || null })),
      ...summary,
      notes,
      summary,
      sentence: `Cash needed by reporting day: ${kes(total)} (Term 1 by the rules ${kes(term1)}, ${needed.length} item${needed.length === 1 ? "" : "s"} ${kes(itemsTotal)}, fare ${kes(this.fare)}).`,
    };
  }

  /**
   * Mark items owned or needed, or set the fare.
   *
   * :param args: {owned, needed, fare}
   * :return: The new budget, or a refusal.
   */
  setItems(args) {
    const lock = this.locked();
    if (lock) return lock;
    const ids = new Set(this.items.map((item) => item.id));
    const unknown = [...(args.owned || []), ...(args.needed || [])].filter((id) => !ids.has(id));
    if (unknown.length) {
      return { ok: false, reason: `No item with id ${unknown.join(", ")}. The ids are in get_budget.`, ids: [...ids] };
    }
    for (const item of this.items) {
      if ((args.owned || []).includes(item.id)) item.owned = true;
      if ((args.needed || []).includes(item.id)) item.owned = false;
    }
    if (args.fare !== undefined) {
      const fare = Number(args.fare);
      if (!Number.isFinite(fare) || fare < 0 || fare > 100000) {
        return { ok: false, reason: "The fare must be in shillings, between 0 and 100,000." };
      }
      this.fare = Math.round(fare);
    }
    this.changed();
    return this.budget();
  }

  /** Add an item from the page. */
  addItem(label, price) {
    const name = String(label || "").trim().slice(0, 60);
    const amount = Number(price);
    if (this.report || !name || !Number.isFinite(amount) || amount < 0 || this.items.length >= MAX_ITEMS) {
      return false;
    }
    const id = `item${this.items.length + 1}`;
    this.items.push({ id, label: name, price: Math.min(Math.round(amount), 1000000), owned: false, note: "" });
    this.changed();
    return true;
  }

  /** Toggle an item from the page. */
  toggleItem(id, owned) {
    const item = this.items.find((entry) => entry.id === id);
    if (this.report || !item) {
      return;
    }
    item.owned = Boolean(owned);
    this.changed();
  }

  /** Set the fare from the page. */
  setFare(value) {
    const fare = Number(value);
    if (this.report) {
      return;
    }
    this.fare = Number.isFinite(fare) && fare >= 0 ? Math.min(Math.round(fare), 100000) : 0;
    this.changed();
  }

  /**
   * Pass the admission number and check code on as private context.
   *
   * :return: {ok, school, partnerTool, sly_data} or a refusal.
   */
  schoolCheck() {
    const site = this.schoolSite();
    if (!site) {
      return { ok: false, reason: "Only a school with its own agentic site can check a letter. In step 1, choose the school from the list (the demo school is Tausi Ridge), or call the school on the number on its official site." };
    }
    const admissionNumber = this.schoolLink.admissionNumber.trim().toUpperCase();
    const checkCode = this.schoolLink.checkCode.trim().toUpperCase();
    if (!admissionNumber || !checkCode) {
      return { ok: false, reason: "Type the admission number and the letter check code from the letter into step 2 on the page (not in the chat), then ask again." };
    }
    if (!/^[A-Z0-9/ -]{4,24}$/.test(admissionNumber) || !/^[A-Z0-9-]{4,12}$/.test(checkCode)) {
      return { ok: false, reason: "The admission number or check code in step 2 does not look right. Copy them exactly from the letter." };
    }
    return {
      ok: true,
      school: site.name,
      partnerTool: site.tool,
      note: "The two codes were passed on privately. Ask the partner to verify the letter whose codes it received privately.",
      sly_data: { admission_check: { admissionNumber, checkCode } },
    };
  }

  /**
   * Compare the letter with the school's own record, which arrived as private context.
   * The record comes from another site, so it is untrusted: only known vote heads, whole
   * numbers, a known category and a plain account number are used, and the school's
   * name shown comes from this desk's own list, never from the partner.
   *
   * :param record: The school's record from sly_data.
   * :return: {ok, school, genuine, accountMatches, ...} or a refusal.
   */
  applySchoolRecord(record) {
    const lock = this.locked();
    if (lock) return lock;
    const site = this.schoolSite();
    if (!site) {
      return { ok: false, reason: "Choose the school with its own site in step 1 first." };
    }
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      return { ok: false, reason: "No record has arrived from the school's site. Ask the school's site to verify the letter first." };
    }
    if (record.year !== undefined && Number(record.year) !== FeeRules.YEAR) {
      return { ok: false, reason: `The school's site sent a record for another year. Karo Desk checks ${FeeRules.YEAR} admissions only.` };
    }
    const official = {
      genuine: record.genuine === true,
      category: FeeRules.category(record.category) ? record.category : null,
      feeLines: Array.isArray(record.feeLines) ? record.feeLines.slice(0, MAX_LINES).flatMap((line) => {
        const amount = Number(line?.amount);
        const head = FeeRules.VOTE_HEADS.find((entry) => entry.id === line?.head);
        return head && Number.isFinite(amount) && amount >= 0 && amount <= 10000000 ? [{ head: head.id, amount: Math.round(amount) }] : [];
      }) : [],
      account: {
        bank: String(record.account?.bank || "").replace(/[^A-Za-z0-9 ()&.,-]/g, "").slice(0, 48),
        number: String(record.account?.number || "").replace(/[^0-9 -]/g, "").slice(0, 24),
      },
      reportingDate: /^\d{4}-\d{2}-\d{2}$/.test(String(record.reportingDate || "")) ? record.reportingDate : null,
    };
    this.schoolRecord = this.compareRecord(official);
    if (official.genuine && official.category && !this.school.category) {
      this.school.category = official.category;
    }
    this.changed();
    return {
      ok: true,
      school: site.name,
      genuine: this.schoolRecord.genuine,
      categoryMatches: this.schoolRecord.categoryMatches,
      accountMatches: this.schoolRecord.accountMatches,
      feeDifferences: this.schoolRecord.feeDifferences.length,
      sentence: this.recordSentence(this.schoolRecordOutcome()),
    };
  }

  /** Compare the page's letter with an official record that has been cleaned. */
  compareRecord(official) {
    const site = this.schoolSite();
    const digits = (value) => String(value || "").replace(/\D/g, "");
    const letterAccount = digits(this.payment.account);
    const officialAccount = digits(official.account.number);
    const feeDifferences = [];
    if (official.genuine) {
      const heads = new Set([...official.feeLines.map((line) => line.head), ...this.lines.map((line) => line.head)]);
      for (const head of heads) {
        const letter = this.lines.filter((line) => line.head === head).reduce((sum, line) => sum + line.amount, 0);
        const school = official.feeLines.filter((line) => line.head === head).reduce((sum, line) => sum + line.amount, 0);
        if (letter !== school) {
          feeDifferences.push({ head, label: FeeCheck.head(head).label, letter, official: school });
        }
      }
    }
    return {
      official,
      schoolName: site ? site.name : "The school",
      genuine: official.genuine,
      categoryMatches: official.genuine && official.category ? official.category === this.school.category : null,
      accountMatches: official.genuine && officialAccount && letterAccount ? officialAccount === letterAccount : null,
      feeDifferences,
      checkedAt: new Date().toISOString(),
    };
  }

  /**
   * The official bursaries, marked for the family's situations.
   *
   * :param situations: Situation ids.
   * :return: {ok, situations, options}
   */
  bursaries(situations = []) {
    const known = new Set(Bursaries.SITUATIONS.map((entry) => entry.id));
    const chosen = [...new Set((situations || []).filter((id) => known.has(id)))];
    if (chosen.length !== (situations || []).length) {
      return { ok: false, reason: "Unknown situation.", situations: Bursaries.SITUATIONS.map(({ id, label }) => ({ id, label })) };
    }
    if (chosen.length && !this.report) {
      this.situations = chosen;
      this.changed();
    }
    return { ok: true, situations: this.situations, options: Bursaries.match(this.situations) };
  }

  /** Tick or untick a situation from the page. */
  toggleSituation(id, on) {
    if (this.report || !Bursaries.SITUATIONS.some((entry) => entry.id === id)) {
      return;
    }
    const set = new Set(this.situations);
    if (on) set.add(id); else set.delete(id);
    this.situations = [...set];
    this.changed();
  }

  /**
   * Draft a bursary letter on the page.
   *
   * :param option: A bursary option id.
   * :return: {ok, option, where} or a refusal.
   */
  draftLetter(option) {
    const lock = this.locked();
    if (lock) return lock;
    const chosen = Bursaries.OPTIONS.find((entry) => entry.id === option);
    if (!chosen) {
      return { ok: false, reason: "Unknown bursary.", options: Bursaries.OPTIONS.map(({ id, name }) => ({ id, name })) };
    }
    if (!chosen.letter) {
      return { ok: false, reason: `${chosen.name} uses its own application form, not a letter. Apply at ${chosen.link}.` };
    }
    const budget = this.budget();
    this.letter = { option: chosen.id, text: Bursaries.letter(chosen, { check: this.result && this.result.ok ? this.result : null, budget: budget.ok ? budget : null, situations: this.situations }) };
    this.changed();
    return { ok: true, option: chosen.name, where: "The letter is on the page under Help with fees, with blanks for the parent to fill in. Nothing was sent." };
  }

  /**
   * Check whether the report can be made final with this letter total.
   *
   * :param expectedTotal: The total the visitor was shown.
   * :return: {ok, ...details} or a refusal.
   */
  checkFinalise(expectedTotal) {
    if (this.report) {
      return { ok: false, reason: `The report is already final: ${this.report.reference}.` };
    }
    if (!this.result || !this.result.ok) {
      return { ok: false, reason: "There is no fee check to lock yet. Add the category and the fee lines first." };
    }
    if (Math.abs(Number(expectedTotal) - this.result.letterTotal) > 0.5) {
      return { ok: false, reason: `The fees changed: the letter total on the page is now ${kes(this.result.letterTotal)}, not ${kes(expectedTotal)}. Check the fees again first.` };
    }
    const budget = this.budget();
    return {
      ok: true,
      category: this.result.category.label,
      verdict: this.result.verdict,
      letterTotal: this.result.letterTotal,
      overCap: this.result.overCap,
      supportedYearly: this.result.supportedYearly,
      cashNeeded: budget.ok ? budget.cashNeeded : null,
      schoolCheck: this.schoolRecord ? this.recordSentence(this.schoolRecordOutcome()) : "Not checked with the school.",
    };
  }

  /**
   * Make the report final under a reference.
   *
   * :param expectedTotal: The total the visitor was shown.
   * :return: {ok, reference, ...} or a refusal.
   */
  finaliseReport(expectedTotal) {
    const check = this.checkFinalise(expectedTotal);
    if (!check.ok) {
      return check;
    }
    const random = typeof crypto !== "undefined" && crypto.getRandomValues
      ? Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(36).padStart(2, "0")).join("").slice(0, 6).toUpperCase()
      : Math.random().toString(36).slice(2, 8).toUpperCase();
    this.report = { reference: `KD-${FeeRules.YEAR}-${random}`, letterTotal: check.letterTotal, verdict: check.verdict, madeAt: new Date().toISOString() };
    this.changed();
    return { ok: true, reference: this.report.reference, verdict: check.verdict, letterTotal: check.letterTotal, overCap: check.overCap, cashNeeded: check.cashNeeded };
  }
}
