import { NextResponse } from "next/server";
import { buildInspectionPoints, buildKreamSearchUrl } from "@/lib/catalog";
import { resolveDeviceQuery } from "@/lib/resolver";

const PUBLIC_HEADERS: Record<string, string> = {
  "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const NO_STORE_HEADERS: Record<string, string> = {
  ...PUBLIC_HEADERS,
  "Cache-Control": "private, no-store",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_HEADERS });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? url.searchParams.get("a") ?? "").trim();
  const b = (url.searchParams.get("b") ?? "").trim();

  if (!q) {
    return NextResponse.json(
      { error: "조회할 기기명(?q=...)이 필요합니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!b) {
    const res = await resolveDeviceQuery(q);
    if (res.status === "not_found") {
      return NextResponse.json(
        { mode: "single", status: "not_found", query: res.query, reason: res.reason, suggestions: res.suggestions },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }
    const activeTrim = res.device.trims.find((t) => t.id === res.pinnedTrimId) ?? res.device.trims[0];
    return NextResponse.json(
      {
        mode: "single",
        status: "found",
        source: res.source,
        device: res.device,
        pinnedTrimId: activeTrim.id,
        inspectionPoints: buildInspectionPoints(res.device, activeTrim),
        kreamUrl: buildKreamSearchUrl(res.device, activeTrim),
      },
      { status: 200, headers: PUBLIC_HEADERS }
    );
  }

  const [resA, resB] = await Promise.all([resolveDeviceQuery(q), resolveDeviceQuery(b)]);
  const anyMissing = resA.status === "not_found" || resB.status === "not_found";

  return NextResponse.json(
    {
      mode: "compare",
      status: anyMissing ? "partial_or_not_found" : "found",
      a:
        resA.status === "found"
          ? {
              status: "found",
              source: resA.source,
              device: resA.device,
              pinnedTrimId: resA.pinnedTrimId,
              inspectionPoints: buildInspectionPoints(
                resA.device,
                resA.device.trims.find((t) => t.id === resA.pinnedTrimId) ?? resA.device.trims[0]
              ),
              kreamUrl: buildKreamSearchUrl(
                resA.device,
                resA.device.trims.find((t) => t.id === resA.pinnedTrimId) ?? resA.device.trims[0]
              ),
            }
          : resA,
      b:
        resB.status === "found"
          ? {
              status: "found",
              source: resB.source,
              device: resB.device,
              pinnedTrimId: resB.pinnedTrimId,
              inspectionPoints: buildInspectionPoints(
                resB.device,
                resB.device.trims.find((t) => t.id === resB.pinnedTrimId) ?? resB.device.trims[0]
              ),
              kreamUrl: buildKreamSearchUrl(
                resB.device,
                resB.device.trims.find((t) => t.id === resB.pinnedTrimId) ?? resB.device.trims[0]
              ),
            }
          : resB,
    },
    { status: 200, headers: anyMissing ? NO_STORE_HEADERS : PUBLIC_HEADERS }
  );
}
