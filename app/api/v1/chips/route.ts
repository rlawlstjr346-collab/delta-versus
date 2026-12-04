import type { ChipBenchRow } from "@/lib/bench";
import { getEnv } from "@/lib/env";
import { chipKey, slug } from "@/lib/normalize";
import type { Benchmark } from "@/lib/types";

export const dynamic = "force-dynamic";

function toBenchmarks(row: ChipBenchRow, api?: "metal" | "opencl" | "vulkan"): Benchmark[] {
  if (api) row = { ...row, gb6_opencl: api === "opencl" ? row.gb6_opencl : null, gb6_vulkan: api === "vulkan" ? row.gb6_vulkan : null, gb6_metal: api === "metal" ? row.gb6_metal : null };
  const out: Benchmark[] = [];
  const url = row.source_url;
  if (row.part === "cpu") {
    if (row.gb6_single && row.gb6_single > 0) out.push({ key: "gb6Single", name: "Geekbench 6 싱글코어", value: Math.round(row.gb6_single), url });
    if (row.gb6_multi && row.gb6_multi > 0) out.push({ key: "gb6Multi", name: "Geekbench 6 멀티코어", value: Math.round(row.gb6_multi), url });
    if (row.cinebench_r23_multi && row.cinebench_r23_multi > 0) out.push({ key: "other", name: "Cinebench R23 멀티코어", value: Math.round(row.cinebench_r23_multi), url });
    if (row.blender_median && row.blender_median > 0) out.push({ key: "other", name: "Blender CPU", value: Math.round(row.blender_median), url });
  } else {
    const order: Array<[number | null, string]> = [
      [row.gb6_opencl, "OpenCL"],
      [row.gb6_vulkan, "Vulkan"],
      [row.gb6_metal, "Metal"],
    ];
    for (const [val, api] of order) {
      if (val && val > 0) {
        out.push({ key: "gb6Gpu", name: `Geekbench 6 GPU (${api})`, value: Math.round(val), url });
        break;
      }
    }
    if (row.timespy_graphics && row.timespy_graphics > 0) out.push({ key: "other", name: "3DMark Time Spy 그래픽", value: Math.round(row.timespy_graphics), url });
    if (row.blender_median && row.blender_median > 0) out.push({ key: "other", name: "Blender GPU", value: Math.round(row.blender_median), url });
  }
  return out;
}

const SELECT_COLS =
  "chip_key, part, display_name, cores_info, gb6_single, gb6_multi, gb6_opencl, gb6_metal, gb6_vulkan, cinebench_r23_multi, timespy_graphics, blender_median, source_url, source_name";

function toItem(r: ChipBenchRow, api?: "metal" | "opencl" | "vulkan") {
  return {
    id: `d1-${r.part}-${slug(r.display_name)}`,
    chipKey: r.chip_key,
    part: r.part,
    name: r.display_name,
    detail: r.cores_info ?? undefined,
    kind: (r.part === "gpu" && /rtx|gtx|rx\s*\d|radeon\s*pro|mx\d|quadro|arc\s*a\d/i.test(r.display_name) ? "discrete" : "integrated") as "integrated" | "discrete",
    benchmarks: toBenchmarks(r, api),
    sourceUrl: r.source_url,
    sourceName: r.source_name,
  };
}

/** keys=cpu:m18,gpu:a14@metal — 대표 기준점·원터치 프리셋용 정확 키 조회 (요청 순서 유지) */
async function byKeys(db: NonNullable<Awaited<ReturnType<typeof getEnv>>["DB"]>, raw: string) {
  const specs = raw
    .split(",")
    .slice(0, 8)
    .map((s) => s.trim().match(/^(cpu|gpu):([a-z0-9]{1,60})(?:@(metal|opencl|vulkan))?$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ part: m[1] as "cpu" | "gpu", key: m[2], api: m[3] as "metal" | "opencl" | "vulkan" | undefined }));
  if (specs.length === 0) return [];
  const keys = [...new Set(specs.map((x) => x.key))];
  const res = await db
    .prepare(`SELECT ${SELECT_COLS} FROM chip_benchmarks WHERE chip_key IN (${keys.map(() => "?").join(",")})`)
    .bind(...keys)
    .all<ChipBenchRow>();
  const rows = new Map((res.results ?? []).map((r) => [`${r.part}:${r.chip_key}`, r]));
  return specs
    .map((x) => {
      const r = rows.get(`${x.part}:${x.key}`);
      return r ? toItem(r, x.api) : null;
    })
    .filter((x): x is ReturnType<typeof toItem> => !!x && x.benchmarks.length > 0);
}

/**
 * GET /api/v1/chips?q=검색어[&part=cpu|gpu]  ·  GET /api/v1/chips?keys=cpu:m18,gpu:m17
 * D1 chip_benchmarks(3,836종)에서 세부 CTO 칩을 0ms 검색해 즉시 대입 시뮬레이션용 옵션을 반환한다.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
  const keysParam = url.searchParams.get("keys");
  const partParam = url.searchParams.get("part");
  const part = partParam === "cpu" || partParam === "gpu" ? partParam : null;
  if (!keysParam && q.length < 2) return Response.json({ items: [] });

  const env = await getEnv();
  if (!env.DB) return Response.json({ items: [] });

  if (keysParam) {
    try {
      return Response.json({ items: await byKeys(env.DB, keysParam.slice(0, 400)) });
    } catch (e) {
      return Response.json({ error: (e as Error).message, items: [] }, { status: 500 });
    }
  }

  const likeName = `%${q.toLowerCase()}%`;
  const k = chipKey(q);
  const likeKey = k.length >= 2 ? `%${k}%` : likeName;

  try {
    const sql = part
      ? `SELECT ${SELECT_COLS}
         FROM chip_benchmarks
         WHERE part = ? AND (LOWER(display_name) LIKE ? OR chip_key LIKE ?)
         ORDER BY COALESCE(gb6_multi, gb6_opencl, gb6_vulkan, gb6_metal, 0) DESC
         LIMIT 12`
      : `SELECT ${SELECT_COLS}
         FROM chip_benchmarks
         WHERE LOWER(display_name) LIKE ? OR chip_key LIKE ?
         ORDER BY COALESCE(gb6_multi, gb6_opencl, gb6_vulkan, gb6_metal, 0) DESC
         LIMIT 12`;

    const stmt = env.DB.prepare(sql);
    const res = part ? await stmt.bind(part, likeName, likeKey).all<ChipBenchRow>() : await stmt.bind(likeName, likeKey).all<ChipBenchRow>();

    const items = (res.results ?? []).map((r) => toItem(r)).filter((x) => x.benchmarks.length > 0);

    return Response.json({ items });
  } catch (e) {
    return Response.json({ error: (e as Error).message, items: [] }, { status: 500 });
  }
}
