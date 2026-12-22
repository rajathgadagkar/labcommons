/**
 * Web Crypto SHA-256 + ECDSA P-256 cryptographic receipt signing & verification.
 * Zero external dependencies; runs 100% in browser and Node 22+.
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
  ecdsaP256Signature?: string;
  publicKeyJwk?: JsonWebKey;
}

let cachedKeyPair: CryptoKeyPair | null = null;

async function getSigningKeyPair(): Promise<CryptoKeyPair> {
  if (cachedKeyPair) return cachedKeyPair;
  cachedKeyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  return cachedKeyPair;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function canonicalStringify(value: unknown): string {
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
  const kp = await getSigningKeyPair();
  const sigBuf = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    kp.privateKey,
    new TextEncoder().encode(canonical)
  );
  const publicKeyJwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  return {
    payload,
    sha256,
    ecdsaP256Signature: bytesToBase64(new Uint8Array(sigBuf)),
    publicKeyJwk,
  };
}

export async function verifyReceipt(
  receipt: SignedReceipt
): Promise<{ valid: boolean; hashValid: boolean; signatureValid: boolean; expected: string; actual: string }> {
  const canonical = canonicalStringify(receipt.payload);
  const actual = await sha256Hex(canonical);
  const hashValid = actual === receipt.sha256;

  let signatureValid = true;
  if (receipt.ecdsaP256Signature && receipt.publicKeyJwk) {
    try {
      const pubKey = await crypto.subtle.importKey(
        "jwk",
        receipt.publicKeyJwk,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"]
      );
      const sigBytes = base64ToBytes(receipt.ecdsaP256Signature);
      signatureValid = await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        pubKey,
        sigBytes.buffer as ArrayBuffer,
        new TextEncoder().encode(canonical)
      );
    } catch {
      signatureValid = false;
    }
  }

  return {
    valid: hashValid && signatureValid,
    hashValid,
    signatureValid,
    expected: receipt.sha256,
    actual,
  };
}

export function makeReference(prefix: string): string {
  const year = new Date().getFullYear();
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${year}-${rand}`;
}
