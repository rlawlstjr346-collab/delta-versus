import type { DeviceProfile, SpecGroup, SpecItem } from "../types";
import { EXTRA_SILICON_ENTRIES } from "./siliconExtra";

export type SiliconKind = "apple_soc" | "x86_cpu" | "gpu" | "mobile_ap";

export interface SiliconEntry {
  id: string;
  name: string;
  kind: SiliconKind;
  aliases: string[];
  arch: string;
  process: string;
  cores?: string;
  tdpW?: number;
  vramGb?: number;
  memBandwidthGbs?: number;
  isMobile?: boolean;
  isIntegrated?: boolean;
  // Benchmarks (verified public medians from Geekbench 6 DB / Notebookcheck / Cinebench / UL 3DMark)
  cinebenchR23Single?: number;
  cinebenchR23Multi?: number;
  cinebench2024Single?: number;
  cinebench2024Multi?: number;
  geekbench6Single?: number;
  geekbench6Multi?: number;
  geekbench6Gpu?: number;
  geekbench6GpuApi?: "Metal" | "OpenCL" | "Vulkan";
  threemarkWle?: number; // 3DMark Wild Life Extreme
  threemarkTimeSpy?: number; // 3DMark Time Spy Graphics
  stabilityPct?: number; // 20-min stress loop stability %
  sourceName: string;
  sourceUrl: string;
}

export const SILICON_DB: SiliconEntry[] = [
  // ===================== APPLE SILICON (MAC / IPAD) =====================
  {
    id: "apple-m4-max",
    name: "Apple M4 Max",
    kind: "apple_soc",
    aliases: ["apple m4 max", "m4 max"],
    arch: "ARMv9.2-A (14~16C CPU / 32~40C GPU)",
    process: "TSMC 3nm (N3E)",
    cores: "16코어 (12P+4E) / 40코어 GPU",
    memBandwidthGbs: 546,
    cinebenchR23Single: 2230,
    cinebenchR23Multi: 25600,
    cinebench2024Single: 175,
    cinebench2024Multi: 2040,
    geekbench6Single: 3920,
    geekbench6Multi: 25600,
    geekbench6Gpu: 185000,
    geekbench6GpuApi: "Metal",
    threemarkWle: 36500,
    stabilityPct: 94,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m4-pro",
    name: "Apple M4 Pro",
    kind: "apple_soc",
    aliases: ["apple m4 pro", "m4 pro"],
    arch: "ARMv9.2-A (12~14C CPU / 16~20C GPU)",
    process: "TSMC 3nm (N3E)",
    cores: "14코어 (10P+4E) / 20코어 GPU",
    memBandwidthGbs: 273,
    cinebenchR23Single: 2210,
    cinebenchR23Multi: 21500,
    cinebench2024Single: 174,
    cinebench2024Multi: 1690,
    geekbench6Single: 3860,
    geekbench6Multi: 22400,
    geekbench6Gpu: 111000,
    geekbench6GpuApi: "Metal",
    threemarkWle: 21800,
    stabilityPct: 92,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m4",
    name: "Apple M4",
    kind: "apple_soc",
    aliases: ["apple m4", "m4 칩", "m4"],
    arch: "ARMv9.2-A (10C CPU / 10C GPU)",
    process: "TSMC 3nm (N3E)",
    cores: "10코어 (4P+6E) / 10코어 GPU",
    memBandwidthGbs: 120,
    cinebenchR23Single: 2190,
    cinebenchR23Multi: 13800,
    cinebench2024Single: 172,
    cinebench2024Multi: 965,
    geekbench6Single: 3760,
    geekbench6Multi: 14750,
    geekbench6Gpu: 54800,
    geekbench6GpuApi: "Metal",
    threemarkWle: 10900,
    stabilityPct: 86,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m3-max",
    name: "Apple M3 Max",
    kind: "apple_soc",
    aliases: ["apple m3 max", "m3 max"],
    arch: "ARMv8.6-A (14~16C CPU / 30~40C GPU)",
    process: "TSMC 3nm (N3B)",
    cores: "16코어 (12P+4E) / 40코어 GPU",
    memBandwidthGbs: 400,
    cinebenchR23Single: 1930,
    cinebenchR23Multi: 21800,
    cinebench2024Single: 142,
    cinebench2024Multi: 1680,
    geekbench6Single: 3120,
    geekbench6Multi: 21000,
    geekbench6Gpu: 154000,
    geekbench6GpuApi: "Metal",
    threemarkWle: 30200,
    stabilityPct: 91,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m3-pro",
    name: "Apple M3 Pro",
    kind: "apple_soc",
    aliases: ["apple m3 pro", "m3 pro"],
    arch: "ARMv8.6-A (11~12C CPU / 14~18C GPU)",
    process: "TSMC 3nm (N3B)",
    cores: "12코어 (6P+6E) / 18코어 GPU",
    memBandwidthGbs: 150,
    cinebenchR23Single: 1910,
    cinebenchR23Multi: 15200,
    cinebench2024Single: 140,
    cinebench2024Multi: 1080,
    geekbench6Single: 3090,
    geekbench6Multi: 15300,
    geekbench6Gpu: 78500,
    geekbench6GpuApi: "Metal",
    threemarkWle: 15800,
    stabilityPct: 93,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m3",
    name: "Apple M3",
    kind: "apple_soc",
    aliases: ["apple m3", "m3 칩", "m3"],
    arch: "ARMv8.6-A (8C CPU / 8~10C GPU)",
    process: "TSMC 3nm (N3B)",
    cores: "8코어 (4P+4E) / 10코어 GPU",
    memBandwidthGbs: 100,
    cinebenchR23Single: 1890,
    cinebenchR23Multi: 10600,
    cinebench2024Single: 140,
    cinebench2024Multi: 680,
    geekbench6Single: 3070,
    geekbench6Multi: 11900,
    geekbench6Gpu: 47200,
    geekbench6GpuApi: "Metal",
    threemarkWle: 9200,
    stabilityPct: 82,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m2-max",
    name: "Apple M2 Max",
    kind: "apple_soc",
    aliases: ["apple m2 max", "m2 max"],
    arch: "ARMv8.5-A (12C CPU / 30~38C GPU)",
    process: "TSMC 5nm (N5P)",
    cores: "12코어 (8P+4E) / 38코어 GPU",
    memBandwidthGbs: 400,
    cinebenchR23Single: 1640,
    cinebenchR23Multi: 14800,
    cinebench2024Single: 121,
    cinebench2024Multi: 1090,
    geekbench6Single: 2660,
    geekbench6Multi: 14850,
    geekbench6Gpu: 134000,
    geekbench6GpuApi: "Metal",
    threemarkWle: 22100,
    stabilityPct: 92,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m2-pro",
    name: "Apple M2 Pro",
    kind: "apple_soc",
    aliases: ["apple m2 pro", "m2 pro"],
    arch: "ARMv8.5-A (10~12C CPU / 16~19C GPU)",
    process: "TSMC 5nm (N5P)",
    cores: "12코어 (8P+4E) / 19코어 GPU",
    memBandwidthGbs: 200,
    cinebenchR23Single: 1630,
    cinebenchR23Multi: 14600,
    cinebench2024Single: 120,
    cinebench2024Multi: 1050,
    geekbench6Single: 2650,
    geekbench6Multi: 14400,
    geekbench6Gpu: 77000,
    geekbench6GpuApi: "Metal",
    threemarkWle: 13200,
    stabilityPct: 93,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m2",
    name: "Apple M2",
    kind: "apple_soc",
    aliases: ["apple m2", "m2 칩", "m2"],
    arch: "ARMv8.5-A (8C CPU / 8~10C GPU)",
    process: "TSMC 5nm (N5P)",
    cores: "8코어 (4P+4E) / 8~10코어 GPU",
    memBandwidthGbs: 100,
    cinebenchR23Single: 1615,
    cinebenchR23Multi: 8780,
    cinebench2024Single: 118,
    cinebench2024Multi: 575,
    geekbench6Single: 2610,
    geekbench6Multi: 9850,
    geekbench6Gpu: 45400,
    geekbench6GpuApi: "Metal",
    threemarkWle: 7600,
    stabilityPct: 83,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m1-ultra",
    name: "Apple M1 Ultra",
    kind: "apple_soc",
    aliases: ["apple m1 ultra", "m1 ultra"],
    arch: "ARMv8.5-A (20C CPU / 48~64C GPU)",
    process: "TSMC 5nm (N5)",
    cores: "20코어 (16P+4E) / 64코어 GPU",
    memBandwidthGbs: 800,
    cinebenchR23Single: 1530,
    cinebenchR23Multi: 24050,
    cinebench2024Single: 112,
    cinebench2024Multi: 1660,
    geekbench6Single: 2390,
    geekbench6Multi: 17900,
    geekbench6Gpu: 147000,
    geekbench6GpuApi: "Metal",
    threemarkWle: 23400,
    stabilityPct: 97,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m1-max",
    name: "Apple M1 Max",
    kind: "apple_soc",
    aliases: ["apple m1 max", "m1 max"],
    arch: "ARMv8.5-A (10C CPU / 24~32C GPU)",
    process: "TSMC 5nm (N5)",
    cores: "10코어 (8P+2E) / 32코어 GPU",
    memBandwidthGbs: 400,
    cinebenchR23Single: 1525,
    cinebenchR23Multi: 12350,
    cinebench2024Single: 111,
    cinebench2024Multi: 895,
    geekbench6Single: 2380,
    geekbench6Multi: 12250,
    geekbench6Gpu: 109000,
    geekbench6GpuApi: "Metal",
    threemarkWle: 17800,
    stabilityPct: 95,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m1-pro",
    name: "Apple M1 Pro",
    kind: "apple_soc",
    aliases: ["apple m1 pro", "m1 pro"],
    arch: "ARMv8.5-A (8~10C CPU / 14~16C GPU)",
    process: "TSMC 5nm (N5)",
    cores: "10코어 (8P+2E) / 16코어 GPU",
    memBandwidthGbs: 200,
    cinebenchR23Single: 1520,
    cinebenchR23Multi: 12250,
    cinebench2024Single: 111,
    cinebench2024Multi: 880,
    geekbench6Single: 2370,
    geekbench6Multi: 12150,
    geekbench6Gpu: 65500,
    geekbench6GpuApi: "Metal",
    threemarkWle: 10400,
    stabilityPct: 95,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },
  {
    id: "apple-m1",
    name: "Apple M1",
    kind: "apple_soc",
    aliases: ["apple m1", "m1 칩", "m1"],
    arch: "ARMv8.5-A (8C CPU / 7~8C GPU)",
    process: "TSMC 5nm (N5)",
    cores: "8코어 (4P+4E) / 7~8코어 GPU",
    memBandwidthGbs: 68.25,
    cinebenchR23Single: 1514,
    cinebenchR23Multi: 7740,
    cinebench2024Single: 110,
    cinebench2024Multi: 432,
    geekbench6Single: 2345,
    geekbench6Multi: 8360,
    geekbench6Gpu: 32500,
    geekbench6GpuApi: "Metal",
    threemarkWle: 5320,
    stabilityPct: 84,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/mac-benchmarks",
  },

  // ===================== APPLE A-SERIES =====================
  {
    id: "apple-a18-pro",
    name: "Apple A18 Pro",
    kind: "apple_soc",
    aliases: ["apple a18 pro", "a18 pro"],
    arch: "ARMv9.2-A (6C CPU / 6C GPU)",
    process: "TSMC 3nm (N3E)",
    cores: "6코어 (2P+4E) / 6코어 GPU",
    memBandwidthGbs: 60,
    geekbench6Single: 3440,
    geekbench6Multi: 8580,
    geekbench6Gpu: 32900,
    geekbench6GpuApi: "Metal",
    threemarkWle: 4650,
    stabilityPct: 74,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/ios-benchmarks",
  },
  {
    id: "apple-a18",
    name: "Apple A18",
    kind: "apple_soc",
    aliases: ["apple a18", "a18 칩", "a18"],
    arch: "ARMv9.2-A (6C CPU / 5C GPU)",
    process: "TSMC 3nm (N3E)",
    cores: "6코어 (2P+4E) / 5코어 GPU",
    memBandwidthGbs: 60,
    geekbench6Single: 3310,
    geekbench6Multi: 8050,
    geekbench6Gpu: 27900,
    geekbench6GpuApi: "Metal",
    threemarkWle: 4050,
    stabilityPct: 72,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/ios-benchmarks",
  },
  {
    id: "apple-a17-pro",
    name: "Apple A17 Pro",
    kind: "apple_soc",
    aliases: ["apple a17 pro", "a17 pro"],
    arch: "ARMv8.6-A (6C CPU / 6C GPU)",
    process: "TSMC 3nm (N3B)",
    cores: "6코어 (2P+4E) / 6코어 GPU",
    memBandwidthGbs: 51.2,
    geekbench6Single: 2920,
    geekbench6Multi: 7250,
    geekbench6Gpu: 27500,
    geekbench6GpuApi: "Metal",
    threemarkWle: 3920,
    stabilityPct: 71,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/ios-benchmarks",
  },
  {
    id: "apple-a16",
    name: "Apple A16 Bionic",
    kind: "apple_soc",
    aliases: ["apple a16 bionic", "a16 bionic", "a16"],
    arch: "ARMv8.6-A (6C CPU / 5C GPU)",
    process: "TSMC 4nm (N4P)",
    cores: "6코어 (2P+4E) / 5코어 GPU",
    memBandwidthGbs: 51.2,
    geekbench6Single: 2530,
    geekbench6Multi: 6410,
    geekbench6Gpu: 22400,
    geekbench6GpuApi: "Metal",
    threemarkWle: 3320,
    stabilityPct: 75,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/ios-benchmarks",
  },
  {
    id: "apple-a15",
    name: "Apple A15 Bionic",
    kind: "apple_soc",
    aliases: ["apple a15 bionic", "a15 bionic", "a15"],
    arch: "ARMv8.5-A (6C CPU / 5C GPU)",
    process: "TSMC 5nm (N5P)",
    cores: "6코어 (2P+4E) / 5코어 GPU",
    memBandwidthGbs: 34.1,
    geekbench6Single: 2210,
    geekbench6Multi: 5380,
    geekbench6Gpu: 20400,
    geekbench6GpuApi: "Metal",
    threemarkWle: 2980,
    stabilityPct: 76,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/ios-benchmarks",
  },
  {
    id: "apple-a14",
    name: "Apple A14 Bionic",
    kind: "apple_soc",
    aliases: ["apple a14 bionic", "a14 bionic", "a14"],
    arch: "ARMv8.4-A (6C CPU / 4C GPU)",
    process: "TSMC 5nm (N5)",
    cores: "6코어 (2P+4E) / 4코어 GPU",
    memBandwidthGbs: 34.1,
    geekbench6Single: 2040,
    geekbench6Multi: 4720,
    geekbench6Gpu: 14600,
    geekbench6GpuApi: "Metal",
    threemarkWle: 2240,
    stabilityPct: 77,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://browser.geekbench.com/ios-benchmarks",
  },

  // ===================== X86 DESKTOP & MOBILE CPUS =====================
  {
    id: "ryzen-9950x",
    name: "AMD Ryzen 9 9950X",
    kind: "x86_cpu",
    aliases: ["ryzen 9 9950x", "9950x"],
    arch: "Zen 5 (AM5)",
    process: "TSMC 4nm",
    cores: "16코어 32스레드",
    tdpW: 170,
    cinebenchR23Single: 2270,
    cinebenchR23Multi: 42500,
    cinebench2024Single: 138,
    cinebench2024Multi: 2320,
    geekbench6Single: 3350,
    geekbench6Multi: 21800,
    sourceName: "Geekbench 6 DB / Cinebench R23",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-9800x3d",
    name: "AMD Ryzen 7 9800X3D",
    kind: "x86_cpu",
    aliases: ["ryzen 7 9800x3d", "9800x3d"],
    arch: "Zen 5 + 3D V-Cache (AM5)",
    process: "TSMC 4nm",
    cores: "8코어 16스레드 (96MB L3)",
    tdpW: 120,
    cinebenchR23Single: 2140,
    cinebenchR23Multi: 23200,
    cinebench2024Single: 135,
    cinebench2024Multi: 1360,
    geekbench6Single: 3320,
    geekbench6Multi: 18500,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-9700x",
    name: "AMD Ryzen 7 9700X",
    kind: "x86_cpu",
    aliases: ["ryzen 7 9700x", "9700x"],
    arch: "Zen 5 (AM5)",
    process: "TSMC 4nm",
    cores: "8코어 16스레드",
    tdpW: 65,
    cinebenchR23Single: 2210,
    cinebenchR23Multi: 20500,
    cinebench2024Single: 136,
    cinebench2024Multi: 1180,
    geekbench6Single: 3300,
    geekbench6Multi: 16400,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-9600x",
    name: "AMD Ryzen 5 9600X",
    kind: "x86_cpu",
    aliases: ["ryzen 5 9600x", "9600x"],
    arch: "Zen 5 (AM5)",
    process: "TSMC 4nm",
    cores: "6코어 12스레드",
    tdpW: 65,
    cinebenchR23Single: 2180,
    cinebenchR23Multi: 16200,
    cinebench2024Single: 134,
    cinebench2024Multi: 940,
    geekbench6Single: 3240,
    geekbench6Multi: 14100,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-7950x",
    name: "AMD Ryzen 9 7950X",
    kind: "x86_cpu",
    aliases: ["ryzen 9 7950x", "7950x"],
    arch: "Zen 4 (AM5)",
    process: "TSMC 5nm",
    cores: "16코어 32스레드",
    tdpW: 170,
    cinebenchR23Single: 2010,
    cinebenchR23Multi: 38200,
    cinebench2024Single: 120,
    cinebench2024Multi: 2120,
    geekbench6Single: 2940,
    geekbench6Multi: 19900,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-7800x3d",
    name: "AMD Ryzen 7 7800X3D",
    kind: "x86_cpu",
    aliases: ["ryzen 7 7800x3d", "7800x3d"],
    arch: "Zen 4 + 3D V-Cache (AM5)",
    process: "TSMC 5nm",
    cores: "8코어 16스레드 (96MB L3)",
    tdpW: 120,
    cinebenchR23Single: 1810,
    cinebenchR23Multi: 18200,
    cinebench2024Single: 112,
    cinebench2024Multi: 1090,
    geekbench6Single: 2740,
    geekbench6Multi: 15200,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-7700",
    name: "AMD Ryzen 7 7700",
    kind: "x86_cpu",
    aliases: ["ryzen 7 7700", "7700x", "ryzen 7700"],
    arch: "Zen 4 (AM5)",
    process: "TSMC 5nm",
    cores: "8코어 16스레드",
    tdpW: 65,
    cinebenchR23Single: 1940,
    cinebenchR23Multi: 18900,
    cinebench2024Single: 115,
    cinebench2024Multi: 1080,
    geekbench6Single: 2860,
    geekbench6Multi: 15100,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-7600",
    name: "AMD Ryzen 5 7600",
    kind: "x86_cpu",
    aliases: ["ryzen 5 7600", "7600x", "ryzen 7600"],
    arch: "Zen 4 (AM5)",
    process: "TSMC 5nm",
    cores: "6코어 12스레드",
    tdpW: 65,
    cinebenchR23Single: 1890,
    cinebenchR23Multi: 14300,
    cinebench2024Single: 113,
    cinebench2024Multi: 840,
    geekbench6Single: 2810,
    geekbench6Multi: 12900,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-7500f",
    name: "AMD Ryzen 5 7500F",
    kind: "x86_cpu",
    aliases: ["ryzen 5 7500f", "ryzen 7 7500f", "7500f"],
    arch: "Zen 4 (AM5)",
    process: "TSMC 5nm",
    cores: "6코어 12스레드",
    tdpW: 65,
    cinebenchR23Single: 1840,
    cinebenchR23Multi: 13850,
    cinebench2024Single: 110,
    cinebench2024Multi: 815,
    geekbench6Single: 2720,
    geekbench6Multi: 12450,
    sourceName: "Geekbench 6 DB / Cinebench R23",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-5800x3d",
    name: "AMD Ryzen 7 5800X3D",
    kind: "x86_cpu",
    aliases: ["ryzen 7 5800x3d", "5800x3d"],
    arch: "Zen 3 + 3D V-Cache (AM4)",
    process: "TSMC 7nm",
    cores: "8코어 16스레드 (96MB L3)",
    tdpW: 105,
    cinebenchR23Single: 1480,
    cinebenchR23Multi: 14650,
    cinebench2024Single: 92,
    cinebench2024Multi: 840,
    geekbench6Single: 2150,
    geekbench6Multi: 11200,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-5600",
    name: "AMD Ryzen 5 5600",
    kind: "x86_cpu",
    aliases: ["ryzen 5 5600", "5600x", "ryzen 5600"],
    arch: "Zen 3 (AM4)",
    process: "TSMC 7nm",
    cores: "6코어 12스레드",
    tdpW: 65,
    cinebenchR23Single: 1490,
    cinebenchR23Multi: 11100,
    cinebench2024Single: 90,
    cinebench2024Multi: 645,
    geekbench6Single: 2140,
    geekbench6Multi: 9050,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "ryzen-ai-max-395",
    name: "AMD Ryzen AI Max+ 395",
    kind: "x86_cpu",
    aliases: ["ryzen ai max+ 395", "ai max+ 395", "ai max 395", "strix halo"],
    arch: "Zen 5 + Radeon 8060S (40CU)",
    process: "TSMC 4nm",
    cores: "16코어 32스레드 / 40CU GPU",
    tdpW: 120,
    memBandwidthGbs: 256,
    cinebenchR23Single: 2090,
    cinebenchR23Multi: 34800,
    cinebench2024Single: 126,
    cinebench2024Multi: 1940,
    geekbench6Single: 2980,
    geekbench6Multi: 20500,
    geekbench6Gpu: 96000,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 10200,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "ryzen-ai-9-hx-370",
    name: "AMD Ryzen AI 9 HX 370",
    kind: "x86_cpu",
    aliases: ["ryzen ai 9 hx 370", "ai 9 hx 370", "hx 370"],
    arch: "Zen 5 + Zen 5c / Radeon 890M",
    process: "TSMC 4nm",
    cores: "12코어 24스레드 (4P+8c)",
    tdpW: 28,
    cinebenchR23Single: 2020,
    cinebenchR23Multi: 21200,
    cinebench2024Single: 120,
    cinebench2024Multi: 1120,
    geekbench6Single: 2840,
    geekbench6Multi: 14950,
    geekbench6Gpu: 39500,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 3650,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "ryzen-z1-extreme",
    name: "AMD Ryzen Z1 Extreme",
    kind: "x86_cpu",
    aliases: ["ryzen z1 extreme", "z1 extreme"],
    arch: "Zen 4 + RDNA 3 (12CU)",
    process: "TSMC 4nm",
    cores: "8코어 16스레드 / 12CU GPU",
    tdpW: 25,
    cinebenchR23Single: 1740,
    cinebenchR23Multi: 14100,
    cinebench2024Single: 103,
    cinebench2024Multi: 780,
    geekbench6Single: 2450,
    geekbench6Multi: 11200,
    geekbench6Gpu: 29800,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 3150,
    stabilityPct: 91,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "ryzen-z2-go",
    name: "AMD Ryzen Z2 Go",
    kind: "x86_cpu",
    aliases: ["ryzen z2 go", "z2 go"],
    arch: "Zen 3+ + RDNA 2 (12CU)",
    process: "TSMC 6nm",
    cores: "4코어 8스레드 / 12CU GPU",
    tdpW: 20,
    cinebenchR23Single: 1410,
    cinebenchR23Multi: 7150,
    cinebench2024Single: 82,
    cinebench2024Multi: 410,
    geekbench6Single: 1920,
    geekbench6Multi: 6650,
    geekbench6Gpu: 20400,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 2380,
    stabilityPct: 93,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "amd-sephiroth-oled",
    name: "AMD Custom APU 6nm (Sephiroth)",
    kind: "x86_cpu",
    aliases: ["sephiroth", "steam deck oled apu", "van gogh 6nm"],
    arch: "Zen 2 + RDNA 2 (8CU)",
    process: "TSMC 6nm",
    cores: "4코어 8스레드 / 8CU GPU",
    tdpW: 15,
    cinebenchR23Single: 920,
    cinebenchR23Multi: 3850,
    cinebench2024Single: 54,
    cinebench2024Multi: 225,
    geekbench6Single: 1220,
    geekbench6Multi: 4350,
    geekbench6Gpu: 14200,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 1720,
    stabilityPct: 97,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-ultra-9-285k",
    name: "Intel Core Ultra 9 285K",
    kind: "x86_cpu",
    aliases: ["core ultra 9 285k", "ultra 9 285k", "285k"],
    arch: "Arrow Lake-S (LGA1851)",
    process: "TSMC 3nm (N3B)",
    cores: "24코어 24스레드 (8P+16E)",
    tdpW: 125,
    cinebenchR23Single: 2380,
    cinebenchR23Multi: 42100,
    cinebench2024Single: 144,
    cinebench2024Multi: 2390,
    geekbench6Single: 3380,
    geekbench6Multi: 23000,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "intel-ultra-7-258v",
    name: "Intel Core Ultra 7 258V",
    kind: "x86_cpu",
    aliases: ["core ultra 7 258v", "ultra 7 258v", "258v", "lunar lake"],
    arch: "Lunar Lake (8C + Arc 140V)",
    process: "TSMC 3nm (N3B)",
    cores: "8코어 8스레드 (4P+4LPE) / 32GB on-package",
    tdpW: 17,
    memBandwidthGbs: 136,
    cinebenchR23Single: 1890,
    cinebenchR23Multi: 10950,
    cinebench2024Single: 123,
    cinebench2024Multi: 645,
    geekbench6Single: 2740,
    geekbench6Multi: 11100,
    geekbench6Gpu: 35800,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 4120,
    stabilityPct: 90,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-ultra-7-155h",
    name: "Intel Core Ultra 7 155H",
    kind: "x86_cpu",
    aliases: ["core ultra 7 155h", "ultra 7 155h", "155h", "meteor lake"],
    arch: "Meteor Lake (16C + Intel Arc 8Xe)",
    process: "Intel 4",
    cores: "16코어 22스레드 (6P+8E+2LPE)",
    tdpW: 28,
    isMobile: true,
    cinebenchR23Single: 1760,
    cinebenchR23Multi: 15800,
    cinebench2024Single: 106,
    cinebench2024Multi: 890,
    geekbench6Single: 2380,
    geekbench6Multi: 12650,
    geekbench6Gpu: 31200,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3420,
    stabilityPct: 84,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-ultra-7-165h",
    name: "Intel Core Ultra 7 165H",
    kind: "x86_cpu",
    aliases: ["core ultra 7 165h", "ultra 7 165h", "165h"],
    arch: "Meteor Lake (16C + Intel Arc 8Xe)",
    process: "Intel 4",
    cores: "16코어 22스레드 (6P+8E+2LPE)",
    tdpW: 28,
    isMobile: true,
    cinebenchR23Single: 1830,
    cinebenchR23Multi: 16450,
    cinebench2024Single: 110,
    cinebench2024Multi: 940,
    geekbench6Single: 2430,
    geekbench6Multi: 13150,
    geekbench6Gpu: 32100,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3520,
    stabilityPct: 85,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-ultra-9-185h",
    name: "Intel Core Ultra 9 185H",
    kind: "x86_cpu",
    aliases: ["core ultra 9 185h", "ultra 9 185h", "185h"],
    arch: "Meteor Lake (16C + Intel Arc 8Xe)",
    process: "Intel 4",
    cores: "16코어 22스레드 (6P+8E+2LPE)",
    tdpW: 45,
    isMobile: true,
    cinebenchR23Single: 1875,
    cinebenchR23Multi: 17400,
    cinebench2024Single: 114,
    cinebench2024Multi: 1010,
    geekbench6Single: 2490,
    geekbench6Multi: 13750,
    geekbench6Gpu: 33500,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3650,
    stabilityPct: 86,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-ultra-5-125h",
    name: "Intel Core Ultra 5 125H",
    kind: "x86_cpu",
    aliases: ["core ultra 5 125h", "ultra 5 125h", "125h"],
    arch: "Meteor Lake (14C + Intel Arc 7Xe)",
    process: "Intel 4",
    cores: "14코어 18스레드 (4P+8E+2LPE)",
    tdpW: 28,
    isMobile: true,
    cinebenchR23Single: 1710,
    cinebenchR23Multi: 13200,
    cinebench2024Single: 101,
    cinebench2024Multi: 775,
    geekbench6Single: 2240,
    geekbench6Multi: 11400,
    geekbench6Gpu: 27800,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3100,
    stabilityPct: 84,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-ultra-5-135h",
    name: "Intel Core Ultra 5 135H",
    kind: "x86_cpu",
    aliases: ["core ultra 5 135h", "ultra 5 135h", "135h"],
    arch: "Meteor Lake (14C + Intel Arc 7Xe)",
    process: "Intel 4",
    cores: "14코어 18스레드 (4P+8E+2LPE)",
    tdpW: 28,
    isMobile: true,
    cinebenchR23Single: 1740,
    cinebenchR23Multi: 13650,
    cinebench2024Single: 103,
    cinebench2024Multi: 805,
    geekbench6Single: 2290,
    geekbench6Multi: 11750,
    geekbench6Gpu: 28400,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3180,
    stabilityPct: 84,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-ultra-7-255h",
    name: "Intel Core Ultra 7 255H",
    kind: "x86_cpu",
    aliases: ["core ultra 7 255h", "ultra 7 255h", "255h"],
    arch: "Arrow Lake-H (16C + Intel Arc 140T)",
    process: "TSMC 3nm (N3B)",
    cores: "16코어 16스레드 (6P+8E+2LPE)",
    tdpW: 28,
    isMobile: true,
    cinebenchR23Single: 2110,
    cinebenchR23Multi: 19200,
    cinebench2024Single: 126,
    cinebench2024Multi: 1120,
    geekbench6Single: 2790,
    geekbench6Multi: 15800,
    geekbench6Gpu: 38200,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 4100,
    stabilityPct: 88,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-ultra-9-285h",
    name: "Intel Core Ultra 9 285H",
    kind: "x86_cpu",
    aliases: ["core ultra 9 285h", "ultra 9 285h", "285h"],
    arch: "Arrow Lake-H (16C + Intel Arc 140T)",
    process: "TSMC 3nm (N3B)",
    cores: "16코어 16스레드 (6P+8E+2LPE)",
    tdpW: 45,
    isMobile: true,
    cinebenchR23Single: 2180,
    cinebenchR23Multi: 20400,
    cinebench2024Single: 132,
    cinebench2024Multi: 1210,
    geekbench6Single: 2890,
    geekbench6Multi: 16700,
    geekbench6Gpu: 40500,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 4350,
    stabilityPct: 89,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "ryzen-7-8845hs",
    name: "AMD Ryzen 7 8845HS",
    kind: "x86_cpu",
    aliases: ["ryzen 7 8845hs", "8845hs", "라이젠 7 8845hs"],
    arch: "Zen 4 Hawk Point (8C/16T + Radeon 780M)",
    process: "TSMC 4nm",
    cores: "8코어 16스레드",
    tdpW: 45,
    isMobile: true,
    cinebenchR23Single: 1780,
    cinebenchR23Multi: 16400,
    cinebench2024Single: 107,
    cinebench2024Multi: 945,
    geekbench6Single: 2580,
    geekbench6Multi: 12650,
    geekbench6Gpu: 29500,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3150,
    stabilityPct: 89,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "ryzen-7-7840hs",
    name: "AMD Ryzen 7 7840HS",
    kind: "x86_cpu",
    aliases: ["ryzen 7 7840hs", "7840hs", "라이젠 7 7840hs"],
    arch: "Zen 4 Phoenix (8C/16T + Radeon 780M)",
    process: "TSMC 4nm",
    cores: "8코어 16스레드",
    tdpW: 45,
    isMobile: true,
    cinebenchR23Single: 1760,
    cinebenchR23Multi: 16100,
    cinebench2024Single: 105,
    cinebench2024Multi: 920,
    geekbench6Single: 2540,
    geekbench6Multi: 12450,
    geekbench6Gpu: 28800,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3080,
    stabilityPct: 88,
    sourceName: "Notebookcheck / Geekbench 6 DB",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-14900k",
    name: "Intel Core i9-14900K",
    kind: "x86_cpu",
    aliases: ["core i9-14900k", "i9-14900k", "14900k"],
    arch: "Raptor Lake Refresh (LGA1700)",
    process: "Intel 7",
    cores: "24코어 32스레드 (8P+16E)",
    tdpW: 253,
    cinebenchR23Single: 2310,
    cinebenchR23Multi: 39800,
    cinebench2024Single: 135,
    cinebench2024Multi: 2210,
    geekbench6Single: 3090,
    geekbench6Multi: 21500,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "intel-14700k",
    name: "Intel Core i7-14700K",
    kind: "x86_cpu",
    aliases: ["core i7-14700k", "i7-14700k", "14700k"],
    arch: "Raptor Lake Refresh (LGA1700)",
    process: "Intel 7",
    cores: "20코어 28스레드 (8P+12E)",
    tdpW: 253,
    cinebenchR23Single: 2180,
    cinebenchR23Multi: 34500,
    cinebench2024Single: 128,
    cinebench2024Multi: 1940,
    geekbench6Single: 2940,
    geekbench6Multi: 19600,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "intel-13600k",
    name: "Intel Core i5-13600K",
    kind: "x86_cpu",
    aliases: ["core i5-13600k", "i5-13600k", "13600k"],
    arch: "Raptor Lake (LGA1700)",
    process: "Intel 7",
    cores: "14코어 20스레드 (6P+8E)",
    tdpW: 181,
    cinebenchR23Single: 1990,
    cinebenchR23Multi: 24100,
    cinebench2024Single: 118,
    cinebench2024Multi: 1340,
    geekbench6Single: 2660,
    geekbench6Multi: 15200,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "intel-12400f",
    name: "Intel Core i5-12400F",
    kind: "x86_cpu",
    aliases: ["core i5-12400f", "i5-12400f", "12400f"],
    arch: "Alder Lake (LGA1700)",
    process: "Intel 7",
    cores: "6코어 12스레드",
    tdpW: 65,
    cinebenchR23Single: 1690,
    cinebenchR23Multi: 12100,
    cinebench2024Single: 101,
    cinebench2024Multi: 690,
    geekbench6Single: 2210,
    geekbench6Multi: 9650,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "intel-ultra-7-265k",
    name: "Intel Core Ultra 7 265K",
    kind: "x86_cpu",
    aliases: ["core ultra 7 265k", "ultra 7 265k", "265k"],
    arch: "Arrow Lake-S (LGA1851)",
    process: "TSMC 3nm (N3B)",
    cores: "20코어 20스레드 (8P+12E)",
    tdpW: 125,
    cinebenchR23Single: 2290,
    cinebenchR23Multi: 35800,
    cinebench2024Single: 138,
    cinebench2024Multi: 2040,
    geekbench6Single: 3250,
    geekbench6Multi: 21100,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "intel-14600k",
    name: "Intel Core i5-14600K",
    kind: "x86_cpu",
    aliases: ["core i5-14600k", "i5-14600k", "14600k"],
    arch: "Raptor Lake Refresh (LGA1700)",
    process: "Intel 7",
    cores: "14코어 20스레드 (6P+8E)",
    tdpW: 181,
    cinebenchR23Single: 2040,
    cinebenchR23Multi: 24500,
    cinebench2024Single: 121,
    cinebench2024Multi: 1370,
    geekbench6Single: 2790,
    geekbench6Multi: 16200,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },
  {
    id: "intel-14400f",
    name: "Intel Core i5-14400F",
    kind: "x86_cpu",
    aliases: ["core i5-14400f", "i5-14400f", "14400f"],
    arch: "Raptor Lake / Alder Lake (LGA1700)",
    process: "Intel 7",
    cores: "10코어 16스레드 (6P+4E)",
    tdpW: 65,
    cinebenchR23Single: 1790,
    cinebenchR23Multi: 15800,
    cinebench2024Single: 106,
    cinebench2024Multi: 890,
    geekbench6Single: 2410,
    geekbench6Multi: 12100,
    sourceName: "Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  },

  // ===================== DESKTOP & LAPTOP GPUS =====================
  {
    id: "rtx-5090",
    name: "NVIDIA GeForce RTX 5090",
    kind: "gpu",
    aliases: ["rtx 5090", "geforce rtx 5090"],
    arch: "Blackwell (GB202)",
    process: "TSMC 4NP",
    vramGb: 32,
    tdpW: 575,
    memBandwidthGbs: 1792,
    geekbench6Gpu: 375000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 48500,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-5080",
    name: "NVIDIA GeForce RTX 5080",
    kind: "gpu",
    aliases: ["rtx 5080", "geforce rtx 5080"],
    arch: "Blackwell (GB203)",
    process: "TSMC 4NP",
    vramGb: 16,
    tdpW: 360,
    memBandwidthGbs: 960,
    geekbench6Gpu: 268000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 33200,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-5070-ti",
    name: "NVIDIA GeForce RTX 5070 Ti",
    kind: "gpu",
    aliases: ["rtx 5070 ti", "5070 ti", "5070ti"],
    arch: "Blackwell (GB203)",
    process: "TSMC 4NP",
    vramGb: 16,
    tdpW: 300,
    memBandwidthGbs: 896,
    geekbench6Gpu: 238000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 27900,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-5070",
    name: "NVIDIA GeForce RTX 5070",
    kind: "gpu",
    aliases: ["rtx 5070", "geforce rtx 5070"],
    arch: "Blackwell (GB205)",
    process: "TSMC 4NP",
    vramGb: 12,
    tdpW: 250,
    memBandwidthGbs: 672,
    geekbench6Gpu: 186000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 22400,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-4090",
    name: "NVIDIA GeForce RTX 4090",
    kind: "gpu",
    aliases: ["rtx 4090", "geforce rtx 4090"],
    arch: "Ada Lovelace (AD102)",
    process: "TSMC 4N",
    vramGb: 24,
    tdpW: 450,
    memBandwidthGbs: 1008,
    geekbench6Gpu: 318000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 36300,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-4080-super",
    name: "NVIDIA GeForce RTX 4080 Super",
    kind: "gpu",
    aliases: ["rtx 4080 super", "4080 super", "4080s"],
    arch: "Ada Lovelace (AD103)",
    process: "TSMC 4N",
    vramGb: 16,
    tdpW: 320,
    memBandwidthGbs: 736,
    geekbench6Gpu: 249000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 28600,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-4070-ti-super",
    name: "NVIDIA GeForce RTX 4070 Ti Super",
    kind: "gpu",
    aliases: ["rtx 4070 ti super", "4070 ti super", "4070ti super"],
    arch: "Ada Lovelace (AD103)",
    process: "TSMC 4N",
    vramGb: 16,
    tdpW: 285,
    memBandwidthGbs: 672,
    geekbench6Gpu: 221000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 24600,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-4070-ti",
    name: "NVIDIA GeForce RTX 4070 Ti",
    kind: "gpu",
    aliases: ["rtx 4070 ti", "4070 ti", "4070ti"],
    arch: "Ada Lovelace (AD104)",
    process: "TSMC 4N",
    vramGb: 12,
    tdpW: 285,
    memBandwidthGbs: 504,
    geekbench6Gpu: 204000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 22700,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-4070-super",
    name: "NVIDIA GeForce RTX 4070 Super",
    kind: "gpu",
    aliases: ["rtx 4070 super", "4070 super", "4070s"],
    arch: "Ada Lovelace (AD104)",
    process: "TSMC 4N",
    vramGb: 12,
    tdpW: 220,
    memBandwidthGbs: 504,
    geekbench6Gpu: 192000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 20900,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-4070",
    name: "NVIDIA GeForce RTX 4070",
    kind: "gpu",
    aliases: ["rtx 4070", "geforce rtx 4070"],
    arch: "Ada Lovelace (AD104)",
    process: "TSMC 4N",
    vramGb: 12,
    tdpW: 200,
    memBandwidthGbs: 504,
    geekbench6Gpu: 168000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 17900,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-4060-ti",
    name: "NVIDIA GeForce RTX 4060 Ti",
    kind: "gpu",
    aliases: ["rtx 4060 ti", "4060 ti", "4060ti"],
    arch: "Ada Lovelace (AD106)",
    process: "TSMC 4N",
    vramGb: 8,
    tdpW: 160,
    memBandwidthGbs: 288,
    geekbench6Gpu: 132000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 13400,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-4060",
    name: "NVIDIA GeForce RTX 4060",
    kind: "gpu",
    aliases: ["rtx 4060", "geforce rtx 4060"],
    arch: "Ada Lovelace (AD107)",
    process: "TSMC 4N",
    vramGb: 8,
    tdpW: 115,
    memBandwidthGbs: 272,
    geekbench6Gpu: 102000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 10600,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-3080",
    name: "NVIDIA GeForce RTX 3080",
    kind: "gpu",
    aliases: ["rtx 3080", "geforce rtx 3080"],
    arch: "Ampere (GA102)",
    process: "Samsung 8nm",
    vramGb: 10,
    tdpW: 320,
    memBandwidthGbs: 760,
    geekbench6Gpu: 171000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 17700,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-3070",
    name: "NVIDIA GeForce RTX 3070",
    kind: "gpu",
    aliases: ["rtx 3070", "geforce rtx 3070"],
    arch: "Ampere (GA104)",
    process: "Samsung 8nm",
    vramGb: 8,
    tdpW: 220,
    memBandwidthGbs: 448,
    geekbench6Gpu: 136000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 13600,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-3060-ti",
    name: "NVIDIA GeForce RTX 3060 Ti",
    kind: "gpu",
    aliases: ["rtx 3060 ti", "3060 ti", "3060ti"],
    arch: "Ampere (GA104)",
    process: "Samsung 8nm",
    vramGb: 8,
    tdpW: 200,
    memBandwidthGbs: 448,
    geekbench6Gpu: 118000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 11900,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-3060",
    name: "NVIDIA GeForce RTX 3060",
    kind: "gpu",
    aliases: ["rtx 3060", "geforce rtx 3060"],
    arch: "Ampere (GA106)",
    process: "Samsung 8nm",
    vramGb: 12,
    tdpW: 170,
    memBandwidthGbs: 360,
    geekbench6Gpu: 89000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 8750,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rx-9070-xt",
    name: "AMD Radeon RX 9070 XT",
    kind: "gpu",
    aliases: ["rx 9070 xt", "9070 xt", "9070xt"],
    arch: "RDNA 4 (Navi 48)",
    process: "TSMC 4nm",
    vramGb: 16,
    tdpW: 304,
    memBandwidthGbs: 640,
    geekbench6Gpu: 215000,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 29500,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/vulkan-benchmarks",
  },
  {
    id: "rx-7800-xt",
    name: "AMD Radeon RX 7800 XT",
    kind: "gpu",
    aliases: ["rx 7800 xt", "7800 xt", "7800xt"],
    arch: "RDNA 3 (Navi 32)",
    process: "TSMC 5nm",
    vramGb: 16,
    tdpW: 263,
    memBandwidthGbs: 624,
    geekbench6Gpu: 146000,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 19800,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/vulkan-benchmarks",
  },
  {
    id: "rtx-5060-ti",
    name: "NVIDIA GeForce RTX 5060 Ti",
    kind: "gpu",
    aliases: ["rtx 5060 ti", "5060 ti", "5060ti"],
    arch: "Blackwell (GB206)",
    process: "TSMC 4NP",
    vramGb: 16,
    tdpW: 180,
    memBandwidthGbs: 448,
    geekbench6Gpu: 152000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 16200,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rtx-5060",
    name: "NVIDIA GeForce RTX 5060",
    kind: "gpu",
    aliases: ["rtx 5060", "geforce rtx 5060"],
    arch: "Blackwell (GB206)",
    process: "TSMC 4NP",
    vramGb: 8,
    tdpW: 145,
    memBandwidthGbs: 448,
    geekbench6Gpu: 126000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 13600,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/opencl-benchmarks",
  },
  {
    id: "rx-9070",
    name: "AMD Radeon RX 9070",
    kind: "gpu",
    aliases: ["rx 9070", "radeon rx 9070", "9070"],
    arch: "RDNA 4 (Navi 48)",
    process: "TSMC 4nm",
    vramGb: 16,
    tdpW: 220,
    memBandwidthGbs: 640,
    geekbench6Gpu: 192000,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 25600,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/vulkan-benchmarks",
  },
  {
    id: "rx-7900-xtx",
    name: "AMD Radeon RX 7900 XTX",
    kind: "gpu",
    aliases: ["rx 7900 xtx", "7900 xtx", "7900xtx"],
    arch: "RDNA 3 (Navi 31)",
    process: "TSMC 5nm",
    vramGb: 24,
    tdpW: 355,
    memBandwidthGbs: 960,
    geekbench6Gpu: 224000,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 29400,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/vulkan-benchmarks",
  },
  {
    id: "rx-7700-xt",
    name: "AMD Radeon RX 7700 XT",
    kind: "gpu",
    aliases: ["rx 7700 xt", "7700 xt", "7700xt"],
    arch: "RDNA 3 (Navi 32)",
    process: "TSMC 5nm",
    vramGb: 12,
    tdpW: 245,
    memBandwidthGbs: 432,
    geekbench6Gpu: 124000,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 16900,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/vulkan-benchmarks",
  },
  {
    id: "intel-arc-b580",
    name: "Intel Arc B580",
    kind: "gpu",
    aliases: ["arc b580", "intel arc b580", "b580"],
    arch: "Battlemage (BMG-G21)",
    process: "TSMC N5",
    vramGb: 12,
    tdpW: 190,
    memBandwidthGbs: 456,
    geekbench6Gpu: 108000,
    geekbench6GpuApi: "Vulkan",
    threemarkTimeSpy: 14700,
    sourceName: "3DMark / Geekbench 6 DB / TechPowerUp",
    sourceUrl: "https://browser.geekbench.com/vulkan-benchmarks",
  },
  // ===================== WORKSTATION / LAPTOP GPUs & iGPUs =====================
  {
    id: "intel-arc-igpu-8xe",
    name: "Intel Arc 내장 그래픽 (8-Core iGPU)",
    kind: "gpu",
    aliases: [
      "intel arc 내장 그래픽",
      "intel arc 내장",
      "intel arc graphics",
      "intel arc igpu",
      "intel arc 8-core",
      "arc 내장",
      "내장 arc",
      "내장 그래픽",
    ],
    arch: "Xe-LPG (8 Xe-Cores / 시스템 메모리 공유)",
    process: "TSMC N5",
    tdpW: 28,
    isMobile: true,
    isIntegrated: true,
    geekbench6Gpu: 31200,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3420,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "intel-arc-140v-igpu",
    name: "Intel Arc 140V 내장 그래픽",
    kind: "gpu",
    aliases: ["intel arc 140v", "arc 140v", "intel arc 140v 내장"],
    arch: "Xe2-LPG (8 Xe2-Cores / 온패키지 메모리 공유)",
    process: "TSMC 3nm",
    tdpW: 17,
    isMobile: true,
    isIntegrated: true,
    geekbench6Gpu: 35800,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 4120,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "amd-radeon-780m-igpu",
    name: "AMD Radeon 780M 내장 그래픽",
    kind: "gpu",
    aliases: ["radeon 780m", "amd radeon 780m", "780m"],
    arch: "RDNA 3 (12 CU / 시스템 메모리 공유)",
    process: "TSMC 4nm",
    tdpW: 35,
    isMobile: true,
    isIntegrated: true,
    geekbench6Gpu: 29500,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3150,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "amd-radeon-890m-igpu",
    name: "AMD Radeon 890M 내장 그래픽",
    kind: "gpu",
    aliases: ["radeon 890m", "amd radeon 890m", "890m"],
    arch: "RDNA 3.5 (16 CU / 시스템 메모리 공유)",
    process: "TSMC 4nm",
    tdpW: 35,
    isMobile: true,
    isIntegrated: true,
    geekbench6Gpu: 38400,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 3850,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-500-ada-laptop",
    name: "NVIDIA RTX 500 Ada Generation Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 500 ada", "rtx 500 ada laptop", "nvidia rtx 500 ada"],
    arch: "Ada Lovelace (AD107 · 2048 CUDA)",
    process: "TSMC 4N",
    vramGb: 4,
    tdpW: 35,
    memBandwidthGbs: 128,
    isMobile: true,
    geekbench6Gpu: 48500,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 4650,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-1000-ada-laptop",
    name: "NVIDIA RTX 1000 Ada Generation Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 1000 ada", "rtx 1000 ada laptop", "nvidia rtx 1000 ada"],
    arch: "Ada Lovelace (AD107 · 2560 CUDA)",
    process: "TSMC 4N",
    vramGb: 6,
    tdpW: 55,
    memBandwidthGbs: 192,
    isMobile: true,
    geekbench6Gpu: 68400,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 6850,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-2000-ada-laptop",
    name: "NVIDIA RTX 2000 Ada Generation Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 2000 ada", "rtx 2000 ada laptop", "nvidia rtx 2000 ada"],
    arch: "Ada Lovelace (AD107 · 3072 CUDA)",
    process: "TSMC 4N",
    vramGb: 8,
    tdpW: 65,
    memBandwidthGbs: 256,
    isMobile: true,
    geekbench6Gpu: 94200,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 9350,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-3000-ada-laptop",
    name: "NVIDIA RTX 3000 Ada Generation Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 3000 ada", "rtx 3000 ada laptop", "nvidia rtx 3000 ada"],
    arch: "Ada Lovelace (AD106 · 4608 CUDA)",
    process: "TSMC 4N",
    vramGb: 8,
    tdpW: 80,
    memBandwidthGbs: 256,
    isMobile: true,
    geekbench6Gpu: 118500,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 11900,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-3500-ada-laptop",
    name: "NVIDIA RTX 3500 Ada Generation Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 3500 ada", "rtx 3500 ada laptop", "nvidia rtx 3500 ada"],
    arch: "Ada Lovelace (AD104 · 5120 CUDA)",
    process: "TSMC 4N",
    vramGb: 12,
    tdpW: 115,
    memBandwidthGbs: 432,
    isMobile: true,
    geekbench6Gpu: 142000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 14400,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-4000-ada-laptop",
    name: "NVIDIA RTX 4000 Ada Generation Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 4000 ada", "rtx 4000 ada laptop", "nvidia rtx 4000 ada"],
    arch: "Ada Lovelace (AD104 · 7424 CUDA)",
    process: "TSMC 4N",
    vramGb: 12,
    tdpW: 115,
    memBandwidthGbs: 432,
    isMobile: true,
    geekbench6Gpu: 162000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 16900,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-5000-ada-laptop",
    name: "NVIDIA RTX 5000 Ada Generation Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 5000 ada", "rtx 5000 ada laptop", "nvidia rtx 5000 ada"],
    arch: "Ada Lovelace (AD103 · 9728 CUDA)",
    process: "TSMC 4N",
    vramGb: 16,
    tdpW: 140,
    memBandwidthGbs: 576,
    isMobile: true,
    geekbench6Gpu: 186000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 19200,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-4050-laptop",
    name: "NVIDIA GeForce RTX 4050 Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 4050 laptop", "rtx 4050 mobile", "rtx 4050"],
    arch: "Ada Lovelace (AD107 · 2560 CUDA)",
    process: "TSMC 4N",
    vramGb: 6,
    tdpW: 75,
    memBandwidthGbs: 192,
    isMobile: true,
    geekbench6Gpu: 79500,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 8250,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-4060-laptop",
    name: "NVIDIA GeForce RTX 4060 Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 4060 laptop", "rtx 4060 mobile"],
    arch: "Ada Lovelace (AD107 · 3072 CUDA)",
    process: "TSMC 4N",
    vramGb: 8,
    tdpW: 100,
    memBandwidthGbs: 256,
    isMobile: true,
    geekbench6Gpu: 98000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 10450,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-4070-laptop",
    name: "NVIDIA GeForce RTX 4070 Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 4070 laptop", "rtx 4070 mobile"],
    arch: "Ada Lovelace (AD106 · 4608 CUDA)",
    process: "TSMC 4N",
    vramGb: 8,
    tdpW: 105,
    memBandwidthGbs: 256,
    isMobile: true,
    geekbench6Gpu: 116000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 12350,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-4080-laptop",
    name: "NVIDIA GeForce RTX 4080 Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 4080 laptop", "rtx 4080 mobile"],
    arch: "Ada Lovelace (AD104 · 7424 CUDA)",
    process: "TSMC 4N",
    vramGb: 12,
    tdpW: 150,
    memBandwidthGbs: 432,
    isMobile: true,
    geekbench6Gpu: 168000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 18200,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "rtx-4090-laptop",
    name: "NVIDIA GeForce RTX 4090 Laptop GPU",
    kind: "gpu",
    aliases: ["rtx 4090 laptop", "rtx 4090 mobile"],
    arch: "Ada Lovelace (AD103 · 9728 CUDA)",
    process: "TSMC 4N",
    vramGb: 16,
    tdpW: 150,
    memBandwidthGbs: 576,
    isMobile: true,
    geekbench6Gpu: 196000,
    geekbench6GpuApi: "OpenCL",
    threemarkTimeSpy: 21100,
    sourceName: "UL 3DMark / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },

  // ===================== MOBILE / TABLET AP =====================
  {
    id: "sd-8-elite",
    name: "Qualcomm Snapdragon 8 Elite",
    kind: "mobile_ap",
    aliases: ["snapdragon 8 elite", "8 elite", "스냅드래곤 8 엘리트", "sd 8 elite"],
    arch: "Oryon 8C (2×4.32GHz + 6×3.53GHz) / Adreno 830",
    process: "TSMC 3nm (N3E)",
    cores: "8코어 (2 Prime + 6 Perf)",
    memBandwidthGbs: 76.8,
    geekbench6Single: 3150,
    geekbench6Multi: 9850,
    geekbench6Gpu: 24500,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 6450,
    stabilityPct: 68,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-Processor-Benchmarks-and-Specs.902935.0.html",
  },
  {
    id: "sd-8-gen-3",
    name: "Qualcomm Snapdragon 8 Gen 3",
    kind: "mobile_ap",
    aliases: ["snapdragon 8 gen 3", "8 gen 3", "스냅드래곤 8 gen 3", "스냅 8젠3", "sd 8 gen 3"],
    arch: "Cortex-X4 + A720 + A520 / Adreno 750",
    process: "TSMC 4nm (N4P)",
    cores: "8코어 (1+5+2)",
    memBandwidthGbs: 76.8,
    geekbench6Single: 2220,
    geekbench6Multi: 6890,
    geekbench6Gpu: 15800,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 5150,
    stabilityPct: 71,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Gen-3-Processor-Benchmarks-and-Specs.761868.0.html",
  },
  {
    id: "sd-8s-gen-3",
    name: "Qualcomm Snapdragon 8s Gen 3",
    kind: "mobile_ap",
    aliases: ["snapdragon 8s gen 3", "8s gen 3", "스냅드래곤 8s gen 3", "sd 8s gen 3"],
    arch: "Cortex-X4 + A720 + A520 / Adreno 735",
    process: "TSMC 4nm",
    cores: "8코어 (1+4+3)",
    geekbench6Single: 1960,
    geekbench6Multi: 5280,
    geekbench6Gpu: 10200,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 3180,
    stabilityPct: 79,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "sd-8-gen-2",
    name: "Qualcomm Snapdragon 8 Gen 2",
    kind: "mobile_ap",
    aliases: ["snapdragon 8 gen 2", "8 gen 2", "스냅드래곤 8 gen 2", "스냅 8젠2", "sd 8 gen 2"],
    arch: "Cortex-X3 + A715/A710 + A510 / Adreno 740",
    process: "TSMC 4nm",
    cores: "8코어 (1+4+3)",
    memBandwidthGbs: 67.2,
    geekbench6Single: 1990,
    geekbench6Multi: 5350,
    geekbench6Gpu: 9850,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 3720,
    stabilityPct: 81,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Gen-2-Processor-Benchmarks-and-Specs.669171.0.html",
  },
  {
    id: "sd-8-plus-gen-1",
    name: "Qualcomm Snapdragon 8+ Gen 1",
    kind: "mobile_ap",
    aliases: ["snapdragon 8+ gen 1", "8+ gen 1", "스냅드래곤 8+ gen 1", "sd 8+ gen 1"],
    arch: "Cortex-X2 + A710 + A510 / Adreno 730",
    process: "TSMC 4nm",
    cores: "8코어 (1+3+4)",
    geekbench6Single: 1710,
    geekbench6Multi: 4480,
    geekbench6Gpu: 7200,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 2790,
    stabilityPct: 82,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "sd-870",
    name: "Qualcomm Snapdragon 870",
    kind: "mobile_ap",
    aliases: ["snapdragon 870", "sd 870", "스냅드래곤 870"],
    arch: "Kryo 585 (A77/A55) / Adreno 650",
    process: "TSMC 7nm",
    cores: "8코어 (1+3+4)",
    geekbench6Single: 1210,
    geekbench6Multi: 3340,
    geekbench6Gpu: 3920,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 1240,
    stabilityPct: 91,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/Qualcomm-Snapdragon-870-5G-Processor-Benchmarks-and-Specs.516216.0.html",
  },
  {
    id: "dimensity-9400",
    name: "MediaTek Dimensity 9400",
    kind: "mobile_ap",
    aliases: ["dimensity 9400", "디멘시티 9400"],
    arch: "All-Big-Core (X925+X4+A720) / Immortalis-G925",
    process: "TSMC 3nm (N3E)",
    cores: "8코어 (1+3+4)",
    geekbench6Single: 2880,
    geekbench6Multi: 8920,
    geekbench6Gpu: 22400,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 6350,
    stabilityPct: 73,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "dimensity-9300-plus",
    name: "MediaTek Dimensity 9300+",
    kind: "mobile_ap",
    aliases: ["dimensity 9300+", "dimensity 9300 plus", "디멘시티 9300+"],
    arch: "All-Big-Core (4×X4 + 4×A720) / Immortalis-G720",
    process: "TSMC 4nm (N4P)",
    cores: "8코어 (4+4)",
    geekbench6Single: 2240,
    geekbench6Multi: 7320,
    geekbench6Gpu: 16400,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 5180,
    stabilityPct: 80,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/MediaTek-Dimensity-9300-Plus-Processor-Benchmarks-and-Specs.837159.0.html",
  },
  {
    id: "dimensity-8300",
    name: "MediaTek Dimensity 8300",
    kind: "mobile_ap",
    aliases: ["dimensity 8300", "디멘시티 8300"],
    arch: "4×Cortex-A715 + 4×A510 / Mali-G615 MC6",
    process: "TSMC 4nm",
    cores: "8코어 (4+4)",
    geekbench6Single: 1410,
    geekbench6Multi: 4320,
    geekbench6Gpu: 8150,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 3020,
    stabilityPct: 88,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/MediaTek-Dimensity-8300-Processor-Benchmarks-and-Specs.798862.0.html",
  },
  {
    id: "exynos-2400",
    name: "Samsung Exynos 2400",
    kind: "mobile_ap",
    aliases: ["exynos 2400", "엑시노스 2400"],
    arch: "10C (X4+A720+A520) / Xclipse 940 (RDNA 3)",
    process: "Samsung 4nm (4LPP+)",
    cores: "10코어 (1+2+3+4)",
    geekbench6Single: 2150,
    geekbench6Multi: 6780,
    geekbench6Gpu: 14800,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 4250,
    stabilityPct: 67,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  {
    id: "tensor-g4",
    name: "Google Tensor G4",
    kind: "mobile_ap",
    aliases: ["tensor g4", "텐서 g4", "google tensor g4"],
    arch: "8C (1×X4 + 3×A720 + 4×A520) / Mali-G715",
    process: "Samsung 4nm",
    cores: "8코어 (1+3+4)",
    geekbench6Single: 1930,
    geekbench6Multi: 4720,
    geekbench6Gpu: 7650,
    geekbench6GpuApi: "Vulkan",
    threemarkWle: 2560,
    stabilityPct: 62,
    sourceName: "Geekbench 6 DB / Notebookcheck",
    sourceUrl: "https://www.notebookcheck.net/",
  },
  ...EXTRA_SILICON_ENTRIES,
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function modelSpecificityLen(alias: string): number {
  return alias
    .toLowerCase()
    .replace(/\b(nvidia|geforce|amd|radeon|intel|core|apple|qualcomm|mediatek|samsung|google)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim().length;
}

// Pre-sort aliases by model specificity first so "rtx 4070 ti" always beats "geforce rtx 4070",
// "m4 max" always beats "apple m4", "4070 ti super" always beats "4070 ti"
const MATCHERS: Array<{ entry: SiliconEntry; re: RegExp; specLen: number; aliasLen: number }> = SILICON_DB.flatMap(
  (entry) => {
    const terms = Array.from(new Set([entry.name, ...entry.aliases]));
    return terms.map((alias) => {
      const pattern = escapeRegex(alias).replace(/\s+/g, "\\s+");
      // Word boundary on alphanumeric edges so "m1" doesn't match "cm10" or "xm1"
      const prefix = /^[a-z0-9]/i.test(alias) ? "(?<![a-z0-9])" : "";
      const suffix = /[a-z0-9]$/i.test(alias) ? "(?![a-z0-9])" : "";
      return {
        entry,
        re: new RegExp(`${prefix}${pattern}${suffix}`, "i"),
        specLen: modelSpecificityLen(alias),
        aliasLen: alias.length,
      };
    });
  }
).sort((a, b) => b.specLen - a.specLen || b.aliasLen - a.aliasLen);

/** Detects matching CPU/SoC and discrete GPU entries from freeform text or spec strings. */
export function detectSiliconEntries(text: string): { cpuOrSoc: SiliconEntry | null; gpu: SiliconEntry | null } {
  if (!text) return { cpuOrSoc: null, gpu: null };
  let cpuOrSoc: SiliconEntry | null = null;
  let gpu: SiliconEntry | null = null;

  for (const m of MATCHERS) {
    if (!m.re.test(text)) continue;
    if (m.entry.kind === "gpu") {
      if (!gpu) gpu = m.entry;
    } else {
      if (!cpuOrSoc) cpuOrSoc = m.entry;
    }
    if (cpuOrSoc && gpu) break;
  }

  return { cpuOrSoc, gpu };
}

export function getSiliconById(id: string): SiliconEntry | null {
  return SILICON_DB.find((s) => s.id === id) ?? null;
}

const NON_COMPUTE_CATEGORIES = new Set([
  "headphone",
  "earbuds",
  "audio_interface",
  "music_instrument",
  "camera_digital",
  "camera_film",
  "action_cam",
  "lens",
  "monitor",
  "keyboard",
  "drone",
]);

function makeBenchItem(
  key: string,
  label: string,
  value: number,
  unit: string,
  lifeTip: string,
  sourceName: string,
  sourceUrl: string
): SpecItem {
  const formatted = value >= 1000 ? `${Math.round(value).toLocaleString("ko-KR")} ${unit}` : `${value} ${unit}`;
  return {
    key,
    label,
    category: "벤치마크 실측",
    value: formatted.trim(),
    rawNumber: value,
    unit,
    dataKind: "measured",
    lifeTip,
    sourceName,
    sourceUrl,
  };
}

function upsertSpecItemInProfile(profile: DeviceProfile, newItem: SpecItem, defaultGroupName = "벤치마크 실측 (CPU · GPU · 유지율)"): void {
  for (const g of profile.specGroups) {
    const idx = g.items.findIndex((it) => it.key === newItem.key);
    if (idx !== -1) {
      g.items[idx] = newItem;
      return;
    }
  }
  const existingGroup = profile.specGroups.find((g) => /벤치마크|연산\s*·\s*아키텍처/i.test(g.group));
  if (existingGroup) {
    existingGroup.items.push(newItem);
  } else {
    profile.specGroups.unshift({ group: defaultGroupName, items: [newItem] });
  }
}

function removeSpecItemFromProfile(profile: DeviceProfile, key: string): void {
  for (const g of profile.specGroups) {
    g.items = g.items.filter((it) => it.key !== key);
  }
}

const NUMERIC_SILICON_KEYS = new Set([
  "cinebench_r23_single",
  "cinebench_r23_multi",
  "cinebench_2024_single",
  "cinebench_2024_multi",
  "geekbench6_single",
  "geekbench6_multi",
  "geekbench6_gpu",
  "threemark_wle",
  "threemark_timespy",
  "stability_pct",
  "mem_bandwidth_gbs",
  "vram_gb",
]);

/**
 * Enriches any DeviceProfile with verified Layer-1 Silicon DB benchmark rows
 * (Cinebench R23, Cinebench 2024, Geekbench 6, 3DMark, Stability %, Memory Bandwidth)
 * without overwriting already-measured non-null keys.
 */
export function enrichProfileWithSilicon(profile: DeviceProfile, extraHint?: string | null): DeviceProfile {
  if (NON_COMPUTE_CATEGORIES.has(profile.device.category)) {
    return profile;
  }

  const existingKeys = new Set<string>();
  const textParts: string[] = [profile.device.name, extraHint ?? ""];
  for (const g of profile.specGroups) {
    for (const it of g.items) {
      const hasValidValue = NUMERIC_SILICON_KEYS.has(it.key)
        ? it.rawNumber !== null && Number.isFinite(it.rawNumber)
        : it.value !== null && it.value.trim().length > 0;
      if (hasValidValue) {
        existingKeys.add(it.key);
      }
      if (it.key === "chipset" || it.key === "gpu" || it.key === "cpu") {
        if (it.value) textParts.push(it.value);
      }
    }
  }

  const { cpuOrSoc, gpu } = detectSiliconEntries(textParts.join(" "));
  if (!cpuOrSoc && !gpu) return profile;

  const benchItems: SpecItem[] = [];

  if (cpuOrSoc) {
    if (!existingKeys.has("chipset")) {
      benchItems.push({
        key: "chipset",
        label: "탑재 칩셋 (SoC / CPU)",
        category: "연산 · 아키텍처",
        value: `${cpuOrSoc.name} (${cpuOrSoc.process}${cpuOrSoc.cores ? `, ${cpuOrSoc.cores}` : ""})`,
        rawNumber: null,
        unit: null,
        dataKind: "fact",
        lifeTip: `${cpuOrSoc.arch} 아키텍처 기반`,
        sourceName: cpuOrSoc.sourceName,
        sourceUrl: cpuOrSoc.sourceUrl,
      });
      existingKeys.add("chipset");
    }

    if (cpuOrSoc.cinebenchR23Single && !existingKeys.has("cinebench_r23_single")) {
      benchItems.push(
        makeBenchItem(
          "cinebench_r23_single",
          "Cinebench R23 싱글코어",
          cpuOrSoc.cinebenchR23Single,
          "pts",
          "앱 실행·웹 반응성·단일 스레드 작업 체감 지표",
          cpuOrSoc.sourceName,
          cpuOrSoc.sourceUrl
        )
      );
      existingKeys.add("cinebench_r23_single");
    }
    if (cpuOrSoc.cinebenchR23Multi && !existingKeys.has("cinebench_r23_multi")) {
      benchItems.push(
        makeBenchItem(
          "cinebench_r23_multi",
          "Cinebench R23 멀티코어",
          cpuOrSoc.cinebenchR23Multi,
          "pts",
          "영상 인코딩·코드 컴파일·3D 렌더링 일괄 연산 지표",
          cpuOrSoc.sourceName,
          cpuOrSoc.sourceUrl
        )
      );
      existingKeys.add("cinebench_r23_multi");
    }
    if (cpuOrSoc.cinebench2024Single && !existingKeys.has("cinebench_2024_single")) {
      benchItems.push(
        makeBenchItem(
          "cinebench_2024_single",
          "Cinebench 2024 싱글코어",
          cpuOrSoc.cinebench2024Single,
          "pts",
          "최신 Redshift 엔진 기준 단일 코어 실측",
          cpuOrSoc.sourceName,
          cpuOrSoc.sourceUrl
        )
      );
      existingKeys.add("cinebench_2024_single");
    }
    if (cpuOrSoc.cinebench2024Multi && !existingKeys.has("cinebench_2024_multi")) {
      benchItems.push(
        makeBenchItem(
          "cinebench_2024_multi",
          "Cinebench 2024 멀티코어",
          cpuOrSoc.cinebench2024Multi,
          "pts",
          "최신 Redshift 엔진 기준 장시간 멀티스레드 실측",
          cpuOrSoc.sourceName,
          cpuOrSoc.sourceUrl
        )
      );
      existingKeys.add("cinebench_2024_multi");
    }
    if (cpuOrSoc.geekbench6Single && !existingKeys.has("geekbench6_single")) {
      benchItems.push(
        makeBenchItem(
          "geekbench6_single",
          "Geekbench 6 싱글코어",
          cpuOrSoc.geekbench6Single,
          "pts",
          "크로스플랫폼(Mac·PC·모바일) 단일 코어 반응성 기준",
          "Geekbench 6 DB",
          cpuOrSoc.sourceUrl
        )
      );
      existingKeys.add("geekbench6_single");
    }
    if (cpuOrSoc.geekbench6Multi && !existingKeys.has("geekbench6_multi")) {
      benchItems.push(
        makeBenchItem(
          "geekbench6_multi",
          "Geekbench 6 멀티코어",
          cpuOrSoc.geekbench6Multi,
          "pts",
          "크로스플랫폼 멀티태스킹·빌드·사진 일괄 처리 성능",
          "Geekbench 6 DB",
          cpuOrSoc.sourceUrl
        )
      );
      existingKeys.add("geekbench6_multi");
    }
    // If no discrete GPU, use SoC GPU benchmarks
    if (!gpu) {
      if (cpuOrSoc.geekbench6Gpu && !existingKeys.has("geekbench6_gpu")) {
        const api = cpuOrSoc.geekbench6GpuApi ?? "Compute";
        benchItems.push(
          makeBenchItem(
            "geekbench6_gpu",
            `Geekbench 6 GPU (${api})`,
            cpuOrSoc.geekbench6Gpu,
            "pts",
            `${api} 가속 기준 그래픽·AI 추론·영상 이펙트 연산 지표`,
            "Geekbench 6 DB",
            cpuOrSoc.sourceUrl
          )
        );
        existingKeys.add("geekbench6_gpu");
      }
      if (cpuOrSoc.threemarkWle && !existingKeys.has("threemark_wle")) {
        benchItems.push(
          makeBenchItem(
            "threemark_wle",
            "3DMark Wild Life Extreme",
            cpuOrSoc.threemarkWle,
            "pts",
            "4K급 크로스플랫폼 3D 그래픽 렌더링 실측",
            "UL 3DMark / Notebookcheck",
            cpuOrSoc.sourceUrl
          )
        );
        existingKeys.add("threemark_wle");
      }
      if (cpuOrSoc.threemarkTimeSpy && !existingKeys.has("threemark_timespy")) {
        benchItems.push(
          makeBenchItem(
            "threemark_timespy",
            "3DMark Time Spy Graphics",
            cpuOrSoc.threemarkTimeSpy,
            "pts",
            "DirectX 12 QHD 3D 게이밍 그래픽 실측",
            "UL 3DMark / Notebookcheck",
            cpuOrSoc.sourceUrl
          )
        );
        existingKeys.add("threemark_timespy");
      }
    }
    if (cpuOrSoc.stabilityPct && !existingKeys.has("stability_pct")) {
      benchItems.push(
        makeBenchItem(
          "stability_pct",
          "발열 유지율 (20분 스트레스)",
          cpuOrSoc.stabilityPct,
          "%",
          `20분 연속 부하 후 초기 성능의 ${cpuOrSoc.stabilityPct}% 유지`,
          "3DMark Stress / Notebookcheck",
          cpuOrSoc.sourceUrl
        )
      );
      existingKeys.add("stability_pct");
    }
    if (cpuOrSoc.memBandwidthGbs && !existingKeys.has("mem_bandwidth_gbs")) {
      benchItems.push(
        makeBenchItem(
          "mem_bandwidth_gbs",
          "메모리 대역폭",
          cpuOrSoc.memBandwidthGbs,
          "GB/s",
          "로컬 LLM 토큰 생성 속도·고해상도 영상 스크러빙 직결 지표",
          cpuOrSoc.sourceName,
          cpuOrSoc.sourceUrl
        )
      );
      existingKeys.add("mem_bandwidth_gbs");
    }
  }

  if (gpu) {
    if (gpu.threemarkTimeSpy && !existingKeys.has("threemark_timespy")) {
      benchItems.push(
        makeBenchItem(
          "threemark_timespy",
          "3DMark Time Spy Graphics",
          gpu.threemarkTimeSpy,
          "pts",
          `${gpu.name}${gpu.vramGb ? ` (${gpu.vramGb}GB VRAM)` : ""} DX12 QHD 3D 그래픽 실측`,
          gpu.sourceName,
          gpu.sourceUrl
        )
      );
      existingKeys.add("threemark_timespy");
    }
    if (gpu.geekbench6Gpu && !existingKeys.has("geekbench6_gpu")) {
      const api = gpu.geekbench6GpuApi ?? "OpenCL";
      benchItems.push(
        makeBenchItem(
          "geekbench6_gpu",
          `Geekbench 6 GPU (${api})`,
          gpu.geekbench6Gpu,
          "pts",
          `${gpu.name} GPGPU·영상/3D/AI 연산 실측`,
          "Geekbench 6 DB",
          gpu.sourceUrl
        )
      );
      existingKeys.add("geekbench6_gpu");
    }
    if (gpu.memBandwidthGbs && !existingKeys.has("mem_bandwidth_gbs")) {
      benchItems.push(
        makeBenchItem(
          "mem_bandwidth_gbs",
          "GPU 메모리 대역폭",
          gpu.memBandwidthGbs,
          "GB/s",
          `${gpu.vramGb ? `${gpu.vramGb}GB VRAM · ` : ""}고해상도 텍스처 및 CUDA/AI 대역폭`,
          gpu.sourceName,
          gpu.sourceUrl
        )
      );
      existingKeys.add("mem_bandwidth_gbs");
    }
    if (gpu.vramGb && !existingKeys.has("vram_gb")) {
      benchItems.push({
        key: "vram_gb",
        label: "그래픽 메모리 (VRAM)",
        category: "GPU · 그래픽",
        value: `${gpu.vramGb}GB VRAM`,
        rawNumber: gpu.vramGb,
        unit: "GB",
        dataKind: "fact",
        lifeTip: `${gpu.vramGb >= 16 ? "QHD~4K 고해상도 텍스처 및 로컬 AI 모델 로딩 여유" : gpu.vramGb >= 12 ? "QHD 게이밍 표준 VRAM 용량" : "FHD~QHD 작업·게이밍 권장"}`,
        sourceName: gpu.sourceName,
        sourceUrl: gpu.sourceUrl,
      });
      existingKeys.add("vram_gb");
    }
  }

  for (const item of benchItems) {
    upsertSpecItemInProfile(profile, item);
  }

  return profile;
}

/**
 * Recomputes CPU / GPU spec rows and benchmark scores on a cloned DeviceProfile
 * when the user switches CPU or GPU options (or pins them via search query).
 */
export function applySiliconOverrideToProfile(
  profile: DeviceProfile,
  override: { cpuName?: string | null; gpuName?: string | null }
): DeviceProfile {
  const { cpuName, gpuName } = override;
  if (!cpuName && !gpuName) return profile;

  const cloned = structuredClone(profile);

  if (cpuName) {
    const { cpuOrSoc } = detectSiliconEntries(cpuName);
    const chipVal = cpuOrSoc
      ? `${cpuOrSoc.name}${cpuOrSoc.cores ? ` (${cpuOrSoc.cores})` : ""}`
      : cpuName;

    upsertSpecItemInProfile(
      cloned,
      {
        key: "chipset",
        label: "프로세서 / 칩셋",
        category: "연산 · 아키텍처",
        value: chipVal,
        rawNumber: null,
        unit: null,
        dataKind: "fact",
        lifeTip: cpuOrSoc ? `${cpuOrSoc.arch} (${cpuOrSoc.process})` : null,
        sourceName: cpuOrSoc?.sourceName ?? "선택 옵션",
        sourceUrl: cpuOrSoc?.sourceUrl ?? null,
      },
      "연산 · 아키텍처"
    );

    if (cpuOrSoc) {
      if (cpuOrSoc.geekbench6Single) {
        upsertSpecItemInProfile(
          cloned,
          makeBenchItem("geekbench6_single", "Geekbench 6 싱글코어", cpuOrSoc.geekbench6Single, "pts", "단일 코어 반응성 실측", "Geekbench 6 DB", cpuOrSoc.sourceUrl)
        );
      }
      if (cpuOrSoc.geekbench6Multi) {
        upsertSpecItemInProfile(
          cloned,
          makeBenchItem("geekbench6_multi", "Geekbench 6 멀티코어", cpuOrSoc.geekbench6Multi, "pts", "멀티태스킹·빌드 성능 실측", "Geekbench 6 DB", cpuOrSoc.sourceUrl)
        );
      }
      if (cpuOrSoc.cinebenchR23Single) {
        upsertSpecItemInProfile(
          cloned,
          makeBenchItem("cinebench_r23_single", "Cinebench R23 싱글코어", cpuOrSoc.cinebenchR23Single, "pts", "단일 스레드 연산 실측", cpuOrSoc.sourceName, cpuOrSoc.sourceUrl)
        );
      }
      if (cpuOrSoc.cinebenchR23Multi) {
        upsertSpecItemInProfile(
          cloned,
          makeBenchItem("cinebench_r23_multi", "Cinebench R23 멀티코어", cpuOrSoc.cinebenchR23Multi, "pts", "장시간 멀티코어 렌더링 실측", cpuOrSoc.sourceName, cpuOrSoc.sourceUrl)
        );
      }
      if (cpuOrSoc.cinebench2024Single) {
        upsertSpecItemInProfile(
          cloned,
          makeBenchItem("cinebench_2024_single", "Cinebench 2024 싱글코어", cpuOrSoc.cinebench2024Single, "pts", "Redshift 단일 코어 실측", cpuOrSoc.sourceName, cpuOrSoc.sourceUrl)
        );
      }
      if (cpuOrSoc.cinebench2024Multi) {
        upsertSpecItemInProfile(
          cloned,
          makeBenchItem("cinebench_2024_multi", "Cinebench 2024 멀티코어", cpuOrSoc.cinebench2024Multi, "pts", "Redshift 멀티코어 실측", cpuOrSoc.sourceName, cpuOrSoc.sourceUrl)
        );
      }
      // If no explicit GPU override and existing GPU is integrated, also refresh iGPU scores
      if (!gpuName) {
        const existingGpuItem = cloned.specGroups.flatMap((g) => g.items).find((i) => i.key === "gpu");
        const existingGpuMatch = existingGpuItem?.value ? detectSiliconEntries(existingGpuItem.value).gpu : null;
        if (!existingGpuMatch || existingGpuMatch.isIntegrated) {
          if (cpuOrSoc.threemarkTimeSpy) {
            upsertSpecItemInProfile(
              cloned,
              makeBenchItem("threemark_timespy", "3DMark Time Spy Graphics", cpuOrSoc.threemarkTimeSpy, "pts", `${cpuOrSoc.name} 내장 그래픽 DX12 실측`, "UL 3DMark / Notebookcheck", cpuOrSoc.sourceUrl)
            );
          }
          if (cpuOrSoc.geekbench6Gpu) {
            upsertSpecItemInProfile(
              cloned,
              makeBenchItem("geekbench6_gpu", `Geekbench 6 GPU (${cpuOrSoc.geekbench6GpuApi ?? "OpenCL"})`, cpuOrSoc.geekbench6Gpu, "pts", `${cpuOrSoc.name} 내장 그래픽 연산 실측`, "Geekbench 6 DB", cpuOrSoc.sourceUrl)
            );
          }
        }
      }
    }
  }

  if (gpuName) {
    const { gpu } = detectSiliconEntries(gpuName);
    const gpuVal = gpu
      ? gpu.vramGb
        ? `${gpu.name} (${gpu.vramGb}GB VRAM)`
        : `${gpu.name} (시스템 메모리 공유)`
      : gpuName;

    upsertSpecItemInProfile(
      cloned,
      {
        key: "gpu",
        label: "그래픽 (GPU)",
        category: "연산 · 아키텍처",
        value: gpuVal,
        rawNumber: null,
        unit: null,
        dataKind: "fact",
        lifeTip: gpu ? `${gpu.arch}${gpu.tdpW ? ` · TGP ${gpu.tdpW}W` : ""}` : null,
        sourceName: gpu?.sourceName ?? "선택 옵션",
        sourceUrl: gpu?.sourceUrl ?? null,
      },
      "연산 · 아키텍처"
    );

    if (gpu) {
      if (gpu.threemarkTimeSpy) {
        upsertSpecItemInProfile(
          cloned,
          makeBenchItem(
            "threemark_timespy",
            "3DMark Time Spy Graphics",
            gpu.threemarkTimeSpy,
            "pts",
            `${gpu.name}${gpu.vramGb ? ` (${gpu.vramGb}GB VRAM)` : " (내장 그래픽)"} DX12 실측`,
            gpu.sourceName,
            gpu.sourceUrl
          )
        );
      }
      if (gpu.geekbench6Gpu) {
        const api = gpu.geekbench6GpuApi ?? "OpenCL";
        upsertSpecItemInProfile(
          cloned,
          makeBenchItem(
            "geekbench6_gpu",
            `Geekbench 6 GPU (${api})`,
            gpu.geekbench6Gpu,
            "pts",
            `${gpu.name} GPGPU·3D/영상 연산 실측`,
            "Geekbench 6 DB",
            gpu.sourceUrl
          )
        );
      }
      if (gpu.vramGb) {
        upsertSpecItemInProfile(cloned, {
          key: "vram_gb",
          label: "그래픽 메모리 (VRAM)",
          category: "GPU · 그래픽",
          value: `${gpu.vramGb}GB GDDR6 VRAM`,
          rawNumber: gpu.vramGb,
          unit: "GB",
          dataKind: "fact",
          lifeTip: `${gpu.name} 전용 그래픽 메모리`,
          sourceName: gpu.sourceName,
          sourceUrl: gpu.sourceUrl,
        });
      } else if (gpu.isIntegrated) {
        removeSpecItemFromProfile(cloned, "vram_gb");
      }
    }
  }

  return cloned;
}

// =========================================================================
// 1st-Class Standalone CPU / GPU / SoC & Custom PC Combo Promoter
// =========================================================================

const WHOLE_SYSTEM_KEYWORDS =
  /\b(macbook|ipad|iphone|mac\s*studio|mac\s*mini|mac\s*pro|imac|galaxy|gram|thinkpad|zenbook|vivobook|xps|surface|legion|rog\s*ally|steam\s*deck|xiaoxin|tab\s*s\d|laptop|notebook|tablet|phone|umpc|switch)\b|맥북|아이패드|아이폰|맥\s*스튜디오|맥\s*미니|갤럭시|그램|노트북|태블릿|스마트폰|스팀덱|샤오신|본체|조립/i;

function normSiliconQuery(s: string): string {
  return s
    .toLowerCase()
    .replace(/[(),]/g, " ")
    .replace(/\b(nvidia|geforce|amd|radeon|intel|apple|qualcomm|mediatek|samsung|google|gpu|cpu|soc|processor|graphics|card)\b/gi, " ")
    .replace(/(그래픽카드|그래픽\s*카드|글카|프로세서|단품|칩셋|칩)/g, " ")
    .replace(/[\s\-_]+/g, " ")
    .trim();
}

function inferBrandFromSilicon(name: string): string {
  if (/^NVIDIA/i.test(name)) return "NVIDIA";
  if (/^AMD/i.test(name)) return "AMD";
  if (/^Intel/i.test(name)) return "Intel";
  if (/^Apple/i.test(name)) return "Apple";
  if (/^Qualcomm/i.test(name)) return "Qualcomm";
  if (/^MediaTek/i.test(name)) return "MediaTek";
  if (/^Samsung/i.test(name)) return "Samsung";
  if (/^Google/i.test(name)) return "Google";
  return "Silicon";
}

/**
 * Matches standalone GPU / CPU / SoC queries (e.g., "RTX 4070 Super", "RTX 5070",
 * "7800X3D", "9800X3D", "7500F", "9600X", "M4", "M4 Pro", "RX 7800 XT")
 * while strictly ignoring complete devices (laptops, phones, combo builds with "+").
 */
export function findStandaloneSiliconEntry(query: string): SiliconEntry | null {
  const trimmed = query.trim();
  if (!trimmed || /\+/.test(trimmed) || WHOLE_SYSTEM_KEYWORDS.test(trimmed)) {
    return null;
  }

  const rawLower = trimmed.toLowerCase().replace(/\s+/g, " ");
  const stripped = normSiliconQuery(trimmed);
  if (!stripped) return null;

  // 1. Exact match on full entry name or exact alias
  for (const entry of SILICON_DB) {
    const names = [entry.name.toLowerCase(), ...entry.aliases.map((a) => a.toLowerCase())];
    if (names.includes(rawLower)) return entry;
  }

  // 2. Normalized stripped match (handles "RTX 4070 Super 단품", "4070s", "9800X3D CPU", etc.)
  for (const entry of SILICON_DB) {
    const candidates = [entry.name, ...entry.aliases].map(normSiliconQuery).filter(Boolean);
    if (candidates.includes(stripped)) return entry;
  }

  // 3. Compact alphanumeric match (handles "rtx4070super", "rx7800xt", "ryzen7800x3d")
  const compact = stripped.replace(/\s+/g, "");
  if (compact.length >= 2) {
    for (const entry of SILICON_DB) {
      const candidates = [entry.name, ...entry.aliases]
        .map((s) => normSiliconQuery(s).replace(/\s+/g, ""))
        .filter(Boolean);
      if (candidates.includes(compact)) return entry;
    }
  }

  return null;
}

function pickSiliconRivals(entry: SiliconEntry): DeviceProfile["suggestedRivals"] {
  const peers = SILICON_DB.filter((s) => s.kind === entry.kind && s.id !== entry.id);
  const rankMetric = (s: SiliconEntry): number => {
    if (entry.kind === "gpu") return s.threemarkTimeSpy ?? s.geekbench6Gpu ?? 0;
    return s.cinebenchR23Multi ?? s.geekbench6Multi ?? 0;
  };
  const myScore = rankMetric(entry);
  const sorted = [...peers].sort(
    (a, b) => Math.abs(rankMetric(a) - myScore) - Math.abs(rankMetric(b) - myScore)
  );
  return sorted.slice(0, 3).map((p) => {
    const diff = rankMetric(p) - myScore;
    const relation = diff > myScore * 0.12 ? "상위기" : diff < -myScore * 0.12 ? "전작" : "경쟁기";
    const reason =
      entry.kind === "gpu"
        ? `3DMark Time Spy ${p.threemarkTimeSpy?.toLocaleString("ko-KR") ?? "-"} · VRAM ${p.vramGb ?? "-"}GB · TDP ${p.tdpW ?? "-"}W 비교`
        : `${p.arch} · ${p.cores ?? ""} · 멀티/싱글 연산 비교`;
    return { name: p.name, relation, reason };
  });
}

/**
 * Promotes a SILICON_DB entry into a 1st-class DeviceProfile with full verified benchmarks,
 * VRAM/Bandwidth/TDP, checkpoints, and same-kind rivals (zero fabricated scores).
 */
export function buildStandaloneSiliconProfile(entry: SiliconEntry): DeviceProfile {
  const brand = inferBrandFromSilicon(entry.name);
  const kindLabel =
    entry.kind === "gpu"
      ? "데스크톱 그래픽카드 (GPU)"
      : entry.kind === "x86_cpu"
      ? "데스크톱 · 모바일 프로세서 (CPU)"
      : entry.kind === "apple_soc"
      ? "Apple 실리콘 SoC"
      : "모바일 AP (SoC)";

  const oneLiner =
    entry.kind === "gpu"
      ? `${entry.arch} (${entry.process}) · ${entry.vramGb ?? ""}GB VRAM · 대역폭 ${entry.memBandwidthGbs ?? ""}GB/s · TDP ${entry.tdpW ?? ""}W 단품 GPU 실측 프로필`
      : `${entry.arch} (${entry.process}${entry.cores ? ` · ${entry.cores}` : ""})${entry.tdpW ? ` · TDP ${entry.tdpW}W` : ""} 단품 프로세서 실측 프로필`;

  const coreItems: SpecItem[] = [
    {
      key: "chipset",
      label: entry.kind === "gpu" ? "GPU 아키텍처 · 다이" : "프로세서 아키텍처",
      category: "연산 · 아키텍처",
      value: `${entry.name} (${entry.arch}, ${entry.process})`,
      rawNumber: null,
      unit: null,
      dataKind: "fact",
      lifeTip: entry.cores ? `코어 구성: ${entry.cores}` : `${entry.process} 공정 기반`,
      sourceName: entry.sourceName,
      sourceUrl: entry.sourceUrl,
    },
  ];

  if (entry.vramGb) {
    coreItems.push({
      key: "vram_gb",
      label: "그래픽 메모리 (VRAM)",
      category: "GPU · 메모리",
      value: `${entry.vramGb}GB VRAM`,
      rawNumber: entry.vramGb,
      unit: "GB",
      dataKind: "fact",
      lifeTip:
        entry.vramGb >= 16
          ? "QHD~4K 풀옵션 및 로컬 LLM/이미지 생성 AI 추론 여유 확보"
          : entry.vramGb >= 12
          ? "QHD 게이밍 및 영상 편집 표준 VRAM 용량"
          : "FHD 게이밍 주력 (최신 AAA 게임 고해상도 텍스처 시 VRAM 주의)",
      sourceName: entry.sourceName,
      sourceUrl: entry.sourceUrl,
    });
  }

  if (entry.memBandwidthGbs) {
    coreItems.push({
      key: "mem_bandwidth_gbs",
      label: entry.kind === "gpu" ? "GPU 메모리 대역폭" : "메모리 대역폭",
      category: "GPU · 메모리",
      value: `${entry.memBandwidthGbs.toLocaleString("ko-KR")} GB/s`,
      rawNumber: entry.memBandwidthGbs,
      unit: "GB/s",
      dataKind: "fact",
      lifeTip: "고해상도 텍스처·4K 렌더링·로컬 AI 토큰 생성 처리량에 직결",
      sourceName: entry.sourceName,
      sourceUrl: entry.sourceUrl,
    });
  }

  if (entry.tdpW) {
    coreItems.push({
      key: "power_load_w",
      label: "설계 소비전력 (TDP / TBP)",
      category: "전력 · 발열",
      value: `${entry.tdpW}W (제조사 표기 TDP/TBP)`,
      rawNumber: entry.tdpW,
      unit: "W",
      dataKind: "claimed",
      lifeTip:
        entry.kind === "gpu"
          ? `권장 파워서플라이: 정격 ${entry.tdpW >= 400 ? "850W~1000W" : entry.tdpW >= 250 ? "750W" : "600W~650W"} 이상`
          : `공랭/수랭 쿨러 선택 기준 TDP ${entry.tdpW}W`,
      sourceName: entry.sourceName,
      sourceUrl: entry.sourceUrl,
    });
  }

  const checkpoints: DeviceProfile["checkpoints"] = [];
  if (entry.kind === "gpu") {
    checkpoints.push({
      title: "파워서플라이 정격 출력 · 케이스 길이 · 보조전원 규격 확인",
      detail: `${entry.name}의 TBP ${entry.tdpW ?? "-"}W 기준 권장 파워 용량과 12V-2x6(16핀) 또는 8핀 커넥터 호환, 비레퍼런스 3팬 길이를 케이스 제원과 대조하세요.`,
      severity: "info",
    });
    if ((entry.vramGb ?? 16) <= 8) {
      checkpoints.push({
        title: "8GB VRAM 한계 — QHD/레이트레이싱 옵션 조절 필요",
        detail: "최신 언리얼 엔진 5 AAA 게임이나 로컬 AI 추론에서는 8GB VRAM이 병목이 될 수 있어 FHD 해상도 위주 세팅을 권장합니다.",
        severity: "warn",
      });
    }
  } else if (entry.kind === "x86_cpu") {
    checkpoints.push({
      title: "메인보드 소켓 · RAM 규격 호환성 확인",
      detail: `${entry.arch} 플랫폼 기준 메인보드 소켓과 DDR4/DDR5 호환 여부를 구매 전 반드시 확인하세요.`,
      severity: "info",
    });
  }

  const baseProfile: DeviceProfile = {
    device: {
      name: entry.name,
      brand,
      category: "desktop_pc",
      categoryLabel: kindLabel,
      releaseDate: null,
      priceBands: [
        {
          label: "신품",
          text: `다나와 · 퀘이사존 실시간 최저가 조회 (${entry.name})`,
          sourceName: "다나와",
          sourceUrl: `https://search.danawa.com/dsearch.php?query=${encodeURIComponent(entry.name)}`,
        },
        {
          label: "중고",
          text: `번개장터 · 퀘이사존 장터 중고 시세 조회`,
          sourceName: "번개장터",
          sourceUrl: `https://m.bunjang.co.kr/search/products?q=${encodeURIComponent(entry.name)}`,
        },
      ],
      oneLiner,
      aliases: entry.aliases,
    },
    specGroups: [
      {
        group: "아키텍처 · 메모리 · 전력",
        items: coreItems,
      },
    ],
    checkpoints,
    suggestedRivals: pickSiliconRivals(entry),
  };

  return enrichProfileWithSilicon(baseProfile, entry.name);
}

/**
 * Promotes custom PC combo queries like "AMD Ryzen 7 7800X3D + NVIDIA GeForce RTX 4060"
 * directly from verified Layer-1 Silicon DB entries (both CPU + GPU merged).
 */
export function findAndBuildSiliconComboProfile(query: string): DeviceProfile | null {
  const trimmed = query.trim();
  if (!trimmed || !/\+/.test(trimmed)) return null;

  const { cpuOrSoc, gpu } = detectSiliconEntries(trimmed);
  if (!cpuOrSoc || !gpu) return null;

  const combinedTdp = (cpuOrSoc.tdpW ?? 65) + (gpu.tdpW ?? 200) + 55;
  const displayName = `${cpuOrSoc.name} + ${gpu.name} 조립 PC`;

  const baseProfile: DeviceProfile = {
    device: {
      name: displayName,
      brand: "Custom PC",
      category: "desktop_pc",
      categoryLabel: "데스크톱 PC (조립)",
      releaseDate: null,
      priceBands: [
        {
          label: "신품",
          text: `다나와 부품 견적 조회 (${cpuOrSoc.name} + ${gpu.name})`,
          sourceName: "다나와",
          sourceUrl: `https://search.danawa.com/dsearch.php?query=${encodeURIComponent(`${cpuOrSoc.name} ${gpu.name}`)}`,
        },
      ],
      oneLiner: `${cpuOrSoc.name} (${cpuOrSoc.cores ?? cpuOrSoc.arch}) + ${gpu.name} (${gpu.vramGb ?? ""}GB VRAM) 결합 데스크톱 실측 프로필`,
    },
    specGroups: [
      {
        group: "핵심 부품 · 전력 구성",
        items: [
          {
            key: "chipset",
            label: "CPU + GPU 조합",
            category: "핵심 부품",
            value: `${cpuOrSoc.name} + ${gpu.name} (${gpu.vramGb ?? ""}GB VRAM)`,
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: `CPU ${cpuOrSoc.arch} + GPU ${gpu.arch} 조합`,
            sourceName: `${cpuOrSoc.sourceName}`,
            sourceUrl: cpuOrSoc.sourceUrl,
          },
          {
            key: "power_load_w",
            label: "시스템 추정 풀로드 소비전력",
            category: "전력 · 발열",
            value: `약 ${combinedTdp}W (CPU ${cpuOrSoc.tdpW ?? 65}W + GPU ${gpu.tdpW ?? 200}W + 보드/주변 55W)`,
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
            category: "전력 · 발열",
            value: "약 55W (데스크톱 평균 유휴)",
            rawNumber: 55,
            unit: "W",
            dataKind: "claimed",
            lifeTip: "장시간 켜둘 경우 Mac Studio/Mac mini 대비 대기전력 차이 발생",
            sourceName: "TechPowerUp",
            sourceUrl: gpu.sourceUrl,
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "조립 PC 확장성 vs 전성비",
        detail: "그래픽카드·RAM·SSD 개별 교체가 자유로운 대신 유휴/풀로드 소비전력과 팬 소음이 일체형 미니PC/Mac 대비 높습니다.",
        severity: "info",
      },
    ],
    suggestedRivals: [
      { name: "Apple Mac Studio (M4 Max)", relation: "대안폼팩터", reason: "초저전력 통합메모리 워크스테이션과 성능·전기세 비교" },
      { name: "AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 조립 PC", relation: "경쟁기", reason: "QHD 게이밍 표준 조립 PC와 벤치마크 비교" },
    ],
  };

  return enrichProfileWithSilicon(baseProfile, `${cpuOrSoc.name} ${gpu.name}`);
}

let cachedSiliconProfiles: Map<string, DeviceProfile[]> | null = null;

/**
 * Returns 1st-class DeviceProfiles for SILICON_DB entries filtered by SiliconKind
 * (used to populate GPU-only or CPU-only 3D constellations automatically).
 */
export function getAllStandaloneSiliconProfiles(kinds: SiliconKind[]): DeviceProfile[] {
  if (!cachedSiliconProfiles) cachedSiliconProfiles = new Map();
  const key = [...kinds].sort().join(",");
  const hit = cachedSiliconProfiles.get(key);
  if (hit) return hit;

  const set = new Set(kinds);
  const profiles = SILICON_DB.filter((e) => set.has(e.kind) && !e.isIntegrated && !(e.kind === "gpu" && e.isMobile)).map((e) =>
    buildStandaloneSiliconProfile(e)
  );
  cachedSiliconProfiles.set(key, profiles);
  return profiles;
}

/**
 * Inspects a DeviceProfile to detect whether it represents a standalone GPU or standalone CPU/SoC component.
 */
export function detectStandaloneSiliconKind(profile: DeviceProfile | null): "gpu" | "cpu" | null {
  if (!profile) return null;
  const keys = new Set<string>();
  for (const g of profile.specGroups) {
    for (const it of g.items) {
      if (it.rawNumber !== null) keys.add(it.key);
    }
  }
  const hasGpuBench = keys.has("threemark_timespy") || keys.has("geekbench6_gpu") || keys.has("vram_gb");
  const hasCpuBench = keys.has("cinebench_r23_multi") || keys.has("geekbench6_single") || keys.has("geekbench6_multi");
  const hasSystemPhysical = keys.has("brightness_nits") || keys.has("battery_hours") || keys.has("weight_g");

  if (hasGpuBench && !hasCpuBench && !hasSystemPhysical) return "gpu";
  if (hasCpuBench && !hasSystemPhysical && findStandaloneSiliconEntry(profile.device.name) !== null) return "cpu";
  return null;
}
