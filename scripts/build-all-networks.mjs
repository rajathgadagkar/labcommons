import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const buildScript = resolve(root, "scripts/oaw/scripts/build_network.mjs");
const isCheck = process.argv.includes("--check");

const sites = [
  {
    name: "researcher-desk",
    hocon: resolve(root, "sites/researcher-desk/dist/labcommons_desk.hocon"),
    manifest: resolve(root, "sites/researcher-desk/dist/agent-manifest.json"),
  },
  {
    name: "core-facility",
    hocon: resolve(root, "sites/core-facility/dist/helios_core_facility.hocon"),
    manifest: resolve(root, "sites/core-facility/dist/agent-manifest.json"),
  },
  {
    name: "biosafety-stockroom",
    hocon: resolve(root, "sites/biosafety-stockroom/dist/vanguard_biosafety_stockroom.hocon"),
    manifest: resolve(root, "sites/biosafety-stockroom/dist/agent-manifest.json"),
  },
];

for (const site of sites) {
  console.log(`\n=== ${isCheck ? "Checking" : "Building"} Open Agentic Web network: ${site.name} ===`);
  const args = [buildScript, site.hocon, "--manifest", site.manifest];
  if (isCheck) args.push("--check");
  execFileSync(process.execPath, args, { stdio: "inherit" });
}
