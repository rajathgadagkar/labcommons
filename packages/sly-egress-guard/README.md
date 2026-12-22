# `sly-egress-guard` — Drop-In Privacy Firewall for Open Agentic Websites

A zero-dependency ES module extracted from **LabCommons** that any Open Agentic Website can add in 2 lines to prevent private `sly_data` (emails, grant IDs, budget caps, unpublished notes) from leaking to partner origins over cross-origin agent calls.

## 2-Line Integration

```js
import { wrapConsentWithEgressGuard } from "./sly-egress-guard.mjs";

const { engine } = await boot("#agent-app", { originUrl: "./" });
wrapConsentWithEgressGuard(
  engine,
  () => ({ grantId: "NIH-R01-CA298114", piEmail: "maya@biomed.edu" }),
  (info, check) => console.warn("Blocked sly_data egress:", check.blockedReasons)
);
```

## Exports
- `scanEgressPayload(text, vault)` — deterministic PII/grant/budget/hypothesis scanner & redactor.
- `wrapConsentWithEgressGuard(engine, getVault, onBlocked)` — fail-closed `onConsent` wrapper.
- `verifySignedReceipt(receipt)` — Web Crypto SHA-256 canonical receipt verifier with 1-byte tamper detection.
