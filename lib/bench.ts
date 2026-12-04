// 1계층 D1 chip_benchmarks 0ms 조회 · 자동 적재 · 미등재 칩 Tavily 실시간 벤치 보강

import type { AppEnv, D1Like } from "./env";
import { geminiJson } from "./gemini";
import { chipKey, collectBenchmarks, mergeBenchmarks, missingBenchChips, type Doc } from "./normalize";
import type { Benchmark, DeviceSpec } from "./types";

const TAVILY_SEARCH = "https://api.tavily.com/search";

export interface ChipBenchRow {
  chip_key: string;
  part: "cpu" | "gpu";
  display_name: string;
  cores_info: string | null;
  gb6_single: number | null;
  gb6_multi: number | null;
  gb6_opencl: number | null;
  gb6_metal: number | null;
  gb6_vulkan: number | null;
  cinebench_r23_multi: number | null;
  timespy_graphics: number | null;
  blender_median: number | null;
  source_url: string;
  source_name: string;
}

/** 칩 이름에 대한 D1 조회 후보 키 목록 (정확 매칭 최우선 → 안전 축약 폴백, 다른 모델번호/다른 코어수는 절대 매칭 안 함) */
export function chipLookupCandidates(name: string, part: "cpu" | "gpu"): string[] {
  const out: string[] = [];
  const add = (s: string) => {
    const k = chipKey(s);
    if (k && k.length >= 2 && !out.includes(k)) out.push(k);
  };
  add(name);
  // 블랙웰/암페어/맥스큐/워크스테이션 수식어 제거 변형 (예: "NVIDIA RTX PRO 2000 Blackwell" → "rtxpro2000")
  const noArch = name.replace(/\b(blackwell|ampere|turing|pascal|max-q|studio|workstation|integrated|discrete|with)\b/gi, " ");
  add(noArch);
  // Apple M-시리즈: "Apple M5 Pro (18-core CPU)" → 정확 코어키 우선, 없을 때만 기본칩("m5pro") 폴백
  const appleM = name.match(/(Apple\s+)?(M\d+(?:\s+(?:Pro|Max|Ultra))?)(?:[^0-9]*?(\d{1,2})\s*-?\s*core)?/i);
  if (appleM) {
    const base = appleM[2].replace(/\s+/g, " ").trim();
    if (appleM[3]) {
      add(`Apple ${base} ${appleM[3]}-core`);
      add(`Apple ${base} ${appleM[3]}-core ${part}`);
    }
    add(`Apple ${base}`);
  }
  // Intel Arc / UHD / Iris 접두어 변형
  if (part === "gpu" && /\barc\b/i.test(name)) {
    const m = name.match(/\barc\b[^0-9]*(\d{3}[a-z]?)/i);
    if (m) add(`arc ${m[1]}`);
  }
  return out;
}

export function rowToBenchmarks(row: ChipBenchRow): Benchmark[] {
  const out: Benchmark[] = [];
  const url = row.source_url;
  if (row.part === "cpu") {
    if (row.gb6_single && row.gb6_single > 0) {
      out.push({ key: "gb6Single", name: "Geekbench 6 싱글코어", value: Math.round(row.gb6_single), url });
    }
    if (row.gb6_multi && row.gb6_multi > 0) {
      out.push({ key: "gb6Multi", name: "Geekbench 6 멀티코어", value: Math.round(row.gb6_multi), url });
    }
    if (row.cinebench_r23_multi && row.cinebench_r23_multi > 0) {
      out.push({ key: "other", name: "Cinebench R23 멀티코어", value: Math.round(row.cinebench_r23_multi), url });
    }
    if (row.blender_median && row.blender_median > 0) {
      out.push({ key: "other", name: "Blender CPU", value: Math.round(row.blender_median), url });
    }
  } else {
    // 모든 플랫폼(Windows/Mac/모바일) 1:1 공정 비교 및 코어별 점수 역전 방지를 위해 OpenCL 최우선, 없을 때 Vulkan → Metal 폴백
    const gpuOrder: Array<[number | null, string]> = [
      [row.gb6_opencl, "OpenCL"],
      [row.gb6_vulkan, "Vulkan"],
      [row.gb6_metal, "Metal"],
    ];
    for (const [val, api] of gpuOrder) {
      if (val && val > 0) {
        out.push({ key: "gb6Gpu", name: `Geekbench 6 GPU (${api})`, value: Math.round(val), url });
        break;
      }
    }
    if (row.timespy_graphics && row.timespy_graphics > 0) {
      out.push({ key: "other", name: "3DMark Time Spy 그래픽", value: Math.round(row.timespy_graphics), url });
    }
    if (row.blender_median && row.blender_median > 0) {
      out.push({ key: "other", name: "Blender GPU", value: Math.round(row.blender_median), url });
    }
  }
  return out;
}

/** 1계층 D1 chip_benchmarks 0ms 일괄 조회 */
export async function lookupD1Benchmarks(
  db: D1Like | undefined,
  chips: Array<{ name: string; part: "cpu" | "gpu" }>,
): Promise<{ benches: Map<string, Benchmark[]>; docs: Doc[] }> {
  const benches = new Map<string, Benchmark[]>();
  const docsMap = new Map<string, Doc>();
  if (!db || chips.length === 0) return { benches, docs: [] };

  const candByChip = chips.map((c) => ({ ...c, cands: chipLookupCandidates(c.name, c.part) }));
  const allKeys = [...new Set(candByChip.flatMap((x) => x.cands))];
  if (allKeys.length === 0) return { benches, docs: [] };

  const rowsByKeyPart = new Map<string, ChipBenchRow>();
  try {
    // SQLite bind 파라미터 상한 안전하게 60개씩 분할
    for (let i = 0; i < allKeys.length; i += 60) {
      const slice = allKeys.slice(i, i + 60);
      const placeholders = slice.map(() => "?").join(",");
      const res = await db
        .prepare(
          `SELECT chip_key, part, display_name, cores_info, gb6_single, gb6_multi, gb6_opencl, gb6_metal, gb6_vulkan, cinebench_r23_multi, timespy_graphics, blender_median, source_url, source_name FROM chip_benchmarks WHERE chip_key IN (${placeholders})`,
        )
        .bind(...slice)
        .all<ChipBenchRow>();
      for (const r of res.results ?? []) {
        rowsByKeyPart.set(`${r.chip_key}|${r.part}`, r);
      }
    }
  } catch {
    return { benches, docs: [] };
  }

  for (const item of candByChip) {
    let hit: ChipBenchRow | undefined;
    for (const cand of item.cands) {
      const r = rowsByKeyPart.get(`${cand}|${item.part}`);
      if (r) {
        hit = r;
        break;
      }
    }
    if (!hit) continue;
    const list = rowToBenchmarks(hit);
    if (list.length === 0) continue;
    const k = chipKey(item.name);
    const prev = benches.get(k) ?? [];
    for (const b of list) {
      if (!prev.some((x) => x.key === b.key && (b.key !== "other" || x.name === b.name))) prev.push(b);
    }
    benches.set(k, prev);
    if (hit.source_url && !docsMap.has(hit.source_url)) {
      docsMap.set(hit.source_url, { url: hit.source_url, title: hit.source_name || "Benchmark DB", text: "" });
    }
  }

  return { benches, docs: [...docsMap.values()] };
}

/** 신규 검증된 벤치마크를 D1 chip_benchmarks 에 자동 업서트 (다음 조회부터 0ms) */
export async function upsertBenchmarksToD1(
  db: D1Like | undefined,
  chips: Array<{ name: string; part: "cpu" | "gpu" }>,
  benches: Map<string, Benchmark[]>,
): Promise<void> {
  if (!db) return;
  const now = Date.now();
  for (const c of chips) {
    const k = chipKey(c.name);
    const list = benches.get(k);
    if (!list || list.length === 0) continue;
    const sc = list.find((b) => b.key === "gb6Single")?.value ?? null;
    const mc = list.find((b) => b.key === "gb6Multi")?.value ?? null;
    const gpuB = list.find((b) => b.key === "gb6Gpu");
    const ocl = gpuB && !/metal|vulkan/i.test(gpuB.name) ? gpuB.value : null;
    const mtl = gpuB && /metal/i.test(gpuB.name) ? gpuB.value : null;
    const vlk = gpuB && /vulkan/i.test(gpuB.name) ? gpuB.value : null;
    const cb23 = list.find((b) => b.key === "other" && /cinebench\s*r23/i.test(b.name))?.value ?? null;
    const ts = list.find((b) => b.key === "other" && /time\s*spy/i.test(b.name))?.value ?? null;
    const srcUrl = list[0]?.url ?? "";
    if (!sc && !mc && !ocl && !mtl && !vlk && !cb23 && !ts) continue;
    try {
      await db
        .prepare(
          `INSERT INTO chip_benchmarks (chip_key, part, display_name, gb6_single, gb6_multi, gb6_opencl, gb6_metal, gb6_vulkan, cinebench_r23_multi, timespy_graphics, source_url, source_name, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(chip_key, part) DO UPDATE SET
             gb6_single = COALESCE(excluded.gb6_single, chip_benchmarks.gb6_single),
             gb6_multi = COALESCE(excluded.gb6_multi, chip_benchmarks.gb6_multi),
             gb6_opencl = COALESCE(excluded.gb6_opencl, chip_benchmarks.gb6_opencl),
             gb6_metal = COALESCE(excluded.gb6_metal, chip_benchmarks.gb6_metal),
             gb6_vulkan = COALESCE(excluded.gb6_vulkan, chip_benchmarks.gb6_vulkan),
             cinebench_r23_multi = COALESCE(excluded.cinebench_r23_multi, chip_benchmarks.cinebench_r23_multi),
             timespy_graphics = COALESCE(excluded.timespy_graphics, chip_benchmarks.timespy_graphics),
             updated_at = excluded.updated_at`,
        )
        .bind(k, c.part, c.name, sc, mc, ocl, mtl, vlk, cb23, ts, srcUrl, "Live Verified Benchmark", now)
        .run();
    } catch {
      // D1 쓰기 실패는 응답을 막지 않는다
    }
  }
}

async function tavilyBenchSearch(apiKey: string, chip: { name: string; part: "cpu" | "gpu" }): Promise<Doc[]> {
  const q =
    chip.part === "cpu"
      ? `${chip.name} Geekbench 6 single-core multi-core Cinebench R23 benchmark score`
      : `${chip.name} Geekbench 6 OpenCL Metal Vulkan 3DMark Time Spy GPU benchmark score`;
  const r = await fetch(TAVILY_SEARCH, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      query: q,
      search_depth: "basic",
      include_raw_content: "text",
      exclude_domains: ["userbenchmark.com", "cpu-monkey.com"],
      max_results: 3,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) return [];
  const d = (await r.json()) as { results?: Array<{ url?: string; title?: string; content?: string; raw_content?: string | null }> };
  return (d.results ?? [])
    .filter((x) => typeof x.url === "string" && /^https?:\/\//.test(x.url))
    .map((x) => {
      const raw = x.raw_content ?? "";
      const body = raw.length > (x.content ?? "").length ? raw.slice(0, 6000) : x.content ?? "";
      return { url: x.url!, title: (x.title ?? "").slice(0, 200), text: `${x.content ?? ""}\n${body}` };
    });
}

function benchExtractPrompt(chips: Array<{ name: string; part: "cpu" | "gpu" }>, docs: Doc[]): string {
  const block = docs.map((d, i) => `=== DOC ${i + 1}\nURL: ${d.url}\nTITLE: ${d.title}\nTEXT:\n${d.text}`).join("\n\n");
  return `Extract benchmark scores for these chips from the documents:
${chips.map((c) => `- ${c.name} (${c.part.toUpperCase()})`).join("\n")}
Use ONLY numbers literally written in the documents for exactly that chip (not a similar model). Prefer Geekbench 6 (Single-Core, Multi-Core, GPU OpenCL/Vulkan/Metal); also include Cinebench R23 Multi-Core and 3DMark Time Spy Graphics if present. If a chip has no score in the documents, leave it out. Never use counts of results, ranks, prices or percentages as scores. Geekbench 5 is NOT Geekbench 6 (use key "other").
Return JSON {"benchmarks": [{"chip": "EXACT chip string from the list", "key": "gb6Single|gb6Multi|gb6Gpu|other", "name": "benchmark name", "api": "OpenCL|Vulkan|Metal (gb6Gpu only)", "value": 1234, "url": "URL of the document where the number is written"}]}

DOCUMENTS:
${block}`;
}

/**
 * 칩 목록에 대해:
 *  1) 1계층 D1 chip_benchmarks 0ms 결합
 *  2) 여전히 GB6 점수가 빈 칩(또는 force=true)만 Tavily 보강 검색 + Gemini 검증 추출 + D1 자동 적재
 */
export async function resolveChipBenchmarks(
  env: AppEnv,
  chips: Array<{ name: string; part: "cpu" | "gpu" }>,
  opts: { forceWeb?: boolean; maxWebChips?: number } = {},
): Promise<{ benches: Map<string, Benchmark[]>; docs: Doc[] }> {
  const deduped: Array<{ name: string; part: "cpu" | "gpu" }> = [];
  const seen = new Set<string>();
  for (const c of chips) {
    const id = `${c.part}:${chipKey(c.name)}`;
    if (!seen.has(id) && c.name.trim()) {
      seen.add(id);
      deduped.push({ name: c.name.trim(), part: c.part });
    }
  }
  if (deduped.length === 0) return { benches: new Map(), docs: [] };

  const d1 = await lookupD1Benchmarks(env.DB, deduped);
  const benches = new Map<string, Benchmark[]>(d1.benches);
  const docs: Doc[] = [...d1.docs];

  const needWeb = deduped
    .filter((c) => {
      if (opts.forceWeb) return true;
      const list = benches.get(chipKey(c.name)) ?? [];
      if (c.part === "cpu") return !list.some((b) => b.key === "gb6Single") || !list.some((b) => b.key === "gb6Multi");
      return !list.some((b) => b.key === "gb6Gpu");
    })
    .slice(0, opts.maxWebChips ?? 12);

  if (needWeb.length > 0 && env.TAVILY_API_KEY) {
    const perChip = await Promise.all(needWeb.map((c) => tavilyBenchSearch(env.TAVILY_API_KEY!, c).catch(() => [] as Doc[])));
    const BATCH = 6;
    for (let i = 0; i < needWeb.length; i += BATCH) {
      const subChips = needWeb.slice(i, i + BATCH);
      const subDocs = [...new Map(perChip.slice(i, i + BATCH).flat().map((d) => [d.url, d])).values()];
      if (subDocs.length === 0) continue;
      try {
        const out = (await geminiJson(env, benchExtractPrompt(subChips, subDocs), { timeoutMs: 45_000 })) as { benchmarks?: unknown };
        const extra = collectBenchmarks(Array.isArray(out?.benchmarks) ? out.benchmarks : [], subDocs);
        for (const [k, list] of extra) {
          const cur = benches.get(k) ?? [];
          for (const b of list) {
            if (!cur.some((x) => x.key === b.key && (b.key !== "other" || x.name.toLowerCase() === b.name.toLowerCase()))) cur.push(b);
          }
          benches.set(k, cur);
        }
        docs.push(...subDocs);
        await upsertBenchmarksToD1(env.DB, subChips, extra);
      } catch {
        // 이 묶음만 건너뛴다
      }
    }
  }

  return { benches, docs };
}

/** DeviceSpec 전체에 D1 0ms 결합 + 미등재 칩 보강을 수행한다 */
export async function attachBenchmarksToSpec(env: AppEnv, spec: DeviceSpec): Promise<{ spec: DeviceSpec; docs: Doc[] }> {
  const allChips: Array<{ name: string; part: "cpu" | "gpu" }> = [];
  for (const v of spec.variants) {
    for (const c of v.cpus) allChips.push({ name: c.name, part: "cpu" });
    for (const g of v.gpus) allChips.push({ name: g.name, part: "gpu" });
  }
  if (allChips.length === 0) return { spec, docs: [] };

  // 1) 0ms D1 우선 결합
  const d1 = await lookupD1Benchmarks(env.DB, allChips);
  let out = mergeBenchmarks(spec, d1.benches);
  const docs: Doc[] = [...d1.docs];

  // 2) 여전히 비어있는 신형 칩만 Tavily 보강 + D1 자동 적재
  const missing = missingBenchChips(out).slice(0, 12);
  if (missing.length > 0 && env.TAVILY_API_KEY) {
    const web = await resolveChipBenchmarks(env, missing, { forceWeb: true, maxWebChips: 12 });
    out = mergeBenchmarks(out, web.benches);
    docs.push(...web.docs);
  }
  return { spec: out, docs };
}
