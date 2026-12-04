import { afterEach, describe, expect, it, vi } from "vitest";
import { commonRows, sheetMetrics } from "@/lib/compare";
import { compareMetrics, metricsOf, pickAxes, resolve } from "@/lib/derive";
import {
  MAC_PILLS,
  MY_QUERY,
  PC_BASELINES,
  PHONE_PILLS,
  LINUX_SPEC_COMMAND,
  appleChipOf,
  applePreset,
  asMyDevice,
  bestChipMatch,
  buildMyDeviceSpec,
  cleanWebglRenderer,
  detectClient,
  extractCpuModel,
  isModelPreset,
  looksLikeSystemInfo,
  lspciGpu,
  myClassOf,
  parseSystemInfo,
  rankChips,
  type ChipItem,
} from "@/lib/my-device";
import { chipKey } from "@/lib/normalize";
import { buildRefurbSpec, findRefurbDevice, relatedRefurb } from "@/lib/refurb";

const chip = (part: "cpu" | "gpu", name: string, key: string, benches: Array<[string, number]>, kind: "integrated" | "discrete" = "integrated"): ChipItem => ({
  id: `d1-${part}-${key}`,
  chipKey: key,
  part,
  name,
  kind,
  benchmarks: benches.map(([k, v]) => ({ key: k as "gb6Single", name: k, value: v, url: "https://browser.geekbench.com/processor-benchmarks" })),
  sourceUrl: "https://browser.geekbench.com/processor-benchmarks",
  sourceName: "Geekbench 6",
});

describe("Windows 「시스템 › 정보」 복붙 파서", () => {
  it("한글 윈도우 11 사양 복사 텍스트", () => {
    const ko = `장치 사양
디바이스 이름\tDESKTOP-7Q2K
프로세서\t12th Gen Intel(R) Core(TM) i5-12400F   2.50 GHz
설치된 RAM\t16.0GB(15.8GB 사용 가능)
장치 ID\tABCD-1234
시스템 종류\t64비트 운영 체제, x64 기반 프로세서`;
    expect(looksLikeSystemInfo(ko)).toBe(true);
    expect(parseSystemInfo(ko)).toEqual({ cpu: "Intel Core i5-12400F", ramGb: 16 });
  });

  it("영문 윈도우 사양 복사 텍스트 (AMD · Intel H · Core Ultra)", () => {
    const en = `Device name\tLAPTOP-01
Processor\tAMD Ryzen 7 7840HS w/ Radeon 780M Graphics      3.80 GHz
Installed RAM\t32.0 GB (31.3 GB usable)
System type\t64-bit operating system, x64-based processor`;
    expect(parseSystemInfo(en)).toEqual({ cpu: "AMD Ryzen 7 7840HS", ramGb: 32 });
    expect(parseSystemInfo("Processor\t13th Gen Intel(R) Core(TM) i7-13700H   2.40 GHz\nInstalled RAM\t16.0 GB").cpu).toBe("Intel Core i7-13700H");
    expect(parseSystemInfo("프로세서\tIntel(R) Core(TM) Ultra 7 155H   1.40 GHz\n설치된 RAM\t32.0GB").cpu).toBe("Intel Core Ultra 7 155H");
  });

  it("리눅스 시스템 정보 · 단일 줄 CPU 이름", () => {
    expect(parseSystemInfo("Model name:            AMD Ryzen 5 5600X 6-Core Processor\nMemory: 31.3 GiB").cpu).toBe("AMD Ryzen 5 5600X");
    expect(extractCpuModel("Intel(R) Core(TM) i7-8550U CPU @ 1.80GHz")).toBe("Intel Core i7-8550U");
    expect(extractCpuModel("AMD Ryzen AI 9 HX 370 w/ Radeon 890M")).toBe("AMD Ryzen AI 9 HX 370");
    expect(extractCpuModel("AMD Ryzen 7 PRO 7840U")).toBe("AMD Ryzen 7 PRO 7840U");
    expect(looksLikeSystemInfo("i5-12400F")).toBe(false);
  });
});

describe("Windows 그래픽 카드 줄 · macOS · Linux 복붙 파서", () => {
  it("Windows 장치 사양의 그래픽 카드 줄 (용량 꼬리표 제거)", () => {
    const ko = "디바이스 이름\tPC\n프로세서\t13th Gen Intel(R) Core(TM) i7-13700H   2.40 GHz\n설치된 RAM\t32.0GB(31.7GB 사용 가능)\n그래픽 카드\tNVIDIA GeForce RTX 4060 Laptop GPU (8 GB)";
    expect(parseSystemInfo(ko)).toEqual({ cpu: "Intel Core i7-13700H", ramGb: 32, gpu: "NVIDIA GeForce RTX 4060" });
    expect(parseSystemInfo("Processor\tAMD Ryzen 5 7600 6-Core Processor 3.80 GHz\nInstalled RAM\t32.0 GB\nGraphics\tAMD Radeon RX 7800 XT (16 GB)")).toEqual({ cpu: "AMD Ryzen 5 7600", ramGb: 32, gpu: "AMD Radeon RX 7800 XT" });
  });

  it("macOS 「이 Mac에 관하여」 한글/영문 — 칩·메모리", () => {
    expect(parseSystemInfo("칩\tApple M4\n메모리\t16GB\n일련 번호\tXYZ\nmacOS\tSequoia 15.1")).toEqual({ appleChip: "M4", cpu: "Apple M4", ramGb: 16 });
    expect(parseSystemInfo("Chip Apple M3 Pro\nMemory 18 GB\nSerial number ABC")).toEqual({ appleChip: "M3 Pro", cpu: "Apple M3 Pro", ramGb: 18 });
    expect(looksLikeSystemInfo("칩 Apple M4")).toBe(true);
  });

  it("macOS 시스템 리포트 — 칩·총 코어 개수로 정확한 구성 키", () => {
    const en = "Hardware Overview:\n  Model Name: MacBook Pro\n  Chip: Apple M3 Pro\n  Total Number of Cores: 12 (6 performance and 6 efficiency)\n  Memory: 18 GB";
    expect(parseSystemInfo(en)).toEqual({ appleChip: "M3 Pro", cpu: "Apple M3 Pro", cpuCores: 12, ramGb: 18 });
    const ko = "하드웨어 개요:\n  모델 이름: MacBook Pro\n  칩: Apple M4 Pro\n  총 코어 개수: 14(10 성능 및 4 효율)\n  메모리: 24GB";
    expect(parseSystemInfo(ko)).toEqual({ appleChip: "M4 Pro", cpu: "Apple M4 Pro", cpuCores: 14, ramGb: 24 });
    expect(applePreset("M3 Pro", 12)?.keys).toEqual(["cpu:m3pro12", "gpu:m3pro14"]);
    expect(applePreset("M4 Pro", 14)?.keys).toEqual(["cpu:m4pro14", "gpu:m4pro16"]);
    expect(applePreset("M4 Pro", 99)?.keys).toEqual(["cpu:m4pro12", "gpu:m4pro16"]);
  });

  it("인텔 Mac — 모델번호가 없으면 칩을 추정하지 않고 검색 힌트만, 그래픽은 외장 우선", () => {
    const t = "프로세서\t2.6 GHz 6코어 Intel Core i7\n그래픽\tAMD Radeon Pro 5300M 4 GB, Intel UHD Graphics 630 1536 MB\n메모리\t16GB 2667 MHz DDR4";
    expect(parseSystemInfo(t)).toEqual({ cpuHint: "Intel Core i7", ramGb: 16, gpu: "AMD Radeon Pro 5300M" });
    expect(extractCpuModel("2.6 GHz 6-Core Intel Core i7")).toBeUndefined();
  });

  it("Linux lscpu + lspci + free (한/영 · 하이브리드 그래픽 · AMD 슬래시 표기)", () => {
    expect(parseSystemInfo("Model name:                           AMD Ryzen 7 5800X 8-Core Processor\n01:00.0 VGA compatible controller: NVIDIA Corporation GA104 [GeForce RTX 3070] (rev a1)\nRAM: 31Gi")).toEqual({ cpu: "AMD Ryzen 7 5800X", ramGb: 31, gpu: "NVIDIA GeForce RTX 3070" });
    expect(
      parseSystemInfo(
        "모델 이름:                            12th Gen Intel(R) Core(TM) i7-12700H\n00:02.0 VGA compatible controller: Intel Corporation Alder Lake-P GT2 [Iris Xe Graphics] (rev 0c)\n01:00.0 3D controller: NVIDIA Corporation GA107M [GeForce RTX 3050 Mobile] (rev a1)\nRAM: 15Gi",
      ),
    ).toEqual({ cpu: "Intel Core i7-12700H", ramGb: 15, gpu: "NVIDIA GeForce RTX 3050" });
    expect(lspciGpu("0b:00.0 VGA compatible controller: Advanced Micro Devices, Inc. [AMD/ATI] Navi 22 [Radeon RX 6700/6700 XT/6750 XT / 6800M/6850M XT] (rev c1)")).toBe("AMD Radeon RX 6700");
    expect(lspciGpu("00:02.0 VGA compatible controller: Intel Corporation Alder Lake-P GT2 [Iris Xe Graphics] (rev 0c)")).toBe("Intel Iris Xe Graphics");
    expect(lspciGpu("05:00.0 VGA compatible controller: Advanced Micro Devices, Inc. [AMD/ATI] Phoenix1 (rev c4)")).toBeUndefined();
  });

  it("Linux 원라이너는 화면 출력(tee)과 Wayland/X11 클립보드 복사를 함께 한다", () => {
    expect(LINUX_SPEC_COMMAND).toContain("tee /dev/tty");
    expect(LINUX_SPEC_COMMAND).toMatch(/wl-copy .*xclip -selection clipboard .*xsel -b/);
  });
});

describe("WebGL 렌더러 클리너 · 접속 환경 감지", () => {
  it("ANGLE · Mesa · 드라이버 껍데기 제거", () => {
    expect(cleanWebglRenderer("ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x000028E0) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("NVIDIA GeForce RTX 4060 Laptop GPU");
    expect(cleanWebglRenderer("ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("Intel Iris Xe Graphics");
    expect(cleanWebglRenderer("ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)")).toBe("Apple M2 Pro");
    expect(cleanWebglRenderer("Mesa Intel(R) UHD Graphics 620 (KBL GT2)")).toBe("Intel UHD Graphics 620");
    expect(cleanWebglRenderer("NVIDIA GeForce GTX 1660/PCIe/SSE2")).toBe("NVIDIA GeForce GTX 1660");
    expect(cleanWebglRenderer("AMD Radeon RX 6600 (radeonsi, navi23, LLVM 15.0.7, DRM 3.49, 6.1.0-13-amd64)")).toBe("AMD Radeon RX 6600");
    expect(cleanWebglRenderer("Adreno (TM) 740")).toBe("Adreno 740");
    expect(cleanWebglRenderer("Apple GPU")).toBeNull();
    expect(cleanWebglRenderer("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)")).toBeNull();
    expect(cleanWebglRenderer("")).toBeNull();
  });

  it("OS · 모바일 · Apple 칩 · 안드로이드 모델코드", () => {
    const win = detectClient({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36", hardwareConcurrency: 16, renderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)" });
    expect(win).toMatchObject({ os: "windows", mobile: false, gpuName: "NVIDIA GeForce RTX 3060", logicalCores: 16 });
    const mac = detectClient({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0", maxTouchPoints: 0, renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)" });
    expect(mac).toMatchObject({ os: "mac", appleChip: "M3 Pro" });
    const safari = detectClient({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", maxTouchPoints: 0, renderer: "Apple GPU" });
    expect(safari.os).toBe("mac");
    expect(safari.appleChip).toBeUndefined();
    const ipad = detectClient({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", maxTouchPoints: 5, renderer: "Apple GPU" });
    expect(ipad).toMatchObject({ os: "ios", mobile: true });
    const android = detectClient({ userAgent: "Mozilla/5.0 (Linux; Android 14; SM-S921N Build/UP1A.231005.007; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36" });
    expect(android).toMatchObject({ os: "android", mobile: true, androidModel: "SM-S921N" });
    const linux = detectClient({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0", renderer: "Mesa Intel(R) UHD Graphics 620 (KBL GT2)" });
    expect(linux).toMatchObject({ os: "linux", mobile: false, gpuName: "Intel UHD Graphics 620" });
    expect(appleChipOf("Apple M4 max")).toBe("M4 Max");
  });
});

describe("합성 DeviceSpec · 프리셋", () => {
  const cpu = chip("cpu", "Intel Core i5-12400F", "i512400f", [["gb6Single", 1956], ["gb6Multi", 9355]]);
  const gpu = chip("gpu", "NVIDIA GeForce RTX 3060", "rtx3060", [["gb6Gpu", 80251]], "discrete");

  it("D1 실측 칩만으로 단일 세대 스펙을 만들고, 점수 없는 칩은 거부한다", () => {
    const spec = buildMyDeviceSpec({ name: "내 컴퓨터 (i5-12400F · RTX 3060)", category: "desktop", cpu, gpu, ramGb: 16 })!;
    expect(spec.query).toBe(MY_QUERY.pc);
    expect(spec.variants).toHaveLength(1);
    expect(spec.variants[0].physical).toEqual({});
    expect(spec.variants[0].rams).toEqual([{ id: "ram-16", label: "16GB", gb: 16 }]);
    expect(spec.sources).toEqual([{ title: "Geekbench 6", url: "https://browser.geekbench.com/processor-benchmarks", kind: "benchmark" }]);
    const r = resolve(spec, {});
    expect(metricsOf(spec, r).filter((m) => m.group === "perf").map((m) => [m.id, m.value])).toEqual([
      ["gb6Single", 1956],
      ["gb6Multi", 9355],
      ["gb6Gpu", 80251],
    ]);
    expect(buildMyDeviceSpec({ name: "x", category: "laptop" })).toBeNull();
    expect(buildMyDeviceSpec({ name: "x", category: "laptop", cpu: { ...cpu, benchmarks: [] } })).toBeNull();
  });

  it("검색 결과 중 정확한 칩을 고른다", () => {
    const items = [chip("cpu", "Intel Core i5-12400", "i512400", [["gb6Single", 1]]), cpu];
    expect(bestChipMatch("Intel Core i5-12400F", items, chipKey)?.chipKey).toBe("i512400f");
    expect(bestChipMatch("NVIDIA GeForce RTX 3060 Laptop GPU", [gpu], chipKey)?.chipKey).toBe("rtx3060");
    const g = (k: string) => chip("gpu", k, k, [["gb6Gpu", 1]]);
    expect(rankChips("RTX 4060", [g("rtx4060ti16g"), g("rtx4060ti"), g("rtx4060")], chipKey).map((x) => x.chipKey)[0]).toBe("rtx4060");
    const numeric = buildMyDeviceSpec({ name: "x", category: "laptop", cpu: { ...cpu, detail: "12" } })!;
    expect(numeric.variants[0].cpus[0].detail).toBe("12코어");
  });

  it("대표 기준점·Mac·폰 알약이 모두 D1 키 또는 리퍼 카탈로그 모델을 가리킨다", () => {
    expect(PC_BASELINES.map((p) => p.label)).toEqual(["구형 인텔 사무용 노트북", "3~4년 전 경량 노트북", "맥북 M1 기본형", "보급형 게이밍 PC"]);
    for (const p of [...PC_BASELINES, ...MAC_PILLS]) expect(p.keys.every((k) => /^(cpu|gpu):[a-z0-9]+(@metal)?$/.test(k))).toBe(true);
    expect(MAC_PILLS.map((p) => p.label)).toEqual(["M1", "M1 Pro", "M2", "M2 Pro", "M3", "M3 Pro", "M4", "M4 Pro"]);
    for (const p of PHONE_PILLS) {
      if (isModelPreset(p)) expect([p.query, findRefurbDevice(p.query)?.category]).toEqual([p.query, "phone"]);
    }
    expect(myClassOf("laptop")).toBe("pc");
    expect(myClassOf("tablet")).toBe("mobile");
    expect(myClassOf("audio")).toBeNull();
  });

  it("리퍼 카탈로그 기기를 내 기기로 저장할 때 표식·토큰을 붙인다", () => {
    const s = asMyDevice(buildRefurbSpec(findRefurbDevice("아이폰 15")!), "mobile");
    expect(s.name).toBe("내 기기 (Apple iPhone 15)");
    expect(s.query).toBe(MY_QUERY.mobile);
  });
});

describe("1:1 비교 '정보 없음' 행 정리", () => {
  it("내 컴퓨터(무게·배터리 없음) vs 리퍼 매물 → 양쪽 공통 실측 지표만 남는다", () => {
    const mine = buildMyDeviceSpec({
      name: "내 컴퓨터",
      category: "desktop",
      cpu: chip("cpu", "Intel Core i5-12400F", "i512400f", [["gb6Single", 1956], ["gb6Multi", 9355]]),
      gpu: chip("gpu", "NVIDIA GeForce RTX 3060", "rtx3060", [["gb6Gpu", 80251]], "discrete"),
    })!;
    const mac = buildRefurbSpec(findRefurbDevice("맥북 프로 14 M4")!, new Map([
      ["m410|cpu", { chip_key: "m410", part: "cpu", display_name: "", cores_info: null, gb6_single: 3748, gb6_multi: 14987, gb6_opencl: null, gb6_metal: null, gb6_vulkan: null, cinebench_r23_multi: 13833, timespy_graphics: null, blender_median: null, source_url: "https://browser.geekbench.com/", source_name: "GB6" }],
      ["m410|gpu", { chip_key: "m410", part: "gpu", display_name: "", cores_info: null, gb6_single: null, gb6_multi: null, gb6_opencl: 37898, gb6_metal: null, gb6_vulkan: null, cinebench_r23_multi: null, timespy_graphics: null, blender_median: null, source_url: "https://browser.geekbench.com/", source_name: "GB6" }],
    ]));
    const ma = metricsOf(mac, resolve(mac, {}));
    const mb = metricsOf(mine, resolve(mine, {}));
    const ids = new Set([...sheetMetrics(mac.category, ma), ...sheetMetrics(mine.category, mb)].map((m) => m.id));
    const raw = compareMetrics(ma, mb).filter((r) => ids.has(r.id));
    expect(raw.some((r) => !r.a || !r.b)).toBe(true);
    const rows = commonRows(raw);
    expect(rows.map((r) => r.id)).toEqual(["gb6Single", "gb6Multi", "gb6Gpu"]);
    expect(rows.every((r) => r.a && r.b)).toBe(true);
    expect(pickAxes("perf", [ma, mb]).axes.map((a) => a.id)).toEqual(["gb6Single", "gb6Multi", "gb6Gpu"]);
  });
});

describe("리퍼 매물 비교 알약", () => {
  it("같은 군의 경쟁·전작 매물 6~10개 (자기 자신 제외)", () => {
    const mini = relatedRefurb("Apple Mac mini M4", "desktop", 8);
    expect(mini.length).toBeGreaterThanOrEqual(6);
    expect(mini.map((d) => d.id)).not.toContain("mac-mini-m4");
    // 기본형 M4 → 같은 세대 Pro 칩 맥북 프로 14 가 맨 앞, 그다음 같은 데스크톱군
    expect(mini[0].id).toBe("macbook-pro-14-m4-pro");
    expect(mini.slice(1, 3).map((d) => d.category)).toEqual(["desktop", "desktop"]);
    expect(relatedRefurb("Apple MacBook Air 13 M3", "laptop", 8)[0].id).toBe("macbook-pro-14-m3-pro");
    expect(relatedRefurb("Apple MacBook Pro 14 M4", "laptop", 8)[0].id).toBe("macbook-pro-14-m4-pro");
    // Pro 칩 기기에는 상위 승급 규칙을 적용하지 않는다
    expect(relatedRefurb("Apple MacBook Pro 14 M4 Pro", "laptop", 8).map((d) => d.id)).not.toContain("macbook-pro-14-m4-pro");
    expect(mini.every((d) => ["laptop", "desktop"].includes(d.category))).toBe(true);
    const s24 = relatedRefurb("Samsung Galaxy S24 Ultra", "phone", 8);
    expect(s24.every((d) => d.category === "phone")).toBe(true);
    expect(s24.map((d) => d.id)).toContain("galaxy-s23-ultra");
    expect(relatedRefurb("Apple iPad Pro 11 M4", "tablet", 8).every((d) => d.category === "tablet")).toBe(true);
  });
});

describe("/api/v1/bench 외부 호출 차단", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("TAVILY 키가 있어도 force=true 로도 외부 fetch 를 하지 않는다", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchSpy);
    process.env.TAVILY_API_KEY = "test-placeholder";
    try {
      const { POST } = await import("@/app/api/v1/bench/route");
      const res = await POST(new Request("http://localhost/api/v1/bench", { method: "POST", body: JSON.stringify({ chips: [{ name: "Intel Core i5-12400F", part: "cpu" }], force: true }) }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ benchmarks: { i512400f: [] }, sources: [] });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      delete process.env.TAVILY_API_KEY;
    }
  });
});
