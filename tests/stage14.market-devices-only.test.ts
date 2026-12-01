import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { createPinnedMarketDevice, PINNED_DEVICE_STORAGE_KEY } from "@/lib/pinnedDevice";
import { resolveDeviceProfile } from "@/lib/pipeline";
import { buildRefurbishedGuide } from "@/lib/refurbished";
import type { SingleResult } from "@/lib/types";

describe("14단계 프로덕트 순도 마감 — 100% 정식 출시 시장 기기 전용 · 비표준 조립 PC 단품 안내 · 오차 0% 내 기준 기기 고정", () => {
  it("터미널 사양 파서·모달·조립 PC 합성 파일과 UI 흔적이 코드베이스에서 완전히 제거되었다", () => {
    const root = process.cwd();
    const removedFiles = [
      "components/MyDeviceModal.tsx",
      "app/api/parse-my-device/route.ts",
      "lib/parseMyDevice.ts",
      "lib/customRig.ts",
      "tests/parseMyDevice.test.ts",
      "tests/stage13.custom-rig-mydevice.test.ts",
    ];
    for (const rel of removedFiles) {
      expect(fs.existsSync(path.join(root, rel)), `${rel} must be deleted`).toBe(false);
    }

    const wb = fs.readFileSync(path.join(root, "components/WorkbenchClient.tsx"), "utf8");
    expect(wb).not.toContain("MyDeviceModal");
    expect(wb).not.toContain("내 기기 스펙 검증");
    expect(wb).not.toContain("parseMyDevice");
    expect(wb).toContain("pinned-header-capsule");
    expect(wb).toContain("header-quick-compare-btn");
  });

  it("정식 출시 완제품 및 리테일 단품 GPU('맥북프로 m4', 'ThinkPad P16v Gen 2 16기가', 'RTX 4070 Ti', 'ROG Ally X')가 100% 정상 분석된다", async () => {
    const mbp = await resolveDeviceProfile("맥북프로 m4");
    expect(mbp.pipeline).toBe("seed");
    expect(mbp.profile.device.name).toBe("Apple MacBook Pro 14 (M4, 2024)");

    const rtx = await resolveDeviceProfile("RTX 4070 Ti");
    expect(rtx.pipeline).toBe("seed");
    expect(rtx.profile.device.name).toBe("NVIDIA GeForce RTX 4070 Ti");
    const rtxItems = rtx.profile.specGroups.flatMap((g) => g.items);
    expect(rtxItems.find((i) => i.key === "threemark_timespy")?.rawNumber).toBe(22700);
    expect(rtxItems.find((i) => i.key === "vram_gb")?.rawNumber).toBe(12);

    const ally = await resolveDeviceProfile("ROG Ally X");
    expect(ally.pipeline).toBe("seed");
    expect(ally.profile.device.name).toBe("ASUS ROG Ally X");

    const tp = await resolveDeviceProfile("ThinkPad P16v Gen 2 16기가");
    expect(["gemini-grounded", "gemini-openweb", "seed"]).toContain(tp.pipeline);
    expect(tp.profile.device.name).toMatch(/ThinkPad P16v Gen 2/i);
    expect(tp.profile.device.specPin?.ramGb).toBe(16);
  }, 45000);

  it("비표준 조립 PC('RTX 4070 Ti PC', '7800X3D 조립컴') 및 미출시 기기('맥미니 m7')는 unresolved로 차단되고 정식 리테일 단품/라인업 추천 알약을 제공한다", async () => {
    // 1. "RTX 4070 Ti PC" -> unresolved + recommends real retail "NVIDIA GeForce RTX 4070 Ti" + official prebuilts
    const reqPc = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "RTX 4070 Ti PC" }),
    });
    const resPc = await analyzePost(reqPc);
    expect(resPc.status).toBe(200);
    expect(resPc.headers.get("Cache-Control")).toContain("no-store");
    const dataPc = (await resPc.json()) as SingleResult;
    expect(dataPc.meta.pipeline).toEqual(["unresolved"]);
    expect(dataPc.marketLinks).toEqual([]);
    const pcSuggestions = dataPc.resolution?.suggestions.map((s) => s.name) ?? [];
    expect(pcSuggestions).toContain("NVIDIA GeForce RTX 4070 Ti");
    expect(pcSuggestions.some((n) => /Mac Studio|Mac mini|MacBook Pro|ThinkPad/i.test(n))).toBe(true);

    // 2. "7800X3D 조립컴" -> unresolved + recommends real retail "AMD Ryzen 7 7800X3D"
    const resCpuPc = await resolveDeviceProfile("7800X3D 조립컴", { skipNetwork: true, forceRefresh: true });
    expect(resCpuPc.pipeline).toBe("unresolved");
    const cpuPcSuggestions = resCpuPc.profile.resolution?.suggestions.map((s) => s.name) ?? [];
    expect(cpuPcSuggestions).toContain("AMD Ryzen 7 7800X3D");

    // 3. "맥미니 m7" -> still 100% unresolved + recommends Mac mini M4 lineup
    const resM7 = await resolveDeviceProfile("맥미니 m7", { skipNetwork: true, forceRefresh: true });
    expect(resM7.pipeline).toBe("unresolved");
    const m7Suggestions = resM7.profile.resolution?.suggestions.map((s) => s.name) ?? [];
    expect(m7Suggestions).toContain("Apple Mac mini (M4, 2024)");
  });

  it("정식 기기('맥북 에어 M1')를 내 기준 기기로 고정하면 타 기기('맥북프로 M4') 조회 시 오차 0% 기변 추가금을 정확히 산출한다", async () => {
    expect(PINNED_DEVICE_STORAGE_KEY).toBe("delta:pinned-market-device:v1");

    const airM1 = (await resolveDeviceProfile("맥북 에어 M1")).profile;
    const mbpM4 = (await resolveDeviceProfile("맥북프로 M4")).profile;

    const airRefurb = buildRefurbishedGuide(airM1, null);
    const gradeA = airRefurb.grades.find((g) => g.grade === "A급")!;
    const expectedAirUsed = Math.round((gradeA.minManwon + gradeA.maxManwon) / 2);

    const pinned = createPinnedMarketDevice(airM1, airRefurb, "M1 · 8GB RAM");
    expect(pinned.name).toBe("Apple MacBook Air 13 (M1, 2020)");
    expect(pinned.usedManwon).toBe(expectedAirUsed);

    // Viewing the same pinned device suppresses self-trade-in
    const selfGuide = buildRefurbishedGuide(airM1, pinned);
    expect(selfGuide.tradeIn).toBeNull();

    // Viewing MacBook Pro M4 computes exact A-grade target minus exact A-grade pinned device
    const targetGuide = buildRefurbishedGuide(mbpM4, pinned);
    expect(targetGuide.tradeIn).not.toBeNull();
    const targetGradeA = targetGuide.grades.find((g) => g.grade === "A급")!;
    const expectedTargetUsed = Math.round((targetGradeA.minManwon + targetGradeA.maxManwon) / 2);
    expect(targetGuide.tradeIn!.myDeviceName).toBe("Apple MacBook Air 13 (M1, 2020)");
    expect(targetGuide.tradeIn!.myUsedManwon).toBe(expectedAirUsed);
    expect(targetGuide.tradeIn!.targetUsedManwon).toBe(expectedTargetUsed);
    expect(targetGuide.tradeIn!.deltaManwon).toBe(expectedTargetUsed - expectedAirUsed);
    expect(targetGuide.tradeIn!.deltaManwon).toBeGreaterThan(0);
    expect(targetGuide.tradeIn!.deltaText).toContain("+");
  });
});
