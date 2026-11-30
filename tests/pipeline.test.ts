import { describe, expect, it } from "vitest";
import { extractJson, hasForbiddenScoreField, sanitizeDeviceProfile, sanitizeSpecGroups } from "@/lib/sanitize";
import { DEVICE_SEEDS, findSeedProfile } from "@/lib/seeds";
import { resolveDeviceProfile } from "@/lib/pipeline";

describe("sanitize — JSON 추출 및 가짜 점수 0% 강제", () => {
  it("깨진 코드펜스 + 앞뒤 잡문 + 후행 콤마 + 스마트 따옴표 파싱", () => {
    const messy = `분석 결과입니다:
\`\`\`json
{
  “device”: { “name”: “Test Rig”, },
  “specGroups”: [],
}
`;
    const parsed = extractJson(messy) as { device?: { name?: string } };
    expect(parsed?.device?.name).toBe("Test Rig");
  });

  it("score / rating / 별점 키 제거 및 미정값 null 정규화", () => {
    const groups = sanitizeSpecGroups([
      {
        group: "종합 점수",
        items: [{ key: "score", label: "종합 점수", value: "95/100", dataKind: "fact" }],
      },
      {
        group: "성능",
        items: [
          { key: "score", label: "점수", value: "92점", rawNumber: 92, dataKind: "fact" },
          {
            key: "battery_hours",
            label: "배터리",
            value: "30시간",
            rawNumber: 30,
            unit: "시간",
            dataKind: "claimed",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "brightness_nits",
            label: "밝기",
            value: "미확인",
            rawNumber: 500,
            unit: "nits",
            dataKind: "measured",
            sourceUrl: "javascript:alert(1)",
          },
        ],
      },
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].items).toHaveLength(2);
    expect(groups[0].items[0].key).toBe("battery_hours");
    expect(groups[0].items[1].value).toBeNull();
    expect(groups[0].items[1].rawNumber).toBeNull();
    expect(groups[0].items[1].sourceUrl).toBeNull();
    expect(hasForbiddenScoreField(groups)).toBe(false);
  });

  it("sanitizeDeviceProfile 출력 전체에 금지 score 필드 0건", () => {
    const clean = sanitizeDeviceProfile(
      {
        device: { name: "Test Cam", score: 98, rating: 4.9 },
        specGroups: [
          {
            group: "광학",
            items: [{ key: "lens", label: "렌즈", value: "38mm f/2.8", score: 99, dataKind: "fact" }],
          },
        ],
      },
      "Test Cam"
    );
    expect(hasForbiddenScoreField(clean)).toBe(false);
    expect(clean.device.name).toBe("Test Cam");
  });
});

describe("seeds & pipeline — 다종 도메인 정밀 시드 및 로컬 캐시", () => {
  it("모든 시드가 유효 스키마 + 가짜 점수 0건 + 실존 URL 준수", () => {
    expect(DEVICE_SEEDS.length).toBeGreaterThanOrEqual(8);
    for (const seed of DEVICE_SEEDS) {
      expect(hasForbiddenScoreField(seed)).toBe(false);
      expect(seed.specGroups.length).toBeGreaterThan(0);
      expect(seed.suggestedRivals.length).toBeGreaterThanOrEqual(2);
      for (const g of seed.specGroups) {
        for (const item of g.items) {
          expect(["measured", "claimed", "fact"]).toContain(item.dataKind);
          if (item.sourceUrl) {
            expect(item.sourceUrl.startsWith("https://")).toBe(true);
          }
        }
      }
    }
  });

  it("Ryzen 7 7500F 오타 입력을 Ryzen 5 7500F 시드로 정규화", () => {
    const found = findSeedProfile("Ryzen 7 7500F + RTX 4070 Ti");
    expect(found).not.toBeNull();
    expect(found?.device.name).toContain("Ryzen 5 7500F");
  });

  it("시드 조회 후 두 번째 호출은 로컬 파일 캐시 히트", async () => {
    const first = await resolveDeviceProfile("샤오신패드 프로 12.7 2025", {
      regionSku: "cn_import",
      forceRefresh: true,
    });
    expect(first.pipeline).toBe("seed");
    expect(first.cached).toBe(false);
    expect(first.profile.checkpoints.some((c) => /Widevine|순정롬/i.test(c.title + c.detail))).toBe(true);

    const second = await resolveDeviceProfile("샤오신패드 프로 12.7 2025", {
      regionSku: "cn_import",
    });
    expect(second.cached).toBe(true);
    expect(second.profile.device.name).toBe("Lenovo Xiaoxin Pad Pro 12.7 2025");
  });

  it("미확인 기기(네트워크 스킵)는 추측 없이 미계측(null) 반환", async () => {
    const res = await resolveDeviceProfile("NonExistent Prototype X9999", {
      skipNetwork: true,
      forceRefresh: true,
    });
    expect(res.pipeline).toBe("unresolved");
    expect(res.profile.specGroups[0].items[0].value).toBeNull();
    expect(hasForbiddenScoreField(res.profile)).toBe(false);
  });
});
