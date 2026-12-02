import {
  buildCatalogSuggestions,
  expandKoreanShorthand,
  extractTrimHints,
  inspectQueryIdentity,
  type QueryGuardResult,
} from "./catalog";
import type { ResolveResult, SuggestItem, UniversalDeviceSpec } from "./types";
import {
  isUniversalCompatibleWithGuard,
  normalizeUniversalSpec,
  slugifyTech,
  universalToLegacyShim,
} from "./universal";

export const D1_CACHE_PREFIX = "v7:";
const D1_SLUG_PREFIX = "v7:slug:";
const EVIDENCE_TIMEOUT_MS = 2400;
const GEMINI_GROUNDED_TIMEOUT_MS = 9500;
const MAX_MEMORY_CACHE = 180;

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

async function readD1Universal(keys: string[]): Promise<UniversalDeviceSpec | null> {
  for (const k of keys) {
    const mem = memoryCache.get(k);
    if (mem) return mem;
  }

  try {
    const env = await getRuntimeEnv();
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
        setMemoryCached(k, normalized);
        return normalized;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function writeD1Universal(aliasKey: string, spec: UniversalDeviceSpec): Promise<void> {
  const slugKey = buildD1SlugKey(spec.slug);
  setMemoryCached(aliasKey, spec);
  setMemoryCached(slugKey, spec);

  try {
    const env = await getRuntimeEnv();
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
            "SELECT payload FROM device_cache WHERE cache_key LIKE 'v7:slug:%' AND (lower(cache_key) LIKE ?1 OR lower(payload) LIKE ?1) ORDER BY updated_at DESC LIMIT ?2"
          )
          .bind(pattern, limit * 2)
          .all<{ payload?: string }>()
      : await db
          .prepare("SELECT payload FROM device_cache WHERE cache_key LIKE 'v7:slug:%' ORDER BY updated_at DESC LIMIT ?1")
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

async function gatherOpenWorldEvidence(rawQuery: string, timeoutMs: number): Promise<string> {
  const expanded = expandKoreanShorthand(rawQuery);
  const enQuery = expanded !== rawQuery.toLowerCase() ? expanded : rawQuery;
  const settled = await Promise.allSettled([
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
// DOMAIN-FIXED COMPACT PROMPT (ZERO PEERS! FAST & 100% ALIGNED SLOTS)
// ============================================================================

function buildUniversalPrompt(rawQuery: string, evidence: string): string {
  const evidenceBlock = evidence ? `\n[외부 근거]\n${evidence}\n` : "";

  return `전 세계 정식 출시 테크 기기 공인 실측 스펙 JSON 엔진. 검색어: "${rawQuery}"${evidenceBlock}
규칙:
1. Google Search와 공식 제조사 제원/공인 벤치마크(Geekbench 6, Cinebench R23, UL 3DMark, Notebookcheck, DPReview, RTINGS, TechPowerUp) 실측 수치만 작성. 가격(원/만원/$) 절대 금지.
2. 오직 미출시 허구 모델(맥미니 M7, 아이폰 99, RTX 9090)이나 물리적 모순(맥북 라이젠)만 {"status":"not_found"} 반환.
3. 세부 세대 없는 시리즈명("씽크패드 p16s", "소니 a7c", "에어팟 프로")은 현행 대표 정식 출시 모델로 채우고 relatedModels에 타 세대/파생 3~4개 기재.
4. 주변 비교 피어(peers)는 절대 생성하지 마라(오직 검색 기기 1개 정보만 반환).
5. domain에 따라 아래 고정 metrics 숫자 키와 물리 단위를 100% 정확히 지켜 채워라(절대 단위 혼용 금지, 절대 임의 숫자/고정 예시값 복사 금지 — 반드시 "${rawQuery}" 기기 본연의 실제 공식 제원과 벤치마크 수치를 기입하라!):
   - mac / laptop: gb6_single(점), cb_r23_multi(점), gpu_compute(Geekbench 6 Metal 또는 OpenCL 점 — SSD 속도 금지!), brightness_nits(nits), weight_kg(kg 소수 2자리), battery_wh(물리 Wh 숫자 — '시간' 금지!)
   - desktop: gb6_single(점), cb_r23_multi(점), gpu_compute(GB6 GPU 점), weight_kg(kg), tdp_w(W)
   - phone / tablet: gb6_single(점), gb6_multi(점), gpu_compute(GB6 GPU/Metal 점), brightness_nits(nits), weight_g(g), battery_mah(mAh)
   - camera: sensor_mp(MP), burst_fps(fps), weight_g(g), cipa_shots(매), ibis_stops(스톱)
   - audio: battery_hours(ANC ON 시간), driver_mm(mm), weight_g(g), bt_version(버전 숫자), anc_db(dB)
   - monitor: refresh_hz(Hz), brightness_nits(nits), response_ms(ms), screen_inch(인치), ppi_density(PPI)
   - wearable: battery_hours(시간), brightness_nits(nits), weight_g(g), water_m(m), case_mm(mm)
   - console / umpc: gb6_single(점), cb_r23_multi(점), gpu_compute(3DMark Time Spy 점), brightness_nits(nits), weight_g(g), battery_wh(Wh)
   - gpu: timespy_gpu(3DMark Time Spy 그래픽 점), opencl_score(GB6 OpenCL 점), vram_gb(GB), tdp_w(W), bandwidth_gbps(GB/s)
   - cpu: gb6_single(점), cb_r23_multi(점), tdp_w(W), boost_ghz(GHz), l3_cache_mb(MB)
6. specs 객체의 모든 항목은 절대 빈칸 금지. 중국어·일본어 한자 절대 금지(한국어·영문·숫자만). 마크다운/줄바꿈 없는 **1줄(minified) 순수 JSON 객체 하나**만 출력.

스키마(실제 기기 값으로 치환할 것):
{"status":"verified_released","device":{"slug":"kebab-id","canonicalName":"Official Brand Model Name","shortName":"Short Name","brand":"Brand","domain":"mac|laptop|desktop|phone|tablet|umpc|console|camera|audio|monitor|wearable|gpu|cpu","categoryLabel":"한글 세부 카테고리","releaseYear":<출시연도정수>,"aliases":["별칭"],"relatedModels":["타세대1","타세대2","타세대3"],"trims":[{"id":"t1","label":"대표 출고 사양"}],"metrics":{"<위 5번의 domain 고정 키들>":<실측숫자>},"specs":{"processor":"실제 칩셋 · 코어 구성","graphics":"실제 GPU 코어/모델","memory_storage":"실제 RAM 용량·규격·SSD·확장성","display_panel":"실제 크기·해상도·패널 종류","display_refresh":"실제 주사율·색역","charging_power":"실제 충전 규격·어댑터 W","ports_wireless":"실제 주요 포트·Wi-Fi·블루투스"},"checkPoints":[{"id":"cp1","label":"검수1","value":"핵심 포인트","detail":"리퍼/중고 점검 방법","tone":"caution"},{"id":"cp2","label":"검수2","value":"핵심 포인트","detail":"점검 방법","tone":"positive"},{"id":"cp3","label":"검수3","value":"핵심 포인트","detail":"점검 방법","tone":"neutral"}],"sources":["제조사 공식 제원","공인 벤치마크 출처"]}}`;
}

async function callGeminiGrounded(
  model: "gemini-2.5-flash" | "gemini-2.5-flash-lite",
  apiKey: string,
  prompt: string,
  timeoutMs: number
): Promise<{ status: "ok"; spec: UniversalDeviceSpec } | { status: "not_found" } | { status: "error" }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1500, timeoutMs));

  try {
    const generationConfig: Record<string, unknown> = {
      temperature: 0.1,
      maxOutputTokens: 2048,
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

    if (!res.ok) return { status: "error" };
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("\n") ?? "";
    const parsed = extractJsonObject(text);
    if (!parsed) return { status: "error" };
    if (parsed.status === "not_found") return { status: "not_found" };

    const normalized = normalizeUniversalSpec(parsed.device ?? parsed);
    if (!normalized) return { status: "error" };
    return { status: "ok", spec: normalized };
  } catch {
    return { status: "error" };
  } finally {
    clearTimeout(timer);
  }
}

async function callWorkersAiFallback(
  ai: WorkersAiLike,
  prompt: string
): Promise<{ status: "ok"; spec: UniversalDeviceSpec } | { status: "not_found" } | { status: "error" }> {
  const models = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct"];
  for (const model of models) {
    try {
      const res = (await ai.run(model, {
        messages: [
          {
            role: "system",
            content:
              "Return ONLY a single valid minified JSON object matching the exact metrics/specs schema. Use strictly Korean and English/numbers only — NEVER output Chinese or Japanese characters or prices.",
          },
          { role: "user", content: prompt },
        ],
        max_tokens: 1800,
        temperature: 0.1,
      })) as { response?: string | Record<string, unknown> };

      const raw = typeof res?.response === "string" ? res.response : JSON.stringify(res?.response ?? "");
      const parsed = extractJsonObject(raw);
      if (!parsed) continue;
      if (parsed.status === "not_found") return { status: "not_found" };
      const normalized = normalizeUniversalSpec(parsed.device ?? parsed);
      if (normalized) return { status: "ok", spec: normalized };
    } catch {
      continue;
    }
  }
  return { status: "error" };
}

async function queryOpenWorldUniversal(
  rawQuery: string,
  guard: QueryGuardResult
): Promise<{ spec: UniversalDeviceSpec; source: "gemini" | "workers-ai" } | null> {
  const env = await getRuntimeEnv();
  const apiKey = env.GEMINI_API_KEY?.trim() || null;
  const ai = env.AI ?? null;
  if (!apiKey && !ai) return null;

  const evidencePromise = gatherOpenWorldEvidence(rawQuery, EVIDENCE_TIMEOUT_MS);

  if (apiKey) {
    const directPrompt = buildUniversalPrompt(rawQuery, "");
    const liteRes = await callGeminiGrounded("gemini-2.5-flash-lite", apiKey, directPrompt, GEMINI_GROUNDED_TIMEOUT_MS);
    if (liteRes.status === "not_found") return null;
    if (liteRes.status === "ok" && isUniversalCompatibleWithGuard(liteRes.spec, guard)) {
      return { spec: liteRes.spec, source: "gemini" };
    }

    const evidence = await evidencePromise;
    const enrichedPrompt = buildUniversalPrompt(rawQuery, evidence);
    const flashRes = await callGeminiGrounded("gemini-2.5-flash", apiKey, enrichedPrompt, 4200);
    if (flashRes.status === "not_found") return null;
    if (flashRes.status === "ok" && isUniversalCompatibleWithGuard(flashRes.spec, guard)) {
      return { spec: flashRes.spec, source: "gemini" };
    }
  }

  if (ai) {
    const evidence = await evidencePromise;
    const enrichedPrompt = buildUniversalPrompt(rawQuery, evidence);
    const aiRes = await callWorkersAiFallback(ai, enrichedPrompt);
    if (aiRes.status === "not_found") return null;
    if (aiRes.status === "ok" && isUniversalCompatibleWithGuard(aiRes.spec, guard)) {
      return { spec: aiRes.spec, source: "workers-ai" };
    }
  }

  return null;
}

export interface ResolveQueryOptions {
  skipNetwork?: boolean;
  forceRefresh?: boolean;
}

/**
 * DELTA. V3.2 Pure 100% Open-World Resolver (ZERO static device catalog seeds!):
 * 0) Hard contradiction / fictional future generation gate (0ms)
 * 1) Cloudflare D1 `v7:` persistent cache (bypassed when `forceRefresh: true`)
 * 2) Parallel Evidence + Grounded Gemini 2.5 Flash-Lite -> Flash -> Workers AI backup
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
    const d1Hit = await readD1Universal(lookupKeys);
    if (d1Hit && isUniversalCompatibleWithGuard(d1Hit, guard)) {
      const legacy = universalToLegacyShim(d1Hit);
      return {
        status: "found",
        source: "d1",
        device: legacy,
        universal: d1Hit,
        pinnedTrimId: d1Hit.trims[0]?.id ?? "standard",
      };
    }
  }

  if (!options.skipNetwork) {
    const resolved = await queryOpenWorldUniversal(cleaned, guard);
    if (resolved) {
      await writeD1Universal(aliasKey, resolved.spec);
      if (rawKey !== aliasKey) {
        await writeD1Universal(rawKey, resolved.spec);
      }
      const legacy = universalToLegacyShim(resolved.spec);
      return {
        status: "found",
        source: resolved.source,
        device: legacy,
        universal: resolved.spec,
        pinnedTrimId: resolved.spec.trims[0]?.id ?? "standard",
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
