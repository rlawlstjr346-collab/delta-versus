// 실시간 공식 스펙 검색 파이프라인 (쿼터 절약형 2단 파싱)
//   1) D1 캐시(clean_v1:)
//   2) 무료 공개 근거(한/영 Wikipedia · Wikidata · DuckDuckGo 스니펫) 수집 → 근거가 충분하면 일반 Gemini JSON 파싱(googleSearch 미사용)
//      → 결과의 모델명·칩명이 근거 본문에 실제로 있는지 교차검증
//   3) 근거 부족·검증 실패 시에만 Gemini Google Search 그라운딩으로 승격
//   4) Gemini 전면 장애 시 같은 공개 근거 + Workers AI 임시 백업 (D1 저장 안 함)
//   모든 Gemini 호출은 /v1beta/models 로 확인된 모델만 쓰고, 키가 여러 개면 429 즉시 다음 키로 넘긴다.
//   + Geekbench 6 공개 데이터로 실측 점수 결합.
// 오류(네트워크·쿼터·파싱)는 error 로, 그라운딩 검색이 '없음'이라고 답한 경우에만 not_found 로 돌려준다.
import { chipKey, lookupCompute, lookupCpu, tokens as chipTokens } from "./geekbench";
import { isSafeHttpUrl, normalizeDevice, type Device, type SourceLink } from "./schema";

// ---------------------------------------------------------------------------
// 런타임 바인딩
// ---------------------------------------------------------------------------

interface D1Stmt {
  bind(...values: unknown[]): D1Stmt;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface D1Like {
  prepare(sql: string): D1Stmt;
  batch?(stmts: D1Stmt[]): Promise<unknown>;
}
export interface AiLike {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}
export interface SpecEnv {
  DB?: D1Like;
  AI?: AiLike;
  /** 단일 키 또는 콤마 구분 다중 키 */
  GEMINI_API_KEY?: string;
  GEMINI_API_KEYS?: string;
  /** 그라운딩 체인 모델 순서 재정의 (콤마 구분) */
  GEMINI_MODELS?: string;
}

export async function getSpecEnv(): Promise<SpecEnv> {
  const out: SpecEnv = { GEMINI_API_KEY: process.env.GEMINI_API_KEY, GEMINI_API_KEYS: process.env.GEMINI_API_KEYS, GEMINI_MODELS: process.env.GEMINI_MODELS };
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const e = env as unknown as Record<string, unknown>;
    if (e.DB) out.DB = e.DB as D1Like;
    if (e.AI) out.AI = e.AI as AiLike;
    if (typeof e.GEMINI_API_KEY === "string") out.GEMINI_API_KEY = e.GEMINI_API_KEY;
    if (typeof e.GEMINI_API_KEYS === "string") out.GEMINI_API_KEYS = e.GEMINI_API_KEYS;
    if (typeof e.GEMINI_MODELS === "string") out.GEMINI_MODELS = e.GEMINI_MODELS;
  } catch {
    // Cloudflare 컨텍스트가 없는 환경(테스트 등)
  }
  return out;
}

// ---------------------------------------------------------------------------
// 결과 타입
// ---------------------------------------------------------------------------

export type ErrorCode = "quota" | "timeout" | "network" | "parse" | "upstream" | "config";

export type SearchResult =
  | { status: "found"; device: Device; cached: boolean; /** 만료된 캐시를 한도 초과 중 임시로 보여주는 경우 */ stale?: boolean }
  | { status: "not_found"; query: string; message: string }
  | { status: "error"; code: ErrorCode; message: string; retryable: true; /** 다시 시도 가능까지 남은 초 (한도 초과 시) */ retryAfterSec?: number; /** 캐시에 있는 비슷한 기기 */ suggestions?: string[] };

export type Stage = "spec" | "bench" | "sheet";

export class UpstreamError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public status = 0,
    /** 429 응답의 RetryInfo.retryDelay (초) */
    public retryAfterSec = 0,
  ) {
    super(message);
  }
}

/** 한도 초과 안내 — 남은 시간이 길면(일일 한도) 대략적인 시간을 함께 알려 준다 */
export function quotaMessage(retryAfterSec: number): string {
  if (retryAfterSec >= 3600) return `오늘 사용할 수 있는 실시간 검색 한도를 모두 사용했습니다. 약 ${Math.ceil(retryAfterSec / 3600)}시간 후 다시 시도해 주세요. 이미 검색된 기기는 지금도 바로 볼 수 있습니다.`;
  if (retryAfterSec >= 60) return `검색 요청이 잠시 몰렸습니다. 약 ${Math.ceil(retryAfterSec / 60)}분 후 다시 시도해 주세요.`;
  return "검색 요청이 잠시 몰렸습니다. 잠시 후 다시 시도해 주세요.";
}

const ERROR_TEXT: Record<ErrorCode, string> = {
  quota: "검색 서비스 사용량이 잠시 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.",
  timeout: "검색 응답이 지연되고 있습니다. 다시 시도해 주세요.",
  network: "검색 서버에 연결하지 못했습니다. 다시 시도해 주세요.",
  parse: "검색 결과를 정리하는 중 문제가 생겼습니다. 다시 시도해 주세요.",
  upstream: "검색 서비스가 일시적으로 응답하지 않습니다. 다시 시도해 주세요.",
  config: "검색 서비스 설정을 확인할 수 없습니다.",
};

export function aliasKey(q: string): string {
  return q.normalize("NFKC").toLowerCase().replace(/\s+/g, "").slice(0, 120);
}

// ---------------------------------------------------------------------------
// D1 캐시
// ---------------------------------------------------------------------------

const PREFIX = "clean_v1:";
const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

// isolate 메모리 캐시 — D1 이 요청 콜로와 다른 리전에 있어도 같은 isolate 재조회는 수 ms 로 응답 (workers.dev 는 Cache API 불가)
const MEM_TTL = 60 * 60 * 1000;
const MEM_MAX = 300;
const mem = new Map<string, { at: number; payload: string }>();

function memGet(key: string): string | null {
  const hit = mem.get(key);
  if (!hit || Date.now() - hit.at > MEM_TTL) return null;
  mem.delete(key);
  mem.set(key, hit); // LRU 갱신
  return hit.payload;
}

function memSet(key: string, payload: string): void {
  mem.set(key, { at: Date.now(), payload });
  while (mem.size > MEM_MAX) mem.delete(mem.keys().next().value!);
}

async function readCache(db: D1Like | undefined, q: string, allowStale = false): Promise<Device | null> {
  const key = `${PREFIX}alias:${aliasKey(q)}`;
  const local = memGet(key);
  if (local) return JSON.parse(local) as Device;
  if (!db) return null;
  try {
    const row = await db.prepare("SELECT payload, updated_at FROM device_cache WHERE cache_key = ?1").bind(key).first<{ payload: string; updated_at: number }>();
    if (!row || (!allowStale && Date.now() - row.updated_at > CACHE_MAX_AGE)) return null;
    const d = JSON.parse(row.payload) as Device;
    if (d.schema !== "clean_v1" || !isCacheable(d)) return null;
    memSet(key, row.payload);
    return d;
  } catch {
    return null;
  }
}

/** 그라운딩 또는 공개 근거 교차검증을 통과한 스펙만 영구 캐시한다. 임시 백업 결과는 저장하지 않는다. */
export function isCacheable(d: Device): boolean {
  return d.provenance === "grounded" || d.provenance === "sourced";
}

async function writeCache(db: D1Like | undefined, q: string, device: Device): Promise<void> {
  if (!db || !isCacheable(device)) return;
  const payload = JSON.stringify(device);
  const sql = "INSERT INTO device_cache (cache_key, payload, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at";
  const now = Date.now();
  try {
    const keys = [`${PREFIX}alias:${aliasKey(q)}`, `${PREFIX}alias:${aliasKey(device.name)}`, `${PREFIX}slug:${device.slug}`];
    for (const k of keys.slice(0, 2)) memSet(k, payload);
    const stmts = [...new Set(keys)].map((k) => db.prepare(sql).bind(k, payload, now));
    if (db.batch) await db.batch(stmts);
    else await Promise.all(stmts.map((s) => s.run()));
  } catch {
    // 캐시 저장 실패는 응답에 영향을 주지 않는다
  }
}

export async function suggestFromCache(db: D1Like | undefined, q: string, limit = 5): Promise<string[]> {
  if (!db || !q) return [];
  try {
    const like = `%${q.toLowerCase().replace(/[%_]/g, "")}%`;
    const { results } = await db
      .prepare(
        "SELECT json_extract(payload, '$.name') AS name FROM device_cache WHERE cache_key LIKE 'clean_v1:slug:%' AND (lower(json_extract(payload, '$.name')) LIKE ?1 OR cache_key LIKE ?2) ORDER BY updated_at DESC LIMIT ?3",
      )
      .bind(like, `clean_v1:slug:%${aliasKey(q).replace(/[%_]/g, "")}%`, limit)
      .all<{ name: string | null }>();
    return results.map((r) => r.name).filter((n): n is string => typeof n === "string" && n.length > 0);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// 프롬프트
// ---------------------------------------------------------------------------

export function buildPrompt(query: string, today: string): string {
  return `Today is ${today}. You are a hardware specification researcher. The user typed (Korean nicknames or English, possibly abbreviated): "${query}".

Search the web now. Prefer the manufacturer's official tech-specs page (e.g. the maker's own spec page, PSREF, product support pages) and established spec/benchmark databases (GSMArena, Notebookcheck, TechPowerUp, RTINGS, Geekbench Browser). Decide existence ONLY from what you find in search results, never from your memory of what has been released.

Structure the answer exactly as the product was officially sold:
- "variants": one entry per physically distinct model that was actually released (e.g. different screen sizes / bodies / release years in the lineup the user means). Never merge or invent combinations that were not sold. A product with one body has exactly one variant.
- "tiers": inside each variant, every officially offered chip/processor configuration (with its GPU core configuration), each with the RAM options (GB) and storage options (GB) actually sold for that tier, written as comma-separated GB numbers inside a string (e.g. "16,24,32" and "512,1024,2048").
- "displays": only when the buyer can pick between different panels (e.g. glossy vs nano-texture, different resolutions); otherwise [].
- Geekbench 6 scores (gb6Single, gb6Multi, gb6Compute) only if you see them on Geekbench Browser or a reputable review; otherwise null. Never use Cinebench, 3DMark, AnTuTu or other benchmarks.
- Units are fixed: weightG in grams, batteryWh (watt-hours) or batteryMah (milliamp-hours) as physical capacity only — never playback/usage hours; brightnessNits in nits; refreshHz; displayInch; thicknessMm; powerW (TDP/TGP); vramGb; memoryBandwidthGbs; sensorMp; burstFps; driverMm. Use null when unknown. Plain numbers only.
- For discrete or laptop GPUs keep the exact name including "Laptop GPU" when it is a laptop part.
- Labels must be short natural Korean (e.g. variant label like "14형 (2023)"; tier label like the chip name with core counts). specGroups: at most 6 groups × 6 rows, Korean titles/labels, concise values, no marketing sentences.

If no real product matching the query can be found in search results, reply {"found": false, "reason": "<one Korean sentence>"}.

Reply with ONE JSON object only, no prose, in this shape:
{"found": true,
 "name": "official full product name",
 "brand": "maker",
 "domain": "computer|phone|tablet|gpu|camera|audio|wearable|other",
 "portable": true,
 "variants": [{"label": "", "year": 2024,
   "metrics": {"weightG": null, "batteryWh": null, "batteryMah": null, "brightnessNits": null, "refreshHz": null, "displayInch": null, "thicknessMm": null, "powerW": null, "sensorMp": null, "burstFps": null, "driverMm": null, "vramGb": null, "memoryBandwidthGbs": null},
   "tiers": [{"label": "", "processor": "chip name as Geekbench lists it", "gpu": "", "ramGb": "16,24", "storageGb": "512,1024",
     "metrics": {"cpuCores": null, "gpuCores": null, "gb6Single": null, "gb6Multi": null, "gb6Compute": null, "powerW": null}}],
   "displays": []}],
 "specGroups": [{"title": "", "rows": [{"label": "", "value": ""}]}],
 "sources": [{"title": "", "url": "https://..."}]}`;
}

export function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new UpstreamError("parse", "no json");
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    // 꼬리 쉼표 · 값이 지워진 키("ramGb":,) 등 경미한 오류 보정
    try {
      return JSON.parse(
        cleaned
          .slice(start, end + 1)
          .replace(/:\s*(?=[,}\]])/g, ": null")
          .replace(/,\s*([}\]])/g, "$1"),
      );
    } catch {
      throw new UpstreamError("parse", "invalid json");
    }
  }
}

function hostOf(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
// Gemini 호출 — 모델 검증 · 다중 키 로테이션
// ---------------------------------------------------------------------------

interface GeminiOut {
  json: unknown;
  sources: SourceLink[];
  grounded: boolean;
}

type CallMode = "grounded" | "json";

/** 2026-12 기준 이 프로젝트 키에서 실제 200 을 확인한 모델만 남긴다 (gemini-2.5-flash 는 신규 사용자 404). */
export const GROUNDED_MODELS = ["gemini-2.5-flash-lite", "gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.1-flash-lite"];
// 모델마다 일일 무료 버킷이 따로라, 실제 200 을 확인한 모델을 이어 붙여 한 모델의 소진이 전체 장애가 되지 않게 한다.
export const PARSE_MODELS = ["gemini-2.5-flash-lite", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-3-flash-preview", "gemini-3.5-flash", "gemini-3.6-flash"];

const API = "https://generativelanguage.googleapis.com/v1beta";
const MODELS_TTL = 60 * 60 * 1000;
/** 429 쿨다운 상한 — retryDelay 가 이보다 길어도 이 시간 뒤엔 한 번 다시 확인한다 */
const MAX_COOLDOWN = 6 * 60 * 60 * 1000;

let modelList: { at: number; names: Set<string> | null } | null = null;
/** 404 를 받은 모델 — 이 isolate 수명 동안 체인에서 제외 */
const deadModels = new Set<string>();
/** `${keyIndex}|${model}|${mode}` → 429 쿨다운 만료 시각 */
const cooling = new Map<string, number>();

export function parseKeys(env: SpecEnv): string[] {
  const all = [env.GEMINI_API_KEYS, env.GEMINI_API_KEY].flatMap((v) => (v ?? "").split(","));
  return [...new Set(all.map((k) => k.trim()).filter(Boolean))];
}

/** /v1beta/models 로 이 키가 generateContent 를 쓸 수 있는 모델 목록을 받는다. 실패 시 null(정적 체인 사용). */
async function availableModels(key: string): Promise<Set<string> | null> {
  if (modelList && Date.now() - modelList.at < (modelList.names ? MODELS_TTL : 60_000)) return modelList.names;
  let names: Set<string> | null = null;
  try {
    const r = await fetch(`${API}/models?pageSize=1000`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const d = (await r.json()) as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> };
      const list = (d.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => String(m.name).replace(/^models\//, ""));
      if (list.length) names = new Set(list);
    }
  } catch {
    names = null;
  }
  modelList = { at: Date.now(), names };
  return names;
}

export async function resolveChain(key: string | undefined, models: string[]): Promise<string[]> {
  const avail = key ? await availableModels(key) : null;
  return models.filter((m) => !deadModels.has(m) && (!avail || avail.has(m)));
}

// 10분 이상 걸리는 한도(일일 한도 등)는 D1 에 공유해 다른 isolate 도 막힌 모델을 다시 부르지 않게 한다.
// 스펙 캐시(clean_v1:)와 분리된 quota_v1: 접두어, updated_at 에 만료 시각을 담는다.
const QUOTA_PREFIX = "quota_v1:";
const SHARE_MIN_MS = 10 * 60 * 1000;
const pendingCool = new Map<string, number>();

export async function loadCooldowns(db: D1Like | undefined): Promise<void> {
  if (!db) return;
  try {
    const { results } = await db
      .prepare("SELECT cache_key, updated_at FROM device_cache WHERE cache_key LIKE 'quota_v1:%' AND updated_at > ?1")
      .bind(Date.now())
      .all<{ cache_key: string; updated_at: number }>();
    for (const r of results) {
      const slot = r.cache_key.slice(QUOTA_PREFIX.length);
      cooling.set(slot, Math.max(cooling.get(slot) ?? 0, r.updated_at));
    }
  } catch {
    // 공유 상태를 못 읽어도 검색은 계속한다
  }
}

export async function saveCooldowns(db: D1Like | undefined): Promise<void> {
  if (!db || pendingCool.size === 0) return;
  const sql = "INSERT INTO device_cache (cache_key, payload, updated_at) VALUES (?1, '{}', ?2) ON CONFLICT(cache_key) DO UPDATE SET updated_at = excluded.updated_at";
  const stmts = [...pendingCool].map(([slot, until]) => db.prepare(sql).bind(`${QUOTA_PREFIX}${slot}`, until));
  pendingCool.clear();
  try {
    if (db.batch) await db.batch(stmts);
    else await Promise.all(stmts.map((st) => st.run()));
  } catch {
    // 무시
  }
}

/** 테스트 전용: isolate 메모리 상태 초기화 */
export function __resetGeminiState(): void {
  mem.clear();
  pendingCool.clear();
  modelList = null;
  deadModels.clear();
  cooling.clear();
}

function thinkingConfig(model: string): Record<string, unknown> {
  // 2.5 계열은 thinkingBudget, 3.x · *-latest 계열은 thinkingBudget:0 을 400 으로 거부하므로 thinkingLevel 사용
  return model.startsWith("gemini-2.5") ? { thinkingBudget: 0 } : { thinkingLevel: "minimal" };
}

const UNKNOWN_RETRY_SEC = 30 * 60;

/** 429 본문의 RetryInfo · QuotaFailure 를 읽는다 (일일 한도면 수 시간, 분당 한도면 수십 초) */
export async function parse429(res: Response): Promise<{ retryAfterSec: number; quotaId: string }> {
  try {
    const d = (await res.json()) as { error?: { details?: Array<{ "@type"?: string; retryDelay?: string; violations?: Array<{ quotaId?: string }> }> } };
    const det = d.error?.details ?? [];
    const delay = det.find((x) => x["@type"]?.endsWith("RetryInfo"))?.retryDelay ?? "";
    const quotaId = det.find((x) => x["@type"]?.endsWith("QuotaFailure"))?.violations?.[0]?.quotaId ?? "";
    const sec = Number.parseFloat(delay);
    // RetryInfo 가 없는 429(예: 3.x 그라운딩 무료 한도 없음)는 근거 없이 '1분 후'라 안내하지 않도록 30분으로 본다
    return { retryAfterSec: Number.isFinite(sec) && sec > 0 ? Math.ceil(sec) : /PerDay/i.test(quotaId) ? 6 * 3600 : UNKNOWN_RETRY_SEC, quotaId };
  } catch {
    return { retryAfterSec: UNKNOWN_RETRY_SEC, quotaId: "" };
  }
}

async function callGemini(model: string, key: string, prompt: string, mode: CallMode): Promise<GeminiOut> {
  const generationConfig: Record<string, unknown> = { temperature: 0.1, maxOutputTokens: 4096, thinkingConfig: thinkingConfig(model) };
  if (mode === "json") generationConfig.responseMimeType = "application/json";
  const body: Record<string, unknown> = { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig };
  if (mode === "grounded") body.tools = [{ googleSearch: {} }];
  let res: Response;
  try {
    res = await fetch(`${API}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(mode === "grounded" ? 55_000 : 30_000),
    });
  } catch (e) {
    throw new UpstreamError(e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network", String(e));
  }
  if (res.status === 429) {
    const { retryAfterSec, quotaId } = await parse429(res);
    throw new UpstreamError("quota", `${model} 429 ${quotaId} retry ${retryAfterSec}s`, 429, retryAfterSec);
  }
  if (!res.ok) throw new UpstreamError("upstream", `${model} ${res.status}`, res.status);
  type Chunk = { web?: { uri?: string; title?: string } };
  let data: {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> }; groundingMetadata?: { groundingChunks?: Chunk[] }; finishReason?: string }>;
  };
  try {
    data = await res.json();
  } catch {
    throw new UpstreamError("parse", "gemini body");
  }
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  let json: unknown;
  try {
    json = extractJson(text);
  } catch (e) {
    console.warn(`[spec-search] ${model} unparsable (len ${text.length}, finish ${cand?.finishReason}): ${text.slice(0, 120)} … ${text.slice(-160)}`);
    throw e;
  }
  if (mode === "json") return { json, sources: [], grounded: false };
  const chunks = (cand?.groundingMetadata?.groundingChunks ?? []).map((c) => c.web).filter((w): w is { uri?: string; title?: string } => !!w);
  const groundedHosts = new Set(chunks.map((w) => (w.title ?? "").replace(/^www\./, "").toLowerCase()).filter(Boolean));
  // 모델이 보고한 원문 URL 중 실제 그라운딩 도메인과 일치하는 것만 채택, 없으면 도메인 링크
  const claimed = (((json as { sources?: unknown })?.sources ?? []) as Array<{ title?: string; url?: string }>).filter((s) => isSafeHttpUrl(s?.url));
  const sources: SourceLink[] = [];
  for (const host of groundedHosts) {
    const exact = claimed.find((s) => {
      const h = hostOf(s.url!);
      return h === host || h.endsWith(`.${host}`) || host.endsWith(`.${h}`);
    });
    sources.push(exact ? { title: host, url: exact.url! } : { title: host, url: `https://${host}` });
  }
  return { json, sources, grounded: chunks.length > 0 };
}

/**
 * 모델 체인 × 키 로테이션. 429 → 같은 모델로 다음 키 즉시 시도(해당 키·모델은 쿨다운),
 * 404 → 모델을 isolate 수명 동안 제외, 그 밖의 오류 → 다음 모델.
 * accept 가 false 를 돌려주면 다음 모델로 넘어간다.
 */
export async function runChain(keys: string[], models: string[], prompt: string, mode: CallMode, accept: (r: GeminiOut) => boolean = () => true): Promise<GeminiOut> {
  let lastError = new UpstreamError("config", keys.length ? "no usable model" : "no key");
  if (!keys.length) throw lastError;
  const chain = await resolveChain(keys[0], models);
  const skipped: string[] = [];
  /** 한도 초과 중 가장 먼저 풀리는 시각까지 남은 초 */
  let soonest = Infinity;
  const quotaError = () => new UpstreamError("quota", `${mode} chain exhausted (${skipped.length} cooling)`, 429, Number.isFinite(soonest) ? soonest : 60);
  for (const model of chain) {
    let parseRetry = 1;
    for (let ki = 0; ki < keys.length; ki++) {
      const slot = `${ki}|${model}|${mode}`;
      const until = cooling.get(slot) ?? 0;
      if (until > Date.now()) {
        skipped.push(`${model}#${ki + 1}`);
        soonest = Math.min(soonest, Math.ceil((until - Date.now()) / 1000));
        lastError = quotaError();
        continue;
      }
      try {
        const r = await callGemini(model, keys[ki], prompt, mode);
        if (accept(r)) return r;
        lastError = new UpstreamError("parse", `${model} rejected`);
        break;
      } catch (e) {
        lastError = e instanceof UpstreamError ? e : new UpstreamError("upstream", String(e));
        console.warn(`[spec-search] ${mode} ${model} key#${ki + 1}: ${lastError.code} ${lastError.message.slice(0, 160)}`);
        if (lastError.status === 429) {
          const wait = Math.max(30, lastError.retryAfterSec || 60);
          const until = Date.now() + Math.min(wait * 1000, MAX_COOLDOWN);
          cooling.set(slot, until);
          if (until - Date.now() >= SHARE_MIN_MS) pendingCool.set(slot, until);
          soonest = Math.min(soonest, wait);
          lastError = quotaError();
          continue;
        }
        if (lastError.status === 404) deadModels.add(model);
        if (lastError.code === "parse" && parseRetry-- > 0) {
          ki--; // 같은 키·모델로 한 번 더 (생성 결과가 간헐적으로 깨지는 경우)
          continue;
        }
        break;
      }
    }
  }
  if (skipped.length) console.info(`[spec-search] ${mode} skipped (quota cooldown): ${skipped.join(", ")}`);
  throw lastError;
}

// ---------------------------------------------------------------------------
// 무료 공개 근거 수집 (Wikidata · 한/영 Wikipedia · Apple 공식 사양서)
// ---------------------------------------------------------------------------

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "DELTA-spec/1.0 (+https://delta-versus.rlawlstjr346.workers.dev)", Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** 한국어 기기 별칭 → 영문 검색어 (영문 위키·스펙 스니펫 검색용). 사전에 없는 단어는 그대로 둔다. */
const KO_EN: Array<[RegExp, string]> = [
  [/맥\s*북\s*프로/g, "MacBook Pro"],
  [/맥\s*북\s*에어/g, "MacBook Air"],
  [/맥\s*북/g, "MacBook"],
  [/맥\s*미니/g, "Mac mini"],
  [/맥\s*스튜디오/g, "Mac Studio"],
  [/아이\s*맥/g, "iMac"],
  [/아이\s*폰/g, "iPhone"],
  [/아이\s*패드/g, "iPad"],
  [/에어\s*팟/g, "AirPods"],
  [/애플\s*워치/g, "Apple Watch"],
  [/갤럭시\s*탭/g, "Galaxy Tab"],
  [/갤럭시\s*북/g, "Galaxy Book"],
  [/갤럭시\s*버즈/g, "Galaxy Buds"],
  [/갤럭시\s*워치/g, "Galaxy Watch"],
  [/갤럭시/g, "Samsung Galaxy"],
  [/씽크\s*패드|싱크\s*패드/g, "ThinkPad"],
  [/라이젠/g, "Ryzen"],
  [/지포스/g, "GeForce"],
  [/라데온/g, "Radeon"],
  [/인텔/g, "Intel"],
  [/LG\s*그램|엘지\s*그램|그램/gi, "LG gram"],
  [/소니/g, "Sony"],
  [/캐논/g, "Canon"],
  [/니콘/g, "Nikon"],
  [/후지\s*필름|후지/g, "Fujifilm"],
  [/픽셀/g, "Google Pixel"],
  [/서피스/g, "Surface"],
  [/울트라/g, "Ultra"],
  [/프로/g, "Pro"],
  [/에어/g, "Air"],
  [/플러스/g, "Plus"],
  [/미니/g, "mini"],
  [/맥스/g, "Max"],
];

export function englishQuery(q: string): string {
  let out = q;
  for (const [re, en] of KO_EN) out = out.replace(re, ` ${en} `);
  return out.replace(/형/g, "-inch").replace(/\s+/g, " ").trim();
}

/** 긴 문서는 앞부분 + 모델 토큰(m2, s25 …) 주변 문단을 발췌해 근거 밀도를 높인다 */
function excerpt(text: string, focus: string[], max = 5000): string {
  if (text.length <= max || focus.length === 0) return text.slice(0, max);
  const lower = text.toLowerCase();
  const parts = [text.slice(0, 1200)];
  let used = 1200;
  for (const tok of focus) {
    const re = new RegExp(`(^|[^a-z0-9])${tok}([^a-z0-9]|$)`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower)) && used < max) {
      if (m.index < 1200) continue;
      const from = Math.max(0, m.index - 300);
      const chunk = text.slice(from, Math.min(text.length, m.index + 600));
      parts.push(`…${chunk}…`);
      used += chunk.length;
      re.lastIndex = m.index + 600;
    }
  }
  return parts.join("\n").slice(0, max);
}

/** HTML → 줄 단위 텍스트. 표는 행마다 "셀 | 셀" 로 보존, 각주·편집 링크 제거 */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .slice(0, 2_000_000)
      .replace(/<(script|style|noscript|svg|sup)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<span class="mw-editsection"[\s\S]*?<\/span>\s*<\/span>/gi, " ")
      .replace(/<\/t[dh]>\s*/gi, " | ")
      .replace(/<br\s*\/?>/gi, " / ")
      .replace(/<\/(p|div|li|tr|h\d|dt|dd|caption)>/gi, "\n"),
  )
    .replace(/\[\d+\]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\| ?\n/g, "\n")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/** 위키 각주의 제조사 공식 기술 사양 링크 (support.apple.com · apple.com/…/specs) — 최신 문서가 뒤쪽에 온다 */
export function specLinks(html: string): SourceLink[] {
  const out: SourceLink[] = [];
  for (const m of html.matchAll(/<a[^>]*href="(https?:\/\/(?:support|www)\.apple\.com\/[^"#]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const title = decodeEntities(m[2]).replace(/^"|"$/g, "").trim();
    const url = m[1].replace(/^http:/, "https:");
    if (/tech(nical)?\s*spec/i.test(title) || /apple\.com\/[a-z-]+\/specs\/?$/.test(url)) out.push({ title, url });
  }
  return out;
}

const WIKI_UA = "DELTA-spec/1.0 (+https://delta-versus.rlawlstjr346.workers.dev)";
/** 일반 웹 문서용 — 표준 "compatible" 봇 표기로 자신을 밝힌다 (이전 배포와 같은 형식) */
const PAGE_UA = "Mozilla/5.0 (compatible; DELTA-spec/1.0; +https://delta-versus.rlawlstjr346.workers.dev)";

/** MediaWiki list=search 전문 검색 → 문서 제목 */
async function wikiSearch(lang: "en" | "ko", q: string, limit = 2): Promise<string[]> {
  if (!q.trim()) return [];
  const s = await getJson<{ query?: { search?: Array<{ title: string }> } }>(`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=${limit}&format=json`);
  return (s?.query?.search ?? []).map((x) => x.title);
}

/** action=parse 렌더 HTML → 표 행을 "셀 | 셀" 로 살린 텍스트 (요약 explaintext 는 스펙 표를 지운다) */
async function wikiPages(lang: "en" | "ko", titles: string[], focus: string[], max = 5000): Promise<{ text: string; sources: SourceLink[]; links: SourceLink[] }> {
  const api = `https://${lang}.wikipedia.org/w/api.php`;
  const pages = (
    await Promise.all(
      titles.map(async (title) => {
        const d = await getJson<{ parse?: { title?: string; text?: string } }>(`${api}?action=parse&page=${encodeURIComponent(title)}&prop=text&format=json&formatversion=2&disabletoc=1&redirects=1`);
        const html = d?.parse?.text;
        return html ? { title: d?.parse?.title ?? title, extract: htmlToText(html), links: specLinks(html) } : null;
      }),
    )
  )
    .filter((p): p is { title: string; extract: string; links: SourceLink[] } => !!p && p.extract.length > 0)
    // 넘겨주기(redirect)로 같은 문서가 두 번 오면 하나만
    .filter((p, i, all) => all.findIndex((q) => q.title === p.title) === i);
  return {
    links: pages.flatMap((p) => p.links),
    text: pages.map((p) => `[Wikipedia ${lang}: ${p.title}]\n${excerpt(p.extract, focus, max)}`).join("\n\n"),
    sources: pages.map((p) => ({ title: `${lang}.wikipedia.org`, url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}` })),
  };
}

interface WikidataHit {
  text: string;
  label: string;
  en: string[];
  ko: string[];
}

/**
 * Wikidata 별칭 정규화: 영문 질의 → (없으면 제품군명) 전문 검색 → 엔티티의 영문 정식 명칭과 en/ko 위키 문서 제목.
 * 예: "iPad mini a17 Pro" → "iPad mini (7th generation)" · enwiki "IPad Mini (A17 Pro)" · kowiki "아이패드 미니 (A17 프로)"
 */
async function wikidataResolve(enq: string, family: string, focus: string[]): Promise<WikidataHit> {
  const empty: WikidataHit = { text: "", label: "", en: [], ko: [] };
  const search = async (q: string) =>
    ((await getJson<{ query?: { search?: Array<{ title: string }> } }>(`https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=2&format=json`))?.query?.search ?? []).map((x) => x.title).filter((t) => /^Q\d+$/.test(t));
  let ids = await search(enq);
  if (ids.length === 0 && family && family !== enq.toLowerCase()) ids = await search(family);
  if (ids.length === 0) return empty;
  type Ent = { labels?: Record<string, { value: string }>; descriptions?: Record<string, { value: string }>; sitelinks?: Record<string, { title: string }> };
  const d = await getJson<{ entities?: Record<string, Ent> }>(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join("|")}&props=labels|descriptions|sitelinks&languages=en|ko&sitefilter=enwiki|kowiki&format=json`);
  // 질의의 모델 토큰이나 제품군 단어를 실제로 가진 엔티티만 (엉뚱한 동음이의 항목 차단)
  const famWords = family.split(" ").filter(Boolean);
  const ents = ids
    .map((id) => d?.entities?.[id])
    .filter((e): e is Ent => !!e)
    .filter((e) => {
      const hay = `${e.labels?.en?.value ?? ""} ${e.sitelinks?.enwiki?.title ?? ""}`.toLowerCase();
      return focus.some((t) => hasToken(hay, t)) || (famWords.length > 0 && famWords.every((w) => hay.includes(w)));
    });
  if (ents.length === 0) return empty;
  return {
    text: ents.map((e) => `[Wikidata] ${e.labels?.en?.value ?? ""}${e.labels?.ko ? ` (${e.labels.ko.value})` : ""} — ${e.descriptions?.en?.value ?? e.descriptions?.ko?.value ?? ""}`).join("\n"),
    label: ents[0].labels?.en?.value ?? "",
    en: ents.map((e) => e.sitelinks?.enwiki?.title).filter((t): t is string => !!t),
    ko: ents.map((e) => e.sitelinks?.kowiki?.title).filter((t): t is string => !!t),
  };
}

function decodeEntities(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ");
}

/** @param head 공식 사양서처럼 앞부분부터 칩·메모리·저장공간이 이어지는 문서는 발췌 대신 앞에서부터 max 자 */
async function pageText(url: string, focus: string[], max = 4500, head = false, exact = false): Promise<string> {
  try {
    // exact: 다른 문서로 넘겨주는(단종 제품 → 제품군 소개) 응답은 버린다
    const r = await fetch(url, { headers: { "User-Agent": PAGE_UA, Accept: "text/html" }, signal: AbortSignal.timeout(6000), redirect: exact ? "manual" : "follow" });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("html")) return "";
    const html = (await r.text()).slice(0, 1_500_000);
    const text = decodeEntities(html.replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|div|li|tr|h\d|dt|dd|td|th)>/gi, "\n"))
      .replace(/[‐-―]/g, "-")
      .replace(/[ \t\u00a0]+/g, " ")
      .replace(/\n\s*\n+/g, "\n")
      .trim();
    return text.length > 400 ? (head ? text.slice(0, max) : excerpt(text, focus, max)) : "";
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
// Apple 공식 사양: support.apple.com/docs/{mac|ipad|…} 제품 색인 → 제품 문서 → "Tech Specs" 페이지
// ---------------------------------------------------------------------------

const APPLE_INDEX: Array<[RegExp, string]> = [
  [/\b(mac|macbook|imac)\b/, "mac"],
  [/\bipad\b/, "ipad"],
  [/\biphone\b/, "iphone"],
  [/\bairpods\b/, "airpods"],
  [/\bapple watch\b/, "watch"],
];
const appleIndexCache = new Map<string, { at: number; items: Array<{ name: string; url: string }> }>();

async function appleIndex(cat: string): Promise<Array<{ name: string; url: string }>> {
  const c = appleIndexCache.get(cat);
  if (c && Date.now() - c.at < MODELS_TTL * 6) return c.items;
  try {
    const r = await fetch(`https://support.apple.com/en-us/docs/${cat}`, { headers: { "User-Agent": PAGE_UA, Accept: "text/html" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      console.warn(`[spec-search] apple index ${cat} ${r.status}`);
      appleIndexCache.set(cat, { at: Date.now() - MODELS_TTL * 6 + 10 * 60 * 1000, items: [] });
      return [];
    }
    const html = await r.text();
    const seen = new Set<string>();
    const items = [...html.matchAll(/href="(https:\/\/support\.apple\.com\/en-us\/docs\/[a-z]+\/\d+)"[\s\S]{0,600}?data-ss-analytics-link-text="([^"]+)"/g)]
      .map((m) => ({ url: m[1], name: decodeEntities(m[2]) }))
      .filter((x) => !seen.has(x.url) && !!seen.add(x.url));
    if (items.length) appleIndexCache.set(cat, { at: Date.now(), items });
    else console.warn(`[spec-search] apple index ${cat}: 0 items in ${html.length} chars`);
    return items;
  } catch (e) {
    console.warn(`[spec-search] apple index ${cat} failed: ${String(e).slice(0, 120)}`);
    return [];
  }
}

/** 제품 문서 페이지의 "Tech Specs" 링크 */
async function appleSpecUrl(docUrl: string): Promise<string | null> {
  try {
    const r = await fetch(docUrl, { headers: { "User-Agent": PAGE_UA, Accept: "text/html" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) {
      console.warn(`[spec-search] apple doc ${docUrl.split("/").pop()} ${r.status}`);
      return null;
    }
    const m = /href="(https:\/\/support\.apple\.com\/en-us\/\d+)"[^>]*>\s*(?:<[^>]+>\s*)*Tech Specs/i.exec(await r.text());
    return m ? m[1] : null;
  } catch (e) {
    console.warn(`[spec-search] apple doc failed: ${String(e).slice(0, 120)}`);
    return null;
  }
}

/**
 * Apple 제품 색인에서 질의와 맞는 모델의 공식 사양 문서를 찾는다.
 * 1) 제품명에 제품군 단어 + 질의 칩 토큰이 모두 있는 항목 (예: "Mac mini (M6 or M5 Pro)")
 * 2) 없으면 제품군 최신 항목 중 다른 세대 칩을 이름에 내건 항목을 뺀 3건 → 본문에 질의 토큰이 있는 사양서만 채택
 */
export async function appleSpecPages(enq: string, family: string[], focus: string[]): Promise<Array<{ s: SourceLink; text: string }>> {
  const lower = enq.toLowerCase();
  const cat = APPLE_INDEX.find(([re]) => re.test(lower))?.[1];
  if (!cat || family.length === 0) return [];
  // 같은 모델 사양이 겹치지 않게: 지원 문서(구형 포함)가 있으면 그것만, 없으면(Workers 에서 403 등) 제품 사양 페이지
  const [support, product] = await Promise.all([appleSupportSpecs(lower, cat, family, focus), appleProductSpecs(lower, family, focus)]);
  return support.length ? support : product;
}

/** www.apple.com/<제품>/specs/ — 현재 판매 모델의 공식 사양 (단종 제품은 다른 문서로 넘겨주므로 버린다) */
async function appleProductSpecs(lower: string, family: string[], focus: string[]): Promise<Array<{ s: SourceLink; text: string }>> {
  const chipWords = new Set(lower.split(/\s+/).filter((w, i, ws) => modelTokens(w).length > 0 || (i > 0 && modelTokens(ws[i - 1]).length > 0 && /^(pro|max|ultra|plus)$/.test(w)) || /-inch$/.test(w)));
  const full = lower.split(/\s+/).filter((w) => !chipWords.has(w) && /^[a-z0-9]+$/.test(w));
  const slugs = [...new Set([family.join("-"), full.join("-")].filter((x) => x.length >= 4))];
  const pages = await Promise.all(slugs.map(async (slug) => ({ s: { title: `${slug} - Technical Specifications (apple.com)`, url: `https://www.apple.com/${slug}/specs/` }, text: await pageText(`https://www.apple.com/${slug}/specs/`, focus, 9000, true, true) })));
  const words = full.filter((w) => w.length >= 2);
  return pages.filter((p) => p.text && (focus.length ? focus.some((t) => hasToken(p.text.toLowerCase(), t)) : words.every((w) => p.text.toLowerCase().includes(w))));
}

/** support.apple.com 제품 색인 → 제품 문서 → Tech Specs (구형 모델 포함) */
async function appleSupportSpecs(lower: string, cat: string, family: string[], focus: string[]): Promise<Array<{ s: SourceLink; text: string }>> {
  const items = (await appleIndex(cat)).filter((x) => family.every((w) => x.name.toLowerCase().includes(w)));
  const nameHas = (n: string, t: string) => hasToken(n.toLowerCase(), t);
  const sizes = lower.match(/\b\d{2}(?=\s*(?:-inch|형|인치)|\b)/g)?.filter((n) => Number(n) >= 11 && Number(n) <= 32) ?? [];
  const sizeOk = (n: string) => sizes.length === 0 || sizes.some((s) => n.includes(`${s}-inch`)) || !/\d{2}-inch/.test(n);
  // 칩 토큰이 이름에 없는 질의(예: "iPhone 16 Pro")는 영문 단어·숫자가 모두 들어 있고 군더더기가 가장 적은 항목
  const words = lower.match(/[a-z0-9]+/g) ?? [];
  let picks = focus.length ? items.filter((x) => focus.every((t) => nameHas(x.name, t)) && sizeOk(x.name)) : items.filter((x) => words.every((w) => new RegExp(`(^|[^a-z0-9])${w}([^a-z0-9]|$)`).test(x.name.toLowerCase()))).sort((a, b) => a.name.length - b.name.length);
  if (picks.length === 0 && focus.length) {
    const conflict = (n: string) =>
      focus.some((t) => {
        const m = /^([a-z]+)(\d+)$/.exec(t);
        return !!m && modelTokens(n).some((x) => x !== t && new RegExp(`^${m[1]}\\d+$`).test(x));
      });
    picks = items.filter((x) => !conflict(x.name) && sizeOk(x.name)).slice(0, 3);
  }
  const found = await Promise.all(picks.slice(0, 3).map(async (p) => ({ name: p.name, url: await appleSpecUrl(p.url) })));
  const specs = [...new Map(found.filter((f): f is { name: string; url: string } => !!f.url).map((f) => [f.url, f])).values()];
  const siblings = focus.flatMap((t) => {
    const m = /^([a-z]+)(\d+)$/.exec(t);
    return m ? [t, `${m[1]}${Number(m[2]) + 1}`, `${m[1]}${Number(m[2]) - 1}`] : [t];
  });
  const pages = await Promise.all(specs.map(async (f) => ({ s: { title: `${f.name} - Tech Specs`, url: f.url }, text: await pageText(f.url, siblings, 9000, true) })));
  console.info(`[spec-search] apple ${cat}: ${items.length} family items → picks [${picks.slice(0, 3).map((p) => p.name).join(" | ")}] → specs ${specs.map((f) => f.url.split("/").pop()).join(",") || 0} → text ${pages.map((p) => p.text.length).join(",")}`);
  return pages.filter((p) => p.text && (focus.length === 0 || focus.some((t) => hasToken(p.text.toLowerCase(), t))));
}

export interface Evidence {
  text: string;
  sources: SourceLink[];
  /** 제조사 공식 사양 문서 본문만 모은 것 */
  official?: string;
}

/** 제품군 이름 단어 (모델 토큰과 그 바로 뒤의 칩 등급어 제외, 예: "Mac Studio m4 Max" → mac, studio) */
export function familyWords(enq: string): string[] {
  const ws = enq.toLowerCase().split(/\s+/);
  return ws.filter((w, i) => w.length >= 3 && !modelTokens(w).length && !/^\d+$/.test(w) && !/-inch$/.test(w) && !(i > 0 && modelTokens(ws[i - 1]).length && /^(pro|max|ultra|plus|mini)$/.test(w)));
}

/**
 * 1단 무료 공개 근거 (Workers 에서 응답하는 공개 API 만):
 *  Wikidata 별칭 정규화 → en/ko MediaWiki list=search + action=parse 스펙표 → Apple 기기는 support.apple.com 공식 사양서 직접 결합
 */
export async function collectEvidence(query: string): Promise<Evidence> {
  const enq = englishQuery(query);
  const family = familyWords(enq);
  const familyQ = family.join(" ");
  const focus = modelTokens(enq);
  const [wd, apple, enHits, famHits, koHits] = await Promise.all([
    wikidataResolve(enq, familyQ, focus),
    appleSpecPages(enq, family, focus),
    wikiSearch("en", enq),
    familyQ && familyQ !== enq.toLowerCase() ? wikiSearch("en", familyQ, 1) : Promise.resolve([] as string[]),
    wikiSearch("ko", query),
  ]);
  const labelHits = wd.label && wd.label.toLowerCase() !== enq.toLowerCase() && !wd.en.length ? await wikiSearch("en", wd.label, 1) : [];
  const uniq = (xs: string[]) => [...new Map(xs.map((x) => [x.toLowerCase(), x])).values()];
  // 전문 검색 결과는 질의 모델 토큰이나 제품군 단어를 모두 가진 문서만 (예: "맥미니 m5" 에 Mac Studio · MS-DOS 문서 차단), 토큰 일치 문서 우선
  const hasFocus = (t: string) => focus.some((f) => hasToken(t.toLowerCase(), f));
  const relevant = (t: string, words: string[]) => hasFocus(t) || (words.length > 0 && words.every((w) => t.toLowerCase().replace(/\s+/g, "").includes(w)));
  const byFocus = (xs: string[]) => [...xs.filter(hasFocus), ...xs.filter((x) => !hasFocus(x))];
  const koFamily = query.toLowerCase().split(/\s+/).filter((w) => !modelTokens(w).length && !/^\d+$/.test(w) && /[가-힣]/.test(w));
  const enTitles = uniq([...wd.en, ...labelHits.filter(hasFocus), ...byFocus([...enHits, ...famHits].filter((t) => relevant(t, family.map((w) => w.replace(/\s+/g, "")))))]).slice(0, 3);
  const koTitles = uniq([...wd.ko, ...byFocus(koHits.filter((t) => relevant(t, koFamily)))]).slice(0, 2);
  const [en, ko] = await Promise.all([wikiPages("en", enTitles, focus), wikiPages("ko", koTitles, focus, 4000)]);

  // Apple 색인에서 못 찾은 경우: 위키 각주의 같은 제품군 공식 사양 링크로 보완
  let official = apple;
  if (official.length === 0) {
    const sameFamily = en.links.filter((l) => family.length > 0 && family.every((w) => l.title.toLowerCase().includes(w)));
    const specCands = [...new Map([...sameFamily.filter((l) => focus.some((t) => hasToken(l.title.toLowerCase(), t))), ...sameFamily.slice(-3)].map((l) => [l.url, l])).values()].slice(0, 4);
    const siblings = focus.flatMap((t) => {
      const m = /^([a-z]+)(\d+)$/.exec(t);
      return m ? [t, `${m[1]}${Number(m[2]) + 1}`, `${m[1]}${Number(m[2]) - 1}`] : [t];
    });
    official = (await Promise.all(specCands.map(async (s) => ({ s, text: await pageText(s.url, siblings, 9000, true) })))).filter(
      (p) => p.text && (focus.length === 0 || focus.some((t) => hasToken(p.text.toLowerCase(), t))),
    );
  }
  console.info(`[spec-search] evidence "${query}" → wd:${wd.label || "-"} official:${official.map((p) => p.s.url.replace(/^https:\/\/(www\.)?/, "")).join(",") || 0} en:[${enTitles.join("|")}]=${en.text.length} ko:[${koTitles.join("|")}]=${ko.text.length}`);
  return {
    text: [wd.text, ...official.map((p) => `[${hostOf(p.s.url)} official spec page: ${p.s.title}]\n${p.text}`), en.text, ko.text].filter(Boolean).join("\n\n").slice(0, 24000),
    sources: [...official.map((p) => p.s), ...en.sources, ...ko.sources],
    official: official.map((p) => p.text).join("\n"),
  };
}

/** 근거 본문 최소 분량 — 이보다 적으면 곧바로 그라운딩으로 승격 */
export const MIN_EVIDENCE_CHARS = 1200;

function modelTokens(s: string): string[] {
  // 숫자가 섞인 모델 식별 토큰(m5, s25, a7c, 5080, p16s …). 단독 1~2자리 숫자는 크기·세대 표기와 겹쳐 제외.
  return (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((t) => /\d/.test(t) && (/[a-z]/.test(t) || t.length >= 3) && !/^(19|20)\d\d$/.test(t));
}

function hasToken(haystack: string, tok: string): boolean {
  // 숫자로 시작하는 토큰(7c, 5080)은 앞 글자 접두(α7c → a7c, rtx5080)를 허용
  const left = /^\d/.test(tok) ? "(^|[^0-9])" : "(^|[^a-z0-9])";
  return new RegExp(`${left}${tok}([^a-z0-9]|$)`).test(haystack);
}

/**
 * 비그라운딩 파싱 결과가 실제로 근거 본문에 있는 기기인지 교차검증한다.
 * - 제품명·칩명의 모델 식별 토큰이 모두 근거에 등장해야 한다 (예: "M5" 기기를 M4 문서로 꾸며내는 것 차단)
 * - 수치 지표가 최소 3개 이상 채워져야 한다
 */
export function verifyAgainstEvidence(device: Device, evidence: string): boolean {
  const hay = evidence.toLowerCase();
  // 제품명: 모델 식별 토큰은 전부, 토큰이 없으면 영문 단어(3자 이상)가 전부 근거에 있어야 한다
  const nameToks = modelTokens(device.name);
  const nameWords = (device.name.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => w !== "inch");
  if (nameToks.length ? !nameToks.every((t) => hasToken(hay, t)) : nameWords.length === 0 || !nameWords.every((w) => hay.includes(w))) return false;
  // 칩·SKU 토큰: 60% 이상 근거에 등장 (세부 SKU 일부가 발췌 밖에 있는 경우 허용, 지어낸 칩 라인업은 차단)
  const chipToks = [...new Set(device.variants.flatMap((v) => v.tiers.flatMap((t) => modelTokens(t.processor))))].filter((t) => !nameToks.includes(t));
  if (chipToks.length && chipToks.filter((t) => hasToken(hay, t)).length < Math.ceil(chipToks.length * 0.6)) return false;
  // 내용 분량: 수치 지표 3개 이상, 또는 지표가 원래 적은 기기(오디오 등)는 스펙표 6행 이상
  const filled = device.variants.reduce((n, v) => n + Object.keys(v.metrics).length + v.tiers.reduce((m, t) => m + Object.keys(t.metrics).length + (t.ramGb.length ? 1 : 0), 0), 0);
  const rows = device.specGroups.reduce((n, g) => n + g.rows.length, 0);
  return filled >= 3 || (filled >= 1 && rows >= 6);
}

/**
 * 질의에 칩·세대 토큰(m5, s25 …)이 있으면, 같은 접두어의 다른 번호(m4, m6 …)만 가진 등급·모델은 제거한다.
 * 모두 제거되면 원본을 유지한다.
 */
/** 제품명이 질의의 칩·세대 토큰과 다른 번호(예: 질의 m5 ↔ 이름 "M6 or M5 Pro")를 섞어 부르면 true */
export function nameContradictsQuery(name: string, query: string): boolean {
  const toks = modelTokens(name);
  // 이름에 질의 토큰 자체가 있으면 모순이 아니다 — 공식 통합 라인업명 (예: "Mac mini (M6 or M5 Pro)" ↔ 질의 m5)
  return modelTokens(englishQuery(query))
    .map((t) => t.match(/^([a-z]+)(\d+)$/))
    .some((m) => !!m && !toks.includes(m[0]) && toks.some((t) => t !== m[0] && new RegExp(`^${m[1]}\\d+$`).test(t)));
}

/**
 * @param official 제조사 공식 사양 문서 본문 — 한 문서는 한 모델을 설명하므로, 질의 칩과 함께 그 문서에 적힌 다른 칩은 같은 모델의 실제 구성이다
 */
/**
 * 같은 칩·코어 구성이 메모리/저장공간 조합별로 여러 등급으로 쪼개져 오면(예: 공식 사양표의 "Model 1~3" 열) 하나로 합친다.
 * 등급 = 칩 구성 하나. 메모리·저장공간 선택지는 합집합.
 */
export function mergeSameChipTiers(device: Device): Device {
  const variants = device.variants.map((v) => {
    const out: typeof v.tiers = [];
    for (const t of v.tiers) {
      const chip = (x: typeof t) => chipTokens(x.processor).filter((w) => w !== "apple" && w !== "chip").join(" ");
      // 한쪽 코어 수가 비어 있으면 같은 구성으로 본다 (GPU 만 다른 구성 — 예: M2 8코어/10코어 GPU — 은 따로 둔다)
      const eq = (a?: number, b?: number) => a === undefined || b === undefined || a === b;
      const same = t.processor ? out.find((o) => o.processor && chip(o) === chip(t) && eq(o.metrics.cpuCores, t.metrics.cpuCores) && eq(o.metrics.gpuCores, t.metrics.gpuCores)) : undefined;
      if (!same) {
        out.push({ ...t, ramGb: [...t.ramGb], storageGb: [...t.storageGb], metrics: { ...t.metrics } });
        continue;
      }
      same.ramGb = [...new Set([...same.ramGb, ...t.ramGb])].sort((a, b) => a - b);
      same.storageGb = [...new Set([...same.storageGb, ...t.storageGb])].sort((a, b) => a - b);
      for (const [k, val] of Object.entries(t.metrics)) if (same.metrics[k as keyof typeof same.metrics] === undefined) (same.metrics as Record<string, unknown>)[k] = val;
    }
    return { ...v, tiers: out };
  });
  return { ...device, variants };
}

export function pruneToQuery(input: Device, query: string, official?: string): Device {
  const device = mergeSameChipTiers(input);
  const q = modelTokens(englishQuery(query)).map((t) => t.match(/^([a-z]+)(\d+)$/)).filter((m): m is RegExpMatchArray => !!m);
  if (q.length === 0) return device;
  const conflicts = (text: string) => {
    const toks = modelTokens(text);
    return q.some(([full, prefix]) => !toks.includes(full) && toks.some((t) => t !== full && new RegExp(`^${prefix}\\d+$`).test(t)));
  };
  const matches = (text: string) => q.some(([full]) => modelTokens(text).includes(full));
  // 질의 칩과 맞는 모델·등급을 앞에 둔다 → 기본 선택이 질의 칩 (예: 맥미니 m5 → M5 Pro 구성)
  const order = <T,>(xs: T[], text: (x: T) => string) => [...xs.filter((x) => matches(text(x))), ...xs.filter((x) => !matches(text(x)))];
  const tierText = (t: Device["variants"][number]["tiers"][number]) => `${t.label} ${t.processor}`;
  const varText = (v: Device["variants"][number]) => `${v.label} ${v.tiers.map(tierText).join(" ")}`;
  // 제품명 자체가 다른 칩을 함께 부르는 공식 통합 라인업이면 다른 칩 구성도 실제 판매 구성이므로 남긴다
  const officialMix = matches(device.name) && modelTokens(device.name).some((t) => q.some(([full, prefix]) => t !== full && new RegExp(`^${prefix}\\d+$`).test(t)));
  // 공식 사양 문서에 질의 칩과 함께 적힌 다른 칩 구성은 같은 모델의 실제 선택지다 (예: Mac mini 사양서의 M6 / M5 Pro)
  const hay = official?.toLowerCase() ?? "";
  const sameModel = !!hay && q.every(([full]) => hasToken(hay, full));
  const sibling = (text: string) => sameModel && modelTokens(text).filter((tok) => /^[a-z]+\d+$/.test(tok)).every((tok) => hasToken(hay, tok));
  const kept = officialMix
    ? device.variants
    : device.variants
        .filter((v) => !conflicts(v.label) || sibling(varText(v)))
        .map((v) => ({ ...v, tiers: v.tiers.filter((t) => !conflicts(tierText(t)) || sibling(tierText(t))) }))
        .filter((v) => v.tiers.length > 0);
  const base = kept.length ? kept : device.variants;
  const variants = order(base, varText).map((v) => ({ ...v, tiers: order(v.tiers, tierText) }));
  return { ...device, variants };
}

/**
 * 공식 사양서에 질의 칩과 함께 "칩 단락"(예: "Apple M6 chip")으로 적힌 같은 계열 칩 중 결과 등급에 빠진 것.
 * 예: 맥미니 m5 → 사양서 "Apple M6 chip / Apple M5 Pro chip" 인데 결과에 M5 Pro 만 있으면 ["m6"]
 */
export function missingSiblingChips(device: Device, query: string, official: string): string[] {
  const hay = official.toLowerCase().replace(/[\u2010-\u2015]/g, "-");
  const q = modelTokens(englishQuery(query))
    .map((t) => /^([a-z]+)(\d+)$/.exec(t))
    .filter((m): m is RegExpExecArray => !!m);
  if (q.length === 0 || !q.every(([full]) => hasToken(hay, full))) return [];
  const tiers = device.variants.flatMap((v) => v.tiers);
  const out = new Set<string>();
  for (const c of officialConfigs(official)) {
    const base = c.tokens[0];
    if (!q.some(([, prefix]) => new RegExp(`^${prefix}\\d+$`).test(base))) continue;
    // 같은 칩 이름(등급어 포함)·같은 CPU 코어 수의 등급이 있어야 덮인 것으로 본다
    const covered = tiers.some((t) => {
      const tt = chipTokens(t.processor || t.label);
      const tier = ["pro", "max", "ultra"].filter((g) => tt.includes(g));
      return c.tokens.every((x) => tt.includes(x)) && tier.length === c.tokens.length - 1 && (c.cpu === null || t.metrics.cpuCores === c.cpu);
    });
    if (!covered) out.add(base);
  }
  return [...out];
}

/**
 * 공식 사양서의 칩 구성: "Apple M6 chip / 12-core CPU …", "Configurable to: M5 Pro with 18-core CPU and 20-core GPU"
 * → [{ tokens: ["m6"], cpu: 12 }, { tokens: ["m5","pro"], cpu: 15 }, { tokens: ["m5","pro"], cpu: 18 }]
 */
export function officialConfigs(official: string): Array<{ tokens: string[]; cpu: number | null }> {
  const text = official.replace(/[\u2010-\u2015]/g, "-").replace(/[ \t\u00a0]+/g, " ");
  const out = new Map<string, { tokens: string[]; cpu: number | null }>();
  const add = (name: string, cpu: string | undefined) => {
    const tokens = name.toLowerCase().split(/\s+/);
    const c = cpu ? Number(cpu) : null;
    out.set(`${tokens.join(" ")}|${c}`, { tokens, cpu: c });
  };
  for (const m of text.matchAll(/Apple ([A-Z]\d+(?: (?:Pro|Max|Ultra))?) chip\s*\n?\s*(?:(\d+)-core CPU)?/g)) add(m[1], m[2]);
  for (const m of text.matchAll(/\b([A-Z]\d+(?: (?:Pro|Max|Ultra))?) with (\d+)-core CPU/g)) add(m[1], m[2]);
  // 코어 수가 붙은 항목이 있으면 같은 칩의 코어 미상 항목은 뺀다
  for (const [k, v] of out) if (v.cpu === null && [...out.values()].some((o) => o.cpu !== null && o.tokens.join(" ") === v.tokens.join(" "))) out.delete(k);
  return [...out.values()];
}

export function lineupPrompt(device: Device, chips: string[], official: string): string {
  const names = chips.map((c) => c.toUpperCase()).join(", ");
  return `The official tech-specs page below describes ONE product, "${device.name}", which is sold with more than one chip. List ONLY the configurations built on the ${names} chip family (every chip option of that family offered in this product, including its "Configurable to" upgrades) as tiers.
One tier per chip configuration (never split by memory or storage). For each tier: "label" short Korean label with chip name and core counts, "processor" the chip name as Geekbench lists it (e.g. "Apple ${names.split(", ")[0]}"), "gpu" the GPU description, "ramGb" and "storageGb" as comma-separated GB numbers inside a string (1TB = 1024) listing the base amount and every "Configurable to" amount sold with that chip, "metrics" {"cpuCores", "gpuCores"} as plain numbers.
Copy numbers only from the text. Reply with ONE JSON object only: {"tiers": [{"label": "", "processor": "", "gpu": "", "ramGb": "16,24", "storageGb": "256,512", "metrics": {"cpuCores": null, "gpuCores": null}}]}

OFFICIAL TECH SPECS:
${official.slice(0, 12000)}`;
}

/** 빠진 칩 등급을 공식 사양서에서 한 번 더 뽑아 첫 번째(질의) 모델에 덧붙인다. 사양서에 없는 칩 등급은 버린다. */
export function mergeSiblingTiers(device: Device, raw: unknown, chips: string[], official: string): Device {
  const tiersRaw = (raw as { tiers?: unknown })?.tiers;
  if (!Array.isArray(tiersRaw) || device.variants.length === 0) return device;
  const tmp = normalizeDevice({ raw: { name: device.name, domain: device.domain, variants: [{ label: "x", tiers: tiersRaw }] }, provenance: "sourced", sources: [] });
  const hay = official.toLowerCase();
  const fresh = (tmp?.variants[0]?.tiers ?? []).filter((t) => {
    const toks = modelTokens(`${t.label} ${t.processor}`);
    return t.processor && chips.some((c) => toks.includes(c)) && toks.filter((x) => /^[a-z]+\d+$/.test(x)).every((x) => hasToken(hay, x));
  });
  if (fresh.length === 0) return device;
  const [first, ...rest] = device.variants;
  const used = new Set(first.tiers.map((t) => t.id));
  let n = 0;
  const nextId = () => {
    while (used.has(`t${n}`)) n++;
    used.add(`t${n}`);
    return `t${n}`;
  };
  const added = fresh.map((t) => ({ ...t, id: nextId(), bench: undefined }));
  return { ...device, variants: [{ ...first, tiers: [...first.tiers, ...added].slice(0, 10) }, ...rest] };
}

/** 공식 사양서의 칩 단락 제목 (예: "Apple M6 chip" · "Apple M5 Pro chip" → ["Apple M6", "Apple M5 Pro"]) */
export function officialChips(official: string): string[] {
  return [...new Set([...official.matchAll(/^\s*(Apple\s+[A-Z]\d+(?:\s+(?:Pro|Max|Ultra|Bionic))?)\s+chip\s*$/gm)].map((m) => m[1].replace(/\s+/g, " ")))];
}

export function evidencePrompt(query: string, today: string, evidence: string, official = ""): string {
  const en = englishQuery(query);
  const chip = modelTokens(en).find((t) => /^[a-z]+\d+$/.test(t));
  const family = familyWords(en).join(" ");
  // "제품군 + 칩" 질의(예: 맥미니 m5)는 그 칩 옵션을 파는 모델 전체 구성을 원한다는 뜻을 명시한다
  const intent =
    chip && family
      ? `\nThe user means the ${family} model that is sold with a ${chip.toUpperCase()}-family chip option (e.g. ${chip.toUpperCase()}, ${chip.toUpperCase()} Pro). Describe that model and list ALL of its chip configurations as tiers, including other chips sold in the same model (such as a base chip of a newer generation).`
      : "";
  const chips = officialChips(official);
  const lineup = chips.length >= 2 ? `\nThe official tech-specs page in the reference text lists these chip options for this model: ${chips.join(", ")}. Output one tier for EACH chip configuration (each chip, plus each "Configurable to" chip upgrade with more cores), with that chip's own core counts. Do not split a chip into several tiers by memory or storage: ramGb / storageGb list the base amount AND every "Configurable to" amount sold with that chip.` : "";
  return `${buildPrompt(query, today)}${intent}${lineup}

You cannot browse. Use ONLY the reference text below as your search results. Copy numbers only when they appear in it; otherwise null. Leave "sources" empty.
If the user did not name a generation or year, describe the most recent generation that appears in the reference text.
If the maker sells one model whose official name combines chips (e.g. "Mac mini (M6 or M5 Pro)"), keep that official name and list every chip configuration as its own tier with its own core counts — include the other chip options of that same model too, even if the user typed only one chip (the app pre-selects the chip the user typed).
Fill gb6Single / gb6Multi / gb6Compute only with Geekbench 6 numbers written in the reference text for that exact chip; otherwise null.
If the reference text does not clearly describe this exact product (the same generation, chip and model number the user means), reply {"found": false, "reason": "insufficient"} instead of guessing.

REFERENCE TEXT:
${evidence}`;
}

// ---------------------------------------------------------------------------
// 최종 백업: 공개 근거 + Workers AI 파싱 (D1 저장 안 함)
// ---------------------------------------------------------------------------

async function backupSearch(env: SpecEnv, query: string, today: string, evidence: Evidence): Promise<GeminiOut> {
  if (!env.AI) throw new UpstreamError("config", "AI binding missing");
  if (!evidence.text.trim()) throw new UpstreamError("network", "no backup text");
  let out: unknown;
  try {
    out = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
      messages: [
        { role: "system", content: "You output a single JSON object and nothing else." },
        { role: "user", content: evidencePrompt(query, today, evidence.text.slice(0, 14000), evidence.official) },
      ],
      max_tokens: 3500,
      temperature: 0.1,
    });
  } catch (e) {
    const msg = String(e);
    throw new UpstreamError(/429|capacity|rate|allocation|neurons|4006/i.test(msg) ? "quota" : "upstream", msg);
  }
  const resp = (out as { response?: unknown })?.response;
  const json = typeof resp === "string" ? extractJson(resp) : resp && typeof resp === "object" ? resp : (() => { throw new UpstreamError("parse", "ai body"); })();
  return { json, sources: evidence.sources, grounded: false };
}

// ---------------------------------------------------------------------------
// Geekbench 실측 결합
// ---------------------------------------------------------------------------

const COMPUTING: Device["domain"][] = ["computer", "phone", "tablet", "gpu", "other"];

/** 근거 본문에 숫자가 실제로 쓰여 있는지 (3881 · 3,881 모두) */
export function numberInEvidence(n: number, evidence: string): boolean {
  const esc = (f: string) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [String(n), n.toLocaleString("en-US")].some((f) => new RegExp(`(^|[^\\d.,])${esc(f)}(?![\\d]|[.,]\\d)`).test(evidence));
}

interface ChipScore {
  single?: number;
  multi?: number;
  compute?: number;
  device: string;
}

const CHIP_PREFIX = "chip_gb6:";

async function readChipCache(db: D1Like | undefined, keys: string[]): Promise<Map<string, ChipScore>> {
  const out = new Map<string, ChipScore>();
  if (!db || keys.length === 0) return out;
  try {
    const marks = keys.map((_, i) => `?${i + 1}`).join(",");
    const { results } = await db.prepare(`SELECT cache_key, payload FROM device_cache WHERE cache_key IN (${marks})`).bind(...keys.map((k) => CHIP_PREFIX + k)).all<{ cache_key: string; payload: string }>();
    for (const r of results) out.set(r.cache_key.slice(CHIP_PREFIX.length), JSON.parse(r.payload) as ChipScore);
  } catch {
    // 캐시 조회 실패는 무시
  }
  return out;
}

async function writeChipCache(db: D1Like | undefined, rows: Map<string, ChipScore>): Promise<void> {
  if (!db || rows.size === 0) return;
  const sql = "INSERT INTO device_cache (cache_key, payload, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at";
  const stmts = [...rows].map(([k, v]) => db.prepare(sql).bind(CHIP_PREFIX + k, JSON.stringify(v), Date.now()));
  try {
    if (db.batch) await db.batch(stmts);
    else await Promise.all(stmts.map((st) => st.run()));
  } catch {
    // 무시
  }
}

export interface EnrichContext {
  db?: D1Like;
  /** 1단 공개 근거 본문 — 표에 없는 신규 칩의 Geekbench 6 수치를 검증할 때 쓴다 */
  evidence?: string;
}

/**
 * 등급(tier)별 Geekbench 6 점수 결합. 우선순위:
 *  1) 정적 참조 테이블 (칩명 + CPU/GPU 코어 tier 일치)
 *  2) D1 chip_gb6: 캐시 (이전에 공개 근거에서 검증된 신규 칩)
 *  3) 1단 파싱 값 중 근거 본문에 숫자가 그대로 있는 것 → chip_gb6: 에 저장
 *  4) 그라운딩 결과가 보고한 값 (구글 검색 근거)
 *  그 외 모델이 낸 숫자는 버린다.
 */
export async function enrichWithGeekbench(device: Device, ctx: EnrichContext = {}): Promise<Device> {
  if (!COMPUTING.includes(device.domain)) return device;
  const apple = /apple/i.test(device.brand) || /^apple\b/i.test(device.name);
  const tiers = device.variants.flatMap((v) => v.tiers);
  const cpuOf = (t: (typeof tiers)[number]) => (device.domain === "gpu" ? "" : t.processor);
  const keyOf = (t: (typeof tiers)[number]) => chipKey(cpuOf(t) || t.gpu || device.name, t.metrics.cpuCores);
  const cached = await readChipCache(ctx.db, [...new Set(tiers.map(keyOf))]);
  const toSave = new Map<string, ChipScore>();
  let tableHit = false;

  for (const t of tiers) {
    const llm = { single: t.metrics.gb6Single, multi: t.metrics.gb6Multi, compute: t.metrics.gb6Compute };
    delete t.metrics.gb6Single;
    delete t.metrics.gb6Multi;
    delete t.metrics.gb6Compute;
    t.bench = undefined;

    const cpuName = cpuOf(t);
    const gpuNames = (apple ? [t.processor] : [t.gpu, device.domain === "gpu" ? device.name : ""]).filter(Boolean);
    const cpu = cpuName ? lookupCpu(cpuName, t.metrics.cpuCores, /galaxy/i.test(device.name)) : null;
    const gpu = gpuNames.map((n) => lookupCompute(n, apple ? t.metrics.gpuCores : null)).find(Boolean) ?? null;
    if (cpu) {
      t.metrics.gb6Single = cpu.single;
      t.metrics.gb6Multi = cpu.multi;
    }
    if (gpu) t.metrics.gb6Compute = gpu.compute;
    if (cpu || gpu) {
      tableHit = true;
      const names = [cpu?.matched, gpu?.matched].filter(Boolean).join(" · ");
      t.bench = { kind: "geekbench_table", label: `Geekbench 6 · Notebookcheck 측정 평균 (${names})`, url: (cpu ?? gpu)!.url };
      continue;
    }

    const key = keyOf(t);
    const hit = cached.get(key);
    if (hit) {
      if (hit.single) t.metrics.gb6Single = hit.single;
      if (hit.multi) t.metrics.gb6Multi = hit.multi;
      if (hit.compute) t.metrics.gb6Compute = hit.compute;
      t.bench = { kind: "geekbench_sourced", label: "Geekbench 6 · 공개 리뷰·문서 수치" };
      continue;
    }

    if (device.provenance === "sourced" && ctx.evidence) {
      const ok = (n: number | undefined) => (n !== undefined && numberInEvidence(n, ctx.evidence!) ? n : undefined);
      const v = { single: ok(llm.single), multi: ok(llm.multi), compute: ok(llm.compute) };
      if (v.single || v.multi || v.compute) {
        if (v.single) t.metrics.gb6Single = v.single;
        if (v.multi) t.metrics.gb6Multi = v.multi;
        if (v.compute) t.metrics.gb6Compute = v.compute;
        t.bench = { kind: "geekbench_sourced", label: "Geekbench 6 · 공개 리뷰·문서 수치" };
        toSave.set(key, { ...v, device: device.name });
      }
    } else if (device.provenance === "grounded") {
      if (llm.single) t.metrics.gb6Single = llm.single;
      if (llm.multi) t.metrics.gb6Multi = llm.multi;
      if (llm.compute) t.metrics.gb6Compute = llm.compute;
      if (llm.single || llm.multi || llm.compute) t.bench = { kind: "web_grounded", label: "웹 검색 근거" };
    }
  }
  await writeChipCache(ctx.db, toSave);
  if (tableHit && !device.sources.some((s) => s.url.includes("notebookcheck.net"))) {
    device.sources.push({ title: "notebookcheck.net", url: "https://www.notebookcheck.net/Mobile-Processors-Benchmark-List.2436.0.html" });
  }
  return device;
}

// ---------------------------------------------------------------------------
// 진입점
// ---------------------------------------------------------------------------

export interface SearchOptions {
  refresh?: boolean;
  onStage?: (s: Stage) => void;
  today?: string;
}

export async function searchDevice(env: SpecEnv, rawQuery: string, opts: SearchOptions = {}): Promise<SearchResult> {
  const query = rawQuery.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 100);
  const stage = opts.onStage ?? (() => {});
  stage("spec");
  if (!opts.refresh) {
    const hit = await readCache(env.DB, query);
    if (hit) {
      stage("bench");
      stage("sheet");
      return { status: "found", device: hit, cached: true };
    }
  }
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const keys = parseKeys(env);
  await loadCooldowns(env.DB);
  /** 실시간 검색이 막혔을 때: 만료 캐시 → 비슷한 캐시 기기 추천 + 재시도 안내 */
  const fail = async (code: ErrorCode, retryAfterSec: number, extra = ""): Promise<SearchResult> => {
    const stale = await readCache(env.DB, query, true);
    if (stale) return { status: "found", device: stale, cached: true, stale: true };
    // 질의 그대로 → 모델 토큰을 뺀 제품군("Mac mini") 순으로, 처음 결과가 나온 단계만 쓴다 (무관한 기기 섞임 방지)
    const en = englishQuery(query);
    const family = familyWords(en).join(" ");
    let suggestions: string[] = [];
    for (const term of [...new Set([query, en, family].filter((t) => t.trim().length >= 3))]) {
      suggestions = await suggestFromCache(env.DB, term, 4);
      if (suggestions.length) break;
    }
    const message = code === "quota" ? quotaMessage(retryAfterSec) : `${ERROR_TEXT[code]}${extra}`;
    return { status: "error", code, message, retryable: true, ...(code === "quota" && retryAfterSec ? { retryAfterSec } : {}), ...(suggestions.length ? { suggestions } : {}) };
  };
  const finish = async (device: Device): Promise<SearchResult> => {
    await saveCooldowns(env.DB);
    stage("bench");
    await enrichWithGeekbench(device, { db: env.DB, evidence: evidence.text });
    stage("sheet");
    await writeCache(env.DB, query, device);
    return { status: "found", device, cached: false };
  };

  // 1단: 무료 공개 근거 → 일반 JSON 파싱 (googleSearch 일일 한도 절약)
  const evidence = await collectEvidence(query);
  let lastError: UpstreamError = new UpstreamError("config", "no key");
  if (keys.length && evidence.text.length >= MIN_EVIDENCE_CHARS) {
    try {
      const r = await runChain(keys, PARSE_MODELS, evidencePrompt(query, today, evidence.text, evidence.official), "json");
      if ((r.json as { found?: unknown })?.found !== false) {
        const parsed = normalizeDevice({ raw: r.json, provenance: "sourced", sources: evidence.sources });
        if (parsed) console.info(`[spec-search] parsed "${parsed.name}": ${parsed.variants.map((v) => `${v.label}[${v.tiers.map((t) => t.processor || t.label).join("/")}]`).join(" ; ")} · official:${evidence.official?.length ?? 0}`);
        let device = parsed && pruneToQuery(parsed, query, evidence.official);
        if (device && !nameContradictsQuery(device.name, query) && verifyAgainstEvidence(device, evidence.text)) {
          // 공식 통합 라인업에서 모델이 빠뜨린 칩 구성(예: Mac mini 의 M6)을 사양서만으로 한 번 더 추출 — 실패해도 본 결과는 유지
          const missing = evidence.official ? missingSiblingChips(device, query, evidence.official) : [];
          if (missing.length) {
            try {
              const extra = await runChain(keys, PARSE_MODELS, lineupPrompt(device, missing, evidence.official!), "json");
              device = pruneToQuery(mergeSiblingTiers(device, extra.json, missing, evidence.official!), query, evidence.official);
              console.info(`[spec-search] lineup +${missing.join(",")} → ${device.variants[0].tiers.map((t) => t.processor || t.label).join("/")}`);
            } catch (e) {
              console.warn(`[spec-search] lineup ${missing.join(",")} skipped: ${String(e).slice(0, 160)}`);
            }
          }
          return finish(device);
        }
      }
      console.info(`[spec-search] evidence insufficient for "${query}" → grounded`);
    } catch (e) {
      lastError = e instanceof UpstreamError ? e : new UpstreamError("upstream", String(e));
    }
  }

  // 2단: 근거 부족·검증 실패 시에만 Google Search 그라운딩으로 승격
  const override = (env.GEMINI_MODELS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  let out: GeminiOut | null = null;
  if (keys.length) {
    try {
      out = await runChain(keys, override.length ? override : GROUNDED_MODELS, buildPrompt(query, today), "grounded", (r) => !((r.json as { found?: unknown })?.found === false && !r.grounded));
    } catch (e) {
      lastError = e instanceof UpstreamError ? e : new UpstreamError("upstream", String(e));
    }
  }

  await saveCooldowns(env.DB);

  // 3단: Gemini 전면 장애 → 같은 공개 근거 + Workers AI 임시 백업 (저장 안 함)
  if (!out) {
    try {
      out = await backupSearch(env, query, today, evidence);
    } catch (e) {
      const be = e instanceof UpstreamError ? e : new UpstreamError("upstream", String(e));
      console.warn(`[spec-search] backup: ${be.code} ${be.message.slice(0, 200)}`);
      // 1차 실패 원인을 우선 보고 (쿼터 초과를 감추지 않는다)
      const code = lastError.code !== "config" ? lastError.code : be.code;
      return fail(code, lastError.retryAfterSec);
    }
  }

  const j = out.json as { found?: unknown; reason?: unknown };
  if (j?.found === false) {
    if (out.grounded) {
      return { status: "not_found", query, message: typeof j.reason === "string" && j.reason && j.reason !== "insufficient" ? j.reason : "공식 제원을 찾지 못했습니다." };
    }
    // 백업 자료에 없다는 것은 '기기 없음'의 근거가 되지 못한다 → 1차 장애 원인을 그대로 보고
    const code: ErrorCode = lastError.code === "config" ? "upstream" : lastError.code;
    return fail(code, lastError.retryAfterSec, " (임시 백업 검색 자료로는 공식 제원을 확인하지 못했습니다.)");
  }
  const parsed = normalizeDevice({ raw: out.json, provenance: out.grounded ? "grounded" : "backup", sources: out.sources });
  const device = parsed && pruneToQuery(parsed, query);
  if (!device) return { status: "error", code: "parse", message: ERROR_TEXT.parse, retryable: true };
  return finish(device);
}
