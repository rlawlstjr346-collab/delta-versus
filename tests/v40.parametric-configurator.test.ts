import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MASTER_CATALOG } from "@/lib/catalog";
import {
  compileSelection,
  compileUniversalSpec,
  extractRawHardwareFacts,
  hasLegacyContamination,
} from "@/lib/compiler";
import { compareNumericMetric } from "@/lib/diff";
import { D1_CACHE_PREFIX, shouldPersistToD1 } from "@/lib/resolver";
import { buildUniversalSpace3DScene } from "@/lib/space3d";
import { SPEC_SCHEMA_VERSION } from "@/lib/types";

function buildMacBookProM2ParametricSpec() {
  const facts = extractRawHardwareFacts({
    slug: "apple-macbook-pro-m2-lineup",
    canonicalName: "Apple MacBook Pro (M2 세대)",
    shortName: "MacBook Pro M2",
    brand: "Apple",
    domain: "mac",
    categoryLabel: "노트북",
    releaseYear: 2023,
    relatedModels: ["MacBook Pro 14 (M3)", "MacBook Pro 14 (M4)", "MacBook Air 15 (M2)"],
    defaultSubModelId: "mbp-13-m2",
    subModels: [
      {
        id: "mbp-13-m2",
        label: "13형 (M2, 2022)",
        fullName: "Apple MacBook Pro 13 (M2, 2022)",
        shortName: "MacBook Pro 13 M2",
        releaseYear: 2022,
        screenInch: 13.3,
        resolution: "2560×1600",
        panelType: "IPS",
        refreshHz: 60,
        colorGamut: "DCI-P3",
        brightnessNits: 500,
        batteryWh: 58.2,
        chargerSpec: "67W USB-C",
        ports: ["Thunderbolt / USB 4 ×2", "3.5mm 오디오 잭"],
        weightKg: 1.4,
        ramStandard: "통합 메모리",
        ramExpandable: false,
        ramSlotsCount: 0,
        maxRamGb: 24,
        processors: [
          {
            id: "m2-8c",
            label: "Apple M2 (8코어 CPU)",
            cpuName: "Apple M2",
            cpuCores: 8,
            gpuIds: ["m2-10c-gpu"],
            ramOptionsGb: [8, 16, 24],
            ramBandwidthGbps: 100,
          },
        ],
        gpus: [
          {
            id: "m2-10c-gpu",
            label: "10코어 GPU",
            gpuName: "Apple M2",
          },
        ],
        ramOptionsGb: [8, 16, 24],
        storageOptionsGb: [256, 512, 1024, 2048],
      },
      {
        id: "mbp-14-m2",
        label: "14형 (M2 Pro · Max, 2023)",
        fullName: "Apple MacBook Pro 14 (M2 Pro · Max, 2023)",
        shortName: "MacBook Pro 14 M2",
        releaseYear: 2023,
        screenInch: 14.2,
        resolution: "3024×1964",
        panelType: "Mini-LED",
        refreshHz: 120,
        colorGamut: "DCI-P3",
        brightnessNits: 1000,
        batteryWh: 70,
        chargerSpec: "67W / 96W MagSafe 3 · USB-C PD",
        ports: ["Thunderbolt 4 ×3", "HDMI 2.1", "SDXC 슬롯", "MagSafe 3"],
        weightKg: 1.6,
        ramStandard: "통합 메모리",
        ramExpandable: false,
        ramSlotsCount: 0,
        maxRamGb: 96,
        processors: [
          {
            id: "m2-pro-10c",
            label: "Apple M2 Pro (10코어 CPU)",
            cpuName: "Apple M2 Pro",
            cpuCores: 10,
            gpuIds: ["m2-pro-16c-gpu"],
            ramOptionsGb: [16, 32],
            ramBandwidthGbps: 200,
            weightDeltaKg: 0,
          },
          {
            id: "m2-pro-12c",
            label: "Apple M2 Pro (12코어 CPU)",
            cpuName: "Apple M2 Pro",
            cpuCores: 12,
            gpuIds: ["m2-pro-19c-gpu"],
            ramOptionsGb: [16, 32],
            ramBandwidthGbps: 200,
            weightDeltaKg: 0,
          },
          {
            id: "m2-max-12c",
            label: "Apple M2 Max (12코어 CPU)",
            cpuName: "Apple M2 Max",
            cpuCores: 12,
            gpuIds: ["m2-max-30c-gpu", "m2-max-38c-gpu"],
            ramOptionsGb: [32, 64, 96],
            ramBandwidthGbps: 400,
            weightDeltaKg: 0.03,
          },
        ],
        gpus: [
          { id: "m2-pro-16c-gpu", label: "16코어 GPU", gpuName: "Apple M2 Pro" },
          { id: "m2-pro-19c-gpu", label: "19코어 GPU", gpuName: "Apple M2 Pro" },
          { id: "m2-max-30c-gpu", label: "30코어 GPU", gpuName: "Apple M2 Max" },
          { id: "m2-max-38c-gpu", label: "38코어 GPU", gpuName: "Apple M2 Max" },
        ],
        ramOptionsGb: [16, 32, 64, 96],
        storageOptionsGb: [512, 1024, 2048, 4096, 8192],
      },
      {
        id: "mbp-16-m2",
        label: "16형 (M2 Pro · Max, 2023)",
        fullName: "Apple MacBook Pro 16 (M2 Pro · Max, 2023)",
        shortName: "MacBook Pro 16 M2",
        releaseYear: 2023,
        screenInch: 16.2,
        resolution: "3456×2234",
        panelType: "Mini-LED",
        refreshHz: 120,
        colorGamut: "DCI-P3",
        brightnessNits: 1000,
        batteryWh: 100,
        chargerSpec: "140W MagSafe 3 · USB-C PD",
        ports: ["Thunderbolt 4 ×3", "HDMI 2.1", "SDXC 슬롯", "MagSafe 3"],
        weightKg: 2.15,
        ramStandard: "통합 메모리",
        ramExpandable: false,
        ramSlotsCount: 0,
        maxRamGb: 96,
        processors: [
          {
            id: "m2-pro-12c-16",
            label: "Apple M2 Pro (12코어 CPU)",
            cpuName: "Apple M2 Pro",
            cpuCores: 12,
            gpuIds: ["m2-pro-19c-gpu-16"],
            ramOptionsGb: [16, 32],
            ramBandwidthGbps: 200,
          },
          {
            id: "m2-max-12c-16",
            label: "Apple M2 Max (12코어 CPU)",
            cpuName: "Apple M2 Max",
            cpuCores: 12,
            gpuIds: ["m2-max-38c-gpu-16"],
            ramOptionsGb: [32, 64, 96],
            ramBandwidthGbps: 400,
            weightDeltaKg: 0.01,
          },
        ],
        gpus: [
          { id: "m2-pro-19c-gpu-16", label: "19코어 GPU", gpuName: "Apple M2 Pro" },
          { id: "m2-max-38c-gpu-16", label: "38코어 GPU", gpuName: "Apple M2 Max" },
        ],
        ramOptionsGb: [16, 32, 64, 96],
        storageOptionsGb: [512, 1024, 2048, 4096, 8192],
      },
    ],
  })!;

  return compileUniversalSpec(facts, {
    chipBenchmarks: {
      cpu: {
        "m2-8c": { single: 2590, multi: 9950, source: "Geekbench 6 공식 차트" },
        "m2-pro-10c": { single: 2650, multi: 12300, source: "Geekbench 6 공식 차트" },
        "m2-pro-12c": { single: 2670, multi: 14350, source: "Geekbench 6 공식 차트" },
        "m2-max-12c": { single: 2740, multi: 14850, source: "Geekbench 6 공식 차트" },
        "m2-pro-12c-16": { single: 2670, multi: 14420, source: "Geekbench 6 공식 차트" },
        "m2-max-12c-16": { single: 2750, multi: 14920, source: "Geekbench 6 공식 차트" },
      },
      gpu: {
        "m2-10c-gpu": { compute: 45500, source: "Geekbench 6 공식 Metal 차트" },
        "m2-pro-16c-gpu": { compute: 68000, source: "Geekbench 6 공식 Metal 차트" },
        "m2-pro-19c-gpu": { compute: 78500, source: "Geekbench 6 공식 Metal 차트" },
        "m2-max-30c-gpu": { compute: 118000, source: "Geekbench 6 공식 Metal 차트" },
        "m2-max-38c-gpu": { compute: 138500, source: "Geekbench 6 공식 Metal 차트" },
        "m2-pro-19c-gpu-16": { compute: 78500, source: "Geekbench 6 공식 Metal 차트" },
        "m2-max-38c-gpu-16": { compute: 138500, source: "Geekbench 6 공식 Metal 차트" },
      },
    },
  });
}

describe("DELTA. V4.0 범용 2계층 파라메트릭 컨피규레이터 · 0ms 실시간 연동 · Edge v10 캐시 무결성 검증", () => {
  it("1) 서브모델 전환(13형 M2 ↔ 14형 M2 Pro·Max ↔ 16형) 시 화면·밝기·배터리·무게·체크포인트가 섀시별로 정확히 전환되며 비실존 '14인치 M2' 합성이 0건이다", () => {
    expect(MASTER_CATALOG).toHaveLength(0);
    expect(SPEC_SCHEMA_VERSION).toBe("v10");
    expect(D1_CACHE_PREFIX).toBe("v10:");

    const spec = buildMacBookProM2ParametricSpec();
    expect(spec.schemaTag).toBe("v10");
    expect(spec.subModels).toHaveLength(3);
    expect(hasLegacyContamination(spec)).toBe(false);

    // 13" M2 (2022)
    const v13 = compileSelection(spec, { subModelId: "mbp-13-m2" });
    expect(v13.spec.canonicalName).toBe("Apple MacBook Pro 13 (M2, 2022)");
    expect(v13.spec.heroMetrics.find((m) => m.slotKey === "brightness_nits")?.displayValue).toBe("500 nits");
    expect(v13.spec.heroMetrics.find((m) => m.slotKey === "battery_wh")?.displayValue).toBe("58.2 Wh");
    expect(v13.spec.heroMetrics.find((m) => m.slotKey === "weight_kg")?.displayValue).toBe("1.40 kg");
    expect(v13.spec.checkPoints[0].value).toContain("모서리 빛샘");
    expect(v13.available.ramOptionsGb).toEqual([8, 16, 24]);

    // Switch to 14" (M2 Pro · Max, 2023) — 8GB automatically snaps to 16GB, IPS -> Mini-LED 1,000 nits, 58.2 Wh -> 70 Wh!
    const v14Pro = compileSelection(spec, { subModelId: "mbp-14-m2", ramGb: 8 });
    expect(v14Pro.spec.canonicalName).toBe("Apple MacBook Pro 14 (M2 Pro · Max, 2023)");
    expect(v14Pro.selection.ramGb).toBe(16); // 8GB forbidden on 14" M2 Pro!
    expect(v14Pro.available.processors.every((p) => /M2\s*(?:Pro|Max)/i.test(p.cpuName))).toBe(true); // Zero Frankenstein base M2 in 14" chassis!
    expect(v14Pro.spec.heroMetrics.find((m) => m.slotKey === "brightness_nits")?.displayValue).toBe("1,000 nits");
    expect(v14Pro.spec.heroMetrics.find((m) => m.slotKey === "battery_wh")?.displayValue).toBe("70 Wh");
    expect(v14Pro.spec.heroMetrics.find((m) => m.slotKey === "weight_kg")?.displayValue).toBe("1.60 kg");
    expect(v14Pro.spec.checkPoints[0].value).toContain("Mini-LED 블루밍");

    // Switch to 16" (100 Wh, 2.15 kg)
    const v16 = compileSelection(spec, { subModelId: "mbp-16-m2" });
    expect(v16.spec.heroMetrics.find((m) => m.slotKey === "battery_wh")?.displayValue).toBe("100 Wh");
    expect(v16.spec.heroMetrics.find((m) => m.slotKey === "weight_kg")?.displayValue).toBe("2.15 kg");
  });

  it("2) 세부 옵션(processor → gpu → ramGb → storageGb) 종속 필터링 및 0ms 벤치마크·3D 좌표·비교 % 재계산을 검증한다", () => {
    const spec = buildMacBookProM2ParametricSpec();

    const t0 = performance.now();
    const base13 = compileSelection(spec, {
      subModelId: "mbp-13-m2",
      processorId: "m2-8c",
      ramGb: 8,
      storageGb: 256,
    });
    const max14 = compileSelection(spec, {
      subModelId: "mbp-14-m2",
      processorId: "m2-max-12c",
      gpuId: "m2-max-38c-gpu",
      ramGb: 64,
      storageGb: 2048,
    });
    const elapsedMs = performance.now() - t0;

    // 0ms perceived client-side synchronous recomputation
    expect(elapsedMs).toBeLessThan(15);

    // Dependent GPU & RAM filtering on M2 Max
    expect(max14.available.gpus.map((g) => g.id)).toEqual(["m2-max-30c-gpu", "m2-max-38c-gpu"]);
    expect(max14.available.ramOptionsGb).toEqual([32, 64, 96]);
    expect(max14.selection.ramGb).toBe(64);
    expect(max14.spec.heroMetrics.find((m) => m.slotKey === "weight_kg")?.displayValue).toBe("1.63 kg"); // +0.03kg M2 Max heatsink delta!
    expect(max14.spec.specGroups[0].rows[2].value).toContain("64GB");
    expect(max14.spec.specGroups[0].rows[2].value).toContain("400GB/s");
    expect(max14.spec.specGroups[0].rows[2].value).toContain("2TB NVMe SSD");

    // 3-axis benchmarks & 3D coordinates & % comparison badge immediately reflect 13" M2 vs 14" M2 Max 38c
    const gpu13 = base13.spec.quantBars.find((b) => b.slotKey === "gb6_compute")!.numericValue;
    const gpuMax = max14.spec.quantBars.find((b) => b.slotKey === "gb6_compute")!.numericValue;
    expect(gpuMax).toBeGreaterThan(gpu13 * 2.5);
    expect(compareNumericMetric(gpu13, gpuMax, { higherIsBetter: true }).winnerBadge).toBe("+204%");

    const scene = buildUniversalSpace3DScene(base13.spec, "selected", max14.spec, "selected", "performance");
    expect(scene.nodes).toHaveLength(2);
    expect(scene.nodes.filter((n) => n.role === "peer")).toHaveLength(0);
    const nodeA = scene.nodes.find((n) => n.role === "primary")!;
    const nodeB = scene.nodes.find((n) => n.role === "secondary")!;
    expect(nodeB.ny).toBeGreaterThan(nodeA.ny); // Higher GB6 Multi
    expect(nodeB.nz).toBeGreaterThan(nodeA.nz); // Higher GB6 Compute
  });

  it("3) 타 브랜드(ThinkPad P16v Gen 2 패널·GPU·RAM 선택) 및 저장용량 연동(iPad Pro M4 1TB -> 16GB RAM)을 검증한다", () => {
    const p16vFacts = extractRawHardwareFacts({
      slug: "lenovo-thinkpad-p16v-gen-2",
      canonicalName: "Lenovo ThinkPad P16v Gen 2",
      shortName: "ThinkPad P16v Gen 2",
      brand: "Lenovo",
      domain: "laptop",
      categoryLabel: "모바일 워크스테이션",
      releaseYear: 2024,
      subModels: [
        {
          id: "p16v-g2",
          label: "16형 워크스테이션",
          fullName: "Lenovo ThinkPad P16v Gen 2",
          shortName: "ThinkPad P16v Gen 2",
          releaseYear: 2024,
          screenInch: 16,
          resolution: "1920×1200",
          panelType: "IPS",
          refreshHz: 60,
          colorGamut: "sRGB 100%",
          brightnessNits: 300,
          batteryWh: 90,
          chargerSpec: "135W / 170W",
          ports: ["Thunderbolt 4 ×2", "HDMI 2.1", "SD Express 7.0", "RJ-45"],
          weightKg: 2.22,
          ramStandard: "DDR5-5600",
          ramExpandable: true,
          ramSlotsCount: 2,
          maxRamGb: 96,
          processors: [
            {
              id: "u7-155h",
              label: "Core Ultra 7 155H",
              cpuName: "Intel Core Ultra 7 155H",
              cpuCores: 16,
              gpuIds: ["arc-igpu", "rtx-2000-ada"],
              ramOptionsGb: [16, 32, 64, 96],
            },
          ],
          gpus: [
            { id: "arc-igpu", label: "Intel Arc 내장 그래픽", gpuName: "Intel Arc Graphics" },
            { id: "rtx-2000-ada", label: "NVIDIA RTX 2000 Ada (8GB)", gpuName: "NVIDIA RTX 2000 Ada Laptop GPU", vramGb: 8 },
          ],
          ramOptionsGb: [16, 32, 64, 96],
          storageOptionsGb: [512, 1024, 2048],
          panelOptions: [
            {
              id: "wuxga-300",
              label: "16형 WUXGA IPS (300 nits)",
              screenInch: 16,
              resolution: "1920×1200",
              panelType: "IPS",
              refreshHz: 60,
              colorGamut: "sRGB 100%",
              brightnessNits: 300,
            },
            {
              id: "wquxga-800",
              label: "16형 WQUXGA IPS HDR (800 nits)",
              screenInch: 16,
              resolution: "3840×2400",
              panelType: "IPS",
              refreshHz: 60,
              colorGamut: "DCI-P3 100%",
              brightnessNits: 800,
            },
          ],
        },
      ],
    })!;

    const p16v = compileUniversalSpec(p16vFacts);
    const igpuView = compileSelection(p16v, { subModelId: "p16v-g2", gpuId: "arc-igpu", panelId: "wuxga-300" });
    const adaView = compileSelection(p16v, { subModelId: "p16v-g2", gpuId: "rtx-2000-ada", panelId: "wquxga-800", ramGb: 64 });

    expect(adaView.spec.quantBars.find((b) => b.slotKey === "gb6_compute")!.numericValue).toBeGreaterThan(
      igpuView.spec.quantBars.find((b) => b.slotKey === "gb6_compute")!.numericValue * 2
    );
    expect(igpuView.spec.heroMetrics.find((m) => m.slotKey === "brightness_nits")?.displayValue).toBe("300 nits");
    expect(adaView.spec.heroMetrics.find((m) => m.slotKey === "brightness_nits")?.displayValue).toBe("800 nits");
    expect(adaView.spec.checkPoints[1].value).toContain("SODIMM 슬롯 자가 증설 가능 (최대 96GB)");

    // iPad Pro M4 storageCoupling: 1TB automatically unlocks 16GB RAM!
    const ipadFacts = extractRawHardwareFacts({
      slug: "apple-ipad-pro-m4",
      canonicalName: "Apple iPad Pro (M4)",
      shortName: "iPad Pro M4",
      brand: "Apple",
      domain: "tablet",
      releaseYear: 2024,
      subModels: [
        {
          id: "ipad-11",
          label: "11형",
          fullName: "Apple iPad Pro 11 (M4, 2024)",
          shortName: "iPad Pro 11 M4",
          releaseYear: 2024,
          screenInch: 11,
          panelType: "OLED",
          brightnessNits: 1000,
          batteryMah: 8160,
          weightG: 444,
          processors: [
            { id: "m4-9c", label: "M4 (9코어 CPU)", cpuName: "Apple M4", cpuCores: 9, gpuIds: ["m4-10g"], ramOptionsGb: [8] },
            { id: "m4-10c", label: "M4 (10코어 CPU)", cpuName: "Apple M4", cpuCores: 10, gpuIds: ["m4-10g"], ramOptionsGb: [16] },
          ],
          gpus: [{ id: "m4-10g", label: "10코어 GPU", gpuName: "Apple M4" }],
          ramOptionsGb: [8, 16],
          storageOptionsGb: [256, 512, 1024, 2048],
          storageCoupling: [{ minStorageGb: 1024, ramGb: 16, processorId: "m4-10c" }],
        },
      ],
    })!;
    const ipad = compileUniversalSpec(ipadFacts);
    const ipad256 = compileSelection(ipad, { subModelId: "ipad-11", storageGb: 256 });
    const ipad1tb = compileSelection(ipad, { subModelId: "ipad-11", storageGb: 1024 });
    expect(ipad256.selection.ramGb).toBe(8);
    expect(ipad1tb.selection.ramGb).toBe(16);
    expect(ipad1tb.selection.processorId).toBe("m4-10c");
  });

  it("4) 구버전 오염('17시간', 'SSD 속도', '3DMark', '외관 점검', '최신 업데이트') 감지 차단, '&sv=v10' 캐시 버스팅 및 비그라운딩 D1 미저장을 검증한다", () => {
    const cleanSpec = buildMacBookProM2ParametricSpec();
    expect(hasLegacyContamination(cleanSpec)).toBe(false);
    const serialized = JSON.stringify(cleanSpec);
    expect(serialized).not.toMatch(/17시간|SSD\s*속도|3DMark|외관\s*점검|최신\s*업데이트|\bUp\s+to\b/i);

    // Legacy polluted objects MUST be flagged as contaminated
    expect(hasLegacyContamination({ ...cleanSpec, schemaTag: undefined })).toBe(true);
    expect(
      hasLegacyContamination({
        ...cleanSpec,
        heroMetrics: cleanSpec.heroMetrics.map((m) =>
          m.slotKey === "battery_wh" ? { ...m, displayValue: "17시간" } : m
        ),
      })
    ).toBe(true);
    expect(
      hasLegacyContamination({
        ...cleanSpec,
        quantBars: cleanSpec.quantBars.map((b, i) =>
          i === 2 ? { ...b, label: "SSD 속도", displayValue: "6651MB/s" } : b
        ),
      })
    ).toBe(true);
    expect(
      hasLegacyContamination({
        ...cleanSpec,
        checkPoints: [{ id: "c1", label: "외관 점검", value: "최신 업데이트 확인", detail: "", tone: "neutral" }],
      })
    ).toBe(true);

    // Ungrounded fallback NEVER persists to D1
    expect(shouldPersistToD1("workers-ai", true)).toBe(false);
    expect(shouldPersistToD1("gemini", false)).toBe(true);

    // Frontend & API wire `&sv=v10` Edge cache busting
    const root = process.cwd();
    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    const route = fs.readFileSync(path.join(root, "app/api/v1/spec/route.ts"), "utf8");
    expect(wb).toContain("sv=${SPEC_SCHEMA_VERSION}");
    expect(wb).toContain("ParametricConfigurator");
    expect(wb).toContain("submodel-bar-");
    expect(route).toContain('url.searchParams.get("sv")');
    expect(route).toContain("hasLegacyContamination");
  });
});
