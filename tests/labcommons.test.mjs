import assert from "node:assert/strict";
import test from "node:test";
import { scanEgressPayload, sha256Hex, verifySignedReceipt, wrapConsentWithEgressGuard } from "../packages/sly-egress-guard/sly-egress-guard.mjs";

test("sly_data Egress Firewall blocks emails, grant IDs, budget caps, and unpublished hypotheses", () => {
  const vault = {
    grantId: "NIH-R01-CA298114",
    piEmail: "maya.lin@biomed.edu",
    hypothesis: "Knockout of Novel Kinase X sensitizes glioblastoma organoids",
  };

  const leak = scanEgressPayload(
    "Book confocal for maya.lin@biomed.edu under NIH-R01-CA298114 with budget cap $450 for Knockout of Novel Kinase X sensitizes glioblastoma",
    vault
  );
  assert.equal(leak.allowed, false);
  assert.ok(leak.blockedReasons.length >= 3);
  assert.ok(!leak.sanitizedText.includes("maya.lin@biomed.edu"));
  assert.ok(!leak.sanitizedText.includes("NIH-R01-CA298114"));
  assert.ok(!leak.sanitizedText.includes("$450"));

  const clean = scanEgressPayload("Quote 3h academic slot on confocal-lsm980 for BSL-2 run", vault);
  assert.equal(clean.allowed, true);
  assert.equal(clean.blockedReasons.length, 0);
});

test("wrapConsentWithEgressGuard fail-closes onConsent when a partner call leaks sly_data", async () => {
  let calledOriginal = false;
  let blockedInfo = null;
  const fakeEngine = {
    onConsent: async () => {
      calledOriginal = true;
      return "allow";
    },
  };
  wrapConsentWithEgressGuard(
    fakeEngine,
    () => ({ grantId: "NSF-2026-991" }),
    (info) => {
      blockedInfo = info;
    }
  );

  const declined = await fakeEngine.onConsent({ request: "Check price for NSF-2026-991" });
  assert.equal(declined, "decline");
  assert.equal(calledOriginal, false);
  assert.ok(blockedInfo !== null);

  const allowed = await fakeEngine.onConsent({ request: "Check price for confocal-lsm980 3h" });
  assert.equal(allowed, "allow");
  assert.equal(calledOriginal, true);
});

test("Web Crypto SHA-256 receipt detects 1-byte tampering", async () => {
  const payload = {
    kind: "experiment_plan",
    reference: "LCP-2026-123456",
    summary: { combinedCostUsd: 353, bslStatus: "APPROVED" },
  };
  const canonical = JSON.stringify({
    kind: payload.kind,
    reference: payload.reference,
    summary: { bslStatus: "APPROVED", combinedCostUsd: 353 },
  });
  const receipt = { payload, sha256: await sha256Hex(canonical) };

  const ok = await verifySignedReceipt(receipt);
  assert.equal(ok.valid, true);

  const tampered = {
    ...receipt,
    payload: { ...payload, summary: { ...payload.summary, combinedCostUsd: 354 } },
  };
  const bad = await verifySignedReceipt(tampered);
  assert.equal(bad.valid, false);
  assert.notEqual(bad.expected, bad.actual);
});

test("Live NIH PubChem PUG-REST CORS API returns Chloroform CID 6212 and formula CHCl3", async () => {
  const res = await fetch(
    "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/chloroform/property/MolecularFormula,MolecularWeight,IUPACName/JSON"
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  const prop = data?.PropertyTable?.Properties?.[0];
  assert.equal(prop?.CID, 6212);
  assert.equal(prop?.MolecularFormula, "CHCl3");
});
