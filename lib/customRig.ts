import {
  buildStandaloneSiliconProfile,
  detectSiliconEntries,
  enrichProfileWithSilicon,
  type SiliconEntry,
} from "./benchmarks/siliconDb";
import { selectEcosystemPeers } from "./constellationPeers";
import { extractIdentityConstraints, matchesExpectedGenToken } from "./entityGate";
import { buildMarketLinksForProfile } from "./markets";
import type { ParsedMyDevice } from "./parseMyDevice";
import { sanitizeDeviceProfile } from "./sanitize";
import { buildMemoryDiagnostic } from "./specPinning";
import type { DeviceProfile, RegionSku, SingleResult, SpecItem } from "./types";

const SILICON_ONLY_BRANDS = new Set(["nvidia", "amd", "intel"]);
const CUSTOM_RIG_WRAPPER_RE =
  /\b(?:pc|desktop|custom\s*pc|custom\s*rig|workstation)\b|데스크톱|조립\s*pc|조립컴|본체|컴퓨터/i;
const VALID_CUSTOM_RAM_GB = new Set([8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256]);

export interface CustomRigBuildResult {
  profile: DeviceProfile;
  kind: "combo" | "gpu_desktop" | "cpu_desktop";
  note: string;
}

function compactGpuName(gpuName: string): string {
  return gpuName
    .replace(/^NVIDIA\s+GeForce\s+/i, "")
    .replace(/^AMD\s+Radeon\s+/i, "Radeon ")
    .replace(/^Intel\s+Arc\s+/i, "Arc ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractRamGbFromQuery(raw: string): number | null {
  const m =
    raw.match(/\(\s*(\d{1,3})\s*(?:GB|기가)\s*\)/i) ??
    raw.match(/(?:RAM|램|메모리)\s*[:：]?\s*(\d{1,3})\s*(?:GB|기가)/i) ??
    raw.match(/(?<![a-z0-9])(8|16|24|32|48|64|96|128|192|256)\s*(?:GB|기가)(?!\s*(?:VRAM|GDDR|SSD|NVMe|스토리지))/i);
  if (!m) return null;
  const val = Number(m[1]);
  return VALID_CUSTOM_RAM_GB.has(val) ? val : null;
}

/**
 * Extracts explicit numeric CPU/GPU SKU numbers (e.g. "9999", "9090", "7500", "4070")
 * so fake/unreleased component numbers like "라이젠 9999X" or "RTX 9090" NEVER silently drop out
 * while another real component is present in the same string.
 */
function hasUnmatchedComponentSku(rawText: string, cpu: SiliconEntry | null, gpu: SiliconEntry | null): boolean {
  const verifiedCorpus = [
    cpu?.name ?? "",
    ...(cpu?.aliases ?? []),
    gpu?.name ?? "",
    ...(gpu?.aliases ?? []),
  ]
    .join(" ")
    .toLowerCase();

  const constraints = extractIdentityConstraints(rawText);
  for (const tok of constraints.expectedGenTokens) {
    if (!matchesExpectedGenToken(verifiedCorpus, tok)) {
      return true;
    }
  }

  // Also check explicit Ryzen/Intel/RTX/RX numeric model patterns even without trailing letter suffix
  const skuPatterns = [
    /(?:ryzen|라이젠)\s*[3579]?(?:\s*ai)?\s*(\d{4}[a-z0-9]*)/gi,
    /(?:rtx|gtx|rx)\s*(\d{3,4})\b/gi,
    /(?:core\s*i[3579]|core\s*ultra\s*[579]|코어\s*i[3579]|울트라\s*[579])[-\s]*(\d{3,5}[a-z]*)/gi,
  ];

  for (const re of skuPatterns) {
    for (const m of rawText.matchAll(re)) {
      const sku = m[1].toLowerCase();
      if (!verifiedCorpus.includes(sku)) {
        return true;
      }
    }
  }

  return false;
}

function attachDesktopRamToProfile(profile: DeviceProfile, ramGb: number, gpuName: string | null): void {
  const ramOptions = Array.from(new Set([16, 32, 64, ramGb])).sort((a, b) => a - b);
  profile.device.optionCatalog = {
    ...(profile.device.optionCatalog ?? {}),
    ramOptionsGb: ramOptions,
    ramSlotType: "dimm_upgradeable",
    ramStandard: "DDR5-5600",
    maxRamGb: 128,
  };

  const diag = buildMemoryDiagnostic(profile, ramGb, gpuName);
  const ramItem: SpecItem = {
    key: "ram_gb",
    label: "메모리 (RAM)",
    category: "메모리 · 스토리지",
    value: `${ramGb}GB ${diag.ramStandard} (데스크톱 DIMM 슬롯)`,
    rawNumber: ramGb,
    unit: "GB",
    dataKind: "fact",
    lifeTip: diag.fullLine,
    sourceName: "실측 시스템 구성",
    sourceUrl: null,
  };

  let replaced = false;
  for (const g of profile.specGroups) {
    const idx = g.items.findIndex((i) => i.key === "ram_gb");
    if (idx !== -1) {
      g.items[idx] = ramItem;
      replaced = true;
      break;
    }
  }
  if (!replaced) {
    const memGroup = profile.specGroups.find((g) => /메모리|부품|전력/i.test(g.group));
    if (memGroup) {
      memGroup.items.push(ramItem);
    } else {
      profile.specGroups.push({ group: "메모리 · 확장성", items: [ramItem] });
    }
  }
}

function buildVerifiedComboRigProfile(
  cpu: SiliconEntry,
  gpu: SiliconEntry,
  ramGb: number | null,
  rawQuery: string,
  storage?: string | null
): DeviceProfile {
  const effectiveRam = ramGb ?? 32;
  const combinedTdp = (cpu.tdpW ?? 65) + (gpu.tdpW ?? 200) + 55;
  const shortGpu = compactGpuName(gpu.name);
  const displayName = ramGb
    ? `${cpu.name} + ${shortGpu} (${ramGb}GB)`
    : `${cpu.name} + ${shortGpu}`;

  const rivals = [
    {
      name: "Apple Mac Studio (M4 Max)",
      relation: "대안폼팩터" as const,
      reason: "초저전력 통합메모리 워크스테이션과 성능·전기요금 비교",
    },
    {
      name: "Apple MacBook Pro 14 (M4 Pro, 2024)",
      relation: "대안폼팩터" as const,
      reason: "휴대용 프로 노트북과 싱글/멀티/그래픽 성능 격차 비교",
    },
    {
      name: "AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 조립 PC",
      relation: "경쟁기" as const,
      reason: "QHD 게이밍 표준 조립 PC와 연산·그래픽 벤치마크 비교",
    },
  ].filter((r) => !(cpu.name.includes("7500F") && gpu.name === "NVIDIA GeForce RTX 4070 Ti" && r.name.includes("7500F")));

  const items: SpecItem[] = [
    {
      key: "chipset",
      label: "프로세서 (CPU)",
      category: "연산 · 아키텍처",
      value: `${cpu.name} (${cpu.cores ?? cpu.arch})`,
      rawNumber: null,
      unit: null,
      dataKind: "fact",
      lifeTip: `${cpu.arch} · ${cpu.process}`,
      sourceName: cpu.sourceName,
      sourceUrl: cpu.sourceUrl,
    },
    {
      key: "gpu",
      label: "그래픽카드 (GPU)",
      category: "연산 · 아키텍처",
      value: `${gpu.name}${gpu.vramGb ? ` (${gpu.vramGb}GB VRAM)` : ""}`,
      rawNumber: null,
      unit: null,
      dataKind: "fact",
      lifeTip: `${gpu.arch}${gpu.memBandwidthGbs ? ` · 대역폭 ${gpu.memBandwidthGbs} GB/s` : ""}`,
      sourceName: gpu.sourceName,
      sourceUrl: gpu.sourceUrl,
    },
    {
      key: "power_load_w",
      label: "시스템 추정 풀로드 소비전력",
      category: "배터리 · 발열 · 전력",
      value: `약 ${combinedTdp}W (CPU ${cpu.tdpW ?? 65}W + GPU ${gpu.tdpW ?? 200}W + 보드/주변 55W)`,
      rawNumber: combinedTdp,
      unit: "W",
      dataKind: "claimed",
      lifeTip: `권장 파워서플라이: 정격 ${combinedTdp >= 500 ? "850W+" : combinedTdp >= 360 ? "750W" : "650W"} 이상`,
      sourceName: gpu.sourceName,
      sourceUrl: gpu.sourceUrl,
    },
    {
      key: "power_idle_w",
      label: "시스템 유휴 소비전력",
      category: "배터리 · 발열 · 전력",
      value: "약 55W (데스크톱 평균 유휴)",
      rawNumber: 55,
      unit: "W",
      dataKind: "claimed",
      lifeTip: "장시간 켜둘 경우 Mac mini / Mac Studio 대비 대기전력 차이 발생",
      sourceName: "TechPowerUp",
      sourceUrl: gpu.sourceUrl,
    },
  ];

  if (storage) {
    const tbMatch = storage.match(/(\d+(?:\.\d+)?)\s*TB/i);
    const gbMatch = storage.match(/(\d+)\s*GB/i);
    const storageGb = tbMatch ? Math.round(Number(tbMatch[1]) * 1024) : gbMatch ? Number(gbMatch[1]) : null;
    items.push({
      key: "storage_gb",
      label: "저장장치",
      category: "메모리 · 스토리지",
      value: `${storage} NVMe SSD`,
      rawNumber: storageGb,
      unit: storageGb ? "GB" : null,
      dataKind: "fact",
      lifeTip: "M.2 NVMe 슬롯 기반 자가 교체·증설 가능",
      sourceName: "실측 시스템 구성",
      sourceUrl: null,
    });
  }

  const rawProfile: DeviceProfile = {
    device: {
      name: displayName,
      brand: "Custom PC",
      category: "desktop_pc",
      categoryLabel: "데스크톱 PC (조립)",
      releaseDate: null,
      priceBands: [
        {
          label: "신품",
          text: `다나와 부품 시세 (${cpu.name.replace(/^AMD\s+|^Intel\s+Core\s+/i, "")} + ${shortGpu})`,
          sourceName: "다나와",
          sourceUrl: `https://search.danawa.com/dsearch.php?query=${encodeURIComponent(`${cpu.name} ${shortGpu}`)}`,
        },
      ],
      oneLiner: `${cpu.name} (${cpu.cores ?? cpu.arch}) + ${gpu.name}${gpu.vramGb ? ` (${gpu.vramGb}GB VRAM)` : ""} · ${effectiveRam}GB RAM 실측 조립 PC 프로필`,
    },
    specGroups: [{ group: "핵심 부품 · 전력 구성", items }],
    checkpoints: [
      {
        title: "조립 PC 확장성 vs 전성비",
        detail: "그래픽카드·RAM·SSD 개별 교체가 자유로운 대신 유휴/풀로드 소비전력과 팬 소음이 일체형 미니PC/노트북 대비 높습니다.",
        severity: "info",
      },
    ],
    suggestedRivals: rivals,
  };

  let sanitized = sanitizeDeviceProfile(rawProfile, displayName);
  sanitized = enrichProfileWithSilicon(sanitized, `${cpu.name} ${gpu.name}`);
  attachDesktopRamToProfile(sanitized, effectiveRam, gpu.name);
  sanitized.resolution = {
    status: "verified_released",
    rawQuery,
    reason: "검증 실리콘 벤치마크 DB 기반 조립 PC 실측 합성",
    suggestions: [],
  };
  return sanitized;
}

function buildVerifiedSingleComponentRigProfile(
  entry: SiliconEntry,
  kind: "gpu_desktop" | "cpu_desktop",
  ramGb: number | null,
  rawQuery: string
): DeviceProfile {
  const base = buildStandaloneSiliconProfile(entry);
  const displayName = ramGb ? `${entry.name} (${ramGb}GB)` : entry.name;
  base.device.name = displayName;
  base.device.category = "desktop_pc";
  base.device.categoryLabel = kind === "gpu_desktop" ? "데스크톱 PC (그래픽카드 기준)" : "데스크톱 PC (프로세서 기준)";

  if (kind === "gpu_desktop") {
    base.device.oneLiner = `${entry.name} (${entry.arch}${entry.vramGb ? ` · ${entry.vramGb}GB VRAM` : ""}) 실측 그래픽 벤치마크 기준 데스크톱 프로필 — CPU 모델 추가 시 연산 지표까지 함께 비교됩니다.`;
  } else {
    base.device.oneLiner = `${entry.name} (${entry.cores ?? entry.arch}) 실측 연산 벤치마크 기준 데스크톱 프로필`;
  }

  let sanitized = sanitizeDeviceProfile(base, displayName);
  if (ramGb !== null) {
    attachDesktopRamToProfile(sanitized, ramGb, kind === "gpu_desktop" ? entry.name : null);
  }
  sanitized.resolution = {
    status: "verified_released",
    rawQuery,
    reason:
      kind === "gpu_desktop"
        ? "검증 실리콘 벤치마크 DB 그래픽카드 실측 데스크톱 합성"
        : "검증 실리콘 벤치마크 DB 프로세서 실측 데스크톱 합성",
    suggestions: [],
  };
  return sanitized;
}

/**
 * Track B — Deterministic Verified Custom Rig Synthesizer (Query String Entry).
 * Handles:
 * 1) "[Real siliconDb CPU] + [Real siliconDb GPU] (+ optional RAM GB)"
 * 2) "[Real siliconDb GPU/CPU] PC / 데스크톱 / 조립PC / 본체 (+ optional RAM GB)"
 * Strictly refuses OEM prebuilt brands/families (Track A) and fake/unreleased SKUs ("RTX 9090 PC", "라이젠 9999X + RTX 4070 Ti").
 */
export function tryBuildVerifiedCustomRig(rawQuery: string): CustomRigBuildResult | null {
  const cleaned = (rawQuery ?? "").trim();
  if (!cleaned) return null;

  const constraints = extractIdentityConstraints(cleaned);
  if (constraints.hasBrandContradiction) return null;

  // Never intercept OEM prebuilt brands/families (Apple, Samsung, Lenovo, ASUS, LG, etc. belong strictly to Track A)
  if (constraints.expectedBrand && !SILICON_ONLY_BRANDS.has(constraints.expectedBrand.toLowerCase())) {
    return null;
  }
  if (
    constraints.expectedFamily &&
    constraints.expectedFamily !== "GeForce RTX" &&
    constraints.expectedFamily !== "Radeon RX"
  ) {
    return null;
  }

  const ramGb = extractRamGbFromQuery(cleaned);
  const hasPlus = /\+/.test(cleaned);
  const hasPcWrapper = CUSTOM_RIG_WRAPPER_RE.test(cleaned);

  // Strip wrapper noise & RAM tokens to detect verified silicon entries cleanly
  const siliconProbe = cleaned
    .replace(/\(\s*\d{1,3}\s*(?:GB|기가)\s*\)/gi, " ")
    .replace(/(?:RAM|램|메모리)\s*[:：]?\s*\d{1,3}\s*(?:GB|기가)/gi, " ")
    .replace(/(?<![a-z0-9])(8|16|24|32|48|64|96|128|192|256)\s*(?:GB|기가)\b/gi, " ")
    .replace(CUSTOM_RIG_WRAPPER_RE, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!siliconProbe) return null;

  const { cpuOrSoc, gpu } = detectSiliconEntries(siliconProbe);
  if (!cpuOrSoc && !gpu) return null;

  // Hard fake-part defense: EVERY explicit SKU/generation token in the user input MUST match a real resolved part!
  if (hasUnmatchedComponentSku(cleaned, cpuOrSoc, gpu)) {
    return null;
  }

  // Case 1: Both verified CPU + verified GPU
  if (cpuOrSoc && gpu) {
    const profile = buildVerifiedComboRigProfile(cpuOrSoc, gpu, ramGb, cleaned);
    return {
      profile,
      kind: "combo",
      note: `Track B 실측 조립 PC 합성: ${cpuOrSoc.name} + ${gpu.name}${ramGb ? ` (${ramGb}GB)` : ""}`,
    };
  }

  // Only promote single-component rig if query explicitly looks like a PC/rig wrapper or includes RAM modifier
  // (pure standalone "RTX 4070 Super" without wrapper already hits Layer 1b standalone silicon)
  if (!hasPcWrapper && !hasPlus && ramGb === null) {
    return null;
  }

  // Case 2: Verified GPU + "PC / 데스크톱 / 본체" (e.g., "NVIDIA GeForce RTX 4070 Ti PC")
  if (gpu && !cpuOrSoc) {
    const profile = buildVerifiedSingleComponentRigProfile(gpu, "gpu_desktop", ramGb, cleaned);
    return {
      profile,
      kind: "gpu_desktop",
      note: `Track B 실측 그래픽카드 데스크톱 합성: ${gpu.name}${ramGb ? ` (${ramGb}GB)` : ""}`,
    };
  }

  // Case 3: Verified CPU + "PC / 데스크톱 / RAM" (e.g., "AMD Ryzen 7 7800X3D PC 32GB")
  if (cpuOrSoc && !gpu) {
    const profile = buildVerifiedSingleComponentRigProfile(cpuOrSoc, "cpu_desktop", ramGb, cleaned);
    return {
      profile,
      kind: "cpu_desktop",
      note: `Track B 실측 프로세서 데스크톱 합성: ${cpuOrSoc.name}${ramGb ? ` (${ramGb}GB)` : ""}`,
    };
  }

  return null;
}

/**
 * Track B — Direct Structured Synthesizer from `parseMyDevice()` output.
 * Produces an instant, zero-LLM-latency verified `DeviceProfile` when the user pastes
 * Linux/Windows/Danawa hardware specs into [내 기기 스펙 검증].
 */
export function tryBuildVerifiedCustomRigFromParsed(parsed: ParsedMyDevice): CustomRigBuildResult | null {
  if (!parsed || parsed.os === "macos" || parsed.os === "android" || parsed.os === "ios") {
    return null;
  }

  const cpuText = parsed.specs.cpu ?? "";
  const gpuText = parsed.specs.gpu ?? "";
  if (!cpuText && !gpuText) return null;

  const cpu = cpuText ? detectSiliconEntries(cpuText).cpuOrSoc : null;
  const gpu = gpuText ? detectSiliconEntries(gpuText).gpu : null;

  if (!cpu && !gpu) return null;

  // Reject if a pasted CPU/GPU string contains an obviously fake/unreleased token like RTX 9090 or Ryzen 9999X
  const combinedSpecStr = `${cpuText} ${gpuText}`.trim();
  if (hasUnmatchedComponentSku(combinedSpecStr, cpu, gpu)) {
    // Allow partial fallback ONLY when an older/obscure real CPU isn't in SILICON_DB but the GPU IS real
    // and the unmatched token wasn't a futuristic fake generation (>= 6000 RTX or 9999)
    const isFakeFuture = /\b(?:rtx\s*[6-9]\d{3}|rx\s*99\d{2}|9999[a-z]*)\b/i.test(combinedSpecStr);
    if (isFakeFuture || !gpu) {
      return null;
    }
    const profile = buildVerifiedSingleComponentRigProfile(gpu, "gpu_desktop", parsed.specs.ramGB, parsed.displayName);
    if (cpuText) {
      // Preserve the user's real detected CPU name in chipset row transparently
      profile.specGroups.unshift({
        group: "감지된 시스템 구성",
        items: [
          {
            key: "chipset",
            label: "감지된 프로세서 (CPU)",
            category: "연산 · 아키텍처",
            value: cpuText,
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "로컬 시스템에서 감지된 프로세서 (벤치마크는 실측 GPU 기준)",
            sourceName: "내 기기 스펙 검증",
            sourceUrl: null,
          },
        ],
      });
    }
    return {
      profile,
      kind: "gpu_desktop",
      note: `Track B 내 기기 즉시 합성(GPU 기준): ${gpu.name}`,
    };
  }

  if (cpu && gpu) {
    const profile = buildVerifiedComboRigProfile(
      cpu,
      gpu,
      parsed.specs.ramGB,
      parsed.displayName,
      parsed.specs.storage
    );
    return {
      profile,
      kind: "combo",
      note: `Track B 내 기기 즉시 합성: ${cpu.name} + ${gpu.name}${parsed.specs.ramGB ? ` (${parsed.specs.ramGB}GB)` : ""}`,
    };
  }

  if (gpu) {
    const profile = buildVerifiedSingleComponentRigProfile(gpu, "gpu_desktop", parsed.specs.ramGB, parsed.displayName);
    return {
      profile,
      kind: "gpu_desktop",
      note: `Track B 내 기기 즉시 합성(GPU 기준): ${gpu.name}`,
    };
  }

  if (cpu) {
    const profile = buildVerifiedSingleComponentRigProfile(cpu, "cpu_desktop", parsed.specs.ramGB, parsed.displayName);
    return {
      profile,
      kind: "cpu_desktop",
      note: `Track B 내 기기 즉시 합성(CPU 기준): ${cpu.name}`,
    };
  }

  return null;
}

/**
 * Wraps a synthesized Custom Rig `DeviceProfile` into a complete `SingleResult`
 * ready for immediate 0ms client rendering (no network roundtrip required).
 */
export function buildInstantSingleResult(
  profile: DeviceProfile,
  regionSku: RegionSku = "kr_official",
  note = "Track B 내 기기 즉시 합성 (0ms)"
): SingleResult {
  return {
    mode: "single",
    regionSku,
    ...profile,
    marketLinks: buildMarketLinksForProfile(profile, profile.device.name, regionSku),
    peers: selectEcosystemPeers(profile, null, 16),
    meta: {
      cached: false,
      pipeline: ["seed"],
      model: null,
      generatedAt: new Date().toISOString(),
      notes: [note],
    },
  };
}
