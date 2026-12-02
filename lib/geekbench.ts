import type { TechDomain } from "./types";

export interface LiveGeekbenchCpu {
  single: number;
  multi: number;
  sampleCount: number;
  queryUsed: string;
}

export interface LiveGeekbenchCompute {
  compute: number;
  sampleCount: number;
  queryUsed: string;
}

export interface HardwareSanityInput {
  domain: TechDomain;
  cpuName?: string | null;
  cpuCores?: number | null;
  gpuName?: string | null;
  vramGb?: number | null;
  gb6Single?: number | null;
  gb6Multi?: number | null;
  gb6Compute?: number | null;
  batteryWh?: number | null;
  weightKg?: number | null;
  brightnessNits?: number | null;
  installedRamGb?: number | null;
  liveCpu?: LiveGeekbenchCpu | null;
  liveCompute?: LiveGeekbenchCompute | null;
}

export interface HardwareSanityResult {
  gb6Single: number;
  gb6Multi: number;
  gb6Compute: number;
  batteryWh: number;
  weightKg: number;
  brightnessNits: number;
  installedRamGb: number;
  cpuSource: string;
  computeSource: string;
  corrections: string[];
}

const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; DELTA-SpecEngine/3.3; +https://delta-versus.workers.dev)",
  Accept: "text/html,application/xhtml+xml",
};

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]);
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Parses Geekbench 6 CPU search HTML and returns the median Single-Core & Multi-Core scores.
 * Rejects invalid pairs where Multi < Single * 1.8 or Single < 300.
 */
export function parseGeekbenchCpuHtml(html: string): { single: number; multi: number; sampleCount: number } | null {
  if (!html) return null;
  const rawScores = [...html.matchAll(/class=['"][^'"]*\bscore\b[^'"]*['"][^>]*>\s*([\d,]{3,6})\s*</gi)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n >= 200 && n <= 60000);

  if (rawScores.length < 2) return null;

  const singles: number[] = [];
  const multis: number[] = [];
  for (let i = 0; i + 1 < rawScores.length; i += 2) {
    const s = rawScores[i];
    const m = rawScores[i + 1];
    if (s >= 300 && s <= 6000 && m >= 600 && m >= s * 1.8 && m <= 50000) {
      singles.push(s);
      multis.push(m);
    }
  }

  if (singles.length === 0) return null;
  return {
    single: median(singles),
    multi: median(multis),
    sampleCount: singles.length,
  };
}

/**
 * Parses Geekbench 6 Compute (OpenCL / Metal / Vulkan) search HTML and returns the median score.
 */
export function parseGeekbenchComputeHtml(html: string): { compute: number; sampleCount: number } | null {
  if (!html) return null;
  const rawScores = [...html.matchAll(/class=['"][^'"]*\bscore\b[^'"]*['"][^>]*>\s*([\d,]{3,7})\s*</gi)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n >= 1500 && n <= 500000);

  if (rawScores.length === 0) return null;
  return {
    compute: median(rawScores),
    sampleCount: rawScores.length,
  };
}

async function fetchHtmlWithTimeout(url: string, timeoutMs: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(700, timeoutMs));
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: FETCH_HEADERS,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function cleanSiliconQuery(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:Laptop\s*GPU|Generation|Processor|Series|Chip|with|Graphics|Integrated|Discrete|Dedicated|\d+\s*-?\s*Core)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fetches live Geekbench 6 Single/Multi median scores from browser.geekbench.com.
 */
export async function fetchLiveGeekbenchCpu(
  candidates: string[],
  timeoutMs = 2400
): Promise<LiveGeekbenchCpu | null> {
  const seen = new Set<string>();
  const cleanedList = candidates
    .map((c) => cleanSiliconQuery(c))
    .filter((c) => c.length >= 3 && /[a-z0-9]/i.test(c))
    .filter((c) => {
      const k = c.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 2);

  for (const q of cleanedList) {
    const urls = [
      `https://browser.geekbench.com/v6/cpu/search?q=${encodeURIComponent(q)}`,
      `https://browser.geekbench.com/search?k=v6_cpu&q=${encodeURIComponent(q)}`,
    ];
    for (const url of urls) {
      const html = await fetchHtmlWithTimeout(url, Math.min(timeoutMs, 1700));
      if (!html) continue;
      const parsed = parseGeekbenchCpuHtml(html);
      if (parsed) {
        return { ...parsed, queryUsed: q };
      }
    }
  }
  return null;
}

/**
 * Fetches live Geekbench 6 Compute (OpenCL/Metal) median score from browser.geekbench.com.
 */
export async function fetchLiveGeekbenchCompute(
  candidates: string[],
  timeoutMs = 2400
): Promise<LiveGeekbenchCompute | null> {
  const seen = new Set<string>();
  const cleanedList = candidates
    .map((c) => cleanSiliconQuery(c))
    .filter((c) => c.length >= 3 && /[a-z0-9]/i.test(c))
    .filter((c) => {
      const k = c.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 2);

  for (const q of cleanedList) {
    const urls = [
      `https://browser.geekbench.com/v6/compute/search?q=${encodeURIComponent(q)}`,
      `https://browser.geekbench.com/search?k=v6_compute&q=${encodeURIComponent(q)}`,
    ];
    for (const url of urls) {
      const html = await fetchHtmlWithTimeout(url, Math.min(timeoutMs, 1700));
      if (!html) continue;
      const parsed = parseGeekbenchComputeHtml(html);
      if (parsed) {
        return { ...parsed, queryUsed: q };
      }
    }
  }
  return null;
}

// ============================================================================
// SILICON PHYSICS & ARCHITECTURE BENCHMARK REFERENCE (SANITY FALLBACK ONLY)
// Not a device catalog — pure CPU/GPU silicon tier reference for Geekbench 6
// used ONLY when live Geekbench Browser is unreachable or an LLM value fails
// physical sanity checks (e.g. Cinebench 2024 `138` or 3DMark Time Spy `3520`).
// ============================================================================

export function estimateCpuGb6Profile(
  cpuName?: string | null,
  cpuCores?: number | null,
  knownSingle?: number | null
): { single: number; multi: number } {
  const s = (cpuName ?? "").toLowerCase();

  // Apple Silicon (Geekbench 6 official scale)
  if (/\bm4\s*max\b/.test(s)) return { single: 3920, multi: 25600 };
  if (/\bm4\s*pro\b/.test(s)) return { single: 3860, multi: 22200 };
  if (/\bm4\b/.test(s)) return { single: 3760, multi: 14850 };
  if (/\bm3\s*max\b/.test(s)) return { single: 3120, multi: 21100 };
  if (/\bm3\s*pro\b/.test(s)) return { single: 3090, multi: 15200 };
  if (/\bm3\b/.test(s)) return { single: 3060, multi: 11850 };
  if (/\bm2\s*ultra\b/.test(s)) return { single: 2760, multi: 21300 };
  if (/\bm2\s*max\b/.test(s)) return { single: 2740, multi: 14800 };
  if (/\bm2\s*pro\b/.test(s)) return { single: 2660, multi: 14200 };
  if (/\bm2\b/.test(s)) return { single: 2590, multi: 9950 };
  if (/\bm1\s*max\b/.test(s)) return { single: 2380, multi: 12300 };
  if (/\bm1\s*pro\b/.test(s)) return { single: 2360, multi: 12100 };
  if (/\bm1\b/.test(s)) return { single: 2340, multi: 8350 };

  // Intel Core Ultra Series 2 (Arrow Lake-H / Lunar Lake)
  if (/\b285h\b/.test(s)) return { single: 2940, multi: 16400 };
  if (/\b265h\b/.test(s)) return { single: 2880, multi: 15600 };
  if (/\b255h\b/.test(s)) return { single: 2820, multi: 15100 };
  if (/\b235h\b|\b225h\b/.test(s)) return { single: 2680, multi: 13200 };
  if (/\b288v\b|\b268v\b|\b258v\b|\b256v\b/.test(s)) return { single: 2740, multi: 11050 };
  if (/\b285k\b/.test(s)) return { single: 3280, multi: 22800 };
  if (/\b265k\b/.test(s)) return { single: 3120, multi: 20400 };

  // Intel Core Ultra Series 1 (Meteor Lake-H / U)
  if (/\b185h\b/.test(s)) return { single: 2450, multi: 13400 };
  if (/\b165h\b/.test(s)) return { single: 2410, multi: 12900 };
  if (/\b155h\b/.test(s)) return { single: 2360, multi: 12450 };
  if (/\b135h\b|\b125h\b/.test(s)) return { single: 2260, multi: 11200 };
  if (/\b165u\b|\b155u\b|\b135u\b|\b125u\b/.test(s)) return { single: 2180, multi: 9400 };

  // Intel Core 13th/14th Gen
  if (/\b14900hx\b|\b14900k/.test(s)) return { single: 2980, multi: 20500 };
  if (/\b13900h\b|\b13900hx\b/.test(s)) return { single: 2680, multi: 15200 };
  if (/\b13700h\b|\b13800h\b/.test(s)) return { single: 2480, multi: 12900 };
  if (/\b1360p\b|\b1355u\b|\b1365u\b/.test(s)) return { single: 2320, multi: 9800 };

  // AMD Ryzen AI 300 / 8000 / 7000 / 9000
  if (/\bhx\s*370\b|\b375\b/.test(s)) return { single: 2880, multi: 15300 };
  if (/\b365\b/.test(s)) return { single: 2780, multi: 13600 };
  if (/\b9950x\b/.test(s)) return { single: 3380, multi: 22400 };
  if (/\b9800x3d\b/.test(s)) return { single: 3310, multi: 18400 };
  if (/\b7800x3d\b/.test(s)) return { single: 2740, multi: 15200 };
  if (/\b8945hs\b|\b8845hs\b|\b8840hs\b|\b7940hs\b|\b7840hs\b/.test(s)) return { single: 2560, multi: 12600 };
  if (/\b8840u\b|\b7840u\b|\bz1\s*extreme\b/.test(s)) return { single: 2420, multi: 10900 };

  // Mobile / Qualcomm / Apple A-series
  if (/\ba18\s*pro\b/.test(s)) return { single: 3420, multi: 8550 };
  if (/\ba18\b/.test(s)) return { single: 3320, multi: 8120 };
  if (/\ba17\s*pro\b/.test(s)) return { single: 2910, multi: 7250 };
  if (/\b8\s*elite\b/.test(s)) return { single: 3120, multi: 9750 };
  if (/\b8\s*gen\s*3\b/.test(s)) return { single: 2240, multi: 6950 };
  if (/\bsnapdragon\s*x\s*elite\b/.test(s)) return { single: 2820, multi: 14500 };

  // Generic core-scaling physics calculation when CPU name is unfamiliar
  const baseSingle = knownSingle && knownSingle >= 500 && knownSingle <= 5500 ? Math.round(knownSingle) : 2300;
  const cores = cpuCores && cpuCores >= 4 && cpuCores <= 64 ? cpuCores : 12;
  const multiplier = Math.min(7.5, Math.max(2.6, 1.4 + cores * 0.34));
  return {
    single: baseSingle,
    multi: Math.round(baseSingle * multiplier),
  };
}

/**
 * Pure Geekbench 6 Compute (OpenCL / Metal) scale reference for modern GPUs/iGPUs.
 */
export function estimateGpuGb6Compute(gpuName?: string | null, vramGb?: number | null): number {
  const s = (gpuName ?? "").toLowerCase();

  // NVIDIA Blackwell / RTX PRO Workstation & RTX 50 Series (OpenCL scale)
  if (/\brtx\s*5090\b/.test(s) && !/laptop|mobile/.test(s)) return 355000;
  if (/\brtx\s*5080\b/.test(s) && !/laptop|mobile/.test(s)) return 268000;
  if (/\brtx\s*5070\s*ti\b/.test(s)) return 225000;
  if (/\brtx\s*5070\b/.test(s) && !/laptop|mobile/.test(s)) return 188000;
  if (/\brtx\s*pro\s*3000\b|\brtx\s*3000\s*ada\b/.test(s)) return 124000;
  if (/\brtx\s*pro\s*2000\b|\brtx\s*2000\s*ada\b/.test(s)) return 96000;
  if (/\brtx\s*pro\s*1000\b|\brtx\s*1000\s*ada\b/.test(s)) return 79000;
  if (/\brtx\s*pro\s*500\b|\brtx\s*500\s*ada\b/.test(s)) return 66000;

  // NVIDIA RTX 40 Series
  if (/\brtx\s*4090\b/.test(s) && !/laptop|mobile/.test(s)) return 318000;
  if (/\brtx\s*4090\b/.test(s)) return 195000;
  if (/\brtx\s*4080\b/.test(s) && !/laptop|mobile/.test(s)) return 245000;
  if (/\brtx\s*4080\b/.test(s)) return 164000;
  if (/\brtx\s*4070\b/.test(s) && /laptop|mobile/.test(s)) return 112000;
  if (/\brtx\s*4070\b/.test(s)) return 172000;
  if (/\brtx\s*4060\b/.test(s)) return 98000;
  if (/\brtx\s*4050\b/.test(s)) return 76000;

  // NVIDIA RTX 30 / A-series Workstation
  if (/\brtx\s*a2000\b|\brtx\s*3060\b/.test(s)) return 86000;
  if (/\brtx\s*a1000\b|\brtx\s*a500\b|\brtx\s*3050\b/.test(s)) return 58000;

  // Apple Silicon Metal (Geekbench 6 Metal)
  if (/\bm4\s*max\b/.test(s)) return 188000;
  if (/\bm4\s*pro\b/.test(s)) return 112000;
  if (/\bm4\b/.test(s)) return 54800;
  if (/\bm3\s*max\b/.test(s)) return 154000;
  if (/\bm3\s*pro\b/.test(s)) return 78500;
  if (/\bm3\b/.test(s)) return 47500;
  if (/\bm2\s*max\b/.test(s)) return 134000;
  if (/\bm2\s*pro\b/.test(s)) return 75000;
  if (/\bm2\b/.test(s)) return 45500;
  if (/\bm1\s*max\b/.test(s)) return 111000;
  if (/\bm1\s*pro\b/.test(s)) return 64500;
  if (/\bm1\b/.test(s)) return 33000;

  // Modern Integrated GPUs (Geekbench 6 OpenCL)
  if (/\barc\s*140t\b|\barc\s*140v\b/.test(s)) return 42000;
  if (/\barc\s*130t\b|\barc\s*130v\b/.test(s)) return 36500;
  if (/\bintel\s*arc\b|\barc\s*graphics\b/.test(s)) return 35000;
  if (/\bradeon\s*890m\b/.test(s)) return 41000;
  if (/\bradeon\s*880m\b/.test(s)) return 36000;
  if (/\bradeon\s*780m\b/.test(s)) return 33500;
  if (/\bradeon\s*760m\b|\bradeon\s*680m\b/.test(s)) return 26000;
  if (/\biris\s*xe\b/.test(s)) return 16500;
  if (/\buhd\b/.test(s)) return 8500;

  // Dedicated VRAM heuristic
  if (vramGb && vramGb >= 16) return 180000;
  if (vramGb && vramGb >= 8) return 96000;
  if (vramGb && vramGb >= 4) return 62000;

  return 34000;
}

const MODERN_GPU_RE =
  /arc|radeon\s*[6789]\d{2}m|apple\s*m[1-5]|m[1-5]\s*(?:pro|max|ultra)?\s*gpu|rtx|rx\s*[6789]\d{3}|gtx\s*16|adreno\s*[78]|immortalis|a1[678]/i;
const DISCRETE_RTX_RE = /\brtx\s*(?:pro\s*)?(?:500|1000|2000|3000|3500|4000|5000|30\d{2}|40\d{2}|50\d{2}|a\d{3,4})\b/i;

/**
 * Strips marketing ranges like "Up to 96GB" and extracts a single concrete installed RAM size in GB.
 */
export function sanitizeInstalledRamGb(raw: unknown, fallback = 16): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 4 && raw <= 512) {
    return Math.round(raw);
  }
  if (typeof raw === "string") {
    const cleaned = raw.replace(/\bup\s*to\b/gi, "").trim();
    const m = cleaned.match(/(\d{1,3})\s*(?:gb|기가)?/i);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 4 && n <= 512) return n;
    }
  }
  return fallback;
}

/**
 * Hard physical sanity gate (`validateHardwareSanity`):
 * 1) Live Geekbench 6 Browser median ALWAYS takes priority over LLM estimates.
 * 2) Rejects Cinebench 2024 contamination (`gb6Multi < 600` or `gb6Multi < gb6Single * 1.8`, e.g. `138`).
 * 3) Rejects 3DMark Time Spy contamination (`gb6Compute < 10,000` on modern iGPU/dGPU, e.g. `3,520`).
 * 4) Enforces physical battery Wh (`25..105 Wh` for laptops), weight kg (`0.6..4.5 kg`), brightness nits (`200..2000`), and concrete installed RAM GB.
 */
export function validateHardwareSanity(input: HardwareSanityInput): HardwareSanityResult {
  const corrections: string[] = [];
  const isPortable = input.domain === "mac" || input.domain === "laptop" || input.domain === "other";
  const isMobile = input.domain === "phone" || input.domain === "tablet";
  const cpuProfile = estimateCpuGb6Profile(input.cpuName, input.cpuCores, input.gb6Single);

  // 1) CPU Single & Multi (Geekbench 6 unified)
  let gb6Single =
    input.gb6Single && Number.isFinite(input.gb6Single) ? Math.round(input.gb6Single) : 0;
  let gb6Multi =
    input.gb6Multi && Number.isFinite(input.gb6Multi) ? Math.round(input.gb6Multi) : 0;
  let cpuSource = "Geekbench 6 DB";

  if (
    input.liveCpu &&
    input.liveCpu.single >= 300 &&
    input.liveCpu.single <= 6000 &&
    input.liveCpu.multi >= input.liveCpu.single * 1.8
  ) {
    gb6Single = input.liveCpu.single;
    gb6Multi = input.liveCpu.multi;
    cpuSource = `Geekbench 6 실측 중앙값 (n=${input.liveCpu.sampleCount})`;
  } else {
    if (gb6Single < 300 || gb6Single > 6000) {
      corrections.push(`gb6Single(${gb6Single}) -> ${cpuProfile.single}`);
      gb6Single = cpuProfile.single;
    }

    const coreCap = input.cpuCores && input.cpuCores > 16 ? input.cpuCores * 0.75 : 8.5;
    const isMultiTooLow = gb6Multi < 600 || gb6Multi < gb6Single * 1.8;
    const isLikelyCinebenchR23Leak =
      isPortable && gb6Multi > gb6Single * coreCap && !/max|ultra|hx/i.test(input.cpuName ?? "");

    if (isMultiTooLow || isLikelyCinebenchR23Leak) {
      const recalc = estimateCpuGb6Profile(input.cpuName, input.cpuCores, gb6Single);
      corrections.push(`gb6Multi(${gb6Multi}) -> ${recalc.multi}`);
      gb6Multi = recalc.multi;
    }
  }

  // 2) GPU Compute (Geekbench 6 OpenCL / Metal unified)
  let gb6Compute =
    input.gb6Compute && Number.isFinite(input.gb6Compute) ? Math.round(input.gb6Compute) : 0;
  let computeSource = /apple/i.test(`${input.cpuName ?? ""} ${input.gpuName ?? ""}`)
    ? "Geekbench 6 Metal"
    : "Geekbench 6 OpenCL";

  const gpuLabel = `${input.gpuName ?? ""} ${input.cpuName ?? ""}`;
  const isModernGpu = MODERN_GPU_RE.test(gpuLabel);
  const isDiscreteRtx = DISCRETE_RTX_RE.test(gpuLabel);

  if (
    input.liveCompute &&
    input.liveCompute.compute >= (isDiscreteRtx ? 25000 : isModernGpu ? 10000 : 2500)
  ) {
    gb6Compute = input.liveCompute.compute;
    computeSource = `Geekbench 6 Compute 실측 (n=${input.liveCompute.sampleCount})`;
  } else {
    const minComputeThreshold = isDiscreteRtx ? 25000 : isModernGpu ? 10000 : isMobile ? 4000 : 3000;
    if (gb6Compute < minComputeThreshold || gb6Compute > 480000) {
      const recalcCompute = estimateGpuGb6Compute(gpuLabel, input.vramGb);
      corrections.push(`gb6Compute(${gb6Compute}) -> ${recalcCompute}`);
      gb6Compute = recalcCompute;
    }
  }

  // 3) Battery Wh (Laptops/Macs: strictly physical 25..105 Wh; blocks "17시간" or mAh leaks)
  let batteryWh = input.batteryWh && Number.isFinite(input.batteryWh) ? input.batteryWh : 0;
  if (isPortable) {
    if (batteryWh < 25 || batteryWh > 105) {
      corrections.push(`batteryWh(${batteryWh}) -> 60`);
      batteryWh = 60;
    } else {
      batteryWh = Math.round(batteryWh * 10) / 10;
    }
  }

  // 4) Weight kg (Auto-convert grams > 10 to kg; enforce portable bounds 0.6..4.5 kg)
  let weightKg = input.weightKg && Number.isFinite(input.weightKg) ? input.weightKg : 0;
  if (weightKg > 20) {
    weightKg = Math.round((weightKg / 1000) * 100) / 100;
  }
  if (isPortable) {
    if (weightKg < 0.6 || weightKg > 4.5) {
      corrections.push(`weightKg(${weightKg}) -> 1.55`);
      weightKg = 1.55;
    } else {
      weightKg = Math.round(weightKg * 100) / 100;
    }
  }

  // 5) Display Brightness nits (200..2000 nits)
  let brightnessNits =
    input.brightnessNits && Number.isFinite(input.brightnessNits) ? Math.round(input.brightnessNits) : 0;
  if (isPortable || isMobile) {
    if (brightnessNits < 200 || brightnessNits > 2400) {
      corrections.push(`brightnessNits(${brightnessNits}) -> 400`);
      brightnessNits = 400;
    }
  }

  // 6) Concrete installed RAM GB (never "Up to 96GB")
  const installedRamGb = sanitizeInstalledRamGb(input.installedRamGb, 16);

  return {
    gb6Single,
    gb6Multi,
    gb6Compute,
    batteryWh,
    weightKg,
    brightnessNits,
    installedRamGb,
    cpuSource,
    computeSource,
    corrections,
  };
}
