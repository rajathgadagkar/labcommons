import "../../../packages/shared/src/styles/base.css";
import { mountAssistant } from "../../../packages/shared/src/assistant-mount";
import { facilityStore, INSTRUMENTS, quoteInstrumentSlot } from "./data";

function renderCatalog() {
  const tbody = document.querySelector<HTMLTableSectionElement>("#catalog-tbody");
  if (!tbody) return;
  tbody.innerHTML = "";
  for (const inst of INSTRUMENTS) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>
        <strong>${inst.name}</strong><br/>
        <span class="muted">${inst.location} &bull; Cert: ${inst.certificationRequired}</span>
      </td>
      <td><span class="badge">${inst.category}</span></td>
      <td><span class="badge ${inst.maxBsl === 2 ? "badge-warn" : "badge-ok"}">BSL-${inst.maxBsl}</span></td>
      <td class="mono">$${inst.academicRateUsd}/hr<br/><span class="muted">Ext: $${inst.externalRateUsd}/hr</span></td>
      <td class="mono">$${inst.setupFeeUsd}</td>
      <td class="mono">${inst.openSlots.slice(0, 2).join("<br/>")}${inst.openSlots.length > 2 ? `<br/><span class="muted">+${inst.openSlots.length - 2} more</span>` : ""}</td>
      <td><button type="button" class="btn btn-secondary btn-sm" data-pick="${inst.id}">Quote</button></td>
    `;
    tbody.append(tr);
  }
  tbody.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sel = document.querySelector<HTMLSelectElement>("#inst-select");
      if (sel && btn.dataset.pick) {
        sel.value = btn.dataset.pick;
        populateSlots();
        updateQuotePreview();
        sel.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  });
}

function populateInstruments() {
  const sel = document.querySelector<HTMLSelectElement>("#inst-select");
  if (!sel) return;
  sel.innerHTML = INSTRUMENTS.map((i) => `<option value="${i.id}">${i.name} (Max BSL-${i.maxBsl})</option>`).join("");
}

function populateSlots() {
  const instSel = document.querySelector<HTMLSelectElement>("#inst-select");
  const slotSel = document.querySelector<HTMLSelectElement>("#slot-select");
  if (!instSel || !slotSel) return;
  const inst = INSTRUMENTS.find((i) => i.id === instSel.value) ?? INSTRUMENTS[0];
  slotSel.innerHTML = inst.openSlots.map((s) => `<option value="${s}">${s}</option>`).join("");
}

function currentFormValues() {
  const instId = document.querySelector<HTMLSelectElement>("#inst-select")?.value ?? INSTRUMENTS[0].id;
  const slot = document.querySelector<HTMLSelectElement>("#slot-select")?.value ?? "";
  const hours = Number(document.querySelector<HTMLInputElement>("#hours-input")?.value ?? 3);
  const rateTier = (document.querySelector<HTMLSelectElement>("#tier-select")?.value ?? "academic") as "academic" | "external";
  const requiredBsl = Number(document.querySelector<HTMLSelectElement>("#bsl-select")?.value ?? 1);
  const researcherName = document.querySelector<HTMLInputElement>("#researcher-name")?.value ?? "";
  return { instrumentId: instId, slot, hours, rateTier, requiredBsl, researcherName };
}

function updateQuotePreview() {
  const preview = document.querySelector<HTMLElement>("#quote-preview");
  if (!preview) return;
  const v = currentFormValues();
  const q = quoteInstrumentSlot(v);
  if (!q.ok) {
    preview.innerHTML = `<span class="badge badge-danger">BLOCKED</span> <strong>${q.reason}</strong>`;
    return;
  }
  preview.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
      <div>
        <span class="badge badge-ok">BSL-${v.requiredBsl} COMPATIBLE</span>
        <strong>${q.instrumentName}</strong>
      </div>
      <div class="mono" style="font-size:1.05rem;font-weight:700">Total: $${q.totalUsd} USD</div>
    </div>
    <div class="muted" style="margin-top:6px">
      ${q.hours} hr &times; $${q.hourlyRateUsd}/hr (${q.rateTier}) + $${q.setupFeeUsd} setup &bull; Slot: ${q.slot} &bull; Cert: ${q.certificationRequired}
    </div>
  `;
}

function renderReservations() {
  const container = document.querySelector<HTMLElement>("#reservations-list");
  if (!container) return;
  if (facilityStore.reservations.length === 0) {
    container.innerHTML = `<div class="muted">No demo reservations placed yet in this tab.</div>`;
    return;
  }
  container.innerHTML = facilityStore.reservations
    .map(
      (r) => `
      <div class="receipt-box">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong>${r.reference}</strong>
          <span class="badge badge-ok">$${r.totalUsd} USD (${r.rateTier})</span>
        </div>
        <div style="margin-top:4px">${r.instrumentName} &bull; ${r.slot} (${r.hours}h)</div>
        <div class="muted">Researcher: ${r.researcherName}</div>
        <div class="mono muted" style="margin-top:6px;word-break:break-all">SHA-256: ${r.receipt.sha256}</div>
      </div>`
    )
    .join("");
}

function init() {
  document.documentElement.style.setProperty("--accent", "#0f766e");
  document.documentElement.style.setProperty("--accent-soft", "#ccfbf1");
  document.documentElement.style.setProperty("--accent-ink", "#115e59");

  renderCatalog();
  populateInstruments();
  populateSlots();
  updateQuotePreview();
  renderReservations();

  document.querySelector("#inst-select")?.addEventListener("change", () => {
    populateSlots();
    updateQuotePreview();
  });
  ["#slot-select", "#hours-input", "#tier-select", "#bsl-select"].forEach((sel) => {
    document.querySelector(sel)?.addEventListener("change", updateQuotePreview);
    document.querySelector(sel)?.addEventListener("input", updateQuotePreview);
  });

  document.querySelector<HTMLFormElement>("#quote-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = currentFormValues();
    const res = await facilityStore.reserveSlot(v);
    if (!res.ok) {
      alert(res.reason || "Could not place demo reservation.");
    }
  });

  facilityStore.subscribe(renderReservations);

  mountAssistant({
    greeting:
      "I am the Helios Core Facility coordinator. Ask me about our shared instruments, BSL room ratings, open slots, or hourly quotes, or ask me to place a demo reservation.",
    dialogs: {
      reserve_instrument_slot: {
        title: "Confirm demo instrument reservation?",
        sentence: "This records an in-browser demo reservation at Helios Core Facility with a SHA-256 receipt. No real equipment is booked or billed.",
        confirm: "Confirm demo reservation",
        decline: "Cancel",
      },
    },
    reviewDetails: (action, args) => {
      if (action !== "reserve_instrument_slot") return {};
      const q = quoteInstrumentSlot({
        instrumentId: String(args.instrumentId ?? ""),
        slot: String(args.slot ?? ""),
        hours: Number(args.hours ?? 1),
        rateTier: (args.rateTier === "external" ? "external" : "academic"),
        requiredBsl: Number(args.requiredBsl ?? 1),
      });
      if (!q.ok) return { refusal: q.reason || "Slot quote invalid." };
      return {
        Instrument: q.instrumentName || String(args.instrumentId),
        Slot: `${q.slot} (${q.hours} hours)`,
        "Estimated Total": `$${q.totalUsd} USD (${q.rateTier})`,
        Researcher: String(args.researcherName ?? ""),
      };
    },
  });
}

init();
