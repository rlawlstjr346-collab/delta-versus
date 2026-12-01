import { describe, expect, it } from "vitest";
import { extractBenchmarkMetrics } from "@/lib/benchmarks/metrics";
import { resolveDeviceProfile } from "@/lib/pipeline";
import { hasForbiddenScoreField } from "@/lib/sanitize";
import type { DeviceProfile } from "@/lib/types";

function hasProseSummary(profile: DeviceProfile): boolean {
  for (const g of profile.specGroups) {
    if (/공개\s*문서|위키백과\s*요약/i.test(g.group)) return true;
    for (const it of g.items) {
      if (it.key === "summary_fact" || /공개\s*문서\s*개요/i.test(it.label)) return true;
    }
  }
  return false;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("LIVE 5대 성능 기기군 파이프라인 — 오픈월드 실시간 수집 · 스펙 고정 · 시드 통합 검증", () => {
  const cases: Array<{
    query: string;
    expectedCategory: string;
    allowSeed: boolean;
    expectedRamGb?: number;
  }> = [
    { query: "갤럭시북4 프로 16기가", expectedCategory: "laptop", allowSeed: false, expectedRamGb: 16 },
    { query: "ThinkPad P16v Gen 2", expectedCategory: "laptop", allowSeed: false },
    { query: "Samsung Galaxy Tab S8", expectedCategory: "tablet", allowSeed: false },
    { query: "Lenovo Legion Go S", expectedCategory: "umpc", allowSeed: true },
  ];

  for (let i = 0; i < cases.length; i++) {
    const { query, expectedCategory, allowSeed, expectedRamGb } = cases[i];
    it(`실전 기기("${query}"): 줄글 요약 0건 + 구조화 스펙 & 수치 막대 반환`, async () => {
      if (i > 0 && !allowSeed) {
        await pause(1800);
      }

      const res = await resolveDeviceProfile(query, {
        regionSku: "kr_official",
        forceRefresh: !allowSeed,
      });

      const allowedPipelines = allowSeed
        ? ["seed", "gemini-grounded", "gemini-openweb", "openweb-parser"]
        : ["gemini-grounded", "gemini-openweb", "openweb-parser"];

      expect(allowedPipelines).toContain(res.pipeline);
      expect(res.profile.device.category).toBe(expectedCategory);
      expect(res.profile.specGroups.length).toBeGreaterThan(0);
      expect(hasProseSummary(res.profile)).toBe(false);
      expect(hasForbiddenScoreField(res.profile)).toBe(false);

      if (expectedRamGb !== undefined) {
        expect(res.profile.device.specPin?.ramGb).toBe(expectedRamGb);
        const ramItem = res.profile.specGroups.flatMap((g) => g.items).find((it) => it.key === "ram_gb");
        expect(ramItem?.rawNumber).toBe(expectedRamGb);
      }

      const serialized = JSON.stringify(res.profile);
      if (expectedCategory === "laptop" || expectedCategory === "umpc") {
        expect(serialized).not.toMatch(/\b\d{1,3}\s*mAh/i);
      }

      const bars = extractBenchmarkMetrics(res.profile);
      expect(bars.length).toBeGreaterThanOrEqual(1);
    }, 40000);
  }
});
