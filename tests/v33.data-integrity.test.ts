import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MASTER_CATALOG, matchCatalogDevice } from "@/lib/catalog";
import { compileUniversalSpec, extractRawHardwareFacts } from "@/lib/compiler";
import { compareNumericMetric } from "@/lib/diff";
import {
  parseGeekbenchComputeHtml,
  parseGeekbenchCpuHtml,
  validateHardwareSanity,
} from "@/lib/geekbench";
import { D1_CACHE_PREFIX } from "@/lib/resolver";
import { buildUniversalSpace3DScene } from "@/lib/space3d";

describe("DELTA. V3.3 데이터 무결성 · Geekbench 6 단일 척도 · 원자 팩트 결정론적 컴파일러 검증", () => {
  it("1) 정적 카탈로그 하드코딩 기기 0건 및 D1 v8 캐시 승격을 검증한다", () => {
    expect(MASTER_CATALOG).toHaveLength(0);
    expect(matchCatalogDevice("ThinkPad P16s Gen 4")).toBeNull();
    expect(matchCatalogDevice("ThinkPad P16v Gen 2")).toBeNull();
    expect(matchCatalogDevice("MacBook Air 15 M4")).toBeNull();
    expect(D1_CACHE_PREFIX).toBe("v8:");
  });

  it("2) validateHardwareSanity가 Cinebench 2024 오염(138점) · 3DMark 오염(3,520점) · 배터리 시간(17) · 'Up to 96GB'를 즉시 차단·교정한다", () => {
    // 2-A) Polluted Core Ultra 7 255H with Cinebench 2024 single score `138` in multi slot
    const p16sSane = validateHardwareSanity({
      domain: "laptop",
      cpuName: "Intel Core Ultra 7 255H",
      cpuCores: 16,
      gpuName: "NVIDIA RTX PRO 500 Blackwell",
      vramGb: 6,
      gb6Single: 2826,
      gb6Multi: 138, // Cinebench 2024 contamination!
      gb6Compute: 67453,
      batteryWh: 17, // Hours contamination!
      weightKg: 1.71,
      brightnessNits: 400,
      installedRamGb: "Up to 96GB" as unknown as number,
    });

    expect(p16sSane.gb6Single).toBe(2826);
    expect(p16sSane.gb6Multi).toBeGreaterThanOrEqual(14000);
    expect(p16sSane.gb6Multi).toBeGreaterThanOrEqual(p16sSane.gb6Single * 1.8);
    expect(p16sSane.gb6Compute).toBe(67453);
    expect(p16sSane.batteryWh).toBeGreaterThanOrEqual(25);
    expect(p16sSane.batteryWh).toBeLessThanOrEqual(105);
    expect(p16sSane.installedRamGb).toBe(96);
    expect(p16sSane.corrections.length).toBeGreaterThanOrEqual(2);

    // 2-B) Polluted Intel Arc iGPU with 3DMark Time Spy `3520` in gb6Compute slot
    const p16vSane = validateHardwareSanity({
      domain: "laptop",
      cpuName: "Intel Core Ultra 7 155H",
      cpuCores: 16,
      gpuName: "Intel Arc Graphics",
      gb6Single: 2360,
      gb6Multi: 12450,
      gb6Compute: 3520, // 3DMark Time Spy contamination!
      batteryWh: 90,
      weightKg: 2.22,
      brightnessNits: 400,
      installedRamGb: 32,
    });

    expect(p16vSane.gb6Compute).toBeGreaterThanOrEqual(30000);
    expect(p16vSane.gb6Compute).toBeLessThan(80000);
    expect(p16vSane.corrections.some((c) => c.startsWith("gb6Compute(3520)"))).toBe(true);

    // 2-C) Live Geekbench Browser HTML parser median & override priority
    const cpuHtml = `
      <span class='score'>2810</span><span class='score'>15020</span>
      <span class='score'>2840</span><span class='score'>15300</span>
      <span class='score'>2825</span><span class='score'>15180</span>
      <span class='score'>2800</span><span class='score'>138</span>
    `;
    const parsedCpu = parseGeekbenchCpuHtml(cpuHtml)!;
    expect(parsedCpu.sampleCount).toBe(3); // 138 pair rejected!
    expect(parsedCpu.single).toBe(2825);
    expect(parsedCpu.multi).toBe(15180);

    const compHtml = `
      <span class='score'>66,800</span>
      <span class='score'>68,200</span>
      <span class='score'>67,400</span>
    `;
    const parsedCompute = parseGeekbenchComputeHtml(compHtml)!;
    expect(parsedCompute.compute).toBe(67400);

    const liveOverride = validateHardwareSanity({
      domain: "laptop",
      cpuName: "Intel Core Ultra 7 255H",
      gpuName: "NVIDIA RTX PRO 500",
      gb6Single: 2100,
      gb6Multi: 9000,
      gb6Compute: 40000,
      liveCpu: { ...parsedCpu, queryUsed: "Core Ultra 7 255H" },
      liveCompute: { ...parsedCompute, queryUsed: "RTX PRO 500" },
    });
    expect(liveOverride.gb6Single).toBe(2825);
    expect(liveOverride.gb6Multi).toBe(15180);
    expect(liveOverride.gb6Compute).toBe(67400);
  });

  it("3) 원자 팩트 결정론적 컴파일러(P16s Gen 4 vs P16v Gen 2): 모든 행 라벨 100% 일치, '/' 병합 0건, 'Up to' 0건, 광고 체크포인트 0건", () => {
    const factsA = extractRawHardwareFacts({
      canonicalName: "Lenovo ThinkPad P16s Gen 4",
      shortName: "ThinkPad P16s Gen 4",
      brand: "Lenovo",
      domain: "laptop",
      categoryLabel: "모바일 워크스테이션",
      releaseYear: 2025,
      trims: [
        {
          id: "t1",
          label: "Core Ultra 7 255H · 32GB · 1TB",
          cpuName: "Intel Core Ultra 7 255H",
          cpuCores: 16,
          gpuName: "NVIDIA RTX PRO 500 Blackwell",
          vramGb: 6,
          installedRamGb: 32,
          storageGb: 1024,
        },
      ],
      ramStandard: "DDR5-5600",
      ramExpandable: true,
      ramSlotsCount: 2,
      maxRamGb: 96,
      gb6Single: 2826,
      gb6Multi: 138, // deliberately polluted — compiler + sanity gate must fix!
      gb6Compute: 67453,
      screenInch: 16,
      resolution: "3840×2400",
      panelType: "OLED",
      refreshHz: 60,
      colorGamut: "DCI-P3 100%",
      brightnessNits: 400,
      batteryWh: 75,
      chargerSpec: "100W USB-C PD",
      ports: ["Thunderbolt 4 ×2", "HDMI 2.1", "USB-A ×2", "RJ-45"],
      weightKg: 1.71,
    })!;

    const factsB = extractRawHardwareFacts({
      canonicalName: "Lenovo ThinkPad P16v Gen 2",
      shortName: "ThinkPad P16v Gen 2",
      brand: "Lenovo",
      domain: "laptop",
      categoryLabel: "모바일 워크스테이션",
      releaseYear: 2024,
      trims: [
        {
          id: "t1",
          label: "Core Ultra 7 155H · 32GB · 1TB",
          cpuName: "Intel Core Ultra 7 155H",
          cpuCores: 16,
          gpuName: "Intel Arc Graphics",
          installedRamGb: 32,
          storageGb: 1024,
        },
      ],
      ramStandard: "DDR5-5600",
      ramExpandable: true,
      ramSlotsCount: 2,
      maxRamGb: 96,
      gb6Single: 2360,
      gb6Multi: 12450,
      gb6Compute: 3520, // deliberately polluted Time Spy — must convert to GB6 OpenCL!
      screenInch: 16,
      resolution: "1920×1200",
      panelType: "IPS",
      refreshHz: 60,
      colorGamut: "sRGB 100%",
      brightnessNits: 400,
      batteryWh: 90,
      chargerSpec: "135W 슬림 팁",
      ports: ["Thunderbolt 4 ×2", "HDMI 2.1", "SD Express 7.0", "RJ-45"],
      weightKg: 2.22,
    })!;

    const specA = compileUniversalSpec(factsA);
    const specB = compileUniversalSpec(factsB);

    // 100% identical Geekbench 6 unified slots & section/row/checkpoint labels
    expect(specA.quantBars.map((b) => b.slotKey)).toEqual(["gb6_single", "gb6_multi", "gb6_compute"]);
    expect(specB.quantBars.map((b) => b.slotKey)).toEqual(["gb6_single", "gb6_multi", "gb6_compute"]);
    expect(specA.specGroups.map((g) => g.title)).toEqual(specB.specGroups.map((g) => g.title));
    expect(specA.specGroups.flatMap((g) => g.rows.map((r) => r.label))).toEqual(
      specB.specGroups.flatMap((g) => g.rows.map((r) => r.label))
    );
    expect(specA.checkPoints.map((c) => c.label)).toEqual(["패널 검수", "메모리 확장성", "배터리 · 포트 점검"]);
    expect(specB.checkPoints.map((c) => c.label)).toEqual(["패널 검수", "메모리 확장성", "배터리 · 포트 점검"]);

    // Deterministic hardware-rule checkpoints (OLED vs IPS, zero marketing copy)
    expect(specA.checkPoints[0].value).toContain("OLED 번인(잔상)");
    expect(specB.checkPoints[0].value).toContain("모서리 빛샘 · 화이트스팟");
    expect(specA.checkPoints[1].value).toContain("SODIMM 슬롯 자가 증설 가능 (최대 96GB)");
    expect(specA.checkPoints[2].value).toContain("75Wh 배터리 효율(85% 이상 권장)");

    // ZERO "Up to", ZERO "+1816%" distortion: P16s Gen 4 (255H + RTX PRO 500) cleanly outperforms P16v Gen 2 (155H + Arc)
    const serialized = JSON.stringify(specA) + JSON.stringify(specB);
    expect(serialized).not.toMatch(/\bUp\s+to\b/i);

    const multiA = specA.quantBars.find((b) => b.slotKey === "gb6_multi")!.numericValue;
    const multiB = specB.quantBars.find((b) => b.slotKey === "gb6_multi")!.numericValue;
    expect(multiA).toBeGreaterThan(multiB); // 255H > 155H!

    const gpuA = specA.quantBars.find((b) => b.slotKey === "gb6_compute")!.numericValue;
    const gpuB = specB.quantBars.find((b) => b.slotKey === "gb6_compute")!.numericValue;
    const gpuDiff = compareNumericMetric(gpuA, gpuB, { higherIsBetter: true });
    expect(gpuDiff.winner).toBe("a");
    expect(gpuDiff.pct).toBeLessThan(200); // ~93% realistic gap, NEVER +1816%!

    // Pure 2-device 3D scene (0 peers)
    const scene = buildUniversalSpace3DScene(specA, specA.trims[0].id, specB, specB.trims[0].id, "performance");
    expect(scene.nodes).toHaveLength(2);
    expect(scene.nodes.filter((n) => n.role === "peer")).toHaveLength(0);

    // Verify RefurbWorkbench.tsx has ZERO slash-merged labels (`a / b`)
    const wb = fs.readFileSync(path.join(process.cwd(), "components/RefurbWorkbench.tsx"), "utf8");
    expect(wb).not.toMatch(/\$\{[a-zA-Z0-9_.]+\}\s*\/\s*\$\{[a-zA-Z0-9_.]+\}/);
  });

  it("4) diff.ts 무게(1.71 vs 2.22) 비교 시 1.71이 Winner('23% 더 가벼움')이고 원시 델타 없이 정수 %만 반환된다", () => {
    const wDiff = compareNumericMetric(1.71, 2.22, {
      higherIsBetter: false,
      unit: "kg",
      suffix: "가벼움",
    });
    expect(wDiff.winner).toBe("a");
    expect(wDiff.aState).toBe("winner");
    expect(wDiff.bState).toBe("loser");
    expect(wDiff.winnerBadge).toBe("23% 더 가벼움");
    expect(wDiff.winnerBadge).not.toMatch(/\d+\.\d+%/);
    expect(wDiff.winnerBadge).not.toContain("-0.51");
  });
});
