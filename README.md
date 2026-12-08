# LabCommons — Federated Open Agentic Web for University Research Labs

Built for the **Open Agentic Web Challenge** (Cognizant AI Lab, MIT Media Lab NANDA, Mozilla, AWS, UT Austin, UN ITU-T SG17).

## What It Is

**LabCommons** is a 3-origin federated Open Agentic Web ecosystem where university researchers plan cross-lab experiments **without leaking unpublished hypotheses, grant IDs, PI emails, or private budget ceilings** to external platforms.

| Site | Network | Live HTTPS Origin | Role & Shared Bridge Actions |
| --- | --- | --- | --- |
| **LabCommons Researcher Desk** | `labcommons_desk` (2-agent network) | https://labcommons.rajathgadagkar.workers.dev/ | Keeps unpublished science & budget cap in browser-local `sly_data`; calls partner sites after Consent Cards; audits local budget fit; seals Web Crypto SHA-256 plan receipts. |
| **Helios Core Facility** | `helios_core_facility` | https://labcommons-facility.rajathgadagkar.workers.dev/ | Public instrument/GPU catalog (`get_facility_catalog`, `check_slot_quote`, `callerOrigins: ["*"]`) + origin-isolated demo booking window (`reserve_slot_window`). |
| **Vanguard BioStock & EHS** | `vanguard_biosafety_stockroom` | https://labcommons-stockroom.rajathgadagkar.workers.dev/ | Public reagent inventory & deterministic biosafety/chemical incompatibility engine (`get_stockroom_catalog`, `verify_biosafety_clearance`, `callerOrigins: ["*"]`) + origin-isolated hold window (`request_hold_window`). |

## Key Highlights

- **100% Open Agentic Web Spec Compliant:** Uses the official browser runtime (`runtime/`) unchanged and passes `build_network.mjs --check` and `check_partner.mjs` across all 3 origins.
- **Zero-Key Live Mode + BYOK:** Judges can run live cross-origin CORS probes, deterministic biosafety & chemical incompatibility checks (e.g., catching the real-world **TRIzol + Lentivirus bleach trap -> toxic cyanogen gas** hazard), egress firewall tests, and SHA-256 tamper verification immediately without an API key — or connect **Mozilla Otari / OpenRouter / any OpenAI-compatible key** in the browser runtime below.
- **Code Decides, Model Explains:** Deterministic TypeScript enforces BSL limits, chemical incompatibilities, pricing, egress PII blocking, and SHA-256 receipt integrity.

## Quickstart (Local 3-Origin Federation)

Requires **Node.js 22+**.

```bash
npm install
npm run build
npm run check
npm run serve
```

Then open the Researcher Desk at **http://127.0.0.1:8080/** (with peers running at `http://localhost:8081/` and `http://[::1]:8082/`).

In a second terminal, verify all live cross-origin partner contracts:

```bash
npm run check:partners
```

## Deploying to 3 Production HTTPS Origins

Deploy each site's `dist/` folder to its own origin (e.g., 3 Cloudflare Pages or Netlify projects — each includes `_headers` with the required CORS rules):

1. Configure your 3 production HTTPS origins:
   ```bash
   node scripts/configure-origins.mjs \
     --desk https://labcommons-desk.pages.dev \
     --facility https://labcommons-facility.pages.dev \
     --stockroom https://labcommons-stockroom.pages.dev
   ```
2. Rebuild and verify:
   ```bash
   npm run build && npm run check
   ```
3. Deploy:
   - `sites/researcher-desk/dist` -> `https://labcommons-desk.pages.dev`
   - `sites/core-facility/dist` -> `https://labcommons-facility.pages.dev`
   - `sites/biosafety-stockroom/dist` -> `https://labcommons-stockroom.pages.dev`

## License

MIT License. See [LICENSE](./LICENSE).
