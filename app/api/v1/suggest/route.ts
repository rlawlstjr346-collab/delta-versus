import modelsData from "@/data/kream-models.json";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

interface SuggestItem {
  label: string;
  query: string;
  sub?: string;
}

/**
 * GET /api/v1/suggest?q=검색어
 * 사용자가 1글자 이상 입력했을 때만 D1 alias_dictionary · device_cache · 등록 모델 목록에서 실시간 자동완성을 반환한다.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (raw.length < 1) return Response.json({ items: [] });

  const qLow = raw.toLowerCase();
  const qCompact = qLow.replace(/\s+/g, "");
  const out: SuggestItem[] = [];
  const seen = new Set<string>();
  const push = (item: SuggestItem) => {
    const k = item.query.toLowerCase().replace(/\s+/g, " ").trim();
    if (!k || seen.has(k) || out.length >= 8) return;
    seen.add(k);
    out.push(item);
  };

  // 1) 선언형 등록 모델(data/kream-models.json)에서 입력어 일치 항목
  for (const m of modelsData.models) {
    const hay = `${m.query} ${m.brand ?? ""}`.toLowerCase();
    const hayCompact = hay.replace(/\s+/g, "");
    if (hay.includes(qLow) || hayCompact.includes(qCompact)) {
      push({ label: m.query, query: m.query, sub: m.brand });
    }
  }

  // 2) D1 alias_dictionary & device_cache 에서 추가 일치 항목 0ms 조회
  const env = await getEnv();
  if (env.DB && out.length < 8) {
    const like = `%${qLow}%`;
    try {
      const [aliases, cached] = await Promise.all([
        env.DB.prepare("SELECT alias_text, canonical_en, brand FROM alias_dictionary WHERE alias_key LIKE ? OR LOWER(canonical_en) LIKE ? LIMIT 6")
          .bind(like, like)
          .all<{ alias_text: string; canonical_en: string; brand: string | null }>(),
        env.DB.prepare("SELECT cache_key, payload FROM device_cache WHERE LOWER(cache_key) LIKE ? ORDER BY updated_at DESC LIMIT 6")
          .bind(like)
          .all<{ cache_key: string; payload: string }>(),
      ]);

      for (const c of cached.results ?? []) {
        try {
          const parsed = JSON.parse(c.payload) as { name?: string; brand?: string };
          if (parsed?.name) push({ label: parsed.name, query: parsed.name, sub: parsed.brand });
        } catch {
          // ignore
        }
      }
      for (const a of aliases.results ?? []) {
        const cleanEn = a.canonical_en.replace(/\s+series$/i, "").trim();
        push({ label: a.alias_text, query: a.alias_text, sub: cleanEn !== a.alias_text ? cleanEn : a.brand ?? undefined });
      }
    } catch {
      // D1 실패 시 등록 목록 매칭만으로 정상 응답
    }
  }

  return Response.json({ items: out });
}
