import { NextResponse } from "next/server";
import { buildInstantSingleResult, tryBuildVerifiedCustomRigFromParsed } from "@/lib/customRig";
import { parseMyDevice, type MyDeviceHints } from "@/lib/parseMyDevice";
import type { RegionSku } from "@/lib/types";

const VALID_REGIONS = new Set<RegionSku>(["kr_official", "cn_import", "global"]);

export async function POST(request: Request) {
  let body: { text?: unknown; hints?: MyDeviceHints; regionSku?: unknown };
  try {
    body = (await request.json()) as { text?: unknown; hints?: MyDeviceHints; regionSku?: unknown };
  } catch {
    return NextResponse.json({ error: "올바른 JSON 요청 본문이 필요합니다." }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text : "";
  const hints: MyDeviceHints = body.hints && typeof body.hints === "object" ? body.hints : {};
  const regionSku: RegionSku =
    typeof body.regionSku === "string" && VALID_REGIONS.has(body.regionSku as RegionSku)
      ? (body.regionSku as RegionSku)
      : "kr_official";

  const parsed = parseMyDevice(text, hints);
  const rig = tryBuildVerifiedCustomRigFromParsed(parsed);
  const singleResult = rig ? buildInstantSingleResult(rig.profile, regionSku, rig.note) : null;

  return NextResponse.json(
    {
      parsed,
      profile: rig?.profile ?? null,
      singleResult,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
