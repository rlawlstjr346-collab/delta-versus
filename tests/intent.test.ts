import { describe, expect, it } from "vitest";
import kreamModels from "@/data/kream-models.json";
import { INTENT_CATALOG, parseIntent, refineQuery, runIntent, skuSearch } from "@/lib/intent";
import { findRefurbDevice } from "@/lib/refurb";

const ids = (q: string) => {
  const p = parseIntent(q);
  if (!p) throw new Error(`not intent: ${q}`);
  return runIntent(p).candidates.map((x) => x.id);
};

describe("의도·물성 파서 — 도메인 분기", () => {
  it.each([
    ["가벼운 카메라", "camera"],
    ["주머니에 들어가는 카메라", "camera"],
    ["300g 이하 스냅 카메라", "camera"],
    ["브이로그 카메라", "camera"],
    ["필름 감성 카메라", "camera"],
    ["가벼운 풀프레임 카메라", "camera"],
    ["가벼운 노트북", "laptop"],
    ["1.3kg 이하 코딩 노트북", "laptop"],
    ["대학생 가벼운 맥북", "laptop"],
    ["영상편집 고성능 노트북", "laptop"],
    ["가성비 리퍼 맥북", "laptop"],
    ["출퇴근 노캔 헤드폰", "headphone"],
    ["접히는 가벼운 헤드폰", "headphone"],
    ["필기용 가벼운 태블릿", "tablet"],
    ["침대용 휴대용 게임기", "console"],
  ])("%s → %s, 후보 1종 이상", (q, domain) => {
    const p = parseIntent(q);
    expect(p?.domain).toBe(domain);
    expect(runIntent(p!).candidates.length).toBeGreaterThan(0);
  });
});

describe("숫자 제약 동적 파싱", () => {
  it("g · kg · 미만 · mm · Wh · 리퍼", () => {
    expect(parseIntent("300g 이하 스냅 카메라")?.maxWeightG).toBe(300);
    expect(parseIntent("1.3kg 이하 코딩 노트북")?.maxWeightG).toBe(1300);
    const lt = parseIntent("500g 미만 카메라 가벼운");
    expect(lt?.maxWeightG).toBe(500);
    expect(lt?.weightStrict).toBe(true);
    expect(parseIntent("12mm 이하 가벼운 노트북")?.maxThicknessMm).toBe(12);
    expect(parseIntent("60wh 이상 코딩 노트북")?.minBatteryWh).toBe(60);
    expect(parseIntent("가성비 리퍼 맥북")?.refurbOnly).toBe(true);
  });

  it("무게 상한이 실제로 후보를 거른다", () => {
    expect(ids("300g 이하 스냅 카메라")).toEqual(["ricoh-gr4", "sony-zv1m2"]);
    const laptops = runIntent(parseIntent("1.3kg 이하 코딩 노트북")!).candidates;
    expect(laptops.length).toBeGreaterThanOrEqual(3);
    expect(laptops.every((x) => x.weightG <= 1300)).toBe(true);
    // 무게순 정렬
    expect(laptops.map((x) => x.weightG)).toEqual([...laptops.map((x) => x.weightG)].sort((a, b) => a - b));
    expect(runIntent(parseIntent("1.24kg 미만 코딩 노트북")!).candidates.every((x) => x.weightG < 1240)).toBe(true);
    // 칩으로 덧붙인 더 엄격한 무게가 우선
    expect(ids(refineQuery("1.3kg 이하 코딩 노트북", "1kg 이하"))).toEqual(["x1c-g13"]);
    expect(runIntent(parseIntent("1.3kg 이하 코딩 노트북")!).refine.map((x) => x.label)).toContain("+ 1kg 이하");
  });

  it("'가벼운 카메라' → 350g 이하 · 포켓/한손 휴대로 번역", () => {
    const r = runIntent(parseIntent("가벼운 카메라")!);
    expect(r.appliedMaxWeightG).toBe(350);
    expect(r.criteria.slice(0, 3)).toEqual(["카메라", "무게 350g 이하", "포켓/한손 휴대"]);
    expect(r.candidates[0].id).toBe("dji-pocket3");
    expect(r.refine.map((x) => x.label)).toContain("+ 침동식 경통");
    expect(r.refine.map((x) => x.label)).not.toContain("+ 300g 이하"); // 이미 전부 300g 이하라 좁혀지지 않음
  });

  it("기본 무게 상한으로 후보가 사라지면 가벼운 순 정렬로 대체", () => {
    const r = runIntent(parseIntent("가벼운 풀프레임 카메라")!);
    expect(r.appliedMaxWeightG).toBeUndefined();
    expect(r.candidates.map((x) => x.id)).toEqual(["sigma-fpl", "sony-a7c2"]);
    expect(r.criteria).toContain("가벼운 순");
  });

  it("리퍼 · 브랜드 · 태그 조건", () => {
    expect(runIntent(parseIntent("가성비 리퍼 맥북")!).candidates.every((x) => x.refurb && x.brand === "Apple")).toBe(true);
    expect(ids("접히는 가벼운 헤드폰").sort()).toEqual(["bose-qcu", "wh1000xm6"]);
    expect(ids("영상편집 고성능 노트북")[0]).toBe("mbp14-m4pro");
    expect(ids("침대용 휴대용 게임기")).toEqual(["switch-oled", "switch2"]);
  });

  it("세부 칩을 덧붙이면 조건이 좁혀진다", () => {
    const base = ids("가벼운 카메라");
    const narrowed = ids(refineQuery("가벼운 카메라", "침동식"));
    expect(narrowed.length).toBeLessThan(base.length);
    expect(narrowed).not.toContain("dji-pocket3");
  });
});

describe("SKU(모델명 전용) 검색 대조", () => {
  it("일상 의도 문장은 SKU 검색에서 0건, 의도 검색에서는 N건", () => {
    for (const q of ["가벼운 카메라", "1.3kg 이하 코딩 노트북", "출퇴근 노캔 헤드폰", "브이로그 카메라", "가성비 리퍼 맥북"]) {
      expect(skuSearch(q)).toHaveLength(0);
      expect(runIntent(parseIntent(q)!).candidates.length).toBeGreaterThan(0);
    }
  });
  it("정확한 품번은 SKU 검색에서도 잡힌다", () => {
    expect(skuSearch("GR IV").map((x) => x.id)).toEqual(["ricoh-gr4"]);
  });
});

describe("기존 모델명 직행 회귀 없음", () => {
  it.each([
    "맥북프로 m4",
    "소니 a7c2",
    "맥미니 m5",
    "[S등급] 리퍼비시 2024 맥북 프로 14 M4 512기가 SSD 16기가 램",
    "아이폰 17",
    "노트북",
    "카메라",
    "my:pc",
    "",
  ])("'%s' 는 의도 모드로 가지 않는다", (q) => {
    expect(parseIntent(q)).toBeNull();
  });

  it("등록된 KREAM 모델 쿼리 전부 스펙 검색으로 직행", () => {
    for (const m of (kreamModels as { models: Array<{ query: string }> }).models) expect(parseIntent(m.query), m.query).toBeNull();
  });

  it("후보 카드의 모델 쿼리는 모두 스펙 DB 기기로 즉시 열린다", () => {
    expect(INTENT_CATALOG.length).toBeGreaterThanOrEqual(24);
    expect(INTENT_CATALOG.length).toBeLessThanOrEqual(30);
    for (const x of INTENT_CATALOG) {
      expect(parseIntent(x.query), x.query).toBeNull();
      const dv = findRefurbDevice(x.query);
      expect(dv, x.query).not.toBeNull();
      expect(dv!.physical.weightG, x.query).toBe(x.weightG);
    }
  });
});
