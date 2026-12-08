/**
 * Web Crypto SHA-256 hash-chained receipt utilities.
 * Zero external dependencies; runs 100% in the browser.
 */

export interface LabReceiptPayload {
  kind: "experiment_plan" | "instrument_reservation" | "reagent_hold";
  issuer: string;
  origin: string;
  reference: string;
  issuedAt: string;
  summary: Record<string, string | number | boolean | string[]>;
  partnerRefs?: string[];
  prevHash?: string;
}

export interface SignedReceipt {
  payload: LabReceiptPayload;
  sha256: string;
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalStringify).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalStringify(obj[k])).join(",") + "}";
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function createReceipt(payload: LabReceiptPayload): Promise<SignedReceipt> {
  const canonical = canonicalStringify(payload);
  const sha256 = await sha256Hex(canonical);
  return { payload, sha256 };
}

export async function verifyReceipt(receipt: SignedReceipt): Promise<{ valid: boolean; expected: string; actual: string }> {
  const canonical = canonicalStringify(receipt.payload);
  const actual = await sha256Hex(canonical);
  return {
    valid: actual === receipt.sha256,
    expected: receipt.sha256,
    actual,
  };
}

export function makeReference(prefix: string): string {
  const year = new Date().getFullYear();
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${year}-${rand}`;
}
