export type DeviceCategory = "mac" | "laptop" | "phone" | "tablet" | "umpc" | "gpu";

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

export interface SuggestionChip {
  slug: string;
  canonicalName: string;
  shortName: string;
  category: DeviceCategory;
}

export type ResolveResult =
  | {
      status: "found";
      source: "catalog" | "d1" | "gemini";
      device: DeviceSpec;
      pinnedTrimId: string;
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
