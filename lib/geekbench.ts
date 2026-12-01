import type { SpecItem } from "./types";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface GeekbenchLiveResult {
  singleCore: number | null;
  multiCore: number | null;
  gpuCompute: number | null;
  gpuApi: string | null;
  processor: string | null;
  matchedModels: string[];
  sampleCount: number;
  cpuSearchUrl: string;
  computeSearchUrl: string;
}

async function fetchHtml(url: string, timeoutMs = 5500): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Parses Geekbench 6 CPU search HTML for Single-Core & Multi-Core numeric rows
 * and processor/frequency hints.
 */
function parseGeekbenchCpuHtml(html: string): {
  singleCore: number | null;
  multiCore: number | null;
  processor: string | null;
  matchedModels: string[];
  sampleCount: number;
} {
  const singles: number[] = [];
  const multis: number[] = [];
  const matchedModels: string[] = [];
  const seenModels = new Set<string>();

  for (const m of html.matchAll(/class=['"][^'"]*list-col-model[^'"]*['"][^>]*>[\s\S]{0,240}?<a[^>]*>([^<]{2,90})<\/a>/gi)) {
    const modelName = m[1].replace(/\s+/g, " ").trim();
    const key = modelName.toLowerCase();
    if (modelName && !seenModels.has(key)) {
      seenModels.add(key);
      matchedModels.push(modelName);
    }
    if (matchedModels.length >= 6) break;
  }

  // Geekbench 6 search results render blocks containing:
  // Single-Core Score ... <span class="list-col-text-score">2345</span>
  // Multi-Core Score ... <span class="list-col-text-score">8360</span>
  const rowBlocks = html.split(/class=['"]list-col-inner['"]|class=['"]col-12 list-col['"]/i);
  for (const block of rowBlocks) {
    const scoreMatches = [...block.matchAll(/class=['"][^'"]*list-col-text-score[^'"]*['"][^>]*>\s*(\d{3,6})\s*</gi)];
    if (scoreMatches.length >= 2) {
      const s = Number(scoreMatches[0][1]);
      const m = Number(scoreMatches[1][1]);
      if (s >= 300 && s <= 6000 && m >= s && m <= 60000) {
        singles.push(s);
        multis.push(m);
      }
    }
    if (singles.length >= 12) break;
  }

  // Fallback pattern: explicit labels near numbers
  if (singles.length === 0) {
    const singleRe = /Single-Core\s*Score[\s\S]{0,160}?>\s*(\d{3,5})\s*</gi;
    const multiRe = /Multi-Core\s*Score[\s\S]{0,160}?>\s*(\d{3,6})\s*</gi;
    for (const m of html.matchAll(singleRe)) {
      const v = Number(m[1]);
      if (v >= 300 && v <= 6000) singles.push(v);
      if (singles.length >= 12) break;
    }
    for (const m of html.matchAll(multiRe)) {
      const v = Number(m[1]);
      if (v >= 500 && v <= 60000) multis.push(v);
      if (multis.length >= 12) break;
    }
  }

  // Extract processor string from first list-col-model/subtext if present
  let processor: string | null = null;
  const procMatch = html.match(
    /(Apple\s+[MA]\d{1,2}(?:\s+(?:Pro|Max|Ultra))?|Intel\s+Core\s+(?:Ultra\s+\d|i[3579])[\s\-A-Za-z0-9]+|AMD\s+Ryzen[\s\-+A-Za-z0-9]+|Snapdragon\s+[0-9s+]+(?:\s+Gen\s+\d|\s+Elite)?|Dimensity\s+\d{4}\+?)/i
  );
  if (procMatch) {
    processor = procMatch[1].replace(/\s+/g, " ").trim();
  }

  return {
    singleCore: median(singles),
    multiCore: median(multis),
    processor,
    matchedModels,
    sampleCount: Math.max(singles.length, multis.length),
  };
}

function parseGeekbenchComputeHtml(html: string): { gpuCompute: number | null; gpuApi: string | null } {
  const scores: number[] = [];
  for (const m of html.matchAll(/class=['"][^'"]*list-col-text-score[^'"]*['"][^>]*>\s*(\d{4,6})\s*</gi)) {
    const v = Number(m[1]);
    if (v >= 1500 && v <= 500000) scores.push(v);
    if (scores.length >= 12) break;
  }
  let gpuApi: string | null = null;
  if (/\bMetal\b/i.test(html)) gpuApi = "Metal";
  else if (/\bVulkan\b/i.test(html)) gpuApi = "Vulkan";
  else if (/\bOpenCL\b/i.test(html)) gpuApi = "OpenCL";

  return {
    gpuCompute: median(scores),
    gpuApi,
  };
}

export async function fetchGeekbenchLive(query: string): Promise<GeekbenchLiveResult | null> {
  const clean = query.trim();
  if (!clean) return null;

  const cpuSearchUrl = `https://browser.geekbench.com/v6/cpu/search?q=${encodeURIComponent(clean)}`;
  const computeSearchUrl = `https://browser.geekbench.com/v6/compute/search?q=${encodeURIComponent(clean)}`;

  const [cpuHtml, computeHtml] = await Promise.all([fetchHtml(cpuSearchUrl), fetchHtml(computeSearchUrl)]);
  if (!cpuHtml && !computeHtml) return null;

  const cpu = cpuHtml
    ? parseGeekbenchCpuHtml(cpuHtml)
    : { singleCore: null, multiCore: null, processor: null, matchedModels: [], sampleCount: 0 };
  const compute = computeHtml ? parseGeekbenchComputeHtml(computeHtml) : { gpuCompute: null, gpuApi: null };

  if (cpu.singleCore === null && cpu.multiCore === null && compute.gpuCompute === null) {
    return null;
  }

  return {
    singleCore: cpu.singleCore,
    multiCore: cpu.multiCore,
    gpuCompute: compute.gpuCompute,
    gpuApi: compute.gpuApi,
    processor: cpu.processor,
    matchedModels: cpu.matchedModels,
    sampleCount: cpu.sampleCount,
    cpuSearchUrl,
    computeSearchUrl,
  };
}

export function geekbenchResultToSpecItems(res: GeekbenchLiveResult): SpecItem[] {
  const items: SpecItem[] = [];
  const sampleNote = res.sampleCount > 0 ? `실시간 Geekbench 6 DB 최근 ${res.sampleCount}건 중앙값` : "실시간 Geekbench 6 DB 실측";

  if (res.singleCore !== null) {
    items.push({
      key: "geekbench6_single",
      label: "Geekbench 6 싱글코어",
      category: "벤치마크 실측",
      value: `${res.singleCore.toLocaleString("ko-KR")} pts`,
      rawNumber: res.singleCore,
      unit: "pts",
      dataKind: "measured",
      lifeTip: `${sampleNote} — 단일 스레드 앱 실행·브라우징 반응성 지표`,
      sourceName: "Geekbench 6 Browser",
      sourceUrl: res.cpuSearchUrl,
    });
  }
  if (res.multiCore !== null) {
    items.push({
      key: "geekbench6_multi",
      label: "Geekbench 6 멀티코어",
      category: "벤치마크 실측",
      value: `${res.multiCore.toLocaleString("ko-KR")} pts`,
      rawNumber: res.multiCore,
      unit: "pts",
      dataKind: "measured",
      lifeTip: `${sampleNote} — 멀티태스킹·빌드·영상 내보내기 연산 지표`,
      sourceName: "Geekbench 6 Browser",
      sourceUrl: res.cpuSearchUrl,
    });
  }
  if (res.gpuCompute !== null) {
    const api = res.gpuApi ?? "Compute";
    items.push({
      key: "geekbench6_gpu",
      label: `Geekbench 6 GPU (${api})`,
      category: "벤치마크 실측",
      value: `${res.gpuCompute.toLocaleString("ko-KR")} pts`,
      rawNumber: res.gpuCompute,
      unit: "pts",
      dataKind: "measured",
      lifeTip: `${api} API 기준 GPU 그래픽·AI 연산 실측`,
      sourceName: "Geekbench 6 Browser",
      sourceUrl: res.computeSearchUrl,
    });
  }
  return items;
}
