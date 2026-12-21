// The actions Karo Desk shares with other agentic websites through its action bridge.
// When another site's assistant calls the ke_school_fees network, the bridge loads this
// module in a hidden frame on this site's origin. Both actions are read-only and return
// only public rules and arithmetic, so every site may call them. This module loads no
// page code.
import { SharedActions } from "../js/shared-actions.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.shared(SharedActions.checkFeeStructure()));
    actions.register(BridgeActions.shared(SharedActions.rules()));
  }

  /**
   * Share a page action under the same name and input, so the network's instructions fit
   * both.
   *
   * :param definition: The action's definition.
   * :return: The shared definition.
   */
  static shared(definition) {
    return {
      ...definition,
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
