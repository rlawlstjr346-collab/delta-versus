import {
  buildCatalogSuggestions,
  expandKoreanShorthand,
  extractTrimHints,
  inspectQueryIdentity,
  type QueryGuardResult,
} from "./catalog";
import { compileUniversalSpec, extractRawHardwareFacts, type RawHardwareFacts } from "./compiler";
import { fetchLiveGeekbenchCompute, fetchLiveGeekbenchCpu } from "./geekbench";
import type { ResolveResult, SuggestItem, UniversalDeviceSpec } from "./types";
import {
  isUniversalCompatibleWithGuard,
  normalizeUniversalSpec,
  slugifyTech,
  universalToLegacyShim,
} from "./universal";

export const D1_CACHE_PREFIX = "v9:";
const D1_SLUG_PREFIX = "v9:slug:";
const EVIDENCE_TIMEOUT_MS = 2200;
const GEMINI_GROUNDED_TIMEOUT_MS = 9000;
const GEEKBENCH_LIVE_TIMEOUT_MS = 2600;
const MAX_MEMORY_CACHE = 180;

export const GEMINI_GROUNDED_MODEL_POOL = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-2.0-flash",
] as const;

export type GeminiGroundedModel = (typeof GEMINI_GROUNDED_MODEL_POOL)[number];

/**
 * Only web-grounded Gemini specs are allowed to persist to Cloudflare D1 `device_cache`.
 * Ungrounded Workers AI fallback responses MUST NEVER pollute D1!
 */
export function shouldPersistToD1(
  source: "gemini" | "workers-ai",
  unverifiedFallback: boolean
): boolean {
  return source === "gemini" && !unverifiedFallback;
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
      if (normalized) {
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

    const pattern = `%${(expanded || q).replace(/[%_]/g, "")}%`;
    const res = q
      ? await db
          .prepare(
            "SELECT payload FROM device_cache WHERE cache_key LIKE 'v9:slug:%' AND (lower(cache_key) LIKE ?1 OR lower(payload) LIKE ?1) ORDER BY updated_at DESC LIMIT ?2"
          )
          .bind(pattern, limit * 2)
          .all<{ payload?: string }>()
      : await db
          .prepare("SELECT payload FROM device_cache WHERE cache_key LIKE 'v9:slug:%' ORDER BY updated_at DESC LIMIT ?1")
          .bind(limit)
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

async function fetchWikiEvidence(query: string, lang: "ko" | "en", timeoutMs: number): Promise<string | null> {
  const openUrl = `https://${lang}.wikipedia.org/w/api.php?action=opensearch&limit=2&namespace=0&format=json&search=${encodeURIComponent(query)}`;
  const data = await fetchJsonWithTimeout<[string, string[], string[], string[]]>(openUrl, Math.min(timeoutMs, 1300));
  const title = data?.[1]?.[0];
  if (!title) return null;

  const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const sum = await fetchJsonWithTimeout<{ title?: string; extract?: string }>(summaryUrl, Math.min(timeoutMs, 1100));
  if (!sum?.extract) return `${lang.toUpperCase()} Wiki: ${title}`;
  return `${lang.toUpperCase()} Wiki [${sum.title ?? title}]: ${sum.extract.slice(0, 300)}`;
}

async function fetchWikidataEvidence(query: string, timeoutMs: number): Promise<string | null> {
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(query)}&language=en&uselang=en&format=json&limit=2`;
  const data = await fetchJsonWithTimeout<{ search?: Array<{ label?: string; description?: string }> }>(
    url,
    Math.min(timeoutMs, 1400)
  );
  const hit = data?.search?.[0];
  if (!hit?.label) return null;
  return `Wikidata [${hit.label}]: ${hit.description ?? ""}`;
}

async function fetchGeekbenchEvidence(query: string, timeoutMs: number): Promise<string | null> {
  const expanded = expandKoreanShorthand(query);
  if (!/[a-z0-9]/i.test(expanded)) return null;
  const url = `https://browser.geekbench.com/v6/cpu/search?q=${encodeURIComponent(expanded)}`;
  const html = await fetchTextWithTimeout(url, Math.min(timeoutMs, 1700));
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
  const html = await fetchTextWithTimeout(url, Math.min(timeoutMs, 2100));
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

async function gatherOpenWorldEvidence(rawQuery: string, timeoutMs: number): Promise<string> {
  const expanded = expandKoreanShorthand(rawQuery);
  const enQuery = expanded !== rawQuery.toLowerCase() ? expanded : rawQuery;
  const settled = await Promise.allSettled([
    fetchWebSearchEvidence(rawQuery, timeoutMs),
    fetchWikiEvidence(rawQuery, "ko", timeoutMs),
    fetchWikiEvidence(enQuery, "en", timeoutMs),
    fetchWikidataEvidence(enQuery, timeoutMs),
    fetchGeekbenchEvidence(enQuery, timeoutMs),
  ]);
  return settled
    .map((r) => (r.status === "fulfilled" ? r.value : null))
    .filter((v): v is string => Boolean(v))
    .join("\n");
}

// ============================================================================
// ATOMIC HARDWARE FACTS PROMPT (ZERO PROSE, ZERO PEERS, GEEKBENCH 6 UNIFIED)
// ============================================================================

function buildAtomicFactsPrompt(rawQuery: string, evidence: string): string {
  const evidenceBlock = evidence ? `\n[외부 근거]\n${evidence}\n` : "";

  return `전 세계 정식 출시 테크 기기의 원자 하드웨어 팩트(RawHardwareFacts) JSON 추출기. 검색어: "${rawQuery}"${evidenceBlock}
필수 규칙:
1. Google Search와 제조사 공식 스펙·Geekbench 6 실측 근거로 사실만 추출하라. 가격(원/만원/$), 홍보 문구, "Up to ..." 범위 표기 절대 금지!
2. 오직 미출시 허구 모델(맥미니 M7, 아이폰 99, RTX 9090)이나 물리적 모순(맥북 라이젠)만 {"status":"not_found"} 반환.
3. 세부 세대 없는 시리즈명은 현행 대표 정식 출시 모델로 채우고 relatedModels에 타 세대·파생 3~4개 기재.
4. specGroups·checkPoints·peers는 절대 생성하지 마라(서버 컴파일러가 결정론적으로 조립함).
5. 모든 컴퓨팅 기기(mac/laptop/desktop/phone/tablet/umpc/console/gpu/cpu)의 벤치마크는 **오직 Geekbench 6 단일 척도**만 기입하라:
   - gb6Single: Geekbench 6 Single-Core 점수 (Cinebench 2024 절대 금지!)
   - gb6Multi: Geekbench 6 Multi-Core 점수 (반드시 gb6Single의 2~8배 수준, Cinebench R23/2024 절대 금지!)
   - gb6Compute: Geekbench 6 Compute OpenCL/Metal 점수 (3DMark Time Spy 절대 금지!)
6. 기본 대표 트림(trims[0])의 실제 장착 수치만 기입:
   - installedRamGb: 기본 출고 단일 정수(예: 16 또는 32; "Up to 96GB" 절대 금지!), maxRamGb: 최대 지원 용량 정수
   - brightnessNits: 기본 트림 표준 패널 밝기(nits)
   - batteryWh: 노트북 물리 정격 Wh(25~105 범위 숫자 — '시간' 절대 금지!)
   - weightKg: 노트북 본체 무게(kg 소수 2자리)
   - cpuName / gpuName: 정확한 영문 정식 칩 모델명 (노트북 외장 GPU는 반드시 "Laptop GPU" 또는 정식 모바일 명칭 표기!)
7. 단일 정식 SKU 물리 제원 고정 (유사 라인업 스펙 혼합 절대 금지):
   - 선택한 단일 정식 모델의 공식 PSREF/제조사 규격서 제원만 일관되게 추출하라.
   - MacBook Pro 13 (M2, 2022) 확정 시 13형 공식 사양(500 nits, 58.2 Wh, 1.40 kg)만 기입하고 14형 M2 Pro(1000 nits, 1.60 kg) 제원을 절대 섞지 마라. MacBook Air 15 (M4, 2025)는 15.3형 공식 사양(500 nits, 66.5 Wh, 1.51 kg, 16GB RAM)을 정확히 추출하라.
   - ThinkPad P16(풀체급 약 2.95kg/94Wh), P16v(밸류 약 2.22kg/90Wh), P16s(슬림 약 1.71~1.82kg/57~86Wh)처럼 접미사 한 글자로 섀시가 다른 모델의 무게·배터리·CPU/GPU를 절대 타 라인업과 섞지 마라.
8. 중국어·일본어 한자 절대 금지. 마크다운/줄바꿈 없는 1줄(minified) 순수 JSON 객체 하나만 출력.

스키마(실제 기기 원자 팩트로 치환):
{"status":"verified_released","facts":{"slug":"kebab-id","canonicalName":"Official Brand Model Name","shortName":"Short Name","brand":"Brand","domain":"mac|laptop|desktop|phone|tablet|umpc|console|camera|audio|monitor|wearable|gpu|cpu","categoryLabel":"한글 세부 카테고리","releaseYear":<연도정수>,"aliases":["별칭"],"relatedModels":["타세대1","타세대2","타세대3"],"trims":[{"id":"t1","label":"대표 트림 한줄","cpuName":"Exact CPU Name","cpuCores":<코어정수>,"gpuName":"Exact GPU Name","vramGb":<전용VRAM정수또는null>,"installedRamGb":<장착RAM정수>,"storageGb":<SSD_GB정수>}],"cpuName":"Exact CPU Name","cpuCores":<코어정수>,"gpuName":"Exact GPU Name","vramGb":<정수또는null>,"installedRamGb":<정수>,"storageGb":<정수>,"ramStandard":"DDR5-5600 또는 통합 메모리","ramExpandable":<true|false>,"ramSlotsCount":<0|1|2>,"maxRamGb":<정수>,"gb6Single":<GB6싱글정수>,"gb6Multi":<GB6멀티정수>,"gb6Compute":<GB6컴퓨트정수>,"screenInch":<숫자>,"resolution":"해상도","panelType":"IPS|OLED|Mini-LED|TN|VA","refreshHz":<정수>,"colorGamut":"색역","brightnessNits":<정수>,"batteryWh":<숫자>,"batteryMah":<스마트폰mAh정수또는null>,"chargerSpec":"충전 W 규격","ports":["포트1","포트2","포트3"],"weightKg":<소수2자리>,"weightG":<소형기기g정수또는null>,"tdpW":<정수또는null>,"sensorMp":<카메라MP또는null>,"burstFps":<카메라fps또는null>,"ibisStops":<스톱또는null>,"cipaShots":<매수또는null>,"batteryHours":<오디오/워치시간또는null>,"driverMm":<mm또는null>,"btVersion":<숫자또는null>,"ancDb":<dB또는null>,"responseMs":<모니터ms또는null>,"ppiDensity":<PPI또는null>,"bandwidthGbps":<GPU대역폭또는null>,"boostGhz":<CPU클럭또는null>,"l3CacheMb":<L3캐시또는null>,"sources":["제조사 공식 제원"]}}`;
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

async function callGeminiGrounded(
  model: GeminiGroundedModel,
  apiKey: string,
  prompt: string,
  timeoutMs: number
): Promise<
  | { status: "ok"; facts: RawHardwareFacts }
  | { status: "not_found" }
  | { status: "rate_limited" }
  | { status: "error" }
> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1500, timeoutMs));

  try {
    const generationConfig: Record<string, unknown> = {
      temperature: 0.1,
      maxOutputTokens: 1800,
    };
    if (model === "gemini-2.5-flash") {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig,
      }),
    });

    if (res.status === 429) {
      const errTxt = await res.text().catch(() => "");
      console.warn(`[DELTA] gemini ${model} HTTP 429 (${/per day/i.test(errTxt) ? "daily_rpd" : "rpm"})`);
      return { status: /per day/i.test(errTxt) ? "error" : "rate_limited" };
    }
    if (!res.ok) {
      console.warn(`[DELTA] gemini ${model} HTTP ${res.status}`);
      return { status: "error" };
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("\n") ?? "";
    const parsed = extractJsonObject(text);
    if (!parsed) return { status: "error" };
    if (parsed.status === "not_found") return { status: "not_found" };

    const facts = extractRawHardwareFacts(parsed.facts ?? parsed.device ?? parsed);
    if (!facts) return { status: "error" };
    return { status: "ok", facts };
  } catch {
    return { status: "error" };
  } finally {
    clearTimeout(timer);
  }
}

async function callWorkersAiFallback(
  ai: WorkersAiLike,
  prompt: string
): Promise<{ status: "ok"; facts: RawHardwareFacts } | { status: "not_found" } | { status: "error" }> {
  const models = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.2-3b-instruct"];
  for (const model of models) {
    try {
      const res = (await ai.run(model, {
        messages: [
          {
            role: "system",
            content:
              "Return ONLY a single valid minified JSON object matching the exact RawHardwareFacts schema. Use Geekbench 6 scale ONLY (never Cinebench or 3DMark). Never output 'Up to' RAM, prices, or Chinese/Japanese characters.",
          },
          { role: "user", content: prompt },
        ],
        max_tokens: 1600,
        temperature: 0.1,
      })) as { response?: string | Record<string, unknown> };

      const raw = typeof res?.response === "string" ? res.response : JSON.stringify(res?.response ?? "");
      const parsed = extractJsonObject(raw);
      if (!parsed) {
        console.warn(`[DELTA] workers-ai ${model} parse_failed len=${raw.length}`);
        continue;
      }
      if (parsed.status === "not_found") {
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
  source: "gemini" | "workers-ai";
  unverifiedFallback: boolean;
} | null> {
  const env = options.runtimeEnvOverride ?? (await getRuntimeEnv());
  const apiKey = env.GEMINI_API_KEY?.trim() || null;
  const ai = env.AI ?? null;
  if (!apiKey && !ai) return null;

  const evidencePromise = options.skipLiveEvidence
    ? Promise.resolve("")
    : gatherOpenWorldEvidence(rawQuery, EVIDENCE_TIMEOUT_MS);

  // 1) Diversified Google Search Grounding model pool (independent RPM buckets + jitter backoff on 429)
  if (apiKey) {
    const directPrompt = buildAtomicFactsPrompt(rawQuery, "");
    for (let idx = 0; idx < GEMINI_GROUNDED_MODEL_POOL.length; idx++) {
      const model = GEMINI_GROUNDED_MODEL_POOL[idx];
      const timeout = idx <= 1 ? GEMINI_GROUNDED_TIMEOUT_MS : 6000;
      let res = await callGeminiGrounded(model, apiKey, directPrompt, timeout);

      if (res.status === "rate_limited") {
        // Short jittered backoff once before moving to next independent model bucket
        const jitterMs = 650 + Math.floor(Math.random() * 550);
        await new Promise((r) => setTimeout(r, jitterMs));
        res = await callGeminiGrounded(model, apiKey, directPrompt, 6000);
      }

      if (res.status === "not_found") return null;
      if (res.status === "ok") {
        const compiled = await compileWithLiveGeekbench(res.facts, Boolean(options.skipLiveEvidence));
        if (isUniversalCompatibleWithGuard(compiled, guard)) {
          return { spec: compiled, source: "gemini", unverifiedFallback: false };
        }
      }
    }
  }

  // 2) Ungrounded Workers AI fallback — explicitly marked `unverifiedFallback: true` (NEVER persisted to D1!)
  if (ai) {
    const evidence = await evidencePromise;
    const enrichedPrompt = buildAtomicFactsPrompt(rawQuery, evidence);
    const aiRes = await callWorkersAiFallback(ai, enrichedPrompt);
    if (aiRes.status === "not_found") return null;
    if (aiRes.status === "ok") {
      const compiled = await compileWithLiveGeekbench(aiRes.facts, Boolean(options.skipLiveEvidence));
      if (isUniversalCompatibleWithGuard(compiled, guard)) {
        return { spec: compiled, source: "workers-ai", unverifiedFallback: true };
      }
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
}

/**
 * DELTA. V3.4 Pure 100% Open-World Resolver (ZERO static device catalog seeds!):
 * 0) Hard contradiction / fictional future generation gate (0ms)
 * 1) Cloudflare D1 `v9:` persistent cache (bypassed when `forceRefresh: true`)
 * 2) Diversified Gemini Grounding pool (2.5-flash -> 2.5-flash-lite -> 3.1-flash-lite -> 2.0-flash)
 *    + Official Geekbench Charts / Strict P75 live lookup
 * 3) Ungrounded Workers AI fallback (`unverifiedFallback: true` — NEVER written to D1!)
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
