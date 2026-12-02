import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GET as suggestGet, OPTIONS as suggestOptions } from "@/app/api/v1/suggest/route";
import { inspectQueryIdentity, MASTER_CATALOG, matchCatalogDevice } from "@/lib/catalog";
import { compareNumericMetric } from "@/lib/diff";
import { D1_CACHE_PREFIX, extractJsonObject, resolveDeviceQuery } from "@/lib/resolver";
import {
  buildUniversalSpace3DScene,
  getAlwaysVisibleLabelNodes,
  getCameraPresetForAxis,
  project3DPoint,
} from "@/lib/space3d";
import type { TechDomain } from "@/lib/types";
import {
  catalogDeviceToUniversal,
  getDefaultAxesForDomain,
  inferMetricFocus3D,
  isObjectiveAxisLabel,
  isUniversalCompatibleWithGuard,
  normalizeUniversalSpec,
  SUBJECTIVE_OR_PRICE_AXIS_RE,
} from "@/lib/universal";

describe("DELTA. V3 범용 테크 통합검색 & 도메인 적응형 3D · KREAM 임베드 검증", () => {
  it("1) 앞가리기 금지 원칙: 이종 카테고리 테스트 모델들은 정적 catalog.ts에 수동 시드되지 않았으며 D1 v6 캐시 및 Workers AI 바인딩이 구성된다", () => {
    const mustNotBeSeeded = [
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

    expect(D1_CACHE_PREFIX).toBe("v6:");

    const wrangler = fs.readFileSync(path.join(process.cwd(), "wrangler.jsonc"), "utf8");
    expect(wrangler).toContain('"ai"');
    expect(wrangler).toContain('"binding": "AI"');
    expect(wrangler).toContain('"binding": "DB"');

    // Guard must NOT reject legitimate non-PC or LG Electronics / AMD CPU queries
    const lgGuard = inspectQueryIdentity("LG 울트라기어 32GS95UE");
    expect(lgGuard.contradictory).toBe(false);
    const ryzenGuard = inspectQueryIdentity("라이젠 7800X3D");
    expect(ryzenGuard.contradictory).toBe(false);
  });

  it("2) UniversalDeviceSpec 스키마 정규화, 탄력적 JSON 추출, 추정 가격 제거 및 브랜드 호환성 검증", () => {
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
    "heroMetrics": [
      { "id": "mp", "label": "유효 화소", "displayValue": "33.0 MP", "subLabel": "풀프레임 Exmor R CMOS", "quant": { "numericValue": 33, "unit": "MP", "higherIsBetter": true } },
      { "id": "burst", "label": "최대 연사", "displayValue": "10 fps", "subLabel": "AF/AE 추적 연사", "quant": { "numericValue": 10, "unit": "fps", "higherIsBetter": true } },
      { "id": "weight", "label": "바디 무게", "displayValue": "514 g", "subLabel": "배터리·메모리 포함", "quant": { "numericValue": 514, "unit": "g", "higherIsBetter": false } },
      { "id": "ibis", "label": "손떨림 보정", "displayValue": "7.0 스톱", "subLabel": "5축 바디 내장 IBIS", "quant": { "numericValue": 7, "unit": "stops", "higherIsBetter": true } }
    ],
    "quantBars": [
      { "id": "res", "label": "유효 화소수", "displayValue": "33.0 MP", "numericValue": 33, "unit": "MP", "ceiling": 61, "higherIsBetter": true, "source": "Sony Official" },
      { "id": "video", "label": "영상 체급", "displayValue": "86 pts", "numericValue": 86, "unit": "pts", "ceiling": 100, "higherIsBetter": true, "source": "DPReview" },
      { "id": "ibis", "label": "바디 손떨방", "displayValue": "7.0 스톱", "numericValue": 7, "unit": "stops", "ceiling": 8, "higherIsBetter": true, "source": "CIPA" }
    ],
    "specGroups": [
      { "id": "sensor", "title": "센서 및 프로세서", "rows": [{ "key": "s", "label": "이미지 센서", "value": "35mm 풀프레임 Exmor R CMOS (약 2,690,000원)" }] },
      { "id": "video", "title": "AF · 동영상", "rows": [{ "key": "v", "label": "최대 영상", "value": "4K 60p 10-bit 4:2:2 (Super 35)" }] },
      { "id": "body", "title": "배터리 · 무게 · 연결", "rows": [{ "key": "b", "label": "배터리", "value": "NP-FZ100 (약 560매)" }] }
    ],
    "checkPoints": [
      { "id": "shutter", "label": "셔터 카운트", "value": "기계식 셔터 컷수 1만 컷 이하 권장", "detail": "EXIF 셔터 컷수 조회 및 센서 먼지 점검", "tone": "caution" },
      { "id": "sensor", "label": "센서 · 마운트", "value": "이미지 센서 스크래치·핫픽셀 확인", "detail": "F16 흰 배경 테스트 촬영으로 먼지·결함 확인", "tone": "neutral" }
    ],
    "space3d": {
      "primaryModeLabel": "카메라 체급 3D",
      "primaryAxes": [
        { "label": "유효 화소", "unit": "MP", "higherIsBetter": true },
        { "label": "연사 · 영상 체급", "unit": "pts", "higherIsBetter": true },
        { "label": "휴대성 (무게)", "unit": "g", "higherIsBetter": false }
      ],
      "primaryCoords": [33, 86, 514],
      "peers": [
        { "slug": "sony-a7-iv", "canonicalName": "Sony Alpha 7 IV", "shortName": "Sony A7 IV", "x": 33, "y": 88, "z": 658 },
        { "slug": "sony-a7cr", "canonicalName": "Sony Alpha 7CR", "shortName": "Sony A7CR", "x": 61, "y": 90, "z": 515 },
        { "slug": "canon-eos-r8", "canonicalName": "Canon EOS R8", "shortName": "Canon EOS R8", "x": 24.2, "y": 82, "z": 461 },
        { "slug": "nikon-zf", "canonicalName": "Nikon Zf", "shortName": "Nikon Zf", "x": 24.5, "y": 84, "z": 710 },
        { "slug": "fujifilm-xt5", "canonicalName": "Fujifilm X-T5", "shortName": "Fuji X-T5", "x": 40.2, "y": 85, "z": 557 },
        { "slug": "panasonic-s9", "canonicalName": "Panasonic Lumix S9", "shortName": "Lumix S9", "x": 24.2, "y": 79, "z": 486 }
      ]
    },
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
    // Checkpoints auto-padded to 3
    expect(spec.checkPoints).toHaveLength(3);
    // Price scrubbed automatically
    expect(spec.specGroups[0].rows[0].value).not.toMatch(/2,690,000원/);

    // Brand guard tolerates "LG Electronics" for "LG" query
    const lgMonitor = normalizeUniversalSpec({
      ...extracted?.device as Record<string, unknown>,
      canonicalName: "LG UltraGear 32GS95UE",
      brand: "LG Electronics",
      domain: "monitor",
    })!;
    expect(isUniversalCompatibleWithGuard(lgMonitor, inspectQueryIdentity("LG 울트라기어 32GS95UE"))).toBe(true);
  });

  it("3) 도메인별 3D 축 적응 및 무게 역방향 정규화(가벼운 카메라가 더 높은 Z 좌표)", () => {
    expect(getDefaultAxesForDomain("camera")[0].label).toBe("유효 화소");
    expect(getDefaultAxesForDomain("camera")[2].higherIsBetter).toBe(false);
    expect(getDefaultAxesForDomain("audio")[0].label).toBe("배터리 지속");
    expect(getDefaultAxesForDomain("monitor")[0].label).toBe("주사율");
    expect(getDefaultAxesForDomain("gpu")[1].label).toBe("VRAM 용량");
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
      heroMetrics: [
        { id: "mp", label: "유효 화소", displayValue: "33 MP", subLabel: "풀프레임", quant: { numericValue: 33, unit: "MP", higherIsBetter: true } },
        { id: "w", label: "바디 무게", displayValue: "514 g", subLabel: "배터리 포함", quant: { numericValue: 514, unit: "g", higherIsBetter: false } },
      ],
      quantBars: [
        { id: "mp", label: "화소", displayValue: "33 MP", numericValue: 33, unit: "MP", ceiling: 61, higherIsBetter: true, source: "Sony" },
      ],
      specGroups: [{ id: "s", title: "센서", rows: [{ key: "s", label: "센서", value: "33MP CMOS" }] }],
      space3d: {
        primaryAxes: getDefaultAxesForDomain("camera"),
        primaryCoords: [33, 86, 514],
        peers: [
          { slug: "canon-r8", canonicalName: "Canon EOS R8", shortName: "EOS R8", x: 24.2, y: 82, z: 461 },
          { slug: "nikon-zf", canonicalName: "Nikon Zf", shortName: "Nikon Zf", x: 24.5, y: 84, z: 710 },
          { slug: "sony-a7-iv", canonicalName: "Sony Alpha 7 IV", shortName: "A7 IV", x: 33, y: 88, z: 658 },
          { slug: "sony-a7cr", canonicalName: "Sony Alpha 7CR", shortName: "A7CR", x: 61, y: 90, z: 515 },
          { slug: "fuji-xt5", canonicalName: "Fujifilm X-T5", shortName: "X-T5", x: 40.2, y: 85, z: 557 },
          { slug: "lumix-s9", canonicalName: "Panasonic Lumix S9", shortName: "Lumix S9", x: 24.2, y: 79, z: 486 },
        ],
      },
    })!;

    const scene = buildUniversalSpace3DScene(a7c2, "body", null, null, "performance");
    expect(scene.axes.xLabel).toBe("유효 화소");
    expect(scene.nodes.filter((n) => n.role === "peer")).toHaveLength(6);
    expect(getAlwaysVisibleLabelNodes(scene)).toHaveLength(1);

    // Lighter Canon EOS R8 (461g) must have strictly HIGHER normalized Z than heavier Nikon Zf (710g)!
    const r8 = scene.nodes.find((n) => n.slug === "canon-r8")!;
    const zf = scene.nodes.find((n) => n.slug === "nikon-zf")!;
    expect(r8.nz).toBeGreaterThan(zf.nz);

    // Catalog device converts seamlessly to UniversalDeviceSpec with relatedModels
    const m4 = catalogDeviceToUniversal(MASTER_CATALOG[0]);
    expect(m4.schemaVersion).toBe(3);
    expect(m4.heroMetrics).toHaveLength(4);
    expect(m4.space3d.peers.length).toBeGreaterThanOrEqual(6);
  });

  it("4) diff.ts 우열·블루 판정(높을수록 우세 vs 낮을수록 우세 vs 동률)을 검증한다", () => {
    const higher = compareNumericMetric(240, 144, { higherIsBetter: true, unit: "Hz" });
    expect(higher.winner).toBe("a");
    expect(higher.aBetter).toBe(true);
    expect(higher.bBetter).toBe(false);
    expect(higher.winnerBadge).toBe("+96Hz (+66.7%)");

    const lowerWins = compareNumericMetric(514, 658, { higherIsBetter: false, unit: "g", suffix: "가벼움" });
    expect(lowerWins.winner).toBe("a");
    expect(lowerWins.aBetter).toBe(true);
    expect(lowerWins.winnerBadge).toBe("-144g (-21.9% 가벼움)");

    const tie = compareNumericMetric(33, 33, { higherIsBetter: true, unit: "MP" });
    expect(tie.winner).toBe("tie");
    expect(tie.isTie).toBe(true);
    expect(tie.aBetter).toBe(false);
    expect(tie.bBetter).toBe(false);
    expect(tie.winnerBadge).toBeNull();
  });

  it("5) 허구 기기('맥미니 m7', '아이폰 99', 'RTX 9090', '맥북 라이젠')는 not_found로 즉시 차단된다", async () => {
    for (const bad of ["맥미니 m7", "아이폰 99", "RTX 9090", "맥북 라이젠"]) {
      const res = await resolveDeviceQuery(bad, { skipNetwork: true });
      expect(res.status, `"${bad}" must be blocked`).toBe("not_found");
    }
  });

  it("6) /api/v1/suggest 자동완성 엔드포인트, One-Glance 4열 KPI, KREAM 탑재 뷰 프레임 & /embed 라우트를 검증한다", async () => {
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
    expect(wb).toContain("/api/v1/spec?q=");
    expect(css).toContain("grid-template-columns: repeat(4, minmax(0, 1fr))");
    expect(css).toContain("z-index: 60");
    expect(css).toContain("rgba(255, 255, 255, 0.90)");
    expect(embed).toContain("initialEmbed");
  });

  it("7) V3.1 도메인별 3D 축에 주관적/가격 축('음질', '가격', '가성비', '디자인')이 0건이고 오염 응답도 자동 정제된다", () => {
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

    // Dirty AI output with subjective/price axes must be auto-sanitized to objective domain axes
    const sanitizedAudio = normalizeUniversalSpec({
      slug: "sony-wh-1000xm5",
      canonicalName: "Sony WH-1000XM5",
      shortName: "WH-1000XM5",
      brand: "Sony",
      domain: "audio",
      categoryLabel: "무선 노이즈캔슬링 헤드폰",
      releaseYear: 2022,
      trims: [{ id: "std", label: "기본" }],
      heroMetrics: [
        { id: "bat", label: "배터리 지속", displayValue: "30 시간", subLabel: "ANC ON", quant: { numericValue: 30, unit: "h", higherIsBetter: true } },
        { id: "w", label: "무게", displayValue: "250 g", subLabel: "본체", quant: { numericValue: 250, unit: "g", higherIsBetter: false } },
      ],
      quantBars: [
        { id: "b1", label: "배터리 지속", displayValue: "30 h", numericValue: 30, unit: "h", ceiling: 60, higherIsBetter: true, source: "Sony" },
      ],
      specGroups: [{ id: "g1", title: "배터리", rows: [{ key: "k1", label: "재생", value: "30시간" }] }],
      space3d: {
        primaryAxes: [
          { label: "음질", unit: "pts", higherIsBetter: true },
          { label: "가격 대비 성능", unit: "pts", higherIsBetter: true },
          { label: "무게", unit: "g", higherIsBetter: false },
        ],
        primaryCoords: [30, 90, 250],
        peers: [
          { slug: "bose-qc-ultra", canonicalName: "Bose QC Ultra", shortName: "QC Ultra", x: 24, y: 92, z: 250 },
        ],
      },
    })!;

    expect(sanitizedAudio.space3d.primaryAxes[0].label).not.toMatch(SUBJECTIVE_OR_PRICE_AXIS_RE);
    expect(sanitizedAudio.space3d.primaryAxes[1].label).not.toMatch(SUBJECTIVE_OR_PRICE_AXIS_RE);
    expect(sanitizedAudio.space3d.primaryAxes[0].label).toBe("배터리 지속");
    expect(sanitizedAudio.space3d.primaryAxes[1].label).toBe("ANC 감쇠 체급");
    expect(sanitizedAudio.space3d.primaryAxes[2].label).toBe("무게");
  });

  it("8) V3.1 heroMetrics/quantBars 클릭 → 3D 모드·축 매핑, 동적 Y축 바인딩, 줌 투영 및 카메라 프리셋 무결성을 검증한다", () => {
    const m4 = catalogDeviceToUniversal(matchCatalogDevice("맥북프로 m4")!.device);
    expect(m4.heroMetrics).toHaveLength(4);
    expect(m4.quantBars).toHaveLength(3);

    // MacBook Pro 14 M4 hero metrics map cleanly to performance Y (multi), mobility X (nits), mobility Z (weight), mobility Y (battery)
    expect(m4.heroMetrics[0].focus3d).toEqual({ mode: "performance", axisIndex: 1 });
    expect(m4.heroMetrics[1].focus3d).toEqual({ mode: "mobility", axisIndex: 0 });
    expect(m4.heroMetrics[2].focus3d).toEqual({ mode: "mobility", axisIndex: 2 });
    expect(m4.heroMetrics[3].focus3d).toEqual({ mode: "mobility", axisIndex: 1 });

    // Quant bars map to X (single), Y (multi), Z (gpu)
    expect(m4.quantBars[0].focus3d).toEqual({ mode: "performance", axisIndex: 0 });
    expect(m4.quantBars[1].focus3d).toEqual({ mode: "performance", axisIndex: 1 });
    expect(m4.quantBars[2].focus3d).toEqual({ mode: "performance", axisIndex: 2 });

    // GPU TDP (outside default 3 axes) binds dynamically onto Y axis
    const rtx = catalogDeviceToUniversal(matchCatalogDevice("RTX 5080")!.device);
    const tdpMetric = rtx.heroMetrics.find((m) => m.id === "weight-or-power")!;
    expect(tdpMetric.focus3d?.dynamicY).toBe(true);
    const dynScene = buildUniversalSpace3DScene(rtx, rtx.trims[0].id, null, null, "performance", {
      label: tdpMetric.label,
      unit: "W",
      higherIsBetter: false,
      primaryValue: 360,
    });
    expect(dynScene.axes.yLabel).toBe("정격 소비전력 (TDP)");
    expect(dynScene.axes.yHigherIsBetter).toBe(false);

    // Open-world camera metric inference
    const camSpace = {
      primaryModeLabel: "핵심 체급 3D",
      primaryAxes: getDefaultAxesForDomain("camera"),
      primaryCoords: [33, 86, 514] as [number, number, number],
      peers: [],
    };
    expect(inferMetricFocus3D("유효 화소", "MP", camSpace)).toEqual({ mode: "performance", axisIndex: 0 });
    expect(inferMetricFocus3D("바디 무게", "g", camSpace)).toEqual({ mode: "performance", axisIndex: 2 });
    expect(inferMetricFocus3D("최대 셔터 속도", "s", camSpace).dynamicY).toBe(true);

    // Distinct camera presets per axis & zoom scales spread cleanly around cube center
    const pX = getCameraPresetForAxis(0);
    const pY = getCameraPresetForAxis(1);
    const pZ = getCameraPresetForAxis(2);
    expect(pX.yaw).not.toBe(pZ.yaw);
    expect(pY.pitch).toBeLessThan(pX.pitch);
    expect(pX.zoom).toBe(1.18);

    const pt1 = project3DPoint(1, 0, 0, -0.62, 0.4, 900, 320, 1.0);
    const pt2 = project3DPoint(1, 0, 0, -0.62, 0.4, 900, 320, 1.6);
    expect(Math.abs(pt2.sx - 450)).toBeGreaterThan(Math.abs(pt1.sx - 450));

    // Verify V3.1 UI hooks & live analysis stage exist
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
  });
});
