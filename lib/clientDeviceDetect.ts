import { detectSiliconEntries } from "./benchmarks/siliconDb";
import { cleanWebglRenderer } from "./parseMyDevice";

export type ClientOsKind = "macos" | "windows" | "linux" | "android" | "ios" | "unknown";

export interface LiveDetectedHardware {
  badge: string;
  title: string;
  subtitle: string;
  query: string;
  secondaryAction?: {
    label: string;
    query: string;
  };
  tags: string[];
}

export interface DetectedClientEnv {
  os: ClientOsKind;
  gpu: string | null;
  uaModel: string | null;
  cores: number | null;
  memoryGb: number | null;
  ctaLabel: string;
  ctaSub: string;
  directLaunchQuery: string | null; // Android UA-CH direct launch if exact model known
  liveCard: LiveDetectedHardware | null;
}

const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|software\s*rasterizer|microsoft\s*basic\s*render|subzero|virgl/i;

function isHardwareGpu(gpu: string | null): gpu is string {
  return Boolean(gpu && gpu.trim() && !SOFTWARE_RENDERER_RE.test(gpu));
}

function mapCpuTierByCores(cores: number): { name: string; label: string } {
  if (cores >= 24) return { name: "AMD Ryzen 9 9950X", label: `${cores}스레드 워크스테이션 체급` };
  if (cores >= 16) return { name: "AMD Ryzen 7 7800X3D", label: `${cores}스레드 하이엔드 데스크톱 체급` };
  if (cores >= 12) return { name: "AMD Ryzen 5 7500F", label: `${cores}스레드 표준 데스크톱 체급` };
  return { name: "Intel Core i5-12400F", label: `${cores}스레드 실속 데스크톱 체급` };
}

function mapAndroidModel(uaModel: string): string {
  const m = uaModel.trim();
  if (/^SM-S938/i.test(m)) return "Samsung Galaxy S25 Ultra";
  if (/^SM-S937/i.test(m)) return "Samsung Galaxy S25 Edge";
  if (/^SM-S931/i.test(m)) return "Samsung Galaxy S25";
  if (/^SM-S928/i.test(m)) return "Samsung Galaxy S24 Ultra";
  return m;
}

/**
 * Pure synthesizer mapping real browser WebGL GPU + navigator.hardwareConcurrency + OS/UA-CH
 * into a 1st-priority live 1-click launch card for MyDeviceModal.
 */
export function synthesizeLiveHardwareCard(env: {
  os: ClientOsKind;
  gpu: string | null;
  uaModel: string | null;
  cores: number | null;
  memoryGb: number | null;
}): LiveDetectedHardware | null {
  const realGpu = isHardwareGpu(env.gpu) ? env.gpu : null;
  const cores = typeof env.cores === "number" && env.cores >= 2 ? env.cores : null;
  const tags: string[] = [];
  if (env.os !== "unknown") tags.push(env.os.toUpperCase());
  if (realGpu) tags.push(realGpu);
  if (cores) tags.push(`${cores}스레드`);
  if (env.memoryGb) tags.push(`${env.memoryGb}GB+ RAM`);

  // 1. Android exact UA-CH model
  if (env.os === "android" && env.uaModel) {
    const mapped = mapAndroidModel(env.uaModel);
    return {
      badge: "감지된 내 사양 · 1순위",
      title: mapped,
      subtitle: `UA-CH 실기 모델(${env.uaModel}) 즉시 매핑`,
      query: mapped,
      tags: [env.uaModel, ...tags.filter((t) => t !== env.uaModel)],
    };
  }

  // 2. Concrete WebGL GPU detected (RTX / RX / Apple M1~M4 / Intel Arc)
  if (realGpu) {
    // 2a. Discrete NVIDIA RTX / AMD RX / Intel Arc B-series
    const { cpuOrSoc, gpu: matchedGpu } = detectSiliconEntries(realGpu);
    if (matchedGpu) {
      const shortGpu = matchedGpu.name.replace(/^NVIDIA\s+GeForce\s+|^AMD\s+Radeon\s+/i, "");
      if (cores) {
        const cpuTier = mapCpuTierByCores(cores);
        const comboQuery = `${cpuTier.name} + ${matchedGpu.name}`;
        return {
          badge: "감지된 내 사양 · 1순위",
          title: `${cpuTier.name.replace(/^AMD\s+|^Intel\s+/i, "")} + ${shortGpu}`,
          subtitle: `WebGL 실측 GPU(${shortGpu}) + ${cpuTier.label} 자동 합성`,
          query: comboQuery,
          secondaryAction: {
            label: `${shortGpu} 단품만 비교`,
            query: matchedGpu.name,
          },
          tags,
        };
      }
      return {
        badge: "감지된 내 사양 · 1순위",
        title: matchedGpu.name,
        subtitle: `WebGL 실측 GPU(${shortGpu}) 1급 프로필 즉시 등판`,
        query: matchedGpu.name,
        tags,
      };
    }

    // 2b. Apple Silicon M1~M4 detected directly via WebGL
    if (cpuOrSoc && cpuOrSoc.kind === "apple_soc") {
      const macMap: Record<string, string> = {
        "apple-m4-max": "Apple Mac Studio (M4 Max)",
        "apple-m4-pro": "Apple MacBook Pro 14 (M4 Pro, 2024)",
        "apple-m4": "Apple MacBook Air 13 (M4, 2025)",
        "apple-m3-max": "Apple MacBook Pro 14 (M4 Pro, 2024)",
        "apple-m3-pro": "Apple MacBook Pro 14 (M4 Pro, 2024)",
        "apple-m3": "Apple MacBook Air 13 (M3, 2024)",
        "apple-m2": "Apple MacBook Air 13 (M2, 2022)",
        "apple-m1": "Apple MacBook Air 13 (M1, 2020)",
      };
      const targetDevice = macMap[cpuOrSoc.id] ?? cpuOrSoc.name;
      return {
        badge: "감지된 내 사양 · 1순위",
        title: targetDevice,
        subtitle: `WebGL ${cpuOrSoc.name} 실리콘 감지 · 즉시 3D 착륙`,
        query: targetDevice,
        secondaryAction: {
          label: `${cpuOrSoc.name} 칩셋 단품 보기`,
          query: cpuOrSoc.name,
        },
        tags,
      };
    }

    // 2c. Generic "Apple GPU" on macOS (Safari privacy mask) + cores tier
    if (/apple\s*gpu/i.test(realGpu) && env.os === "macos") {
      const targetDevice =
        cores && cores >= 14
          ? "Apple Mac Studio (M4 Max)"
          : cores && cores >= 12
          ? "Apple MacBook Pro 14 (M4 Pro, 2024)"
          : cores && cores >= 10
          ? "Apple MacBook Air 13 (M4, 2025)"
          : "Apple MacBook Air 13 (M3, 2024)";
      return {
        badge: "감지된 내 사양 · 1순위",
        title: targetDevice,
        subtitle: `Apple Silicon${cores ? ` · ${cores}코어` : ""} 체급 자동 매핑`,
        query: targetDevice,
        tags,
      };
    }

    // 2d. Intel Arc integrated / mobile GPU
    if (/intel.*arc/i.test(realGpu)) {
      return {
        badge: "감지된 내 사양 · 1순위",
        title: "Samsung Galaxy Book5 Pro 14 (Intel Arc 체급)",
        subtitle: `WebGL ${realGpu}${cores ? ` · ${cores}스레드` : ""} 울트라북 체급 매핑`,
        query: "Samsung Galaxy Book5 Pro 14",
        tags,
      };
    }

    // 2e. Other recognizable NVIDIA / Radeon GPU string not yet in SILICON_DB
    if (/\b(rtx|gtx|radeon|rx\s*\d{3,4})\b/i.test(realGpu)) {
      const cpuTier = cores ? mapCpuTierByCores(cores) : null;
      const query = cpuTier ? `${cpuTier.name} + ${realGpu}` : realGpu;
      return {
        badge: "감지된 내 사양 · 1순위",
        title: cpuTier ? `${cpuTier.name.replace(/^AMD\s+|^Intel\s+/i, "")} + ${realGpu}` : realGpu,
        subtitle: `WebGL 실측 GPU(${realGpu}) 자동 합성`,
        query,
        tags,
      };
    }
  }

  // 3. Hardware concurrency fallback (e.g. Windows/Linux/macOS when WebGL is masked or software)
  if (cores) {
    if (env.os === "macos") {
      const macTarget =
        cores >= 14
          ? "Apple Mac Studio (M4 Max)"
          : cores >= 12
          ? "Apple MacBook Pro 14 (M4 Pro, 2024)"
          : cores >= 10
          ? "Apple MacBook Air 13 (M4, 2025)"
          : "Apple MacBook Air 13 (M3, 2024)";
      return {
        badge: "감지된 내 사양 · 1순위",
        title: macTarget,
        subtitle: `macOS ${cores}코어 체급 자동 매핑`,
        query: macTarget,
        tags,
      };
    }
    if (env.os === "windows" || env.os === "linux") {
      const cpuTier = mapCpuTierByCores(cores);
      return {
        badge: "감지된 내 사양 · 1순위",
        title: `${cpuTier.name} (${cores}스레드 기준)`,
        subtitle: `${env.os === "linux" ? "Linux" : "Windows"} ${cpuTier.label} 자동 매핑 · 정밀 사양은 하단 Ctrl+V`,
        query: cpuTier.name,
        tags,
      };
    }
  }

  return null;
}

interface NavigatorUAData {
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string; platform?: string }>;
}

function readWebglRenderer(): string | null {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl || !("getExtension" in gl)) return null;
    const ext = (gl as WebGLRenderingContext).getExtension("WEBGL_debug_renderer_info");
    if (!ext) return null;
    const raw = (gl as WebGLRenderingContext).getParameter(ext.UNMASKED_RENDERER_WEBGL);
    return typeof raw === "string" ? cleanWebglRenderer(raw) : null;
  } catch {
    return null;
  }
}

function detectOs(ua: string, platform?: string): ClientOsKind {
  const s = `${platform ?? ""} ${ua}`.toLowerCase();
  if (/android/.test(s)) return "android";
  if (/iphone|ipad|ipod/.test(s)) return "ios";
  if (/mac os|macintosh|macos|darwin/.test(s)) return "macos";
  if (/win32|win64|windows/.test(s)) return "windows";
  if (/linux|x11/.test(s)) return "linux";
  return "unknown";
}

function buildCtaCopy(
  os: ClientOsKind,
  gpu: string | null,
  uaModel: string | null
): { ctaLabel: string; ctaSub: string; directLaunchQuery: string | null } {
  if (os === "android" && uaModel) {
    const isGalaxy = /sm-|galaxy/i.test(uaModel);
    return {
      ctaLabel: isGalaxy ? `내 갤럭시 (${uaModel}) 바로 띄우기` : `내 ${uaModel} 바로 띄우기`,
      ctaSub: "모달 없이 즉시 3D 실측 좌표계에 착륙",
      directLaunchQuery: uaModel,
    };
  }
  if (os === "android") {
    return {
      ctaLabel: "지금 쓰는 내 갤럭시 · 안드로이드 바로 띄우기",
      ctaSub: gpu ? `${gpu} 감지 · 원클릭 선택` : "원클릭 기기 선택 또는 사양 복붙",
      directLaunchQuery: null,
    };
  }
  if (os === "ios") {
    return {
      ctaLabel: "지금 쓰는 내 iPhone · iPad 바로 띄우기",
      ctaSub: "애플 실리콘 모델 0.5초 원클릭 선택",
      directLaunchQuery: null,
    };
  }
  if (os === "macos") {
    return {
      ctaLabel: "지금 쓰는 내 Mac 바로 띄우기",
      ctaSub: gpu ? `${gpu} 감지 · MacBook · Mac Studio 원클릭` : "MacBook Air · Pro · Mac Studio 0.5초 선택",
      directLaunchQuery: null,
    };
  }
  if (os === "windows") {
    return {
      ctaLabel: gpu ? `내 PC (${gpu} 감지) 바로 띄우기` : "지금 쓰는 내 Windows PC 바로 띄우기",
      ctaSub: gpu ? "실측 GPU 자동 결합 · 대표 CPU 원클릭 또는 복붙" : "설정 정보 Ctrl+V 1초 자동 인식",
      directLaunchQuery: null,
    };
  }
  if (os === "linux") {
    return {
      ctaLabel: gpu ? `내 Linux 워크스테이션 (${gpu}) 띄우기` : "내 Linux 워크스테이션 띄우기",
      ctaSub: "lscpu / lspci 1초 복붙 또는 대표 사양 원클릭",
      directLaunchQuery: null,
    };
  }
  return {
    ctaLabel: "지금 쓰는 내 기기 바로 띄우기",
    ctaSub: "OS · GPU 자동 감지 및 1초 사양 복붙",
    directLaunchQuery: null,
  };
}

export async function detectClientDeviceEnv(): Promise<DetectedClientEnv> {
  if (typeof navigator === "undefined") {
    return {
      os: "unknown",
      gpu: null,
      uaModel: null,
      cores: null,
      memoryGb: null,
      ctaLabel: "지금 쓰는 내 기기 바로 띄우기",
      ctaSub: "OS · GPU 자동 감지 및 1초 사양 복붙",
      directLaunchQuery: null,
      liveCard: null,
    };
  }

  const rawGpu = readWebglRenderer();
  const gpu = isHardwareGpu(rawGpu) ? rawGpu : null;
  const cores = typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null;
  const memoryGb =
    "deviceMemory" in navigator && typeof (navigator as Navigator & { deviceMemory?: number }).deviceMemory === "number"
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null
      : null;

  let uaModel: string | null = null;
  let uaPlatform: string | undefined;

  const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData }).userAgentData;
  if (uaData) {
    uaPlatform = uaData.platform;
    if (uaData.getHighEntropyValues) {
      try {
        const hi = await uaData.getHighEntropyValues(["model", "platform"]);
        if (hi.model && hi.model.trim()) uaModel = hi.model.trim();
        if (hi.platform) uaPlatform = hi.platform;
      } catch {
        // Ignore denied UA-CH
      }
    }
  }

  const os = detectOs(navigator.userAgent || "", uaPlatform);
  const { ctaLabel, ctaSub, directLaunchQuery } = buildCtaCopy(os, gpu, uaModel);
  const liveCard = synthesizeLiveHardwareCard({ os, gpu, uaModel, cores, memoryGb });

  return {
    os,
    gpu,
    uaModel,
    cores,
    memoryGb,
    ctaLabel,
    ctaSub,
    directLaunchQuery,
    liveCard,
  };
}
