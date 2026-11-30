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

describe("LIVE Open-World Pipeline — 시드 밖 미등록 기기 실시간 수집 검증", () => {
  const nonSeedCases: Array<{ query: string; expectedCategory: string }> = [
    { query: "갤럭시북4 프로", expectedCategory: "laptop" },
    { query: "Samsung Galaxy Tab S8", expectedCategory: "tablet" },
    { query: "Leica Q3", expectedCategory: "camera_digital" },
    { query: "젠하이저 HD 600", expectedCategory: "headphone" },
  ];

  for (const { query, expectedCategory } of nonSeedCases) {
    it(`미등록 기기("${query}"): 줄글 요약 0건 + 구조화 스펙 & 수치 막대 반환`, async () => {
      const res = await resolveDeviceProfile(query, {
        regionSku: "kr_official",
        forceRefresh: true,
      });

      expect(["gemini-grounded", "gemini-openweb", "openweb-parser"]).toContain(res.pipeline);
      expect(res.profile.device.category).toBe(expectedCategory);
      expect(res.profile.specGroups.length).toBeGreaterThan(0);
      expect(hasProseSummary(res.profile)).toBe(false);
      expect(hasForbiddenScoreField(res.profile)).toBe(false);

      const bars = extractBenchmarkMetrics(res.profile);
      expect(bars.length).toBeGreaterThanOrEqual(1);
    }, 35000);
  }
});
