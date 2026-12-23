import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const buildScript = resolve(root, "scripts/oaw/scripts/build_network.mjs");
const isCheck = process.argv.includes("--check");

const sites = [
  {
    name: "researcher-desk",
    network: "labcommons_desk",
    hocon: resolve(root, "sites/researcher-desk/dist/labcommons_desk.hocon"),
    manifest: resolve(root, "sites/researcher-desk/dist/agent-manifest.json"),
    networkJson: resolve(root, "sites/researcher-desk/dist/labcommons_desk.network.json"),
  },
  {
    name: "core-facility",
    network: "helios_core_facility",
    hocon: resolve(root, "sites/core-facility/dist/helios_core_facility.hocon"),
    manifest: resolve(root, "sites/core-facility/dist/agent-manifest.json"),
    networkJson: resolve(root, "sites/core-facility/dist/helios_core_facility.network.json"),
  },
  {
    name: "biosafety-stockroom",
    network: "vanguard_biosafety_stockroom",
    hocon: resolve(root, "sites/biosafety-stockroom/dist/vanguard_biosafety_stockroom.hocon"),
    manifest: resolve(root, "sites/biosafety-stockroom/dist/agent-manifest.json"),
    networkJson: resolve(root, "sites/biosafety-stockroom/dist/vanguard_biosafety_stockroom.network.json"),
  },
];

for (const site of sites) {
  console.log(`\n=== ${isCheck ? "Checking" : "Building"} Open Agentic Web network: ${site.name} ===`);
  const args = [buildScript, site.hocon, "--manifest", site.manifest];
  if (isCheck) args.push("--check");
  execFileSync(process.execPath, args, { stdio: "inherit" });

  // Stamp deterministic SHA-256 & SRI integrity digest of the built .network.json into dist/agent-manifest.json
  if (!isCheck) {
    const netBytes = readFileSync(site.networkJson);
    const sha256Hex = createHash("sha256").update(netBytes).digest("hex");
    const sri = `sha256-${createHash("sha256").update(netBytes).digest("base64")}`;
    const manifest = JSON.parse(readFileSync(site.manifest, "utf8"));
    if (Array.isArray(manifest.networks) && manifest.networks[0]) {
      manifest.networks[0].sha256 = sha256Hex;
      manifest.networks[0].integrity = sri;
    }
    writeFileSync(site.manifest, JSON.stringify(manifest, null, 2) + "\n", "utf8");
    console.log(`Stamped integrity digest for ${site.network}: ${sri}`);
  }
}
