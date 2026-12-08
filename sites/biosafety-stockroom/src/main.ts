import "../../../packages/shared/src/styles/base.css";
import { mountAssistant } from "../../../packages/shared/src/assistant-mount";
import { REAGENTS, stockroomStore, verifyBiosafetyClearance } from "./data";

function renderReagents() {
  const tbody = document.querySelector<HTMLTableSectionElement>("#reagent-tbody");
  if (!tbody) return;
  tbody.innerHTML = REAGENTS.map(
    (r) => `
    <tr>
      <td>
        <strong>${r.name}</strong><br/>
        <span class="mono muted">${r.sku}</span>
      </td>
      <td><span class="badge ${r.requiredBsl === 2 ? "badge-warn" : "badge-ok"}">BSL-${r.requiredBsl}</span></td>
      <td class="mono">${r.storageTemp}</td>
      <td class="mono">$${r.unitPriceUsd}</td>
      <td class="mono">${r.inStockUnits} units</td>
      <td>
        <div>${r.hazards.join("; ")}</div>
        <div class="muted" style="margin-top:2px">PPE: ${r.requiredPpe.join(", ")}</div>
      </td>
    </tr>`
  ).join("");
}

function renderCheckboxes() {
  const box = document.querySelector<HTMLElement>("#reagent-checkboxes");
  if (!box) return;
  box.innerHTML = REAGENTS.map(
    (r, idx) => `
    <label style="display:flex;align-items:center;gap:8px;font-weight:500;font-size:0.88rem">
      <input type="checkbox" name="sku" value="${r.sku}" ${idx === 0 || idx === 2 ? "checked" : ""} />
      <span><strong>${r.name}</strong> <span class="muted">(BSL-${r.requiredBsl} &bull; $${r.unitPriceUsd})</span></span>
    </label>`
  ).join("");
}

function selectedSkus(): string[] {
  return Array.from(document.querySelectorAll<HTMLInputElement>('input[name="sku"]:checked')).map((el) => el.value);
}

function updateClearancePreview() {
  const preview = document.querySelector<HTMLElement>("#clearance-preview");
  if (!preview) return;
  const skus = selectedSkus();
  const facilityMaxBsl = Number(document.querySelector<HTMLSelectElement>("#facility-bsl-select")?.value ?? 2);
  const verdict = verifyBiosafetyClearance({ skus, facilityMaxBsl });
  const badgeClass =
    verdict.status === "APPROVED" ? "badge-ok" : verdict.status === "CONDITIONAL" ? "badge-warn" : "badge-danger";

  preview.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <div><span class="badge ${badgeClass}">${verdict.status}</span> <strong>Max Required: BSL-${verdict.maxRequiredBsl}</strong></div>
      <div class="mono" style="font-weight:700">Reagent Total: $${verdict.totalReagentCostUsd} USD</div>
    </div>
    <ul style="margin:8px 0 6px 18px;padding:0;font-size:0.85rem">
      ${verdict.reasons.map((r) => `<li>${r}</li>`).join("")}
    </ul>
    ${
      verdict.requiredControls.length > 0
        ? `<div class="muted"><strong>Mandatory Controls:</strong> ${verdict.requiredControls.join(" &bull; ")}</div>`
        : ""
    }
    ${
      verdict.citations.length > 0
        ? `<div class="muted" style="margin-top:4px"><strong>Citations:</strong> ${verdict.citations.join("; ")}</div>`
        : ""
    }
  `;
}

function renderHolds() {
  const list = document.querySelector<HTMLElement>("#holds-list");
  if (!list) return;
  if (stockroomStore.holds.length === 0) {
    list.innerHTML = `<div class="muted">No demo reagent holds placed yet in this tab.</div>`;
    return;
  }
  list.innerHTML = stockroomStore.holds
    .map(
      (h) => `
      <div class="receipt-box">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong>${h.reference}</strong>
          <span class="badge badge-ok">${h.status} &bull; $${h.totalUsd} USD</span>
        </div>
        <div class="mono" style="margin-top:4px">SKUs: ${h.skus.join(", ")}</div>
        <div class="muted">Researcher: ${h.researcherName}</div>
        <div class="mono muted" style="margin-top:6px;word-break:break-all">SHA-256: ${h.receipt.sha256}</div>
      </div>`
    )
    .join("");
}

function init() {
  document.documentElement.style.setProperty("--accent", "#b45309");
  document.documentElement.style.setProperty("--accent-soft", "#fef3c7");
  document.documentElement.style.setProperty("--accent-ink", "#78350f");

  renderReagents();
  renderCheckboxes();
  updateClearancePreview();
  renderHolds();

  document.querySelector("#reagent-checkboxes")?.addEventListener("change", updateClearancePreview);
  document.querySelector("#facility-bsl-select")?.addEventListener("change", updateClearancePreview);

  document.querySelector<HTMLFormElement>("#clearance-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const skus = selectedSkus();
    const facilityMaxBsl = Number(document.querySelector<HTMLSelectElement>("#facility-bsl-select")?.value ?? 2);
    const researcherName = document.querySelector<HTMLInputElement>("#hold-researcher")?.value ?? "";
    const res = await stockroomStore.placeHold({ skus, facilityMaxBsl, researcherName });
    if (!res.ok) {
      alert(res.reason || "Clearance blocked or missing researcher name.");
    }
  });

  stockroomStore.subscribe(renderHolds);

  mountAssistant({
    greeting:
      "I am the Vanguard BioStock & EHS officer. Ask me about campus reagent availability, run deterministic BSL & chemical incompatibility checks, or place a demo reagent hold.",
    dialogs: {
      request_reagent_hold: {
        title: "Confirm demo reagent hold?",
        sentence: "This places an in-browser demo stockroom hold with a SHA-256 EHS receipt. No real chemicals are dispensed.",
        confirm: "Confirm demo hold",
        decline: "Cancel",
      },
    },
    reviewDetails: (action, args) => {
      if (action !== "request_reagent_hold") return {};
      const skus = Array.isArray(args.skus) ? args.skus.map(String) : [];
      const facilityMaxBsl = Number(args.facilityMaxBsl ?? 2);
      const verdict = verifyBiosafetyClearance({ skus, facilityMaxBsl });
      if (!verdict.ok) return { refusal: verdict.reasons.join(" ") };
      return {
        Reagents: skus.join(", "),
        "EHS Verdict": verdict.status,
        "Total Cost": `$${verdict.totalReagentCostUsd} USD`,
        Researcher: String(args.researcherName ?? ""),
      };
    },
  });
}

init();
