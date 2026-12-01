import { getGenerationsForDevice, resolveDeviceAlias } from "./aliasResolver";
import {
  buildStandaloneSiliconProfile,
  enrichProfileWithSilicon,
  findAndBuildSiliconComboProfile,
  findStandaloneSiliconEntry,
} from "./benchmarks/siliconDb";
import {
  buildProfileCacheKey,
  getCached,
  getD1Cached,
  getEdgeCached,
  setCached,
  setD1Cached,
  setEdgeCached,
} from "./cache";
import { CATEGORY_LABEL, detectCategory, isChinaDomestic } from "./category";
import { extractRamGbFromQuery, tryBuildVerifiedCustomRig } from "./customRig";
import {
  buildUnresolvedReason,
  buildUnresolvedSuggestions,
  extractIdentityConstraints,
  validateHardwareOntology,
  type IdentityConstraints,
} from "./entityGate";
import { callGeminiFromOpenWeb, callGeminiGrounded, hasGeminiKey } from "./gemini";
import { fetchOpenWebDevice } from "./openweb";
import { isCacheableProfile, sanitizeDeviceProfile } from "./sanitize";
import { findSeedProfile } from "./seeds";
import { applySpecPinToProfile, hasSpecPin, parseQueryWithSpecPin } from "./specPinning";
import type {
  Checkpoint,
  DeviceProfile,
  ExistenceStatus,
  GenerationOption,
  PipelineKind,
  RegionSku,
  UnresolvedSuggestion,
} from "./types";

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

function buildUnresolvedProfile(
  rawQuery: string,
  constraints: IdentityConstraints,
  opts: {
    status?: ExistenceStatus;
    officialEvidenceSummary?: string | null;
    ontologyReason?: string | null;
    violationCodes?: string[];
    geminiClosestModels?: string[];
    extraHomonyms?: UnresolvedSuggestion[];
  } = {}
): DeviceProfile {
  const status: ExistenceStatus =
    opts.status ??
    (constraints.hasBrandContradiction ? "nonexistent_or_contradictory" : "unreleased_or_rumor");
  const category = detectCategory(rawQuery);
  const reason = buildUnresolvedReason(status, constraints, opts.officialEvidenceSummary, opts.ontologyReason);
  const suggestions = buildUnresolvedSuggestions(
    constraints,
    opts.geminiClosestModels ?? [],
    opts.extraHomonyms ?? []
  );

  const profile = sanitizeDeviceProfile(
    {
      device: {
        name: rawQuery.trim(),
        brand: null,
        category,
        categoryLabel: CATEGORY_LABEL[category],
        releaseDate: null,
        priceBands: [],
        oneLiner: reason,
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
              lifeTip: reason,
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
    rawQuery
  );

  profile.resolution = {
    status,
    rawQuery: rawQuery.trim(),
    reason,
    violationCodes: opts.violationCodes ?? (constraints.hasBrandContradiction ? constraints.contradictionCodes : undefined),
    officialEvidenceSummary: opts.officialEvidenceSummary ?? null,
    suggestions,
  };

  return profile;
}

function isProfileQualifiedForCache(
  envelope: CachedProfileEnvelope,
  constraints: IdentityConstraints
): boolean {
  if (envelope.pipeline === "unresolved") return false;
  if (!isCacheableProfile(envelope.profile)) return false;
  return validateHardwareOntology(envelope.profile, constraints).valid;
}

async function cacheIfQualified(
  cacheKey: string,
  envelope: CachedProfileEnvelope,
  constraints: IdentityConstraints
): Promise<void> {
  if (isProfileQualifiedForCache(envelope, constraints)) {
    setCached(cacheKey, envelope);
    void setEdgeCached(cacheKey, envelope, 6 * 60 * 60);
    await setD1Cached(cacheKey, envelope);
  }
}

export async function resolveDeviceProfile(query: string, options: ResolveOptions = {}): Promise<ResolvedDevice> {
  const regionSku: RegionSku = options.regionSku ?? "kr_official";
  const cleaned = query.trim();
  const rawConstraints = extractIdentityConstraints(cleaned);

  // Stage 1 Hard Gate — Immediately block physically self-contradictory Brand × Silicon queries
  // (Checked on full raw query BEFORE spec-pinning can strip conflicting CPU/GPU modifiers!)
  if (rawConstraints.hasBrandContradiction) {
    const unresolved = buildUnresolvedProfile(cleaned, rawConstraints, {
      status: "nonexistent_or_contradictory",
      violationCodes: rawConstraints.contradictionCodes,
      ontologyReason: rawConstraints.contradictionReason,
    });
    return {
      profile: unresolved,
      pipeline: "unresolved",
      model: null,
      cached: false,
      notes: [
        `온톨로지 게이트 차단 (${rawConstraints.contradictionCodes.join(", ")}): ${rawConstraints.contradictionReason ?? "물리적으로 성립하지 않는 브랜드·칩셋 조합"}`,
      ],
    };
  }

  const pin = parseQueryWithSpecPin(cleaned);
  const pinned = hasSpecPin(pin);
  const lookupQuery = pinned ? pin.baseQuery : cleaned;
  const constraints = extractIdentityConstraints(lookupQuery);
  const alias = resolveDeviceAlias(lookupQuery);
  const canonicalName = alias.canonicalName;
  const cacheKey = buildProfileCacheKey(canonicalName);
  const notes: string[] = [];

  if (pinned) {
    const parts = [
      pin.cpuHint ? `CPU ${pin.cpuHint}` : null,
      pin.gpuHint ? `GPU ${pin.gpuHint}` : null,
      pin.ramGb !== undefined ? `RAM ${pin.ramGb}GB` : null,
      pin.storageGb !== undefined
        ? `스토리지 ${pin.storageGb >= 1024 ? `${pin.storageGb / 1024}TB` : `${pin.storageGb}GB`}`
        : null,
    ].filter(Boolean);
    notes.push(`사양 고정 파싱: "${cleaned}" → 모델 "${lookupQuery}" (${parts.join(" · ")})`);
  }

  if (alias.matchedAlias && canonicalName.toLowerCase() !== lookupQuery.toLowerCase()) {
    notes.push(`별칭 정규화: "${lookupQuery}" → "${canonicalName}"`);
  }

  const finalizeProfile = (baseProfile: DeviceProfile): DeviceProfile => {
    const withRegion = addRegionDefaultCheckpoints(structuredClone(baseProfile), regionSku);
    if (pinned) return applySpecPinToProfile(withRegion, pin);
    // For "+" custom PC combos where parseQueryWithSpecPin preserves rawQuery, honor explicit RAM GB (e.g. "Ryzen 5 7500F + RTX 4070 Ti 32GB")
    if (/\+/.test(cleaned)) {
      const explicitComboRam = extractRamGbFromQuery(cleaned);
      if (explicitComboRam !== null) {
        return applySpecPinToProfile(withRegion, {
          rawQuery: cleaned,
          baseQuery: cleaned,
          ramGb: explicitComboRam,
        });
      }
    }
    return withRegion;
  };

  // 0. Track B — Deterministic Verified Custom Rig Synthesis (0ms, bypasses stale D1 LLM snapshots & OEM gate)
  // Handles "[Real CPU] + [Real GPU] (RAM)", "[Real GPU/CPU] PC / 데스크톱 / 조립PC / 본체"
  // while strictly blocking OEM prebuilt queries and fake/unreleased SKUs (e.g. "RTX 9090 PC").
  const customRigEarly = tryBuildVerifiedCustomRig(cleaned) ?? tryBuildVerifiedCustomRig(canonicalName);
  if (customRigEarly && !findSeedProfile(canonicalName) && !findSeedProfile(cleaned)) {
    const sanitized = attachGenerations(customRigEarly.profile, alias.generations);
    const check = validateHardwareOntology(sanitized, rawConstraints);
    if (check.valid) {
      return {
        profile: addRegionDefaultCheckpoints(structuredClone(sanitized), regionSku),
        pipeline: "seed",
        model: null,
        cached: false,
        notes: [...notes, customRigEarly.note],
      };
    }
  }

  // 1. 4-Tier Read-Through Cache (v2 prefix) — Re-verified through Hardware Ontology Gate on read!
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

    if (hit && isProfileQualifiedForCache(hit, constraints)) {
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
    let sanitized = sanitizeDeviceProfile(seed, seed.device.name);
    if (seed.device.aliases) sanitized.device.aliases = seed.device.aliases;
    sanitized = enrichProfileWithSilicon(sanitized, alias.siliconHint);
    sanitized = attachGenerations(sanitized, alias.generations);

    const check = validateHardwareOntology(sanitized, constraints);
    if (check.valid) {
      sanitized.resolution = {
        status: "verified_released",
        rawQuery: cleaned,
        reason: "검증 마스터 인덱스 정식 출시 모델 확인",
        suggestions: [],
      };
      const envelope: CachedProfileEnvelope = {
        profile: sanitized,
        pipeline: "seed",
        model: null,
        notes: [...notes, "1계층 실리콘 벤치마크 DB · 검증 마스터 인덱스 매칭"],
      };
      void cacheIfQualified(cacheKey, envelope, constraints);
      return {
        profile: finalizeProfile(sanitized),
        pipeline: "seed",
        model: null,
        cached: false,
        notes: envelope.notes,
      };
    }
  }

  // 2b. Layer 1b — Standalone GPU / CPU / SoC 1st-Class Promotion (e.g., RTX 4070 Super, 9800X3D, M4 Pro)
  const standaloneSilicon = findStandaloneSiliconEntry(canonicalName) ?? findStandaloneSiliconEntry(lookupQuery);
  if (standaloneSilicon) {
    const built = buildStandaloneSiliconProfile(standaloneSilicon);
    const sanitized = attachGenerations(sanitizeDeviceProfile(built, standaloneSilicon.name), alias.generations);
    const check = validateHardwareOntology(sanitized, constraints);
    if (check.valid) {
      sanitized.resolution = {
        status: "verified_released",
        rawQuery: cleaned,
        reason: "검증 실리콘 벤치마크 DB 단품 부품 확인",
        suggestions: [],
      };
      const envelope: CachedProfileEnvelope = {
        profile: sanitized,
        pipeline: "seed",
        model: null,
        notes: [...notes, `1계층 단품 실리콘 승격: ${standaloneSilicon.name} (${standaloneSilicon.arch})`],
      };
      void cacheIfQualified(cacheKey, envelope, constraints);
      return {
        profile: finalizeProfile(sanitized),
        pipeline: "seed",
        model: null,
        cached: false,
        notes: envelope.notes,
      };
    }
  }

  // 2c. Track B — Verified Custom Rig / Desktop Component Synthesis (0ms, zero Gemini OEM gate)
  // Handles "[Real CPU] + [Real GPU] (RAM)", "[Real GPU/CPU] PC / 데스크톱 / 조립PC / 본체"
  // while strictly blocking OEM prebuilt queries and fake/unreleased SKUs (e.g. "RTX 9090 PC").
  const customRig = tryBuildVerifiedCustomRig(cleaned) ?? tryBuildVerifiedCustomRig(canonicalName);
  if (customRig) {
    const sanitized = attachGenerations(customRig.profile, alias.generations);
    const check = validateHardwareOntology(sanitized, rawConstraints);
    if (check.valid) {
      const envelope: CachedProfileEnvelope = {
        profile: sanitized,
        pipeline: "seed",
        model: null,
        notes: [...notes, customRig.note],
      };
      void cacheIfQualified(cacheKey, envelope, rawConstraints);
      return {
        profile: addRegionDefaultCheckpoints(structuredClone(sanitized), regionSku),
        pipeline: "seed",
        model: null,
        cached: false,
        notes: envelope.notes,
      };
    }
  }

  // 2d. Layer 1c — Legacy Custom PC CPU + GPU Combo Promotion fallback
  const comboProfile = findAndBuildSiliconComboProfile(canonicalName) ?? findAndBuildSiliconComboProfile(lookupQuery);
  if (comboProfile) {
    const sanitized = attachGenerations(sanitizeDeviceProfile(comboProfile, comboProfile.device.name), alias.generations);
    const check = validateHardwareOntology(sanitized, constraints);
    if (check.valid) {
      sanitized.resolution = {
        status: "verified_released",
        rawQuery: cleaned,
        reason: "검증 실리콘 부품 조합 확인",
        suggestions: [],
      };
      const envelope: CachedProfileEnvelope = {
        profile: sanitized,
        pipeline: "seed",
        model: null,
        notes: [...notes, `1계층 조립 PC 부품 결합 승격: ${comboProfile.device.name}`],
      };
      void cacheIfQualified(cacheKey, envelope, constraints);
      return {
        profile: finalizeProfile(sanitized),
        pipeline: "seed",
        model: null,
        cached: false,
        notes: envelope.notes,
      };
    }
  }

  const categoryHint = detectCategory(`${lookupQuery} ${canonicalName}`);
  let rejectedStatus: ExistenceStatus = "unreleased_or_rumor";
  let rejectedSummary: string | null = null;
  let rejectedOntologyReason: string | null = null;
  let rejectedViolations: string[] = [];
  let geminiClosest: string[] = [];
  let extraHomonyms: UnresolvedSuggestion[] = [];
  let rejectedModel: string | null = null;

  if (!options.skipNetwork) {
    // 3. Layer 2a — Gemini with Google Search Grounding + Mandatory Existence Verification Schema
    let geminiExplicitlyRejected = false;

    if (hasGeminiKey()) {
      const grounded = await callGeminiGrounded(canonicalName, categoryHint, regionSku);
      if (grounded) {
        if (grounded.kind === "rejected") {
          geminiExplicitlyRejected = true;
          rejectedStatus = grounded.verdict.existenceStatus;
          rejectedSummary = grounded.verdict.officialEvidenceSummary;
          geminiClosest = grounded.verdict.closestExistingModels;
          rejectedModel = grounded.model;
          notes.push(
            `${grounded.model} 실존 개체 게이트 판정: ${grounded.verdict.existenceStatus}${
              rejectedSummary ? ` (${rejectedSummary})` : ""
            }`
          );
        } else {
          const enriched = attachGenerations(
            enrichProfileWithSilicon(grounded.profile, alias.siliconHint),
            alias.generations
          );
          const check = validateHardwareOntology(enriched, constraints);
          if (check.valid) {
            const envelope: CachedProfileEnvelope = {
              profile: enriched,
              pipeline: "gemini-grounded",
              model: grounded.model,
              notes: [...notes, `${grounded.model} 실존 검증 + Google Search 그라운딩 + 온톨로지 게이트 통과`],
            };
            await cacheIfQualified(cacheKey, envelope, constraints);
            return {
              profile: finalizeProfile(enriched),
              pipeline: "gemini-grounded",
              model: grounded.model,
              cached: false,
              notes: envelope.notes,
            };
          }

          // Ontology gate caught a brand/generation/silicon mismatch from Gemini!
          geminiExplicitlyRejected = true;
          rejectedStatus = check.violationCodes.some((c) => c.includes("PHYSICS"))
            ? "nonexistent_or_contradictory"
            : "unreleased_or_rumor";
          rejectedOntologyReason = check.reason;
          rejectedViolations = check.violationCodes;
          geminiClosest = grounded.verdict.closestExistingModels;
          rejectedModel = grounded.model;
          notes.push(`온톨로지 게이트 거부 (${check.violationCodes.join(", ")}): ${check.reason ?? "불변식 위반"}`);
        }
      } else {
        notes.push("Gemini 그라운딩 미응답 → 검증된 오픈웹 근거 조회 진입");
      }
    } else {
      notes.push("Gemini API 키 미설정 → 오픈웹 검증 근거 조회 제한");
    }

    // 4. Layer 2b — Entity-Validated OpenWeb Evidence -> Non-Grounded Gemini Structured Extraction
    // NEVER runs if Gemini already explicitly rejected the entity, and NEVER runs blind scraping fabrication!
    if (!geminiExplicitlyRejected) {
      const openweb = await fetchOpenWebDevice(lookupQuery, {
        canonicalName,
        wikiQuery: alias.wikiQuery,
        geekbenchQuery: alias.geekbenchQuery,
        siliconHint: alias.siliconHint,
        constraints,
      });

      if (openweb.homonymModels.length > 0) {
        extraHomonyms = openweb.homonymModels.map((m) => ({
          name: m,
          label: m,
          kind: "homonym_other_brand" as const,
          reason: "동명 토큰이 일치하는 타사 실존 기기",
        }));
      }

      if (hasGeminiKey()) {
        const extracted = await callGeminiFromOpenWeb(
          canonicalName,
          openweb.found ? openweb.rawText : "",
          openweb.found ? openweb.sources : [],
          categoryHint,
          regionSku
        );
        if (extracted) {
          if (extracted.kind === "rejected") {
            rejectedStatus = extracted.verdict.existenceStatus;
            rejectedSummary = extracted.verdict.officialEvidenceSummary;
            geminiClosest = [...geminiClosest, ...extracted.verdict.closestExistingModels];
            rejectedModel = extracted.model;
            notes.push(`오픈웹 근거 기반 ${extracted.model} 실존 판정 거부: ${extracted.verdict.existenceStatus}`);
          } else if (isCacheableProfile(extracted.profile)) {
            const enriched = attachGenerations(
              enrichProfileWithSilicon(extracted.profile, alias.siliconHint),
              alias.generations
            );
            const check = validateHardwareOntology(enriched, constraints);
            if (check.valid) {
              const envelope: CachedProfileEnvelope = {
                profile: enriched,
                pipeline: "gemini-openweb",
                model: extracted.model,
                notes: [...notes, `검증 오픈웹 근거 + ${extracted.model} 실존/온톨로지 게이트 통과`],
              };
              await cacheIfQualified(cacheKey, envelope, constraints);
              return {
                profile: finalizeProfile(enriched),
                pipeline: "gemini-openweb",
                model: extracted.model,
                cached: false,
                notes: envelope.notes,
              };
            }
            rejectedOntologyReason = check.reason;
            rejectedViolations = check.violationCodes;
            notes.push(`오픈웹 추출 온톨로지 게이트 거부 (${check.violationCodes.join(", ")})`);
          }
        }
      }
    }
  }

  // 5. Honest unresolved fallback — NEVER cached in memory/Edge/D1, NEVER fabricates specs or scores
  const unresolved = buildUnresolvedProfile(cleaned, constraints, {
    status: rejectedStatus,
    officialEvidenceSummary: rejectedSummary,
    ontologyReason: rejectedOntologyReason,
    violationCodes: rejectedViolations.length > 0 ? rejectedViolations : undefined,
    geminiClosestModels: geminiClosest,
    extraHomonyms,
  });

  return {
    profile: unresolved,
    pipeline: "unresolved",
    model: rejectedModel,
    cached: false,
    notes: [...notes, "정식 출시 기기 미확인(미계측 처리 — 캐시 저장 차단)"],
  };
}
