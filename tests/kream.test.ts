import { describe, expect, it } from "vitest";
import { resolve } from "@/lib/derive";
import {
  applyKreamPreselect,
  buildKreamSearchUrl,
  KREAM_CATEGORIES,
  parseKreamQuery,
  REGISTERED_MODELS,
} from "@/lib/kream";
import type { DeviceSpec } from "@/lib/types";

describe("KREAM declarative model registry & query parser", () => {
  it("loads declarative models from data/kream-models.json and preserves 10 hardware categories", () => {
    expect(KREAM_CATEGORIES).toHaveLength(10);
    const labels = KREAM_CATEGORIES.map((c) => c.label);
    expect(labels).toEqual(["노트북", "스마트폰", "태블릿", "데스크탑", "그래픽카드", "카메라", "헤드폰/이어폰", "스피커", "게임기", "스마트워치"]);
    expect(REGISTERED_MODELS.length).toBeGreaterThanOrEqual(35);
    for (const c of KREAM_CATEGORIES) {
      expect(REGISTERED_MODELS.some((m) => m.category === c.id)).toBe(true);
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

    const userSel = applyKreamPreselect(macMini, parsed, { v: "m4pro-2024", ram: "48g" });
    expect(userSel.ram).toBe("48g");

    const r = resolve(macMini, userSel);
    const url = buildKreamSearchUrl(macMini, r);
    expect(url).toContain("https://kream.co.kr/search?keyword=");
    expect(decodeURIComponent(url)).toContain("48GB");
    expect(decodeURIComponent(url)).toContain("512GB");
  });
});

describe("parseKreamQuery — 모델번호 보존", () => {
  it("T14 Gen 5 의 '14 G'를 용량으로 오인해 지우지 않는다", () => {
    expect(parseKreamQuery("ThinkPad T14 Gen 5").cleanQuery).toBe("ThinkPad T14 Gen 5");
    expect(parseKreamQuery("ThinkPad X1 Carbon Gen 13").cleanQuery).toBe("ThinkPad X1 Carbon Gen 13");
  });
  it("독립 용량 토큰은 계속 지운다", () => {
    expect(parseKreamQuery("[S등급] 리퍼비시 2024 맥미니 M4 512GB SSD 16GB RAM 실버").cleanQuery).toBe("2024 맥미니 M4");
    expect(parseKreamQuery("갤럭시 S25 울트라 512GB 블랙").cleanQuery).toBe("갤럭시 S25 울트라");
    expect(parseKreamQuery("맥북 프로 14 M4 1TB 24기가 램").cleanQuery).toBe("맥북 프로 14 M4");
  });
});
