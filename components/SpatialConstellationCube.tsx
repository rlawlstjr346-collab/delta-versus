"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AXIS_METRICS,
  buildConstellationScene,
  CAMERA_PRESETS,
  clamp,
  clampPitch,
  easeTactileOut,
  INITIAL_CAMERA,
  makeShortDeviceLabel,
  projectPoint,
  resolveAxisPresetsForDevices,
  shortestAngleDelta,
  sortNodesByDepth,
  type AxisModeId,
  type AxisTriplet,
  type CameraPresetKey,
  type CameraState,
  type PlottedConstellationNode,
  type Vec3,
} from "@/lib/constellation";
import type { ConstellationPeer, GenerationOption, SuggestedRival } from "@/lib/types";

interface SpatialConstellationCubeProps {
  mode: "landing" | "single" | "compare";
  primaryPeer: ConstellationPeer | null;
  secondaryPeer: ConstellationPeer | null;
  peers: ConstellationPeer[];
  focusedMetricKey: string | null;
  generations?: GenerationOption[];
  suggestedRivals?: SuggestedRival[];
  currentDeviceName?: string | null;
  loading?: boolean;
  onFocusAxis: (metricKey: string, axisTag: "X" | "Y" | "Z") => void;
  onSelectPeerForCompare: (peerName: string) => void;
  onSelectDeviceSingle: (deviceName: string) => void;
  onCompareRival: (rivalName: string) => void;
}

interface HitNode {
  sx: number;
  sy: number;
  r: number;
  node: PlottedConstellationNode;
}

interface HitAxis {
  tag: "X" | "Y" | "Z";
  metricKey: string;
  sx: number;
  sy: number;
  w: number;
  h: number;
}

interface HoverState {
  node: PlottedConstellationNode;
  sx: number;
  sy: number;
}

const CUBE_EDGES: Array<[Vec3, Vec3]> = [
  // Floor (y = -1)
  [{ x: -1, y: -1, z: -1 }, { x: 1, y: -1, z: -1 }],
  [{ x: 1, y: -1, z: -1 }, { x: 1, y: -1, z: 1 }],
  [{ x: 1, y: -1, z: 1 }, { x: -1, y: -1, z: 1 }],
  [{ x: -1, y: -1, z: 1 }, { x: -1, y: -1, z: -1 }],
  // Ceiling (y = +1)
  [{ x: -1, y: 1, z: -1 }, { x: 1, y: 1, z: -1 }],
  [{ x: 1, y: 1, z: -1 }, { x: 1, y: 1, z: 1 }],
  [{ x: 1, y: 1, z: 1 }, { x: -1, y: 1, z: 1 }],
  [{ x: -1, y: 1, z: 1 }, { x: -1, y: 1, z: -1 }],
  // Vertical posts
  [{ x: -1, y: -1, z: -1 }, { x: -1, y: 1, z: -1 }],
  [{ x: 1, y: -1, z: -1 }, { x: 1, y: 1, z: -1 }],
  [{ x: 1, y: -1, z: 1 }, { x: 1, y: 1, z: 1 }],
  [{ x: -1, y: -1, z: 1 }, { x: -1, y: 1, z: 1 }],
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function SpatialConstellationCube({
  mode,
  primaryPeer,
  secondaryPeer,
  peers,
  focusedMetricKey,
  generations,
  suggestedRivals,
  currentDeviceName,
  loading = false,
  onFocusAxis,
  onSelectPeerForCompare,
  onSelectDeviceSingle,
  onCompareRival,
}: SpatialConstellationCubeProps) {
  const activePeers = useMemo(
    () => [primaryPeer, secondaryPeer].filter((p): p is ConstellationPeer => p !== null),
    [primaryPeer, secondaryPeer]
  );

  const presetResolution = useMemo(
    () => resolveAxisPresetsForDevices(activePeers, peers),
    [activePeers, peers]
  );

  // Sync mode & axes when device identity or category changes
  const deviceIdentityKey = `${mode}:${primaryPeer?.name ?? "landing"}:${secondaryPeer?.name ?? ""}`;
  const [axisMode, setAxisMode] = useState<AxisModeId>(presetResolution.defaultMode);
  const [customAxes, setCustomAxes] = useState<AxisTriplet | null>(null);
  const [activePresetBtn, setActivePresetBtn] = useState<CameraPresetKey>("iso3d");
  const [hovered, setHovered] = useState<HoverState | null>(null);
  const [hoveredAxis, setHoveredAxis] = useState<"X" | "Y" | "Z" | null>(null);

  const lastIdentityRef = useRef<string>(deviceIdentityKey);
  useEffect(() => {
    if (lastIdentityRef.current !== deviceIdentityKey) {
      lastIdentityRef.current = deviceIdentityKey;
      setAxisMode(presetResolution.defaultMode);
      setCustomAxes(null);
      setHovered(null);
    }
  }, [deviceIdentityKey, presetResolution.defaultMode]);

  const activeAxes: AxisTriplet = useMemo(() => {
    if (customAxes) return customAxes;
    return axisMode === "compute" ? presetResolution.compute : presetResolution.physical;
  }, [axisMode, customAxes, presetResolution]);

  const scene = useMemo(
    () => buildConstellationScene(mode, primaryPeer, secondaryPeer, peers, activeAxes),
    [mode, primaryPeer, secondaryPeer, peers, activeAxes]
  );

  // Refs for zero-re-render 60fps rendering loop
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 800, h: 520 });
  const camRef = useRef<CameraState>({ ...INITIAL_CAMERA });
  const camAnimRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    fromYaw: number;
    fromPitch: number;
    fromZoom: number;
    toYaw: number;
    toPitch: number;
    toZoom: number;
  } | null>(null);

  const morphRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    fromMap: Map<string, Vec3>;
  }>({
    active: false,
    startTime: 0,
    duration: 360,
    fromMap: new Map(),
  });

  const renderedPosRef = useRef<Map<string, Vec3>>(new Map());
  const sceneRef = useRef(scene);
  const focusedMetricRef = useRef(focusedMetricKey);
  const hoveredIdRef = useRef<string | null>(null);
  const hoveredAxisRef = useRef<"X" | "Y" | "Z" | null>(null);
  const hitNodesRef = useRef<HitNode[]>([]);
  const hitAxesRef = useRef<HitAxis[]>([]);
  const rafRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    pointerId: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    pointerId: -1,
  });

  const prefersReducedMotion = useCallback(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  // Trigger 360ms smooth node morph when scene target positions change
  const prevSceneSigRef = useRef<string>("");
  useEffect(() => {
    const sig = `${scene.axisX.key}|${scene.axisY.key}|${scene.axisZ.key}|${scene.nodes
      .map((n) => `${n.peer.id}:${n.role}:${n.pos.x.toFixed(2)},${n.pos.y.toFixed(2)},${n.pos.z.toFixed(2)}`)
      .join(";")}`;
    sceneRef.current = scene;

    if (prevSceneSigRef.current && prevSceneSigRef.current !== sig && !prefersReducedMotion()) {
      const fromMap = new Map<string, Vec3>();
      for (const n of scene.nodes) {
        const prev = renderedPosRef.current.get(n.peer.id);
        fromMap.set(n.peer.id, prev ? { ...prev } : { x: 0, y: 0, z: 0 });
      }
      morphRef.current = {
        active: true,
        startTime: performance.now(),
        duration: 360,
        fromMap,
      };
    } else {
      morphRef.current.active = false;
      const map = new Map<string, Vec3>();
      for (const n of scene.nodes) map.set(n.peer.id, { ...n.pos });
      renderedPosRef.current = map;
    }
    prevSceneSigRef.current = sig;
    scheduleLoopRef.current();
  }, [scene, prefersReducedMotion]);

  useEffect(() => {
    focusedMetricRef.current = focusedMetricKey;
    scheduleLoopRef.current();
  }, [focusedMetricKey]);

  const drawFrame = useCallback((now: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;

    const dt = lastFrameTimeRef.current > 0 ? Math.min((now - lastFrameTimeRef.current) / 1000, 0.05) : 1 / 60;
    lastFrameTimeRef.current = now;

    const cam = camRef.current;
    let keepRunning = false;

    // 1. Camera preset spring interpolation
    if (camAnimRef.current?.active) {
      const anim = camAnimRef.current;
      const t = anim.duration <= 0 ? 1 : (now - anim.startTime) / anim.duration;
      const eased = easeTactileOut(t);
      cam.yaw = anim.fromYaw + shortestAngleDelta(anim.fromYaw, anim.toYaw) * eased;
      cam.pitch = clampPitch(anim.fromPitch + (anim.toPitch - anim.fromPitch) * eased);
      cam.zoom = anim.fromZoom + (anim.toZoom - anim.fromZoom) * eased;
      if (t >= 1) {
        cam.yaw = anim.toYaw;
        cam.pitch = anim.toPitch;
        cam.zoom = anim.toZoom;
        anim.active = false;
      } else {
        keepRunning = true;
      }
    } else if (!cam.dragging) {
      // 2. Pointer inertia decay (friction: 0.92 normalized to 60Hz)
      const speed = Math.hypot(cam.velYaw, cam.velPitch);
      if (speed > 0.00025) {
        cam.yaw += cam.velYaw * (dt * 60);
        cam.pitch = clampPitch(cam.pitch + cam.velPitch * (dt * 60));
        const decay = Math.pow(0.92, dt * 60);
        cam.velYaw *= decay;
        cam.velPitch *= decay;
        keepRunning = true;
      } else {
        cam.velYaw = 0;
        cam.velPitch = 0;
      }
    } else {
      keepRunning = true;
    }

    // Sync live angle to DOM dataset without React setState
    canvas.dataset.yaw = cam.yaw.toFixed(3);
    canvas.dataset.pitch = cam.pitch.toFixed(3);

    // 3. Node morph interpolation (360ms cubic-bezier(0.22, 1, 0.36, 1))
    const currentScene = sceneRef.current;
    let morphProgress = 1;
    if (morphRef.current.active) {
      const rawT = (now - morphRef.current.startTime) / morphRef.current.duration;
      morphProgress = easeTactileOut(rawT);
      if (rawT >= 1) {
        morphRef.current.active = false;
        morphProgress = 1;
      } else {
        keepRunning = true;
      }
    }

    const { w, h } = sizeRef.current;
    if (w < 10 || h < 10) return false;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const fontScale = clamp(Math.min(w, h) / 600, 0.86, 1.55);
    const monoFont = (px: number, weight = 500) =>
      `${weight} ${Math.round(px * fontScale)}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
    const sansFont = (px: number, weight = 500) =>
      `${weight} ${Math.round(px * fontScale)}px "Pretendard Variable", "Pretendard", -apple-system, sans-serif`;

    // 4. Render 3D dashed internal grid planes (XY floor y=-1, back wall z=-1, left wall x=-1)
    ctx.save();
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.setLineDash([2, 4]);
    const gridSteps = [-0.5, 0, 0.5];
    ctx.beginPath();
    for (const s of gridSteps) {
      // Floor grid (y = -1)
      let p1 = projectPoint({ x: s, y: -1, z: -1 }, cam, w, h);
      let p2 = projectPoint({ x: s, y: -1, z: 1 }, cam, w, h);
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);

      p1 = projectPoint({ x: -1, y: -1, z: s }, cam, w, h);
      p2 = projectPoint({ x: 1, y: -1, z: s }, cam, w, h);
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);

      // Back wall grid (z = -1)
      p1 = projectPoint({ x: s, y: -1, z: -1 }, cam, w, h);
      p2 = projectPoint({ x: s, y: 1, z: -1 }, cam, w, h);
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);

      p1 = projectPoint({ x: -1, y: s, z: -1 }, cam, w, h);
      p2 = projectPoint({ x: 1, y: s, z: -1 }, cam, w, h);
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);

      // Side wall grid (x = -1)
      p1 = projectPoint({ x: -1, y: s, z: -1 }, cam, w, h);
      p2 = projectPoint({ x: -1, y: s, z: 1 }, cam, w, h);
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);

      p1 = projectPoint({ x: -1, y: -1, z: s }, cam, w, h);
      p2 = projectPoint({ x: -1, y: 1, z: s }, cam, w, h);
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
    }
    ctx.stroke();
    ctx.restore();

    // 5. Render outer cube wireframe
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.beginPath();
    for (const [a, b] of CUBE_EDGES) {
      const pa = projectPoint(a, cam, w, h);
      const pb = projectPoint(b, cam, w, h);
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
    }
    ctx.stroke();

    // Highlight primary X, Y, Z axes from (-1,-1,-1)
    const originP = projectPoint({ x: -1, y: -1, z: -1 }, cam, w, h);
    const xEnd = projectPoint({ x: 1, y: -1, z: -1 }, cam, w, h);
    const yEnd = projectPoint({ x: -1, y: 1, z: -1 }, cam, w, h);
    const zEnd = projectPoint({ x: -1, y: -1, z: 1 }, cam, w, h);

    ctx.lineWidth = 1.35;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.32)";
    ctx.beginPath();
    ctx.moveTo(originP.sx, originP.sy);
    ctx.lineTo(xEnd.sx, xEnd.sy);
    ctx.moveTo(originP.sx, originP.sy);
    ctx.lineTo(yEnd.sx, yEnd.sy);
    ctx.moveTo(originP.sx, originP.sy);
    ctx.lineTo(zEnd.sx, zEnd.sy);
    ctx.stroke();
    ctx.restore();

    // 6. Axis numeric tick marks (0%, 50%, 100%) — track bounding boxes so peer labels NEVER overlap ticks!
    const tickBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    ctx.save();
    ctx.font = monoFont(9.5, 500);
    ctx.fillStyle = "#6E7484";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const centerP = projectPoint({ x: 0, y: 0, z: 0 }, cam, w, h);

    const drawTick = (pt3: Vec3, text: string) => {
      const p = projectPoint(pt3, cam, w, h);
      const dx = p.sx - centerP.sx;
      const dy = p.sy - centerP.sy;
      const len = Math.hypot(dx, dy) || 1;
      const ox = (dx / len) * 15 * fontScale;
      const oy = (dy / len) * 13 * fontScale;
      const tx = p.sx + ox;
      const ty = p.sy + oy;
      ctx.fillText(text, tx, ty);
      const tw = ctx.measureText(text).width + 6;
      const th = 12 * fontScale;
      tickBoxes.push({ x1: tx - tw / 2, y1: ty - th / 2, x2: tx + tw / 2, y2: ty + th / 2 });
    };

    for (const tk of currentScene.axisX.ticks) {
      drawTick({ x: tk.coord, y: -1, z: -1 }, tk.label);
    }
    for (const tk of currentScene.axisY.ticks) {
      if (tk.norm > 0) drawTick({ x: -1, y: tk.coord, z: -1 }, tk.label);
    }
    for (const tk of currentScene.axisZ.ticks) {
      if (tk.norm > 0) drawTick({ x: -1, y: -1, z: tk.coord }, tk.label);
    }
    ctx.restore();

    // 7. Clickable Axis Endpoint Badges (X / Y / Z)
    const axisSpecs: Array<{ tag: "X" | "Y" | "Z"; pos: Vec3; domain: typeof currentScene.axisX }> = [
      { tag: "X", pos: { x: 1.15, y: -1.04, z: -1.02 }, domain: currentScene.axisX },
      { tag: "Y", pos: { x: -1.04, y: 1.16, z: -1.02 }, domain: currentScene.axisY },
      { tag: "Z", pos: { x: -1.04, y: -1.04, z: 1.16 }, domain: currentScene.axisZ },
    ];

    const newHitAxes: HitAxis[] = [];
    ctx.save();
    ctx.font = monoFont(10.5, 600);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const ax of axisSpecs) {
      const p = projectPoint(ax.pos, cam, w, h);
      const label = `${ax.tag} · ${ax.domain.def.shortLabel}`;
      const textW = ctx.measureText(label).width;
      const pillW = textW + 14 * fontScale;
      const pillH = 20 * fontScale;
      const sx = clamp(p.sx, pillW / 2 + 10, w - pillW / 2 - 10);
      const sy = clamp(p.sy, pillH / 2 + 10, h - pillH / 2 - 36);

      const isFocused = focusedMetricRef.current === ax.domain.key;
      const isHover = hoveredAxisRef.current === ax.tag;

      drawRoundedRect(ctx, sx - pillW / 2, sy - pillH / 2, pillW, pillH, 4);
      ctx.fillStyle = isFocused ? "#1E1410" : isHover ? "#181C25" : "#12151C";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = isFocused
        ? "rgba(255, 79, 0, 0.72)"
        : isHover
        ? "rgba(255, 255, 255, 0.28)"
        : "rgba(255, 255, 255, 0.14)";
      ctx.stroke();

      ctx.fillStyle = isFocused ? "#FF6B2B" : isHover ? "#F4F5F8" : "#C4C9D4";
      ctx.fillText(label, sx, sy + 0.5);

      newHitAxes.push({
        tag: ax.tag,
        metricKey: ax.domain.key,
        sx,
        sy,
        w: pillW,
        h: pillH,
      });
    }
    ctx.restore();
    hitAxesRef.current = newHitAxes;

    // 8. Compute interpolated Vec3 & project all nodes
    const projectedList = currentScene.nodes.map((node) => {
      let curPos = node.pos;
      if (morphRef.current.active) {
        const from = morphRef.current.fromMap.get(node.peer.id) ?? node.pos;
        curPos = {
          x: from.x + (node.pos.x - from.x) * morphProgress,
          y: from.y + (node.pos.y - from.y) * morphProgress,
          z: from.z + (node.pos.z - from.z) * morphProgress,
        };
      }
      renderedPosRef.current.set(node.peer.id, curPos);
      const projected = projectPoint(curPos, cam, w, h);
      return { node, curPos, projected };
    });

    // 9. Draw Floor Drop-Lines for active node(s) before dots
    const activeEntries = projectedList.filter((e) => e.node.role !== "peer");
    for (const entry of activeEntries) {
      const { curPos, projected, node } = entry;
      const floorP = projectPoint({ x: curPos.x, y: -1, z: curPos.z }, cam, w, h);
      const xEdgeP = projectPoint({ x: curPos.x, y: -1, z: -1 }, cam, w, h);
      const zEdgeP = projectPoint({ x: -1, y: -1, z: curPos.z }, cam, w, h);

      const isSignal = node.role === "primary" || node.role === "compareB";
      ctx.save();
      // Subtle floor projection guides to X & Z edges
      ctx.lineWidth = 0.85;
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = isSignal ? "rgba(255, 79, 0, 0.25)" : "rgba(244, 245, 248, 0.18)";
      ctx.beginPath();
      ctx.moveTo(floorP.sx, floorP.sy);
      ctx.lineTo(xEdgeP.sx, xEdgeP.sy);
      ctx.moveTo(floorP.sx, floorP.sy);
      ctx.lineTo(zEdgeP.sx, zEdgeP.sy);
      ctx.stroke();

      // Main vertical drop-line to XY floor
      ctx.lineWidth = 1.15;
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = isSignal ? "rgba(255, 79, 0, 0.62)" : "rgba(244, 245, 248, 0.42)";
      ctx.beginPath();
      ctx.moveTo(projected.sx, projected.sy);
      ctx.lineTo(floorP.sx, floorP.sy);
      ctx.stroke();

      // Floor anchor dot
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(floorP.sx, floorP.sy, 2.7 * fontScale, 0, Math.PI * 2);
      ctx.fillStyle = isSignal ? "#FF4F00" : "#D0D6E0";
      ctx.fill();
      ctx.restore();
    }

    // 10. Draw 3D Delta Vector (A -> B) in Compare Mode
    const nodeA = projectedList.find((e) => e.node.role === "compareA");
    const nodeB = projectedList.find((e) => e.node.role === "compareB");
    if (nodeA && nodeB) {
      const ax = nodeA.projected.sx;
      const ay = nodeA.projected.sy;
      const bx = nodeB.projected.sx;
      const by = nodeB.projected.sy;
      const dx = bx - ax;
      const dy = by - ay;
      const dist = Math.hypot(dx, dy);

      if (dist > 6) {
        const ux = dx / dist;
        const uy = dy / dist;
        const startX = ax + ux * 10 * fontScale;
        const startY = ay + uy * 10 * fontScale;
        const endX = bx - ux * 11 * fontScale;
        const endY = by - uy * 11 * fontScale;

        ctx.save();
        ctx.lineWidth = 2 * fontScale;
        ctx.strokeStyle = "#FF4F00";
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();

        // Precision arrowhead at B
        const headLen = 8 * fontScale;
        const angle = Math.atan2(dy, dx);
        ctx.fillStyle = "#FF4F00";
        ctx.beginPath();
        ctx.moveTo(endX + ux * 2, endY + uy * 2);
        ctx.lineTo(
          endX - headLen * Math.cos(angle - Math.PI / 7),
          endY - headLen * Math.sin(angle - Math.PI / 7)
        );
        ctx.lineTo(
          endX - headLen * Math.cos(angle + Math.PI / 7),
          endY - headLen * Math.sin(angle + Math.PI / 7)
        );
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // 11. Painter's Z-Sort (back-to-front) & Draw Nodes
    const sorted = sortNodesByDepth(projectedList);
    const newHitNodes: HitNode[] = [];

    for (const item of sorted) {
      const { node, projected } = item;
      const df = clamp((projected.depth + 1.4) / 2.8, 0, 1);
      const isHovered = hoveredIdRef.current === node.peer.id;

      if (node.role === "peer") {
        const r = (3.4 + df * 2.4) * fontScale * (isHovered ? 1.35 : 1);
        const alpha = isHovered ? 0.96 : 0.32 + df * 0.36;

        ctx.save();
        ctx.beginPath();
        ctx.arc(projected.sx, projected.sy, r, 0, Math.PI * 2);
        ctx.fillStyle = isHovered ? "#F4F5F8" : `rgba(154, 160, 174, ${alpha.toFixed(3)})`;
        ctx.fill();

        if (isHovered) {
          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, r + 3.5 * fontScale, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(244, 245, 248, 0.45)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();

        newHitNodes.push({ sx: projected.sx, sy: projected.sy, r: Math.max(13, r + 6), node });
      } else {
        const isSignal = node.role === "primary" || node.role === "compareB";
        const r = 6.2 * projected.scale * fontScale;

        ctx.save();
        // Precision static outer reticle ring (zero ping/bounce)
        ctx.beginPath();
        ctx.arc(projected.sx, projected.sy, r + 4.8 * fontScale, 0, Math.PI * 2);
        ctx.strokeStyle = isSignal ? "rgba(255, 79, 0, 0.65)" : "rgba(244, 245, 248, 0.55)";
        ctx.lineWidth = 1.35 * fontScale;
        ctx.stroke();

        // Core target dot
        ctx.beginPath();
        ctx.arc(projected.sx, projected.sy, r, 0, Math.PI * 2);
        ctx.fillStyle = isSignal ? "#FF4F00" : "#F4F5F8";
        ctx.fill();

        // Inner micro center dot for crisp instrument targeting
        ctx.beginPath();
        ctx.arc(projected.sx, projected.sy, 1.8 * fontScale, 0, Math.PI * 2);
        ctx.fillStyle = isSignal ? "#0C0E13" : "#0C0E13";
        ctx.fill();
        ctx.restore();

        newHitNodes.push({ sx: projected.sx, sy: projected.sy, r: Math.max(16, r + 8), node });
      }
    }

    hitNodesRef.current = newHitNodes;

    // 12. Collision-Free Labels (Active Pills + Delta Capsule + Front Landmark Peer Labels)
    const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const collides = (x1: number, y1: number, x2: number, y2: number): boolean => {
      for (const b of placedBoxes) {
        if (!(x2 < b.x1 - 4 || x1 > b.x2 + 4 || y2 < b.y1 - 3 || y1 > b.y2 + 3)) {
          return true;
        }
      }
      return false;
    };

    // Reserve axis badge areas, axis tick areas, and node dot footprints so labels NEVER collide
    for (const ax of newHitAxes) {
      placedBoxes.push({
        x1: ax.sx - ax.w / 2,
        y1: ax.sy - ax.h / 2,
        x2: ax.sx + ax.w / 2,
        y2: ax.sy + ax.h / 2,
      });
    }
    for (const tb of tickBoxes) {
      placedBoxes.push(tb);
    }
    for (const item of projectedList) {
      const rad = item.node.role === "peer" ? 7 * fontScale : 12 * fontScale;
      placedBoxes.push({
        x1: item.projected.sx - rad,
        y1: item.projected.sy - rad,
        x2: item.projected.sx + rad,
        y2: item.projected.sy + rad,
      });
    }

    // 12a. Active target labels first (highest priority)
    ctx.save();
    for (const item of activeEntries) {
      const { node, projected } = item;
      const isSignal = node.role === "primary" || node.role === "compareB";
      const prefix = node.role === "compareA" ? "A · " : node.role === "compareB" ? "B · " : "";
      const text = `${prefix}${node.peer.shortLabel}`;
      ctx.font = sansFont(11, 600);
      const tw = ctx.measureText(text).width;
      const pw = tw + 14 * fontScale;
      const ph = 21 * fontScale;

      // Try placing above-right, then above-left, then below
      const offsets = [
        { ox: 12 * fontScale, oy: -18 * fontScale },
        { ox: -pw - 12 * fontScale, oy: -18 * fontScale },
        { ox: 12 * fontScale, oy: 12 * fontScale },
        { ox: -pw / 2, oy: -32 * fontScale },
      ];
      let lx = clamp(projected.sx + 12 * fontScale, 10, w - pw - 10);
      let ly = clamp(projected.sy - 24 * fontScale, 10, h - ph - 36);
      for (const off of offsets) {
        const cx = clamp(projected.sx + off.ox, 10, w - pw - 10);
        const cy = clamp(projected.sy + off.oy - ph / 2, 10, h - ph - 36);
        if (!collides(cx, cy, cx + pw, cy + ph)) {
          lx = cx;
          ly = cy;
          break;
        }
      }

      drawRoundedRect(ctx, lx, ly, pw, ph, 4);
      ctx.fillStyle = "#12151C";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = isSignal ? "rgba(255, 79, 0, 0.72)" : "rgba(244, 245, 248, 0.45)";
      ctx.stroke();

      ctx.fillStyle = "#F4F5F8";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(text, lx + 7 * fontScale, ly + ph / 2 + 0.5);
      placedBoxes.push({ x1: lx, y1: ly, x2: lx + pw, y2: ly + ph });
    }

    // 12b. Midpoint 3D Delta Vector Capsule (Compare mode)
    if (nodeA && nodeB && currentScene.deltaSummary) {
      const midX = (nodeA.projected.sx + nodeB.projected.sx) * 0.5;
      const midY = (nodeA.projected.sy + nodeB.projected.sy) * 0.5;
      ctx.font = monoFont(10.5, 600);
      const tw = ctx.measureText(currentScene.deltaSummary).width;
      const pw = tw + 16 * fontScale;
      const ph = 21 * fontScale;
      let lx = clamp(midX - pw / 2, 10, w - pw - 10);
      let ly = clamp(midY - ph / 2 - 14 * fontScale, 10, h - ph - 36);
      if (collides(lx, ly, lx + pw, ly + ph)) {
        ly = clamp(midY + 12 * fontScale, 10, h - ph - 36);
      }

      drawRoundedRect(ctx, lx, ly, pw, ph, 4);
      ctx.fillStyle = "#181C25";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(255, 79, 0, 0.6)";
      ctx.stroke();

      ctx.fillStyle = "#F4F5F8";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(currentScene.deltaSummary, lx + pw / 2, ly + ph / 2 + 0.5);
      placedBoxes.push({ x1: lx, y1: ly, x2: lx + pw, y2: ly + ph });
    }

    // 12c. Quiet monochrome labels for front-most non-colliding peer landmarks
    const peerFrontFirst = [...projectedList]
      .filter((e) => e.node.role === "peer")
      .sort((a, b) => b.projected.depth - a.projected.depth);

    ctx.font = monoFont(9.5, 400);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    let labeledPeers = 0;
    const maxPeerLabels = w < 480 ? 5 : 9;
    for (const item of peerFrontFirst) {
      if (labeledPeers >= maxPeerLabels) break;
      const { node, projected } = item;
      const text = node.peer.shortLabel;
      const tw = ctx.measureText(text).width;
      const ph = 13 * fontScale;
      const candidatesPos = [
        { lx: projected.sx + 13 * fontScale, ly: projected.sy - ph / 2 },
        { lx: projected.sx - tw - 13 * fontScale, ly: projected.sy - ph / 2 },
        { lx: projected.sx - tw / 2, ly: projected.sy - ph - 12 * fontScale },
      ];

      let chosen: { lx: number; ly: number } | null = null;
      for (const cand of candidatesPos) {
        if (cand.lx < 10 || cand.lx + tw > w - 12 || cand.ly < 12 || cand.ly + ph > h - 38) continue;
        if (!collides(cand.lx, cand.ly, cand.lx + tw, cand.ly + ph)) {
          chosen = cand;
          break;
        }
      }
      if (!chosen) continue;

      const df = clamp((projected.depth + 1.4) / 2.8, 0, 1);
      ctx.fillStyle = `rgba(154, 160, 174, ${(0.48 + df * 0.36).toFixed(3)})`;
      ctx.fillText(text, chosen.lx, chosen.ly + ph / 2);
      placedBoxes.push({ x1: chosen.lx, y1: chosen.ly, x2: chosen.lx + tw, y2: chosen.ly + ph });
      labeledPeers++;
    }
    ctx.restore();

    return keepRunning;
  }, []);

  const scheduleLoopRef = useRef<() => void>(() => {});
  scheduleLoopRef.current = () => {
    if (rafRef.current) return;
    const tick = (now: number) => {
      rafRef.current = 0;
      const shouldContinue = drawFrame(now);
      if (shouldContinue) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        lastFrameTimeRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  // ResizeObserver (Zero getBoundingClientRect in pointer/rAF loops)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const updateSize = (w: number, h: number) => {
      if (w > 0 && h > 0) {
        sizeRef.current = { w, h };
        scheduleLoopRef.current();
      }
    };

    const rect = el.getBoundingClientRect();
    updateSize(rect.width, rect.height);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, []);

  // Camera Preset Spring Transition
  const animateCameraTo = useCallback(
    (preset: CameraPresetKey, resetZoom = false) => {
      setActivePresetBtn(preset);
      const target = CAMERA_PRESETS[preset];
      const cam = camRef.current;
      cam.velYaw = 0;
      cam.velPitch = 0;
      camAnimRef.current = {
        active: true,
        startTime: performance.now(),
        duration: prefersReducedMotion() ? 0 : 360,
        fromYaw: cam.yaw,
        fromPitch: cam.pitch,
        fromZoom: cam.zoom,
        toYaw: target.yaw,
        toPitch: target.pitch,
        toZoom: resetZoom ? 1 : cam.zoom,
      };
      scheduleLoopRef.current();
    },
    [prefersReducedMotion]
  );

  const adjustZoom = useCallback((delta: number) => {
    const cam = camRef.current;
    cam.zoom = clamp(cam.zoom + delta, 0.75, 1.55);
    scheduleLoopRef.current();
  }, []);

  // Pointer Drag + Hit Testing (Zero setState during drag!)
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic events
      }
    }
    camAnimRef.current = null;
    camRef.current.dragging = true;
    camRef.current.velYaw = 0;
    camRef.current.velPitch = 0;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      pointerId: e.pointerId,
    };
    scheduleLoopRef.current();
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag.active) {
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
        drag.moved = true;
      }

      const dYaw = dx * 0.0065;
      const dPitch = dy * 0.0055;
      camRef.current.yaw += dYaw;
      camRef.current.pitch = clampPitch(camRef.current.pitch + dPitch);
      camRef.current.velYaw = dYaw * 0.85;
      camRef.current.velPitch = dPitch * 0.85;
      scheduleLoopRef.current();
      return;
    }

    // Hover hit-testing when not dragging (uses native offsetX/offsetY -> zero reflow!)
    const mx = e.nativeEvent.offsetX;
    const my = e.nativeEvent.offsetY;

    // 1. Check axis badges
    let foundAxis: HitAxis | null = null;
    for (const ax of hitAxesRef.current) {
      if (Math.abs(mx - ax.sx) <= ax.w / 2 + 4 && Math.abs(my - ax.sy) <= ax.h / 2 + 4) {
        foundAxis = ax;
        break;
      }
    }
    const nextAxisTag = foundAxis?.tag ?? null;
    if (hoveredAxisRef.current !== nextAxisTag) {
      hoveredAxisRef.current = nextAxisTag;
      setHoveredAxis(nextAxisTag);
      scheduleLoopRef.current();
    }

    // 2. Check nodes (reverse order = front-most first)
    let foundNode: HitNode | null = null;
    const hits = hitNodesRef.current;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (Math.hypot(mx - h.sx, my - h.sy) <= h.r) {
        foundNode = h;
        break;
      }
    }
    const nextNodeId = foundNode?.node.peer.id ?? null;
    if (hoveredIdRef.current !== nextNodeId) {
      hoveredIdRef.current = nextNodeId;
      setHovered(foundNode ? { node: foundNode.node, sx: foundNode.sx, sy: foundNode.sy } : null);
      scheduleLoopRef.current();
    }
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      if (!drag.active) return;

      const wasClick = !drag.moved;
      drag.active = false;
      camRef.current.dragging = false;

      const canvas = canvasRef.current;
      if (canvas) {
        try {
          if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
      }

      if (wasClick) {
        camRef.current.velYaw = 0;
        camRef.current.velPitch = 0;
        const mx = e.nativeEvent.offsetX;
        const my = e.nativeEvent.offsetY;

        // 1. Axis badge click -> focus right inspector on that benchmark axis
        for (const ax of hitAxesRef.current) {
          if (Math.abs(mx - ax.sx) <= ax.w / 2 + 6 && Math.abs(my - ax.sy) <= ax.h / 2 + 6) {
            onFocusAxis(ax.metricKey, ax.tag);
            return;
          }
        }

        // 2. Node click (front-most first)
        const hits = hitNodesRef.current;
        for (let i = hits.length - 1; i >= 0; i--) {
          const h = hits[i];
          if (Math.hypot(mx - h.sx, my - h.sy) <= h.r + 2) {
            if (h.node.role === "peer") {
              if (mode === "landing") {
                onSelectDeviceSingle(h.node.peer.name);
              } else {
                onSelectPeerForCompare(h.node.peer.name);
              }
            } else {
              // Clicking active device node drills down into right inspector's primary Y-axis benchmark
              onFocusAxis(sceneRef.current.axisY.key, "Y");
            }
            return;
          }
        }
      }

      scheduleLoopRef.current();
    },
    [mode, onFocusAxis, onSelectDeviceSingle, onSelectPeerForCompare]
  );

  const handlePointerLeave = useCallback(() => {
    if (hoveredIdRef.current !== null) {
      hoveredIdRef.current = null;
      setHovered(null);
      scheduleLoopRef.current();
    }
    if (hoveredAxisRef.current !== null) {
      hoveredAxisRef.current = null;
      setHoveredAxis(null);
      scheduleLoopRef.current();
    }
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    const cam = camRef.current;
    const step = e.deltaY > 0 ? -0.07 : 0.07;
    cam.zoom = clamp(cam.zoom + step, 0.75, 1.55);
    scheduleLoopRef.current();
  }, []);

  const handleAxisSelect = (axis: "x" | "y" | "z", nextKey: string) => {
    setCustomAxes({
      ...activeAxes,
      [axis]: nextKey,
    });
    const tag = axis.toUpperCase() as "X" | "Y" | "Z";
    onFocusAxis(nextKey, tag);
  };

  const tooltipStyle = useMemo(() => {
    if (!hovered) return undefined;
    const { w, h } = sizeRef.current;
    const left = hovered.sx > w * 0.62 ? hovered.sx - 230 : hovered.sx + 16;
    const top = clamp(hovered.sy - 20, 12, Math.max(12, h - 148));
    return { left: clamp(left, 10, Math.max(10, w - 224)), top };
  }, [hovered]);

  const showCursorPointer = Boolean(hovered || hoveredAxis);

  return (
    <section className="stage-pane" data-testid="constellation-stage">
      {/* Top Axis Mode & Customizer Bar (Artificial Analysis style) */}
      <div className="stage-topbar">
        <div className="axis-mode-group" role="tablist" aria-label="3축 벤치마크 프리셋">
          <button
            type="button"
            role="tab"
            aria-selected={!customAxes && axisMode === presetResolution.defaultMode}
            className={`axis-mode-btn ${!customAxes && axisMode === (presetResolution.defaultMode === "compute" ? "compute" : "physical") ? "active" : ""}`}
            onClick={() => {
              setAxisMode(presetResolution.defaultMode);
              setCustomAxes(null);
            }}
            data-testid="axis-preset-primary"
          >
            {presetResolution.defaultMode === "compute"
              ? presetResolution.computeLabel
              : presetResolution.physicalLabel}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!customAxes && axisMode !== presetResolution.defaultMode}
            className={`axis-mode-btn ${!customAxes && axisMode !== presetResolution.defaultMode ? "active" : ""}`}
            onClick={() => {
              setAxisMode(presetResolution.defaultMode === "compute" ? "physical" : "compute");
              setCustomAxes(null);
            }}
            data-testid="axis-preset-secondary"
          >
            {presetResolution.defaultMode === "compute"
              ? presetResolution.physicalLabel
              : presetResolution.computeLabel}
          </button>
        </div>

        <div className="axis-customizers" aria-label="X Y Z 축 지표 커스터마이징">
          {(["x", "y", "z"] as const).map((axis) => {
            const val = activeAxes[axis];
            const tag = axis.toUpperCase() as "X" | "Y" | "Z";
            return (
              <label key={axis} className="axis-select-wrap">
                <button
                  type="button"
                  className={`axis-tag-btn ${focusedMetricKey === val ? "focused" : ""}`}
                  onClick={() => onFocusAxis(val, tag)}
                  title={`${tag}축 상세 해부로 이동`}
                  data-testid={`focus-axis-${axis}`}
                >
                  {tag}
                </button>
                <select
                  className="axis-select"
                  value={val}
                  onChange={(e) => handleAxisSelect(axis, e.target.value)}
                  aria-label={`${tag}축 지표 선택`}
                  data-testid={`select-axis-${axis}`}
                >
                  {presetResolution.availableKeys.map((k) => (
                    <option key={k} value={k}>
                      {AXIS_METRICS[k]?.shortLabel ?? k}
                    </option>
                  ))}
                  {!presetResolution.availableKeys.includes(val) && (
                    <option value={val}>{AXIS_METRICS[val]?.shortLabel ?? val}</option>
                  )}
                </select>
              </label>
            );
          })}
        </div>
      </div>

      {/* Main 3D Coordinate Canvas Container */}
      <div className="stage-canvas-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className={`constellation-canvas ${showCursorPointer ? "pointer" : ""}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          onWheel={handleWheel}
          data-testid="constellation-canvas"
          aria-label="인터랙티브 3D 하드웨어 별자리 좌표계 — 드래그하여 회전, 노드 클릭으로 1:1 비교"
        />

        {/* Loading Micro Indicator */}
        {loading && (
          <div className="stage-loading-pill">
            <span className="signal-dot" />
            <span>TELEMETRY SYNC...</span>
          </div>
        )}

        {/* Active Node Hover Tooltip (Solid Obsidian — Zero backdrop-filter) */}
        {hovered && tooltipStyle && (
          <div className="constellation-tooltip" style={tooltipStyle} data-testid="constellation-tooltip">
            <div className="ct-head">
              <span className="ct-cat">{hovered.node.peer.categoryLabel}</span>
              {hovered.node.peer.releaseDate && <span className="telemetry-num">{hovered.node.peer.releaseDate}</span>}
            </div>
            <div className="ct-name">{hovered.node.peer.name}</div>
            <div className="ct-metrics telemetry-num">
              <div>
                <span>X · {scene.axisX.def.shortLabel}</span>
                <strong>{hovered.node.peer.metricDisplay[scene.axisX.key] ?? "미계측"}</strong>
              </div>
              <div>
                <span>Y · {scene.axisY.def.shortLabel}</span>
                <strong>{hovered.node.peer.metricDisplay[scene.axisY.key] ?? "미계측"}</strong>
              </div>
              <div>
                <span>Z · {scene.axisZ.def.shortLabel}</span>
                <strong>{hovered.node.peer.metricDisplay[scene.axisZ.key] ?? "미계측"}</strong>
              </div>
            </div>
            <div className="ct-hint">
              {hovered.node.role === "peer"
                ? mode === "landing"
                  ? "클릭: 단독 상세 해부 열기"
                  : "클릭: 현재 기기와 1:1 비교 전환"
                : "클릭: 우측 인스펙터 수치 해부 포커스"}
            </div>
          </div>
        )}

        {/* Bottom-Left Camera Preset Micro HUD */}
        <div className="stage-hud-left" role="group" aria-label="3D 시점 프리셋">
          {(Object.keys(CAMERA_PRESETS) as CameraPresetKey[]).map((key) => (
            <button
              key={key}
              type="button"
              className={`hud-btn ${activePresetBtn === key ? "active" : ""}`}
              onClick={() => animateCameraTo(key, false)}
              data-testid={`cam-preset-${key}`}
            >
              {CAMERA_PRESETS[key].label}
            </button>
          ))}
          <button
            type="button"
            className="hud-btn"
            onClick={() => animateCameraTo("iso3d", true)}
            data-testid="cam-preset-reset"
          >
            초기 각도
          </button>
          <span className="hud-sep" />
          <button
            type="button"
            className="hud-btn hud-icon"
            onClick={() => adjustZoom(-0.15)}
            aria-label="축소"
            title="축소"
          >
            −
          </button>
          <button
            type="button"
            className="hud-btn hud-icon"
            onClick={() => adjustZoom(0.15)}
            aria-label="확대"
            title="확대"
          >
            +
          </button>
        </div>

        {/* Bottom-Right Coordinate Telemetry Status */}
        <div className="stage-hud-right telemetry-num">
          <span>DRAG TO ROTATE</span>
          <span className="hud-dot">·</span>
          <span>{scene.nodes.length} NODES</span>
          {mode === "compare" && scene.deltaSummary && (
            <>
              <span className="hud-dot">·</span>
              <span className="hud-signal">Δ {scene.deltaSummary}</span>
            </>
          )}
        </div>
      </div>

      {/* Bottom Dock: Generation Quick-Swap + Suggested Rivals */}
      <div className="stage-dock" data-testid="stage-dock">
        {generations && generations.length > 1 && (
          <div className="dock-group" data-testid="generation-switcher">
            <span className="micro-index">GEN</span>
            <div className="dock-chips">
              {generations.map((gen) => {
                const isCurrent =
                  Boolean(currentDeviceName) && gen.query.toLowerCase() === currentDeviceName?.toLowerCase();
                return (
                  <span key={gen.query} className={`gen-chip-pair ${isCurrent ? "active" : ""}`}>
                    <button
                      type="button"
                      className="dock-chip"
                      onClick={() => !isCurrent && onSelectDeviceSingle(gen.query)}
                      disabled={loading || isCurrent}
                    >
                      {gen.label}
                    </button>
                    {!isCurrent && mode === "single" && (
                      <button
                        type="button"
                        className="dock-vs-mini"
                        onClick={() => onCompareRival(gen.query)}
                        disabled={loading}
                        title={`${gen.label}와 1:1 비교`}
                      >
                        vs
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {suggestedRivals && suggestedRivals.length > 0 && (
          <div className="dock-group">
            <span className="micro-index">RIVALS</span>
            <div className="dock-chips">
              {suggestedRivals.slice(0, 4).map((rival) => (
                <button
                  key={rival.name}
                  type="button"
                  className="dock-chip dock-chip-rival"
                  onClick={() =>
                    mode === "single" ? onCompareRival(rival.name) : onSelectPeerForCompare(rival.name)
                  }
                  disabled={loading}
                  title={rival.reason}
                  data-testid={`rival-btn-${rival.name}`}
                >
                  <span className="rival-vs">vs</span>
                  <span>{makeShortDeviceLabel(rival.name)}</span>
                  <span className="rival-rel">{rival.relation}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === "landing" && (
          <div className="dock-group">
            <span className="micro-index">ECOSYSTEM</span>
            <span className="dock-note">
              3D 별자리 노드를 드래그해 각도를 회전하고, 원하는 기기 광점을 클릭해 실측 스펙 해부를 시작하세요.
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
