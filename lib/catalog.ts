import type {
  DeviceCategory,
  DeviceSpec,
  DeviceTrim,
  GpuMetricKind,
  InspectionPoint,
  MultiMetricKind,
  SuggestionChip,
} from "./types";

// ============================================================================
// 1. COMPACT TRIM BUILDER (100% REAL FACTORY TRIMS ONLY — ZERO INVENTED OPTIONS)
// ============================================================================

function trim(
  id: string,
  label: string,
  cpu: string,
  gpu: string,
  ramGb: number,
  storageGb: number | null,
  gb6Single: number,
  multi: number,
  gpuScore: number,
  multiMetricKind: MultiMetricKind,
  gpuMetricKind: GpuMetricKind
): DeviceTrim {
  return {
    id,
    label,
    cpu,
    gpu,
    ramGb,
    storageGb,
    benchmarks: {
      gb6Single,
      cbR23MultiOrGb6Multi: multi,
      gpu3dMarkOrMetal: gpuScore,
      multiMetricKind,
      gpuMetricKind,
    },
  };
}

// ============================================================================
// 2. VERIFIED MASTER CATALOG (KREAM REFURBISHED & DOMESTIC CORE LINEUPS)
// ============================================================================

export const MASTER_CATALOG: DeviceSpec[] = [
  // --------------------------------------------------------------------------
  // APPLE MAC (MacBook Air / MacBook Pro / Mac mini / Mac Studio)
  // --------------------------------------------------------------------------
  {
    slug: "macbook-air-13-m1",
    canonicalName: "Apple MacBook Air 13 (M1, 2020)",
    shortName: "MacBook Air M1",
    brand: "Apple",
    category: "mac",
    releaseYear: 2020,
    aliases: ["맥북 에어 m1", "맥북에어 m1", "맥에어 m1", "m1 에어", "macbook air m1", "macbook air 13 m1"],
    trims: [
      trim("m1-8-256", "M1 · 8GB · 256GB", "Apple M1 (8코어)", "Apple M1 7코어 GPU", 8, 256, 2345, 7740, 31800, "cb_r23_multi", "metal"),
      trim("m1-16-512", "M1 · 16GB · 512GB", "Apple M1 (8코어)", "Apple M1 8코어 GPU", 16, 512, 2360, 7820, 34200, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR4X 통합 메모리 (68GB/s)", slotType: "soldered_unified", maxRamGb: 16 },
    display: { sizeInch: 13.3, resolution: "2560×1600 Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 412 },
    battery: { capacityWhOrMah: 49.9, unit: "Wh", chargingSpec: "USB-C PD 30W (최대 67W 호환)" },
    weightGrams: 1290,
    portsSummary: "2× Thunderbolt 3/USB4 · 3.5mm",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-air-13-m2",
    canonicalName: "Apple MacBook Air 13 (M2, 2022)",
    shortName: "MacBook Air M2",
    brand: "Apple",
    category: "mac",
    releaseYear: 2022,
    aliases: ["맥북 에어 m2", "맥북에어 m2", "맥에어 m2", "m2 에어", "macbook air m2", "macbook air 13 m2"],
    trims: [
      trim("m2-8-256", "M2 · 8GB · 256GB", "Apple M2 (8코어)", "Apple M2 8코어 GPU", 8, 256, 2590, 8820, 41500, "cb_r23_multi", "metal"),
      trim("m2-16-512", "M2 · 16GB · 512GB", "Apple M2 (8코어)", "Apple M2 10코어 GPU", 16, 512, 2610, 8950, 46800, "cb_r23_multi", "metal"),
      trim("m2-24-512", "M2 · 24GB · 512GB", "Apple M2 (8코어)", "Apple M2 10코어 GPU", 24, 512, 2610, 8950, 46800, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (100GB/s)", slotType: "soldered_unified", maxRamGb: 24 },
    display: { sizeInch: 13.6, resolution: "2560×1664 Liquid Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 500 },
    battery: { capacityWhOrMah: 52.6, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 67W" },
    weightGrams: 1240,
    portsSummary: "MagSafe 3 · 2× Thunderbolt 3/USB4 · 3.5mm",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-air-15-m2",
    canonicalName: "Apple MacBook Air 15 (M2, 2023)",
    shortName: "MacBook Air 15 M2",
    brand: "Apple",
    category: "mac",
    releaseYear: 2023,
    aliases: ["맥북 에어 15 m2", "맥북에어 15 m2", "맥에어 15 m2", "macbook air 15 m2"],
    trims: [
      trim("m2-8-256", "M2 · 8GB · 256GB", "Apple M2 (8코어)", "Apple M2 10코어 GPU", 8, 256, 2600, 9120, 46800, "cb_r23_multi", "metal"),
      trim("m2-16-512", "M2 · 16GB · 512GB", "Apple M2 (8코어)", "Apple M2 10코어 GPU", 16, 512, 2610, 9180, 47200, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (100GB/s)", slotType: "soldered_unified", maxRamGb: 24 },
    display: { sizeInch: 15.3, resolution: "2880×1864 Liquid Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 500 },
    battery: { capacityWhOrMah: 66.5, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 70W" },
    weightGrams: 1510,
    portsSummary: "MagSafe 3 · 2× Thunderbolt 3/USB4 · 3.5mm",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-air-13-m3",
    canonicalName: "Apple MacBook Air 13 (M3, 2024)",
    shortName: "MacBook Air M3",
    brand: "Apple",
    category: "mac",
    releaseYear: 2024,
    aliases: ["맥북 에어 m3", "맥북에어 m3", "맥에어 m3", "m3 에어", "macbook air m3", "macbook air 13 m3"],
    trims: [
      trim("m3-16-256", "M3 · 16GB · 256GB", "Apple M3 (8코어)", "Apple M3 8코어 GPU", 16, 256, 3070, 10200, 44200, "cb_r23_multi", "metal"),
      trim("m3-16-512", "M3 · 16GB · 512GB", "Apple M3 (8코어)", "Apple M3 10코어 GPU", 16, 512, 3080, 10450, 48500, "cb_r23_multi", "metal"),
      trim("m3-24-512", "M3 · 24GB · 512GB", "Apple M3 (8코어)", "Apple M3 10코어 GPU", 24, 512, 3080, 10450, 48500, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (100GB/s)", slotType: "soldered_unified", maxRamGb: 24 },
    display: { sizeInch: 13.6, resolution: "2560×1664 Liquid Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 500 },
    battery: { capacityWhOrMah: 52.6, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 70W" },
    weightGrams: 1240,
    portsSummary: "MagSafe 3 · 2× Thunderbolt 3/USB4 · 3.5mm",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-air-15-m3",
    canonicalName: "Apple MacBook Air 15 (M3, 2024)",
    shortName: "MacBook Air 15 M3",
    brand: "Apple",
    category: "mac",
    releaseYear: 2024,
    aliases: ["맥북 에어 15 m3", "맥북에어 15 m3", "맥에어 15 m3", "macbook air 15 m3"],
    trims: [
      trim("m3-16-256", "M3 · 16GB · 256GB", "Apple M3 (8코어)", "Apple M3 10코어 GPU", 16, 256, 3080, 10600, 48500, "cb_r23_multi", "metal"),
      trim("m3-24-512", "M3 · 24GB · 512GB", "Apple M3 (8코어)", "Apple M3 10코어 GPU", 24, 512, 3080, 10600, 48500, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (100GB/s)", slotType: "soldered_unified", maxRamGb: 24 },
    display: { sizeInch: 15.3, resolution: "2880×1864 Liquid Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 500 },
    battery: { capacityWhOrMah: 66.5, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 70W" },
    weightGrams: 1510,
    portsSummary: "MagSafe 3 · 2× Thunderbolt 3/USB4 · 3.5mm",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-air-13-m4",
    canonicalName: "Apple MacBook Air 13 (M4, 2025)",
    shortName: "MacBook Air M4",
    brand: "Apple",
    category: "mac",
    releaseYear: 2025,
    aliases: ["맥북 에어 m4", "맥북에어 m4", "맥에어 m4", "m4 에어", "맥북 에어", "맥북에어", "macbook air", "macbook air m4", "macbook air 13 m4"],
    trims: [
      trim("m4-16-256", "M4 · 16GB · 256GB", "Apple M4 (10코어)", "Apple M4 8코어 GPU", 16, 256, 3740, 13100, 50200, "cb_r23_multi", "metal"),
      trim("m4-16-512", "M4 · 16GB · 512GB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 16, 512, 3760, 13400, 54800, "cb_r23_multi", "metal"),
      trim("m4-24-512", "M4 · 24GB · 512GB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 24, 512, 3760, 13400, 54800, "cb_r23_multi", "metal"),
      trim("m4-32-1tb", "M4 · 32GB · 1TB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 32, 1024, 3760, 13400, 54800, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리 (120GB/s)", slotType: "soldered_unified", maxRamGb: 32 },
    display: { sizeInch: 13.6, resolution: "2560×1664 Liquid Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 500 },
    battery: { capacityWhOrMah: 53.8, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 70W" },
    weightGrams: 1240,
    portsSummary: "MagSafe 3 · 2× Thunderbolt 4 · 3.5mm",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-air-15-m4",
    canonicalName: "Apple MacBook Air 15 (M4, 2025)",
    shortName: "MacBook Air 15 M4",
    brand: "Apple",
    category: "mac",
    releaseYear: 2025,
    aliases: ["맥북 에어 15 m4", "맥북에어 15 m4", "맥에어 15 m4", "맥북에어 15", "macbook air 15 m4"],
    trims: [
      trim("m4-16-256", "M4 · 16GB · 256GB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 16, 256, 3760, 13650, 54800, "cb_r23_multi", "metal"),
      trim("m4-24-512", "M4 · 24GB · 512GB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 24, 512, 3760, 13650, 54800, "cb_r23_multi", "metal"),
      trim("m4-32-1tb", "M4 · 32GB · 1TB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 32, 1024, 3760, 13650, 54800, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리 (120GB/s)", slotType: "soldered_unified", maxRamGb: 32 },
    display: { sizeInch: 15.3, resolution: "2880×1864 Liquid Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 500 },
    battery: { capacityWhOrMah: 66.5, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 70W" },
    weightGrams: 1510,
    portsSummary: "MagSafe 3 · 2× Thunderbolt 4 · 3.5mm",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-pro-14-m1-pro",
    canonicalName: "Apple MacBook Pro 14 (M1 Pro, 2021)",
    shortName: "MacBook Pro 14 M1 Pro",
    brand: "Apple",
    category: "mac",
    releaseYear: 2021,
    aliases: ["맥북프로 14 m1 pro", "맥북 프로 14 m1 pro", "맥북프로 m1 pro", "맥프레 m1 pro", "m1 pro 14", "macbook pro 14 m1 pro"],
    trims: [
      trim("m1p-8c-16", "M1 Pro 8코어 · 16GB · 512GB", "Apple M1 Pro (8코어)", "Apple M1 Pro 14코어 GPU", 16, 512, 2380, 9650, 62800, "cb_r23_multi", "metal"),
      trim("m1p-10c-16", "M1 Pro 10코어 · 16GB · 1TB", "Apple M1 Pro (10코어)", "Apple M1 Pro 16코어 GPU", 16, 1024, 2400, 12350, 71200, "cb_r23_multi", "metal"),
      trim("m1p-10c-32", "M1 Pro 10코어 · 32GB · 1TB", "Apple M1 Pro (10코어)", "Apple M1 Pro 16코어 GPU", 32, 1024, 2400, 12350, 71200, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (200GB/s)", slotType: "soldered_unified", maxRamGb: 32 },
    display: { sizeInch: 14.2, resolution: "3024×1964 Liquid Retina XDR", panelType: "Mini-LED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 70, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 96W" },
    weightGrams: 1600,
    portsSummary: "MagSafe 3 · 3× Thunderbolt 4 · HDMI 2.0 · SDXC",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-pro-16-m1-pro",
    canonicalName: "Apple MacBook Pro 16 (M1 Pro, 2021)",
    shortName: "MacBook Pro 16 M1 Pro",
    brand: "Apple",
    category: "mac",
    releaseYear: 2021,
    aliases: ["맥북프로 16 m1 pro", "맥북 프로 16 m1 pro", "m1 pro 16", "macbook pro 16 m1 pro"],
    trims: [
      trim("m1p-16-512", "M1 Pro · 16GB · 512GB", "Apple M1 Pro (10코어)", "Apple M1 Pro 16코어 GPU", 16, 512, 2400, 12450, 71500, "cb_r23_multi", "metal"),
      trim("m1p-32-1tb", "M1 Pro · 32GB · 1TB", "Apple M1 Pro (10코어)", "Apple M1 Pro 16코어 GPU", 32, 1024, 2400, 12450, 71500, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (200GB/s)", slotType: "soldered_unified", maxRamGb: 32 },
    display: { sizeInch: 16.2, resolution: "3456×2234 Liquid Retina XDR", panelType: "Mini-LED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 100, unit: "Wh", chargingSpec: "MagSafe 3 140W · USB-C PD" },
    weightGrams: 2100,
    portsSummary: "MagSafe 3 · 3× Thunderbolt 4 · HDMI 2.0 · SDXC",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-pro-14-m2-pro",
    canonicalName: "Apple MacBook Pro 14 (M2 Pro, 2023)",
    shortName: "MacBook Pro 14 M2 Pro",
    brand: "Apple",
    category: "mac",
    releaseYear: 2023,
    aliases: ["맥북프로 14 m2 pro", "맥북 프로 14 m2 pro", "맥북프로 m2 pro", "m2 pro 14", "macbook pro 14 m2 pro"],
    trims: [
      trim("m2p-10c-16", "M2 Pro 10코어 · 16GB · 512GB", "Apple M2 Pro (10코어)", "Apple M2 Pro 16코어 GPU", 16, 512, 2640, 12100, 73500, "cb_r23_multi", "metal"),
      trim("m2p-12c-16", "M2 Pro 12코어 · 16GB · 1TB", "Apple M2 Pro (12코어)", "Apple M2 Pro 19코어 GPU", 16, 1024, 2650, 14850, 82400, "cb_r23_multi", "metal"),
      trim("m2p-12c-32", "M2 Pro 12코어 · 32GB · 1TB", "Apple M2 Pro (12코어)", "Apple M2 Pro 19코어 GPU", 32, 1024, 2650, 14850, 82400, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (200GB/s)", slotType: "soldered_unified", maxRamGb: 32 },
    display: { sizeInch: 14.2, resolution: "3024×1964 Liquid Retina XDR", panelType: "Mini-LED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 70, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 96W" },
    weightGrams: 1600,
    portsSummary: "MagSafe 3 · 3× Thunderbolt 4 · HDMI 2.1 · SDXC",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-pro-14-m3-pro",
    canonicalName: "Apple MacBook Pro 14 (M3 Pro, 2023)",
    shortName: "MacBook Pro 14 M3 Pro",
    brand: "Apple",
    category: "mac",
    releaseYear: 2023,
    aliases: ["맥북프로 14 m3 pro", "맥북 프로 14 m3 pro", "맥북프로 m3 pro", "m3 pro 14", "macbook pro 14 m3 pro"],
    trims: [
      trim("m3p-11c-18", "M3 Pro 11코어 · 18GB · 512GB", "Apple M3 Pro (11코어)", "Apple M3 Pro 14코어 GPU", 18, 512, 3080, 14200, 68200, "cb_r23_multi", "metal"),
      trim("m3p-12c-18", "M3 Pro 12코어 · 18GB · 1TB", "Apple M3 Pro (12코어)", "Apple M3 Pro 18코어 GPU", 18, 1024, 3090, 15200, 78500, "cb_r23_multi", "metal"),
      trim("m3p-12c-36", "M3 Pro 12코어 · 36GB · 1TB", "Apple M3 Pro (12코어)", "Apple M3 Pro 18코어 GPU", 36, 1024, 3090, 15200, 78500, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (150GB/s)", slotType: "soldered_unified", maxRamGb: 36 },
    display: { sizeInch: 14.2, resolution: "3024×1964 Liquid Retina XDR", panelType: "Mini-LED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 72.4, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 96W" },
    weightGrams: 1610,
    portsSummary: "MagSafe 3 · 3× Thunderbolt 4 · HDMI 2.1 · SDXC",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-pro-14-m4",
    canonicalName: "Apple MacBook Pro 14 (M4, 2024)",
    shortName: "MacBook Pro 14 M4",
    brand: "Apple",
    category: "mac",
    releaseYear: 2024,
    aliases: ["맥북프로 14 m4", "맥북 프로 14 m4", "맥북프로 m4", "맥북 프로 m4", "맥프레 m4", "맥북프로", "macbook pro m4", "macbook pro 14 m4"],
    trims: [
      trim("m4-16-512", "M4 · 16GB · 512GB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 16, 512, 3760, 13800, 54800, "cb_r23_multi", "metal"),
      trim("m4-24-512", "M4 · 24GB · 512GB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 24, 512, 3760, 13800, 54800, "cb_r23_multi", "metal"),
      trim("m4-24-1tb", "M4 · 24GB · 1TB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 24, 1024, 3760, 13800, 54800, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리 (120GB/s)", slotType: "soldered_unified", maxRamGb: 32 },
    display: { sizeInch: 14.2, resolution: "3024×1964 Liquid Retina XDR", panelType: "Mini-LED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 72.4, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 96W" },
    weightGrams: 1550,
    portsSummary: "MagSafe 3 · 3× Thunderbolt 4 · HDMI 2.1 · SDXC",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-pro-14-m4-pro",
    canonicalName: "Apple MacBook Pro 14 (M4 Pro, 2024)",
    shortName: "MacBook Pro 14 M4 Pro",
    brand: "Apple",
    category: "mac",
    releaseYear: 2024,
    aliases: ["맥북프로 14 m4 pro", "맥북 프로 14 m4 pro", "맥북프로 m4 pro", "맥북프로 m4 프로", "m4 pro 14", "macbook pro 14 m4 pro", "macbook pro m4 pro"],
    trims: [
      trim("m4p-12c-24", "M4 Pro 12코어 · 24GB · 512GB", "Apple M4 Pro (12코어)", "Apple M4 Pro 16코어 GPU", 24, 512, 3840, 19400, 96500, "cb_r23_multi", "metal"),
      trim("m4p-14c-24", "M4 Pro 14코어 · 24GB · 1TB", "Apple M4 Pro (14코어)", "Apple M4 Pro 20코어 GPU", 24, 1024, 3860, 21500, 111000, "cb_r23_multi", "metal"),
      trim("m4p-14c-48", "M4 Pro 14코어 · 48GB · 1TB", "Apple M4 Pro (14코어)", "Apple M4 Pro 20코어 GPU", 48, 1024, 3860, 21500, 111000, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리 (273GB/s)", slotType: "soldered_unified", maxRamGb: 48 },
    display: { sizeInch: 14.2, resolution: "3024×1964 Liquid Retina XDR", panelType: "Mini-LED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 72.4, unit: "Wh", chargingSpec: "MagSafe 3 · USB-C PD 96W" },
    weightGrams: 1600,
    portsSummary: "MagSafe 3 · 3× Thunderbolt 5 · HDMI 2.1 · SDXC",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-pro-16-m4-pro",
    canonicalName: "Apple MacBook Pro 16 (M4 Pro, 2024)",
    shortName: "MacBook Pro 16 M4 Pro",
    brand: "Apple",
    category: "mac",
    releaseYear: 2024,
    aliases: ["맥북프로 16 m4 pro", "맥북 프로 16 m4 pro", "m4 pro 16", "macbook pro 16 m4 pro"],
    trims: [
      trim("m4p-24-512", "M4 Pro · 24GB · 512GB", "Apple M4 Pro (14코어)", "Apple M4 Pro 20코어 GPU", 24, 512, 3860, 21800, 111500, "cb_r23_multi", "metal"),
      trim("m4p-48-1tb", "M4 Pro · 48GB · 1TB", "Apple M4 Pro (14코어)", "Apple M4 Pro 20코어 GPU", 48, 1024, 3860, 21800, 111500, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리 (273GB/s)", slotType: "soldered_unified", maxRamGb: 48 },
    display: { sizeInch: 16.2, resolution: "3456×2234 Liquid Retina XDR", panelType: "Mini-LED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 100, unit: "Wh", chargingSpec: "MagSafe 3 140W · USB-C PD" },
    weightGrams: 2140,
    portsSummary: "MagSafe 3 · 3× Thunderbolt 5 · HDMI 2.1 · SDXC",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "macbook-pro-16-m4-max",
    canonicalName: "Apple MacBook Pro 16 (M4 Max, 2024)",
    shortName: "MacBook Pro 16 M4 Max",
    brand: "Apple",
    category: "mac",
    releaseYear: 2024,
    aliases: ["맥북프로 16 m4 max", "맥북 프로 16 m4 max", "맥북프로 m4 max", "m4 max 16", "macbook pro 16 m4 max"],
    trims: [
      trim("m4m-36-1tb", "M4 Max 14코어 · 36GB · 1TB", "Apple M4 Max (14코어)", "Apple M4 Max 32코어 GPU", 36, 1024, 3900, 23400, 152000, "cb_r23_multi", "metal"),
      trim("m4m-48-1tb", "M4 Max 16코어 · 48GB · 1TB", "Apple M4 Max (16코어)", "Apple M4 Max 40코어 GPU", 48, 1024, 3920, 25600, 185000, "cb_r23_multi", "metal"),
      trim("m4m-64-2tb", "M4 Max 16코어 · 64GB · 2TB", "Apple M4 Max (16코어)", "Apple M4 Max 40코어 GPU", 64, 2048, 3920, 25600, 185000, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리 (546GB/s)", slotType: "soldered_unified", maxRamGb: 128 },
    display: { sizeInch: 16.2, resolution: "3456×2234 Liquid Retina XDR", panelType: "Mini-LED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 100, unit: "Wh", chargingSpec: "MagSafe 3 140W · USB-C PD" },
    weightGrams: 2150,
    portsSummary: "MagSafe 3 · 3× Thunderbolt 5 · HDMI 2.1 · SDXC",
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "mac-mini-m1",
    canonicalName: "Apple Mac mini (M1, 2020)",
    shortName: "Mac mini M1",
    brand: "Apple",
    category: "mac",
    releaseYear: 2020,
    aliases: ["맥미니 m1", "맥 미니 m1", "m1 맥미니", "mac mini m1"],
    trims: [
      trim("m1-8-256", "M1 · 8GB · 256GB", "Apple M1 (8코어)", "Apple M1 8코어 GPU", 8, 256, 2360, 7820, 34000, "cb_r23_multi", "metal"),
      trim("m1-16-512", "M1 · 16GB · 512GB", "Apple M1 (8코어)", "Apple M1 8코어 GPU", 16, 512, 2360, 7820, 34000, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR4X 통합 메모리 (68GB/s)", slotType: "soldered_unified", maxRamGb: 16 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 39, unit: "W", chargingSpec: "내장 전원 어댑터 (최대 부하 39W)" },
    weightGrams: 1200,
    portsSummary: "2× Thunderbolt 3 · 2× USB-A · HDMI 2.0 · 이더넷",
    sources: ["Apple Support", "Geekbench 6 DB"],
  },
  {
    slug: "mac-mini-m2",
    canonicalName: "Apple Mac mini (M2, 2023)",
    shortName: "Mac mini M2",
    brand: "Apple",
    category: "mac",
    releaseYear: 2023,
    aliases: ["맥미니 m2", "맥 미니 m2", "m2 맥미니", "mac mini m2"],
    trims: [
      trim("m2-8-256", "M2 · 8GB · 256GB", "Apple M2 (8코어)", "Apple M2 10코어 GPU", 8, 256, 2610, 9100, 46800, "cb_r23_multi", "metal"),
      trim("m2-16-512", "M2 · 16GB · 512GB", "Apple M2 (8코어)", "Apple M2 10코어 GPU", 16, 512, 2610, 9100, 46800, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (100GB/s)", slotType: "soldered_unified", maxRamGb: 24 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 42, unit: "W", chargingSpec: "내장 전원 어댑터 (최대 부하 42W)" },
    weightGrams: 1180,
    portsSummary: "2× Thunderbolt 4 · 2× USB-A · HDMI 2.0 · 이더넷",
    sources: ["Apple Support", "Geekbench 6 DB"],
  },
  {
    slug: "mac-mini-m4",
    canonicalName: "Apple Mac mini (M4, 2024)",
    shortName: "Mac mini M4",
    brand: "Apple",
    category: "mac",
    releaseYear: 2024,
    aliases: ["맥미니 m4", "맥 미니 m4", "m4 맥미니", "맥미니", "mac mini m4", "mac mini"],
    trims: [
      trim("m4-16-256", "M4 · 16GB · 256GB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 16, 256, 3760, 13850, 54800, "cb_r23_multi", "metal"),
      trim("m4-24-512", "M4 · 24GB · 512GB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 24, 512, 3760, 13850, 54800, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리 (120GB/s)", slotType: "soldered_unified", maxRamGb: 32 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 65, unit: "W", chargingSpec: "내장 전원 어댑터 (최대 부하 65W)" },
    weightGrams: 670,
    portsSummary: "전면 2× USB-C · 후면 3× Thunderbolt 4 · HDMI 2.1 · 이더넷",
    sources: ["Apple Support", "Geekbench 6 DB"],
  },
  {
    slug: "mac-mini-m4-pro",
    canonicalName: "Apple Mac mini (M4 Pro, 2024)",
    shortName: "Mac mini M4 Pro",
    brand: "Apple",
    category: "mac",
    releaseYear: 2024,
    aliases: ["맥미니 m4 pro", "맥미니 m4 프로", "맥 미니 m4 pro", "mac mini m4 pro"],
    trims: [
      trim("m4p-24-512", "M4 Pro 12코어 · 24GB · 512GB", "Apple M4 Pro (12코어)", "Apple M4 Pro 16코어 GPU", 24, 512, 3840, 19500, 96500, "cb_r23_multi", "metal"),
      trim("m4p-48-1tb", "M4 Pro 14코어 · 48GB · 1TB", "Apple M4 Pro (14코어)", "Apple M4 Pro 20코어 GPU", 48, 1024, 3860, 21500, 111000, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리 (273GB/s)", slotType: "soldered_unified", maxRamGb: 64 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 85, unit: "W", chargingSpec: "내장 전원 어댑터 (최대 부하 85W)" },
    weightGrams: 730,
    portsSummary: "전면 2× USB-C · 후면 3× Thunderbolt 5 · HDMI 2.1 · 이더넷",
    sources: ["Apple Support", "Geekbench 6 DB"],
  },
  {
    slug: "mac-studio-m2-max",
    canonicalName: "Apple Mac Studio (M2 Max, 2023)",
    shortName: "Mac Studio M2 Max",
    brand: "Apple",
    category: "mac",
    releaseYear: 2023,
    aliases: ["맥스튜디오 m2 max", "맥 스튜디오 m2 max", "mac studio m2 max"],
    trims: [
      trim("m2m-32-512", "M2 Max · 32GB · 512GB", "Apple M2 Max (12코어)", "Apple M2 Max 30코어 GPU", 32, 512, 2670, 15100, 116000, "cb_r23_multi", "metal"),
      trim("m2m-64-1tb", "M2 Max · 64GB · 1TB", "Apple M2 Max (12코어)", "Apple M2 Max 38코어 GPU", 64, 1024, 2680, 15200, 134000, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리 (400GB/s)", slotType: "soldered_unified", maxRamGb: 96 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 125, unit: "W", chargingSpec: "내장 전원 어댑터 (최대 부하 125W)" },
    weightGrams: 2700,
    portsSummary: "전면 2× USB-C · SDXC · 후면 4× Thunderbolt 4 · HDMI 2.1 · 10Gb 이더넷",
    sources: ["Apple Support", "Geekbench 6 DB"],
  },
  {
    slug: "mac-studio-m4-max",
    canonicalName: "Apple Mac Studio (M4 Max, 2025)",
    shortName: "Mac Studio M4 Max",
    brand: "Apple",
    category: "mac",
    releaseYear: 2025,
    aliases: ["맥스튜디오 m4 max", "맥 스튜디오 m4 max", "맥스튜디오", "mac studio m4 max", "mac studio"],
    trims: [
      trim("m4m-36-512", "M4 Max 14코어 · 36GB · 512GB", "Apple M4 Max (14코어)", "Apple M4 Max 32코어 GPU", 36, 512, 3910, 23600, 154000, "cb_r23_multi", "metal"),
      trim("m4m-64-1tb", "M4 Max 16코어 · 64GB · 1TB", "Apple M4 Max (16코어)", "Apple M4 Max 40코어 GPU", 64, 1024, 3930, 25900, 188000, "cb_r23_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리 (546GB/s)", slotType: "soldered_unified", maxRamGb: 128 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 145, unit: "W", chargingSpec: "내장 전원 어댑터 (최대 부하 145W)" },
    weightGrams: 2740,
    portsSummary: "전면 2× USB-C · SDXC · 후면 4× Thunderbolt 5 · HDMI 2.1 · 10Gb 이더넷",
    sources: ["Apple Support", "Geekbench 6 DB"],
  },

  // --------------------------------------------------------------------------
  // WINDOWS LAPTOPS — THINKPAD (CHASSIS-SEPARATED, EXACT FACTORY TRIMS)
  // --------------------------------------------------------------------------
  {
    slug: "thinkpad-t480",
    canonicalName: "Lenovo ThinkPad T480",
    shortName: "ThinkPad T480",
    brand: "Lenovo",
    category: "laptop",
    releaseYear: 2018,
    aliases: ["씽크패드 t480", "싱크패드 t480", "씽패 t480", "레노버 t480", "thinkpad t480", "t480"],
    trims: [
      trim("t480-8250u-8", "i5-8250U · UHD 620 · 8GB", "Intel Core i5-8250U (4코어 8스레드)", "Intel UHD Graphics 620", 8, 256, 1050, 2950, 385, "cb_r23_multi", "timespy"),
      trim("t480-8350u-16", "i5-8350U · UHD 620 · 16GB", "Intel Core i5-8350U (4코어 8스레드 vPro)", "Intel UHD Graphics 620", 16, 256, 1120, 3150, 400, "cb_r23_multi", "timespy"),
      trim("t480-8550u-16", "i7-8550U · UHD 620 · 16GB", "Intel Core i7-8550U (4코어 8스레드)", "Intel UHD Graphics 620", 16, 512, 1180, 3380, 415, "cb_r23_multi", "timespy"),
      trim("t480-8650u-mx150", "i7-8650U · MX150 · 32GB", "Intel Core i7-8650U (4코어 8스레드 vPro)", "NVIDIA GeForce MX150 (2GB)", 32, 512, 1220, 3520, 1180, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "DDR4-2400 SODIMM (2슬롯)", slotType: "sodimm_2slot", maxRamGb: 64 },
    display: {
      sizeInch: 14.0,
      resolution: "1920×1080 FHD (WQHD 2560×1440 300nits 옵션)",
      panelType: "IPS",
      refreshHz: 60,
      brightnessNits: 250,
      note: "기본 FHD IPS 250nits · 상위 WQHD IPS 300nits",
    },
    battery: { capacityWhOrMah: 72, unit: "Wh", chargingSpec: "내장 24Wh + 탈착식 48Wh PowerBridge (USB-C PD 65W)" },
    weightGrams: 1650,
    portsSummary: "1× Thunderbolt 3 · 1× USB-C · 2× USB-A · HDMI 1.4b · RJ-45 · SD",
    sources: ["Lenovo PSREF", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "thinkpad-t480s",
    canonicalName: "Lenovo ThinkPad T480s",
    shortName: "ThinkPad T480s",
    brand: "Lenovo",
    category: "laptop",
    releaseYear: 2018,
    aliases: ["씽크패드 t480s", "싱크패드 t480s", "씽패 t480s", "thinkpad t480s", "t480s"],
    trims: [
      trim("t480s-8350u-16", "i5-8350U · UHD 620 · 16GB", "Intel Core i5-8350U (4코어 8스레드)", "Intel UHD Graphics 620", 16, 256, 1130, 3260, 405, "cb_r23_multi", "timespy"),
      trim("t480s-8650u-24", "i7-8650U · UHD 620 · 24GB", "Intel Core i7-8650U (4코어 8스레드)", "Intel UHD Graphics 620", 24, 512, 1225, 3620, 425, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "DDR4-2400 (온보드 8GB + 1 SODIMM)", slotType: "sodimm_1slot", maxRamGb: 40 },
    display: { sizeInch: 14.0, resolution: "1920×1080 FHD", panelType: "IPS", refreshHz: 60, brightnessNits: 250 },
    battery: { capacityWhOrMah: 57, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1320,
    portsSummary: "1× Thunderbolt 3 · 1× USB-C · 2× USB-A · HDMI · RJ-45 · SD",
    sources: ["Lenovo PSREF", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "thinkpad-t14-gen5",
    canonicalName: "Lenovo ThinkPad T14 Gen 5",
    shortName: "ThinkPad T14 Gen 5",
    brand: "Lenovo",
    category: "laptop",
    releaseYear: 2024,
    aliases: ["씽크패드 t14 gen 5", "씽패 t14 gen 5", "씽패 t14 5세대", "씽패 t14", "thinkpad t14 gen 5", "thinkpad t14"],
    trims: [
      trim("t14g5-125u-16", "Ultra 5 125U · Intel Graphics · 16GB", "Intel Core Ultra 5 125U (12코어)", "Intel Graphics 4-Core", 16, 512, 2210, 9400, 1850, "cb_r23_multi", "timespy"),
      trim("t14g5-155u-32", "Ultra 7 155U · Intel Graphics · 32GB", "Intel Core Ultra 7 155U (12코어)", "Intel Graphics 4-Core", 32, 512, 2320, 10200, 1980, "cb_r23_multi", "timespy"),
      trim("t14g5-8840u-32", "Ryzen 7 PRO 8840U · 780M · 32GB", "AMD Ryzen 7 PRO 8840U (8코어 16스레드)", "AMD Radeon 780M", 32, 1024, 2540, 13400, 3050, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "DDR5-5600 SODIMM (2슬롯)", slotType: "sodimm_2slot", maxRamGb: 64 },
    display: { sizeInch: 14.0, resolution: "1920×1200 WUXGA (16:10)", panelType: "IPS", refreshHz: 60, brightnessNits: 400 },
    battery: { capacityWhOrMah: 52.5, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1310,
    portsSummary: "2× Thunderbolt 4 · 2× USB-A · HDMI 2.1 · RJ-45",
    sources: ["Lenovo PSREF", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "thinkpad-x1-carbon-gen12",
    canonicalName: "Lenovo ThinkPad X1 Carbon Gen 12",
    shortName: "X1 Carbon Gen 12",
    brand: "Lenovo",
    category: "laptop",
    releaseYear: 2024,
    aliases: ["엑스원 카본", "엑스원 카본 12세대", "x1 카본", "x1 카본 12세대", "씽패 x1 카본", "thinkpad x1 carbon", "thinkpad x1 carbon gen 12", "x1 carbon gen 12"],
    trims: [
      trim("x1g12-155u-16", "Ultra 7 155U · Intel Graphics · 16GB", "Intel Core Ultra 7 155U (12코어)", "Intel Graphics 4-Core", 16, 512, 2320, 9800, 1980, "cb_r23_multi", "timespy"),
      trim("x1g12-155h-32", "Ultra 7 155H · Arc · 32GB", "Intel Core Ultra 7 155H (16코어)", "Intel Arc 8-Core iGPU", 32, 1024, 2380, 12800, 3380, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-6400 (온보드)", slotType: "soldered_fixed", maxRamGb: 64 },
    display: { sizeInch: 14.0, resolution: "2880×1800 2.8K (WUXGA IPS 옵션)", panelType: "OLED", refreshHz: 120, brightnessNits: 400 },
    battery: { capacityWhOrMah: 57, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1090,
    portsSummary: "2× Thunderbolt 4 · 2× USB-A · HDMI 2.1",
    sources: ["Lenovo PSREF", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "thinkpad-p14s-gen5-intel",
    canonicalName: "Lenovo ThinkPad P14s Gen 5 (Intel)",
    shortName: "ThinkPad P14s Gen 5 (Intel)",
    brand: "Lenovo",
    category: "laptop",
    releaseYear: 2024,
    aliases: [
      "thinkpad p14s gen 5",
      "thinkpad p14s gen 5 intel",
      "lenovo thinkpad p14s gen 5",
      "씽크패드 p14s gen 5",
      "씽패 p14s gen 5",
      "씽패 p14s",
      "p14s gen 5",
      "p14s gen 5 intel",
    ],
    // STRICT FACTORY TRIMS ONLY: Intel Arc iGPU or single discrete RTX 500 Ada (ZERO RTX 1000/2000/3000 Ada!)
    // Slim 14.5" chassis thermal ceiling: CB R23 Multi ~14,200 (155H) vs P16v Gen 2's ~16,500
    trims: [
      trim("p14sg5i-155h-arc-16", "Ultra 7 155H · Arc 내장 · 16GB", "Intel Core Ultra 7 155H (16코어)", "Intel Arc 8-Core iGPU", 16, 512, 2370, 14200, 3420, "cb_r23_multi", "timespy"),
      trim("p14sg5i-155h-rtx500-32", "Ultra 7 155H · RTX 500 Ada · 32GB", "Intel Core Ultra 7 155H (16코어)", "NVIDIA RTX 500 Ada (4GB)", 32, 1024, 2370, 14200, 5650, "cb_r23_multi", "timespy"),
      trim("p14sg5i-185h-rtx500-64", "Ultra 9 185H · RTX 500 Ada · 64GB", "Intel Core Ultra 9 185H (16코어)", "NVIDIA RTX 500 Ada (4GB)", 64, 1024, 2440, 15100, 5750, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "DDR5-5600 SODIMM (2슬롯)", slotType: "sodimm_2slot", maxRamGb: 96 },
    display: { sizeInch: 14.5, resolution: "3072×1920 3K (16:10)", panelType: "IPS", refreshHz: 120, brightnessNits: 430 },
    battery: { capacityWhOrMah: 75, unit: "Wh", chargingSpec: "USB-C PD 135W (57Wh/75Wh 옵션)" },
    weightGrams: 1610,
    portsSummary: "2× Thunderbolt 4 · 2× USB-A · HDMI 2.1 · RJ-45",
    sources: ["Lenovo PSREF", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "thinkpad-p14s-gen5-amd",
    canonicalName: "Lenovo ThinkPad P14s Gen 5 (AMD)",
    shortName: "ThinkPad P14s Gen 5 (AMD)",
    brand: "Lenovo",
    category: "laptop",
    releaseYear: 2024,
    aliases: [
      "thinkpad p14s gen 5 amd",
      "lenovo thinkpad p14s gen 5 amd",
      "씽크패드 p14s gen 5 amd",
      "씽패 p14s amd",
      "p14s gen 5 amd",
    ],
    // Separate 14.0" 1.31kg AMD chassis: ONLY Ryzen PRO 8840HS + Radeon 780M iGPU (NO Intel, NO RTX!)
    trims: [
      trim("p14sg5a-8840hs-16", "Ryzen 7 PRO 8840HS · 780M · 16GB", "AMD Ryzen 7 PRO 8840HS (8코어 16스레드)", "AMD Radeon 780M", 16, 512, 2580, 14800, 3150, "cb_r23_multi", "timespy"),
      trim("p14sg5a-8840hs-32", "Ryzen 7 PRO 8840HS · 780M · 32GB", "AMD Ryzen 7 PRO 8840HS (8코어 16스레드)", "AMD Radeon 780M", 32, 1024, 2580, 14800, 3150, "cb_r23_multi", "timespy"),
      trim("p14sg5a-8840hs-64", "Ryzen 7 PRO 8840HS · 780M · 64GB", "AMD Ryzen 7 PRO 8840HS (8코어 16스레드)", "AMD Radeon 780M", 64, 1024, 2580, 14800, 3150, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "DDR5-5600 SODIMM (2슬롯)", slotType: "sodimm_2slot", maxRamGb: 96 },
    display: { sizeInch: 14.0, resolution: "1920×1200 WUXGA (2.8K OLED 옵션)", panelType: "IPS", refreshHz: 60, brightnessNits: 400 },
    battery: { capacityWhOrMah: 52.5, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1310,
    portsSummary: "2× USB4 · 2× USB-A · HDMI 2.1 · RJ-45",
    sources: ["Lenovo PSREF", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "thinkpad-p16v-gen2",
    canonicalName: "Lenovo ThinkPad P16v Gen 2",
    shortName: "ThinkPad P16v Gen 2",
    brand: "Lenovo",
    category: "laptop",
    releaseYear: 2024,
    aliases: ["thinkpad p16v gen 2", "lenovo thinkpad p16v gen 2", "씽크패드 p16v gen 2", "씽패 p16v gen 2", "씽패 p16v", "p16v gen 2"],
    // 16.0" 2.22kg dual-fan workstation chassis: CB R23 Multi ~16,500 (155H) + Arc / RTX 1000 / 2000 / 3000 Ada
    trims: [
      trim("p16vg2-155h-arc-16", "Ultra 7 155H · Arc 내장 · 16GB", "Intel Core Ultra 7 155H (16코어)", "Intel Arc 8-Core iGPU", 16, 512, 2410, 16500, 3520, "cb_r23_multi", "timespy"),
      trim("p16vg2-155h-rtx1000-32", "Ultra 7 155H · RTX 1000 Ada · 32GB", "Intel Core Ultra 7 155H (16코어)", "NVIDIA RTX 1000 Ada (6GB)", 32, 1024, 2410, 16500, 7450, "cb_r23_multi", "timespy"),
      trim("p16vg2-165h-rtx2000-32", "Ultra 7 165H · RTX 2000 Ada · 32GB", "Intel Core Ultra 7 165H (16코어)", "NVIDIA RTX 2000 Ada (8GB)", 32, 1024, 2460, 17100, 9650, "cb_r23_multi", "timespy"),
      trim("p16vg2-185h-rtx3000-64", "Ultra 9 185H · RTX 3000 Ada · 64GB", "Intel Core Ultra 9 185H (16코어)", "NVIDIA RTX 3000 Ada (8GB)", 64, 2048, 2510, 17900, 11850, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "DDR5-5600 SODIMM (2슬롯)", slotType: "sodimm_2slot", maxRamGb: 96 },
    display: { sizeInch: 16.0, resolution: "1920×1200 WUXGA (4K IPS 800nits 옵션)", panelType: "IPS", refreshHz: 60, brightnessNits: 300 },
    battery: { capacityWhOrMah: 90, unit: "Wh", chargingSpec: "전용 170W 어댑터 · USB-C PD 보조 충전" },
    weightGrams: 2220,
    portsSummary: "2× Thunderbolt 4 · 1× USB-A · HDMI 2.1 · RJ-45 · SD Express",
    sources: ["Lenovo PSREF", "Notebookcheck", "Geekbench 6 DB"],
  },

  // --------------------------------------------------------------------------
  // WINDOWS LAPTOPS — SAMSUNG GALAXY BOOK / LG GRAM / ASUS ZENBOOK & ZEPHYRUS
  // --------------------------------------------------------------------------
  {
    slug: "galaxy-book3-pro-14",
    canonicalName: "Samsung Galaxy Book3 Pro 14",
    shortName: "Galaxy Book3 Pro 14",
    brand: "Samsung",
    category: "laptop",
    releaseYear: 2023,
    aliases: ["갤럭시북3 프로", "갤북3프로", "갤북3 프로", "갤럭시북3 프로 14", "galaxy book3 pro", "galaxy book3 pro 14"],
    trims: [
      trim("gb3p-1340p-16", "i5-1340P · Iris Xe · 16GB", "Intel Core i5-1340P (12코어)", "Intel Iris Xe Graphics", 16, 512, 2210, 10200, 1480, "cb_r23_multi", "timespy"),
      trim("gb3p-1360p-16", "i7-1360P · Iris Xe · 16GB", "Intel Core i7-1360P (12코어)", "Intel Iris Xe Graphics", 16, 512, 2340, 11200, 1690, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5 (온보드)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 14.0, resolution: "2880×1800 3K AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 400 },
    battery: { capacityWhOrMah: 63, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1170,
    portsSummary: "2× Thunderbolt 4 · 1× USB-A · HDMI · MicroSD",
    sources: ["Samsung Official", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "galaxy-book4-pro-14",
    canonicalName: "Samsung Galaxy Book4 Pro 14",
    shortName: "Galaxy Book4 Pro 14",
    brand: "Samsung",
    category: "laptop",
    releaseYear: 2024,
    aliases: ["갤럭시북4 프로", "갤북4프로", "갤북4 프로", "갤럭시북4 프로 14", "galaxy book4 pro", "galaxy book4 pro 14"],
    trims: [
      trim("gb4p-125h-16", "Ultra 5 125H · Arc 내장 · 16GB", "Intel Core Ultra 5 125H (14코어)", "Intel Arc 7-Core iGPU", 16, 512, 2240, 13400, 3150, "cb_r23_multi", "timespy"),
      trim("gb4p-155h-16", "Ultra 7 155H · Arc 내장 · 16GB", "Intel Core Ultra 7 155H (16코어)", "Intel Arc 8-Core iGPU", 16, 512, 2380, 14800, 3420, "cb_r23_multi", "timespy"),
      trim("gb4p-155h-32", "Ultra 7 155H · Arc 내장 · 32GB", "Intel Core Ultra 7 155H (16코어)", "Intel Arc 8-Core iGPU", 32, 1024, 2380, 14800, 3420, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X (온보드)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 14.0, resolution: "2880×1800 3K 저반사 AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 400 },
    battery: { capacityWhOrMah: 63, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1230,
    portsSummary: "2× Thunderbolt 4 · 1× USB-A · HDMI 2.1 · MicroSD",
    sources: ["Samsung Official", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "galaxy-book4-ultra-16",
    canonicalName: "Samsung Galaxy Book4 Ultra 16",
    shortName: "Galaxy Book4 Ultra",
    brand: "Samsung",
    category: "laptop",
    releaseYear: 2024,
    aliases: ["갤럭시북4 울트라", "갤북4울트라", "galaxy book4 ultra", "galaxy book4 ultra 16"],
    trims: [
      trim("gb4u-155h-4050-16", "Ultra 7 155H · RTX 4050 · 16GB", "Intel Core Ultra 7 155H (16코어)", "NVIDIA GeForce RTX 4050 Laptop (6GB)", 16, 512, 2390, 16100, 8150, "cb_r23_multi", "timespy"),
      trim("gb4u-185h-4070-32", "Ultra 9 185H · RTX 4070 · 32GB", "Intel Core Ultra 9 185H (16코어)", "NVIDIA GeForce RTX 4070 Laptop (8GB)", 32, 1024, 2480, 17400, 11400, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X (온보드)", slotType: "soldered_fixed", maxRamGb: 64 },
    display: { sizeInch: 16.0, resolution: "2880×1800 3K 저반사 AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 400 },
    battery: { capacityWhOrMah: 76, unit: "Wh", chargingSpec: "USB-C PD 140W" },
    weightGrams: 1860,
    portsSummary: "2× Thunderbolt 4 · 1× USB-A · HDMI 2.1 · MicroSD",
    sources: ["Samsung Official", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "galaxy-book5-pro-14",
    canonicalName: "Samsung Galaxy Book5 Pro 14",
    shortName: "Galaxy Book5 Pro 14",
    brand: "Samsung",
    category: "laptop",
    releaseYear: 2025,
    aliases: ["갤럭시북5 프로", "갤북5프로", "갤북5 프로", "갤럭시북5 프로 14", "galaxy book5 pro", "galaxy book5 pro 14"],
    trims: [
      trim("gb5p-226v-16", "Ultra 5 226V · Arc 130V · 16GB", "Intel Core Ultra 5 226V (8코어 Lunar Lake)", "Intel Arc 130V iGPU", 16, 512, 2560, 10100, 3250, "cb_r23_multi", "timespy"),
      trim("gb5p-258v-32", "Ultra 7 258V · Arc 140V · 32GB", "Intel Core Ultra 7 258V (8코어 Lunar Lake)", "Intel Arc 140V iGPU", 32, 1024, 2720, 11100, 3890, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-8533 (온패키지)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 14.0, resolution: "2880×1800 3K 저반사 AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 400 },
    battery: { capacityWhOrMah: 63.1, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1230,
    portsSummary: "2× Thunderbolt 4 · 1× USB-A · HDMI 2.1 · MicroSD",
    sources: ["Samsung Official", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "lg-gram-16-2025",
    canonicalName: "LG gram 16 (2025)",
    shortName: "LG gram 16 (2025)",
    brand: "LG",
    category: "laptop",
    releaseYear: 2025,
    aliases: ["그램 16", "그램16", "lg 그램 16", "그램 16 2025", "lg gram 16", "lg gram 16 2025"],
    trims: [
      trim("gram16-225h-16", "Ultra 5 225H · Arc · 16GB", "Intel Core Ultra 5 225H (14코어 Arrow Lake)", "Intel Arc 130T iGPU", 16, 512, 2740, 15400, 3420, "cb_r23_multi", "timespy"),
      trim("gram16-255h-32", "Ultra 7 255H · Arc · 32GB", "Intel Core Ultra 7 255H (16코어 Arrow Lake)", "Intel Arc 140T iGPU", 32, 1024, 2860, 17200, 3980, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-8400 (온보드)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 16.0, resolution: "2560×1600 WQXGA 안티글레어", panelType: "IPS", refreshHz: 60, brightnessNits: 350 },
    battery: { capacityWhOrMah: 77, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1199,
    portsSummary: "2× Thunderbolt 4 · 2× USB-A · HDMI 2.1",
    sources: ["LG Electronics", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "lg-gram-pro-16-2025",
    canonicalName: "LG gram Pro 16 (2025)",
    shortName: "LG gram Pro 16",
    brand: "LG",
    category: "laptop",
    releaseYear: 2025,
    aliases: ["그램 프로 16", "그램프로 16", "lg 그램 프로 16", "lg gram pro 16", "lg gram pro 16 2025"],
    trims: [
      trim("grampro-258v-32", "Ultra 7 258V · Arc 140V · 32GB", "Intel Core Ultra 7 258V (8코어 Lunar Lake)", "Intel Arc 140V iGPU", 32, 1024, 2720, 11100, 3890, "cb_r23_multi", "timespy"),
      trim("grampro-255h-32", "Ultra 7 255H · Arc 140T · 32GB", "Intel Core Ultra 7 255H (16코어 Arrow Lake)", "Intel Arc 140T iGPU", 32, 1024, 2860, 17600, 4050, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-8533 (온보드)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 16.0, resolution: "2560×1600 WQXGA 안티글레어", panelType: "IPS", refreshHz: 144, brightnessNits: 400 },
    battery: { capacityWhOrMah: 77, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1199,
    portsSummary: "2× Thunderbolt 4 · 2× USB-A · HDMI 2.1",
    sources: ["LG Electronics", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "asus-zenbook-14-oled-2024",
    canonicalName: "ASUS Zenbook 14 OLED (2024)",
    shortName: "Zenbook 14 OLED",
    brand: "ASUS",
    category: "laptop",
    releaseYear: 2024,
    aliases: ["젠북 14 oled", "젠북 14", "에이수스 젠북 14", "asus zenbook 14 oled", "zenbook 14 oled"],
    trims: [
      trim("zb14-125h-16", "Ultra 5 125H · Arc 내장 · 16GB", "Intel Core Ultra 5 125H (14코어)", "Intel Arc 7-Core iGPU", 16, 512, 2240, 13200, 3150, "cb_r23_multi", "timespy"),
      trim("zb14-155h-32", "Ultra 7 155H · Arc 내장 · 32GB", "Intel Core Ultra 7 155H (16코어)", "Intel Arc 8-Core iGPU", 32, 1024, 2380, 14600, 3420, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-7467 (온보드)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 14.0, resolution: "2880×1800 3K Lumina OLED", panelType: "OLED", refreshHz: 120, brightnessNits: 600 },
    battery: { capacityWhOrMah: 75, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 1200,
    portsSummary: "2× Thunderbolt 4 · 1× USB-A · HDMI 2.1",
    sources: ["ASUS Official", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "asus-rog-zephyrus-g14-2024",
    canonicalName: "ASUS ROG Zephyrus G14 (2024)",
    shortName: "Zephyrus G14 (2024)",
    brand: "ASUS",
    category: "laptop",
    releaseYear: 2024,
    aliases: ["제피러스 g14", "로그 제피러스 g14", "rog zephyrus g14", "zephyrus g14"],
    trims: [
      trim("g14-8945hs-4060-16", "Ryzen 9 8945HS · RTX 4060 · 16GB", "AMD Ryzen 9 8945HS (8코어 16스레드)", "NVIDIA GeForce RTX 4060 Laptop (8GB)", 16, 1024, 2670, 16900, 9950, "cb_r23_multi", "timespy"),
      trim("g14-8945hs-4070-32", "Ryzen 9 8945HS · RTX 4070 · 32GB", "AMD Ryzen 9 8945HS (8코어 16스레드)", "NVIDIA GeForce RTX 4070 Laptop (8GB)", 32, 1024, 2670, 16900, 11450, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-6400 (온보드)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 14.0, resolution: "2880×1800 3K ROG Nebula OLED", panelType: "OLED", refreshHz: 120, brightnessNits: 500 },
    battery: { capacityWhOrMah: 73, unit: "Wh", chargingSpec: "전용 180W 어댑터 · USB-C PD 100W" },
    weightGrams: 1500,
    portsSummary: "1× USB4 · 1× USB-C · 2× USB-A · HDMI 2.1 · MicroSD",
    sources: ["ASUS Official", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "asus-rog-zephyrus-g16-2024",
    canonicalName: "ASUS ROG Zephyrus G16 (2024)",
    shortName: "Zephyrus G16 (2024)",
    brand: "ASUS",
    category: "laptop",
    releaseYear: 2024,
    aliases: ["제피러스 g16", "로그 제피러스 g16", "rog zephyrus g16", "zephyrus g16"],
    trims: [
      trim("g16-185h-4070-32", "Ultra 9 185H · RTX 4070 · 32GB", "Intel Core Ultra 9 185H (16코어)", "NVIDIA GeForce RTX 4070 Laptop (8GB)", 32, 1024, 2490, 17800, 11900, "cb_r23_multi", "timespy"),
      trim("g16-hx370-4070-32", "Ryzen AI 9 HX 370 · RTX 4070 · 32GB", "AMD Ryzen AI 9 HX 370 (12코어)", "NVIDIA GeForce RTX 4070 Laptop (8GB)", 32, 1024, 2890, 21200, 12100, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-7467 (온보드)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 16.0, resolution: "2560×1600 2.5K ROG Nebula OLED", panelType: "OLED", refreshHz: 240, brightnessNits: 500 },
    battery: { capacityWhOrMah: 90, unit: "Wh", chargingSpec: "전용 200W 어댑터 · USB-C PD 100W" },
    weightGrams: 1850,
    portsSummary: "1× Thunderbolt 4 · 1× USB-C · 2× USB-A · HDMI 2.1 · SD",
    sources: ["ASUS Official", "Notebookcheck", "Geekbench 6 DB"],
  },

  // --------------------------------------------------------------------------
  // SMARTPHONES — APPLE IPHONE 12 ~ 16 & SAMSUNG GALAXY S21 ~ S25 / Z FOLD · FLIP
  // --------------------------------------------------------------------------
  {
    slug: "iphone-12",
    canonicalName: "Apple iPhone 12",
    shortName: "iPhone 12",
    brand: "Apple",
    category: "phone",
    releaseYear: 2020,
    aliases: ["아이폰 12", "아이폰12", "iphone 12"],
    trims: [
      trim("ip12-64", "A14 · 4GB · 64GB", "Apple A14 Bionic", "Apple A14 4코어 GPU", 4, 64, 2090, 4880, 15200, "gb6_multi", "metal"),
      trim("ip12-128", "A14 · 4GB · 128GB", "Apple A14 Bionic", "Apple A14 4코어 GPU", 4, 128, 2090, 4880, 15200, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR4X", slotType: "soldered_fixed", maxRamGb: 4 },
    display: { sizeInch: 6.1, resolution: "2532×1170 Super Retina XDR", panelType: "OLED", refreshHz: 60, brightnessNits: 1200 },
    battery: { capacityWhOrMah: 2815, unit: "mAh", chargingSpec: "Lightning 20W · MagSafe 15W" },
    weightGrams: 164,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-13",
    canonicalName: "Apple iPhone 13",
    shortName: "iPhone 13",
    brand: "Apple",
    category: "phone",
    releaseYear: 2021,
    aliases: ["아이폰 13", "아이폰13", "iphone 13"],
    trims: [
      trim("ip13-128", "A15 · 4GB · 128GB", "Apple A15 Bionic", "Apple A15 4코어 GPU", 4, 128, 2240, 5420, 18900, "gb6_multi", "metal"),
      trim("ip13-256", "A15 · 4GB · 256GB", "Apple A15 Bionic", "Apple A15 4코어 GPU", 4, 256, 2240, 5420, 18900, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR4X", slotType: "soldered_fixed", maxRamGb: 4 },
    display: { sizeInch: 6.1, resolution: "2532×1170 Super Retina XDR", panelType: "OLED", refreshHz: 60, brightnessNits: 1200 },
    battery: { capacityWhOrMah: 3240, unit: "mAh", chargingSpec: "Lightning 20W · MagSafe 15W" },
    weightGrams: 174,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-13-mini",
    canonicalName: "Apple iPhone 13 mini",
    shortName: "iPhone 13 mini",
    brand: "Apple",
    category: "phone",
    releaseYear: 2021,
    aliases: ["아이폰 13 미니", "아이폰13미니", "iphone 13 mini"],
    trims: [
      trim("ip13m-128", "A15 · 4GB · 128GB", "Apple A15 Bionic", "Apple A15 4코어 GPU", 4, 128, 2235, 5390, 18800, "gb6_multi", "metal"),
      trim("ip13m-256", "A15 · 4GB · 256GB", "Apple A15 Bionic", "Apple A15 4코어 GPU", 4, 256, 2235, 5390, 18800, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR4X", slotType: "soldered_fixed", maxRamGb: 4 },
    display: { sizeInch: 5.4, resolution: "2340×1080 Super Retina XDR", panelType: "OLED", refreshHz: 60, brightnessNits: 1200 },
    battery: { capacityWhOrMah: 2438, unit: "mAh", chargingSpec: "Lightning 20W · MagSafe 12W" },
    weightGrams: 141,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-13-pro",
    canonicalName: "Apple iPhone 13 Pro",
    shortName: "iPhone 13 Pro",
    brand: "Apple",
    category: "phone",
    releaseYear: 2021,
    aliases: ["아이폰 13 프로", "아이폰13프로", "iphone 13 pro"],
    trims: [
      trim("ip13p-128", "A15 · 6GB · 128GB", "Apple A15 Bionic", "Apple A15 5코어 GPU", 6, 128, 2260, 5580, 22100, "gb6_multi", "metal"),
      trim("ip13p-256", "A15 · 6GB · 256GB", "Apple A15 Bionic", "Apple A15 5코어 GPU", 6, 256, 2260, 5580, 22100, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR4X", slotType: "soldered_fixed", maxRamGb: 6 },
    display: { sizeInch: 6.1, resolution: "2532×1170 Super Retina XDR", panelType: "OLED", refreshHz: 120, brightnessNits: 1200 },
    battery: { capacityWhOrMah: 3095, unit: "mAh", chargingSpec: "Lightning 23W · MagSafe 15W" },
    weightGrams: 204,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-14-pro",
    canonicalName: "Apple iPhone 14 Pro",
    shortName: "iPhone 14 Pro",
    brand: "Apple",
    category: "phone",
    releaseYear: 2022,
    aliases: ["아이폰 14 프로", "아이폰14프로", "iphone 14 pro"],
    trims: [
      trim("ip14p-128", "A16 · 6GB · 128GB", "Apple A16 Bionic", "Apple A16 5코어 GPU", 6, 128, 2540, 6480, 22900, "gb6_multi", "metal"),
      trim("ip14p-256", "A16 · 6GB · 256GB", "Apple A16 Bionic", "Apple A16 5코어 GPU", 6, 256, 2540, 6480, 22900, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5", slotType: "soldered_fixed", maxRamGb: 6 },
    display: { sizeInch: 6.1, resolution: "2556×1179 Super Retina XDR", panelType: "OLED", refreshHz: 120, brightnessNits: 2000 },
    battery: { capacityWhOrMah: 3200, unit: "mAh", chargingSpec: "Lightning 23W · MagSafe 15W" },
    weightGrams: 206,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-15",
    canonicalName: "Apple iPhone 15",
    shortName: "iPhone 15",
    brand: "Apple",
    category: "phone",
    releaseYear: 2023,
    aliases: ["아이폰 15", "아이폰15", "iphone 15"],
    trims: [
      trim("ip15-128", "A16 · 6GB · 128GB", "Apple A16 Bionic", "Apple A16 5코어 GPU", 6, 128, 2540, 6450, 22800, "gb6_multi", "metal"),
      trim("ip15-256", "A16 · 6GB · 256GB", "Apple A16 Bionic", "Apple A16 5코어 GPU", 6, 256, 2540, 6450, 22800, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5", slotType: "soldered_fixed", maxRamGb: 6 },
    display: { sizeInch: 6.1, resolution: "2556×1179 Super Retina XDR", panelType: "OLED", refreshHz: 60, brightnessNits: 2000 },
    battery: { capacityWhOrMah: 3349, unit: "mAh", chargingSpec: "USB-C 20W · MagSafe 15W" },
    weightGrams: 171,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-15-pro",
    canonicalName: "Apple iPhone 15 Pro",
    shortName: "iPhone 15 Pro",
    brand: "Apple",
    category: "phone",
    releaseYear: 2023,
    aliases: ["아이폰 15 프로", "아이폰15프로", "iphone 15 pro"],
    trims: [
      trim("ip15p-128", "A17 Pro · 8GB · 128GB", "Apple A17 Pro", "Apple A17 Pro 6코어 GPU", 8, 128, 2910, 7280, 27400, "gb6_multi", "metal"),
      trim("ip15p-256", "A17 Pro · 8GB · 256GB", "Apple A17 Pro", "Apple A17 Pro 6코어 GPU", 8, 256, 2910, 7280, 27400, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5", slotType: "soldered_fixed", maxRamGb: 8 },
    display: { sizeInch: 6.1, resolution: "2556×1179 Super Retina XDR", panelType: "OLED", refreshHz: 120, brightnessNits: 2000 },
    battery: { capacityWhOrMah: 3274, unit: "mAh", chargingSpec: "USB-C 27W (10Gbps) · MagSafe 15W" },
    weightGrams: 187,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-16e",
    canonicalName: "Apple iPhone 16e",
    shortName: "iPhone 16e",
    brand: "Apple",
    category: "phone",
    releaseYear: 2025,
    aliases: ["아이폰 16e", "아이폰16e", "iphone 16e"],
    trims: [
      trim("ip16e-128", "A18 · 8GB · 128GB", "Apple A18 (6코어)", "Apple A18 4코어 GPU", 8, 128, 3260, 7950, 24100, "gb6_multi", "metal"),
      trim("ip16e-256", "A18 · 8GB · 256GB", "Apple A18 (6코어)", "Apple A18 4코어 GPU", 8, 256, 3260, 7950, 24100, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 8 },
    display: { sizeInch: 6.1, resolution: "2532×1170 Super Retina XDR", panelType: "OLED", refreshHz: 60, brightnessNits: 1200 },
    battery: { capacityWhOrMah: 4005, unit: "mAh", chargingSpec: "USB-C 20W · Qi 무선" },
    weightGrams: 167,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-16",
    canonicalName: "Apple iPhone 16",
    shortName: "iPhone 16",
    brand: "Apple",
    category: "phone",
    releaseYear: 2024,
    aliases: ["아이폰 16", "아이폰16", "iphone 16"],
    trims: [
      trim("ip16-128", "A18 · 8GB · 128GB", "Apple A18 (6코어)", "Apple A18 5코어 GPU", 8, 128, 3310, 8180, 27900, "gb6_multi", "metal"),
      trim("ip16-256", "A18 · 8GB · 256GB", "Apple A18 (6코어)", "Apple A18 5코어 GPU", 8, 256, 3310, 8180, 27900, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 8 },
    display: { sizeInch: 6.1, resolution: "2556×1179 Super Retina XDR", panelType: "OLED", refreshHz: 60, brightnessNits: 2000 },
    battery: { capacityWhOrMah: 3561, unit: "mAh", chargingSpec: "USB-C 25W · MagSafe 25W" },
    weightGrams: 170,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-16-pro",
    canonicalName: "Apple iPhone 16 Pro",
    shortName: "iPhone 16 Pro",
    brand: "Apple",
    category: "phone",
    releaseYear: 2024,
    aliases: ["아이폰 16 프로", "아이폰16프로", "iphone 16 pro"],
    trims: [
      trim("ip16p-128", "A18 Pro · 8GB · 128GB", "Apple A18 Pro", "Apple A18 Pro 6코어 GPU", 8, 128, 3440, 8580, 32900, "gb6_multi", "metal"),
      trim("ip16p-256", "A18 Pro · 8GB · 256GB", "Apple A18 Pro", "Apple A18 Pro 6코어 GPU", 8, 256, 3440, 8580, 32900, "gb6_multi", "metal"),
      trim("ip16p-512", "A18 Pro · 8GB · 512GB", "Apple A18 Pro", "Apple A18 Pro 6코어 GPU", 8, 512, 3440, 8580, 32900, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 8 },
    display: { sizeInch: 6.3, resolution: "2622×1206 Super Retina XDR", panelType: "OLED", refreshHz: 120, brightnessNits: 2000 },
    battery: { capacityWhOrMah: 3582, unit: "mAh", chargingSpec: "USB-C 27W (10Gbps) · MagSafe 25W" },
    weightGrams: 199,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "iphone-16-pro-max",
    canonicalName: "Apple iPhone 16 Pro Max",
    shortName: "iPhone 16 Pro Max",
    brand: "Apple",
    category: "phone",
    releaseYear: 2024,
    aliases: ["아이폰 16 프로 맥스", "아이폰16프로맥스", "아이폰 16 프맥", "iphone 16 pro max"],
    trims: [
      trim("ip16pm-256", "A18 Pro · 8GB · 256GB", "Apple A18 Pro", "Apple A18 Pro 6코어 GPU", 8, 256, 3460, 8640, 33100, "gb6_multi", "metal"),
      trim("ip16pm-512", "A18 Pro · 8GB · 512GB", "Apple A18 Pro", "Apple A18 Pro 6코어 GPU", 8, 512, 3460, 8640, 33100, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 8 },
    display: { sizeInch: 6.9, resolution: "2868×1320 Super Retina XDR", panelType: "OLED", refreshHz: 120, brightnessNits: 2000 },
    battery: { capacityWhOrMah: 4685, unit: "mAh", chargingSpec: "USB-C 30W (10Gbps) · MagSafe 25W" },
    weightGrams: 227,
    sources: ["Apple Support", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "galaxy-s23",
    canonicalName: "Samsung Galaxy S23",
    shortName: "Galaxy S23",
    brand: "Samsung",
    category: "phone",
    releaseYear: 2023,
    aliases: ["갤럭시 s23", "갤럭시s23", "s23", "galaxy s23"],
    trims: [
      trim("s23-256", "SD 8 Gen 2 · 8GB · 256GB", "Qualcomm Snapdragon 8 Gen 2 for Galaxy", "Adreno 740", 8, 256, 2020, 5310, 9120, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 8 },
    display: { sizeInch: 6.1, resolution: "2340×1080 Dynamic AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 1750 },
    battery: { capacityWhOrMah: 3900, unit: "mAh", chargingSpec: "USB-C 25W · 무선 15W" },
    weightGrams: 168,
    sources: ["Samsung Official", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "galaxy-s23-ultra",
    canonicalName: "Samsung Galaxy S23 Ultra",
    shortName: "Galaxy S23 Ultra",
    brand: "Samsung",
    category: "phone",
    releaseYear: 2023,
    aliases: ["갤럭시 s23 울트라", "갤럭시s23울트라", "s23 울트라", "galaxy s23 ultra"],
    trims: [
      trim("s23u-256", "SD 8 Gen 2 · 12GB · 256GB", "Qualcomm Snapdragon 8 Gen 2 for Galaxy", "Adreno 740", 12, 256, 2040, 5420, 9280, "gb6_multi", "gb6_gpu"),
      trim("s23u-512", "SD 8 Gen 2 · 12GB · 512GB", "Qualcomm Snapdragon 8 Gen 2 for Galaxy", "Adreno 740", 12, 512, 2040, 5420, 9280, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 12 },
    display: { sizeInch: 6.8, resolution: "3088×1440 LTPO AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 1750 },
    battery: { capacityWhOrMah: 5000, unit: "mAh", chargingSpec: "USB-C 45W · 내장 S펜" },
    weightGrams: 234,
    sources: ["Samsung Official", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "galaxy-s24",
    canonicalName: "Samsung Galaxy S24",
    shortName: "Galaxy S24",
    brand: "Samsung",
    category: "phone",
    releaseYear: 2024,
    aliases: ["갤럭시 s24", "갤럭시s24", "s24", "galaxy s24"],
    trims: [
      trim("s24-256", "Exynos 2400 · 8GB · 256GB", "Samsung Exynos 2400 (국내 정발)", "Xclipse 940", 8, 256, 2180, 6820, 15400, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 8 },
    display: { sizeInch: 6.2, resolution: "2340×1080 LTPO AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 2600 },
    battery: { capacityWhOrMah: 4000, unit: "mAh", chargingSpec: "USB-C 25W · 무선 15W" },
    weightGrams: 167,
    sources: ["Samsung Official", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "galaxy-s24-ultra",
    canonicalName: "Samsung Galaxy S24 Ultra",
    shortName: "Galaxy S24 Ultra",
    brand: "Samsung",
    category: "phone",
    releaseYear: 2024,
    aliases: ["갤럭시 s24 울트라", "갤럭시s24울트라", "s24 울트라", "galaxy s24 ultra"],
    trims: [
      trim("s24u-256", "SD 8 Gen 3 · 12GB · 256GB", "Qualcomm Snapdragon 8 Gen 3 for Galaxy", "Adreno 750", 12, 256, 2290, 7120, 14800, "gb6_multi", "gb6_gpu"),
      trim("s24u-512", "SD 8 Gen 3 · 12GB · 512GB", "Qualcomm Snapdragon 8 Gen 3 for Galaxy", "Adreno 750", 12, 512, 2290, 7120, 14800, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 12 },
    display: { sizeInch: 6.8, resolution: "3120×1440 저반사 LTPO AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 2600 },
    battery: { capacityWhOrMah: 5000, unit: "mAh", chargingSpec: "USB-C 45W · 내장 S펜" },
    weightGrams: 232,
    sources: ["Samsung Official", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "galaxy-s25",
    canonicalName: "Samsung Galaxy S25",
    shortName: "Galaxy S25",
    brand: "Samsung",
    category: "phone",
    releaseYear: 2025,
    aliases: ["갤럭시 s25", "갤럭시s25", "s25", "galaxy s25"],
    trims: [
      trim("s25-256", "SD 8 Elite · 12GB · 256GB", "Qualcomm Snapdragon 8 Elite for Galaxy", "Adreno 830", 12, 256, 3080, 9650, 18900, "gb6_multi", "gb6_gpu"),
      trim("s25-512", "SD 8 Elite · 12GB · 512GB", "Qualcomm Snapdragon 8 Elite for Galaxy", "Adreno 830", 12, 512, 3080, 9650, 18900, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 12 },
    display: { sizeInch: 6.2, resolution: "2340×1080 LTPO AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 2600 },
    battery: { capacityWhOrMah: 4000, unit: "mAh", chargingSpec: "USB-C 25W · Qi2 호환" },
    weightGrams: 162,
    sources: ["Samsung Official", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "galaxy-s25-ultra",
    canonicalName: "Samsung Galaxy S25 Ultra",
    shortName: "Galaxy S25 Ultra",
    brand: "Samsung",
    category: "phone",
    releaseYear: 2025,
    aliases: ["갤럭시 s25 울트라", "갤럭시s25울트라", "s25 울트라", "galaxy s25 ultra"],
    trims: [
      trim("s25u-256", "SD 8 Elite · 12GB · 256GB", "Qualcomm Snapdragon 8 Elite for Galaxy", "Adreno 830", 12, 256, 3140, 9920, 19400, "gb6_multi", "gb6_gpu"),
      trim("s25u-512", "SD 8 Elite · 12GB · 512GB", "Qualcomm Snapdragon 8 Elite for Galaxy", "Adreno 830", 12, 512, 3140, 9920, 19400, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 16 },
    display: { sizeInch: 6.9, resolution: "3120×1440 저반사 LTPO AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 2600 },
    battery: { capacityWhOrMah: 5000, unit: "mAh", chargingSpec: "USB-C 45W · 내장 S펜" },
    weightGrams: 218,
    sources: ["Samsung Official", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "galaxy-z-fold6",
    canonicalName: "Samsung Galaxy Z Fold6",
    shortName: "Galaxy Z Fold6",
    brand: "Samsung",
    category: "phone",
    releaseYear: 2024,
    aliases: ["갤럭시 z 폴드6", "폴드6", "폴드 6", "z fold 6", "galaxy z fold6"],
    trims: [
      trim("fold6-256", "SD 8 Gen 3 · 12GB · 256GB", "Qualcomm Snapdragon 8 Gen 3 for Galaxy", "Adreno 750", 12, 256, 2260, 6980, 14500, "gb6_multi", "gb6_gpu"),
      trim("fold6-512", "SD 8 Gen 3 · 12GB · 512GB", "Qualcomm Snapdragon 8 Gen 3 for Galaxy", "Adreno 750", 12, 512, 2260, 6980, 14500, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 12 },
    display: { sizeInch: 7.6, resolution: "2160×1856 Foldable AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 2600 },
    battery: { capacityWhOrMah: 4400, unit: "mAh", chargingSpec: "USB-C 25W · 무선 15W" },
    weightGrams: 239,
    sources: ["Samsung Official", "Geekbench 6 DB", "GSMArena"],
  },
  {
    slug: "galaxy-z-flip6",
    canonicalName: "Samsung Galaxy Z Flip6",
    shortName: "Galaxy Z Flip6",
    brand: "Samsung",
    category: "phone",
    releaseYear: 2024,
    aliases: ["갤럭시 z 플립6", "플립6", "플립 6", "z flip 6", "galaxy z flip6"],
    trims: [
      trim("flip6-256", "SD 8 Gen 3 · 12GB · 256GB", "Qualcomm Snapdragon 8 Gen 3 for Galaxy", "Adreno 750", 12, 256, 2240, 6840, 14200, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 12 },
    display: { sizeInch: 6.7, resolution: "2640×1080 Foldable AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 2600 },
    battery: { capacityWhOrMah: 4000, unit: "mAh", chargingSpec: "USB-C 25W · 무선 15W" },
    weightGrams: 187,
    sources: ["Samsung Official", "Geekbench 6 DB", "GSMArena"],
  },

  // --------------------------------------------------------------------------
  // TABLETS — IPAD / GALAXY TAB / XIAOXIN / LEGION Y700
  // --------------------------------------------------------------------------
  {
    slug: "ipad-pro-11-m1",
    canonicalName: "Apple iPad Pro 11 (M1, 2021)",
    shortName: "iPad Pro 11 M1",
    brand: "Apple",
    category: "tablet",
    releaseYear: 2021,
    aliases: ["아이패드 프로 11 m1", "아이패드 프로 m1", "아패 프로 m1", "ipad pro 11 m1"],
    trims: [
      trim("ipp11m1-128", "M1 · 8GB · 128GB", "Apple M1 (8코어)", "Apple M1 8코어 GPU", 8, 128, 2320, 8350, 33800, "gb6_multi", "metal"),
      trim("ipp11m1-1tb", "M1 · 16GB · 1TB", "Apple M1 (8코어)", "Apple M1 8코어 GPU", 16, 1024, 2320, 8350, 33800, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR4X 통합 메모리", slotType: "soldered_unified", maxRamGb: 16 },
    display: { sizeInch: 11.0, resolution: "2388×1668 Liquid Retina", panelType: "IPS", refreshHz: 120, brightnessNits: 600 },
    battery: { capacityWhOrMah: 7538, unit: "mAh", chargingSpec: "Thunderbolt 3/USB-C 30W" },
    weightGrams: 466,
    sources: ["Apple Support", "Geekbench 6 DB"],
  },
  {
    slug: "ipad-pro-11-m4",
    canonicalName: "Apple iPad Pro 11 (M4, 2024)",
    shortName: "iPad Pro 11 M4",
    brand: "Apple",
    category: "tablet",
    releaseYear: 2024,
    aliases: ["아이패드 프로 11 m4", "아이패드 프로 m4", "아패 프로 m4", "아이패드 프로", "ipad pro m4", "ipad pro 11 m4"],
    trims: [
      trim("ipp11m4-256", "M4 9코어 · 8GB · 256GB", "Apple M4 (9코어)", "Apple M4 10코어 GPU", 8, 256, 3690, 13400, 53600, "gb6_multi", "metal"),
      trim("ipp11m4-1tb", "M4 10코어 · 16GB · 1TB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 16, 1024, 3740, 14550, 54200, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리", slotType: "soldered_unified", maxRamGb: 16 },
    display: { sizeInch: 11.1, resolution: "2420×1668 Tandem OLED", panelType: "OLED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 8160, unit: "mAh", chargingSpec: "Thunderbolt 3/USB-C 35W" },
    weightGrams: 444,
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "ipad-pro-13-m4",
    canonicalName: "Apple iPad Pro 13 (M4, 2024)",
    shortName: "iPad Pro 13 M4",
    brand: "Apple",
    category: "tablet",
    releaseYear: 2024,
    aliases: ["아이패드 프로 13 m4", "아이패드 프로 m4 13", "아패 프로 13 m4", "ipad pro 13 m4"],
    trims: [
      trim("ipp13m4-256", "M4 9코어 · 8GB · 256GB", "Apple M4 (9코어)", "Apple M4 10코어 GPU", 8, 256, 3700, 13500, 53800, "gb6_multi", "metal"),
      trim("ipp13m4-1tb", "M4 10코어 · 16GB · 1TB", "Apple M4 (10코어)", "Apple M4 10코어 GPU", 16, 1024, 3750, 14650, 54500, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5X 통합 메모리", slotType: "soldered_unified", maxRamGb: 16 },
    display: { sizeInch: 13.0, resolution: "2752×2064 Tandem OLED", panelType: "OLED", refreshHz: 120, brightnessNits: 1000 },
    battery: { capacityWhOrMah: 10290, unit: "mAh", chargingSpec: "Thunderbolt 3/USB-C 35W" },
    weightGrams: 579,
    sources: ["Apple Support", "Geekbench 6 DB", "Notebookcheck"],
  },
  {
    slug: "ipad-air-5-m1",
    canonicalName: "Apple iPad Air 5 (M1, 2022)",
    shortName: "iPad Air 5 (M1)",
    brand: "Apple",
    category: "tablet",
    releaseYear: 2022,
    aliases: ["아이패드 에어 5", "아이패드 에어 5세대", "아패 에어5", "아이패드 에어 m1", "ipad air 5"],
    trims: [
      trim("ipa5-64", "M1 · 8GB · 64GB", "Apple M1 (8코어)", "Apple M1 8코어 GPU", 8, 64, 2310, 8280, 33400, "gb6_multi", "metal"),
      trim("ipa5-256", "M1 · 8GB · 256GB", "Apple M1 (8코어)", "Apple M1 8코어 GPU", 8, 256, 2310, 8280, 33400, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR4X 통합 메모리", slotType: "soldered_unified", maxRamGb: 8 },
    display: { sizeInch: 10.9, resolution: "2360×1640 Liquid Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 500 },
    battery: { capacityWhOrMah: 7606, unit: "mAh", chargingSpec: "USB-C 20W" },
    weightGrams: 461,
    sources: ["Apple Support", "Geekbench 6 DB"],
  },
  {
    slug: "ipad-air-11-m3",
    canonicalName: "Apple iPad Air 11 (M3, 2025)",
    shortName: "iPad Air 11 M3",
    brand: "Apple",
    category: "tablet",
    releaseYear: 2025,
    aliases: ["아이패드 에어 m3", "아이패드 에어 11 m3", "아패 에어 m3", "아이패드 에어", "ipad air m3", "ipad air"],
    trims: [
      trim("ipa11m3-128", "M3 · 8GB · 128GB", "Apple M3 (8코어)", "Apple M3 9코어 GPU", 8, 128, 3050, 11700, 45200, "gb6_multi", "metal"),
      trim("ipa11m3-256", "M3 · 8GB · 256GB", "Apple M3 (8코어)", "Apple M3 9코어 GPU", 8, 256, 3050, 11700, 45200, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5 통합 메모리", slotType: "soldered_unified", maxRamGb: 8 },
    display: { sizeInch: 10.9, resolution: "2360×1640 Liquid Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 500 },
    battery: { capacityWhOrMah: 7606, unit: "mAh", chargingSpec: "USB-C 30W" },
    weightGrams: 460,
    sources: ["Apple Support", "Geekbench 6 DB"],
  },
  {
    slug: "ipad-mini-7",
    canonicalName: "Apple iPad mini (A17 Pro)",
    shortName: "iPad mini 7",
    brand: "Apple",
    category: "tablet",
    releaseYear: 2024,
    aliases: ["아이패드 미니 7", "아이패드 미니7", "아패 미니7", "아패 미니 7", "아이패드 미니 a17 pro", "ipad mini 7", "ipad mini a17 pro"],
    trims: [
      trim("ipm7-128", "A17 Pro · 8GB · 128GB", "Apple A17 Pro (6코어)", "Apple A17 Pro 5코어 GPU", 8, 128, 2860, 7090, 25400, "gb6_multi", "metal"),
      trim("ipm7-256", "A17 Pro · 8GB · 256GB", "Apple A17 Pro (6코어)", "Apple A17 Pro 5코어 GPU", 8, 256, 2860, 7090, 25400, "gb6_multi", "metal"),
    ],
    ramSpec: { standard: "LPDDR5", slotType: "soldered_fixed", maxRamGb: 8 },
    display: { sizeInch: 8.3, resolution: "2266×1488 Liquid Retina", panelType: "IPS", refreshHz: 60, brightnessNits: 500 },
    battery: { capacityWhOrMah: 5078, unit: "mAh", chargingSpec: "USB-C 20W (10Gbps)" },
    weightGrams: 293,
    sources: ["Apple Support", "Geekbench 6 DB"],
  },
  {
    slug: "galaxy-tab-s8",
    canonicalName: "Samsung Galaxy Tab S8",
    shortName: "Galaxy Tab S8",
    brand: "Samsung",
    category: "tablet",
    releaseYear: 2022,
    aliases: ["갤럭시 탭 s8", "갤럭시탭 s8", "갤탭 s8", "galaxy tab s8"],
    trims: [
      trim("ts8-128", "SD 8 Gen 1 · 8GB · 128GB", "Qualcomm Snapdragon 8 Gen 1", "Adreno 730", 8, 128, 1690, 4120, 6100, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5", slotType: "soldered_fixed", maxRamGb: 12 },
    display: { sizeInch: 11.0, resolution: "2560×1600 LTPS", panelType: "IPS", refreshHz: 120, brightnessNits: 500 },
    battery: { capacityWhOrMah: 8000, unit: "mAh", chargingSpec: "USB-C 45W · S펜 포함" },
    weightGrams: 503,
    sources: ["Samsung Official", "Geekbench 6 DB"],
  },
  {
    slug: "galaxy-tab-s9",
    canonicalName: "Samsung Galaxy Tab S9",
    shortName: "Galaxy Tab S9",
    brand: "Samsung",
    category: "tablet",
    releaseYear: 2023,
    aliases: ["갤럭시 탭 s9", "갤럭시탭 s9", "갤탭 s9", "galaxy tab s9"],
    trims: [
      trim("ts9-128", "SD 8 Gen 2 · 8GB · 128GB", "Qualcomm Snapdragon 8 Gen 2 for Galaxy", "Adreno 740", 8, 128, 2030, 5350, 9200, "gb6_multi", "gb6_gpu"),
      trim("ts9-256", "SD 8 Gen 2 · 12GB · 256GB", "Qualcomm Snapdragon 8 Gen 2 for Galaxy", "Adreno 740", 12, 256, 2030, 5350, 9200, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 12 },
    display: { sizeInch: 11.0, resolution: "2560×1600 Dynamic AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 650 },
    battery: { capacityWhOrMah: 8400, unit: "mAh", chargingSpec: "USB-C 45W · IP68 · S펜 포함" },
    weightGrams: 498,
    sources: ["Samsung Official", "Geekbench 6 DB"],
  },
  {
    slug: "galaxy-tab-s10-ultra",
    canonicalName: "Samsung Galaxy Tab S10 Ultra",
    shortName: "Galaxy Tab S10 Ultra",
    brand: "Samsung",
    category: "tablet",
    releaseYear: 2024,
    aliases: ["갤럭시 탭 s10 울트라", "갤럭시탭 s10 울트라", "갤탭 s10 울트라", "갤럭시탭 s10", "galaxy tab s10 ultra"],
    trims: [
      trim("ts10u-256", "Dimensity 9300+ · 12GB · 256GB", "MediaTek Dimensity 9300+", "Immortalis-G720 MC12", 12, 256, 2240, 7480, 14600, "gb6_multi", "gb6_gpu"),
      trim("ts10u-512", "Dimensity 9300+ · 12GB · 512GB", "MediaTek Dimensity 9300+", "Immortalis-G720 MC12", 12, 512, 2240, 7480, 14600, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 16 },
    display: { sizeInch: 14.6, resolution: "2960×1848 저반사 AMOLED 2X", panelType: "OLED", refreshHz: 120, brightnessNits: 650 },
    battery: { capacityWhOrMah: 11200, unit: "mAh", chargingSpec: "USB-C 45W · IP68 · S펜 포함" },
    weightGrams: 718,
    sources: ["Samsung Official", "Geekbench 6 DB"],
  },
  {
    slug: "xiaoxin-pad-pro-2025",
    canonicalName: "Lenovo Xiaoxin Pad Pro 12.7 (2025)",
    shortName: "Xiaoxin Pad Pro 2025",
    brand: "Lenovo",
    category: "tablet",
    releaseYear: 2024,
    aliases: ["샤오신패드", "샤오신 패드", "샤오신패드 프로", "샤오신패드 2025", "xiaoxin pad pro 12.7 2025", "xiaoxin pad pro"],
    trims: [
      trim("xx25-8-128", "Dimensity 8300 · 8GB · 128GB", "MediaTek Dimensity 8300", "Mali-G615 MC6", 8, 128, 1450, 4480, 7650, "gb6_multi", "gb6_gpu"),
      trim("xx25-12-256", "Dimensity 8300 · 12GB · 256GB", "MediaTek Dimensity 8300", "Mali-G615 MC6", 12, 256, 1450, 4480, 7650, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 12 },
    display: { sizeInch: 12.7, resolution: "2944×1840 3K IPS", panelType: "IPS", refreshHz: 144, brightnessNits: 400 },
    battery: { capacityWhOrMah: 10200, unit: "mAh", chargingSpec: "USB-C 45W · MicroSD" },
    weightGrams: 615,
    sources: ["Lenovo Official", "Geekbench 6 DB"],
  },
  {
    slug: "legion-y700-3rd",
    canonicalName: "Lenovo Legion Y700 3rd Gen (2025)",
    shortName: "Legion Y700 3세대",
    brand: "Lenovo",
    category: "tablet",
    releaseYear: 2024,
    aliases: ["y700 3세대", "리전 y700 3세대", "y700", "legion y700", "legion y700 3rd gen"],
    trims: [
      trim("y700g3-12-256", "SD 8 Gen 3 · 12GB · 256GB", "Qualcomm Snapdragon 8 Gen 3", "Adreno 750", 12, 256, 2240, 6950, 14500, "gb6_multi", "gb6_gpu"),
      trim("y700g3-16-512", "SD 8 Gen 3 · 16GB · 512GB", "Qualcomm Snapdragon 8 Gen 3", "Adreno 750", 16, 512, 2240, 6950, 14500, "gb6_multi", "gb6_gpu"),
    ],
    ramSpec: { standard: "LPDDR5X", slotType: "soldered_fixed", maxRamGb: 16 },
    display: { sizeInch: 8.8, resolution: "2560×1600 IPS", panelType: "IPS", refreshHz: 165, brightnessNits: 500 },
    battery: { capacityWhOrMah: 6550, unit: "mAh", chargingSpec: "듀얼 USB-C 68W (바이패스)" },
    weightGrams: 350,
    sources: ["Lenovo Official", "Geekbench 6 DB"],
  },

  // --------------------------------------------------------------------------
  // UMPC HANDHELDS
  // --------------------------------------------------------------------------
  {
    slug: "steam-deck-oled",
    canonicalName: "Valve Steam Deck OLED",
    shortName: "Steam Deck OLED",
    brand: "Valve",
    category: "umpc",
    releaseYear: 2023,
    aliases: ["스팀덱 oled", "스팀덱", "밸브 스팀덱", "steam deck oled", "steam deck"],
    trims: [
      trim("sd-512", "Sephiroth 6nm · 16GB · 512GB", "AMD Custom APU 6nm (4코어 8스레드)", "AMD RDNA 2 (8 CU)", 16, 512, 1210, 4680, 1680, "cb_r23_multi", "timespy"),
      trim("sd-1tb", "Sephiroth 6nm · 16GB · 1TB", "AMD Custom APU 6nm (4코어 8스레드)", "AMD RDNA 2 (8 CU)", 16, 1024, 1210, 4680, 1680, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5-6400 (온보드)", slotType: "soldered_fixed", maxRamGb: 16 },
    display: { sizeInch: 7.4, resolution: "1280×800 HDR OLED", panelType: "OLED", refreshHz: 90, brightnessNits: 600 },
    battery: { capacityWhOrMah: 50, unit: "Wh", chargingSpec: "USB-C PD 45W" },
    weightGrams: 640,
    portsSummary: "1× USB-C · MicroSD · 3.5mm",
    sources: ["Valve Specs", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "rog-ally",
    canonicalName: "ASUS ROG Ally",
    shortName: "ROG Ally",
    brand: "ASUS",
    category: "umpc",
    releaseYear: 2023,
    aliases: ["로그 앨라이", "로갈리", "rog ally", "asus rog ally"],
    trims: [
      trim("ally-z1e", "Ryzen Z1 Extreme · 16GB · 512GB", "AMD Ryzen Z1 Extreme (8코어 16스레드)", "AMD Radeon 780M (12 CU)", 16, 512, 2480, 13600, 3120, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5-6400 (온보드)", slotType: "soldered_fixed", maxRamGb: 16 },
    display: { sizeInch: 7.0, resolution: "1920×1080 FHD IPS (VRR)", panelType: "IPS", refreshHz: 120, brightnessNits: 500 },
    battery: { capacityWhOrMah: 40, unit: "Wh", chargingSpec: "USB-C PD 65W" },
    weightGrams: 608,
    portsSummary: "1× USB-C · MicroSD · XG Mobile",
    sources: ["ASUS Official", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "rog-ally-x",
    canonicalName: "ASUS ROG Ally X",
    shortName: "ROG Ally X",
    brand: "ASUS",
    category: "umpc",
    releaseYear: 2024,
    aliases: ["로그 앨라이 x", "로갈리 x", "로갈리x", "rog ally x", "asus rog ally x"],
    trims: [
      trim("allyx-24-1tb", "Ryzen Z1 Extreme · 24GB · 1TB", "AMD Ryzen Z1 Extreme (8코어 16스레드)", "AMD Radeon 780M (12 CU)", 24, 1024, 2510, 14100, 3280, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-7500 (온보드)", slotType: "soldered_fixed", maxRamGb: 24 },
    display: { sizeInch: 7.0, resolution: "1920×1080 FHD IPS (VRR)", panelType: "IPS", refreshHz: 120, brightnessNits: 500 },
    battery: { capacityWhOrMah: 80, unit: "Wh", chargingSpec: "USB4 · USB-C PD 100W" },
    weightGrams: 678,
    portsSummary: "1× USB4 · 1× USB-C · MicroSD · 3.5mm",
    sources: ["ASUS Official", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "legion-go",
    canonicalName: "Lenovo Legion Go",
    shortName: "Legion Go",
    brand: "Lenovo",
    category: "umpc",
    releaseYear: 2023,
    aliases: ["리전 고", "리전고", "레노버 리전 고", "legion go", "lenovo legion go"],
    trims: [
      trim("lgo-16-512", "Ryzen Z1 Extreme · 16GB · 512GB", "AMD Ryzen Z1 Extreme (8코어 16스레드)", "AMD Radeon 780M (12 CU)", 16, 512, 2490, 13800, 3180, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-7500 (온보드)", slotType: "soldered_fixed", maxRamGb: 16 },
    display: { sizeInch: 8.8, resolution: "2560×1600 QHD+ IPS", panelType: "IPS", refreshHz: 144, brightnessNits: 500 },
    battery: { capacityWhOrMah: 49.2, unit: "Wh", chargingSpec: "듀얼 USB4 65W" },
    weightGrams: 854,
    portsSummary: "2× USB4 · MicroSD · 탈착식 컨트롤러",
    sources: ["Lenovo PSREF", "Notebookcheck", "Geekbench 6 DB"],
  },
  {
    slug: "legion-go-s",
    canonicalName: "Lenovo Legion Go S",
    shortName: "Legion Go S",
    brand: "Lenovo",
    category: "umpc",
    releaseYear: 2025,
    aliases: ["리전 고 s", "리전고 s", "legion go s", "lenovo legion go s"],
    trims: [
      trim("lgos-z2go-16", "Ryzen Z2 Go · 16GB · 512GB", "AMD Ryzen Z2 Go (4코어 8스레드)", "AMD Radeon 680M (12 CU)", 16, 512, 1890, 7950, 2680, "cb_r23_multi", "timespy"),
      trim("lgos-z2go-32", "Ryzen Z2 Go · 32GB · 1TB", "AMD Ryzen Z2 Go (4코어 8스레드)", "AMD Radeon 680M (12 CU)", 32, 1024, 1890, 7950, 2740, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-6400 (온보드)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 8.0, resolution: "1920×1200 WUXGA IPS (VRR)", panelType: "IPS", refreshHz: 120, brightnessNits: 500 },
    battery: { capacityWhOrMah: 55.5, unit: "Wh", chargingSpec: "듀얼 USB4 65W" },
    weightGrams: 740,
    portsSummary: "2× USB4 · MicroSD · 3.5mm",
    sources: ["Lenovo PSREF", "Notebookcheck"],
  },
  {
    slug: "msi-claw-8-ai",
    canonicalName: "MSI Claw 8 AI+",
    shortName: "MSI Claw 8 AI+",
    brand: "MSI",
    category: "umpc",
    releaseYear: 2025,
    aliases: ["클로 8", "msi 클로 8", "클로 8 ai+", "claw 8", "msi claw 8 ai+"],
    trims: [
      trim("claw8-258v-32", "Ultra 7 258V · Arc 140V · 32GB", "Intel Core Ultra 7 258V (8코어 Lunar Lake)", "Intel Arc 140V iGPU", 32, 1024, 2720, 11100, 3950, "cb_r23_multi", "timespy"),
    ],
    ramSpec: { standard: "LPDDR5X-8533 (온패키지)", slotType: "soldered_fixed", maxRamGb: 32 },
    display: { sizeInch: 8.0, resolution: "1920×1200 FHD+ IPS (VRR)", panelType: "IPS", refreshHz: 120, brightnessNits: 500 },
    battery: { capacityWhOrMah: 80, unit: "Wh", chargingSpec: "듀얼 Thunderbolt 4 65W" },
    weightGrams: 795,
    portsSummary: "2× Thunderbolt 4 · MicroSD · 3.5mm",
    sources: ["MSI Official", "Notebookcheck"],
  },

  // --------------------------------------------------------------------------
  // STANDALONE RETAIL GPUS (RTX 3060 ~ 5090)
  // --------------------------------------------------------------------------
  {
    slug: "rtx-3060",
    canonicalName: "NVIDIA GeForce RTX 3060",
    shortName: "RTX 3060 12GB",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2021,
    aliases: ["rtx 3060", "rtx3060", "지포스 3060", "geforce rtx 3060"],
    trims: [
      trim("rtx3060-12g", "GDDR6 · 12GB VRAM", "Ampere GA106 (3,584 CUDA)", "NVIDIA GeForce RTX 3060", 12, null, 0, 88200, 8750, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR6 192-bit (360GB/s)", slotType: "vram_dedicated", maxRamGb: 12 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 170, unit: "W", chargingSpec: "TBP 170W · 권장 파워 550W" },
    weightGrams: 950,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
  {
    slug: "rtx-3080",
    canonicalName: "NVIDIA GeForce RTX 3080",
    shortName: "RTX 3080 10GB",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2020,
    aliases: ["rtx 3080", "rtx3080", "지포스 3080", "geforce rtx 3080"],
    trims: [
      trim("rtx3080-10g", "GDDR6X · 10GB VRAM", "Ampere GA102 (8,704 CUDA)", "NVIDIA GeForce RTX 3080", 10, null, 0, 174000, 17600, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR6X 320-bit (760GB/s)", slotType: "vram_dedicated", maxRamGb: 10 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 320, unit: "W", chargingSpec: "TBP 320W · 권장 파워 750W" },
    weightGrams: 1355,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
  {
    slug: "rtx-4060",
    canonicalName: "NVIDIA GeForce RTX 4060",
    shortName: "RTX 4060 8GB",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2023,
    aliases: ["rtx 4060", "rtx4060", "지포스 4060", "geforce rtx 4060"],
    trims: [
      trim("rtx4060-8g", "GDDR6 · 8GB VRAM", "Ada Lovelace AD107 (3,072 CUDA)", "NVIDIA GeForce RTX 4060", 8, null, 0, 102000, 10550, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR6 128-bit (272GB/s)", slotType: "vram_dedicated", maxRamGb: 8 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 115, unit: "W", chargingSpec: "TBP 115W · 권장 파워 550W" },
    weightGrams: 720,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
  {
    slug: "rtx-4070-super",
    canonicalName: "NVIDIA GeForce RTX 4070 Super",
    shortName: "RTX 4070 Super",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2024,
    aliases: ["rtx 4070 super", "rtx4070s", "4070s", "지포스 4070 슈퍼", "geforce rtx 4070 super"],
    trims: [
      trim("rtx4070s-12g", "GDDR6X · 12GB VRAM", "Ada Lovelace AD104 (7,168 CUDA)", "NVIDIA GeForce RTX 4070 Super", 12, null, 0, 198000, 21100, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR6X 192-bit (504GB/s)", slotType: "vram_dedicated", maxRamGb: 12 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 220, unit: "W", chargingSpec: "TBP 220W · 권장 파워 650W" },
    weightGrams: 1020,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
  {
    slug: "rtx-4070-ti",
    canonicalName: "NVIDIA GeForce RTX 4070 Ti",
    shortName: "RTX 4070 Ti",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2023,
    aliases: ["rtx 4070 ti", "rtx4070ti", "4070ti", "geforce rtx 4070 ti"],
    trims: [
      trim("rtx4070ti-12g", "GDDR6X · 12GB VRAM", "Ada Lovelace AD104 (7,680 CUDA)", "NVIDIA GeForce RTX 4070 Ti", 12, null, 0, 212000, 22700, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR6X 192-bit (504GB/s)", slotType: "vram_dedicated", maxRamGb: 12 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 285, unit: "W", chargingSpec: "TBP 285W · 권장 파워 750W" },
    weightGrams: 1280,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
  {
    slug: "rtx-4090",
    canonicalName: "NVIDIA GeForce RTX 4090",
    shortName: "RTX 4090 24GB",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2022,
    aliases: ["rtx 4090", "rtx4090", "지포스 4090", "geforce rtx 4090"],
    trims: [
      trim("rtx4090-24g", "GDDR6X · 24GB VRAM", "Ada Lovelace AD102 (16,384 CUDA)", "NVIDIA GeForce RTX 4090", 24, null, 0, 318000, 36200, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR6X 384-bit (1,008GB/s)", slotType: "vram_dedicated", maxRamGb: 24 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 450, unit: "W", chargingSpec: "TBP 450W · 권장 파워 850W+" },
    weightGrams: 2180,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
  {
    slug: "rtx-5070",
    canonicalName: "NVIDIA GeForce RTX 5070",
    shortName: "RTX 5070 12GB",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2025,
    aliases: ["rtx 5070", "rtx5070", "지포스 5070", "geforce rtx 5070"],
    trims: [
      trim("rtx5070-12g", "GDDR7 · 12GB VRAM", "Blackwell GB205 (6,144 CUDA)", "NVIDIA GeForce RTX 5070", 12, null, 0, 215000, 22400, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR7 192-bit (672GB/s)", slotType: "vram_dedicated", maxRamGb: 12 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 250, unit: "W", chargingSpec: "TBP 250W · 권장 파워 650W" },
    weightGrams: 1100,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
  {
    slug: "rtx-5070-ti",
    canonicalName: "NVIDIA GeForce RTX 5070 Ti",
    shortName: "RTX 5070 Ti 16GB",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2025,
    aliases: ["rtx 5070 ti", "rtx5070ti", "지포스 5070 ti", "geforce rtx 5070 ti"],
    trims: [
      trim("rtx5070ti-16g", "GDDR7 · 16GB VRAM", "Blackwell GB203 (8,960 CUDA)", "NVIDIA GeForce RTX 5070 Ti", 16, null, 0, 265000, 28200, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR7 256-bit (896GB/s)", slotType: "vram_dedicated", maxRamGb: 16 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 300, unit: "W", chargingSpec: "TBP 300W · 권장 파워 750W" },
    weightGrams: 1450,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
  {
    slug: "rtx-5080",
    canonicalName: "NVIDIA GeForce RTX 5080",
    shortName: "RTX 5080 16GB",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2025,
    aliases: ["rtx 5080", "rtx5080", "지포스 5080", "geforce rtx 5080"],
    trims: [
      trim("rtx5080-16g", "GDDR7 · 16GB VRAM", "Blackwell GB203 (10,752 CUDA)", "NVIDIA GeForce RTX 5080", 16, null, 0, 298000, 32800, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR7 256-bit (960GB/s)", slotType: "vram_dedicated", maxRamGb: 16 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 360, unit: "W", chargingSpec: "TBP 360W · 권장 파워 850W" },
    weightGrams: 1750,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
  {
    slug: "rtx-5090",
    canonicalName: "NVIDIA GeForce RTX 5090",
    shortName: "RTX 5090 32GB",
    brand: "NVIDIA",
    category: "gpu",
    releaseYear: 2025,
    aliases: ["rtx 5090", "rtx5090", "지포스 5090", "geforce rtx 5090"],
    trims: [
      trim("rtx5090-32g", "GDDR7 · 32GB VRAM", "Blackwell GB202 (21,760 CUDA)", "NVIDIA GeForce RTX 5090", 32, null, 0, 412000, 47800, "gb6_multi", "timespy"),
    ],
    ramSpec: { standard: "GDDR7 512-bit (1,792GB/s)", slotType: "vram_dedicated", maxRamGb: 32 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: 575, unit: "W", chargingSpec: "TBP 575W · 권장 파워 1000W+" },
    weightGrams: 2290,
    sources: ["UL 3DMark", "TechPowerUp"],
  },
];

// ============================================================================
// 3. SHORTHAND NORMALIZATION, STRICT IDENTITY GATE & INLINE TRIM AUTO-PINNING
// ============================================================================

export function expandKoreanShorthand(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/씽패|싱크패드|씽크패드/g, "thinkpad ")
    .replace(/엑스원\s*카본|엑스원카본|x1\s*카본|x1카본/g, "thinkpad x1 carbon ")
    .replace(/갤럭시\s*북|갤북/g, "galaxy book")
    .replace(/갤럭시\s*탭|갤탭/g, "galaxy tab ")
    .replace(/아이패드|아패/g, "ipad ")
    .replace(/맥북\s*에어|맥에어/g, "macbook air ")
    .replace(/맥북\s*프로|맥프레/g, "macbook pro ")
    .replace(/맥\s*미니|맥미니/g, "mac mini ")
    .replace(/맥\s*스튜디오|맥스튜디오/g, "mac studio ")
    .replace(/아이폰/g, "iphone ")
    .replace(/갤럭시/g, "galaxy ")
    .replace(/엘지\s*그램|lg\s*그램|그램/g, "lg gram ")
    .replace(/샤오신\s*패드|샤오신패드|샤오신/g, "xiaoxin pad ")
    .replace(/스팀덱/g, "steam deck ")
    .replace(/로갈리|로그\s*앨라이|로그앨라이/g, "rog ally ")
    .replace(/리전\s*고|리전고/g, "legion go ")
    .replace(/리전/g, "legion ")
    .replace(/제피러스/g, "zephyrus ")
    .replace(/젠북/g, "zenbook ")
    .replace(/울트라/g, " ultra ")
    .replace(/플러스/g, " plus ")
    .replace(/프로/g, " pro ")
    .replace(/에어/g, " air ")
    .replace(/미니/g, " mini ")
    .replace(/맥스/g, " max ")
    .replace(/폴드/g, " fold")
    .replace(/플립/g, " flip")
    .replace(/(\d{1,2})\s*세대/g, " gen $1 ")
    .replace(/[(),]/g, " ")
    .replace(/[\s\-_+·]+/g, " ")
    .trim();
}

export interface QueryGuardResult {
  contradictory: boolean;
  reason: string | null;
  expectedBrand: string | null;
  expectedCategory: DeviceCategory | null;
  platformHint: "intel" | "amd" | null;
  genTokens: string[];
}

const APPLE_QUERY_RE = /\b(apple|macbook|mac\s*(?:mini|studio|pro)|iphone|ipad)\b|애플|맥북|맥에어|맥프레|맥\s*미니|맥미니|맥\s*스튜디오|맥스튜디오|아이폰|아이패드|아패/i;
const APPLE_FORBIDDEN_CHIP_RE = /\b(ryzen|radeon|snapdragon|exynos|dimensity|core\s*ultra|rtx\s*\d{3,4}|gtx\s*\d{3,4})\b|라이젠|스냅드래곤|엑시노스|디멘시티|코어\s*울트라/i;
const NON_APPLE_OEM_RE = /\b(samsung|galaxy|lenovo|thinkpad|legion|xiaoxin|lg|gram|asus|zenbook|zephyrus|rog\s*ally|msi|claw|valve|steam\s*deck|hp|dell)\b|삼성|갤럭시|갤북|갤탭|레노버|씽크패드|싱크패드|씽패|그램|젠북|제피러스|로갈리|스팀덱|샤오신/i;
const APPLE_CHIP_RE = /\bapple\s*(?:m[1-9]\d?|a1\d)\b|애플\s*m[1-9]|애플\s*실리콘/i;

export function inspectQueryIdentity(rawQuery: string): QueryGuardResult {
  const cleaned = rawQuery.trim();
  const expanded = expandKoreanShorthand(cleaned);

  const hasNonAppleOem = NON_APPLE_OEM_RE.test(cleaned);
  const hasAppleOem = !hasNonAppleOem && APPLE_QUERY_RE.test(cleaned);

  if (hasAppleOem && APPLE_FORBIDDEN_CHIP_RE.test(cleaned)) {
    return {
      contradictory: true,
      reason: "Apple 기기에는 AMD Ryzen, Snapdragon, Intel Core Ultra, NVIDIA RTX 칩셋이 탑재된 정식 출시 모델이 존재하지 않습니다.",
      expectedBrand: "Apple",
      expectedCategory: /iphone|아이폰/i.test(cleaned) ? "phone" : /ipad|아이패드|아패/i.test(cleaned) ? "tablet" : "mac",
      platformHint: null,
      genTokens: [],
    };
  }

  if (hasNonAppleOem && APPLE_CHIP_RE.test(cleaned)) {
    return {
      contradictory: true,
      reason: "타사 하드웨어에는 Apple Silicon(M/A 시리즈) 칩셋이 탑재된 정식 출시 모델이 존재하지 않습니다.",
      expectedBrand: null,
      expectedCategory: "laptop",
      platformHint: null,
      genTokens: [],
    };
  }

  // Non-standard custom PC combo queries (e.g., "RTX 4070 Ti 조립컴", "7800X3D + 4080")
  if (
    !hasAppleOem &&
    !hasNonAppleOem &&
    (/조립\s*pc|조립컴|조립\s*본체|\bcustom\s*pc\b/i.test(cleaned) || /\s+\+\s+/.test(cleaned))
  ) {
    return {
      contradictory: true,
      reason: "단일 제조사 표준 모델명이 없는 조립 PC 구성입니다. 정식 출시 완제품 또는 단품 CPU·그래픽카드로 조회해 보세요.",
      expectedBrand: /rtx|geforce/i.test(cleaned) ? "NVIDIA" : null,
      expectedCategory: /rtx|geforce/i.test(cleaned) ? "gpu" : "laptop",
      platformHint: null,
      genTokens: [],
    };
  }

  let expectedBrand: string | null = null;
  if (hasAppleOem) expectedBrand = "Apple";
  else if (/samsung|galaxy|삼성|갤럭시|갤북|갤탭|\bs(?:2\d|[3-9]\d)\b/i.test(cleaned)) expectedBrand = "Samsung";
  else if (/lenovo|thinkpad|legion|xiaoxin|레노버|씽크패드|싱크패드|씽패|샤오신|리전|\b(?:t480s?|t14|p14s|p16v|y700)\b/i.test(cleaned)) expectedBrand = "Lenovo";
  else if (/\blg\b|\bgram\b|그램|엘지/i.test(cleaned)) expectedBrand = "LG";
  else if (/asus|zenbook|zephyrus|rog\s*ally|에이수스|젠북|제피러스|로갈리/i.test(cleaned)) expectedBrand = "ASUS";
  else if (/valve|steam\s*deck|스팀덱/i.test(cleaned)) expectedBrand = "Valve";
  else if (/msi|claw|클로/i.test(cleaned)) expectedBrand = "MSI";
  else if (/nvidia|geforce|\brtx\s*\d{3,4}\b|지포스/i.test(cleaned)) expectedBrand = "NVIDIA";

  let expectedCategory: DeviceCategory | null = null;
  if (/macbook|mac\s*mini|mac\s*studio|맥북|맥에어|맥프레|맥미니|맥스튜디오/i.test(cleaned)) expectedCategory = "mac";
  else if (/iphone|아이폰|galaxy\s*s\d|갤럭시\s*s\d|fold|flip|폴드|플립/i.test(cleaned)) expectedCategory = "phone";
  else if (/ipad|아이패드|아패|tab\s*s\d|갤탭|xiaoxin|샤오신|y700/i.test(cleaned)) expectedCategory = "tablet";
  else if (/steam\s*deck|스팀덱|rog\s*ally|로갈리|legion\s*go|리전고|claw|클로/i.test(cleaned)) expectedCategory = "umpc";
  else if (!hasNonAppleOem && /\brtx\s*\d{3,4}\b|geforce|지포스/i.test(cleaned)) expectedCategory = "gpu";
  else if (hasNonAppleOem && !/ultragear|울트라기어|모니터|monitor|oled\s*tv|watch|워치|buds|버즈/i.test(cleaned)) expectedCategory = "laptop";

  const platformHint: "intel" | "amd" | null = /\bamd\b|\bryzen\b|라이젠/i.test(cleaned)
    ? "amd"
    : /\bintel\b|인텔/i.test(cleaned)
    ? "intel"
    : null;

  const genTokens: string[] = [];
  // Apple M-series (m1..m99)
  for (const m of expanded.replace(/\bm\.2\b/g, " ").matchAll(/(?:^|\s)m([1-9]\d?)(?=$|\s)/g)) {
    genTokens.push(`m${m[1]}`);
  }
  // iPhone number
  const ipM = expanded.match(/\biphone\s*(\d{1,2}e?)\b/);
  if (ipM) genTokens.push(`iphone_${ipM[1]}`);
  // Galaxy S number
  if (!/\btab\s*s/.test(expanded)) {
    const gsM = expanded.match(/(?:galaxy\s*|^|\s)s(2\d|[3-9]\d)(?=$|\s|\+)/);
    if (gsM) genTokens.push(`s${gsM[1]}`);
  }
  // Galaxy Tab S number
  const tsM = expanded.match(/\btab\s*s(\d{1,2})\b/);
  if (tsM) genTokens.push(`tabs${tsM[1]}`);
  // Galaxy Book number
  const gbM = expanded.match(/\bbook\s*(\d{1,2})\b/);
  if (gbM) genTokens.push(`book${gbM[1]}`);
  // RTX GPU number (only for standalone GPU queries, not laptop GPU modifiers!)
  if (expectedCategory === "gpu") {
    const rtxM = expanded.match(/\brtx\s*(\d{4})\b/);
    if (rtxM) genTokens.push(`rtx_${rtxM[1]}`);
  }
  // ThinkPad model code
  const tpM = expanded.match(/\b(t480s?|t490|t14|p14s|p16v|x1)\b/);
  if (tpM) genTokens.push(tpM[1]);

  return {
    contradictory: false,
    reason: null,
    expectedBrand,
    expectedCategory,
    platformHint,
    genTokens: Array.from(new Set(genTokens)),
  };
}

function tokenExistsInCorpus(corpus: string, token: string): boolean {
  const low = corpus.toLowerCase();
  if (/^m\d{1,2}$/.test(token)) {
    return new RegExp(`(?:^|[^a-z0-9])${token}(?=$|[^0-9])`, "i").test(low);
  }
  if (token.startsWith("iphone_")) {
    const num = token.slice(7);
    return new RegExp(`\\biphone\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }
  if (/^s\d{2}$/.test(token)) {
    return new RegExp(`(?:^|[^a-z0-9])${token}(?=$|[^0-9])`, "i").test(low);
  }
  if (token.startsWith("tabs")) {
    const num = token.slice(4);
    return new RegExp(`\\btab\\s*s${num}(?=$|[^0-9])`, "i").test(low);
  }
  if (token.startsWith("book")) {
    const num = token.slice(4);
    return new RegExp(`\\bbook\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }
  if (token.startsWith("rtx_")) {
    const num = token.slice(4);
    return new RegExp(`\\brtx\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }
  return new RegExp(`(?:^|[^a-z0-9])${token}(?=$|[^a-z0-9])`, "i").test(low);
}

interface TrimHint {
  ramGb?: number;
  storageGb?: number;
  gpuHint?: string;
  cpuHint?: string;
  baseQuery: string;
}

export function extractTrimHints(rawQuery: string): TrimHint {
  let base = rawQuery.trim();
  let ramGb: number | undefined;
  let storageGb: number | undefined;
  let gpuHint: string | undefined;
  let cpuHint: string | undefined;

  // RAM hint: "16기가", "32GB", "64g"
  const ramM = base.match(/(?:^|\s)(\d{1,3})\s*(?:gb|기가|g)(?:\s*ram|램)?(?=$|\s)/i);
  if (ramM) {
    const val = Number(ramM[1]);
    if ([4, 6, 8, 12, 16, 18, 24, 32, 36, 48, 64, 96, 128].includes(val)) {
      ramGb = val;
      base = base.replace(ramM[0], " ").trim();
    } else if ([128, 256, 512].includes(val)) {
      storageGb = val;
      base = base.replace(ramM[0], " ").trim();
    }
  }

  // Storage hint: "512GB", "1TB", "2TB"
  const stM = base.match(/(?:^|\s)(\d)\s*tb(?=$|\s)/i);
  if (stM) {
    storageGb = Number(stM[1]) * 1024;
    base = base.replace(stM[0], " ").trim();
  }

  // Inline laptop GPU modifier (only strip when another laptop brand/model exists)
  if (NON_APPLE_OEM_RE.test(base)) {
    const gpuM = base.match(/\b(rtx\s*\d{3,4}(?:\s*ada)?|mx150|arc|780m)\b/i);
    if (gpuM) {
      gpuHint = gpuM[1].toLowerCase();
      base = base.replace(gpuM[0], " ").trim();
    }
    const cpuM = base.match(/\b(i[579]-\d{4}[uhp]|1[2568]5[hu]|2[258][568][hv]|8840[hu]s?|8945hs|hx\s*370)\b/i);
    if (cpuM) {
      cpuHint = cpuM[1].toLowerCase();
      base = base.replace(cpuM[0], " ").trim();
    }
  }

  return {
    ramGb,
    storageGb,
    gpuHint,
    cpuHint,
    baseQuery: base.replace(/\s+/g, " ").trim() || rawQuery.trim(),
  };
}

export function selectPinnedTrimId(device: DeviceSpec, hint: TrimHint): string {
  if (device.trims.length === 0) return "";
  let best = device.trims[0];
  let bestScore = -1;

  for (const t of device.trims) {
    let score = 0;
    const text = `${t.label} ${t.cpu} ${t.gpu}`.toLowerCase();
    if (hint.ramGb !== undefined && t.ramGb === hint.ramGb) score += 4;
    if (hint.storageGb !== undefined && t.storageGb === hint.storageGb) score += 2;
    if (hint.gpuHint && text.includes(hint.gpuHint.replace(/\s+/g, " "))) score += 5;
    if (hint.cpuHint && text.includes(hint.cpuHint)) score += 5;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best.id;
}

// Precomputed O(1) lookup tables
const BY_SLUG = new Map<string, DeviceSpec>();
const EXACT_INDEX = new Map<string, DeviceSpec[]>();
const COMPACT_INDEX = new Map<string, DeviceSpec[]>();

function normKey(s: string): string {
  return expandKoreanShorthand(s).replace(/\s+/g, " ").trim();
}

function addIdx(map: Map<string, DeviceSpec[]>, k: string, dev: DeviceSpec) {
  if (!k) return;
  const arr = map.get(k);
  if (!arr) map.set(k, [dev]);
  else if (!arr.includes(dev)) arr.push(dev);
}

for (const dev of MASTER_CATALOG) {
  BY_SLUG.set(dev.slug, dev);
  const noBrand = dev.canonicalName.replace(new RegExp(`^${dev.brand}\\s+`, "i"), "").trim();
  const noYear = dev.canonicalName.replace(/\s*\([^)]*20\d{2}[^)]*\)\s*/g, " ").trim();
  const keys = [dev.slug, dev.canonicalName, dev.shortName, noBrand, noYear, ...dev.aliases];
  for (const k of keys) {
    const n = normKey(k);
    addIdx(EXACT_INDEX, n, dev);
    addIdx(COMPACT_INDEX, n.replace(/\s+/g, ""), dev);
  }
}

export function getCatalogDeviceBySlug(slug: string): DeviceSpec | null {
  return BY_SLUG.get(slug) ?? null;
}

export function isBrandCompatible(actualBrand: string, expectedBrand: string | null): boolean {
  if (!expectedBrand) return true;
  const a = actualBrand.toLowerCase().trim();
  const e = expectedBrand.toLowerCase().trim();
  return a === e || a.startsWith(`${e} `) || a.includes(e) || e.includes(a);
}

export function isDeviceCompatibleWithGuard(device: DeviceSpec, guard: QueryGuardResult): boolean {
  if (guard.contradictory) return false;
  if (!isBrandCompatible(device.brand, guard.expectedBrand)) {
    return false;
  }
  if (guard.platformHint === "amd" && !/amd|ryzen/i.test(`${device.canonicalName} ${device.trims.map((t) => t.cpu).join(" ")}`)) {
    return false;
  }
  if (guard.platformHint === "intel" && !/intel|core/i.test(`${device.canonicalName} ${device.trims.map((t) => t.cpu).join(" ")}`)) {
    return false;
  }
  const corpus = `${device.canonicalName} ${device.shortName} ${device.aliases.join(" ")} ${device.trims.map((t) => `${t.cpu} ${t.gpu}`).join(" ")}`;
  for (const tok of guard.genTokens) {
    if (!tokenExistsInCorpus(corpus, tok)) return false;
  }
  return true;
}

export function matchCatalogDevice(rawQuery: string): { device: DeviceSpec; pinnedTrimId: string } | null {
  const cleaned = rawQuery.trim();
  if (!cleaned) return null;

  const guard = inspectQueryIdentity(cleaned);
  if (guard.contradictory) return null;

  const hint = extractTrimHints(cleaned);
  const queries = Array.from(new Set([cleaned, hint.baseQuery]));

  for (const q of queries) {
    const n = normKey(q);
    const exactCandidates = EXACT_INDEX.get(n) ?? [];
    for (const dev of exactCandidates) {
      if (isDeviceCompatibleWithGuard(dev, guard)) {
        return { device: dev, pinnedTrimId: selectPinnedTrimId(dev, hint) };
      }
    }
    const compactCandidates = COMPACT_INDEX.get(n.replace(/\s+/g, "")) ?? [];
    for (const dev of compactCandidates) {
      if (isDeviceCompatibleWithGuard(dev, guard)) {
        return { device: dev, pinnedTrimId: selectPinnedTrimId(dev, hint) };
      }
    }
  }

  return null;
}

export function buildCatalogSuggestions(rawQuery: string, limit = 4): SuggestionChip[] {
  const guard = inspectQueryIdentity(rawQuery);
  const expanded = expandKoreanShorthand(rawQuery);
  const newestFirst = [...MASTER_CATALOG].sort((a, b) => b.releaseYear - a.releaseYear);
  const picks: DeviceSpec[] = [];

  const pushMatch = (predicate: (d: DeviceSpec) => boolean) => {
    for (const d of newestFirst) {
      if (picks.length >= limit) break;
      if (picks.includes(d)) continue;
      if (predicate(d)) picks.push(d);
    }
  };

  // Sub-family priority so "맥미니 m7" suggests Mac mini M4, "아이폰 99" suggests iPhone 16 Pro, "갤럭시 S35" suggests Galaxy S25 Ultra
  if (/mac\s*mini/.test(expanded)) pushMatch((d) => /mac\s*mini/i.test(d.canonicalName));
  else if (/mac\s*studio/.test(expanded)) pushMatch((d) => /mac\s*studio/i.test(d.canonicalName));
  else if (/macbook\s*pro/.test(expanded)) pushMatch((d) => /macbook\s*pro/i.test(d.canonicalName));
  else if (/macbook\s*air/.test(expanded)) pushMatch((d) => /macbook\s*air/i.test(d.canonicalName));
  else if (/macbook/.test(expanded)) pushMatch((d) => /macbook/i.test(d.canonicalName));
  else if (/iphone/.test(expanded)) pushMatch((d) => /iphone/i.test(d.canonicalName));
  else if (/ipad/.test(expanded)) pushMatch((d) => /ipad/i.test(d.canonicalName));
  else if (/thinkpad/.test(expanded)) pushMatch((d) => /thinkpad/i.test(d.canonicalName));
  else if (/galaxy\s*book/.test(expanded)) pushMatch((d) => /galaxy\s*book/i.test(d.canonicalName));
  else if (/galaxy\s*tab/.test(expanded)) pushMatch((d) => /galaxy\s*tab/i.test(d.canonicalName));
  else if (/galaxy\s*s|\bs\d{2}\b/.test(expanded)) pushMatch((d) => /galaxy\s*s\d/i.test(d.canonicalName));

  if (guard.expectedBrand && guard.expectedCategory) {
    pushMatch((d) => d.brand === guard.expectedBrand && d.category === guard.expectedCategory);
  }
  if (guard.expectedBrand) {
    pushMatch((d) => d.brand === guard.expectedBrand);
  }
  if (guard.expectedCategory) {
    pushMatch((d) => d.category === guard.expectedCategory);
  }
  pushMatch(() => true);

  return picks.slice(0, limit).map((d) => ({
    slug: d.slug,
    canonicalName: d.canonicalName,
    shortName: d.shortName,
    category: d.category,
  }));
}

export function searchCatalogAutocomplete(query: string, limit = 8): DeviceSpec[] {
  const q = normKey(query);
  if (!q) {
    // Curated starter set for instant 1-click entry
    const featured = [
      "thinkpad-t480",
      "macbook-air-13-m1",
      "macbook-pro-14-m4",
      "thinkpad-p14s-gen5-intel",
      "thinkpad-p16v-gen2",
      "galaxy-book4-pro-14",
      "iphone-16-pro",
      "galaxy-s25-ultra",
    ];
    return featured.map((s) => BY_SLUG.get(s)).filter((d): d is DeviceSpec => Boolean(d)).slice(0, limit);
  }

  const guard = inspectQueryIdentity(query);
  if (guard.contradictory) return [];

  const compactQ = q.replace(/\s+/g, "");
  const scored: Array<{ dev: DeviceSpec; score: number }> = [];

  for (const dev of MASTER_CATALOG) {
    if (!isDeviceCompatibleWithGuard(dev, guard)) continue;
    const corpus = [dev.canonicalName, dev.shortName, ...dev.aliases].map(normKey);
    let score = 0;
    for (const c of corpus) {
      const cc = c.replace(/\s+/g, "");
      if (c === q || cc === compactQ) {
        score = Math.max(score, 100);
      } else if (c.startsWith(q) || cc.startsWith(compactQ)) {
        score = Math.max(score, 70);
      } else if (c.includes(q) || cc.includes(compactQ)) {
        score = Math.max(score, 40);
      }
    }
    if (score > 0) scored.push({ dev, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || b.dev.releaseYear - a.dev.releaseYear)
    .slice(0, limit)
    .map((s) => s.dev);
}

// ============================================================================
// 4. HARDWARE-ATTRIBUTE-DRIVEN REFURBISHED INSPECTION CHECKPOINTS (EXACTLY 3 LINES)
// ============================================================================

export function buildInspectionPoints(device: DeviceSpec, trimSpec: DeviceTrim): InspectionPoint[] {
  const panel = device.display.panelType;
  const slot = device.ramSpec.slotType;

  // 1) Display panel check (strictly from real panelType — ZERO OLED text on IPS/Mini-LED/TN!)
  const panelCheck: InspectionPoint =
    panel === "OLED"
      ? {
          id: "panel",
          label: "디스플레이 (OLED)",
          value: "번인(잔상) · 녹조 점검",
          detail: "회색·흰색 단색 화면에서 상태바·작업표시줄 잔상 및 색 균일도 확인",
          tone: "caution",
        }
      : panel === "Mini-LED"
      ? {
          id: "panel",
          label: "디스플레이 (Mini-LED)",
          value: "불량화소 · 코팅 벗겨짐 점검",
          detail: "단색 화면에서 불량화소·로컬디밍 균일도·반사방지 코팅 손상 확인",
          tone: "neutral",
        }
      : panel === "IPS" || panel === "TN"
      ? {
          id: "panel",
          label: `디스플레이 (${panel})`,
          value: "빛샘 · 화이트스팟 · 불량화소 점검",
          detail:
            device.display.brightnessNits !== null && device.display.brightnessNits <= 300
              ? `${device.display.brightnessNits}nits 기본 패널 — 어두운 화면 빛샘·화이트스팟 및 색역 옵션 확인`
              : "어두운/흰 단색 화면에서 모서리 빛샘·화이트스팟·키보드 자국 확인",
          tone: "neutral",
        }
      : {
          id: "ports",
          label: device.category === "gpu" ? "출력 포트 · 봉인 씰" : "포트 · 활성화 잠금",
          value: device.category === "gpu" ? "HDMI/DP 출력 · 봉인 씰 · 고주파 점검" : "전 포트 인식 · 계정 잠금 해제 확인",
          detail:
            device.category === "gpu"
              ? "임의 분해 시 보증 제한 및 3DMark 부하 온도·팬 소음 확인"
              : "초기화 후 나의 찾기(활성화 잠금)·MDM 해제 및 단자 접촉 점검",
          tone: "caution",
        };

  // 2) Memory expandability / hardware integrity check
  const ramCheck: InspectionPoint =
    slot === "sodimm_2slot" || slot === "sodimm_1slot"
      ? {
          id: "ram",
          label: "메모리 확장성",
          value: `SODIMM 자가 증설 가능 (최대 ${device.ramSpec.maxRamGb}GB)`,
          detail: `${device.ramSpec.standard} — 기본 ${trimSpec.ramGb}GB 매물 구매 후 추후 증설 유리`,
          tone: "positive",
        }
      : slot === "vram_dedicated"
      ? {
          id: "ram",
          label: "VRAM · 유통 보증",
          value: `${trimSpec.ramGb}GB 전용 VRAM · 시리얼 잔여 보증 확인`,
          detail: `${device.ramSpec.standard} — 장시간 풀로드 이력 및 권장 파워 용량 대조`,
          tone: "neutral",
        }
      : {
          id: "ram",
          label: "메모리 확장성",
          value: "온보드 고정 · 출고 후 증설 불가",
          detail: `${device.ramSpec.standard} (${trimSpec.ramGb}GB) — 구매 단계에서 목표 용량 확정 필수`,
          tone: trimSpec.ramGb <= 8 && (device.category === "mac" || device.category === "laptop") ? "caution" : "neutral",
        };

  // 3) Battery / Ports / Category-specific check (ZERO stick drift on laptops!)
  let thirdCheck: InspectionPoint;
  if (device.slug === "thinkpad-t480") {
    thirdCheck = {
      id: "battery-ports",
      label: "듀얼 배터리 · TB3 포트",
      value: "내장(24Wh)+탈착식 효율 · Thunderbolt 3 패치 확인",
      detail: "PowerBridge 2개 배터리 잔여율 및 USB-C 충전 단자 유격·BIOS 잠금 해제 필수 점검",
      tone: "caution",
    };
  } else if (device.category === "umpc") {
    thirdCheck = {
      id: "controls",
      label: "조작부 · 배터리 효율",
      value: "스틱 드리프트 · 트리거 · 배터리 85% 이상 확인",
      detail: "게임패드 테스터 스틱 원형 오차 및 고출력 USB-C 충전 단자 유격 점검",
      tone: "caution",
    };
  } else if (device.category === "phone") {
    thirdCheck = {
      id: "battery-imei",
      label: "배터리 효율 · 정상해지",
      value: "배터리 85% 이상 · IMEI 정상해지 여부 확인",
      detail:
        device.brand === "Apple"
          ? "배터리 성능 최대치 85%+, 트루톤·Face ID 정상 작동 및 선택약정 가능 확인"
          : "배터리 효율·초음파 지문인식·자급제 또는 확정기변 가능 단말기 여부 확인",
      tone: "positive",
    };
  } else if (device.category === "tablet") {
    thirdCheck = {
      id: "battery-pen",
      label: "배터리 · 펜슬 · 단자",
      value: "배터리 85% 이상 · 펜슬 필압 · 본체 휘어짐 확인",
      detail: "USB-C 충전 단자 유격과 스타일러스 자석 충전·필압 인식 점검",
      tone: "positive",
    };
  } else if (device.category === "gpu") {
    thirdCheck = {
      id: "thermal",
      label: "전력 · 쿨링 상태",
      value: `TBP ${device.battery.capacityWhOrMah ?? "-"}W · 부하 온도 80℃ 이하 확인`,
      detail: `${device.battery.chargingSpec} · 팬 베어링 소음 및 보조전원 커넥터 변색 확인`,
      tone: "neutral",
    };
  } else if (device.battery.unit === "W") {
    thirdCheck = {
      id: "thermal",
      label: "쿨링 · 전원 상태",
      value: `최대 ${device.battery.capacityWhOrMah ?? "-"}W · 팬 베어링 소음 점검`,
      detail: "연속 멀티 부하 시 팬 이상 소음·고주파(코일 울음) 및 흡기구 먼지 확인",
      tone: "positive",
    };
  } else {
    thirdCheck = {
      id: "battery-ports",
      label: "배터리 효율 · 충전 단자",
      value: "설계 용량 85% 이상 · USB-C 포트 유격 확인",
      detail: `${device.battery.chargingSpec} · 정품 어댑터 동봉 여부 및 힌지·키보드 입력 점검`,
      tone: "positive",
    };
  }

  return [panelCheck, ramCheck, thirdCheck];
}

export function buildKreamSearchUrl(device: DeviceSpec, trimSpec?: DeviceTrim | null): string {
  const base = device.canonicalName
    .replace(/^Apple\s+/i, "")
    .replace(/^Samsung\s+/i, "")
    .replace(/^Lenovo\s+/i, "")
    .replace(/^NVIDIA\s+GeForce\s+/i, "")
    .replace(/\s*\([^)]*20\d{2}[^)]*\)/g, "")
    .trim();
  const suffix = trimSpec && device.category !== "gpu" ? ` ${trimSpec.ramGb}GB` : "";
  return `https://kream.co.kr/search?keyword=${encodeURIComponent(`${base}${suffix}`.trim())}`;
}

export function buildDanawaSearchUrl(device: DeviceSpec): string {
  const base = device.canonicalName
    .replace(/\s*\([^)]*20\d{2}[^)]*\)/g, "")
    .trim();
  return `https://search.danawa.com/dsearch.php?query=${encodeURIComponent(base)}`;
}

/**
 * Returns 3~4 curated rival devices in the same category for the `[+ 비교 기기 추가]` picker.
 */
export function getSuggestedCompareRivals(device: DeviceSpec, limit = 4): DeviceSpec[] {
  const picks: DeviceSpec[] = [];
  const push = (d: DeviceSpec | undefined | null) => {
    if (!d || d.slug === device.slug || picks.some((p) => p.slug === d.slug)) return;
    picks.push(d);
  };

  push(getDefaultComparePeer(device));

  const sameCat = MASTER_CATALOG.filter((d) => d.category === device.category && d.slug !== device.slug).sort(
    (a, b) => b.releaseYear - a.releaseYear
  );
  for (const d of sameCat) {
    if (picks.length >= limit) break;
    push(d);
  }
  return picks.slice(0, limit);
}

const CURATED_DEFAULT_PEERS: Record<string, string> = {
  "macbook-air-13-m1": "macbook-pro-14-m4",
  "macbook-air-13-m2": "macbook-pro-14-m4",
  "macbook-air-15-m2": "macbook-pro-14-m4",
  "macbook-air-13-m3": "macbook-pro-14-m4",
  "macbook-air-15-m3": "macbook-pro-14-m4",
  "macbook-air-13-m4": "macbook-pro-14-m4",
  "macbook-air-15-m4": "macbook-pro-14-m4",
  "macbook-pro-14-m4": "macbook-air-13-m1",
  "macbook-pro-14-m1-pro": "macbook-pro-14-m4-pro",
  "macbook-pro-16-m1-pro": "macbook-pro-16-m4-pro",
  "macbook-pro-14-m2-pro": "macbook-pro-14-m4-pro",
  "macbook-pro-14-m3-pro": "macbook-pro-14-m4-pro",
  "macbook-pro-14-m4-pro": "macbook-pro-14-m4",
  "macbook-pro-16-m4-pro": "macbook-pro-16-m4-max",
  "macbook-pro-16-m4-max": "macbook-pro-16-m4-pro",
  "mac-mini-m1": "mac-mini-m4",
  "mac-mini-m2": "mac-mini-m4",
  "mac-mini-m4": "mac-mini-m4-pro",
  "mac-mini-m4-pro": "mac-studio-m4-max",
  "mac-studio-m2-max": "mac-studio-m4-max",
  "mac-studio-m4-max": "mac-mini-m4-pro",
  "thinkpad-t480": "thinkpad-t14-gen5",
  "thinkpad-t480s": "thinkpad-x1-carbon-gen12",
  "thinkpad-t14-gen5": "thinkpad-x1-carbon-gen12",
  "thinkpad-x1-carbon-gen12": "thinkpad-t14-gen5",
  "thinkpad-p14s-gen5-intel": "thinkpad-p16v-gen2",
  "thinkpad-p14s-gen5-amd": "thinkpad-p14s-gen5-intel",
  "thinkpad-p16v-gen2": "thinkpad-p14s-gen5-intel",
  "galaxy-book3-pro-14": "galaxy-book5-pro-14",
  "galaxy-book4-pro-14": "galaxy-book5-pro-14",
  "galaxy-book5-pro-14": "macbook-pro-14-m4",
  "lg-gram-16-2025": "lg-gram-pro-16-2025",
  "lg-gram-pro-16-2025": "macbook-air-15-m4",
  "iphone-12": "iphone-16",
  "iphone-13": "iphone-16",
  "iphone-13-mini": "iphone-16",
  "iphone-13-pro": "iphone-16-pro",
  "iphone-14-pro": "iphone-16-pro",
  "iphone-15": "iphone-16",
  "iphone-15-pro": "iphone-16-pro",
  "iphone-16e": "iphone-16",
  "iphone-16": "iphone-16-pro",
  "iphone-16-pro": "iphone-13-pro",
  "iphone-16-pro-max": "galaxy-s25-ultra",
  "galaxy-s23": "galaxy-s25",
  "galaxy-s23-ultra": "galaxy-s25-ultra",
  "galaxy-s24": "galaxy-s25",
  "galaxy-s24-ultra": "galaxy-s25-ultra",
  "galaxy-s25": "iphone-16",
  "galaxy-s25-ultra": "iphone-16-pro-max",
  "galaxy-z-fold6": "galaxy-s25-ultra",
  "galaxy-z-flip6": "galaxy-s25",
  "ipad-pro-11-m1": "ipad-pro-11-m4",
  "ipad-pro-11-m4": "ipad-air-11-m3",
  "ipad-pro-13-m4": "ipad-pro-11-m4",
  "ipad-air-5-m1": "ipad-air-11-m3",
  "ipad-air-11-m3": "ipad-pro-11-m4",
  "ipad-mini-7": "ipad-air-11-m3",
  "galaxy-tab-s8": "galaxy-tab-s9",
  "galaxy-tab-s9": "galaxy-tab-s10-ultra",
  "galaxy-tab-s10-ultra": "ipad-pro-13-m4",
  "steam-deck-oled": "rog-ally-x",
  "rog-ally": "rog-ally-x",
  "rog-ally-x": "steam-deck-oled",
  "legion-go": "rog-ally-x",
  "legion-go-s": "steam-deck-oled",
  "msi-claw-8-ai": "rog-ally-x",
  "rtx-3060": "rtx-4060",
  "rtx-3080": "rtx-4070-super",
  "rtx-4060": "rtx-5070",
  "rtx-4070-super": "rtx-5070",
  "rtx-4070-ti": "rtx-5070-ti",
  "rtx-4090": "rtx-5090",
  "rtx-5070": "rtx-5070-ti",
  "rtx-5070-ti": "rtx-5080",
  "rtx-5080": "rtx-5090",
  "rtx-5090": "rtx-4090",
};

/**
 * Automatically selects the most relevant flagship peer in the same category when
 * a user enters with a single `?q=` device so the 2-column Apple Compare sheet & 3D vector
 * render symmetrically from the very first frame.
 */
export function getDefaultComparePeer(device: DeviceSpec): DeviceSpec {
  const curatedSlug = CURATED_DEFAULT_PEERS[device.slug];
  if (curatedSlug) {
    const found = BY_SLUG.get(curatedSlug);
    if (found && found.slug !== device.slug) return found;
  }

  const sameCat = MASTER_CATALOG.filter((d) => d.category === device.category && d.slug !== device.slug);
  if (sameCat.length > 0) {
    const newest = [...sameCat].sort((a, b) => b.releaseYear - a.releaseYear);
    return newest[0];
  }
  return MASTER_CATALOG.find((d) => d.slug !== device.slug) ?? device;
}

/**
 * Computes realistic benchmark upper bounds per device category so horizontal gauge bars
 * reflect true absolute headroom + relative ratio rather than forcing the higher device to 100%.
 */
export function getCategoryBenchmarkCeilings(category: DeviceCategory): {
  single: number;
  multi: number;
  gpuCalibrated: number;
} {
  const domainMatch = (c: DeviceCategory) =>
    category === "mac" || category === "laptop" ? c === "mac" || c === "laptop" : c === category;

  let maxSingle = 1;
  let maxMulti = 1;
  let maxGpu = 1;

  for (const d of MASTER_CATALOG) {
    if (!domainMatch(d.category)) continue;
    for (const t of d.trims) {
      if (t.benchmarks.gb6Single > maxSingle) maxSingle = t.benchmarks.gb6Single;
      if (t.benchmarks.cbR23MultiOrGb6Multi > maxMulti) maxMulti = t.benchmarks.cbR23MultiOrGb6Multi;
      const gCal =
        (category === "mac" || category === "laptop") && t.benchmarks.gpuMetricKind === "metal"
          ? Math.round(t.benchmarks.gpu3dMarkOrMetal / 4.8)
          : t.benchmarks.gpu3dMarkOrMetal;
      if (gCal > maxGpu) maxGpu = gCal;
    }
  }

  return {
    single: Math.round(maxSingle * 1.06),
    multi: Math.round(maxMulti * 1.06),
    gpuCalibrated: Math.round(maxGpu * 1.06),
  };
}
