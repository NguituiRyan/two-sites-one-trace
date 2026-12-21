// Draws the desk on the page and wires the page's own controls to DeskState. Every
// change, whether from the page or from the assistant, goes through DeskState, which
// calls render() here. Text from letters and from the school's site is set with
// textContent only.
import { Bursaries } from "./bursaries.js";
import { FeeRules } from "./fee-rules.js";
import { SCHOOL_SITES } from "./desk-state.js";

const kes = (n) => `KES ${Math.round(Number(n) || 0).toLocaleString("en-KE")}`;
const STATUS_WORDS = { ok: "Allowed", over: "Above the cap", levy: "Needs approval", not_allowed: "Not allowed", check: "Not a Ministry vote head" };

export class DeskView {
  constructor(state, doc) {
    this.state = state;
    this.doc = doc;
    this.$ = (selector) => doc.querySelector(selector);
    this.pendingFlash = [];
  }

  start() {
    const { $ } = this;
    // Static lists: schools with a site, categories, vote heads, situations, rules.
    const schoolSelect = $("#school-site");
    for (const site of SCHOOL_SITES) {
      schoolSelect.append(new Option(`${site.name} · has an agentic site`, site.id));
    }
    schoolSelect.append(new Option("Another school (no agentic site)", "other"));
    const category = $("#category");
    category.append(new Option("Choose the category…", ""));
    for (const entry of FeeRules.CATEGORIES) {
      category.append(new Option(`${entry.label} · up to ${kes(entry.maxYearly)} a year`, entry.id));
    }
    this.renderFamilyForm();
    this.renderRules();
    $("#fees-url").textContent = new URL("ke_school_fees", this.doc.baseURI).href;

    // Page controls.
    this.doc.querySelectorAll("[data-sample]").forEach((button) => {
      button.addEventListener("click", () => this.state.loadSample(button.dataset.sample));
    });
    $("#new-check").addEventListener("click", () => {
      this.state.reset();
      this.clearCodes();
      this.state.changed();
    });
    schoolSelect.addEventListener("change", () => {
      const site = SCHOOL_SITES.find((entry) => entry.id === schoolSelect.value);
      this.state.setSchool({ site: schoolSelect.value, category: site ? site.category : this.state.school.category });
    });
    $("#school-name").addEventListener("change", (event) => this.state.setSchool({ name: event.target.value }));
    category.addEventListener("change", () => this.state.setSchool({ category: category.value || null }));
    $("#add-line").addEventListener("click", () => this.state.addLine());
    $("#paste-read").addEventListener("click", () => {
      const result = this.state.readPaste($("#paste-box").value);
      $("#paste-status").textContent = result.ok
        ? `Read ${result.read} line${result.read === 1 ? "" : "s"}${result.skipped ? `; skipped ${result.skipped} (totals or lines with no amount)` : ""}. Check each vote head below.`
        : result.reason;
    });
    $("#pay-bank").addEventListener("change", (event) => this.state.setPayment({ bank: event.target.value }));
    $("#pay-account").addEventListener("change", (event) => this.state.setPayment({ account: event.target.value }));
    $("#admission-number").addEventListener("input", (event) => { this.state.schoolLink.admissionNumber = event.target.value; });
    $("#check-code").addEventListener("input", (event) => { this.state.schoolLink.checkCode = event.target.value; });
    $("#add-item").addEventListener("click", () => {
      if (this.state.addItem($("#item-name").value, $("#item-price").value)) {
        $("#item-name").value = "";
        $("#item-price").value = "";
      }
    });
    $("#fare").addEventListener("change", (event) => this.state.setFare(event.target.value));
    $("#finalise").addEventListener("click", () => this.confirmFromPage());
    $("#print").addEventListener("click", () => globalThis.print());

    this.state.onChange(() => this.render());
    this.render();
  }

  clearCodes() {
    this.state.schoolLink = { admissionNumber: "", checkCode: "" };
    this.$("#admission-number").value = "";
    this.$("#check-code").value = "";
  }

  /** Mark fields to flash on the next render, so the visitor sees what the assistant changed. */
  highlight(keys) {
    this.pendingFlash.push(...keys);
  }

  flash(element) {
    if (!element) return;
    element.classList.remove("flash");
    void element.offsetWidth;
    element.classList.add("flash");
  }

  render() {
    const { state, $ } = this;
    const locked = Boolean(state.report);
    $("#school-site").value = state.school.site;
    $(".other-name").hidden = state.school.site !== "other";
    $("#school-name").value = state.school.name;
    $("#category").value = state.school.category || "";
    $("#pay-bank").value = state.payment.bank;
    $("#pay-account").value = state.payment.account;
    $("#fare").value = state.fare || "";
    if ($("#admission-number").value !== state.schoolLink.admissionNumber) $("#admission-number").value = state.schoolLink.admissionNumber;
    if ($("#check-code").value !== state.schoolLink.checkCode) $("#check-code").value = state.schoolLink.checkCode;
    const school = SCHOOL_SITES.find((site) => site.id === state.school.site);
    $("#school-link").textContent = school ? `Open ${school.name}'s own site` : "Open the fictional school's site (Tausi Ridge)";
    for (const control of this.doc.querySelectorAll("#school-form select, #school-form input, #pay-form input, #add-line, #paste-read, #add-item, #item-name, #item-price, #fare")) {
      control.disabled = locked;
    }
    this.renderLines(locked);
    this.renderSchoolResult();
    this.renderCheck();
    this.renderBudget(locked);
    this.renderBursaries(locked);
    this.renderReport();
    const flashes = this.pendingFlash.splice(0);
    for (const key of flashes) {
      this.flash(this.doc.querySelector(`[data-flash="${key}"]`));
    }
  }

  renderLines(locked) {
    const body = this.$("#fee-lines tbody");
    body.replaceChildren();
    if (!this.state.lines.length) {
      const row = body.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 3;
      cell.className = "muted small";
      cell.textContent = "No fee lines yet. Load a sample, paste the table, or add lines.";
      return;
    }
    this.state.lines.forEach((line, index) => {
      const row = body.insertRow();
      row.dataset.flash = `line:${line.head}`;
      const headCell = row.insertCell();
      const select = this.doc.createElement("select");
      select.setAttribute("aria-label", `Vote head, line ${index + 1}`);
      for (const head of FeeRules.VOTE_HEADS) {
        select.append(new Option(head.label, head.id));
      }
      select.append(new Option(FeeRules.OTHER_HEAD.label, "other"));
      select.value = line.head;
      select.disabled = locked;
      select.addEventListener("change", () => this.state.setLine(index, { head: select.value }));
      headCell.append(select);
      if (line.words && line.words !== FeeRules.VOTE_HEADS.find((head) => head.id === line.head)?.label) {
        const words = this.doc.createElement("span");
        words.className = "head-name";
        words.textContent = `On the letter: "${line.words}"`;
        headCell.append(words);
      }
      const amountCell = row.insertCell();
      const input = this.doc.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = "10000000";
      input.step = "1";
      input.value = String(line.amount);
      input.disabled = locked;
      input.setAttribute("aria-label", `KES per year, line ${index + 1}`);
      input.addEventListener("change", () => this.state.setLine(index, { amount: input.value }));
      amountCell.append(input);
      const removeCell = row.insertCell();
      const remove = this.doc.createElement("button");
      remove.type = "button";
      remove.className = "icon-button";
      remove.textContent = "✕";
      remove.disabled = locked;
      remove.setAttribute("aria-label", `Remove line ${index + 1}`);
      remove.addEventListener("click", () => this.state.removeLine(index));
      removeCell.append(remove);
    });
  }

  renderSchoolResult() {
    const box = this.$("#school-result");
    const record = this.state.schoolRecord;
    box.replaceChildren();
    if (!record) {
      box.className = "school-result waiting";
      box.textContent = this.state.schoolSite()
        ? "Not checked with the school yet."
        : "This school has no agentic site the desk knows, so the letter can't be checked here. Call the school on the number on its official site.";
      return;
    }
    const bad = !record.genuine || record.accountMatches === false;
    box.className = `school-result ${bad ? "mismatch" : "match"}`;
    const title = this.doc.createElement("h3");
    title.textContent = !record.genuine
      ? `${record.schoolName} does not recognise this letter`
      : record.accountMatches === false
        ? "Genuine letter, but the account on it is not the school's"
        : `${record.schoolName} confirmed the letter`;
    const list = this.doc.createElement("ul");
    const add = (text) => {
      const item = this.doc.createElement("li");
      item.textContent = text;
      list.append(item);
    };
    if (!record.genuine) {
      add("No admission matches the admission number and check code on the letter. Do not pay. Call the school on the number on its own site.");
    } else {
      if (record.accountMatches === false) {
        add(`Do not pay into the account on the letter (${this.state.payment.account}). The school's only account is ${record.official.account.bank} ${record.official.account.number}.`);
      } else if (record.accountMatches) {
        add(`The account on the letter is the school's official account (${record.official.account.bank}).`);
      } else {
        add(`The school's official account is ${record.official.account.bank} ${record.official.account.number}. Type the letter's account in step 1 to compare.`);
      }
      if (record.categoryMatches === false) {
        add(`The school says its category is ${FeeRules.category(record.official.category)?.label}, not the one chosen in step 1.`);
      }
      for (const difference of record.feeDifferences) {
        add(`${difference.label}: the letter says ${kes(difference.letter)}, the school's own fee structure says ${kes(difference.official)}.`);
      }
      if (record.official.reportingDate) {
        add(`Reporting date on the school's record: ${record.official.reportingDate}.`);
      }
    }
    const note = this.doc.createElement("p");
    note.className = "small muted";
    note.textContent = "The codes and this record travelled between the two sites as private context. No AI model read them.";
    box.append(title, list, note);
  }

  renderCheck() {
    const { $ } = this;
    const result = this.state.result;
    const verdict = $("#verdict");
    const table = $("#check-table");
    const findings = $("#findings");
    table.replaceChildren();
    findings.replaceChildren();
    if (!result || !result.ok) {
      verdict.className = "verdict empty";
      verdict.textContent = !this.state.school.category ? "Choose the school's category to see the check." : "Add the fee lines to see the check.";
      return;
    }
    verdict.className = `verdict ${result.verdict}`;
    verdict.replaceChildren();
    const strong = this.doc.createElement("strong");
    const span = this.doc.createElement("span");
    if (result.verdict === "over") {
      strong.textContent = result.overCap > 0 ? `${kes(result.overCap)} above the Ministry's maximum` : "Charges the rules do not allow";
      span.textContent = `The letter asks ${kes(result.letterTotal)} a year. The most ${result.category.noun} may charge is ${kes(result.maxYearly)}. The rules support ${kes(result.supportedYearly)}.`;
    } else if (result.verdict === "review") {
      strong.textContent = `Within the maximum, but ${kes(result.questioned)} needs approval`;
      span.textContent = `The letter asks ${kes(result.letterTotal)} a year, within ${kes(result.maxYearly)} for ${result.category.noun}, but some charges are not Ministry vote heads.`;
    } else {
      strong.textContent = "Within the Ministry's fee rules";
      span.textContent = `${kes(result.letterTotal)} a year, within ${kes(result.maxYearly)} for ${result.category.noun}.`;
    }
    verdict.append(strong, span);
    this.flash(verdict);

    const sheet = this.doc.createElement("table");
    sheet.className = "sheet";
    const caption = sheet.createCaption();
    caption.textContent = "Line by line";
    const head = sheet.createTHead().insertRow();
    for (const label of ["Vote head", "KES per year", "Status"]) {
      const th = this.doc.createElement("th");
      th.scope = "col";
      th.textContent = label;
      head.append(th);
    }
    const body = sheet.createTBody();
    for (const line of result.lines) {
      const row = body.insertRow();
      const name = this.doc.createElement("th");
      name.scope = "row";
      name.textContent = line.label;
      row.append(name);
      row.insertCell().textContent = line.amount.toLocaleString("en-KE");
      const status = row.insertCell();
      status.className = "status";
      const pill = this.doc.createElement("span");
      pill.className = `pill ${line.status}`;
      pill.textContent = STATUS_WORDS[line.status];
      status.append(pill, ` ${line.note} `);
      if (line.rule) {
        const link = this.doc.createElement("a");
        link.href = `#rule-${line.rule}`;
        link.className = "small";
        link.textContent = "rule";
        status.append(link);
      }
    }
    const total = body.insertRow();
    total.className = "total";
    const totalName = this.doc.createElement("th");
    totalName.textContent = "Letter total";
    total.append(totalName);
    total.insertCell().textContent = result.letterTotal.toLocaleString("en-KE");
    const totalStatus = total.insertCell();
    totalStatus.className = "status";
    totalStatus.textContent = `Maximum ${kes(result.maxYearly)} · rules support ${kes(result.supportedYearly)}`;
    table.append(sheet);

    const outcome = this.state.schoolRecordOutcome();
    const all = outcome ? [{ kind: outcome.genuine && outcome.accountMatches !== false ? "good" : "money", text: this.state.recordSentence(outcome) }, ...result.findings] : result.findings;
    for (const finding of all) {
      const item = this.doc.createElement("li");
      item.className = finding.kind;
      item.textContent = finding.text;
      findings.append(item);
    }
  }

  renderBudget(locked) {
    const { $ } = this;
    const list = $("#items");
    list.replaceChildren();
    for (const item of this.state.items) {
      const row = this.doc.createElement("label");
      row.className = `item${item.owned ? " owned" : ""}`;
      row.dataset.flash = `item:${item.id}`;
      const box = this.doc.createElement("input");
      box.type = "checkbox";
      box.checked = item.owned;
      box.disabled = locked;
      box.addEventListener("change", () => this.state.toggleItem(item.id, box.checked));
      const name = this.doc.createElement("span");
      name.textContent = `${item.label}${item.owned ? " · already have it" : ""}`;
      if (item.note) {
        const note = this.doc.createElement("span");
        note.className = "note";
        note.textContent = item.note;
        name.append(note);
      }
      const price = this.doc.createElement("span");
      price.className = "price";
      price.textContent = kes(item.price);
      row.append(box, name, price);
      list.append(row);
    }
    if (!this.state.items.length) {
      const empty = this.doc.createElement("p");
      empty.className = "muted small";
      empty.textContent = "Add the items the letter asks you to bring. Tick what you already have.";
      list.append(empty);
    }
    const budget = this.state.budget();
    const total = $("#budget-total strong");
    const label = $("#budget-total span");
    if (budget.ok) {
      total.textContent = kes(budget.cashNeeded);
      label.textContent = `Cash needed by reporting day: Term 1 by the rules ${kes(budget.term1Supported)} (the letter asks ${kes(budget.term1AsLetterAsks)}), items ${kes(budget.itemsTotal)}, fare ${kes(budget.fare)}`;
    } else {
      total.textContent = "—";
      label.textContent = "Cash needed by reporting day (check the fees first)";
    }
  }

  renderFamilyForm() {
    const form = this.$("#family-form");
    for (const situation of Bursaries.SITUATIONS) {
      const label = this.doc.createElement("label");
      label.className = "check-row";
      label.dataset.flash = `situation:${situation.id}`;
      const box = this.doc.createElement("input");
      box.type = "checkbox";
      box.value = situation.id;
      box.addEventListener("change", () => this.state.toggleSituation(situation.id, box.checked));
      label.append(box, ` ${situation.label}`);
      form.append(label);
    }
  }

  renderBursaries(locked) {
    const { $ } = this;
    for (const box of this.doc.querySelectorAll("#family-form input")) {
      box.checked = this.state.situations.includes(box.value);
      box.disabled = locked;
    }
    const list = $("#bursaries");
    list.replaceChildren();
    for (const option of Bursaries.match(this.state.situations)) {
      const item = this.doc.createElement("li");
      item.className = option.fits ? "match" : "";
      const title = this.doc.createElement("h3");
      title.textContent = `${option.name}${option.fits ? " · fits your situation" : ""}`;
      const who = this.doc.createElement("p");
      who.className = "small";
      who.textContent = `${option.runBy}. ${option.forWhom} ${option.how}`;
      item.append(title, who);
      if (option.link) {
        const link = this.doc.createElement("a");
        link.href = option.link;
        link.target = "_blank";
        link.rel = "noopener";
        link.className = "small";
        link.textContent = option.linkLabel;
        item.append(link);
      }
      list.append(item);
    }
    const letterBox = $("#letter-box");
    letterBox.replaceChildren();
    if (this.state.letter) {
      const heading = this.doc.createElement("h3");
      heading.textContent = "Draft letter (fill in the blanks, then print or copy it)";
      heading.style.margin = "14px 0 6px";
      const letter = this.doc.createElement("div");
      letter.className = "letter";
      letter.dataset.flash = "letter";
      letter.contentEditable = locked ? "false" : "true";
      letter.textContent = this.state.letter.text;
      letterBox.append(heading, letter);
    }
  }

  renderReport() {
    const { $ } = this;
    const result = this.state.result;
    $("#finalise").disabled = Boolean(this.state.report) || !result || !result.ok;
    $("#print").disabled = !this.state.report;
    $("#report-status").textContent = this.state.report
      ? `Final: ${this.state.report.reference}. Print it or save it as a PDF. Start over for a new check.`
      : result && result.ok ? "Making the report final locks the figures above." : "";
  }

  renderRules() {
    const list = this.$("#rule-list");
    this.$("#rules-intro").textContent = FeeRules.INTRO;
    for (const rule of FeeRules.CATALOG) {
      const term = this.doc.createElement("dt");
      term.id = `rule-${rule.id}`;
      term.textContent = rule.title;
      const description = this.doc.createElement("dd");
      const value = this.doc.createElement("p");
      value.textContent = rule.value;
      const basis = this.doc.createElement("p");
      basis.className = "small muted";
      basis.append(`${rule.basis}. `);
      const link = this.doc.createElement("a");
      link.href = rule.source;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = "Source";
      basis.append(link);
      description.append(value, basis);
      list.append(term, description);
    }
  }

  /** The page's own Make-final button: the same dialog as the assistant's. */
  async confirmFromPage() {
    const result = this.state.result;
    if (!result || !result.ok) return;
    const { AssistantMount } = await import("../site.js");
    const content = AssistantMount.dialogContent({ action: "finalise_report", origin: location.origin, effect: "irreversible", arguments: { expectedTotal: result.letterTotal } });
    if (content.refusal) {
      await new Promise(AssistantMount.openDialog.bind(null, AssistantMount.refusalContent(content)));
      return;
    }
    const confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    if (confirmed) {
      this.state.finaliseReport(result.letterTotal);
    }
  }

  /** The readable details for the Make-final dialog. */
  static reportDetails(check) {
    return {
      "School category": check.category,
      "Letter total a year": kes(check.letterTotal),
      "Above the maximum": kes(check.overCap),
      "The rules support": kes(check.supportedYearly),
      "Cash needed by reporting day": check.cashNeeded === null ? "—" : kes(check.cashNeeded),
      "Checked with the school": check.schoolCheck,
    };
  }
}
