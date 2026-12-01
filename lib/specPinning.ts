import { applySiliconOverrideToProfile, detectSiliconEntries, findStandaloneSiliconEntry } from "./benchmarks/siliconDb";
import { isVerifiedAppleProfile, isVerifiedAppleSiliconProfile } from "./entityGate";
import type { DeviceOptionCatalog, DeviceProfile, RamSlotType, SpecItem, SpecPin } from "./types";

const VALID_RAM_GB = new Set([4, 6, 8, 12, 16, 18, 24, 32, 36, 48, 64, 96, 128, 192, 256]);
const VALID_STORAGE_GB = new Set([64, 128, 256, 512, 1000, 1024, 2000, 2048, 4000, 4096, 8000, 8192]);

const PHONE_OR_TABLET_HINT_RE =
  /\b(iphone|ipad|galaxy\s*s\d|galaxy\s*z|galaxy\s*tab|pixel|xiaoxin|tab\s*s\d|legion\s*y700)\b|아이폰|아이패드|갤럭시\s*s\d|갤럭시\s*탭|샤오신|태블릿|스마트폰/i;

// Models whose canonical identity includes a chip token we should preserve inside baseQuery
const MODEL_EMBEDDED_CPU_RE = /\b(gpd\s*win\s*mini|rog\s*ally|legion\s*go|macbook|ipad|mac\s*mini|mac\s*studio)\b|맥북|아이패드|윈미니|로갈리/i;

function normalizeKoreanBrandTokens(s: string): string {
  return s
    .replace(/씽크패드/g, "ThinkPad")
    .replace(/싱크패드/g, "ThinkPad")
    .replace(/젠북/g, "Zenbook")
    .replace(/비보북/g, "Vivobook")
    .replace(/지북/g, "ZBook")
    .replace(/프리시전/g, "Precision")
    .replace(/엘리트북/g, "EliteBook")
    .replace(/스펙터/g, "Spectre")
    .replace(/제피러스/g, "Zephyrus")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanResidualQuery(s: string): string {
  return s
    .replace(/[(),/+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCpuHint(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  const ultraMatch = s.match(/(?:intel\s+)?(?:core\s+)?(?:ultra|울트라)\s*([579])(?:\s*(\d{3}[A-Z]{1,2}))?/i);
  if (ultraMatch) {
    const tier = ultraMatch[1];
    const code = ultraMatch[2]?.toUpperCase();
    return code ? `Intel Core Ultra ${tier} ${code}` : `Intel Core Ultra ${tier}`;
  }
  const codeOnly = s.match(/^(125H|135H|155H|165H|185H|225H|255H|258V|265H|268V|285H|288V)$/i);
  if (codeOnly) {
    const c = codeOnly[1].toUpperCase();
    const tier = c.startsWith("18") || c.startsWith("28") ? "9" : c.startsWith("12") || c.startsWith("13") || c.startsWith("22") ? "5" : "7";
    return `Intel Core Ultra ${tier} ${c}`;
  }
  const ryzenHx = s.match(/hx\s*(370|365)/i);
  if (ryzenHx) return `AMD Ryzen AI 9 HX ${ryzenHx[1]}`;
  const ryzenHs = s.match(/(7840HS|8845HS|7940HS|8945HS)/i);
  if (ryzenHs) return `AMD Ryzen 7 ${ryzenHs[1].toUpperCase()}`;
  const coreI = s.match(/(?:intel\s+)?(?:core\s+)?(i[579])(?:-?(\d{4,5}[A-Z]{0,2}))?/i);
  if (coreI) {
    return coreI[2]
      ? `Intel Core ${coreI[1].toLowerCase()}-${coreI[2].toUpperCase()}`
      : `Intel Core ${coreI[1].toLowerCase()}`;
  }
  return s;
}

function normalizeGpuHint(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  if (/내장|igpu|arc\s*(?:내장|graphics|igpu|8-?core)?$/i.test(s) && !/b580|a770/i.test(s)) {
    if (/140v/i.test(s)) return "Intel Arc 140V 내장 그래픽";
    if (/780m/i.test(s)) return "AMD Radeon 780M 내장 그래픽";
    if (/890m/i.test(s)) return "AMD Radeon 890M 내장 그래픽";
    return "Intel Arc 내장 그래픽";
  }
  const radeonM = s.match(/(780M|880M|890M)/i);
  if (radeonM) return `AMD Radeon ${radeonM[1].toUpperCase()} 내장 그래픽`;

  const ada = s.match(/rtx\s*(500|1000|2000|3000|3500|4000|5000)\s*ada/i);
  if (ada) return `NVIDIA RTX ${ada[1]} Ada Generation Laptop GPU`;

  const rtx = s.match(/rtx\s*(3050|3060|3070|3080|4050|4060|4070|4080|4090|5050|5060|5070|5080|5090)(?:\s*(ti|super))?/i);
  if (rtx) {
    const suffix = rtx[2] ? ` ${rtx[2].toUpperCase() === "TI" ? "Ti" : "Super"}` : "";
    return `NVIDIA GeForce RTX ${rtx[1]}${suffix} Laptop GPU`;
  }
  return s;
}

/**
 * Separates a user's hardware query into a clean base model name + pinned spec modifiers
 * (RAM, Storage, CPU hint, GPU hint) without breaking standalone CPU/GPU queries or model numbers.
 */
export function parseQueryWithSpecPin(rawQuery: string): SpecPin {
  const raw = (rawQuery ?? "").trim();
  if (!raw) {
    return { rawQuery: "", baseQuery: "" };
  }

  // Never strip silicon tokens from standalone CPU/GPU queries or custom PC "+" combos
  if (/\+/.test(raw) || findStandaloneSiliconEntry(raw) !== null) {
    return { rawQuery: raw, baseQuery: raw };
  }

  let working = normalizeKoreanBrandTokens(raw);
  const isPhoneOrTablet = PHONE_OR_TABLET_HINT_RE.test(working);
  const preserveEmbeddedCpu = MODEL_EMBEDDED_CPU_RE.test(working);

  let ramGb: number | undefined;
  let storageGb: number | undefined;
  let cpuHint: string | undefined;
  let gpuHint: string | undefined;

  // 1. Storage TB extraction (e.g., "1TB", "2TB", "1테라", "2TB SSD")
  const tbRe = /(?<![a-z0-9])(1|2|4|8)\s*(?:TB|테라(?:바이트)?)(?:\s*(?:SSD|NVMe|스토리지|저장장치|용량))?(?![a-z0-9])/i;
  const tbMatch = working.match(tbRe);
  if (tbMatch) {
    const tb = Number(tbMatch[1]);
    if (Number.isFinite(tb)) {
      storageGb = tb * 1024;
      working = working.replace(tbMatch[0], " ");
    }
  }

  // 2. Explicit RAM extraction with RAM/램/메모리 label (handles even 128GB RAM)
  const explicitRamRe =
    /(?:(?:RAM|램|메모리)\s*(4|6|8|12|16|18|24|32|36|48|64|96|128)\s*(?:GB|기가(?:바이트)?|G)?|(4|6|8|12|16|18|24|32|36|48|64|96|128)\s*(?:GB|기가(?:바이트)?|G)\s*(?:RAM|램|메모리|DDR[45]|LPDDR5X?))/i;
  const explicitRamMatch = working.match(explicitRamRe);
  if (explicitRamMatch) {
    const val = Number(explicitRamMatch[1] ?? explicitRamMatch[2]);
    if (VALID_RAM_GB.has(val)) {
      ramGb = val;
      working = working.replace(explicitRamMatch[0], " ");
    }
  }

  // 3. Explicit Storage GB extraction (256GB / 512GB, or 128GB when not already RAM)
  const storageGbRe =
    /(?<![a-z0-9])(128|256|512)\s*(?:GB|기가(?:바이트)?)(?:\s*(?:SSD|NVMe|스토리지|저장장치|용량))?(?![a-z0-9])/i;
  if (storageGb === undefined) {
    const stMatch = working.match(storageGbRe);
    if (stMatch) {
      const val = Number(stMatch[1]);
      if (VALID_STORAGE_GB.has(val)) {
        // 128GB on desktop/workstation could be RAM only if explicit storage already exists;
        // otherwise 128/256/512GB without RAM label is storage.
        storageGb = val;
        working = working.replace(stMatch[0], " ");
      }
    }
  }

  // 4. General RAM extraction (e.g., "16기가", "16GB", "32GB", "24기가", "64GB", "96GB")
  // Strictly requires unit suffix (GB / 기가 / G) so "P16v" or "그램 프로 16" is NEVER touched.
  if (ramGb === undefined) {
    const ramRe =
      /(?<![a-z0-9])(8|12|16|18|24|32|36|48|64|96)\s*(?:GB|기가(?:바이트)?|G(?=\s|$))(?!\s*(?:SSD|NVMe|스토리지|VRAM|GDDR))/i;
    const ramMatch = working.match(ramRe);
    if (ramMatch) {
      const val = Number(ramMatch[1]);
      if (VALID_RAM_GB.has(val)) {
        // On phones/tablets, 64GB without "RAM" is storage rather than RAM
        if (isPhoneOrTablet && val === 64 && storageGb === undefined) {
          storageGb = 64;
        } else {
          ramGb = val;
        }
        working = working.replace(ramMatch[0], " ");
      }
    }
  }

  // 5. GPU hint extraction (only strip if a meaningful OEM device name remains — never strip for Custom PC / "RTX ... 데스크톱")
  const GENERIC_PC_ONLY_RE = /^(?:pc|desktop|custom\s*pc|custom\s*rig|데스크톱|조립\s*pc|조립컴|본체|컴퓨터)$/i;
  const gpuPatterns: RegExp[] = [
    /(?:NVIDIA\s+)?RTX\s*(?:500|1000|2000|3000|3500|4000|5000)\s*Ada(?:\s*Generation)?(?:\s*Laptop(?:\s*GPU)?)?/i,
    /(?:NVIDIA\s+)?(?:GeForce\s+)?RTX\s*(?:3050|3060|3070|3080|4050|4060|4070|4080|4090|5050|5060|5070|5080|5090)(?:\s*(?:Ti|Super))?(?:\s*Laptop(?:\s*GPU)?)?/i,
    /(?:AMD\s+)?Radeon\s*(?:780M|880M|890M)/i,
    /(?:Intel\s+)?Arc\s*(?:140V|130V|Graphics|iGPU|내장(?:\s*그래픽)?)/i,
    /(?:내장\s*Arc|내장\s*그래픽|iGPU|내장그래픽)/i,
  ];
  for (const re of gpuPatterns) {
    const m = working.match(re);
    if (!m) continue;
    const candidateBase = cleanResidualQuery(working.replace(m[0], " "));
    if (candidateBase.length >= 3 && !GENERIC_PC_ONLY_RE.test(candidateBase)) {
      gpuHint = normalizeGpuHint(m[0]);
      working = candidateBase;
      break;
    }
  }

  // 6. CPU hint extraction (only strip when not embedded in model name and meaningful OEM base remains)
  if (!preserveEmbeddedCpu) {
    const cpuPatterns: RegExp[] = [
      /(?:Intel\s+)?(?:Core\s+)?(?:Ultra|울트라)\s*[579](?:\s*(?:125H|135H|155H|165H|185H|225H|226V|228V|255H|256V|258V|265H|268V|285H|288V))?/i,
      /(?<![a-z0-9])(?:125H|135H|155H|165H|185H|225H|255H|258V|265H|268V|285H)(?![a-z0-9])/i,
      /(?:AMD\s+)?(?:Ryzen|라이젠)\s*(?:AI\s*)?[579]?\s*(?:HX\s*370|HX\s*365|8845HS|7840HS|7940HS|8945HS)/i,
      /(?<![a-z0-9])(?:HX\s*370|8845HS|7840HS|8945HS)(?![a-z0-9])/i,
      /(?:Intel\s+)?(?:Core\s+)?i[579](?:-\d{4,5}[A-Z]{0,2})?(?![a-z0-9])/i,
    ];
    for (const re of cpuPatterns) {
      const m = working.match(re);
      if (!m) continue;
      const candidateBase = cleanResidualQuery(working.replace(m[0], " "));
      if (candidateBase.length >= 3 && !GENERIC_PC_ONLY_RE.test(candidateBase)) {
        cpuHint = normalizeCpuHint(m[0]);
        working = candidateBase;
        break;
      }
    }
  }

  const baseQuery = cleanResidualQuery(working) || raw;

  return {
    rawQuery: raw,
    baseQuery,
    ...(ramGb !== undefined ? { ramGb } : {}),
    ...(storageGb !== undefined ? { storageGb } : {}),
    ...(cpuHint ? { cpuHint } : {}),
    ...(gpuHint ? { gpuHint } : {}),
  };
}

export function hasSpecPin(pin: SpecPin | null | undefined): boolean {
  if (!pin) return false;
  return Boolean(
    pin.ramGb !== undefined ||
      pin.storageGb !== undefined ||
      pin.cpuHint ||
      pin.gpuHint
  );
}

/**
 * Infers memory slot expandability & standard from model name, category, chipset, and catalog metadata.
 */
export function inferRamMetadata(
  profile: DeviceProfile
): { slotType: RamSlotType; ramStandard: string; maxRamGb: number | null } {
  const catalog = profile.device.optionCatalog;
  const name = profile.device.name;
  const cat = profile.device.category;
  const allText = [
    name,
    profile.device.oneLiner ?? "",
    ...profile.specGroups.flatMap((g) => g.items.map((i) => `${i.key}:${i.value ?? ""}`)),
  ].join(" ");

  const isApple = isVerifiedAppleProfile(profile);
  const isAppleSilicon = isVerifiedAppleSiliconProfile(profile);
  const isWorkstationOrUpgradeableLaptop =
    cat === "laptop" &&
    !isApple &&
    (/\b(thinkpad\s*[ptlw]\d|p16|p14|p15|p1\b|precision|zbook|elitebook|latitude|legion\s*(pro|5|7|9)|rog\s*(strix|scar)|tuf\s*gaming|predator|raider|titan|omen|victus|nitro|loq|framework)\b/i.test(
      name
    ) ||
      /so-?dimm|csodimm|2\s*슬롯|2\s*slots|확장\s*가능|최대\s*(?:64|96|128)\s*GB/i.test(allText));

  let slotType: RamSlotType = catalog?.ramSlotType ?? "unknown";
  if (slotType === "unknown") {
    if (cat === "desktop_pc") {
      slotType = "dimm_upgradeable";
    } else if (isAppleSilicon || isApple || cat === "phone" || cat === "tablet" || cat === "umpc") {
      slotType = "soldered_fixed";
    } else if (isWorkstationOrUpgradeableLaptop) {
      slotType = "sodimm_upgradeable";
    } else if (cat === "mini_pc") {
      slotType = isAppleSilicon ? "soldered_fixed" : "sodimm_upgradeable";
    } else if (cat === "laptop") {
      if (/\b(gram|galaxy\s*book|xps\s*13|surface|zenbook|yoga\s*slim|swift|lunar\s*lake|258v|256v|226v|228v)\b/i.test(allText)) {
        slotType = "soldered_fixed";
      } else {
        slotType = "sodimm_upgradeable";
      }
    }
  }

  let ramStandard = catalog?.ramStandard ?? "";
  // Strip leaked Apple unified memory label if the profile is NOT verified Apple Silicon
  if (ramStandard && !isAppleSilicon && /통합\s*메모리|unified/i.test(ramStandard)) {
    ramStandard = "";
  }
  if (!ramStandard) {
    const stdMatch = allText.match(/\b(LPDDR5X(?:-\d{4})?|LPDDR5(?:-\d{4})?|DDR5(?:-\d{4})?|DDR4(?:-\d{4})?)\b/i);
    if (stdMatch) {
      ramStandard = stdMatch[1].toUpperCase();
    } else if (isAppleSilicon) {
      ramStandard = "통합 메모리 (Unified)";
    } else if (slotType === "sodimm_upgradeable" || slotType === "dimm_upgradeable") {
      ramStandard = "DDR5-5600";
    } else if (cat === "phone" || cat === "tablet" || cat === "umpc" || cat === "laptop") {
      ramStandard = "LPDDR5X";
    } else {
      ramStandard = "DDR5";
    }
  }

  let maxRamGb: number | null = catalog?.maxRamGb ?? null;
  if (maxRamGb === null) {
    const maxMatch = allText.match(/(?:최대|up\s*to)\s*(32|48|64|96|128|192)\s*GB/i);
    if (maxMatch) {
      maxRamGb = Number(maxMatch[1]);
    } else if (slotType === "sodimm_upgradeable") {
      maxRamGb = /\b(p16|precision|zbook|legion|strix|scar|titan)\b/i.test(name) ? 96 : 64;
    } else if (slotType === "dimm_upgradeable") {
      maxRamGb = 128;
    }
  }

  return { slotType, ramStandard, maxRamGb };
}

export interface MemoryDiagnostic {
  ramStandard: string;
  slotType: RamSlotType;
  maxRamGb: number | null;
  upgradeNote: string;
  headroomNote: string;
  fullLine: string;
}

/**
 * Generates deterministic, factual memory expandability & OS usable headroom diagnostics
 * tailored to RAM capacity, OS/platform, upgradeability, and integrated vs discrete GPU.
 */
export function buildMemoryDiagnostic(
  profile: DeviceProfile,
  ramGb: number | null,
  gpuValue?: string | null
): MemoryDiagnostic {
  const { slotType, ramStandard, maxRamGb } = inferRamMetadata(profile);
  const cat = profile.device.category;
  const isApple = isVerifiedAppleProfile(profile);
  const isAppleSilicon = isVerifiedAppleSiliconProfile(profile);
  const isIntegratedGpu =
    !gpuValue ||
    /내장|igpu|arc\s*(?:내장|graphics|140v|8-?core)|radeon\s*(?:780m|890m|680m)|통합|apple\s*m\d/i.test(gpuValue);

  let upgradeNote = "";
  if (slotType === "sodimm_upgradeable") {
    upgradeNote = maxRamGb
      ? `SODIMM 2슬롯 · 추후 최대 ${maxRamGb}GB 자가 증설 가능`
      : "SODIMM 슬롯 · 추후 자가 증설 가능";
  } else if (slotType === "dimm_upgradeable") {
    upgradeNote = maxRamGb
      ? `DIMM 슬롯 · 최대 ${maxRamGb}GB 자가 증설 가능`
      : "DIMM 슬롯 · 자가 증설 가능";
  } else if (slotType === "soldered_fixed") {
    upgradeNote = isAppleSilicon
      ? "온보드 통합 메모리 · 출고 후 램 증설 불가"
      : "온보드 납땜 · 출고 후 램 증설 불가";
  }

  let headroomNote = "";
  if (ramGb !== null && Number.isFinite(ramGb) && ramGb > 0) {
    if (cat === "phone" || cat === "tablet") {
      const osOverhead = isApple ? 2.2 : 3.2;
      const usable = Math.max(2, Number((ramGb - osOverhead).toFixed(1)));
      headroomNote = `OS 점유 제외 실가용 약 ${usable}GB`;
    } else if (isAppleSilicon) {
      const osOverhead = ramGb <= 8 ? 3.5 : 4.5;
      const usable = Math.max(3, Number((ramGb - osOverhead).toFixed(1)));
      headroomNote =
        ramGb <= 8
          ? `macOS 기본 점유 후 실가용 약 ${usable}GB · 멀티태스킹/AI 시 스왑 주의`
          : `macOS 통합 메모리 실가용 약 ${usable}GB (CPU·GPU 공유)`;
    } else if (isApple) {
      const osOverhead = ramGb <= 8 ? 3.5 : 4.5;
      const usable = Math.max(3, Number((ramGb - osOverhead).toFixed(1)));
      headroomNote = `macOS 시스템 메모리 실가용 약 ${usable}GB`;
    } else {
      // Windows / Linux laptop, desktop, mini_pc, umpc
      const osOverhead = isIntegratedGpu ? 5.5 : 4.8;
      const usable = Math.max(2, Number((ramGb - osOverhead).toFixed(1)));
      if (ramGb <= 8) {
        headroomNote = `Windows 11 기본 점유 후 실가용 약 ${usable}GB · 브라우저 다중 탭·작업 시 부족 주의`;
      } else if (ramGb === 16) {
        headroomNote =
          slotType === "sodimm_upgradeable" && isIntegratedGpu
            ? `Windows 11 기본 점유 후 실가용 약 ${usable}GB · 16GB 단일 슬롯 구성 시 듀얼채널 대비 내장그래픽 대역폭 저하 주의`
            : slotType === "sodimm_upgradeable"
            ? `Windows 11 기본 점유 후 실가용 약 ${usable}GB · 16GB 단일 슬롯 구성 시 듀얼채널 대비 대역폭 저하 주의`
            : `Windows 11 기본 점유 후 실가용 약 ${usable}GB · 일상·오피스 쾌적 (대형 3D·로컬 AI는 32GB 권장)`;
      } else if (ramGb <= 32) {
        headroomNote = `Windows 11 기본 점유 후 실가용 약 ${usable}GB · 영상 편집·개발·멀티태스킹 여유`;
      } else {
        headroomNote = `Windows 11 기본 점유 후 실가용 약 ${usable}GB · 대형 CAD·3D·로컬 AI 워크로드 여유`;
      }
    }
  }

  const fullLine = [ramStandard, upgradeNote, headroomNote].filter(Boolean).join(" · ");
  return {
    ramStandard,
    slotType,
    maxRamGb,
    upgradeNote,
    headroomNote,
    fullLine,
  };
}

function upsertSpec(profile: DeviceProfile, item: SpecItem, preferredGroupPattern: RegExp, fallbackGroupName: string): void {
  for (const g of profile.specGroups) {
    const idx = g.items.findIndex((i) => i.key === item.key);
    if (idx !== -1) {
      g.items[idx] = item;
      return;
    }
  }
  const target = profile.specGroups.find((g) => preferredGroupPattern.test(g.group));
  if (target) {
    target.items.push(item);
  } else {
    profile.specGroups.push({ group: fallbackGroupName, items: [item] });
  }
}

/**
 * Pins extracted query specs (RAM, Storage, CPU, GPU) onto a resolved DeviceProfile
 * as the highest-priority confirmed configuration.
 */
export function applySpecPinToProfile(profile: DeviceProfile, pin: SpecPin): DeviceProfile {
  if (!hasSpecPin(pin)) return profile;

  let next = structuredClone(profile);
  next.device.specPin = pin;

  // 1. CPU / GPU pin -> immediately recalculate silicon benchmarks & confirmed chip strings
  if (pin.cpuHint || pin.gpuHint) {
    const catalog = next.device.optionCatalog;
    let resolvedCpu = pin.cpuHint ?? null;
    let resolvedGpu = pin.gpuHint ?? null;

    // If cpuHint is a tier like "Intel Core Ultra 7", match against optionCatalog if available
    if (resolvedCpu && catalog?.cpuOptions && catalog.cpuOptions.length > 0) {
      const matchedOpt = catalog.cpuOptions.find((opt) =>
        opt.toLowerCase().includes(resolvedCpu!.toLowerCase().replace(/^intel\s+core\s+/i, ""))
      );
      if (matchedOpt) resolvedCpu = matchedOpt;
    }
    if (resolvedGpu && catalog?.gpuOptions && catalog.gpuOptions.length > 0) {
      const matchedGpu = catalog.gpuOptions.find((opt) => {
        const needle = resolvedGpu!.toLowerCase().replace(/nvidia|geforce|generation|laptop|gpu/gi, "").trim();
        return needle.length >= 3 && opt.toLowerCase().includes(needle);
      });
      if (matchedGpu) resolvedGpu = matchedGpu;
    }

    // Only apply silicon override when it matches a real silicon entry or explicitly names a chip
    const cpuDetected = resolvedCpu ? detectSiliconEntries(resolvedCpu).cpuOrSoc : null;
    const gpuDetected = resolvedGpu ? detectSiliconEntries(resolvedGpu).gpu : null;

    if (cpuDetected || gpuDetected || resolvedGpu) {
      next = applySiliconOverrideToProfile(next, {
        cpuName: cpuDetected ? cpuDetected.name : resolvedCpu,
        gpuName: gpuDetected ? gpuDetected.name : resolvedGpu,
      });
    }

    // Ensure pinned CPU/GPU are included in optionCatalog
    const nextCatalog: DeviceOptionCatalog = { ...(next.device.optionCatalog ?? {}) };
    if (resolvedCpu) {
      const list = nextCatalog.cpuOptions ?? [];
      if (!list.some((x) => x.toLowerCase() === resolvedCpu!.toLowerCase())) {
        nextCatalog.cpuOptions = [resolvedCpu, ...list];
      }
    }
    if (resolvedGpu) {
      const list = nextCatalog.gpuOptions ?? [];
      if (!list.some((x) => x.toLowerCase() === resolvedGpu!.toLowerCase())) {
        nextCatalog.gpuOptions = [resolvedGpu, ...list];
      }
    }
    next.device.optionCatalog = nextCatalog;
  }

  // 2. RAM pin -> force-confirm ram_gb and include in optionCatalog.ramOptionsGb
  if (pin.ramGb !== undefined) {
    const gpuVal = next.specGroups.flatMap((g) => g.items).find((i) => i.key === "gpu")?.value ?? null;
    const diag = buildMemoryDiagnostic(next, pin.ramGb, gpuVal);

    upsertSpec(
      next,
      {
        key: "ram_gb",
        label: "메모리 (RAM)",
        category: "메모리 · 스토리지",
        value: `${pin.ramGb}GB ${diag.ramStandard} (지정 사양)`,
        rawNumber: pin.ramGb,
        unit: "GB",
        dataKind: "fact",
        lifeTip: diag.fullLine,
        sourceName: "검색 사양 고정",
        sourceUrl: null,
      },
      /메모리|스토리지/i,
      "메모리 · 스토리지"
    );

    const nextCatalog: DeviceOptionCatalog = { ...(next.device.optionCatalog ?? {}) };
    const ramSet = new Set<number>(nextCatalog.ramOptionsGb ?? []);
    ramSet.add(pin.ramGb);
    nextCatalog.ramOptionsGb = Array.from(ramSet).sort((a, b) => a - b);
    nextCatalog.ramSlotType = diag.slotType;
    nextCatalog.ramStandard = diag.ramStandard;
    if (diag.maxRamGb) nextCatalog.maxRamGb = diag.maxRamGb;
    next.device.optionCatalog = nextCatalog;
  }

  // 3. Storage pin -> force-confirm storage_gb
  if (pin.storageGb !== undefined) {
    const disp = pin.storageGb >= 1024 ? `${pin.storageGb / 1024}TB` : `${pin.storageGb}GB`;
    upsertSpec(
      next,
      {
        key: "storage_gb",
        label: "저장공간",
        category: "메모리 · 스토리지",
        value: `${disp} SSD/스토리지 (지정 사양)`,
        rawNumber: pin.storageGb,
        unit: "GB",
        dataKind: "fact",
        lifeTip: `${disp} 저장 구성 기준`,
        sourceName: "검색 사양 고정",
        sourceUrl: null,
      },
      /메모리|스토리지/i,
      "메모리 · 스토리지"
    );

    const nextCatalog: DeviceOptionCatalog = { ...(next.device.optionCatalog ?? {}) };
    const stSet = new Set<number>(nextCatalog.storageOptionsGb ?? []);
    stSet.add(pin.storageGb);
    nextCatalog.storageOptionsGb = Array.from(stSet).sort((a, b) => a - b);
    next.device.optionCatalog = nextCatalog;
  }

  return next;
}
