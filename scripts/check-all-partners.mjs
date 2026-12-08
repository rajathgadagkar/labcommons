import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const checkPartner = resolve(root, "scripts/oaw/scripts/check_partner.mjs");

const checks = [
  {
    label: "Desk -> Helios Core Facility",
    url: "http://localhost:8081/helios_core_facility",
    origin: "http://127.0.0.1:8080",
  },
  {
    label: "Desk -> Vanguard BioStock & EHS",
    url: "http://[::1]:8082/vanguard_biosafety_stockroom",
    origin: "http://127.0.0.1:8080",
  },
  {
    label: "Public -> Researcher Desk",
    url: "http://127.0.0.1:8080/labcommons_desk",
    origin: null,
  },
];

for (const c of checks) {
  console.log(`\n=== Checking Partner Contract: ${c.label} ===`);
  const args = [checkPartner, c.url];
  if (c.origin) args.push("--origin", c.origin);
  execFileSync(process.execPath, args, { stdio: "inherit" });
}
