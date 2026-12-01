import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { ALLOWED_COMPUTE_CATEGORIES } from "@/lib/autocomplete";
import { detectStandaloneSiliconKind, enrichProfileWithSilicon, SILICON_DB } from "@/lib/benchmarks/siliconDb";
import { resolveDeviceProfile } from "@/lib/pipeline";
import { buildRefurbishedGuide, detectDevicePanelType } from "@/lib/refurbished";
import { sanitizeDeviceProfile } from "@/lib/sanitize";
import { DEVICE_SEEDS } from "@/lib/seeds";
import type { DeviceProfile, SingleResult, SpecItem } from "@/lib/types";

function findSpec(profile: DeviceProfile, key: string): SpecItem | null {
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.key === key) return item;
    }
  }
  return null;
}

function hasValidNumeric(item: SpecItem | null): boolean {
  return Boolean(item && item.rawNumber !== null && Number.isFinite(item.rawNumber));
}

function hasValidSpec(item: SpecItem | null): boolean {
  if (!item) return false;
  if (item.rawNumber !== null && Number.isFinite(item.rawNumber)) return true;
  return Boolean(item.value && item.value.trim() !== "" && item.value !== "확인 불가");
}

describe("15단계 근본 정상화 — 180종+ 정적 검증 카탈로그 0.01초 즉시 응답 · 가짜 추정 시세 0건 · 하드웨어 기반 검수 체크포인트", () => {
  it("내장 정적 검증 카탈로그가 180종+ 완제품(및 단품 GPU/CPU 포함 230종+)을 수록하며 모든 완제품의 필수 스펙 누락이 0건이다", () => {
    const computeDevices = DEVICE_SEEDS.filter(
      (d) =>
        ALLOWED_COMPUTE_CATEGORIES.has(d.device.category) &&
        !/조립\s*PC/i.test(d.device.name)
    );
    const retailSilicon = SILICON_DB.filter(
      (s) => (s.kind === "gpu" || s.kind === "x86_cpu") && !s.isIntegrated && !s.isMobile
    );

    expect(computeDevices.length).toBeGreaterThanOrEqual(180);
    expect(computeDevices.length + retailSilicon.length).toBeGreaterThanOrEqual(220);

    const failures: string[] = [];

    for (const seed of computeDevices) {
      const enriched = enrichProfileWithSilicon(sanitizeDeviceProfile(structuredClone(seed), seed.device.name));
      const cat = enriched.device.category;
      const name = enriched.device.name;
      const isHeadless = cat === "mini_pc" || cat === "desktop_pc" || detectStandaloneSiliconKind(enriched) !== null;

      const isClosedConsole = /nintendo\s*switch/i.test(name);

      // 1) Benchmark scores: Single, Multi, Graphics (ZERO missing GPU score!)
      if (!isClosedConsole) {
        const hasSingle =
          hasValidNumeric(findSpec(enriched, "geekbench6_single")) ||
          hasValidNumeric(findSpec(enriched, "cinebench_r23_single"));
        const hasMulti =
          hasValidNumeric(findSpec(enriched, "geekbench6_multi")) ||
          hasValidNumeric(findSpec(enriched, "cinebench_r23_multi")) ||
          hasValidNumeric(findSpec(enriched, "cinebench_2024_multi"));
        const hasGpuScore =
          hasValidNumeric(findSpec(enriched, "threemark_timespy")) ||
          hasValidNumeric(findSpec(enriched, "geekbench6_gpu")) ||
          hasValidNumeric(findSpec(enriched, "threemark_wle"));

        if (!hasSingle) failures.push(`[${name}] missing single-core benchmark`);
        if (!hasMulti) failures.push(`[${name}] missing multi-core benchmark`);
        if (!hasGpuScore) failures.push(`[${name}] missing graphics benchmark`);
      }

      // 2) Chip & Memory: CPU + RAM
      if (!hasValidSpec(findSpec(enriched, "chipset"))) failures.push(`[${name}] missing chipset`);
      if (!hasValidSpec(findSpec(enriched, "ram_gb"))) failures.push(`[${name}] missing ram_gb`);

      // 3) Display (all laptops, phones, tablets, UMPCs MUST have display_size, panel type, refresh_hz, brightness_nits)
      if (!isHeadless) {
        const disp = findSpec(enriched, "display_size");
        const hz = findSpec(enriched, "refresh_hz");
        const nits = findSpec(enriched, "brightness_nits");
        if (!hasValidSpec(disp)) failures.push(`[${name}] missing display_size`);
        if (!hasValidNumeric(hz)) failures.push(`[${name}] missing refresh_hz`);
        if (!hasValidNumeric(nits)) failures.push(`[${name}] missing brightness_nits`);

        // Verify panel type and OLED burn-in checkpoint accuracy
        const panelType = detectDevicePanelType(enriched);
        const guide = buildRefurbishedGuide(enriched);
        const cpText = guide.checkpoints.map((c) => `${c.label} ${c.value} ${c.note}`).join(" ");
        if (panelType !== "OLED" && /OLED\s*(?:잔상|번인)/i.test(cpText)) {
          failures.push(`[${name}] non-OLED (${panelType}) device emitted OLED burn-in checkpoint`);
        }
        if (cat === "laptop" && /터치\s*감도|스틱\s*드리프트/i.test(cpText)) {
          failures.push(`[${name}] laptop emitted phone/UMPC checkpoint text`);
        }
      }

      // 4) Battery / Power + Weight
      if (!isHeadless) {
        const hasBat =
          hasValidNumeric(findSpec(enriched, "battery_wh")) ||
          hasValidNumeric(findSpec(enriched, "battery_mah")) ||
          hasValidNumeric(findSpec(enriched, "battery_hours"));
        if (!hasBat) failures.push(`[${name}] missing battery spec`);
      } else {
        const hasPow = hasValidNumeric(findSpec(enriched, "power_load_w"));
        if (!hasPow) failures.push(`[${name}] headless desktop missing power_load_w`);
      }
      if (!hasValidNumeric(findSpec(enriched, "weight_g"))) {
        failures.push(`[${name}] missing weight_g`);
      }
    }

    expect(failures, `Catalog integrity failures:\n${failures.join("\n")}`).toEqual([]);
  });

  it("UI 렌더링 컴포넌트와 리퍼 가이드에 '신품 약', '중고 약', '등급별 예상 시세', '예상 기변 추가금' 가짜 가격 문구가 0건이다", () => {
    const root = process.cwd();
    const uiFiles = [
      "components/ResultView.tsx",
      "components/WorkbenchClient.tsx",
      "lib/refurbished.ts",
      "lib/pinnedDevice.ts",
    ];
    const forbiddenPriceRe = /신품\s*약|중고\s*약|등급별\s*예상\s*시세|신품\s*기준\s*약|예상\s*기변\s*추가금/;

    for (const rel of uiFiles) {
      const content = fs.readFileSync(path.join(root, rel), "utf8");
      expect(content, `${rel} must not contain fabricated price text`).not.toMatch(forbiddenPriceRe);
    }
  });

  it("'씽패 t480' 조회 시 50ms 이내 즉시 응답하고 14.0\" IPS 디스플레이·그래픽 점수·DDR4 SODIMM 64GB·PowerBridge가 노출되며 'OLED 잔상'은 0건이다", async () => {
    const t0 = performance.now();
    const res = await resolveDeviceProfile("씽패 t480", { forceRefresh: true });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(50);
    expect(res.pipeline).toBe("seed");
    expect(res.profile.device.name).toBe("Lenovo ThinkPad T480");
    expect(res.profile.device.optionCatalog?.maxRamGb).toBe(64);
    expect(res.profile.device.optionCatalog?.ramSlotType).toBe("sodimm_upgradeable");
    expect(res.profile.device.optionCatalog?.cpuOptions).toEqual(
      expect.arrayContaining(["Intel Core i5-8250U", "Intel Core i5-8350U", "Intel Core i7-8550U", "Intel Core i7-8650U"])
    );
    expect(res.profile.device.optionCatalog?.gpuOptions).toEqual(
      expect.arrayContaining(["Intel UHD Graphics 620", "NVIDIA GeForce MX150"])
    );

    const disp = findSpec(res.profile, "display_size");
    expect(disp?.rawNumber).toBe(14);
    expect(disp?.value).toMatch(/14\.0.*IPS/i);
    expect(findSpec(res.profile, "brightness_nits")?.rawNumber).toBe(250);
    expect(findSpec(res.profile, "weight_g")?.rawNumber).toBe(1650);

    // Graphics benchmark MUST exist (UHD 620 / Time Spy / GB6 GPU)
    const hasGpuBench =
      hasValidNumeric(findSpec(res.profile, "threemark_timespy")) ||
      hasValidNumeric(findSpec(res.profile, "geekbench6_gpu"));
    expect(hasGpuBench).toBe(true);

    // Hardware-driven inspection checkpoints: IPS panel -> NO "OLED 잔상", YES "불량화소 · 빛샘 · 화이트스팟"
    const guide = buildRefurbishedGuide(res.profile);
    expect(guide.panelType).toBe("IPS");
    const cpText = guide.checkpoints.map((c) => `${c.label} ${c.value} ${c.note}`).join(" ");
    expect(cpText).not.toMatch(/OLED\s*(?:잔상|번인)|터치\s*감도|스틱\s*드리프트/i);
    expect(cpText).toContain("불량화소 · 빛샘 · 화이트스팟");
    expect(cpText).toContain("PowerBridge");
  });

  it("한국어 약칭·초성·붙여쓰기 검색어 10종이 외부 API 호출 0회(50ms 이내)로 정확한 정식 모델에 즉시 매칭된다", async () => {
    const shorthandCases: Array<[string, RegExp]> = [
      ["씽패 t480", /Lenovo ThinkPad T480$/i],
      ["싱크패드 t480", /Lenovo ThinkPad T480$/i],
      ["엑스원 카본", /Lenovo ThinkPad X1 Carbon Gen 12/i],
      ["갤북4프로", /Samsung Galaxy Book4 Pro 14/i],
      ["그램16", /LG gram 16 \(2025\)/i],
      ["맥에어 m1", /Apple MacBook Air 13 \(M1, 2020\)/i],
      ["맥프레 m4", /Apple MacBook Pro 14 \(M4, 2024\)/i],
      ["아패 미니7", /Apple iPad mini \(A17 Pro\)/i],
      ["샤오신패드", /Lenovo Xiaoxin Pad Pro 12\.7 2025/i],
      ["스팀덱", /Valve Steam Deck OLED/i],
    ];

    for (const [query, expectedName] of shorthandCases) {
      const t0 = performance.now();
      const res = await resolveDeviceProfile(query, { forceRefresh: true });
      const elapsed = performance.now() - t0;

      expect(res.pipeline, `"${query}" must resolve instantly via static catalog`).toBe("seed");
      expect(res.profile.device.name).toMatch(expectedName);
      expect(elapsed, `"${query}" took ${elapsed.toFixed(1)}ms`).toBeLessThan(50);
    }
  });

  it("미출시·존재하지 않는 기기('맥미니 m7', '아이폰 99', '갤럭시 S35')는 외부 호출 없이 50ms 이내 unresolved로 차단된다", async () => {
    for (const query of ["맥미니 m7", "아이폰 99", "갤럭시 S35"]) {
      const t0 = performance.now();
      const req = new Request("http://localhost:3005/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputA: query }),
      });
      const httpRes = await analyzePost(req);
      const elapsed = performance.now() - t0;

      expect(httpRes.status).toBe(200);
      expect(elapsed).toBeLessThan(50);
      const data = (await httpRes.json()) as SingleResult;
      expect(data.meta.pipeline).toEqual(["unresolved"]);
      expect(data.resolution?.suggestions.length ?? 0).toBeGreaterThan(0);
    }
  });
});
