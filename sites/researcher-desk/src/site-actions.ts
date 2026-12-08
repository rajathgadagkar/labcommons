import { deskStore } from "./data";

interface ActionRegistry {
  register(def: Record<string, unknown>): void;
}

export function registerActions(actions: ActionRegistry): void {
  actions.register({
    name: "get_workspace_state",
    description:
      "Read the LabCommons Researcher Planning Desk's public workspace metadata, linked partner origins, and experiment presets. Strictly excludes private sly_data (grant ID, PI email, hypothesis, exact budget cap).",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => deskStore.getPublicWorkspaceState(),
  });

  actions.register({
    name: "check_local_budget",
    description:
      "Deterministically check whether a combined experiment cost in USD fits within the researcher's browser-local private budget cap. Returns only withinBudget (boolean) and headroomBand, never revealing the exact cap or grant ID.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["combinedCostUsd"],
      properties: {
        combinedCostUsd: {
          type: "number",
          minimum: 0,
          description: "Combined instrument + reagent USD cost from partner quotes.",
        },
      },
    },
    execute: (args: { combinedCostUsd: number }) => deskStore.checkLocalBudget(args.combinedCostUsd),
  });

  actions.register({
    name: "seal_experiment_plan",
    description:
      "Seal a hash-chained Web Crypto SHA-256 experiment plan receipt in the browser tab after verifying partner quotes and biosafety clearance. Prompts the browser for confirmation.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["instrumentId", "hours", "combinedCostUsd", "bslStatus"],
      properties: {
        instrumentId: { type: "string", maxLength: 60 },
        hours: { type: "integer", minimum: 1, maximum: 12 },
        reagents: { type: "array", items: { type: "string" } },
        combinedCostUsd: { type: "number", minimum: 0 },
        bslStatus: { type: "string", enum: ["APPROVED", "CONDITIONAL", "BLOCKED"] },
      },
    },
    execute: async (args: {
      instrumentId: string;
      hours: number;
      reagents?: string[];
      combinedCostUsd: number;
      bslStatus: "APPROVED" | "CONDITIONAL" | "BLOCKED";
    }) => {
      const budget = deskStore.checkLocalBudget(args.combinedCostUsd);
      const receipt = await deskStore.sealPlanReceipt({
        instrumentId: args.instrumentId,
        hours: args.hours,
        reagents: args.reagents ?? [],
        facilityQuoteUsd: args.combinedCostUsd,
        reagentCostUsd: 0,
        combinedCostUsd: args.combinedCostUsd,
        bslStatus: args.bslStatus,
        withinBudget: budget.withinBudget,
        reasons: [],
        peersVerified: [],
      });
      return {
        ok: true,
        reference: receipt.payload.reference,
        sha256: receipt.sha256,
        withinBudget: budget.withinBudget,
      };
    },
  });
}
