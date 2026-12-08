/**
 * Deterministic sly_data & PII Egress Firewall.
 * Ensures unpublished hypotheses, grant IDs, PI emails, and secret budget caps
 * never leave the researcher's browser tab to any partner origin.
 */

export interface SlyVault {
  hypothesis: string;
  grantId: string;
  budgetCapUsd: number;
  piEmail: string;
}

export interface EgressCheckResult {
  allowed: boolean;
  blockedReasons: string[];
  sanitizedText: string;
}

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const GRANT_RE = /\b(?:NIH|NSF|ERC|GRANT|DOE|DARPA)-[A-Z0-9-]{3,}\b/gi;
const BUDGET_RE = /\b(?:budget|cap|ceiling|limit)\s*(?:is|of|:|=)?\s*\$?\d[\d,]*(?:\.\d{2})?\b/gi;

export function scanEgressPayload(text: string, vault?: Partial<SlyVault>): EgressCheckResult {
  const blockedReasons: string[] = [];
  let sanitized = text;

  if (EMAIL_RE.test(text)) {
    blockedReasons.push("Email address detected");
    sanitized = sanitized.replace(EMAIL_RE, "[REDACTED_EMAIL]");
  }
  EMAIL_RE.lastIndex = 0;

  if (GRANT_RE.test(text)) {
    blockedReasons.push("Grant identifier detected");
    sanitized = sanitized.replace(GRANT_RE, "[REDACTED_GRANT]");
  }
  GRANT_RE.lastIndex = 0;

  if (BUDGET_RE.test(text)) {
    blockedReasons.push("Private budget cap detected");
    sanitized = sanitized.replace(BUDGET_RE, "[REDACTED_BUDGET]");
  }
  BUDGET_RE.lastIndex = 0;

  if (vault?.grantId && vault.grantId.trim().length >= 3) {
    const escaped = vault.grantId.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, "gi");
    if (re.test(text)) {
      blockedReasons.push("Exact sly_data grant ID matched");
      sanitized = sanitized.replace(re, "[REDACTED_GRANT]");
    }
  }

  if (vault?.piEmail && vault.piEmail.trim().length >= 5) {
    const escaped = vault.piEmail.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, "gi");
    if (re.test(text)) {
      blockedReasons.push("Exact sly_data PI email matched");
      sanitized = sanitized.replace(re, "[REDACTED_EMAIL]");
    }
  }

  if (vault?.hypothesis && vault.hypothesis.trim().length >= 12) {
    const snippet = vault.hypothesis.trim().slice(0, 32).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(snippet, "gi");
    if (re.test(text)) {
      blockedReasons.push("Unpublished hypothesis text matched");
      sanitized = sanitized.replace(re, "[REDACTED_HYPOTHESIS]");
    }
  }

  return {
    allowed: blockedReasons.length === 0,
    blockedReasons,
    sanitizedText: sanitized,
  };
}
