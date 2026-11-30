import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { getAutocompleteCatalog, searchAutocompleteDevices } from "@/lib/autocomplete";
import {
  buildConstellationScene,
  profileToConstellationPeer,
  resolveAxisPresetsForDevices,
} from "@/lib/constellation";
import { FORBIDDEN_UI_TERMS } from "@/lib/plainExperience";
import { SHOWCASE_CARDS } from "@/lib/showcase";
import { applySkuToProfile, buildOptionMarketLinks, getVariantConfig } from "@/lib/variants";
import type { CompareResult, SingleResult } from "@/lib/types";

describe("8단계 Apple 공식 비교 시트 1:1 이식 — 5대 성능 기기군 · UMPC 시드 · 순백 단일 시트 검증", () => {
  it("자동완성 카탈로그와 인기 비교에서 헤드폰·악기·카메라 등 비성능 기기가 0건이다", () => {
    const catalog = getAutocompleteCatalog();
    const blockedPattern =
      /WH-1000XM|WF-1000XM|AirPods|Bose QuietComfort|HD 600|MPC|SP-404|OP-XY|Contax|Ricoh|a7C|Fujifilm|Osmo/i;

    for (const item of catalog) {
      expect(blockedPattern.test(item.name), `Blocked non-compute item in autocomplete: ${item.name}`).toBe(false);
    }

    for (const q of ["xm5", "xm6", "airpods", "akai mpc", "sp-404", "contax", "ricoh", "fujifilm", "osmo"]) {
      const hits = searchAutocompleteDevices(q);
      expect(hits.length, `Expected 0 autocomplete hits for non-compute query "${q}"`).toBe(0);
    }

    for (const card of SHOWCASE_CARDS) {
      expect(blockedPattern.test(card.title)).toBe(false);
      expect(blockedPattern.test(card.inputA)).toBe(false);
      expect(blockedPattern.test(card.inputB)).toBe(false);
    }
  });

  it("UMPC 7종(Steam Deck OLED / ROG Ally X / ROG Ally / Legion Go / Legion Go S / MSI Claw 8 AI+ / GPD WIN Mini HX 370)이 실측 시드로 착지하고 3D·옵션이 완비된다", async () => {
    const queries = [
      "스팀덱 OLED",
      "로갈리 X",
      "ASUS ROG Ally",
      "레노버 리전 고",
      "리전 고 S",
      "MSI 클로 8",
      "GPD 윈미니",
    ];

    for (const q of queries) {
      const req = new Request("http://localhost:3005/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputA: q }),
      });
      const res = await analyzePost(req);
      expect(res.status).toBe(200);
      const data = (await res.json()) as SingleResult;
      expect(data.device.category).toBe("umpc");
      expect(data.meta.pipeline).toEqual(["seed"]);

      const variant = getVariantConfig(data.device.name);
      expect(variant, `Missing variant config for ${data.device.name}`).not.toBeNull();
      expect(variant!.skuOptions.length).toBeGreaterThanOrEqual(1);

      const peer = profileToConstellationPeer(data);
      const preset = resolveAxisPresetsForDevices([peer], data.peers ?? []);
      const scene = buildConstellationScene("single", peer, null, data.peers ?? [], preset.compute);
      expect(scene.nodes.length).toBeGreaterThanOrEqual(5);
    }
  });

  it("ROG Ally X vs Steam Deck OLED 비교 시 벤치마크 3축·옵션 연동 장터 URL이 정상 생성된다", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "ROG Ally X", inputB: "Steam Deck OLED" }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as CompareResult;
    expect(data.mode).toBe("compare");
    expect(data.a.device.name).toBe("ASUS ROG Ally X");
    expect(data.b.device.name).toBe("Valve Steam Deck OLED");

    const cfgA = getVariantConfig(data.a.device.name)!;
    const sku2tb = cfgA.skuOptions.find((o) => o.id === "24g-2t")!;
    expect(sku2tb).toBeDefined();

    const updatedA = applySkuToProfile(data.a, sku2tb);
    const links = buildOptionMarketLinks([], updatedA.device.name, updatedA.device.category, "kr_official", sku2tb);
    expect(links.some((l) => l.platform === "KREAM")).toBe(true);
    expect(links.some((l) => l.platform === "다나와")).toBe(true);
    expect(decodeURIComponent(links.find((l) => l.platform === "다나와")!.url)).toContain("2TB");
  });

  it("ResultView에 유튜브 섹션·6칸 체감 줄글·노란 경고 상자·개발자 금지어가 0건이다", () => {
    const root = process.cwd();
    const rv = fs.readFileSync(path.join(root, "components/ResultView.tsx"), "utf8");
    expect(rv).not.toContain("VideoPanel");
    expect(rv).not.toContain("buildExperienceItems");
    expect(rv).not.toContain("항목별 실생활 체감 비교");
    expect(rv).not.toContain("구매 전 꼭 확인할 점");
    expect(rv).not.toContain("한 줄 결론");

    const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
    expect(css).toContain("--bg-canvas: #ffffff");

    for (const rel of [
      "components/WorkbenchClient.tsx",
      "components/ResultView.tsx",
      "components/WhiteBenchmarkCube.tsx",
      "components/MyDeviceModal.tsx",
      "components/DeviceSearchInput.tsx",
    ]) {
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
