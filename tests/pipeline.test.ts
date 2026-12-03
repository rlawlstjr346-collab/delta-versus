import { afterEach, describe, expect, it, vi } from "vitest";
import chips from "@/lib/geekbench-chips.json";
import { lookupCompute, lookupCpu, normalizeChipName, strictMatch } from "@/lib/geekbench";
import { normalizeDevice } from "@/lib/schema";
import { __resetGeminiState, extractJson, englishQuery, familyWords, missingSiblingChips, mergeSiblingTiers, officialChips, enrichWithGeekbench, htmlToText, numberInEvidence, specLinks, loadCooldowns, isCacheable, parse429, quotaMessage, nameContradictsQuery, parseKeys, pruneToQuery, searchDevice, verifyAgainstEvidence, type D1Like } from "@/lib/spec-search";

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
  it("참조 테이블에서 코어 tier 가 맞는 행을 고르고, 값은 테이블 그대로다", () => {
    const m5pro15 = lookupCpu("Apple M5 Pro", 15)!;
    expect(m5pro15.matched).toBe("Apple M5 Pro 15-Core");
    expect(m5pro15.single).toBe(chips.cpu["Apple M5 Pro 15-Core"].single);
    expect(lookupCpu("Apple M5 Pro", 18)!.matched).toBe("Apple M5 Pro 18-Core");
  });
  it("다른 코어 tier 의 점수를 대신 붙이지 않는다", () => {
    const r = lookupCompute("Apple M5 Pro", 16);
    if (r) expect(r.matched).not.toMatch(/\b(?!16)\d+-Core/);
  });
  it("갤럭시 기기는 갤럭시 전용 칩 행을 쓴다", () => {
    expect(lookupCpu("Snapdragon 8 Elite", null, true)!.matched).toBe("Qualcomm Snapdragon 8 Elite for Galaxy");
    expect(lookupCpu("Snapdragon 8 Elite")!.matched).toBe("Qualcomm Snapdragon 8 Elite");
  });
  it("데스크톱 RTX 와 Laptop 을 구분한다", () => {
    expect(lookupCompute("NVIDIA GeForce RTX 5080")!.matched).toBe("NVIDIA GeForce RTX 5080");
    expect(lookupCompute("NVIDIA GeForce RTX 5080 Laptop GPU")!.matched).toBe("NVIDIA GeForce RTX 5080 Laptop");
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
    expect(nameContradictsQuery("Mac mini (M6 or M5 Pro)", "맥미니 m5")).toBe(false);
    expect(nameContradictsQuery("Mac mini (M6)", "맥미니 m5")).toBe(true);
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

describe("맥미니 m5 공식 통합 라인업", () => {
  const mix = () =>
    normalizeDevice({
      raw: {
        name: "Mac mini (M6 or M5 Pro)",
        brand: "Apple",
        domain: "computer",
        variants: [{ label: "Mac mini (2026)", tiers: [
          { label: "M6", processor: "Apple M6", ramGb: "16,24", metrics: { cpuCores: 12, gpuCores: 12 } },
          { label: "M5 Pro 15코어", processor: "Apple M5 Pro", ramGb: "24,48", metrics: { cpuCores: 15, gpuCores: 16 } },
          { label: "M5 Pro 18코어", processor: "Apple M5 Pro", ramGb: "48,64", metrics: { cpuCores: 18, gpuCores: 20 } },
        ] }],
      },
      provenance: "sourced",
      sources: [],
    })!;
  it("이름이 M6 와 M5 Pro 를 함께 부르면 둘 다 남기고 M5 Pro 를 기본 선택으로 올린다", () => {
    const d = pruneToQuery(mix(), "맥미니 m5");
    expect(d.variants[0].tiers.map((t) => t.processor)).toEqual(["Apple M5 Pro", "Apple M5 Pro", "Apple M6"]);
  });
  it("공식 통합이 아닌데 다른 칩만 섞이면 여전히 걸러낸다", () => {
    const d = pruneToQuery({ ...mix(), name: "Mac mini (M5 Pro)" }, "맥미니 m5");
    expect(d.variants[0].tiers.map((t) => t.processor)).toEqual(["Apple M5 Pro", "Apple M5 Pro"]);
  });
  it("제품명이 짧아도 같은 모델의 다른 칩 구성이 근거에 있으면 남긴다", () => {
    const d = pruneToQuery({ ...mix(), name: "Mac mini" }, "맥미니 m5", "Mac mini Apple M6 chip … Apple M5 Pro chip");
    expect(d.variants[0].tiers.map((t) => t.processor)).toEqual(["Apple M5 Pro", "Apple M5 Pro", "Apple M6"]);
    expect(pruneToQuery({ ...mix(), name: "Mac mini" }, "맥미니 m5", "Apple M5 Pro chip only").variants[0].tiers).toHaveLength(2);
    // 별도 variant 로 나뉘어도 공식 사양서에 함께 있으면 남긴다
    const split = { ...mix(), name: "Mac mini", variants: [{ ...mix().variants[0], id: "v0", label: "Mac mini (M6)", tiers: [mix().variants[0].tiers[0]] }, { ...mix().variants[0], id: "v1", label: "Mac mini (M5 Pro)", tiers: mix().variants[0].tiers.slice(1) }] };
    expect(pruneToQuery(split, "맥미니 m5", "Apple M6 chip … Apple M5 Pro chip").variants.map((v) => v.label)).toEqual(["Mac mini (M5 Pro)", "Mac mini (M6)"]);
    expect(pruneToQuery(split, "맥미니 m5").variants.map((v) => v.label)).toEqual(["Mac mini (M5 Pro)"]);
  });
  it("tier 마다 자기 코어 수의 Geekbench 6 점수가 붙는다", async () => {
    const d = await enrichWithGeekbench(pruneToQuery(mix(), "맥미니 m5"));
    const [p15, p18, m6] = d.variants[0].tiers;
    expect(p15.metrics.gb6Multi).toBe(chips.cpu["Apple M5 Pro 15-Core"].multi);
    expect(p18.metrics.gb6Multi).toBe(chips.cpu["Apple M5 Pro 18-Core"].multi);
    expect(m6.metrics.gb6Single).toBe(chips.cpu["Apple M6"].single);
    expect(p15.metrics.gb6Multi).not.toBe(p18.metrics.gb6Multi);
  });
  it("위키 각주에서 공식 기술 사양 링크만 고른다", () => {
    const links = specLinks('<a href="https://support.apple.com/en-us/128108">"Mac mini (M6 or M5 Pro) - Tech Specs"</a><a href="https://www.apple.com/newsroom/x">news</a><a href="https://www.apple.com/mac-mini/specs/">"Mac mini - Technical Specifications"</a>');
    expect(links.map((l) => l.url)).toEqual(["https://support.apple.com/en-us/128108", "https://www.apple.com/mac-mini/specs/"]);
  });
});

describe("표에 없는 신규 칩", () => {
  const unknown = () =>
    normalizeDevice({
      raw: { name: "Zeta Book 9", brand: "Zeta", domain: "computer", variants: [{ label: "기본", tiers: [{ label: "Z1", processor: "Zeta Z1 Quantum", metrics: { gb6Single: 3120, gb6Multi: 15480 } }] }] },
      provenance: "sourced",
      sources: [],
    })!;
  it("근거 본문에 그대로 있는 Geekbench 6 수치만 채택하고 chip_gb6: 에 저장한다", async () => {
    const { db, rows } = memDb();
    const d = await enrichWithGeekbench(unknown(), { db, evidence: "Zeta Z1 Quantum scores 3,120 single-core and 15,480 multi-core in Geekbench 6." });
    expect(d.variants[0].tiers[0].metrics).toMatchObject({ gb6Single: 3120, gb6Multi: 15480 });
    expect([...rows.keys()].some((k) => k.startsWith("chip_gb6:"))).toBe(true);
  });
  it("근거에 없는 숫자(모델 추측)는 버린다", async () => {
    const d = await enrichWithGeekbench(unknown(), { evidence: "Zeta Z1 Quantum is a new chip." });
    expect(d.variants[0].tiers[0].metrics.gb6Single).toBeUndefined();
    expect(numberInEvidence(3120, "score 31200")).toBe(false);
    expect(numberInEvidence(3120, "score 3,120 pts")).toBe(true);
  });
});

describe("칩 이름 표기 정규화", () => {
  it("코어·하이픈·전각·상표 표기 차이로 실측 점수를 놓치지 않는다", () => {
    expect(normalizeChipName("M4 Max 16코어")).toBe("M4 Max 16-core");
    expect(lookupCpu("M4 Max 16코어", 16)!.matched).toBe("Apple M4 Max 16-Core");
    expect(lookupCpu("Ｍ４ Ｍａｘ", 16)!.matched).toBe("Apple M4 Max 16-Core");
    expect(lookupCpu("M4 Max 16C CPU", 16)!.matched).toBe("Apple M4 Max 16-Core");
    expect(lookupCpu("AMD Ryzen™ 7 9800X3D", 8)!.matched).toBe("AMD Ryzen 7 9800X3D");
    expect(lookupCompute("M4 Max 40\u2011core GPU", 40)!.matched).toBe("Apple M4 Max 40-Core GPU");
    expect(lookupCompute("Apple M4 Max 32코어 GPU", 32)!.matched).toBe("Apple M4 Max 32-Core GPU");
    expect(lookupCpu("M5 Pro with 18-core CPU and 20-core GPU", 18)!.matched).toBe("Apple M5 Pro 18-Core");
    expect(lookupCompute("M5 Pro with 18-core CPU and 20-core GPU", 20)!.matched).toBe("Apple M5 Pro 20-Core GPU");
    expect(lookupCpu("Apple M4 Max chip with 14-core CPU", 14)!.matched).toBe("Apple M4 Max 14-Core");
  });
  it("다른 코어 수로 측정된 행은 붙이지 않는다 (미계측 tier 는 null)", () => {
    expect(lookupCpu("Apple M6", 10)).toBeNull();
    expect(lookupCpu("Apple M6", 12)!.single).toBe(chips.cpu["Apple M6"].single);
  });
});

describe("공식 통합 라인업 보강", () => {
  const official = "Chip\nApple M6 chip\n12-core CPU\n12-core GPU\nApple M5 Pro chip\n15-core CPU\n16-core GPU\nConfigurable to:\nM5 Pro with 18-core CPU and 20-core GPU\nMemory\nApple M6 chip\n16GB unified memory";
  const onlyPro = () =>
    normalizeDevice({
      raw: { name: "Mac mini (M6 or M5 Pro)", brand: "Apple", domain: "computer", variants: [{ label: "2026", tiers: [{ label: "M5 Pro 15코어", processor: "Apple M5 Pro", metrics: { cpuCores: 15 } }] }] },
      provenance: "sourced",
      sources: [],
    })!;
  it("공식 사양서 칩 단락을 읽는다", () => {
    expect(officialChips(official)).toEqual(["Apple M6", "Apple M5 Pro"]);
  });
  it("결과에 빠진 같은 계열 칩(M6)을 찾는다", () => {
    // M6 와 "Configurable to: M5 Pro with 18-core CPU" 둘 다 빠져 있다
    expect(missingSiblingChips(onlyPro(), "맥미니 m5", official)).toEqual(["m6", "m5"]);
    const full = normalizeDevice({
      raw: { name: "Mac mini", brand: "Apple", domain: "computer", variants: [{ label: "2026", tiers: [
        { label: "M5 Pro 15", processor: "Apple M5 Pro", metrics: { cpuCores: 15 } },
        { label: "M5 Pro 18", processor: "Apple M5 Pro", metrics: { cpuCores: 18 } },
        { label: "M6", processor: "Apple M6", metrics: { cpuCores: 12 } },
      ] }] },
      provenance: "sourced",
      sources: [],
    })!;
    expect(missingSiblingChips(full, "맥미니 m5", official)).toEqual([]);
    expect(missingSiblingChips(onlyPro(), "맥미니 m5", "Apple M5 Pro chip only")).toEqual([]);
  });
  it("사양서에 있는 칩 등급만 덧붙이고 질의 칩이 기본 선택으로 남는다", () => {
    const raw = { tiers: [{ label: "M6", processor: "Apple M6", ramGb: "16,24,32", metrics: { cpuCores: 12, gpuCores: 12 } }, { label: "M7", processor: "Apple M7", metrics: { cpuCores: 14 } }] };
    const d = pruneToQuery(mergeSiblingTiers(onlyPro(), raw, ["m6", "m7"], official), "맥미니 m5", official);
    const tiers = d.variants[0].tiers;
    expect(tiers.map((t) => t.processor)).toEqual(["Apple M5 Pro", "Apple M6"]);
    expect(new Set(tiers.map((t) => t.id)).size).toBe(2);
    expect(tiers[1].ramGb).toEqual([16, 24, 32]);
  });
  it("맥미니 m6 질의는 M6 가 기본 선택", () => {
    const d = pruneToQuery(mergeSiblingTiers(onlyPro(), { tiers: [{ label: "M6", processor: "Apple M6", metrics: { cpuCores: 12 } }] }, ["m6"], official), "맥미니 m6", official);
    expect(d.variants[0].tiers[0].processor).toBe("Apple M6");
    expect(d.variants[0].tiers.length).toBe(2);
  });
  it("제품군 단어에서 칩 등급어를 뺀다", () => {
    expect(familyWords("Mac Studio m4 Max")).toEqual(["mac", "studio"]);
    expect(familyWords("iPad mini a17 Pro")).toEqual(["ipad", "mini"]);
    expect(familyWords("MacBook Pro m2")).toEqual(["macbook", "pro"]);
  });
});

describe("같은 칩 등급 병합", () => {
  it("공식 사양표 열(Model 1~3)로 쪼개진 같은 칩 구성을 하나로 합친다", async () => {
    const { mergeSameChipTiers } = await import("@/lib/spec-search");
    const d = normalizeDevice({
      raw: { name: "Mac mini", brand: "Apple", domain: "computer", variants: [{ label: "2026", tiers: [
        { label: "M6", processor: "Apple M6", ramGb: "16", storageGb: "256", metrics: { cpuCores: 12, gpuCores: 12 } },
        { label: "M6 24GB", processor: "Apple M6 chip", ramGb: "24,32", storageGb: "512", metrics: { cpuCores: 12, gpuCores: 12 } },
        { label: "M5 Pro", processor: "Apple M5 Pro", ramGb: "24", metrics: { cpuCores: 15, gpuCores: 16 } },
        { label: "M5 Pro 18", processor: "Apple M5 Pro", ramGb: "48", metrics: { cpuCores: 18, gpuCores: 20 } },
      ] }] },
      provenance: "sourced",
      sources: [],
    })!;
    const tiers = mergeSameChipTiers(d).variants[0].tiers;
    expect(tiers.map((t) => `${t.processor}/${t.metrics.cpuCores}`)).toEqual(["Apple M6/12", "Apple M5 Pro/15", "Apple M5 Pro/18"]);
    expect(tiers[0].ramGb).toEqual([16, 24, 32]);
    expect(tiers[0].storageGb).toEqual([256, 512]);
  });
});

describe("Apple 사양서 HTML 엔티티", () => {
  it("16진 엔티티(&#x2011;)·nbsp 를 풀어 구성 업그레이드를 읽는다", async () => {
    const { officialConfigs } = await import("@/lib/spec-search");
    const text = htmlToText('<li>Apple M5 Pro chip</li><li>15&#x2011;core CPU</li><li role="listitem">M5 Pro with 18&#x2011;core CPU and 20&#x2011;core GPU</li>');
    expect(text).toContain("18‑core CPU");
    expect(officialConfigs(text).map((c) => `${c.tokens.join(" ")}/${c.cpu}`)).toEqual(["m5 pro/15", "m5 pro/18"]);
  });
});
