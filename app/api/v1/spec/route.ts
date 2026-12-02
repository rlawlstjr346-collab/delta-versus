import { NextResponse } from "next/server";
import { hasLegacyContamination } from "@/lib/compiler";
import { resolveDeviceQuery } from "@/lib/resolver";
import { SPEC_SCHEMA_VERSION } from "@/lib/types";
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
  const sv = url.searchParams.get("sv") ?? "";
  const isCurrentSchemaReq = sv === SPEC_SCHEMA_VERSION;

  if (!q) {
    return NextResponse.json(
      { error: "조회할 기기명(?q=...)이 필요합니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const resolveFreshIfPolluted = async (queryStr: string) => {
    const first = await resolveDeviceQuery(queryStr, { forceRefresh });
    if (first.status === "found" && hasLegacyContamination(first.universal) && !forceRefresh) {
      return resolveDeviceQuery(queryStr, { forceRefresh: true });
    }
    return first;
  };

  if (!b) {
    const res = await resolveFreshIfPolluted(q);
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
        schemaVersion: SPEC_SCHEMA_VERSION,
        ...buildFoundPayload(res),
      },
      {
        status: 200,
        headers: forceRefresh || isUnverified || !isCurrentSchemaReq ? NO_STORE_HEADERS : PUBLIC_HEADERS,
      }
    );
  }

  const [resA, resB] = await Promise.all([resolveFreshIfPolluted(q), resolveFreshIfPolluted(b)]);
  const anyMissing = resA.status === "not_found" || resB.status === "not_found";
  const anyUnverified =
    (resA.status === "found" && Boolean(resA.unverifiedFallback)) ||
    (resB.status === "found" && Boolean(resB.unverifiedFallback));

  return NextResponse.json(
    {
      mode: "compare",
      schemaVersion: SPEC_SCHEMA_VERSION,
      status: anyMissing ? "partial_or_not_found" : "found",
      a: resA.status === "found" ? buildFoundPayload(resA) : resA,
      b: resB.status === "found" ? buildFoundPayload(resB) : resB,
    },
    {
      status: 200,
      headers: anyMissing || forceRefresh || anyUnverified || !isCurrentSchemaReq ? NO_STORE_HEADERS : PUBLIC_HEADERS,
    }
  );
}
