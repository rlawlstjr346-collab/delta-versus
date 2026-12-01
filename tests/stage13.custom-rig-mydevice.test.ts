import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { POST as parseMyDevicePost } from "@/app/api/parse-my-device/route";
import { tryBuildVerifiedCustomRig, tryBuildVerifiedCustomRigFromParsed } from "@/lib/customRig";
import { OS_SPEC_COMMANDS, parseMyDevice } from "@/lib/parseMyDevice";
import { resolveDeviceProfile } from "@/lib/pipeline";
import type { CompareResult, SingleResult } from "@/lib/types";

const KO_LINUX_TERMINAL = `아키텍처:                         x86_64
  CPU 오퍼레이션 모드:            32-bit, 64-bit
CPU:                              16
  코어당 스레드 수:               2
  소켓당 코어 수:                 8
  모델 이름:                      AMD Ryzen 7 7800X3D 8-Core Processor
               합계        사용       여유     공유   버퍼/캐시    가용
메모리:        31Gi       6.4Gi        18Gi       0.4Gi       6.1Gi        24Gi
GPU_SMI: NVIDIA GeForce RTX 4070 Ti, 12282 MiB
01:00.0 VGA compatible controller: NVIDIA Corporation AD104 [GeForce RTX 4070 Ti] (rev a1)`;

const KO_LINUX_GPU_ONLY = `GPU_SMI: NVIDIA GeForce RTX 4070 Ti, 12282 MiB
01:00.0 VGA compatible controller: NVIDIA Corporation AD104 [GeForce RTX 4070 Ti] (rev a1)`;

describe("13단계 정밀 수리 — 한글 Linux 파서 · Custom Rig 합성 트랙 · 즉시 착륙 & 비교 슬롯 유지", () => {
  it("Linux 원클릭 명령어가 LC_ALL=C + 클립보드 자동 복사(wl-copy/xclip/xsel)를 포함한다", () => {
    expect(OS_SPEC_COMMANDS.linux).toContain("LC_ALL=C lscpu");
    expect(OS_SPEC_COMMANDS.linux).toContain("LC_ALL=C free -h");
    expect(OS_SPEC_COMMANDS.linux).toContain("nvidia-smi --query-gpu=name,memory.total --format=csv,noheader");
    expect(OS_SPEC_COMMANDS.linux).toContain("LC_ALL=C lspci");
    expect(OS_SPEC_COMMANDS.linux).toContain("wl-copy");
    expect(OS_SPEC_COMMANDS.linux).toContain("xclip");
    expect(OS_SPEC_COMMANDS.linux).toContain("xsel");
  });

  it("한국어 lscpu(모델 이름:) + free -h(메모리:) + nvidia-smi 복합 텍스트에서 CPU·GPU·RAM 누락 없이 파싱 및 즉시 프로필 합성된다", async () => {
    const parsed = parseMyDevice(KO_LINUX_TERMINAL);
    expect(parsed.os).toBe("linux");
    expect(parsed.specs.cpu).toBe("AMD Ryzen 7 7800X3D");
    expect(parsed.specs.cpuCores).toBe(16);
    expect(parsed.specs.gpu).toBe("NVIDIA GeForce RTX 4070 Ti");
    expect(parsed.specs.ramGB).toBe(32);
    expect(parsed.displayName).toBe("AMD Ryzen 7 7800X3D + RTX 4070 Ti (32GB)");
    expect(parsed.displayName).not.toMatch(/\bPC$/);

    // GPU-only output must NEVER append artificial " PC"
    const gpuOnly = parseMyDevice(KO_LINUX_GPU_ONLY);
    expect(gpuOnly.specs.gpu).toBe("NVIDIA GeForce RTX 4070 Ti");
    expect(gpuOnly.displayName).toBe("NVIDIA GeForce RTX 4070 Ti");

    // Instant deterministic Custom Rig profile synthesis (0ms, no LLM)
    const rig = tryBuildVerifiedCustomRigFromParsed(parsed);
    expect(rig).not.toBeNull();
    expect(rig!.kind).toBe("combo");
    const items = rig!.profile.specGroups.flatMap((g) => g.items);
    expect(items.find((i) => i.key === "geekbench6_single")?.rawNumber).toBeGreaterThan(2000);
    expect(items.find((i) => i.key === "cinebench_r23_multi")?.rawNumber).toBeGreaterThan(15000);
    expect(items.find((i) => i.key === "threemark_timespy")?.rawNumber).toBe(22700);
    expect(items.find((i) => i.key === "ram_gb")?.rawNumber).toBe(32);

    // POST /api/parse-my-device returns completed SingleResult immediately
    const req = new Request("http://localhost:3005/api/parse-my-device", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: KO_LINUX_TERMINAL }),
    });
    const res = await parseMyDevicePost(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      parsed: { displayName: string };
      profile: { device: { name: string } } | null;
      singleResult: SingleResult | null;
    };
    expect(body.parsed.displayName).toBe("AMD Ryzen 7 7800X3D + RTX 4070 Ti (32GB)");
    expect(body.profile).not.toBeNull();
    expect(body.singleResult?.mode).toBe("single");
    expect(body.singleResult?.marketLinks.some((m) => m.platform.includes("아사모"))).toBe(false);
    expect(body.singleResult?.marketLinks.some((m) => m.platform === "다나와")).toBe(true);
  });

  it("'NVIDIA GeForce RTX 4070 Ti PC' 및 'Ryzen 5 7500F + RTX 4070 Ti 32GB' 조회 시 unresolved 없이 즉시 실측 스펙·벤치마크 시트를 반환한다", async () => {
    const gpuPcRes = await resolveDeviceProfile("NVIDIA GeForce RTX 4070 Ti PC", {
      skipNetwork: true,
      forceRefresh: true,
    });
    expect(gpuPcRes.pipeline).not.toBe("unresolved");
    expect(gpuPcRes.profile.device.name).toBe("NVIDIA GeForce RTX 4070 Ti");
    const gpuItems = gpuPcRes.profile.specGroups.flatMap((g) => g.items);
    expect(gpuItems.find((i) => i.key === "threemark_timespy")?.rawNumber).toBe(22700);
    expect(gpuItems.find((i) => i.key === "vram_gb")?.rawNumber).toBe(12);

    const comboRes = await resolveDeviceProfile("Ryzen 5 7500F + RTX 4070 Ti 32GB", {
      skipNetwork: true,
      forceRefresh: true,
    });
    expect(comboRes.pipeline).not.toBe("unresolved");
    const comboItems = comboRes.profile.specGroups.flatMap((g) => g.items);
    expect(comboItems.find((i) => i.key === "geekbench6_single")?.rawNumber).toBeGreaterThan(2000);
    expect(comboItems.find((i) => i.key === "threemark_timespy")?.rawNumber).toBe(22700);
    expect(comboItems.find((i) => i.key === "ram_gb")?.rawNumber).toBe(32);

    // Also test POST /api/analyze directly with "NVIDIA GeForce RTX 4070 Ti PC"
    const apiReq = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "NVIDIA GeForce RTX 4070 Ti PC" }),
    });
    const apiRes = await analyzePost(apiReq);
    expect(apiRes.status).toBe(200);
    const data = (await apiRes.json()) as SingleResult;
    expect(data.meta.pipeline).not.toEqual(["unresolved"]);
    expect(data.device.name).toBe("NVIDIA GeForce RTX 4070 Ti");
    expect(data.marketLinks.some((m) => m.platform === "다나와")).toBe(true);
    expect(data.marketLinks.some((m) => m.platform.includes("아사모"))).toBe(false);
  });

  it("내 조립 PC(슬롯 A) vs '맥북프로 m4 16GB'(슬롯 B) 1:1 비교가 에러 없이 대칭 비교표를 산출한다", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inputA: "AMD Ryzen 7 7800X3D + RTX 4070 Ti (32GB)",
        inputB: "맥북프로 m4 16GB",
      }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const cmp = (await res.json()) as CompareResult;
    expect(cmp.mode).toBe("compare");
    expect(cmp.meta.pipeline[0]).not.toBe("unresolved");
    expect(cmp.meta.pipeline[1]).not.toBe("unresolved");
    expect(cmp.a.device.name).toBe("AMD Ryzen 7 7800X3D + RTX 4070 Ti (32GB)");
    expect(cmp.b.device.name).toBe("Apple MacBook Pro 14 (M4, 2024)");
    expect(cmp.comparisonRows.length).toBeGreaterThanOrEqual(4);

    // Slot A (Custom PC) must NEVER show 아사모, Slot B (MacBook Pro) MUST show 아사모
    expect(cmp.marketLinks.a.some((m) => m.platform.includes("아사모"))).toBe(false);
    expect(cmp.marketLinks.b.some((m) => m.platform.includes("아사모"))).toBe(true);
  });

  it("미출시·가짜 부품('RTX 9090 PC', '라이젠 9999X + RTX 4070 Ti', '맥미니 m7')은 Custom Rig 트랙을 통과하지 못하고 100% unresolved 차단된다", async () => {
    for (const fake of ["RTX 9090 PC", "라이젠 9999X + RTX 4070 Ti", "맥미니 m7"]) {
      expect(tryBuildVerifiedCustomRig(fake)).toBeNull();
      const res = await resolveDeviceProfile(fake, { skipNetwork: true, forceRefresh: true });
      expect(res.pipeline, `Expected unresolved for "${fake}"`).toBe("unresolved");
      expect(res.profile.resolution?.status).not.toBe("verified_released");
    }
  });
});
