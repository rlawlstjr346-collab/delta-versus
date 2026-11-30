import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { getAutocompleteCatalog, searchAutocompleteDevices } from "@/lib/autocomplete";
import {
  findGlossaryEntry,
  GLOSSARY_ENTRIES,
  tokenizeTextWithGlossary,
} from "@/lib/glossary";
import {
  buildBigNumberCards,
  buildExperienceItems,
  buildPlainConclusion,
  FORBIDDEN_UI_TERMS,
} from "@/lib/plainExperience";
import { SHOWCASE_CARDS, SHOWCASE_TABS } from "@/lib/showcase";
import type { CompareResult, SingleResult } from "@/lib/types";

describe("6단계 화이트 카드 UI — 자동완성 · 용어 툴팁 · 일상 체감 변환 · 개발자 용어 0% 검증", () => {
  it("한글·영문 초성/짧은 검색어('맥북','아이폰','샤오신','갤럭시','로갈리','rtx','스팀덱')가 즉시 정식 모델과 카테고리를 반환한다", () => {
    const catalog = getAutocompleteCatalog();
    expect(catalog.length).toBeGreaterThanOrEqual(40);

    const cases: Array<{ q: string; expectMatch: RegExp }> = [
      { q: "맥북", expectMatch: /MacBook/i },
      { q: "아이폰", expectMatch: /iPhone/i },
      { q: "샤오신", expectMatch: /Xiaoxin/i },
      { q: "갤럭시", expectMatch: /Galaxy/i },
      { q: "로갈리", expectMatch: /ROG Ally/i },
      { q: "rtx", expectMatch: /RTX/i },
      { q: "스팀덱", expectMatch: /Steam Deck/i },
      { q: "맥북 m4", expectMatch: /MacBook.*M4/i },
      { q: "샤오신 2025", expectMatch: /Xiaoxin.*2025/i },
    ];

    for (const c of cases) {
      const hits = searchAutocompleteDevices(c.q);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits.some((h) => c.expectMatch.test(h.name))).toBe(true);
      expect(hits[0].categoryLabel.length).toBeGreaterThan(0);
    }

    // Exact alias ranks #1
    const m1Hits = searchAutocompleteDevices("맥북 에어 M1");
    expect(m1Hits[0]?.name).toBe("Apple MacBook Air 13 (M1, 2020)");
  });

  it("전문용어 사전은 30개 이상 초보자 뜻풀이를 내장하고 텍스트에서 겹침 없이 토큰화한다", () => {
    expect(GLOSSARY_ENTRIES.length).toBeGreaterThanOrEqual(30);

    const requiredTerms = [
      "Cinebench",
      "Geekbench",
      "3DMark",
      "nits",
      "PWM",
      "ΔE",
      "Widevine L1",
      "발열 유지율",
      "통합 메모리",
      "ANC",
      "TDP",
    ];
    for (const term of requiredTerms) {
      const entry = findGlossaryEntry(term);
      expect(entry, `missing glossary term: ${term}`).not.toBeNull();
      expect(entry!.definition.length).toBeGreaterThan(10);
    }

    const sample = "Cinebench R23 멀티 13,800점 · 510 nits · PWM 프리 디스플레이";
    const segments = tokenizeTextWithGlossary(sample, 4);
    const matchedIds = segments.filter((s) => s.entry).map((s) => s.entry!.id);
    expect(matchedIds).toEqual(["cinebench", "nits", "pwm"]);
    // Reconstructing segments yields exact original string
    expect(segments.map((s) => s.text).join("")).toBe(sample);
  });

  it("비교(M1 vs M4 / XM5 vs XM6) 및 단독(샤오신패드 2025) 결과가 쉬운 한 줄 결론·빅 넘버·일상 체감 카드로 변환된다", async () => {
    const reqCompare = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "맥북 에어 M1", inputB: "맥북 에어 M4" }),
    });
    const compareRes = (await (await analyzePost(reqCompare)).json()) as CompareResult;
    const conclusion = buildPlainConclusion(compareRes);
    const bigCards = buildBigNumberCards(compareRes);
    const expItems = buildExperienceItems(compareRes);

    expect(conclusion).toMatch(/빠|밝|가벼/);
    expect(bigCards.length).toBeGreaterThanOrEqual(3);
    expect(expItems.length).toBeGreaterThanOrEqual(4);
    expect(expItems.some((e) => e.title.includes("무거운 작업"))).toBe(true);

    // Non-compute audio comparison
    const reqAudio = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "Sony WH-1000XM5", inputB: "Sony WH-1000XM6" }),
    });
    const audioRes = (await (await analyzePost(reqAudio)).json()) as CompareResult;
    const audioExp = buildExperienceItems(audioRes);
    expect(audioExp.length).toBeGreaterThanOrEqual(2);
    expect(audioExp.some((e) => e.title.includes("마이크") || e.title.includes("배터리"))).toBe(true);

    // Single tablet lookup
    const reqSingle = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "샤오신패드 프로 12.7 2025", regionSku: "cn_import" }),
    });
    const singleRes = (await (await analyzePost(reqSingle)).json()) as SingleResult;
    const singleBig = buildBigNumberCards(singleRes);
    const singleExp = buildExperienceItems(singleRes);
    expect(singleBig.length).toBeGreaterThanOrEqual(3);
    expect(singleExp.length).toBeGreaterThanOrEqual(4);
    expect(singleExp[0].tierLabels?.length).toBe(3);
  });

  it("인기 비교 쇼케이스 6선과 5대 성능 기기군 탭 4종이 완비되어 있다", () => {
    expect(SHOWCASE_TABS.map((t) => t.label)).toEqual([
      "전체",
      "맥 · 노트북",
      "스마트폰 · 태블릿",
      "UMPC · PC부품",
    ]);
    expect(SHOWCASE_CARDS.length).toBe(6);
    for (const card of SHOWCASE_CARDS) {
      expect(card.previewBadge.length).toBeGreaterThan(4);
      expect(card.inputA.length).toBeGreaterThan(2);
      expect(card.inputB.length).toBeGreaterThan(2);
    }
  });

  it("실제 렌더링 UI 파일 전체에 개발자·프롬프트 금지어('추측 0%','wl-copy','TELEMETRY' 등)가 0건이다", () => {
    const root = process.cwd();
    const uiFiles = [
      "app/layout.tsx",
      "app/page.tsx",
      "components/WorkbenchClient.tsx",
      "components/DeviceSearchInput.tsx",
      "components/ResultView.tsx",
      "components/TermTooltip.tsx",
      "components/MyDeviceModal.tsx",
      "components/VideoPanel.tsx",
      "components/LiteYouTube.tsx",
      "lib/showcase.ts",
      "lib/glossary.ts",
    ];

    for (const rel of uiFiles) {
      const content = fs.readFileSync(path.join(root, rel), "utf8");
      for (const term of FORBIDDEN_UI_TERMS) {
        expect(
          content.toLowerCase().includes(term.toLowerCase()),
          `Forbidden UI term "${term}" found in ${rel}`
        ).toBe(false);
      }
    }
  });
});
