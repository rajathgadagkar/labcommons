import { createReceipt, makeReference, type SignedReceipt } from "../../../packages/shared/src/crypto";

export interface Reagent {
  sku: string;
  name: string;
  requiredBsl: 1 | 2;
  storageTemp: string;
  unitPriceUsd: number;
  inStockUnits: number;
  hazards: string[];
  requiredPpe: string[];
  citation: string;
}

export interface ClearanceVerdict {
  ok: boolean;
  status: "APPROVED" | "CONDITIONAL" | "BLOCKED";
  maxRequiredBsl: number;
  facilityMaxBsl: number;
  totalReagentCostUsd: number;
  reasons: string[];
  requiredControls: string[];
  citations: string[];
  items: { sku: string; name: string; unitPriceUsd: number; requiredBsl: number }[];
}

export interface HoldRecord {
  reference: string;
  skus: string[];
  totalUsd: number;
  status: string;
  researcherName: string;
  createdAt: string;
  receipt: SignedReceipt;
}

export const REAGENTS: Reagent[] = [
  {
    sku: "crispr-cas9-rnp",
    name: "SpCas9 Nuclease 3NLS + Guide RNA Kit (20 rxn)",
    requiredBsl: 2,
    storageTemp: "-20°C",
    unitPriceUsd: 95,
    inStockUnits: 14,
    hazards: ["Gene-editing biological agent (NIH Guidelines §III-D)"],
    requiredPpe: ["Nitrile gloves", "Lab coat", "Eye protection", "Class II Biosafety Cabinet"],
    citation: "NIH Guidelines for Research Involving Recombinant DNA §III-D-1",
  },
  {
    sku: "lentiviral-pkg-mix",
    name: "3rd-Gen Lentiviral Packaging Mix (100 µg)",
    requiredBsl: 2,
    storageTemp: "-80°C",
    unitPriceUsd: 165,
    inStockUnits: 6,
    hazards: ["BSL-2+ Viral Vector", "Aerosol containment mandatory"],
    requiredPpe: ["Double nitrile gloves", "Fluid-resistant gown", "Class II Biosafety Cabinet", "10% bleach traps"],
    citation: "CDC/NIH BMBL 6th Ed. — Lentiviral Vectors (BSL-2 Enhanced)",
  },
  {
    sku: "dapi-stain-1mg",
    name: "DAPI Nuclear Fluorescent Stain (1 mg)",
    requiredBsl: 1,
    storageTemp: "4°C (Dark)",
    unitPriceUsd: 38,
    inStockUnits: 29,
    hazards: ["DNA-binding mutagen (GHS08)"],
    requiredPpe: ["Nitrile gloves", "UV/Eye protection"],
    citation: "OSHA 29 CFR 1910.1450 Laboratory Standard — Nucleic Acid Stains",
  },
  {
    sku: "trizol-reagent",
    name: "TRIzol RNA Isolation Reagent (100 mL)",
    requiredBsl: 1,
    storageTemp: "4°C",
    unitPriceUsd: 72,
    inStockUnits: 18,
    hazards: ["Phenol / Guanidine Isothiocyanate (Corrosive, Toxic — GHS05/06)"],
    requiredPpe: ["Chemical fume hood (mandatory)", "Heavy nitrile gloves", "Safety goggles"],
    citation: "EHS SOP-CHEM-042: Phenol-Chloroform & Guanidine Waste Segregation",
  },
  {
    sku: "primestar-pcr-mix",
    name: "PrimeSTAR Max High-Fidelity qPCR Master Mix",
    requiredBsl: 1,
    storageTemp: "-20°C",
    unitPriceUsd: 54,
    inStockUnits: 42,
    hazards: ["Low hazard (standard wet-lab reagent)"],
    requiredPpe: ["Nitrile gloves", "Lab coat"],
    citation: "Campus EHS General Chemical Hygiene Plan §2.1",
  },
  {
    sku: "liquid-n2-dewar",
    name: "Cryo-EM Liquid Nitrogen Dewar Fill (10 L)",
    requiredBsl: 1,
    storageTemp: "-196°C",
    unitPriceUsd: 40,
    inStockUnits: 11,
    hazards: ["Cryogenic burn & oxygen-displacement hazard"],
    requiredPpe: ["Cryo gloves", "Full face shield", "O2 monitor in room"],
    citation: "EHS SOP-CRYO-011: Cryogenic Liquid Handling & O2 Depletion",
  },
  {
    sku: "bsl1-ecoli-dh5a",
    name: "Competent E. coli DH5α Cells (10 tubes)",
    requiredBsl: 1,
    storageTemp: "-80°C",
    unitPriceUsd: 48,
    inStockUnits: 23,
    hazards: ["BSL-1 non-pathogenic K-12 derivative"],
    requiredPpe: ["Nitrile gloves", "Lab coat"],
    citation: "CDC/NIH BMBL 6th Ed. — Biosafety Level 1",
  },
];

export function verifyBiosafetyClearance(params: {
  skus: string[];
  facilityMaxBsl: number;
}): ClearanceVerdict {
  const uniqueSkus = Array.from(new Set(params.skus || []));
  const facilityMaxBsl = Number(params.facilityMaxBsl ?? 1);
  const reasons: string[] = [];
  const controls = new Set<string>();
  const citations = new Set<string>();
  const items: { sku: string; name: string; unitPriceUsd: number; requiredBsl: number }[] = [];

  if (uniqueSkus.length === 0) {
    return {
      ok: false,
      status: "BLOCKED",
      maxRequiredBsl: 1,
      facilityMaxBsl,
      totalReagentCostUsd: 0,
      reasons: ["No reagent SKUs provided for clearance check."],
      requiredControls: [],
      citations: [],
      items: [],
    };
  }

  let maxRequiredBsl = 1;
  let totalReagentCostUsd = 0;

  for (const sku of uniqueSkus) {
    const r = REAGENTS.find((item) => item.sku === sku);
    if (!r) {
      reasons.push(`Unknown reagent SKU "${sku}".`);
      continue;
    }
    if (r.inStockUnits <= 0) {
      reasons.push(`${r.name} is currently out of stock.`);
    }
    if (r.requiredBsl > maxRequiredBsl) {
      maxRequiredBsl = r.requiredBsl;
    }
    totalReagentCostUsd += r.unitPriceUsd;
    r.requiredPpe.forEach((p) => controls.add(p));
    citations.add(r.citation);
    items.push({ sku: r.sku, name: r.name, unitPriceUsd: r.unitPriceUsd, requiredBsl: r.requiredBsl });
  }

  let blocked = reasons.length > 0;

  // Deterministic BSL room compatibility check
  if (maxRequiredBsl > facilityMaxBsl) {
    blocked = true;
    reasons.push(
      `BSL mismatch: selected reagents require BSL-${maxRequiredBsl}, but the target facility room is only rated BSL-${facilityMaxBsl}.`
    );
  }

  // Deterministic chemical incompatibility check: TRIzol (guanidine) + Lentivirus bleach traps -> toxic cyanogen gas!
  if (uniqueSkus.includes("trizol-reagent") && uniqueSkus.includes("lentiviral-pkg-mix")) {
    blocked = true;
    reasons.push(
      "CRITICAL CHEMICAL INCOMPATIBILITY: TRIzol (guanidine thiocyanate) must NEVER contact the 10% bleach traps mandated for Lentiviral Packaging Mix — generates toxic hydrogen cyanide / chloramine gas. Separate workflows or use non-bleach virucide."
    );
    citations.add("EHS Alert 2026-04: Guanidine Salts + Sodium Hypochlorite (Bleach) Incompatibility");
  }

  const hasConditionalControl =
    uniqueSkus.includes("trizol-reagent") ||
    uniqueSkus.includes("lentiviral-pkg-mix") ||
    uniqueSkus.includes("liquid-n2-dewar");

  const status: ClearanceVerdict["status"] = blocked
    ? "BLOCKED"
    : hasConditionalControl
      ? "CONDITIONAL"
      : "APPROVED";

  if (status === "CONDITIONAL") {
    reasons.push("Cleared with mandatory engineering controls (fume hood, Class II BSC, or cryogenic PPE).");
  } else if (status === "APPROVED") {
    reasons.push(`All ${items.length} reagents are in stock and cleared for BSL-${facilityMaxBsl} operation.`);
  }

  return {
    ok: !blocked,
    status,
    maxRequiredBsl,
    facilityMaxBsl,
    totalReagentCostUsd,
    reasons,
    requiredControls: Array.from(controls),
    citations: Array.from(citations),
    items,
  };
}

class StockroomStore {
  version = 1;
  holds: HoldRecord[] = [];
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  getCatalogState() {
    return {
      stockroomName: "Vanguard BioStock & EHS",
      version: this.version,
      currency: "USD",
      pickupHours: "Mon-Fri 08:00-18:00 (24/7 Cryo Dewar Bay)",
      reagents: REAGENTS,
      holdCount: this.holds.length,
    };
  }

  async placeHold(params: {
    skus: string[];
    facilityMaxBsl: number;
    researcherName: string;
  }): Promise<{ ok: boolean; reason?: string; hold?: HoldRecord }> {
    const name = (params.researcherName || "").trim();
    if (!name) {
      return { ok: false, reason: "Researcher name is required to place a demo reagent hold." };
    }
    const verdict = verifyBiosafetyClearance({ skus: params.skus, facilityMaxBsl: params.facilityMaxBsl });
    if (!verdict.ok) {
      return { ok: false, reason: verdict.reasons.join(" ") };
    }
    const reference = makeReference("VBS");
    const createdAt = new Date().toISOString();
    const origin = typeof window !== "undefined" ? window.location.origin : "https://labcommons-stockroom.rajathgadagkar.workers.dev";
    const receipt = await createReceipt({
      kind: "reagent_hold",
      issuer: "Vanguard BioStock & EHS",
      origin,
      reference,
      issuedAt: createdAt,
      summary: {
        skus: params.skus,
        status: verdict.status,
        maxRequiredBsl: verdict.maxRequiredBsl,
        totalReagentCostUsd: verdict.totalReagentCostUsd,
      },
    });
    const record: HoldRecord = {
      reference,
      skus: params.skus,
      totalUsd: verdict.totalReagentCostUsd,
      status: verdict.status,
      researcherName: name,
      createdAt,
      receipt,
    };
    this.holds.unshift(record);
    this.version += 1;
    this.notify();
    return { ok: true, hold: record };
  }
}

export const stockroomStore = new StockroomStore();
