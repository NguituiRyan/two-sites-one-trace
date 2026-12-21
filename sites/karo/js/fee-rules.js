// The Ministry of Education's fee rules for public senior schools in Kenya, 2027, as Karo
// Desk uses them. Every figure names its source; see research/school-fees-2027.md for how
// each was checked. Plain data with no DOM, so the page, the bridge and the tests share it.

const CIRCULAR_2027 = "https://educationnewshub.co.ke/wp-content/uploads/2026/12/2027-Free-Day-Secondary-Education-FDSE-Guidelines.pdf";
const PRESS_2026 = "https://education.go.ke/sites/default/files/2026-01/Press%20Release%20-%20Reopening%2C%20Grade%2010%20and%20Capitation%20.pdf";
const GAZETTE_2026 = "https://new.kenyalaw.org/akn/ke/officialGazette/2026-02-06/22";
const BILL_2026 = "https://www.parliament.go.ke/sites/default/files/2026-08/THE%20BASIC%20EDUCATION%20BILL%2C2026.pdf";
const PORTAL_DATES = "https://selection-placement.kemis.go.ke/key-dates";
const STAR_2026 = "https://www.the-star.co.ke/news/2026-02-09-education-cs-announces-new-senior-school-fees-structure-for-2026";

const LEVY_NOTE = "Not in the fees gazetted on 6 Feb 2026. The Ministry's 2027 guidelines say no Board of Management shall impose unapproved levies on parents: ask for the written approval before paying.";

export class FeeRules {
  static YEAR = 2027;
  static INTAKE = "Grade 10, January 2027 (the second competency-based cohort, who sat KJSEA in 2026)";
  static INTRO = "From the Ministry of Education's guidelines for 2027 (circular MOE.HQS/3/13/3 of 3 Dec 2026), which set out the fees gazetted on 6 Feb 2026, and the Ministry's statement of 2 Jan 2026. Ask the school or your Sub-County Director of Education about anything you are unsure of.";
  static LEVY_ADVICE = "The Ministry's 2027 guidelines say no Board of Management shall impose unapproved levies: ask the school for the written approval, and pay nothing extra without an official receipt.";

  /**
   * The fee categories. maxYearly is the most a parent pays a year; heads holds the
   * parent's share per vote head, by vote head group (circular of 3 Dec 2026, §3).
   */
  static CATEGORIES = [
    {
      id: "day",
      noun: "a day school",
      label: "Day school",
      boarding: false,
      maxYearly: 0,
      capitation: 22244,
      heads: { mi: 0, activity: 0, bes: 0, ovh: 0 },
      term1Share: 0.5,
      rule: "caps",
    },
    {
      id: "boarding_a",
      noun: "a Category A boarding school",
      label: "Boarding, Category A",
      boarding: true,
      maxYearly: 53554,
      capitation: 22244,
      heads: { mi: 2000, activity: 798, bes: 30385, ovh: 20371 },
      term1Share: 0.5,
      rule: "caps",
    },
    {
      id: "boarding_b",
      noun: "a Category B boarding school",
      label: "Boarding, Category B",
      boarding: true,
      maxYearly: 40535,
      capitation: 22244,
      heads: { mi: 2000, activity: 250, bes: 25385, ovh: 12900 },
      term1Share: 0.5,
      rule: "caps",
    },
    {
      id: "special_needs_boarding",
      noun: "a special-needs boarding school",
      label: "Special-needs boarding",
      boarding: true,
      maxYearly: 12790,
      capitation: 57974,
      heads: { mi: 2000, activity: 0, bes: 10790, ovh: 0 },
      term1Share: 0.5,
      rule: "caps",
    },
  ];

  /**
   * The vote heads a letter may list. kind: "guideline" is in the parents' share and has
   * a cap by group; "not_allowed" is paid by capitation or barred; "levy" is not in the
   * gazetted fees; "parent_cost" is something parents provide themselves, outside the
   * fees. Patterns are tried in order on the letter's wording, lower-cased.
   */
  static VOTE_HEADS = [
    { id: "remedial", label: "Remedial or extra tuition", kind: "levy", patterns: [/remedial|extra (tuition|classes|lessons)|holiday (tuition|classes)|tuition top ?up|coaching/], note: LEVY_NOTE, rule: "levies" },
    { id: "tuition", label: "Tuition (teaching, learning materials and exams)", kind: "not_allowed", patterns: [/tuition|teaching|learning material|\btlm\b|exam|mock|assessment/], note: "Parents pay no tuition: the government pays KES 4,144 a year for it through capitation, and the Basic Education Bill 2026, signed into law on 9 Dec 2026, bars tuition fees in public schools.", rule: "no_tuition" },
    { id: "smasse", label: "SMASSE", kind: "not_allowed", patterns: [/smasse|smase/], note: "Paid by the government's capitation (KES 200 a year); not in the parents' share.", rule: "capitation" },
    { id: "medical", label: "Medical and insurance", kind: "not_allowed", patterns: [/medic|insurance|nhif|shif|health|sick ?bay|dispensary/], note: "Paid by the government's capitation (KES 2,000 a year for medical and insurance); not in the parents' share.", rule: "capitation" },
    { id: "mi", label: "Maintenance and improvement (M&I)", kind: "guideline", group: "mi", patterns: [/maint|improvement|\bm ?& ?i\b|\br ?m ?i\b|repair/], rule: "vote_heads" },
    { id: "activity", label: "Activity", kind: "guideline", group: "activity", patterns: [/activit|games|sports|clubs/], rule: "vote_heads" },
    { id: "bes", label: "Boarding equipment and stores (BES)", kind: "guideline", group: "bes", boardingOnly: true, patterns: [/boarding|\bbes\b|\bb e s\b|stores|equipment|diet|food|meals/], rule: "vote_heads" },
    { id: "ltt", label: "Local transport and travel", kind: "guideline", group: "ovh", patterns: [/local transport|transport (and|&) travel|travel|\bltt\b|\bl t ?& ?t\b/], rule: "vote_heads" },
    { id: "admin", label: "Administration costs", kind: "guideline", group: "ovh", patterns: [/admin/], rule: "vote_heads" },
    { id: "ewc", label: "Electricity, water and conservancy", kind: "guideline", group: "ovh", patterns: [/electric|water|conservancy|\be ?w ?(& ?)?c\b/], rule: "vote_heads" },
    { id: "pe", label: "Personnel emoluments", kind: "guideline", group: "ovh", patterns: [/emolument|\bp ?e\b|personnel|wages|salar|bom teachers?|support staff/], rule: "vote_heads" },
    { id: "internet", label: "Internet connectivity", kind: "guideline", group: "ovh", patterns: [/internet|ict|wi-?fi|connectivity/], rule: "vote_heads" },
    { id: "ovh", label: "Other vote heads", kind: "guideline", group: "ovh", patterns: [/other vote|\bovh\b|operations|operational/], rule: "vote_heads" },
    { id: "development", label: "Development or building levy", kind: "levy", patterns: [/develop|building|construction|project|infrastructure/], note: LEVY_NOTE, rule: "levies" },
    { id: "pta", label: "Parents' association (PA or PTA) levy", kind: "levy", patterns: [/\bpta\b|\bpa\b|parents?'? ?(association|levy)|\bbom levy|board levy/], note: LEVY_NOTE, rule: "levies" },
    { id: "admission", label: "Admission or registration fee", kind: "levy", patterns: [/admission|registration|interview|enrol/], note: "Not in the gazetted fees. Admission to a Grade 10 place comes from the Ministry's placement, and the Basic Education Bill 2026 bars admission tests. Ask for the written approval before paying.", rule: "levies" },
    { id: "motivation", label: "Motivation, prize-giving or trip levy", kind: "levy", patterns: [/motivat|prize|award|trip|tour|excursion|graduation/], note: LEVY_NOTE, rule: "levies" },
    { id: "bus", label: "School bus or vehicle levy", kind: "levy", patterns: [/\bbus\b|vehicle|van/], note: LEVY_NOTE, rule: "levies" },
    { id: "caution", label: "Caution money or deposit", kind: "levy", patterns: [/caution|deposit|refundable/], note: LEVY_NOTE, rule: "levies" },
    { id: "lunch", label: "Lunch programme (day learners)", kind: "parent_cost", patterns: [/lunch|tea|porridge|feeding/], note: "Not a school fee: the Ministry's guidelines say parents provide lunch for day learners. Pay for a school lunch programme only if you choose to join it.", rule: "parents_provide" },
    { id: "uniform", label: "Uniform bought from the school", kind: "parent_cost", patterns: [/uniform|shirt|sweater|blazer|tie\b|shoes/], note: "Not a school fee: parents provide uniforms (Ministry guidelines). Ask whether you may buy them from any shop.", rule: "parents_provide" },
  ];

  /** A charge that matches no vote head. */
  static OTHER_HEAD = { id: "other", label: "Other charge (not a Ministry vote head)", kind: "other", patterns: [], note: "This charge matches none of the Ministry's vote heads. " + "Ask the school what it is for and for the written approval before paying.", rule: "levies" };

  /** Official links the agents may give. */
  static LINKS = {
    placementPortal: "https://selection-placement.kemis.go.ke",
    ministry: "https://education.go.ke",
    elimuScholarship: "https://scholarship.jkf.co.ke",
    ngcdf: "https://ngcdf.go.ke",
    demoSchoolSite: "https://tausi-ridge.vercel.app/",
  };

  /** The rules, as the page lists them and get_fee_rules returns them. */
  static CATALOG = [
    {
      id: "caps",
      title: "Most a parent pays a year",
      value: "Day school: KES 0. Boarding, Category A: KES 53,554. Boarding, Category B: KES 40,535. Special-needs boarding: KES 12,790. All public secondary schools shall strictly adhere to these maximum annual fees.",
      basis: "Fees gazetted on 6 Feb 2026, set out in the Ministry's guidelines for 2027 (circular MOE.HQS/3/13/3, 3 Dec 2026, §3)",
      source: CIRCULAR_2027,
    },
    {
      id: "vote_heads",
      title: "The parents' share, vote head by vote head",
      value: "Category A: maintenance and improvement 2,000, activity 798, boarding equipment and stores 30,385, other vote heads 20,371. Category B: 2,000, 250, 25,385 and 12,900. Special-needs boarding: maintenance and improvement 2,000, boarding equipment and stores 10,790. Day: nothing. Other vote heads cover transport and travel, administration, electricity, water and conservancy, personnel emoluments and internet.",
      basis: "Ministry guidelines for 2027, §3.1–3.4",
      source: CIRCULAR_2027,
    },
    {
      id: "capitation",
      title: "What the government pays",
      value: "KES 22,244 per learner a year (KES 57,974 in special-needs boarding schools): tuition 4,144, maintenance and improvement 5,000, medical and insurance 2,000, activity 1,500, SMASSE 200 and other vote heads 9,400. It is paid 50% in Term 1, 30% in Term 2 and 20% in Term 3.",
      basis: "Ministry guidelines for 2027, §2; Ministry statement of 2 Jan 2026",
      source: CIRCULAR_2027,
    },
    {
      id: "no_tuition",
      title: "No tuition fees",
      value: "Parents pay nothing for tuition, SMASSE, or medical and insurance: the government's capitation pays for them. The Basic Education Bill 2026, signed into law on 9 Dec 2026, bars public schools from charging tuition fees.",
      basis: "Ministry guidelines for 2027, §3; Basic Education Bill 2026 as published",
      source: BILL_2026,
    },
    {
      id: "levies",
      title: "Extra levies",
      value: "No Board of Management shall impose unapproved levies on parents. On 2 Jan 2026 the Cabinet Secretary directed school heads to desist from imposing any extra levies or fees.",
      basis: "Ministry guidelines for 2027, §3; Ministry statement of 2 Jan 2026",
      source: PRESS_2026,
    },
    {
      id: "parents_provide",
      title: "What parents provide",
      value: "Parents provide school uniforms, approved boarding fees, and lunch for day learners. These are not school fees.",
      basis: "Ministry guidelines for 2027, §3.4 (parental responsibilities)",
      source: CIRCULAR_2027,
    },
    {
      id: "accounts",
      title: "Where fees go",
      value: "Schools keep separate official bank accounts, including a boarding account for boarding fees, and issue individual learner receipts. Pay only into the school's official account, and keep the receipt.",
      basis: "Ministry guidelines for 2027, §4",
      source: CIRCULAR_2027,
    },
    {
      id: "term_split",
      title: "Paying by term",
      value: "Fees are usually paid 50% in Term 1, 30% in Term 2 and 20% in Term 3, the same split as the government's capitation.",
      basis: "Capitation split: Ministry guidelines for 2027, §2.2. Parents' split as reported by The Star, 9 Feb 2026",
      source: STAR_2026,
    },
    {
      id: "category_band",
      title: "Category A or B",
      value: "A boarding school charges up to its band's maximum; the clusters C1 to C4 on the placement portal are for choosing schools, not fee bands. Ask the school which band it is in, and check the gazette notice of 6 Feb 2026.",
      basis: "Kenya Gazette, 6 Feb 2026; the band of each school as reported by The Star, 9 Feb 2026",
      source: GAZETTE_2026,
    },
    {
      id: "letters",
      title: "Admission letters",
      value: "Grade 10 admission letters are downloaded from the Ministry's placement portal, printed and certified by the learner's junior school. The portal lists downloading from Wednesday 30 December 2026 (to be confirmed).",
      basis: "Ministry Grade 10 selection and placement portal, key dates",
      source: PORTAL_DATES,
    },
  ];

  /** The category with this id, or undefined. */
  static category(id) {
    return FeeRules.CATEGORIES.find((entry) => entry.id === id);
  }

  /** Every vote head id, with "other". */
  static headIds() {
    return [...FeeRules.VOTE_HEADS.map((head) => head.id), "other"];
  }

  /** The rules for agents and other sites. */
  static publicRules() {
    return {
      year: FeeRules.YEAR,
      intake: FeeRules.INTAKE,
      categories: FeeRules.CATEGORIES.map(({ id, label, boarding, maxYearly, capitation, heads }) => ({ id, label, boarding, maxYearly, capitation, parentShareByGroup: heads })),
      voteHeads: FeeRules.VOTE_HEADS.map(({ id, label, kind, group }) => ({ id, label, kind, group: group || null })),
      rules: FeeRules.CATALOG,
    };
  }
}
