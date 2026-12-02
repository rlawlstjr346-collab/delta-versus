import { describe, expect, it } from "vitest";
import { clampSelection, coerceMetric, compileSelection, decodeSelection, encodeSelection, normalizeDevice } from "@/lib/schema";

// 구조 검증용 합성 입력 (실존 모델명 아님)
const raw = {
  found: true,
  name: "Test Laptop X",
  brand: "TestCo",
  domain: "computer",
  portable: true,
  variants: [
    {
      label: "13형 (2024)",
      year: 2024,
      metrics: { weightG: 1240, batteryWh: "52.6 Wh", brightnessNits: 500 },
      tiers: [{ label: "Chip A", processor: "Chip A", gpu: "8-core", ramGb: [8, 16, 24], storageGb: [256, 512, "1TB"], metrics: { gb6Single: 2600, gb6Multi: 9800, gb6Compute: 30000 } }],
      displays: [],
    },
    {
      label: "16형 (2024)",
      year: 2024,
      metrics: { weightG: "2.15 kg", batteryWh: "17시간", brightnessNits: 1000 },
      tiers: [
        { label: "Chip A Pro", processor: "Chip A Pro", gpu: "16-core", ramGb: [18, 36], storageGb: [512, 1024], metrics: { gb6Single: 2700, gb6Multi: 14000, gb6Compute: 60000 } },
        { label: "Chip A Max", processor: "Chip A Max", gpu: "32-core", ramGb: [36, 48, 64], storageGb: [1024, 2048], metrics: { gb6Single: 2750, gb6Multi: 20000, gb6Compute: 110000, powerW: 140 } },
      ],
      displays: [
        { label: "기본 광택", metrics: {} },
        { label: "나노 텍스처", metrics: { brightnessNits: 1000 } },
      ],
    },
  ],
  specGroups: [{ title: "연결", rows: [{ label: "무선", value: "Wi-Fi 7" }] }],
};

const device = normalizeDevice({ raw, provenance: "grounded", sources: [{ title: "example.com", url: "https://example.com/specs" }] })!;

describe("② 라인업 × 세부사양 컨피규레이터", () => {
  it("variants·tiers·옵션을 2계층 그대로 보존한다", () => {
    expect(device.variants.map((v) => v.label)).toEqual(["13형 (2024)", "16형 (2024)"]);
    expect(device.variants[1].tiers.map((t) => t.label)).toEqual(["Chip A Pro", "Chip A Max"]);
    expect(device.variants[0].tiers[0].storageGb).toEqual([256, 512, 1024]);
    expect(device.variants[1].displays).toHaveLength(2);
  });

  it("물리 단위를 정규화하고 재생시간을 배터리 용량으로 받지 않는다", () => {
    expect(device.variants[0].metrics.batteryWh).toBe(52.6);
    expect(device.variants[1].metrics.weightG).toBe(2150);
    expect(device.variants[1].metrics.batteryWh).toBeUndefined();
    expect(coerceMetric("batteryWh", "최대 22 hours")).toBeNull();
    expect(coerceMetric("batteryMah", "5000mAh")).toBe(5000);
  });

  it("옵션 변경 시 수치가 동기적으로 즉시 재계산된다", () => {
    const base = compileSelection(device, {});
    expect(base.metrics.gb6Multi).toBe(9800);
    expect(base.metrics.ramGb).toBe(8);

    const max = compileSelection(device, { variantId: "v1", tierId: "t1", ramGb: 64, storageGb: 2048 });
    expect(max.metrics.gb6Multi).toBe(20000);
    expect(max.metrics.ramGb).toBe(64);
    expect(max.metrics.weightG).toBe(2150);
    expect(max.metrics.powerW).toBe(140);

    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) compileSelection(device, { variantId: i % 2 ? "v1" : "v0", tierId: "t1", ramGb: 36 });
    const perCall = (performance.now() - t0) / 2000;
    expect(perCall).toBeLessThan(1); // 1ms 미만 = 프레임 내 0ms 체감
  });

  it("공식 구성에 없는 조합(프랑켄슈타인)을 만들지 않는다", () => {
    // 13형에는 Max 칩이 없으므로 13형 기본 칩으로 고정
    const sel = clampSelection(device, { variantId: "v0", tierId: "t1", ramGb: 64 });
    expect(sel).toMatchObject({ variantId: "v0", tierId: "t0", ramGb: 8 });
  });

  it("선택 상태를 URL 문자열로 왕복 인코딩한다", () => {
    const sel = clampSelection(device, { variantId: "v1", tierId: "t1", ramGb: 48, storageGb: 2048, displayId: "d1" });
    expect(clampSelection(device, decodeSelection(encodeSelection(sel)))).toEqual(sel);
  });
});
