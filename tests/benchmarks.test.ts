import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { resolveDeviceAlias } from "@/lib/aliasResolver";
import { extractBenchmarkMetrics, extractCompareBarMetrics } from "@/lib/benchmarks/metrics";
import { compareDevices } from "@/lib/compare";
import { resolveDeviceProfile } from "@/lib/pipeline";
import { hasForbiddenScoreField, isCacheableProfile, sanitizeSpecGroups } from "@/lib/sanitize";
import type { CompareResult, DeviceProfile, SingleResult } from "@/lib/types";

function hasAnyProseSummaryRow(profile: DeviceProfile): boolean {
  for (const g of profile.specGroups) {
    if (/공개\s*문서|위키백과\s*요약/i.test(g.group)) return true;
    for (const it of g.items) {
      if (it.key === "summary_fact" || /공개\s*문서\s*개요/i.test(it.label)) return true;
    }
  }
  return false;
}

describe("1계층 실리콘 벤치마크 & 별칭 정규화 회귀 테스트", () => {
  it('"맥북에어 m1" 단독 조회 시 정식 모델명 + Cinebench/Geekbench/밝기/무게 채워지고 줄글 행 0건', async () => {
    const res = await resolveDeviceProfile("맥북에어 m1", {
      regionSku: "kr_official",
      forceRefresh: true,
    });

    expect(res.pipeline).toBe("seed");
    expect(res.profile.device.name).toBe("Apple MacBook Air 13 (M1, 2020)");
    expect(hasForbiddenScoreField(res.profile)).toBe(false);
    expect(hasAnyProseSummaryRow(res.profile)).toBe(false);

    // 세대 전환 칩 포함
    expect(res.profile.device.generations?.map((g) => g.label)).toEqual([
      "M1 (2020)",
      "M2 (2022)",
      "M3 (2024)",
      "M4 (2025)",
    ]);

    const bars = extractBenchmarkMetrics(res.profile);
    const byKey = new Map(bars.map((b) => [b.key, b]));

    expect(byKey.get("cinebench_r23_single")?.value).toBeGreaterThan(1400);
    expect(byKey.get("cinebench_r23_multi")?.value).toBeGreaterThan(7000);
    expect(byKey.get("cinebench_2024_single")?.value).toBeGreaterThan(100);
    expect(byKey.get("cinebench_2024_multi")?.value).toBeGreaterThan(400);
    expect(byKey.get("geekbench6_single")?.value).toBeGreaterThan(2200);
    expect(byKey.get("geekbench6_multi")?.value).toBeGreaterThan(8000);
    expect(byKey.get("geekbench6_gpu")?.value).toBeGreaterThan(30000);
    expect(byKey.get("brightness_nits")?.value).toBe(412);
    expect(byKey.get("weight_g")?.value).toBe(1290);
    expect(isCacheableProfile(res.profile)).toBe(true);
  });

  it('"맥북에어" 세대 미지정 입력 시 대표 세대 + 세대 전환 칩 노출', async () => {
    const alias = resolveDeviceAlias("맥북에어");
    expect(alias.canonicalName).toBe("Apple MacBook Air 13 (M4, 2025)");
    expect(alias.generations?.length).toBe(4);

    const res = await resolveDeviceProfile("맥북에어", { forceRefresh: true });
    expect(res.profile.device.name).toBe("Apple MacBook Air 13 (M4, 2025)");
    expect(res.profile.device.generations?.length).toBe(4);
  });

  it('"맥북에어 m1 vs 맥북에어 m4" 비교 시 멀티코어 증감률(+%, 배수) 및 무게·밝기 델타 정확도 검증', async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "맥북에어 m1 vs 맥북에어 m4", regionSku: "kr_official" }),
    });
    const httpRes = await analyzePost(req);
    expect(httpRes.status).toBe(200);
    const data = (await httpRes.json()) as CompareResult;

    expect(data.mode).toBe("compare");
    expect(data.a.device.name).toBe("Apple MacBook Air 13 (M1, 2020)");
    expect(data.b.device.name).toBe("Apple MacBook Air 13 (M4, 2025)");

    const cbMulti = data.comparisonRows.find((r) => r.key === "cinebench_r23_multi");
    expect(cbMulti?.winner).toBe("B");
    expect(cbMulti?.deltaText).toMatch(/\+\d+%\)/);
    expect(cbMulti?.ratioText).toMatch(/^1\.\d{2}×$/);

    const gbMulti = data.comparisonRows.find((r) => r.key === "geekbench6_multi");
    expect(gbMulti?.winner).toBe("B");
    expect(gbMulti?.ratioText).toMatch(/^1\.\d{2}×$/);

    const weightRow = data.comparisonRows.find((r) => r.key === "weight_g");
    expect(weightRow?.winner).toBe("B"); // 1240g < 1290g (낮을수록 우세)
    expect(weightRow?.deltaText).toContain("-50g");

    const brightRow = data.comparisonRows.find((r) => r.key === "brightness_nits");
    expect(brightRow?.winner).toBe("B"); // 510 > 412 (높을수록 우세)
    expect(brightRow?.deltaText).toContain("+98 nits");

    const compareBars = extractCompareBarMetrics(data.a, data.b);
    expect(compareBars.length).toBeGreaterThanOrEqual(10);
    expect(hasForbiddenScoreField(data)).toBe(false);
  });

  it("줄글 위키백과 요약 행은 sanitizer에서 원천 차단되고 불완전 응답은 캐시 불가 판정", () => {
    const cleaned = sanitizeSpecGroups([
      {
        group: "확인된 공개 문서 요약",
        items: [{ key: "summary_fact", label: "공개 문서 개요", value: "위키백과 줄글 반달 텍스트", dataKind: "fact" }],
      },
    ]);
    expect(cleaned).toHaveLength(0);

    const weakProfile: DeviceProfile = {
      device: {
        name: "Weak Device",
        brand: null,
        category: "generic",
        categoryLabel: "기타 하드웨어",
        releaseDate: null,
        priceBands: [],
        oneLiner: null,
      },
      specGroups: [
        {
          group: "기본",
          items: [
            {
              key: "chipset",
              label: "칩셋",
              category: "기본",
              value: "Unknown SoC",
              rawNumber: null,
              unit: null,
              dataKind: "fact",
              lifeTip: null,
              sourceName: null,
              sourceUrl: null,
            },
          ],
        },
      ],
      checkpoints: [],
      suggestedRivals: [],
    };
    expect(isCacheableProfile(weakProfile)).toBe(false);
  });

  it("주요 한국어 별칭이 정확한 정식 모델명으로 매핑된다", () => {
    const cases: Array<[string, string]> = [
      ["m1 에어", "Apple MacBook Air 13 (M1, 2020)"],
      ["맥에어 m3", "Apple MacBook Air 13 (M3, 2024)"],
      ["맥북 프로 14 m4 pro", "Apple MacBook Pro 14 (M4 Pro, 2024)"],
      ["맥미니 m4", "Apple Mac mini (M4, 2024)"],
      ["아이패드 프로 m4 11", "Apple iPad Pro 11 (M4, 2024)"],
      ["아이패드 에어 m2", "Apple iPad Air 11 (M2, 2024)"],
      ["아이패드 미니 7", "Apple iPad mini (A17 Pro)"],
      ["리전 y700 3세대", "Lenovo Legion Y700 3rd Gen (2025)"],
      ["갤럭시탭 s9", "Samsung Galaxy Tab S9"],
      ["갤럭시탭 s10 울트라", "Samsung Galaxy Tab S10 Ultra"],
      ["아이폰 16 프로", "Apple iPhone 16 Pro"],
      ["갤럭시 s25 울트라", "Samsung Galaxy S25 Ultra"],
      ["갤럭시북4 프로", "Samsung Galaxy Book4 Pro"],
      ["젠하이저 hd600", "Sennheiser HD 600"],
      ["리코 gr3x", "Ricoh GR IIIx"],
      ["스팀덱 oled", "Valve Steam Deck OLED"],
      ["rog ally x", "ASUS ROG Ally X"],
      ["오스모 포켓 3", "DJI Osmo Pocket 3"],
      ["소니 a7c2", "Sony a7C II"],
      ["후지 x100vi", "Fujifilm X100VI"],
      ["op-xy", "Teenage Engineering OP-XY"],
    ];

    for (const [input, expected] of cases) {
      expect(resolveDeviceAlias(input).canonicalName).toBe(expected);
    }
  });

  it("단독 API 호출(/api/analyze)에서 비연산 기기(XM6)도 도메인 수치 막대 정상 생성", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "Sony WH-1000XM6", regionSku: "kr_official" }),
    });
    const res = await analyzePost(req);
    const data = (await res.json()) as SingleResult;
    const bars = extractBenchmarkMetrics(data);
    const keys = bars.map((b) => b.key);
    expect(keys).toContain("mic_count");
    expect(keys).toContain("driver_mm");
    expect(keys).toContain("battery_hours");
    expect(keys).toContain("weight_g");
  });

  it("비교 엔진에서 낮을수록 우세(weight_g, power_idle_w)와 높을수록 우세(geekbench6_multi) 방향성 구분", async () => {
    const pc = (await resolveDeviceProfile("7500F + 4070 Ti", { forceRefresh: true })).profile;
    const mac = (await resolveDeviceProfile("Mac Studio M4 Max", { forceRefresh: true })).profile;
    const { comparisonRows } = compareDevices(pc, mac, "kr_official");

    const gbMulti = comparisonRows.find((r) => r.key === "geekbench6_multi");
    const idleW = comparisonRows.find((r) => r.key === "power_idle_w");
    expect(gbMulti?.winner).toBe("B");
    expect(idleW?.winner).toBe("B");
  });
});
