import { getEnv } from "@/lib/env";
import { findRefurbDevice, relatedRefurb, suggestRefurb } from "@/lib/refurb";

export const dynamic = "force-dynamic";

interface SuggestItem {
  label: string;
  query: string;
  sub?: string;
}

/**
 * GET /api/v1/suggest?q=검색어  ·  GET /api/v1/suggest?near=기기명&cat=카테고리 (리퍼 매물 비교 알약)
 * KREAM 리퍼비시 등록 기기(data/kream-refurb-specs.json)와 D1 alias_dictionary 에서만 자동완성을 반환한다.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const near = (url.searchParams.get("near") ?? "").trim().slice(0, 120);
  if (near) {
    const cat = (url.searchParams.get("cat") ?? "").trim().slice(0, 20);
    return Response.json({ items: relatedRefurb(near, cat, 10).map((d) => ({ label: d.nameKo, query: d.nameKo, sub: d.name })) });
  }
  const raw = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (raw.length < 1) return Response.json({ items: [] });

  const out: SuggestItem[] = [];
  const seen = new Set<string>();
  const push = (id: string, item: SuggestItem) => {
    if (seen.has(id) || out.length >= 8) return;
    seen.add(id);
    out.push(item);
  };

  // group=pc|mobile — 내 기기 선택 패널에서 노트북·데스크톱 / 폰·태블릿만 추린다
  const group = url.searchParams.get("group");
  const allow = group === "pc" ? ["laptop", "desktop"] : group === "mobile" ? ["phone", "tablet"] : null;

  // 1) 번들 카탈로그 0ms 매칭
  for (const d of suggestRefurb(raw, 30).filter((x) => !allow || allow.includes(x.category))) push(d.id, { label: d.nameKo, query: d.nameKo, sub: d.name });

  // 2) D1 alias_dictionary(리퍼비시 별칭 전용) 보조 매칭
  const env = await getEnv();
  if (env.DB && out.length < 8 && !allow) {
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
