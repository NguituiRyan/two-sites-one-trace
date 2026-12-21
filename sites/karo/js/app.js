// The page object. index.html, site.js and site-actions.js all import this module by the
// same URL, so there is one desk per page. The assistant's actions call these methods, and
// the page's own controls call DeskState through DeskView.
import { DeskState, SCHOOL_SITES } from "./desk-state.js";
import { DeskView } from "./desk-view.js";
import { FeeRules } from "./fee-rules.js";

class DeskPage {
  constructor() {
    const storage = typeof sessionStorage === "undefined" ? null : sessionStorage;
    this.state = new DeskState(storage);
    this.view = typeof document === "undefined" ? null : new DeskView(this.state, document);
  }

  start() {
    if (!this.view) {
      return;
    }
    this.view.start();
    const link = document.querySelector("#school-link");
    if (link) {
      link.href = DeskPage.schoolSiteUrl();
    }
  }

  /** Where the fictional school's site lives: next to this site, or on its own host. */
  static schoolSiteUrl() {
    const here = typeof location === "undefined" ? "" : location.hostname;
    if (here === "localhost" || here === "127.0.0.1") {
      return "http://127.0.0.1:8093/";
    }
    return FeeRules.LINKS.demoSchoolSite;
  }

  readState() {
    const summary = this.state.summary();
    summary.school.siteLink = this.state.schoolSite() ? DeskPage.schoolSiteUrl() : null;
    summary.schoolsWithSites = SCHOOL_SITES.map(({ id, name }) => ({ id, name }));
    return summary;
  }

  loadSample(id) {
    return this.state.loadSample(id);
  }

  setSchool(args) {
    this.view?.highlight(["category"]);
    return this.state.setSchool(args);
  }

  setFeeLines(args) {
    this.view?.highlight((args.lines || []).map((line) => `line:${line.head}`));
    return this.state.setFeeLines(args);
  }

  checkFees() {
    return this.state.checkFees();
  }

  budget() {
    return this.state.budget();
  }

  setItems(args) {
    this.view?.highlight([...(args.owned || []), ...(args.needed || [])].map((id) => `item:${id}`));
    return this.state.setItems(args);
  }

  schoolCheck() {
    return this.state.schoolCheck();
  }

  applySchoolRecord(record) {
    return this.state.applySchoolRecord(record);
  }

  bursaries(situations) {
    this.view?.highlight((situations || []).map((id) => `situation:${id}`));
    return this.state.bursaries(situations);
  }

  draftLetter(option) {
    this.view?.highlight(["letter"]);
    return this.state.draftLetter(option);
  }

  checkFinalise(expectedTotal) {
    return this.state.checkFinalise(expectedTotal);
  }

  finaliseReport(expectedTotal) {
    return this.state.finaliseReport(expectedTotal);
  }
}

export class App {
  static page = new DeskPage();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.page.start());
  } else {
    App.page.start();
  }
}
