// DELTA. 단일 범용 스펙 파이프라인 — 모든 기종·제조사·연식이 같은 흐름으로만 동작한다.
//   [D1 캐시] → 미스/refresh → [Tavily 병렬 검색: ① 사양·CTO 옵션·물리 제원 ② 벤치마크]
//   → [Gemini JSON 구조화] → 벤치 빈 칩만 [Tavily 보강 검색 1회 + Gemini 추출] → found:true 만 D1 저장

import { readCache, writeCache } from "./cache";
import type { AppEnv } from "./env";
import { geminiJson } from "./gemini";
import { addSources, buildSpec, collectBenchmarks, mergeBenchmarks, missingBenchChips, type Doc } from "./normalize";
import { NOT_FOUND_MESSAGE, STAGES, type SpecResponse } from "./types";

const TAVILY = "https://api.tavily.com/search";
const DOC_CHARS = 9000;
const MAX_ENRICH_CHIPS = 24;
const ENRICH_BATCH = 6;

interface TavilyResult {
  url?: string;
  title?: string;
  content?: string;
  raw_content?: string | null;
}

/** 긴 본문에서 검색어 토큰 주변만 남긴다 (벤치 표처럼 긴 페이지에서 해당 칩 행을 놓치지 않도록) */
export function focusText(text: string, terms: string[], max = DOC_CHARS): string {
  if (text.length <= max) return text;
  const low = text.toLowerCase();
  const toks = [...new Set(terms.flatMap((t) => t.toLowerCase().split(/[^\p{L}\p{N}-]+/u)).filter((t) => t.length >= 3 || /\d/.test(t)))];
  const windows: Array<[number, number]> = [];
  for (const t of toks) {
    let i = low.indexOf(t);
    let n = 0;
    while (i >= 0 && n < 6) {
      windows.push([Math.max(0, i - 700), Math.min(text.length, i + 900)]);
      i = low.indexOf(t, i + t.length);
      n++;
    }
  }
  if (windows.length === 0) return text.slice(0, max);
  windows.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const w of windows) {
    const last = merged[merged.length - 1];
    if (last && w[0] <= last[1]) last[1] = Math.max(last[1], w[1]);
    else merged.push([...w]);
  }
  let out = text.slice(0, 1200);
  for (const [s, e] of merged) {
    if (out.length >= max) break;
    out += "\n…\n" + text.slice(Math.max(s, 1200), e);
  }
  return out.slice(0, max);
}

export async function tavilySearch(
  apiKey: string,
  query: string,
  terms: string[],
  { maxResults = 7, depth = "advanced", chars = DOC_CHARS }: { maxResults?: number; depth?: "basic" | "advanced"; chars?: number } = {},
): Promise<Doc[]> {
  const r = await fetch(TAVILY, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ query, search_depth: depth, include_raw_content: "text", max_results: maxResults }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`Tavily ${r.status}`);
  const d = (await r.json()) as { results?: TavilyResult[] };
  return (d.results ?? [])
    .filter((x) => typeof x.url === "string" && /^https?:\/\//.test(x.url))
    .map((x) => {
      const raw = x.raw_content ?? "";
      const body = raw.length > (x.content ?? "").length ? raw : x.content ?? "";
      return { url: x.url!, title: (x.title ?? "").slice(0, 200), text: `${x.content ?? ""}\n${focusText(body, terms, chars)}` };
    });
}

function dedupeDocs(docs: Doc[]): Doc[] {
  const seen = new Set<string>();
  return docs.filter((d) => (seen.has(d.url) ? false : (seen.add(d.url), true)));
}

function docsBlock(docs: Doc[]): string {
  return docs.map((d, i) => `=== DOC ${i + 1}\nURL: ${d.url}\nTITLE: ${d.title}\nTEXT:\n${d.text}`).join("\n\n");
}

/** 사용자가 입력한 한국어·약칭 검색어를 웹 검색용 정식 영문 제품명으로 옮긴다 (존재 여부는 판단하지 않는다) */
async function canonicalName(env: AppEnv, query: string): Promise<string> {
  try {
    const out = (await geminiJson(
      env,
      `Rewrite this consumer-electronics search into the most likely official English product name for a web search (brand + model, keep every model number/suffix exactly; do not correct, upgrade or replace numbers; do not judge whether it exists). Search: ${JSON.stringify(query)}\nReturn JSON {"name": "..."}`,
      { timeoutMs: 15_000, maxOutputTokens: 200 },
    )) as { name?: unknown };
    const n = typeof out?.name === "string" ? out.name.trim() : "";
    return n && n.length <= 100 ? n : query;
  } catch {
    return query;
  }
}

const EXTRACT_RULES = `Use ONLY facts written in the documents. Never invent, estimate or recall numbers from memory.
Set "found": true only if the documents explicitly describe this exact, actually released product (or an officially announced one with published specs). If the model does not exist (for example a model number that was never released) or the documents only describe other models, return {"found": false}.
A different suffix is a different model (e.g. P16v ≠ P16s ≠ P16; a7C II ≠ a7C R). Different generations / release years / platforms (Intel vs AMD) of the SAME model are separate variants.
If the search names a product line plus a chip or generation (e.g. "Mac mini M5"), the product line is the model: include every configuration/chip of that line from the same and adjacent release years found in the documents, each chip tier as its own variant (e.g. "M5 Pro · 2026", "M6 · 2026"), with the one matching the search first.`;

function extractPrompt(query: string, name: string, docs: Doc[]): string {
  return `You turn web documents into a structured hardware spec sheet.
User search: ${JSON.stringify(query)} (interpreted as ${JSON.stringify(name)}).
${EXTRACT_RULES}

Return JSON:
{
 "found": true,
 "name": "official full product name in English",
 "brand": "manufacturer",
 "category": "laptop|desktop|phone|tablet|camera|audio|wearable|console|other",
 "evidenceUrls": ["URLs (copied exactly) of documents that explicitly describe this product"],
 "variants": [
  {
   "label": "short tab label for one generation / sub-model / release year, newest first, e.g. \\"Gen 2 · 2024\\", \\"M5 Pro · 2026\\", \\"2018\\"",
   "year": 2024,
   "cpus": [{"name": "full processor name selectable at launch, e.g. Intel Core i5-8250U, Apple M5 Pro 14-core", "detail": "짧은 한국어 사양 요약 only with numbers from the documents, e.g. 4코어 8스레드 · 최대 3.4GHz; never repeat the name or brand; omit if unknown"}],
   "gpus": [{"name": "e.g. Intel UHD Graphics 620, NVIDIA GeForce MX150", "kind": "integrated|discrete", "detail": "e.g. 2GB GDDR5 · 25W (numbers only; never repeat the name or say 내장/외장; omit if unknown)"}],
   "displays": [{"label": "e.g. 14형 FHD IPS 터치 300nits", "sizeInch": 14, "resolution": "1920x1080", "refreshHz": 60, "brightnessNits": 300}],
   "rams": [{"label": "8GB DDR4", "gb": 8}] (one entry per selectable capacity; only a maximum if that is all the documents give),
   "storages": [{"label": "256GB SSD", "gb": 256}],
   "batteries": [{"label": "24Wh + 72Wh", "wh": 96}],
   "physical": {"weightG": 0, "thicknessMm": 0, "batteryWh": 0, "batteryMah": 0, "displayInch": 0, "brightnessNits": 0, "refreshHz": 0, "sensorMp": 0, "burstFps": 0, "videoK": 0, "driverMm": 0, "batteryHours": 0},
   "specGroups": [{"title": "한국어 그룹명 (디스플레이 · 프로세서 · 그래픽 · 메모리·저장공간 · 포트·연결 · 배터리·전원 · 크기·무게 · 카메라 · 오디오 · 기타)", "rows": [{"label": "쉬운 한국어 항목명", "value": "값 (단위 포함, 문서 표기 그대로)"}]}]
  }
 ],
 "benchmarks": [{"chip": "EXACTLY the same string as one cpus[].name or gpus[].name", "key": "gb6Single|gb6Multi|gb6Gpu|other", "name": "e.g. Geekbench 6 Single-Core, Geekbench 6 OpenCL, PassMark CPU Mark, Cinebench R23 Multi-Core, 3DMark Time Spy", "api": "OpenCL|Vulkan|Metal (gb6Gpu only)", "value": 1234, "url": "URL of the document where this exact number is written"}]
}
Rules:
- cpus / gpus / displays / rams / storages / batteries: every option that buyers could choose at launch for that variant, as stated in the documents (laptops/PCs: processors and integrated/discrete graphics separately). Phones/tablets: the SoC in cpus and its GPU in gpus. Cameras, audio and other devices without CPU/GPU options: empty arrays.
- physical: only fields stated in the documents for the base configuration; omit unknown fields (do not write 0).
- specGroups: a thorough detail sheet (aim for 20-40 rows in total) covering processor, graphics, memory/storage, display, every port, wireless, camera, audio, keyboard/input, battery & charger, size & weight, OS, materials, etc. — whatever the documents state. Values concise, no sentences.
- benchmarks: Geekbench 6 first (single, multi, GPU OpenCL/Vulkan/Metal), then other public benchmarks (PassMark, Cinebench, 3DMark…). Only numbers literally present in the documents. Never put a score under a chip it was not measured on. Never use counts of results/entries, ranks or percentages as scores. Geekbench 5 is NOT Geekbench 6 (use key "other" with its own name).

DOCUMENTS:
${docsBlock(docs)}`;
}

function benchPrompt(chips: Array<{ name: string; part: "cpu" | "gpu" }>, docs: Doc[]): string {
  return `Extract benchmark scores for these chips from the documents:
${chips.map((c) => `- ${c.name} (${c.part.toUpperCase()})`).join("\n")}
Use ONLY numbers literally written in the documents for exactly that chip (not a similar model). Prefer Geekbench 6 (Single-Core, Multi-Core, GPU OpenCL/Vulkan/Metal); also include PassMark, Cinebench, 3DMark if present. If a chip has no score in the documents, leave it out. Never use counts of results/entries, ranks, prices or percentages as scores. Geekbench 5 is NOT Geekbench 6 (use key "other" and name it "Geekbench 5 …").
Return JSON {"benchmarks": [{"chip": "EXACT chip string from the list", "key": "gb6Single|gb6Multi|gb6Gpu|other", "name": "benchmark name", "api": "OpenCL|Vulkan|Metal (gb6Gpu only)", "value": 1234, "url": "URL of the document where the number is written"}]}

DOCUMENTS:
${docsBlock(docs)}`;
}

export type StageFn = (stage: number, label: string) => void;

export async function resolveSpec(env: AppEnv, query: string, opts: { refresh?: boolean; onStage?: StageFn } = {}): Promise<SpecResponse> {
  const stage = (i: number) => opts.onStage?.(i, STAGES[i - 1]);
  const q = query.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!q) return { found: false, message: NOT_FOUND_MESSAGE };

  stage(1);
  if (!opts.refresh) {
    const hit = await readCache(env.DB, q);
    if (hit) return { found: true, spec: hit, cached: true };
  }
  if (!env.TAVILY_API_KEY) throw new Error("TAVILY_API_KEY 없음");

  stage(2);
  const name = await canonicalName(env, q);
  const terms = [q, name];
  const [specDocs, benchDocs] = await Promise.all([
    tavilySearch(env.TAVILY_API_KEY, `${name} full specifications all generations lineup configurable processor graphics display RAM storage battery options weight ports release year`, terms).catch(() => [] as Doc[]),
    tavilySearch(env.TAVILY_API_KEY, `${name} CPU GPU benchmark Geekbench 6 single-core multi-core OpenCL score`, terms).catch(() => [] as Doc[]),
  ]);
  const docs = dedupeDocs([...specDocs, ...benchDocs]);
  if (docs.length === 0) return { found: false, message: NOT_FOUND_MESSAGE };

  stage(3);
  const raw = await geminiJson(env, extractPrompt(q, name, docs));
  let spec = buildSpec(raw, docs, q);
  if (!spec) return { found: false, message: NOT_FOUND_MESSAGE };

  const missing = missingBenchChips(spec).slice(0, MAX_ENRICH_CHIPS);
  if (missing.length > 0) {
    stage(4);
    // 칩마다 1회 검색 → 6개씩 묶어 병렬로 추출 (한 번에 너무 큰 입력을 보내 통째로 실패하지 않도록)
    const perChip = await Promise.all(
      missing.map((c) =>
        tavilySearch(
          env.TAVILY_API_KEY!,
          c.part === "cpu" ? `${c.name} Geekbench 6 single-core multi-core score benchmark` : `${c.name} Geekbench 6 OpenCL Vulkan GPU score benchmark`,
          [c.name],
          { maxResults: 3, depth: "basic", chars: 5000 },
        ).catch(() => [] as Doc[]),
      ),
    );
    const batches: Array<{ chips: typeof missing; docs: Doc[] }> = [];
    for (let i = 0; i < missing.length; i += ENRICH_BATCH) {
      const docs = dedupeDocs(perChip.slice(i, i + ENRICH_BATCH).flat());
      if (docs.length > 0) batches.push({ chips: missing.slice(i, i + ENRICH_BATCH), docs });
    }
    const results = await Promise.all(
      batches.map(async (b) => {
        try {
          const out = (await geminiJson(env, benchPrompt(b.chips, b.docs), { timeoutMs: 60_000 })) as { benchmarks?: unknown };
          return { docs: b.docs, extra: collectBenchmarks(Array.isArray(out?.benchmarks) ? out.benchmarks : [], b.docs) };
        } catch {
          return null; // 이 묶음만 건너뛴다
        }
      }),
    );
    for (const r of results) if (r) spec = addSources(mergeBenchmarks(spec, r.extra), r.docs);
  }

  stage(5);
  await writeCache(env.DB, q, spec);
  return { found: true, spec, cached: false };
}
