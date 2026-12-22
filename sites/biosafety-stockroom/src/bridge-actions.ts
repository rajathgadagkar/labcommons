import { createReceipt, makeReference } from "../../../packages/shared/src/crypto";
import { REAGENTS, stockroomStore, verifyBiosafetyClearance } from "./data";
import { lookupPubChemHazard } from "./pubchem";

interface ActionRegistry {
  register(def: Record<string, unknown>): void;
}

const REAGENT_SKUS = REAGENTS.map((r) => r.sku);

// Allowed exact origins for cross-origin write windows (updated by scripts/configure-origins.mjs for production).
const WRITE_CALLERS = ["https://labcommons.rajathgadagkar.workers.dev"];

export function registerActions(actions: ActionRegistry): void {
  actions.register({
    name: "get_stockroom_catalog",
    description:
      "Read Vanguard BioStock & EHS public reagent inventory, pricing, BSL levels, hazards, and PPE requirements. Public read-only bridge action.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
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
      "Deterministically verify reagent SKUs against facilityMaxBsl and chemical incompatibility rules. Returns APPROVED, CONDITIONAL, or BLOCKED with exact citations. Public read-only bridge action.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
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
        facilityMaxBsl: { type: "integer", minimum: 1, maximum: 3 },
      },
    },
    execute: (args: { skus: string[]; facilityMaxBsl: number }) => verifyBiosafetyClearance(args),
  });

  actions.register({
    name: "lookup_pubchem_hazard",
    description:
      "Query the live NIH PubChem PUG-REST API for any chemical's molecular properties and GHS hazard statements. Public read-only bridge action.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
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

  actions.register({
    name: "request_hold_window",
    description:
      "Open Vanguard BioStock & EHS's own confirmation window so the visitor can privately enter their name and confirm a demo reagent hold. Never ask for their name or email in chat.",
    effect: "irreversible",
    availability: "bridge",
    callerOrigins: WRITE_CALLERS,
    confirmsInWindow: true,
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
        facilityMaxBsl: { type: "integer", minimum: 1, maximum: 3 },
      },
    },
    execute: (args: { skus: string[]; facilityMaxBsl: number }, context?: { callerOrigin?: string }) => {
      const verdict = verifyBiosafetyClearance(args);
      if (!verdict.ok) {
        return { ok: false, reason: verdict.reasons.join(" ") };
      }
      return new Promise((resolve) => {
        document.title = "Confirm Reagent Hold — Vanguard BioStock & EHS";
        document.body.innerHTML = "";
        document.body.style.cssText =
          "margin:0;font-family:Inter,-apple-system,sans-serif;background:#f6f8fb;color:#0f172a;padding:24px;";

        const card = document.createElement("div");
        card.style.cssText =
          "max-width:520px;margin:0 auto;background:#fff;border:1px solid #dbe3ee;border-radius:12px;padding:24px;box-shadow:0 8px 24px rgba(15,23,42,0.08);";
        card.innerHTML = `
          <div style="font-size:0.78rem;font-weight:700;color:#b45309;text-transform:uppercase;letter-spacing:0.05em">Vanguard BioStock &amp; EHS &bull; Origin-Isolated Hold Window</div>
          <h1 style="margin:6px 0 8px;font-size:1.35rem">Confirm Demo Reagent Hold</h1>
          <p style="margin:0 0 16px;color:#475569;font-size:0.9rem">
            Requested via <strong>${context?.callerOrigin || "partner site"}</strong>. Your name stays on Vanguard BioStock's origin and is never returned to the calling agent.
          </p>
          <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:12px 14px;font-size:0.88rem;margin-bottom:16px">
            <div><strong>Verdict:</strong> ${verdict.status} (BSL-${verdict.maxRequiredBsl})</div>
            <div><strong>Reagents:</strong> ${verdict.items.map((i) => i.name).join(", ")}</div>
            <div><strong>Total Cost:</strong> $${verdict.totalReagentCostUsd} USD</div>
            <div><strong>Controls:</strong> ${verdict.requiredControls.join(", ")}</div>
          </div>
          <form id="bridge-hold-form" style="display:grid;gap:12px">
            <label style="display:grid;gap:4px;font-size:0.84rem;font-weight:600">
              Researcher Name (kept private on this origin)
              <input id="bw-name" type="text" required placeholder="Dr. Maya Lin" style="padding:9px 12px;border:1px solid #b8c6d9;border-radius:8px;font:inherit"/>
            </label>
            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:6px">
              <button type="button" id="bw-cancel" style="padding:9px 14px;border-radius:8px;border:1px solid #b8c6d9;background:#fff;cursor:pointer;font-weight:600">Cancel</button>
              <button type="submit" style="padding:9px 16px;border-radius:8px;border:none;background:#b45309;color:#fff;cursor:pointer;font-weight:600">Confirm Demo Hold</button>
            </div>
          </form>
        `;
        document.body.append(card);

        let done = false;
        const finish = (val: Record<string, unknown>) => {
          if (done) return;
          done = true;
          resolve(val);
        };

        card.querySelector("#bw-cancel")?.addEventListener("click", () => {
          finish({ ok: false, reason: "Visitor cancelled the reagent hold in Vanguard BioStock's window." });
        });

        card.querySelector("#bridge-hold-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const nameInput = card.querySelector<HTMLInputElement>("#bw-name");
          if (!nameInput || !nameInput.value.trim()) return;
          const reference = makeReference("VBS");
          const receipt = await createReceipt({
            kind: "reagent_hold",
            issuer: "Vanguard BioStock & EHS",
            origin: window.location.origin,
            reference,
            issuedAt: new Date().toISOString(),
            summary: {
              skus: args.skus,
              status: verdict.status,
              totalReagentCostUsd: verdict.totalReagentCostUsd,
            },
          });
          finish({
            ok: true,
            reference,
            skus: args.skus,
            status: verdict.status,
            totalReagentCostUsd: verdict.totalReagentCostUsd,
            sha256: receipt.sha256,
          });
        });
      });
    },
  });
}
