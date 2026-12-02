import { NextResponse } from "next/server";
import { expandKoreanShorthand, searchCatalogAutocomplete } from "@/lib/catalog";
import { searchD1DeviceCache } from "@/lib/resolver";
import type { SuggestItem } from "@/lib/types";
import { DOMAIN_LABELS } from "@/lib/types";

const CORS_HEADERS: Record<string, string> = {
  "Cache-Control": "public, max-age=300, s-maxage=3600",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const SUGGEST_TIMEOUT_MS = 1400;

const NON_TECH_FILTER_RE =
  /동음이의|disambiguation|\(film\)|\(song\)|\(album\)|\(novel\)|\(band\)|\(actor\)|\(footballer\)|\(singer\)|\(municipality\)|영화\)|음반\)|노래\)|소설\)|가수\)|배우\)|축구/i;

const STARTER_SUGGESTIONS: SuggestItem[] = [
  { label: "Apple MacBook Pro 14 (M4, 2024)", query: "Apple MacBook Pro 14 (M4, 2024)", subtitle: "MacBook · 2024", source: "verified", categoryLabel: "MacBook" },
  { label: "Lenovo ThinkPad P16s", query: "ThinkPad P16s", subtitle: "모바일 워크스테이션 · 오픈월드 검색", source: "openworld", categoryLabel: "노트북" },
  { label: "Sony Alpha 7C II (A7C II)", query: "Sony A7C II", subtitle: "풀프레임 미러리스 · 오픈월드 검색", source: "openworld", categoryLabel: "카메라" },
  { label: "Apple AirPods Pro 2", query: "AirPods Pro 2", subtitle: "무선 노이즈캔슬링 이어폰 · 오픈월드 검색", source: "openworld", categoryLabel: "오디오" },
  { label: "NVIDIA GeForce RTX 5080", query: "NVIDIA GeForce RTX 5080", subtitle: "그래픽카드 · 2025", source: "verified", categoryLabel: "그래픽카드" },
  { label: "LG UltraGear 32GS95UE", query: "LG UltraGear 32GS95UE", subtitle: "4K OLED 게이밍 모니터 · 오픈월드 검색", source: "openworld", categoryLabel: "모니터" },
  { label: "AMD Ryzen 7 7800X3D", query: "Ryzen 7800X3D", subtitle: "데스크톱 CPU · 오픈월드 검색", source: "openworld", categoryLabel: "CPU" },
];

async function fetchJsonFast<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUGGEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "DELTA-Suggest/3.0 (https://delta-versus.rlawlstjr346.workers.dev)",
        Accept: "application/json",
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikipediaOpenSearch(query: string, lang: "ko" | "en"): Promise<SuggestItem[]> {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=opensearch&limit=5&namespace=0&format=json&search=${encodeURIComponent(query)}`;
  const data = await fetchJsonFast<[string, string[], string[], string[]]>(url);
  if (!data || !Array.isArray(data[1])) return [];
  const titles = data[1];
  const descs = Array.isArray(data[2]) ? data[2] : [];
  const out: SuggestItem[] = [];
  for (let i = 0; i < titles.length; i++) {
    const title = titles[i]?.trim();
    const desc = descs[i]?.trim() ?? "";
    if (!title || NON_TECH_FILTER_RE.test(`${title} ${desc}`)) continue;
    out.push({
      label: title,
      query: title,
      subtitle: desc ? desc.slice(0, 46) : lang === "ko" ? "오픈월드 통합 검색" : "Open-World Tech",
      source: "openworld",
    });
  }
  return out;
}

async function fetchWikidataSuggest(query: string): Promise<SuggestItem[]> {
  const hasHangul = /[가-힣]/.test(query);
  const lang = hasHangul ? "ko" : "en";
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(query)}&language=${lang}&uselang=${lang}&format=json&limit=5`;
  const data = await fetchJsonFast<{
    search?: Array<{ label?: string; description?: string }>;
  }>(url);
  if (!data?.search) return [];
  const out: SuggestItem[] = [];
  for (const hit of data.search) {
    const label = hit.label?.trim();
    const desc = hit.description?.trim() ?? "";
    if (!label || NON_TECH_FILTER_RE.test(`${label} ${desc}`)) continue;
    // Prefer hardware / product / model descriptions when available
    if (desc && /인물|정치인|배우|가수|도시|마을|강|산|역|영화|소설|person|human|film|song|village|river/i.test(desc)) {
      continue;
    }
    out.push({
      label,
      query: label,
      subtitle: desc ? desc.slice(0, 48) : "Wikidata 기기 후보",
      source: "openworld",
    });
  }
  return out;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const limit = Math.max(1, Math.min(12, Number(url.searchParams.get("limit") ?? 8) || 8));

  if (!q) {
    const cachedRecent = await searchD1DeviceCache("", 4);
    const merged: SuggestItem[] = [];
    const seen = new Set<string>();
    for (const item of [...cachedRecent, ...STARTER_SUGGESTIONS]) {
      const key = item.label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= limit) break;
    }
    return NextResponse.json({ query: "", items: merged }, { status: 200, headers: CORS_HEADERS });
  }

  const expanded = expandKoreanShorthand(q);
  const enQuery = expanded !== q.toLowerCase() ? expanded : q;

  // 1) Local verified base (0ms)
  const localHits: SuggestItem[] = searchCatalogAutocomplete(q, 5).map((d) => ({
    label: d.canonicalName,
    query: d.canonicalName,
    subtitle: `${DOMAIN_LABELS[d.category]} · ${d.releaseYear}`,
    source: "verified",
    categoryLabel: DOMAIN_LABELS[d.category],
  }));

  // 2) Parallel D1 index + Multilingual Wikipedia / Wikidata OpenSearch
  const [d1Res, koWikiRes, enWikiRes, wdRes] = await Promise.allSettled([
    searchD1DeviceCache(q, 5),
    fetchWikipediaOpenSearch(q, "ko"),
    fetchWikipediaOpenSearch(enQuery, "en"),
    fetchWikidataSuggest(q),
  ]);

  const combined: SuggestItem[] = [
    ...localHits,
    ...(d1Res.status === "fulfilled" ? d1Res.value : []),
    ...(koWikiRes.status === "fulfilled" ? koWikiRes.value : []),
    ...(enWikiRes.status === "fulfilled" ? enWikiRes.value : []),
    ...(wdRes.status === "fulfilled" ? wdRes.value : []),
  ];

  const deduped: SuggestItem[] = [];
  const seen = new Set<string>();
  for (const item of combined) {
    const key = item.label.toLowerCase().replace(/[^a-z0-9가-힣]+/g, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= limit) break;
  }

  return NextResponse.json({ query: q, items: deduped }, { status: 200, headers: CORS_HEADERS });
}
