// DELTA. 3계층 해외 DB 통합 스펙 파이프라인
//   [1단계] D1 캐시 확인 + 2계층 계보 분기(alias_dictionary + Wikipedia action=parse)
//   [2단계] 3계층 카테고리별 황금 도메인 매트릭스 병렬 수집 + 원문 추출(PDF/Tavily extract/직접 HTTP 200)
//   [3단계] Gemini 정밀 CTO 사양 구조화(노이즈 제거 · 출처 배지)
//   [4단계] 1계층 D1 chip_benchmarks 0ms 우선 결합 + 미등재 칩만 Tavily 보강 후 D1 자동 적재
//   [5단계] found:true 만 D1 device_cache 저장

import { attachBenchmarksToSpec } from "./bench";
import { readCache, writeCache } from "./cache";
import type { AppEnv } from "./env";
import { geminiJson } from "./gemini";
import { parseKreamQuery } from "./kream";
import { resolveLineage, type SourceCategory } from "./lineage";
import { addSources, buildSpec, cleanNoise, expandRamOptions, type Doc } from "./normalize";
import { NOT_FOUND_MESSAGE, STAGES, type SpecResponse } from "./types";

const TAVILY_SEARCH = "https://api.tavily.com/search";
const TAVILY_EXTRACT = "https://api.tavily.com/extract";
const UA_BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DOC_CHARS = 15_000;

/** 3계층 스펙 수집에서 완전 배제할 오염·실패 도메인 */
export const EXCLUDED_SPEC_DOMAINS = [
  "browser.geekbench.com",
  "geekbench.com",
  "cpu-monkey.com",
  "userbenchmark.com",
  "rtings.com",
];

/** URL 단위로 실패·오염 경로를 차단한다 */
export function isBlockedSpecUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    const p = u.pathname.toLowerCase();
    if (EXCLUDED_SPEC_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`))) return true;
    // TechPowerUp: GPU 스펙은 추출 실패, CPU 스펙(/cpu-specs/)만 허용
    if ((h === "techpowerup.com" || h.endsWith(".techpowerup.com")) && !p.startsWith("/cpu-specs")) return true;
    // DPReview: /specifications 서브경로는 extract 실패 → /products/... 와 /reviews/... 만 허용
    if ((h === "dpreview.com" || h.endsWith(".dpreview.com")) && p.endsWith("/specifications")) return true;
    // PSREF: HTML Detail/Product 는 빈 SPA 껍데기 → /syspool/Sys/PDF/ 만 허용
    if (h === "psref.lenovo.com" && !p.includes("/syspool/sys/pdf/") && !p.endsWith(".pdf")) return true;
    return false;
  } catch {
    return true;
  }
}

/** 긴 본문에서 검색어 토큰 주변만 남긴다 */
export function focusText(text: string, terms: string[], max = DOC_CHARS): string {
  if (text.length <= max) return text;
  const low = text.toLowerCase();
  const toks = [...new Set(terms.flatMap((t) => t.toLowerCase().split(/[^\p{L}\p{N}-]+/u)).filter((t) => t.length >= 3 || /\d/.test(t)))];
  const windows: Array<[number, number]> = [];
  for (const t of toks) {
    let i = low.indexOf(t);
    let n = 0;
    while (i >= 0 && n < 8) {
      windows.push([Math.max(0, i - 900), Math.min(text.length, i + 1200)]);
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
  const headLen = Math.min(3000, Math.floor(max * 0.3));
  let out = text.slice(0, headLen);
  for (const [s, e] of merged) {
    if (out.length >= max) break;
    if (e <= headLen) continue;
    out += "\n…\n" + text.slice(Math.max(s, headLen), e);
  }
  return out.slice(0, max);
}

interface TavilyResult {
  url?: string;
  title?: string;
  content?: string;
  raw_content?: string | null;
}

export async function tavilySearch(
  apiKey: string,
  query: string,
  terms: string[],
  opts: {
    includeDomains?: string[];
    excludeDomains?: string[];
    maxResults?: number;
    depth?: "basic" | "advanced";
    chars?: number;
  } = {},
): Promise<Doc[]> {
  const body: Record<string, unknown> = {
    query,
    search_depth: opts.depth ?? "advanced",
    include_raw_content: "text",
    max_results: opts.maxResults ?? 5,
  };
  if (opts.includeDomains?.length) body.include_domains = opts.includeDomains;
  body.exclude_domains = [...new Set([...EXCLUDED_SPEC_DOMAINS, ...(opts.excludeDomains ?? [])])];

  const r = await fetch(TAVILY_SEARCH, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  });
  if (!r.ok) return [];
  const d = (await r.json()) as { results?: TavilyResult[] };
  const chars = opts.chars ?? DOC_CHARS;
  return (d.results ?? [])
    .filter((x) => typeof x.url === "string" && /^https?:\/\//.test(x.url) && !isBlockedSpecUrl(x.url))
    .map((x) => {
      const raw = cleanNoise(x.raw_content ?? "");
      const snip = cleanNoise(x.content ?? "");
      const main = raw.length > snip.length ? raw : snip;
      return {
        url: x.url!,
        title: cleanNoise(x.title ?? "").slice(0, 200),
        text: raw.length > 0 ? focusText(raw, terms, chars) : `${snip}\n${focusText(main, terms, chars)}`,
      };
    });
}

async function tavilyExtract(apiKey: string, urls: string[], terms: string[], chars = 18_000): Promise<Doc[]> {
  const cleanUrls = [...new Set(urls.filter((u) => !isBlockedSpecUrl(u)))].slice(0, 5);
  if (cleanUrls.length === 0) return [];
  try {
    const r = await fetch(TAVILY_EXTRACT, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ urls: cleanUrls, extract_depth: "advanced", format: "text" }),
      signal: AbortSignal.timeout(35_000),
    });
    if (!r.ok) return [];
    const d = (await r.json()) as { results?: Array<{ url?: string; raw_content?: string }> };
    return (d.results ?? [])
      .filter((x) => x.url && x.raw_content && x.raw_content.length > 350)
      .map((x) => ({
        url: x.url!,
        title: x.url!.split("/").pop()?.replace(/[_-]+/g, " ") || new URL(x.url!).hostname,
        text: focusText(cleanNoise(x.raw_content!), terms, chars),
      }));
  } catch {
    return [];
  }
}

/** HTML → 표 구조 보존 텍스트 변환 (직접 HTTP 200 통과 도메인 전용: everymac, gsmarena, notebookcheck, laptopmedia, cameradecision) */
function htmlToStructuredText(html: string): string {
  const titleM = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleM ? titleM[1].replace(/\s+/g, " ").trim() : "";
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(?:tr|p|div|li|h[1-6]|br|section|article)\b[^>]*>/gi, "\n")
    .replace(/<(?:td|th)\b[^>]*>/gi, " | ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ |]*\n+/g, "\n")
    .trim();
  return cleanNoise(title ? `${title}\n${body}` : body);
}

async function directHttpDoc(url: string, terms: string[], chars = 16_000): Promise<Doc | null> {
  if (isBlockedSpecUrl(url)) return null;
  try {
    const r = await fetch(url, {
      headers: { "user-agent": UA_BROWSER, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) return null;
    const ctype = r.headers.get("content-type") ?? "";
    if (!ctype.includes("text/html")) return null;
    const html = await r.text();
    if (html.length < 3000) return null;
    const titleM = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = cleanNoise(titleM ? titleM[1] : new URL(url).hostname).slice(0, 200);
    const txt = htmlToStructuredText(html);
    if (txt.length < 400) return null;
    return { url, title, text: focusText(txt, terms, chars) };
  } catch {
    return null;
  }
}

function dedupeDocs(docs: Doc[]): Doc[] {
  const byUrl = new Map<string, Doc>();
  for (const d of docs) {
    if (!d.url || isBlockedSpecUrl(d.url)) continue;
    const prev = byUrl.get(d.url);
    if (!prev || d.text.length > prev.text.length) byUrl.set(d.url, d);
  }
  return [...byUrl.values()];
}

/** 3계층 카테고리별 황금 도메인 매트릭스 병렬 수집 + 원문 추출 */
async function collectGoldenDocs(apiKey: string, model: string, category: SourceCategory, terms: string[], wikiDocs: Doc[]): Promise<Doc[]> {
  const collected: Doc[] = [...wikiDocs];

  if (category === "lenovo_laptop") {
    const hasSpecificGen = /\b(gen\s*\d+|20\d\d|[txpwl]\d{3})\b/i.test(model);
    const hasVendor = /\b(intel|amd|ryzen|core|snapdragon)\b/i.test(model);
    const platHint = hasVendor ? "" : "Intel AMD ";
    const [psrefLatest, psrefBase, hwDocs] = await Promise.all([
      !hasSpecificGen
        ? tavilySearch(apiKey, `${model} ${platHint}Gen 13 Gen 12 Gen 5 Gen 3 Gen 2 2025 2026 Platform Specifications PDF`, terms, {
            includeDomains: ["psref.lenovo.com"],
            maxResults: 4,
            chars: 22_000,
          })
        : Promise.resolve([] as Doc[]),
      // Intel · AMD 플랫폼 PSREF 를 따로 찾아 양쪽 CPU 옵션을 모두 확보한다
      hasVendor
        ? tavilySearch(apiKey, `${model} Platform Specifications Spec PDF`, terms, { includeDomains: ["psref.lenovo.com"], maxResults: 4, chars: 20_000 })
        : Promise.all(
            ["Intel", "AMD"].map((plat) =>
              tavilySearch(apiKey, `${model} ${plat} Platform Specifications Spec PDF`, terms, { includeDomains: ["psref.lenovo.com"], maxResults: 3, chars: 18_000 }),
            ),
          ).then((x) => x.flat()),
      tavilySearch(apiKey, `${model} ${platHint}${hasSpecificGen ? "" : "2025 2026 "}review specifications display nits weight battery ports`, terms, {
        includeDomains: ["notebookcheck.net", "laptopmedia.com"],
        maxResults: 4,
        chars: 14_000,
      }),
    ]);
    const psrefDocs = [...psrefLatest, ...psrefBase];
    collected.push(...psrefDocs, ...hwDocs);

    // PSREF PDF 원문이 짧으면 Tavily extract(advanced)로 보강, Notebookcheck/LaptopMedia 짧은 리뷰는 직접 HTTP 200 보강
    const shortPdfs = psrefDocs.filter((d) => /\.pdf$/i.test(d.url) && d.text.length < 8000).map((d) => d.url);
    const shortHw = hwDocs.filter((d) => d.text.length < 4000).slice(0, 2).map((d) => d.url);
    const [extPdfs, extHw] = await Promise.all([
      shortPdfs.length ? tavilyExtract(apiKey, shortPdfs.slice(0, 3), terms, 22_000) : Promise.resolve([]),
      Promise.all(shortHw.map((u) => directHttpDoc(u, terms, 14_000))),
    ]);
    collected.push(...extPdfs, ...extHw.filter((x): x is Doc => !!x));
  } else if (category === "windows_laptop") {
    const hasVendor = /\b(intel|amd|ryzen|core|snapdragon)\b/i.test(model);
    const platHint = hasVendor ? "" : "Intel AMD ";
    const [hwDocs, pdfDocs, amdDocs] = await Promise.all([
      tavilySearch(apiKey, `${model} ${platHint}review full specifications processor graphics display nits battery weight ports`, terms, {
        includeDomains: ["notebookcheck.net", "laptopmedia.com"],
        maxResults: 5,
        chars: 14_000,
      }),
      tavilySearch(apiKey, `${model} ${platHint}official datasheet specifications pdf processor display brightness weight`, terms, {
        maxResults: 4,
        chars: 14_000,
      }),
      // Intel 리뷰에 묻히기 쉬운 AMD 플랫폼 CPU 옵션을 별도로 확보
      hasVendor
        ? Promise.resolve([] as Doc[])
        : tavilySearch(apiKey, `${model} AMD Ryzen processor options specifications`, terms, {
            includeDomains: ["notebookcheck.net", "laptopmedia.com"],
            maxResults: 3,
            chars: 10_000,
          }),
    ]);
    collected.push(...hwDocs, ...pdfDocs, ...amdDocs);
    const shortPdfs = pdfDocs.filter((d) => /\.pdf$/i.test(d.url) && d.text.length < 5000).slice(0, 2).map((d) => d.url);
    if (shortPdfs.length) collected.push(...(await tavilyExtract(apiKey, shortPdfs, terms, 18_000)));
  } else if (category === "apple_mac") {
    const [emDocs, nbcDocs] = await Promise.all([
      tavilySearch(apiKey, `${model} specs differences Apple Silicon cores unified memory RAM storage ports`, terms, {
        includeDomains: ["everymac.com"],
        maxResults: 5,
        chars: 18_000,
      }),
      tavilySearch(apiKey, `${model} review specifications ports weight memory`, terms, {
        includeDomains: ["notebookcheck.net"],
        maxResults: 4,
        chars: 14_000,
      }),
    ]);
    collected.push(...emDocs, ...nbcDocs);

    // EveryMac 비교 페이지 본문에서 개별 스펙 페이지 링크 발견 시 직접 HTTP 200 병렬 추출 (칩·코어·RAM 완전 분리)
    const specLinks = new Set<string>();
    for (const d of emDocs) {
      for (const m of d.text.matchAll(/https:\/\/everymac\.com\/systems\/apple\/[^\s)"'<>]+specs\.html/gi)) {
        specLinks.add(m[0]);
      }
      if (d.url.includes("/specs/") && d.text.length < 8000) specLinks.add(d.url);
    }
    if (specLinks.size > 0) {
      const extraEm = await Promise.all([...specLinks].slice(0, 3).map((u) => directHttpDoc(u, terms, 16_000)));
      collected.push(...extraEm.filter((x): x is Doc => !!x));
    }
  } else if (category === "apple_mobile" || category === "mobile") {
    const [gsmDocs, nbcDocs, emDocs] = await Promise.all([
      tavilySearch(apiKey, `${model} full specifications`, terms, {
        includeDomains: ["gsmarena.com"],
        maxResults: 4,
        chars: 16_000,
      }),
      tavilySearch(apiKey, `${model} review specifications display brightness battery weight`, terms, {
        includeDomains: ["notebookcheck.net"],
        maxResults: 3,
        chars: 14_000,
      }),
      category === "apple_mobile"
        ? tavilySearch(apiKey, `${model} specs memory storage`, terms, { includeDomains: ["everymac.com"], maxResults: 3, chars: 14_000 })
        : Promise.resolve([]),
    ]);
    collected.push(...gsmDocs, ...nbcDocs, ...emDocs);

    const primaryGsm = gsmDocs.find((d) => /gsmarena\.com\/[^/]+-\d+\.php$/i.test(d.url));
    if (primaryGsm && primaryGsm.text.length < 6000) {
      const direct = await directHttpDoc(primaryGsm.url, terms, 16_000);
      if (direct) collected.push(direct);
    }
  } else if (category === "camera") {
    const [dprDocs, cdDocs, genDocs] = await Promise.all([
      tavilySearch(apiKey, `${model} specifications review sensor megapixels fps battery weight`, terms, {
        includeDomains: ["dpreview.com"],
        maxResults: 4,
        chars: 18_000,
      }),
      tavilySearch(apiKey, `${model} review specs`, terms, {
        includeDomains: ["cameradecision.com"],
        maxResults: 3,
        chars: 4000,
      }),
      tavilySearch(apiKey, `${model} official full specifications megapixels continuous shooting battery weight`, terms, {
        maxResults: 3,
        chars: 12_000,
      }),
    ]);
    collected.push(...dprDocs, ...genDocs);

    // DPReview(직접 403 → Tavily extract) + CameraDecision(Tavily 차단 → 직접 HTTP 200) 교차 보강
    const dprUrls = dprDocs
      .filter((d) => /dpreview\.com\/(products|reviews)\//i.test(d.url) && d.text.length < 8000)
      .slice(0, 2)
      .map((d) => d.url);
    const cdUrls = cdDocs
      .filter((d) => /cameradecision\.com\/(review|compare)\//i.test(d.url))
      .slice(0, 2)
      .map((d) => d.url);
    // CameraDecision 은 /review/<Slug> 직접 시도
    const [extDpr, directCd] = await Promise.all([
      dprUrls.length ? tavilyExtract(apiKey, dprUrls, terms, 18_000) : Promise.resolve([]),
      Promise.all(cdUrls.map((u) => directHttpDoc(u, terms, 14_000))),
    ]);
    collected.push(...extDpr, ...directCd.filter((x): x is Doc => !!x));
  } else if (category === "display") {
    const [dsDocs, nbcDocs] = await Promise.all([
      tavilySearch(apiKey, `${model} specifications panel resolution refresh rate brightness`, terms, {
        includeDomains: ["displayspecifications.com"],
        maxResults: 4,
        chars: 18_000,
      }),
      tavilySearch(apiKey, `${model} review specifications brightness contrast`, terms, {
        includeDomains: ["notebookcheck.net"],
        maxResults: 3,
        chars: 14_000,
      }),
    ]);
    collected.push(...dsDocs, ...nbcDocs);
    const dsUrls = dsDocs.filter((d) => /displayspecifications\.com\/en\/model\//i.test(d.url) && d.text.length < 8000).slice(0, 2).map((d) => d.url);
    if (dsUrls.length) collected.push(...(await tavilyExtract(apiKey, dsUrls, terms, 20_000)));
  } else {
    const isDiscreteGpu = /\b(rtx\s*\d{3,4}|gtx\s*\d{3,4}|radeon\s*rx|geforce)\b/i.test(model);
    const [genDocs, refDocs] = await Promise.all([
      tavilySearch(
        apiKey,
        isDiscreteGpu
          ? `${model} official specifications CUDA cores VRAM GDDR7 TDP boost clock dimensions`
          : `${model} official full specifications weight dimensions battery features`,
        terms,
        { maxResults: 5, chars: 14_000 },
      ),
      tavilySearch(apiKey, `${model} ${isDiscreteGpu ? "GPU benchmarks specs" : "specs review"}`, terms, {
        includeDomains: isDiscreteGpu
          ? ["nvidia.com", "amd.com", "notebookcheck.net", "videocardz.net"]
          : ["notebookcheck.net", "gsmarena.com", "danawa.com", "techpowerup.com"],
        maxResults: 4,
        chars: 14_000,
      }),
    ]);
    collected.push(...genDocs, ...refDocs);
    const tpuCpu = refDocs.filter((d) => /techpowerup\.com\/cpu-specs\//i.test(d.url) && d.text.length < 1500).slice(0, 2).map((d) => d.url);
    if (tpuCpu.length) collected.push(...(await tavilyExtract(apiKey, tpuCpu, terms, 8000)));
  }

  // 안전 폴백: 특화 도메인 히트가 부족하면 일반 웹 검색 1회 추가
  const nonWiki = collected.filter((d) => !d.url.includes("wikipedia.org"));
  if (nonWiki.length < 2) {
    const fallback = await tavilySearch(apiKey, `${model} full specifications release year options`, terms, { maxResults: 5, chars: 12_000 });
    collected.push(...fallback);
  }

  // 문서 수와 총 크기를 Gemini 컨텍스트에 맞게 정제 (상위 10개, 총 ~90KB 이내)
  const deduped = dedupeDocs(collected);
  deduped.sort((a, b) => {
    const score = (u: string) => {
      if (u.includes("psref.lenovo.com") && u.toLowerCase().endsWith(".pdf")) return 100;
      if (u.includes("everymac.com")) return 95;
      if (u.includes("gsmarena.com")) return 95;
      if (u.includes("dpreview.com/products") || u.includes("displayspecifications.com/en/model")) return 95;
      if (u.includes("notebookcheck.net")) return 85;
      if (u.includes("dpreview.com/reviews") || u.includes("laptopmedia.com/review")) return 80;
      if (u.includes("cameradecision.com")) return 75;
      if (u.includes("wikipedia.org")) return 65;
      return 50;
    };
    return score(b.url) - score(a.url) || b.text.length - a.text.length;
  });
  return deduped.slice(0, 10);
}

function docsBlock(docs: Doc[]): string {
  return docs.map((d, i) => `=== DOC ${i + 1}\nURL: ${d.url}\nTITLE: ${d.title}\nTEXT:\n${d.text}`).join("\n\n");
}

const EXTRACT_RULES = `Use ONLY facts explicitly written in the documents. Never invent, estimate or recall specs from memory.
Set "found": true ONLY if the documents explicitly describe this exact, actually released or officially announced product with published specs. If the model does not exist (e.g., an unreleased future model number like iPhone 99) or the documents only describe different models, return {"found": false}.
NEVER produce a generic "... Series" sheet — focus strictly on the resolved concrete model.
A different suffix is a different model (e.g., T480 ≠ T480s; P16v ≠ P16s ≠ P16; a7C II ≠ a7C R). Different generations / release years / chip tiers of the SAME model are separate variants.
Windows laptops sold with BOTH Intel and AMD platforms in the same generation (e.g., ThinkPad T14 Gen 5 Intel / AMD): MERGE both platforms into ONE variant for that generation, listing every Intel AND every AMD CPU in cpus[] and each platform's integrated GPU in gpus[]. Never drop one platform.
If the search names a product line plus a chip/generation (e.g., "Mac mini M5"), include every chip tier from the same and adjacent release years found in the documents as separate variants (e.g., "M5 Pro · 2026", "M6 · 2026"), keeping each chip's exact CPU/GPU core counts and RAM options strictly separated per variant, with the variant matching the search first.`;

function extractPrompt(query: string, resolvedModel: string, docs: Doc[]): string {
  return `You turn verified hardware documents (official PSREF PDFs, EveryMac, GSMArena, DPReview, DisplaySpecifications, Notebookcheck, Wikipedia) into a structured hardware spec sheet.
User search: ${JSON.stringify(query)} (resolved model: ${JSON.stringify(resolvedModel)}).
${EXTRACT_RULES}

Return JSON:
{
 "found": true,
 "name": "official full concrete product name in English without (R)/(TM)/®/™ noise",
 "brand": "manufacturer",
 "category": "laptop|desktop|phone|tablet|camera|audio|wearable|console|other",
 "evidenceUrls": ["URLs (copied exactly) of documents that explicitly describe this product"],
 "variants": [
  {
   "label": "short tab label for one generation / chip tier / year, newest or query-matched first, e.g. \\"Gen 13 · 2025\\", \\"Gen 2 · 2024\\", \\"M5 Pro · 2026\\", \\"M6 · 2026\\", \\"2018\\"",
   "year": 2024,
   "cpus": [{"name": "ALL factory-configurable processor names cleanly without ®/™, e.g. Intel Core i5-8250U, Intel Core Ultra 7 258V, Apple M5 Pro 18-core", "detail": "짧은 한국어 핵심 수치만 (예: 16코어 22스레드 · 최대 4.8GHz); omit if unknown"}],
   "gpus": [{"name": "ALL factory graphics options INCLUDING integrated GPU first then every discrete GPU, e.g. Intel Arc Graphics 140V, Intel UHD Graphics 620, NVIDIA GeForce MX150, NVIDIA RTX 2000 Ada, Apple M5 Pro 20-core GPU", "kind": "integrated|discrete", "detail": "숫자 중심 요약 (예: 8GB GDDR6 · 35W); omit if unknown"}],
   "displays": [{"label": "ALL display panel options with size, panel type, resolution, brightness nits, refresh Hz (예: 14형 2.8K OLED 500nits 120Hz)", "sizeInch": 14, "resolution": "2880x1800", "refreshHz": 120, "brightnessNits": 500}],
   "rams": [{"label": "every selectable RAM option for THIS variant only, one entry per capacity with its type (e.g. 16GB DDR5, 32GB DDR5); never a single \"Up to\" line when the capacities are listed (예: 24GB 통합 메모리, 48GB 통합 메모리, 64GB 통합 메모리)", "gb": 24}],
   "storages": [{"label": "every selectable storage option (예: 256GB SSD, 512GB SSD, 1TB SSD)", "gb": 256}],
   "batteries": [{"label": "list EACH battery option or dual-battery combination as its OWN separate array entry — never merge multiple capacities into one string (e.g. separate items for 24Wh+24Wh (48Wh), 24Wh+48Wh (72Wh), 24Wh+72Wh (96Wh))", "wh": 96, "mah": 5000}],
   "physical": {"weightG": 0, "thicknessMm": 0, "batteryWh": 0, "batteryMah": 0, "displayInch": 0, "brightnessNits": 0, "refreshHz": 0, "sensorMp": 0, "burstFps": 0, "videoK": 0, "driverMm": 0, "batteryHours": 0},
   "specGroups": []
  }
 ],
 "benchmarks": [{"chip": "EXACTLY the same string as one cpus[].name or gpus[].name", "key": "gb6Single|gb6Multi|gb6Gpu|other", "name": "e.g. Geekbench 6 Single-Core, Geekbench 6 OpenCL, Cinebench R23 Multi-Core", "api": "OpenCL|Vulkan|Metal (gb6Gpu only)", "value": 1234, "url": "URL of the document where this exact number is written"}]
}
Critical completeness rules:
- Extract EVERY factory CTO option present in the documents:
  * Laptops/workstations: EVERY CPU option (e.g., all 7 CPUs on T480, all Lunar Lake/Arrow Lake CPUs on X1 Carbon Gen 13, all Core Ultra H CPUs on P16v Gen 2, and both Intel Core Ultra AND AMD Ryzen PRO CPUs on T14 Gen 5), ALWAYS include the integrated GPU (e.g. Intel Arc Graphics 140V, AMD Radeon 780M, Intel UHD Graphics 620) PLUS every discrete GPU (MX150, RTX 500/1000/2000/3000 Ada), EVERY display panel with brightnessNits & refreshHz, EVERY battery option (including 24Wh+24Wh / 24Wh+48Wh / 24Wh+72Wh dual batteries), RAM, storage and starting weightG.
  * Apple Silicon (Mac mini, MacBook): Separate each chip tier (e.g. M6 vs M5 Pro) into its own variant, with exact CPU core configs (e.g. Apple M5 Pro 15-core, Apple M5 Pro 18-core; Apple M6 12-core) in cpus[], exact GPU core configs (e.g. Apple M5 Pro 16-core GPU, Apple M5 Pro 20-core GPU; Apple M6 12-core GPU) in gpus[], and ONLY the RAM capacities available for that specific chip in rams[]!
  * Phones/tablets: Put SoC in cpus[] and its integrated GPU (e.g. Qualcomm Adreno 830) in gpus[], every RAM/storage combination in rams[]/storages[], peak brightnessNits, batteryMah, weightG.
  * Cameras: Leave cpus[] and gpus[] empty; fill physical.sensorMp, physical.burstFps, physical.weightG, physical.videoK.
- Strip all (R), (TM), ®, ™ noise from every string.
- physical: omit unknown fields (never write 0).
- Priority order: (1) correct generation split, (2) the COMPLETE CPU/GPU option list per generation, (3) the core numbers weightG, batteryWh/batteryMah, brightnessNits. Do NOT spend output on long spec tables — leave specGroups as an empty array.
- benchmarks: only numbers literally written in the documents (our Layer-1 D1 benchmark DB will automatically attach official Geekbench 6 / Cinebench / Time Spy scores for every chip afterwards).

DOCUMENTS:
${docsBlock(docs)}`;
}

export type StageFn = (stage: number, label: string) => void;

export async function resolveSpec(env: AppEnv, query: string, opts: { refresh?: boolean; onStage?: StageFn } = {}): Promise<SpecResponse> {
  const stage = (i: number) => opts.onStage?.(i, STAGES[i - 1]);
  const rawQ = query.replace(/\s+/g, " ").trim().slice(0, 140);
  if (!rawQ) return { found: false, message: NOT_FOUND_MESSAGE };

  // KREAM 상품명(리퍼 등급·색상·용량 포함) 입력 시 정규 기기명으로 캐시 공유 및 검색 정확도 향상
  const parsed = parseKreamQuery(rawQ);
  const q = parsed.cleanQuery || rawQ;

  stage(1);
  if (!opts.refresh) {
    const hit = await readCache(env.DB, q);
    if (hit) return { found: true, spec: { ...expandRamOptions(hit), query: rawQ }, cached: true };
  }
  if (!env.TAVILY_API_KEY) throw new Error("TAVILY_API_KEY 없음");

  // 2계층 계보 분기 (alias_dictionary + Wikipedia action=parse)
  const lineage = await resolveLineage(env, q);
  const terms = [q, lineage.resolvedModel, ...(lineage.seriesName ? [lineage.seriesName] : [])];

  stage(2);
  const docs = await collectGoldenDocs(env.TAVILY_API_KEY, lineage.resolvedModel, lineage.sourceCategory, terms, lineage.wikiDocs);
  if (docs.length === 0) return { found: false, message: NOT_FOUND_MESSAGE };

  stage(3);
  const raw = await geminiJson(env, extractPrompt(q, lineage.resolvedModel, docs));
  const built = buildSpec(raw, docs, q);
  if (!built) return { found: false, message: NOT_FOUND_MESSAGE };
  let spec = expandRamOptions(built);

  // 상위 시리즈 분기 정보 부착
  if (lineage.siblingModels && lineage.siblingModels.length >= 2) {
    spec = { ...spec, seriesName: lineage.seriesName, siblingModels: lineage.siblingModels };
  }

  stage(4);
  // 1계층 D1 chip_benchmarks 0ms 우선 결합 + 미등재 신형 칩만 Tavily 보강 후 D1 자동 적재
  const enriched = await attachBenchmarksToSpec(env, spec);
  spec = addSources(enriched.spec, [...docs, ...enriched.docs]);

  stage(5);
  await writeCache(env.DB, q, spec);
  return { found: true, spec: { ...spec, query: rawQ }, cached: false };
}
