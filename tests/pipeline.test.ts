import { afterEach, describe, expect, it, vi } from "vitest";
import { parseSearchCards, strictMatch, upperNormal } from "@/lib/geekbench";
import { normalizeDevice } from "@/lib/schema";
import { __resetGeminiState, extractJson, englishQuery, htmlToText, loadCooldowns, isCacheable, parse429, quotaMessage, nameContradictsQuery, parseKeys, pruneToQuery, searchDevice, verifyAgainstEvidence, type D1Like } from "@/lib/spec-search";

afterEach(() => {
  vi.unstubAllGlobals();
  __resetGeminiState();
});

describe("Geekbench 엄격 매칭", () => {
  it("노트북 GPU 와 데스크톱 GPU 를 섞지 않는다", () => {
    expect(strictMatch("NVIDIA GeForce RTX 4060 Laptop GPU", "GeForce RTX 4060")).toBe(false);
    expect(strictMatch("NVIDIA GeForce RTX 4060", "GeForce RTX 4060")).toBe(true);
    expect(strictMatch("NVIDIA GeForce RTX 4060 Ti", "GeForce RTX 4060")).toBe(false);
  });
  it("상위 등급 칩을 하위 칩으로 매칭하지 않는다", () => {
    expect(strictMatch("Apple M4 Pro", "Apple M4")).toBe(false);
    expect(strictMatch("Apple M4 Max", "M4 Max")).toBe(true);
  });
  it("검색 결과 상위 정상 분위수", () => {
    expect(upperNormal([100, 2000, 2100, 2200, 2300, 2400, 2500, 2600])).toBe(2400);
    const cards = parseSearchCards(`<div class='col-12 list-col'><div class='list-col-model'>Mac16,1 Apple M4</div><span class='list-col-text-score'>3,800</span><span class='list-col-text-score'>14,900</span></div>`);
    expect(cards[0].scores).toEqual([3800, 14900]);
  });
});

describe("오류와 '기기 없음' 분리", () => {
  it("Gemini 429 + 백업 실패는 not_found 가 아닌 quota error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    const r = await searchDevice({ GEMINI_API_KEY: "test", AI: { run: async () => { throw new Error("capacity"); } } }, "아무 기기");
    expect(r.status).toBe("error");
    if (r.status === "error") {
      expect(r.code).toBe("quota");
      expect(r.retryable).toBe(true);
    }
  });

  it("네트워크 단절은 network error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    const r = await searchDevice({ GEMINI_API_KEY: "test" }, "아무 기기");
    expect(r).toMatchObject({ status: "error", code: "network" });
  });

  it("그라운딩 검색이 '없음'이라고 답한 경우에만 not_found", async () => {
    const body = { candidates: [{ content: { parts: [{ text: '{"found": false, "reason": "해당 제품이 검색되지 않습니다."}' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: "https://x", title: "example.com" } }] } }] };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(body)));
    const r = await searchDevice({ GEMINI_API_KEY: "test" }, "가상의 기기 9000");
    expect(r).toMatchObject({ status: "not_found" });
  });

  it("코드펜스·꼬리 쉼표가 섞인 JSON 도 파싱한다", () => {
    expect(extractJson('```json\n{"a": [1, 2,],}\n```')).toEqual({ a: [1, 2] });
    expect(extractJson('{"ramGb":, "storageGb":, "x": {"y":}}')).toEqual({ ramGb: null, storageGb: null, x: { y: null } });
  });
});

// ---------------------------------------------------------------------------
// 쿼터 방어막
// ---------------------------------------------------------------------------

const DEVICE_JSON = {
  found: true,
  name: "Mac mini (M5)",
  brand: "Apple",
  domain: "computer",
  variants: [{ label: "기본", year: 2026, metrics: { weightG: 670, powerW: 155 }, tiers: [{ label: "M5", processor: "Apple M5", gpu: "", ramGb: [16, 24], storageGb: [512], metrics: { cpuCores: 10 } }] }],
  specGroups: [],
};
const gemini = (obj: unknown, grounded = false) =>
  Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, ...(grounded ? { groundingMetadata: { groundingChunks: [{ web: { uri: "https://apple.com", title: "apple.com" } }] } } : {}) }] });

function memDb() {
  const rows = new Map<string, string>();
  const db: D1Like = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind: (...a: unknown[]) => ((args = a), stmt),
        first: async () => null,
        all: async () => ({ results: [] }),
        run: async () => {
          if (sql.startsWith("INSERT")) rows.set(String(args[0]), String(args[1]));
          return {};
        },
      };
      return stmt;
    },
  };
  return { db, rows };
}

describe("쿼터 방어막", () => {
  it("콤마로 들어온 여러 키를 중복 없이 분리한다", () => {
    expect(parseKeys({ GEMINI_API_KEY: " a, b ,,a", GEMINI_API_KEYS: "c" })).toEqual(["c", "a", "b"]);
  });

  it("429 가 나면 같은 모델로 다음 키를 즉시 시도한다", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.includes(":generateContent")) return new Response("", { status: 500 });
      const key = (init?.headers as Record<string, string>)["x-goog-api-key"];
      seen.push(`${url.split("/models/")[1].split(":")[0]}|${key}`);
      return key === "k1" ? new Response("{}", { status: 429 }) : gemini(DEVICE_JSON, true);
    }));
    const r = await searchDevice({ GEMINI_API_KEY: "k1,k2" }, "맥미니 m5");
    expect(r.status).toBe("found");
    expect(seen.slice(0, 2)).toEqual(["gemini-2.5-flash-lite|k1", "gemini-2.5-flash-lite|k2"]);
  });

  it("/v1beta/models 목록에 없거나 404 인 모델은 체인에서 뺀다", async () => {
    const called: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("/v1beta/models?")) return Response.json({ models: [{ name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: ["generateContent"] }, { name: "models/gemini-3-flash-preview", supportedGenerationMethods: ["generateContent"] }] });
      if (!url.includes(":generateContent")) return new Response("", { status: 500 });
      const m = url.split("/models/")[1].split(":")[0];
      called.push(m);
      return m === "gemini-3.5-flash-lite" ? new Response("{}", { status: 404 }) : gemini(DEVICE_JSON, true);
    }));
    await searchDevice({ GEMINI_API_KEY: "k" }, "맥미니 m5");
    expect(called).toEqual(["gemini-3.5-flash-lite", "gemini-3-flash-preview"]);
    called.length = 0;
    await searchDevice({ GEMINI_API_KEY: "k" }, "맥미니 m5");
    expect(called).toEqual(["gemini-3-flash-preview"]);
  });

  it("공개 근거가 충분하면 googleSearch 없이 JSON 모드로 파싱하고 D1 에 저장한다", async () => {
    const wiki = "The Mac mini with the Apple M5 chip weighs 670 g and has a 10-core CPU. ".repeat(30);
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("en.wikipedia.org") && url.includes("list=search")) return Response.json({ query: { search: [{ title: "Mac mini" }] } });
      if (url.includes("en.wikipedia.org")) return Response.json({ parse: { title: "Mac mini", text: `<p>${wiki}</p>` } });
      if (url.includes(":generateContent")) {
        bodies.push(JSON.parse(String(init?.body)));
        return gemini(DEVICE_JSON);
      }
      return new Response("", { status: 404 });
    }));
    const { db, rows } = memDb();
    const r = await searchDevice({ GEMINI_API_KEY: "k", DB: db }, "맥미니 m5");
    expect(r.status).toBe("found");
    if (r.status === "found") expect(r.device.provenance).toBe("sourced");
    expect(bodies).toHaveLength(1);
    expect(bodies[0].tools).toBeUndefined();
    expect(bodies[0].generationConfig).toMatchObject({ responseMimeType: "application/json", thinkingConfig: { thinkingBudget: 0 } });
    expect([...rows.keys()].every((k) => k.startsWith("clean_v1:"))).toBe(true);
    expect(rows.size).toBeGreaterThan(0);
  });

  it("근거에 없는 칩을 내놓으면 그라운딩으로 승격한다", async () => {
    const wiki = "The Mac mini with the Apple M4 chip weighs 670 g. ".repeat(40);
    const modes: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("en.wikipedia.org") && url.includes("list=search")) return Response.json({ query: { search: [{ title: "Mac mini" }] } });
      if (url.includes("en.wikipedia.org")) return Response.json({ parse: { title: "Mac mini", text: `<p>${wiki}</p>` } });
      if (url.includes(":generateContent")) {
        const grounded = !!JSON.parse(String(init?.body)).tools;
        modes.push(grounded ? "grounded" : "json");
        return gemini(DEVICE_JSON, grounded);
      }
      return new Response("", { status: 404 });
    }));
    const r = await searchDevice({ GEMINI_API_KEY: "k" }, "맥미니 m5");
    expect(modes).toEqual(["json", "grounded"]);
    if (r.status === "found") expect(r.device.provenance).toBe("grounded");
  });

  it("임시 백업 결과는 D1 에 저장하지 않는다", async () => {
    const wiki = "The Mac mini with the Apple M5 chip weighs 670 g and has a 10-core CPU. ".repeat(30);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("en.wikipedia.org") && url.includes("list=search")) return Response.json({ query: { search: [{ title: "Mac mini" }] } });
      if (url.includes("en.wikipedia.org")) return Response.json({ parse: { title: "Mac mini", text: `<p>${wiki}</p>` } });
      if (url.includes(":generateContent")) return new Response("{}", { status: 429 });
      return new Response("", { status: 404 });
    }));
    const { db, rows } = memDb();
    const r = await searchDevice({ GEMINI_API_KEY: "k", DB: db, AI: { run: async () => ({ response: DEVICE_JSON }) } }, "맥미니 m5");
    expect(r.status).toBe("found");
    if (r.status === "found") expect(r.device.provenance).toBe("backup");
    expect([...rows.keys()].filter((k) => k.startsWith("clean_v1:"))).toHaveLength(0);
  });

  it("교차검증·캐시 판정 규칙", () => {
    const d = normalizeDevice({ raw: DEVICE_JSON, provenance: "sourced", sources: [] })!;
    expect(verifyAgainstEvidence(d, "Apple M5 Mac mini")).toBe(true);
    expect(verifyAgainstEvidence(d, "Apple M4 Mac mini")).toBe(false);
    const noTok = normalizeDevice({ raw: { ...DEVICE_JSON, name: "MacBook Pro (14-inch, 2024)" }, provenance: "sourced", sources: [] })!;
    expect(verifyAgainstEvidence(noTok, "MacBook Pro 14-inch with Apple M5")).toBe(true);
    expect(verifyAgainstEvidence(noTok, "MacBook Air with Apple M5")).toBe(false);
    expect(isCacheable(d)).toBe(true);
    expect(isCacheable({ ...d, provenance: "backup" })).toBe(false);
    const mixed = normalizeDevice({ raw: { ...DEVICE_JSON, variants: [...DEVICE_JSON.variants, { label: "M6", tiers: [{ label: "M6", processor: "Apple M6" }] }] }, provenance: "sourced", sources: [] })!;
    expect(pruneToQuery(mixed, "맥미니 m5").variants.map((v) => v.label)).toEqual(["기본"]);
    expect(englishQuery("맥북에어 15 m4")).toBe("MacBook Air 15 m4");
    expect(nameContradictsQuery("Mac mini (M6 or M5 Pro)", "맥미니 m5")).toBe(true);
    expect(nameContradictsQuery("Mac mini (M5)", "맥미니 m5")).toBe(false);
  });
});

describe("한도 초과 안내 · 캐시 활용", () => {
  it("429 본문의 retryDelay 와 일일 한도 종류를 읽는다", async () => {
    const res = Response.json({ error: { details: [
      { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] },
      { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "73393s" },
    ] } }, { status: 429 });
    expect(await parse429(res)).toEqual({ retryAfterSec: 73393, quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" });
    expect(quotaMessage(73393)).toContain("약 21시간 후");
    expect(quotaMessage(90)).toContain("약 2분 후");
  });

  it("일일 한도로 막힌 모델은 쿨다운 동안 다시 호출하지 않는다", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (!url.includes(":generateContent")) return new Response("", { status: 404 });
      calls++;
      return Response.json({ error: { details: [{ "@type": "x.RetryInfo", retryDelay: "3600s" }] } }, { status: 429 });
    }));
    const r1 = await searchDevice({ GEMINI_API_KEY: "k" }, "맥미니 m5");
    const first = calls;
    const r2 = await searchDevice({ GEMINI_API_KEY: "k" }, "맥미니 m5");
    expect(calls).toBe(first);
    expect(r1).toMatchObject({ status: "error", code: "quota", retryAfterSec: 3600 });
    expect(r2).toMatchObject({ status: "error", code: "quota" });
  });

  it("한도 초과 시 만료된 캐시라도 stale 로 보여 준다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    const old = JSON.stringify(normalizeDevice({ raw: DEVICE_JSON, provenance: "grounded", sources: [] }));
    const db: D1Like = { prepare: () => { const st = { bind: () => st, first: async () => ({ payload: old, updated_at: 1 }), all: async () => ({ results: [] }), run: async () => ({}) }; return st as never; } };
    const r = await searchDevice({ GEMINI_API_KEY: "k", DB: db }, "맥미니 m5");
    expect(r).toMatchObject({ status: "found", cached: true, stale: true });
  });

  it("캐시가 없으면 비슷한 캐시 기기를 추천한다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    const db: D1Like = { prepare: () => { const st = { bind: () => st, first: async () => null, all: async () => ({ results: [{ name: "Mac mini (M4)" }] }), run: async () => ({}) }; return st as never; } };
    const r = await searchDevice({ GEMINI_API_KEY: "k", DB: db }, "맥미니 m5");
    expect(r).toMatchObject({ status: "error", code: "quota", suggestions: ["Mac mini (M4)"] });
  });

  it("위키 HTML 의 스펙 표를 텍스트 행으로 살린다", () => {
    const t = htmlToText('<table><tr><th>Chip</th><td>Apple M2<sup>[3]</sup></td></tr><tr><th>Memory</th><td>8 GB<br>16 GB</td></tr></table>');
    expect(t).toContain("Chip | Apple M2");
    expect(t).toContain("Memory | 8 GB / 16 GB");
  });
});

describe("isolate 간 쿨다운 공유", () => {
  it("일일 한도 쿨다운을 quota_v1: 로 D1 에 남기고, 다른 isolate 가 읽어 호출을 건너뛴다", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (!url.includes(":generateContent")) return new Response("", { status: 404 });
      return Response.json({ error: { details: [{ "@type": "x.RetryInfo", retryDelay: "73000s" }] } }, { status: 429 });
    }));
    const { db, rows } = memDb();
    await searchDevice({ GEMINI_API_KEY: "k", DB: db }, "맥미니 m5");
    const keys = [...rows.keys()];
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((k) => k.startsWith("quota_v1:"))).toBe(true);

    // 새 isolate 를 흉내: 메모리 초기화 후 D1 에서 읽어 온다
    __resetGeminiState();
    const until = Date.now() + 3_600_000;
    const shared: D1Like = { prepare: () => { const st = { bind: () => st, first: async () => null, all: async () => ({ results: keys.map((k) => ({ cache_key: k, updated_at: until })) }), run: async () => ({}) }; return st as never; } };
    await loadCooldowns(shared);
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes(":generateContent")) calls++;
      return new Response("", { status: 404 });
    }));
    const r = await searchDevice({ GEMINI_API_KEY: "k", DB: shared }, "맥미니 m5");
    expect(calls).toBe(0);
    expect(r).toMatchObject({ status: "error", code: "quota" });
  });
});
