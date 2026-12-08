import { facilityStore, INSTRUMENTS, quoteInstrumentSlot } from "./data";

interface ActionRegistry {
  register(def: Record<string, unknown>): void;
}

const INSTRUMENT_IDS = INSTRUMENTS.map((i) => i.id);

export function registerActions(actions: ActionRegistry): void {
  actions.register({
    name: "get_facility_catalog",
    description:
      "Read Helios Core Facility's shared instruments, max BSL ratings, academic and external hourly rates, setup fees, required certifications, and open time slots. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => facilityStore.getCatalogState(),
  });

  actions.register({
    name: "check_slot_quote",
    description:
      "Deterministically check BSL compatibility and compute the exact USD quote (hourly rate + setup fee) for an instrument, slot, duration in hours, and rate tier. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["instrumentId", "hours"],
      properties: {
        instrumentId: { type: "string", enum: INSTRUMENT_IDS, description: "Instrument id from get_facility_catalog." },
        slot: { type: "string", description: "Optional open slot string; defaults to the earliest open slot." },
        hours: { type: "integer", minimum: 1, maximum: 12, description: "Number of hours requested." },
        rateTier: { type: "string", enum: ["academic", "external"], description: "Billing tier; defaults to academic." },
        requiredBsl: { type: "integer", minimum: 1, maximum: 3, description: "Experiment BSL level (1, 2, or 3)." },
      },
    },
    execute: (args: {
      instrumentId: string;
      slot?: string;
      hours: number;
      rateTier?: "academic" | "external";
      requiredBsl?: number;
    }) => quoteInstrumentSlot(args),
  });

  actions.register({
    name: "reserve_instrument_slot",
    description:
      "Place a demo instrument slot reservation directly on the Helios Core Facility page. Requires researcherName, instrumentId, slot, and hours. The browser prompts for confirmation.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["instrumentId", "slot", "hours", "researcherName"],
      properties: {
        instrumentId: { type: "string", enum: INSTRUMENT_IDS },
        slot: { type: "string" },
        hours: { type: "integer", minimum: 1, maximum: 12 },
        rateTier: { type: "string", enum: ["academic", "external"] },
        requiredBsl: { type: "integer", minimum: 1, maximum: 3 },
        researcherName: { type: "string", maxLength: 80 },
      },
    },
    execute: (args: {
      instrumentId: string;
      slot: string;
      hours: number;
      rateTier?: "academic" | "external";
      requiredBsl?: number;
      researcherName: string;
    }) => facilityStore.reserveSlot(args),
  });
}
