/**
 * Live browser-native NIH PubChem PUG-REST CORS chemical hazard lookup.
 * Zero API key required; fetches molecular properties and GHS classifications
 * directly from pubchem.ncbi.nlm.nih.gov.
 */

export interface PubChemHazardResult {
  ok: boolean;
  query: string;
  cid?: number;
  molecularFormula?: string;
  molecularWeight?: string;
  iupacName?: string;
  signalWord?: string;
  pictograms: string[];
  hazardStatements: string[];
  sourceUrl?: string;
  reason?: string;
}

function collectStrings(node: unknown, out: string[]): void {
  if (!node || typeof node !== "object") return;
  const obj = node as Record<string, unknown>;
  if (typeof obj.String === "string") {
    out.push(obj.String);
  }
  if (Array.isArray(obj.Markup)) {
    for (const m of obj.Markup) {
      if (m && typeof m === "object" && typeof (m as Record<string, unknown>).Extra === "string") {
        out.push(String((m as Record<string, unknown>).Extra));
      }
    }
  }
  for (const val of Object.values(obj)) {
    if (Array.isArray(val)) {
      for (const item of val) collectStrings(item, out);
    } else if (val && typeof val === "object") {
      collectStrings(val, out);
    }
  }
}

export async function lookupPubChemHazard(chemicalName: string): Promise<PubChemHazardResult> {
  const query = (chemicalName || "").trim();
  if (!query || query.length > 100) {
    return {
      ok: false,
      query,
      pictograms: [],
      hazardStatements: [],
      reason: "Provide a chemical name between 1 and 100 characters.",
    };
  }

  try {
    const propUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(query)}/property/MolecularFormula,MolecularWeight,IUPACName/JSON`;
    const propRes = await fetch(propUrl);
    if (!propRes.ok) {
      return {
        ok: false,
        query,
        pictograms: [],
        hazardStatements: [],
        reason: `PubChem did not find a compound matching "${query}" (HTTP ${propRes.status}).`,
      };
    }
    const propJson = await propRes.json();
    const prop = propJson?.PropertyTable?.Properties?.[0];
    if (!prop?.CID) {
      return {
        ok: false,
        query,
        pictograms: [],
        hazardStatements: [],
        reason: `No PubChem CID returned for "${query}".`,
      };
    }

    const cid = Number(prop.CID);
    const sourceUrl = `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}`;
    const pictograms = new Set<string>();
    const hazardStatements = new Set<string>();
    let signalWord = "Not classified / See SDS";

    try {
      const ghsUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/${cid}/JSON/?heading=GHS+Classification`;
      const ghsRes = await fetch(ghsUrl);
      if (ghsRes.ok) {
        const ghsJson = await ghsRes.json();
        const rawStrings: string[] = [];
        collectStrings(ghsJson, rawStrings);

        for (const s of rawStrings) {
          const trimmed = s.trim();
          if (trimmed === "Danger" || trimmed === "Warning") {
            if (signalWord !== "Danger") signalWord = trimmed;
          } else if (/^H\d{3}[a-zA-Z+]*/.test(trimmed)) {
            if (hazardStatements.size < 6) {
              hazardStatements.add(trimmed.replace(/\s*\(\d+(\.\d+)?%\).*$/, "").trim());
            }
          } else if (
            ["Flammable", "Acute Toxic", "Health Hazard", "Corrosive", "Irritant", "Environmental Hazard", "Oxidizer", "Compressed Gas", "Explosive"].includes(
              trimmed
            )
          ) {
            pictograms.add(trimmed);
          }
        }
      }
    } catch {
      // GHS section may be absent for benign compounds; molecular properties still succeed.
    }

    return {
      ok: true,
      query,
      cid,
      molecularFormula: String(prop.MolecularFormula ?? ""),
      molecularWeight: String(prop.MolecularWeight ?? ""),
      iupacName: String(prop.IUPACName ?? ""),
      signalWord,
      pictograms: Array.from(pictograms),
      hazardStatements: Array.from(hazardStatements),
      sourceUrl,
    };
  } catch (err) {
    return {
      ok: false,
      query,
      pictograms: [],
      hazardStatements: [],
      reason: `PubChem network request failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
