import { detectSiliconEntries } from "./benchmarks/siliconDb";

const MASKED_OR_GENERIC_GPU_PATTERNS: RegExp[] = [
  /,\s*or similar\b/i,
  /(?:^|:\s*)Apple GPU(?=$|[,)])/i,
  /SwiftShader|llvmpipe|softpipe|Lavapipe|Software\s*Rasterizer|Software\s*Renderer|Microsoft\s*Basic\s*Render|Subzero|Parallels|VMware|VirtualBox|Virtio/i,
  /^(?:NVIDIA|AMD|ATI|Intel|Mesa)\b[^0-9]*$/i,
];

function isMaskedOrGenericGpu(raw?: string | null): boolean {
  if (!raw) return true;
  const text = raw.trim();
  if (!text) return true;
  return MASKED_OR_GENERIC_GPU_PATTERNS.some((re) => re.test(text));
}

function cleanWebglRenderer(raw?: string | null): string | null {
  if (!raw) return null;
  const text = raw.trim();
  if (!text || isMaskedOrGenericGpu(text)) return null;

  const metalMatch = text.match(/ANGLE\s+Metal\s+Renderer:\s*([^,)]+)/i);
  if (metalMatch) {
    const metalName = metalMatch[1].trim();
    return isMaskedOrGenericGpu(metalName) ? null : metalName;
  }

  const angleMatch = text.match(/^ANGLE\s*\(([^,]+),\s*(.+)\)$/i);
  let inner = angleMatch ? angleMatch[2] : text;
  inner = inner
    .replace(/,\s*(?:D3D\d+|Direct3D\d*|OpenGL.*|Vulkan.*|Metal.*|Unspecified Version)$/i, "")
    .replace(/\(\s*0x[0-9a-f]+\s*\)/gi, "")
    .replace(/\bDirect3D\d+[\s\S]*$/i, "")
    .replace(/\bD3D\d+[\s\S]*$/i, "")
    .replace(/\bOpenGL[\s\S]*$/i, "")
    .replace(/\bVulkan[\s\S]*$/i, "")
    .replace(/\bvs_\d+_\d+[\s\S]*$/i, "")
    .replace(/\/PCIe\/SSE2$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!inner || isMaskedOrGenericGpu(inner)) return null;
  return inner;
}

export type ClientOsKind = "macos" | "windows" | "linux" | "android" | "ios" | "unknown";

export const VERIFIED_DEVICE_STORAGE_KEY = "delta:verified-my-device:v1";

export interface SavedVerifiedDevice {
  displayName: string;
  cpu: string | null;
  gpu: string | null;
  ramGB: number | null;
  os: string;
  savedAt: string;
}

export interface LiveDetectedHardware {
  kind: "android_uach" | "webgl_gpu_only";
  badge: string;
  title: string;
  subtitle: string;
  query: string;
  tags: string[];
}

export interface DetectedClientEnv {
  os: ClientOsKind;
  gpu: string | null; // Strictly null when masked, virtual, or generic
  gpuMasked: boolean; // True when browser returned a privacy-masked/virtual/generic WebGL string
  uaModel: string | null;
  cores: number | null;
  memoryGb: number | null;
  statusBadge: string;
  ctaLabel: string;
  ctaSub: string;
  directLaunchQuery: string | null; // Android UA-CH exact model only
  liveCard: LiveDetectedHardware | null;
}

interface NavigatorUAData {
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string; platform?: string }>;
}

function readRawWebglRenderer(): string | null {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl || !("getExtension" in gl)) return null;
    const ext = (gl as WebGLRenderingContext).getExtension("WEBGL_debug_renderer_info");
    if (!ext) return null;
    const raw = (gl as WebGLRenderingContext).getParameter(ext.UNMASKED_RENDERER_WEBGL);
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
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

function mapAndroidModel(uaModel: string): string {
  const m = uaModel.trim();
  if (/^SM-S938/i.test(m)) return "Samsung Galaxy S25 Ultra";
  if (/^SM-S937/i.test(m)) return "Samsung Galaxy S25 Edge";
  if (/^SM-S931/i.test(m)) return "Samsung Galaxy S25";
  if (/^SM-S928/i.test(m)) return "Samsung Galaxy S24 Ultra";
  return m;
}

/**
 * Zero-Guesswork Hardware Verifier:
 * - NEVER guesses CPU models from `hardwareConcurrency` (e.g. 12T != Ryzen 5 7500F).
 * - NEVER accepts Firefox privacy buckets (", or similar"), Safari "Apple GPU", or virtual renderers.
 * - Allows direct mobile launch ONLY when Android UA-CH provides an exact model code.
 * - Allows GPU-standalone auxiliary chip ONLY when WebGL exposes a 100% unmasked concrete GPU model.
 */
export function synthesizeLiveHardwareCard(env: {
  os: ClientOsKind;
  gpu: string | null;
  uaModel: string | null;
  cores: number | null;
  memoryGb: number | null;
}): LiveDetectedHardware | null {
  // 1. Android exact UA-CH model code (genuine device identity)
  if (env.os === "android" && env.uaModel && env.uaModel.trim()) {
    const mapped = mapAndroidModel(env.uaModel);
    return {
      kind: "android_uach",
      badge: "UA-CH 실기 모델 감지",
      title: mapped,
      subtitle: `안드로이드 실기 모델(${env.uaModel.trim()}) 즉시 3D 착륙`,
      query: mapped,
      tags: ["ANDROID", env.uaModel.trim()],
    };
  }

  // 2. Unmasked, concrete WebGL GPU model ONLY (strictly GPU standalone — ZERO CPU guessing)
  const verifiedGpu = cleanWebglRenderer(env.gpu);
  if (!verifiedGpu || isMaskedOrGenericGpu(verifiedGpu)) {
    return null;
  }

  const { cpuOrSoc, gpu: matchedGpu } = detectSiliconEntries(verifiedGpu);

  if (matchedGpu) {
    const shortGpu = matchedGpu.name.replace(/^NVIDIA\s+GeForce\s+|^AMD\s+Radeon\s+/i, "");
    return {
      kind: "webgl_gpu_only",
      badge: "WebGL 실측 GPU 감지",
      title: `WebGL 감지 그래픽카드 단품 보기: ${shortGpu}`,
      subtitle: "CPU·RAM 포함 전체 PC 비교는 위 실측 복붙 사용",
      query: matchedGpu.name,
      tags: [shortGpu],
    };
  }

  // Concrete Apple Silicon model exposed cleanly (e.g. "Apple M4 Max", NOT "Apple GPU" or "Apple M1, or similar")
  if (cpuOrSoc && cpuOrSoc.kind === "apple_soc") {
    return {
      kind: "webgl_gpu_only",
      badge: "WebGL 실리콘 감지",
      title: `WebGL 감지 그래픽카드 단품 보기: ${cpuOrSoc.name}`,
      subtitle: "CPU·RAM 포함 전체 기기 비교는 위 실측 복붙 사용",
      query: cpuOrSoc.name,
      tags: [cpuOrSoc.name],
    };
  }

  // Other concrete discrete GPU model string with explicit model digits (never generic/masked)
  if (/\b(?:RTX|GTX|RX|Arc\s+[AB])\s*\d{3,4}/i.test(verifiedGpu)) {
    return {
      kind: "webgl_gpu_only",
      badge: "WebGL 실측 GPU 감지",
      title: `WebGL 감지 그래픽카드 단품 보기: ${verifiedGpu}`,
      subtitle: "CPU·RAM 포함 전체 PC 비교는 위 실측 복붙 사용",
      query: verifiedGpu,
      tags: [verifiedGpu],
    };
  }

  return null;
}

export function buildStatusBadge(os: ClientOsKind, gpu: string | null, gpuMasked: boolean): string {
  const osTag = os === "unknown" ? "BROWSER" : os.toUpperCase();
  if (gpu) {
    return `${osTag} · ${gpu}`;
  }
  if (gpuMasked || os === "linux" || os === "windows" || os === "macos") {
    return `${osTag} · 브라우저 보안으로 GPU 모델 숨김 (실측 복붙 필요)`;
  }
  return `${osTag} · 100% 실측 복붙 지원`;
}

function buildCtaCopy(
  os: ClientOsKind,
  gpu: string | null,
  uaModel: string | null
): { ctaLabel: string; ctaSub: string; directLaunchQuery: string | null } {
  if (os === "android" && uaModel) {
    const mapped = mapAndroidModel(uaModel);
    return {
      ctaLabel: `내 기기 바로 띄우기 · ${mapped}`,
      ctaSub: "모달 없이 즉시 3D 실측 좌표계에 착륙",
      directLaunchQuery: mapped,
    };
  }
  if (os === "android") {
    return {
      ctaLabel: "지금 쓰는 내 갤럭시 · 안드로이드 띄우기",
      ctaSub: "정확한 모델명 입력 또는 사양 복붙 (추측 0%)",
      directLaunchQuery: null,
    };
  }
  if (os === "ios") {
    return {
      ctaLabel: "지금 쓰는 내 iPhone · iPad 띄우기",
      ctaSub: "브라우저 보안으로 기기 숨김 · 모델 입력 또는 대표 기기 선택",
      directLaunchQuery: null,
    };
  }
  if (os === "macos") {
    return {
      ctaLabel: "지금 쓰는 내 Mac 실측 띄우기",
      ctaSub: "시스템 정보 1초 Cmd+V · 추측 없이 100% 실측",
      directLaunchQuery: null,
    };
  }
  if (os === "windows") {
    return {
      ctaLabel: "지금 쓰는 내 Windows PC 실측 띄우기",
      ctaSub: gpu
        ? `${gpu} 감지 · 설정>정보 Ctrl+V로 CPU·RAM 100% 실측 결합`
        : "내 PC 정보 3초 Ctrl+V · 추측 없이 100% 실측",
      directLaunchQuery: null,
    };
  }
  if (os === "linux") {
    return {
      ctaLabel: "내 Linux PC 3초 실측 띄우기",
      ctaSub: "터미널 명령어 복사 → Enter → Ctrl+V 즉시 3D 착륙 (추측 0%)",
      directLaunchQuery: null,
    };
  }
  return {
    ctaLabel: "지금 쓰는 내 기기 실측 띄우기",
    ctaSub: "3초 OS 실측 복붙 · 추측 0%",
    directLaunchQuery: null,
  };
}

export async function detectClientDeviceEnv(): Promise<DetectedClientEnv> {
  if (typeof navigator === "undefined") {
    return {
      os: "unknown",
      gpu: null,
      gpuMasked: false,
      uaModel: null,
      cores: null,
      memoryGb: null,
      statusBadge: "BROWSER · 100% 실측 복붙 지원",
      ctaLabel: "지금 쓰는 내 기기 실측 띄우기",
      ctaSub: "3초 OS 실측 복붙 · 추측 0%",
      directLaunchQuery: null,
      liveCard: null,
    };
  }

  const rawWebgl = readRawWebglRenderer();
  const gpu = cleanWebglRenderer(rawWebgl);
  const gpuMasked = Boolean(rawWebgl && !gpu);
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
  const statusBadge = buildStatusBadge(os, gpu, gpuMasked);
  const liveCard = synthesizeLiveHardwareCard({ os, gpu, uaModel, cores, memoryGb });

  return {
    os,
    gpu,
    gpuMasked,
    uaModel,
    cores,
    memoryGb,
    statusBadge,
    ctaLabel,
    ctaSub,
    directLaunchQuery,
    liveCard,
  };
}

export function loadSavedVerifiedDevice(): SavedVerifiedDevice | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(VERIFIED_DEVICE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedVerifiedDevice>;
    if (!parsed || typeof parsed.displayName !== "string" || !parsed.displayName.trim()) {
      return null;
    }
    // Reject any legacy polluted saved value containing ", or similar"
    if (isMaskedOrGenericGpu(parsed.gpu ?? undefined) && parsed.gpu) {
      parsed.gpu = null;
    }
    if (/,\s*or similar\b/i.test(parsed.displayName)) {
      window.localStorage.removeItem(VERIFIED_DEVICE_STORAGE_KEY);
      return null;
    }
    return {
      displayName: parsed.displayName.trim(),
      cpu: typeof parsed.cpu === "string" ? parsed.cpu : null,
      gpu: typeof parsed.gpu === "string" ? parsed.gpu : null,
      ramGB: typeof parsed.ramGB === "number" ? parsed.ramGB : null,
      os: typeof parsed.os === "string" ? parsed.os : "unknown",
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveVerifiedDevice(device: SavedVerifiedDevice): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VERIFIED_DEVICE_STORAGE_KEY, JSON.stringify(device));
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

export function clearSavedVerifiedDevice(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(VERIFIED_DEVICE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
