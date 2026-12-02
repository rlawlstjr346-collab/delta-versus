import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MASTER_CATALOG, matchCatalogDevice } from "@/lib/catalog";
import { compileUniversalSpec, extractRawHardwareFacts } from "@/lib/compiler";
import { compareNumericMetric } from "@/lib/diff";
import {
  computeP75UpperNormal,
  isStrictHardwareMatch,
  matchOfficialCpuChart,
  matchOfficialGpuChart,
  parseGeekbenchComputeHtml,
  parseGeekbenchCpuHtml,
  validateHardwareSanity,
} from "@/lib/geekbench";
import {
  D1_CACHE_PREFIX,
  GEMINI_GROUNDED_MODEL_POOL,
  resolveDeviceQuery,
  shouldPersistToD1,
  type D1DatabaseLike,
  type WorkersAiLike,
} from "@/lib/resolver";
import { buildUniversalSpace3DScene } from "@/lib/space3d";

describe("DELTA. V3.3/V3.4 데이터 무결성 · Geekbench 공식차트/P75 · 비그라운딩 D1 차단 · 원자 팩트 컴파일러 검증", () => {
  it("1) 정적 카탈로그 하드코딩 기기 0건, D1 v9 캐시 승격 및 Gemini 그라운딩 모델 풀 다변화를 검증한다", () => {
    expect(MASTER_CATALOG).toHaveLength(0);
    expect(matchCatalogDevice("ThinkPad P16s Gen 4")).toBeNull();
    expect(matchCatalogDevice("ThinkPad P16v Gen 2")).toBeNull();
    expect(matchCatalogDevice("MacBook Air 15 M4")).toBeNull();
    expect(D1_CACHE_PREFIX).toBe("v11:");
    expect(GEMINI_GROUNDED_MODEL_POOL).toContain("gemini-2.5-flash");
    expect(GEMINI_GROUNDED_MODEL_POOL).toContain("gemini-2.5-flash-lite");
    expect(GEMINI_GROUNDED_MODEL_POOL).toContain("gemini-2.0-flash");
  });

  it("2) validateHardwareSanity가 Cinebench 2024 오염(138점) · 3DMark 오염(3,520점) · 절전 스로틀링(7,167점) · 배터리 시간(17)을 차단·교정한다", () => {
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

    // 2-B) Polluted Intel Arc iGPU with 3DMark Time Spy `3520` + battery-throttled live CPU `7167`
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
      liveCpu: {
        single: 2150,
        multi: 7167, // Battery power-saver throttled outlier (< 65% of 12,450)!
        sampleCount: 10,
        queryUsed: "Core Ultra 7 155H",
        sourceKind: "search_p75",
      },
    });

    expect(p16vSane.gb6Multi).toBeGreaterThanOrEqual(12000); // Rejected 7,167 throttled outlier!
    expect(p16vSane.gb6Compute).toBeGreaterThanOrEqual(30000);
    expect(p16vSane.gb6Compute).toBeLessThan(80000);
  });

  it("3) Geekbench V3.4 공식 차트 매칭, 데스크톱/노트북 GPU 엄격 분리, 미매칭 0건 차단 및 절전 이상치 배제(P75)를 검증한다", () => {
    // 3-A) Official GPU chart strictly separates Desktop RTX 4060 (105,859) vs Laptop RTX 4060 (89,400)
    const gpuChart = [
      { name: "NVIDIA GeForce RTX 4060", score: 105859, samples: 4200 },
      { name: "NVIDIA GeForce RTX 4060 Laptop GPU", score: 89400, samples: 3100 },
      { name: "NVIDIA GeForce RTX 4060 Ti", score: 132000, samples: 2800 },
    ];
    const laptopHit = matchOfficialGpuChart(gpuChart, "NVIDIA GeForce RTX 4060", true);
    expect(laptopHit?.compute).toBe(89400);
    expect(laptopHit?.sourceKind).toBe("official_chart");

    const desktopHit = matchOfficialGpuChart(gpuChart, "NVIDIA GeForce RTX 4060", false);
    expect(desktopHit?.compute).toBe(105859);

    // Apple Silicon tier isolation: M4 must NOT match M4 Pro / M4 Max
    expect(isStrictHardwareMatch("Apple M4 Max", "Apple M4", { isGpu: false })).toBe(false);
    expect(isStrictHardwareMatch("Apple M4", "Apple M4", { isGpu: false })).toBe(true);

    // Official CPU chart match
    const cpuChart = [
      { name: "Intel Core Ultra 7 155H", score: 2380, multicore_score: 12650, samples: 1800 },
      { name: "Intel Core Ultra 7 255H", score: 2830, multicore_score: 15240, samples: 650 },
    ];
    expect(matchOfficialCpuChart(cpuChart, "Core Ultra 7 255H")?.multi).toBe(15240);
    expect(matchOfficialCpuChart(cpuChart, "Core Ultra 7 155H")?.multi).toBe(12650);

    // 3-B) /search Compute HTML with unrelated Desktop RTX 4060 (105,859) returns NULL for RTX PRO 500 Laptop GPU!
    const unrelatedComputeHtml = `
      <div class='col-12 list-col'><span>NVIDIA GeForce RTX 4060</span><span class='score'>105,859</span></div>
      <div class='col-12 list-col'><span>NVIDIA GeForce RTX 4060</span><span class='score'>106,120</span></div>
    `;
    expect(parseGeekbenchComputeHtml(unrelatedComputeHtml, "NVIDIA RTX PRO 500 Laptop GPU", true)).toBeNull();
    expect(parseGeekbenchComputeHtml(unrelatedComputeHtml, "NVIDIA GeForce RTX 4060 Laptop GPU", true)).toBeNull();
    expect(parseGeekbenchComputeHtml(unrelatedComputeHtml, "NVIDIA GeForce RTX 4060", false)?.compute).toBe(106120);

    // 3-C) P75 upper-normal extraction strips bottom 35% battery-saver throttled runs (`7,167`)!
    const mixedThrottleHtml = `
      <div class='col-12 list-col'><span>Intel Core Ultra 7 155H</span><span class='score'>1650</span><span class='score'>6400</span></div>
      <div class='col-12 list-col'><span>Intel Core Ultra 7 155H</span><span class='score'>1820</span><span class='score'>7167</span></div>
      <div class='col-12 list-col'><span>Intel Core Ultra 7 155H</span><span class='score'>1950</span><span class='score'>7800</span></div>
      <div class='col-12 list-col'><span>Intel Core Ultra 7 155H</span><span class='score'>2310</span><span class='score'>12100</span></div>
      <div class='col-12 list-col'><span>Intel Core Ultra 7 155H</span><span class='score'>2360</span><span class='score'>12450</span></div>
      <div class='col-12 list-col'><span>Intel Core Ultra 7 155H</span><span class='score'>2400</span><span class='score'>12680</span></div>
      <div class='col-12 list-col'><span>Intel Core Ultra 7 155H</span><span class='score'>2430</span><span class='score'>12900</span></div>
      <div class='col-12 list-col'><span>Intel Core i5-1235U</span><span class='score'>1500</span><span class='score'>5200</span></div>
    `;
    const parsedP75 = parseGeekbenchCpuHtml(mixedThrottleHtml, "Intel Core Ultra 7 155H")!;
    expect(parsedP75.sampleCount).toBe(7); // Unrelated i5-1235U card ignored!
    expect(parsedP75.multi).toBeGreaterThanOrEqual(12400); // Battery-throttled 6400/7167/7800 dropped!
    expect(computeP75UpperNormal([6400, 7167, 7800, 12100, 12450, 12680, 12900])).toBeGreaterThanOrEqual(12450);
  });

  it("4) 비그라운딩 Workers AI 폴백 응답은 unverifiedFallback: true를 반환하고 D1 device_cache에 절대 저장되지 않는다", async () => {
    expect(shouldPersistToD1("gemini", false)).toBe(true);
    expect(shouldPersistToD1("workers-ai", true)).toBe(false);
    expect(shouldPersistToD1("workers-ai", false)).toBe(false);

    let d1InsertCount = 0;
    const mockDb: D1DatabaseLike = {
      prepare(sql: string) {
        const isInsert = /INSERT/i.test(sql);
        return {
          bind() {
            return this;
          },
          async first() {
            return null;
          },
          async all() {
            return { results: [] };
          },
          async run() {
            if (isInsert) d1InsertCount++;
            return { success: true };
          },
        };
      },
    };

    const mockAi: WorkersAiLike = {
      async run() {
        return {
          response: JSON.stringify({
            status: "verified_released",
            facts: {
              slug: "thinkpad-p16v-gen-2",
              canonicalName: "Lenovo ThinkPad P16v Gen 2",
              shortName: "ThinkPad P16v Gen 2",
              brand: "Lenovo",
              domain: "laptop",
              categoryLabel: "모바일 워크스테이션",
              releaseYear: 2024,
              cpuName: "Intel Core Ultra 7 155H",
              cpuCores: 16,
              gpuName: "NVIDIA RTX 1000 Ada Laptop GPU",
              vramGb: 6,
              installedRamGb: 32,
              storageGb: 1024,
              ramStandard: "DDR5-5600",
              ramExpandable: true,
              ramSlotsCount: 2,
              maxRamGb: 96,
              gb6Single: 2360,
              gb6Multi: 12450,
              gb6Compute: 79000,
              screenInch: 16,
              resolution: "1920×1200",
              panelType: "IPS",
              refreshHz: 60,
              colorGamut: "sRGB 100%",
              brightnessNits: 400,
              batteryWh: 90,
              chargerSpec: "135W",
              ports: ["Thunderbolt 4 ×2", "HDMI 2.1"],
              weightKg: 2.22,
            },
          }),
        };
      },
    };

    const res = await resolveDeviceQuery("Lenovo ThinkPad P16v Gen 2", {
      forceRefresh: true,
      skipLiveEvidence: true,
      runtimeEnvOverride: {
        DB: mockDb,
        AI: mockAi,
        GEMINI_API_KEY: undefined, // Force ungrounded Workers AI fallback
      },
    });

    expect(res.status).toBe("found");
    if (res.status !== "found") throw new Error("Expected fallback found");
    expect(res.source).toBe("workers-ai");
    expect(res.unverifiedFallback).toBe(true);
    expect(d1InsertCount).toBe(0); // Strictly ZERO D1 writes for unverified fallback!
  });

  it("5) 원자 팩트 결정론적 컴파일러(P16s Gen 4 vs P16v Gen 2): 모든 행 라벨 100% 일치, '/' 병합 0건, 'Up to' 0건, 광고 체크포인트 0건", () => {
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
      gb6Multi: 138,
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
      gb6Compute: 3520,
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

    expect(specA.quantBars.map((b) => b.slotKey)).toEqual(["gb6_single", "gb6_multi", "gb6_compute"]);
    expect(specB.quantBars.map((b) => b.slotKey)).toEqual(["gb6_single", "gb6_multi", "gb6_compute"]);
    expect(specA.specGroups.map((g) => g.title)).toEqual(specB.specGroups.map((g) => g.title));
    expect(specA.checkPoints.map((c) => c.label)).toEqual(["패널 검수", "메모리 확장성", "배터리 · 포트 점검"]);
    expect(specB.checkPoints.map((c) => c.label)).toEqual(["패널 검수", "메모리 확장성", "배터리 · 포트 점검"]);
    expect(specA.checkPoints[0].value).toContain("OLED 번인(잔상)");
    expect(specB.checkPoints[0].value).toContain("모서리 빛샘 · 화이트스팟");

    const serialized = JSON.stringify(specA) + JSON.stringify(specB);
    expect(serialized).not.toMatch(/\bUp\s+to\b/i);

    const multiA = specA.quantBars.find((b) => b.slotKey === "gb6_multi")!.numericValue;
    const multiB = specB.quantBars.find((b) => b.slotKey === "gb6_multi")!.numericValue;
    expect(multiA).toBeGreaterThan(multiB);

    const scene = buildUniversalSpace3DScene(specA, specA.trims[0].id, specB, specB.trims[0].id, "performance");
    expect(scene.nodes).toHaveLength(2);
    expect(scene.nodes.filter((n) => n.role === "peer")).toHaveLength(0);

    const wb = fs.readFileSync(path.join(process.cwd(), "components/RefurbWorkbench.tsx"), "utf8");
    expect(wb).not.toMatch(/\$\{[a-zA-Z0-9_.]+\}\s*\/\s*\$\{[a-zA-Z0-9_.]+\}/);
  });

  it("6) diff.ts 무게(1.71 vs 2.22) 비교 시 1.71이 Winner('23% 더 가벼움')이고 원시 델타 없이 정수 %만 반환된다", () => {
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
