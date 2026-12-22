import { REAGENTS, stockroomStore, verifyBiosafetyClearance } from "./data";
import { lookupPubChemHazard } from "./pubchem";

interface ActionRegistry {
  register(def: Record<string, unknown>): void;
}

const REAGENT_SKUS = REAGENTS.map((r) => r.sku);

export function registerActions(actions: ActionRegistry): void {
  actions.register({
    name: "get_stockroom_catalog",
    description:
      "Read Vanguard BioStock & EHS reagent SKUs, unit prices, stock counts, storage temperatures, BSL levels, hazards, and required PPE. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => stockroomStore.getCatalogState(),
  });

  actions.register({
    name: "verify_biosafety_clearance",
    description:
      "Deterministically verify whether a list of reagent SKUs is cleared for a target facilityMaxBsl (1 or 2), checking stock, BSL limits, and critical chemical incompatibilities (such as TRIzol + Lentivirus bleach traps). Returns APPROVED, CONDITIONAL, or BLOCKED with exact citations.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["skus", "facilityMaxBsl"],
      properties: {
        skus: {
          type: "array",
          minItems: 1,
          maxItems: REAGENTS.length,
          items: { type: "string", enum: REAGENT_SKUS },
        },
        facilityMaxBsl: {
          type: "integer",
          minimum: 1,
          maximum: 3,
        },
      },
    },
    execute: (args: { skus: string[]; facilityMaxBsl: number }) => verifyBiosafetyClearance(args),
  });

  actions.register({
    name: "request_reagent_hold",
    description:
      "Place a demo reagent hold on the Vanguard BioStock & EHS page after passing deterministic biosafety clearance. Prompts the browser for confirmation.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["skus", "facilityMaxBsl", "researcherName"],
      properties: {
        skus: {
          type: "array",
          minItems: 1,
          maxItems: REAGENTS.length,
          items: { type: "string", enum: REAGENT_SKUS },
        },
        facilityMaxBsl: { type: "integer", minimum: 1, maximum: 3 },
        researcherName: { type: "string", maxLength: 80 },
      },
    },
    execute: (args: { skus: string[]; facilityMaxBsl: number; researcherName: string }) =>
      stockroomStore.placeHold(args),
  });

  actions.register({
    name: "lookup_pubchem_hazard",
    description:
      "Query the live NIH PubChem PUG-REST API for any chemical name to retrieve its molecular formula, molecular weight, GHS signal word, pictograms, H-code hazard statements, and official PubChem URL. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["chemicalName"],
      properties: {
        chemicalName: { type: "string", minLength: 1, maxLength: 100 },
      },
    },
    execute: (args: { chemicalName: string }) => lookupPubChemHazard(args.chemicalName),
  });
}
