// Help with fees: official schemes a family can apply to, matched to the family's
// situation, and a letter template with blanks. The letter never holds a name, an
// admission number or an account: the parent fills those in on the page.

const ELIMU_CLOSES = "2026-12-24T17:00:00+03:00";
const ELIMU_ADVERT = "https://jkf.co.ke/images/adverts/MINISTRY_OF_EDUCATION_ELIMU_SCHOLARSHIP_ADVERT_2026.pdf";

const kes = (n) => `KES ${Math.round(Number(n) || 0).toLocaleString("en-KE")}`;

export class Bursaries {
  /** Situations, in the words of the Elimu Scholarship advert of 10 Dec 2026. */
  static SITUATIONS = [
    { id: "points45", label: "Scored 45 points or more in KJSEA 2026" },
    { id: "orphan", label: "The learner is an orphan" },
    { id: "informal_settlement", label: "The family lives in an urban informal settlement" },
    { id: "parent_disability", label: "A parent or guardian lives with a disability" },
    { id: "chronic_illness", label: "The family is affected by HIV/AIDS or another chronic illness" },
    { id: "extreme_poverty", label: "The family is in extreme poverty" },
    { id: "neglect", label: "The learner has suffered neglect or abuse" },
    { id: "special_needs", label: "The learner has special needs or a disability" },
    { id: "cannot_pay_on_time", label: "We can pay, but not all of it by reporting day" },
  ];

  static NEED = ["orphan", "informal_settlement", "parent_disability", "chronic_illness", "extreme_poverty", "neglect", "special_needs"];

  /** The schemes. link is null where no official page was found. */
  static OPTIONS = [
    {
      id: "elimu",
      name: "Elimu Scholarship 2027",
      runBy: "Ministry of Education, through the Jomo Kenyatta Foundation",
      forWhom: "For needy and vulnerable learners joining senior school in 2027 with 45 points or more in KJSEA 2026; learners with special needs or disabilities at any level.",
      how: "It pays school fees, transport, a school kit and pocket money for three years. Forms are free: apply online or at the Sub-County Education Office by 5.00 pm on 24 Dec 2026.",
      link: "https://scholarship.jkf.co.ke",
      linkLabel: "Apply at scholarship.jkf.co.ke",
      source: ELIMU_ADVERT,
      closes: ELIMU_CLOSES,
      letter: false,
    },
    {
      id: "ngcdf",
      name: "NG-CDF bursary",
      runBy: "Your constituency's National Government Constituencies Development Fund committee",
      forWhom: "For needy learners in the constituency.",
      how: "Ask the constituency NG-CDF office for the form and its closing date. A short letter on the family's situation helps.",
      link: "https://ngcdf.go.ke",
      linkLabel: "ngcdf.go.ke",
      letter: true,
    },
    {
      id: "county",
      name: "County bursary",
      runBy: "Your county government",
      forWhom: "For needy learners in the county; each county sets its own rules.",
      how: "Ask your ward administrator's office for the form and its closing date. A short letter on the family's situation helps.",
      link: null,
      linkLabel: "",
      letter: true,
    },
    {
      id: "school",
      name: "Ask the school's Board of Management",
      runBy: "The school",
      forWhom: "For any family that cannot pay everything by reporting day.",
      how: "Write to the principal to ask to pay by instalments, or for a waiver. The Basic Education Bill 2026, signed into law on 9 Dec 2026, says no child shall be barred from school for failing to pay charges.",
      link: null,
      linkLabel: "",
      letter: true,
    },
  ];

  /**
   * Mark which schemes fit the family's situations.
   *
   * :param situations: Situation ids.
   * :param now: The date to check closing dates against.
   * :return: The options with fits, open and why.
   */
  static match(situations = [], now = new Date()) {
    const has = new Set(situations);
    const need = Bursaries.NEED.some((id) => has.has(id));
    return Bursaries.OPTIONS.map((option) => {
      let fits = false;
      if (option.id === "elimu") {
        fits = has.has("special_needs") || (has.has("points45") && need);
      } else if (option.id === "school") {
        fits = has.has("cannot_pay_on_time") || need;
      } else {
        fits = need;
      }
      const open = option.closes ? now < new Date(option.closes) : true;
      const how = open || !option.closes ? option.how : `${option.how} Applications for this intake have closed; watch for the next call.`;
      return { id: option.id, name: option.name, runBy: option.runBy, forWhom: option.forWhom, how, link: option.link, linkLabel: option.linkLabel, letter: option.letter, fits, open };
    });
  }

  /**
   * A letter to one scheme, with blanks for the parent to fill in.
   *
   * :param option: The scheme, from OPTIONS.
   * :param facts: {check, budget, situations} from the desk.
   * :return: The letter text.
   */
  static letter(option, facts = {}) {
    const to = {
      ngcdf: "The Chairperson, NG-CDF Bursary Committee, [constituency]",
      county: "The County Education Bursary Committee, [county]",
      school: "The Principal and the Board of Management, [school]",
    }[option.id] || "[to]";
    const situations = (facts.situations || [])
      .map((id) => Bursaries.SITUATIONS.find((entry) => entry.id === id))
      .filter((entry) => entry && entry.id !== "points45" && entry.id !== "cannot_pay_on_time")
      .map((entry) => entry.label.replace(/^The /, "the ").replace(/^A /, "a ").replace(/^We /, "we "));
    const check = facts.check;
    const budget = facts.budget;
    const ask = option.id === "school"
      ? "I ask the school to let me pay Term 1 fees in instalments of [amount] by [dates], and to let my child report on time."
      : "I ask the committee for a bursary of [amount] towards these fees.";
    const lines = [
      "[Your name]",
      "[Phone number]",
      "[Date]",
      "",
      to,
      "",
      `RE: ${option.id === "school" ? "Fee payment plan" : "Bursary application"} for [learner's name], admission number [admission number], Grade 10, 2027`,
      "",
      `I am the [mother / father / guardian] of [learner's name], who has been placed in Grade 10 at [school] for January 2027.`,
    ];
    if (situations.length) {
      lines.push(`Our situation: ${situations.join("; ")}.`);
    }
    if (check) {
      lines.push(`By the Ministry of Education's fee guidelines for ${check.category.noun}, the most the school may charge is ${kes(check.maxYearly)} a year. The rules support ${kes(check.supportedYearly)} of the fees on the letter, about ${kes(check.term1.supported)} for Term 1.`);
    }
    if (budget) {
      lines.push(`With the items my child needs and the fare, I need ${kes(budget.cashNeeded)} by reporting day, and I can raise [amount].`);
    }
    lines.push(ask, "", "Yours faithfully,", "", "[Signature]", "[Your name] · ID number [ID number]");
    return lines.join("\n");
  }
}
