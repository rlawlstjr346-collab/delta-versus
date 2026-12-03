import { describe, expect, it } from "vitest";
import { resolve } from "@/lib/derive";
import {
  applyKreamPreselect,
  buildKreamSearchUrl,
  KREAM_CATALOG,
  KREAM_CATEGORIES,
  KREAM_MATCHUPS,
  parseKreamQuery,
  recommendedRivals,
} from "@/lib/kream";
import type { DeviceSpec } from "@/lib/types";

describe("KREAM catalog & query parser", () => {
  it("contains exactly the 10 hardware categories and excludes accessories/appliances", () => {
    expect(KREAM_CATEGORIES).toHaveLength(10);
    const labels = KREAM_CATEGORIES.map((c) => c.label);
    expect(labels).toEqual(["노트북", "스마트폰", "태블릿", "데스크탑", "그래픽카드", "카메라", "헤드폰/이어폰", "스피커", "게임기", "스마트워치"]);
    expect(KREAM_CATALOG.length).toBeGreaterThanOrEqual(35);
    expect(KREAM_MATCHUPS).toHaveLength(6);
    for (const c of KREAM_CATEGORIES) {
      expect(KREAM_CATALOG.some((item) => item.category === c.id)).toBe(true);
    }
  });

  it("parses refurbished KREAM product titles into grade, cleanQuery, and preselect hints", () => {
    const p1 = parseKreamQuery("[S등급] 리퍼비시 2024 맥미니 M4 Pro 512기가 SSD 24기가 램 실버");
    expect(p1.grade).toBe("S등급 리퍼비시");
    expect(p1.isKreamTitle).toBe(true);
    expect(p1.preselect).toMatchObject({ year: 2024, chipHint: "M4 Pro", ramGb: 24, storageGb: 512 });
    expect(p1.cleanQuery).toContain("맥미니");
    expect(p1.cleanQuery).toContain("M4 Pro");
    expect(p1.cleanQuery).not.toContain("리퍼비시");
    expect(p1.cleanQuery).not.toContain("실버");

    const p2 = parseKreamQuery("애플 2026 맥북 프로 14 M6 12코어 1TB SSD / 32GB 메모리");
    expect(p2.grade).toBeUndefined();
    expect(p2.preselect).toMatchObject({ year: 2026, ramGb: 32, storageGb: 1024 });
    expect(p2.preselect.chipHint?.toLowerCase()).toContain("m6");
    expect(p2.cleanQuery).toContain("맥북 프로 14");

    const p3 = parseKreamQuery("[S+등급] 리퍼비시 삼성 갤럭시 S25 엣지 256G 미개통");
    expect(p3.grade).toBe("S+등급 리퍼비시");
    expect(p3.preselect.storageGb).toBe(256);
    expect(p3.cleanQuery).toContain("갤럭시 S25 엣지");
  });

  it("auto-preselects matching variant/cpu/ram/storage at 0ms without overriding user selections", () => {
    const macMini: DeviceSpec = {
      query: "[S등급] 리퍼비시 2024 맥미니 M4 Pro 512기가 SSD 24기가 램 실버",
      name: "Apple Mac mini",
      brand: "Apple",
      category: "desktop",
      fetchedAt: 0,
      sources: [],
      variants: [
        {
          id: "m4-2024",
          label: "M4 · 2024",
          year: 2024,
          cpus: [{ id: "m4", name: "Apple M4", benchmarks: [] }],
          gpus: [],
          displays: [],
          rams: [{ id: "16g", label: "16GB 통합 메모리", gb: 16 }, { id: "24g", label: "24GB 통합 메모리", gb: 24 }],
          storages: [{ id: "256g", label: "256GB SSD", gb: 256 }, { id: "512g", label: "512GB SSD", gb: 512 }],
          batteries: [],
          physical: {},
          specGroups: [],
        },
        {
          id: "m4pro-2024",
          label: "M4 Pro · 2024",
          year: 2024,
          cpus: [{ id: "m4pro-12", name: "Apple M4 Pro 12-core", benchmarks: [] }, { id: "m4pro-14", name: "Apple M4 Pro 14-core", benchmarks: [] }],
          gpus: [],
          displays: [],
          rams: [{ id: "24g", label: "24GB 통합 메모리", gb: 24 }, { id: "48g", label: "48GB 통합 메모리", gb: 48 }],
          storages: [{ id: "512g", label: "512GB SSD", gb: 512 }, { id: "1t", label: "1TB SSD", gb: 1024 }],
          batteries: [],
          physical: {},
          specGroups: [],
        },
      ],
    };

    const parsed = parseKreamQuery(macMini.query);
    const autoSel = applyKreamPreselect(macMini, parsed, {});
    expect(autoSel).toMatchObject({ v: "m4pro-2024", ram: "24g", ssd: "512g" });

    // 사용자가 직접 48GB를 고르면 덮어쓰지 않음
    const userSel = applyKreamPreselect(macMini, parsed, { v: "m4pro-2024", ram: "48g" });
    expect(userSel.ram).toBe("48g");

    // 동적 KREAM 매물 검색 URL 생성 검증
    const r = resolve(macMini, userSel);
    const url = buildKreamSearchUrl(macMini, r);
    expect(url).toContain("https://kream.co.kr/search?keyword=");
    expect(decodeURIComponent(url)).toContain("48GB");
    expect(decodeURIComponent(url)).toContain("512GB");
  });

  it("suggests relevant same-category and matchup rivals", () => {
    const s25u: DeviceSpec = {
      query: "삼성 갤럭시 S25 울트라 256기가",
      name: "Samsung Galaxy S25 Ultra",
      brand: "Samsung",
      category: "phone",
      fetchedAt: 0,
      sources: [],
      variants: [],
    };
    const rivals = recommendedRivals(s25u);
    expect(rivals.length).toBeGreaterThanOrEqual(2);
    expect(rivals.some((r) => r.label.includes("S24 울트라"))).toBe(true);
  });
});
