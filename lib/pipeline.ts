import { getGenerationsForDevice, resolveDeviceAlias } from "./aliasResolver";
import {
  buildStandaloneSiliconProfile,
  enrichProfileWithSilicon,
  findAndBuildSiliconComboProfile,
  findStandaloneSiliconEntry,
} from "./benchmarks/siliconDb";
import {
  CACHE_VERSION,
  getCached,
  getD1Cached,
  getEdgeCached,
  normalizeCacheKey,
  setCached,
  setD1Cached,
  setEdgeCached,
} from "./cache";
import { CATEGORY_LABEL, detectCategory, isChinaDomestic } from "./category";
import { callGeminiFromOpenWeb, callGeminiGrounded, hasGeminiKey } from "./gemini";
import { fetchOpenWebDevice } from "./openweb";
import { isCacheableProfile, sanitizeDeviceProfile } from "./sanitize";
import { findSeedProfile } from "./seeds";
import { applySpecPinToProfile, hasSpecPin, parseQueryWithSpecPin } from "./specPinning";
import type { Checkpoint, DeviceProfile, GenerationOption, PipelineKind, RegionSku } from "./types";

export interface ResolveOptions {
  regionSku?: RegionSku;
  forceRefresh?: boolean;
  skipNetwork?: boolean;
}

export interface ResolvedDevice {
  profile: DeviceProfile;
  pipeline: PipelineKind;
  model: string | null;
  cached: boolean;
  notes: string[];
}

interface CachedProfileEnvelope {
  profile: DeviceProfile;
  pipeline: PipelineKind;
  model: string | null;
  notes: string[];
}

function filterCheckpointsByRegion(checkpoints: Checkpoint[], regionSku: RegionSku): Checkpoint[] {
  return checkpoints.filter((c) => !c.regions || c.regions.length === 0 || c.regions.includes(regionSku));
}

function attachGenerations(profile: DeviceProfile, generations?: GenerationOption[]): DeviceProfile {
  const gens = generations ?? getGenerationsForDevice(profile.device.name);
  if (gens && gens.length > 0) {
    profile.device.generations = gens;
  }
  return profile;
}

function addRegionDefaultCheckpoints(profile: DeviceProfile, regionSku: RegionSku): DeviceProfile {
  const existingTitles = new Set(profile.checkpoints.map((c) => c.title));
  const extra: Checkpoint[] = [];

  if ((regionSku === "cn_import" || isChinaDomestic(profile.device.name)) && profile.checkpoints.length === 0) {
    extra.push({
      title: "해외/중국 직구 유통 체크 (전압·ROM·국내 AS)",
      detail:
        "중국 내수 모델은 순정롬(Widevine L1 유지) 여부, 국내 공식 AS 불가 가능성, 220V 플러그 어댑터 호환을 구매 전 확인하세요.",
      severity: "warn",
      regions: ["cn_import"],
    });
  } else if (regionSku === "global" && profile.checkpoints.length === 0) {
    extra.push({
      title: "해외 직구 관부가세 및 프리볼트·월드워런티 확인",
      detail:
        "미화 $150(미국 목록통관 $200) 초과 시 부가세 10%가 부과되며, 국내 정식 A/S 지원 여부와 프리볼트(100-240V) 어댑터를 확인하세요.",
      severity: "info",
      regions: ["global"],
    });
  }

  for (const c of extra) {
    if (!existingTitles.has(c.title)) profile.checkpoints.push(c);
  }
  profile.checkpoints = filterCheckpointsByRegion(profile.checkpoints, regionSku);
  return profile;
}

function buildUnresolvedProfile(query: string): DeviceProfile {
  const category = detectCategory(query);
  return sanitizeDeviceProfile(
    {
      device: {
        name: query.trim(),
        brand: null,
        category,
        categoryLabel: CATEGORY_LABEL[category],
        releaseDate: null,
        priceBands: [],
        oneLiner: "외부 계측 데이터베이스에서 확인된 수치가 없어 미계측 상태로 표시됩니다.",
      },
      specGroups: [
        {
          group: "확인 상태",
          items: [
            {
              key: "chipset",
              label: "핵심 칩셋 / 구조",
              category: "확인 상태",
              value: null,
              rawNumber: null,
              unit: null,
              dataKind: "fact",
              lifeTip: "신규 모델이거나 오프라인 상태입니다. 정확한 공식 모델명으로 다시 조회하거나 하단 실측 영상을 확인하세요.",
              sourceName: null,
              sourceUrl: null,
            },
            {
              key: "weight_g",
              label: "무게",
              category: "확인 상태",
              value: null,
              rawNumber: null,
              unit: null,
              dataKind: "fact",
              lifeTip: null,
              sourceName: null,
              sourceUrl: null,
            },
          ],
        },
      ],
      checkpoints: [],
      suggestedRivals: [],
    },
    query
  );
}

async function cacheIfQualified(cacheKey: string, envelope: CachedProfileEnvelope): Promise<void> {
  if (isCacheableProfile(envelope.profile)) {
    setCached(cacheKey, envelope);
    void setEdgeCached(cacheKey, envelope, 6 * 60 * 60);
    await setD1Cached(cacheKey, envelope);
  }
}

export async function resolveDeviceProfile(query: string, options: ResolveOptions = {}): Promise<ResolvedDevice> {
  const regionSku: RegionSku = options.regionSku ?? "kr_official";
  const cleaned = query.trim();
  const pin = parseQueryWithSpecPin(cleaned);
  const pinned = hasSpecPin(pin);
  const lookupQuery = pinned ? pin.baseQuery : cleaned;
  const alias = resolveDeviceAlias(lookupQuery);
  const canonicalName = alias.canonicalName;
  const cacheKey = `profile:${CACHE_VERSION}:${normalizeCacheKey(canonicalName)}`;
  const notes: string[] = [];

  if (pinned) {
    const parts = [
      pin.cpuHint ? `CPU ${pin.cpuHint}` : null,
      pin.gpuHint ? `GPU ${pin.gpuHint}` : null,
      pin.ramGb !== undefined ? `RAM ${pin.ramGb}GB` : null,
      pin.storageGb !== undefined ? `스토리지 ${pin.storageGb >= 1024 ? `${pin.storageGb / 1024}TB` : `${pin.storageGb}GB`}` : null,
    ].filter(Boolean);
    notes.push(`사양 고정 파싱: "${cleaned}" → 모델 "${lookupQuery}" (${parts.join(" · ")})`);
  }

  if (alias.matchedAlias && canonicalName.toLowerCase() !== lookupQuery.toLowerCase()) {
    notes.push(`별칭 정규화: "${lookupQuery}" → "${canonicalName}"`);
  }

  const finalizeProfile = (baseProfile: DeviceProfile): DeviceProfile => {
    const withRegion = addRegionDefaultCheckpoints(structuredClone(baseProfile), regionSku);
    return pinned ? applySpecPinToProfile(withRegion, pin) : withRegion;
  };

  // 1. 4-Tier Read-Through Cache: 1) Worker Memory LRU (0ms) -> 2) Cloudflare Edge Cache API -> 3) Cloudflare D1 Persistent Snapshot
  if (!options.forceRefresh) {
    let hit = getCached<CachedProfileEnvelope>(cacheKey);
    let cacheSource = "워커 메모리 LRU(0ms) 즉시 응답";

    if (!hit) {
      hit = await getEdgeCached<CachedProfileEnvelope>(cacheKey);
      cacheSource = "Cloudflare Edge 캐시 즉시 응답";
    }
    if (!hit) {
      hit = await getD1Cached<CachedProfileEnvelope>(cacheKey);
      cacheSource = "Cloudflare D1 영구 스냅샷 캐시 응답";
    }

    if (hit && isCacheableProfile(hit.profile)) {
      const cloned = attachGenerations(structuredClone(hit.profile), alias.generations);
      return {
        profile: finalizeProfile(cloned),
        pipeline: hit.pipeline,
        model: hit.model,
        cached: true,
        notes: [...notes, ...hit.notes, cacheSource],
      };
    }
  }

  // 2. Layer 1 — Verified Master Device Index & Silicon Benchmark DB
  const seed = findSeedProfile(canonicalName) ?? findSeedProfile(lookupQuery) ?? findSeedProfile(cleaned);
  if (seed) {
    let sanitized = sanitizeDeviceProfile(seed, canonicalName);
    if (seed.device.aliases) sanitized.device.aliases = seed.device.aliases;
    sanitized = enrichProfileWithSilicon(sanitized, alias.siliconHint);
    sanitized = attachGenerations(sanitized, alias.generations);

    const envelope: CachedProfileEnvelope = {
      profile: sanitized,
      pipeline: "seed",
      model: null,
      notes: [...notes, "1계층 실리콘 벤치마크 DB · 검증 마스터 인덱스 매칭"],
    };
    cacheIfQualified(cacheKey, envelope);
    return {
      profile: finalizeProfile(sanitized),
      pipeline: "seed",
      model: null,
      cached: false,
      notes: envelope.notes,
    };
  }

  // 2b. Layer 1b — Standalone GPU / CPU / SoC 1st-Class Promotion (e.g., RTX 4070 Super, 9800X3D, M4 Pro)
  const standaloneSilicon = findStandaloneSiliconEntry(canonicalName) ?? findStandaloneSiliconEntry(lookupQuery);
  if (standaloneSilicon) {
    const built = buildStandaloneSiliconProfile(standaloneSilicon);
    const sanitized = attachGenerations(sanitizeDeviceProfile(built, standaloneSilicon.name), alias.generations);
    const envelope: CachedProfileEnvelope = {
      profile: sanitized,
      pipeline: "seed",
      model: null,
      notes: [...notes, `1계층 단품 실리콘 승격: ${standaloneSilicon.name} (${standaloneSilicon.arch})`],
    };
    cacheIfQualified(cacheKey, envelope);
    return {
      profile: finalizeProfile(sanitized),
      pipeline: "seed",
      model: null,
      cached: false,
      notes: envelope.notes,
    };
  }

  // 2c. Layer 1c — Custom PC CPU + GPU Combo Promotion (e.g., "Ryzen 7 7800X3D + RTX 4060")
  const comboProfile = findAndBuildSiliconComboProfile(canonicalName) ?? findAndBuildSiliconComboProfile(lookupQuery);
  if (comboProfile) {
    const sanitized = attachGenerations(sanitizeDeviceProfile(comboProfile, comboProfile.device.name), alias.generations);
    const envelope: CachedProfileEnvelope = {
      profile: sanitized,
      pipeline: "seed",
      model: null,
      notes: [...notes, `1계층 조립 PC 부품 결합 승격: ${comboProfile.device.name}`],
    };
    cacheIfQualified(cacheKey, envelope);
    return {
      profile: finalizeProfile(sanitized),
      pipeline: "seed",
      model: null,
      cached: false,
      notes: envelope.notes,
    };
  }

  const categoryHint = detectCategory(`${lookupQuery} ${canonicalName}`);

  if (!options.skipNetwork) {
    // 3. Layer 2a — Gemini with Google Search grounding + Silicon DB enrichment
    if (hasGeminiKey()) {
      const grounded = await callGeminiGrounded(canonicalName, categoryHint, regionSku);
      if (grounded && grounded.profile.specGroups.length > 0) {
        const enriched = attachGenerations(
          enrichProfileWithSilicon(grounded.profile, alias.siliconHint),
          alias.generations
        );
        const envelope: CachedProfileEnvelope = {
          profile: enriched,
          pipeline: "gemini-grounded",
          model: grounded.model,
          notes: [...notes, `${grounded.model} + Google Search 그라운딩 + 실리콘 DB 결합 완료`],
        };
        await cacheIfQualified(cacheKey, envelope);
        return {
          profile: finalizeProfile(enriched),
          pipeline: "gemini-grounded",
          model: grounded.model,
          cached: false,
          notes: envelope.notes,
        };
      }
      notes.push("Gemini 그라운딩 미응답/불충분 → 2계층 무키 실시간 수맥(Geekbench 6 + EN Infobox + Wikidata) 진입");
    } else {
      notes.push("Gemini API 키 미설정 → 2계층 무키 실시간 수맥(Geekbench 6 + EN Infobox + Wikidata) 사용");
    }

    // 4. Layer 2b — Keyless OpenWeb (Geekbench 6 live + EN Wikipedia Infobox + Wikidata + Silicon DB)
    const openweb = await fetchOpenWebDevice(lookupQuery, {
      canonicalName,
      wikiQuery: alias.wikiQuery,
      geekbenchQuery: alias.geekbenchQuery,
      siliconHint: alias.siliconHint,
    });

    if (openweb.found) {
      // 4a. Non-grounded Gemini structured extraction constrained strictly to OpenWeb structured facts
      if (hasGeminiKey() && openweb.rawText) {
        const extracted = await callGeminiFromOpenWeb(
          canonicalName,
          openweb.rawText,
          openweb.sources,
          categoryHint,
          regionSku
        );
        if (extracted && isCacheableProfile(extracted.profile)) {
          const enriched = attachGenerations(
            enrichProfileWithSilicon(extracted.profile, alias.siliconHint),
            alias.generations
          );
          const envelope: CachedProfileEnvelope = {
            profile: enriched,
            pipeline: "gemini-openweb",
            model: extracted.model,
            notes: [...notes, `Geekbench/EN Infobox/Wikidata 기반 ${extracted.model} 수치 추출`],
          };
          await cacheIfQualified(cacheKey, envelope);
          return {
            profile: finalizeProfile(enriched),
            pipeline: "gemini-openweb",
            model: extracted.model,
            cached: false,
            notes: envelope.notes,
          };
        }
      }

      // 4b. Deterministic structured Infobox + Geekbench 6 + Silicon DB parser (100% keyless, zero prose)
      if (openweb.deterministicProfile) {
        const enriched = attachGenerations(openweb.deterministicProfile, alias.generations);
        const envelope: CachedProfileEnvelope = {
          profile: enriched,
          pipeline: "openweb-parser",
          model: null,
          notes: [...notes, "Geekbench 6 · 영문 Infobox · Wikidata · 실리콘 DB 결정론 추출"],
        };
        await cacheIfQualified(cacheKey, envelope);
        return {
          profile: finalizeProfile(enriched),
          pipeline: "openweb-parser",
          model: null,
          cached: false,
          notes: envelope.notes,
        };
      }
    }
  }

  // 5. Honest unresolved fallback — never cache, never hallucinate values or fake scores
  const unresolved = attachGenerations(buildUnresolvedProfile(canonicalName), alias.generations);
  return {
    profile: finalizeProfile(unresolved),
    pipeline: "unresolved",
    model: null,
    cached: false,
    notes: [...notes, "외부 수치 확인 불가(미계측 처리 — 불완전 응답 캐시 차단)"],
  };
}
