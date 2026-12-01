import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { extractBenchmarkMetrics, formatMetricValue } from "@/lib/benchmarks/metrics";
import { enrichProfileWithSilicon } from "@/lib/benchmarks/siliconDb";
import { buildConstellationScene, profileToConstellationPeer, resolveAxisPresetsForDevices } from "@/lib/constellation";
import { sanitizeDeviceProfile } from "@/lib/sanitize";
import { applySpecPinToProfile, buildMemoryDiagnostic, parseQueryWithSpecPin } from "@/lib/specPinning";
import {
  applyUniversalSelectionToProfile,
  buildUniversalMarketLinks,
  buildUniversalVariantConfig,
} from "@/lib/variants";
import type { DeviceProfile, SingleResult } from "@/lib/types";

function makeOpenWorldThinkPadRaw(): Record<string, unknown> {
  return {
    device: {
      name: "ThinkPad P16v Gen 2",
      brand: "Lenovo",
      category: "laptop",
      releaseDate: "2024-05",
      priceBands: [
        {
          label: "신품",
          text: "국내 정식 발매 모델의 가격대는 구성에 따라 상이하며, 일반적으로 240만원에서 380만원까지 형성됩니다.",
          sourceName: "Lenovo 공식",
          sourceUrl: "https://www.lenovo.com/kr/ko/",
        },
      ],
      oneLiner: "모바일 워크스테이션 노트북",
    },
    specGroups: [
      {
        group: "연산 · 아키텍처",
        items: [
          {
            key: "chipset",
            label: "칩셋",
            value: "Intel Core Ultra 7 155H / 165H 또는 Intel Core Ultra 9 185H",
            rawNumber: null,
            unit: null,
            dataKind: "claimed",
          },
          {
            key: "gpu",
            label: "GPU",
            value: "NVIDIA RTX 2000 Ada Generation Laptop GPU 또는 NVIDIA RTX 1000 Ada Generation Laptop GPU",
            rawNumber: null,
            unit: null,
            dataKind: "claimed",
          },
          {
            key: "cinebench_r23_single",
            label: "Cinebench R23 싱글",
            value: null,
            rawNumber: null,
            unit: null,
            dataKind: "measured",
          },
          {
            key: "cinebench_r23_multi",
            label: "Cinebench R23 멀티",
            value: null,
            rawNumber: null,
            unit: null,
            dataKind: "measured",
          },
        ],
      },
      {
        group: "메모리 · 스토리지",
        items: [
          {
            key: "ram_gb",
            label: "RAM",
            value: "최대 96GB DDR5-5600",
            rawNumber: 96,
            unit: "GB",
            dataKind: "claimed",
          },
          {
            key: "storage_gb",
            label: "저장장치",
            value: "512GB PCIe NVMe SSD",
            rawNumber: 512,
            unit: "GB",
            dataKind: "claimed",
          },
        ],
      },
      {
        group: "배터리 · 발열 · 전력",
        items: [
          {
            key: "battery_mah",
            label: "배터리 용량",
            value: "90Wh",
            rawNumber: 90,
            unit: "Wh",
            dataKind: "claimed",
          },
          {
            key: "charging_w",
            label: "충전 속도",
            value: "최대 170W",
            rawNumber: 170,
            unit: "W",
            dataKind: "claimed",
          },
        ],
      },
      {
        group: "포트 · 무선 · 물리 규격",
        items: [
          {
            key: "weight_g",
            label: "무게",
            value: "2.22kg",
            rawNumber: 2220,
            unit: "g",
            dataKind: "claimed",
          },
        ],
      },
    ],
    checkpoints: [],
    suggestedRivals: [
      { name: "Apple MacBook Pro 16 (M4 Pro, 2024)", relation: "경쟁기", reason: "16형 프로 노트북 비교" },
    ],
  };
}

describe("9단계 정밀도 수술 — 범용 스펙 고정 파서 · 동적 CPU/GPU/RAM 옵션 · 배터리 Wh 단위 · 메모리 행 검증", () => {
  it("parseQueryWithSpecPin이 기기명과 RAM/스토리지/CPU/GPU 사양 조건을 정밀 분리한다", () => {
    const p1 = parseQueryWithSpecPin("씽크패드 P16v Gen 2 16기가");
    expect(p1.baseQuery).toBe("ThinkPad P16v Gen 2");
    expect(p1.ramGb).toBe(16);

    const p2 = parseQueryWithSpecPin("ThinkPad P16v Gen 2 16GB");
    expect(p2.baseQuery).toBe("ThinkPad P16v Gen 2");
    expect(p2.ramGb).toBe(16);

    const p3 = parseQueryWithSpecPin("그램 프로 16 32GB");
    expect(p3.baseQuery).toBe("그램 프로 16");
    expect(p3.ramGb).toBe(32);

    const p4 = parseQueryWithSpecPin("갤럭시북4 프로 울트라7 16기가");
    expect(p4.baseQuery).toBe("갤럭시북4 프로");
    expect(p4.ramGb).toBe(16);
    expect(p4.cpuHint).toBe("Intel Core Ultra 7");

    const p5 = parseQueryWithSpecPin("맥북 에어 M3 16GB 512GB");
    expect(p5.baseQuery).toBe("맥북 에어 M3");
    expect(p5.ramGb).toBe(16);
    expect(p5.storageGb).toBe(512);

    const p6 = parseQueryWithSpecPin("P16v Gen 2 RTX 2000 Ada");
    expect(p6.baseQuery).toBe("P16v Gen 2");
    expect(p6.gpuHint).toContain("RTX 2000 Ada");

    // Standalone GPU / combo must NOT be stripped
    const pStandalone = parseQueryWithSpecPin("RTX 4070 Super");
    expect(pStandalone.baseQuery).toBe("RTX 4070 Super");
    expect(pStandalone.gpuHint).toBeUndefined();
  });

  it("ThinkPad P16v Gen 2 16기가/16GB 처리 시 ramGb=16 고정, 메모리 확장성 진단, '또는' 복수 CPU 미노출, Cinebench R23 보강을 보장한다", () => {
    const base = enrichProfileWithSilicon(sanitizeDeviceProfile(makeOpenWorldThinkPadRaw(), "ThinkPad P16v Gen 2"));

    // Ambiguous "A / B 또는 C" MUST be resolved to a single confirmed CPU & GPU, with all options moved to optionCatalog
    const chipItem = base.specGroups.flatMap((g) => g.items).find((i) => i.key === "chipset");
    const gpuItem = base.specGroups.flatMap((g) => g.items).find((i) => i.key === "gpu");
    expect(chipItem?.value).toBeTruthy();
    expect(chipItem?.value).not.toContain("또는");
    expect(chipItem?.value).not.toMatch(/155H\s*\/\s*165H/);
    expect(gpuItem?.value).toBeTruthy();
    expect(gpuItem?.value).not.toContain("또는");
    expect(base.device.optionCatalog?.cpuOptions).toEqual([
      "Intel Core Ultra 7 155H",
      "Intel Core Ultra 7 165H",
      "Intel Core Ultra 9 185H",
    ]);

    // Null Cinebench R23 items from Gemini MUST NOT block Silicon DB enrichment
    const cbMulti = base.specGroups.flatMap((g) => g.items).find((i) => i.key === "cinebench_r23_multi");
    expect(cbMulti?.rawNumber).toBe(15800);

    // Pin 16기가 and 16GB
    for (const q of ["ThinkPad P16v Gen 2 16기가", "ThinkPad P16v Gen 2 16GB"]) {
      const pin = parseQueryWithSpecPin(q);
      const pinned = applySpecPinToProfile(base, pin);
      const ramItem = pinned.specGroups.flatMap((g) => g.items).find((i) => i.key === "ram_gb");
      expect(pinned.device.specPin?.ramGb).toBe(16);
      expect(ramItem?.rawNumber).toBe(16);
      expect(ramItem?.value).toContain("16GB");

      const diag = buildMemoryDiagnostic(pinned, 16, "Intel Arc 내장 그래픽");
      expect(diag.slotType).toBe("sodimm_upgradeable");
      expect(diag.upgradeNote).toContain("SODIMM");
      expect(diag.upgradeNote).toContain("96GB");
      expect(diag.headroomNote).toContain("실가용 약 10.5GB");
      expect(diag.headroomNote).toContain("듀얼채널");
    }
  });

  it("90Wh 배터리 입력 시 출력 어디에도 '90 mAh' 또는 '90mAh'가 절대 생성되지 않고 '90 Wh'로 정규화된다", () => {
    const profile: DeviceProfile = sanitizeDeviceProfile(makeOpenWorldThinkPadRaw(), "ThinkPad P16v Gen 2");
    const allItems = profile.specGroups.flatMap((g) => g.items);

    const batMah = allItems.find((i) => i.key === "battery_mah");
    const batWh = allItems.find((i) => i.key === "battery_wh");
    expect(batMah).toBeUndefined();
    expect(batWh).toBeDefined();
    expect(batWh?.rawNumber).toBe(90);
    expect(batWh?.unit).toBe("Wh");

    const serialized = JSON.stringify(profile);
    expect(serialized).not.toMatch(/90\s*mAh/i);

    const bars = extractBenchmarkMetrics(profile);
    const batBar = bars.find((b) => b.key === "battery_wh");
    expect(batBar?.displayValue).toBe("90 Wh");
    expect(formatMetricValue(90, "Wh")).toBe("90 Wh");

    // Also guard sub-500 laptop battery_mah values without explicit "Wh" text
    const badLaptop = sanitizeDeviceProfile(
      {
        device: { name: "ASUS Zenbook 14 OLED", category: "laptop" },
        specGroups: [
          {
            group: "배터리",
            items: [{ key: "battery_mah", label: "배터리", value: "75", rawNumber: 75, unit: "mAh", dataKind: "claimed" }],
          },
        ],
      },
      "ASUS Zenbook 14 OLED"
    );
    const fixedBat = badLaptop.specGroups.flatMap((g) => g.items).find((i) => i.key === "battery_wh");
    expect(fixedBat?.rawNumber).toBe(75);
    expect(fixedBat?.unit).toBe("Wh");
    expect(JSON.stringify(badLaptop)).not.toMatch(/75\s*mAh/i);
  });

  it("시드 밖 오픈월드 윈도우 노트북에서도 동적 CPU/GPU/RAM 옵션이 생성되고 옵션 전환 시 벤치마크·3D 좌표·장터 URL이 즉시 갱신된다", () => {
    const base = enrichProfileWithSilicon(sanitizeDeviceProfile(makeOpenWorldThinkPadRaw(), "ThinkPad P16v Gen 2"));
    const pinned = applySpecPinToProfile(base, parseQueryWithSpecPin("ThinkPad P16v Gen 2 16기가"));

    const config = buildUniversalVariantConfig(pinned);
    expect(config.isSeeded).toBe(false);
    expect(config.cpuOptions.length).toBeGreaterThanOrEqual(3);
    expect(config.gpuOptions.length).toBeGreaterThanOrEqual(3);
    expect(config.gpuOptions.some((g) => g.isIntegrated)).toBe(true);
    expect(config.gpuOptions.some((g) => /RTX 2000 Ada/i.test(g.fullName))).toBe(true);
    expect(config.skuOptions.map((s) => s.ramGb)).toEqual(expect.arrayContaining([16, 32, 64, 96]));
    expect(config.defaultSkuId).toBe("ram-16g");

    // 1. Select integrated Intel Arc + 16GB
    const igpuOpt = config.gpuOptions.find((g) => g.isIntegrated)!;
    const ram16Opt = config.skuOptions.find((s) => s.ramGb === 16)!;
    const cpu155Opt = config.cpuOptions.find((c) => /155H/i.test(c.fullName))!;
    const igpuProfile = applyUniversalSelectionToProfile(pinned, {
      cpu: cpu155Opt,
      gpu: igpuOpt,
      sku: ram16Opt,
    });
    const tsIgpu = igpuProfile.specGroups.flatMap((g) => g.items).find((i) => i.key === "threemark_timespy")?.rawNumber;
    expect(tsIgpu).toBe(3420);

    // 2. Switch to Ultra 9 185H + RTX 2000 Ada + 32GB -> Time Spy & Cinebench R23 & 3D Cube Z-axis jump!
    const cpu185Opt = config.cpuOptions.find((c) => /185H/i.test(c.fullName))!;
    const rtx2000Opt = config.gpuOptions.find((g) => /RTX 2000 Ada/i.test(g.fullName))!;
    const ram32Opt = config.skuOptions.find((s) => s.ramGb === 32)!;
    const upgraded = applyUniversalSelectionToProfile(pinned, {
      cpu: cpu185Opt,
      gpu: rtx2000Opt,
      sku: ram32Opt,
    });

    const tsRtx = upgraded.specGroups.flatMap((g) => g.items).find((i) => i.key === "threemark_timespy")?.rawNumber;
    const cb185 = upgraded.specGroups.flatMap((g) => g.items).find((i) => i.key === "cinebench_r23_multi")?.rawNumber;
    const ram32 = upgraded.specGroups.flatMap((g) => g.items).find((i) => i.key === "ram_gb")?.rawNumber;
    expect(tsRtx).toBe(9350);
    expect(tsRtx!).toBeGreaterThan(tsIgpu! * 2);
    expect(cb185).toBe(17400);
    expect(ram32).toBe(32);

    // 3D Cube coordinates reflect updated Time Spy Z-axis
    const peerIgpu = profileToConstellationPeer(igpuProfile);
    const peerRtx = profileToConstellationPeer(upgraded);
    const preset = resolveAxisPresetsForDevices([peerRtx], [peerIgpu]);
    expect(preset.compute.x).toBe("geekbench6_single");
    expect(preset.compute.y).toBe("cinebench_r23_multi");
    expect(preset.compute.z).toBe("threemark_timespy");
    const scene = buildConstellationScene("compare", peerIgpu, peerRtx, [], preset.compute);
    const nodeA = scene.nodes.find((n) => n.role === "compareA")!;
    const nodeB = scene.nodes.find((n) => n.role === "compareB")!;
    expect(nodeB.pos.z).toBeGreaterThan(nodeA.pos.z);

    // Market search links update to "ThinkPad P16v Gen 2 32GB RTX 2000 Ada"
    const links = buildUniversalMarketLinks([], upgraded.device.name, upgraded.device.category, "kr_official", {
      cpu: cpu185Opt,
      gpu: rtx2000Opt,
      sku: ram32Opt,
    });
    const danawaUrl = decodeURIComponent(links.find((l) => l.platform === "다나와")!.url);
    expect(danawaUrl).toContain("ThinkPad P16v Gen 2");
    expect(danawaUrl).toContain("32GB");
    expect(danawaUrl).toContain("RTX 2000 Ada");
  });

  it("시드 기기에 사양 고정 검색어('맥북 에어 M3 16GB 512GB')를 넣어도 100% 시드 매칭되며 16GB/512GB로 고정된다", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "맥북 에어 M3 16GB 512GB" }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as SingleResult;
    expect(data.meta.pipeline).toEqual(["seed"]);
    expect(data.device.name).toBe("Apple MacBook Air 13 (M3, 2024)");
    expect(data.device.specPin?.ramGb).toBe(16);
    expect(data.device.specPin?.storageGb).toBe(512);

    const ramItem = data.specGroups.flatMap((g) => g.items).find((i) => i.key === "ram_gb");
    expect(ramItem?.rawNumber).toBe(16);

    const danawa = data.marketLinks.find((l) => l.platform === "다나와");
    expect(decodeURIComponent(danawa!.url)).toContain("16GB");
  });

  it("이중 sticky 헤더가 제거되고 최상단 단일 고정 바만 유지된다", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
    expect(css).not.toMatch(/\.ac-sticky-bar\s*\{[^}]*position:\s*sticky/i);
    expect(css).toMatch(/\.site-header\s*\{[^}]*position:\s*sticky/i);
    expect(css).toMatch(/\.ac-selector-bar\s*\{[^}]*position:\s*relative/i);
  });
});
