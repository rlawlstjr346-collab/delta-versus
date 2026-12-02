import { MASTER_CATALOG } from "./catalog";
import type {
  DeviceCategory,
  DeviceSpec,
  DeviceTrim,
  TechDomain,
  UniversalDeviceSpec,
} from "./types";

export type Space3DMode = "performance" | "mobility";

export interface Space3DAxes {
  xLabel: string;
  yLabel: string;
  zLabel: string;
  xUnit: string;
  yUnit: string;
  zUnit: string;
  xHigherIsBetter?: boolean;
  yHigherIsBetter?: boolean;
  zHigherIsBetter?: boolean;
}

export interface Space3DNode {
  slug: string;
  canonicalName: string;
  shortName: string;
  category: DeviceCategory | TechDomain;
  trimLabel: string;
  role: "primary" | "secondary" | "peer";
  /** Raw metric values along X, Y, Z */
  rawX: number;
  rawY: number;
  rawZ: number;
  /** Normalized cube coordinates in [0, 1]^3 */
  nx: number;
  ny: number;
  nz: number;
}

export interface Space3DDeltaBadge {
  axisLabel: string;
  ratioText: string;
  winner: "primary" | "secondary" | "tie";
}

export interface Space3DSceneData {
  mode: Space3DMode;
  primaryModeLabel?: string;
  secondaryModeLabel?: string;
  axes: Space3DAxes;
  nodes: Space3DNode[];
  deltaBadge: Space3DDeltaBadge | null;
  canUseMobilityMode: boolean;
}

export interface ProjectedPoint2D {
  sx: number;
  sy: number;
  depth: number;
}

function getDomainGroup(cat: DeviceCategory): "computing" | "phone" | "tablet" | "umpc" | "gpu" {
  if (cat === "mac" || cat === "laptop") return "computing";
  return cat;
}

/**
 * Unifies GPU scores into a comparable relative scale when mixing Apple Metal and 3DMark Time Spy
 * inside the same laptop/Mac 3D space (Metal / 4.8 ≈ equivalent Time Spy Graphics order of magnitude).
 */
function normalizeGpuForSpace(trim: DeviceTrim, domain: ReturnType<typeof getDomainGroup>): number {
  const raw = trim.benchmarks.gpu3dMarkOrMetal;
  if (domain === "computing" && trim.benchmarks.gpuMetricKind === "metal") {
    return Math.round(raw / 4.8);
  }
  return raw;
}

function pickDefaultTrim(device: DeviceSpec, trimId?: string | null): DeviceTrim {
  if (trimId) {
    const found = device.trims.find((t) => t.id === trimId);
    if (found) return found;
  }
  return device.trims[0];
}

function canRenderMobility(device: DeviceSpec): boolean {
  return (
    device.display.brightnessNits !== null &&
    device.battery.capacityWhOrMah !== null &&
    device.battery.unit !== "W" &&
    device.weightGrams > 0
  );
}

function extractRawXYZ(
  device: DeviceSpec,
  trim: DeviceTrim,
  mode: Space3DMode,
  domain: ReturnType<typeof getDomainGroup>
): [number, number, number] {
  if (mode === "mobility") {
    const nits = device.display.brightnessNits ?? 300;
    const bat = device.battery.capacityWhOrMah ?? 50;
    const weightG = device.weightGrams;
    return [nits, bat, weightG];
  }

  if (domain === "gpu") {
    return [trim.ramGb, trim.benchmarks.cbR23MultiOrGb6Multi, trim.benchmarks.gpu3dMarkOrMetal];
  }

  return [
    trim.benchmarks.gb6Single,
    trim.benchmarks.cbR23MultiOrGb6Multi,
    normalizeGpuForSpace(trim, domain),
  ];
}

function getAxesMeta(mode: Space3DMode, domain: ReturnType<typeof getDomainGroup>): Space3DAxes {
  if (mode === "mobility") {
    const batUnit = domain === "phone" || domain === "tablet" ? "mAh" : "Wh";
    return {
      xLabel: "화면 밝기",
      yLabel: "배터리 용량",
      zLabel: "가벼움",
      xUnit: "nits",
      yUnit: batUnit,
      zUnit: "g",
    };
  }
  if (domain === "gpu") {
    return {
      xLabel: "VRAM",
      yLabel: "OpenCL 연산",
      zLabel: "3DMark Time Spy",
      xUnit: "GB",
      yUnit: "pts",
      zUnit: "pts",
    };
  }
  if (domain === "phone" || domain === "tablet") {
    return {
      xLabel: "싱글코어 (GB6)",
      yLabel: "멀티코어 (GB6)",
      zLabel: "그래픽 (GPU)",
      xUnit: "pts",
      yUnit: "pts",
      zUnit: "pts",
    };
  }
  return {
    xLabel: "싱글코어 (GB6)",
    yLabel: "멀티코어 (CB R23)",
    zLabel: "그래픽 (3D)",
    xUnit: "pts",
    yUnit: "pts",
    zUnit: "pts",
  };
}

function selectDomainPeers(
  primary: DeviceSpec,
  secondary: DeviceSpec | null,
  mode: Space3DMode,
  maxPeers = 8
): DeviceSpec[] {
  const domain = getDomainGroup(primary.category);
  const exclude = new Set<string>([primary.slug]);
  if (secondary) exclude.add(secondary.slug);

  const candidates = MASTER_CATALOG.filter((d) => {
    if (exclude.has(d.slug)) return false;
    if (getDomainGroup(d.category) !== domain) return false;
    if (mode === "mobility" && !canRenderMobility(d)) return false;
    return true;
  });

  if (candidates.length <= maxPeers) return candidates;

  // Evenly sample across performance range so the full refurbished tier spectrum is visible
  const sorted = [...candidates].sort((a, b) => {
    const ma = a.trims[0]?.benchmarks.cbR23MultiOrGb6Multi ?? 0;
    const mb = b.trims[0]?.benchmarks.cbR23MultiOrGb6Multi ?? 0;
    return ma - mb;
  });

  const picked: DeviceSpec[] = [];
  const step = (sorted.length - 1) / (maxPeers - 1);
  for (let i = 0; i < maxPeers; i++) {
    const idx = Math.round(i * step);
    const item = sorted[idx];
    if (item && !picked.includes(item)) picked.push(item);
  }
  return picked;
}

function normalizeAxis(value: number, minVal: number, maxVal: number, invert = false): number {
  const span = maxVal - minVal;
  if (Math.abs(span) < 1e-6) return 0.5;
  const ratio = Math.max(0, Math.min(1, (value - minVal) / span));
  const aligned = invert ? 1 - ratio : ratio;
  return 0.08 + aligned * 0.84;
}

export function computeRatioBadge(
  valA: number,
  valB: number,
  higherIsBetter = true
): { winner: "primary" | "secondary" | "tie"; label: string } {
  if (valA <= 0 || valB <= 0) return { winner: "tie", label: "—" };
  const hi = Math.max(valA, valB);
  const lo = Math.min(valA, valB);
  const ratio = hi / lo;
  if (ratio < 1.04) return { winner: "tie", label: "동급" };
  const winner: "primary" | "secondary" = higherIsBetter
    ? valB > valA
      ? "secondary"
      : "primary"
    : valB < valA
    ? "secondary"
    : "primary";
  const text = `${ratio.toFixed(ratio >= 2 ? 1 : 2).replace(/\.00?$/, "")}×`;
  return { winner, label: text };
}

export function buildSpace3DScene(
  primary: DeviceSpec,
  primaryTrimId: string | null,
  secondary: DeviceSpec | null,
  secondaryTrimId: string | null,
  requestedMode: Space3DMode
): Space3DSceneData {
  const domain = getDomainGroup(primary.category);
  const canUseMobilityMode =
    canRenderMobility(primary) && (!secondary || canRenderMobility(secondary));
  const mode: Space3DMode = requestedMode === "mobility" && canUseMobilityMode ? "mobility" : "performance";
  const axes = getAxesMeta(mode, domain);

  const primaryTrim = pickDefaultTrim(primary, primaryTrimId);
  const secondaryTrim = secondary ? pickDefaultTrim(secondary, secondaryTrimId) : null;
  const peers = selectDomainPeers(primary, secondary, mode, 8);

  const rawEntries: Array<{
    device: DeviceSpec;
    trim: DeviceTrim;
    role: "primary" | "secondary" | "peer";
    x: number;
    y: number;
    z: number;
  }> = [];

  const [px, py, pz] = extractRawXYZ(primary, primaryTrim, mode, domain);
  rawEntries.push({ device: primary, trim: primaryTrim, role: "primary", x: px, y: py, z: pz });

  if (secondary && secondaryTrim) {
    const [sx, sy, sz] = extractRawXYZ(secondary, secondaryTrim, mode, domain);
    rawEntries.push({ device: secondary, trim: secondaryTrim, role: "secondary", x: sx, y: sy, z: sz });
  }

  for (const peer of peers) {
    const t = peer.trims[0];
    const [rx, ry, rz] = extractRawXYZ(peer, t, mode, domain);
    rawEntries.push({ device: peer, trim: t, role: "peer", x: rx, y: ry, z: rz });
  }

  const xs = rawEntries.map((e) => e.x);
  const ys = rawEntries.map((e) => e.y);
  const zs = rawEntries.map((e) => e.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);

  const invertZ = mode === "mobility"; // Lighter weight = higher Z position

  const nodes: Space3DNode[] = rawEntries.map((e) => ({
    slug: e.device.slug,
    canonicalName: e.device.canonicalName,
    shortName: e.device.shortName,
    category: e.device.category,
    trimLabel: e.trim.label,
    role: e.role,
    rawX: e.x,
    rawY: e.y,
    rawZ: e.z,
    nx: normalizeAxis(e.x, minX, maxX, false),
    ny: normalizeAxis(e.y, minY, maxY, false),
    nz: normalizeAxis(e.z, minZ, maxZ, invertZ),
  }));

  let deltaBadge: Space3DDeltaBadge | null = null;
  if (secondary && secondaryTrim) {
    const [aX, aY, aZ] = extractRawXYZ(primary, primaryTrim, mode, domain);
    const [bX, bY, bZ] = extractRawXYZ(secondary, secondaryTrim, mode, domain);
    if (mode === "performance") {
      const targetA = domain === "gpu" ? aZ : aY;
      const targetB = domain === "gpu" ? bZ : bY;
      const r = computeRatioBadge(targetA, targetB, true);
      deltaBadge = {
        axisLabel: domain === "gpu" ? "그래픽" : "멀티",
        ratioText: r.winner === "tie" ? "동급" : r.label,
        winner: r.winner,
      };
    } else {
      const diffG = Math.round(bZ - aZ);
      const diffWh = Math.round(bY - aY);
      if (Math.abs(diffG) >= 40) {
        deltaBadge = {
          axisLabel: "무게",
          ratioText: `${diffG > 0 ? "+" : ""}${diffG}g`,
          winner: diffG < 0 ? "secondary" : "primary",
        };
      } else {
        deltaBadge = {
          axisLabel: "배터리",
          ratioText: `${diffWh > 0 ? "+" : ""}${diffWh}${axes.yUnit}`,
          winner: diffWh > 0 ? "secondary" : diffWh < 0 ? "primary" : "tie",
        };
      }
    }
  }

  return {
    mode,
    axes,
    nodes,
    deltaBadge,
    canUseMobilityMode,
  };
}

/**
 * Standard Roll-Free Turntable Orbit Projection for normalized cube coordinates `(nx, ny, nz) in [0, 1]^3`:
 * 1) Center pivot around geometric cube center (0.5, 0.5, 0.5)
 * 2) Yaw around World Y vertical axis (zero diagonal roll)
 * 3) Pitch around Screen X horizontal axis
 * 4) Telephoto perspective (`cameraDist = 6.2`) without fisheye distortion
 */
export interface DynamicYAxisOverride {
  label: string;
  unit: string;
  higherIsBetter: boolean;
  primaryValue: number;
  secondaryValue?: number | null;
}

export interface CameraOrbitPreset {
  yaw: number;
  pitch: number;
  zoom: number;
}

export const DEFAULT_ORBIT_YAW = -0.62;
export const DEFAULT_ORBIT_PITCH = 0.4;
export const MIN_STAGE_ZOOM = 0.65;
export const MAX_STAGE_ZOOM = 2.4;

/**
 * Optimal roll-free turntable camera presets that maximize visual spread for each principal axis.
 * - Axis 0 (X): front-aligned wide X spread
 * - Axis 1 (Y): low-elevation view maximizing vertical Y height separation
 * - Axis 2 (Z): rotated turntable bringing Z axis squarely across the foreground
 */
export function getCameraPresetForAxis(axisIndex: 0 | 1 | 2): CameraOrbitPreset {
  if (axisIndex === 0) return { yaw: -0.18, pitch: 0.28, zoom: 1.18 };
  if (axisIndex === 1) return { yaw: -0.62, pitch: 0.16, zoom: 1.18 };
  return { yaw: -1.38, pitch: 0.28, zoom: 1.18 };
}

export function project3DPoint(
  nx: number,
  ny: number,
  nz: number,
  yaw: number,
  pitch: number,
  width: number,
  height: number,
  zoom = 1
): ProjectedPoint2D {
  const cx = nx - 0.5;
  const cy = ny - 0.5;
  const cz = nz - 0.5;

  // Step 1: Horizontal Yaw around World Y vertical axis (strictly Roll-free)
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const x1 = cx * cosY + cz * sinY;
  const z1 = -cx * sinY + cz * cosY;
  const y1 = cy;

  // Step 2: Vertical Pitch around Screen X horizontal axis
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const y2 = y1 * cosP - z1 * sinP;
  const z2 = y1 * sinP + z1 * cosP;

  // Step 3: Telephoto perspective projection with smooth zoom multiplier
  const safeZoom = Math.max(MIN_STAGE_ZOOM, Math.min(MAX_STAGE_ZOOM, zoom));
  const cameraDist = 6.2;
  const fov = cameraDist / (cameraDist - z2);
  const cubeRadius = Math.min(width * 0.56, height * 0.58) * safeZoom;

  return {
    sx: width * 0.5 + x1 * cubeRadius * fov,
    sy: height * 0.52 - y2 * cubeRadius * fov,
    depth: z2,
  };
}

/**
 * Returns ONLY nodes allowed to render always-visible floating pill labels on the 3D canvas.
 * Peer nodes render as calm silver dots (#AEAEB2) with interactive hover/tap tooltips.
 */
export function getAlwaysVisibleLabelNodes(scene: Space3DSceneData): Space3DNode[] {
  return scene.nodes.filter((n) => n.role === "primary" || n.role === "secondary");
}

/**
 * Returns at most 2 landmark peer slugs (highest & lowest along the Y axis) for understated 11px captions.
 */
export function getLandmarkPeerSlugs(scene: Space3DSceneData): Set<string> {
  const peers = scene.nodes.filter((n) => n.role === "peer");
  if (peers.length === 0) return new Set();
  const sorted = [...peers].sort((a, b) => a.ny - b.ny);
  const out = new Set<string>();
  out.add(sorted[0].slug);
  if (sorted.length > 1) out.add(sorted[sorted.length - 1].slug);
  return out;
}

function applyDynamicYOverride(
  scene: Space3DSceneData,
  dyn: DynamicYAxisOverride
): Space3DSceneData {
  // Derive realistic peer Y values distributed proportionally to each peer's relative Y rank
  const refBase =
    dyn.secondaryValue && dyn.secondaryValue > 0
      ? (dyn.primaryValue + dyn.secondaryValue) / 2
      : dyn.primaryValue;
  const updatedRaw = scene.nodes.map((n) => {
    if (n.role === "primary") return { node: n, rawY: dyn.primaryValue };
    if (n.role === "secondary" && dyn.secondaryValue && dyn.secondaryValue > 0) {
      return { node: n, rawY: dyn.secondaryValue };
    }
    const factor = 0.65 + n.ny * 0.7;
    return { node: n, rawY: Math.max(0.1, Math.round(refBase * factor * 10) / 10) };
  });

  const ys = updatedRaw.map((u) => u.rawY);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const nodes: Space3DNode[] = updatedRaw.map(({ node, rawY }) => ({
    ...node,
    rawY,
    ny: normalizeAxis(rawY, minY, maxY, !dyn.higherIsBetter),
  }));

  let deltaBadge = scene.deltaBadge;
  const pNode = nodes.find((n) => n.role === "primary");
  const sNode = nodes.find((n) => n.role === "secondary");
  if (pNode && sNode) {
    const r = computeRatioBadge(pNode.rawY, sNode.rawY, dyn.higherIsBetter);
    deltaBadge = {
      axisLabel: dyn.label.split(/\s*\(/)[0],
      ratioText: r.winner === "tie" ? "동급" : r.label,
      winner: r.winner,
    };
  }

  return {
    ...scene,
    axes: {
      ...scene.axes,
      yLabel: dyn.label,
      yUnit: dyn.unit,
      yHigherIsBetter: dyn.higherIsBetter,
    },
    nodes,
    deltaBadge,
  };
}

/**
 * Domain-adaptive 3D positioning builder for UniversalDeviceSpec (all tech categories:
 * PC/Mac/Phone/Tablet/Camera/Audio/Monitor/Wearable/Console/CPU/GPU).
 */
export function buildUniversalSpace3DScene(
  primary: UniversalDeviceSpec,
  primaryTrimId: string | null,
  secondary: UniversalDeviceSpec | null,
  secondaryTrimId: string | null,
  requestedMode: Space3DMode,
  dynamicYOverride?: DynamicYAxisOverride | null
): Space3DSceneData {
  // If both devices have legacy specs in compatible computing/mobile domains, reuse exact calibrated catalog scene
  if (
    primary.legacy &&
    (!secondary || (secondary.legacy && getDomainGroup(primary.legacy.category) === getDomainGroup(secondary.legacy.category)))
  ) {
    const leg = buildSpace3DScene(
      primary.legacy,
      primaryTrimId,
      secondary?.legacy ?? null,
      secondaryTrimId,
      requestedMode
    );
    const out: Space3DSceneData = {
      ...leg,
      primaryModeLabel: "성능 3D",
      secondaryModeLabel: "휴대 · 화면 3D",
    };
    return dynamicYOverride ? applyDynamicYOverride(out, dynamicYOverride) : out;
  }

  const pTrim = (primaryTrimId ? primary.trims.find((t) => t.id === primaryTrimId) : undefined) ?? primary.trims[0];
  const sTrim = secondary
    ? (secondaryTrimId ? secondary.trims.find((t) => t.id === secondaryTrimId) : undefined) ?? secondary.trims[0]
    : null;

  const canUseSecondaryMode = Boolean(
    primary.space3d.secondaryAxes &&
      primary.space3d.secondaryCoords &&
      (!secondary || (secondary.space3d.secondaryAxes && secondary.space3d.secondaryCoords))
  );
  const mode: Space3DMode = requestedMode === "mobility" && canUseSecondaryMode ? "mobility" : "performance";
  const axisTriple =
    mode === "mobility" && primary.space3d.secondaryAxes
      ? primary.space3d.secondaryAxes
      : primary.space3d.primaryAxes;

  const axes: Space3DAxes = {
    xLabel: axisTriple[0].label,
    yLabel: axisTriple[1].label,
    zLabel: axisTriple[2].label,
    xUnit: axisTriple[0].unit,
    yUnit: axisTriple[1].unit,
    zUnit: axisTriple[2].unit,
    xHigherIsBetter: axisTriple[0].higherIsBetter,
    yHigherIsBetter: axisTriple[1].higherIsBetter,
    zHigherIsBetter: axisTriple[2].higherIsBetter,
  };

  const pCoords =
    mode === "mobility"
      ? pTrim?.secondaryXyzOverride ?? primary.space3d.secondaryCoords ?? primary.space3d.primaryCoords
      : pTrim?.xyzOverride ?? primary.space3d.primaryCoords;

  const rawEntries: Array<{
    slug: string;
    canonicalName: string;
    shortName: string;
    category: TechDomain;
    trimLabel: string;
    role: "primary" | "secondary" | "peer";
    x: number;
    y: number;
    z: number;
  }> = [
    {
      slug: primary.slug,
      canonicalName: primary.canonicalName,
      shortName: primary.shortName,
      category: primary.domain,
      trimLabel: pTrim?.label ?? "",
      role: "primary",
      x: pCoords[0],
      y: pCoords[1],
      z: pCoords[2],
    },
  ];

  const excludeSlugs = new Set<string>([primary.slug]);

  if (secondary) {
    excludeSlugs.add(secondary.slug);
    // Prefer peer coordinates from primary's space if secondary was listed as a peer (guarantees same axis scale!)
    const matchedPeer = primary.space3d.peers.find(
      (p) => p.slug === secondary.slug || p.canonicalName.toLowerCase() === secondary.canonicalName.toLowerCase()
    );
    let sCoords: [number, number, number];
    if (matchedPeer && mode === "performance") {
      sCoords = [matchedPeer.x, matchedPeer.y, matchedPeer.z];
    } else if (matchedPeer && mode === "mobility" && matchedPeer.mx && matchedPeer.my && matchedPeer.mz) {
      sCoords = [matchedPeer.mx, matchedPeer.my, matchedPeer.mz];
    } else {
      sCoords =
        mode === "mobility"
          ? sTrim?.secondaryXyzOverride ?? secondary.space3d.secondaryCoords ?? secondary.space3d.primaryCoords
          : sTrim?.xyzOverride ?? secondary.space3d.primaryCoords;
    }

    rawEntries.push({
      slug: secondary.slug,
      canonicalName: secondary.canonicalName,
      shortName: secondary.shortName,
      category: secondary.domain,
      trimLabel: sTrim?.label ?? "",
      role: "secondary",
      x: sCoords[0],
      y: sCoords[1],
      z: sCoords[2],
    });
  }

  for (const peer of primary.space3d.peers) {
    if (excludeSlugs.has(peer.slug)) continue;
    if (secondary && peer.canonicalName.toLowerCase() === secondary.canonicalName.toLowerCase()) continue;
    const x = mode === "mobility" && peer.mx ? peer.mx : peer.x;
    const y = mode === "mobility" && peer.my ? peer.my : peer.y;
    const z = mode === "mobility" && peer.mz ? peer.mz : peer.z;
    if (x <= 0 || y <= 0 || z <= 0) continue;
    rawEntries.push({
      slug: peer.slug,
      canonicalName: peer.canonicalName,
      shortName: peer.shortName,
      category: primary.domain,
      trimLabel: peer.trimLabel ?? "",
      role: "peer",
      x,
      y,
      z,
    });
  }

  const xs = rawEntries.map((e) => e.x);
  const ys = rawEntries.map((e) => e.y);
  const zs = rawEntries.map((e) => e.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);

  const nodes: Space3DNode[] = rawEntries.map((e) => ({
    slug: e.slug,
    canonicalName: e.canonicalName,
    shortName: e.shortName,
    category: e.category,
    trimLabel: e.trimLabel,
    role: e.role,
    rawX: e.x,
    rawY: e.y,
    rawZ: e.z,
    nx: normalizeAxis(e.x, minX, maxX, !axisTriple[0].higherIsBetter),
    ny: normalizeAxis(e.y, minY, maxY, !axisTriple[1].higherIsBetter),
    nz: normalizeAxis(e.z, minZ, maxZ, !axisTriple[2].higherIsBetter),
  }));

  let deltaBadge: Space3DDeltaBadge | null = null;
  if (secondary) {
    const pNode = nodes[0];
    const sNode = nodes[1];
    const r = computeRatioBadge(pNode.rawY, sNode.rawY, axisTriple[1].higherIsBetter);
    deltaBadge = {
      axisLabel: axisTriple[1].label.split(/\s*\(/)[0],
      ratioText: r.winner === "tie" ? "동급" : r.label,
      winner: r.winner,
    };
  }

  const sceneOut: Space3DSceneData = {
    mode,
    primaryModeLabel: primary.space3d.primaryModeLabel || "핵심 체급 3D",
    secondaryModeLabel: primary.space3d.secondaryModeLabel || "휴대 · 화면 3D",
    axes,
    nodes,
    deltaBadge,
    canUseMobilityMode: canUseSecondaryMode,
  };
  return dynamicYOverride ? applyDynamicYOverride(sceneOut, dynamicYOverride) : sceneOut;
}
