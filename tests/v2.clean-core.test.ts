import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GET as specV1Get, OPTIONS as specV1Options } from "@/app/api/v1/spec/route";
import {
  buildInspectionPoints,
  getCategoryBenchmarkCeilings,
  getDefaultComparePeer,
  getSuggestedCompareRivals,
  MASTER_CATALOG,
  matchCatalogDevice,
} from "@/lib/catalog";
import { compareNumericMetric, extractBandwidthGbps, extractChargingWatts } from "@/lib/diff";
import { resolveDeviceQuery } from "@/lib/resolver";
import {
  buildSpace3DScene,
  getAlwaysVisibleLabelNodes,
  getLandmarkPeerSlugs,
  project3DPoint,
} from "@/lib/space3d";

describe("DELTA. V2 클린 코어 무결성 전수 검증", () => {
  it("1) 전 카탈로그 완제품의 6대 제원 및 3축 벤치마크 누락이 0건이고, 추정 가격 문구('신품 약', '중고 약', 'S급')가 0건이다", () => {
    expect(MASTER_CATALOG.length).toBeGreaterThanOrEqual(50);

    const failures: string[] = [];
    for (const dev of MASTER_CATALOG) {
      if (!dev.trims.length) failures.push(`[${dev.slug}] empty trims`);

      for (const t of dev.trims) {
        if (!t.cpu || !t.gpu || t.ramGb <= 0) {
          failures.push(`[${dev.slug}:${t.id}] missing cpu/gpu/ram`);
        }
        if (dev.category !== "gpu" && t.benchmarks.gb6Single <= 0) {
          failures.push(`[${dev.slug}:${t.id}] missing gb6Single`);
        }
        if (t.benchmarks.cbR23MultiOrGb6Multi <= 0 || t.benchmarks.gpu3dMarkOrMetal <= 0) {
          failures.push(`[${dev.slug}:${t.id}] missing multi or gpu benchmark`);
        }

        const cps = buildInspectionPoints(dev, t);
        if (cps.length !== 3) failures.push(`[${dev.slug}] expected 3 inspection points, got ${cps.length}`);
        const cpText = cps.map((c) => `${c.label} ${c.value} ${c.detail}`).join(" ");
        if (dev.display.panelType !== "OLED" && /OLED|번인/i.test(cpText)) {
          failures.push(`[${dev.slug}] non-OLED device emitted OLED/burn-in text`);
        }
        if ((dev.category === "laptop" || dev.category === "mac") && /스틱\s*드리프트|터치\s*감도/i.test(cpText)) {
          failures.push(`[${dev.slug}] laptop/mac emitted UMPC/phone inspection text`);
        }
      }

      // Display required for all non-headless devices
      const isHeadless = dev.category === "gpu" || /mac-mini|mac-studio/i.test(dev.slug);
      if (!isHeadless) {
        if (
          !dev.display.sizeInch ||
          !dev.display.resolution ||
          !dev.display.panelType ||
          !dev.display.refreshHz ||
          !dev.display.brightnessNits
        ) {
          failures.push(`[${dev.slug}] incomplete display specs`);
        }
      }

      if (!dev.battery.capacityWhOrMah || !dev.battery.chargingSpec) {
        failures.push(`[${dev.slug}] missing battery/power spec`);
      }
      if (!dev.weightGrams || dev.weightGrams <= 0) {
        failures.push(`[${dev.slug}] missing weightGrams`);
      }
    }

    expect(failures, `Catalog integrity failures:\n${failures.join("\n")}`).toEqual([]);

    // Zero fabricated price text & zero mechanical 01/02 labels across ALL V2.1 source files
    const root = process.cwd();
    const v2Files = [
      "lib/types.ts",
      "lib/catalog.ts",
      "lib/resolver.ts",
      "lib/space3d.ts",
      "components/SpecStage3D.tsx",
      "components/RefurbWorkbench.tsx",
    ];
    for (const rel of v2Files) {
      const code = fs.readFileSync(path.join(root, rel), "utf8");
      expect(code, `${rel} must not contain estimated price text`).not.toMatch(/신품\s*약|중고\s*약|등급별\s*예상\s*시세|S급\s*\d/);
      expect(code, `${rel} must not contain mechanical 01/02 spec row numbers`).not.toMatch(/\b01\s*프로세서|\b02\s*그래픽|내\s*기기로\s*고정|인기\s*리퍼\s*바로\s*비교/);
    }
  });

  it("2) ThinkPad P14s Gen 5는 Intel/AMD 섀시가 분리되어 비실존 RTX 1000/2000 Ada가 0건이며, P14s(155H) < P16v(155H) 멀티코어 차등이 정확하다", async () => {
    const p14sIntelRes = await resolveDeviceQuery("ThinkPad P14s Gen 5", { skipNetwork: true });
    const p14sAmdRes = await resolveDeviceQuery("ThinkPad P14s Gen 5 AMD", { skipNetwork: true });
    const p16vRes = await resolveDeviceQuery("ThinkPad P16v Gen 2 32기가 RTX 1000", { skipNetwork: true });

    expect(p14sIntelRes.status).toBe("found");
    expect(p14sAmdRes.status).toBe("found");
    expect(p16vRes.status).toBe("found");

    if (p14sIntelRes.status !== "found" || p14sAmdRes.status !== "found" || p16vRes.status !== "found") {
      throw new Error("Expected found");
    }

    // Chassis separation: Intel (14.5", 1610g, 75Wh) vs AMD (14.0", 1310g, 52.5Wh)
    expect(p14sIntelRes.device.slug).toBe("thinkpad-p14s-gen5-intel");
    expect(p14sIntelRes.device.display.sizeInch).toBe(14.5);
    expect(p14sIntelRes.device.weightGrams).toBe(1610);
    expect(p14sIntelRes.device.battery.capacityWhOrMah).toBe(75);

    expect(p14sAmdRes.device.slug).toBe("thinkpad-p14s-gen5-amd");
    expect(p14sAmdRes.device.display.sizeInch).toBe(14.0);
    expect(p14sAmdRes.device.weightGrams).toBe(1310);
    expect(p14sAmdRes.device.battery.capacityWhOrMah).toBe(52.5);
    expect(p14sAmdRes.device.trims.every((t) => /8840HS/i.test(t.cpu) && /780M/i.test(t.gpu))).toBe(true);

    // ZERO nonexistent RTX 1000/2000/3000 Ada on P14s Gen 5!
    const p14sGpus = p14sIntelRes.device.trims.map((t) => t.gpu).join(" ");
    expect(p14sGpus).not.toMatch(/RTX\s*[123]000\s*Ada/i);
    expect(p14sGpus).toMatch(/RTX\s*500\s*Ada/i);

    // Thermal chassis differentiation: same Core Ultra 7 155H scores lower in slim P14s (~14,200) than workstation P16v (~16,500)
    const p14s155h = p14sIntelRes.device.trims.find((t) => /155H/i.test(t.cpu))!;
    const p16v155h = p16vRes.device.trims.find((t) => /155H/i.test(t.cpu))!;
    expect(p14s155h.benchmarks.cbR23MultiOrGb6Multi).toBeLessThan(p16v155h.benchmarks.cbR23MultiOrGb6Multi);
    expect(p16vRes.pinnedTrimId).toBe("p16vg2-155h-rtx1000-32");
  });

  it("3) '씽크패드 T480' 조회 시 50ms 이내 응답하고 14.0\" IPS 디스플레이·PowerBridge·UHD620/MX150을 표기하며 OLED 오표기가 0건이다", async () => {
    const t0 = performance.now();
    const res = await resolveDeviceQuery("씽크패드 T480", { skipNetwork: true });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(50);
    expect(res.status).toBe("found");
    if (res.status !== "found") throw new Error("Expected T480 found");

    expect(res.source).toBe("catalog");
    expect(res.device.canonicalName).toBe("Lenovo ThinkPad T480");
    expect(res.device.display.sizeInch).toBe(14.0);
    expect(res.device.display.panelType).toBe("IPS");
    expect(res.device.weightGrams).toBe(1650);
    expect(res.device.ramSpec.slotType).toBe("sodimm_2slot");
    expect(res.device.ramSpec.maxRamGb).toBe(64);

    const serialized = JSON.stringify(res.device) + JSON.stringify(buildInspectionPoints(res.device, res.device.trims[0]));
    expect(serialized).not.toMatch(/OLED/i);
    expect(serialized).toContain("PowerBridge");
  });

  it("4) 미출시·모순 입력('맥미니 m7', '아이폰 99', '갤럭시 S35', '맥북 라이젠')은 즉시 not_found로 차단되고 정식 모델 추천 알약을 반환한다", async () => {
    const cases: Array<[string, RegExp]> = [
      ["맥미니 m7", /Mac mini/i],
      ["아이폰 99", /iPhone 16/i],
      ["갤럭시 S35", /Galaxy S25/i],
      ["맥북 라이젠", /MacBook/i],
    ];

    for (const [query, expectedSugRe] of cases) {
      const t0 = performance.now();
      const res = await resolveDeviceQuery(query, { skipNetwork: true });
      expect(performance.now() - t0).toBeLessThan(50);
      expect(res.status, `"${query}" must be blocked as not_found`).toBe("not_found");
      if (res.status !== "not_found") continue;
      expect(res.suggestions.length).toBeGreaterThan(0);
      expect(res.suggestions.some((s) => expectedSugRe.test(s.canonicalName))).toBe(true);
    }
  });

  it("5) GET /api/v1/spec?q=... 공개 캐시·CORS 헤더와 /embed 무헤더 + ResizeObserver 연동을 검증한다", async () => {
    const req = new Request("http://localhost:3005/api/v1/spec?q=" + encodeURIComponent("맥북프로 m4 24GB"));
    const res = await specV1Get(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=86400");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const body = (await res.json()) as {
      status: string;
      source: string;
      device: { canonicalName: string };
      pinnedTrimId: string;
      inspectionPoints: unknown[];
      kreamUrl: string;
    };
    expect(body.status).toBe("found");
    expect(body.source).toBe("catalog");
    expect(body.device.canonicalName).toBe("Apple MacBook Pro 14 (M4, 2024)");
    expect(body.pinnedTrimId).toContain("24");
    expect(body.inspectionPoints).toHaveLength(3);
    expect(body.kreamUrl).toContain("kream.co.kr/search");

    const optRes = await specV1Options();
    expect(optRes.status).toBe(204);

    // Verify /embed route & DELTA_EMBED_HEIGHT postMessage
    const root = process.cwd();
    const embedPage = fs.readFileSync(path.join(root, "app/embed/page.tsx"), "utf8");
    expect(embedPage).toContain("initialEmbed");
    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    expect(wb).toContain("DELTA_EMBED_HEIGHT");
    expect(wb).toContain("ResizeObserver");
  });

  it("6) 3D 스펙 공간 엔진(space3d.ts)은 6~8개 대표 실버 도트를 배치하고 상시 텍스트 라벨은 선택 기기(A/B)로만 제한한다", () => {
    const t480 = matchCatalogDevice("ThinkPad T480")!;
    const airM1 = matchCatalogDevice("맥북 에어 M1")!;

    const perfScene = buildSpace3DScene(t480.device, t480.pinnedTrimId, airM1.device, airM1.pinnedTrimId, "performance");
    expect(perfScene.mode).toBe("performance");
    const peers = perfScene.nodes.filter((n) => n.role === "peer");
    expect(peers.length).toBeGreaterThanOrEqual(6);
    expect(peers.length).toBeLessThanOrEqual(8);
    expect(perfScene.deltaBadge).not.toBeNull();

    // Always-visible floating pill labels MUST strictly contain ONLY primary & secondary (zero peer text labels!)
    const alwaysLabels = getAlwaysVisibleLabelNodes(perfScene);
    expect(alwaysLabels).toHaveLength(2);
    expect(alwaysLabels.every((n) => n.role === "primary" || n.role === "secondary")).toBe(true);

    const singleScene = buildSpace3DScene(t480.device, t480.pinnedTrimId, null, null, "performance");
    expect(getAlwaysVisibleLabelNodes(singleScene)).toHaveLength(1);

    const mobScene = buildSpace3DScene(t480.device, t480.pinnedTrimId, airM1.device, airM1.pinnedTrimId, "mobility");
    expect(mobScene.mode).toBe("mobility");
    expect(mobScene.canUseMobilityMode).toBe(true);
    expect(mobScene.axes.zLabel).toBe("가벼움");
  });

  it("7) Apple Compare 980px 시트 구조(<select> 트림 드롭다운, 52px 프로스티드 스티키 바, #F5F5F7 3D 갤러리)를 코드로 검증한다", () => {
    const root = process.cwd();
    const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    const stage = fs.readFileSync(path.join(root, "components/SpecStage3D.tsx"), "utf8");

    expect(css).toContain("--sheet-width: 980px");
    expect(css).toContain("height: 52px");
    expect(css).toContain("backdrop-filter: saturate(180%) blur(20px)");
    expect(css).toContain("--surface-gallery: #f5f5f7");
    expect(css).toContain("max-width: 360px");
    expect(css).toContain("height: 6px");
    expect(wb).toContain("<select");
    expect(wb).toContain("ac-sticky-bar");
    expect(wb).toContain("배터리 및 연결");
    expect(stage).toContain("getAlwaysVisibleLabelNodes");
    expect(stage).toContain("getLandmarkPeerSlugs");
  });

  it("8) V2.2 3D 턴테이블 중심 피벗·무-Roll 회전·랜드마크 2개 제한·단독 진입 자동 페어링·카테고리 게이지 상한을 검증한다", () => {
    // 1) Cube center (0.5, 0.5, 0.5) NEVER drifts across arbitrary yaw/pitch angles
    const w = 900;
    const h = 340;
    for (const yaw of [-2.4, -0.62, 0, 1.15, 2.8]) {
      for (const pitch of [0.1, 0.4, 0.92]) {
        const c = project3DPoint(0.5, 0.5, 0.5, yaw, pitch, w, h);
        expect(c.sx).toBeCloseTo(w * 0.5, 5);
        expect(c.sy).toBeCloseTo(h * 0.52, 5);

        // Vertical central axis (0.5, 0->1, 0.5) has strictly ZERO horizontal tilt (Roll = 0)
        const bot = project3DPoint(0.5, 0, 0.5, yaw, pitch, w, h);
        const top = project3DPoint(0.5, 1, 0.5, yaw, pitch, w, h);
        expect(Math.abs(top.sx - bot.sx)).toBeLessThan(0.001);
        expect(top.sy).toBeLessThan(bot.sy);
      }
    }

    // 2) Landmark peer captions capped at max 2
    const airM1 = matchCatalogDevice("맥북 에어 M1")!;
    const proM4 = matchCatalogDevice("맥북 프로 14 M4")!;
    const scene = buildSpace3DScene(airM1.device, airM1.pinnedTrimId, proM4.device, proM4.pinnedTrimId, "performance");
    expect(getLandmarkPeerSlugs(scene).size).toBeLessThanOrEqual(2);

    // 3) Single `?q=` default peer auto-pairing
    expect(getDefaultComparePeer(airM1.device).slug).toBe("macbook-pro-14-m4");
    expect(getDefaultComparePeer(matchCatalogDevice("씽크패드 T480")!.device).slug).toBe("thinkpad-t14-gen5");
    expect(getDefaultComparePeer(matchCatalogDevice("아이폰 13 프로")!.device).slug).toBe("iphone-16-pro");

    // 4) Category benchmark ceilings keep Air M1 & Pro M4 bars strictly below 100%
    const ceil = getCategoryBenchmarkCeilings("mac");
    expect(proM4.device.trims[0].benchmarks.cbR23MultiOrGb6Multi / ceil.multi).toBeLessThan(0.8);
    expect(airM1.device.trims[0].benchmarks.cbR23MultiOrGb6Multi / ceil.multi).toBeLessThan(0.5);
  });

  it("9) V2.3 diff.ts 수치 증감(+/-)·역방향 무게 판정·동률 중립 처리 및 범용 홈·1인 단독 상세 스펙 구조를 검증한다", () => {
    // Higher-is-better: Multi-core, Brightness, Battery, RAM, Hz, Bandwidth
    const multiDiff = compareNumericMetric(14850, 13800, { higherIsBetter: true });
    expect(multiDiff.winner).toBe("a");
    expect(multiDiff.aBetter).toBe(true);
    expect(multiDiff.bBetter).toBe(false);
    expect(multiDiff.winnerBadge).toBe("+1,050 (+7.6%)");

    const singleDiff = compareNumericMetric(2650, 3780, { higherIsBetter: true });
    expect(singleDiff.winner).toBe("b");
    expect(singleDiff.bBetter).toBe(true);
    expect(singleDiff.winnerBadge).toBe("+1,130 (+42.6%)");

    const nitsDiff = compareNumericMetric(600, 412, { higherIsBetter: true, unit: "nits", spaceBeforeUnit: true });
    expect(nitsDiff.aBetter).toBe(true);
    expect(nitsDiff.winnerBadge).toBe("+188 nits (+45.6%)");

    const hzDiff = compareNumericMetric(120, 60, {
      higherIsBetter: true,
      unit: "Hz",
      suffix: "주사율",
      useMultiplierOnExactMultiple: true,
    });
    expect(hzDiff.aBetter).toBe(true);
    expect(hzDiff.winnerBadge).toBe("+60Hz (2배 주사율)");

    const ramDiff = compareNumericMetric(16, 32, {
      higherIsBetter: true,
      unit: "GB",
      suffix: "용량",
      useMultiplierOnExactMultiple: true,
    });
    expect(ramDiff.bBetter).toBe(true);
    expect(ramDiff.winnerBadge).toBe("+16GB (2배 용량)");

    const batDiff = compareNumericMetric(70, 72.4, { higherIsBetter: true, unit: "Wh", spaceBeforeUnit: true });
    expect(batDiff.bBetter).toBe(true);
    expect(batDiff.winnerBadge).toBe("+2.4 Wh (+3.4%)");

    // Lower-is-better (reverse winner): Weight & GPU TDP
    const weightDiff = compareNumericMetric(1600, 1550, {
      higherIsBetter: false,
      unit: "g",
      suffix: "가벼움",
    });
    expect(weightDiff.winner).toBe("b");
    expect(weightDiff.aBetter).toBe(false);
    expect(weightDiff.bBetter).toBe(true);
    expect(weightDiff.winnerBadge).toBe("-50g (-3.1% 가벼움)");

    // Exact Tie: BOTH sides neutral
    const tieDiff = compareNumericMetric(1000, 1000, { higherIsBetter: true, unit: "nits", spaceBeforeUnit: true });
    expect(tieDiff.winner).toBe("tie");
    expect(tieDiff.aBetter).toBe(false);
    expect(tieDiff.bBetter).toBe(false);
    expect(tieDiff.isTie).toBe(true);
    expect(tieDiff.winnerBadge).toBeNull();
    expect(tieDiff.tieLabel).toBe("동일");

    // Extractors & rivals
    expect(extractBandwidthGbps("LPDDR5 통합 메모리 (200GB/s)")).toBe(200);
    expect(extractChargingWatts("MagSafe 3 · USB-C PD 96W")).toBe(96);
    const m4 = matchCatalogDevice("맥북프로 m4")!;
    expect(getSuggestedCompareRivals(m4.device, 4).length).toBe(4);

    // Home general-tech copy, single search bar, solo `?q=` flow & native sticky header (zero position: fixed)
    const root = process.cwd();
    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
    expect(wb).not.toContain("리퍼비시 기기, 스펙으로");
    expect(wb).toContain("테크 기기 성능, 실측 데이터로 정확히 읽다.");
    expect(wb).toContain("home-search-input");
    expect(wb).toContain("+ 비교 기기 추가");
    expect(wb).toContain("× 비교 닫기");
    expect(wb).toContain("하드웨어 · 중고 체크포인트");
    expect(wb).toContain("다나와 최저가 · 상세정보");
    expect(wb).not.toContain("getDefaultComparePeer(");
    expect(css).toContain("position: sticky;");
    expect(css).not.toContain("position: fixed;");
  });
});
