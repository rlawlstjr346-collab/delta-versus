import {
  buildCatalogSuggestions,
  expandKoreanShorthand,
  extractTrimHints,
  inspectQueryIdentity,
  type QueryGuardResult,
} from "./catalog";
import {
  compileUniversalSpec,
  extractRawHardwareFacts,
  hasLegacyContamination,
  type RawHardwareFacts,
} from "./compiler";
import {
  synthesizeFactsFromLiveEvidence,
  type GatheredEvidenceBundle,
} from "./evidence-synthesizer";
import {
  fetchLiveGeekbenchCompute,
  fetchLiveGeekbenchCpu,
  validateHardwareSanity,
} from "./geekbench";
import type { ChipBenchmarksMap, ResolveResult, SuggestItem, UniversalDeviceSpec } from "./types";
import { SPEC_SCHEMA_VERSION } from "./types";
import {
  isUniversalCompatibleWithGuard,
  normalizeUniversalSpec,
  slugifyTech,
  universalToLegacyShim,
} from "./universal";

export const D1_CACHE_PREFIX = `${SPEC_SCHEMA_VERSION}:`;
const D1_SLUG_PREFIX = `${SPEC_SCHEMA_VERSION}:slug:`;
const EVIDENCE_TIMEOUT_MS = 2600;
const GEMINI_GROUNDED_TIMEOUT_MS = 9500;
const GEMINI_DIRECT_TIMEOUT_MS = 6500;
const GEEKBENCH_LIVE_TIMEOUT_MS = 2600;
const MAX_MEMORY_CACHE = 180;

export const GEMINI_GROUNDED_MODEL_POOL = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
] as const;

export type GeminiGroundedModel = (typeof GEMINI_GROUNDED_MODEL_POOL)[number];

/**
 * Only web-grounded Gemini specs or live-verified Wikipedia/Wikidata/Geekbench evidence specs
 * are allowed to persist to Cloudflare D1 `device_cache`.
 * Ungrounded Workers AI fallback responses MUST NEVER pollute D1!
 */
export function shouldPersistToD1(
  source: "gemini" | "workers-ai" | "evidence",
  unverifiedFallback: boolean
): boolean {
  return (source === "gemini" || source === "evidence") && !unverifiedFallback;
}

const memoryCache = new Map<string, UniversalDeviceSpec>();

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<unknown>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatement;
}

export interface WorkersAiLike {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export interface CloudflareRuntimeEnv {
  DB?: D1DatabaseLike;
  AI?: WorkersAiLike;
  GEMINI_API_KEY?: string;
}

export async function getRuntimeEnv(): Promise<CloudflareRuntimeEnv> {
  const out: CloudflareRuntimeEnv = {};
  if (typeof process !== "undefined" && process.env?.GEMINI_API_KEY) {
    out.GEMINI_API_KEY = process.env.GEMINI_API_KEY.trim();
  }
  try {
    const mod = await import("@opennextjs/cloudflare");
    const ctx = await mod.getCloudflareContext({ async: true });
    const env = ctx?.env as CloudflareRuntimeEnv | undefined;
    if (env) {
      if (env.DB) out.DB = env.DB;
      if (env.AI) out.AI = env.AI;
      if (env.GEMINI_API_KEY) {
        out.GEMINI_API_KEY = env.GEMINI_API_KEY.trim();
      }
    }
  } catch {
    // Non-Cloudflare runtime (Vitest / local Node)
  }
  return out;
}

export function buildD1CacheKey(baseQuery: string): string {
  const norm = expandKoreanShorthand(baseQuery)
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${D1_CACHE_PREFIX}${norm || "unknown"}`;
}

export function buildD1SlugKey(slug: string): string {
  return `${D1_SLUG_PREFIX}${slugifyTech(slug)}`;
}

function setMemoryCached(key: string, spec: UniversalDeviceSpec): void {
  if (memoryCache.size >= MAX_MEMORY_CACHE) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey !== undefined) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, spec);
}

async function readD1Universal(
  keys: string[],
  envOverride?: CloudflareRuntimeEnv
): Promise<UniversalDeviceSpec | null> {
  if (!envOverride) {
    for (const k of keys) {
      const mem = memoryCache.get(k);
      if (mem) return mem;
    }
  }

  try {
    const env = envOverride ?? (await getRuntimeEnv());
    const db = env.DB;
    if (!db || typeof db.prepare !== "function") return null;

    for (const k of keys) {
      const row = await db
        .prepare("SELECT payload FROM device_cache WHERE cache_key = ?1")
        .bind(k)
        .first<{ payload?: string }>();
      if (!row?.payload) continue;
      const parsed = JSON.parse(row.payload) as unknown;
      const normalized = normalizeUniversalSpec(parsed);
      if (normalized && !hasLegacyContamination(normalized)) {
        if (!envOverride) setMemoryCached(k, normalized);
        return normalized;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function writeD1Universal(
  aliasKey: string,
  spec: UniversalDeviceSpec,
  envOverride?: CloudflareRuntimeEnv
): Promise<void> {
  const slugKey = buildD1SlugKey(spec.slug);
  if (!envOverride) {
    setMemoryCached(aliasKey, spec);
    setMemoryCached(slugKey, spec);
  }

  try {
    const env = envOverride ?? (await getRuntimeEnv());
    const db = env.DB;
    if (!db || typeof db.prepare !== "function") return;
    const payload = JSON.stringify(spec);
    const now = Date.now();
    const sql =
      "INSERT INTO device_cache (cache_key, payload, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at";
    await Promise.all([
      db.prepare(sql).bind(aliasKey, payload, now).run(),
      db.prepare(sql).bind(slugKey, payload, now).run(),
    ]);
  } catch {
    // Ignore D1 write failures cleanly
  }
}

export async function searchD1DeviceCache(query: string, limit = 6): Promise<SuggestItem[]> {
  const q = query.trim().toLowerCase();
  const expanded = expandKoreanShorthand(query).toLowerCase();
  const out: SuggestItem[] = [];
  const seen = new Set<string>();

  const consider = (spec: UniversalDeviceSpec) => {
    if (seen.has(spec.slug)) return;
    const hay = `${spec.canonicalName} ${spec.shortName} ${spec.brand} ${spec.categoryLabel} ${spec.aliases.join(" ")}`.toLowerCase();
    if (!q || hay.includes(q) || (expanded && hay.includes(expanded))) {
      seen.add(spec.slug);
      out.push({
        label: spec.canonicalName,
        query: spec.canonicalName,
        subtitle: `${spec.categoryLabel} · ${spec.releaseYear}`,
        source: "cached",
        categoryLabel: spec.categoryLabel,
      });
    }
  };

  for (const spec of memoryCache.values()) {
    consider(spec);
    if (out.length >= limit) return out.slice(0, limit);
  }

  try {
    const env = await getRuntimeEnv();
    const db = env.DB;
    if (!db || typeof db.prepare !== "function") return out;

    const slugLike = `${D1_SLUG_PREFIX}%`;
    const pattern = `%${(expanded || q).replace(/[%_]/g, "")}%`;
    const res = q
      ? await db
          .prepare(
            "SELECT payload FROM device_cache WHERE cache_key LIKE ?1 AND (lower(cache_key) LIKE ?2 OR lower(payload) LIKE ?2) ORDER BY updated_at DESC LIMIT ?3"
          )
          .bind(slugLike, pattern, limit * 2)
          .all<{ payload?: string }>()
      : await db
          .prepare("SELECT payload FROM device_cache WHERE cache_key LIKE ?1 ORDER BY updated_at DESC LIMIT ?2")
          .bind(slugLike, limit)
          .all<{ payload?: string }>();

    for (const row of res.results ?? []) {
      if (!row.payload) continue;
      try {
        const spec = normalizeUniversalSpec(JSON.parse(row.payload));
        if (spec) consider(spec);
        if (out.length >= limit) break;
      } catch {
        // skip malformed
      }
    }
  } catch {
    // ignore D1 read errors
  }

  return out.slice(0, limit);
}

export function isDefinitelyUnreleased(guard: QueryGuardResult, rawQuery = ""): string | null {
  for (const tok of guard.genTokens) {
    if (guard.expectedBrand === "Apple" && /^m(\d+)$/.test(tok)) {
      const n = Number(tok.slice(1));
      if (n >= 6) return `Apple M${n} 칩셋 탑재 정식 출시 모델은 확인되지 않습니다.`;
    }
    if (tok.startsWith("iphone_")) {
      const n = Number(tok.slice(7).replace(/e$/, ""));
      if (Number.isFinite(n) && n >= 19) return `iPhone ${n} 시리즈는 정식 출시가 확인되지 않은 세대입니다.`;
    }
    if (guard.expectedBrand === "Samsung" && /^s(\d+)$/.test(tok)) {
      const n = Number(tok.slice(1));
      if (n >= 28) return `Galaxy S${n} 시리즈는 정식 출시가 확인되지 않은 세대입니다.`;
    }
    if (tok.startsWith("tabs")) {
      const n = Number(tok.slice(4));
      if (n >= 13) return `Galaxy Tab S${n} 시리즈는 정식 출시가 확인되지 않은 세대입니다.`;
    }
    if (tok.startsWith("book")) {
      const n = Number(tok.slice(4));
      if (n >= 8) return `Galaxy Book${n} 시리즈는 정식 출시가 확인되지 않은 세대입니다.`;
    }
    if (tok.startsWith("rtx_")) {
      const n = Number(tok.slice(4));
      if (n >= 6000) return `GeForce RTX ${n} 모델은 정식 출시가 확인되지 않은 GPU입니다.`;
    }
  }

  const low = rawQuery.toLowerCase();
  const rtxFuture = low.match(/\brtx\s*([6-9]\d{3})\b/);
  if (rtxFuture) {
    return `GeForce RTX ${rtxFuture[1]} 모델은 정식 출시가 확인되지 않은 GPU입니다.`;
  }
  const ipFuture = low.match(/(?:iphone|아이폰)\s*(\d{2,3})\b/);
  if (ipFuture && Number(ipFuture[1]) >= 19) {
    return `iPhone ${ipFuture[1]} 시리즈는 정식 출시가 확인되지 않은 세대입니다.`;
  }
  return null;
}

export function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== "string") return null;

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      try {
        const repaired = candidate.replace(/,\s*([}\]])/g, "$1");
        const parsed = JSON.parse(repaired) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
    return null;
  };

  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    const parsed = tryParse(fenceMatch[1].trim());
    if (parsed) return parsed;
  }

  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    const parsed = tryParse(trimmed);
    if (parsed) return parsed;
  }

  const start = trimmed.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        const parsed = tryParse(trimmed.slice(start, i + 1));
        if (parsed) return parsed;
      }
    }
  }

  const lastEnd = trimmed.lastIndexOf("}");
  if (lastEnd > start) {
    return tryParse(trimmed.slice(start, lastEnd + 1));
  }
  return null;
}

// ============================================================================
// PARALLEL EVIDENCE COLLECTOR (Geekbench 6 + KO/EN Wiki + Wikidata)
// ============================================================================

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "DELTA-SpecEngine/3.2 (https://delta-versus.rlawlstjr346.workers.dev)",
        Accept: "application/json",
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "DELTA-SpecEngine/3.2 (https://delta-versus.rlawlstjr346.workers.dev)",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikiSearchEvidence(
  query: string,
  lang: "ko" | "en",
  timeoutMs: number
): Promise<{ title: string; text: string } | null> {
  const searchOne = async (qStr: string): Promise<string | null> => {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srlimit=2&srnamespace=0&format=json&srsearch=${encodeURIComponent(qStr)}`;
    const data = await fetchJsonWithTimeout<{
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    }>(url, Math.min(timeoutMs, 1500));
    return data?.query?.search?.[0]?.title ?? null;
  };

  let title = await searchOne(query);
  if (!title) {
    // Retry without trailing release year or "gen N" (never stripping model identifiers)
    const simplified = query
      .replace(/\b20\d{2}\b/g, " ")
      .replace(/\bgen\s*\d+\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (simplified && simplified !== query) {
      title = await searchOne(simplified);
    }
  }
  if (!title) return null;

  if (lang === "en") {
    const extUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exchars=3200&format=json&titles=${encodeURIComponent(title)}`;
    const extData = await fetchJsonWithTimeout<{
      query?: { pages?: Record<string, { title?: string; extract?: string }> };
    }>(extUrl, Math.min(timeoutMs, 1400));
    const page = extData?.query?.pages ? Object.values(extData.query.pages)[0] : null;
    const text = (page?.extract ?? "").trim();
    return { title: page?.title ?? title, text };
  }

  const summaryUrl = `https://ko.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const sum = await fetchJsonWithTimeout<{ title?: string; extract?: string }>(summaryUrl, Math.min(timeoutMs, 1200));
  return { title: sum?.title ?? title, text: (sum?.extract ?? "").slice(0, 600) };
}

async function fetchWikidataEvidence(
  query: string,
  timeoutMs: number
): Promise<{ label: string; description: string } | null> {
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(query)}&language=en&uselang=en&format=json&limit=2`;
  const data = await fetchJsonWithTimeout<{ search?: Array<{ label?: string; description?: string }> }>(
    url,
    Math.min(timeoutMs, 1500)
  );
  const hit = data?.search?.[0];
  if (!hit?.label) return null;
  return { label: hit.label, description: hit.description ?? "" };
}

async function fetchGeekbenchEvidence(query: string, timeoutMs: number): Promise<string | null> {
  const expanded = expandKoreanShorthand(query);
  if (!/[a-z0-9]/i.test(expanded)) return null;
  const url = `https://browser.geekbench.com/v6/cpu/search?q=${encodeURIComponent(expanded)}`;
  const html = await fetchTextWithTimeout(url, Math.min(timeoutMs, 1800));
  if (!html) return null;
  const scores = [...html.matchAll(/class=['"]score['"][^>]*>\s*(\d{3,5})\s*</gi)].map((m) => Number(m[1]));
  if (scores.length >= 2) {
    return `Geekbench 6 ("${expanded}"): Single ~${scores[0]}, Multi ~${scores[1]}`;
  }
  return null;
}

async function fetchWebSearchEvidence(query: string, timeoutMs: number): Promise<string | null> {
  const expanded = expandKoreanShorthand(query);
  const q = `${expanded !== query.toLowerCase() ? expanded : query} official specs CPU GPU weight battery Wh`;
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
  const html = await fetchTextWithTimeout(url, Math.min(timeoutMs, 2000));
  if (!html) return null;
  const snippets = [...html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) =>
      m[1]
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((s) => s.length >= 25)
    .slice(0, 4);
  if (snippets.length === 0) return null;
  return `Web Specs Snippets:\n- ${snippets.join("\n- ")}`;
}

function emptyEvidenceBundle(rawQuery: string): GatheredEvidenceBundle {
  return {
    rawQuery,
    expandedQuery: expandKoreanShorthand(rawQuery),
    wikiEnTitle: null,
    wikiEnText: "",
    wikiKoText: "",
    wikidataLabel: null,
    wikidataDesc: null,
    geekbenchHint: null,
    combinedText: "",
  };
}

function hasRealLiveEvidence(bundle: GatheredEvidenceBundle): boolean {
  return Boolean(
    bundle.wikiEnTitle || bundle.wikiKoText || bundle.wikidataLabel || bundle.geekbenchHint
  );
}

async function gatherOpenWorldEvidence(
  rawQuery: string,
  timeoutMs: number
): Promise<GatheredEvidenceBundle> {
  const expanded = expandKoreanShorthand(rawQuery);
  const enQuery = expanded || rawQuery.replace(/[(),]/g, " ").replace(/\s+/g, " ").trim();
  const [webRes, koRes, enRes, wdRes, gbRes] = await Promise.allSettled([
    fetchWebSearchEvidence(rawQuery, timeoutMs),
    fetchWikiSearchEvidence(rawQuery, "ko", timeoutMs),
    fetchWikiSearchEvidence(enQuery, "en", timeoutMs),
    fetchWikidataEvidence(enQuery, timeoutMs),
    fetchGeekbenchEvidence(enQuery, timeoutMs),
  ]);

  const webText = webRes.status === "fulfilled" ? webRes.value : null;
  const koHit = koRes.status === "fulfilled" ? koRes.value : null;
  const enHit = enRes.status === "fulfilled" ? enRes.value : null;
  const wdHit = wdRes.status === "fulfilled" ? wdRes.value : null;
  const gbText = gbRes.status === "fulfilled" ? gbRes.value : null;

  const lines: string[] = [];
  if (enHit) lines.push(`EN Wiki [${enHit.title}]: ${enHit.text.slice(0, 750)}`);
  if (koHit) lines.push(`KO Wiki [${koHit.title}]: ${koHit.text.slice(0, 400)}`);
  if (wdHit) lines.push(`Wikidata [${wdHit.label}]: ${wdHit.description}`);
  if (gbText) lines.push(gbText);
  if (webText) lines.push(webText);

  return {
    rawQuery,
    expandedQuery: expanded,
    wikiEnTitle: enHit?.title ?? null,
    wikiEnText: enHit?.text ?? "",
    wikiKoText: koHit ? `${koHit.title}: ${koHit.text}` : "",
    wikidataLabel: wdHit?.label ?? null,
    wikidataDesc: wdHit?.description ?? null,
    geekbenchHint: gbText,
    combinedText: lines.join("\n"),
  };
}

// ============================================================================
// V4.1 ULTRA-COMPACT (<500 TOKEN) FACT EXTRACTION PROMPT
// LLM outputs ONLY compact `variants[]` atomic specs; TypeScript compiler
// deterministically builds the full 2-tier configurator & Geekbench 6 matrix!
// ============================================================================

export function buildCompactVariantsPrompt(rawQuery: string, evidence: string): string {
  const ev = evidence ? `\n[외부 근거]\n${evidence.slice(0, 1800)}\n` : "";
  return `정식 출시 테크 기기 경량 팩트 JSON 추출기. 검색어: "${rawQuery}"${ev}
규칙:
1. 정식 출시된 모델이면 exists:true와 실제 물리 규격(variants[], 최대 3개)만 간결하게 출력. 미출시/허구/모순 모델만 {"exists":false} 반환.
2. 포괄 라인업 검색(예: "맥북프로 m2")은 물리 섀시가 다른 서브모델(13형 M2 / 14형 M2 Pro·Max / 16형 M2 Pro·Max)을 절대 1개로 합치지 말고 각각 variants[]에 분리.
3. ThinkPad P16(2.95kg/94Wh) ≠ P16v(2.22kg/90Wh) ≠ P16s(1.71kg/75Wh) 등 유사 모델 스펙 혼합 금지.
4. 가격·홍보문구·"Up to"·한자 금지. 배터리 Wh는 정격 숫자('시간' 금지), 벤치마크는 Geekbench 6만. 마크다운 없이 1줄 순수 JSON만 출력.

스키마:
{"exists":true,"canonicalName":"Official Name","shortName":"Short Name","brand":"Brand","domain":"mac|laptop|desktop|phone|tablet|umpc|console|camera|audio|monitor|wearable|gpu|cpu","categoryLabel":"한글 카테고리","releaseYear":2024,"relatedModels":["타모델1","타모델2"],"defaultVariantIdx":0,"variants":[{"name":"14형 (M2 Pro·Max, 2023)","screenInch":14.2,"resolution":"3024×1964","panelType":"Mini-LED","refreshHz":120,"nits":1000,"batteryWh":70,"weightKg":1.6,"baseCpu":"Apple M2 Pro (10코어)","cpuOptions":["Apple M2 Pro (10코어)","Apple M2 Pro (12코어)","Apple M2 Max (12코어)"],"gpuOptions":["16코어 GPU","19코어 GPU","30코어 GPU","38코어 GPU"],"ramOptionsGb":[16,32,64,96],"storageOptionsGb":[512,1024,2048,4096],"ramExpandable":false,"maxRamGb":96,"portsSummary":"Thunderbolt 4 ×3, HDMI 2.1, SDXC, MagSafe 3"}],"sensorMp":null,"burstFps":null,"ibisStops":null,"batteryHours":null,"weightG":null,"ancDb":null}`;
}

const COMPUTING_DOMAINS = new Set([
  "mac",
  "laptop",
  "desktop",
  "phone",
  "tablet",
  "umpc",
  "console",
  "gpu",
  "cpu",
  "other",
]);

async function compileWithLiveGeekbench(
  facts: RawHardwareFacts,
  skipLiveBenchmarks = false
): Promise<UniversalDeviceSpec> {
  if (skipLiveBenchmarks || !COMPUTING_DOMAINS.has(facts.domain)) {
    return compileUniversalSpec(facts);
  }

  const isLaptopContext =
    facts.domain === "laptop" || facts.domain === "mac" || facts.domain === "umpc";

  const chipBenchmarks: ChipBenchmarksMap = { cpu: {}, gpu: {} };

  if (facts.subModels && facts.subModels.length > 0) {
    const uniqueCpuByName = new Map<string, { ids: string[]; cpuCores?: number | null }>();
    const uniqueGpuByName = new Map<string, { ids: string[]; vramGb?: number | null }>();

    for (const sm of facts.subModels) {
      for (const p of sm.processors) {
        const key = p.cpuName.trim();
        if (!key) continue;
        const entry = uniqueCpuByName.get(key) ?? { ids: [], cpuCores: p.cpuCores };
        entry.ids.push(p.id);
        uniqueCpuByName.set(key, entry);
      }
      for (const g of sm.gpus) {
        const key = g.gpuName.trim();
        if (!key) continue;
        const entry = uniqueGpuByName.get(key) ?? { ids: [], vramGb: g.vramGb };
        entry.ids.push(g.id);
        uniqueGpuByName.set(key, entry);
      }
    }

    const cpuJobs = Array.from(uniqueCpuByName.entries()).slice(0, 6);
    const gpuJobs = Array.from(uniqueGpuByName.entries()).slice(0, 6);

    await Promise.all([
      ...cpuJobs.map(async ([name, meta]) => {
        const liveCpu =
          facts.domain === "gpu"
            ? null
            : await fetchLiveGeekbenchCpu([name], GEEKBENCH_LIVE_TIMEOUT_MS);
        const sane = validateHardwareSanity({
          domain: facts.domain,
          cpuName: name,
          cpuCores: meta.cpuCores,
          liveCpu,
        });
        for (const id of meta.ids) {
          chipBenchmarks.cpu[id] = {
            single: sane.gb6Single,
            multi: sane.gb6Multi,
            source: sane.cpuSource,
          };
        }
      }),
      ...gpuJobs.map(async ([name, meta]) => {
        const liveCompute =
          facts.domain === "cpu"
            ? null
            : await fetchLiveGeekbenchCompute([name], GEEKBENCH_LIVE_TIMEOUT_MS, isLaptopContext);
        const sane = validateHardwareSanity({
          domain: facts.domain,
          gpuName: name,
          vramGb: meta.vramGb,
          liveCompute,
        });
        for (const id of meta.ids) {
          chipBenchmarks.gpu[id] = {
            compute: sane.gb6Compute,
            source: sane.computeSource,
          };
        }
      }),
    ]);

    return compileUniversalSpec(facts, { chipBenchmarks });
  }

  const cpuCandidates = [facts.cpuName, facts.trims?.[0]?.cpuName, facts.canonicalName].filter(
    (s): s is string => Boolean(s && s.trim().length >= 3)
  );
  const gpuCandidates = [facts.gpuName, facts.trims?.[0]?.gpuName, facts.cpuName].filter(
    (s): s is string => Boolean(s && s.trim().length >= 3)
  );

  const [liveCpu, liveCompute] = await Promise.all([
    facts.domain === "gpu"
      ? Promise.resolve(null)
      : fetchLiveGeekbenchCpu(cpuCandidates, GEEKBENCH_LIVE_TIMEOUT_MS),
    facts.domain === "cpu"
      ? Promise.resolve(null)
      : fetchLiveGeekbenchCompute(gpuCandidates, GEEKBENCH_LIVE_TIMEOUT_MS, isLaptopContext),
  ]);

  return compileUniversalSpec(facts, { liveCpu, liveCompute });
}

type GeminiCallResult =
  | { status: "ok"; facts: RawHardwareFacts }
  | { status: "not_found" }
  | { status: "rate_limited" }
  | { status: "daily_exhausted" }
  | { status: "model_missing" }
  | { status: "error" };

async function callGeminiModel(
  model: GeminiGroundedModel,
  apiKey: string,
  prompt: string,
  timeoutMs: number,
  mode: "grounded" | "json"
): Promise<GeminiCallResult> {
  const runOnce = async (withThinkingZero: boolean): Promise<GeminiCallResult | { retryWithoutThinking: true }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1500, timeoutMs));

    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.1,
        maxOutputTokens: 4096,
      };
      if (mode === "json") {
        generationConfig.responseMimeType = "application/json";
      }
      if (withThinkingZero && model.startsWith("gemini-2.5")) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const body: Record<string, unknown> = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig,
      };
      if (mode === "grounded") {
        body.tools = [{ google_search: {} }];
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(body),
      });

      if (res.status === 429) {
        const errTxt = await res.text().catch(() => "");
        const isDaily = /per day|daily/i.test(errTxt);
        console.warn(`[DELTA] gemini(${mode}) ${model} HTTP 429 (${isDaily ? "daily_rpd" : "rpm"})`);
        return { status: isDaily ? "daily_exhausted" : "rate_limited" };
      }
      if (res.status === 404) {
        console.warn(`[DELTA] gemini(${mode}) ${model} HTTP 404`);
        return { status: "model_missing" };
      }
      if (res.status === 400 && withThinkingZero) {
        const errTxt = await res.text().catch(() => "");
        if (/thinking/i.test(errTxt)) {
          return { retryWithoutThinking: true };
        }
        console.warn(`[DELTA] gemini(${mode}) ${model} HTTP 400`);
        return { status: "error" };
      }
      if (!res.ok) {
        console.warn(`[DELTA] gemini(${mode}) ${model} HTTP ${res.status}`);
        return { status: "error" };
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("\n") ?? "";
      const parsed = extractJsonObject(text);
      if (!parsed) {
        console.warn(`[DELTA] gemini(${mode}) ${model} json_parse_failed len=${text.length}`);
        return { status: "error" };
      }
      if (parsed.status === "not_found" || parsed.exists === false) {
        return { status: "not_found" };
      }

      const facts = extractRawHardwareFacts(parsed.facts ?? parsed.device ?? parsed);
      if (!facts) {
        console.warn(`[DELTA] gemini(${mode}) ${model} extractRawHardwareFacts null`);
        return { status: "error" };
      }
      return { status: "ok", facts };
    } catch {
      return { status: "error" };
    } finally {
      clearTimeout(timer);
    }
  };

  const first = await runOnce(true);
  if ("retryWithoutThinking" in first) {
    const second = await runOnce(false);
    return "retryWithoutThinking" in second ? { status: "error" } : second;
  }
  return first;
}

export const WORKERS_AI_MAX_TOKENS = 3072;

async function callWorkersAiFallback(
  ai: WorkersAiLike,
  prompt: string
): Promise<{ status: "ok"; facts: RawHardwareFacts } | { status: "not_found" } | { status: "error" }> {
  const models = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct-fast"];
  for (const model of models) {
    try {
      const res = (await ai.run(model, {
        messages: [
          {
            role: "system",
            content:
              "Return ONLY a single valid minified JSON object matching the exact schema. Use Geekbench 6 scale ONLY (never Cinebench or 3DMark). Never output 'Up to' RAM, prices, or Chinese/Japanese characters.",
          },
          { role: "user", content: prompt },
        ],
        max_tokens: WORKERS_AI_MAX_TOKENS,
        temperature: 0.1,
      })) as { response?: string | Record<string, unknown> };

      const raw = typeof res?.response === "string" ? res.response : JSON.stringify(res?.response ?? "");
      const parsed = extractJsonObject(raw);
      if (!parsed) {
        console.warn(`[DELTA] workers-ai ${model} parse_failed len=${raw.length}`);
        continue;
      }
      if (parsed.status === "not_found" || parsed.exists === false) {
        console.warn(`[DELTA] workers-ai ${model} returned not_found`);
        continue;
      }
      const facts = extractRawHardwareFacts(parsed.facts ?? parsed.device ?? parsed);
      if (facts) return { status: "ok", facts };
      console.warn(`[DELTA] workers-ai ${model} extractRawHardwareFacts null`);
    } catch (err) {
      console.warn(`[DELTA] workers-ai ${model} err=${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
  }
  return { status: "error" };
}

async function queryOpenWorldUniversal(
  rawQuery: string,
  guard: QueryGuardResult,
  options: ResolveQueryOptions = {}
): Promise<{
  spec: UniversalDeviceSpec;
  source: "gemini" | "workers-ai" | "evidence";
  unverifiedFallback: boolean;
} | null> {
  const env = options.runtimeEnvOverride ?? (await getRuntimeEnv());
  const apiKey = env.GEMINI_API_KEY?.trim() || null;
  const ai = env.AI ?? null;

  // Gather live external evidence in parallel (Wikipedia KO/EN + Wikidata + Geekbench 6)
  const evidencePromise: Promise<GatheredEvidenceBundle> = options.evidenceBundleOverride
    ? Promise.resolve(options.evidenceBundleOverride)
    : options.skipLiveEvidence
    ? Promise.resolve(emptyEvidenceBundle(rawQuery))
    : gatherOpenWorldEvidence(rawQuery, EVIDENCE_TIMEOUT_MS);

  const exhaustedOrMissingModels = new Set<GeminiGroundedModel>();

  // Stage 1: Gemini + Google Search Grounding (ultra-compact <500 token schema, maxOutputTokens: 4096)
  if (apiKey) {
    const directPrompt = buildCompactVariantsPrompt(rawQuery, "");
    for (let idx = 0; idx < GEMINI_GROUNDED_MODEL_POOL.length; idx++) {
      const model = GEMINI_GROUNDED_MODEL_POOL[idx];
      const timeout = idx <= 1 ? GEMINI_GROUNDED_TIMEOUT_MS : 5500;
      let res = await callGeminiModel(model, apiKey, directPrompt, timeout, "grounded");

      if (res.status === "rate_limited") {
        const jitterMs = 600 + Math.floor(Math.random() * 500);
        await new Promise((r) => setTimeout(r, jitterMs));
        res = await callGeminiModel(model, apiKey, directPrompt, 5500, "grounded");
      }

      if (res.status === "daily_exhausted" || res.status === "model_missing") {
        exhaustedOrMissingModels.add(model);
        continue;
      }

      if (res.status === "not_found") {
        const bundle = await evidencePromise;
        // Never allow an LLM false negative to override verified Wikipedia/Wikidata/Geekbench existence!
        if (!hasRealLiveEvidence(bundle)) return null;
        continue;
      }

      if (res.status === "ok") {
        const compiled = await compileWithLiveGeekbench(res.facts, Boolean(options.skipLiveEvidence));
        if (isUniversalCompatibleWithGuard(compiled, guard)) {
          return { spec: compiled, source: "gemini", unverifiedFallback: false };
        }
      }
    }
  }

  const evidenceBundle = await evidencePromise;
  const enrichedPrompt = buildCompactVariantsPrompt(rawQuery, evidenceBundle.combinedText);

  // Stage 2: Non-grounded Gemini JSON mode (with live Wikipedia/Wikidata/Geekbench evidence injected)
  if (apiKey) {
    for (const model of GEMINI_GROUNDED_MODEL_POOL) {
      if (exhaustedOrMissingModels.has(model)) continue;
      const res = await callGeminiModel(model, apiKey, enrichedPrompt, GEMINI_DIRECT_TIMEOUT_MS, "json");
      if (res.status === "not_found" && !hasRealLiveEvidence(evidenceBundle)) return null;
      if (res.status === "ok") {
        const compiled = await compileWithLiveGeekbench(res.facts, Boolean(options.skipLiveEvidence));
        if (isUniversalCompatibleWithGuard(compiled, guard)) {
          return { spec: compiled, source: "gemini", unverifiedFallback: false };
        }
      }
    }
  }

  // Stage 3: Cloudflare Workers AI fallback (explicit max_tokens: 3072 — NEVER persisted to D1!)
  if (ai) {
    const aiRes = await callWorkersAiFallback(ai, enrichedPrompt);
    if (aiRes.status === "not_found" && !hasRealLiveEvidence(evidenceBundle)) return null;
    if (aiRes.status === "ok") {
      const compiled = await compileWithLiveGeekbench(aiRes.facts, Boolean(options.skipLiveEvidence));
      if (isUniversalCompatibleWithGuard(compiled, guard)) {
        return { spec: compiled, source: "workers-ai", unverifiedFallback: true };
      }
    }
  }

  // Stage 4: Live Evidence Synthesizer (zero-downtime fallback when all LLM stages hit 429/outage)
  // Strictly requires real external Wikipedia / Wikidata / Geekbench evidence so fake queries stay not_found!
  const synthFacts = synthesizeFactsFromLiveEvidence(evidenceBundle, guard);
  if (synthFacts) {
    const compiled = await compileWithLiveGeekbench(synthFacts, Boolean(options.skipLiveEvidence));
    if (isUniversalCompatibleWithGuard(compiled, guard)) {
      return { spec: compiled, source: "evidence", unverifiedFallback: false };
    }
  }

  return null;
}

export interface ResolveQueryOptions {
  skipNetwork?: boolean;
  forceRefresh?: boolean;
  /** Test-only dependency injection for D1 / AI / Gemini env */
  runtimeEnvOverride?: CloudflareRuntimeEnv;
  /** Test-only flag to skip outbound wiki/geekbench fetches while testing D1 persistence rules */
  skipLiveEvidence?: boolean;
  /** Test-only injected live evidence bundle for deterministic Stage 4 resilience testing */
  evidenceBundleOverride?: GatheredEvidenceBundle;
}

/**
 * DELTA. V4.1 Zero-Downtime 4-Stage Open-World Resolver (ZERO static device catalog seeds!):
 * 0) Hard contradiction / fictional future generation gate (0ms)
 * 1) Cloudflare D1 `v11:` persistent cache (bypassed when `forceRefresh: true`)
 * 2) Stage 1: Gemini + Google Search Grounding (compact `variants[]`, maxOutputTokens: 4096, thinkingBudget: 0)
 * 3) Stage 2: Non-grounded Gemini JSON mode with live Wikipedia/Wikidata/Geekbench evidence
 * 4) Stage 3: Cloudflare Workers AI (`max_tokens: 3072`, `unverifiedFallback: true` — NEVER written to D1)
 * 5) Stage 4: Live Evidence Synthesizer + live Geekbench 6 (zero-downtime when all LLM quotas are exhausted)
 */
export async function resolveDeviceQuery(
  rawQuery: string,
  options: ResolveQueryOptions = {}
): Promise<ResolveResult> {
  const cleaned = rawQuery.trim();
  if (!cleaned) {
    return {
      status: "not_found",
      query: "",
      reason: "조회할 기기명을 입력해 주세요.",
      suggestions: buildCatalogSuggestions(""),
    };
  }

  const guard = inspectQueryIdentity(cleaned);

  if (guard.contradictory) {
    return {
      status: "not_found",
      query: cleaned,
      reason: guard.reason ?? "입력한 브랜드·칩셋 조합의 정식 출시 모델을 찾을 수 없습니다.",
      suggestions: buildCatalogSuggestions(cleaned),
    };
  }

  const unreleasedReason = isDefinitelyUnreleased(guard, cleaned);
  if (unreleasedReason) {
    return {
      status: "not_found",
      query: cleaned,
      reason: unreleasedReason,
      suggestions: buildCatalogSuggestions(cleaned),
    };
  }

  const hint = extractTrimHints(cleaned);
  const aliasKey = buildD1CacheKey(hint.baseQuery);
  const rawKey = buildD1CacheKey(cleaned);
  const slugGuessKey = buildD1SlugKey(cleaned);
  const lookupKeys = Array.from(new Set([aliasKey, rawKey, slugGuessKey]));

  if (!options.forceRefresh) {
    const d1Hit = await readD1Universal(lookupKeys, options.runtimeEnvOverride);
    if (d1Hit && isUniversalCompatibleWithGuard(d1Hit, guard)) {
      const legacy = universalToLegacyShim(d1Hit);
      return {
        status: "found",
        source: "d1",
        device: legacy,
        universal: d1Hit,
        pinnedTrimId: d1Hit.trims[0]?.id ?? "standard",
        unverifiedFallback: false,
      };
    }
  }

  if (!options.skipNetwork) {
    const resolved = await queryOpenWorldUniversal(cleaned, guard, options);
    if (resolved) {
      // V3.4 Hard Rule: ONLY verified web-grounded Gemini specs may persist to D1!
      if (shouldPersistToD1(resolved.source, resolved.unverifiedFallback)) {
        await writeD1Universal(aliasKey, resolved.spec, options.runtimeEnvOverride);
        if (rawKey !== aliasKey) {
          await writeD1Universal(rawKey, resolved.spec, options.runtimeEnvOverride);
        }
      }
      const legacy = universalToLegacyShim(resolved.spec);
      return {
        status: "found",
        source: resolved.source,
        device: legacy,
        universal: resolved.spec,
        pinnedTrimId: resolved.spec.trims[0]?.id ?? "standard",
        unverifiedFallback: resolved.unverifiedFallback,
      };
    }
  }

  return {
    status: "not_found",
    query: cleaned,
    reason: `'${cleaned}'에 해당하는 정식 출시 기기를 확인하지 못했습니다. 정확한 모델명 또는 아래 대표 기기로 조회해 보세요.`,
    suggestions: buildCatalogSuggestions(cleaned),
  };
}
