import { describe, expect, it } from "vitest";
import { barCeiling, barRatio, deriveTags, multiplier, roleOf, sheetMetrics, sourceChips } from "@/lib/compare";
import type { Metric } from "@/lib/derive";

const perf = (id: string, value: number): Metric => ({ id, label: id, unit: "점", value, better: "higher", group: "perf" });
const phys = (id: string, value: number, better: "higher" | "lower" = "higher"): Metric => ({ id, label: id, unit: "", value, better, group: "phys" });

describe("barCeiling · barRatio — 단독 막대 풀폭 버그", () => {
  it("카테고리 현실 상한치를 쓴다", () => {
    expect(barCeiling("gb6Single", "desktop")).toBe(5000);
    expect(barCeiling("gb6Multi", "laptop")).toBe(32_000);
    expect(barCeiling("other:cinebench r23 멀티코어", "laptop")).toBe(40_000);
    expect(barCeiling("gb6Gpu", "laptop")).toBe(120_000);
    expect(barCeiling("gb6Gpu", "desktop")).toBe(120_000); // 미니PC(내장 GPU)
    expect(barCeiling("gb6Gpu", "desktop", true)).toBe(320_000);
    expect(barCeiling("gb6Gpu", "phone")).toBe(25_000);
  });
  it("단독 값이 상한보다 작으면 100%가 아니다", () => {
    expect(barRatio(3800, 5000)).toBeCloseTo(0.76);
    expect(barRatio(14_800, 32_000)).toBeCloseTo(0.4625);
    expect(barRatio(9000, 5000)).toBe(1); // 상한 초과는 100%로 자른다
    expect(barRatio(1, 5000)).toBe(0.02); // 최소 가시 길이
    expect(barRatio(0, 5000)).toBe(0);
  });
  it("상한이 없는 지표는 비교 상대 최댓값을 쓴다", () => {
    expect(barRatio(50, 0, 100)).toBe(0.5);
  });
});

describe("sheetMetrics", () => {
  it("연산 기기: 벤치 4종 + 물리 2행 이내, 배터리는 1행", () => {
    const ms = [perf("gb6Single", 3800), perf("gb6Multi", 14800), perf("other:blender cpu", 300), perf("other:cinebench r23 멀티코어", 15000), perf("gb6Gpu", 40000), perf("other:3dmark time spy 그래픽", 3000), phys("batteryWh", 72), phys("batteryHours", 18), phys("weightG", 1240, "lower"), phys("brightnessNits", 500)];
    expect(sheetMetrics("laptop", ms).map((m) => m.id)).toEqual(["gb6Single", "gb6Multi", "other:cinebench r23 멀티코어", "gb6Gpu", "weightG", "batteryWh"]);
  });
  it("GB6 GPU가 없으면 Time Spy로 대체", () => {
    expect(sheetMetrics("desktop", [perf("other:3dmark time spy 그래픽", 20000)]).map((m) => m.id)).toEqual(["other:3dmark time spy 그래픽"]);
  });
  it("비연산 기기: 물리 실측 최대 4행", () => {
    const ms = [phys("sensorMp", 33), phys("burstFps", 10), phys("weightG", 514, "lower"), phys("videoK", 4), phys("displayInch", 3), phys("storageGb", 0)];
    expect(sheetMetrics("camera", ms).map((m) => m.id)).toEqual(["sensorMp", "burstFps", "weightG", "videoK"]);
  });
});

describe("deriveTags", () => {
  it("Mac mini M4 류: 싱글 우위 + 경량", () => {
    const ms = [perf("gb6Single", 3800), perf("gb6Multi", 14800), perf("gb6Gpu", 37000), phys("weightG", 670, "lower")];
    expect(deriveTags("desktop", ms, { gpu: { id: "g", name: "M4", kind: "integrated", benchmarks: [] } })).toEqual(["단일 반응속도 특화", "전성비 · 경량 특화"]);
  });
  it("전 지표 60% 이상이면 고성능 올라운드", () => {
    const ms = [perf("gb6Single", 3300), perf("gb6Multi", 21000), perf("gb6Gpu", 200_000)];
    expect(deriveTags("desktop", ms, { gpu: { id: "g", name: "RTX", kind: "discrete", benchmarks: [] } })).toEqual(["고성능 올라운드"]);
  });
  it("외장 GPU 노트북은 그래픽 연산 특화", () => {
    const ms = [perf("gb6Single", 2400), perf("gb6Multi", 13000), perf("gb6Gpu", 110_000), phys("weightG", 2300, "lower")];
    expect(deriveTags("laptop", ms, { gpu: { id: "g", name: "RTX", kind: "discrete", benchmarks: [] } })).toEqual(["그래픽 연산 특화"]);
  });
  it("멀티 우위", () => {
    const ms = [perf("gb6Single", 2000), perf("gb6Multi", 22000), perf("gb6Gpu", 30000)];
    expect(deriveTags("desktop", ms)).toEqual(["멀티 작업 특화"]);
  });
  it("수치가 없으면 태그 없음", () => {
    expect(deriveTags("laptop", [])).toEqual([]);
  });
});

describe("multiplier — 1:1 배수 배지", () => {
  it("1.15배 이상이면 N배 빠름", () => {
    expect(multiplier("gb6Multi", 27000, 15000, "higher")).toEqual({ winner: "a", label: "1.8배 빠름" });
    expect(multiplier("gb6Gpu", 40000, 120000, "higher")).toEqual({ winner: "b", label: "3.0배 빠름" });
  });
  it("1.15배 미만이면 배지 없음", () => {
    expect(multiplier("gb6Single", 3900, 3500, "higher")).toEqual({ winner: "a" });
    expect(multiplier("gb6Single", 3500, 3500, "higher")).toEqual({ winner: "tie" });
    expect(multiplier("gb6Single", 3510, 3500, "higher")).toEqual({ winner: "tie" });
  });
  it("무게는 g 차이로", () => {
    expect(multiplier("weightG", 1310, 1550, "lower")).toEqual({ winner: "a", label: "240g 더 가벼움" });
    expect(multiplier("weightG", 3600, 1400, "lower")).toEqual({ winner: "b", label: "2.2kg 더 가벼움" });
  });
  it("밝기는 배 밝음", () => {
    expect(multiplier("brightnessNits", 1000, 500, "higher").label).toBe("2.0배 밝음");
  });
});

describe("roleOf · sourceChips", () => {
  it("체감 역할", () => {
    expect(roleOf("gb6Single")).toBe("앱 실행·웹 반응");
    expect(roleOf("gb6Multi")).toBe("렌더링·다중 작업");
    expect(roleOf("gb6Gpu")).toBe("3D·GPU 가속");
  });
  it("도메인별 1개 칩, Geekbench는 기준명", () => {
    expect(sourceChips(["https://everymac.com/a", "https://www.everymac.com/b", "https://browser.geekbench.com/v6/cpu/1", "bad"])).toEqual([
      { label: "everymac.com", url: "https://everymac.com/a" },
      { label: "Geekbench 6", url: "https://browser.geekbench.com/v6/cpu/1" },
    ]);
  });
});
