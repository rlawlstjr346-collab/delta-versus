import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { resolveDeviceAlias } from "@/lib/aliasResolver";
import { buildProfileCacheKey, CACHE_KEY_PREFIX, getCached } from "@/lib/cache";
import {
  extractIdentityConstraints,
  isVerifiedAppleProfile,
  isVerifiedAppleSiliconProfile,
  validateHardwareOntology,
} from "@/lib/entityGate";
import { buildMarketLinksForProfile } from "@/lib/markets";
import { resolveDeviceProfile } from "@/lib/pipeline";
import { buildRefurbishedGuide } from "@/lib/refurbished";
import { sanitizeDeviceProfile } from "@/lib/sanitize";
import { findSeedProfile } from "@/lib/seeds";
import { buildMemoryDiagnostic, inferRamMetadata } from "@/lib/specPinning";
import { buildUniversalMarketLinks, buildUniversalVariantConfig } from "@/lib/variants";
import type { DeviceProfile, SingleResult } from "@/lib/types";

function makeFrankensteinRyzenMacProfile(): DeviceProfile {
  return sanitizeDeviceProfile(
    {
      device: {
        name: "맥미니 m7",
        brand: null,
        category: "mini_pc",
        releaseDate: "2024",
        priceBands: [],
        oneLiner: null,
      },
      specGroups: [
        {
          group: "연산 · 아키텍처",
          items: [
            {
              key: "chipset",
              label: "칩셋",
              value: "AMD Ryzen 7 7840HS 3801 MHz",
              rawNumber: null,
              unit: null,
              dataKind: "fact",
            },
            {
              key: "gpu",
              label: "GPU",
              value: "AMD Radeon 780M",
              rawNumber: null,
              unit: null,
              dataKind: "fact",
            },
          ],
        },
        {
          group: "벤치마크",
          items: [
            {
              key: "geekbench6_single",
              label: "Geekbench 6 싱글",
              value: "2520 pts",
              rawNumber: 2520,
              unit: "pts",
              dataKind: "measured",
            },
            {
              key: "geekbench6_multi",
              label: "Geekbench 6 멀티",
              value: "11800 pts",
              rawNumber: 11800,
              unit: "pts",
              dataKind: "measured",
            },
          ],
        },
      ],
    },
    "맥미니 m7"
  );
}

describe("12단계 4단계 실존 개체 검증 게이트 (Entity & Ontology Gate) — 적대적 전수 검증", () => {
  it("extractIdentityConstraints가 브랜드·라인업·세대 토큰 및 브랜드×실리콘 모순을 구조화 추출한다", () => {
    const c1 = extractIdentityConstraints("맥미니 m7");
    expect(c1.expectedBrand).toBe("Apple");
    expect(c1.expectedFamily).toBe("Mac mini");
    expect(c1.expectedGenTokens).toContain("m7");
    expect(c1.hasBrandContradiction).toBe(false);

    const c2 = extractIdentityConstraints("맥북프로 라이젠");
    expect(c2.expectedBrand).toBe("Apple");
    expect(c2.expectedFamily).toBe("MacBook Pro");
    expect(c2.hasBrandContradiction).toBe(true);
    expect(c2.contradictionCodes).toContain("APPLE_SILICON_PHYSICS_VIOLATION");

    const c3 = extractIdentityConstraints("아이폰 99 프로");
    expect(c3.expectedBrand).toBe("Apple");
    expect(c3.expectedFamily).toBe("iPhone");
    expect(c3.expectedGenTokens).toContain("iphone_99");

    const c4 = extractIdentityConstraints("갤럭시 S35 울트라");
    expect(c4.expectedBrand).toBe("Samsung");
    expect(c4.expectedFamily).toBe("Galaxy S");
    expect(c4.expectedGenTokens).toContain("s35");

    const c5 = extractIdentityConstraints("RTX 9090 Super");
    expect(c5.expectedBrand).toBe("NVIDIA");
    expect(c5.expectedFamily).toBe("GeForce RTX");
    expect(c5.expectedGenTokens).toContain("rtx_9090");

    const c6 = extractIdentityConstraints("갤럭시북 Apple M4");
    expect(c6.expectedBrand).toBe("Samsung");
    expect(c6.hasBrandContradiction).toBe(true);
    expect(c6.contradictionCodes).toContain("NON_APPLE_SILICON_PHYSICS_VIOLATION");
  });

  it("별칭/시드 매칭이 세대·칩 번호가 다른 미출시 기기를 유사 시드로 절대 뭉개지 않는다", () => {
    for (const q of ["맥미니 m7", "맥북프로 라이젠", "아이폰 99 프로", "갤럭시 S35 울트라", "RTX 9090 Super"]) {
      const alias = resolveDeviceAlias(q);
      expect(alias.matchedAlias).toBe(false);
      expect(findSeedProfile(q)).toBeNull();
    }
  });

  it("validateHardwareOntology가 브랜드 불일치·세대 불일치·Apple/비Apple 물리 법칙 위반을 100% 차단한다", () => {
    // 1. Chimera "맥미니 m7" + Ryzen 7 7840HS + Radeon 780M -> REJECTED
    const chimera = makeFrankensteinRyzenMacProfile();
    const resChimera = validateHardwareOntology(chimera, extractIdentityConstraints("맥미니 m7"));
    expect(resChimera.valid).toBe(false);
    expect(resChimera.violationCodes).toContain("BRAND_MISMATCH");
    expect(resChimera.violationCodes).toContain("APPLE_SILICON_PHYSICS_VIOLATION");

    // 2. Wrong brand homonym: GMKtec NucBox M7 returned for "맥미니 m7" -> REJECTED
    const gmktec = sanitizeDeviceProfile(
      {
        device: { name: "GMKtec NucBox M7", brand: "GMKtec", category: "mini_pc", releaseDate: "2024-10" },
        specGroups: [
          {
            group: "연산",
            items: [{ key: "chipset", label: "CPU", value: "AMD Ryzen 7 Pro 6850H", dataKind: "fact" }],
          },
        ],
      },
      "GMKtec NucBox M7"
    );
    const resHomonym = validateHardwareOntology(gmktec, extractIdentityConstraints("맥미니 m7"));
    expect(resHomonym.valid).toBe(false);
    expect(resHomonym.violationCodes).toContain("BRAND_MISMATCH");

    // 3. Same brand wrong generation: Mac mini M4 returned for "맥미니 m7" -> REJECTED
    const m4Mini = findSeedProfile("맥미니 m4")!;
    const resWrongGen = validateHardwareOntology(m4Mini, extractIdentityConstraints("맥미니 m7"));
    expect(resWrongGen.valid).toBe(false);
    expect(resWrongGen.violationCodes.some((c) => c.startsWith("GENERATION_TOKEN_MISMATCH"))).toBe(true);

    // 4. Non-Apple laptop with Apple M4 / macOS -> REJECTED
    const fakeGalaxy = sanitizeDeviceProfile(
      {
        device: { name: "Samsung Galaxy Book5 Pro", brand: "Samsung", category: "laptop", releaseDate: "2025-01" },
        specGroups: [
          {
            group: "연산",
            items: [
              { key: "chipset", label: "CPU", value: "Apple M4", dataKind: "fact" },
              { key: "os", label: "OS", value: "macOS Sequoia", dataKind: "fact" },
            ],
          },
        ],
      },
      "Samsung Galaxy Book5 Pro"
    );
    const resNonApple = validateHardwareOntology(fakeGalaxy, extractIdentityConstraints("갤럭시북5 프로"));
    expect(resNonApple.valid).toBe(false);
    expect(resNonApple.violationCodes).toContain("NON_APPLE_SILICON_PHYSICS_VIOLATION");

    // 5. Legitimate GMKtec NucBox M7 searched as "gmktec m7" -> ACCEPTED!
    const resLegitGmk = validateHardwareOntology(gmktec, extractIdentityConstraints("gmktec m7"));
    expect(resLegitGmk.valid).toBe(true);
  });

  it("Apple이 아닌 Ryzen/Intel 기기에는 어떠한 경우에도 'macOS 통합 메모리'나 '아사모'가 노출되지 않는다 (확률 0%)", () => {
    const chimera = makeFrankensteinRyzenMacProfile();
    const ryzenMiniPc = sanitizeDeviceProfile(
      {
        device: { name: "GMKtec NucBox M7", brand: "GMKtec", category: "mini_pc", releaseDate: "2024-10" },
        specGroups: [
          {
            group: "연산",
            items: [
              { key: "chipset", label: "CPU", value: "AMD Ryzen 7 7840HS", dataKind: "fact" },
              { key: "gpu", label: "GPU", value: "AMD Radeon 780M", dataKind: "fact" },
              { key: "ram_gb", label: "RAM", value: "16GB DDR5", rawNumber: 16, unit: "GB", dataKind: "fact" },
            ],
          },
        ],
      },
      "GMKtec NucBox M7"
    );
    const intelThinkPad = sanitizeDeviceProfile(
      {
        device: { name: "Lenovo ThinkPad P16v Gen 2", brand: "Lenovo", category: "laptop", releaseDate: "2024-05" },
        specGroups: [
          {
            group: "연산",
            items: [
              { key: "chipset", label: "CPU", value: "Intel Core Ultra 7 155H", dataKind: "fact" },
              { key: "gpu", label: "GPU", value: "Intel Arc 내장 그래픽", dataKind: "fact" },
              { key: "ram_gb", label: "RAM", value: "16GB DDR5-5600", rawNumber: 16, unit: "GB", dataKind: "fact" },
            ],
          },
        ],
      },
      "Lenovo ThinkPad P16v Gen 2"
    );

    for (const p of [chimera, ryzenMiniPc, intelThinkPad]) {
      expect(isVerifiedAppleProfile(p)).toBe(false);
      expect(isVerifiedAppleSiliconProfile(p)).toBe(false);

      const ramMeta = inferRamMetadata(p);
      expect(ramMeta.ramStandard).not.toMatch(/통합\s*메모리|Unified/i);

      const diag = buildMemoryDiagnostic(p, 16, "AMD Radeon 780M");
      expect(diag.fullLine).not.toContain("macOS");
      expect(diag.fullLine).not.toContain("통합 메모리");

      const markets = buildMarketLinksForProfile(p, p.device.name, "kr_official");
      expect(markets.some((m) => m.platform.includes("아사모"))).toBe(false);

      const cfg = buildUniversalVariantConfig(p);
      const univMarkets = buildUniversalMarketLinks(
        markets,
        p.device.name,
        p.device.category,
        "kr_official",
        { cpu: cfg.cpuOptions[0] ?? null, gpu: cfg.gpuOptions[0] ?? null, sku: cfg.skuOptions[0] ?? null },
        p
      );
      expect(univMarkets.some((m) => m.platform.includes("아사모"))).toBe(false);

      const refurb = buildRefurbishedGuide(p);
      const refurbText = JSON.stringify(refurb);
      expect(refurbText).not.toContain("Face ID");
      expect(refurbText).not.toContain("트루톤");
    }
  });

  it("적대적 비실존·미출시·모순 5대 입력이 모두 unresolved + 실존 정식 모델 추천을 반환하고 캐시에 영구 저장되지 않는다", async () => {
    const adversarialCases: Array<{
      query: string;
      expectedSuggestionRe: RegExp;
      expectHomonymRe?: RegExp;
    }> = [
      {
        query: "맥미니 m7",
        expectedSuggestionRe: /Apple Mac mini \(M4, 2024\)/i,
        expectHomonymRe: /GMKtec NucBox M7/i,
      },
      {
        query: "맥북프로 라이젠",
        expectedSuggestionRe: /Apple MacBook Pro/i,
      },
      {
        query: "아이폰 99 프로",
        expectedSuggestionRe: /Apple iPhone 16 Pro/i,
      },
      {
        query: "갤럭시 S35 울트라",
        expectedSuggestionRe: /Samsung Galaxy S25 Ultra/i,
      },
      {
        query: "RTX 9090 Super",
        expectedSuggestionRe: /NVIDIA GeForce RTX 5090/i,
      },
    ];

    for (const tc of adversarialCases) {
      const res = await resolveDeviceProfile(tc.query, { forceRefresh: true });
      expect(res.pipeline, `Expected unresolved for "${tc.query}"`).toBe("unresolved");
      expect(res.cached).toBe(false);
      expect(res.profile.resolution).toBeDefined();
      expect(res.profile.resolution!.status).not.toBe("verified_released");

      // Zero Frankenstein Ryzen 7840HS / Radeon 780M / fake scores
      const serialized = JSON.stringify(res.profile);
      expect(serialized).not.toMatch(/7840HS|Radeon 780M|macOS 통합 메모리|아사모/i);

      // Must provide clickable real verified suggestions
      const suggestions = res.profile.resolution!.suggestions;
      expect(suggestions.length).toBeGreaterThan(0);
      expect(suggestions.some((s) => tc.expectedSuggestionRe.test(s.name))).toBe(true);

      if (tc.expectHomonymRe) {
        expect(
          suggestions.some((s) => s.kind === "homonym_other_brand" && tc.expectHomonymRe!.test(s.name))
        ).toBe(true);
      }

      // Must NEVER be stored in cache (v2: key prefix)
      const cacheKey = buildProfileCacheKey(tc.query);
      expect(cacheKey.startsWith(CACHE_KEY_PREFIX)).toBe(true);
      expect(getCached(cacheKey)).toBeNull();
    }
  }, 60000);

  it("POST /api/analyze에서 '맥미니 m7' 조회 시 unresolved, 빈 marketLinks, no-store 헤더 및 추천 모델을 반환한다", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "맥미니 m7", forceRefresh: true }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("no-store");

    const data = (await res.json()) as SingleResult;
    expect(data.meta.pipeline).toEqual(["unresolved"]);
    expect(data.marketLinks).toEqual([]);
    expect(data.resolution?.suggestions.some((s) => s.name === "Apple Mac mini (M4, 2024)")).toBe(true);
    expect(JSON.stringify(data)).not.toMatch(/7840HS|아사모/);
  }, 30000);

  it("실존 정상 기기('맥미니 m4', 'ROG Ally X', '갤럭시 S25 울트라', 'ThinkPad P16v Gen 2 16기가')는 100% 정상 분석·옵션 전환된다", async () => {
    // 1. Seeded Apple Mac mini M4
    const macMini = await resolveDeviceProfile("맥미니 m4");
    expect(macMini.pipeline).toBe("seed");
    expect(macMini.profile.device.name).toBe("Apple Mac mini (M4, 2024)");
    expect(isVerifiedAppleProfile(macMini.profile)).toBe(true);
    expect(isVerifiedAppleSiliconProfile(macMini.profile)).toBe(true);
    const macMarkets = buildMarketLinksForProfile(macMini.profile, macMini.profile.device.name, "kr_official");
    expect(macMarkets.some((m) => m.platform.includes("아사모"))).toBe(true);

    // 2. Seeded ASUS ROG Ally X
    const allyX = await resolveDeviceProfile("ROG Ally X");
    expect(allyX.pipeline).toBe("seed");
    expect(allyX.profile.device.name).toBe("ASUS ROG Ally X");
    expect(isVerifiedAppleProfile(allyX.profile)).toBe(false);

    // 3. Seeded Samsung Galaxy S25 Ultra
    const s25u = await resolveDeviceProfile("갤럭시 S25 울트라");
    expect(s25u.pipeline).toBe("seed");
    expect(s25u.profile.device.name).toBe("Samsung Galaxy S25 Ultra");
    expect(isVerifiedAppleProfile(s25u.profile)).toBe(false);

    // 4. Verified catalog Lenovo ThinkPad P16v Gen 2 16기가 (instant 0.01s seed)
    const tp = await resolveDeviceProfile("ThinkPad P16v Gen 2 16기가", { forceRefresh: true });
    expect(["seed", "gemini-grounded", "gemini-openweb"]).toContain(tp.pipeline);
    expect(tp.profile.device.name).toMatch(/ThinkPad P16v Gen 2/i);
    expect(tp.profile.device.specPin?.ramGb).toBe(16);
    expect(isVerifiedAppleProfile(tp.profile)).toBe(false);
    const tpDiag = buildMemoryDiagnostic(tp.profile, 16, null);
    expect(tpDiag.fullLine).not.toContain("macOS");
    const tpMarkets = buildMarketLinksForProfile(tp.profile, tp.profile.device.name, "kr_official");
    expect(tpMarkets.some((m) => m.platform.includes("아사모"))).toBe(false);
  }, 45000);
});
