import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GET as suggestGet, OPTIONS as suggestOptions } from "@/app/api/v1/suggest/route";
import { HOME_EXAMPLE_QUERIES, inspectQueryIdentity, MASTER_CATALOG, matchCatalogDevice } from "@/lib/catalog";
import { compareNumericMetric } from "@/lib/diff";
import { D1_CACHE_PREFIX, extractJsonObject, resolveDeviceQuery } from "@/lib/resolver";
import {
  buildUniversalSpace3DScene,
  determine3DWinner,
  formatStagePercentDelta,
  getAlwaysVisibleLabelNodes,
  getCameraPresetForAxis,
  project3DPoint,
} from "@/lib/space3d";
import type { TechDomain } from "@/lib/types";
import {
  getDefaultAxesForDomain,
  inferMetricFocus3D,
  isObjectiveAxisLabel,
  isUniversalCompatibleWithGuard,
  normalizeUniversalSpec,
  SUBJECTIVE_OR_PRICE_AXIS_RE,
} from "@/lib/universal";

describe("DELTA. V3.2 순수 오픈월드 검색 일원화 · 도메인 고정 슬롯 · 순수 1~2기기 3D · 단일 % 비교 검증", () => {
  it("1) 정적 카탈로그 시드 전량 폐기(0건), D1 v7 캐시 승격, 실시간 재검색(?refresh=1) 및 Workers AI 바인딩 검증", () => {
    expect(MASTER_CATALOG).toHaveLength(0);
    expect(HOME_EXAMPLE_QUERIES).toHaveLength(5);

    const mustNotBeSeeded = [
      "ThinkPad P16v",
      "ThinkPad T480",
      "MacBook Air 15 M4",
      "MacBook Pro M2",
      "씽크패드 p16s",
      "델 XPS 13 9340",
      "샤오미 14 울트라",
      "소니 a7c2",
      "소니 WH-1000XM5",
      "에어팟 프로 2",
      "애플워치 울트라 2",
      "닌텐도 스위치 OLED",
      "LG 울트라기어 32GS95UE",
      "라이젠 7800X3D",
    ];

    for (const q of mustNotBeSeeded) {
      expect(matchCatalogDevice(q), `"${q}" must be resolved dynamically, NOT statically seeded`).toBeNull();
    }

    expect(D1_CACHE_PREFIX).toBe("v11:");

    const root = process.cwd();
    const wrangler = fs.readFileSync(path.join(root, "wrangler.jsonc"), "utf8");
    expect(wrangler).toContain('"ai"');
    expect(wrangler).toContain('"binding": "AI"');
    expect(wrangler).toContain('"binding": "DB"');

    const specRoute = fs.readFileSync(path.join(root, "app/api/v1/spec/route.ts"), "utf8");
    expect(specRoute).toContain('searchParams.get("refresh")');
    expect(specRoute).toContain("forceRefresh");

    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    expect(wb).toContain("refresh-spec-btn");
    expect(wb).toContain("실시간 재검색 ↻");
    expect(wb).toContain("refresh=1");

    // Guard must NOT reject legitimate non-PC or LG Electronics / AMD CPU queries
    expect(inspectQueryIdentity("LG 울트라기어 32GS95UE").contradictory).toBe(false);
    expect(inspectQueryIdentity("라이젠 7800X3D").contradictory).toBe(false);
  });

  it("2) 도메인 고정 슬롯 강제 정규화: 오염된 MacBook Pro M2 vs Air 15 M4 응답도 4열 KPI·3열 벤치마크·단위가 100% 정렬된다", () => {
    // Deliberately feed mismatched/noisy raw LLM output (hours in battery, SSD in GPU, grams instead of kg, GPU cores in display)
    const noisyMbpM2 = normalizeUniversalSpec({
      slug: "macbook-pro-13-m2",
      canonicalName: "Apple MacBook Pro 13 (M2, 2022)",
      shortName: "MacBook Pro M2",
      brand: "Apple",
      domain: "mac",
      categoryLabel: "노트북",
      releaseYear: 2022,
      relatedModels: ["MacBook Pro 14 (M2 Pro)", "MacBook Air 13 (M2)"],
      trims: [{ id: "m2-16", label: "M2 · 16GB · 512GB" }],
      heroMetrics: [
        { id: "m1", label: "멀티코어", displayValue: "10,050 점", subLabel: "Geekbench 6", quant: { numericValue: 10050, unit: "pts", higherIsBetter: true } },
        { id: "m2", label: "GPU 코어", displayValue: "10코어", subLabel: "Apple GPU", quant: { numericValue: 10, unit: "cores", higherIsBetter: true } },
        { id: "m3", label: "배터리", displayValue: "17시간", subLabel: "영상 재생", quant: { numericValue: 17, unit: "h", higherIsBetter: true } },
        { id: "m4", label: "무게", displayValue: "1400g", subLabel: "본체", quant: { numericValue: 1400, unit: "g", higherIsBetter: false } },
      ],
      quantBars: [
        { id: "q1", label: "싱글코어", displayValue: "2,600", numericValue: 2600, unit: "pts", ceiling: 4500, higherIsBetter: true, source: "GB6" },
        { id: "q2", label: "3DMark", displayValue: "5,521", numericValue: 5521, unit: "pts", ceiling: 20000, higherIsBetter: true, source: "3DMark" },
        { id: "q3", label: "SSD 속도", displayValue: "6651MB/s", numericValue: 6651, unit: "MB/s", ceiling: 8000, higherIsBetter: true, source: "Disk" },
      ],
      metrics: {
        cpu_single: 2600,
        cpu_multi: 10050,
        gpu_compute: 45500,
        display_nits: 500,
        weight_kg: 1.4,
        battery_wh: 58.2,
        ram_gb: 16,
      },
      specs: {
        chip: "Apple M2 (8코어 CPU · 10코어 GPU)",
        ram: "16GB LPDDR5 통합 메모리 (100GB/s)",
        storage: "512GB NVMe SSD",
        display: "13.3인치 Retina IPS · 2560×1600 · 60Hz · 500 nits",
        battery: "58.2 Wh 리튬폴리머 · 67W USB-C 충전",
        ports: "Thunderbolt / USB 4 ×2 · 3.5mm 잭",
        weight: "1.40 kg",
      },
    })!;

    const airM4 = normalizeUniversalSpec({
      slug: "macbook-air-15-m4",
      canonicalName: "Apple MacBook Air 15 (M4, 2025)",
      shortName: "MacBook Air 15 M4",
      brand: "Apple",
      domain: "mac",
      categoryLabel: "노트북",
      releaseYear: 2025,
      trims: [{ id: "m4-16", label: "M4 · 16GB · 512GB" }],
      metrics: {
        cpu_single: 3750,
        cpu_multi: 14800,
        gpu_compute: 54800,
        display_nits: 500,
        weight_kg: 1510, // intentionally passed in grams to test auto kg conversion!
        battery_wh: 66.5,
        ram_gb: 16,
      },
      specs: {
        chip: "Apple M4 (10코어 CPU · 10코어 GPU)",
        ram: "16GB 통합 메모리 (120GB/s)",
        storage: "512GB SSD",
        display: "15.3인치 Liquid Retina · 2880×1864 · 60Hz · 500 nits",
        battery: "66.5 Wh · MagSafe 3 · USB-C PD",
        ports: "Thunderbolt 4 ×2 · MagSafe 3 · 3.5mm 잭",
        weight: "1.51 kg",
      },
    })!;

    expect(noisyMbpM2.heroMetrics).toHaveLength(4);
    expect(airM4.heroMetrics).toHaveLength(4);
    expect(noisyMbpM2.quantBars).toHaveLength(3);
    expect(airM4.quantBars).toHaveLength(3);

    // 100% identical slotKeys & units on both devices — ZERO mismatched comparisons!
    expect(noisyMbpM2.heroMetrics.map((m) => m.slotKey)).toEqual(airM4.heroMetrics.map((m) => m.slotKey));
    expect(noisyMbpM2.heroMetrics.map((m) => m.quant.unit)).toEqual(airM4.heroMetrics.map((m) => m.quant.unit));
    expect(noisyMbpM2.quantBars.map((b) => b.slotKey)).toEqual(airM4.quantBars.map((b) => b.slotKey));
    expect(noisyMbpM2.quantBars.map((b) => b.unit)).toEqual(airM4.quantBars.map((b) => b.unit));

    // Verify hygiene: no "시간" in battery_wh, no "SSD"/"MB/s" in gpu_compute, weight normalized to kg!
    const batM2 = noisyMbpM2.heroMetrics.find((m) => m.slotKey === "battery_wh")!;
    expect(batM2.displayValue).toContain("Wh");
    expect(batM2.displayValue).not.toContain("시간");
    const weightAir = airM4.heroMetrics.find((m) => m.slotKey === "weight_kg")!;
    expect(weightAir.quant.numericValue).toBeCloseTo(1.51, 2);
    expect(weightAir.displayValue).toBe("1.51 kg");
    const gpuM2 = noisyMbpM2.quantBars.find((b) => b.slotKey === "gb6_compute")!;
    expect(gpuM2.displayValue).not.toMatch(/SSD|MB\/s/i);
    // Zero peer clutter
    expect(noisyMbpM2.space3d.peers).toHaveLength(0);
    expect(airM4.space3d.peers).toHaveLength(0);
    // Non-empty specGroups
    expect(noisyMbpM2.specGroups.length).toBeGreaterThanOrEqual(3);
    expect(noisyMbpM2.specGroups.every((g) => g.rows.length > 0)).toBe(true);
  });

  it("3) 탄력적 JSON 추출, 카메라 도메인 고정 슬롯, 가격 제거 및 브랜드 호환성 검증", () => {
    const noisyLlmText = `여기 검색 결과입니다.
\`\`\`json
{
  "status": "verified_released",
  "device": {
    "slug": "sony-alpha-7c-ii",
    "canonicalName": "Sony Alpha 7C II",
    "shortName": "Sony A7C II",
    "brand": "Sony",
    "domain": "camera",
    "categoryLabel": "풀프레임 미러리스",
    "releaseYear": 2023,
    "relatedModels": ["Sony Alpha 7C", "Sony Alpha 7CR", "Sony Alpha 7 IV"],
    "trims": [
      { "id": "body-only", "label": "바디 단품 (ILCE-7CM2)" },
      { "id": "kit-2860", "label": "28-60mm F4-5.6 번들 킷" }
    ],
    "metrics": {
      "megapixels": 33,
      "burst_fps": 10,
      "ibis_stops": 7.0,
      "weight_g": 514,
      "battery_shots": 560,
      "video_score": 86
    },
    "specs": {
      "sensor": "35mm 풀프레임 Exmor R CMOS (약 2,690,000원)",
      "video": "4K 60p 10-bit 4:2:2 (Super 35)",
      "af": "AI 프로세싱 유닛 · 759포인트 위상차 AF",
      "battery": "NP-FZ100 (약 560매)",
      "weight": "514 g (배터리 포함)"
    },
    "checkPoints": [
      { "id": "shutter", "label": "셔터 카운트", "value": "기계식 셔터 컷수 1만 컷 이하 권장", "detail": "EXIF 셔터 컷수 조회 및 센서 먼지 점검", "tone": "caution" }
    ],
    "sources": ["Sony Official", "DPReview"]
  }
}
\`\`\`
참고 완료.`;

    const extracted = extractJsonObject(noisyLlmText);
    expect(extracted).not.toBeNull();
    const spec = normalizeUniversalSpec(extracted?.device);
    expect(spec).not.toBeNull();
    if (!spec) throw new Error("Expected normalized camera spec");

    expect(spec.domain).toBe("camera");
    expect(spec.categoryLabel).toBe("풀프레임 미러리스");
    expect(spec.relatedModels).toContain("Sony Alpha 7 IV");
    expect(spec.heroMetrics).toHaveLength(4);
    expect(spec.quantBars).toHaveLength(3);
    expect(spec.checkPoints).toHaveLength(3);
    expect(spec.space3d.peers).toHaveLength(0);
    // Price scrubbed automatically
    expect(JSON.stringify(spec.specGroups)).not.toMatch(/2,690,000원/);

    const lgMonitor = normalizeUniversalSpec({
      ...(extracted?.device as Record<string, unknown>),
      canonicalName: "LG UltraGear 32GS95UE",
      brand: "LG Electronics",
      domain: "monitor",
    })!;
    expect(isUniversalCompatibleWithGuard(lgMonitor, inspectQueryIdentity("LG 울트라기어 32GS95UE"))).toBe(true);
  });

  it("4) 순수 1~2기기 3D 공간(피어 0건), 동적 우세(Blue)/열세(Gray) 판정 및 역방향 무게 정규화를 검증한다", () => {
    expect(getDefaultAxesForDomain("camera")[0].label).toBe("유효 화소수");
    expect(getDefaultAxesForDomain("camera")[2].higherIsBetter).toBe(false);
    expect(getDefaultAxesForDomain("audio")[0].label).toBe("ANC 연속 재생");
    expect(getDefaultAxesForDomain("monitor")[0].label).toBe("최대 주사율");
    expect(getDefaultAxesForDomain("gpu")[1].label).toBe("전용 VRAM");
    expect(getDefaultAxesForDomain("cpu")[2].higherIsBetter).toBe(false);

    const a7c2 = normalizeUniversalSpec({
      slug: "sony-a7c2",
      canonicalName: "Sony Alpha 7C II",
      shortName: "Sony A7C II",
      brand: "Sony",
      domain: "camera",
      categoryLabel: "풀프레임 미러리스",
      releaseYear: 2023,
      trims: [{ id: "body", label: "바디 단품" }],
      metrics: { sensor_mp: 33, burst_fps: 10, ibis_stops: 7, weight_g: 514, cipa_shots: 560 },
    })!;

    const zf = normalizeUniversalSpec({
      slug: "nikon-zf",
      canonicalName: "Nikon Zf",
      shortName: "Nikon Zf",
      brand: "Nikon",
      domain: "camera",
      categoryLabel: "풀프레임 미러리스",
      releaseYear: 2023,
      trims: [{ id: "body", label: "바디 단품" }],
      metrics: { sensor_mp: 24.5, burst_fps: 14, ibis_stops: 8, weight_g: 710, cipa_shots: 380 },
    })!;

    const soloScene = buildUniversalSpace3DScene(a7c2, "body", null, null, "performance");
    expect(soloScene.axes.xLabel).toBe("유효 화소수");
    expect(soloScene.nodes).toHaveLength(1);
    expect(soloScene.nodes.filter((n) => n.role === "peer")).toHaveLength(0);
    expect(getAlwaysVisibleLabelNodes(soloScene)).toHaveLength(1);

    const cmpScene = buildUniversalSpace3DScene(a7c2, "body", zf, "body", "performance");
    expect(cmpScene.nodes).toHaveLength(2);
    expect(cmpScene.nodes.filter((n) => n.role === "peer")).toHaveLength(0);

    // Lighter A7C II (514g) must have strictly HIGHER normalized Z than heavier Nikon Zf (710g)
    const nodeA = cmpScene.nodes.find((n) => n.role === "primary")!;
    const nodeB = cmpScene.nodes.find((n) => n.role === "secondary")!;
    expect(nodeA.nz).toBeGreaterThan(nodeB.nz);

    // Dynamic 3D winner switches cleanly based on focused axis!
    expect(determine3DWinner(cmpScene, 0)).toBe("primary"); // 33MP > 24.5MP
    expect(determine3DWinner(cmpScene, 2)).toBe("primary"); // 514g lighter than 710g

    expect(formatStagePercentDelta(33, 24.5, true, "MP")).toEqual({ winner: "primary", label: "+35%" });
    expect(formatStagePercentDelta(514, 710, false, "g")).toEqual({ winner: "primary", label: "28% 더 가벼움" });
  });

  it("5) diff.ts 정수 단일 퍼센테이지(%) 표기(원시 차이값 혼재 0건) 및 우등/열등 상태 검증", () => {
    const higher = compareNumericMetric(240, 144, { higherIsBetter: true, unit: "Hz" });
    expect(higher.winner).toBe("a");
    expect(higher.aState).toBe("winner");
    expect(higher.bState).toBe("loser");
    expect(higher.winnerBadge).toBe("+67%");

    const lowerWins = compareNumericMetric(514, 658, { higherIsBetter: false, unit: "g", suffix: "가벼움" });
    expect(lowerWins.winner).toBe("a");
    expect(lowerWins.aState).toBe("winner");
    expect(lowerWins.bState).toBe("loser");
    expect(lowerWins.winnerBadge).toBe("22% 더 가벼움");

    const tie = compareNumericMetric(33, 33, { higherIsBetter: true, unit: "MP" });
    expect(tie.winner).toBe("tie");
    expect(tie.isTie).toBe(true);
    expect(tie.aState).toBe("tie");
    expect(tie.bState).toBe("tie");
    expect(tie.winnerBadge).toBeNull();
  });

  it("6) 허구 기기('맥미니 m7', '아이폰 99', 'RTX 9090', '맥북 라이젠')는 not_found로 즉시 차단된다", async () => {
    for (const bad of ["맥미니 m7", "아이폰 99", "RTX 9090", "맥북 라이젠"]) {
      const res = await resolveDeviceQuery(bad, { skipNetwork: true });
      expect(res.status, `"${bad}" must be blocked`).toBe("not_found");
    }
  });

  it("7) /api/v1/suggest, One-Glance 4열 KPI, KREAM 탑재 뷰 프레임, 스티키 바 & /embed 라우트를 검증한다", async () => {
    const opt = await suggestOptions();
    expect(opt.status).toBe(204);

    const res = await suggestGet(new Request("http://localhost:3005/api/v1/suggest"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ label: string; query: string }> };
    expect(body.items.length).toBeGreaterThanOrEqual(5);

    const root = process.cwd();
    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
    const embed = fs.readFileSync(path.join(root, "app/embed/page.tsx"), "utf8");

    expect(wb).toContain("KREAM 탑재 뷰");
    expect(wb).toContain("체결 시세");
    expect(wb).toContain("실측 스펙");
    expect(wb).toContain("3D 체급");
    expect(wb).toContain("검수 기준");
    expect(wb).toContain("kream-preview-toggle");
    expect(wb).toContain("related-model-chip");
    expect(wb).toContain("/api/v1/suggest");
    expect(wb).toContain("/api/v1/spec?");
    expect(css).toContain("grid-template-columns: repeat(4, minmax(0, 1fr))");
    expect(css).toContain("z-index: 65");
    expect(css).toContain("rgba(255, 255, 255, 0.96)");
    expect(css).toContain(".ac-big-num.is-loser");
    expect(css).toContain(".ac-bench-score.is-loser");
    expect(css).toContain("scroll-margin-top: 72px");
    expect(embed).toContain("initialEmbed");
  });

  it("8) 전 도메인 3D 축에 주관적/가격 축이 0건이고, 3D 축 포커스·동적 Y축·줌·실시간 로딩 스테이지가 보존된다", () => {
    const allDomains: TechDomain[] = [
      "mac",
      "laptop",
      "desktop",
      "phone",
      "tablet",
      "umpc",
      "console",
      "camera",
      "audio",
      "monitor",
      "wearable",
      "gpu",
      "cpu",
      "other",
    ];

    for (const d of allDomains) {
      const axes = getDefaultAxesForDomain(d);
      expect(axes).toHaveLength(3);
      for (const a of axes) {
        expect(isObjectiveAxisLabel(a.label), `${d} axis "${a.label}" must be objective`).toBe(true);
        expect(a.label).not.toMatch(SUBJECTIVE_OR_PRICE_AXIS_RE);
      }
    }

    // Dirty AI output with subjective/price axes is always replaced by canonical domain axes
    const sanitizedAudio = normalizeUniversalSpec({
      slug: "sony-wh-1000xm5",
      canonicalName: "Sony WH-1000XM5",
      shortName: "WH-1000XM5",
      brand: "Sony",
      domain: "audio",
      categoryLabel: "무선 노이즈캔슬링 헤드폰",
      releaseYear: 2022,
      trims: [{ id: "std", label: "기본" }],
      metrics: { battery_h: 30, anc_db: 42, weight_g: 250, driver_mm: 30 },
      space3d: {
        primaryAxes: [
          { label: "음질", unit: "pts", higherIsBetter: true },
          { label: "가격 대비 성능", unit: "pts", higherIsBetter: true },
          { label: "무게", unit: "g", higherIsBetter: false },
        ],
      },
    })!;

    expect(sanitizedAudio.space3d.primaryAxes[0].label).toBe("ANC 연속 재생");
    expect(sanitizedAudio.space3d.primaryAxes[1].label).toBe("ANC 감쇠력");
    expect(sanitizedAudio.space3d.primaryAxes[2].label).toBe("본체 무게");

    // Dynamic Y axis binding for GPU TDP
    const rtx = normalizeUniversalSpec({
      slug: "rtx-5080",
      canonicalName: "NVIDIA GeForce RTX 5080",
      shortName: "RTX 5080",
      brand: "NVIDIA",
      domain: "gpu",
      categoryLabel: "그래픽카드",
      releaseYear: 2025,
      trims: [{ id: "fe", label: "Founders Edition 16GB" }],
      metrics: { timespy_gpu: 26500, vram_gb: 16, tdp_w: 360, bandwidth_gbps: 960 },
    })!;
    const bwMetric = rtx.heroMetrics.find((m) => m.slotKey === "bandwidth_gbps")!;
    expect(bwMetric.focus3d?.dynamicY).toBe(true);
    const dynScene = buildUniversalSpace3DScene(rtx, "fe", null, null, "performance", {
      label: bwMetric.label,
      unit: "GB/s",
      higherIsBetter: true,
      primaryValue: 960,
    });
    expect(dynScene.axes.yLabel).toBe("메모리 대역폭");

    // Open-world camera metric inference
    const camSpace = {
      primaryModeLabel: "핵심 체급 3D",
      primaryAxes: getDefaultAxesForDomain("camera"),
      primaryCoords: [33, 86, 514] as [number, number, number],
      peers: [],
    };
    expect(inferMetricFocus3D("유효 화소", "MP", camSpace)).toEqual({ mode: "performance", axisIndex: 0 });
    expect(inferMetricFocus3D("바디 무게", "g", camSpace)).toEqual({ mode: "performance", axisIndex: 2 });
    expect(inferMetricFocus3D("CIPA 촬영 매수", "매", camSpace).dynamicY).toBe(true);

    // Camera presets & zoom projection
    const pX = getCameraPresetForAxis(0);
    const pY = getCameraPresetForAxis(1);
    const pZ = getCameraPresetForAxis(2);
    expect(pX.yaw).not.toBe(pZ.yaw);
    expect(pY.pitch).toBeLessThan(pX.pitch);
    expect(pX.zoom).toBe(1.18);

    const pt1 = project3DPoint(1, 0, 0, -0.62, 0.4, 900, 320, 1.0);
    const pt2 = project3DPoint(1, 0, 0, -0.62, 0.4, 900, 320, 1.6);
    expect(Math.abs(pt2.sx - 450)).toBeGreaterThan(Math.abs(pt1.sx - 450));

    // V3.1 live stage + zoom bar + bold origin preserved
    const root = process.cwd();
    const wb = fs.readFileSync(path.join(root, "components/RefurbWorkbench.tsx"), "utf8");
    const stage = fs.readFileSync(path.join(root, "components/SpecStage3D.tsx"), "utf8");
    expect(wb).toContain("공식 제원과 실측 데이터를 검색하고 있습니다");
    expect(wb).toContain("top-progress-bar");
    expect(wb).toContain("suggest-spinner");
    expect(wb).toContain("3D 기준");
    expect(stage).toContain("passive: false");
    expect(stage).toContain("stage-zoom-bar");
    expect(stage).toContain("기준(0)");
    expect(stage).not.toContain("동급 기준 기기");
  });
});
