/**
 * Shared browser runtime bootstrapper for LabCommons Open Agentic Websites.
 * Loads the official Open Agentic Web runtime from ./runtime/index.js unchanged,
 * wires accessible confirmation dialogs for irreversible actions, and integrates
 * optional egress-guard inspection on cross-origin consent cards.
 */

import { scanEgressPayload, type SlyVault } from "./egress-guard";

export interface DialogSpec {
  title: string;
  sentence: string;
  confirm: string;
  decline: string;
}

export interface ActionItem {
  action: string;
  origin: string;
  effect: string;
  arguments: Record<string, unknown>;
}

export interface ConsentInfo {
  label?: string;
  host?: string;
  request?: string;
  [key: string]: unknown;
}

export interface MountOptions {
  greeting: string;
  dialogs: Record<string, DialogSpec>;
  reviewDetails?: (action: string, args: Record<string, unknown>) => Record<string, string | undefined>;
  getVault?: () => Partial<SlyVault>;
  onConsentEvent?: (info: ConsentInfo, decision: string, blockedReasons: string[]) => void;
}

export async function mountAssistant(options: MountOptions): Promise<unknown> {
  const status = document.querySelector<HTMLElement>("#assistant-status");
  const siteBase = new URL("./", document.baseURI).href;

  try {
    const runtimeUrl = new URL("runtime/index.js", siteBase).href;
    const mod = await import(/* @vite-ignore */ runtimeUrl);
    const booted = await mod.boot("#agent-app", {
      originUrl: siteBase,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
    });

    const engine = booted.engine;
    const defaultReview = engine.onActionConfirm;
    const defaultConsent = engine.onConsent;

    engine.onActionConfirm = async (items: ActionItem[]) => {
      const pageOrigin = new URL(document.URL).origin;
      if (items.length > 1) {
        for (const item of items) {
          if (item.origin === pageOrigin && Object.hasOwn(options.dialogs, item.action)) {
            throw new Error(
              `Nothing ran. "${options.dialogs[item.action].confirm}" needs its own confirmation.`
            );
          }
        }
      }
      const own = items.length === 1 && items[0].origin === pageOrigin;
      if (own && Object.hasOwn(options.dialogs, items[0].action)) {
        const spec = options.dialogs[items[0].action];
        const details = options.reviewDetails ? options.reviewDetails(items[0].action, items[0].arguments) : {};
        if (details.refusal) {
          throw new Error(details.refusal);
        }
        return openConfirmDialog({
          ...spec,
          details,
          exact: `${items[0].action} on ${items[0].origin} (${items[0].effect})\n${JSON.stringify(items[0].arguments, null, 2)}`,
        });
      }
      return defaultReview ? defaultReview(items) : false;
    };

    engine.onConsent = async (info: ConsentInfo) => {
      const vault = options.getVault ? options.getVault() : undefined;
      const check = scanEgressPayload(String(info?.request ?? ""), vault);
      if (!check.allowed) {
        options.onConsentEvent?.(info, "blocked_by_egress_guard", check.blockedReasons);
        return "decline";
      }
      const decision = defaultConsent ? await defaultConsent(info) : "decline";
      options.onConsentEvent?.(info, String(decision ?? "decline"), []);
      return decision;
    };

    const needsKey = !engine.mockLLM && (!engine.byokKey || engine.byokKey === "demo");
    if (status) {
      status.textContent = needsKey
        ? "BYOK Mode: Add your Mozilla Otari / OpenRouter / LLM key in AI model settings below, or use the zero-key workbench above."
        : "Assistant connected to this page and ready for federated calls.";
    }
    if (!needsKey) {
      const first = document.querySelector("#ns-msgs .ns-msg.bot");
      if (first) {
        first.textContent = options.greeting;
      }
    }
    return engine;
  } catch (error) {
    if (status) {
      status.textContent = "Assistant runtime unavailable; the deterministic workbench above remains fully functional.";
    }
    console.error("LabCommons assistant mount failed:", error);
    return null;
  }
}

function openConfirmDialog(content: DialogSpec & { details: Record<string, string | undefined>; exact: string }): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "lc-dialog";

    const h2 = document.createElement("h2");
    h2.textContent = content.title;
    h2.tabIndex = -1;

    const p = document.createElement("p");
    p.className = "lc-dialog-sentence";
    p.textContent = content.sentence;

    const dl = document.createElement("dl");
    dl.className = "lc-dialog-details";
    for (const [key, val] of Object.entries(content.details)) {
      if (key === "refusal" || !val) continue;
      const dt = document.createElement("dt");
      dt.textContent = key;
      const dd = document.createElement("dd");
      dd.textContent = val;
      dl.append(dt, dd);
    }

    const tech = document.createElement("details");
    tech.className = "lc-dialog-tech";
    const summary = document.createElement("summary");
    summary.textContent = "Technical payload";
    const pre = document.createElement("pre");
    pre.textContent = content.exact;
    tech.append(summary, pre);

    const actions = document.createElement("div");
    actions.className = "lc-dialog-actions";

    const declineBtn = document.createElement("button");
    declineBtn.type = "button";
    declineBtn.className = "btn btn-secondary";
    declineBtn.textContent = content.decline;

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "btn btn-primary";
    confirmBtn.textContent = content.confirm;

    let settled = false;
    const finish = (val: boolean) => {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      resolve(val);
    };

    declineBtn.addEventListener("click", () => finish(false));
    confirmBtn.addEventListener("click", () => finish(true));
    dialog.addEventListener("cancel", () => finish(false));

    actions.append(declineBtn, confirmBtn);
    dialog.append(h2, p, dl, tech, actions);
    document.body.append(dialog);
    dialog.showModal();
    h2.focus();
  });
}
