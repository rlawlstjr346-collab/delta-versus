import { describe, expect, it } from "vitest";
import { defaultGraphMode, sheetMetrics, shortNames } from "@/lib/compare";
import type { Metric } from "@/lib/derive";
import { expandRamOptions, expandRams } from "@/lib/normalize";
import type { DeviceSpec, Variant } from "@/lib/types";

const v = (rams: Array<{ label: string; gb?: number }>, cpu = "Intel Core i5-1145G7"): Variant => ({
  id: "g",
  label: "Gen 2",
  cpus: [{ id: "c", name: cpu, benchmarks: [] }],
  gpus: [],
  displays: [],
  rams: rams.map((r) => ({ id: r.label, ...r })),
  storages: [],
  batteries: [],
  physical: {},
  specGroups: [],
});
const gbs = (list: Array<{ gb?: number; label: string }>) => list.map((r) => r.label);

describe("expandRams — RAM 드롭다운 개방", () => {
  it("Up to 64GB DDR5 → 8~64GB DDR5 표준 단계", () => {
    expect(gbs(expandRams("laptop", v([{ label: "Up to 64GB DDR5-5600", gb: 64 }])))).toEqual(["8GB DDR5", "16GB DDR5", "24GB DDR5", "32GB DDR5", "48GB DDR5", "64GB DDR5"]);
  });
  it("최대 32GB (규격 미상)도 펼친다", () => {
    expect(gbs(expandRams("laptop", v([{ label: "최대 32GB" }])))).toEqual(["8GB", "16GB", "24GB", "32GB"]);
  });
  it("8GB DDR4 단일 표기 → SO-DIMM DDR4 현실 상한 32GB까지", () => {
    expect(gbs(expandRams("laptop", v([{ label: "8GB DDR4", gb: 8 }])))).toEqual(["8GB DDR4", "16GB DDR4", "24GB DDR4", "32GB DDR4"]);
  });
  it("데스크톱 DDR5 단일 표기는 128GB까지", () => {
    expect(expandRams("desktop", v([{ label: "16GB DDR5", gb: 16 }])).map((r) => r.gb)).toEqual([16, 24, 32, 48, 64, 96, 128]);
  });
  it("Apple Silicon은 칩 실출고 통합 메모리 단계", () => {
    expect(gbs(expandRams("desktop", v([{ label: "16GB 통합 메모리", gb: 16 }], "Apple M4 10-core")))).toEqual(["16GB 통합 메모리", "24GB 통합 메모리", "32GB 통합 메모리"]);
    expect(gbs(expandRams("laptop", v([{ label: "Up to 64GB 통합 메모리" }], "Apple M4 Pro 14-core")))).toEqual(["24GB 통합 메모리", "48GB 통합 메모리", "64GB 통합 메모리"]);
  });
  it("미등재 신형 Apple 칩·납땜 LPDDR 단일값·이미 여러 옵션·비노트북은 그대로", () => {
    const m6 = v([{ label: "16GB 통합 메모리", gb: 16 }], "Apple M6 12-core");
    expect(expandRams("laptop", m6)).toBe(m6.rams);
    const lp = v([{ label: "16GB LPDDR5x", gb: 16 }]);
    expect(expandRams("laptop", lp)).toBe(lp.rams);
    const multi = v([{ label: "16GB", gb: 16 }, { label: "32GB", gb: 32 }]);
    expect(expandRams("laptop", multi)).toBe(multi.rams);
    const phone = v([{ label: "Up to 12GB" }]);
    expect(expandRams("phone", phone)).toBe(phone.rams);
  });
  it("캐시 스펙 읽기 시점 보정 — 변경 없으면 같은 객체", () => {
    const spec = { category: "laptop", variants: [v([{ label: "Up to 16GB DDR4", gb: 16 }])] } as unknown as DeviceSpec;
    expect(expandRamOptions(spec).variants[0].rams).toHaveLength(2);
    const fixed = { category: "camera", variants: [v([{ label: "8GB" }])] } as unknown as DeviceSpec;
    expect(expandRamOptions(fixed)).toBe(fixed);
  });
});

const perf = (id: string, value: number): Metric => ({ id, label: id, unit: "점", value, better: "higher", group: "perf" });
const phys = (id: string, value: number): Metric => ({ id, label: id, unit: "", value, better: "higher", group: "phys" });

describe("벤치 미보유 → 상세 스펙 3D", () => {
  const physOnly = [phys("brightnessNits", 400), phys("batteryWh", 57), phys("weightG", 1400), phys("refreshHz", 60)];
  it("성능 지표가 없으면 phys", () => {
    expect(defaultGraphMode([physOnly])).toBe("phys");
  });
  it("성능 축 1개뿐이면 phys, 2개 이상이면 perf", () => {
    expect(defaultGraphMode([[perf("gb6Single", 2000), ...physOnly]])).toBe("phys");
    expect(defaultGraphMode([[perf("gb6Single", 2000), perf("gb6Multi", 8000), ...physOnly]])).toBe("perf");
  });
  it("비교 시 한쪽만 벤치가 있으면 공통 성능 축이 없어 phys", () => {
    expect(defaultGraphMode([[perf("gb6Single", 2000), perf("gb6Multi", 8000), ...physOnly], physOnly])).toBe("phys");
  });
  it("연산 기기라도 벤치가 전부 비면 물리 스펙 막대 최대 4행", () => {
    expect(sheetMetrics("laptop", physOnly).map((m) => m.id)).toEqual(["batteryWh", "weightG", "brightnessNits", "refreshHz"]);
  });
});

describe("shortNames", () => {
  it("공통 브랜드를 뗀다", () => {
    expect(shortNames("Lenovo ThinkPad T14 Gen 2", "Lenovo ThinkPad P16v")).toEqual(["ThinkPad T14 Gen 2", "ThinkPad P16v"]);
    expect(shortNames("Apple Mac mini", "Lenovo ThinkPad")).toEqual(["Apple Mac mini", "Lenovo ThinkPad"]);
  });
});
