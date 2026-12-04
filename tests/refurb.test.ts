import { describe, expect, it } from "vitest";
import type { ChipBenchRow } from "@/lib/bench";
import { resolve } from "@/lib/derive";
import { applyKreamPreselect, parseKreamQuery } from "@/lib/kream";
import {
  REFURB_DEVICES,
  REFURB_ONLY_MESSAGE,
  benchKeysOf,
  buildRefurbSpec,
  findRefurbDevice,
  refurbKeys,
  resolveRefurbSpec,
  suggestRefurb,
} from "@/lib/refurb";

const idOf = (q: string) => findRefurbDevice(q)?.id ?? null;

describe("KREAM 리퍼비시 전용 스펙 DB", () => {
  it("등록 기기 수·고유 ID·필수 필드", () => {
    expect(REFURB_DEVICES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(REFURB_DEVICES.map((d) => d.id)).size).toBe(REFURB_DEVICES.length);
    for (const d of REFURB_DEVICES) {
      expect(d.name.length).toBeGreaterThan(3);
      expect(d.nameKo.length).toBeGreaterThan(1);
      expect(d.year).toBeGreaterThanOrEqual(2020);
    }
  });

  it("모든 기기의 한글명·영문명·별칭이 자기 자신으로 정확히 매칭된다 (교차 오매칭 0)", () => {
    for (const d of REFURB_DEVICES) {
      for (const s of [d.name, d.nameKo, ...d.aliases]) {
        expect([s, idOf(s)]).toEqual([s, d.id]);
        expect([`[S등급] 리퍼비시 ${s}`, idOf(`[S등급] 리퍼비시 ${s}`)]).toEqual([`[S등급] 리퍼비시 ${s}`, d.id]);
      }
    }
  });

  it("요청 검색어 형태(리퍼 접두어 · 한글 · 영문 · 용량 노이즈)를 정확히 매칭한다", () => {
    expect(idOf("맥북 프로 14 M4")).toBe("macbook-pro-14-m4");
    expect(idOf("[S등급] 리퍼비시 맥북 프로 14 M3")).toBe("macbook-pro-14-m3");
    expect(idOf("[S등급] 리퍼비시 맥북 프로 14 M4")).toBe("macbook-pro-14-m4");
    expect(idOf("[S등급] 리퍼비시 2024 맥북 프로 14 M4 512기가 SSD 16기가 램")).toBe("macbook-pro-14-m4");
    expect(idOf("MacBook Pro 14-inch M3 Pro")).toBe("macbook-pro-14-m3-pro");
    expect(idOf("아이폰 15 프로")).toBe("iphone-15-pro");
    expect(idOf("아이폰15 프로맥스 256기가")).toBe("iphone-15-pro-max");
    expect(idOf("씽크패드 X1 카본 13세대")).toBe("thinkpad-x1-carbon-gen-13");
    expect(idOf("ThinkPad X1 Carbon Gen 13")).toBe("thinkpad-x1-carbon-gen-13");
    expect(idOf("레노버 씽크패드 X1 카본 Gen13")).toBe("thinkpad-x1-carbon-gen-13");
    expect(idOf("갤럭시 S24 울트라")).toBe("galaxy-s24-ultra");
    expect(idOf("삼성 갤럭시 S24 울트라 512기가")).toBe("galaxy-s24-ultra");
    expect(idOf("갤럭시 S24+")).toBe("galaxy-s24-plus");
    expect(idOf("[S+등급] 리퍼비시 삼성 갤럭시 S25 엣지 256G")).toBe("galaxy-s25-edge");
    expect(idOf("[S등급] 리퍼비시 2024 맥미니 M4 Pro 512기가 SSD 24기가 램")).toBe("mac-mini-m4-pro");
    expect(idOf("맥미니 M4")).toBe("mac-mini-m4");
    expect(idOf("아이패드 프로 12.9 M2")).toBe("ipad-pro-12-9-m2");
    expect(idOf("아이패드 프로 11인치 M4 256기가")).toBe("ipad-pro-11-m4");
    expect(idOf("LG 그램 16 2023")).toBe("lg-gram-16-2023");
    expect(idOf("갤럭시 Z 플립6")).toBe("galaxy-z-flip6");
  });

  it("맥북 프로 14 M4 Pro 정식 등록 — 기본형 M4 와 혼동 없이 매칭 · 실사양 · D1 키", () => {
    expect(idOf("맥북 프로 14 M4 Pro")).toBe("macbook-pro-14-m4-pro");
    expect(idOf("[S등급] 리퍼비시 맥북 프로 14 M4 Pro")).toBe("macbook-pro-14-m4-pro");
    expect(idOf("Apple MacBook Pro 14 M4 Pro")).toBe("macbook-pro-14-m4-pro");
    expect(idOf("[S등급] 리퍼비시 2024 맥북 프로 14 M4 Pro 512기가 SSD 24기가 램")).toBe("macbook-pro-14-m4-pro");
    expect(idOf("맥북 프로 14 M4")).toBe("macbook-pro-14-m4");
    const d = findRefurbDevice("맥북 프로 14 M4 Pro")!;
    expect(d.cpus.map((c) => c.name)).toEqual(["Apple M4 Pro 12-core", "Apple M4 Pro 14-core"]);
    expect(d.gpus.map((g) => g.name)).toEqual(["Apple M4 Pro 16-core GPU", "Apple M4 Pro 20-core GPU"]);
    expect(d.ram.gb).toEqual([24, 48]);
    expect(d.physical).toMatchObject({ weightG: 1600 });
    expect(d.batteries).toEqual([{ label: "72.4Wh", wh: 72.4 }]);
    expect(benchKeysOf(d).map((k) => `${k.part}:${k.key}`)).toEqual(["cpu:m4pro12", "cpu:m4pro14", "gpu:m4pro16", "gpu:m4pro20"]);
    const base = buildRefurbSpec(findRefurbDevice("맥북 프로 14 M4")!);
    expect(base.variants[0].cpus[0].detail).toMatch(/^기본형 M4/);
    expect(suggestRefurb("맥북 프로 14 M4").map((x) => x.id).slice(0, 2).sort()).toEqual(["macbook-pro-14-m4", "macbook-pro-14-m4-pro"]);
  });

  it("미등록·비리퍼 기기는 매칭하지 않는다", () => {
    for (const q of ["NVIDIA GeForce RTX 5090", "소니 a7c2", "아이폰 99", "ThinkPad T480", "맥북 프로 14 M9", "갤럭시 S26 울트라"]) {
      expect([q, idOf(q)]).toEqual([q, null]);
    }
  });

  it("자동완성이 부분 입력에도 리퍼비시 기기만 추천한다", () => {
    const ids = suggestRefurb("맥북 프로 14").map((d) => d.id);
    expect(ids.length).toBeGreaterThanOrEqual(5);
    expect(ids.every((id) => id.startsWith("macbook-pro-14"))).toBe(true);
    expect(suggestRefurb("씽크패드 X1").map((d) => d.id)).toContain("thinkpad-x1-carbon-gen-13");
    expect(suggestRefurb("갤럭시 S24 울").map((d) => d.id)[0]).toBe("galaxy-s24-ultra");
    expect(suggestRefurb("[S등급] 리퍼비시 맥북").length).toBeGreaterThan(0);
    expect(suggestRefurb("RTX 5090")).toEqual([]);
  });

  it("정규화 키는 한글·영문 표기를 하나로 맞춘다", () => {
    expect(refurbKeys("맥북 프로 14인치 M4").full).toBe(refurbKeys("Apple MacBook Pro 14 M4").full);
    expect(refurbKeys("씽크패드 X1 카본 13세대").full).toBe(refurbKeys("ThinkPad X1 Carbon Gen 13").full);
    expect(refurbKeys("갤럭시 S24 플러스").full).toBe(refurbKeys("Galaxy S24+").full);
  });

  it("단일 세대·상단 라인업 바 없음·출고 실사양 RAM 만 유지", () => {
    for (const d of REFURB_DEVICES) {
      const spec = buildRefurbSpec(d);
      expect(spec.variants).toHaveLength(1);
      expect(spec.siblingModels).toBeUndefined();
      expect(spec.seriesName).toBeUndefined();
      expect(spec.variants[0].rams.map((r) => r.gb)).toEqual(d.ram.gb);
    }
    const x1 = buildRefurbSpec(findRefurbDevice("ThinkPad X1 Carbon Gen 13")!);
    const v = x1.variants[0];
    expect(x1.name).toBe("Lenovo ThinkPad X1 Carbon Gen 13");
    expect(v.cpus[0].name).toBe("Intel Core Ultra 7 258V");
    expect(v.gpus[0].name).toBe("Intel Arc Graphics 140V");
    expect(v.rams[0].label).toBe("32GB LPDDR5x");
    expect(v.physical.weightG).toBe(986);
    const all = [...v.cpus, ...v.gpus].map((p) => p.name).join(" ");
    expect(all).not.toMatch(/9750H|GTX|1650/i);
  });

  it("D1 chip_benchmarks 행을 지정 키로만 결합하고 출처를 붙인다", () => {
    const row = (chip_key: string, part: "cpu" | "gpu", o: Partial<ChipBenchRow>): ChipBenchRow => ({
      chip_key,
      part,
      display_name: chip_key,
      cores_info: null,
      gb6_single: null,
      gb6_multi: null,
      gb6_opencl: null,
      gb6_metal: null,
      gb6_vulkan: null,
      cinebench_r23_multi: null,
      timespy_graphics: null,
      blender_median: null,
      source_url: "https://browser.geekbench.com/processor-benchmarks",
      source_name: "Geekbench 6",
      ...o,
    });
    const d = findRefurbDevice("맥북 프로 14 M4")!;
    expect(benchKeysOf(d)).toEqual([
      { key: "m410", part: "cpu" },
      { key: "m410", part: "gpu" },
    ]);
    const rows = new Map([
      ["m410|cpu", row("m410", "cpu", { gb6_single: 3748.5, gb6_multi: 14987.5 })],
      ["m410|gpu", row("m410", "gpu", { gb6_opencl: 37898 })],
    ]);
    const spec = buildRefurbSpec(d, rows);
    const r = resolve(spec, {});
    expect(r.cpu?.benchmarks.find((b) => b.key === "gb6Single")?.value).toBe(3749);
    expect(r.gpu?.benchmarks.find((b) => b.key === "gb6Gpu")?.value).toBe(37898);
    expect(spec.sources.map((s) => s.kind)).toEqual(["official", "benchmark"]);
  });

  it("A 시리즈 GPU 는 Metal 열만 써서 세대 역전을 막는다", () => {
    const base = { display_name: "", cores_info: null, gb6_single: null, gb6_multi: null, cinebench_r23_multi: null, timespy_graphics: null, blender_median: null, source_url: "https://browser.geekbench.com/metal-benchmarks", source_name: "Geekbench 6" };
    const rows = new Map<string, ChipBenchRow>([
      ["a18pro|gpu", { ...base, chip_key: "a18pro", part: "gpu", gb6_opencl: 18487, gb6_metal: 27091, gb6_vulkan: null }],
      ["a18|gpu", { ...base, chip_key: "a18", part: "gpu", gb6_opencl: null, gb6_metal: 24514, gb6_vulkan: 30000 }],
    ]);
    const pro = resolve(buildRefurbSpec(findRefurbDevice("아이폰 16 프로")!, rows), {}).gpu!.benchmarks[0];
    const base16 = resolve(buildRefurbSpec(findRefurbDevice("아이폰 16")!, rows), {}).gpu!.benchmarks[0];
    expect(pro).toMatchObject({ name: "Geekbench 6 GPU (Metal)", value: 27091 });
    expect(base16).toMatchObject({ name: "Geekbench 6 GPU (Metal)", value: 24514 });
  });

  it("KREAM 상품명 프리셀렉트가 실사양 옵션에 맞춰진다", () => {
    const q = "[S등급] 리퍼비시 2024 맥북 프로 14 M4 512기가 SSD 24기가 램";
    const spec = buildRefurbSpec(findRefurbDevice(q)!);
    const sel = applyKreamPreselect(spec, parseKreamQuery(q), {});
    const r = resolve(spec, sel);
    expect(r.ram?.gb).toBe(24);
    expect(r.storage?.gb).toBe(512);
  });

  it("런타임 해석기: 미등록 기기는 리퍼비시 안내, 등록 기기는 외부 호출 없이 반환", async () => {
    const origFetch = globalThis.fetch;
    let called = 0;
    globalThis.fetch = (async () => {
      called++;
      throw new Error("network disabled");
    }) as typeof fetch;
    try {
      const miss = await resolveRefurbSpec(undefined, "NVIDIA GeForce RTX 5090");
      expect(miss).toEqual({ found: false, message: REFURB_ONLY_MESSAGE });
      const hit = await resolveRefurbSpec(undefined, "[S등급] 리퍼비시 맥북 프로 14 M3");
      expect(hit.found).toBe(true);
      if (hit.found) {
        expect(hit.spec.name).toBe("Apple MacBook Pro 14 M3");
        expect(hit.spec.query).toBe("[S등급] 리퍼비시 맥북 프로 14 M3");
      }
      expect(called).toBe(0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
