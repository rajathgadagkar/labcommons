import "../../../packages/shared/src/styles/base.css";
import { mountAssistant } from "../../../packages/shared/src/assistant-mount";
import { verifyReceipt, type SignedReceipt } from "../../../packages/shared/src/crypto";
import { scanEgressPayload } from "../../../packages/shared/src/egress-guard";
import {
  deskStore,
  EXPERIMENT_PRESETS,
  FALLBACK_INSTRUMENT_RATES,
  FALLBACK_REAGENT_CATALOG,
  PEER_ORIGINS,
  type FederatedPlanState,
} from "./data";

function syncVaultFromDom() {
  deskStore.vault = {
    hypothesis: document.querySelector<HTMLTextAreaElement>("#sly-hypothesis")?.value ?? "",
    grantId: document.querySelector<HTMLInputElement>("#sly-grant")?.value ?? "",
    budgetCapUsd: Number(document.querySelector<HTMLInputElement>("#sly-budget")?.value ?? 450),
    piEmail: document.querySelector<HTMLInputElement>("#sly-email")?.value ?? "",
  };
}

function populatePresets() {
  const sel = document.querySelector<HTMLSelectElement>("#preset-select");
  if (!sel) return;
  sel.innerHTML = EXPERIMENT_PRESETS.map((p) => `<option value="${p.id}">${p.title}</option>`).join("");
  sel.addEventListener("change", () => {
    const preset = EXPERIMENT_PRESETS.find((p) => p.id === sel.value);
    if (!preset) return;
    const inst = document.querySelector<HTMLSelectElement>("#plan-instrument");
    const hrs = document.querySelector<HTMLInputElement>("#plan-hours");
    const rgs = document.querySelector<HTMLInputElement>("#plan-reagents");
    if (inst) inst.value = preset.instrumentId;
    if (hrs) hrs.value = String(preset.hours);
    if (rgs) rgs.value = preset.reagents.join(", ");
  });
}

async function probePeerOrigin(name: string, origin: string): Promise<{ name: string; origin: string; liveCorsOk: boolean; networkName?: string }> {
  try {
    const res = await fetch(`${origin}/agent-manifest.json`, { mode: "cors" });
    if (!res.ok) return { name, origin, liveCorsOk: false };
    const manifest = await res.json();
    const networkName = manifest?.networks?.[0]?.name;
    return { name, origin, liveCorsOk: true, networkName };
  } catch {
    return { name, origin, liveCorsOk: false };
  }
}

async function runZeroKeyFederatedCheck() {
  syncVaultFromDom();
  const instrumentId = document.querySelector<HTMLSelectElement>("#plan-instrument")?.value ?? "confocal-lsm980";
  const hours = Math.max(1, Math.min(12, Number(document.querySelector<HTMLInputElement>("#plan-hours")?.value ?? 3)));
  const reagents = (document.querySelector<HTMLInputElement>("#plan-reagents")?.value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // Build coarse scientific request and pass through deterministic egress firewall
  const outboundFacilityReq = `Quote ${hours}h academic slot on ${instrumentId}`;
  const outboundStockReq = `Verify biosafety clearance for [${reagents.join(", ")}]`;
  const egress1 = scanEgressPayload(outboundFacilityReq, deskStore.vault);
  const egress2 = scanEgressPayload(outboundStockReq, deskStore.vault);

  const traceEl = document.querySelector<HTMLUListElement>("#federation-trace");
  const summaryEl = document.querySelector<HTMLElement>("#federation-summary");
  const sealBtn = document.querySelector<HTMLButtonElement>("#seal-receipt-btn");
  if (!traceEl || !summaryEl) return;

  summaryEl.innerHTML = `<span class="badge">Running cross-origin CORS probes &amp; deterministic verification...</span>`;
  traceEl.innerHTML = "";

  const [peerFacility, peerStockroom] = await Promise.all([
    probePeerOrigin("Helios Core Facility", PEER_ORIGINS.facility),
    probePeerOrigin("Vanguard BioStock & EHS", PEER_ORIGINS.stockroom),
  ]);

  const inst = FALLBACK_INSTRUMENT_RATES[instrumentId] ?? FALLBACK_INSTRUMENT_RATES["confocal-lsm980"];
  const facilityQuoteUsd = inst.setupFeeUsd + inst.academicRateUsd * hours;

  let reagentCostUsd = 0;
  let maxReqBsl = 1;
  const reasons: string[] = [];
  for (const sku of reagents) {
    const r = FALLBACK_REAGENT_CATALOG[sku];
    if (!r) {
      reasons.push(`Unknown reagent SKU "${sku}".`);
      continue;
    }
    reagentCostUsd += r.unitPriceUsd;
    if (r.requiredBsl > maxReqBsl) maxReqBsl = r.requiredBsl;
  }

  let blocked = reasons.length > 0;
  if (maxReqBsl > inst.maxBsl) {
    blocked = true;
    reasons.push(
      `BSL mismatch: reagents require BSL-${maxReqBsl}, but ${inst.name} is rated up to BSL-${inst.maxBsl}.`
    );
  }
  if (reagents.includes("trizol-reagent") && reagents.includes("lentiviral-pkg-mix")) {
    blocked = true;
    reasons.push(
      "CRITICAL CHEMICAL INCOMPATIBILITY: TRIzol (guanidine thiocyanate) + Lentiviral 10% bleach traps generate toxic cyanogen/chloramine gas."
    );
  }

  const bslStatus: FederatedPlanState["bslStatus"] = blocked
    ? "BLOCKED"
    : reagents.includes("trizol-reagent") || reagents.includes("lentiviral-pkg-mix") || reagents.includes("liquid-n2-dewar")
      ? "CONDITIONAL"
      : "APPROVED";

  if (!blocked && reasons.length === 0) {
    reasons.push(`All ${reagents.length} reagents cleared for ${inst.name} (BSL-${inst.maxBsl}).`);
  }

  const combinedCostUsd = facilityQuoteUsd + reagentCostUsd;
  const budgetAudit = deskStore.checkLocalBudget(combinedCostUsd);

  // Update Live SVG Federation Topology Map
  const setSvgText = (id: string, text: string, color: string) => {
    const el = document.querySelector<SVGTextElement>(`#${id}`);
    if (el) {
      el.textContent = text;
      el.setAttribute("fill", color);
    }
  };
  const setSvgStroke = (id: string, color: string) => {
    const el = document.querySelector<SVGElement>(`#${id}`);
    if (el) el.setAttribute("stroke", color);
  };

  setSvgText("svg-sly-status", egress1.allowed && egress2.allowed ? "0 LEAKS (ISOLATED)" : "EGRESS BLOCKED", "#047857");
  setSvgText(
    "svg-budget-status",
    budgetAudit.withinBudget ? `WITHIN CAP ($${combinedCostUsd})` : `OVER CAP ($${combinedCostUsd})`,
    budgetAudit.withinBudget ? "#047857" : "#b91c1c"
  );
  setSvgText(
    "svg-facility-status",
    `${peerFacility.liveCorsOk ? "LIVE CORS OK" : "FALLBACK"} • $${facilityQuoteUsd} USD (BSL-${inst.maxBsl})`,
    peerFacility.liveCorsOk ? "#047857" : "#b45309"
  );
  setSvgStroke("svg-edge-facility", peerFacility.liveCorsOk ? "#047857" : "#b45309");

  const stockColor = bslStatus === "BLOCKED" ? "#b91c1c" : bslStatus === "CONDITIONAL" ? "#b45309" : "#047857";
  setSvgText(
    "svg-stock-status",
    `${bslStatus} • $${reagentCostUsd} USD (${peerStockroom.liveCorsOk ? "LIVE CORS OK" : "FALLBACK"})`,
    stockColor
  );
  setSvgStroke("svg-edge-stock", stockColor);
  setSvgStroke("svg-stock-box", stockColor);

  const plan: FederatedPlanState = {
    instrumentId,
    hours,
    reagents,
    facilityQuoteUsd,
    reagentCostUsd,
    combinedCostUsd,
    bslStatus,
    withinBudget: budgetAudit.withinBudget,
    reasons,
    peersVerified: [peerFacility, peerStockroom],
  };
  deskStore.currentPlan = plan;

  const overallBadge =
    bslStatus === "BLOCKED"
      ? `<span class="badge badge-danger">EHS BLOCKED</span>`
      : !budgetAudit.withinBudget
        ? `<span class="badge badge-warn">OVER PRIVATE BUDGET CAP</span>`
        : `<span class="badge badge-ok">CLEARED &amp; WITHIN BUDGET</span>`;

  summaryEl.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div>${overallBadge} <strong>${inst.name}</strong> (${hours}h) + ${reagents.length} reagents</div>
      <div class="mono" style="font-size:1.05rem;font-weight:700">Combined: $${combinedCostUsd} USD</div>
    </div>
    <div class="muted" style="margin-top:6px">${reasons.join(" ")}</div>
  `;

  const steps = [
    {
      title: "Step 1 — Local Egress Firewall (sly_data isolation)",
      badge: egress1.allowed && egress2.allowed ? "badge-ok" : "badge-danger",
      label: egress1.allowed && egress2.allowed ? "0 PII / 0 Grant Leaks" : "Blocked",
      detail: `Sanitized peer queries: "${egress1.sanitizedText}" & "${egress2.sanitizedText}". Grant ID (${deskStore.vault.grantId ? "redacted" : "none"}), PI email, hypothesis, and budget cap stayed strictly in browser memory.`,
    },
    {
      title: `Step 2 — Helios Core Facility (${peerFacility.origin})`,
      badge: peerFacility.liveCorsOk ? "badge-ok" : "badge-warn",
      label: peerFacility.liveCorsOk ? `Live CORS OK (${peerFacility.networkName})` : "Offline Fallback",
      detail: `${inst.name} (Max BSL-${inst.maxBsl}): ${hours}h × $${inst.academicRateUsd}/hr + $${inst.setupFeeUsd} setup = $${facilityQuoteUsd} USD.`,
    },
    {
      title: `Step 3 — Vanguard BioStock & EHS (${peerStockroom.origin})`,
      badge: bslStatus === "BLOCKED" ? "badge-danger" : bslStatus === "CONDITIONAL" ? "badge-warn" : "badge-ok",
      label: `${bslStatus} (${peerStockroom.liveCorsOk ? "Live CORS OK" : "Offline Fallback"})`,
      detail: `Reagents (${reagents.join(", ")}): $${reagentCostUsd} USD. ${reasons.join(" ")}`,
    },
    {
      title: "Step 4 — Local Budget Compliance Auditor (sly_data)",
      badge: budgetAudit.withinBudget ? "badge-ok" : "badge-danger",
      label: budgetAudit.headroomBand,
      detail: `Combined $${combinedCostUsd} USD checked locally against private browser cap without revealing cap to partner origins.`,
    },
  ];

  traceEl.innerHTML = steps
    .map(
      (s) => `
      <li class="trace-item">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <strong>${s.title}</strong>
          <span class="badge ${s.badge}">${s.label}</span>
        </div>
        <div class="muted" style="margin-top:4px">${s.detail}</div>
      </li>`
    )
    .join("");

  if (sealBtn) {
    sealBtn.disabled = false;
  }
}

function renderReceipt(receipt: SignedReceipt) {
  const container = document.querySelector<HTMLElement>("#receipt-container");
  if (!container) return;
  container.innerHTML = `
    <div class="receipt-box">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <strong>Sealed Experiment Plan Receipt: ${receipt.payload.reference}</strong>
        <span class="badge badge-ok" id="receipt-verify-badge">SHA-256 VERIFIED</span>
      </div>
      <div class="mono muted" style="margin-top:6px;word-break:break-all">Digest: ${receipt.sha256}</div>
      ${receipt.payload.prevHash ? `<div class="mono muted" style="word-break:break-all">Prev Hash: ${receipt.payload.prevHash}</div>` : ""}
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        <button type="button" id="verify-ok-btn" class="btn btn-secondary btn-sm">Re-Verify Integrity</button>
        <button type="button" id="tamper-test-btn" class="btn btn-secondary btn-sm">Simulate 1-Byte Tamper</button>
        <button type="button" id="download-receipt-btn" class="btn btn-secondary btn-sm">Download Receipt JSON</button>
      </div>
    </div>
  `;

  container.querySelector("#download-receipt-btn")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${receipt.payload.reference}.receipt.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  container.querySelector("#verify-ok-btn")?.addEventListener("click", async () => {
    const check = await verifyReceipt(receipt);
    const badge = container.querySelector<HTMLElement>("#receipt-verify-badge");
    if (badge) {
      badge.className = `badge ${check.valid ? "badge-ok" : "badge-danger"}`;
      badge.textContent = check.valid ? "SHA-256 VERIFIED" : "TAMPER DETECTED";
    }
  });

  container.querySelector("#tamper-test-btn")?.addEventListener("click", async () => {
    const tampered: SignedReceipt = {
      ...receipt,
      payload: {
        ...receipt.payload,
        summary: {
          ...receipt.payload.summary,
          combinedCostUsd: Number(receipt.payload.summary.combinedCostUsd) + 1,
        },
      },
    };
    const check = await verifyReceipt(tampered);
    const badge = container.querySelector<HTMLElement>("#receipt-verify-badge");
    if (badge) {
      badge.className = `badge ${check.valid ? "badge-ok" : "badge-danger"}`;
      badge.textContent = check.valid ? "SHA-256 VERIFIED" : "1-BYTE TAMPER DETECTED (HASH MISMATCH)";
    }
  });
}

function init() {
  populatePresets();

  ["#sly-hypothesis", "#sly-grant", "#sly-budget", "#sly-email"].forEach((sel) => {
    document.querySelector(sel)?.addEventListener("input", syncVaultFromDom);
  });

  document.querySelector("#test-egress-btn")?.addEventListener("click", () => {
    syncVaultFromDom();
    const probe = `Book confocal for ${deskStore.vault.piEmail} under ${deskStore.vault.grantId} (budget cap $${deskStore.vault.budgetCapUsd})`;
    const res = scanEgressPayload(probe, deskStore.vault);
    const out = document.querySelector<HTMLElement>("#egress-test-result");
    if (out) {
      out.innerHTML = res.allowed
        ? `<span class="badge badge-ok">Allowed</span>`
        : `<span class="badge badge-danger">BLOCKED (${res.blockedReasons.length} leaks caught)</span> <span class="mono">${res.sanitizedText}</span>`;
    }
  });

  document.querySelector<HTMLFormElement>("#planner-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await runZeroKeyFederatedCheck();
  });

  document.querySelector("#seal-receipt-btn")?.addEventListener("click", async () => {
    if (!deskStore.currentPlan) return;
    const receipt = await deskStore.sealPlanReceipt(deskStore.currentPlan);
    renderReceipt(receipt);
  });

  mountAssistant({
    greeting:
      "Welcome to LabCommons! I coordinate experiments with Helios Core Facility and Vanguard BioStock & EHS across origins after your Consent Card, while keeping your hypothesis, grant ID, and budget cap strictly inside local sly_data.",
    dialogs: {
      seal_experiment_plan: {
        title: "Seal verifiable experiment plan receipt?",
        sentence:
          "This creates a hash-chained Web Crypto SHA-256 receipt in your browser tab summarizing the verified costs and biosafety verdict (with zero sly_data included).",
        confirm: "Seal SHA-256 Receipt",
        decline: "Cancel",
      },
    },
    getVault: () => {
      syncVaultFromDom();
      return deskStore.vault;
    },
    reviewDetails: (action, args) => {
      if (action !== "seal_experiment_plan") return {};
      return {
        Instrument: String(args.instrumentId ?? ""),
        Duration: `${args.hours ?? 1} hours`,
        "Combined Cost": `$${args.combinedCostUsd ?? 0} USD`,
        "Biosafety Status": String(args.bslStatus ?? "APPROVED"),
      };
    },
  });
}

init();
