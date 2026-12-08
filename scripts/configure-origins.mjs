/**
 * Rewrites LabCommons peer origins for production HTTPS hosting (e.g. Cloudflare Pages, Netlify, GitHub Pages).
 * Usage:
 *   node scripts/configure-origins.mjs \
 *     --desk https://labcommons-desk.pages.dev \
 *     --facility https://labcommons-facility.pages.dev \
 *     --stockroom https://labcommons-stockroom.pages.dev
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);

function getArg(flag) {
  const idx = args.indexOf(flag);
  if (idx === -1 || !args[idx + 1]) return null;
  return args[idx + 1].replace(/\/+$/, "");
}

const desk = getArg("--desk");
const facility = getArg("--facility");
const stockroom = getArg("--stockroom");

if (!desk || !facility || !stockroom) {
  console.error("Usage: node scripts/configure-origins.mjs --desk <https-url> --facility <https-url> --stockroom <https-url>");
  process.exit(1);
}

const files = [
  "sites/researcher-desk/index.html",
  "sites/researcher-desk/src/data.ts",
  "sites/researcher-desk/public/agent-manifest.json",
  "sites/researcher-desk/public/labcommons_desk.hocon",
  "sites/core-facility/index.html",
  "sites/core-facility/src/data.ts",
  "sites/core-facility/src/bridge-actions.ts",
  "sites/biosafety-stockroom/index.html",
  "sites/biosafety-stockroom/src/data.ts",
  "sites/biosafety-stockroom/src/bridge-actions.ts",
];

for (const rel of files) {
  const full = resolve(root, rel);
  let text = readFileSync(full, "utf8");
  text = text.replaceAll("http://127.0.0.1:8080", desk);
  text = text.replaceAll("http://localhost:8081", facility);
  text = text.replaceAll("http://[::1]:8082", stockroom);
  writeFileSync(full, text, "utf8");
  console.log(`Updated origins in ${rel}`);
}

console.log("\nDone! Now run `npm run build && npm run check` before deploying each site's dist/ folder.");
