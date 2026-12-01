import {
  buildCatalogSuggestions,
  expandKoreanShorthand,
  extractTrimHints,
  inspectQueryIdentity,
  isDeviceCompatibleWithGuard,
  matchCatalogDevice,
  selectPinnedTrimId,
  type QueryGuardResult,
} from "./catalog";
import type { DeviceCategory, DeviceSpec, DeviceTrim, PanelType, RamSlotType, ResolveResult } from "./types";

export const D1_CACHE_PREFIX = "v4:";
const GEMINI_TIMEOUT_MS = 4500;
const GEMINI_MODEL = "gemini-2.5-flash";
const MAX_MEMORY_CACHE = 120;

const memoryCache = new Map<string, DeviceSpec>();

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatement;
}

interface CloudflareEnvLike {
  DB?: D1DatabaseLike;
  GEMINI_API_KEY?: string;
}

async function getCloudflareEnv(): Promise<CloudflareEnvLike | null> {
  try {
    const mod = await import("@opennextjs/cloudflare");
    const ctx = await mod.getCloudflareContext({ async: true });
    return (ctx?.env as CloudflareEnvLike | undefined) ?? null;
  } catch {
    return null;
  }
}

export function buildD1CacheKey(baseQuery: string): string {
  const norm = expandKoreanShorthand(baseQuery).replace(/[^a-z0-9가-힣]+/g, "-").replace(/^-+|-+$/g, "");
  return `${D1_CACHE_PREFIX}${norm || "unknown"}`;
}

function setMemoryCached(key: string, spec: DeviceSpec): void {
  if (memoryCache.size >= MAX_MEMORY_CACHE) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey !== undefined) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, spec);
}

async function readD1Device(cacheKey: string): Promise<DeviceSpec | null> {
  const mem = memoryCache.get(cacheKey);
  if (mem) return mem;

  try {
    const env = await getCloudflareEnv();
    const db = env?.DB;
    if (!db || typeof db.prepare !== "function") return null;
    const row = await db
      .prepare("SELECT payload FROM device_cache WHERE cache_key = ?1")
      .bind(cacheKey)
      .first<{ payload?: string }>();
    if (!row?.payload) return null;
    const parsed = JSON.parse(row.payload) as DeviceSpec;
    if (!isValidDeviceSpec(parsed)) return null;
    setMemoryCached(cacheKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

async function writeD1Device(cacheKey: string, spec: DeviceSpec): Promise<void> {
  setMemoryCached(cacheKey, spec);
  try {
    const env = await getCloudflareEnv();
    const db = env?.DB;
    if (!db || typeof db.prepare !== "function") return;
    await db
      .prepare(
        "INSERT INTO device_cache (cache_key, payload, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at"
      )
      .bind(cacheKey, JSON.stringify(spec), Date.now())
      .run();
  } catch {
    // Ignore D1 write failures cleanly
  }
}

function isDefinitelyUnreleased(guard: QueryGuardResult): string | null {
  for (const tok of guard.genTokens) {
    if (guard.expectedBrand === "Apple" && /^m(\d+)$/.test(tok)) {
      const n = Number(tok.slice(1));
      if (n >= 5) return `Apple M${n} 칩셋 탑재 정식 출시 모델은 확인되지 않습니다.`;
    }
    if (tok.startsWith("iphone_")) {
      const n = Number(tok.slice(7).replace(/e$/, ""));
      if (Number.isFinite(n) && n >= 17) return `iPhone ${n} 시리즈는 정식 출시가 확인되지 않은 세대입니다.`;
    }
    if (guard.expectedBrand === "Samsung" && /^s(\d+)$/.test(tok)) {
      const n = Number(tok.slice(1));
      if (n >= 26) return `Galaxy S${n} 시리즈는 정식 출시가 확인되지 않은 세대입니다.`;
    }
    if (tok.startsWith("tabs")) {
      const n = Number(tok.slice(4));
      if (n >= 11) return `Galaxy Tab S${n} 시리즈는 정식 출시가 확인되지 않은 세대입니다.`;
    }
    if (tok.startsWith("book")) {
      const n = Number(tok.slice(4));
      if (n >= 6) return `Galaxy Book${n} 시리즈는 정식 출시가 확인되지 않은 세대입니다.`;
    }
    if (tok.startsWith("rtx_")) {
      const n = Number(tok.slice(4));
      if (n >= 6000) return `GeForce RTX ${n} 모델은 정식 출시가 확인되지 않은 GPU입니다.`;
    }
  }
  return null;
}

const VALID_CATEGORIES = new Set<DeviceCategory>(["mac", "laptop", "phone", "tablet", "umpc", "gpu"]);
const VALID_SLOTS = new Set<RamSlotType>([
  "sodimm_2slot",
  "sodimm_1slot",
  "soldered_unified",
  "soldered_fixed",
  "vram_dedicated",
]);
const VALID_PANELS = new Set<PanelType>(["IPS", "OLED", "Mini-LED", "TN", null]);

export function isValidDeviceSpec(obj: unknown): obj is DeviceSpec {
  if (!obj || typeof obj !== "object") return false;
  const d = obj as Partial<DeviceSpec>;
  if (!d.slug || !d.canonicalName || !d.brand || !d.category || !VALID_CATEGORIES.has(d.category)) {
    return false;
  }
  if (!Array.isArray(d.trims) || d.trims.length === 0) return false;
  for (const t of d.trims as Partial<DeviceTrim>[]) {
    if (!t.id || !t.label || !t.cpu || !t.gpu || typeof t.ramGb !== "number" || t.ramGb <= 0) {
      return false;
    }
    const b = t.benchmarks;
    if (
      !b ||
      typeof b.gb6Single !== "number" ||
      typeof b.cbR23MultiOrGb6Multi !== "number" ||
      typeof b.gpu3dMarkOrMetal !== "number" ||
      b.cbR23MultiOrGb6Multi <= 0 ||
      b.gpu3dMarkOrMetal <= 0
    ) {
      return false;
    }
  }
  if (!d.ramSpec || !VALID_SLOTS.has(d.ramSpec.slotType) || typeof d.ramSpec.maxRamGb !== "number") {
    return false;
  }
  if (!d.display || !VALID_PANELS.has(d.display.panelType)) return false;
  if (!d.battery || !d.battery.unit || !d.battery.chargingSpec) return false;
  if (typeof d.weightGrams !== "number" || d.weightGrams <= 0) return false;
  return true;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function resolveApiKey(): Promise<string | null> {
  if (typeof process !== "undefined" && process.env?.GEMINI_API_KEY) {
    return process.env.GEMINI_API_KEY.trim();
  }
  const env = await getCloudflareEnv();
  return env?.GEMINI_API_KEY?.trim() || null;
}

async function queryGeminiVerifiedDevice(
  rawQuery: string,
  guard: QueryGuardResult
): Promise<DeviceSpec | null> {
  const apiKey = await resolveApiKey();
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    const prompt = `당신은 하드웨어 공인 제원 검증 엔진입니다.
사용자 입력: "${rawQuery}"

규칙:
1. 반드시 Google Search로 제조사 공식 스펙 시트(Lenovo PSREF, Apple Support, Samsung, GSMArena, Notebookcheck, UL 3DMark, Geekbench 6 DB)를 교차 검증하라.
2. 미출시 모델, 오타, 존재하지 않는 브랜드×칩셋 조합, 단일 제조사 모델명이 없는 조립 PC는 반드시 {"status":"not_found"} 만 반환하라.
3. 추정 가격(신품가/중고가/S급 가격)은 절대 생성하지 마라.
4. 실제 공장 출고된 1~3개 핵심 트림만 trims 배열에 넣고, 동명 이종 섀시(Intel vs AMD)나 존재하지 않는 GPU를 섞지 마라.
5. 정식 출시가 확인된 경우 아래 JSON 형식만 정확히 반환하라:
{
  "status": "verified_released",
  "device": {
    "slug": "kebab-case-id",
    "canonicalName": "Official Brand + Model Name",
    "shortName": "Compact 2~4 word label",
    "brand": "Official Brand",
    "category": "mac|laptop|phone|tablet|umpc|gpu",
    "releaseYear": 2024,
    "aliases": ["alias1", "alias2"],
    "trims": [
      {
        "id": "trim-1",
        "label": "CPU · GPU · RAM",
        "cpu": "Official CPU Name",
        "gpu": "Official GPU Name",
        "ramGb": 16,
        "storageGb": 512,
        "benchmarks": {
          "gb6Single": 2300,
          "cbR23MultiOrGb6Multi": 13500,
          "gpu3dMarkOrMetal": 3200,
          "multiMetricKind": "cb_r23_multi|gb6_multi",
          "gpuMetricKind": "timespy|metal|gb6_gpu|wle"
        }
      }
    ],
    "ramSpec": {
      "standard": "DDR5-5600 / LPDDR5X",
      "slotType": "sodimm_2slot|sodimm_1slot|soldered_unified|soldered_fixed|vram_dedicated",
      "maxRamGb": 64
    },
    "display": {
      "sizeInch": 14.0,
      "resolution": "1920×1200 WUXGA",
      "panelType": "IPS|OLED|Mini-LED|TN|null",
      "refreshHz": 60,
      "brightnessNits": 400
    },
    "battery": {
      "capacityWhOrMah": 57,
      "unit": "Wh|mAh|W",
      "chargingSpec": "USB-C PD 65W"
    },
    "weightGrams": 1350,
    "portsSummary": "2× Thunderbolt 4 · HDMI 2.1",
    "sources": ["Official Spec", "Notebookcheck", "Geekbench 6 DB"]
  }
}`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 1600,
        },
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("\n") ?? "";
    const parsed = extractJsonObject(text);
    if (!parsed || parsed.status !== "verified_released" || !isValidDeviceSpec(parsed.device)) {
      return null;
    }

    const candidate = parsed.device;
    if (!candidate.shortName) candidate.shortName = candidate.canonicalName;
    if (!Array.isArray(candidate.aliases)) candidate.aliases = [];
    if (!Array.isArray(candidate.sources) || candidate.sources.length === 0) {
      candidate.sources = ["Official Spec", "Geekbench 6 DB"];
    }

    // Enforce strict brand/generation/platform ontology gate on Gemini output
    if (!isDeviceCompatibleWithGuard(candidate, guard)) {
      return null;
    }

    return candidate;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface ResolveQueryOptions {
  skipNetwork?: boolean;
}

/**
 * Clean 3-tier resolver:
 * 1) `catalog.ts` verified static master catalog (0ms)
 * 2) Cloudflare D1 `device_cache` (`v4:` prefix, ~15ms)
 * 3) Single Gemini 2.5 Flash grounded lookup (4,500ms hard AbortController timeout, zero retries)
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

  // 0) Hard contradiction / custom PC block (0ms, zero external calls)
  if (guard.contradictory) {
    return {
      status: "not_found",
      query: cleaned,
      reason: guard.reason ?? "입력한 브랜드·칩셋 조합의 정식 출시 모델을 찾을 수 없습니다.",
      suggestions: buildCatalogSuggestions(cleaned),
    };
  }

  // 1) Tier 1: 0ms Verified Static Master Catalog
  const catalogHit = matchCatalogDevice(cleaned);
  if (catalogHit) {
    return {
      status: "found",
      source: "catalog",
      device: catalogHit.device,
      pinnedTrimId: catalogHit.pinnedTrimId,
    };
  }

  // 1b) Hard unreleased future generation block (0ms, never wastes Gemini calls on "맥미니 m7" / "아이폰 99" / "갤럭시 S35")
  const unreleasedReason = isDefinitelyUnreleased(guard);
  if (unreleasedReason) {
    return {
      status: "not_found",
      query: cleaned,
      reason: unreleasedReason,
      suggestions: buildCatalogSuggestions(cleaned),
    };
  }

  const hint = extractTrimHints(cleaned);
  const cacheKey = buildD1CacheKey(hint.baseQuery);

  // 2) Tier 2: Cloudflare D1 `v4:` persistent cache (~15ms)
  const d1Hit = await readD1Device(cacheKey);
  if (d1Hit && isDeviceCompatibleWithGuard(d1Hit, guard)) {
    return {
      status: "found",
      source: "d1",
      device: d1Hit,
      pinnedTrimId: selectPinnedTrimId(d1Hit, hint),
    };
  }

  // 3) Tier 3: Single Gemini 2.5 Flash Grounded lookup (4,500ms hard timeout, zero serial retries)
  if (!options.skipNetwork) {
    const geminiDevice = await queryGeminiVerifiedDevice(hint.baseQuery, guard);
    if (geminiDevice) {
      await writeD1Device(cacheKey, geminiDevice);
      return {
        status: "found",
        source: "gemini",
        device: geminiDevice,
        pinnedTrimId: selectPinnedTrimId(geminiDevice, hint),
      };
    }
  }

  // 4) Honest not_found with clickable verified catalog suggestions
  return {
    status: "not_found",
    query: cleaned,
    reason: `'${cleaned}'에 해당하는 정식 출시 기기가 카탈로그에 없거나 확인되지 않았습니다. 아래 정식 출시 모델로 바로 조회해 보세요.`,
    suggestions: buildCatalogSuggestions(cleaned),
  };
}
