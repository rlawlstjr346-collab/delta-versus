import { enrichProfileWithSilicon } from "./benchmarks/siliconDb";
import { CATEGORY_LABEL } from "./category";
import { normalizeBrandName } from "./entityGate";
import type { OpenWebSource } from "./openweb";
import { extractJson, sanitizeDeviceProfile, sanitizeUrl } from "./sanitize";
import type { CategoryKey, DeviceProfile, ExistenceStatus, RegionSku } from "./types";

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

let cachedModelCandidates: string[] | null = null;
let preferredGroundedModel: string | null = null;
let preferredDirectModel: string | null = null;
const deadModels = new Set<string>();
const noGroundingModels = new Set<string>();
const groundedRateLimitedUntil = new Map<string, number>();
const directRateLimitedUntil = new Map<string, number>();
let groundedGlobalBackoffUntil = 0;

export interface GeminiExistenceVerdict {
  existenceStatus: ExistenceStatus;
  canonicalName: string | null;
  canonicalBrand: string | null;
  releaseYearMonth: string | null;
  officialEvidenceSummary: string | null;
  closestExistingModels: string[];
}

export type GeminiResolveResult =
  | {
      kind: "verified";
      profile: DeviceProfile;
      verdict: GeminiExistenceVerdict;
      model: string;
    }
  | {
      kind: "rejected";
      verdict: GeminiExistenceVerdict;
      model: string;
    };

const VALID_EXISTENCE_STATUS = new Set<ExistenceStatus>([
  "verified_released",
  "unreleased_or_rumor",
  "nonexistent_or_contradictory",
  "ambiguous",
]);

function isModelAvailable(model: string, requireGrounding = false): boolean {
  if (deadModels.has(model)) return false;
  if (requireGrounding && noGroundingModels.has(model)) return false;
  const map = requireGrounding ? groundedRateLimitedUntil : directRateLimitedUntil;
  const until = map.get(model);
  if (until && Date.now() < until) return false;
  return true;
}

function getGeminiApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  return key.length > 10 ? key : null;
}

export function hasGeminiKey(): boolean {
  return getGeminiApiKey() !== null;
}

function parseModelVersion(name: string): number {
  const m = name.match(/gemini-(\d+(?:\.\d+)?)/i);
  return m ? Number(m[1]) : 0;
}

/**
 * Dynamically discovers candidate `flash` models supporting `generateContent`,
 * ordered by stability & version, with `flash-lite` as resilient fallback when
 * primary models return 404/429. Never logs or leaks the API key.
 */
export async function discoverGeminiCandidates(requireGrounding = false): Promise<string[]> {
  if (cachedModelCandidates && cachedModelCandidates.length > 0) {
    const alive = cachedModelCandidates.filter((m) => isModelAvailable(m, requireGrounding));
    const pref = requireGrounding ? preferredGroundedModel : preferredDirectModel;
    if (pref && isModelAvailable(pref, requireGrounding)) {
      return [pref, ...alive.filter((m) => m !== pref)];
    }
    return alive;
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) return [];

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${GEMINI_BASE}/models?pageSize=100`, {
      signal: ctrl.signal,
      headers: { "x-goog-api-key": apiKey },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const models = data.models ?? [];

    const MEDIA_EXCLUDE_RE = /(image|tts|live|embedding|vision|audio|thinking|robotics|computer|omni|transcribe|nano|banana|lyria)/i;

    const allFlash = models
      .filter((m) => {
        const id = (m.name ?? "").replace(/^models\//, "");
        const supports = m.supportedGenerationMethods?.includes("generateContent");
        return Boolean(supports && /flash/i.test(id) && !MEDIA_EXCLUDE_RE.test(id));
      })
      .map((m) => (m.name ?? "").replace(/^models\//, ""));

    const tier1 = allFlash
      .filter((id) => !/(lite|preview|exp)/i.test(id))
      .sort((a, b) => parseModelVersion(b) - parseModelVersion(a));
    const tier2 = allFlash
      .filter((id) => /preview/i.test(id) && !/lite/i.test(id))
      .sort((a, b) => parseModelVersion(b) - parseModelVersion(a));
    const tier3 = allFlash
      .filter((id) => /lite/i.test(id) && !/preview/i.test(id))
      .sort((a, b) => parseModelVersion(b) - parseModelVersion(a));
    const tier4 = allFlash
      .filter((id) => /lite/i.test(id) && /preview/i.test(id))
      .sort((a, b) => parseModelVersion(b) - parseModelVersion(a));

    const ordered = [...new Set([...tier1, ...tier2, ...tier3, ...tier4])];
    cachedModelCandidates = ordered;
    return ordered;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverGeminiModel(): Promise<string | null> {
  const candidates = await discoverGeminiCandidates();
  return candidates[0] ?? null;
}

interface GeminiResponsePayload {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    groundingMetadata?: {
      groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
    };
  }>;
}

function buildSchemaPrompt(query: string, categoryHint: CategoryKey, regionSku: RegionSku, extraRule: string): string {
  return `당신은 오픈월드 하드웨어 실존 검증 · 계측 분석 엔진 DELTA.의 엄격한 구조화 리졸버입니다.
사용자 검색어: "${query}"
카테고리 힌트: "${categoryHint}" (${CATEGORY_LABEL[categoryHint]})
유통 기준: "${regionSku}" (kr_official=국내정발, cn_import=중국직구/내수, global=해외직구)

${extraRule}

[0순위 필수 — 실존 개체 판정 규칙 (가장 중요)]
1. 스펙을 채우기 전에 반드시 대상 기기가 실제로 제조사에서 정식 발표·출시한 하드웨어인지 먼저 검증하여 "existenceStatus"를 판정하세요:
   - "verified_released": 제조사가 정식 발표 및 출시한 실존 하드웨어임이 확실함.
   - "unreleased_or_rumor": 아직 정식 발표·출시되지 않은 미래 세대·루머·미출시 모델 (예: Mac mini M7, iPhone 99, Galaxy S35, RTX 9090 등).
   - "nonexistent_or_contradictory": 존재하지 않는 모델이거나 브랜드와 칩셋/OS 조합이 물리적으로 모순됨 (예: 맥북프로 라이젠, 갤럭시북 Apple M4 등).
   - "ambiguous": 모델명이 지나치게 모호하여 단일 기기를 특정할 수 없음.
2. "unreleased_or_rumor", "nonexistent_or_contradictory", "ambiguous"인 경우:
   - 절대로 추정 스펙을 지어내거나, 동명 타사 기기(예: 맥미니 M7 검색 시 GMKtec M7 미니PC)의 스펙을 대신 채워 넣지 마세요!
   - 즉시 device: null, specGroups: [], checkpoints: [], suggestedRivals: [] 로 반환하고, closestExistingModels 배열에 동일 브랜드·라인업의 실제 정식 출시 모델명(예: ["Apple Mac mini (M4, 2024)", "Apple Mac mini (M4 Pro, 2024)"])을 담아 반환하세요.
3. 오직 "verified_released"로 확정된 경우에만 device 및 specGroups를 채우세요.
   - 이때 device.name과 canonicalName에는 사용자 검색어를 그대로 에코하지 말고 반드시 검증된 제조사 정식 영문/공식 명칭(예: "Apple Mac mini (M4, 2024)", "Lenovo ThinkPad P16v Gen 2", "GMKtec NucBox M7")을 적으세요.
   - device.brand와 canonicalBrand에는 정식 제조사명(예: "Apple", "Lenovo", "Samsung", "GMKtec")을 적으세요.

[세부 스펙 작성 규율 (verified_released일 때만)]
1. 해당 기기군에 진짜 중요한 동적 specGroups(3~5개 그룹: 연산 · 아키텍처, 벤치마크 실측, 메모리 · 스토리지, 디스플레이 · 광학 계측, 배터리 · 발열 · 전력, 포트 · 무선 · 물리 규격)를 생성하세요.
2. 100점 점수·별점·등급(score/rating/grade) 필드나 위키백과 줄글 요약 행(summary_fact / 공개 문서 개요)을 절대 만들지 마세요.
3. dataKind는 반드시 "measured", "claimed", "fact" 중 하나로 구분하세요. 확인 불가 값은 value: null, rawNumber: null.
4. 표준 키를 적극 사용하세요:
   - 연산/벤치: chipset, gpu, cinebench_r23_single, cinebench_r23_multi, cinebench_2024_single, cinebench_2024_multi, geekbench6_single, geekbench6_multi, geekbench6_gpu, threemark_wle, threemark_timespy, stability_pct, mem_bandwidth_gbs
   - 메모리/화면/전력: ram_gb, storage_gb, display_size, brightness_nits, refresh_hz, display_pwm_hz, display_delta_e, battery_hours, battery_wh, battery_mah, charging_w, power_idle_w, power_load_w, noise_dba, weight_g, price_krw, ports
   - 배터리 단위 엄격 분리: 노트북·UMPC·태블릿의 전력량(Wh)은 반드시 key="battery_wh", unit="Wh"로 기록하고 battery_mah를 쓰지 마세요.
5. 단일 확정 스펙 + optionCatalog 분리 원칙:
   - 본문 specGroups의 chipset, gpu, ram_gb, storage_gb에는 복수 옵션을 섞지 말고 대표 기본 트림 1개만 단일 확정 값으로 적으세요.
   - 모든 CPU·GPU·RAM·스토리지 선택지는 device.optionCatalog(cpuOptions, gpuOptions, ramOptionsGb, storageOptionsGb, ramSlotType, ramStandard, maxRamGb)에 구조화하세요.
   - priceBands[].text는 줄글 금지, "약 240~320만원"처럼 25자 이내 숫자 시세만 짧게 적으세요.
6. 응답은 순수 JSON 객체 하나만 출력하세요.

출력 JSON 스키마:
{
  "existenceStatus": "verified_released | unreleased_or_rumor | nonexistent_or_contradictory | ambiguous",
  "canonicalName": "제조사 정식 명칭 또는 null",
  "canonicalBrand": "정식 제조사명 또는 null",
  "releaseYearMonth": "YYYY-MM 또는 YYYY 또는 null",
  "officialEvidenceSummary": "공식 발표·출시 근거 또는 미출시/모순 사유 1문장(한국어)",
  "closestExistingModels": ["실존 정식 출시 모델명 1", "실존 정식 출시 모델명 2"],
  "device": {
    "name": "제조사 정식 명칭 (canonicalName과 동일)",
    "brand": "정식 제조사명 (canonicalBrand와 동일)",
    "category": "${categoryHint}",
    "releaseDate": "YYYY-MM 또는 YYYY 또는 null",
    "priceBands": [{"label":"신품|직구|중고","text":"약 240~320만원 (25자 이내)","sourceName":"출처명","sourceUrl":"https://... 또는 null"}],
    "oneLiner": "한 줄 핵심 요약(한국어)",
    "optionCatalog": {
      "cpuOptions": ["Intel Core Ultra 7 155H"],
      "gpuOptions": ["Intel Arc 내장 그래픽"],
      "ramOptionsGb": [16, 32],
      "storageOptionsGb": [512, 1024],
      "ramSlotType": "sodimm_upgradeable|soldered_fixed|dimm_upgradeable|unknown",
      "ramStandard": "DDR5-5600",
      "maxRamGb": 96
    }
  },
  "specGroups": [
    {
      "group": "그룹명",
      "items": [
        {
          "key": "snake_case_key",
          "label": "항목명",
          "category": "그룹명",
          "value": "단일 확정 값 또는 null",
          "rawNumber": 123,
          "unit": "g|W|GB|시간|nits|Hz|Wh|mAh|원|inch 등 또는 null",
          "dataKind": "measured|claimed|fact",
          "lifeTip": "한국어 일상 체감 번역 1문장 또는 null",
          "sourceName": "출처명 또는 null",
          "sourceUrl": "실제 열리는 https URL 또는 null"
        }
      ]
    }
  ],
  "checkpoints": [
    {
      "title": "체크포인트 제목",
      "detail": "구체적 주의사항(한국어)",
      "severity": "info|warn|critical",
      "regions": ["kr_official","cn_import","global"]
    }
  ],
  "suggestedRivals": [
    {"name": "실존 기기명", "relation": "전작|상위기|경쟁기|대안폼팩터", "reason": "비교 이유"}
  ]
}`;
}

function cleanStringField(val: unknown, maxLen = 180): string | null {
  if (typeof val !== "string") return null;
  const t = val.replace(/\s+/g, " ").trim();
  if (!t || /^(null|undefined|n\/a|none|미확인)$/i.test(t)) return null;
  return t.slice(0, maxLen);
}

export function parseGeminiVerdict(raw: unknown): GeminiExistenceVerdict {
  const root = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const nested =
    root.verification && typeof root.verification === "object"
      ? (root.verification as Record<string, unknown>)
      : root;
  const dev = root.device && typeof root.device === "object" ? (root.device as Record<string, unknown>) : {};

  const statusRaw =
    typeof nested.existenceStatus === "string"
      ? nested.existenceStatus.trim()
      : typeof root.existenceStatus === "string"
      ? root.existenceStatus.trim()
      : "";

  const existenceStatus: ExistenceStatus = VALID_EXISTENCE_STATUS.has(statusRaw as ExistenceStatus)
    ? (statusRaw as ExistenceStatus)
    : "ambiguous";

  const canonicalName =
    cleanStringField(nested.canonicalName, 120) ??
    cleanStringField(root.canonicalName, 120) ??
    cleanStringField(dev.name, 120);

  const canonicalBrand = normalizeBrandName(
    cleanStringField(nested.canonicalBrand, 60) ??
      cleanStringField(root.canonicalBrand, 60) ??
      cleanStringField(dev.brand, 60)
  );

  const releaseYearMonth =
    cleanStringField(nested.releaseYearMonth, 40) ??
    cleanStringField(root.releaseYearMonth, 40) ??
    cleanStringField(dev.releaseDate, 40);

  const officialEvidenceSummary =
    cleanStringField(nested.officialEvidenceSummary, 240) ??
    cleanStringField(root.officialEvidenceSummary, 240);

  const rawClosest = Array.isArray(nested.closestExistingModels)
    ? nested.closestExistingModels
    : Array.isArray(root.closestExistingModels)
    ? root.closestExistingModels
    : [];

  const closestExistingModels = rawClosest
    .filter((x): x is string => typeof x === "string")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 2 && s.length <= 90)
    .slice(0, 6);

  return {
    existenceStatus,
    canonicalName,
    canonicalBrand,
    releaseYearMonth,
    officialEvidenceSummary,
    closestExistingModels,
  };
}

function attachGroundingSources(profile: DeviceProfile, groundingUrls: Array<{ title: string; url: string }>): DeviceProfile {
  if (groundingUrls.length === 0) return profile;
  const fallback = groundingUrls[0];
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.value !== null && !item.sourceUrl) {
        item.sourceUrl = fallback.url;
        if (!item.sourceName) item.sourceName = fallback.title;
      }
    }
  }
  return profile;
}

function materializeGeminiResult(
  parsed: unknown,
  query: string,
  sources: Array<{ title: string; url: string }>,
  model: string
): GeminiResolveResult | null {
  if (!parsed || typeof parsed !== "object") return null;
  const verdict = parseGeminiVerdict(parsed);

  // Strict Gate: anything other than explicitly verified_released is rejected immediately!
  if (verdict.existenceStatus !== "verified_released") {
    return { kind: "rejected", verdict, model };
  }

  // Enforce verified canonicalName & canonicalBrand (NEVER raw query echo)
  if (!verdict.canonicalName) {
    return {
      kind: "rejected",
      verdict: { ...verdict, existenceStatus: "ambiguous" },
      model,
    };
  }

  const rootObj = parsed as Record<string, unknown>;
  const devObj =
    rootObj.device && typeof rootObj.device === "object"
      ? { ...(rootObj.device as Record<string, unknown>) }
      : {};

  devObj.name = verdict.canonicalName;
  if (verdict.canonicalBrand) devObj.brand = verdict.canonicalBrand;
  if (verdict.releaseYearMonth && !devObj.releaseDate) devObj.releaseDate = verdict.releaseYearMonth;

  const patched = { ...rootObj, device: devObj };
  const profile = enrichProfileWithSilicon(
    attachGroundingSources(sanitizeDeviceProfile(patched, verdict.canonicalName), sources)
  );

  if (profile.specGroups.length === 0) {
    return null;
  }

  profile.resolution = {
    status: "verified_released",
    rawQuery: query,
    reason: verdict.officialEvidenceSummary ?? "제조사 공식 출시 확인",
    officialEvidenceSummary: verdict.officialEvidenceSummary,
    suggestions: [],
  };

  return { kind: "verified", profile, verdict, model };
}

export async function callGeminiGrounded(
  query: string,
  categoryHint: CategoryKey,
  regionSku: RegionSku
): Promise<GeminiResolveResult | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  if (Date.now() < groundedGlobalBackoffUntil) return null;
  const candidates = await discoverGeminiCandidates(true);
  if (candidates.length === 0) return null;

  const prompt = buildSchemaPrompt(
    query,
    categoryHint,
    regionSku,
    "Google Search 그라운딩으로 먼저 이 기기가 실제로 제조사에서 정식 발표·출시된 하드웨어인지 엄격하게 사실 확인하세요. 실존 정식 출시 모델일 때만 공식 스펙, Notebookcheck/RTINGS/Geekbench 실측 수치, 국내 시세 및 체크포인트를 채우고, 미출시 세대·루머·모순 조합이면 즉시 존재하지 않음을 판정하세요."
  );

  let consecutive429 = 0;

  for (const model of candidates.slice(0, 4)) {
    if (!isModelAvailable(model, true)) continue;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9500);
    try {
      const res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 4096,
          },
        }),
      });

      if (res.status === 404) {
        deadModels.add(model);
        continue;
      }
      if (res.status === 400) {
        noGroundingModels.add(model);
        continue;
      }
      if (res.status === 429) {
        groundedRateLimitedUntil.set(model, Date.now() + 120_000);
        consecutive429++;
        if (consecutive429 >= 2) {
          groundedGlobalBackoffUntil = Date.now() + 90_000;
          break;
        }
        continue;
      }
      if (res.status >= 500 || !res.ok) {
        continue;
      }

      const payload = (await res.json()) as GeminiResponsePayload;
      const cand = payload.candidates?.[0];
      const text = cand?.content?.parts?.map((p) => p.text ?? "").join("\n") ?? "";
      const parsed = extractJson(text);
      if (!parsed || typeof parsed !== "object") continue;

      const groundingUrls: Array<{ title: string; url: string }> = [];
      for (const chunk of cand?.groundingMetadata?.groundingChunks ?? []) {
        const cleanUrl = sanitizeUrl(chunk.web?.uri);
        if (cleanUrl) {
          groundingUrls.push({ title: chunk.web?.title || "Web Source", url: cleanUrl });
        }
      }

      const resolved = materializeGeminiResult(parsed, query, groundingUrls, model);
      if (!resolved) continue;
      preferredGroundedModel = model;
      return resolved;
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function callGeminiFromOpenWeb(
  query: string,
  openWebText: string,
  sources: OpenWebSource[],
  categoryHint: CategoryKey,
  regionSku: RegionSku
): Promise<GeminiResolveResult | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  const candidates = await discoverGeminiCandidates(false);
  if (candidates.length === 0) return null;

  const hasContext = openWebText.trim().length > 0;
  const sourceList = sources.map((s) => `- ${s.title}: ${s.url}`).join("\n");
  const extraRule = hasContext
    ? `아래 제공된 검증된 Wikipedia/Wikidata/Geekbench 공개 데이터를 근거로 먼저 대상 기기의 정식 출시 실존 여부(existenceStatus)를 판정하세요. 공개 데이터가 다른 브랜드·다른 세대 기기이거나 대상 기기가 미출시/비실존이면 즉시 rejected 상태("unreleased_or_rumor" 또는 "nonexistent_or_contradictory")를 반환하고 절대 타 기기 스펙을 채우지 마세요. 정식 출시가 확실한 경우에만 핵심 제원과 optionCatalog를 정확하게 채우고 확인 불가능한 실측 수치는 value: null로 두세요.\n\n[출처 목록]\n${sourceList}\n\n[공개 텍스트]\n${openWebText}`
    : `외부 검색 그라운딩이 일시 제한된 상태입니다. 당신의 확정된 하드웨어 지식만으로 먼저 대상 기기가 실제로 제조사에서 정식 발표·출시된 하드웨어인지 엄격하게 판정(existenceStatus)하세요. 조금이라도 미출시·루머·미래 세대(예: Mac mini M7, iPhone 99, Galaxy S35, RTX 9090)·존재하지 않는 모델·모순 조합이면 절대 추측하거나 타 기기를 대입하지 말고 즉시 "unreleased_or_rumor" 또는 "nonexistent_or_contradictory"를 반환하세요. 정식 출시가 100% 확실한 모델일 때만 제조사 공식 제원(단일 기본 CPU, GPU, RAM, 배터리 Wh/mAh, 무게, 화면, optionCatalog)을 채우고 불확실한 수치는 value: null로 두세요.`;

  const prompt = buildSchemaPrompt(query, categoryHint, regionSku, extraRule);

  for (const model of candidates.slice(0, 10)) {
    if (!isModelAvailable(model, false)) continue;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 14000);
    try {
      const res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 4096,
            responseMimeType: "application/json",
          },
        }),
      });

      if (res.status === 404 || res.status === 400) {
        deadModels.add(model);
        continue;
      }
      if (res.status === 429) {
        directRateLimitedUntil.set(model, Date.now() + 60_000);
        continue;
      }
      if (!res.ok) continue;

      const payload = (await res.json()) as GeminiResponsePayload;
      const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("\n") ?? "";
      const parsed = extractJson(text);
      if (!parsed || typeof parsed !== "object") continue;

      const resolved = materializeGeminiResult(parsed, query, sources, model);
      if (!resolved) continue;
      preferredDirectModel = model;
      return resolved;
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}
