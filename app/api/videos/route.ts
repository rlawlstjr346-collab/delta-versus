import { NextResponse } from "next/server";
import { CATEGORY_LABEL, detectCategory } from "@/lib/category";
import { parseIntent } from "@/lib/intent";
import { resolveVideoBuckets } from "@/lib/youtube";
import type { CategoryKey } from "@/lib/types";

const VALID_CATEGORIES = new Set<CategoryKey>(Object.keys(CATEGORY_LABEL) as CategoryKey[]);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawQ = (searchParams.get("q") ?? searchParams.get("a") ?? "").trim();
  const rawB = (searchParams.get("b") ?? "").trim();

  if (!rawQ) {
    return NextResponse.json({ error: "조회할 기기명(q)이 필요합니다." }, { status: 400 });
  }

  const intent = parseIntent(rawQ, rawB);
  const langParam = searchParams.get("lang");
  const lang: "ko" | "global" = langParam === "global" ? "global" : "ko";

  const rawCat = searchParams.get("category") ?? "";
  const category: CategoryKey = VALID_CATEGORIES.has(rawCat as CategoryKey)
    ? (rawCat as CategoryKey)
    : detectCategory(intent.a);

  const forceRefresh = searchParams.get("refresh") === "1" || searchParams.get("forceRefresh") === "true";
  const excludeShorts = searchParams.get("excludeShorts") !== "0";

  const result = await resolveVideoBuckets({
    mode: intent.mode,
    a: intent.a,
    b: intent.b,
    category,
    lang,
    excludeShorts,
    forceRefresh,
  });

  const cacheHeader = forceRefresh
    ? "private, no-store"
    : "public, max-age=600, s-maxage=86400, stale-while-revalidate=86400";

  return NextResponse.json(result, { headers: { "Cache-Control": cacheHeader } });
}
