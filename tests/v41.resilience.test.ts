import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compileSelection, compileUniversalSpec, extractRawHardwareFacts } from "@/lib/compiler";
import type { GatheredEvidenceBundle } from "@/lib/evidence-synthesizer";
import {
  buildCompactVariantsPrompt,
  D1_CACHE_PREFIX,
  resolveDeviceQuery,
  shouldPersistToD1,
  WORKERS_AI_MAX_TOKENS,
  type WorkersAiLike,
} from "@/lib/resolver";
import { SPEC_SCHEMA_VERSION } from "@/lib/types";

const MACBOOK_PRO_WIKI_EVIDENCE: GatheredEvidenceBundle = {
  rawQuery: "맥북프로 m2",
  expandedQuery: "macbook pro m2",
  wikiEnTitle: "MacBook Pro (Apple silicon)",
  wikiEnText:
    "The 13-inch MacBook Pro with M2 chip was released in June 2022. The 14-inch and 16-inch MacBook Pro with M2 Pro and M2 Max were released in January 2023.",
  wikiKoText: "맥북 프로: 애플의 전문가용 노트북 라인업",
  wikidataLabel: "MacBook Pro",
  wikidataDesc: "line of Macintosh portable computers by Apple",
  geekbenchHint: 'Geekbench 6 ("macbook pro m2"): Single ~2610, Multi ~14600',
  combinedText: "EN Wiki [MacBook Pro (Apple silicon)]: M2 13-inch (2022), 14-inch & 16-inch M2 Pro/Max (2023).",
};

const MACBOOK_PRO_M4_WIKI_EVIDENCE: GatheredEvidenceBundle = {
  rawQuery: "Apple MacBook Pro 14 (M4, 2024)",
  expandedQuery: "apple macbook pro 14 m4 2024",
  wikiEnTitle: "MacBook Pro (Apple silicon)",
  wikiEnText:
    "The 14-inch and 16-inch MacBook Pro with Apple M4, M4 Pro, and M4 Max chips were released in October 2024.",
  wikiKoText: "맥북 프로 14 M4",
  wikidataLabel: "MacBook Pro",
  wikidataDesc: "line of Macintosh portable computers by Apple",
  geekbenchHint: 'Geekbench 6 ("apple macbook pro 14 m4"): Single ~3820, Multi ~15100',
  combinedText: "EN Wiki [MacBook Pro (Apple silicon)]: M4 14-inch and 16-inch (2024).",
};

describe("DELTA. V4.1 무중단 4단계 리졸버 복구 · 경량 variants[] 컴파일 · max_tokens 수리", () => {
  it("1) Gemini 비활성/429 및 Workers AI 장애 상황에서도 실존 위키/Geekbench 근거 기반 Stage 4가 '맥북프로 m2'와 'MacBook Pro 14 M4'를 found로 복구한다", async () => {
    expect(SPEC_SCHEMA_VERSION).toBe("v11");
    expect(D1_CACHE_PREFIX).toBe("v11:");

    const failingAi: WorkersAiLike = {
      async run() {
        throw new Error("4006: daily free allocation of 10,000 neurons exceeded");
      },
    };

    const m2Res = await resolveDeviceQuery("맥북프로 m2", {
      forceRefresh: true,
      skipLiveEvidence: true,
      evidenceBundleOverride: MACBOOK_PRO_WIKI_EVIDENCE,
      runtimeEnvOverride: { GEMINI_API_KEY: "", AI: failingAi },
    });

    expect(m2Res.status).toBe("found");
    if (m2Res.status !== "found") return;
    expect(m2Res.source).toBe("evidence");
    expect(m2Res.unverifiedFallback).toBe(false);
    expect(m2Res.universal.subModels?.length).toBe(3);
    expect(m2Res.universal.subModels?.map((s) => s.screenInch)).toEqual([13.3, 14.2, 16.2]);
    // 13형 default -> M2 base; 14형 -> M2 Pro / M2 Max only (no fictional 14" M2!)
    expect(m2Res.universal.defaultSelection?.subModelId).toBe("mbp-13-m2");
    const sub14 = m2Res.universal.subModels?.find((s) => s.id === "mbp-14-m2");
    expect(sub14?.processors.every((p) => /pro|max/i.test(p.cpuName))).toBe(true);

    const m4Res = await resolveDeviceQuery("Apple MacBook Pro 14 (M4, 2024)", {
      forceRefresh: true,
      skipLiveEvidence: true,
      evidenceBundleOverride: MACBOOK_PRO_M4_WIKI_EVIDENCE,
      runtimeEnvOverride: { GEMINI_API_KEY: "", AI: failingAi },
    });

    expect(m4Res.status).toBe("found");
    if (m4Res.status !== "found") return;
    expect(m4Res.universal.defaultSelection?.subModelId).toBe("mbp-14-m4");
    expect(m4Res.universal.subModels?.length).toBe(2);
    expect(m4Res.universal.subModels?.[0]?.processors.length).toBeGreaterThanOrEqual(3);

    // Ensure Wikipedia cross-mention of "tablet" does not hijack ThinkPad P16s laptop domain!
    const p16sRes = await resolveDeviceQuery("씽크패드 p16s", {
      forceRefresh: true,
      skipLiveEvidence: true,
      evidenceBundleOverride: {
        rawQuery: "씽크패드 p16s",
        expandedQuery: "thinkpad p16s",
        wikiEnTitle: "ThinkPad",
        wikiEnText: "ThinkPad is a line of business-oriented laptop computers and tablets designed by Lenovo.",
        wikiKoText: "씽크패드: 레노버 노트북 및 태블릿 라인업",
        wikidataLabel: "ThinkPad",
        wikidataDesc: "line of laptop computers and tablets",
        geekbenchHint: null,
        combinedText: "EN Wiki [ThinkPad]: laptop computers and tablets",
      },
      runtimeEnvOverride: { GEMINI_API_KEY: "", AI: failingAi },
    });
    expect(p16sRes.status).toBe("found");
    if (p16sRes.status !== "found") return;
    expect(p16sRes.universal.domain).toBe("laptop");
    expect(p16sRes.universal.canonicalName).toBe("Lenovo ThinkPad P16s Gen 4");
    expect(p16sRes.universal.heroMetrics.find((m) => m.slotKey === "weight_kg")?.displayValue).toBe("1.71 kg");
  });

  it("2) 500토큰 이하 초경량 variants[] JSON이 TypeScript 컴파일러에 의해 완전한 2계층 subModels[] 매트릭스로 결정론적 확장된다", () => {
    const compactLlmJson = {
      exists: true,
      canonicalName: "Apple MacBook Pro (M2 세대)",
      shortName: "MacBook Pro M2",
      brand: "Apple",
      domain: "mac",
      categoryLabel: "노트북",
      releaseYear: 2023,
      defaultVariantIdx: 1,
      variants: [
        {
          name: "13형 (M2, 2022)",
          screenInch: 13.3,
          resolution: "2560×1600",
          panelType: "IPS",
          refreshHz: 60,
          nits: 500,
          batteryWh: 58.2,
          weightKg: 1.4,
          baseCpu: "Apple M2 (8코어)",
          cpuOptions: ["Apple M2 (8코어)"],
          gpuOptions: ["10코어 GPU"],
          ramOptionsGb: [8, 16, 24],
          storageOptionsGb: [256, 512, 1024, 2048],
          ramExpandable: false,
          maxRamGb: 24,
          portsSummary: "Thunderbolt / USB 4 ×2, 3.5mm 오디오 잭",
        },
        {
          name: "14형 (M2 Pro·Max, 2023)",
          screenInch: 14.2,
          resolution: "3024×1964",
          panelType: "Mini-LED",
          refreshHz: 120,
          nits: 1000,
          batteryWh: 70,
          weightKg: 1.6,
          baseCpu: "Apple M2 Pro (10코어)",
          cpuOptions: ["Apple M2 Pro (10코어)", "Apple M2 Pro (12코어)", "Apple M2 Max (12코어)"],
          gpuOptions: ["16코어 GPU", "19코어 GPU", "30코어 GPU", "38코어 GPU"],
          ramOptionsGb: [16, 32, 64, 96],
          storageOptionsGb: [512, 1024, 2048, 4096],
          ramExpandable: false,
          maxRamGb: 96,
          portsSummary: "Thunderbolt 4 ×3, HDMI 2.1, SDXC, MagSafe 3",
        },
      ],
    };

    const facts = extractRawHardwareFacts(compactLlmJson);
    expect(facts).not.toBeNull();
    expect(facts?.subModels?.length).toBe(2);
    expect(facts?.defaultSubModelId).toBe(facts?.subModels?.[1]?.id);

    const compiled = compileUniversalSpec(facts!);
    const sub14 = compiled.subModels?.[1]!;
    const maxProc = sub14.processors.find((p) => /max/i.test(p.cpuName));
    expect(maxProc).toBeDefined();
    // M2 Max must only couple with 30/38-core GPU and 32/64/96GB RAM (not 16GB!)
    expect(maxProc?.ramOptionsGb).toEqual([32, 64, 96]);

    const selectedMax = compileSelection(compiled, {
      subModelId: sub14.id,
      processorId: maxProc!.id,
      gpuId: maxProc!.gpuIds[maxProc!.gpuIds.length - 1],
      ramGb: 64,
      storageGb: 2048,
    });
    expect(selectedMax.spec.canonicalName).toContain("14형");
    const memRow = selectedMax.spec.specGroups[0]?.rows.find((r) => r.key === "memory_storage");
    expect(memRow?.value).toContain("64GB");
    expect(memRow?.value).toContain("2TB");
  });

  it("3) Workers AI 호출에 max_tokens: 3072가 명시되고 Gemini 설정에 maxOutputTokens: 4096 및 thinkingBudget: 0이 포함된다", async () => {
    expect(WORKERS_AI_MAX_TOKENS).toBeGreaterThanOrEqual(3072);

    let capturedMaxTokens = 0;
    const mockAi: WorkersAiLike = {
      async run(_model, input) {
        capturedMaxTokens = Number(input.max_tokens ?? 0);
        return {
          response: JSON.stringify({
            exists: true,
            canonicalName: "Sony Alpha 7C II",
            shortName: "Sony A7C II",
            brand: "Sony",
            domain: "camera",
            categoryLabel: "미러리스 카메라",
            releaseYear: 2023,
            sensorMp: 33,
            burstFps: 10,
            ibisStops: 7,
            weightG: 514,
          }),
        };
      },
    };

    const res = await resolveDeviceQuery("소니 a7c2", {
      forceRefresh: true,
      skipLiveEvidence: true,
      runtimeEnvOverride: { GEMINI_API_KEY: "", AI: mockAi },
    });

    expect(capturedMaxTokens).toBe(3072);
    expect(res.status).toBe("found");

    const resolverSrc = readFileSync(path.join(process.cwd(), "lib/resolver.ts"), "utf8");
    expect(resolverSrc).toContain("maxOutputTokens: 4096");
    expect(resolverSrc).toContain("thinkingBudget: 0");
    expect(resolverSrc).toContain('responseMimeType = "application/json"');
    expect(buildCompactVariantsPrompt("맥북프로 m2", "").length).toBeLessThan(1400);

    // Persistence rules: gemini & live-verified evidence persist; unverified workers-ai never persists
    expect(shouldPersistToD1("gemini", false)).toBe(true);
    expect(shouldPersistToD1("evidence", false)).toBe(true);
    expect(shouldPersistToD1("workers-ai", true)).toBe(false);
  });

  it("4) 미출시·모순 기기('맥미니 m7', '아이폰 99', 'RTX 9090', '맥북 라이젠') 및 무근거 가짜 검색어는 반드시 not_found로 차단한다", async () => {
    for (const fake of ["맥미니 m7", "아이폰 99", "RTX 9090", "맥북 라이젠"]) {
      const res = await resolveDeviceQuery(fake, { skipNetwork: true });
      expect(res.status).toBe("not_found");
    }

    // Zero external evidence -> Stage 4 must return null -> not_found
    const emptyEvidence: GatheredEvidenceBundle = {
      rawQuery: "존재하지않는가짜기기 xyz9999",
      expandedQuery: "존재하지않는가짜기기 xyz9999",
      wikiEnTitle: null,
      wikiEnText: "",
      wikiKoText: "",
      wikidataLabel: null,
      wikidataDesc: null,
      geekbenchHint: null,
      combinedText: "",
    };
    const fakeRes = await resolveDeviceQuery("존재하지않는가짜기기 xyz9999", {
      forceRefresh: true,
      skipLiveEvidence: true,
      evidenceBundleOverride: emptyEvidence,
      runtimeEnvOverride: { GEMINI_API_KEY: "" },
    });
    expect(fakeRes.status).toBe("not_found");
  });
});
