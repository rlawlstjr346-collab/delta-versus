import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OPTIONS as specV1Options } from "@/app/api/v1/spec/route";
import { MASTER_CATALOG, matchCatalogDevice } from "@/lib/catalog";
import { compareNumericMetric, extractBandwidthGbps, extractChargingWatts } from "@/lib/diff";
import { resolveDeviceQuery } from "@/lib/resolver";
import { buildUniversalSpace3DScene, getAlwaysVisibleLabelNodes, project3DPoint } from "@/lib/space3d";
import { normalizeUniversalSpec } from "@/lib/universal";

describe("DELTA. 클린 코어 무결성 전수 검증 (V3.2 Zero-Regression)", () => {
  it("1) 정적 카탈로그 시드 0건, 추정 가격 문구 0건, 기계적 01/02 라벨 0건을 검증한다", () => {
    // V3.2: Zero hardcoded device seeds — 100% open-world search architecture
    expect(MASTER_CATALOG).toHaveLength(0);
    expect(matchCatalogDevice("ThinkPad T480")).toBeNull();
    expect(matchCatalogDevice("ThinkPad P16v")).toBeNull();
    expect(matchCatalogDevice("MacBook Air 15 M4")).toBeNull();

    const root = process.cwd();
    const coreFiles = [
      "lib/types.ts",
      "lib/catalog.ts",
      "lib/universal.ts",
      "lib/resolver.ts",
      "lib/space3d.ts",
      "components/SpecStage3D.tsx",
      "components/RefurbWorkbench.tsx",
    ];
    for (const rel of coreFiles) {
      const code = fs.readFileSync(path.join(root, rel), "utf8");
      expect(code, `${rel} must not contain estimated price text`).not.toMatch(
        /신품\s*약|중고\s*약|등급별\s*예상\s*시세|S급\s*\d/
      );
      expect(code, `${rel} must not contain mechanical 01/02 spec row numbers`).not.toMatch(
        /\b01\s*프로세서|\b02\s*그래픽|내\s*기기로\s*고정|인기\s*리퍼\s*바로\s*비교/
      );
    }
  });

  it("2) 미출시·모순 입력('맥미니 m7', '아이폰 99', '갤럭시 S35', '맥북 라이젠')은 즉시 not_found로 차단된다", async () => {
    const cases: Array<[string, RegExp]> = [
      ["맥미니 m7", /Mac mini/i],
      ["아이폰 99", /iPhone/i],
      ["갤럭시 S35", /Galaxy/i],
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

  it("3) /api/v1/spec OPTIONS CORS 응답과 /embed 무헤더 + ResizeObserver 연동을 검증한다", async () => {
    const optRes = await specV1Options();
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const root = process.cwd();
    const embedPage = fs.readFileSync(path.join(root, "app/embed/page.tsx"), "utf8");
    expect(embedPage).toContain("initialEmbed");
    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    expect(wb).toContain("DELTA_EMBED_HEIGHT");
    expect(wb).toContain("ResizeObserver");
  });

  it("4) 3D 스펙 공간 엔진(space3d.ts)은 피어 0건·순수 1~2개 검색 기기만 배치하고 무-Roll 턴테이블을 유지한다", () => {
    const w = 900;
    const h = 340;
    for (const yaw of [-2.4, -0.62, 0, 1.15, 2.8]) {
      for (const pitch of [0.1, 0.4, 0.92]) {
        const c = project3DPoint(0.5, 0.5, 0.5, yaw, pitch, w, h);
        expect(c.sx).toBeCloseTo(w * 0.5, 5);
        expect(c.sy).toBeCloseTo(h * 0.52, 5);

        const bot = project3DPoint(0.5, 0, 0.5, yaw, pitch, w, h);
        const top = project3DPoint(0.5, 1, 0.5, yaw, pitch, w, h);
        expect(Math.abs(top.sx - bot.sx)).toBeLessThan(0.001);
        expect(top.sy).toBeLessThan(bot.sy);
      }
    }

    const devA = normalizeUniversalSpec({
      slug: "macbook-pro-14-m2",
      canonicalName: "Apple MacBook Pro 14 (M2 Pro)",
      shortName: "MacBook Pro M2",
      brand: "Apple",
      domain: "mac",
      categoryLabel: "노트북",
      releaseYear: 2023,
      trims: [{ id: "std", label: "M2 Pro · 16GB" }],
      metrics: {
        cpu_single: 2650,
        cpu_multi: 14400,
        gpu_compute: 41200,
        display_nits: 600,
        weight_kg: 1.6,
        battery_wh: 70,
        ram_gb: 16,
      },
    })!;

    const devB = normalizeUniversalSpec({
      slug: "macbook-air-15-m4",
      canonicalName: "Apple MacBook Air 15 (M4)",
      shortName: "MacBook Air 15 M4",
      brand: "Apple",
      domain: "mac",
      categoryLabel: "노트북",
      releaseYear: 2025,
      trims: [{ id: "std", label: "M4 · 16GB" }],
      metrics: {
        cpu_single: 3750,
        cpu_multi: 14800,
        gpu_compute: 54800,
        display_nits: 500,
        weight_kg: 1.51,
        battery_wh: 66.5,
        ram_gb: 16,
      },
    })!;

    const soloScene = buildUniversalSpace3DScene(devA, "std", null, null, "performance");
    expect(soloScene.nodes).toHaveLength(1);
    expect(getAlwaysVisibleLabelNodes(soloScene)).toHaveLength(1);

    const compareScene = buildUniversalSpace3DScene(devA, "std", devB, "std", "performance");
    expect(compareScene.nodes).toHaveLength(2);
    expect(compareScene.nodes.every((n) => n.role === "primary" || n.role === "secondary")).toBe(true);
    expect(getAlwaysVisibleLabelNodes(compareScene)).toHaveLength(2);
    expect(compareScene.deltaBadge).not.toBeNull();

    const mobScene = buildUniversalSpace3DScene(devA, "std", devB, "std", "mobility");
    expect(mobScene.mode).toBe("mobility");
    expect(mobScene.canUseMobilityMode).toBe(true);
    expect(mobScene.axes.zLabel).toBe("본체 무게");
  });

  it("5) Apple Compare 980px 시트 구조(<select> 드롭다운, 52px 프로스티드 스티키 바, #F5F5F7 3D 갤러리, zero position: fixed)를 검증한다", () => {
    const root = process.cwd();
    const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    const stage = fs.readFileSync(path.join(root, "components/SpecStage3D.tsx"), "utf8");

    expect(css).toContain("--sheet-width: 980px");
    expect(css).toContain("height: 52px");
    expect(css).toContain("backdrop-filter: saturate(180%) blur(16px)");
    expect(css).toContain("rgba(255, 255, 255, 0.96)");
    expect(css).toContain("--surface-gallery: #f5f5f7");
    expect(css).toContain("max-width: 360px");
    expect(css).toContain("height: 6px");
    expect(css).toContain("position: sticky;");
    expect(css).not.toContain("position: fixed;");
    expect(wb).toContain("<select");
    expect(wb).toContain("ac-sticky-bar");
    expect(wb).toContain("ac-sticky-anchor");
    expect(stage).toContain("getAlwaysVisibleLabelNodes");
  });

  it("6) diff.ts 정수 단일 퍼센테이지(%) 배지·우등 블루/열등 그레이 상태 판정·동률 중립 및 범용 홈 카피를 검증한다", () => {
    const multiDiff = compareNumericMetric(14850, 13800, { higherIsBetter: true });
    expect(multiDiff.winner).toBe("a");
    expect(multiDiff.aState).toBe("winner");
    expect(multiDiff.bState).toBe("loser");
    expect(multiDiff.winnerBadge).toBe("+8%");

    const singleDiff = compareNumericMetric(2650, 3780, { higherIsBetter: true });
    expect(singleDiff.winner).toBe("b");
    expect(singleDiff.bState).toBe("winner");
    expect(singleDiff.aState).toBe("loser");
    expect(singleDiff.winnerBadge).toBe("+43%");

    const hugeDiff = compareNumericMetric(2950, 13650, { higherIsBetter: true });
    expect(hugeDiff.winner).toBe("b");
    expect(hugeDiff.winnerBadge).toBe("+363%");

    // Lower-is-better: weight & TDP
    const weightDiff = compareNumericMetric(1.61, 1.5, {
      higherIsBetter: false,
      unit: "kg",
      suffix: "가벼움",
    });
    expect(weightDiff.winner).toBe("b");
    expect(weightDiff.bState).toBe("winner");
    expect(weightDiff.aState).toBe("loser");
    expect(weightDiff.winnerBadge).toBe("7% 더 가벼움");

    const tdpDiff = compareNumericMetric(120, 98, {
      higherIsBetter: false,
      unit: "W",
    });
    expect(tdpDiff.winner).toBe("b");
    expect(tdpDiff.winnerBadge).toBe("18% 더 낮음");

    // Exact Tie
    const tieDiff = compareNumericMetric(500, 500, { higherIsBetter: true, unit: "nits" });
    expect(tieDiff.winner).toBe("tie");
    expect(tieDiff.aState).toBe("tie");
    expect(tieDiff.bState).toBe("tie");
    expect(tieDiff.isTie).toBe(true);
    expect(tieDiff.winnerBadge).toBeNull();
    expect(tieDiff.tieLabel).toBe("동일");

    expect(extractBandwidthGbps("LPDDR5 통합 메모리 (200GB/s)")).toBe(200);
    expect(extractChargingWatts("MagSafe 3 · USB-C PD 96W")).toBe(96);

    const root = process.cwd();
    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    expect(wb).not.toContain("리퍼비시 기기, 스펙으로");
    expect(wb).toContain("테크 기기 성능, 실측 데이터로 정확히 읽다.");
    expect(wb).toContain("home-search-input");
    expect(wb).toContain("+ 비교 기기 추가");
    expect(wb).toContain("× 비교 닫기");
    expect(wb).toContain("하드웨어 · 중고 체크포인트");
    expect(wb).toContain("다나와 최저가 · 상세정보");
  });
});
