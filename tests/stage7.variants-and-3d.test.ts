import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import {
  buildConstellationScene,
  profileToConstellationPeer,
  resolveAxisPresetsForDevices,
} from "@/lib/constellation";
import {
  buildBigNumberCards,
  buildExperienceItems,
  FORBIDDEN_UI_TERMS,
} from "@/lib/plainExperience";
import { resolveDeviceProfile } from "@/lib/pipeline";
import {
  applySkuToProfile,
  buildOptionMarketLinks,
  getVariantConfig,
} from "@/lib/variants";
import type { CompareResult, SingleResult } from "@/lib/types";

describe("7단계 업그레이드 — 포괄 검색 100% 착지 · 칩/RAM 옵션 연동 · 화이트 3D 좌표계", () => {
  it("포괄 제품군 검색 11종('맥북프로 m4', '아이패드 에어', '샤오신패드 프로', '갤럭시탭 s10', 'rtx 5070' 등)이 빈 카드 0건으로 착지하고 3D·체감 지표를 생성한다", async () => {
    const broadQueries = [
      "맥북프로 m4",
      "맥북에어 m4",
      "아이패드 프로 m4",
      "아이패드 에어",
      "갤럭시 s25",
      "아이폰 16",
      "아이폰 16 프로",
      "샤오신패드 프로",
      "갤럭시탭 s10",
      "rtx 5070",
      "rtx 4070",
    ];

    for (const q of broadQueries) {
      const req = new Request("http://localhost:3005/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputA: q }),
      });
      const res = await analyzePost(req);
      expect(res.status).toBe(200);
      const data = (await res.json()) as SingleResult;
      expect(data.mode).toBe("single");
      expect(data.meta.pipeline).toEqual(["seed"]);

      const bigCards = buildBigNumberCards(data);
      const expItems = buildExperienceItems(data);
      expect(bigCards.length, `empty big cards for ${q}`).toBeGreaterThanOrEqual(3);
      expect(expItems.length, `empty experience cards for ${q}`).toBeGreaterThanOrEqual(3);

      const peer = profileToConstellationPeer(data);
      const preset = resolveAxisPresetsForDevices([peer], data.peers ?? []);
      const scene = buildConstellationScene(
        "single",
        peer,
        null,
        data.peers ?? [],
        preset.defaultMode === "compute" ? preset.compute : preset.physical
      );
      expect(scene.nodes.length).toBeGreaterThanOrEqual(6);
    }
  });

  it("맥북 에어 M1 vs 맥북프로 m4 비교 시 A/B 옵션 트림과 화이트 3D 델타 벡터가 정상 산출된다", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "맥북 에어 M1", inputB: "맥북프로 m4" }),
    });
    const data = (await (await analyzePost(req)).json()) as CompareResult;
    expect(data.mode).toBe("compare");
    expect(data.a.device.name).toBe("Apple MacBook Air 13 (M1, 2020)");
    expect(data.b.device.name).toBe("Apple MacBook Pro 14 (M4, 2024)");

    const variantA = getVariantConfig(data.a.device.name);
    const variantB = getVariantConfig(data.b.device.name);
    expect(variantA?.skuOptions.length).toBeGreaterThanOrEqual(2);
    expect(variantB?.modelTrims.map((t) => t.label)).toEqual([
      "14형 · M4",
      "14형 · M4 Pro",
      "16형 · M4 Pro",
      "16형 · M4 Max",
    ]);
    expect(variantB?.skuOptions.length).toBeGreaterThanOrEqual(3);

    const peerA = profileToConstellationPeer(data.a);
    const peerB = profileToConstellationPeer(data.b);
    const preset = resolveAxisPresetsForDevices([peerA, peerB], data.peers ?? []);
    const scene = buildConstellationScene("compare", peerA, peerB, data.peers ?? [], preset.compute);
    expect(scene.deltaSummary).toBeTruthy();
    expect(scene.nodes.some((n) => n.role === "compareA")).toBe(true);
    expect(scene.nodes.some((n) => n.role === "compareB")).toBe(true);
  });

  it("RAM·용량 옵션 전환(16GB→24GB) 시 프로필 메모리 스펙·가격대·장터 검색 URL(KREAM/다나와/번개장터/아사모)이 실시간 연동된다", async () => {
    const resolved = await resolveDeviceProfile("맥북프로 m4", { skipNetwork: true });
    const config = getVariantConfig(resolved.profile.device.name)!;
    expect(config).not.toBeNull();

    const opt24 = config.skuOptions.find((o) => o.id === "24g-512g")!;
    expect(opt24).toBeDefined();

    const updated = applySkuToProfile(resolved.profile, opt24);
    const ramSpec = updated.specGroups.flatMap((g) => g.items).find((i) => i.key === "ram_gb");
    expect(ramSpec?.rawNumber).toBe(24);
    // Stage 15: estimated price bands are strictly omitted (actual prices linked via real marketplaces)
    expect(updated.device.priceBands).toEqual([]);

    const links = buildOptionMarketLinks([], updated.device.name, updated.device.category, "kr_official", opt24);
    const platforms = links.map((l) => l.platform);
    expect(platforms).toContain("KREAM");
    expect(platforms).toContain("다나와");
    expect(platforms).toContain("번개장터");
    expect(platforms).toContain("당근");
    expect(platforms.some((p) => p.includes("아사모"))).toBe(true);

    const kreamLink = links.find((l) => l.platform === "KREAM")!;
    expect(decodeURIComponent(kreamLink.url)).toContain("24GB");
  });

  it("신규 7단계 컴포넌트에 개발자 금지어 및 자기언급 문구('KREAM 포트폴리오')가 0건이다", () => {
    const root = process.cwd();
    const files = [
      "components/WhiteBenchmarkCube.tsx",
      "components/ResultView.tsx",
      "components/DeviceSearchInput.tsx",
      "lib/variants.ts",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(root, rel), "utf8");
      expect(content).not.toContain("포트폴리오");
      for (const term of FORBIDDEN_UI_TERMS) {
        expect(
          content.toLowerCase().includes(term.toLowerCase()),
          `Forbidden UI term "${term}" found in ${rel}`
        ).toBe(false);
      }
    }
  });
});
