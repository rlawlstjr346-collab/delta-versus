import { makeShortDeviceLabel } from "./constellation";
import type { RefurbishedGuide } from "./refurbished";
import type { CategoryKey, DeviceProfile } from "./types";

export const PINNED_DEVICE_STORAGE_KEY = "delta:pinned-market-device:v1";
export const LEGACY_VERIFIED_DEVICE_STORAGE_KEY = "delta:verified-my-device:v1";

export interface PinnedMarketDevice {
  /** Official verified market model name (e.g. "Apple MacBook Air 13 (M1, 2020)") */
  name: string;
  /** Compact short label for top header capsule (e.g. "Air M1") */
  shortLabel: string;
  brand: string | null;
  category: CategoryKey;
  /** Confirmed active option summary (e.g. "M1 · 8GB RAM") */
  optionSummary: string | null;
  cpu: string | null;
  gpu: string | null;
  ramGB: number | null;
  /** Exact A-grade used resale midpoint in 만원 derived from the device's verified RefurbishedGuide */
  usedManwon: number;
  /** Formatted A-grade used band text (e.g. "62~72만원") */
  usedBandText: string;
  pinnedAt: string;
}

function findSpecValue(profile: DeviceProfile, key: string): { value: string | null; rawNumber: number | null } {
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.key === key) {
        return { value: item.value, rawNumber: item.rawNumber };
      }
    }
  }
  return { value: null, rawNumber: null };
}

/**
 * Deterministically builds a zero-error `PinnedMarketDevice` snapshot from a verified market
 * `DeviceProfile` and its live-recalculated `RefurbishedGuide` (A-grade midpoint resale value).
 */
export function createPinnedMarketDevice(
  profile: DeviceProfile,
  refurbGuide: RefurbishedGuide,
  optionSummary?: string | null
): PinnedMarketDevice {
  const gradeA = refurbGuide.grades.find((g) => g.grade === "A급") ?? refurbGuide.grades[0];
  const usedManwon = gradeA
    ? Math.round((gradeA.minManwon + gradeA.maxManwon) / 2)
    : Math.max(10, Math.round(refurbGuide.baseNewManwon * 0.72));
  const usedBandText = gradeA?.priceText ?? `약 ${usedManwon.toLocaleString("ko-KR")}만원`;

  const chip = findSpecValue(profile, "chipset");
  const gpu = findSpecValue(profile, "gpu");
  const ram = findSpecValue(profile, "ram_gb");

  return {
    name: profile.device.name,
    shortLabel: makeShortDeviceLabel(profile.device.name),
    brand: profile.device.brand,
    category: profile.device.category,
    optionSummary: optionSummary?.trim() || null,
    cpu: chip.value,
    gpu: gpu.value,
    ramGB: ram.rawNumber ?? profile.device.specPin?.ramGb ?? null,
    usedManwon,
    usedBandText,
    pinnedAt: new Date().toISOString(),
  };
}

/**
 * Loads the pinned market device from `localStorage` (`delta:pinned-market-device:v1`)
 * and automatically cleans up any legacy `delta:verified-my-device:v1` key.
 */
export function loadPinnedMarketDevice(): PinnedMarketDevice | null {
  if (typeof window === "undefined") return null;
  try {
    // Always purge deprecated legacy terminal-verified key
    if (window.localStorage.getItem(LEGACY_VERIFIED_DEVICE_STORAGE_KEY) !== null) {
      window.localStorage.removeItem(LEGACY_VERIFIED_DEVICE_STORAGE_KEY);
    }

    const raw = window.localStorage.getItem(PINNED_DEVICE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PinnedMarketDevice>;
    if (
      !parsed ||
      typeof parsed.name !== "string" ||
      !parsed.name.trim() ||
      typeof parsed.usedManwon !== "number" ||
      !Number.isFinite(parsed.usedManwon) ||
      parsed.usedManwon <= 0
    ) {
      return null;
    }

    return {
      name: parsed.name.trim(),
      shortLabel:
        typeof parsed.shortLabel === "string" && parsed.shortLabel.trim()
          ? parsed.shortLabel.trim()
          : makeShortDeviceLabel(parsed.name.trim()),
      brand: typeof parsed.brand === "string" ? parsed.brand : null,
      category: (parsed.category as CategoryKey) ?? "generic",
      optionSummary: typeof parsed.optionSummary === "string" ? parsed.optionSummary : null,
      cpu: typeof parsed.cpu === "string" ? parsed.cpu : null,
      gpu: typeof parsed.gpu === "string" ? parsed.gpu : null,
      ramGB: typeof parsed.ramGB === "number" ? parsed.ramGB : null,
      usedManwon: Math.round(parsed.usedManwon),
      usedBandText:
        typeof parsed.usedBandText === "string" && parsed.usedBandText.trim()
          ? parsed.usedBandText.trim()
          : `약 ${Math.round(parsed.usedManwon).toLocaleString("ko-KR")}만원`,
      pinnedAt: typeof parsed.pinnedAt === "string" ? parsed.pinnedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function savePinnedMarketDevice(device: PinnedMarketDevice): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LEGACY_VERIFIED_DEVICE_STORAGE_KEY);
    window.localStorage.setItem(PINNED_DEVICE_STORAGE_KEY, JSON.stringify(device));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function clearPinnedMarketDevice(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PINNED_DEVICE_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_VERIFIED_DEVICE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
