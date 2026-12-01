import { NextResponse } from "next/server";
import { resolveDeviceQuery } from "@/lib/resolver";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { inputA?: string; inputB?: string; q?: string };
    const a = (body.inputA ?? body.q ?? "").trim();
    const b = (body.inputB ?? "").trim();

    if (!a) {
      return NextResponse.json({ error: "기기명을 입력해 주세요." }, { status: 400 });
    }

    if (!b) {
      const resA = await resolveDeviceQuery(a);
      return NextResponse.json(
        { mode: "single", a: resA },
        {
          status: 200,
          headers: {
            "Cache-Control": resA.status === "found" ? "public, max-age=300" : "private, no-store",
          },
        }
      );
    }

    const [resA, resB] = await Promise.all([resolveDeviceQuery(a), resolveDeviceQuery(b)]);
    return NextResponse.json(
      { mode: "compare", a: resA, b: resB },
      {
        status: 200,
        headers: {
          "Cache-Control":
            resA.status === "found" && resB.status === "found" ? "public, max-age=300" : "private, no-store",
        },
      }
    );
  } catch {
    return NextResponse.json({ error: "요청 형식을 처리할 수 없습니다." }, { status: 400 });
  }
}
