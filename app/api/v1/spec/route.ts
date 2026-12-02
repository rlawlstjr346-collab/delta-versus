import { getSpecEnv, searchDevice, type SearchResult, type Stage } from "@/lib/spec-search";

export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function cacheHeader(r: SearchResult): string {
  return r.status === "found" && r.device.provenance !== "backup" ? "public, max-age=300, s-maxage=3600" : "no-store";
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const refresh = url.searchParams.get("refresh") === "1";
  const stream = url.searchParams.get("stream") === "1";
  if (!q) {
    return Response.json({ status: "error", code: "config", message: "검색할 기기명을 입력해 주세요.", retryable: true }, { status: 400, headers: CORS });
  }
  const env = await getSpecEnv();

  if (!stream) {
    const t0 = Date.now();
    const result = await searchDevice(env, q, { refresh });
    const timing = `${result.status === "found" && result.cached ? "cache" : "search"};dur=${Date.now() - t0}`;
    return Response.json(result, { status: result.status === "error" ? 503 : 200, headers: { ...CORS, "Cache-Control": cacheHeader(result), "Server-Timing": timing } });
  }

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
      try {
        const result = await searchDevice(env, q, { refresh, onStage: (stage: Stage) => send({ type: "stage", stage }) });
        send({ type: "result", result });
      } catch {
        send({ type: "result", result: { status: "error", code: "upstream", message: "검색 중 문제가 생겼습니다. 다시 시도해 주세요.", retryable: true } });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { ...CORS, "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
