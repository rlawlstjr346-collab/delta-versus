// Geekbench 6 공개 데이터 조회 — 공식 차트 JSON(메모리 캐시) 우선, 없으면 검색 결과 상위 정상 분위수(P75).
// Single / Multi / Compute 외 다른 벤치마크는 섞지 않는다. 조회 실패 시 점수를 만들지 않고 null 을 돌려준다.

export interface CpuScore {
  single: number;
  multi: number;
  matched: string;
  kind: "geekbench_chart" | "geekbench_search";
  url: string;
}

export interface ComputeScore {
  compute: number;
  matched: string;
  kind: "geekbench_chart" | "geekbench_search";
  url: string;
}

interface ChartEntry {
  name: string;
  description?: string;
  score: number;
  multicore_score?: number;
  samples?: number;
}

const BASE = "https://browser.geekbench.com";
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; DELTA-spec/1.0)", Accept: "application/json,text/html" };
const TTL_OK = 6 * 60 * 60 * 1000;
const TTL_FAIL = 5 * 60 * 1000;

const chartCache = new Map<string, { at: number; entries: ChartEntry[] | null }>();

async function fetchText(url: string, timeoutMs = 8000): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function loadChart(file: "processor-benchmarks.json" | "metal-benchmarks.json" | "opencl-benchmarks.json"): Promise<ChartEntry[] | null> {
  const hit = chartCache.get(file);
  if (hit && Date.now() - hit.at < (hit.entries ? TTL_OK : TTL_FAIL)) return hit.entries;
  const txt = await fetchText(`${BASE}/${file}`);
  let entries: ChartEntry[] | null = null;
  if (txt && txt.trimStart().startsWith("{")) {
    try {
      const parsed = JSON.parse(txt) as { devices?: ChartEntry[] };
      entries = Array.isArray(parsed.devices) ? parsed.devices.filter((e) => e && typeof e.name === "string" && Number.isFinite(e.score)) : null;
    } catch {
      entries = null;
    }
  }
  chartCache.set(file, { at: Date.now(), entries });
  return entries;
}

// ---------------------------------------------------------------------------
// 엄격 이름 매칭 — 등급 토큰(pro/max/ti/super/laptop …)이 한쪽에만 있으면 다른 칩으로 본다.
// ---------------------------------------------------------------------------

const NOISE = new Set(["apple", "intel", "amd", "nvidia", "geforce", "radeon", "graphics", "processor", "cpu", "gpu", "chip", "with", "the", "core", "cores", "integrated", "generation", "gen", "soc", "qualcomm", "samsung", "google", "mediatek", "snapdragon", "for", "galaxy"]);
const GUARDS = ["pro", "max", "ultra", "plus", "ti", "super", "xt", "xtx", "hx", "hs", "x3d", "laptop", "mobile", "elite", "lite", "mini"];

export function tokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/@.*$/, " ")
    .replace(/(\d+)\s*-?\s*core/g, " ")
    .replace(/[^a-z0-9+]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function strictMatch(candidate: string, target: string): boolean {
  const c = new Set(tokens(candidate));
  const t = tokens(target);
  const sig = t.filter((x) => !NOISE.has(x) && !GUARDS.includes(x));
  if (sig.length === 0) return false;
  if (!sig.every((x) => c.has(x))) return false;
  for (const g of GUARDS) if (c.has(g) !== t.includes(g)) return false;
  // 후보에 숫자 모델 토큰이 더 있으면 다른 칩 (예: 대상 "8 gen 3" vs 후보 "8 gen 3 for galaxy" 는 허용, "m4" vs "m4 m4" 무시)
  const extraModelTokens = [...c].filter((x) => /\d/.test(x) && !t.includes(x));
  return extraModelTokens.length === 0;
}

export function upperNormal(values: number[]): number | null {
  const v = values.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (v.length === 0) return null;
  if (v.length < 4) return Math.round(v[v.length - 1 - Math.floor((v.length - 1) / 2)]);
  return Math.round(v[Math.floor((v.length - 1) * 0.75)]);
}

function bestEntry(entries: ChartEntry[], target: string): ChartEntry | null {
  const m = entries.filter((e) => strictMatch(e.name, target));
  if (m.length === 0) return null;
  m.sort((a, b) => (b.samples ?? 0) - (a.samples ?? 0) || a.name.length - b.name.length);
  return m[0];
}

function stripTags(s: string): string {
  return s.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

/** 검색 결과 HTML → [{ text, scores[] }] */
export function parseSearchCards(html: string): Array<{ text: string; scores: number[] }> {
  const parts = html.split(/<div[^>]+class=['"][^'"]*\blist-col(?=['"\s])[^'"]*['"][^>]*>/i).slice(1);
  return parts.map((card) => {
    const scores = [...card.matchAll(/class=['"][^'"]*score[^'"]*['"][^>]*>\s*([\d,]{3,7})\s*</gi)].map((m) => Number(m[1].replace(/,/g, "")));
    return { text: stripTags(card).slice(0, 400), scores };
  });
}

export async function lookupCpu(processor: string): Promise<CpuScore | null> {
  if (!processor) return null;
  const chart = await loadChart("processor-benchmarks.json");
  if (chart) {
    const e = bestEntry(chart.filter((x) => Number.isFinite(x.multicore_score)), processor);
    if (e && e.multicore_score) {
      return { single: Math.round(e.score), multi: Math.round(e.multicore_score), matched: e.name, kind: "geekbench_chart", url: `${BASE}/processor-benchmarks` };
    }
  }
  const url = `${BASE}/v6/cpu/search?q=${encodeURIComponent(processor)}`;
  const html = await fetchText(url);
  if (!html) return null;
  const cards = parseSearchCards(html).filter((c) => c.scores.length >= 2 && strictMatch(c.text, processor));
  const single = upperNormal(cards.map((c) => c.scores[0]));
  const multi = upperNormal(cards.map((c) => c.scores[1]));
  if (!single || !multi) return null;
  return { single, multi, matched: processor, kind: "geekbench_search", url };
}

export async function lookupCompute(gpu: string, apple: boolean): Promise<ComputeScore | null> {
  if (!gpu) return null;
  const chart = await loadChart(apple ? "metal-benchmarks.json" : "opencl-benchmarks.json");
  if (chart) {
    const e = bestEntry(chart, gpu);
    if (e) return { compute: Math.round(e.score), matched: e.name, kind: "geekbench_chart", url: `${BASE}/${apple ? "metal" : "opencl"}-benchmarks` };
  }
  const url = `${BASE}/v6/compute/search?q=${encodeURIComponent(gpu)}`;
  const html = await fetchText(url);
  if (!html) return null;
  const api = apple ? /metal/i : /opencl/i;
  const cards = parseSearchCards(html).filter((c) => c.scores.length >= 1 && api.test(c.text) && strictMatch(c.text, gpu));
  const compute = upperNormal(cards.map((c) => c.scores[0]));
  if (!compute) return null;
  return { compute, matched: gpu, kind: "geekbench_search", url };
}
