// Tausi Ridge Senior School is a fictional demo school. Every name, number and account here
// is made up; the bank is marked "(fictional)" wherever it appears. Its fee structure is
// the Ministry of Education's 2027 Category A boarding structure (circular MOE.HQS/3/13/3
// of 3 Dec 2026), with "other vote heads" split the way a school's letter lists them.

export class SchoolData {
  static NAME = "Tausi Ridge Senior School";
  static YEAR = 2027;
  static CATEGORY = "boarding_a";
  static CATEGORY_LABEL = "Category A boarding";
  static REPORTING_DATE = "2027-01-12";
  static REPORTING_DAY = "Tuesday 12 January 2027, 8.00 am to 4.00 pm";
  static OFFICE_HOURS = "Monday to Friday, 8.00 am to 5.00 pm, at the school office";

  /** What parents pay a year, by vote head. The total is the Ministry's KES 53,554 maximum. */
  static FEES = [
    { head: "bes", short: "BES", label: "Boarding equipment and stores", amount: 30385 },
    { head: "ewc", short: "EWC", label: "Electricity, water and conservancy", amount: 9000 },
    { head: "pe", short: "PE", label: "Personnel emoluments", amount: 8500 },
    { head: "admin", short: "admin", label: "Administration", amount: 2871 },
    { head: "mi", short: "M&I", label: "Maintenance and improvement", amount: 2000 },
    { head: "activity", short: "activity", label: "Activity", amount: 798 },
  ];

  static TERMS = [
    { term: "Term 1", share: 0.5, amount: 26777 },
    { term: "Term 2", share: 0.3, amount: 16066 },
    { term: "Term 3", share: 0.2, amount: 10711 },
  ];

  static ACCOUNT = {
    name: "Tausi Ridge Senior School Boarding Account",
    bank: "Mfano Bank (fictional)",
    branch: "Ridge Road branch",
    number: "0100 2266 1180",
  };

  static BRING = [
    "The admission letter, certified by your junior school",
    "A copy of the birth certificate",
    "Mattress (2.5 ft by 6 ft)",
    "Metal box with a padlock",
    "Two blankets",
    "Two bed sheets and a pillow",
    "School uniform, two sets (from any shop)",
    "Black school shoes",
    "Bucket, basin and toiletries",
    "Scientific calculator",
  ];

  /** Admissions, by admission number. The learners are made up. */
  static ADMISSIONS = {
    "TRS/G10/27/0417": { checkCode: "TR-K7Q4", learner: "Achieng Atieno", pathway: "STEM", dormitory: "Kilimanjaro" },
    "TRS/G10/27/0233": { checkCode: "TR-M2D9", learner: "Wanjiku Njeri", pathway: "Social Sciences", dormitory: "Elgon" },
  };

  /** The admission the sample parent is signed in for. */
  static SIGNED_IN = "TRS/G10/27/0417";

  static total() {
    return SchoolData.FEES.reduce((sum, line) => sum + line.amount, 0);
  }
}
