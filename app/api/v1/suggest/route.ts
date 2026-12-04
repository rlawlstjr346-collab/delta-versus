import { getEnv } from "@/lib/env";
import { findRefurbDevice, suggestRefurb } from "@/lib/refurb";

export const dynamic = "force-dynamic";

interface SuggestItem {
  label: string;
  query: string;
  sub?: string;
}

/**
 * GET /api/v1/suggest?q=검색어
 * KREAM 리퍼비시 등록 기기(data/kream-refurb-specs.json)와 D1 alias_dictionary 에서만 자동완성을 반환한다.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (raw.length < 1) return Response.json({ items: [] });

  const out: SuggestItem[] = [];
  const seen = new Set<string>();
  const push = (id: string, item: SuggestItem) => {
    if (seen.has(id) || out.length >= 8) return;
    seen.add(id);
    out.push(item);
  };

  // 1) 번들 카탈로그 0ms 매칭
  for (const d of suggestRefurb(raw)) push(d.id, { label: d.nameKo, query: d.nameKo, sub: d.name });

  // 2) D1 alias_dictionary(리퍼비시 별칭 전용) 보조 매칭
  const env = await getEnv();
  if (env.DB && out.length < 8) {
    const like = `%${raw.normalize("NFKC").toLowerCase().replace(/\s+/g, " ")}%`;
    try {
      const aliases = await env.DB.prepare("SELECT alias_text, canonical_en FROM alias_dictionary WHERE alias_key LIKE ? OR LOWER(canonical_en) LIKE ? LIMIT 12")
        .bind(like, like)
        .all<{ alias_text: string; canonical_en: string }>();
      for (const a of aliases.results ?? []) {
        const d = findRefurbDevice(a.canonical_en) ?? findRefurbDevice(a.alias_text);
        if (d) push(d.id, { label: d.nameKo, query: d.nameKo, sub: d.name });
      }
    } catch {
      // D1 실패 시 카탈로그 매칭만으로 정상 응답
    }
  }

  return Response.json({ items: out });
}
