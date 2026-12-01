import { enrichProfileWithSilicon } from "./benchmarks/siliconDb";
import { CATEGORY_LABEL } from "./category";
import { extractJson, sanitizeDeviceProfile, sanitizeUrl } from "./sanitize";
import type { CategoryKey, DeviceProfile, RegionSku } from "./types";
import type { OpenWebSource } from "./openweb";

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

let cachedModelCandidates: string[] | null = null;
let preferredWorkingModel: string | null = null;
const deadModels = new Set<string>();
const noGroundingModels = new Set<string>();
const rateLimitedUntil = new Map<string, number>();

function isModelAvailable(model: string, requireGrounding = false): boolean {
  if (deadModels.has(model)) return false;
  if (requireGrounding && noGroundingModels.has(model)) return false;
  const until = rateLimitedUntil.get(model);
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
export async function discoverGeminiCandidates(): Promise<string[]> {
  if (cachedModelCandidates && cachedModelCandidates.length > 0) {
    const alive = cachedModelCandidates.filter((m) => isModelAvailable(m));
    if (preferredWorkingModel && isModelAvailable(preferredWorkingModel)) {
      return [preferredWorkingModel, ...alive.filter((m) => m !== preferredWorkingModel)];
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

    const MEDIA_EXCLUDE_RE = /(image|tts|live|embedding|vision|audio|thinking|robotics|computer)/i;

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
  return `당신은 오픈월드 하드웨어 계측·비교 분석 엔진 DELTA.의 구조화 추출기입니다.
대상 기기: "${query}"
카테고리 힌트: "${categoryHint}" (${CATEGORY_LABEL[categoryHint]})
유통 기준: "${regionSku}" (kr_official=국내정발, cn_import=중국직구/내수, global=해외직구)

${extraRule}

엄격 규율:
1. 카테고리 제한 없이 해당 기기군에 진짜 중요한 동적 specGroups(3~5개 그룹: 예: 연산 · 아키텍처, 벤치마크 실측, 메모리 · 스토리지, 디스플레이 · 광학 계측, 배터리 · 발열 · 전력, 포트 · 무선 · 물리 규격)를 생성하세요.
2. 어떤 형태로도 100점 점수·별점·등급(score/rating/grade) 필드나 위키백과 줄글 요약 행(summary_fact / 공개 문서 개요)을 만들지 마세요.
3. dataKind는 반드시 "measured"(제3자·공식 실측: Cinebench/Geekbench/3DMark/Notebookcheck/GSMArena/RTINGS), "claimed"(제조사 표기), "fact"(물리·구성 사실) 중 하나로 엄격 구분하세요.
4. 확인 불가능한 수치·계측값은 절대 추측하지 말고 value: null, rawNumber: null 로 두세요.
5. 표준 비교·막대그래프 키를 적극 사용하세요:
   - 연산/벤치: chipset, gpu, cinebench_r23_single, cinebench_r23_multi, cinebench_2024_single, cinebench_2024_multi, geekbench6_single, geekbench6_multi, geekbench6_gpu, threemark_wle, threemark_timespy, stability_pct, mem_bandwidth_gbs
   - 메모리/화면/전력: ram_gb, storage_gb, display_size, brightness_nits, refresh_hz, display_pwm_hz, display_delta_e, battery_hours, battery_wh, battery_mah, charging_w, power_idle_w, power_load_w, noise_dba, weight_g, price_krw, ports
   - 배터리 단위 엄격 분리: 노트북·UMPC·태블릿의 전력량(Wh, 예: 90Wh, 99.9Wh)은 반드시 key="battery_wh", unit="Wh"로 기록하고 절대 battery_mah나 mAh 단위를 쓰지 마세요. battery_mah는 스마트폰·태블릿의 500 이상 mAh 수치에만 사용하세요.
   - 음향/카메라/악기 도메인: driver_mm, impedance_ohm, mic_count, sensor_area_mm2, sensor_mp, aperture_f, burst_fps, battery_shots, lens, audio_io, step_sequencer, pad_tech
6. 단일 확정 스펙 + optionCatalog 분리 원칙(매우 중요):
   - chipset, gpu, ram_gb, storage_gb 값에 "155H / 165H 또는 185H"나 "최대 64GB"처럼 복수 옵션을 섞어 적지 마세요!
   - 본문 specGroups에는 이 모델의 **대표 기본 트림 1개**만 단일 확정 스펙으로 적고(예: chipset="Intel Core Ultra 7 155H (16코어)", gpu="Intel Arc 내장 그래픽", ram_gb="16GB DDR5-5600", rawNumber=16),
   - 실제 존재하는 모든 CPU·GPU·RAM·스토리지 선택지는 반드시 device.optionCatalog 배열(cpuOptions, gpuOptions, ramOptionsGb, storageOptionsGb, ramSlotType, ramStandard, maxRamGb)에 구조화해 반환하세요.
   - priceBands[].text는 줄글 금지, "약 240~320만원"처럼 25자 이내 숫자 시세만 짧게 적으세요.
7. checkpoints는 실제로 이 기기를 한국 사용자가 구매/사용할 때 마찰이 생기는 항목만 작성하세요.
8. suggestedRivals는 실제 존재하는 전작/상위기/경쟁기/대안폼팩터 3~4종을 제시하세요.
9. 응답은 순수 JSON 객체 하나만 출력하세요.

출력 JSON 스키마:
{
  "device": {
    "name": "정규화 모델명",
    "brand": "제조사 또는 null",
    "category": "${categoryHint}",
    "releaseDate": "YYYY-MM 또는 YYYY 또는 null",
    "priceBands": [{"label":"신품|직구|중고","text":"약 240~320만원 (25자 이내)","sourceName":"출처명","sourceUrl":"https://... 또는 null"}],
    "oneLiner": "한 줄 핵심 요약(한국어)",
    "optionCatalog": {
      "cpuOptions": ["Intel Core Ultra 7 155H", "Intel Core Ultra 7 165H", "Intel Core Ultra 9 185H"],
      "gpuOptions": ["Intel Arc 내장 그래픽", "NVIDIA RTX 1000 Ada Laptop", "NVIDIA RTX 2000 Ada Laptop"],
      "ramOptionsGb": [16, 32, 64, 96],
      "storageOptionsGb": [512, 1024, 2048],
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
          "rawNumber": 123 또는 null,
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

export async function callGeminiGrounded(
  query: string,
  categoryHint: CategoryKey,
  regionSku: RegionSku
): Promise<{ profile: DeviceProfile; model: string } | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  const candidates = await discoverGeminiCandidates();
  if (candidates.length === 0) return null;

  const prompt = buildSchemaPrompt(
    query,
    categoryHint,
    regionSku,
    "Google Search 그라운딩으로 실제 공식 스펙, Notebookcheck/RTINGS/SoundGuys 등 실측 수치, 국내 가격대 및 체크포인트를 조사해 정확하게 채우세요."
  );

  for (const model of candidates.slice(0, 5)) {
    if (!isModelAvailable(model, true)) continue;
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
        rateLimitedUntil.set(model, Date.now() + 20_000);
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

      const profile = enrichProfileWithSilicon(
        attachGroundingSources(sanitizeDeviceProfile(parsed, query), groundingUrls)
      );
      if (profile.specGroups.length === 0) continue;
      preferredWorkingModel = model;
      return { profile, model };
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
): Promise<{ profile: DeviceProfile; model: string } | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey || !openWebText.trim()) return null;
  const candidates = await discoverGeminiCandidates();
  if (candidates.length === 0) return null;

  const sourceList = sources.map((s) => `- ${s.title}: ${s.url}`).join("\n");
  const prompt = buildSchemaPrompt(
    query,
    categoryHint,
    regionSku,
    `아래 제공된 Wikipedia/Wikidata/Geekbench 공개 데이터를 최우선 근거로 활용하세요. 공개 데이터가 시리즈 개요만 포함한 경우에도 대상 모델의 공식 제원이 명확히 알려진 핵심 항목(단일 기본 CPU, GPU, RAM, 배터리 Wh/mAh, 무게, 화면 크기 및 optionCatalog)은 정확하게 채우고, 확인 불가능한 실측 수치는 추측하지 말고 value: null로 두세요.\n\n[출처 목록]\n${sourceList}\n\n[공개 텍스트]\n${openWebText}`
  );

  for (const model of candidates.slice(0, 5)) {
    if (!isModelAvailable(model, false)) continue;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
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
        rateLimitedUntil.set(model, Date.now() + 60_000);
        continue;
      }
      if (!res.ok) continue;

      const payload = (await res.json()) as GeminiResponsePayload;
      const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("\n") ?? "";
      const parsed = extractJson(text);
      if (!parsed || typeof parsed !== "object") continue;

      const profile = enrichProfileWithSilicon(
        attachGroundingSources(sanitizeDeviceProfile(parsed, query), sources)
      );
      if (profile.specGroups.length === 0) continue;
      preferredWorkingModel = model;
      return { profile, model };
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}
