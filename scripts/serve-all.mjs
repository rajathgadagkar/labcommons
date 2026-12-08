import { spawn } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const serveScript = resolve(root, "scripts/oaw/scripts/serve_site.mjs");

const servers = [
  {
    label: "Researcher Desk (http://127.0.0.1:8080)",
    args: [serveScript, resolve(root, "sites/researcher-desk/dist"), "--port", "8080", "--open-as", "127.0.0.1"],
  },
  {
    label: "Helios Core Facility (http://localhost:8081)",
    args: [serveScript, resolve(root, "sites/core-facility/dist"), "--port", "8081", "--open-as", "localhost"],
  },
  {
    label: "Vanguard BioStock & EHS (http://[::1]:8082)",
    args: [serveScript, resolve(root, "sites/biosafety-stockroom/dist"), "--host", "::1", "--port", "8082"],
  },
];

const children = servers.map((s) => {
  console.log(`Starting ${s.label}...`);
  const child = spawn(process.execPath, s.args, { stdio: "inherit" });
  child.on("exit", (code) => {
    if (code && code !== 0) {
      console.error(`${s.label} exited with code ${code}`);
    }
  });
  return child;
});

function shutdown() {
  for (const child of children) {
    child.kill("SIGTERM");
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
