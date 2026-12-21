// The two read-only actions that need no page: the page's site actions and the action
// bridge both register these, under the same names and inputs. Nothing here touches the
// DOM, so the bridge frame can load it.
import { FeeCheck } from "./fee-check.js";
import { FeeRules } from "./fee-rules.js";

export class SharedActions {
  static rules() {
    return {
      name: "get_fee_rules",
      description: "Read the Ministry of Education's fee rules for public senior schools in Kenya that the desk uses: the school categories and the most each may charge parents a year, government capitation, the term split, the official vote heads, what schools may not charge or force, levies, and how fees are paid, each with its basis and a source link. Changes nothing. Use it to explain a rule; never quote a figure from memory.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => FeeRules.publicRules(),
    };
  }

  static checkFeeStructure() {
    return {
      name: "check_fee_structure",
      description: "Check a public senior school's yearly fee structure against the Ministry of Education's caps for its category, with Karo Desk's tested code. Give the category id and each fee line's wording as written on the letter with its yearly amount in KES; the code reads the vote head from the wording. A vote head id may be given too. Returns each line's status (ok, over, levy, not_allowed or check) with its rule, the letter total, the maximum for the category, the amount above it, the amount the rules support, Term 1 by the rules and findings. Changes nothing. A missing or unknown category returns ok false with the list of categories.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["category", "lines"],
        properties: {
          category: { type: "string", enum: FeeRules.CATEGORIES.map((entry) => entry.id), description: "The school's category." },
          lines: {
            type: "array",
            minItems: 1,
            maxItems: 24,
            description: "The fee lines, each with its wording (or a vote head id) and its yearly amount.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["amount"],
              properties: {
                wording: { type: "string", maxLength: 120, description: "The line's wording as written on the letter, such as 'Boarding equipment and stores'. The code picks the vote head from it." },
                head: { type: "string", enum: FeeRules.headIds(), description: `Optional vote head id, used when the wording names none: ${FeeRules.VOTE_HEADS.map((entry) => `${entry.id} = ${entry.label}`).join("; ")}; other = a charge not in the list.` },
                amount: { type: "number", minimum: 0, maximum: 10000000, description: "The yearly amount in KES." },
              },
            },
          },
        },
      },
      execute: (args) => FeeCheck.check(args),
    };
  }
}
