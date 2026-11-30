import { describe, expect, it } from "vitest";
import { cleanWebglRenderer, isMaskedOrGenericGpu, parseMyDevice } from "@/lib/parseMyDevice";

const WIN_EN = `Device specifications
Device name	DESKTOP-7Q2K9LM
Processor	AMD Ryzen 5 7500F 6-Core Processor                3.70 GHz
Installed RAM	32.0 GB (31.2 GB usable)
Device ID	1A2B3C4D-0000-0000-0000-000000000000
Product ID	00330-80000-00000-AA000
System type	64-bit operating system, x64-based processor
Pen and touch	No pen or touch input is available for this display

Windows specifications
Edition	Windows 11 Pro
Version	24H2`;

const WIN_KO = `장치 사양
장치 이름	DESKTOP-7Q2K9LM
프로세서	13th Gen Intel(R) Core(TM) i5-13400F   2.50 GHz
설치된 RAM	16.0GB(15.8GB 사용 가능)
시스템 종류	64비트 운영 체제, x64 기반 프로세서
펜 및 터치	이 디스플레이에 사용할 수 있는 펜 또는 터치식 입력이 없습니다.

Windows 사양
에디션	Windows 11 Home
버전	23H2`;

const MAC_EN = `Hardware Overview:

  Model Name:	Mac Studio
  Model Identifier:	Mac16,9
  Model Number:	MU963KH/A
  Chip:	Apple M4 Max
  Total Number of Cores:	14 (10 performance and 4 efficiency)
  Memory:	36 GB
  System Firmware Version:	11881.81.4
  OS Loader Version:	11881.81.4
  Serial Number (system):	XXXXXXXXXX`;

const MAC_KO = `하드웨어 개요:

  모델 이름:	MacBook Air
  모델 식별자:	Mac16,12
  칩:	Apple M4
  총 코어 개수:	10(성능 4 및 효율 6)
  메모리:	16GB`;

const LINUX = `$ lscpu
Architecture:             x86_64
  CPU op-mode(s):         32-bit, 64-bit
CPU(s):                   16
Vendor ID:                AuthenticAMD
  Model name:             AMD Ryzen 7 7840HS w/ Radeon 780M Graphics
    Thread(s) per core:   2
$ free -h
               total        used        free      shared  buff/cache   available
Mem:            30Gi       5.1Gi        19Gi       1.0Gi       7.2Gi        25Gi
Swap:          8.0Gi          0B       8.0Gi
$ lspci | grep -i vga
01:00.0 VGA compatible controller: NVIDIA Corporation AD104 [GeForce RTX 4070 Ti] (rev a1)
65:00.0 VGA compatible controller: Advanced Micro Devices, Inc. [AMD/ATI] Phoenix1 (rev c7)`;

describe("parseMyDevice — Windows", () => {
  it("영문 정보 + WebGL GPU 병합", () => {
    const r = parseMyDevice(WIN_EN, {
      webglRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti (0x00002782) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    });
    expect(r.os).toBe("windows");
    expect(r.specs.cpu).toBe("AMD Ryzen 5 7500F");
    expect(r.specs.ramGB).toBe(32);
    expect(r.specs.gpu).toBe("NVIDIA GeForce RTX 4070 Ti");
    expect(r.specs.osVersion).toBe("Windows 11 Pro 24H2");
    expect(r.displayName).toBe("AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 데스크톱");
    expect(r.sources).toContain("webgl");
  });
  it("한글 정보 파싱", () => {
    const r = parseMyDevice(WIN_KO);
    expect(r.os).toBe("windows");
    expect(r.specs.cpu).toBe("Intel Core i5-13400F");
    expect(r.specs.ramGB).toBe(16);
    expect(r.specs.osVersion).toBe("Windows 11 Home 23H2");
    expect(r.specs.gpu).toBeNull();
  });
  it("가상 렌더러(SwiftShader)는 GPU로 병합하지 않음", () => {
    const r = parseMyDevice(WIN_KO, { webglRenderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)" });
    expect(r.specs.gpu).toBeNull();
  });
});

describe("parseMyDevice — macOS", () => {
  it("System Report 영문", () => {
    const r = parseMyDevice(MAC_EN);
    expect(r.os).toBe("macos");
    expect(r.displayName).toBe("Mac Studio Apple M4 Max");
    expect(r.specs.cpu).toBe("Apple M4 Max");
    expect(r.specs.cpuCores).toBe(14);
    expect(r.specs.ramGB).toBe(36);
    expect(r.specs.model).toBe("Mac16,9");
  });
  it("시스템 리포트 한글", () => {
    const r = parseMyDevice(MAC_KO);
    expect(r.os).toBe("macos");
    expect(r.displayName).toBe("MacBook Air Apple M4");
    expect(r.specs.cpuCores).toBe(10);
    expect(r.specs.ramGB).toBe(16);
  });
});

describe("parseMyDevice — Linux", () => {
  it("lscpu/free/lspci", () => {
    const r = parseMyDevice(LINUX);
    expect(r.os).toBe("linux");
    expect(r.specs.cpu).toBe("AMD Ryzen 7 7840HS");
    expect(r.specs.cpuCores).toBe(16);
    expect(r.specs.ramGB).toBe(32); // 30Gi → 시판 용량 32GB로 정규화
    expect(r.specs.gpu).toBe("NVIDIA GeForce RTX 4070 Ti"); // 외장 우선
  });
});

describe("parseMyDevice — Android UA-CH / 자연어", () => {
  it("UA-CH model 코드 → 상품명", () => {
    const r = parseMyDevice("", { uaModel: "SM-S938N", uaPlatform: "Android" });
    expect(r.os).toBe("android");
    expect(r.displayName).toBe("Galaxy S25 Ultra");
    expect(r.specs.model).toBe("SM-S938N");
  });
  it("중고글 자연어", () => {
    const r = parseMyDevice("아이폰 13 프로 256기가 시에라블루 배터리 효율 87% 풀박스 팝니다");
    expect(r.os).toBe("text");
    expect(r.displayName).toBe("아이폰 13 프로");
    expect(r.specs.storage).toBe("256GB");
    expect(r.specs.batteryHealth).toBe(87);
  });
  it("다나와 PC 견적 표기", () => {
    const r = parseMyDevice("AMD 라이젠5-5세대 7500F (라파엘) / MSI 지포스 RTX 4070 Ti 벤투스 3X D6X 12GB / 삼성전자 DDR5-5600 (16GB) x2 / SK하이닉스 P41 1TB");
    expect(r.specs.cpu).toBe("AMD Ryzen 5 7500F");
    expect(r.specs.gpu).toBe("NVIDIA GeForce RTX 4070 Ti");
    expect(r.specs.ramGB).toBe(32);
    expect(r.specs.storage).toBe("1TB");
    expect(r.displayName).toBe("AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 데스크톱");
  });
});

describe("cleanWebglRenderer & 마스킹 GPU 차단 + nvidia-smi 파싱", () => {
  it("Mac ANGLE Metal", () => {
    expect(cleanWebglRenderer("ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)")).toBe("Apple M4 Max");
  });
  it("Intel/AMD", () => {
    expect(cleanWebglRenderer("ANGLE (AMD, AMD Radeon RX 7800 XT (0x0000747E) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("AMD Radeon RX 7800 XT");
  });
  it("Firefox 프라이버시 마스킹(', or similar'), Safari 'Apple GPU', 가상/포괄 렌더러는 전부 null 차단", () => {
    const maskedSamples = [
      "NVIDIA GeForce GTX 980, or similar",
      "AMD Radeon RX 5700, or similar",
      "Radeon HD 3200 Graphics, or similar",
      "Intel(R) HD Graphics 400, or similar",
      "Apple M1, or similar",
      "Apple GPU",
      "ANGLE (Apple, ANGLE Metal Renderer: Apple GPU, Unspecified Version)",
      "Google SwiftShader",
      "llvmpipe (LLVM 15.0.7, 256 bits)",
      "VMware SVGA 3D",
      "NVIDIA",
      "Intel Graphics",
      "Mesa",
    ];
    for (const sample of maskedSamples) {
      expect(isMaskedOrGenericGpu(sample)).toBe(true);
      expect(cleanWebglRenderer(sample)).toBeNull();
    }
    // Windows 설정 복붙 시에도 마스킹 GPU는 절대 병합되지 않음
    const winWithFirefoxMask = parseMyDevice(WIN_KO, {
      webglRenderer: "NVIDIA GeForce GTX 980, or similar",
    });
    expect(winWithFirefoxMask.specs.gpu).toBeNull();
    expect(winWithFirefoxMask.displayName).not.toContain("GTX 980");
  });
  it("Linux lscpu + free -h + nvidia-smi 복합 출력에서 실제 CPU · NVIDIA GPU · RAM을 정확히 파싱", () => {
    const linuxWithNvidiaSmi = `Architecture:             x86_64
CPU(s):                   16
Model name:               AMD Ryzen 7 9800X3D 8-Core Processor
Mem:            31Gi       6.2Gi        19Gi       0.5Gi       5.8Gi        24Gi
GPU_SMI: NVIDIA GeForce RTX 5070 Ti, 16303 MiB
00:02.0 VGA compatible controller: Advanced Micro Devices, Inc. [AMD/ATI] Granite Ridge (rev c5)`;

    const parsed = parseMyDevice(linuxWithNvidiaSmi, {
      webglRenderer: "NVIDIA GeForce GTX 980, or similar",
    });
    expect(parsed.os).toBe("linux");
    expect(parsed.specs.cpu).toBe("AMD Ryzen 7 9800X3D");
    expect(parsed.specs.cpuCores).toBe(16);
    expect(parsed.specs.gpu).toBe("NVIDIA GeForce RTX 5070 Ti");
    expect(parsed.specs.ramGB).toBe(32);
    expect(parsed.displayName).toBe("AMD Ryzen 7 9800X3D + NVIDIA GeForce RTX 5070 Ti 데스크톱");
    expect(parsed.displayName).not.toContain("GTX 980");
  });
});
