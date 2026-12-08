import { createReceipt, makeReference, type SignedReceipt } from "../../../packages/shared/src/crypto";

export interface Instrument {
  id: string;
  name: string;
  category: "Imaging" | "Compute" | "Molecular" | "Analytical";
  maxBsl: 1 | 2;
  academicRateUsd: number;
  externalRateUsd: number;
  setupFeeUsd: number;
  certificationRequired: string;
  location: string;
  openSlots: string[];
}

export interface SlotQuote {
  ok: boolean;
  reason?: string;
  instrumentId: string;
  instrumentName?: string;
  slot?: string;
  hours?: number;
  rateTier?: "academic" | "external";
  hourlyRateUsd?: number;
  setupFeeUsd?: number;
  totalUsd?: number;
  maxBsl?: number;
  bslCompatible?: boolean;
  certificationRequired?: string;
}

export interface ReservationRecord {
  reference: string;
  instrumentId: string;
  instrumentName: string;
  slot: string;
  hours: number;
  rateTier: "academic" | "external";
  totalUsd: number;
  researcherName: string;
  createdAt: string;
  receipt: SignedReceipt;
}

export const INSTRUMENTS: Instrument[] = [
  {
    id: "confocal-lsm980",
    name: "Zeiss LSM 980 Airyscan Confocal Microscope",
    category: "Imaging",
    maxBsl: 2,
    academicRateUsd: 65,
    externalRateUsd: 140,
    setupFeeUsd: 25,
    certificationRequired: "Confocal Optics Level 1",
    location: "Biomedical Sciences Wing, Room B214",
    openSlots: ["2026-12-10 09:00", "2026-12-10 14:00", "2026-12-11 10:00", "2026-12-12 13:00"],
  },
  {
    id: "cryo-em-titan",
    name: "Thermo Fisher Titan Krios Cryo-EM",
    category: "Imaging",
    maxBsl: 1,
    academicRateUsd: 180,
    externalRateUsd: 390,
    setupFeeUsd: 120,
    certificationRequired: "Cryo-EM Grid Prep & Operator Badge",
    location: "Structural Biology Annex, Bay 1",
    openSlots: ["2026-12-11 08:00", "2026-12-13 08:00"],
  },
  {
    id: "gpu-h100-node",
    name: "8x NVIDIA H100 SXM5 Compute Node",
    category: "Compute",
    maxBsl: 1,
    academicRateUsd: 32,
    externalRateUsd: 88,
    setupFeeUsd: 0,
    certificationRequired: "HPC Slurm Orientation",
    location: "Research Computing Center, Rack C4",
    openSlots: ["2026-12-10 00:00", "2026-12-10 12:00", "2026-12-11 00:00", "2026-12-12 06:00"],
  },
  {
    id: "qpcr-quantstudio",
    name: "QuantStudio 7 Pro Real-Time qPCR Bay",
    category: "Molecular",
    maxBsl: 2,
    academicRateUsd: 28,
    externalRateUsd: 65,
    setupFeeUsd: 15,
    certificationRequired: "BSL-2 Wet Lab Safety",
    location: "Genomics Core, Room G108",
    openSlots: ["2026-12-10 10:00", "2026-12-10 15:00", "2026-12-11 11:00", "2026-12-12 09:00"],
  },
  {
    id: "mass-spec-orbitrap",
    name: "Orbitrap Exploris 480 Mass Spectrometer",
    category: "Analytical",
    maxBsl: 1,
    academicRateUsd: 95,
    externalRateUsd: 210,
    setupFeeUsd: 45,
    certificationRequired: "Proteomics Sample Prep",
    location: "Chemistry Building, Room 302",
    openSlots: ["2026-12-11 13:00", "2026-12-12 10:00"],
  },
  {
    id: "flow-cytometer-aria",
    name: "BD FACSAria Fusion Cell Sorter",
    category: "Imaging",
    maxBsl: 2,
    academicRateUsd: 85,
    externalRateUsd: 175,
    setupFeeUsd: 35,
    certificationRequired: "BSL-2 Aerosol Containment Sorting",
    location: "Immunology Core, Room I112",
    openSlots: ["2026-12-10 13:00", "2026-12-11 09:00", "2026-12-12 14:00"],
  },
];

export function quoteInstrumentSlot(params: {
  instrumentId: string;
  slot?: string;
  hours: number;
  rateTier?: "academic" | "external";
  requiredBsl?: number;
}): SlotQuote {
  const inst = INSTRUMENTS.find((i) => i.id === params.instrumentId);
  if (!inst) {
    return { ok: false, instrumentId: params.instrumentId, reason: `Unknown instrument id "${params.instrumentId}".` };
  }
  const hours = Math.floor(Number(params.hours));
  if (!Number.isFinite(hours) || hours < 1 || hours > 12) {
    return { ok: false, instrumentId: inst.id, reason: "Hours must be an integer between 1 and 12." };
  }
  const slot = params.slot || inst.openSlots[0];
  if (!inst.openSlots.includes(slot)) {
    return {
      ok: false,
      instrumentId: inst.id,
      reason: `Slot "${slot}" is not available on ${inst.name}. Open slots: ${inst.openSlots.join(", ")}.`,
    };
  }
  const rateTier = params.rateTier === "external" ? "external" : "academic";
  const reqBsl = Number(params.requiredBsl ?? 1);
  const bslCompatible = reqBsl <= inst.maxBsl;
  const hourlyRateUsd = rateTier === "external" ? inst.externalRateUsd : inst.academicRateUsd;
  const totalUsd = inst.setupFeeUsd + hourlyRateUsd * hours;

  return {
    ok: bslCompatible,
    reason: bslCompatible
      ? undefined
      : `${inst.name} is rated up to BSL-${inst.maxBsl}, which cannot host a BSL-${reqBsl} experiment.`,
    instrumentId: inst.id,
    instrumentName: inst.name,
    slot,
    hours,
    rateTier,
    hourlyRateUsd,
    setupFeeUsd: inst.setupFeeUsd,
    totalUsd,
    maxBsl: inst.maxBsl,
    bslCompatible,
    certificationRequired: inst.certificationRequired,
  };
}

class FacilityStore {
  version = 1;
  reservations: ReservationRecord[] = [];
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
      facilityName: "Helios Core Facility",
      version: this.version,
      currency: "USD",
      operatingHours: "Mon-Sat 07:00-22:00 (Compute 24/7)",
      instruments: INSTRUMENTS,
      reservationCount: this.reservations.length,
    };
  }

  async reserveSlot(params: {
    instrumentId: string;
    slot: string;
    hours: number;
    rateTier?: "academic" | "external";
    requiredBsl?: number;
    researcherName: string;
  }): Promise<{ ok: boolean; reason?: string; reservation?: ReservationRecord }> {
    const name = (params.researcherName || "").trim();
    if (!name) {
      return { ok: false, reason: "Researcher name is required to record a demo reservation." };
    }
    const quote = quoteInstrumentSlot(params);
    if (!quote.ok || !quote.instrumentName || !quote.slot || !quote.totalUsd) {
      return { ok: false, reason: quote.reason || "Invalid slot quote." };
    }
    const reference = makeReference("HCF");
    const createdAt = new Date().toISOString();
    const origin = typeof window !== "undefined" ? window.location.origin : "https://labcommons-facility.rajathgadagkar.workers.dev";
    const receipt = await createReceipt({
      kind: "instrument_reservation",
      issuer: "Helios Core Facility",
      origin,
      reference,
      issuedAt: createdAt,
      summary: {
        instrumentId: quote.instrumentId,
        instrumentName: quote.instrumentName,
        slot: quote.slot,
        hours: quote.hours!,
        rateTier: quote.rateTier!,
        totalUsd: quote.totalUsd,
      },
    });
    const record: ReservationRecord = {
      reference,
      instrumentId: quote.instrumentId,
      instrumentName: quote.instrumentName,
      slot: quote.slot,
      hours: quote.hours!,
      rateTier: quote.rateTier!,
      totalUsd: quote.totalUsd,
      researcherName: name,
      createdAt,
      receipt,
    };
    this.reservations.unshift(record);
    this.version += 1;
    this.notify();
    return { ok: true, reservation: record };
  }
}

export const facilityStore = new FacilityStore();
