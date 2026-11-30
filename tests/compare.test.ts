import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { compareDevices, josa } from "@/lib/compare";
import { extractCompareBarMetrics } from "@/lib/benchmarks/metrics";
import { hasForbiddenScoreField } from "@/lib/sanitize";
import { findSeedProfile } from "@/lib/seeds";
import type { CompareResult, SingleResult } from "@/lib/types";

describe("compareDevices — 델타 엔진 · 이종 비교 · 한국 누진세 TCO", () => {
  it("XM5 vs XM6: 마이크 +4 mics (+50%) 델타 산출, 상시전력 TCO는 null", () => {
    const xm5 = findSeedProfile("XM5")!;
    const xm6 = findSeedProfile("XM6")!;
    const { verdict, comparisonRows, powerTcoNote } = compareDevices(xm5, xm6, "kr_official");

    const micRow = comparisonRows.find((r) => r.key === "mic_count");
    expect(micRow?.winner).toBe("B");
    expect(micRow?.deltaText).toContain("+4 mics (+50%)");
    expect(powerTcoNote).toBeNull();
    expect(verdict.upgrades.length).toBeGreaterThan(0);
    expect(verdict.holdReasons.length).toBeGreaterThan(0);
    expect(hasForbiddenScoreField({ verdict, comparisonRows })).toBe(false);
  });

  it("MPC Live II vs MPC Live III: RAM 4배(+300%) 및 스토리지 8배(+700%) 계산", () => {
    const mpc2 = findSeedProfile("MPC Live II")!;
    const mpc3 = findSeedProfile("MPC Live III")!;
    const { comparisonRows } = compareDevices(mpc2, mpc3, "kr_official");

    const ramRow = comparisonRows.find((r) => r.key === "ram_gb");
    expect(ramRow?.winner).toBe("B");
    expect(ramRow?.deltaText).toBe("+6GB (+300%)");

    const storageRow = comparisonRows.find((r) => r.key === "storage_gb");
    expect(storageRow?.winner).toBe("B");
    expect(storageRow?.deltaText).toBe("+112GB (+700%)");
  });

  it("7500F+4070Ti PC vs Mac Studio M4 Max: 한국 누진세 반영 powerTcoNote 계산", () => {
    const pc = findSeedProfile("7500F + 4070 Ti")!;
    const mac = findSeedProfile("Mac Studio M4 Max")!;
    const { powerTcoNote, comparisonRows } = compareDevices(pc, mac, "kr_official");

    expect(powerTcoNote).not.toBeNull();
    expect(powerTcoNote!.monthlyKwhA).toBeGreaterThan(powerTcoNote!.monthlyKwhB);
    expect(powerTcoNote!.monthlyCostDeltaKrw).toBeLessThan(0); // Mac Studio(B)가 월 전기요금 더 저렴
    expect(powerTcoNote!.sourceUrl).toContain("kepco.co.kr");

    const idleRow = comparisonRows.find((r) => r.key === "power_idle_w");
    expect(idleRow?.winner).toBe("B");
  });

  it("이종 기기(Contax T2 vs Sony WH-1000XM6)도 공통 목적 축 우선 정렬로 크래시 없이 비교", () => {
    const cam = findSeedProfile("Contax T2")!;
    const hp = findSeedProfile("Sony WH-1000XM6")!;
    const { comparisonRows, verdict } = compareDevices(cam, hp, "kr_official");

    expect(comparisonRows[0].key).toBe("weight_g");
    expect(comparisonRows[0].winner).toBe("B"); // 254g < 295g
    expect(verdict.summary).toContain("이종 폼팩터");
  });

  it("한국어 조사(josa) 자동 처리 및 '은(는)'·물리 불가능 음수 퍼센트(<-100%) 0건 회귀 테스트", () => {
    expect(`무게${josa("무게", "은/는")}`).toBe("무게는");
    expect(`성능${josa("성능", "은/는")}`).toBe("성능은");
    expect(`배터리${josa("배터리", "은/는")}`).toBe("배터리는");
    expect(`RAM${josa("RAM", "은/는")}`).toBe("RAM은");

    const airM1 = findSeedProfile("Apple MacBook Air 13 (M1, 2020)")!;
    const studio = findSeedProfile("Apple Mac Studio (M4 Max)")!;

    // Air M1 (1,290g) vs Mac Studio (2,740g) AND reversed (2,740g vs 1,290g)
    for (const [a, b] of [
      [airM1, studio],
      [studio, airM1],
    ]) {
      const { verdict, comparisonRows } = compareDevices(a, b, "kr_official");
      const allStrings = [
        verdict.summary,
        ...verdict.upgrades,
        ...verdict.holdReasons,
        ...comparisonRows.map((r) => r.deltaText ?? ""),
      ];
      for (const s of allStrings) {
        expect(s).not.toContain("은(는)");
        expect(s).not.toContain("이(가)");
        // No physically impossible negative percentage exceeding -100% (e.g., -112%)
        const negMatches = [...s.matchAll(/-(\d+)%/g)];
        for (const m of negMatches) {
          expect(Number(m[1])).toBeLessThanOrEqual(99);
        }
      }

      const bars = extractCompareBarMetrics(a, b);
      for (const bar of bars) {
        if (!bar.deltaBadge) continue;
        const negMatches = [...bar.deltaBadge.matchAll(/-(\d+)%/g)];
        for (const m of negMatches) {
          expect(Number(m[1])).toBeLessThanOrEqual(99);
        }
      }
    }
  });
});

describe("POST /api/analyze — 단일/비교 API 엔드포인트", () => {
  it("단일 기기 조회 (Akai MPC Live III)", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "Akai MPC Live III", regionSku: "kr_official" }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as SingleResult;
    expect(data.mode).toBe("single");
    expect(data.device.name).toBe("Akai MPC Live III");
    expect(data.suggestedRivals.length).toBeGreaterThanOrEqual(3);
    expect(data.marketLinks.some((m) => m.url.includes("mule.co.kr"))).toBe(true);
    expect(hasForbiddenScoreField(data)).toBe(false);
  });

  it("자연어 비교문 자동 분기 (XM5 vs XM6)", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "XM5 vs XM6", regionSku: "kr_official" }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as CompareResult;
    expect(data.mode).toBe("compare");
    expect(data.a.device.name).toBe("Sony WH-1000XM5");
    expect(data.b.device.name).toBe("Sony WH-1000XM6");
    expect(data.marketLinks.a.length).toBeGreaterThan(2);
    expect(data.marketLinks.b.length).toBeGreaterThan(2);
    expect(hasForbiddenScoreField(data)).toBe(false);
  });
});
