// Registers the school site's operations with the agent runtime. agent-manifest.json loads
// this module through "actions.module"; only the names in "actions.agentTools" become
// website_<name> tools. verify_admission is not here: it exists only in the action bridge,
// for the fee-check sites a parent chooses.
import { App } from "./js/app.js";
import { SchoolState } from "./js/school-state.js";

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_school_state",
      description: "Read the school site: the school (a fictional demo), its category, the Grade 10 reporting day, office hours, who is signed in (a sample parent or the sample bursar, never a name), whether the admission letter is shown, the yearly fee structure by vote head and its total, and what the site cannot do. Changes nothing. Call it first in each turn.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.state.summary(),
    });
    actions.register({
      name: "show_admission_letter",
      description: "Show the signed-in parent their child's Grade 10 admission letter on the page, with the admission number and the letter check code. You never see the letter's codes or the learner's name, so never ask for or repeat them. Returns where the letter is, or ok false when the bursar is signed in.",
      effect: "write",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.showLetter(),
    });
    actions.register({
      name: "get_reporting_info",
      description: "Read the public Grade 10 reporting details for 2027: the reporting day, what to bring, the yearly fee structure by vote head, the term split, and the only official payment account. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => SchoolState.reportingInfo(),
    });
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
