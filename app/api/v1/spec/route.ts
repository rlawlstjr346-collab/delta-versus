import { getEnv } from "@/lib/env";
import { resolveRefurbSpec } from "@/lib/refurb";
import { NOT_FOUND_MESSAGE, STAGES, type StageEvent } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/spec?q=기기명[&refresh=1][&stream=1]
 * KREAM 리퍼비시 전용 사전 검증 스펙 DB(data/kream-refurb-specs.json + D1)만 조회한다.
 * 런타임 외부 웹 수집(Tavily · Gemini 합성)은 사용하지 않는다.
 * stream=1 이면 진행 단계를 NDJSON 으로 흘려보내고 마지막 줄에 결과를 보낸다.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const refresh = url.searchParams.get("refresh") === "1";
  const stream = url.searchParams.get("stream") === "1";
  if (!q) return Response.json({ found: false, message: NOT_FOUND_MESSAGE }, { status: 400 });
  const env = await getEnv();

  if (!stream) {
    try {
      return Response.json(await resolveRefurbSpec(env.DB, q, { refresh }));
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 502 });
    }
  }

  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: StageEvent) => controller.enqueue(enc.encode(JSON.stringify(ev) + "\n"));
      try {
        const data = await resolveRefurbSpec(env.DB, q, { refresh, onStage: (stage) => send({ type: "stage", stage, label: STAGES[stage - 1] }) });
        send({ type: "result", data });
      } catch (e) {
        send({ type: "error", message: (e as Error).message });
      }
      controller.close();
    },
  });
  return new Response(body, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
