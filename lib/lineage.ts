// 2계층 계보 분기 — D1 alias_dictionary + 영/한 Wikipedia(action=parse, 직접 HTTP 200)로
// 포괄 시리즈명("씽크패드 x1", "맥북", "갤럭시 s25", "아이패드", "그램", "서피스" 등)을
// 실제 하위 상세 모델 목록(siblingModels[])과 대표 상세 모델 1개로 확정한다.

import type { AppEnv, D1Like } from "./env";
import { geminiJson } from "./gemini";
import type { Doc } from "./normalize";

const UA_WIKI = "DeltaVersusLineage/1.0 (https://delta-versus.rlawlstjr346.workers.dev)";

export type SourceCategory = "lenovo_laptop" | "windows_laptop" | "apple_mac" | "apple_mobile" | "mobile" | "camera" | "display" | "other";

export interface AliasRow {
  alias_key: string;
  alias_text: string;
  canonical_en: string;
  brand: string | null;
  kind: "brand" | "series" | "model" | "code";
  en_wiki_title: string | null;
  ko_wiki_title: string | null;
  wikidata_qid: string | null;
}

export interface LineageResult {
  /** 3계층 검색에 사용할 확정 상세 모델명 (절대 "... Series" 통합명 사용 안 함) */
  resolvedModel: string;
  /** 브랜드 추정 */
  brand?: string;
  /** 3계층 도메인 매트릭스 라우팅 카테고리 */
  sourceCategory: SourceCategory;
  /** 상위 시리즈 검색일 때 시리즈명 (예: "ThinkPad X1") */
  seriesName?: string;
  /** 타이틀 상단 원클릭 전환용 하위 상세 모델 목록 */
  siblingModels?: string[];
  /** 3계층에 함께 넘길 Wikipedia 계보 문서 */
  wikiDocs: Doc[];
}

export function normalizeAliasKey(s: string): string {
  return s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export async function lookupAlias(db: D1Like | undefined, query: string): Promise<{ row: AliasRow; suffix: string } | null> {
  if (!db) return null;
  const norm = normalizeAliasKey(query);
  if (!norm) return null;
  try {
    // 1) 정확 일치
    const exact = await db
      .prepare("SELECT alias_key, alias_text, canonical_en, brand, kind, en_wiki_title, ko_wiki_title, wikidata_qid FROM alias_dictionary WHERE alias_key = ?")
      .bind(norm)
      .first<AliasRow>();
    if (exact) return { row: exact, suffix: "" };

    // 2) 공백 제거 일치 ("갤럭시s25" 등)
    const compact = norm.replace(/\s+/g, "");
    if (compact !== norm) {
      const exactCompact = await db
        .prepare("SELECT alias_key, alias_text, canonical_en, brand, kind, en_wiki_title, ko_wiki_title, wikidata_qid FROM alias_dictionary WHERE alias_key = ?")
        .bind(compact)
        .first<AliasRow>();
      if (exactCompact) return { row: exactCompact, suffix: "" };
    }

    // 3) 최장 접두어 일치 (예: "맥미니 m5" → alias "맥미니" + suffix "m5", "아이폰 99" → alias "아이폰" + suffix "99")
    const parts = norm.split(" ");
    for (let len = parts.length - 1; len >= 1; len--) {
      const pref = parts.slice(0, len).join(" ");
      const hit = await db
        .prepare("SELECT alias_key, alias_text, canonical_en, brand, kind, en_wiki_title, ko_wiki_title, wikidata_qid FROM alias_dictionary WHERE alias_key = ?")
        .bind(pref)
        .first<AliasRow>();
      if (hit) return { row: hit, suffix: parts.slice(len).join(" ") };
    }
  } catch {
    return null;
  }
  return null;
}

interface WikiParsed {
  title: string;
  url: string;
  sections: string[];
  wikitext: string;
}

/** Wikipedia action=parse 직접 HTTP 200 호출 */
async function fetchWikiParse(lang: "en" | "ko", title: string): Promise<WikiParsed | null> {
  try {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(title)}&prop=sections|wikitext&redirects=1&format=json`;
    const r = await fetch(u, { headers: { "user-agent": UA_WIKI }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = (await r.json()) as {
      parse?: { title?: string; sections?: Array<{ line?: string; level?: string }>; wikitext?: { "*"?: string } };
    };
    const p = j.parse;
    if (!p?.title || !p.wikitext?.["*"]) return null;
    const sections = (p.sections ?? []).map((s) => String(s.line ?? "").replace(/<[^>]+>/g, "").trim()).filter(Boolean);
    const url = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}`;
    return { title: p.title, url, sections, wikitext: p.wikitext["*"] };
  } catch {
    return null;
  }
}

/** Wikipedia 제목 검색 (alias 미등재 검색어용) */
async function searchWikiTitle(lang: "en" | "ko", q: string): Promise<string | null> {
  try {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srlimit=3&format=json&srsearch=${encodeURIComponent(q)}`;
    const r = await fetch(u, { headers: { "user-agent": UA_WIKI }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = (await r.json()) as { query?: { search?: Array<{ title?: string }> } };
    return j.query?.search?.[0]?.title ?? null;
  } catch {
    return null;
  }
}

/** 위키텍스트에서 불필요한 Ref/HTML/파일 링크를 덜어내 읽기 좋은 요약문으로 정리 */
export function cleanWikiText(raw: string, max = 9000): string {
  return raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\[\[(?:File|Image|파일):[^\]]+\]\]/gi, "")
    .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, "$1")
    .replace(/\{\{cite[^}]*\}\}/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .slice(0, max);
}

export function inferSourceCategory(text: string, brand?: string): SourceCategory {
  const s = `${brand ?? ""} ${text}`.toLowerCase();
  if (/\b(thinkpad|ideapad|legion|thinkbook|lenovo\s+yoga)\b/.test(s)) return "lenovo_laptop";
  if (/\b(macbook|mac\s*mini|mac\s*studio|mac\s*pro|imac)\b/.test(s)) return "apple_mac";
  if (/\b(iphone|ipad)\b/.test(s)) return "apple_mobile";
  if (/\b(sony\s*(?:a\d[a-z0-9]*|α\d?[a-z0-9]*|alpha|zv-[a-z0-9]+|fx\d+|ilce)|canon\s*eos|nikon\s*z\d*[a-z]*|fujifilm\s*(?:x-[a-z0-9]+|gfx)|lumix|leica|ricoh\s*gr|om-\d|hasselblad|camera|mirrorless)\b/.test(s)) return "camera";
  if (/\b(ultragear|ultrasharp|odyssey|proart|monitor|oled\s*tv|bravia|qned|lg\s*c[2-5]|lg\s*g[2-5]|32gs\d[a-z0-9]*|u27\d[a-z0-9]*|pg32\d[a-z0-9]*)\b/.test(s)) return "display";
  if (/\b(galaxy\s*[szafm]\d*[a-z]*|galaxy\s*z\s*(?:fold|flip)|galaxy\s*tab|pixel\s*\d+[a-z]*|xiaomi\s*\d+[a-z]*|oneplus|xperia|redmi|poco|nothing\s*phone|phone|smartphone|tablet)\b/.test(s)) return "mobile";
  if (/\b(gram|surface|xps|spectre|elitebook|zenbook|vivobook|rog\s*zephyrus|rog\s*strix|blade\s*1|swift|predator|galaxy\s*book|latitude|precision|probook|envy|omen|pavilion|inspiron|alienware|laptop|notebook)\b/.test(s)) {
    return "windows_laptop";
  }
  return "other";
}

/**
 * 2계층 계보 판별:
 *  1) D1 alias_dictionary 로 한↔영·위키제목 0ms 매핑
 *  2) Wikipedia action=parse(직접 HTTP 200) 로 실제 섹션·계보표 수집
 *  3) 상위 시리즈명 여부 판별 → 포괄 시리즈면 siblingModels[] + 대표 상세 모델 1개 확정 (절대 "... Series" 통합 시트 금지)
 */
export async function resolveLineage(env: AppEnv, rawQuery: string): Promise<LineageResult> {
  const q = rawQuery.replace(/\s+/g, " ").trim();
  const aliasHit = await lookupAlias(env.DB, q);

  // 1) alias 기반 기본 영문명 & 위키 대상 결정
  let draftEn = q;
  let brand: string | undefined;
  let wikiTitleEn: string | null = null;
  let wikiTitleKo: string | null = null;
  let aliasSaysSeries = false;

  if (aliasHit) {
    const { row, suffix } = aliasHit;
    brand = row.brand ?? undefined;
    if (!suffix) {
      draftEn = row.canonical_en;
      wikiTitleEn = row.en_wiki_title;
      wikiTitleKo = row.ko_wiki_title;
      aliasSaysSeries = row.kind === "series";
    } else {
      // 접두어(예: "맥미니" + "m5", "갤럭시 s25" + "울트라", "아이폰" + "99")
      const baseClean = row.canonical_en.replace(/\s+series$/i, "").trim();
      draftEn = `${baseClean} ${suffix}`.trim();
      // "갤럭시 s25 울트라" 처럼 시리즈 하위 모델 지정 시 상위 시리즈 위키(Samsung Galaxy S25)도 참고 가능
      if (row.kind === "series" && !/^\d{2,}$/.test(suffix.trim())) {
        wikiTitleEn = row.en_wiki_title;
        wikiTitleKo = row.ko_wiki_title;
      }
    }
  }

  // 2) alias 가 없거나 한글/약칭 suffix가 섞여 있으면 경량 정규화 + Wikipedia 제목 조회
  const needsRewrite = !aliasHit || /[가-힣]/.test(draftEn);
  if (needsRewrite) {
    try {
      const out = (await geminiJson(
        env,
        `Rewrite this consumer-electronics search into the exact official English product or series name (brand + model/series; keep every model number and suffix literally without changing or upgrading numbers; do not invent or judge existence). Search: ${JSON.stringify(draftEn)}\nReturn JSON {"name": "...", "brand": "...", "likelySeries": true/false}`,
        { timeoutMs: 12_000, maxOutputTokens: 200 },
      )) as { name?: unknown; brand?: unknown; likelySeries?: unknown };
      if (typeof out?.name === "string" && out.name.trim() && out.name.trim().length <= 100) {
        draftEn = out.name.trim();
      }
      if (!brand && typeof out?.brand === "string" && out.brand.trim()) {
        brand = out.brand.trim();
      }
      if (!aliasHit && out?.likelySeries === true) aliasSaysSeries = true;
    } catch {
      // 정규화 실패 시 원문 유지
    }
  }

  // 3) 영/한 Wikipedia action=parse 직접 HTTP 200 조회
  const wikiDocs: Doc[] = [];
  let parsedEn: WikiParsed | null = null;
  let parsedKo: WikiParsed | null = null;

  if (wikiTitleEn) {
    parsedEn = await fetchWikiParse("en", wikiTitleEn);
  } else if (aliasSaysSeries || /\b(series|x1|macbook|ipad|gram|surface|galaxy\s*s\d{2})\b/i.test(draftEn)) {
    const foundTitle = await searchWikiTitle("en", draftEn);
    if (foundTitle) parsedEn = await fetchWikiParse("en", foundTitle);
  }

  if (wikiTitleKo && (!parsedEn || /gram|삼성|엘지|lg/i.test(draftEn))) {
    parsedKo = await fetchWikiParse("ko", wikiTitleKo);
  }

  for (const p of [parsedEn, parsedKo]) {
    if (!p) continue;
    wikiDocs.push({
      url: p.url,
      title: `${p.title} — Wikipedia`,
      text: `Sections: ${p.sections.join(" | ")}\n\n${cleanWikiText(p.wikitext, 9000)}`,
    });
  }

  // 4) 상위 시리즈 분기 판별 (Wikipedia 섹션·본문에 실제 하위 모델 목록이 있을 때만 분리)
  const shouldCheckSplit =
    (aliasSaysSeries && (!aliasHit || !aliasHit.suffix)) ||
    /\bseries\b/i.test(draftEn) ||
    (!!parsedEn && /(series|lineup|models|variants)/i.test(`${parsedEn.title} ${parsedEn.sections.join(" ")}`));

  let resolvedModel = draftEn.replace(/\s+series$/i, "").trim();
  let seriesName: string | undefined;
  let siblingModels: string[] | undefined;

  if (shouldCheckSplit && parsedEn) {
    try {
      const prompt = `You are a hardware product-lineage classifier.
User query: ${JSON.stringify(q)} (normalized: ${JSON.stringify(draftEn)})
Wikipedia page: ${parsedEn.title}
Wikipedia sections: ${JSON.stringify(parsedEn.sections.slice(0, 40))}
Wikipedia excerpt:
${cleanWikiText(parsedEn.wikitext, 5500)}

Determine whether the user query names a BROAD MULTI-MODEL SERIES (like "ThinkPad X1", "MacBook", "Galaxy S25", "iPad", "LG Gram", "Microsoft Surface") rather than one specific model (like "ThinkPad T480", "ThinkPad P16v", "Mac mini M5", "Galaxy S25 Ultra", "Sony a7C II").
- If it IS a broad series (or if the user asked for a specific model inside a clearly documented family like Galaxy S25 Ultra):
  * Extract the real sub-models actually mentioned in the Wikipedia text/sections as "siblingModels" (3 to 8 distinct full model names in English, e.g. ["ThinkPad X1 Carbon", "ThinkPad X1 2-in-1", "ThinkPad X1 Yoga", "ThinkPad X1 Nano", "ThinkPad X1 Extreme", "ThinkPad X1 Fold"] or ["Samsung Galaxy S25", "Samsung Galaxy S25+", "Samsung Galaxy S25 Ultra", "Samsung Galaxy S25 Edge"]).
  * Never include "... Series" as a model name.
  * If user searched the broad series itself, set "isBroadSeries": true and set "primaryModel" to the single flagship/most representative concrete model from siblingModels (e.g. "Lenovo ThinkPad X1 Carbon" for ThinkPad X1, "Samsung Galaxy S25" for Galaxy S25, "Apple MacBook Air" or "Apple MacBook Pro" for MacBook, "Apple iPad" for iPad, "LG Gram 16" for LG Gram, "Microsoft Surface Pro" for Surface).
  * If user already named a specific concrete model (e.g. "Galaxy S25 Ultra", "Mac mini M5", "ThinkPad T480"), set "isBroadSeries": false and keep "primaryModel" as that exact specific model (never change or replace model numbers!).
- Never invent models not supported by the Wikipedia excerpt.

Return JSON:
{"isBroadSeries": true/false, "seriesName": "short series title or empty", "primaryModel": "exact concrete English model name", "siblingModels": ["..."]}`;

      const cls = (await geminiJson(env, prompt, { timeoutMs: 18_000, maxOutputTokens: 600 })) as {
        isBroadSeries?: unknown;
        seriesName?: unknown;
        primaryModel?: unknown;
        siblingModels?: unknown;
      };
      const sibs = Array.isArray(cls?.siblingModels)
        ? [...new Set(cls.siblingModels.filter((x): x is string => typeof x === "string" && x.trim().length >= 3 && !/\bseries\b/i.test(x)).map((x) => x.trim()))].slice(0, 8)
        : [];
      const primary = typeof cls?.primaryModel === "string" ? cls.primaryModel.trim() : "";
      const sName = typeof cls?.seriesName === "string" ? cls.seriesName.replace(/\s+series$/i, "").trim() : "";

      if (cls?.isBroadSeries === true && primary && !/\bseries\b/i.test(primary)) {
        resolvedModel = primary;
        seriesName = sName || parsedEn.title.replace(/\s+series$/i, "").trim();
        if (sibs.length >= 2) {
          // 대표 모델이 목록에 없으면 맨 앞에 추가
          const hasPrimary = sibs.some((s) => s.toLowerCase() === primary.toLowerCase() || primary.toLowerCase().endsWith(s.toLowerCase()));
          siblingModels = hasPrimary ? sibs : [primary, ...sibs];
        }
      } else if (sibs.length >= 2 && aliasHit?.row.kind === "series") {
        // 구체 모델("갤럭시 s25 울트라" 등)이어도 같은 세대 형제 모델 바 제공
        seriesName = sName || parsedEn.title.replace(/\s+series$/i, "").trim();
        siblingModels = sibs;
      }
    } catch {
      // 분기 판별 실패 시 기존 draftEn 유지
    }
  }

  // 브랜드 접두어 보정 (예: "ThinkPad X1 Carbon" → "Lenovo ThinkPad X1 Carbon")
  if (brand && !resolvedModel.toLowerCase().includes(brand.toLowerCase())) {
    if (brand === "Lenovo" && /^thinkpad/i.test(resolvedModel)) resolvedModel = `Lenovo ${resolvedModel}`;
    else if (brand === "Apple" && /^(mac|ipad|iphone|imac)/i.test(resolvedModel)) resolvedModel = `Apple ${resolvedModel}`;
    else if (brand === "Samsung" && /^galaxy/i.test(resolvedModel)) resolvedModel = `Samsung ${resolvedModel}`;
  }

  return {
    resolvedModel,
    brand,
    sourceCategory: inferSourceCategory(resolvedModel, brand),
    seriesName,
    siblingModels,
    wikiDocs,
  };
}
