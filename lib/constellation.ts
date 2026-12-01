import { formatMetricValue } from "./benchmarks/metrics";
import type { CategoryKey, ConstellationPeer, DeviceProfile, PriceBand } from "./types";

export interface Vec3 {
  x: number; // [-1, 1]
  y: number; // [-1, 1] (upward)
  z: number; // [-1, 1]
}

export interface CameraState {
  yaw: number; // theta (rad), default -0.663 (-38 deg)
  pitch: number; // phi (rad), default +0.419 (+24 deg), clamped [-1.52, +1.52]
  velYaw: number; // angular velocity (rad/frame @ 60Hz)
  velPitch: number;
  zoom: number; // [0.75, 1.55]
  dragging: boolean;
}

export interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number; // rotated z' for Painter's Z-sorting (smaller = farther)
  scale: number; // perspective scale factor
}

export type CameraPresetKey = "iso3d" | "xy" | "xz" | "yz";

export const CAMERA_PRESETS: Record<CameraPresetKey, { label: string; yaw: number; pitch: number }> = {
  iso3d: { label: "3D 입체", yaw: -0.663, pitch: 0.419 },
  xy: { label: "XY 평면", yaw: 0, pitch: 0 },
  xz: { label: "XZ 평면", yaw: 0, pitch: 1.52 },
  yz: { label: "YZ 평면", yaw: -1.571, pitch: 0 },
};

export const INITIAL_CAMERA: CameraState = {
  yaw: CAMERA_PRESETS.iso3d.yaw,
  pitch: CAMERA_PRESETS.iso3d.pitch,
  velYaw: 0,
  velPitch: 0,
  zoom: 1,
  dragging: false,
};

export function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function clampPitch(pitch: number): number {
  return clamp(pitch, -1.52, 1.52);
}

/**
 * 3D Euler rotation (Yaw around Y, Pitch around X) + subtle architectural perspective divide.
 * Guarantees finite output coordinates for any finite input and positive viewport dimensions.
 */
export function projectPoint(
  p: Vec3,
  cam: Pick<CameraState, "yaw" | "pitch" | "zoom">,
  width: number,
  height: number
): ProjectedPoint {
  const safeW = Math.max(1, Number.isFinite(width) ? width : 800);
  const safeH = Math.max(1, Number.isFinite(height) ? height : 560);
  const safeZoom = clamp(Number.isFinite(cam.zoom) ? cam.zoom : 1, 0.5, 2.5);
  const cosY = Math.cos(cam.yaw);
  const sinY = Math.sin(cam.yaw);
  const cosP = Math.cos(cam.pitch);
  const sinP = Math.sin(cam.pitch);

  // 1. Yaw rotation around Y-axis
  const x1 = p.x * cosY + p.z * sinY;
  const z1 = -p.x * sinY + p.z * cosY;

  // 2. Pitch rotation around X-axis
  const y2 = p.y * cosP - z1 * sinP;
  const z2 = p.y * sinP + z1 * cosP;

  // 3. Architectural perspective divide (d = 4.4 avoids fish-eye distortion)
  const d = 4.4;
  const persp = d / Math.max(0.8, d - z2);
  const radiusFactor = safeW < 500 ? 0.255 : 0.305;
  const baseRadius = Math.min(safeW, safeH) * radiusFactor * safeZoom;

  return {
    sx: safeW * 0.5 + x1 * baseRadius * persp,
    sy: safeH * 0.52 - y2 * baseRadius * persp,
    depth: z2,
    scale: persp,
  };
}

export function shortestAngleDelta(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function easeTactileOut(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3.2);
}

/**
 * Painter's algorithm sort: ascending by depth (farthest back first, nearest front last).
 */
export function sortNodesByDepth<T extends { projected: ProjectedPoint }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.projected.depth - b.projected.depth);
}

// =========================================================================
// Axis Metric Registry & Domain-Aware 3-Axis Auto Adaptation
// =========================================================================

export interface AxisMetricDef {
  key: string;
  label: string;
  shortLabel: string;
  code: string;
  unit: string;
  invert?: boolean; // true = lower raw value maps to higher coordinate (e.g., weight, delta_e, price)
  relatedKeys: string[];
}

export const AXIS_METRICS: Record<string, AxisMetricDef> = {
  geekbench6_single: {
    key: "geekbench6_single",
    label: "Geekbench 6 싱글코어",
    shortLabel: "GB6 싱글",
    code: "GB6-S",
    unit: "pts",
    relatedKeys: ["geekbench6_single", "cinebench_r23_single", "cinebench_2024_single"],
  },
  geekbench6_multi: {
    key: "geekbench6_multi",
    label: "Geekbench 6 멀티코어",
    shortLabel: "GB6 멀티",
    code: "GB6-M",
    unit: "pts",
    relatedKeys: ["geekbench6_multi", "cinebench_r23_multi", "cinebench_2024_multi"],
  },
  cinebench_r23_single: {
    key: "cinebench_r23_single",
    label: "Cinebench R23 싱글",
    shortLabel: "CB R23 싱글",
    code: "CB23-S",
    unit: "pts",
    relatedKeys: ["cinebench_r23_single", "cinebench_2024_single", "geekbench6_single"],
  },
  cinebench_r23_multi: {
    key: "cinebench_r23_multi",
    label: "Cinebench R23 멀티",
    shortLabel: "CB R23 멀티",
    code: "CB23-M",
    unit: "pts",
    relatedKeys: ["cinebench_r23_multi", "cinebench_2024_multi", "geekbench6_multi", "stability_pct"],
  },
  cinebench_2024_multi: {
    key: "cinebench_2024_multi",
    label: "Cinebench 2024 멀티",
    shortLabel: "CB24 멀티",
    code: "CB24-M",
    unit: "pts",
    relatedKeys: ["cinebench_2024_multi", "cinebench_r23_multi"],
  },
  geekbench6_gpu: {
    key: "geekbench6_gpu",
    label: "Geekbench 6 GPU Compute",
    shortLabel: "GPU Compute",
    code: "GPU",
    unit: "pts",
    relatedKeys: ["geekbench6_gpu", "threemark_wle", "threemark_timespy"],
  },
  threemark_wle: {
    key: "threemark_wle",
    label: "3DMark Wild Life Extreme",
    shortLabel: "3DMark WLE",
    code: "3DM-WLE",
    unit: "pts",
    relatedKeys: ["threemark_wle", "geekbench6_gpu", "threemark_timespy"],
  },
  threemark_timespy: {
    key: "threemark_timespy",
    label: "3DMark Time Spy Graphics",
    shortLabel: "Time Spy",
    code: "3DM-TS",
    unit: "pts",
    relatedKeys: ["threemark_timespy", "geekbench6_gpu", "threemark_wle"],
  },
  stability_pct: {
    key: "stability_pct",
    label: "20분 연속 발열 유지율",
    shortLabel: "발열 유지율",
    code: "STAB",
    unit: "%",
    relatedKeys: ["stability_pct", "noise_dba", "cinebench_r23_multi"],
  },
  mem_bandwidth_gbs: {
    key: "mem_bandwidth_gbs",
    label: "메모리 대역폭",
    shortLabel: "대역폭",
    code: "BW",
    unit: "GB/s",
    relatedKeys: ["mem_bandwidth_gbs", "vram_gb", "ram_gb"],
  },
  vram_gb: {
    key: "vram_gb",
    label: "그래픽 메모리 (VRAM)",
    shortLabel: "VRAM",
    code: "VRAM",
    unit: "GB",
    relatedKeys: ["vram_gb", "mem_bandwidth_gbs", "threemark_timespy"],
  },
  brightness_nits: {
    key: "brightness_nits",
    label: "화면 실측 밝기",
    shortLabel: "화면 밝기",
    code: "NITS",
    unit: "nits",
    relatedKeys: ["brightness_nits", "refresh_hz", "display_delta_e", "display_pwm_hz"],
  },
  refresh_hz: {
    key: "refresh_hz",
    label: "화면 주사율",
    shortLabel: "주사율",
    code: "HZ",
    unit: "Hz",
    relatedKeys: ["refresh_hz", "brightness_nits"],
  },
  display_delta_e: {
    key: "display_delta_e",
    label: "색정확도 ΔE (낮을수록 정밀)",
    shortLabel: "색정확도 ΔE",
    code: "ΔE",
    unit: "ΔE",
    invert: true,
    relatedKeys: ["display_delta_e", "brightness_nits"],
  },
  battery_hours: {
    key: "battery_hours",
    label: "실사용 배터리 시간",
    shortLabel: "배터리",
    code: "BATT",
    unit: "시간",
    relatedKeys: ["battery_hours", "battery_wh", "battery_mah", "charging_w"],
  },
  battery_wh: {
    key: "battery_wh",
    label: "배터리 용량 (Wh)",
    shortLabel: "배터리 Wh",
    code: "WH",
    unit: "Wh",
    relatedKeys: ["battery_wh", "battery_hours", "charging_w"],
  },
  battery_mah: {
    key: "battery_mah",
    label: "배터리 용량",
    shortLabel: "배터리 mAh",
    code: "MAH",
    unit: "mAh",
    relatedKeys: ["battery_mah", "battery_wh", "battery_hours", "charging_w"],
  },
  weight_g: {
    key: "weight_g",
    label: "경량 휴대성 (가벼울수록 상단)",
    shortLabel: "경량 휴대성",
    code: "LIGHT",
    unit: "g",
    invert: true,
    relatedKeys: ["weight_g"],
  },
  ram_gb: {
    key: "ram_gb",
    label: "기본 RAM 용량",
    shortLabel: "RAM",
    code: "RAM",
    unit: "GB",
    relatedKeys: ["ram_gb", "mem_bandwidth_gbs", "storage_gb"],
  },
  storage_gb: {
    key: "storage_gb",
    label: "내장 스토리지",
    shortLabel: "스토리지",
    code: "SSD",
    unit: "GB",
    relatedKeys: ["storage_gb", "ram_gb"],
  },
  power_load_w: {
    key: "power_load_w",
    label: "풀로드 소비전력 (낮을수록 절전)",
    shortLabel: "소비전력",
    code: "PWR",
    unit: "W",
    invert: true,
    relatedKeys: ["power_load_w", "power_idle_w", "noise_dba"],
  },
  power_idle_w: {
    key: "power_idle_w",
    label: "유휴 소비전력 (낮을수록 절전)",
    shortLabel: "유휴전력",
    code: "IDLE",
    unit: "W",
    invert: true,
    relatedKeys: ["power_idle_w", "power_load_w"],
  },
  noise_dba: {
    key: "noise_dba",
    label: "팬 정숙성 (낮을수록 정숙)",
    shortLabel: "정숙성",
    code: "DBA",
    unit: "dBA",
    invert: true,
    relatedKeys: ["noise_dba", "stability_pct"],
  },
  mic_count: {
    key: "mic_count",
    label: "마이크 어레이 개수",
    shortLabel: "마이크",
    code: "MIC",
    unit: "개",
    relatedKeys: ["mic_count", "driver_mm", "battery_hours"],
  },
  driver_mm: {
    key: "driver_mm",
    label: "드라이버 구경",
    shortLabel: "드라이버",
    code: "DRV",
    unit: "mm",
    relatedKeys: ["driver_mm", "mic_count"],
  },
  sensor_area_mm2: {
    key: "sensor_area_mm2",
    label: "이미지 센서 면적",
    shortLabel: "센서 면적",
    code: "SENS",
    unit: "mm²",
    relatedKeys: ["sensor_area_mm2", "sensor_mp", "aperture_f"],
  },
  sensor_mp: {
    key: "sensor_mp",
    label: "유효 화소수",
    shortLabel: "화소수",
    code: "MP",
    unit: "MP",
    relatedKeys: ["sensor_mp", "sensor_area_mm2"],
  },
  aperture_f: {
    key: "aperture_f",
    label: "조리개 밝기 (낮을수록 밝음)",
    shortLabel: "조리개 f/",
    code: "F-STOP",
    unit: "f/",
    invert: true,
    relatedKeys: ["aperture_f", "sensor_area_mm2"],
  },
  burst_fps: {
    key: "burst_fps",
    label: "최대 연사 속도",
    shortLabel: "연사 fps",
    code: "FPS",
    unit: "fps",
    relatedKeys: ["burst_fps", "battery_shots"],
  },
  battery_shots: {
    key: "battery_shots",
    label: "배터리 촬영 매수 (CIPA)",
    shortLabel: "촬영 매수",
    code: "SHOTS",
    unit: "매",
    relatedKeys: ["battery_shots", "burst_fps"],
  },
  audio_io: {
    key: "audio_io",
    label: "오디오 입출력 채널",
    shortLabel: "오디오 I/O",
    code: "I/O",
    unit: "ch",
    relatedKeys: ["audio_io", "ram_gb", "storage_gb"],
  },
  step_sequencer: {
    key: "step_sequencer",
    label: "물리 스텝 버튼",
    shortLabel: "스텝 버튼",
    code: "STEP",
    unit: "steps",
    relatedKeys: ["step_sequencer", "audio_io"],
  },
  price_krw: {
    key: "price_krw",
    label: "가격 접근성 (출고가/중고가)",
    shortLabel: "가격(만원)",
    code: "KRW",
    unit: "만원",
    invert: true,
    relatedKeys: ["price_krw"],
  },
};

export interface AxisTriplet {
  x: string;
  y: string;
  z: string;
}

export type AxisModeId = "compute" | "physical";

export interface AxisPresetResolution {
  defaultMode: AxisModeId;
  computeLabel: string;
  physicalLabel: string;
  compute: AxisTriplet;
  physical: AxisTriplet;
  availableKeys: string[];
}

const COMPUTE_CATEGORIES = new Set<CategoryKey>(["laptop", "desktop_pc", "mini_pc", "tablet", "phone", "umpc"]);

export function isComputeCategory(category: CategoryKey): boolean {
  return COMPUTE_CATEGORIES.has(category);
}

/**
 * Parse a representative KRW price in 만원 (10,000 KRW) from PriceBand[] for optional price-axis plotting.
 * Returns null if no numeric KRW/USD estimate is present.
 */
export function parsePriceManwon(priceBands: PriceBand[]): number | null {
  if (!priceBands || priceBands.length === 0) return null;
  // Prefer 신품 or 직구 first, fallback to 중고
  const ordered = [
    ...priceBands.filter((p) => p.label === "신품"),
    ...priceBands.filter((p) => p.label === "직구"),
    ...priceBands.filter((p) => p.label === "중고"),
  ];
  for (const band of ordered) {
    const t = band.text;
    // Match exact won e.g. "1,590,000원"
    const wonMatch = t.match(/(\d{1,3}(?:,\d{3})+)\s*원/);
    if (wonMatch) {
      const won = Number(wonMatch[1].replace(/,/g, ""));
      if (Number.isFinite(won) && won >= 10_000) {
        return Math.round(won / 10_000);
      }
    }
    // Match range in 만원 e.g. "약 58~75만원" or "약 240~260만원" or "61.9만원"
    const manRange = t.match(/(\d+(?:\.\d+)?)\s*[~–-]\s*(\d+(?:\.\d+)?)\s*만\s*원/);
    if (manRange) {
      const lo = Number(manRange[1]);
      const hi = Number(manRange[2]);
      if (Number.isFinite(lo) && Number.isFinite(hi)) return Math.round((lo + hi) / 2);
    }
    const manSingle = t.match(/(\d+(?:\.\d+)?)\s*만\s*원/);
    if (manSingle) {
      const val = Number(manSingle[1]);
      if (Number.isFinite(val) && val > 0) return Math.round(val);
    }
    // Match USD e.g. "$1,699" -> approximate KRW 만원 (1 USD ≈ 1,380 KRW)
    const usdMatch = t.match(/\$\s*(\d{1,3}(?:,\d{3})*|\d+)/);
    if (usdMatch) {
      const usd = Number(usdMatch[1].replace(/,/g, ""));
      if (Number.isFinite(usd) && usd > 0) return Math.round((usd * 1380) / 10_000);
    }
  }
  return null;
}

export function makeShortDeviceLabel(name: string): string {
  return name
    .replace(/^AMD Ryzen 5 7500F \+ NVIDIA GeForce RTX 4070 Ti.*/i, "7500F + 4070 Ti")
    .replace(/^NVIDIA\s+GeForce\s+/i, "")
    .replace(/^AMD\s+Radeon\s+/i, "")
    .replace(/^AMD\s+Ryzen\s+[3579]\s+/i, "")
    .replace(/^Intel\s+Core\s+/i, "")
    .replace(/^Intel\s+Arc\s+/i, "Arc ")
    .replace(/^Apple\s+/i, "")
    .replace(/^Samsung\s+/i, "")
    .replace(/^Lenovo\s+/i, "")
    .replace(/^Sony\s+/i, "")
    .replace(/^Bose\s+QuietComfort\s+Ultra\s+Headphones/i, "Bose QC Ultra")
    .replace(/^Akai\s+/i, "")
    .replace(/^Teenage Engineering\s+/i, "TE ")
    .replace(/^Valve\s+/i, "")
    .replace(/^ASUS\s+/i, "")
    .replace(/^Fujifilm\s+/i, "Fuji ")
    .replace(/^Nintendo\s+/i, "")
    .replace(/^LG\s+gram\s+Pro\s+16\s*\(\d{4}\)/i, "gram Pro 16")
    .replace(/MacBook Air 13 \((M\d),\s*\d{4}\)/i, "Air $1")
    .replace(/MacBook Pro (14|16) \((M\d(?:\s*\w+)?),\s*\d{4}\)/i, "MBP $1 $2")
    .replace(/Mac mini \((M\d),\s*\d{4}\)/i, "Mac mini $1")
    .replace(/Mac Studio \((M\d\s*\w+)\)/i, "Mac Studio $1")
    .replace(/iPad Pro (11|13) \((M\d),\s*\d{4}\)/i, "iPad Pro $1 $2")
    .replace(/iPad Air 11 \((M\d),\s*\d{4}\)/i, "iPad Air $1")
    .replace(/iPad mini \(A17 Pro\)/i, "iPad mini 7")
    .replace(/Xiaoxin Pad Pro 12\.7 20(\d{2})/i, "Xiaoxin '$1")
    .replace(/Legion Y700 3rd Gen \(2025\)/i, "Y700 3세대")
    .replace(/Galaxy Book(\d) Pro.*/i, "Book$1 Pro")
    .replace(/Galaxy Tab S10 Ultra/i, "Tab S10 Ultra")
    .replace(/Galaxy Tab S9/i, "Tab S9")
    .replace(/Galaxy S(\d+)\s*(Ultra|Edge)/i, "S$1 $2")
    .replace(/Galaxy S(\d+)\+/i, "S$1+")
    .replace(/Galaxy S(\d+)$/i, "S$1")
    .replace(/AirPods Pro 2 \(USB-C\)/i, "AirPods Pro 2")
    .replace(/WH-1000(XM\d)/i, "WH-$1")
    .replace(/WF-1000(XM\d)/i, "WF-$1")
    .trim();
}

export function profileToConstellationPeer(profile: DeviceProfile): ConstellationPeer {
  const metrics: Record<string, number> = {};
  const metricDisplay: Record<string, string> = {};
  let chipset: string | null = null;

  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.key === "chipset" && item.value && !chipset) {
        chipset = item.value;
      }
      if (item.rawNumber !== null && Number.isFinite(item.rawNumber) && !(item.key in metrics)) {
        metrics[item.key] = item.rawNumber;
        const unit = item.unit ?? AXIS_METRICS[item.key]?.unit ?? "";
        metricDisplay[item.key] = formatMetricValue(item.rawNumber, unit);
      }
    }
  }

  const priceKrw = parsePriceManwon(profile.device.priceBands);
  if (priceKrw !== null) {
    metrics.price_krw = priceKrw;
    metricDisplay.price_krw = `${priceKrw.toLocaleString("ko-KR")}만원`;
  }

  return {
    id: profile.device.name.toLowerCase().replace(/[^a-z0-9가-힣]+/g, "-"),
    name: profile.device.name,
    shortLabel: makeShortDeviceLabel(profile.device.name),
    brand: profile.device.brand,
    category: profile.device.category,
    categoryLabel: profile.device.categoryLabel,
    releaseDate: profile.device.releaseDate,
    chipset,
    priceText: profile.device.priceBands[0]?.text ?? null,
    priceKrw,
    metrics,
    metricDisplay,
  };
}

/**
 * Resolve optimal 3-axis presets for the active device(s) + peers.
 * - Compute devices default to `compute` (GB6 Single × Cinebench R23 Multi or GB6 Multi × GPU Compute / 3DMark).
 * - Non-compute devices (audio, instrument, camera) automatically default to `physical` (domain-native 3 axes).
 */
export function resolveAxisPresetsForDevices(
  activePeers: ConstellationPeer[],
  allPeers: ConstellationPeer[]
): AxisPresetResolution {
  const primary = activePeers[0] ?? allPeers[0];
  const category: CategoryKey = primary?.category ?? "laptop";
  const allNodes = [...activePeers, ...allPeers];

  const hasActiveMetric = (key: string): boolean => {
    if (activePeers.length === 0) return allNodes.some((n) => typeof n.metrics[key] === "number");
    return activePeers.some((n) => typeof n.metrics[key] === "number");
  };

  const bothHaveMetric = (key: string): boolean => {
    if (activePeers.length <= 1) return hasActiveMetric(key);
    return activePeers.every((n) => typeof n.metrics[key] === "number");
  };

  const pickFirst = (candidates: string[], fallback: string): string => {
    for (const c of candidates) {
      if (bothHaveMetric(c)) return c;
    }
    for (const c of candidates) {
      if (hasActiveMetric(c)) return c;
    }
    return fallback;
  };

  // Collect available numeric axis keys present in active devices or >= 3 constellation nodes
  const keyCounts = new Map<string, number>();
  for (const n of allNodes) {
    for (const k of Object.keys(n.metrics)) {
      if (k in AXIS_METRICS) {
        keyCounts.set(k, (keyCounts.get(k) ?? 0) + 1);
      }
    }
  }
  const availableKeys = Object.keys(AXIS_METRICS).filter(
    (k) => hasActiveMetric(k) || (keyCounts.get(k) ?? 0) >= 3
  );

  // Domain-specific non-compute categories
  if (category === "headphone" || category === "earbuds") {
    const primaryTriplet: AxisTriplet = {
      x: pickFirst(["battery_hours", "price_krw"], "battery_hours"),
      y: pickFirst(["mic_count", "driver_mm", "price_krw"], "mic_count"),
      z: pickFirst(["weight_g", "driver_mm", "price_krw"], "weight_g"),
    };
    const altTriplet: AxisTriplet = {
      x: pickFirst(["driver_mm", "battery_hours"], "driver_mm"),
      y: pickFirst(["price_krw", "mic_count"], "price_krw"),
      z: pickFirst(["weight_g", "battery_hours"], "weight_g"),
    };
    return {
      defaultMode: "physical",
      computeLabel: "02 · 음향 · 가성비 3축",
      physicalLabel: "01 · 음향 · 물리 3축",
      compute: altTriplet,
      physical: primaryTriplet,
      availableKeys,
    };
  }

  if (category === "music_instrument" || category === "audio_interface") {
    const primaryTriplet: AxisTriplet = {
      x: pickFirst(["ram_gb", "audio_io", "price_krw"], "ram_gb"),
      y: pickFirst(["storage_gb", "audio_io", "step_sequencer"], "storage_gb"),
      z: pickFirst(["weight_g", "battery_hours", "price_krw"], "weight_g"),
    };
    const altTriplet: AxisTriplet = {
      x: pickFirst(["audio_io", "ram_gb"], "audio_io"),
      y: pickFirst(["price_krw", "storage_gb"], "price_krw"),
      z: pickFirst(["weight_g", "battery_hours"], "weight_g"),
    };
    return {
      defaultMode: "physical",
      computeLabel: "02 · I/O · 시세 3축",
      physicalLabel: "01 · 악기 · 물리 3축",
      compute: altTriplet,
      physical: primaryTriplet,
      availableKeys,
    };
  }

  if (category === "camera_digital" || category === "camera_film" || category === "action_cam" || category === "lens") {
    const primaryTriplet: AxisTriplet = {
      x: pickFirst(["sensor_area_mm2", "sensor_mp", "price_krw"], "sensor_area_mm2"),
      y: pickFirst(["aperture_f", "sensor_mp", "battery_shots", "burst_fps"], "aperture_f"),
      z: pickFirst(["weight_g", "battery_shots", "price_krw"], "weight_g"),
    };
    const altTriplet: AxisTriplet = {
      x: pickFirst(["sensor_mp", "sensor_area_mm2"], "sensor_mp"),
      y: pickFirst(["burst_fps", "battery_shots", "price_krw"], "battery_shots"),
      z: pickFirst(["weight_g", "price_krw"], "weight_g"),
    };
    return {
      defaultMode: "physical",
      computeLabel: "02 · 화소 · 연사 3축",
      physicalLabel: "01 · 광학 · 물리 3축",
      compute: altTriplet,
      physical: primaryTriplet,
      availableKeys,
    };
  }

  // Helper: guarantee 3 distinct axes populated with real measured values on active device(s)
  // Prevents open-world / partial devices from getting phantom 0 or 50% coordinates
  const metricScoreForActive = (key: string): number => {
    if (!(key in AXIS_METRICS)) return -1;
    if (activePeers.length === 0) return (keyCounts.get(key) ?? 0) > 0 ? 1 : 0;
    const hitCount = activePeers.filter((n) => typeof n.metrics[key] === "number" && Number.isFinite(n.metrics[key])).length;
    if (hitCount === activePeers.length) return 3; // All active devices have real numeric value
    if (hitCount > 0) return 2; // At least one active device has real numeric value
    return (keyCounts.get(key) ?? 0) >= 3 ? 1 : 0;
  };

  const ensureMeasuredTriplet = (triplet: AxisTriplet, fallbackPool: string[]): AxisTriplet => {
    if (activePeers.length === 0) return triplet;

    const fullPool = [
      ...fallbackPool,
      ...availableKeys.filter((k) => !fallbackPool.includes(k)),
    ];

    const slots: Array<"x" | "y" | "z"> = ["x", "y", "z"];
    const result: AxisTriplet = { ...triplet };
    const used = new Set<string>();

    // Pass 1: keep axes that are already backed by real active device metrics and unique
    const missingSlots: Array<"x" | "y" | "z"> = [];
    for (const slot of slots) {
      const k = result[slot];
      if (!used.has(k) && metricScoreForActive(k) >= 2) {
        used.add(k);
      } else {
        missingSlots.push(slot);
      }
    }

    // Pass 2: fill missing or duplicate slots with best real measured axes (all-active first, then any-active)
    for (const slot of missingSlots) {
      let chosen: string | null = null;
      for (const minScore of [3, 2, 1]) {
        for (const cand of fullPool) {
          if (!used.has(cand) && metricScoreForActive(cand) >= minScore) {
            chosen = cand;
            break;
          }
        }
        if (chosen) break;
      }
      if (chosen) {
        result[slot] = chosen;
        used.add(chosen);
      } else if (!used.has(result[slot])) {
        used.add(result[slot]);
      }
    }
    return result;
  };

  const countRealAxes = (t: AxisTriplet): number =>
    [t.x, t.y, t.z].reduce((acc, k) => acc + (metricScoreForActive(k) >= 2 ? 1 : 0), 0);

  // Standalone Discrete GPU detection (e.g., "RTX 4070 Super vs RTX 5070", "RTX 4060 vs RX 7800 XT")
  const isStandaloneGpu =
    activePeers.length > 0 &&
    activePeers.every(
      (p) =>
        (typeof p.metrics.threemark_timespy === "number" ||
          typeof p.metrics.geekbench6_gpu === "number" ||
          typeof p.metrics.vram_gb === "number") &&
        typeof p.metrics.geekbench6_single !== "number" &&
        typeof p.metrics.cinebench_r23_multi !== "number"
    );

  if (isStandaloneGpu) {
    const gpuPool = ["threemark_timespy", "geekbench6_gpu", "mem_bandwidth_gbs", "vram_gb", "power_load_w", "price_krw"];
    const computeTriplet = ensureMeasuredTriplet(
      {
        x: pickFirst(["threemark_timespy", "geekbench6_gpu", "vram_gb"], "threemark_timespy"),
        y: pickFirst(["geekbench6_gpu", "threemark_timespy", "mem_bandwidth_gbs"], "geekbench6_gpu"),
        z: pickFirst(["mem_bandwidth_gbs", "vram_gb", "power_load_w"], "mem_bandwidth_gbs"),
      },
      gpuPool
    );
    const physicalTriplet = ensureMeasuredTriplet(
      {
        x: pickFirst(["power_load_w", "price_krw", "vram_gb"], "power_load_w"),
        y: pickFirst(["vram_gb", "mem_bandwidth_gbs", "threemark_timespy"], "vram_gb"),
        z: pickFirst(["mem_bandwidth_gbs", "threemark_timespy", "geekbench6_gpu"], "mem_bandwidth_gbs"),
      },
      ["power_load_w", "vram_gb", "mem_bandwidth_gbs", "price_krw", "threemark_timespy", "geekbench6_gpu"]
    );
    return {
      defaultMode: "compute",
      computeLabel: "01 · GPU 그래픽 · 연산 3축",
      physicalLabel: "02 · VRAM · 소비전력 3축",
      compute: computeTriplet,
      physical: physicalTriplet,
      availableKeys,
    };
  }

  // Standalone CPU / SoC detection (e.g., "7800X3D vs 9800X3D", "7500F vs 9600X", "M4 vs M4 Pro")
  const isStandaloneCpu =
    activePeers.length > 0 &&
    activePeers.every(
      (p) =>
        (typeof p.metrics.cinebench_r23_multi === "number" || typeof p.metrics.geekbench6_multi === "number") &&
        typeof p.metrics.brightness_nits !== "number" &&
        typeof p.metrics.battery_hours !== "number" &&
        typeof p.metrics.weight_g !== "number"
    );

  if (isStandaloneCpu) {
    const cpuComputePool = [
      "geekbench6_single",
      "cinebench_r23_multi",
      "geekbench6_multi",
      "geekbench6_gpu",
      "cinebench_r23_single",
      "cinebench_2024_multi",
      "power_load_w",
      "mem_bandwidth_gbs",
    ];
    const computeTriplet = ensureMeasuredTriplet(
      {
        x: pickFirst(["geekbench6_single", "cinebench_r23_single", "geekbench6_multi"], "geekbench6_single"),
        y: pickFirst(["cinebench_r23_multi", "geekbench6_multi", "cinebench_2024_multi"], "cinebench_r23_multi"),
        z: pickFirst(["geekbench6_gpu", "geekbench6_multi", "cinebench_r23_single", "power_load_w"], "geekbench6_multi"),
      },
      cpuComputePool
    );
    const physicalTriplet = ensureMeasuredTriplet(
      {
        x: pickFirst(["cinebench_r23_single", "geekbench6_single"], "cinebench_r23_single"),
        y: pickFirst(["cinebench_2024_multi", "geekbench6_multi", "cinebench_r23_multi"], "cinebench_2024_multi"),
        z: pickFirst(["power_load_w", "mem_bandwidth_gbs", "geekbench6_gpu", "price_krw"], "power_load_w"),
      },
      ["cinebench_r23_single", "cinebench_2024_multi", "power_load_w", "mem_bandwidth_gbs", "geekbench6_gpu", "geekbench6_multi"]
    );
    return {
      defaultMode: "compute",
      computeLabel: "01 · CPU 싱글 · 멀티 3축",
      physicalLabel: "02 · 렌더링 · 전성비 3축",
      compute: computeTriplet,
      physical: physicalTriplet,
      availableKeys,
    };
  }

  // Compute & Generic Open-World categories (laptop, desktop_pc, mini_pc, tablet, phone, umpc, generic)
  const computePool = [
    "geekbench6_single",
    "cinebench_r23_multi",
    "geekbench6_multi",
    "geekbench6_gpu",
    "threemark_timespy",
    "threemark_wle",
    "cinebench_r23_single",
    "cinebench_2024_multi",
    "mem_bandwidth_gbs",
    "ram_gb",
    "storage_gb",
    "brightness_nits",
    "battery_hours",
    "battery_wh",
    "battery_mah",
    "weight_g",
    "power_load_w",
    "price_krw",
  ];

  const physicalPool = [
    "brightness_nits",
    "battery_hours",
    "battery_wh",
    "battery_mah",
    "weight_g",
    "refresh_hz",
    "ram_gb",
    "storage_gb",
    "power_load_w",
    "mem_bandwidth_gbs",
    "price_krw",
    "noise_dba",
    "stability_pct",
    "geekbench6_single",
    "geekbench6_multi",
    "geekbench6_gpu",
  ];

  const rawComputeTriplet: AxisTriplet = {
    x: pickFirst(["geekbench6_single", "cinebench_r23_single", "geekbench6_multi"], "geekbench6_single"),
    y: pickFirst(
      category === "phone" || category === "tablet"
        ? ["geekbench6_multi", "cinebench_r23_multi", "stability_pct"]
        : ["cinebench_r23_multi", "geekbench6_multi", "stability_pct"],
      "geekbench6_multi"
    ),
    z: pickFirst(
      category === "phone" || category === "tablet"
        ? ["geekbench6_gpu", "threemark_wle", "threemark_timespy"]
        : ["threemark_timespy", "geekbench6_gpu", "threemark_wle"],
      "geekbench6_gpu"
    ),
  };

  const rawPhysicalTriplet: AxisTriplet = {
    x: pickFirst(
      category === "desktop_pc" || category === "mini_pc"
        ? ["power_load_w", "mem_bandwidth_gbs", "ram_gb"]
        : ["brightness_nits", "refresh_hz", "ram_gb"],
      "brightness_nits"
    ),
    y: pickFirst(
      category === "desktop_pc" || category === "mini_pc"
        ? ["mem_bandwidth_gbs", "power_idle_w", "ram_gb"]
        : ["battery_hours", "battery_wh", "battery_mah", "stability_pct"],
      "battery_hours"
    ),
    z: pickFirst(["weight_g", "price_krw", "noise_dba"], "weight_g"),
  };

  const computeTriplet = ensureMeasuredTriplet(rawComputeTriplet, computePool);
  const physicalTriplet = ensureMeasuredTriplet(rawPhysicalTriplet, physicalPool);

  const hasComputeMetric =
    hasActiveMetric("geekbench6_single") ||
    hasActiveMetric("cinebench_r23_multi") ||
    hasActiveMetric("geekbench6_multi") ||
    hasActiveMetric("geekbench6_gpu") ||
    hasActiveMetric("threemark_timespy");

  const computeRealCount = countRealAxes(computeTriplet);
  const physicalRealCount = countRealAxes(physicalTriplet);
  const preferCompute =
    (isComputeCategory(category) || category === "generic") &&
    hasComputeMetric &&
    computeRealCount >= Math.min(2, physicalRealCount);

  return {
    defaultMode: preferCompute ? "compute" : "physical",
    computeLabel: "01 · 연산 3대 벤치",
    physicalLabel: "02 · 디스플레이 · 물리 3축",
    compute: computeTriplet,
    physical: physicalTriplet,
    availableKeys,
  };
}

// =========================================================================
// Axis Normalization [0..100] -> Cube Space [-0.88..+0.88]
// Includes Perceptual Spread Scaling when max/min > 4x to prevent clumping
// =========================================================================

export interface AxisDomain {
  key: string;
  def: AxisMetricDef;
  min: number;
  max: number;
  scaleMode: "linear" | "perceptual";
  exponent: number; // 1 = pure linear, < 1 = perceptual power compression
  spreadRatio: number;
  ticks: Array<{ norm: number; coord: number; label: string }>;
}

/**
 * Determine adaptive perceptual power exponent when max/min ratio exceeds 4x
 * (e.g. Air M1 vs Mac Studio M4 Max / RTX 5090). Raw values stay 100% untouched.
 */
export function computePerceptualExponent(values: number[]): {
  scaleMode: "linear" | "perceptual";
  exponent: number;
  spreadRatio: number;
} {
  const pos = values.filter((v) => Number.isFinite(v) && v > 0);
  if (pos.length < 2) {
    return { scaleMode: "linear", exponent: 1, spreadRatio: 1 };
  }
  const rawMin = Math.min(...pos);
  const rawMax = Math.max(...pos);
  const spreadRatio = rawMax / rawMin;
  if (!Number.isFinite(spreadRatio) || spreadRatio <= 4) {
    return { scaleMode: "linear", exponent: 1, spreadRatio: Number.isFinite(spreadRatio) ? spreadRatio : 1 };
  }
  // Smooth power compression: 4.1x -> ~0.65, 8x -> ~0.54, 16x -> ~0.45, 30x -> ~0.37
  const exponent = clamp(0.66 / Math.pow(spreadRatio / 4, 0.28), 0.28, 0.66);
  return { scaleMode: "perceptual", exponent, spreadRatio };
}

/**
 * Normalize a raw value onto [0, 100] within [min, max], applying axis inversion when `invert` is true
 * and optional perceptual power compression when `exponent < 1`.
 * Always clamped strictly to [0, 100].
 */
export function normalizeAxisValue(
  value: number,
  min: number,
  max: number,
  invert = false,
  exponent = 1
): number {
  if (!Number.isFinite(value)) return 50;
  const span = max - min;
  if (!Number.isFinite(span) || Math.abs(span) < 1e-9) return 50;

  let raw: number;
  if (exponent !== 1 && Number.isFinite(exponent) && exponent > 0 && min >= 0 && value >= 0 && max > 0) {
    const fVal = Math.pow(value, exponent);
    const fMin = Math.pow(min, exponent);
    const fMax = Math.pow(max, exponent);
    const fSpan = fMax - fMin;
    if (!Number.isFinite(fSpan) || Math.abs(fSpan) < 1e-9) return 50;
    raw = ((fVal - fMin) / fSpan) * 100;
  } else {
    raw = ((value - min) / span) * 100;
  }

  const directed = invert ? 100 - raw : raw;
  return clamp(directed, 0, 100);
}

export function normToCubeCoord(norm0to100: number): number {
  const n = clamp(norm0to100, 0, 100);
  // Map [0, 100] -> [-0.88, +0.88] so nodes stay crisply inside the 3D cube volume
  return -0.88 + (n / 100) * 1.76;
}

function formatTickValue(val: number, unit: string): string {
  if (unit === "f/") return `f/${val.toFixed(1)}`;
  if (unit === "g" && val >= 1000) return `${(val / 1000).toFixed(1)}kg`;
  if (unit === "pts" && val >= 10000) return `${(val / 1000).toFixed(0)}k`;
  if (unit === "pts" && val >= 1000) return `${(val / 1000).toFixed(1)}k`;
  if (unit === "ΔE") return val.toFixed(1);
  if (Number.isInteger(val) || Math.abs(val) >= 20) return `${Math.round(val)}${unit === "pts" ? "" : unit}`;
  return `${val.toFixed(1)}${unit === "pts" ? "" : unit}`;
}

export function buildAxisDomain(key: string, values: number[]): AxisDomain {
  const def: AxisMetricDef = AXIS_METRICS[key] ?? {
    key,
    label: key,
    shortLabel: key,
    code: key.slice(0, 5).toUpperCase(),
    unit: "",
    relatedKeys: [key],
  };

  const valid = values.filter((v) => Number.isFinite(v));
  let minVal = valid.length > 0 ? Math.min(...valid) : 0;
  let maxVal = valid.length > 0 ? Math.max(...valid) : 100;

  const { scaleMode, exponent, spreadRatio } = computePerceptualExponent(valid);

  if (Math.abs(maxVal - minVal) < 1e-6) {
    const pad = Math.max(Math.abs(minVal) * 0.25, 1);
    minVal = Math.max(0, minVal - pad);
    maxVal = maxVal + pad;
  } else if (scaleMode === "perceptual" && minVal >= 0) {
    // Pad in perceptual space so low-tier nodes never collapse against 0
    const fMin0 = Math.pow(minVal, exponent);
    const fMax0 = Math.pow(maxVal, exponent);
    const fPad = (fMax0 - fMin0) * 0.065;
    minVal = Math.pow(Math.max(0, fMin0 - fPad), 1 / exponent);
    maxVal = Math.pow(fMax0 + fPad, 1 / exponent);
  } else {
    const pad = (maxVal - minVal) * 0.08;
    minVal = Math.max(0, minVal - pad);
    maxVal = maxVal + pad;
  }

  const ticks = [0, 50, 100].map((norm) => {
    const ratio = def.invert ? 1 - norm / 100 : norm / 100;
    let raw: number;
    if (scaleMode === "perceptual" && minVal >= 0) {
      const fMin = Math.pow(minVal, exponent);
      const fMax = Math.pow(maxVal, exponent);
      raw = Math.pow(Math.max(0, fMin + ratio * (fMax - fMin)), 1 / exponent);
    } else {
      raw = minVal + ratio * (maxVal - minVal);
    }
    return {
      norm,
      coord: normToCubeCoord(norm),
      label: formatTickValue(raw, def.unit),
    };
  });

  return { key, def, min: minVal, max: maxVal, scaleMode, exponent, spreadRatio, ticks };
}

export interface PlottedConstellationNode {
  peer: ConstellationPeer;
  role: "primary" | "compareA" | "compareB" | "peer";
  pos: Vec3;
  normX: number;
  normY: number;
  normZ: number;
  rawX: number | null;
  rawY: number | null;
  rawZ: number | null;
  partial: boolean; // true if one axis was missing and centered as neutral
}

export interface ConstellationScene {
  axisX: AxisDomain;
  axisY: AxisDomain;
  axisZ: AxisDomain;
  nodes: PlottedConstellationNode[];
  deltaSummary: string | null;
}

/**
 * Compute normalized 3D coordinates for active target(s) + ecosystem peers on the chosen 3 axes.
 * Zero fabricated numbers: peers missing >= 2 of the 3 chosen axes are omitted from this view.
 */
export function buildConstellationScene(
  mode: "landing" | "single" | "compare",
  primaryPeer: ConstellationPeer | null,
  secondaryPeer: ConstellationPeer | null,
  backgroundPeers: ConstellationPeer[],
  axes: AxisTriplet
): ConstellationScene {
  const activeIds = new Set<string>();
  const candidates: Array<{ peer: ConstellationPeer; role: PlottedConstellationNode["role"] }> = [];

  if (mode === "compare" && primaryPeer && secondaryPeer) {
    activeIds.add(primaryPeer.name.toLowerCase());
    activeIds.add(secondaryPeer.name.toLowerCase());
    candidates.push({ peer: primaryPeer, role: "compareA" });
    candidates.push({ peer: secondaryPeer, role: "compareB" });
  } else if (mode === "single" && primaryPeer) {
    activeIds.add(primaryPeer.name.toLowerCase());
    candidates.push({ peer: primaryPeer, role: "primary" });
  }

  const fullPeers: Array<{ peer: ConstellationPeer; role: PlottedConstellationNode["role"] }> = [];
  const partialPeers: Array<{ peer: ConstellationPeer; role: PlottedConstellationNode["role"] }> = [];

  for (const peer of backgroundPeers) {
    const key = peer.name.toLowerCase();
    if (activeIds.has(key)) continue;
    activeIds.add(key);

    const presentCount =
      (typeof peer.metrics[axes.x] === "number" ? 1 : 0) +
      (typeof peer.metrics[axes.y] === "number" ? 1 : 0) +
      (typeof peer.metrics[axes.z] === "number" ? 1 : 0);

    // Strictly prefer peers with all 3 genuine measured axes (zero phantom 50% placement)
    if (presentCount === 3) {
      fullPeers.push({ peer, role: "peer" });
    } else if (presentCount === 2) {
      partialPeers.push({ peer, role: "peer" });
    }
  }

  // Only include 2-of-3 partial peers if fewer than 5 full 3/3 peers exist (e.g., niche camera/audio axes)
  const activeEntries = candidates;
  const bgEntries = (fullPeers.length >= 5 ? fullPeers : [...fullPeers, ...partialPeers]).slice(0, 16);

  const finalEntries = [...activeEntries, ...bgEntries];

  const valsX = finalEntries
    .map((e) => e.peer.metrics[axes.x])
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const valsY = finalEntries
    .map((e) => e.peer.metrics[axes.y])
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const valsZ = finalEntries
    .map((e) => e.peer.metrics[axes.z])
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));

  const axisX = buildAxisDomain(axes.x, valsX);
  const axisY = buildAxisDomain(axes.y, valsY);
  const axisZ = buildAxisDomain(axes.z, valsZ);

  const nodes: PlottedConstellationNode[] = finalEntries.map(({ peer, role }) => {
    const rawX = typeof peer.metrics[axes.x] === "number" ? peer.metrics[axes.x] : null;
    const rawY = typeof peer.metrics[axes.y] === "number" ? peer.metrics[axes.y] : null;
    const rawZ = typeof peer.metrics[axes.z] === "number" ? peer.metrics[axes.z] : null;

    const normX =
      rawX !== null ? normalizeAxisValue(rawX, axisX.min, axisX.max, axisX.def.invert, axisX.exponent) : 50;
    const normY =
      rawY !== null ? normalizeAxisValue(rawY, axisY.min, axisY.max, axisY.def.invert, axisY.exponent) : 50;
    const normZ =
      rawZ !== null ? normalizeAxisValue(rawZ, axisZ.min, axisZ.max, axisZ.def.invert, axisZ.exponent) : 50;

    return {
      peer,
      role,
      pos: {
        x: normToCubeCoord(normX),
        y: normToCubeCoord(normY),
        z: normToCubeCoord(normZ),
      },
      normX,
      normY,
      normZ,
      rawX,
      rawY,
      rawZ,
      partial: rawX === null || rawY === null || rawZ === null,
    };
  });

  // Build concise 3D delta capsule string for compare mode (e.g., "Y +78% · Z +68%")
  let deltaSummary: string | null = null;
  if (mode === "compare" && primaryPeer && secondaryPeer) {
    const parts: Array<{ tag: string; absPct: number; text: string }> = [];
    const axisList: Array<{ tag: string; domain: AxisDomain }> = [
      { tag: "X", domain: axisX },
      { tag: "Y", domain: axisY },
      { tag: "Z", domain: axisZ },
    ];
    for (const { tag, domain } of axisList) {
      const aVal = primaryPeer.metrics[domain.key];
      const bVal = secondaryPeer.metrics[domain.key];
      if (typeof aVal === "number" && typeof bVal === "number" && aVal !== 0) {
        const rawPct = Math.round(((bVal - aVal) / Math.abs(aVal)) * 100);
        const safePct = aVal > 0 && bVal >= 0 && rawPct < -99 ? -99 : rawPct;
        if (domain.key === "weight_g" && aVal > 0 && bVal > 0 && Math.abs(bVal - aVal) >= 20) {
          const diffG = bVal - aVal;
          const absG = Math.abs(diffG);
          const diffText =
            absG >= 1000
              ? `${diffG > 0 ? "+" : ""}${(diffG / 1000).toFixed(2).replace(/\.?0+$/, "")}kg`
              : `${diffG > 0 ? "+" : ""}${Math.round(diffG)}g`;
          parts.push({
            tag,
            absPct: Math.min(200, Math.abs(rawPct)),
            text: `${tag} ${diffText}`,
          });
        } else if (Math.abs(safePct) >= 1) {
          const ratio = aVal > 0 && bVal > 0 ? bVal / aVal : null;
          const text =
            !domain.def.invert && ratio !== null && ratio >= 2.0
              ? `${tag} ${ratio.toFixed(2)}×`
              : `${tag} ${safePct > 0 ? "+" : ""}${safePct}%`;
          parts.push({
            tag,
            absPct: Math.abs(safePct),
            text,
          });
        }
      }
    }
    if (parts.length > 0) {
      deltaSummary = parts
        .sort((a, b) => b.absPct - a.absPct)
        .slice(0, 2)
        .map((p) => p.text)
        .join(" · ");
    } else {
      deltaSummary = "Δ 0%";
    }
  }

  return { axisX, axisY, axisZ, nodes, deltaSummary };
}
