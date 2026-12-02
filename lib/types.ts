export type DeviceCategory = "mac" | "laptop" | "phone" | "tablet" | "umpc" | "gpu";

export type TechDomain =
  | "mac"
  | "laptop"
  | "desktop"
  | "phone"
  | "tablet"
  | "umpc"
  | "console"
  | "camera"
  | "audio"
  | "monitor"
  | "wearable"
  | "gpu"
  | "cpu"
  | "other";

export type RamSlotType =
  | "sodimm_2slot"
  | "sodimm_1slot"
  | "soldered_unified"
  | "soldered_fixed"
  | "vram_dedicated";

export type PanelType = "IPS" | "OLED" | "Mini-LED" | "TN" | null;

export type MultiMetricKind = "cb_r23_multi" | "gb6_multi";

export type GpuMetricKind = "timespy" | "metal" | "gb6_gpu" | "wle";

export interface TrimBenchmarks {
  /** Geekbench 6 Single-Core (0 for standalone GPUs without host CPU) */
  gb6Single: number;
  /** Cinebench R23 Multi (laptops/Mac/UMPC) or Geekbench 6 Multi (phones/tablets) */
  cbR23MultiOrGb6Multi: number;
  /** 3DMark Time Spy Graphics / Geekbench Metal / 3DMark Wild Life Extreme */
  gpu3dMarkOrMetal: number;
  multiMetricKind: MultiMetricKind;
  gpuMetricKind: GpuMetricKind;
}

export interface DeviceTrim {
  id: string;
  label: string;
  cpu: string;
  gpu: string;
  ramGb: number;
  storageGb: number | null;
  benchmarks: TrimBenchmarks;
}

export interface DeviceSpec {
  slug: string;
  canonicalName: string;
  shortName: string;
  brand: string;
  category: DeviceCategory;
  releaseYear: number;
  aliases: string[];
  trims: DeviceTrim[];
  ramSpec: {
    standard: string;
    slotType: RamSlotType;
    maxRamGb: number;
  };
  display: {
    sizeInch: number | null;
    resolution: string | null;
    panelType: PanelType;
    refreshHz: number | null;
    brightnessNits: number | null;
    note?: string;
  };
  battery: {
    capacityWhOrMah: number | null;
    unit: "Wh" | "mAh" | "W";
    chargingSpec: string;
  };
  weightGrams: number;
  portsSummary?: string;
  sources: string[];
}

export interface InspectionPoint {
  id: string;
  label: string;
  value: string;
  detail: string;
  tone: "positive" | "caution" | "neutral";
}

export interface QuantMeta {
  numericValue: number | null;
  unit: string;
  higherIsBetter: boolean;
  spaceBeforeUnit?: boolean;
  suffix?: string;
  useMultiplierOnExactMultiple?: boolean;
  tolerance?: number;
}

export interface MetricFocusRef {
  mode: "performance" | "mobility";
  axisIndex: 0 | 1 | 2;
  /** True when the metric is outside the default 3/6 axes and dynamically binds to the Y axis on click */
  dynamicY?: boolean;
}

export interface UniversalHeroMetric {
  /** Fixed domain slot key (e.g. "multi_score", "brightness_nits", "weight_kg", "battery_wh") */
  id: string;
  slotKey: string;
  label: string;
  displayValue: string;
  subLabel: string;
  quant: QuantMeta;
  focus3d?: MetricFocusRef;
}

export interface UniversalQuantBar {
  /** Fixed domain slot key (e.g. "gb6_single", "cb_r23_multi", "gpu_compute") */
  id: string;
  slotKey: string;
  label: string;
  displayValue: string;
  numericValue: number;
  /** Calibrated numeric value on the same scale as ceiling */
  barValue?: number;
  unit: string;
  ceiling: number;
  higherIsBetter: boolean;
  source: string;
  focus3d?: MetricFocusRef;
}

export interface UniversalSpecRow {
  key: string;
  label: string;
  value: string;
  sub?: string;
  quant?: QuantMeta;
}

export interface UniversalSpecGroup {
  id: string;
  title: string;
  rows: UniversalSpecRow[];
}

export interface UniversalTrimOption {
  id: string;
  label: string;
  /** Optional per-trim overrides so switching trims updates hero/bars/3D coords cleanly */
  heroOverrides?: Record<string, { displayValue: string; subLabel?: string; numericValue?: number | null }>;
  barOverrides?: Record<string, { displayValue: string; numericValue: number; barValue?: number }>;
  specOverrides?: Record<string, { value: string; sub?: string; numericValue?: number | null }>;
  xyzOverride?: [number, number, number];
  secondaryXyzOverride?: [number, number, number];
}

export interface UniversalSpaceAxis {
  label: string;
  unit: string;
  higherIsBetter: boolean;
}

export interface UniversalSpacePeer {
  slug: string;
  canonicalName: string;
  shortName: string;
  trimLabel?: string;
  x: number;
  y: number;
  z: number;
  mx?: number;
  my?: number;
  mz?: number;
}

export interface UniversalSpace3D {
  primaryModeLabel: string;
  primaryAxes: [UniversalSpaceAxis, UniversalSpaceAxis, UniversalSpaceAxis];
  primaryCoords: [number, number, number];
  /** Domain axis [min, max] bounds so solo and compare views sit at true physical scale with 0 peers */
  primaryBounds?: [[number, number], [number, number], [number, number]];
  secondaryModeLabel?: string;
  secondaryAxes?: [UniversalSpaceAxis, UniversalSpaceAxis, UniversalSpaceAxis];
  secondaryCoords?: [number, number, number];
  secondaryBounds?: [[number, number], [number, number], [number, number]];
  /** Always empty in V3.2 pure-focus mode (zero unrequested peer dots) */
  peers: UniversalSpacePeer[];
}

export interface UniversalDeviceSpec {
  schemaVersion: 3;
  slug: string;
  canonicalName: string;
  shortName: string;
  brand: string;
  domain: TechDomain;
  /** Canonical domain slot family ensuring 100% 1:1 row/unit alignment across same-domain comparisons */
  slotFamily?: string;
  categoryLabel: string;
  releaseYear: number;
  aliases: string[];
  relatedModels: string[];
  trims: UniversalTrimOption[];
  heroMetrics: UniversalHeroMetric[];
  quantBars: UniversalQuantBar[];
  specGroups: UniversalSpecGroup[];
  checkPoints: InspectionPoint[];
  space3d: UniversalSpace3D;
  sources: string[];
  legacy?: DeviceSpec;
}

export interface SuggestionChip {
  slug: string;
  canonicalName: string;
  shortName: string;
  category: DeviceCategory | TechDomain;
}

export interface SuggestItem {
  label: string;
  query: string;
  subtitle: string;
  source: "verified" | "cached" | "openworld";
  categoryLabel?: string;
}

export type ResolveResult =
  | {
      status: "found";
      source: "catalog" | "d1" | "gemini" | "workers-ai";
      device: DeviceSpec;
      universal: UniversalDeviceSpec;
      pinnedTrimId: string;
      /** True when all web-grounded Gemini models failed and an ungrounded Workers AI fallback answered (NEVER persisted to D1!) */
      unverifiedFallback?: boolean;
    }
  | {
      status: "not_found";
      query: string;
      reason: string;
      suggestions: SuggestionChip[];
    };

export interface PinnedDeviceSnapshot {
  slug: string;
  canonicalName: string;
  shortName: string;
  category: DeviceCategory;
  trimId: string;
  trimLabel: string;
  pinnedAt: string;
}

export const CATEGORY_LABELS: Record<DeviceCategory, string> = {
  mac: "Mac",
  laptop: "노트북",
  phone: "스마트폰",
  tablet: "태블릿",
  umpc: "UMPC",
  gpu: "그래픽카드",
};

export const DOMAIN_LABELS: Record<TechDomain, string> = {
  mac: "Mac",
  laptop: "노트북",
  desktop: "데스크톱 · 미니PC",
  phone: "스마트폰",
  tablet: "태블릿",
  umpc: "UMPC · 핸드헬드",
  console: "게임 콘솔",
  camera: "카메라",
  audio: "오디오 · 헤드폰",
  monitor: "모니터",
  wearable: "스마트워치 · 웨어러블",
  gpu: "그래픽카드",
  cpu: "프로세서 (CPU)",
  other: "테크 기기",
};
