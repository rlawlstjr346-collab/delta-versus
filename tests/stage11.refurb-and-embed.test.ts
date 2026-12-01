import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GET as specV1Get, OPTIONS as specV1Options } from "@/app/api/v1/spec/route";
import { compareDevices } from "@/lib/compare";
import { resolveDeviceProfile } from "@/lib/pipeline";
import {
  buildRefurbishedGuide,
  partitionCompareAccordionSpecs,
  partitionSingleAccordionSpecs,
} from "@/lib/refurbished";
import { sanitizeDeviceProfile } from "@/lib/sanitize";
import { enrichProfileWithSilicon } from "@/lib/benchmarks/siliconDb";
import { applyUniversalSelectionToProfile, buildUniversalVariantConfig } from "@/lib/variants";

describe("11단계 프로덕션 완결 — 아코디언 중복 0건 · 리퍼/중고 기준 · /api/v1/spec · /embed · 무부하 D1 검증", () => {
  it("단독 및 비교 아코디언 내부에서 벤치마크 원시표와 물리·연결 제원표 간 중복 키가 0건이다", async () => {
    const resA = await resolveDeviceProfile("Apple MacBook Pro 14 (M4, 2024)");
    const resB = await resolveDeviceProfile("Apple MacBook Air 13 (M1, 2020)");

    // 1. Single mode disjoint partition
    const singlePart = partitionSingleAccordionSpecs(resA.profile);
    expect(singlePart.benchmarkRows.length).toBeGreaterThanOrEqual(4);
    expect(singlePart.hardwareGroups.length).toBeGreaterThanOrEqual(1);

    const benchKeys = new Set(singlePart.benchmarkRows.map((b) => b.key));
    const hwKeys: string[] = [];
    for (const g of singlePart.hardwareGroups) {
      for (const item of g.items) {
        expect(benchKeys.has(item.key), `Duplicate key "${item.key}" in single hardware table`).toBe(false);
        hwKeys.push(item.key);
      }
    }
    expect(new Set(hwKeys).size).toBe(hwKeys.length);

    // 2. Compare mode disjoint partition
    const cmp = compareDevices(resA.profile, resB.profile, "kr_official");
    const cmpPart = partitionCompareAccordionSpecs(resA.profile, resB.profile, cmp.comparisonRows);
    expect(cmpPart.benchmarkRows.length).toBeGreaterThanOrEqual(4);
    expect(cmpPart.hardwareRows.length).toBeGreaterThanOrEqual(3);

    const cmpBenchKeys = new Set(cmpPart.benchmarkRows.map((b) => b.key));
    const cmpHwKeys = cmpPart.hardwareRows.map((r) => r.key);
    for (const k of cmpHwKeys) {
      expect(cmpBenchKeys.has(k), `Duplicate key "${k}" in compare hardware table`).toBe(false);
    }
    expect(new Set(cmpHwKeys).size).toBe(cmpHwKeys.length);
  });

  it("리퍼·중고 구매 기준이 실제 패널 종류(IPS vs OLED)·메모리 슬롯·충전 규격에 맞는 도메인 검수 포인트를 정확히 산출한다", () => {
    const workstation = enrichProfileWithSilicon(
      sanitizeDeviceProfile(
        {
          device: {
            name: "ThinkPad P16v Gen 2",
            brand: "Lenovo",
            category: "laptop",
            releaseDate: "2024-05",
            priceBands: [],
            optionCatalog: {
              cpuOptions: ["Intel Core Ultra 7 155H", "Intel Core Ultra 9 185H"],
              gpuOptions: ["Intel Arc 내장 그래픽", "NVIDIA RTX 1000 Ada", "NVIDIA RTX 2000 Ada"],
              ramOptionsGb: [16, 32, 64, 96],
              ramSlotType: "sodimm_upgradeable",
              ramStandard: "DDR5-5600",
              maxRamGb: 96,
            },
          },
          specGroups: [
            {
              group: "연산",
              items: [
                { key: "chipset", label: "CPU", value: "Intel Core Ultra 7 155H", dataKind: "fact" },
                { key: "gpu", label: "GPU", value: "NVIDIA RTX 1000 Ada", dataKind: "fact" },
              ],
            },
            {
              group: "메모리 · 화면",
              items: [
                { key: "ram_gb", label: "RAM", value: "16GB DDR5-5600", rawNumber: 16, unit: "GB", dataKind: "fact" },
                { key: "display_size", label: "디스플레이", value: "16.0\" IPS (1920×1200)", rawNumber: 16, unit: "inch", dataKind: "fact" },
                { key: "brightness_nits", label: "밝기", value: "300 nits", rawNumber: 300, unit: "nits", dataKind: "claimed" },
                { key: "charging_w", label: "충전", value: "170W", rawNumber: 170, unit: "W", dataKind: "claimed" },
              ],
            },
          ],
        },
        "ThinkPad P16v Gen 2"
      )
    );

    const guide = buildRefurbishedGuide(workstation);
    expect(guide.panelType).toBe("IPS");
    expect(guide.checkpoints.length).toBeGreaterThanOrEqual(3);

    // Workstation IPS laptop checkpoints: SODIMM upgradeable + 300nits IPS light-bleed check + battery 85%, ZERO OLED burn-in
    const checkText = guide.checkpoints.map((c) => `${c.label} ${c.value} ${c.note}`).join(" ");
    expect(checkText).toContain("85%");
    expect(checkText).toContain("자가 증설");
    expect(checkText).toContain("45% NTSC");
    expect(checkText).not.toMatch(/OLED\s*(?:잔상|번인)/i);

    // Switching option to 64GB + RTX 2000 Ada recomputes silicon benchmarks without generating fake prices
    const cfg = buildUniversalVariantConfig(workstation);
    const ram64 = cfg.skuOptions.find((s) => s.ramGb === 64)!;
    const rtx2000 = cfg.gpuOptions.find((g) => /RTX 2000/i.test(g.fullName))!;
    const upgraded = applyUniversalSelectionToProfile(workstation, { cpu: null, gpu: rtx2000, sku: ram64 });
    expect(upgraded.device.priceBands).toEqual([]);
    const gpuBench = upgraded.specGroups.flatMap((g) => g.items).find((i) => i.key === "threemark_timespy")?.rawNumber ?? 0;
    expect(gpuBench).toBeGreaterThan(7000);
  });

  it("GET /api/v1/spec 엔드포인트가 공개 Cache-Control·CORS 헤더와 하드웨어 검수 가이드를 포함한 경량 JSON을 반환한다", async () => {
    const req = new Request("http://localhost:3005/api/v1/spec?q=" + encodeURIComponent("맥북프로 m4 16GB"));
    const res = await specV1Get(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=86400");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const body = (await res.json()) as {
      mode: string;
      device: { name: string };
      refurbished: { panelType: string; checkpoints: Array<{ id: string }> };
      options: { sku: unknown[] };
    };
    expect(body.mode).toBe("single");
    expect(body.device.name).toBe("Apple MacBook Pro 14 (M4, 2024)");
    expect(body.refurbished.panelType).toBe("Mini-LED");
    expect(body.refurbished.checkpoints.length).toBeGreaterThanOrEqual(3);
    expect(body.options.sku.length).toBeGreaterThan(0);

    const optRes = await specV1Options();
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("/embed 라우트, postMessage 높이 동기화, IntersectionObserver 3D 뷰포트 게이팅, 사칭 금지 규율을 준수한다", () => {
    const root = process.cwd();
    const embedPage = fs.readFileSync(path.join(root, "app/embed/page.tsx"), "utf8");
    expect(embedPage).toContain("initialEmbed");

    const wb = fs.readFileSync(path.join(root, "components/WorkbenchClient.tsx"), "utf8");
    expect(wb).toContain("DELTA_EMBED_HEIGHT");
    expect(wb).toContain("ResizeObserver");

    const cube = fs.readFileSync(path.join(root, "components/WhiteBenchmarkCube.tsx"), "utf8");
    expect(cube).toContain("IntersectionObserver");

    const rv = fs.readFileSync(path.join(root, "components/ResultView.tsx"), "utf8");
    expect(rv).not.toContain("KREAM 공식 인증");
    expect(rv).toContain("리퍼 · 중고 구매 기준");
    expect(rv).toContain("전체 벤치마크 원시 측정표");
    expect(rv).toContain("물리 확장 · 연결 세부 제원표");
  });
});
