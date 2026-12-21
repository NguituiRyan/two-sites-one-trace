// The page object. index.html, site.js and site-actions.js import this module by the same
// URL, so there is one school page per tab.
import { SchoolData } from "./school-data.js";
import { SchoolState } from "./school-state.js";

const kes = (n) => `KES ${Math.round(Number(n) || 0).toLocaleString("en-KE")}`;

class SchoolPage {
  constructor() {
    const storage = typeof sessionStorage === "undefined" ? null : sessionStorage;
    this.state = new SchoolState(storage);
    this.doc = typeof document === "undefined" ? null : document;
  }

  /** Where Karo Desk lives: next to this site, or on its own host. */
  static karoUrl() {
    const here = typeof location === "undefined" ? "" : location.hostname;
    return here === "localhost" || here === "127.0.0.1" ? "http://127.0.0.1:8092/" : "https://karo-desk.vercel.app/";
  }

  start() {
    const doc = this.doc;
    if (!doc) {
      return;
    }
    const $ = (selector) => doc.querySelector(selector);
    // The fee table, terms, account and list are fixed, so they are drawn once.
    const body = $("#fees tbody");
    for (const line of SchoolData.FEES) {
      const row = body.insertRow();
      const name = doc.createElement("th");
      name.scope = "row";
      name.textContent = line.label;
      row.append(name);
      row.insertCell().textContent = line.amount.toLocaleString("en-KE");
    }
    const total = body.insertRow();
    total.className = "total";
    const totalName = doc.createElement("th");
    totalName.scope = "row";
    totalName.textContent = "Total a year";
    total.append(totalName);
    total.insertCell().textContent = SchoolData.total().toLocaleString("en-KE");
    $("#terms").textContent = SchoolData.TERMS.map((term) => `${term.term} ${kes(term.amount)}`).join(" · ");
    for (const selector of ["#account", "#letter-account"]) {
      const box = $(selector);
      box.replaceChildren();
      for (const [label, value] of [["Account name", SchoolData.ACCOUNT.name], ["Bank", SchoolData.ACCOUNT.bank], ["Branch", SchoolData.ACCOUNT.branch], ["Account number", SchoolData.ACCOUNT.number]]) {
        const term = doc.createElement("dt");
        term.textContent = label;
        const value_ = doc.createElement("dd");
        value_.textContent = value;
        box.append(term, value_);
      }
    }
    const bring = $("#bring");
    for (const item of SchoolData.BRING) {
      const li = doc.createElement("li");
      li.textContent = item;
      bring.append(li);
    }
    for (const node of doc.querySelectorAll(".reporting-day")) {
      node.textContent = SchoolData.REPORTING_DAY;
    }
    for (const link of doc.querySelectorAll(".karo-link")) {
      link.href = SchoolPage.karoUrl();
    }
    doc.querySelectorAll("input[name=persona]").forEach((input) => {
      input.addEventListener("change", () => this.state.setPersona(input.value));
    });
    $("#show-letter").addEventListener("click", () => this.showLetter());
    $("#hide-letter").addEventListener("click", () => {
      this.state.letterShown = false;
      this.state.changed();
    });
    this.state.onChange(() => this.render());
    this.render();
  }

  showLetter() {
    const result = this.state.showLetter();
    if (result.ok && this.doc) {
      this.doc.querySelector("#letter").scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    return result;
  }

  render() {
    const doc = this.doc;
    const $ = (selector) => doc.querySelector(selector);
    const parent = this.state.persona === "parent";
    doc.querySelector(`input[name=persona][value=${this.state.persona}]`).checked = true;
    $("#parent-view").hidden = !parent;
    $("#bursar-view").hidden = parent;
    $("#signed-in").textContent = parent
      ? "Signed in as a parent of a Grade 10 learner (sample)"
      : "Signed in as the school bursar (sample)";
    const letter = $("#letter");
    const shown = parent && this.state.letterShown;
    letter.hidden = !shown;
    $("#show-letter").hidden = shown;
    if (shown) {
      const admission = SchoolData.ADMISSIONS[SchoolData.SIGNED_IN];
      $("#letter-learner").textContent = admission.learner;
      $("#letter-number").textContent = SchoolData.SIGNED_IN;
      $("#letter-code").textContent = admission.checkCode;
      $("#letter-pathway").textContent = admission.pathway;
      $("#letter-dorm").textContent = admission.dormitory;
    }
  }
}

export class App {
  static page = new SchoolPage();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.page.start());
  } else {
    App.page.start();
  }
}
