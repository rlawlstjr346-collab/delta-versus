import type {
  DeviceCategory,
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
  xHigherIsBetter: boolean;
  yHigherIsBetter: boolean;
  zHigherIsBetter: boolean;
}

export interface Space3DNode {
  slug: string;
  canonicalName: string;
  shortName: string;
  category: DeviceCategory | TechDomain;
  trimLabel: string;
  role: "primary" | "secondary" | "peer";
  rawX: number;
  rawY: number;
  rawZ: number;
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
  primaryModeLabel: string;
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

export function getCameraPresetForAxis(axisIndex: 0 | 1 | 2): CameraOrbitPreset {
  if (axisIndex === 0) return { yaw: -0.18, pitch: 0.28, zoom: 1.18 };
  if (axisIndex === 1) return { yaw: -0.62, pitch: 0.16, zoom: 1.18 };
  return { yaw: -1.38, pitch: 0.28, zoom: 1.18 };
}

function normalizeAxis(value: number, minVal: number, maxVal: number, invert = false): number {
  const span = maxVal - minVal;
  if (Math.abs(span) < 1e-6) return 0.5;
  const ratio = Math.max(0, Math.min(1, (value - minVal) / span));
  const aligned = invert ? 1 - ratio : ratio;
  return 0.08 + aligned * 0.84;
}

export function formatStagePercentDelta(
  valA: number,
  valB: number,
  higherIsBetter: boolean,
  unit = ""
): { winner: "primary" | "secondary" | "tie"; label: string } {
  if (valA <= 0 || valB <= 0 || Math.abs(valA - valB) < 0.001) {
    return { winner: "tie", label: "동일" };
  }
  const aBetter = higherIsBetter ? valA > valB : valA < valB;
  const winner: "primary" | "secondary" = aBetter ? "primary" : "secondary";
  const winVal = aBetter ? valA : valB;
  const loseVal = aBetter ? valB : valA;

  if (higherIsBetter) {
    const pct = Math.max(1, Math.round(((winVal - loseVal) / loseVal) * 100));
    return { winner, label: `+${pct.toLocaleString("ko-KR")}%` };
  }
  const pct = Math.max(1, Math.round(((loseVal - winVal) / loseVal) * 100));
  const isWeight = unit === "kg" || unit === "g";
  return { winner, label: isWeight ? `${pct}% 더 가벼움` : `${pct}% 더 낮음` };
}

/**
 * Determines which device wins in the 3D stage (drives Winner=#0071E3 Blue vs Loser=#8E8E93 Gray):
 * - When a specific axis is focused: strictly compares that axis value (respecting higherIsBetter).
 * - In balanced default view: compares overall 3-axis normalized composite score `(nx + ny + nz) / 3`.
 */
export function determine3DWinner(
  scene: Space3DSceneData,
  focusAxis: 0 | 1 | 2 | null
): "primary" | "secondary" | "tie" {
  const p = scene.nodes.find((n) => n.role === "primary");
  const s = scene.nodes.find((n) => n.role === "secondary");
  if (!p || !s) return "primary";

  if (focusAxis === 0) {
    return formatStagePercentDelta(p.rawX, s.rawX, scene.axes.xHigherIsBetter, scene.axes.xUnit).winner;
  }
  if (focusAxis === 1) {
    return formatStagePercentDelta(p.rawY, s.rawY, scene.axes.yHigherIsBetter, scene.axes.yUnit).winner;
  }
  if (focusAxis === 2) {
    return formatStagePercentDelta(p.rawZ, s.rawZ, scene.axes.zHigherIsBetter, scene.axes.zUnit).winner;
  }

  const scoreP = (p.nx + p.ny + p.nz) / 3;
  const scoreS = (s.nx + s.ny + s.nz) / 3;
  if (Math.abs(scoreP - scoreS) < 0.015) return "tie";
  return scoreP > scoreS ? "primary" : "secondary";
}

function applyDynamicYOverride(
  scene: Space3DSceneData,
  dyn: DynamicYAxisOverride
): Space3DSceneData {
  const vals = [dyn.primaryValue, ...(dyn.secondaryValue && dyn.secondaryValue > 0 ? [dyn.secondaryValue] : [])];
  const lo = Math.min(...vals) * 0.6;
  const hi = Math.max(...vals) * 1.25;

  const nodes: Space3DNode[] = scene.nodes.map((n) => {
    const rawY =
      n.role === "secondary" && dyn.secondaryValue && dyn.secondaryValue > 0
        ? dyn.secondaryValue
        : dyn.primaryValue;
    return {
      ...n,
      rawY,
      ny: normalizeAxis(rawY, lo, hi, !dyn.higherIsBetter),
    };
  });

  const pNode = nodes.find((n) => n.role === "primary");
  const sNode = nodes.find((n) => n.role === "secondary");
  let deltaBadge: Space3DDeltaBadge | null = null;
  if (pNode && sNode) {
    const r = formatStagePercentDelta(pNode.rawY, sNode.rawY, dyn.higherIsBetter, dyn.unit);
    deltaBadge = {
      axisLabel: dyn.label.split(/\s*\(/)[0],
      ratioText: r.label,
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
 * Pure V3.2 3D positioning builder: renders ONLY the searched device (1 node in solo)
 * or ONLY the two compared devices (2 nodes in 1:1 compare) with ZERO unrequested peer dots!
 */
export function buildUniversalSpace3DScene(
  primary: UniversalDeviceSpec,
  primaryTrimId: string | null,
  secondary: UniversalDeviceSpec | null,
  secondaryTrimId: string | null,
  requestedMode: Space3DMode,
  dynamicYOverride?: DynamicYAxisOverride | null
): Space3DSceneData {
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

  const boundsTriple =
    mode === "mobility" && primary.space3d.secondaryBounds
      ? primary.space3d.secondaryBounds
      : primary.space3d.primaryBounds;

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
      ? primary.space3d.secondaryCoords ?? primary.space3d.primaryCoords
      : primary.space3d.primaryCoords;

  const entries: Array<{
    slug: string;
    canonicalName: string;
    shortName: string;
    category: TechDomain;
    trimLabel: string;
    role: "primary" | "secondary";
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

  if (secondary) {
    const sCoords =
      mode === "mobility"
        ? secondary.space3d.secondaryCoords ?? secondary.space3d.primaryCoords
        : secondary.space3d.primaryCoords;
    entries.push({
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

  const calcBound = (vals: number[], preset?: [number, number]): [number, number] => {
    const dataMin = Math.min(...vals);
    const dataMax = Math.max(...vals);
    if (preset) {
      return [Math.min(preset[0], dataMin * 0.85), Math.max(preset[1], dataMax * 1.08)];
    }
    if (vals.length === 1) {
      return [dataMin * 0.4, dataMax * 1.4];
    }
    const pad = Math.max((dataMax - dataMin) * 0.25, dataMax * 0.12);
    return [Math.max(0, dataMin - pad), dataMax + pad];
  };

  const [minX, maxX] = calcBound(entries.map((e) => e.x), boundsTriple?.[0]);
  const [minY, maxY] = calcBound(entries.map((e) => e.y), boundsTriple?.[1]);
  const [minZ, maxZ] = calcBound(entries.map((e) => e.z), boundsTriple?.[2]);

  const nodes: Space3DNode[] = entries.map((e) => ({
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
  if (nodes.length === 2) {
    const [p, s] = nodes;
    const r = formatStagePercentDelta(p.rawY, s.rawY, axisTriple[1].higherIsBetter, axisTriple[1].unit);
    deltaBadge = {
      axisLabel: axisTriple[1].label.split(/\s*\(/)[0],
      ratioText: r.label,
      winner: r.winner,
    };
  }

  const sceneOut: Space3DSceneData = {
    mode,
    primaryModeLabel: primary.space3d.primaryModeLabel || "핵심 체급 3D",
    secondaryModeLabel: primary.space3d.secondaryModeLabel,
    axes,
    nodes,
    deltaBadge,
    canUseMobilityMode: canUseSecondaryMode,
  };
  return dynamicYOverride ? applyDynamicYOverride(sceneOut, dynamicYOverride) : sceneOut;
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

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const x1 = cx * cosY + cz * sinY;
  const z1 = -cx * sinY + cz * cosY;
  const y1 = cy;

  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const y2 = y1 * cosP - z1 * sinP;
  const z2 = y1 * sinP + z1 * cosP;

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

export function getAlwaysVisibleLabelNodes(scene: Space3DSceneData): Space3DNode[] {
  return scene.nodes.filter((n) => n.role === "primary" || n.role === "secondary");
}

export function getLandmarkPeerSlugs(_scene: Space3DSceneData): Set<string> {
  return new Set();
}
