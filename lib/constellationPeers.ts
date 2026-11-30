import {
  detectStandaloneSiliconKind,
  enrichProfileWithSilicon,
  getAllStandaloneSiliconProfiles,
} from "./benchmarks/siliconDb";
import { profileToConstellationPeer } from "./constellation";
import { DEVICE_SEEDS } from "./seeds";
import type { CategoryKey, ConstellationPeer, DeviceProfile } from "./types";

const ADJACENT_CATEGORIES: Record<CategoryKey, CategoryKey[]> = {
  laptop: ["mini_pc", "desktop_pc", "tablet", "umpc", "phone"],
  desktop_pc: ["mini_pc", "laptop", "umpc", "tablet"],
  mini_pc: ["desktop_pc", "laptop", "tablet", "umpc"],
  tablet: ["laptop", "phone", "umpc", "mini_pc"],
  phone: ["tablet", "laptop", "umpc"],
  umpc: ["laptop", "tablet", "phone", "mini_pc", "desktop_pc"],
  headphone: ["earbuds", "music_instrument", "phone", "tablet"],
  earbuds: ["headphone", "phone", "tablet"],
  audio_interface: ["music_instrument", "headphone", "laptop"],
  music_instrument: ["audio_interface", "headphone", "tablet", "laptop", "umpc"],
  camera_digital: ["camera_film", "action_cam", "phone", "headphone"],
  camera_film: ["camera_digital", "action_cam", "phone"],
  action_cam: ["camera_digital", "camera_film", "phone"],
  lens: ["camera_digital", "camera_film"],
  monitor: ["laptop", "desktop_pc", "tablet"],
  keyboard: ["laptop", "desktop_pc"],
  drone: ["action_cam", "camera_digital"],
  wearable: ["earbuds", "phone", "headphone"],
  nas: ["mini_pc", "desktop_pc"],
  generic: ["laptop", "tablet", "phone"],
};

let cachedCatalog: ConstellationPeer[] | null = null;

export function getAllIndexedPeers(): ConstellationPeer[] {
  if (cachedCatalog) return cachedCatalog;

  const seen = new Set<string>();
  const peers: ConstellationPeer[] = [];

  for (const seed of DEVICE_SEEDS) {
    const key = seed.device.name.toLowerCase().trim();
    if (seen.has(key)) continue;
    seen.add(key);

    const enriched = enrichProfileWithSilicon(structuredClone(seed));
    peers.push(profileToConstellationPeer(enriched));
  }

  cachedCatalog = peers;
  return peers;
}

/**
 * Select 12~16 real ecosystem reference peers for a queried device (or pair) without duplicating active devices.
 * Prioritizes same category -> adjacent categories -> general hardware catalog.
 */
export function selectEcosystemPeers(
  primary: DeviceProfile | null,
  secondary: DeviceProfile | null = null,
  limit = 16
): ConstellationPeer[] {
  const catalog = getAllIndexedPeers();
  if (!primary) {
    // Landing showcase: curated cross-tier compute ecosystem (laptops, desktop, tablets, phones, UMPC)
    const landingCats = new Set<CategoryKey>(["laptop", "mini_pc", "desktop_pc", "tablet", "phone", "umpc"]);
    return catalog.filter((p) => landingCats.has(p.category)).slice(0, limit);
  }

  const exclude = new Set<string>([primary.device.name.toLowerCase().trim()]);
  if (secondary) exclude.add(secondary.device.name.toLowerCase().trim());

  // Auto-populate GPU-only or CPU/SoC-only constellation peers for standalone silicon queries
  const primarySiliconKind = detectStandaloneSiliconKind(primary);
  const secondarySiliconKind = detectStandaloneSiliconKind(secondary);
  if (primarySiliconKind === "gpu" || (primarySiliconKind === null && secondarySiliconKind === "gpu")) {
    const gpuPeers = getAllStandaloneSiliconProfiles(["gpu"])
      .map(profileToConstellationPeer)
      .filter((p) => !exclude.has(p.name.toLowerCase().trim()));
    return gpuPeers.slice(0, limit);
  }
  if (primarySiliconKind === "cpu" || (primarySiliconKind === null && secondarySiliconKind === "cpu")) {
    const cpuPeers = getAllStandaloneSiliconProfiles(["x86_cpu", "apple_soc"])
      .map(profileToConstellationPeer)
      .filter((p) => !exclude.has(p.name.toLowerCase().trim()));
    return cpuPeers.slice(0, limit);
  }

  const primaryCat = primary.device.category;
  const secondaryCat = secondary?.device.category ?? null;
  const adjacent = ADJACENT_CATEGORIES[primaryCat] ?? [];

  const ranked = catalog
    .filter((p) => !exclude.has(p.name.toLowerCase().trim()))
    .map((peer, idx) => {
      let tier = 3;
      if (peer.category === primaryCat || (secondaryCat && peer.category === secondaryCat)) {
        tier = 0;
      } else {
        const adjIdx = adjacent.indexOf(peer.category);
        if (adjIdx >= 0) {
          tier = 1 + adjIdx * 0.1;
        }
      }
      return { peer, tier, idx };
    })
    .sort((a, b) => a.tier - b.tier || a.idx - b.idx);

  return ranked.slice(0, limit).map((r) => r.peer);
}
