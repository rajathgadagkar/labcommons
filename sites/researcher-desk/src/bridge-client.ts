/**
 * Real cross-origin Open Agentic Web Action Bridge client + SHA-256 manifest pinning
 * + interactive Consent Card for Zero-Key federated execution.
 */

import { sha256Hex } from "../../../packages/shared/src/crypto";

export interface PeerPinReport {
  name: string;
  origin: string;
  networkName: string;
  bridgeUrl: string;
  liveCorsOk: boolean;
  networkSha256?: string;
  pinStatus: "PINNED_FIRST_SEEN" | "PIN_VERIFIED" | "DRIFT_DETECTED" | "UNREACHABLE";
}

interface RuntimeBridgeClient {
  connect(popup?: boolean, signal?: AbortSignal): Promise<void>;
  request(type: string, payload?: Record<string, unknown>): Promise<unknown>;
  dispose(): void;
}

async function createBridgeClient(bridgeUrl: string, brand: string): Promise<RuntimeBridgeClient> {
  const siteBase = new URL("./", document.baseURI).href;
  const transportUrl = new URL("runtime/action-transport.js", siteBase).href;
  const mod = await import(/* @vite-ignore */ transportUrl);
  return new mod.ActionBridgeClient(bridgeUrl, brand) as RuntimeBridgeClient;
}

export async function probeAndPinPeer(name: string, origin: string, expectedNetwork: string): Promise<PeerPinReport> {
  const bridgeUrl = `${origin}/bridge/action-bridge.html`;
  try {
    const manifestRes = await fetch(`${origin}/agent-manifest.json`, { mode: "cors" });
    if (!manifestRes.ok) {
      return { name, origin, networkName: expectedNetwork, bridgeUrl, liveCorsOk: false, pinStatus: "UNREACHABLE" };
    }
    const manifest = await manifestRes.json();
    const netEntry = manifest?.networks?.[0];
    const networkName = String(netEntry?.name ?? expectedNetwork);
    const hoconRel = String(netEntry?.hocon ?? `./${networkName}.network.json`).replace(/^\.\//, "");

    const netRes = await fetch(`${origin}/${hoconRel}`, { mode: "cors" });
    if (!netRes.ok) {
      return { name, origin, networkName, bridgeUrl, liveCorsOk: false, pinStatus: "UNREACHABLE" };
    }
    const netText = await netRes.text();
    const networkSha256 = await sha256Hex(netText);

    const pinKey = `labcommons_pin::${origin}::${networkName}`;
    let pinStatus: PeerPinReport["pinStatus"] = "PINNED_FIRST_SEEN";
    try {
      const existing = localStorage.getItem(pinKey);
      if (!existing) {
        localStorage.setItem(pinKey, networkSha256);
        pinStatus = "PINNED_FIRST_SEEN";
      } else if (existing === networkSha256) {
        pinStatus = "PIN_VERIFIED";
      } else {
        pinStatus = "DRIFT_DETECTED";
      }
    } catch {
      pinStatus = "PINNED_FIRST_SEEN";
    }

    return {
      name,
      origin,
      networkName,
      bridgeUrl,
      liveCorsOk: true,
      networkSha256,
      pinStatus,
    };
  } catch {
    return { name, origin, networkName: expectedNetwork, bridgeUrl, liveCorsOk: false, pinStatus: "UNREACHABLE" };
  }
}

export async function callRemoteBridgeAction<T = Record<string, unknown>>(params: {
  bridgeUrl: string;
  brand: string;
  actionName: string;
  args: Record<string, unknown>;
  popup?: boolean;
}): Promise<T> {
  const client = await createBridgeClient(params.bridgeUrl, params.brand);
  try {
    await client.connect(Boolean(params.popup));
    const requestId = `lc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const result = await client.request("execute", {
      name: params.actionName,
      args: params.args,
      requestId,
    });
    return result as T;
  } finally {
    client.dispose();
  }
}

export function requestFederationConsent(params: {
  peers: PeerPinReport[];
  facilityPayload: string;
  stockroomPayload: string;
  pubchemQuery?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "lc-dialog";

    const peerRows = params.peers
      .map(
        (p) => `
        <div style="padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-alt);margin-bottom:8px">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap">
            <strong>${p.name}</strong>
            <span class="badge ${p.pinStatus === "DRIFT_DETECTED" ? "badge-danger" : p.liveCorsOk ? "badge-ok" : "badge-warn"}">
              ${p.pinStatus.replaceAll("_", " ")}
            </span>
          </div>
          <div class="mono muted" style="font-size:0.78rem;margin-top:2px">${p.origin}</div>
          ${p.networkSha256 ? `<div class="mono muted" style="font-size:0.72rem;word-break:break-all">SHA-256 Pin: ${p.networkSha256.slice(0, 24)}…</div>` : ""}
        </div>`
      )
      .join("");

    dialog.innerHTML = `
      <h2 tabindex="-1">Consent Card — Cross-Origin Action Bridge</h2>
      <p class="muted" style="margin-top:0">
        Allow LabCommons to execute live cross-origin read actions over <code>MessageChannel</code> on these independent peer origins?
        Your <code>sly_data</code> (hypothesis, grant ID, PI email, budget cap) is <strong>not included</strong>.
      </p>
      ${peerRows}
      <div style="background:#0f172a;color:#e2e8f0;padding:10px 12px;border-radius:8px;font-family:var(--font-mono);font-size:0.78rem">
        <div>&rarr; Helios Core: ${params.facilityPayload}</div>
        <div>&rarr; Vanguard EHS: ${params.stockroomPayload}</div>
        ${params.pubchemQuery ? `<div>&rarr; Vanguard PubChem: lookup_pubchem_hazard("${params.pubchemQuery}")</div>` : ""}
      </div>
      <div class="lc-dialog-actions">
        <button type="button" id="cc-decline" class="btn btn-secondary">Decline</button>
        <button type="button" id="cc-allow" class="btn btn-primary">Allow Live Bridge Calls</button>
      </div>
    `;

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      resolve(ok);
    };

    dialog.querySelector("#cc-decline")?.addEventListener("click", () => finish(false));
    dialog.querySelector("#cc-allow")?.addEventListener("click", () => finish(true));
    dialog.addEventListener("cancel", () => finish(false));

    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector<HTMLElement>("h2")?.focus();
  });
}
