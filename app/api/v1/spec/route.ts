import { NextResponse } from "next/server";
import { compareDevices } from "@/lib/compare";
import { parseIntent } from "@/lib/intent";
import { resolveDeviceProfile } from "@/lib/pipeline";
import { buildRefurbishedGuide } from "@/lib/refurbished";
import { buildUniversalVariantConfig } from "@/lib/variants";
import type { RegionSku } from "@/lib/types";

const VALID_REGIONS = new Set<RegionSku>(["kr_official", "cn_import", "global"]);

const PUBLIC_API_HEADERS: Record<string, string> = {
  "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_API_HEADERS });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? url.searchParams.get("a") ?? "").trim();
  const bParam = (url.searchParams.get("b") ?? "").trim();
  const regRaw = url.searchParams.get("region") ?? "kr_official";
  const regionSku: RegionSku = VALID_REGIONS.has(regRaw as RegionSku) ? (regRaw as RegionSku) : "kr_official";

  if (!q) {
    return NextResponse.json(
      { error: "조회할 기기명 쿼리(?q=...)가 필요합니다." },
      { status: 400, headers: PUBLIC_API_HEADERS }
    );
  }

  const intent = parseIntent(q, bParam);

  if (intent.mode === "single") {
    const resolved = await resolveDeviceProfile(intent.a, { regionSku });
    const isUnresolved = resolved.pipeline === "unresolved";
    const variantConfig = buildUniversalVariantConfig(resolved.profile);
    const refurbished = isUnresolved ? null : buildRefurbishedGuide(resolved.profile, null);
    const headers = isUnresolved
      ? { ...PUBLIC_API_HEADERS, "Cache-Control": "private, no-store" }
      : PUBLIC_API_HEADERS;

    return NextResponse.json(
      {
        mode: "single",
        regionSku,
        device: resolved.profile.device,
        ...(resolved.profile.resolution ? { resolution: resolved.profile.resolution } : {}),
        options: {
          cpu: variantConfig.cpuOptions,
          gpu: variantConfig.gpuOptions,
          sku: variantConfig.skuOptions,
        },
        specGroups: resolved.profile.specGroups,
        refurbished,
        meta: {
          cached: resolved.cached,
          pipeline: [resolved.pipeline],
          model: resolved.model,
          generatedAt: new Date().toISOString(),
        },
      },
      { status: 200, headers }
    );
  }

  const [resA, resB] = await Promise.all([
    resolveDeviceProfile(intent.a, { regionSku }),
    resolveDeviceProfile(intent.b, { regionSku }),
  ]);

  const { verdict, comparisonRows, powerTcoNote } = compareDevices(resA.profile, resB.profile, regionSku);

  return NextResponse.json(
    {
      mode: "compare",
      regionSku,
      a: {
        device: resA.profile.device,
        specGroups: resA.profile.specGroups,
        refurbished: buildRefurbishedGuide(resA.profile, null),
      },
      b: {
        device: resB.profile.device,
        specGroups: resB.profile.specGroups,
        refurbished: buildRefurbishedGuide(resB.profile, null),
      },
      verdict,
      comparisonRows,
      powerTcoNote,
      meta: {
        cached: resA.cached && resB.cached,
        pipeline: [resA.pipeline, resB.pipeline],
        model: resA.model ?? resB.model,
        generatedAt: new Date().toISOString(),
      },
    },
    { status: 200, headers: PUBLIC_API_HEADERS }
  );
}
