import {
  sanitizeInstalledRamGb,
  validateHardwareSanity,
  type LiveGeekbenchCompute,
  type LiveGeekbenchCpu,
} from "./geekbench";
import type {
  ChipBenchmarksMap,
  ExtraOptionAxis,
  GpuOption,
  InspectionPoint,
  PanelOption,
  ParametricSelection,
  ProcessorOption,
  StorageCouplingRule,
  SubModelConfig,
  TechDomain,
  UniversalDeviceSpec,
  UniversalHeroMetric,
  UniversalQuantBar,
  UniversalSpace3D,
  UniversalSpecGroup,
  UniversalTrimOption,
} from "./types";
import { DOMAIN_LABELS, SPEC_SCHEMA_VERSION } from "./types";
import { DOMAIN_SLOT_TEMPLATES, getSlotFamilyForDomain, slugifyTech, type DomainSlotFamily } from "./universal";

export interface RawTrimFact {
  id: string;
  label: string;
  cpuName: string;
  cpuCores?: number | null;
  gpuName: string;
  vramGb?: number | null;
  installedRamGb?: number | null;
  storageGb?: number | null;
}

/**
 * Atomic hardware facts extracted from Grounded LLM / official sources.
 * V4.0 supports 2-tier parametric `subModels[]` + multi-dimensional option matrices
 * while remaining 100% compatible with flat atomic single-SKU facts.
 */
export interface RawHardwareFacts {
  slug?: string;
  canonicalName: string;
  shortName?: string;
  brand: string;
  domain: TechDomain;
  categoryLabel?: string;
  releaseYear?: number;
  aliases?: string[];
  relatedModels?: string[];
  trims?: RawTrimFact[];

  /** V4.0 Tier 1+2 Parametric SubModels (physical form factors + internal option axes) */
  subModels?: SubModelConfig[];
  defaultSubModelId?: string;

  // Computing / Mobile / Console silicon & memory facts
  cpuName?: string;
  cpuCores?: number | null;
  gpuName?: string;
  vramGb?: number | null;
  installedRamGb?: number | null;
  storageGb?: number | null;
  ramStandard?: string;
  ramExpandable?: boolean;
  ramSlotsCount?: number;
  maxRamGb?: number | null;

  // Benchmarks (Geekbench 6 unified scale ONLY!)
  gb6Single?: number | null;
  gb6Multi?: number | null;
  gb6Compute?: number | null;

  // Display / Physical / Battery facts
  screenInch?: number | null;
  resolution?: string;
  panelType?: "IPS" | "OLED" | "Mini-LED" | "TN" | "VA" | "LCD" | string;
  refreshHz?: number | null;
  colorGamut?: string;
  brightnessNits?: number | null;
  batteryWh?: number | null;
  batteryMah?: number | null;
  chargerSpec?: string;
  ports?: string[];
  weightKg?: number | null;
  weightG?: number | null;
  tdpW?: number | null;

  // Non-PC domain atomic facts (camera, audio, monitor, wearable, gpu, cpu)
  sensorMp?: number | null;
  sensorType?: string;
  burstFps?: number | null;
  ibisStops?: number | null;
  cipaShots?: number | null;
  videoSpec?: string;
  afSpec?: string;
  batteryHours?: number | null;
  driverMm?: number | null;
  btVersion?: number | null;
  ancDb?: number | null;
  audioCodecs?: string;
  responseMs?: number | null;
  ppiDensity?: number | null;
  waterM?: number | null;
  caseMm?: number | null;
  bandwidthGbps?: number | null;
  boostGhz?: number | null;
  l3CacheMb?: number | null;
  socketSpec?: string;

  sources?: string[];
}

export interface CompileOptions {
  liveCpu?: LiveGeekbenchCpu | null;
  liveCompute?: LiveGeekbenchCompute | null;
  chipBenchmarks?: ChipBenchmarksMap;
}

export interface CompiledSelectionView {
  spec: UniversalDeviceSpec;
  selection: ParametricSelection;
  activeSubModel: SubModelConfig | null;
  activeProcessor: ProcessorOption | null;
  activeGpu: GpuOption | null;
  activePanel: PanelOption | null;
  trimSummaryLabel: string;
  available: {
    subModels: SubModelConfig[];
    processors: ProcessorOption[];
    gpus: GpuOption[];
    ramOptionsGb: number[];
    storageOptionsGb: number[];
    panelOptions: PanelOption[];
    extraAxes: ExtraOptionAxis[];
  };
}

const VALID_DOMAINS = new Set<TechDomain>([
  "mac",
  "laptop",
  "desktop",
  "phone",
  "tablet",
  "umpc",
  "console",
  "camera",
  "audio",
  "monitor",
  "wearable",
  "gpu",
  "cpu",
  "other",
]);

const PRICE_RE =
  /(?:신품|중고|출고가|정가|시세|예상)?\s*(?:약\s*)?(?:\d{1,3}(?:,\d{3})+\s*원|\d+(?:\.\d+)?\s*만\s*원|\$\s*\d{2,5}(?:,\d{3})*)/gi;
const CJK_IDEOGRAPH_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
const UP_TO_RE = /\bup\s*to\s*/gi;

export function cleanAtomicString(raw: unknown, fallback = ""): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .replace(PRICE_RE, "")
    .replace(CJK_IDEOGRAPH_RE, "")
    .replace(UP_TO_RE, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}

function toPosNum(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === "string") {
    const cleaned = raw.replace(UP_TO_RE, "").replace(/,/g, "");
    const m = cleaned.match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

function toSignedNum(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function normalizePanelType(raw: unknown): "IPS" | "OLED" | "Mini-LED" | "TN" | "VA" | "LCD" {
  const s = cleanAtomicString(raw).toLowerCase();
  if (/oled|amoled|poled|qd-oled|woled|tandem/.test(s)) return "OLED";
  if (/mini[\s-]?led|liquid\s*retina\s*xdr/.test(s)) return "Mini-LED";
  if (/\bva\b/.test(s)) return "VA";
  if (/\btn\b/.test(s)) return "TN";
  if (/\bips\b|liquid\s*retina|retina/.test(s)) return "IPS";
  return "IPS";
}

function formatMetricDisplay(num: number, unit: string, spaceBeforeUnit?: boolean): string {
  const isInt = Math.abs(num - Math.round(num)) < 0.001;
  const formatted = isInt
    ? Math.round(num).toLocaleString("ko-KR")
    : unit === "kg"
    ? num.toFixed(2)
    : Number(num.toFixed(2)).toLocaleString("ko-KR");
  if (!unit || unit === "pts") return formatted;
  return `${formatted}${spaceBeforeUnit ? " " : ""}${unit}`;
}

export function formatStorageCompact(gb: number | null | undefined): string {
  if (!gb || gb <= 0) return "512GB";
  if (gb >= 1000 && gb % 1000 === 0) return `${gb / 1000}TB`;
  if (gb === 1024) return "1TB";
  if (gb === 2048) return "2TB";
  if (gb === 4096) return "4TB";
  if (gb === 8192) return "8TB";
  return `${Math.round(gb)}GB`;
}

function formatStorageFull(gb: number | null | undefined): string {
  return `${formatStorageCompact(gb)} NVMe SSD`;
}

function normalizeNumberArray(raw: unknown, min: number, max: number): number[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<number>();
  for (const item of raw) {
    const n = toPosNum(item);
    if (n !== null && n >= min && n <= max) {
      set.add(Math.round(n));
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * Parses and sanitizes an individual SubModelConfig from LLM / API JSON.
 */
function parseSubModelConfig(
  raw: unknown,
  idx: number,
  parent: {
    canonicalName: string;
    brand: string;
    domain: TechDomain;
    releaseYear: number;
  }
): SubModelConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const label = cleanAtomicString(o.label);
  const fullName = cleanAtomicString(o.fullName ?? o.canonicalName, label || parent.canonicalName);
  if (!fullName) return null;

  const id = slugifyTech(cleanAtomicString(o.id, label || `sub-${idx + 1}`));
  const shortName = cleanAtomicString(o.shortName, fullName).slice(0, 32);
  const releaseYear = toPosNum(o.releaseYear) ?? parent.releaseYear;
  const isAppleMac =
    parent.domain === "mac" || (/apple/i.test(parent.brand) && /mac/i.test(fullName));

  // Parse GPUs first so processor.gpuIds can strictly validate against them
  const rawGpus = Array.isArray(o.gpus) ? o.gpus : [];
  const gpus: GpuOption[] = rawGpus
    .map((g, gIdx): GpuOption | null => {
      if (!g || typeof g !== "object") return null;
      const go = g as Record<string, unknown>;
      const gpuName = cleanAtomicString(go.gpuName ?? go.label);
      if (!gpuName) return null;
      const gid = slugifyTech(cleanAtomicString(go.id, `gpu-${gIdx + 1}`));
      const glabel = cleanAtomicString(go.label, gpuName);
      const vramGb = toPosNum(go.vramGb);
      const weightDeltaKg = Math.max(-0.5, Math.min(0.6, toSignedNum(go.weightDeltaKg)));
      return {
        id: gid,
        label: glabel,
        gpuName,
        vramGb,
        weightDeltaKg: weightDeltaKg || undefined,
      };
    })
    .filter((g): g is GpuOption => Boolean(g));

  const validGpuIds = new Set(gpus.map((g) => g.id));
  const subRamOptions = normalizeNumberArray(o.ramOptionsGb, 4, 512);
  const subStorageOptions = normalizeNumberArray(o.storageOptionsGb, 64, 16384);

  const rawProcs = Array.isArray(o.processors) ? o.processors : [];
  const processors: ProcessorOption[] = rawProcs
    .map((p, pIdx): ProcessorOption | null => {
      if (!p || typeof p !== "object") return null;
      const po = p as Record<string, unknown>;
      const cpuName = cleanAtomicString(po.cpuName ?? po.label);
      if (!cpuName) return null;
      const pid = slugifyTech(cleanAtomicString(po.id, `cpu-${pIdx + 1}`));
      const plabel = cleanAtomicString(po.label, cpuName);
      const cpuCores = toPosNum(po.cpuCores);

      const rawGpuIds = Array.isArray(po.gpuIds)
        ? po.gpuIds.map((x) => slugifyTech(cleanAtomicString(x))).filter((x) => validGpuIds.has(x))
        : [];
      const gpuIds = rawGpuIds.length > 0 ? rawGpuIds : gpus.map((g) => g.id);

      const procRams = normalizeNumberArray(po.ramOptionsGb, 4, 512);
      const ramOptionsGb =
        procRams.length > 0 ? procRams : subRamOptions.length > 0 ? subRamOptions : [16];
      const procStorages = normalizeNumberArray(po.storageOptionsGb, 64, 16384);
      const ramBandwidthGbps = toPosNum(po.ramBandwidthGbps);
      const weightDeltaKg = Math.max(-0.5, Math.min(0.6, toSignedNum(po.weightDeltaKg)));

      return {
        id: pid,
        label: plabel,
        cpuName,
        cpuCores,
        gpuIds,
        ramOptionsGb,
        storageOptionsGb: procStorages.length > 0 ? procStorages : undefined,
        ramBandwidthGbps,
        weightDeltaKg: weightDeltaKg || undefined,
      };
    })
    .filter((p): p is ProcessorOption => Boolean(p));

  const rawPanels = Array.isArray(o.panelOptions) ? o.panelOptions : [];
  const panelOptions: PanelOption[] = rawPanels
    .map((pn, pIdx): PanelOption | null => {
      if (!pn || typeof pn !== "object") return null;
      const pno = pn as Record<string, unknown>;
      const screenInch = toPosNum(pno.screenInch) ?? toPosNum(o.screenInch) ?? 14;
      const resolution = cleanAtomicString(pno.resolution ?? o.resolution, "1920×1200");
      const panelType = normalizePanelType(pno.panelType ?? o.panelType);
      const refreshHz = toPosNum(pno.refreshHz) ?? toPosNum(o.refreshHz) ?? 60;
      const colorGamut = cleanAtomicString(pno.colorGamut ?? o.colorGamut, "sRGB 100%");
      const brightnessNits = toPosNum(pno.brightnessNits) ?? toPosNum(o.brightnessNits) ?? 400;
      const plabel = cleanAtomicString(
        pno.label,
        `${screenInch}형 ${panelType} (${Math.round(brightnessNits)} nits, ${Math.round(refreshHz)}Hz)`
      );
      return {
        id: slugifyTech(cleanAtomicString(pno.id, `panel-${pIdx + 1}`)),
        label: plabel,
        screenInch,
        resolution,
        panelType,
        refreshHz: Math.round(refreshHz),
        colorGamut,
        brightnessNits: Math.round(brightnessNits),
      };
    })
    .filter((p): p is PanelOption => Boolean(p));

  const rawExtraAxes = Array.isArray(o.extraAxes) ? o.extraAxes : [];
  const extraAxes: ExtraOptionAxis[] = rawExtraAxes
    .map((ax, aIdx): ExtraOptionAxis | null => {
      if (!ax || typeof ax !== "object") return null;
      const axo = ax as Record<string, unknown>;
      const axLabel = cleanAtomicString(axo.label);
      const opts = Array.isArray(axo.options)
        ? axo.options
            .map((item, iIdx) => {
              if (!item || typeof item !== "object") {
                if (typeof item === "string" && cleanAtomicString(item)) {
                  return { id: slugifyTech(cleanAtomicString(item) || `opt-${iIdx + 1}`), label: cleanAtomicString(item) };
                }
                return null;
              }
              const io = item as Record<string, unknown>;
              const ilabel = cleanAtomicString(io.label);
              if (!ilabel) return null;
              const weightDeltaG = toSignedNum(io.weightDeltaG);
              const specNote = cleanAtomicString(io.specNote);
              return {
                id: slugifyTech(cleanAtomicString(io.id, `opt-${iIdx + 1}`)),
                label: ilabel,
                weightDeltaG: weightDeltaG || undefined,
                specNote: specNote || undefined,
              };
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x))
        : [];
      if (!axLabel || opts.length < 2) return null;
      return {
        id: slugifyTech(cleanAtomicString(axo.id, `axis-${aIdx + 1}`)),
        label: axLabel,
        options: opts,
      };
    })
    .filter((a): a is ExtraOptionAxis => Boolean(a));

  const rawCoupling = Array.isArray(o.storageCoupling) ? o.storageCoupling : [];
  const storageCoupling: StorageCouplingRule[] = rawCoupling
    .map((r): StorageCouplingRule | null => {
      if (!r || typeof r !== "object") return null;
      const ro = r as Record<string, unknown>;
      const minStorageGb = toPosNum(ro.minStorageGb);
      if (!minStorageGb) return null;
      const ramGb = toPosNum(ro.ramGb) ?? undefined;
      const processorId = cleanAtomicString(ro.processorId)
        ? slugifyTech(cleanAtomicString(ro.processorId))
        : undefined;
      return { minStorageGb: Math.round(minStorageGb), ramGb, processorId };
    })
    .filter((r): r is StorageCouplingRule => Boolean(r));

  const ports = Array.isArray(o.ports)
    ? o.ports.map((p) => cleanAtomicString(p)).filter(Boolean)
    : typeof o.ports === "string"
    ? cleanAtomicString(o.ports)
        .split(/[·,]/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  const ramExpandable =
    typeof o.ramExpandable === "boolean" ? o.ramExpandable : isAppleMac ? false : false;
  const maxRamFromProcs = processors.flatMap((p) => p.ramOptionsGb);
  const allRam = Array.from(new Set([...subRamOptions, ...maxRamFromProcs])).sort((a, b) => a - b);
  const maxRamGb =
    toPosNum(o.maxRamGb) ?? (allRam.length > 0 ? allRam[allRam.length - 1] : 16);

  return {
    id,
    label: label || fullName,
    fullName,
    shortName,
    releaseYear: Math.round(releaseYear),
    screenInch: toPosNum(o.screenInch) ?? panelOptions[0]?.screenInch ?? null,
    resolution: cleanAtomicString(o.resolution) || panelOptions[0]?.resolution || "",
    panelType: o.panelType ? normalizePanelType(o.panelType) : panelOptions[0]?.panelType,
    refreshHz: toPosNum(o.refreshHz) ?? panelOptions[0]?.refreshHz ?? null,
    colorGamut: cleanAtomicString(o.colorGamut) || panelOptions[0]?.colorGamut || "",
    brightnessNits: toPosNum(o.brightnessNits) ?? panelOptions[0]?.brightnessNits ?? null,
    batteryWh: toPosNum(o.batteryWh),
    batteryMah: toPosNum(o.batteryMah),
    chargerSpec: cleanAtomicString(o.chargerSpec),
    ports,
    weightKg: toPosNum(o.weightKg),
    weightG: toPosNum(o.weightG),
    tdpW: toPosNum(o.tdpW),
    ramStandard: cleanAtomicString(o.ramStandard, isAppleMac ? "통합 메모리" : "DDR5"),
    ramExpandable,
    ramSlotsCount:
      typeof o.ramSlotsCount === "number" && Number.isFinite(o.ramSlotsCount)
        ? Math.max(0, Math.min(4, Math.round(o.ramSlotsCount)))
        : ramExpandable
        ? 2
        : 0,
    maxRamGb: Math.round(maxRamGb),
    processors,
    gpus,
    ramOptionsGb: allRam.length > 0 ? allRam : [16],
    storageOptionsGb: subStorageOptions.length > 0 ? subStorageOptions : [256, 512, 1024],
    panelOptions: panelOptions.length > 0 ? panelOptions : undefined,
    extraAxes: extraAxes.length > 0 ? extraAxes : undefined,
    storageCoupling: storageCoupling.length > 0 ? storageCoupling : undefined,
  };
}

/**
 * V4.1 Compact Variant Expander:
 * Converts ultra-lightweight LLM `variants[]` (<500 tokens total!) into full
 * 2-tier `SubModelConfig` with deterministic CPU -> GPU -> RAM dependent linking.
 */
function inferAppleBandwidthGbps(cpuName: string): number | null {
  const s = cpuName.toLowerCase();
  if (/\bm4\s*max\b/.test(s)) return 546;
  if (/\bm4\s*pro\b/.test(s)) return 273;
  if (/\bm4\b/.test(s)) return 120;
  if (/\bm3\s*max\b/.test(s)) return 400;
  if (/\bm3\s*pro\b/.test(s)) return 150;
  if (/\bm3\b/.test(s)) return 100;
  if (/\bm2\s*ultra\b/.test(s)) return 800;
  if (/\bm2\s*max\b/.test(s)) return 400;
  if (/\bm2\s*pro\b/.test(s)) return 200;
  if (/\bm2\b/.test(s)) return 100;
  if (/\bm1\s*max\b/.test(s)) return 400;
  if (/\bm1\s*pro\b/.test(s)) return 200;
  if (/\bm1\b/.test(s)) return 68;
  return null;
}

function inferAppleTier(text: string): "max" | "pro" | "base" | null {
  const s = text.toLowerCase();
  if (/\bm[1-5]\s*max\b/.test(s)) return "max";
  if (/\bm[1-5]\s*pro\b/.test(s)) return "pro";
  if (/\bm[1-5]\b/.test(s)) return "base";
  return null;
}

function inferGpuCoreCount(label: string): number | null {
  const m = label.match(/(\d{1,2})\s*(?:코어|core|-core)/i);
  return m ? Number(m[1]) : null;
}

function expandCompactVariantToSubModel(
  raw: unknown,
  idx: number,
  parent: { canonicalName: string; brand: string; domain: TechDomain; releaseYear: number }
): SubModelConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const name = cleanAtomicString(o.name ?? o.label);
  if (!name) return null;

  const fullName = cleanAtomicString(o.fullName, name.includes(parent.brand) ? name : `${parent.canonicalName} ${name}`.replace(/\s+/g, " ").trim());
  const shortName = cleanAtomicString(o.shortName, name).slice(0, 32);
  const id = slugifyTech(cleanAtomicString(o.id, `${name}-${idx + 1}`));
  const releaseYear = Math.round(toPosNum(o.releaseYear) ?? parent.releaseYear);
  const isAppleMac = parent.domain === "mac" || (/apple/i.test(parent.brand) && /mac/i.test(fullName));
  const isComputing =
    parent.domain === "mac" ||
    parent.domain === "laptop" ||
    parent.domain === "desktop" ||
    parent.domain === "phone" ||
    parent.domain === "tablet" ||
    parent.domain === "umpc" ||
    parent.domain === "console";

  const baseCpu = cleanAtomicString(o.baseCpu);
  const cpuStrings = Array.isArray(o.cpuOptions)
    ? o.cpuOptions.map((c) => cleanAtomicString(c)).filter(Boolean)
    : baseCpu
    ? [baseCpu]
    : [];
  const gpuStrings = Array.isArray(o.gpuOptions)
    ? o.gpuOptions.map((g) => cleanAtomicString(g)).filter(Boolean)
    : [];
  const ramPool = normalizeNumberArray(o.ramOptionsGb, 4, 512);
  const storagePool = normalizeNumberArray(o.storageOptionsGb, 64, 16384);

  const gpus: GpuOption[] = gpuStrings.map((gs, gIdx) => {
    const vramM = gs.match(/(\d{1,2})\s*GB/i);
    const vramGb = vramM ? Number(vramM[1]) : null;
    const isCoreOnly = /^\d{1,2}\s*(?:코어|core)\s*gpu$/i.test(gs);
    const coreCnt = inferGpuCoreCount(gs);
    // Attach Apple Silicon family to core-only GPU labels so Geekbench Metal lookup matches the exact tier!
    let gpuName = gs.replace(/\(\s*\d+\s*GB[^)]*\)/gi, "").trim();
    if (isAppleMac && isCoreOnly && cpuStrings.length > 0) {
      const matchedCpu =
        (coreCnt && coreCnt >= 28
          ? cpuStrings.find((c) => /max/i.test(c))
          : coreCnt && coreCnt >= 14
          ? cpuStrings.find((c) => /pro/i.test(c))
          : cpuStrings[0]) ?? cpuStrings[0];
      gpuName = matchedCpu.replace(/\([^)]*\)/g, "").trim();
    }
    return {
      id: slugifyTech(`${id}-gpu-${gIdx + 1}-${gs}`),
      label: gs,
      gpuName: gpuName || gs,
      vramGb,
    };
  });

  const processors: ProcessorOption[] = cpuStrings.map((cs, pIdx) => {
    const coreM = cs.match(/(\d{1,2})\s*(?:코어|core)/i);
    const cpuCores = coreM ? Number(coreM[1]) : null;
    const cpuName = cs.replace(/\([^)]*\)/g, "").trim();
    const appleTier = inferAppleTier(cpuName);
    const bw = inferAppleBandwidthGbps(cpuName);

    // Deterministically link strictly valid GPUs & RAMs for THIS processor!
    let gpuIds = gpus.map((g) => g.id);
    let procRams = ramPool.length > 0 ? [...ramPool] : [16];

    if (appleTier === "max") {
      const maxGpus = gpus.filter((g) => {
        const c = inferGpuCoreCount(g.label);
        return /max/i.test(g.gpuName) || (c !== null && c >= 28);
      });
      if (maxGpus.length > 0) gpuIds = maxGpus.map((g) => g.id);
      const maxRams = procRams.filter((r) => r >= 32);
      if (maxRams.length > 0) procRams = maxRams;
    } else if (appleTier === "pro") {
      const proGpus = gpus.filter((g) => {
        const c = inferGpuCoreCount(g.label);
        return /pro/i.test(g.gpuName) || (c !== null && c >= 14 && c < 28);
      });
      if (proGpus.length > 0) gpuIds = proGpus.map((g) => g.id);
      const proRams = procRams.filter((r) => r >= 16 && r <= 48);
      if (proRams.length > 0) procRams = proRams;
    } else if (appleTier === "base") {
      const baseGpus = gpus.filter((g) => {
        const c = inferGpuCoreCount(g.label);
        return !/pro|max/i.test(g.gpuName) || (c !== null && c <= 12);
      });
      if (baseGpus.length > 0) gpuIds = baseGpus.map((g) => g.id);
      const baseRams = procRams.filter((r) => r <= 32);
      if (baseRams.length > 0) procRams = baseRams;
    } else if (/ultra\s*9|i9|ryzen\s*9/i.test(cpuName)) {
      const highRams = procRams.filter((r) => r >= 32);
      if (highRams.length > 0) procRams = highRams;
    }

    return {
      id: slugifyTech(`${id}-cpu-${pIdx + 1}-${cs}`),
      label: cs,
      cpuName,
      cpuCores,
      gpuIds,
      ramOptionsGb: procRams,
      ramBandwidthGbps: bw,
      weightDeltaKg: appleTier === "max" && /14|16/.test(fullName) ? 0.03 : undefined,
    };
  });

  const rawPanels = Array.isArray(o.panelOptions) ? o.panelOptions : [];
  const panelOptions: PanelOption[] = rawPanels
    .map((pn, pIdx): PanelOption | null => {
      if (!pn || typeof pn !== "object") return null;
      const pno = pn as Record<string, unknown>;
      const nits = toPosNum(pno.nits ?? pno.brightnessNits) ?? toPosNum(o.nits ?? o.brightnessNits) ?? 400;
      const screenInch = toPosNum(pno.screenInch) ?? toPosNum(o.screenInch) ?? 16;
      const panelType = normalizePanelType(pno.panelType ?? o.panelType);
      const refreshHz = Math.round(toPosNum(pno.refreshHz) ?? toPosNum(o.refreshHz) ?? 60);
      const resolution = cleanAtomicString(pno.resolution ?? o.resolution, "1920×1200");
      const colorGamut = cleanAtomicString(pno.colorGamut ?? o.colorGamut, "sRGB 100%");
      const label = cleanAtomicString(pno.label, `${screenInch}형 ${panelType} (${Math.round(nits)} nits, ${refreshHz}Hz)`);
      return {
        id: slugifyTech(`${id}-panel-${pIdx + 1}`),
        label,
        screenInch,
        resolution,
        panelType,
        refreshHz,
        colorGamut,
        brightnessNits: Math.round(nits),
      };
    })
    .filter((p): p is PanelOption => Boolean(p));

  const rawExtra = Array.isArray(o.extraAxes) ? o.extraAxes : [];
  const extraAxes: ExtraOptionAxis[] = rawExtra
    .map((ax, aIdx): ExtraOptionAxis | null => {
      if (!ax || typeof ax !== "object") return null;
      const axo = ax as Record<string, unknown>;
      const axLabel = cleanAtomicString(axo.label);
      const opts = Array.isArray(axo.options)
        ? axo.options
            .map((item, iIdx) => {
              const s = typeof item === "string" ? cleanAtomicString(item) : cleanAtomicString((item as Record<string, unknown>)?.label);
              return s ? { id: slugifyTech(`opt-${iIdx + 1}-${s}`), label: s } : null;
            })
            .filter((x): x is { id: string; label: string } => Boolean(x))
        : [];
      if (!axLabel || opts.length < 2) return null;
      return { id: slugifyTech(`ax-${aIdx + 1}-${axLabel}`), label: axLabel, options: opts };
    })
    .filter((a): a is ExtraOptionAxis => Boolean(a));

  const ports = cleanAtomicString(o.portsSummary ?? o.ports)
    .split(/[·,]/)
    .map((p) => p.trim())
    .filter(Boolean);

  const ramExpandable = typeof o.ramExpandable === "boolean" ? o.ramExpandable : !isAppleMac && parent.domain === "laptop";
  const maxRamGb =
    toPosNum(o.maxRamGb) ?? (ramPool.length > 0 ? ramPool[ramPool.length - 1] : 16);

  return {
    id,
    label: name,
    fullName,
    shortName,
    releaseYear,
    screenInch: toPosNum(o.screenInch) ?? panelOptions[0]?.screenInch ?? null,
    resolution: cleanAtomicString(o.resolution) || panelOptions[0]?.resolution || "",
    panelType: o.panelType ? normalizePanelType(o.panelType) : panelOptions[0]?.panelType,
    refreshHz: toPosNum(o.refreshHz) ?? panelOptions[0]?.refreshHz ?? null,
    colorGamut: cleanAtomicString(o.colorGamut) || panelOptions[0]?.colorGamut || "DCI-P3",
    brightnessNits: toPosNum(o.nits ?? o.brightnessNits) ?? panelOptions[0]?.brightnessNits ?? null,
    batteryWh: toPosNum(o.batteryWh),
    batteryMah: toPosNum(o.batteryMah),
    chargerSpec: cleanAtomicString(o.chargerSpec),
    ports,
    weightKg: toPosNum(o.weightKg),
    weightG: toPosNum(o.weightG),
    ramStandard: cleanAtomicString(o.ramStandard, isAppleMac ? "통합 메모리" : "DDR5-5600"),
    ramExpandable,
    ramSlotsCount: ramExpandable ? 2 : 0,
    maxRamGb: Math.round(maxRamGb),
    processors: isComputing ? processors : [],
    gpus: isComputing ? gpus : [],
    ramOptionsGb: isComputing ? (ramPool.length > 0 ? ramPool : [16]) : [],
    storageOptionsGb: isComputing ? (storagePool.length > 0 ? storagePool : [256, 512, 1024]) : [],
    panelOptions: panelOptions.length > 0 ? panelOptions : undefined,
    extraAxes: extraAxes.length > 0 ? extraAxes : undefined,
  };
}

/**
 * Extracts normalized `RawHardwareFacts` (supporting BOTH V4.1 compact `variants[]` AND full `subModels[]`) from raw JSON.
 */
export function extractRawHardwareFacts(raw: unknown): RawHardwareFacts | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const canonicalName = cleanAtomicString(o.canonicalName);
  const brand = cleanAtomicString(o.brand);
  if (!canonicalName || canonicalName.length < 2 || !brand) return null;

  const rawDom = cleanAtomicString(o.domain, "other").toLowerCase() as TechDomain;
  const domain: TechDomain = VALID_DOMAINS.has(rawDom) ? rawDom : "other";
  const releaseYear = Math.round(toPosNum(o.releaseYear) ?? 2024);

  const metrics =
    o.metrics && typeof o.metrics === "object" && !Array.isArray(o.metrics)
      ? (o.metrics as Record<string, unknown>)
      : {};
  const specs =
    o.specs && typeof o.specs === "object" && !Array.isArray(o.specs)
      ? (o.specs as Record<string, unknown>)
      : {};

  // Parse V4.0 full `subModels[]` OR V4.1 ultra-compact `variants[]`
  const rawSubModels = Array.isArray(o.subModels) ? o.subModels : [];
  const rawVariants = Array.isArray(o.variants) ? o.variants : [];
  const subModels: SubModelConfig[] =
    rawSubModels.length > 0
      ? rawSubModels
          .slice(0, 4)
          .map((sm, idx) =>
            parseSubModelConfig(sm, idx, { canonicalName, brand, domain, releaseYear })
          )
          .filter((sm): sm is SubModelConfig => Boolean(sm))
      : rawVariants
          .slice(0, 4)
          .map((v, idx) =>
            expandCompactVariantToSubModel(v, idx, { canonicalName, brand, domain, releaseYear })
          )
          .filter((sm): sm is SubModelConfig => Boolean(sm));

  const firstSub = subModels[0];
  const firstProc = firstSub?.processors[0];
  const firstGpu =
    firstSub?.gpus.find((g) => firstProc?.gpuIds.includes(g.id)) ?? firstSub?.gpus[0];

  const rawTrims = Array.isArray(o.trims) ? o.trims : [];
  const trims: RawTrimFact[] = rawTrims
    .map((item, idx): RawTrimFact | null => {
      if (!item || typeof item !== "object") {
        if (typeof item === "string" && cleanAtomicString(item)) {
          return {
            id: `trim-${idx + 1}`,
            label: cleanAtomicString(item),
            cpuName: cleanAtomicString(o.cpuName ?? firstProc?.cpuName ?? specs.processor),
            gpuName: cleanAtomicString(o.gpuName ?? firstGpu?.gpuName ?? specs.graphics),
            installedRamGb: sanitizeInstalledRamGb(o.installedRamGb ?? firstSub?.ramOptionsGb[0], 16),
            storageGb: toPosNum(o.storageGb) ?? firstSub?.storageOptionsGb[0] ?? 512,
          };
        }
        return null;
      }
      const to = item as Record<string, unknown>;
      const cpuName = cleanAtomicString(to.cpuName ?? o.cpuName ?? firstProc?.cpuName ?? specs.processor);
      const gpuName = cleanAtomicString(to.gpuName ?? o.gpuName ?? firstGpu?.gpuName ?? specs.graphics);
      const installedRamGb = sanitizeInstalledRamGb(
        to.installedRamGb ?? to.ramGb ?? o.installedRamGb ?? firstSub?.ramOptionsGb[0],
        16
      );
      const storageGb = toPosNum(to.storageGb ?? o.storageGb) ?? firstSub?.storageOptionsGb[0] ?? 512;
      const vramGb = toPosNum(to.vramGb ?? o.vramGb ?? firstGpu?.vramGb);
      const cpuCores = toPosNum(to.cpuCores ?? o.cpuCores ?? firstProc?.cpuCores);
      const rawLabel = cleanAtomicString(to.label);
      const label =
        rawLabel ||
        [cpuName || canonicalName, `${installedRamGb}GB`, formatStorageCompact(storageGb)]
          .filter(Boolean)
          .join(" · ");

      return {
        id: slugifyTech(cleanAtomicString(to.id, `trim-${idx + 1}`)),
        label,
        cpuName,
        cpuCores,
        gpuName,
        vramGb,
        installedRamGb,
        storageGb,
      };
    })
    .filter((t): t is RawTrimFact => Boolean(t));

  const primaryTrim = trims[0];
  const cpuName = cleanAtomicString(firstProc?.cpuName ?? o.cpuName ?? primaryTrim?.cpuName ?? specs.processor);
  const gpuName = cleanAtomicString(firstGpu?.gpuName ?? o.gpuName ?? primaryTrim?.gpuName ?? specs.graphics);
  const installedRamGb = sanitizeInstalledRamGb(
    firstProc?.ramOptionsGb[0] ?? primaryTrim?.installedRamGb ?? o.installedRamGb ?? metrics.ram_gb,
    domain === "phone" ? 8 : 16
  );

  const isAppleMac = domain === "mac" || (/apple/i.test(brand) && /mac/i.test(canonicalName));
  const ramExpandable =
    typeof firstSub?.ramExpandable === "boolean"
      ? firstSub.ramExpandable
      : typeof o.ramExpandable === "boolean"
      ? o.ramExpandable
      : isAppleMac
      ? false
      : /\bsodimm\b|슬롯|확장\s*가능|replaceable/i.test(
          `${cleanAtomicString(o.ramStandard)} ${cleanAtomicString(specs.memory_storage)}`
        );

  const ramSlotsCount =
    firstSub?.ramSlotsCount ??
    (typeof o.ramSlotsCount === "number" && Number.isFinite(o.ramSlotsCount)
      ? Math.max(0, Math.min(4, Math.round(o.ramSlotsCount)))
      : ramExpandable
      ? 2
      : 0);

  const maxRamGb =
    firstSub?.maxRamGb ??
    toPosNum(o.maxRamGb) ??
    (ramExpandable ? Math.max(installedRamGb * 2, 64) : installedRamGb);

  const portsRaw =
    firstSub?.ports && firstSub.ports.length > 0
      ? firstSub.ports
      : Array.isArray(o.ports)
      ? o.ports.map((p) => cleanAtomicString(p)).filter(Boolean)
      : typeof o.ports === "string"
      ? cleanAtomicString(o.ports)
          .split(/[·,]/)
          .map((p) => p.trim())
          .filter(Boolean)
      : typeof specs.ports_wireless === "string"
      ? cleanAtomicString(specs.ports_wireless)
          .split(/[·,]/)
          .map((p) => p.trim())
          .filter(Boolean)
      : [];

  return {
    slug: cleanAtomicString(o.slug) || slugifyTech(canonicalName),
    canonicalName,
    shortName: cleanAtomicString(o.shortName, canonicalName).slice(0, 32),
    brand,
    domain,
    categoryLabel: cleanAtomicString(o.categoryLabel, DOMAIN_LABELS[domain]),
    releaseYear,
    aliases: Array.isArray(o.aliases) ? o.aliases.map((a) => cleanAtomicString(a)).filter(Boolean).slice(0, 10) : [],
    relatedModels: Array.isArray(o.relatedModels)
      ? Array.from(
          new Set(
            o.relatedModels
              .map((r) => cleanAtomicString(r))
              .filter((r) => r.length >= 2 && r.toLowerCase() !== canonicalName.toLowerCase())
          )
        ).slice(0, 5)
      : [],
    trims,
    subModels: subModels.length > 0 ? subModels : undefined,
    defaultSubModelId: cleanAtomicString(o.defaultSubModelId)
      ? slugifyTech(cleanAtomicString(o.defaultSubModelId))
      : typeof o.defaultVariantIdx === "number" && subModels[Math.round(o.defaultVariantIdx)]
      ? subModels[Math.round(o.defaultVariantIdx)].id
      : undefined,
    cpuName,
    cpuCores: firstProc?.cpuCores ?? toPosNum(o.cpuCores ?? primaryTrim?.cpuCores),
    gpuName,
    vramGb: firstGpu?.vramGb ?? toPosNum(o.vramGb ?? primaryTrim?.vramGb ?? metrics.vram_gb),
    installedRamGb,
    storageGb: firstSub?.storageOptionsGb[0] ?? toPosNum(o.storageGb ?? primaryTrim?.storageGb) ?? 512,
    ramStandard: firstSub?.ramStandard ?? cleanAtomicString(o.ramStandard, isAppleMac ? "통합 메모리" : "DDR5"),
    ramExpandable,
    ramSlotsCount,
    maxRamGb,
    gb6Single: toPosNum(o.gb6Single ?? metrics.gb6_single),
    gb6Multi: toPosNum(o.gb6Multi ?? metrics.gb6_multi ?? metrics.cb_r23_multi),
    gb6Compute: toPosNum(o.gb6Compute ?? metrics.gb6_compute ?? metrics.gpu_compute ?? metrics.opencl_score),
    screenInch: firstSub?.screenInch ?? toPosNum(o.screenInch ?? metrics.screen_inch),
    resolution: firstSub?.resolution || cleanAtomicString(o.resolution),
    panelType: firstSub?.panelType ?? normalizePanelType(o.panelType ?? specs.display_panel),
    refreshHz: firstSub?.refreshHz ?? toPosNum(o.refreshHz ?? metrics.refresh_hz),
    colorGamut: firstSub?.colorGamut || cleanAtomicString(o.colorGamut),
    brightnessNits: firstSub?.brightnessNits ?? toPosNum(o.brightnessNits ?? metrics.brightness_nits),
    batteryWh: firstSub?.batteryWh ?? toPosNum(o.batteryWh ?? metrics.battery_wh),
    batteryMah: firstSub?.batteryMah ?? toPosNum(o.batteryMah ?? metrics.battery_mah),
    chargerSpec: firstSub?.chargerSpec || cleanAtomicString(o.chargerSpec),
    ports: portsRaw,
    weightKg: firstSub?.weightKg ?? toPosNum(o.weightKg ?? metrics.weight_kg),
    weightG: firstSub?.weightG ?? toPosNum(o.weightG ?? metrics.weight_g),
    tdpW: firstSub?.tdpW ?? toPosNum(o.tdpW ?? metrics.tdp_w),
    sensorMp: toPosNum(o.sensorMp ?? metrics.sensor_mp),
    sensorType: cleanAtomicString(o.sensorType),
    burstFps: toPosNum(o.burstFps ?? metrics.burst_fps),
    ibisStops: toPosNum(o.ibisStops ?? metrics.ibis_stops),
    cipaShots: toPosNum(o.cipaShots ?? metrics.cipa_shots),
    videoSpec: cleanAtomicString(o.videoSpec),
    afSpec: cleanAtomicString(o.afSpec),
    batteryHours: toPosNum(o.batteryHours ?? metrics.battery_hours),
    driverMm: toPosNum(o.driverMm ?? metrics.driver_mm),
    btVersion: toPosNum(o.btVersion ?? metrics.bt_version),
    ancDb: toPosNum(o.ancDb ?? metrics.anc_db),
    audioCodecs: cleanAtomicString(o.audioCodecs),
    responseMs: toPosNum(o.responseMs ?? metrics.response_ms),
    ppiDensity: toPosNum(o.ppiDensity ?? metrics.ppi_density),
    waterM: toPosNum(o.waterM ?? metrics.water_m),
    caseMm: toPosNum(o.caseMm ?? metrics.case_mm),
    bandwidthGbps: toPosNum(o.bandwidthGbps ?? metrics.bandwidth_gbps),
    boostGhz: toPosNum(o.boostGhz ?? metrics.boost_ghz),
    l3CacheMb: toPosNum(o.l3CacheMb ?? metrics.l3_cache_mb),
    socketSpec: cleanAtomicString(o.socketSpec),
    sources: Array.isArray(o.sources) ? o.sources.map((s) => cleanAtomicString(s)).filter(Boolean).slice(0, 5) : [],
  };
}

/**
 * 100% Deterministic Hardware Inspection Checkpoints — ZERO LLM marketing slogans!
 */
export function compileDeterministicCheckpoints(
  family: DomainSlotFamily,
  facts: {
    panelType?: string;
    ramExpandable?: boolean;
    ramStandard?: string;
    ramSlotsCount?: number;
    maxRamGb?: number | null;
    chargerSpec?: string;
    ports?: string[];
    tdpW?: number | null;
    batteryMah?: number | null;
    sensorMp?: number | null;
    ibisStops?: number | null;
    ancDb?: number | null;
    batteryHours?: number | null;
    btVersion?: number | null;
    refreshHz?: number | null;
    vramGb?: number | null;
    socketSpec?: string;
  },
  sane: { installedRamGb: number; batteryWh: number }
): InspectionPoint[] {
  const panel = normalizePanelType(facts.panelType);
  const panelCheck: InspectionPoint =
    panel === "OLED"
      ? {
          id: "cp-panel",
          label: "패널 검수",
          value: "OLED 번인(잔상) · 한지 현상 · 녹조 점검",
          detail: "흰색·저휘도 회색 단색 화면으로 상단 바 잔상과 화면 균일도를 반드시 확인하세요.",
          tone: "caution",
        }
      : panel === "Mini-LED"
      ? {
          id: "cp-panel",
          label: "패널 검수",
          value: "Mini-LED 블루밍 · 로컬 디밍 균일도 · 불량화소 점검",
          detail: "어두운 배경의 흰색 커서 이동 시 과도한 빛 번짐(블루밍) 및 코팅 손상 유무를 확인하세요.",
          tone: "neutral",
        }
      : {
          id: "cp-panel",
          label: "패널 검수",
          value: "모서리 빛샘 · 화이트스팟 · 불량화소 점검",
          detail: `${panel} 패널 특성상 검정 화면 빛샘과 흰 화면 압박 백점·데드픽셀 유무를 확인하세요.`,
          tone: "neutral",
        };

  if (family === "computing_portable") {
    const ramMax = Math.max(sane.installedRamGb, facts.maxRamGb ?? sane.installedRamGb);
    const ramCheck: InspectionPoint = facts.ramExpandable
      ? {
          id: "cp-ram",
          label: "메모리 확장성",
          value: `SODIMM 슬롯 자가 증설 가능 (최대 ${ramMax}GB)`,
          detail: `선택 구성 ${sane.installedRamGb}GB (${facts.ramStandard || "DDR5"}) · ${facts.ramSlotsCount || 2}슬롯 교체·증설 지원`,
          tone: "positive",
        }
      : {
          id: "cp-ram",
          label: "메모리 확장성",
          value: "온보드 고정 메모리 — 출고 후 용량 증설 불가",
          detail: `선택 구성 ${sane.installedRamGb}GB (${facts.ramStandard || "통합 메모리"}) 고정 구조이므로 구매 전 용량 확인이 필수입니다.`,
          tone: "caution",
        };

    const chargerLabel = facts.chargerSpec || "USB-C PD";
    const batCheck: InspectionPoint = {
      id: "cp-battery-port",
      label: "배터리 · 포트 점검",
      value: `${sane.batteryWh}Wh 배터리 효율(85% 이상 권장) 및 ${chargerLabel} 충전 단자 유격 확인`,
      detail: "설계 용량 대비 잔여 배터리 효율, 사이클 수 및 USB-C/Thunderbolt 포트 인식 상태를 확인하세요.",
      tone: "neutral",
    };

    return [panelCheck, ramCheck, batCheck];
  }

  if (family === "desktop") {
    const ramMax = Math.max(sane.installedRamGb, facts.maxRamGb ?? sane.installedRamGb);
    return [
      {
        id: "cp-ram",
        label: "메모리 확장성",
        value: facts.ramExpandable
          ? `DIMM 슬롯 자가 증설 가능 (최대 ${ramMax}GB)`
          : "온보드 고정 메모리 — 출고 후 용량 증설 불가",
        detail: `선택 구성 ${sane.installedRamGb}GB (${facts.ramStandard || "DDR5"}) 기준 메모리 정상 인식 여부를 확인하세요.`,
        tone: facts.ramExpandable ? "positive" : "caution",
      },
      {
        id: "cp-thermal",
        label: "냉각 · 팬 소음",
        value: `최대 ${Math.round(facts.tdpW ?? 120)}W 부하 시 쿨링팬 베어링 소음 및 쓰로틀링 점검`,
        detail: "고부하 테스트 중 이상 고주파나 급격한 클럭 저하가 없는지 확인하세요.",
        tone: "neutral",
      },
      {
        id: "cp-ports",
        label: "입출력 포트",
        value: `${facts.ports?.slice(0, 3).join(" · ") || "USB-C · HDMI · LAN"} 포트 인식 및 전원 안정성 확인`,
        detail: "전·후면 모든 디스플레이 출력과 네트워크 단자 정상 작동 여부를 점검하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "phone_tablet") {
    const mah = Math.round(facts.batteryMah ?? 4600);
    return [
      panelCheck,
      {
        id: "cp-battery",
        label: "배터리 효율",
        value: `${mah.toLocaleString("ko-KR")}mAh 배터리 성능 상태 85% 이상 권장`,
        detail: "설정 내 배터리 성능 최대치·사이클 수 및 충전 단자 접촉 불량 여부를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-camera-bio",
        label: "카메라 · 생체인증",
        value: "전·후면 카메라 초점·OIS 및 지문·안면 인식 정상 작동 점검",
        detail: "렌즈 내부 먼지·습기, 스피커 출력 및 수리 이력(정품 부품 교체 여부)을 확인하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "camera") {
    return [
      {
        id: "cp-shutter",
        label: "셔터 카운트",
        value: "기계식 셔터 컷수 및 마운트 접점 마모도 점검",
        detail: "EXIF 셔터 컷수 확인 및 렌즈 마운트 유격·전자 접점 손상 여부를 점검하세요.",
        tone: "caution",
      },
      {
        id: "cp-sensor",
        label: "이미지 센서",
        value: `${facts.sensorMp ?? 33}MP 센서 먼지 · 스크래치 · 핫픽셀 점검`,
        detail: "F16 조리개로 흰 벽을 촬영해 센서 이물질과 데드픽셀 유무를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-ibis",
        label: "손떨림 보정 · 다이얼",
        value: `${facts.ibisStops ?? 7}스톱 IBIS 작동음 및 뷰파인더·버튼 유격 확인`,
        detail: "EVF/LCD 화면 결함, SD 슬롯 잠금 스프링 및 배터리 도어 결속력을 점검하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "audio") {
    return [
      {
        id: "cp-anc",
        label: "ANC · 마이크",
        value: `${Math.round(facts.ancDb ?? 35)}dB 노이즈 캔슬링 좌·우 밸런스 및 화이트노이즈 점검`,
        detail: "ANC ON/OFF 및 주변음 허용 모드 전환 시 지직거림이나 한쪽 출력 저하를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-battery",
        label: "배터리 편차",
        value: `ANC 기준 ${facts.batteryHours ?? 24}시간 대비 실사용 지속 시간 및 좌·우 방전 편차 확인`,
        detail: "충전 케이스/USB-C 단자 인식 및 1시간 재생 후 배터리 급감 여부를 점검하세요.",
        tone: "caution",
      },
      {
        id: "cp-hygiene",
        label: "이어패드 · 힌지",
        value: "이어패드/팁 마모도, 헤드밴드 힌지 크랙 및 블루투스 멀티포인트 연결 점검",
        detail: `Bluetooth ${facts.btVersion ?? 5.3} 연결 안정성과 공식 앱 정품 시리얼 인식을 확인하세요.`,
        tone: "neutral",
      },
    ];
  }

  if (family === "monitor") {
    return [
      panelCheck,
      {
        id: "cp-refresh",
        label: "주사율 · 가변동기화",
        value: `${Math.round(facts.refreshHz ?? 240)}Hz 출력 시 깜빡임(VRR 플리커) 및 잔상 점검`,
        detail: "DP/HDMI 케이블 연결 후 네이티브 해상도·최대 주사율 정상 적용 여부를 확인하세요.",
        tone: "neutral",
      },
      {
        id: "cp-ports",
        label: "입력 단자 · 스탠드",
        value: "HDMI/DP 포트 인식, 어댑터 고주파 및 스탠드 엘리베이션 유격 확인",
        detail: "내장 USB 허브 및 전원부 발열·고주파 소음을 점검하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "gpu") {
    return [
      {
        id: "cp-temp",
        label: "온도 · 핫스팟",
        value: `${Math.round(facts.tdpW ?? 300)}W 풀로드 시 코어·핫스팟 온도 차(15°C 이내 권장) 점검`,
        detail: "써멀 페이스트 경화 여부와 고부하 시 팬 소음·고주파(코일 와인)를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-vram",
        label: "VRAM · 출력 포트",
        value: `${Math.round(facts.vramGb ?? 16)}GB VRAM 아티팩트 및 모든 DP/HDMI 포트 출력 점검`,
        detail: "벤치마크 구동 중 화면 깨짐(아티팩트)과 PCIe 골드핑거 손상 유무를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-connector",
        label: "전원 커넥터 · 기판",
        value: "보조전원 커넥터 핀 변색(멜팅) 및 PCB 휨 여부 확인",
        detail: "시리얼 스티커 훼손 여부와 공식 유통사 무상 보증 잔여 기간을 점검하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "cpu") {
    return [
      {
        id: "cp-pins",
        label: "접점 · 핀 상태",
        value: `${facts.socketSpec || "소켓"} 하단 접점 오염·핀 휨 및 IHS 찍힘 점검`,
        detail: "기판 모서리 파손이나 SMD 커패시터 탈락 여부를 확대 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-imc",
        label: "메모리 컨트롤러",
        value: "듀얼 채널 메모리 XMP/EXPO 부팅 안정성 및 모든 코어 인식 확인",
        detail: "CPU-Z 및 스트레스 테스트로 부스트 클럭 유지와 코어 오류(WHEA) 유무를 점검하세요.",
        tone: "neutral",
      },
      {
        id: "cp-warranty",
        label: "정품 시리얼 · 온도",
        value: `${Math.round(facts.tdpW ?? 120)}W TDP 기준 아이들/부하 온도 및 정품 박스 시리얼 조회`,
        detail: "공식 유통사 정품 여부와 무상 보증 기간을 시리얼 번호로 확인하세요.",
        tone: "neutral",
      },
    ];
  }

  return [
    panelCheck,
    {
      id: "cp-battery",
      label: "배터리 · 충전",
      value: "배터리 최대 효율(85% 이상 권장) 및 정품 충전 단자 인식 점검",
      detail: "완충 후 대기 방전 속도 및 충전 발열 이상 유무를 확인하세요.",
      tone: "caution",
    },
    {
      id: "cp-controls",
      label: "외관 · 조작부",
      value:
        family === "console_umpc"
          ? "아날로그 스틱 쏠림(드리프트) 및 트리거·버튼 입력 점검"
          : "용두·버튼 유격, 센서부 스크래치 및 방수 패킹 상태 확인",
      detail: "모든 물리 버튼과 센서, 무선 연결 정상 작동 여부를 점검하세요.",
      tone: "neutral",
    },
  ];
}

// ============================================================================
// LEGACY CONTAMINATION DETECTOR (BLOCKS STALE PRE-V10 EDGE/D1 RESPONSES)
// ============================================================================

const LEGACY_POLLUTION_CHECKPOINT_RE = /외관\s*점검|최신\s*업데이트/;
const LEGACY_POLLUTION_BAR_RE = /3DMark|SSD\s*속도|MB\/s|Cinebench/i;

/**
 * Returns true if a cached/incoming spec carries pre-V10 contamination
 * (e.g. "17시간" in battery_wh, "3DMark 5521", "SSD 속도 6651MB/s", "외관 점검", "Up to").
 */
export function hasLegacyContamination(spec: UniversalDeviceSpec | null | undefined): boolean {
  if (!spec) return true;
  if (spec.schemaTag !== SPEC_SCHEMA_VERSION) return true;

  const family = getSlotFamilyForDomain(spec.domain);
  const isComputing =
    family === "computing_portable" ||
    family === "desktop" ||
    family === "phone_tablet" ||
    family === "console_umpc";

  if (isComputing) {
    const batHero = spec.heroMetrics.find((m) => m.slotKey === "battery_wh");
    if (batHero && /시간|hours?/i.test(batHero.displayValue)) return true;

    for (const bar of spec.quantBars) {
      if (LEGACY_POLLUTION_BAR_RE.test(`${bar.label} ${bar.displayValue} ${bar.source}`)) {
        return true;
      }
    }
  }

  for (const cp of spec.checkPoints) {
    if (LEGACY_POLLUTION_CHECKPOINT_RE.test(`${cp.label} ${cp.value}`)) {
      return true;
    }
  }

  for (const g of spec.specGroups) {
    for (const r of g.rows) {
      if (/\bup\s+to\b/i.test(r.value)) return true;
    }
  }

  return false;
}

// ============================================================================
// V4.0 ZERO-LATENCY CLIENT & SERVER PARAMETRIC COMPILER (`compileSelection`)
// ============================================================================

function closestInArray(arr: number[], target: number | undefined): number {
  if (arr.length === 0) return target ?? 16;
  if (target === undefined || !Number.isFinite(target)) return arr[0];
  if (arr.includes(target)) return target;
  let best = arr[0];
  let bestDist = Math.abs(arr[0] - target);
  for (const v of arr) {
    const d = Math.abs(v - target);
    if (d < bestDist) {
      best = v;
      bestDist = d;
    }
  }
  return best;
}

export function normalizeParametricSelection(
  spec: UniversalDeviceSpec,
  rawSel?: Partial<ParametricSelection> | null
): {
  selection: ParametricSelection;
  subModel: SubModelConfig | null;
  processor: ProcessorOption | null;
  gpu: GpuOption | null;
  panel: PanelOption | null;
  available: CompiledSelectionView["available"];
} {
  const subModels = spec.subModels ?? [];
  if (subModels.length === 0) {
    return {
      selection: { subModelId: "default" },
      subModel: null,
      processor: null,
      gpu: null,
      panel: null,
      available: {
        subModels: [],
        processors: [],
        gpus: [],
        ramOptionsGb: [],
        storageOptionsGb: [],
        panelOptions: [],
        extraAxes: [],
      },
    };
  }

  const def = spec.defaultSelection;
  const subModel =
    subModels.find((s) => s.id === rawSel?.subModelId) ??
    subModels.find((s) => s.id === def?.subModelId) ??
    subModels[0];

  const processors = subModel.processors ?? [];
  let processor =
    processors.find((p) => p.id === rawSel?.processorId) ??
    (rawSel?.subModelId === subModel.id && def?.subModelId === subModel.id
      ? processors.find((p) => p.id === def?.processorId)
      : undefined) ??
    processors[0] ??
    null;

  // Storage options (may couple to RAM/processor on devices like iPad Pro M4!)
  const baseStorages =
    processor?.storageOptionsGb && processor.storageOptionsGb.length > 0
      ? processor.storageOptionsGb
      : subModel.storageOptionsGb;
  const storageGb =
    baseStorages.length > 0
      ? closestInArray(baseStorages, rawSel?.storageGb ?? def?.storageGb)
      : undefined;

  // Apply storageCoupling if defined (e.g. 1TB/2TB unlocks 16GB RAM + 10-core CPU)
  let coupledRamGb: number | undefined;
  if (storageGb && subModel.storageCoupling && subModel.storageCoupling.length > 0) {
    const matchingRules = subModel.storageCoupling
      .filter((r) => storageGb >= r.minStorageGb)
      .sort((a, b) => b.minStorageGb - a.minStorageGb);
    const activeRule = matchingRules[0];
    if (activeRule) {
      if (activeRule.processorId && !rawSel?.processorId) {
        const coupledProc = processors.find((p) => p.id === activeRule.processorId);
        if (coupledProc) processor = coupledProc;
      }
      if (activeRule.ramGb) coupledRamGb = activeRule.ramGb;
    }
  }

  // Strictly dependent GPUs for active processor
  const allGpus = subModel.gpus ?? [];
  const allowedGpus =
    processor && processor.gpuIds.length > 0
      ? allGpus.filter((g) => processor!.gpuIds.includes(g.id))
      : allGpus;
  const gpuPool = allowedGpus.length > 0 ? allowedGpus : allGpus;
  const gpu =
    gpuPool.find((g) => g.id === rawSel?.gpuId) ??
    (rawSel?.processorId === processor?.id ? gpuPool.find((g) => g.id === def?.gpuId) : undefined) ??
    gpuPool[0] ??
    null;

  // Strictly dependent RAM options for active processor
  const ramPool =
    processor && processor.ramOptionsGb.length > 0
      ? processor.ramOptionsGb
      : subModel.ramOptionsGb;
  const ramGb =
    coupledRamGb ??
    (ramPool.length > 0 ? closestInArray(ramPool, rawSel?.ramGb ?? def?.ramGb) : undefined);

  const panelOptions = subModel.panelOptions ?? [];
  const panel =
    panelOptions.find((p) => p.id === rawSel?.panelId) ?? panelOptions[0] ?? null;

  const extraAxes = subModel.extraAxes ?? [];
  const extraSelections: Record<string, string> = {};
  for (const ax of extraAxes) {
    const picked = rawSel?.extraSelections?.[ax.id] ?? def?.extraSelections?.[ax.id];
    const valid = ax.options.find((o) => o.id === picked) ?? ax.options[0];
    if (valid) extraSelections[ax.id] = valid.id;
  }

  return {
    selection: {
      subModelId: subModel.id,
      processorId: processor?.id,
      gpuId: gpu?.id,
      ramGb,
      storageGb,
      panelId: panel?.id,
      extraSelections: Object.keys(extraSelections).length > 0 ? extraSelections : undefined,
    },
    subModel,
    processor,
    gpu,
    panel,
    available: {
      subModels,
      processors,
      gpus: gpuPool,
      ramOptionsGb: ramPool,
      storageOptionsGb: baseStorages,
      panelOptions,
      extraAxes,
    },
  };
}

/**
 * 0ms Pure Synchronous Selection Recompiler:
 * Recomputes KPI 4-col, Benchmark 3-bars, 3D coords, Spec Groups, and Checkpoints
 * instantaneously whenever the user switches SubModel, CPU, GPU, RAM, Storage, Panel, or Extra Axis!
 */
export function compileSelection(
  spec: UniversalDeviceSpec,
  rawSel?: Partial<ParametricSelection> | null
): CompiledSelectionView {
  const norm = normalizeParametricSelection(spec, rawSel);
  const { selection, subModel, processor, gpu, panel, available } = norm;

  if (!subModel) {
    return {
      spec,
      selection,
      activeSubModel: null,
      activeProcessor: null,
      activeGpu: null,
      activePanel: null,
      trimSummaryLabel: spec.trims[0]?.label ?? "기본 구성",
      available,
    };
  }

  const family = getSlotFamilyForDomain(spec.domain);
  const tmpl = DOMAIN_SLOT_TEMPLATES[family];

  // 1) Look up pre-resolved Geekbench 6 benchmarks for selected CPU & GPU (fallback through sanity gate)
  const cachedCpu = processor ? spec.chipBenchmarks?.cpu?.[processor.id] : undefined;
  const cachedGpu = gpu ? spec.chipBenchmarks?.gpu?.[gpu.id] : undefined;

  const extraWeightKg =
    (processor?.weightDeltaKg ?? 0) +
    (gpu?.weightDeltaKg ?? 0) +
    (subModel.extraAxes ?? []).reduce((sum, ax) => {
      const picked = ax.options.find((o) => o.id === selection.extraSelections?.[ax.id]);
      return sum + (picked?.weightDeltaG ? picked.weightDeltaG / 1000 : 0);
    }, 0);

  const rawWeightKg =
    subModel.weightKg !== null && subModel.weightKg !== undefined
      ? Math.round((subModel.weightKg + extraWeightKg) * 100) / 100
      : subModel.weightG
      ? Math.round((subModel.weightG / 1000 + extraWeightKg) * 100) / 100
      : null;

  const activeBrightnessNits = panel?.brightnessNits ?? subModel.brightnessNits ?? null;
  const activePanelType = panel?.panelType ?? subModel.panelType ?? "IPS";
  const activeScreenInch = panel?.screenInch ?? subModel.screenInch ?? null;
  const activeResolution = panel?.resolution ?? subModel.resolution ?? "";
  const activeRefreshHz = panel?.refreshHz ?? subModel.refreshHz ?? 60;
  const activeColorGamut = panel?.colorGamut ?? subModel.colorGamut ?? "sRGB 100%";

  const sane = validateHardwareSanity({
    domain: spec.domain,
    cpuName: processor?.cpuName ?? subModel.fullName,
    cpuCores: processor?.cpuCores,
    gpuName: gpu?.gpuName ?? processor?.cpuName,
    vramGb: gpu?.vramGb,
    gb6Single: cachedCpu?.single ?? null,
    gb6Multi: cachedCpu?.multi ?? null,
    gb6Compute: cachedGpu?.compute ?? null,
    batteryWh: subModel.batteryWh,
    weightKg: rawWeightKg,
    brightnessNits: activeBrightnessNits,
    installedRamGb: selection.ramGb ?? subModel.ramOptionsGb[0] ?? 16,
  });

  const cpuSource = cachedCpu?.source || sane.cpuSource;
  const computeSource = cachedGpu?.source || sane.computeSource;

  // Start from existing slot values for non-PC metrics (camera/audio/monitor/wearable/gpu/cpu)
  const slotValues = new Map<string, number>();
  for (const h of spec.heroMetrics) {
    if (h.quant.numericValue !== null) slotValues.set(h.slotKey, h.quant.numericValue);
  }
  for (const b of spec.quantBars) {
    slotValues.set(b.slotKey, b.numericValue);
  }

  // Override with live selected chassis/chip/panel/RAM values
  const isComputing =
    family === "computing_portable" ||
    family === "desktop" ||
    family === "phone_tablet" ||
    family === "console_umpc" ||
    family === "gpu" ||
    family === "cpu";

  if (isComputing) {
    slotValues.set("gb6_single", sane.gb6Single);
    slotValues.set("gb6_multi", sane.gb6Multi);
    slotValues.set("gb6_compute", sane.gb6Compute);
  }
  if (activeBrightnessNits !== null && activeBrightnessNits > 0) {
    slotValues.set("brightness_nits", sane.brightnessNits || Math.round(activeBrightnessNits));
  }
  if (rawWeightKg !== null && rawWeightKg > 0) {
    slotValues.set("weight_kg", sane.weightKg || rawWeightKg);
    slotValues.set("weight_g", Math.round((sane.weightKg || rawWeightKg) * 1000));
  } else if (subModel.weightG && subModel.weightG > 0) {
    const wg = Math.round(subModel.weightG + extraWeightKg * 1000);
    slotValues.set("weight_g", wg);
  }
  if (subModel.batteryWh && subModel.batteryWh > 0) {
    slotValues.set("battery_wh", sane.batteryWh);
  }
  if (subModel.batteryMah && subModel.batteryMah > 0) {
    slotValues.set("battery_mah", Math.round(subModel.batteryMah));
  }
  if (subModel.tdpW && subModel.tdpW > 0) {
    slotValues.set("tdp_w", Math.round(subModel.tdpW));
  }
  if (gpu?.vramGb && gpu.vramGb > 0) {
    slotValues.set("vram_gb", Math.round(gpu.vramGb));
  }
  if (activeRefreshHz && family === "monitor") {
    slotValues.set("refresh_hz", Math.round(activeRefreshHz));
  }
  if (activeScreenInch && family === "monitor") {
    slotValues.set("screen_inch", Number(activeScreenInch.toFixed(1)));
  }

  // 2) Rebuild Quant Bars (3 slots)
  const quantBars: UniversalQuantBar[] = tmpl.barSlots.map((slot) => {
    const num = slotValues.get(slot.slotKey) ?? slot.fallbackValue;
    slotValues.set(slot.slotKey, num);
    const source =
      slot.slotKey === "gb6_single" || slot.slotKey === "gb6_multi"
        ? cpuSource
        : slot.slotKey === "gb6_compute"
        ? computeSource
        : slot.defaultSource;
    const ceiling = Math.max(slot.ceiling, Math.round(num * 1.12));
    return {
      id: slot.slotKey,
      slotKey: slot.slotKey,
      label: slot.label,
      displayValue: formatMetricDisplay(
        num,
        slot.unit,
        slot.unit.length >= 2 && slot.unit !== "Hz" && slot.unit !== "GB" && slot.unit !== "MP"
      ),
      numericValue: num,
      barValue: num,
      unit: slot.unit,
      ceiling,
      higherIsBetter: slot.higherIsBetter,
      source,
      focus3d: slot.focus3d,
    };
  });

  // 3) Rebuild Hero Metrics (4 slots)
  const heroMetrics: UniversalHeroMetric[] = tmpl.heroSlots.map((slot) => {
    const num = slotValues.get(slot.slotKey) ?? slot.fallbackValue;
    slotValues.set(slot.slotKey, num);
    return {
      id: slot.slotKey,
      slotKey: slot.slotKey,
      label: slot.label,
      displayValue: formatMetricDisplay(num, slot.unit, slot.spaceBeforeUnit),
      subLabel:
        slot.slotKey === "brightness_nits"
          ? `${activePanelType} · ${Math.round(activeRefreshHz)}Hz`
          : slot.defaultSubLabel,
      quant: {
        numericValue: num,
        unit: slot.unit,
        higherIsBetter: slot.higherIsBetter,
        spaceBeforeUnit: slot.spaceBeforeUnit,
        suffix: slot.suffix,
      },
      focus3d: slot.focus3d,
    };
  });

  // 4) Rebuild Spec Groups for active chassis + chip + GPU + RAM + Storage + Panel
  const specGroups: UniversalSpecGroup[] =
    family === "computing_portable" || family === "desktop" || family === "phone_tablet" || family === "console_umpc"
      ? tmpl.specGroups.map((gDef) => ({
          id: gDef.id,
          title: gDef.title,
          rows: gDef.rows.map((rDef) => {
            if (rDef.key === "processor") {
              const cpuLabel = processor
                ? processor.cpuCores
                  ? `${processor.cpuName} (${Math.round(processor.cpuCores)}코어)`
                  : processor.label
                : spec.specGroups[0]?.rows[0]?.value ?? subModel.fullName;
              return { key: rDef.key, label: rDef.label, value: cpuLabel };
            }
            if (rDef.key === "graphics") {
              const gpuLabel = gpu
                ? gpu.vramGb
                  ? `${gpu.gpuName} (${Math.round(gpu.vramGb)}GB VRAM)`
                  : gpu.label
                : spec.specGroups[0]?.rows[1]?.value ?? `${spec.brand} 그래픽`;
              return { key: rDef.key, label: rDef.label, value: gpuLabel };
            }
            if (rDef.key === "memory_storage") {
              const ramGb = sane.installedRamGb;
              const bwStr = processor?.ramBandwidthGbps ? ` · ${Math.round(processor.ramBandwidthGbps)}GB/s` : "";
              const ramMax = Math.max(ramGb, subModel.maxRamGb ?? ramGb);
              const ramExpandText = subModel.ramExpandable
                ? `SODIMM ${subModel.ramSlotsCount || 2}슬롯 (최대 ${ramMax}GB 확장)`
                : "온보드 고정 (증설 불가)";
              const storageStr = formatStorageFull(selection.storageGb ?? subModel.storageOptionsGb[0] ?? 512);
              return {
                key: rDef.key,
                label: rDef.label,
                value: `${ramGb}GB ${subModel.ramStandard || "DDR5"}${bwStr} (${ramExpandText}) · ${storageStr}`,
              };
            }
            if (rDef.key === "display_panel") {
              const panelStr = [
                activeScreenInch ? `${activeScreenInch}인치` : "",
                activeResolution,
                `${activePanelType} 패널`,
                `${sane.brightnessNits || activeBrightnessNits || 400} nits`,
              ]
                .filter(Boolean)
                .join(" · ");
              return { key: rDef.key, label: rDef.label, value: panelStr };
            }
            if (rDef.key === "display_refresh") {
              return {
                key: rDef.key,
                label: rDef.label,
                value: `${Math.round(activeRefreshHz)}Hz · ${activeColorGamut}`,
              };
            }
            if (rDef.key === "charging_power") {
              const val =
                family === "computing_portable"
                  ? `${sane.batteryWh}Wh 배터리 · ${subModel.chargerSpec || "USB-C PD 충전"}`
                  : family === "phone_tablet"
                  ? `${Math.round(subModel.batteryMah ?? 4600).toLocaleString("ko-KR")}mAh · ${subModel.chargerSpec || "고속 충전"}`
                  : subModel.chargerSpec || `${Math.round(subModel.tdpW ?? 120)}W 정격 전력`;
              return { key: rDef.key, label: rDef.label, value: val };
            }
            if (rDef.key === "ports_wireless") {
              const extraNotes = (subModel.extraAxes ?? [])
                .map((ax) => ax.options.find((o) => o.id === selection.extraSelections?.[ax.id])?.specNote)
                .filter(Boolean);
              const basePorts =
                subModel.ports && subModel.ports.length > 0
                  ? subModel.ports.slice(0, 6).join(" · ")
                  : "USB-C / Thunderbolt · Wi-Fi · Bluetooth";
              return {
                key: rDef.key,
                label: rDef.label,
                value: [basePorts, ...extraNotes].filter(Boolean).join(" · "),
              };
            }
            const origRow = spec.specGroups.flatMap((g) => g.rows).find((r) => r.key === rDef.key);
            return { key: rDef.key, label: rDef.label, value: origRow?.value ?? "제조사 공식 출고 사양" };
          }),
        }))
      : spec.specGroups;

  // 5) Rebuild Deterministic Checkpoints (reacts live to IPS vs Mini-LED vs OLED & RAM & Wh!)
  const checkPoints = compileDeterministicCheckpoints(
    family,
    {
      panelType: activePanelType,
      ramExpandable: subModel.ramExpandable,
      ramStandard: subModel.ramStandard,
      ramSlotsCount: subModel.ramSlotsCount,
      maxRamGb: subModel.maxRamGb,
      chargerSpec: subModel.chargerSpec,
      ports: subModel.ports,
      tdpW: subModel.tdpW,
      batteryMah: subModel.batteryMah,
      refreshHz: activeRefreshHz,
      vramGb: gpu?.vramGb,
    },
    sane
  );

  // 6) Rebuild Synchronized 3D Coordinates (ZERO peers!)
  const primaryCoords: [number, number, number] = [
    slotValues.get(tmpl.primarySlotKeys[0]) ?? tmpl.primaryBounds[0][0],
    slotValues.get(tmpl.primarySlotKeys[1]) ?? tmpl.primaryBounds[1][0],
    slotValues.get(tmpl.primarySlotKeys[2]) ?? tmpl.primaryBounds[2][0],
  ];
  const secondaryCoords: [number, number, number] | undefined =
    tmpl.secondaryAxes && tmpl.secondarySlotKeys && tmpl.secondaryBounds
      ? [
          slotValues.get(tmpl.secondarySlotKeys[0]) ?? tmpl.secondaryBounds[0][0],
          slotValues.get(tmpl.secondarySlotKeys[1]) ?? tmpl.secondaryBounds[1][0],
          slotValues.get(tmpl.secondarySlotKeys[2]) ?? tmpl.secondaryBounds[2][0],
        ]
      : undefined;

  const space3d: UniversalSpace3D = {
    primaryModeLabel: tmpl.primaryModeLabel,
    primaryAxes: tmpl.primaryAxes,
    primaryCoords,
    primaryBounds: tmpl.primaryBounds,
    secondaryModeLabel: tmpl.secondaryModeLabel,
    secondaryAxes: tmpl.secondaryAxes,
    secondaryCoords,
    secondaryBounds: tmpl.secondaryBounds,
    peers: [],
  };

  // Build crisp 1-line trim summary label for sticky header & KREAM preview
  const extraParts = (subModel.extraAxes ?? [])
    .map((ax) => ax.options.find((o) => o.id === selection.extraSelections?.[ax.id])?.label)
    .filter(Boolean);
  const trimSummaryLabel =
    [
      processor?.label,
      gpu && gpu.label !== processor?.label ? gpu.label : null,
      selection.ramGb ? `${selection.ramGb}GB` : null,
      selection.storageGb ? formatStorageCompact(selection.storageGb) : null,
      ...extraParts,
    ]
      .filter(Boolean)
      .join(" · ") || subModel.label;

  const compiledSpec: UniversalDeviceSpec = {
    ...spec,
    canonicalName: subModel.fullName || spec.canonicalName,
    shortName: subModel.shortName || subModel.label || spec.shortName,
    releaseYear: subModel.releaseYear || spec.releaseYear,
    trims: [{ id: "selected", label: trimSummaryLabel }],
    heroMetrics,
    quantBars,
    specGroups,
    checkPoints,
    space3d,
  };

  return {
    spec: compiledSpec,
    selection,
    activeSubModel: subModel,
    activeProcessor: processor,
    activeGpu: gpu,
    activePanel: panel,
    trimSummaryLabel,
    available,
  };
}

/**
 * Builds a single synthetic SubModelConfig when raw facts describe a single-SKU device without explicit `subModels`.
 */
function buildFallbackSubModelFromFacts(
  facts: RawHardwareFacts,
  sane: ReturnType<typeof validateHardwareSanity>
): SubModelConfig {
  const cpuName = cleanAtomicString(facts.trims?.[0]?.cpuName ?? facts.cpuName, `${facts.brand} 프로세서`);
  const gpuName = cleanAtomicString(facts.trims?.[0]?.gpuName ?? facts.gpuName, `${facts.brand} 그래픽`);
  const gpuId = slugifyTech(gpuName) || "gpu-1";
  const procId = slugifyTech(cpuName) || "cpu-1";
  const ramGb = sane.installedRamGb;
  const storageGb = facts.trims?.[0]?.storageGb ?? facts.storageGb ?? 512;

  const isComputing =
    facts.domain === "mac" ||
    facts.domain === "laptop" ||
    facts.domain === "desktop" ||
    facts.domain === "phone" ||
    facts.domain === "tablet" ||
    facts.domain === "umpc" ||
    facts.domain === "console";

  return {
    id: slugifyTech(facts.shortName || facts.canonicalName || "default"),
    label: facts.shortName || facts.canonicalName,
    fullName: facts.canonicalName,
    shortName: (facts.shortName || facts.canonicalName).slice(0, 32),
    releaseYear: Math.round(facts.releaseYear ?? 2024),
    screenInch: facts.screenInch,
    resolution: facts.resolution,
    panelType: normalizePanelType(facts.panelType),
    refreshHz: facts.refreshHz,
    colorGamut: facts.colorGamut,
    brightnessNits: sane.brightnessNits || facts.brightnessNits,
    batteryWh: sane.batteryWh || facts.batteryWh,
    batteryMah: facts.batteryMah,
    chargerSpec: facts.chargerSpec,
    ports: facts.ports,
    weightKg: sane.weightKg || facts.weightKg,
    weightG: facts.weightG,
    tdpW: facts.tdpW,
    ramStandard: facts.ramStandard,
    ramExpandable: facts.ramExpandable,
    ramSlotsCount: facts.ramSlotsCount,
    maxRamGb: facts.maxRamGb,
    processors: isComputing
      ? [
          {
            id: procId,
            label: facts.cpuCores ? `${cpuName} (${Math.round(facts.cpuCores)}코어)` : cpuName,
            cpuName,
            cpuCores: facts.cpuCores,
            gpuIds: [gpuId],
            ramOptionsGb: [ramGb],
          },
        ]
      : [],
    gpus: isComputing
      ? [
          {
            id: gpuId,
            label: facts.vramGb ? `${gpuName} (${Math.round(facts.vramGb)}GB)` : gpuName,
            gpuName,
            vramGb: facts.vramGb,
          },
        ]
      : [],
    ramOptionsGb: isComputing ? [ramGb] : [],
    storageOptionsGb: isComputing ? [Math.round(storageGb)] : [],
  };
}

/**
 * 100% Deterministic V4.0 Compiler:
 * Takes atomic `RawHardwareFacts` (with optional `subModels[]`) + live Geekbench 6 scores/map
 * and compiles a fully aligned, sanity-gated, zero-peer, zero-marketing `UniversalDeviceSpec` (`schemaTag: "v10"`).
 */
export function compileUniversalSpec(
  facts: RawHardwareFacts,
  options: CompileOptions = {}
): UniversalDeviceSpec {
  const domain: TechDomain = VALID_DOMAINS.has(facts.domain) ? facts.domain : "other";
  const family = getSlotFamilyForDomain(domain);
  const tmpl = DOMAIN_SLOT_TEMPLATES[family];

  const primaryTrim = facts.trims?.[0];
  const cpuName = cleanAtomicString(primaryTrim?.cpuName ?? facts.cpuName, `${facts.brand} 프로세서`);
  const gpuName = cleanAtomicString(primaryTrim?.gpuName ?? facts.gpuName, `${facts.brand} 그래픽`);
  const cpuCores = primaryTrim?.cpuCores ?? facts.cpuCores ?? null;
  const vramGb = primaryTrim?.vramGb ?? facts.vramGb ?? null;

  const sane = validateHardwareSanity({
    domain,
    cpuName,
    cpuCores,
    gpuName,
    vramGb,
    gb6Single: facts.gb6Single,
    gb6Multi: facts.gb6Multi,
    gb6Compute: facts.gb6Compute,
    batteryWh: facts.batteryWh,
    weightKg: facts.weightKg ?? (facts.weightG ? facts.weightG / 1000 : null),
    brightnessNits: facts.brightnessNits,
    installedRamGb: primaryTrim?.installedRamGb ?? facts.installedRamGb,
    liveCpu: options.liveCpu,
    liveCompute: options.liveCompute,
  });

  // Build universal subModels array (either from facts.subModels or synthesized single-SKU subModel)
  const subModels: SubModelConfig[] =
    facts.subModels && facts.subModels.length > 0
      ? facts.subModels
      : [buildFallbackSubModelFromFacts(facts, sane)];

  // Populate pre-resolved Geekbench 6 map for EVERY processor & GPU option across ALL subModels!
  const chipBenchmarks: ChipBenchmarksMap = {
    cpu: { ...(options.chipBenchmarks?.cpu ?? {}) },
    gpu: { ...(options.chipBenchmarks?.gpu ?? {}) },
  };

  for (const sm of subModels) {
    for (const proc of sm.processors) {
      if (!chipBenchmarks.cpu[proc.id]) {
        const ps = validateHardwareSanity({
          domain,
          cpuName: proc.cpuName,
          cpuCores: proc.cpuCores,
          gb6Single: proc.cpuName === cpuName ? sane.gb6Single : null,
          gb6Multi: proc.cpuName === cpuName ? sane.gb6Multi : null,
          liveCpu: proc.cpuName === cpuName ? options.liveCpu : null,
        });
        chipBenchmarks.cpu[proc.id] = {
          single: ps.gb6Single,
          multi: ps.gb6Multi,
          source: ps.cpuSource,
        };
      }
    }
    for (const g of sm.gpus) {
      if (!chipBenchmarks.gpu[g.id]) {
        const gs = validateHardwareSanity({
          domain,
          gpuName: g.gpuName,
          vramGb: g.vramGb,
          gb6Compute: g.gpuName === gpuName ? sane.gb6Compute : null,
          liveCompute: g.gpuName === gpuName ? options.liveCompute : null,
        });
        chipBenchmarks.gpu[g.id] = {
          compute: gs.gb6Compute,
          source: gs.computeSource,
        };
      }
    }
  }

  // Non-PC slot values (camera, audio, monitor, wearable, gpu, cpu)
  const slotValues = new Map<string, number>();
  slotValues.set("gb6_single", sane.gb6Single);
  slotValues.set("gb6_multi", sane.gb6Multi);
  slotValues.set("gb6_compute", sane.gb6Compute);
  slotValues.set("brightness_nits", sane.brightnessNits);
  slotValues.set("weight_kg", sane.weightKg);
  slotValues.set("battery_wh", sane.batteryWh);
  slotValues.set("ram_gb", sane.installedRamGb);
  if (facts.weightG && facts.weightG > 0) slotValues.set("weight_g", Math.round(facts.weightG));
  else if (sane.weightKg > 0) slotValues.set("weight_g", Math.round(sane.weightKg * 1000));
  if (facts.batteryMah && facts.batteryMah > 0) slotValues.set("battery_mah", Math.round(facts.batteryMah));
  if (facts.tdpW && facts.tdpW > 0) slotValues.set("tdp_w", Math.round(facts.tdpW));
  if (facts.sensorMp && facts.sensorMp > 0) slotValues.set("sensor_mp", Number(facts.sensorMp.toFixed(1)));
  if (facts.burstFps && facts.burstFps > 0) slotValues.set("burst_fps", Math.round(facts.burstFps));
  if (facts.ibisStops && facts.ibisStops > 0) slotValues.set("ibis_stops", Number(facts.ibisStops.toFixed(1)));
  if (facts.cipaShots && facts.cipaShots > 0) slotValues.set("cipa_shots", Math.round(facts.cipaShots));
  if (facts.batteryHours && facts.batteryHours > 0) slotValues.set("battery_hours", Number(facts.batteryHours.toFixed(1)));
  if (facts.driverMm && facts.driverMm > 0) slotValues.set("driver_mm", Number(facts.driverMm.toFixed(1)));
  if (facts.btVersion && facts.btVersion > 0) slotValues.set("bt_version", Number(facts.btVersion.toFixed(1)));
  if (facts.ancDb && facts.ancDb > 0) slotValues.set("anc_db", Math.round(facts.ancDb));
  if (facts.refreshHz && facts.refreshHz > 0) slotValues.set("refresh_hz", Math.round(facts.refreshHz));
  if (facts.responseMs && facts.responseMs > 0) slotValues.set("response_ms", Number(facts.responseMs.toFixed(2)));
  if (facts.screenInch && facts.screenInch > 0) slotValues.set("screen_inch", Number(facts.screenInch.toFixed(1)));
  if (facts.ppiDensity && facts.ppiDensity > 0) slotValues.set("ppi_density", Math.round(facts.ppiDensity));
  if (facts.waterM && facts.waterM > 0) slotValues.set("water_m", Math.round(facts.waterM));
  if (facts.caseMm && facts.caseMm > 0) slotValues.set("case_mm", Math.round(facts.caseMm));
  if (vramGb && vramGb > 0) slotValues.set("vram_gb", Math.round(vramGb));
  if (facts.bandwidthGbps && facts.bandwidthGbps > 0) slotValues.set("bandwidth_gbps", Math.round(facts.bandwidthGbps));
  if (facts.boostGhz && facts.boostGhz > 0) slotValues.set("boost_ghz", Number(facts.boostGhz.toFixed(2)));
  if (facts.l3CacheMb && facts.l3CacheMb > 0) slotValues.set("l3_cache_mb", Math.round(facts.l3CacheMb));

  const quantBars: UniversalQuantBar[] = tmpl.barSlots.map((slot) => {
    const num = slotValues.get(slot.slotKey) ?? slot.fallbackValue;
    slotValues.set(slot.slotKey, num);
    const source =
      slot.slotKey === "gb6_single" || slot.slotKey === "gb6_multi"
        ? sane.cpuSource
        : slot.slotKey === "gb6_compute"
        ? sane.computeSource
        : slot.defaultSource;
    const ceiling = Math.max(slot.ceiling, Math.round(num * 1.12));
    return {
      id: slot.slotKey,
      slotKey: slot.slotKey,
      label: slot.label,
      displayValue: formatMetricDisplay(
        num,
        slot.unit,
        slot.unit.length >= 2 && slot.unit !== "Hz" && slot.unit !== "GB" && slot.unit !== "MP"
      ),
      numericValue: num,
      barValue: num,
      unit: slot.unit,
      ceiling,
      higherIsBetter: slot.higherIsBetter,
      source,
      focus3d: slot.focus3d,
    };
  });

  const heroMetrics: UniversalHeroMetric[] = tmpl.heroSlots.map((slot) => {
    const num = slotValues.get(slot.slotKey) ?? slot.fallbackValue;
    slotValues.set(slot.slotKey, num);
    return {
      id: slot.slotKey,
      slotKey: slot.slotKey,
      label: slot.label,
      displayValue: formatMetricDisplay(num, slot.unit, slot.spaceBeforeUnit),
      subLabel: slot.defaultSubLabel,
      quant: {
        numericValue: num,
        unit: slot.unit,
        higherIsBetter: slot.higherIsBetter,
        spaceBeforeUnit: slot.spaceBeforeUnit,
        suffix: slot.suffix,
      },
      focus3d: slot.focus3d,
    };
  });

  const panelType = normalizePanelType(facts.panelType);
  const ramMax = Math.max(sane.installedRamGb, facts.maxRamGb ?? sane.installedRamGb);
  const ramExpandText = facts.ramExpandable
    ? `SODIMM ${facts.ramSlotsCount || 2}슬롯 (최대 ${ramMax}GB 확장)`
    : "온보드 고정 (증설 불가)";
  const memoryStorageStr = `${sane.installedRamGb}GB ${facts.ramStandard || "DDR5"} (${ramExpandText}) · ${formatStorageFull(
    primaryTrim?.storageGb ?? facts.storageGb
  )}`;
  const displayPanelStr = [
    facts.screenInch ? `${facts.screenInch}인치` : "",
    facts.resolution || "",
    `${panelType} 패널`,
    `${sane.brightnessNits} nits`,
  ]
    .filter(Boolean)
    .join(" · ");
  const displayRefreshStr = [
    facts.refreshHz ? `${Math.round(facts.refreshHz)}Hz` : "60Hz",
    facts.colorGamut || "sRGB 100%",
  ]
    .filter(Boolean)
    .join(" · ");
  const gpuDisplayStr = vramGb ? `${gpuName} (${Math.round(vramGb)}GB VRAM)` : gpuName;
  const cpuDisplayStr = cpuCores ? `${cpuName} (${Math.round(cpuCores)}코어)` : cpuName;
  const chargerDisplayStr =
    family === "computing_portable"
      ? `${sane.batteryWh}Wh 배터리 · ${facts.chargerSpec || "USB-C PD 충전"}`
      : family === "phone_tablet"
      ? `${Math.round(facts.batteryMah ?? 4600).toLocaleString("ko-KR")}mAh · ${facts.chargerSpec || "고속 충전"}`
      : facts.chargerSpec || `${Math.round(facts.tdpW ?? 120)}W 정격 전력`;
  const portsDisplayStr =
    facts.ports && facts.ports.length > 0
      ? facts.ports.slice(0, 6).join(" · ")
      : family === "computing_portable"
      ? "USB-C / Thunderbolt · Wi-Fi · Bluetooth"
      : "제조사 공식 포트 · 무선 규격";

  const rowValueByKey = (key: string): string => {
    if (family === "camera") {
      if (key === "processor") return `${facts.sensorMp ?? 33}MP ${facts.sensorType || "CMOS 이미지 센서"}`;
      if (key === "graphics") return facts.afSpec || `최대 ${facts.burstFps ?? 10}fps 연사 · 위상차 AF`;
      if (key === "display_panel") return facts.videoSpec || "4K 60p 10-bit 동영상";
      if (key === "display_refresh") return `${facts.ibisStops ?? 7}스톱 바디 손떨림 보정 · EVF/LCD`;
      if (key === "charging_power") return `CIPA ${Math.round(facts.cipaShots ?? 540)}매 · ${facts.chargerSpec || "USB-C 충전"}`;
      return portsDisplayStr;
    }
    if (family === "audio") {
      if (key === "processor") return `${facts.driverMm ?? 30}mm 다이나믹 드라이버 · 전용 오디오 칩`;
      if (key === "graphics") return `${facts.audioCodecs || "AAC · SBC"} · ${Math.round(facts.ancDb ?? 35)}dB ANC`;
      if (key === "charging_power") return `ANC ON ${facts.batteryHours ?? 24}시간 · ${facts.chargerSpec || "USB-C 급속 충전"}`;
      return `Bluetooth ${facts.btVersion ?? 5.3}${portsDisplayStr ? ` · ${portsDisplayStr}` : ""}`;
    }
    if (family === "monitor") {
      if (key === "display_panel") return displayPanelStr;
      if (key === "display_refresh") return `${Math.round(facts.refreshHz ?? 240)}Hz · ${facts.responseMs ?? 0.03}ms GtG · ${facts.colorGamut || "DCI-P3"}`;
      if (key === "charging_power") return facts.chargerSpec || "외장 전원 어댑터 · USB-C PD";
      return portsDisplayStr;
    }
    if (family === "gpu") {
      if (key === "processor") return `${gpuName} · ${Math.round(vramGb ?? 16)}GB VRAM`;
      if (key === "graphics") return `대역폭 ${Math.round(facts.bandwidthGbps ?? 760)} GB/s · Geekbench 6 Compute ${sane.gb6Compute.toLocaleString("ko-KR")}`;
      if (key === "charging_power") return `정격 소비전력 (TBP) ${Math.round(facts.tdpW ?? 300)}W`;
      return portsDisplayStr;
    }
    if (family === "cpu") {
      if (key === "processor") return `${cpuDisplayStr} · 최대 ${facts.boostGhz ?? 5.2} GHz`;
      if (key === "graphics") return `L3 캐시 ${Math.round(facts.l3CacheMb ?? 32)}MB · ${facts.socketSpec || "데스크톱 소켓"}`;
      if (key === "charging_power") return `정격 TDP ${Math.round(facts.tdpW ?? 120)}W`;
      return gpuName || "내장 그래픽 / PCIe 5.0";
    }
    if (key === "processor") return cpuDisplayStr;
    if (key === "graphics") return gpuDisplayStr;
    if (key === "memory_storage") return memoryStorageStr;
    if (key === "display_panel") return displayPanelStr;
    if (key === "display_refresh") return displayRefreshStr;
    if (key === "charging_power") return chargerDisplayStr;
    if (key === "ports_wireless") return portsDisplayStr;
    return "제조사 공식 출고 사양 기준";
  };

  const specGroups: UniversalSpecGroup[] = tmpl.specGroups.map((gDef) => ({
    id: gDef.id,
    title: gDef.title,
    rows: gDef.rows.map((rDef) => ({
      key: rDef.key,
      label: rDef.label,
      value: rowValueByKey(rDef.key),
    })),
  }));

  const trims: UniversalTrimOption[] =
    facts.trims && facts.trims.length > 0
      ? facts.trims.map((t, idx) => ({
          id: slugifyTech(t.id || `trim-${idx + 1}`),
          label: cleanAtomicString(
            t.label,
            `${t.cpuName || cpuName} · ${sanitizeInstalledRamGb(t.installedRamGb, sane.installedRamGb)}GB`
          ),
        }))
      : [
          {
            id: "standard",
            label:
              family === "computing_portable" || family === "desktop" || family === "phone_tablet"
                ? `${cpuName} · ${sane.installedRamGb}GB · ${formatStorageCompact(facts.storageGb)}`
                : "표준 출고 구성",
          },
        ];

  const checkPoints = compileDeterministicCheckpoints(family, facts, sane);

  const primaryCoords: [number, number, number] = [
    slotValues.get(tmpl.primarySlotKeys[0]) ?? tmpl.primaryBounds[0][0],
    slotValues.get(tmpl.primarySlotKeys[1]) ?? tmpl.primaryBounds[1][0],
    slotValues.get(tmpl.primarySlotKeys[2]) ?? tmpl.primaryBounds[2][0],
  ];
  const secondaryCoords: [number, number, number] | undefined =
    tmpl.secondaryAxes && tmpl.secondarySlotKeys && tmpl.secondaryBounds
      ? [
          slotValues.get(tmpl.secondarySlotKeys[0]) ?? tmpl.secondaryBounds[0][0],
          slotValues.get(tmpl.secondarySlotKeys[1]) ?? tmpl.secondaryBounds[1][0],
          slotValues.get(tmpl.secondarySlotKeys[2]) ?? tmpl.secondaryBounds[2][0],
        ]
      : undefined;

  const space3d: UniversalSpace3D = {
    primaryModeLabel: tmpl.primaryModeLabel,
    primaryAxes: tmpl.primaryAxes,
    primaryCoords,
    primaryBounds: tmpl.primaryBounds,
    secondaryModeLabel: tmpl.secondaryModeLabel,
    secondaryAxes: tmpl.secondaryAxes,
    secondaryCoords,
    secondaryBounds: tmpl.secondaryBounds,
    peers: [],
  };

  const sources = Array.from(
    new Set([...(facts.sources ?? []), sane.cpuSource, sane.computeSource, "제조사 공식 제원"])
  ).slice(0, 5);

  const releaseYear =
    facts.releaseYear && facts.releaseYear >= 2005 && facts.releaseYear <= 2027
      ? Math.round(facts.releaseYear)
      : 2024;

  const defaultSubModel =
    subModels.find((s) => s.id === facts.defaultSubModelId) ?? subModels[0];
  const defaultProc = defaultSubModel?.processors[0];
  const defaultGpu =
    defaultSubModel?.gpus.find((g) => defaultProc?.gpuIds.includes(g.id)) ??
    defaultSubModel?.gpus[0];
  const defaultSelection: ParametricSelection = {
    subModelId: defaultSubModel.id,
    processorId: defaultProc?.id,
    gpuId: defaultGpu?.id,
    ramGb: defaultProc?.ramOptionsGb[0] ?? defaultSubModel.ramOptionsGb[0],
    storageGb: defaultProc?.storageOptionsGb?.[0] ?? defaultSubModel.storageOptionsGb[0],
    panelId: defaultSubModel.panelOptions?.[0]?.id,
  };

  const baseSpec: UniversalDeviceSpec = {
    schemaVersion: 3,
    schemaTag: SPEC_SCHEMA_VERSION,
    slug: facts.slug || slugifyTech(facts.canonicalName),
    canonicalName: facts.canonicalName,
    shortName: facts.shortName || facts.canonicalName.slice(0, 32),
    brand: facts.brand,
    domain,
    slotFamily: family,
    categoryLabel: facts.categoryLabel || DOMAIN_LABELS[domain],
    releaseYear,
    aliases: facts.aliases ?? [],
    relatedModels: facts.relatedModels ?? [],
    trims,
    subModels,
    defaultSelection,
    chipBenchmarks,
    heroMetrics,
    quantBars,
    specGroups,
    checkPoints,
    space3d,
    sources,
  };

  // Run `compileSelection` once on the default selection so top-level fields stay 100% synced with `subModels[0]`
  if (facts.subModels && facts.subModels.length > 0) {
    const initial = compileSelection(baseSpec, defaultSelection);
    return {
      ...initial.spec,
      canonicalName: facts.canonicalName,
      shortName: facts.shortName || initial.spec.shortName,
      subModels,
      defaultSelection: initial.selection,
      chipBenchmarks,
    };
  }

  return baseSpec;
}
