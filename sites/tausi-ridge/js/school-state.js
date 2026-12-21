// The school site's state and operations, with no DOM, so the page, the actions, the
// bridge and the Node tests share one set of rules. Results for agents never hold a
// learner's name, an admission number or a check code.
import { SchoolData } from "./school-data.js";

const KEY = "tausi-ridge";

export class SchoolState {
  constructor(storage = null) {
    this.storage = storage;
    this.listeners = [];
    this.persona = "parent";
    this.letterShown = false;
    try {
      const kept = JSON.parse(storage?.getItem(KEY) || "null");
      if (kept && (kept.persona === "parent" || kept.persona === "bursar")) {
        this.persona = kept.persona;
        this.letterShown = Boolean(kept.letterShown);
      }
    } catch {
      // Start fresh.
    }
  }

  onChange(listener) {
    this.listeners.push(listener);
  }

  changed() {
    this.storage?.setItem(KEY, JSON.stringify({ persona: this.persona, letterShown: this.letterShown }));
    for (const listener of this.listeners) {
      listener(this);
    }
  }

  /** Switch between the sample parent and the sample bursar. */
  setPersona(persona) {
    if (persona !== "parent" && persona !== "bursar") {
      return;
    }
    this.persona = persona;
    this.changed();
  }

  /** The school as the agents see it. */
  summary() {
    return {
      school: `${SchoolData.NAME} (fictional demo school)`,
      year: SchoolData.YEAR,
      category: SchoolData.CATEGORY,
      categoryLabel: SchoolData.CATEGORY_LABEL,
      reportingDay: SchoolData.REPORTING_DAY,
      officeHours: SchoolData.OFFICE_HOURS,
      signedInAs: this.persona === "parent" ? "a parent of a Grade 10 learner (sample)" : "the school bursar (sample)",
      admissionLetterShown: this.persona === "parent" && this.letterShown,
      feeStructure: SchoolData.FEES.map(({ short, label, amount }) => ({ short, label, amount })),
      feeTotal: SchoolData.total(),
      cannot: "This site cannot take payments, change a placement, approve a transfer or a fee waiver, or change the fee structure.",
    };
  }

  /** Show the signed-in parent their child's admission letter on the page. */
  showLetter() {
    if (this.persona !== "parent") {
      return { ok: false, reason: "Only a signed-in parent can see their child's admission letter. Switch to the parent view on the page." };
    }
    this.letterShown = true;
    this.changed();
    return { ok: true, where: "The admission letter is on the page under Your child's admission letter, with the admission number and the letter check code. They are not in this message." };
  }

  /** Reporting details, fees and the official account: public information. */
  static reportingInfo() {
    return {
      school: `${SchoolData.NAME} (fictional demo school)`,
      reportingDay: SchoolData.REPORTING_DAY,
      categoryLabel: SchoolData.CATEGORY_LABEL,
      feeStructure: SchoolData.FEES.map(({ label, amount }) => ({ label, amount })),
      feeTotal: SchoolData.total(),
      terms: SchoolData.TERMS,
      account: { ...SchoolData.ACCOUNT },
      bring: SchoolData.BRING,
      never: "The school never asks for fees to be paid to a personal phone number or another account.",
    };
  }

  /**
   * Verify a parent's admission letter for the fee-check site the parent chose. The two
   * codes arrive as private context and the record goes back the same way: no model sees
   * either.
   *
   * :param check: {admissionNumber, checkCode} from sly_data.
   * :return: {ok, genuine, ..., sly_data: {school_record}} or a refusal.
   */
  static verify(check) {
    const admissionNumber = String(check?.admissionNumber || "").trim().toUpperCase();
    const checkCode = String(check?.checkCode || "").trim().toUpperCase();
    if (!admissionNumber || !checkCode) {
      return { ok: false, reason: "No admission number and letter check code arrived privately. The parent types them on the fee-check site's page." };
    }
    const admission = SchoolData.ADMISSIONS[admissionNumber];
    const genuine = Boolean(admission) && admission.checkCode === checkCode;
    if (!genuine) {
      return {
        ok: true,
        genuine: false,
        year: SchoolData.YEAR,
        sly_data: { school_record: { year: SchoolData.YEAR, genuine: false } },
      };
    }
    return {
      ok: true,
      genuine: true,
      year: SchoolData.YEAR,
      category: SchoolData.CATEGORY_LABEL,
      sly_data: {
        school_record: {
          year: SchoolData.YEAR,
          genuine: true,
          category: SchoolData.CATEGORY,
          feeLines: SchoolData.FEES.map(({ head, amount }) => ({ head, amount })),
          account: { bank: SchoolData.ACCOUNT.bank, number: SchoolData.ACCOUNT.number },
          reportingDate: SchoolData.REPORTING_DATE,
        },
      },
    };
  }
}
