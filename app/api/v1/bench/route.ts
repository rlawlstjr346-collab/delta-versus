import { resolveChipBenchmarks } from "@/lib/bench";
import { readCache, writeCache } from "@/lib/cache";
import { getEnv } from "@/lib/env";
import { addSources, chipKey, mergeBenchmarks, sourcesFrom } from "@/lib/normalize";
import type { Benchmark, Source } from "@/lib/types";

export const dynamic = "force-dynamic";

interface BenchRequestBody {
  chips?: Array<{ name?: unknown; part?: unknown }>;
  force?: unknown;
  cacheQuery?: unknown;
}

/**
 * POST /api/v1/bench
 * 선택된 CPU·GPU 부품의 벤치마크를 1계층 D1 + 실시간 Tavily 보강으로 즉시 갱신하고 D1 chip_benchmarks 에 저장한다.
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
  const forceWeb = body.force === true;

  try {
    const { benches, docs } = await resolveChipBenchmarks(env, chips, { forceWeb, maxWebChips: 8 });

    // 응답용 맵: chipKey → Benchmark[]
    const benchmarks: Record<string, Benchmark[]> = {};
    const usedUrls = new Set<string>();
    for (const c of chips) {
      const k = chipKey(c.name);
      const list = benches.get(k) ?? [];
      benchmarks[k] = list;
      for (const b of list) usedUrls.add(b.url);
    }
    const sources: Source[] = sourcesFrom(docs, usedUrls);

    // 캐시된 기기가 있으면 갱신된 점수를 device_cache 에도 반영
    if (typeof body.cacheQuery === "string" && body.cacheQuery.trim() && env.DB) {
      const cached = await readCache(env.DB, body.cacheQuery.trim());
      if (cached) {
        const updated = addSources(mergeBenchmarks(cached, benches), docs);
        await writeCache(env.DB, body.cacheQuery.trim(), updated);
      }
    }

    return Response.json({ benchmarks, sources });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
