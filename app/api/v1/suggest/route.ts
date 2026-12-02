import { getSpecEnv, suggestFromCache } from "@/lib/spec-search";

export const dynamic = "force-dynamic";

async function openSearch(lang: "ko" | "en", q: string): Promise<string[]> {
  try {
    const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?action=opensearch&namespace=0&limit=5&format=json&search=${encodeURIComponent(q)}`, {
      headers: { "User-Agent": "DELTA-spec/1.0" },
      signal: AbortSignal.timeout(2500),
    });
    if (!r.ok) return [];
    const data = (await r.json()) as [string, string[]];
    return Array.isArray(data?.[1]) ? data[1] : [];
  } catch {
    return [];
  }
}

async function wikidata(q: string): Promise<string[]> {
  try {
    const r = await fetch(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&limit=5&language=ko&uselang=ko&search=${encodeURIComponent(q)}`, {
      headers: { "User-Agent": "DELTA-spec/1.0" },
      signal: AbortSignal.timeout(2500),
    });
    if (!r.ok) return [];
    const data = (await r.json()) as { search?: Array<{ label?: string; description?: string }> };
    // 제품 계열 항목만 (설명에 제품·기기·컴퓨터 등 단서가 있는 것)
    return (data.search ?? [])
      .filter((x) => /(제품|기기|컴퓨터|노트북|스마트폰|태블릿|카메라|이어폰|헤드폰|그래픽|프로세서|칩|computer|laptop|phone|tablet|camera|headphone|earbud|graphics|processor|chip|device|model)/i.test(x.description ?? ""))
      .map((x) => x.label ?? "")
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 1) return Response.json({ items: [] });
  const env = await getSpecEnv();
  const [cached, ko, en, wd] = await Promise.all([suggestFromCache(env.DB, q), openSearch("ko", q), openSearch("en", q), wikidata(q)]);
  const seen = new Set<string>();
  const items: Array<{ label: string; kind: "cached" | "web" }> = [];
  // 위키 제목 검색은 리다이렉트로 무관한 항목이 섞이므로 질의 첫 단어를 포함한 것만 남긴다
  const head = q.toLowerCase().split(/\s+/)[0];
  const relevant = (label: string) => label.toLowerCase().replace(/\s+/g, "").includes(head.replace(/\s+/g, ""));
  for (const [list, kind] of [[cached, "cached"], [wd, "web"], [ko.filter(relevant), "web"], [en.filter(relevant), "web"]] as const) {
    for (const label of list) {
      const key = label.toLowerCase().replace(/\s+/g, "");
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ label, kind });
    }
  }
  return Response.json({ items: items.slice(0, 8) }, { headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } });
}
