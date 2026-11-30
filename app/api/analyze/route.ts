import { NextResponse } from "next/server";
import { compareDevices } from "@/lib/compare";
import { selectEcosystemPeers } from "@/lib/constellationPeers";
import { parseIntent } from "@/lib/intent";
import { buildMarketLinks } from "@/lib/markets";
import { resolveDeviceProfile } from "@/lib/pipeline";
import type { AnalyzeRequest, CompareResult, RegionSku, SingleResult } from "@/lib/types";

const VALID_REGIONS = new Set<RegionSku>(["kr_official", "cn_import", "global"]);

export async function POST(request: Request) {
  let body: Partial<AnalyzeRequest>;
  try {
    body = (await request.json()) as Partial<AnalyzeRequest>;
  } catch {
    return NextResponse.json({ error: "올바른 JSON 요청 본문이 필요합니다." }, { status: 400 });
  }

  const inputA = typeof body.inputA === "string" ? body.inputA.trim() : "";
  const inputB = typeof body.inputB === "string" ? body.inputB.trim() : "";
  if (!inputA) {
    return NextResponse.json({ error: "분석할 기기명을 입력해 주세요." }, { status: 400 });
  }

  const regionSku: RegionSku =
    typeof body.regionSku === "string" && VALID_REGIONS.has(body.regionSku as RegionSku)
      ? (body.regionSku as RegionSku)
      : "kr_official";
  const forceRefresh = Boolean(body.forceRefresh);

  const intent = parseIntent(inputA, inputB);

  const cacheHeader = forceRefresh
    ? "private, no-store"
    : "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

  if (intent.mode === "single") {
    const resolved = await resolveDeviceProfile(intent.a, { regionSku, forceRefresh });
    const result: SingleResult = {
      mode: "single",
      regionSku,
      ...resolved.profile,
      marketLinks: buildMarketLinks(resolved.profile.device.name, resolved.profile.device.category, regionSku),
      peers: selectEcosystemPeers(resolved.profile, null, 16),
      meta: {
        cached: resolved.cached,
        pipeline: [resolved.pipeline],
        model: resolved.model,
        generatedAt: new Date().toISOString(),
        notes: resolved.notes,
      },
    };
    return NextResponse.json(result, { headers: { "Cache-Control": cacheHeader } });
  }

  const [resA, resB] = await Promise.all([
    resolveDeviceProfile(intent.a, { regionSku, forceRefresh }),
    resolveDeviceProfile(intent.b, { regionSku, forceRefresh }),
  ]);

  const { verdict, comparisonRows, powerTcoNote } = compareDevices(resA.profile, resB.profile, regionSku);

  const compareResult: CompareResult = {
    mode: "compare",
    regionSku,
    a: resA.profile,
    b: resB.profile,
    verdict,
    comparisonRows,
    powerTcoNote,
    marketLinks: {
      a: buildMarketLinks(resA.profile.device.name, resA.profile.device.category, regionSku),
      b: buildMarketLinks(resB.profile.device.name, resB.profile.device.category, regionSku),
    },
    peers: selectEcosystemPeers(resA.profile, resB.profile, 16),
    meta: {
      cached: resA.cached && resB.cached,
      pipeline: [resA.pipeline, resB.pipeline],
      model: resA.model ?? resB.model,
      generatedAt: new Date().toISOString(),
      notes: [...resA.notes.map((n) => `[A] ${n}`), ...resB.notes.map((n) => `[B] ${n}`)],
    },
  };

  return NextResponse.json(compareResult, { headers: { "Cache-Control": cacheHeader } });
}
