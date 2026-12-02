import { NextResponse } from "next/server";
import { resolveDeviceQuery } from "@/lib/resolver";
import { buildUniversalDanawaUrl, buildUniversalKreamUrl } from "@/lib/universal";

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

function buildFoundPayload(
  res: Extract<Awaited<ReturnType<typeof resolveDeviceQuery>>, { status: "found" }>
) {
  return {
    status: "found" as const,
    source: res.source,
    unverifiedFallback: Boolean(res.unverifiedFallback),
    device: res.device,
    universal: res.universal,
    pinnedTrimId: res.pinnedTrimId,
    inspectionPoints: res.universal.checkPoints,
    kreamUrl: buildUniversalKreamUrl(res.universal),
    danawaUrl: buildUniversalDanawaUrl(res.universal),
  };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? url.searchParams.get("a") ?? "").trim();
  const b = (url.searchParams.get("b") ?? "").trim();
  const forceRefresh = url.searchParams.get("refresh") === "1" || url.searchParams.get("refresh") === "true";

  if (!q) {
    return NextResponse.json(
      { error: "조회할 기기명(?q=...)이 필요합니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!b) {
    const res = await resolveDeviceQuery(q, { forceRefresh });
    if (res.status === "not_found") {
      return NextResponse.json(
        { mode: "single", status: "not_found", query: res.query, reason: res.reason, suggestions: res.suggestions },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }
    const isUnverified = Boolean(res.unverifiedFallback);
    return NextResponse.json(
      {
        mode: "single",
        ...buildFoundPayload(res),
      },
      { status: 200, headers: forceRefresh || isUnverified ? NO_STORE_HEADERS : PUBLIC_HEADERS }
    );
  }

  const [resA, resB] = await Promise.all([
    resolveDeviceQuery(q, { forceRefresh }),
    resolveDeviceQuery(b, { forceRefresh }),
  ]);
  const anyMissing = resA.status === "not_found" || resB.status === "not_found";
  const anyUnverified =
    (resA.status === "found" && Boolean(resA.unverifiedFallback)) ||
    (resB.status === "found" && Boolean(resB.unverifiedFallback));

  return NextResponse.json(
    {
      mode: "compare",
      status: anyMissing ? "partial_or_not_found" : "found",
      a: resA.status === "found" ? buildFoundPayload(resA) : resA,
      b: resB.status === "found" ? buildFoundPayload(resB) : resB,
    },
    { status: 200, headers: anyMissing || forceRefresh || anyUnverified ? NO_STORE_HEADERS : PUBLIC_HEADERS }
  );
}
