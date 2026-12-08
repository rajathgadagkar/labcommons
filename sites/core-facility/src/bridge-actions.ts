import { createReceipt, makeReference } from "../../../packages/shared/src/crypto";
import { facilityStore, INSTRUMENTS, quoteInstrumentSlot } from "./data";

interface ActionRegistry {
  register(def: Record<string, unknown>): void;
}

const INSTRUMENT_IDS = INSTRUMENTS.map((i) => i.id);

// Allowed exact origins for cross-origin write windows (updated by scripts/configure-origins.mjs for production).
const WRITE_CALLERS = ["https://labcommons.rajathgadagkar.workers.dev"];

export function registerActions(actions: ActionRegistry): void {
  actions.register({
    name: "get_facility_catalog",
    description:
      "Read Helios Core Facility's public shared instruments, max BSL ratings, hourly rates, setup fees, certifications, and open slots. Public read-only bridge action.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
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
      "Deterministically check BSL compatibility and compute the exact USD quote for an instrument slot. Public read-only bridge action.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["instrumentId", "hours"],
      properties: {
        instrumentId: { type: "string", enum: INSTRUMENT_IDS },
        slot: { type: "string" },
        hours: { type: "integer", minimum: 1, maximum: 12 },
        rateTier: { type: "string", enum: ["academic", "external"] },
        requiredBsl: { type: "integer", minimum: 1, maximum: 3 },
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
    name: "reserve_slot_window",
    description:
      "Open Helios Core Facility's own confirmation window so the visitor can privately enter their name and confirm a demo instrument reservation. Never ask the visitor for their name or email in chat.",
    effect: "irreversible",
    availability: "bridge",
    callerOrigins: WRITE_CALLERS,
    confirmsInWindow: true,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["instrumentId", "hours"],
      properties: {
        instrumentId: { type: "string", enum: INSTRUMENT_IDS },
        slot: { type: "string" },
        hours: { type: "integer", minimum: 1, maximum: 12 },
        rateTier: { type: "string", enum: ["academic", "external"] },
        requiredBsl: { type: "integer", minimum: 1, maximum: 3 },
      },
    },
    execute: (
      args: {
        instrumentId: string;
        slot?: string;
        hours: number;
        rateTier?: "academic" | "external";
        requiredBsl?: number;
      },
      context?: { callerOrigin?: string }
    ) => {
      const quote = quoteInstrumentSlot(args);
      if (!quote.ok || !quote.instrumentName || !quote.slot || !quote.totalUsd) {
        return { ok: false, reason: quote.reason || "Invalid slot request." };
      }
      return new Promise((resolve) => {
        document.title = "Confirm Slot — Helios Core Facility";
        document.body.innerHTML = "";
        document.body.style.cssText =
          "margin:0;font-family:Inter,-apple-system,sans-serif;background:#f6f8fb;color:#0f172a;padding:24px;";

        const card = document.createElement("div");
        card.style.cssText =
          "max-width:520px;margin:0 auto;background:#fff;border:1px solid #dbe3ee;border-radius:12px;padding:24px;box-shadow:0 8px 24px rgba(15,23,42,0.08);";
        card.innerHTML = `
          <div style="font-size:0.78rem;font-weight:700;color:#0f766e;text-transform:uppercase;letter-spacing:0.05em">Helios Core Facility &bull; Origin-Isolated Booking Window</div>
          <h1 style="margin:6px 0 8px;font-size:1.35rem">Confirm Demo Instrument Reservation</h1>
          <p style="margin:0 0 16px;color:#475569;font-size:0.9rem">
            Requested via <strong>${context?.callerOrigin || "partner site"}</strong>. Your name stays on Helios Core Facility's origin and is never returned to the calling agent.
          </p>
          <div style="background:#f0f4f9;border-radius:8px;padding:12px 14px;font-size:0.88rem;margin-bottom:16px">
            <div><strong>Instrument:</strong> ${quote.instrumentName}</div>
            <div><strong>Slot:</strong> ${quote.slot} (${quote.hours} hours)</div>
            <div><strong>Total Quote:</strong> $${quote.totalUsd} USD (${quote.rateTier})</div>
            <div><strong>Required Cert:</strong> ${quote.certificationRequired}</div>
          </div>
          <form id="bridge-book-form" style="display:grid;gap:12px">
            <label style="display:grid;gap:4px;font-size:0.84rem;font-weight:600">
              Researcher Name (kept private on this origin)
              <input id="bw-name" type="text" required placeholder="Dr. Maya Lin" style="padding:9px 12px;border:1px solid #b8c6d9;border-radius:8px;font:inherit"/>
            </label>
            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:6px">
              <button type="button" id="bw-cancel" style="padding:9px 14px;border-radius:8px;border:1px solid #b8c6d9;background:#fff;cursor:pointer;font-weight:600">Cancel</button>
              <button type="submit" style="padding:9px 16px;border-radius:8px;border:none;background:#0f766e;color:#fff;cursor:pointer;font-weight:600">Confirm Demo Booking</button>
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
          finish({ ok: false, reason: "Visitor cancelled the reservation in Helios Core Facility's window." });
        });

        card.querySelector("#bridge-book-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const nameInput = card.querySelector<HTMLInputElement>("#bw-name");
          if (!nameInput || !nameInput.value.trim()) return;
          const reference = makeReference("HCF");
          const receipt = await createReceipt({
            kind: "instrument_reservation",
            issuer: "Helios Core Facility",
            origin: window.location.origin,
            reference,
            issuedAt: new Date().toISOString(),
            summary: {
              instrumentId: quote.instrumentId,
              instrumentName: quote.instrumentName!,
              slot: quote.slot!,
              hours: quote.hours!,
              totalUsd: quote.totalUsd!,
            },
          });
          // Notice: researcher name is intentionally NOT returned to the calling agent.
          finish({
            ok: true,
            reference,
            instrumentId: quote.instrumentId,
            instrumentName: quote.instrumentName,
            slot: quote.slot,
            hours: quote.hours,
            totalUsd: quote.totalUsd,
            sha256: receipt.sha256,
          });
        });
      });
    },
  });
}
