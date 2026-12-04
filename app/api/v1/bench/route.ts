import { lookupD1Benchmarks } from "@/lib/bench";
import { getEnv } from "@/lib/env";
import { chipKey, sourcesFrom } from "@/lib/normalize";
import type { Benchmark, Source } from "@/lib/types";

export const dynamic = "force-dynamic";

interface BenchRequestBody {
  chips?: Array<{ name?: unknown; part?: unknown }>;
}

/**
 * POST /api/v1/bench
 * 선택된 CPU·GPU 부품의 벤치마크를 D1 chip_benchmarks 내장 DB 에서만 조회한다.
 * 외부 웹 수집(Tavily · Gemini)과 D1 쓰기는 하지 않는다 — 요청 본문의 force·cacheQuery 는 무시된다.
 */
export async function POST(req: Request) {
  let body: BenchRequestBody;
  try {
    body = (await req.json()) as BenchRequestBody;
  } catch {
    return Response.json({ error: "잘못된 요청 형식입니다." }, { status: 400 });
  }

  const chips = (Array.isArray(body.chips) ? body.chips : [])
    .map((c) => ({
      name: typeof c?.name === "string" ? c.name.trim().slice(0, 100) : "",
      part: (c?.part === "gpu" ? "gpu" : "cpu") as "cpu" | "gpu",
    }))
    .filter((c) => c.name.length >= 2)
    .slice(0, 8);

  if (chips.length === 0) {
    return Response.json({ error: "조회할 부품이 없습니다." }, { status: 400 });
  }

  const env = await getEnv();
  try {
    const { benches, docs } = await lookupD1Benchmarks(env.DB, chips);
    const benchmarks: Record<string, Benchmark[]> = {};
    const usedUrls = new Set<string>();
    for (const c of chips) {
      const k = chipKey(c.name);
      const list = benches.get(k) ?? [];
      benchmarks[k] = list;
      for (const b of list) usedUrls.add(b.url);
    }
    const sources: Source[] = sourcesFrom(docs, usedUrls);
    return Response.json({ benchmarks, sources });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
