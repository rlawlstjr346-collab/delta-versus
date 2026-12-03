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
  it("구 tiers 입력을 세대 × 독립 부품(프로세서·그래픽·메모리·저장공간)으로 변환한다", () => {
    expect(device.variants.map((v) => v.label)).toEqual(["13형 (2024)", "16형 (2024)"]);
    expect(device.variants[1].cpus.map((c) => c.label)).toEqual(["Chip A Pro", "Chip A Max"]);
    expect(device.variants[0].storageOptions.map((o) => o.gb)).toEqual([256, 512, 1024]);
    // 칩 전용 그래픽은 그 칩에만 묶인다
    expect(device.variants[1].gpus.map((g) => g.compatibleCpuIds)).toEqual([["c0"], ["c1"]]);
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

    const max = compileSelection(device, { variantId: "v1", cpuId: "c1", ramGb: 64, storageGb: 2048 });
    expect(max.metrics.gb6Multi).toBe(20000);
    expect(max.metrics.ramGb).toBe(64);
    expect(max.metrics.weightG).toBe(2150);
    expect(max.metrics.powerW).toBe(140);

    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) compileSelection(device, { variantId: i % 2 ? "v1" : "v0", cpuId: "c1", ramGb: 36 });
    const perCall = (performance.now() - t0) / 2000;
    expect(perCall).toBeLessThan(1); // 1ms 미만 = 프레임 내 0ms 체감
  });

  it("공식 구성에 없는 조합(프랑켄슈타인)을 만들지 않는다", () => {
    // 13형에는 Max 칩이 없으므로 13형 기본 칩으로 고정
    const sel = clampSelection(device, { variantId: "v0", cpuId: "c1", ramGb: 64 });
    expect(sel).toMatchObject({ variantId: "v0", cpuId: "c0", ramGb: 8 });
  });

  it("선택 상태를 URL 문자열로 왕복 인코딩한다", () => {
    const sel = clampSelection(device, { variantId: "v1", cpuId: "c1", ramGb: 48, storageGb: 2048, displayId: "d1" });
    expect(clampSelection(device, decodeSelection(encodeSelection(sel)))).toEqual(sel);
  });
});

describe("노트북 출고 CTO 부품 독립 선택", () => {
  const laptop = normalizeDevice({
    raw: {
      name: "Test Workstation 16",
      brand: "TestCo",
      domain: "computer",
      portable: true,
      variants: [
        {
          label: "Gen 2 · 2024",
          year: 2024,
          metrics: { weightG: 2200, thicknessMm: 24 },
          cpus: [
            { id: "c1", label: "Ultra 5 135H", name: "Intel Core Ultra 5 135H", cpuCores: 14 },
            { id: "c2", label: "Ultra 7 165H", name: "Intel Core Ultra 7 165H", cpuCores: 16 },
          ],
          gpus: [
            { id: "g1", label: "Arc Graphics", name: "Intel Arc Graphics", type: "integrated", cpuIds: [] },
            { id: "g2", label: "RTX 2000 Ada", name: "NVIDIA RTX 2000 Ada Generation Laptop GPU", type: "discrete", vramGb: 8, cpuIds: ["c2"] },
          ],
          displays: [
            { label: "WUXGA IPS 300nits", resolution: "1920x1200", displayInch: 16, brightnessNits: 300, refreshHz: 60 },
            { label: "WQUXGA OLED 400nits", resolution: "3840x2400", displayInch: 16, brightnessNits: 400, refreshHz: 60 },
          ],
          ramOptions: [{ gb: "16,32,64,96", cpuIds: [], upgradeable: true }],
          storageOptions: [{ gb: "512,1024,2048", cpuIds: [] }],
          batteries: [
            { label: "57Wh", batteryWh: 57 },
            { label: "90Wh", batteryWh: 90, weightG: 2300 },
          ],
          specGroups: [{ title: "주요 사양", rows: [{ label: "x", value: "y" }] }, { title: "포트", rows: [{ label: "USB", value: "USB-C ×2" }] }],
        },
        { label: "Gen 1 AMD · 2023", year: 2023, cpus: [{ id: "c1", label: "Ryzen 7 PRO 7840HS", name: "AMD Ryzen 7 PRO 7840HS", cpuCores: 8 }], gpus: [{ label: "Radeon 780M", name: "AMD Radeon 780M", type: "integrated" }], ramOptions: "16,32" },
      ],
    },
    provenance: "sourced",
    sources: [],
  })!;

  it("세대마다 프로세서·그래픽·패널·메모리·저장공간·배터리를 따로 둔다", () => {
    const v = laptop.variants[0];
    expect(v.cpus).toHaveLength(2);
    expect(v.gpus.map((g) => g.integrated)).toEqual([true, false]);
    expect(v.ramOptions.map((o) => `${o.gb}${o.upgradeable ? "+" : ""}`)).toEqual(["16+", "32+", "64+", "96+"]);
    expect(v.batteries).toHaveLength(2);
    // 세대 전용 세부 제원 · 중복 요약 묶음 제거
    expect(v.specGroups.map((g) => g.title)).toEqual(["포트"]);
    expect(laptop.variants[1].cpus[0].name).toBe("AMD Ryzen 7 PRO 7840HS");
  });

  it("호환 제약이 있는 외장 그래픽만 해당 프로세서에서 고를 수 있다", () => {
    expect(compileSelection(laptop, { cpuId: "c0", gpuId: "g1" }).gpu?.id).toBe("g0");
    const r = compileSelection(laptop, { cpuId: "c1", gpuId: "g1" });
    expect(r.gpu?.metrics.vramGb).toBe(8);
  });

  it("패널·배터리 변경이 밝기·용량·무게에 즉시 반영된다", () => {
    const base = compileSelection(laptop, {});
    expect(base.metrics).toMatchObject({ brightnessNits: 300, batteryWh: 57, weightG: 2200 });
    const up = compileSelection(laptop, { displayId: "d1", batteryId: "b1" });
    expect(up.metrics).toMatchObject({ brightnessNits: 400, batteryWh: 90, weightG: 2300 });
  });

  it("구 URL(칩셋 tN) 선택을 프로세서 cN 으로 읽는다", () => {
    expect(decodeSelection("v1.t1.36.1024.d1")).toMatchObject({ variantId: "v1", cpuId: "c1", ramGb: 36, storageGb: 1024, displayId: "d1" });
  });
});
