// Made-up families and letters for the demo. Every school, bank, person and number here is
// fictional; the two banks are marked "(fictional)" wherever they appear.

export class SampleData {
  static FAMILIES = [
    {
      id: "achieng",
      title: "Achieng · Category A boarding, extra levies",
      story: "Achieng was placed in Grade 10 at Tausi Ridge Senior School, a fictional Category A boarding school. Her mother got the admission letter, then a fee structure forwarded in a parents' WhatsApp group that asks for KES 65,254 a year and gives an account to pay into.",
      school: { site: "tausi", name: "", category: "boarding_a" },
      codes: { admissionNumber: "TRS/G10/27/0417", checkCode: "TR-K7Q4" },
      lines: [
        { head: "bes", amount: 30385, words: "Boarding Equipment & Stores (B.E.S)" },
        { head: "ewc", amount: 9000, words: "Electricity, Water & Conservancy" },
        { head: "pe", amount: 8500, words: "Personal Emoluments (BOM staff)" },
        { head: "admin", amount: 2871, words: "Administration" },
        { head: "mi", amount: 2000, words: "R.M.I" },
        { head: "activity", amount: 798, words: "Activity" },
        { head: "remedial", amount: 4000, words: "Remedial classes" },
        { head: "development", amount: 5000, words: "Development levy" },
        { head: "tuition", amount: 1500, words: "Lab & exam fee" },
        { head: "motivation", amount: 1200, words: "Motivation & prize-giving" },
      ],
      payment: { bank: "Mfano Bank (fictional)", account: "0100 2266 7713" },
      items: [
        { id: "mattress", label: "Mattress (2.5 ft by 6 ft)", price: 2800, owned: false, note: "" },
        { id: "box", label: "Metal box with a padlock", price: 3500, owned: false, note: "" },
        { id: "blankets", label: "Two blankets", price: 1800, owned: false, note: "" },
        { id: "sheets", label: "Two bed sheets and a pillow", price: 1400, owned: false, note: "" },
        { id: "uniform", label: "School uniform, two sets", price: 6500, owned: false, note: "Parents provide uniforms (Ministry guidelines). Ask whether you may buy them from any shop." },
        { id: "shoes", label: "Black school shoes", price: 2500, owned: false, note: "" },
        { id: "toiletries", label: "Bucket, basin and toiletries", price: 1500, owned: false, note: "" },
        { id: "calculator", label: "Scientific calculator", price: 1200, owned: true, note: "" },
      ],
      fare: 1200,
    },
    {
      id: "baraka",
      title: "Baraka · day school",
      story: "Baraka was placed in Grade 10 at Pembe Tatu Day Senior School, a fictional day school with no agentic site. His father's letter asks for KES 16,000 a year.",
      school: { site: "other", name: "Pembe Tatu Day Senior School (fictional)", category: "day" },
      codes: { admissionNumber: "", checkCode: "" },
      lines: [
        { head: "lunch", amount: 9000, words: "Lunch programme" },
        { head: "activity", amount: 1000, words: "Activity fee" },
        { head: "development", amount: 3000, words: "Development levy" },
        { head: "remedial", amount: 2000, words: "Remedial / holiday tuition" },
        { head: "admission", amount: 1000, words: "Admission fee" },
      ],
      payment: { bank: "", account: "" },
      items: [
        { id: "uniform", label: "School uniform, two sets", price: 5200, owned: false, note: "Parents provide uniforms (Ministry guidelines). Ask whether you may buy them from any shop." },
        { id: "shoes", label: "Black school shoes", price: 2200, owned: false, note: "" },
        { id: "bag", label: "School bag", price: 1200, owned: true, note: "" },
        { id: "lunchbox", label: "Lunch box and flask", price: 900, owned: false, note: "" },
      ],
      fare: 0,
    },
  ];
}
