import { describe, expect, it } from "vitest";
import { chipLookupCandidates, lookupD1Benchmarks, type ChipBenchRow } from "@/lib/bench";
import type { D1Like } from "@/lib/env";
import { inferSourceCategory, lookupAlias, type AliasRow } from "@/lib/lineage";
import { chipKey, classifySourceKind, cleanNoise } from "@/lib/normalize";
import { isBlockedSpecUrl } from "@/lib/search";

function mockD1(benchRows: ChipBenchRow[], aliasRows: AliasRow[]): D1Like {
  return {
    prepare(sql: string) {
      const exec = (vals: unknown[]) => ({
        async first<T>() {
          if (sql.includes("FROM alias_dictionary")) {
            const hit = aliasRows.find((r) => r.alias_key === vals[0]);
            return (hit ?? null) as T | null;
          }
          return null;
        },
        async all<T>() {
          if (sql.includes("FROM chip_benchmarks")) {
            const set = new Set(vals.map(String));
            return { results: benchRows.filter((r) => set.has(r.chip_key)) as unknown as T[] };
          }
          return { results: [] };
        },
        async run() {
          return { success: true };
        },
      });
      return {
        bind: (...vals: unknown[]) => exec(vals),
        ...exec([]),
      };
    },
  };
}

describe("Tier 3 URL filtering & source classification", () => {
  it("blocks polluted/failing spec URLs and allows verified golden sources", () => {
    expect(isBlockedSpecUrl("https://browser.geekbench.com/v6/cpu/1234")).toBe(true);
    expect(isBlockedSpecUrl("https://www.geekbench.com/")).toBe(true);
    expect(isBlockedSpecUrl("https://www.cpu-monkey.com/en/cpu-intel")).toBe(true);
    expect(isBlockedSpecUrl("https://cpu.userbenchmark.com/Compare/a/b")).toBe(true);
    expect(isBlockedSpecUrl("https://www.rtings.com/camera/reviews/sony/a7c-ii")).toBe(true);
    expect(isBlockedSpecUrl("https://www.techpowerup.com/gpu-specs/rtx-2000-mobile-ada-generation.c4093")).toBe(true);
    expect(isBlockedSpecUrl("https://www.dpreview.com/products/sony/slrs/sony_a7cii/specifications")).toBe(true);
    expect(isBlockedSpecUrl("https://psref.lenovo.com/Detail/ThinkPad_T480?M=20L50011US")).toBe(true);

    // 허용해야 할 황금 소스
    expect(isBlockedSpecUrl("https://psref.lenovo.com/syspool/Sys/PDF/ThinkPad/ThinkPad_T480/ThinkPad_T480_Spec.PDF")).toBe(false);
    expect(isBlockedSpecUrl("https://everymac.com/systems/apple/mac_mini/specs/mac-mini-m5-pro-18-core-cpu-20-core-gpu-2026-specs.html")).toBe(false);
    expect(isBlockedSpecUrl("https://www.gsmarena.com/samsung_galaxy_s25_ultra-13322.php")).toBe(false);
    expect(isBlockedSpecUrl("https://www.dpreview.com/products/sony/slrs/sony_a7cii")).toBe(false);
    expect(isBlockedSpecUrl("https://www.dpreview.com/reviews/sony-a7c-ii-review")).toBe(false);
    expect(isBlockedSpecUrl("https://www.displayspecifications.com/en/model/25df2a36")).toBe(false);
    expect(isBlockedSpecUrl("https://www.techpowerup.com/cpu-specs/core-ultra-7-258v.c3795")).toBe(false);
  });

  it("classifies source kinds for UI badges", () => {
    expect(classifySourceKind("https://psref.lenovo.com/syspool/Sys/PDF/ThinkPad/ThinkPad_T480/ThinkPad_T480_Spec.PDF")).toBe("official");
    expect(classifySourceKind("https://everymac.com/systems/apple/mac_mini/all-apple-silicon-mac-mini-models.html")).toBe("encyclopedia");
    expect(classifySourceKind("https://www.gsmarena.com/samsung_galaxy_s25_ultra-13322.php")).toBe("encyclopedia");
    expect(classifySourceKind("https://en.wikipedia.org/wiki/ThinkPad_X1_series")).toBe("wiki");
    expect(classifySourceKind("https://browser.geekbench.com/processor-benchmarks")).toBe("benchmark");
    expect(classifySourceKind("https://www.notebookcheck.net/Mobile-Processors-Benchmark-List.2436.0.html")).toBe("benchmark");
  });

  it("strips trademark and PSREF PDF private-use glyph noise", () => {
    expect(cleanNoise("Intel(R) Core(TM) Ultra 7 258V ®™ \uf8e8")).toBe("Intel Core Ultra 7 258V");
  });
});

describe("Tier 1 D1 chip_benchmarks 0ms join", () => {
  const rows: ChipBenchRow[] = [
    {
      chip_key: "i58250u",
      part: "cpu",
      display_name: "Intel Core i5-8250U",
      cores_info: "4 cores",
      gb6_single: 1209,
      gb6_multi: 3813,
      gb6_opencl: null,
      gb6_metal: null,
      gb6_vulkan: null,
      cinebench_r23_multi: 3450,
      timespy_graphics: null,
      blender_median: null,
      source_url: "https://browser.geekbench.com/processor-benchmarks",
      source_name: "Geekbench 6",
    },
    {
      chip_key: "rtxpro2000",
      part: "gpu",
      display_name: "NVIDIA RTX PRO 2000",
      cores_info: null,
      gb6_single: null,
      gb6_multi: null,
      gb6_opencl: 101564,
      gb6_metal: null,
      gb6_vulkan: null,
      cinebench_r23_multi: null,
      timespy_graphics: 9120,
      blender_median: null,
      source_url: "https://www.notebookcheck.net/Mobile-Graphics-Cards-Benchmark-List.844.0.html",
      source_name: "Notebookcheck",
    },
    {
      chip_key: "m5pro18",
      part: "cpu",
      display_name: "Apple M5 Pro 18-core",
      cores_info: "18 cores",
      gb6_single: 4298,
      gb6_multi: 28898,
      gb6_opencl: null,
      gb6_metal: null,
      gb6_vulkan: null,
      cinebench_r23_multi: null,
      timespy_graphics: null,
      blender_median: null,
      source_url: "https://browser.geekbench.com/mac-benchmarks",
      source_name: "Geekbench 6 Mac",
    },
    {
      chip_key: "m5pro",
      part: "gpu",
      display_name: "Apple M5 Pro",
      cores_info: null,
      gb6_single: null,
      gb6_multi: null,
      gb6_opencl: 83413,
      gb6_metal: 131358,
      gb6_vulkan: null,
      cinebench_r23_multi: null,
      timespy_graphics: null,
      blender_median: null,
      source_url: "https://browser.geekbench.com/metal-benchmarks",
      source_name: "Geekbench 6 Metal",
    },
  ];

  it("generates accurate lookup keys and joins CPU/GPU benchmarks cleanly", async () => {
    expect(chipLookupCandidates("NVIDIA RTX PRO 2000 Blackwell Generation Laptop GPU", "gpu")).toContain("rtxpro2000");
    expect(chipLookupCandidates("Intel Arc Graphics 140V", "gpu")).toContain("arc140v");

    const db = mockD1(rows, []);
    const { benches } = await lookupD1Benchmarks(db, [
      { name: "Intel Core i5-8250U", part: "cpu" },
      { name: "NVIDIA RTX PRO 2000 Blackwell", part: "gpu" },
      { name: "Apple M5 Pro 18-core CPU", part: "cpu" },
      { name: "Apple M5 Pro 20-core GPU", part: "gpu" },
    ]);

    expect(benches.get(chipKey("Intel Core i5-8250U"))?.find((b) => b.key === "gb6Single")?.value).toBe(1209);
    expect(benches.get(chipKey("NVIDIA RTX PRO 2000 Blackwell"))?.find((b) => b.key === "gb6Gpu")?.value).toBe(101564);
    expect(benches.get(chipKey("Apple M5 Pro 18-core CPU"))?.find((b) => b.key === "gb6Multi")?.value).toBe(28898);
    // Cross-platform consistent OpenCL preferred over Metal
    expect(benches.get(chipKey("Apple M5 Pro 20-core GPU"))?.find((b) => b.key === "gb6Gpu")).toMatchObject({
      value: 83413,
      name: "Geekbench 6 GPU (OpenCL)",
    });
  });
});

describe("Tier 2 alias lookup & source category routing", () => {
  it("routes categories accurately", () => {
    expect(inferSourceCategory("Lenovo ThinkPad X1 Carbon", "Lenovo")).toBe("lenovo_laptop");
    expect(inferSourceCategory("Apple Mac mini M5", "Apple")).toBe("apple_mac");
    expect(inferSourceCategory("Samsung Galaxy S25 Ultra", "Samsung")).toBe("mobile");
    expect(inferSourceCategory("Sony a7C II", "Sony")).toBe("camera");
    expect(inferSourceCategory("LG UltraGear 32GS95UE", "LG")).toBe("display");
    expect(inferSourceCategory("LG Gram 16", "LG")).toBe("windows_laptop");
  });

  it("matches exact and prefix Korean aliases from D1", async () => {
    const db = mockD1([], [
      { alias_key: "씽크패드 x1", alias_text: "씽크패드 X1", canonical_en: "ThinkPad X1 series", brand: "Lenovo", kind: "series", en_wiki_title: "ThinkPad X1 series", ko_wiki_title: null, wikidata_qid: "Q104623156" },
      { alias_key: "맥미니", alias_text: "맥미니", canonical_en: "Mac mini", brand: "Apple", kind: "model", en_wiki_title: "Mac mini", ko_wiki_title: "맥 미니", wikidata_qid: "Q308871" },
    ]);
    const exact = await lookupAlias(db, "씽크패드 X1");
    expect(exact?.row.canonical_en).toBe("ThinkPad X1 series");
    expect(exact?.suffix).toBe("");

    const pref = await lookupAlias(db, "맥미니 M5");
    expect(pref?.row.canonical_en).toBe("Mac mini");
    expect(pref?.suffix).toBe("m5");
  });
});
