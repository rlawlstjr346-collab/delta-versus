import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import { getCached, getLruCacheSize, MAX_LRU_ENTRIES, setCached } from "@/lib/cache";
import { buildStatusBadge, synthesizeLiveHardwareCard } from "@/lib/clientDeviceDetect";
import {
  buildAxisDomain,
  buildConstellationScene,
  normalizeAxisValue,
  profileToConstellationPeer,
  resolveAxisPresetsForDevices,
} from "@/lib/constellation";
import { resolveDeviceProfile } from "@/lib/pipeline";
import { hasForbiddenScoreField } from "@/lib/sanitize";
import type { CompareResult, ConstellationPeer } from "@/lib/types";

describe("5단계 심화 — 단품 CPU/GPU 1급 승격 · Perceptual 스케일 · 오픈월드 축 폴백 · 라이브 감지 · Workers 캐시", () => {
  it("단품 GPU 1:1 비교(RTX 4070 Super vs RTX 5070)가 실측 3DMark/GB6/VRAM/TDP + GPU 전용 별자리로 분석된다", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "RTX 4070 Super vs RTX 5070", regionSku: "kr_official" }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=3600");

    const data = (await res.json()) as CompareResult;
    expect(data.mode).toBe("compare");
    expect(data.meta.pipeline).toEqual(["seed", "seed"]);
    expect(data.a.device.name).toBe("NVIDIA GeForce RTX 4070 Super");
    expect(data.b.device.name).toBe("NVIDIA GeForce RTX 5070");
    expect(hasForbiddenScoreField(data)).toBe(false);

    // Core GPU metrics present
    const keys = new Set(data.comparisonRows.map((r) => r.key));
    expect(keys.has("threemark_timespy")).toBe(true);
    expect(keys.has("geekbench6_gpu")).toBe(true);
    expect(keys.has("vram_gb")).toBe(true);
    expect(keys.has("mem_bandwidth_gbs")).toBe(true);
    expect(keys.has("power_load_w")).toBe(true);

    // Market links include Danawa, Quasarzone, Bunjang
    const platforms = data.marketLinks.a.map((m) => m.platform);
    expect(platforms).toContain("다나와");
    expect(platforms).toContain("퀘이사존");
    expect(platforms).toContain("번개장터");

    // GPU-only constellation peers & native GPU 3-axis
    expect(data.peers?.length).toBeGreaterThanOrEqual(12);
    const peerA = profileToConstellationPeer(data.a);
    const peerB = profileToConstellationPeer(data.b);
    const preset = resolveAxisPresetsForDevices([peerA, peerB], data.peers ?? []);
    expect(preset.defaultMode).toBe("compute");
    expect(preset.compute.x).toBe("threemark_timespy");
    expect(preset.compute.y).toBe("geekbench6_gpu");
    expect(preset.compute.z).toBe("mem_bandwidth_gbs");
  });

  it("단품 CPU·GPU·SoC 비교(RTX 4060 vs RX 7800 XT / 7800X3D vs 9800X3D / 7500F vs 9600X / M4 vs M4 Pro) 모두 1급 승격된다", async () => {
    const pairs = [
      ["RTX 4060 vs RX 7800 XT", "NVIDIA GeForce RTX 4060", "AMD Radeon RX 7800 XT"],
      ["7800X3D vs 9800X3D", "AMD Ryzen 7 7800X3D", "AMD Ryzen 7 9800X3D"],
      ["7500F vs 9600X", "AMD Ryzen 5 7500F", "AMD Ryzen 5 9600X"],
      ["M4 vs M4 Pro", "Apple M4", "Apple M4 Pro"],
    ];

    for (const [query, expectedA, expectedB] of pairs) {
      const req = new Request("http://localhost:3005/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputA: query, regionSku: "kr_official" }),
      });
      const data = (await (await analyzePost(req)).json()) as CompareResult;
      expect(data.mode).toBe("compare");
      expect(data.a.device.name).toBe(expectedA);
      expect(data.b.device.name).toBe(expectedB);
      expect(data.peers?.length).toBeGreaterThanOrEqual(10);
      expect(hasForbiddenScoreField(data)).toBe(false);
    }
  });

  it("극단적 체급 편차(4x 초과: Air M1 vs Mac Studio M4 Max / RTX 5090) 시 Perceptual Spread Scaling이 뭉개짐을 해소하고 원시 수치를 보존한다", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inputA: "Apple MacBook Air 13 (M1, 2020)",
        inputB: "Apple Mac Studio (M4 Max)",
        regionSku: "kr_official",
      }),
    });
    const data = (await (await analyzePost(req)).json()) as CompareResult;
    const peerA = profileToConstellationPeer(data.a);
    const peerB = profileToConstellationPeer(data.b);
    const preset = resolveAxisPresetsForDevices([peerA, peerB], data.peers ?? []);
    const scene = buildConstellationScene("compare", peerA, peerB, data.peers ?? [], preset.compute);

    // GPU axis has > 4x spread (Air M1 32,500 vs M4 Max 185,000 + lower peers)
    expect(scene.axisZ.scaleMode).toBe("perceptual");
    expect(scene.axisZ.exponent).toBeLessThan(1);
    expect(scene.axisZ.spreadRatio).toBeGreaterThan(4);

    // Raw measurements stay 100% untouched
    const nodeA = scene.nodes.find((n) => n.role === "compareA")!;
    const nodeB = scene.nodes.find((n) => n.role === "compareB")!;
    expect(nodeA.rawZ).toBe(32500);
    expect(nodeB.rawZ).toBe(185000);
    expect(nodeB.normZ).toBeGreaterThan(nodeA.normZ);

    // Compare extreme spread with RTX 5090 (375,000) vs entry GPU (20,000) -> perceptual lifts 54.8k out of bottom 15%
    const domain = buildAxisDomain("geekbench6_gpu", [20000, 32500, 54800, 111000, 185000, 375000]);
    expect(domain.scaleMode).toBe("perceptual");
    const linearNorm54k = normalizeAxisValue(54800, domain.min, domain.max, false, 1);
    const perceptualNorm54k = normalizeAxisValue(54800, domain.min, domain.max, false, domain.exponent);
    expect(linearNorm54k).toBeLessThan(16); // Linear squishes M4 into bottom 15%
    expect(perceptualNorm54k).toBeGreaterThan(24); // Perceptual spreads M4 cleanly into the cube
    // Monotonicity preserved
    expect(normalizeAxisValue(32500, domain.min, domain.max, false, domain.exponent)).toBeLessThan(perceptualNorm54k);
    expect(perceptualNorm54k).toBeLessThan(
      normalizeAxisValue(185000, domain.min, domain.max, false, domain.exponent)
    );
  });

  it("오픈월드 미등록 기기에 Cinebench가 null이어도 확보된 유효 수치 3축으로 자동 폴백하여 허수 0/50% 위치를 차단한다", () => {
    const partialOpenWorldDevice: ConstellationPeer = {
      id: "mystery-laptop-2026",
      name: "Mystery Ultrabook X2026",
      shortLabel: "Mystery X2026",
      brand: "Mystery",
      category: "laptop",
      categoryLabel: "노트북",
      releaseDate: "2026-01",
      chipset: "Custom ARM SoC",
      priceText: null,
      priceKrw: null,
      // Missing cinebench_r23_multi AND missing geekbench6_gpu -> only GB6 single/multi + ram_gb + weight_g
      metrics: {
        geekbench6_single: 2950,
        geekbench6_multi: 13200,
        ram_gb: 24,
        weight_g: 1180,
      },
      metricDisplay: {
        geekbench6_single: "2,950 pts",
        geekbench6_multi: "13,200 pts",
        ram_gb: "24GB",
        weight_g: "1.18kg",
      },
    };

    const preset = resolveAxisPresetsForDevices([partialOpenWorldDevice], []);
    const chosen = preset.defaultMode === "compute" ? preset.compute : preset.physical;
    const axisKeys = [chosen.x, chosen.y, chosen.z];

    // All 3 chosen axes must be distinct and backed by genuine numbers on the open-world device
    expect(new Set(axisKeys).size).toBe(3);
    for (const k of axisKeys) {
      expect(typeof partialOpenWorldDevice.metrics[k]).toBe("number");
    }

    const scene = buildConstellationScene("single", partialOpenWorldDevice, null, [], chosen);
    const plotted = scene.nodes.find((n) => n.role === "primary")!;
    expect(plotted.partial).toBe(false);
    expect(plotted.rawX).not.toBeNull();
    expect(plotted.rawY).not.toBeNull();
    expect(plotted.rawZ).not.toBeNull();
  });

  it("2025~2026 한국 다빈도 검색 기기 16종이 시드 1계층에서 실측 제원으로 즉시 조회된다", async () => {
    const queries = [
      "Galaxy S25",
      "Galaxy S25 Edge",
      "Galaxy S25 Ultra",
      "iPhone 16",
      "iPhone 16e",
      "iPhone 16 Pro Max",
      "iPad Air M3",
      "iPad mini 7",
      "MacBook Pro 16 M4 Max",
      "LG 그램 프로",
      "갤럭시북5 프로",
      "Sony WF-1000XM5",
      "Bose QC Ultra",
      "Ricoh GR IIIx",
      "DJI Osmo Pocket 3",
      "Nintendo Switch 2",
    ];

    for (const q of queries) {
      const res = await resolveDeviceProfile(q, { skipNetwork: true, forceRefresh: true });
      expect(res.pipeline).toBe("seed");
      expect(hasForbiddenScoreField(res.profile)).toBe(false);
      const numericCount = res.profile.specGroups
        .flatMap((g) => g.items)
        .filter((it) => it.rawNumber !== null).length;
      expect(numericCount).toBeGreaterThanOrEqual(4);
    }
  });

  it("추정 0% 원칙: 마스킹 GPU('GTX 980, or similar' 등) 및 12T 스레드만으로 임의 CPU(7500F 등) 추측 합성을 절대 생성하지 않는다", () => {
    // 1. Firefox/Zen masked GPU + 12 threads -> MUST return null (zero fake GPU, zero 7500F guessing)
    const maskedCases = [
      "NVIDIA GeForce GTX 980, or similar",
      "AMD Radeon RX 5700, or similar",
      "Intel(R) HD Graphics 400, or similar",
      "Apple GPU",
      "Google SwiftShader",
    ];
    for (const maskedGpu of maskedCases) {
      const card = synthesizeLiveHardwareCard({
        os: "linux",
        gpu: maskedGpu,
        uaModel: null,
        cores: 12,
        memoryGb: 32,
      });
      expect(card).toBeNull();
    }

    // 2. Thread-only (12T / 16T / 24T) with no GPU -> MUST return null (never guess 7500F / 7800X3D)
    for (const cores of [8, 12, 16, 24]) {
      const card = synthesizeLiveHardwareCard({
        os: "windows",
        gpu: null,
        uaModel: null,
        cores,
        memoryGb: 16,
      });
      expect(card).toBeNull();
    }

    // 3. Honest status badge when GPU is masked (never leaks "GTX 980")
    const badge = buildStatusBadge("linux", null, true);
    expect(badge).toContain("LINUX");
    expect(badge).toContain("GPU 모델 숨김");
    expect(badge).not.toContain("GTX 980");

    // 4. Unmasked concrete GPU (Chrome/Edge RTX 4070 Ti + 12T) -> GPU-only auxiliary chip ONLY (zero CPU guessing!)
    const rtxCard = synthesizeLiveHardwareCard({
      os: "windows",
      gpu: "NVIDIA GeForce RTX 4070 Ti",
      uaModel: null,
      cores: 12,
      memoryGb: 16,
    });
    expect(rtxCard).not.toBeNull();
    expect(rtxCard?.kind).toBe("webgl_gpu_only");
    expect(rtxCard?.query).toBe("NVIDIA GeForce RTX 4070 Ti");
    expect(rtxCard?.title).toContain("RTX 4070 Ti");
    expect(rtxCard?.title).not.toContain("7500F");
    expect(rtxCard?.query).not.toContain("7500F");

    // 5. Android UA-CH exact model code -> direct launch allowed
    const androidCard = synthesizeLiveHardwareCard({
      os: "android",
      gpu: null,
      uaModel: "SM-S938N",
      cores: 8,
      memoryGb: 12,
    });
    expect(androidCard?.kind).toBe("android_uach");
    expect(androidCard?.query).toBe("Samsung Galaxy S25 Ultra");
  });

  it("워커 안전 메모리 LRU 캐시는 최대 250건 상한을 지키며 forceRefresh 시 no-store 헤더를 반환한다", async () => {
    for (let i = 0; i < MAX_LRU_ENTRIES + 35; i++) {
      setCached(`lru-test-${i}`, { i }, 60_000);
    }
    expect(getLruCacheSize()).toBeLessThanOrEqual(MAX_LRU_ENTRIES);
    expect(getCached<{ i: number }>(`lru-test-${MAX_LRU_ENTRIES + 34}`)?.i).toBe(MAX_LRU_ENTRIES + 34);

    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "RTX 5070", forceRefresh: true }),
    });
    const res = await analyzePost(req);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});
