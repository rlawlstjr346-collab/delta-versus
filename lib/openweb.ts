import { detectCategory } from "./category";
import {
  extractIdentityConstraints,
  isCandidateCompatibleWithQuery,
  matchesExpectedGenToken,
  normalizeBrandName,
  type IdentityConstraints,
} from "./entityGate";
import { fetchGeekbenchLive, type GeekbenchLiveResult } from "./geekbench";
import type { CategoryKey, DeviceProfile } from "./types";

const UA = "DELTA-Hardware-Workbench/2.0 (+https://localhost:3005)";

export interface OpenWebSource {
  title: string;
  url: string;
}

export interface OpenWebResult {
  found: boolean;
  title: string | null;
  rawText: string;
  sources: OpenWebSource[];
  /** Always null — blind scraping spec fabrication is permanently retired. */
  deterministicProfile: DeviceProfile | null;
  homonymModels: string[];
}

export interface OpenWebOptions {
  canonicalName?: string;
  wikiQuery?: string;
  geekbenchQuery?: string;
  siliconHint?: string;
  constraints?: IdentityConstraints;
}

const COMPUTE_CATEGORIES = new Set<CategoryKey>(["phone", "tablet", "laptop", "desktop_pc", "mini_pc", "umpc", "nas"]);

const APPLE_FORBIDDEN_GB_CPU_RE =
  /\b(amd\s*ryzen|ryzen|radeon\s*(?:680m|760m|780m|880m|890m)|snapdragon|qualcomm|mediatek|dimensity|exynos|intel\s*core\s*ultra|core\s*i[3579]-1[1-4]\d{3})\b/i;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function stripWikiMarkup(raw: string): string {
  return raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<br\s*\/?>/gi, ", ")
    .replace(/<[^>]+>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\{\{(?:convert|cvt)\|([^|}]+)\|([^|}]+)[^}]*\}\}/gi, "$1 $2")
    .replace(/\{\{(?:Start date|release date|date)[^|}]*\|(\d{4})(?:\|(\d{1,2}))?(?:\|(\d{1,2}))?[^}]*\}\}/gi, (_, y, m, d) =>
      [y, m?.padStart(2, "0"), d?.padStart(2, "0")].filter(Boolean).join("-")
    )
    .replace(/\{\{(?:ubl|unbulleted list|plainlist|flatlist|hlist)\|([^}]+)\}\}/gi, (_, inner) =>
      inner
        .split("|")
        .map((s: string) => s.trim())
        .filter(Boolean)
        .join(", ")
    )
    .replace(/\{\{[^}]+\}\}/g, "")
    .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, "$1")
    .replace(/''+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts structured key-value fields from English Wikipedia `{{Infobox ...}}` blocks ONLY.
 * Never reads article prose paragraphs.
 */
function parseAllInfoboxes(wikitext: string, preferredToken?: string): Record<string, string> {
  const blocks: Array<{ fields: Record<string, string>; raw: string }> = [];
  const re = /\{\{\s*Infobox/gi;
  let match: RegExpExecArray | null;

  while ((match = re.exec(wikitext)) !== null) {
    const startIdx = match.index;
    let depth = 0;
    let endIdx = Math.min(wikitext.length, startIdx + 12000);
    for (let i = startIdx; i < Math.min(wikitext.length - 1, startIdx + 15000); i++) {
      if (wikitext[i] === "{" && wikitext[i + 1] === "{") {
        depth++;
        i++;
      } else if (wikitext[i] === "}" && wikitext[i + 1] === "}") {
        depth--;
        i++;
        if (depth <= 0) {
          endIdx = i + 1;
          break;
        }
      }
    }
    const block = wikitext.slice(startIdx, endIdx);
    const fields: Record<string, string> = {};
    const lines = block.split(/\r?\n/);
    let currentKey: string | null = null;
    for (const line of lines) {
      const m = line.match(/^\s*\|\s*([a-zA-Z0-9_\s-]+?)\s*=\s*(.*)$/);
      if (m) {
        currentKey = m[1].trim().toLowerCase().replace(/\s+/g, "_");
        const val = stripWikiMarkup(m[2]);
        if (val) fields[currentKey] = val;
      } else if (currentKey && line.trim() && !line.trim().startsWith("}}")) {
        const extra = stripWikiMarkup(line);
        if (extra) fields[currentKey] = `${fields[currentKey] ? `${fields[currentKey]}, ` : ""}${extra}`.slice(0, 260);
      }
    }
    if (Object.keys(fields).length > 0) {
      blocks.push({ fields, raw: block.toLowerCase() });
    }
    re.lastIndex = endIdx;
  }

  if (blocks.length === 0) return {};
  if (blocks.length === 1 || !preferredToken) return blocks[0].fields;

  const token = preferredToken.toLowerCase();
  const matched = blocks.find((b) => b.raw.includes(token));
  return matched ? matched.fields : blocks[0].fields;
}

/**
 * Queries English Wikipedia ONLY for wikitext {{Infobox}} structured fields,
 * strictly enforcing entity identity constraints on the matched article title and infobox.
 */
async function searchEnglishWikipediaInfobox(
  query: string,
  constraints: IdentityConstraints
): Promise<{
  title: string;
  url: string;
  wikitext: string;
  infobox: Record<string, string>;
} | null> {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=4&format=json&utf8=1`;
  const searchRes = await fetchJsonWithTimeout<{
    query?: { search?: Array<{ title: string }> };
  }>(searchUrl);

  const hits = searchRes?.query?.search ?? [];
  if (hits.length === 0) return null;

  const qTokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const relevantHit = hits.find((h) => {
    const tLow = h.title.toLowerCase();
    const sharesToken = qTokens.length === 0 || qTokens.some((tok) => tLow.includes(tok));
    if (!sharesToken) return false;
    // Strict brand check on title if title mentions a different brand
    const titleConstraints = extractIdentityConstraints(h.title);
    if (
      constraints.expectedBrand &&
      titleConstraints.expectedBrand &&
      titleConstraints.expectedBrand.toLowerCase() !== constraints.expectedBrand.toLowerCase()
    ) {
      return false;
    }
    // If query specifies generation tokens, either title matches them OR title is the exact product family page
    if (constraints.expectedGenTokens.length > 0) {
      const titleHasAll = constraints.expectedGenTokens.every((tok) => matchesExpectedGenToken(h.title, tok));
      const isExactFamilyPage = Boolean(
        constraints.expectedFamily && tLow === constraints.expectedFamily.toLowerCase()
      );
      if (!titleHasAll && !isExactFamilyPage) return false;
    }
    return true;
  });

  if (!relevantHit) return null;

  const title = relevantHit.title;
  const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

  const contentData = await fetchJsonWithTimeout<{
    query?: {
      pages?: Record<string, { revisions?: Array<{ slots?: { main?: { "*": string } }; "*": string }> }>;
    };
  }>(
    `https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(
      title
    )}&format=json&utf8=1`
  );

  let wikitext = "";
  const pages = contentData?.query?.pages;
  if (pages) {
    const firstPage = Object.values(pages)[0];
    const rev = firstPage?.revisions?.[0];
    wikitext = rev?.slots?.main?.["*"] ?? rev?.["*"] ?? "";
  }

  const infobox = parseAllInfoboxes(wikitext, query);
  if (Object.keys(infobox).length === 0) return null;

  // Verify the extracted infobox itself satisfies brand & generation constraints
  const infoboxCorpus = `${title} ${Object.values(infobox).join(" ")}`;
  const manufacturer = normalizeBrandName(infobox.manufacturer ?? infobox.developer ?? infobox.brand ?? null);
  if (
    constraints.expectedBrand &&
    manufacturer &&
    manufacturer.toLowerCase() !== constraints.expectedBrand.toLowerCase()
  ) {
    return null;
  }
  for (const tok of constraints.expectedGenTokens) {
    if (!matchesExpectedGenToken(infoboxCorpus, tok)) {
      return null;
    }
  }

  return { title, url: pageUrl, wikitext, infobox };
}

interface WikidataStructured {
  id: string;
  label: string;
  url: string;
  releaseDate: string | null;
  massGrams: number | null;
  powerWatts: number | null;
  facts: string[];
}

async function searchWikidata(query: string, constraints: IdentityConstraints): Promise<WikidataStructured | null> {
  const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
    query
  )}&language=en&limit=3&format=json`;
  const searchRes = await fetchJsonWithTimeout<{
    search?: Array<{ id: string; label?: string; description?: string }>;
  }>(searchUrl);

  const hits = searchRes?.search ?? [];
  const top = hits.find((h) => {
    const label = h.label ?? "";
    const desc = h.description ?? "";
    if (!label) return false;
    return isCandidateCompatibleWithQuery(constraints, label, desc);
  });
  if (!top) return null;

  const entityUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
    top.id
  )}&props=labels|claims&languages=en&format=json`;
  const entityRes = await fetchJsonWithTimeout<{
    entities?: Record<
      string,
      {
        labels?: Record<string, { value: string }>;
        claims?: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>>;
      }
    >;
  }>(entityUrl);

  const ent = entityRes?.entities?.[top.id];
  const claims = ent?.claims ?? {};
  const facts: string[] = [];

  let releaseDate: string | null = null;
  const p577 = claims.P577?.[0]?.mainsnak?.datavalue?.value as { time?: string } | undefined;
  if (p577?.time) {
    const m = p577.time.match(/([+-]\d{4}-\d{2}-\d{2})/);
    if (m) {
      releaseDate = m[1].replace(/^\+/, "").replace(/-00/g, "");
      facts.push(`Release date (P577): ${releaseDate}`);
    }
  }

  let massGrams: number | null = null;
  const p2067 = claims.P2067?.[0]?.mainsnak?.datavalue?.value as { amount?: string; unit?: string } | undefined;
  if (p2067?.amount) {
    const num = Number(p2067.amount.replace(/^\+/, ""));
    if (Number.isFinite(num) && num > 0) {
      massGrams = p2067.unit?.includes("Q11570") ? Math.round(num * 1000) : Math.round(num);
      facts.push(`Mass (P2067): ${massGrams}g`);
    }
  }

  let powerWatts: number | null = null;
  const p2149 = claims.P2149?.[0]?.mainsnak?.datavalue?.value as { amount?: string } | undefined;
  if (p2149?.amount) {
    const num = Number(p2149.amount.replace(/^\+/, ""));
    if (Number.isFinite(num) && num > 0) {
      powerWatts = num;
      facts.push(`Power (P2149): ${powerWatts}W`);
    }
  }

  return {
    id: top.id,
    label: ent?.labels?.en?.value ?? top.label ?? query,
    url: `https://www.wikidata.org/wiki/${top.id}`,
    releaseDate,
    massGrams,
    powerWatts,
    facts,
  };
}

/**
 * Validates that a live Geekbench 6 result genuinely belongs to the queried brand/generation
 * instead of an unrelated homonym (e.g., GMKtec NucBox M7 Ryzen 7840HS for "맥미니 m7").
 */
function validateGeekbenchAgainstConstraints(
  gb: GeekbenchLiveResult | null,
  constraints: IdentityConstraints
): { valid: boolean; homonymModels: string[] } {
  if (!gb) return { valid: false, homonymModels: [] };

  const modelsText = gb.matchedModels.join(" ");
  const procText = gb.processor ?? "";
  const combined = `${modelsText} ${procText}`.trim();

  // 1. Apple physical law lock on Geekbench results
  if (constraints.expectedBrand === "Apple") {
    if (procText && APPLE_FORBIDDEN_GB_CPU_RE.test(procText)) {
      return { valid: false, homonymModels: gb.matchedModels.slice(0, 2) };
    }
    const looksAppleModel = /\b(mac|macbook|iphone|ipad|imac|apple)\b/i.test(modelsText);
    const looksAppleChip = /\bapple\s*[ma]\d/i.test(procText);
    if (!looksAppleModel && !looksAppleChip) {
      return { valid: false, homonymModels: gb.matchedModels.slice(0, 2) };
    }
  }

  // 2. Non-Apple brand lock: if matched models belong to a completely different brand, reject
  if (constraints.expectedBrand && gb.matchedModels.length > 0) {
    const anyBrandMatches = gb.matchedModels.some((m) => {
      const mc = extractIdentityConstraints(m);
      return (
        !mc.expectedBrand ||
        mc.expectedBrand.toLowerCase() === constraints.expectedBrand!.toLowerCase()
      );
    });
    if (!anyBrandMatches) {
      return { valid: false, homonymModels: gb.matchedModels.slice(0, 2) };
    }
  }

  // 3. Generation token lock
  for (const tok of constraints.expectedGenTokens) {
    if (!matchesExpectedGenToken(combined, tok)) {
      return { valid: false, homonymModels: gb.matchedModels.slice(0, 2) };
    }
  }

  return { valid: true, homonymModels: [] };
}

/**
 * Fetches verified structured open-web evidence (EN Wikipedia Infobox, Wikidata, Geekbench 6)
 * strictly validated against the query's entity identity constraints.
 *
 * IMPORTANT: Never fabricates a standalone `deterministicProfile` by blindly stamping raw query
 * strings onto scraped snippets (`deterministicProfile` is always `null`).
 */
export async function fetchOpenWebDevice(query: string, options: OpenWebOptions = {}): Promise<OpenWebResult> {
  const canonicalName = options.canonicalName || query.trim();
  const constraints = options.constraints ?? extractIdentityConstraints(query);

  if (constraints.hasBrandContradiction) {
    return {
      found: false,
      title: null,
      rawText: "",
      sources: [],
      deterministicProfile: null,
      homonymModels: [],
    };
  }

  const wikiSearchTerm = options.wikiQuery || canonicalName;
  const category = detectCategory(`${query} ${canonicalName}`);
  const shouldFetchGeekbench = COMPUTE_CATEGORIES.has(category);

  const [enWiki, wikidata, rawGeekbench] = await Promise.all([
    searchEnglishWikipediaInfobox(wikiSearchTerm, constraints),
    searchWikidata(wikiSearchTerm, constraints),
    shouldFetchGeekbench ? fetchGeekbenchLive(options.geekbenchQuery || canonicalName) : Promise.resolve(null),
  ]);

  const gbCheck = validateGeekbenchAgainstConstraints(rawGeekbench, constraints);
  const geekbench = gbCheck.valid ? rawGeekbench : null;
  const homonymModels = gbCheck.homonymModels;

  const sources: OpenWebSource[] = [];
  if (enWiki) sources.push({ title: `Wikipedia (EN Infobox): ${enWiki.title}`, url: enWiki.url });
  if (wikidata) sources.push({ title: `Wikidata: ${wikidata.label}`, url: wikidata.url });
  if (geekbench) sources.push({ title: "Geekbench 6 Browser", url: geekbench.cpuSearchUrl });

  const infobox = enWiki?.infobox ?? {};
  const hasInfobox = Object.keys(infobox).length > 0;
  const hasWikidataFacts = Boolean(wikidata && wikidata.facts.length > 0);
  const hasGeekbench = Boolean(geekbench);

  if (!hasInfobox && !hasWikidataFacts && !hasGeekbench) {
    return {
      found: false,
      title: null,
      rawText: "",
      sources: [],
      deterministicProfile: null,
      homonymModels,
    };
  }

  const parts: string[] = [];
  parts.push(`Queried Device: ${canonicalName}`);
  if (enWiki?.title) parts.push(`Wikipedia Title: ${enWiki.title}`);
  if (wikidata?.facts.length) parts.push(`Wikidata Structured Claims:\n${wikidata.facts.join("\n")}`);
  if (geekbench) {
    parts.push(
      `Geekbench 6 Live Median:\n- Matched Models: ${geekbench.matchedModels.join(", ") || "N/A"}\n- Single-Core: ${
        geekbench.singleCore ?? "N/A"
      }\n- Multi-Core: ${geekbench.multiCore ?? "N/A"}\n- GPU Compute: ${geekbench.gpuCompute ?? "N/A"} (${
        geekbench.gpuApi ?? "N/A"
      })\n- Processor: ${geekbench.processor ?? "N/A"}`
    );
  }
  const infoboxEntries = Object.entries(infobox).slice(0, 35);
  if (infoboxEntries.length > 0) {
    parts.push(`English Wikipedia Infobox:\n${infoboxEntries.map(([k, v]) => `- ${k}: ${v}`).join("\n")}`);
  }

  return {
    found: true,
    title: enWiki?.title ?? wikidata?.label ?? canonicalName,
    rawText: parts.join("\n\n").slice(0, 7500),
    sources,
    deterministicProfile: null,
    homonymModels,
  };
}
