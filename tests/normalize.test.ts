import { describe, expect, it } from "vitest";
import { buildSpec, chipKey, collectBenchmarks, findBench, mergeBenchmarks, missingBenchChips, verifyBenchmark, type Doc } from "@/lib/normalize";
import { focusText } from "@/lib/search";
import { parseJsonText } from "@/lib/gemini";

const docs: Doc[] = [
  { url: "https://a.example/t480", title: "T480 review", text: "ThinkPad T480 with Core i5-8250U. Geekbench 6 single 1,212 multi 3813. Weight 1.58 kg" },
  { url: "https://b.example/mx150", title: "MX150", text: "GeForce MX150 Geekbench 6 OpenCL score 10175 points" },
];

const raw = {
  found: true,
  name: "Lenovo ThinkPad T480",
  brand: "Lenovo",
  category: "laptop",
  evidenceUrls: ["https://a.example/t480", "https://not-fetched.example/x"],
  variants: [
    {
      label: "2018",
      year: 2018,
      cpus: [{ name: "Intel Core i5-8250U", detail: "4코어" }, { name: "Intel Core i7-8550U" }],
      gpus: [{ name: "Intel UHD Graphics 620", kind: "integrated" }, { name: "NVIDIA GeForce MX150", kind: "discrete" }],
      displays: [{ label: "14형 FHD IPS", sizeInch: 14, brightnessNits: 250 }],
      rams: [{ label: "8GB", gb: 8 }],
      storages: [{ label: "256GB SSD", gb: 256 }],
      batteries: [{ label: "24Wh + 72Wh", wh: 96 }],
      physical: { weightG: 1580, thicknessMm: 0, bogus: 3 },
      specGroups: [{ title: "포트", rows: [{ label: "USB-C", value: "Thunderbolt 3" }, { label: "", value: "x" }] }],
    },
  ],
  benchmarks: [
    { chip: "Intel Core i5-8250U", key: "gb6Single", name: "Geekbench 6 Single-Core", value: 1212, url: "https://a.example/t480" },
    { chip: "Intel Core i5-8250U", key: "gb6Multi", name: "Geekbench 6 Multi-Core", value: "3,813", url: "https://a.example/t480" },
    // 문서에 없는 숫자 → 버린다
    { chip: "Intel Core i7-8550U", key: "gb6Single", name: "Geekbench 6 Single-Core", value: 1400, url: "https://a.example/t480" },
    // GPU 점수를 CPU 에 붙이면 버린다
    { chip: "Intel Core i5-8250U", key: "gb6Gpu", name: "Geekbench 6 OpenCL", value: 10175, url: "https://b.example/mx150" },
  ],
};

describe("normalize", () => {
  it("chipKey strips vendor words but keeps model distinctions", () => {
    expect(chipKey("Intel® Core™ i5-8250U")).toBe(chipKey("i5-8250U"));
    expect(chipKey("NVIDIA GeForce MX150")).toBe("mx150");
    expect(chipKey("Intel UHD Graphics 620")).not.toBe(chipKey("Intel HD Graphics 620"));
  });

  it("findBench never matches one-letter-different chips", () => {
    const m = new Map([["uhd620", [1]]]);
    expect(findBench("Intel HD Graphics 620", m)).toEqual([]);
    expect(findBench("Intel UHD Graphics 620", m)).toEqual([1]);
  });

  it("rejects a score from a page that never mentions the chip", () => {
    expect(verifyBenchmark(1212, "Intel Core i7-8550U", "https://a.example/t480", docs)).toBeUndefined();
    const listing: Doc = { url: "https://c.example", title: "", text: "Options: i5-8250U, i7-8650U. Geekbench 6 score 1300" };
    expect(verifyBenchmark(1300, "Intel Core i7-8550U", "https://c.example", [listing])).toBeUndefined();
  });

  it("only keeps benchmark numbers literally present in fetched documents", () => {
    expect(verifyBenchmark(1212, "i5-8250U", "https://a.example/t480", docs)).toBe("https://a.example/t480");
    expect(verifyBenchmark(1400, "i7-8550U", "https://a.example/t480", docs)).toBeUndefined();
    // URL 이 틀려도 칩 이름과 숫자가 함께 있는 문서로 옮긴다
    expect(verifyBenchmark(10175, "MX150", "https://wrong.example", docs)).toBe("https://b.example/mx150");
  });

  it("builds a spec with independent CTO parts and verified benchmarks", () => {
    const spec = buildSpec(raw, docs, "t480")!;
    expect(spec.name).toBe("Lenovo ThinkPad T480");
    const v = spec.variants[0];
    expect(v.cpus.map((c) => c.name)).toEqual(["Intel Core i5-8250U", "Intel Core i7-8550U"]);
    expect(v.cpus[0].benchmarks.map((b) => [b.key, b.value])).toEqual([["gb6Single", 1212], ["gb6Multi", 3813]]);
    expect(v.cpus[1].benchmarks).toEqual([]);
    expect(v.gpus[1].kind).toBe("discrete");
    expect(v.physical).toEqual({ weightG: 1580 });
    expect(v.specGroups[0].rows).toHaveLength(1);
    expect(spec.sources.map((s) => s.url)).toEqual(["https://a.example/t480"]);
  });

  it("returns null (not found) without evidence or when found=false", () => {
    expect(buildSpec({ found: false }, docs, "x")).toBeNull();
    expect(buildSpec({ ...raw, evidenceUrls: ["https://not-fetched.example/x"] }, docs, "x")).toBeNull();
    expect(buildSpec({ ...raw, variants: [] }, docs, "x")).toBeNull();
  });

  it("lists chips missing scores and merges enrichment results", () => {
    const spec = buildSpec(raw, docs, "t480")!;
    const missing = missingBenchChips(spec);
    expect(missing).toContainEqual({ name: "Intel Core i7-8550U", part: "cpu" });
    expect(missing).toContainEqual({ name: "NVIDIA GeForce MX150", part: "gpu" });
    const extra = collectBenchmarks([{ chip: "MX150", key: "gb6Gpu", name: "Geekbench 6 OpenCL", api: "OpenCL", value: 10175, url: "https://b.example/mx150" }], docs);
    const merged = mergeBenchmarks(spec, extra);
    expect(merged.variants[0].gpus[1].benchmarks[0]).toMatchObject({ key: "gb6Gpu", value: 10175, name: "Geekbench 6 GPU (OpenCL)" });
  });

  it("focusText keeps windows around the searched chip in long pages", () => {
    const long = "x".repeat(20000) + " Core i5-8250U 1105 " + "y".repeat(20000);
    const out = focusText(long, ["i5-8250U"], 4000);
    expect(out.length).toBeLessThanOrEqual(4000);
    expect(out).toContain("i5-8250U 1105");
  });

  it("parses fenced JSON from model output", () => {
    expect(parseJsonText('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonText('noise {"b":2} tail')).toEqual({ b: 2 });
  });
});

describe("geekbench version guard", () => {
  const doc: Doc = { url: "https://hw.example/mx150", title: "", text: "GeForce MX150 vs UHD 620\nGeekbench 5 (OpenCL) score\n10459 points\nGeekbench 6 (OpenCL) score\nOpenCL compute benchmark\n4591 points\n10175 points" };
  it("rejects a Geekbench 5 number labelled as Geekbench 6", () => {
    const m = collectBenchmarks(
      [
        { chip: "MX150", key: "gb6Gpu", name: "Geekbench 6 OpenCL", value: 10459, url: doc.url },
        { chip: "MX150", key: "gb6Gpu", name: "Geekbench 6 OpenCL", value: 10175, url: doc.url },
        { chip: "MX150", key: "other", name: "Geekbench 5 OpenCL", value: 10459, url: doc.url },
      ],
      [doc],
    );
    expect(m.get("mx150")?.map((b) => [b.key, b.value])).toEqual([["gb6Gpu", 10175], ["other", 10459]]);
  });
});
