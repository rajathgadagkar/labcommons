/**
 * @labcommons/sly-egress-guard — Zero-dependency drop-in egress firewall & SHA-256 receipt verifier
 * for any Open Agentic Website (MVP Profile 0.3+).
 *
 * Usage (2 lines):
 *   import { wrapConsentWithEgressGuard } from "./sly-egress-guard.mjs";
 *   wrapConsentWithEgressGuard(booted.engine, () => ({ grantId: "NIH-R01-123", piEmail: "me@lab.edu" }));
 */

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const GRANT_RE = /\b(?:NIH|NSF|ERC|GRANT|DOE|DARPA)-[A-Z0-9-]{3,}\b/gi;
const BUDGET_RE = /\b(?:budget|cap|ceiling|limit)\s*(?:is|of|:|=)?\s*\$?\d[\d,]*(?:\.\d{2})?\b/gi;

export function scanEgressPayload(text, vault = {}) {
  const blockedReasons = [];
  let sanitized = String(text ?? "");

  if (EMAIL_RE.test(sanitized)) {
    blockedReasons.push("Email address detected");
    sanitized = sanitized.replace(EMAIL_RE, "[REDACTED_EMAIL]");
  }
  EMAIL_RE.lastIndex = 0;

  if (GRANT_RE.test(sanitized)) {
    blockedReasons.push("Grant identifier detected");
    sanitized = sanitized.replace(GRANT_RE, "[REDACTED_GRANT]");
  }
  GRANT_RE.lastIndex = 0;

  if (BUDGET_RE.test(sanitized)) {
    blockedReasons.push("Private budget cap detected");
    sanitized = sanitized.replace(BUDGET_RE, "[REDACTED_BUDGET]");
  }
  BUDGET_RE.lastIndex = 0;

  for (const [label, secret] of [
    ["Exact sly_data grant ID matched", vault.grantId],
    ["Exact sly_data PI email matched", vault.piEmail],
    ["Unpublished hypothesis text matched", vault.hypothesis ? String(vault.hypothesis).slice(0, 32) : ""],
  ]) {
    const trimmed = String(secret ?? "").trim();
    if (trimmed.length >= 4) {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(escaped, "gi");
      if (re.test(sanitized)) {
        blockedReasons.push(label);
        sanitized = sanitized.replace(re, "[REDACTED_SLY_DATA]");
      }
    }
  }

  return {
    allowed: blockedReasons.length === 0,
    blockedReasons,
    sanitizedText: sanitized,
  };
}

/**
 * Wraps an Open Agentic Web runtime engine's `onConsent` hook so any partner call
 * containing private `sly_data` is automatically declined before leaving the tab.
 */
export function wrapConsentWithEgressGuard(engine, getVault, onBlocked) {
  const previous = engine.onConsent;
  engine.onConsent = async (info) => {
    const vault = typeof getVault === "function" ? getVault() : {};
    const check = scanEgressPayload(info?.request ?? "", vault);
    if (!check.allowed) {
      onBlocked?.(info, check);
      return "decline";
    }
    return previous ? previous(info) : "decline";
  };
  return engine;
}

function canonicalStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalStringify).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalStringify(value[k])).join(",") + "}";
}

export async function sha256Hex(input) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(input)));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifySignedReceipt(receipt) {
  const actual = await sha256Hex(canonicalStringify(receipt.payload));
  return { valid: actual === receipt.sha256, expected: receipt.sha256, actual };
}
