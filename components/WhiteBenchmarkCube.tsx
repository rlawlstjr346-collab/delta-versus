"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildConstellationScene,
  CAMERA_PRESETS,
  clamp,
  clampPitch,
  easeTactileOut,
  INITIAL_CAMERA,
  profileToConstellationPeer,
  projectPoint,
  resolveAxisPresetsForDevices,
  shortestAngleDelta,
  sortNodesByDepth,
  type AxisModeId,
  type AxisTriplet,
  type CameraState,
  type PlottedConstellationNode,
  type Vec3,
} from "@/lib/constellation";
import type { AnalyzeResult, ConstellationPeer, DeviceProfile } from "@/lib/types";

interface WhiteBenchmarkCubeProps {
  result: AnalyzeResult;
  effectiveProfileA: DeviceProfile;
  effectiveProfileB: DeviceProfile | null;
  onCompareWithPeer: (peerName: string) => void;
  onSelectPeerSingle: (peerName: string) => void;
}

interface HitNode {
  sx: number;
  sy: number;
  r: number;
  node: PlottedConstellationNode;
}

interface HoverInfo {
  node: PlottedConstellationNode;
  sx: number;
  sy: number;
}

const DRAG_THRESHOLD_PX = 5;
const CLICK_MAX_MS = 300;

const CUBE_EDGES: Array<[Vec3, Vec3]> = [
  [{ x: -1, y: -1, z: -1 }, { x: 1, y: -1, z: -1 }],
  [{ x: 1, y: -1, z: -1 }, { x: 1, y: -1, z: 1 }],
  [{ x: 1, y: -1, z: 1 }, { x: -1, y: -1, z: 1 }],
  [{ x: -1, y: -1, z: 1 }, { x: -1, y: -1, z: -1 }],
  [{ x: -1, y: 1, z: -1 }, { x: 1, y: 1, z: -1 }],
  [{ x: 1, y: 1, z: -1 }, { x: 1, y: 1, z: 1 }],
  [{ x: 1, y: 1, z: 1 }, { x: -1, y: 1, z: 1 }],
  [{ x: -1, y: 1, z: 1 }, { x: -1, y: 1, z: -1 }],
  [{ x: -1, y: -1, z: -1 }, { x: -1, y: 1, z: -1 }],
  [{ x: 1, y: -1, z: -1 }, { x: 1, y: 1, z: -1 }],
  [{ x: 1, y: -1, z: 1 }, { x: 1, y: 1, z: 1 }],
  [{ x: -1, y: -1, z: 1 }, { x: -1, y: 1, z: 1 }],
];

const AXIS_SITE_LABELS: Record<string, string> = {
  geekbench6_single: "Geekbench 6",
  geekbench6_multi: "Geekbench 6 멀티",
  cinebench_r23_multi: "Cinebench R23",
  cinebench_r23_single: "Cinebench R23 싱글",
  cinebench_2024_multi: "Cinebench 2024",
  geekbench6_gpu: "GPU Compute",
  threemark_timespy: "3DMark Time Spy",
  threemark_wle: "3DMark WLE",
  brightness_nits: "화면 밝기 (nits)",
  battery_hours: "배터리 (시간)",
  battery_wh: "배터리 용량 (Wh)",
  weight_g: "무게 (g)",
  ram_gb: "메모리 (RAM)",
  storage_gb: "저장공간",
  vram_gb: "VRAM (GB)",
  mem_bandwidth_gbs: "메모리 대역폭",
  power_load_w: "소비 전력 (W)",
};

function getAxisPillText(tag: "X" | "Y" | "Z", key: string, fallbackShort: string): string {
  return `${tag} · ${AXIS_SITE_LABELS[key] ?? fallbackShort}`;
}

function easeExpoOut(t: number): number {
  const c = clamp(t, 0, 1);
  return c === 1 ? 1 : 1 - Math.pow(1 - c, 4.2);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function getPeerAxisDisplay(peer: ConstellationPeer, key: string): string {
  const disp = peer.metricDisplay[key];
  if (disp) return disp.replace(/\s*\([^)]*\)/g, "");
  const raw = peer.metrics[key];
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw >= 1000 ? Math.round(raw).toLocaleString("ko-KR") : String(raw);
  }
  return "—";
}

export function WhiteBenchmarkCube({
  result,
  effectiveProfileA,
  effectiveProfileB,
  onCompareWithPeer,
  onSelectPeerSingle,
}: WhiteBenchmarkCubeProps) {
  const isCompare = result.mode === "compare" && effectiveProfileB !== null;

  const primaryPeer = useMemo(() => profileToConstellationPeer(effectiveProfileA), [effectiveProfileA]);
  const secondaryPeer = useMemo(
    () => (effectiveProfileB ? profileToConstellationPeer(effectiveProfileB) : null),
    [effectiveProfileB]
  );
  const peers = useMemo(() => (result.peers ?? []).slice(0, 14), [result.peers]);

  const activePeers = useMemo(
    () => [primaryPeer, secondaryPeer].filter((p): p is ConstellationPeer => p !== null),
    [primaryPeer, secondaryPeer]
  );

  const presetResolution = useMemo(
    () => resolveAxisPresetsForDevices(activePeers, peers),
    [activePeers, peers]
  );

  const identityKey = `${result.mode}:${primaryPeer.name}:${secondaryPeer?.name ?? ""}`;
  const [axisMode, setAxisMode] = useState<AxisModeId>(presetResolution.defaultMode);
  const [hovered, setHovered] = useState<HoverInfo | null>(null);
  const [selectedPeer, setSelectedPeer] = useState<PlottedConstellationNode | null>(null);
  const [isAngleModified, setIsAngleModified] = useState(false);

  const activeAxes: AxisTriplet = useMemo(
    () => (axisMode === "compute" ? presetResolution.compute : presetResolution.physical),
    [axisMode, presetResolution]
  );

  const scene = useMemo(
    () =>
      buildConstellationScene(
        isCompare ? "compare" : "single",
        primaryPeer,
        secondaryPeer,
        peers,
        activeAxes
      ),
    [isCompare, primaryPeer, secondaryPeer, peers, activeAxes]
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 960, h: 420 });
  const camRef = useRef<CameraState>({ ...INITIAL_CAMERA });
  const isAngleModifiedRef = useRef(false);
  const sceneRef = useRef(scene);
  const hoveredIdRef = useRef<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const hitNodesRef = useRef<HitNode[]>([]);
  const rafRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const renderedPosRef = useRef<Map<string, Vec3>>(new Map());

  const camAnimRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    useExpo: boolean;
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
  }>({ active: false, startTime: 0, duration: 360, fromMap: new Map() });

  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    maxDist: 0,
    lastX: 0,
    lastY: 0,
    pointerId: -1,
  });

  const prefersReducedMotion = useCallback(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const syncAngleModified = useCallback((yaw: number, pitch: number, zoom: number) => {
    const dev =
      Math.abs(shortestAngleDelta(yaw, CAMERA_PRESETS.iso3d.yaw)) > 0.045 ||
      Math.abs(pitch - CAMERA_PRESETS.iso3d.pitch) > 0.045 ||
      Math.abs(zoom - 1) > 0.04;
    if (isAngleModifiedRef.current !== dev) {
      isAngleModifiedRef.current = dev;
      setIsAngleModified(dev);
    }
  }, []);

  const scheduleLoopRef = useRef<() => void>(() => {});
  const inViewportRef = useRef<boolean>(typeof IntersectionObserver === "undefined");
  const pendingSweepRef = useRef<boolean>(false);

  // 0.95s smooth landing sweep (deferred until viewport entry) -> full rAF sleep (0 idle rAF)
  const lastIdRef = useRef("");
  useEffect(() => {
    if (lastIdRef.current !== identityKey) {
      lastIdRef.current = identityKey;
      setAxisMode(presetResolution.defaultMode);
      setHovered(null);
      setSelectedPeer(null);
      selectedIdRef.current = null;

      const target = CAMERA_PRESETS.iso3d;
      if (prefersReducedMotion()) {
        camRef.current = { ...INITIAL_CAMERA };
        camAnimRef.current = null;
        pendingSweepRef.current = false;
      } else {
        const startYaw = target.yaw - 0.24;
        const startPitch = clampPitch(target.pitch + 0.06);
        camRef.current = {
          yaw: startYaw,
          pitch: startPitch,
          velYaw: 0,
          velPitch: 0,
          zoom: 0.97,
          dragging: false,
        };
        camAnimRef.current = {
          active: true,
          startTime: performance.now(),
          duration: 950,
          useExpo: true,
          fromYaw: startYaw,
          fromPitch: startPitch,
          fromZoom: 0.97,
          toYaw: target.yaw,
          toPitch: target.pitch,
          toZoom: 1,
        };
        pendingSweepRef.current = !inViewportRef.current;
      }
      isAngleModifiedRef.current = false;
      setIsAngleModified(false);
      scheduleLoopRef.current();
    }
  }, [identityKey, presetResolution.defaultMode, prefersReducedMotion]);

  // Smooth 360ms node morph on axis mode switch
  const prevSigRef = useRef("");
  useEffect(() => {
    const sig = `${scene.axisX.key}|${scene.axisY.key}|${scene.axisZ.key}|${scene.nodes
      .map((n) => `${n.peer.id}:${n.role}:${n.pos.x.toFixed(2)},${n.pos.y.toFixed(2)},${n.pos.z.toFixed(2)}`)
      .join(";")}`;
    sceneRef.current = scene;

    if (prevSigRef.current && prevSigRef.current !== sig && !prefersReducedMotion()) {
      const fromMap = new Map<string, Vec3>();
      for (const n of scene.nodes) {
        const prev = renderedPosRef.current.get(n.peer.id);
        fromMap.set(n.peer.id, prev ? { ...prev } : { x: 0, y: 0, z: 0 });
      }
      morphRef.current = { active: true, startTime: performance.now(), duration: 360, fromMap };
    } else {
      morphRef.current.active = false;
      const map = new Map<string, Vec3>();
      for (const n of scene.nodes) map.set(n.peer.id, { ...n.pos });
      renderedPosRef.current = map;
    }
    prevSigRef.current = sig;
    scheduleLoopRef.current();
  }, [scene, prefersReducedMotion]);

  useEffect(() => {
    selectedIdRef.current = selectedPeer?.peer.id ?? null;
    scheduleLoopRef.current();
  }, [selectedPeer]);

  const drawFrame = useCallback(
    (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;

      const dt =
        lastFrameTimeRef.current > 0 ? Math.min((now - lastFrameTimeRef.current) / 1000, 0.05) : 1 / 60;
      lastFrameTimeRef.current = now;

      const cam = camRef.current;
      let keepRunning = false;

      if (camAnimRef.current?.active) {
        const anim = camAnimRef.current;
        const rawT = anim.duration <= 0 ? 1 : (now - anim.startTime) / anim.duration;
        const eased = anim.useExpo ? easeExpoOut(rawT) : easeTactileOut(rawT);
        cam.yaw = anim.fromYaw + shortestAngleDelta(anim.fromYaw, anim.toYaw) * eased;
        cam.pitch = clampPitch(anim.fromPitch + (anim.toPitch - anim.fromPitch) * eased);
        cam.zoom = anim.fromZoom + (anim.toZoom - anim.fromZoom) * eased;
        if (rawT >= 1) {
          cam.yaw = anim.toYaw;
          cam.pitch = anim.toPitch;
          cam.zoom = anim.toZoom;
          anim.active = false;
          syncAngleModified(cam.yaw, cam.pitch, cam.zoom);
        } else {
          keepRunning = true;
        }
      } else if (!cam.dragging) {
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
          syncAngleModified(cam.yaw, cam.pitch, cam.zoom);
        }
      } else {
        keepRunning = true;
      }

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
      // Clean ultra-light viewport tint (#FAFAFC) inside pure white page
      ctx.fillStyle = "#FAFAFC";
      ctx.fillRect(0, 0, w, h);

      const fontScale = clamp(Math.min(w, h) / 480, 0.85, 1.32);
      const sansFont = (px: number, weight = 600) =>
        `${weight} ${Math.round(px * fontScale)}px "Pretendard Variable", Pretendard, -apple-system, sans-serif`;

      // 1. Subtle floor plane (y = -1)
      const f1 = projectPoint({ x: -1, y: -1, z: -1 }, cam, w, h);
      const f2 = projectPoint({ x: 1, y: -1, z: -1 }, cam, w, h);
      const f3 = projectPoint({ x: 1, y: -1, z: 1 }, cam, w, h);
      const f4 = projectPoint({ x: -1, y: -1, z: 1 }, cam, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(f1.sx, f1.sy);
      ctx.lineTo(f2.sx, f2.sy);
      ctx.lineTo(f3.sx, f3.sy);
      ctx.lineTo(f4.sx, f4.sy);
      ctx.closePath();
      ctx.fillStyle = "rgba(229, 229, 234, 0.36)";
      ctx.fill();
      ctx.restore();

      // 2. Hairline 1px grid lines
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#D4D4DC";
      ctx.setLineDash([2, 4]);
      const gridSteps = [-0.5, 0, 0.5];
      ctx.beginPath();
      for (const s of gridSteps) {
        let p1 = projectPoint({ x: s, y: -1, z: -1 }, cam, w, h);
        let p2 = projectPoint({ x: s, y: -1, z: 1 }, cam, w, h);
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);

        p1 = projectPoint({ x: -1, y: -1, z: s }, cam, w, h);
        p2 = projectPoint({ x: 1, y: -1, z: s }, cam, w, h);
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);

        p1 = projectPoint({ x: s, y: -1, z: -1 }, cam, w, h);
        p2 = projectPoint({ x: s, y: 1, z: -1 }, cam, w, h);
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);

        p1 = projectPoint({ x: -1, y: s, z: -1 }, cam, w, h);
        p2 = projectPoint({ x: 1, y: s, z: -1 }, cam, w, h);
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);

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

      // 3. Cube wireframe + crisp X/Y/Z axis rails
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(161, 161, 170, 0.45)";
      ctx.beginPath();
      for (const [a, b] of CUBE_EDGES) {
        const pa = projectPoint(a, cam, w, h);
        const pb = projectPoint(b, cam, w, h);
        ctx.moveTo(pa.sx, pa.sy);
        ctx.lineTo(pb.sx, pb.sy);
      }
      ctx.stroke();

      const originP = projectPoint({ x: -1, y: -1, z: -1 }, cam, w, h);
      const xEnd = projectPoint({ x: 1, y: -1, z: -1 }, cam, w, h);
      const yEnd = projectPoint({ x: -1, y: 1, z: -1 }, cam, w, h);
      const zEnd = projectPoint({ x: -1, y: -1, z: 1 }, cam, w, h);

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#52525B";
      ctx.beginPath();
      ctx.moveTo(originP.sx, originP.sy);
      ctx.lineTo(xEnd.sx, xEnd.sy);
      ctx.moveTo(originP.sx, originP.sy);
      ctx.lineTo(yEnd.sx, yEnd.sy);
      ctx.moveTo(originP.sx, originP.sy);
      ctx.lineTo(zEnd.sx, zEnd.sy);
      ctx.stroke();
      ctx.restore();

      // 4. Axis Endpoint Pills
      type Box = { x1: number; y1: number; x2: number; y2: number };
      const hardBoxes: Box[] = [];
      const placedBoxes: Box[] = [];
      const overlapsList = (list: Box[], x1: number, y1: number, x2: number, y2: number, pad = 4) =>
        list.some((b) => !(x2 < b.x1 - pad || x1 > b.x2 + pad || y2 < b.y1 - 3 || y1 > b.y2 + 3));

      const axisSpecs: Array<{ tag: "X" | "Y" | "Z"; pos: Vec3; domain: typeof currentScene.axisX }> = [
        { tag: "X", pos: { x: 1.18, y: -1.04, z: -1.02 }, domain: currentScene.axisX },
        { tag: "Y", pos: { x: -1.04, y: 1.2, z: -1.02 }, domain: currentScene.axisY },
        { tag: "Z", pos: { x: -1.04, y: -1.04, z: 1.18 }, domain: currentScene.axisZ },
      ];

      ctx.save();
      ctx.font = sansFont(10.5, 600);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (const ax of axisSpecs) {
        const p = projectPoint(ax.pos, cam, w, h);
        const label = getAxisPillText(ax.tag, ax.domain.key, ax.domain.def.shortLabel);
        const tw = ctx.measureText(label).width;
        const pillW = tw + 18 * fontScale;
        const pillH = 24 * fontScale;
        const sx = clamp(p.sx, pillW / 2 + 12, Math.max(pillW / 2 + 12, w - pillW / 2 - 12));
        const sy = clamp(p.sy, pillH / 2 + 12, Math.max(pillH / 2 + 12, h - pillH / 2 - 12));

        drawRoundedRect(ctx, sx - pillW / 2, sy - pillH / 2, pillW, pillH, 999);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "#E5E5EA";
        ctx.stroke();

        ctx.fillStyle = "#1D1D1F";
        ctx.fillText(label, sx, sy + 0.5);

        const b = { x1: sx - pillW / 2, y1: sy - pillH / 2, x2: sx + pillW / 2, y2: sy + pillH / 2 };
        hardBoxes.push(b);
        placedBoxes.push(b);
      }
      ctx.restore();

      // 5. Project all nodes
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

      // 6. Active drop-lines
      for (const entry of projectedList.filter((e) => e.node.role !== "peer")) {
        const { curPos, projected, node } = entry;
        const floorP = projectPoint({ x: curPos.x, y: -1, z: curPos.z }, cam, w, h);
        const isBlue = node.role === "compareB";
        ctx.save();
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = isBlue ? "rgba(37, 99, 235, 0.48)" : "rgba(29, 29, 31, 0.32)";
        ctx.beginPath();
        ctx.moveTo(projected.sx, projected.sy);
        ctx.lineTo(floorP.sx, floorP.sy);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(floorP.sx, floorP.sy, 2.8 * fontScale, 0, Math.PI * 2);
        ctx.fillStyle = isBlue ? "#2563EB" : "#111111";
        ctx.fill();
        ctx.restore();
      }

      // 7. A -> B 3D Vector Arrow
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
        if (dist > 10) {
          const ux = dx / dist;
          const uy = dy / dist;
          const startX = ax + ux * 10 * fontScale;
          const startY = ay + uy * 10 * fontScale;
          const endX = bx - ux * 11 * fontScale;
          const endY = by - uy * 11 * fontScale;

          ctx.save();
          ctx.lineWidth = 2.2 * fontScale;
          ctx.lineCap = "round";
          ctx.strokeStyle = "#2563EB";
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.lineTo(endX, endY);
          ctx.stroke();

          const headLen = 9 * fontScale;
          const angle = Math.atan2(dy, dx);
          ctx.fillStyle = "#2563EB";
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

      // 8. Z-Sorted Nodes
      const sorted = sortNodesByDepth(projectedList);
      const newHitNodes: HitNode[] = [];

      for (const item of sorted) {
        const { node, projected } = item;
        const df = clamp((projected.depth + 1.4) / 2.8, 0, 1);
        const isHovered = hoveredIdRef.current === node.peer.id;
        const isSelected = selectedIdRef.current === node.peer.id;

        if (node.role === "peer") {
          const r = (3.8 + df * 2.2) * fontScale * (isHovered || isSelected ? 1.38 : 1);
          ctx.save();
          if (isSelected || isHovered) {
            ctx.beginPath();
            ctx.arc(projected.sx, projected.sy, r + 4 * fontScale, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(37, 99, 235, 0.14)";
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, r, 0, Math.PI * 2);
          ctx.fillStyle = isSelected
            ? "#1D4ED8"
            : isHovered
            ? "#1D1D1F"
            : `rgba(148, 163, 184, ${(0.55 + df * 0.35).toFixed(2)})`;
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = "#FFFFFF";
          ctx.stroke();
          ctx.restore();

          newHitNodes.push({ sx: projected.sx, sy: projected.sy, r: Math.max(14, r + 7), node });
        } else {
          const isBlue = node.role === "compareB";
          const r = 6.8 * projected.scale * fontScale;
          ctx.save();
          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, r + 5 * fontScale, 0, Math.PI * 2);
          ctx.fillStyle = isBlue ? "rgba(37, 99, 235, 0.16)" : "rgba(17, 17, 17, 0.12)";
          ctx.fill();

          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, r, 0, Math.PI * 2);
          ctx.fillStyle = isBlue ? "#2563EB" : "#111111";
          ctx.fill();
          ctx.lineWidth = 2 * fontScale;
          ctx.strokeStyle = "#FFFFFF";
          ctx.stroke();
          ctx.restore();

          newHitNodes.push({ sx: projected.sx, sy: projected.sy, r: Math.max(18, r + 9), node });
          placedBoxes.push({
            x1: projected.sx - r - 3,
            y1: projected.sy - r - 3,
            x2: projected.sx + r + 3,
            y2: projected.sy + r + 3,
          });
        }
      }
      hitNodesRef.current = newHitNodes;

      // 9. Collision-Free Pills & Landmark Peer Labels
      const placePill = (
        anchorX: number,
        anchorY: number,
        text: string,
        bg: string,
        fg: string,
        border: string,
        isHard: boolean
      ) => {
        ctx.save();
        ctx.font = sansFont(11, 700);
        const tw = ctx.measureText(text).width;
        const pw = tw + 16 * fontScale;
        const ph = 22 * fontScale;

        const offsets: Array<[number, number]> = [
          [0, -22 * fontScale],
          [pw / 2 + 12, 0],
          [-pw / 2 - 12, 0],
          [0, 24 * fontScale],
          [pw / 2 + 10, -18 * fontScale],
          [-pw / 2 - 10, -18 * fontScale],
        ];

        let chosenX = clamp(anchorX, pw / 2 + 10, w - pw / 2 - 10);
        let chosenY = clamp(anchorY - 22 * fontScale, ph / 2 + 14, h - ph / 2 - 10);
        let foundClean = false;

        for (const [ox, oy] of offsets) {
          const cx = clamp(anchorX + ox, pw / 2 + 10, w - pw / 2 - 10);
          const cy = clamp(anchorY + oy, ph / 2 + 14, h - ph / 2 - 10);
          const bx1 = cx - pw / 2;
          const by1 = cy - ph / 2;
          const bx2 = cx + pw / 2;
          const by2 = cy + ph / 2;
          if (!overlapsList(hardBoxes, bx1, by1, bx2, by2, 5)) {
            chosenX = cx;
            chosenY = cy;
            foundClean = true;
            break;
          }
        }

        if (!isHard && !foundClean) {
          ctx.restore();
          return;
        }

        drawRoundedRect(ctx, chosenX - pw / 2, chosenY - ph / 2, pw, ph, 999);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = border;
        ctx.stroke();

        ctx.fillStyle = fg;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, chosenX, chosenY + 0.5);
        ctx.restore();

        const box = {
          x1: chosenX - pw / 2,
          y1: chosenY - ph / 2,
          x2: chosenX + pw / 2,
          y2: chosenY + ph / 2,
        };
        if (isHard) hardBoxes.push(box);
        placedBoxes.push(box);
      };

      if (nodeB) {
        placePill(
          nodeB.projected.sx,
          nodeB.projected.sy,
          `B · ${nodeB.node.peer.shortLabel}`,
          "#2563EB",
          "#FFFFFF",
          "#1D4ED8",
          true
        );
      }
      if (nodeA) {
        placePill(
          nodeA.projected.sx,
          nodeA.projected.sy,
          `A · ${nodeA.node.peer.shortLabel}`,
          "#111111",
          "#FFFFFF",
          "#111111",
          true
        );
      }
      const singlePrimary = projectedList.find((e) => e.node.role === "primary");
      if (singlePrimary) {
        placePill(
          singlePrimary.projected.sx,
          singlePrimary.projected.sy,
          singlePrimary.node.peer.shortLabel,
          "#111111",
          "#FFFFFF",
          "#111111",
          true
        );
      }

      if (nodeA && nodeB && currentScene.deltaSummary) {
        const mx = (nodeA.projected.sx + nodeB.projected.sx) / 2;
        const my = (nodeA.projected.sy + nodeB.projected.sy) / 2;
        placePill(
          mx,
          my,
          currentScene.deltaSummary,
          "#FFFFFF",
          "#1D4ED8",
          "rgba(37, 99, 235, 0.35)",
          true
        );
      }

      ctx.save();
      ctx.font = sansFont(9.8, 500);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      let peerLabelCount = 0;
      const peerEntries = [...sorted].reverse().filter((e) => e.node.role === "peer");
      for (const item of peerEntries) {
        if (peerLabelCount >= 7) break;
        const lbl = item.node.peer.shortLabel;
        const tw = ctx.measureText(lbl).width;
        const lx = item.projected.sx + 9;
        const ly = item.projected.sy;
        const bx1 = lx - 2;
        const by1 = ly - 7;
        const bx2 = lx + tw + 4;
        const by2 = ly + 7;
        if (bx1 < 10 || bx2 > w - 10 || by1 < 14 || by2 > h - 10) continue;
        if (overlapsList(placedBoxes, bx1, by1, bx2, by2, 6)) continue;

        ctx.fillStyle = "#6E6E73";
        ctx.fillText(lbl, lx, ly);
        placedBoxes.push({ x1: bx1, y1: by1, x2: bx2, y2: by2 });
        peerLabelCount++;
      }
      ctx.restore();

      return keepRunning;
    },
    [syncAngleModified]
  );

  const scheduleLoop = useCallback(() => {
    if (!inViewportRef.current) return;
    if (rafRef.current) return;
    const step = (now: number) => {
      rafRef.current = 0;
      if (!inViewportRef.current) {
        lastFrameTimeRef.current = 0;
        return;
      }
      const more = drawFrame(now);
      if (more) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        lastFrameTimeRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }, [drawFrame]);

  // Synchronous ref assignment prevents Strict Mode remount blank-canvas freeze
  scheduleLoopRef.current = scheduleLoop;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        sizeRef.current = { w: rect.width, h: rect.height };
        if (inViewportRef.current) {
          drawFrame(performance.now());
          scheduleLoop();
        }
      }
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((entry) => entry.isIntersecting);
          inViewportRef.current = visible;
          if (visible) {
            if (pendingSweepRef.current && camAnimRef.current?.active) {
              camAnimRef.current.startTime = performance.now();
              pendingSweepRef.current = false;
            }
            const rect = el.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              sizeRef.current = { w: rect.width, h: rect.height };
            }
            scheduleLoop();
          } else if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = 0;
            lastFrameTimeRef.current = 0;
          }
        },
        { threshold: 0.05 }
      );
      io.observe(el);
    } else {
      inViewportRef.current = true;
    }

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => {
      io?.disconnect();
      ro.disconnect();
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [drawFrame, scheduleLoop]);

  function findHitNode(x: number, y: number): HitNode | null {
    const hits = hitNodesRef.current;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (Math.hypot(x - h.sx, y - h.sy) <= h.r) return h;
    }
    return null;
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    dragRef.current = {
      active: true,
      moved: false,
      startX: x,
      startY: y,
      startTime: performance.now(),
      maxDist: 0,
      lastX: x,
      lastY: y,
      pointerId: e.pointerId,
    };
    camRef.current.dragging = true;
    camRef.current.velYaw = 0;
    camRef.current.velPitch = 0;
    camAnimRef.current = null;
    e.currentTarget.setPointerCapture(e.pointerId);
    scheduleLoop();
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (dragRef.current.active) {
      const dx = x - dragRef.current.lastX;
      const dy = y - dragRef.current.lastY;
      dragRef.current.lastX = x;
      dragRef.current.lastY = y;
      const dist = Math.hypot(x - dragRef.current.startX, y - dragRef.current.startY);
      if (dist > dragRef.current.maxDist) dragRef.current.maxDist = dist;
      if (dist > DRAG_THRESHOLD_PX) {
        dragRef.current.moved = true;
        setHovered(null);
      }

      const sensitivity = 0.0082;
      camRef.current.yaw += dx * sensitivity;
      camRef.current.pitch = clampPitch(camRef.current.pitch + dy * sensitivity);
      camRef.current.velYaw = dx * sensitivity * 0.55;
      camRef.current.velPitch = dy * sensitivity * 0.55;
      syncAngleModified(camRef.current.yaw, camRef.current.pitch, camRef.current.zoom);
      scheduleLoop();
      return;
    }

    const hit = findHitNode(x, y);
    const nextId = hit?.node.peer.id ?? null;
    if (hoveredIdRef.current !== nextId) {
      hoveredIdRef.current = nextId;
      setHovered(hit ? { node: hit.node, sx: hit.sx, sy: hit.sy } : null);
      scheduleLoop();
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const elapsed = performance.now() - dragRef.current.startTime;
    const wasClick = dragRef.current.maxDist < DRAG_THRESHOLD_PX && elapsed <= CLICK_MAX_MS;

    dragRef.current.active = false;
    camRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (wasClick) {
      const hit = findHitNode(x, y);
      if (hit && hit.node.role === "peer") {
        setSelectedPeer(hit.node);
      } else if (!hit) {
        setSelectedPeer(null);
      }
    }
    scheduleLoop();
  }

  function handleResetAngle() {
    const target = CAMERA_PRESETS.iso3d;
    camRef.current.velYaw = 0;
    camRef.current.velPitch = 0;
    camAnimRef.current = {
      active: true,
      startTime: performance.now(),
      duration: 360,
      useExpo: false,
      fromYaw: camRef.current.yaw,
      fromPitch: camRef.current.pitch,
      fromZoom: camRef.current.zoom,
      toYaw: target.yaw,
      toPitch: target.pitch,
      toZoom: 1,
    };
    scheduleLoop();
  }

  function handleExportPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    const safeName = `${primaryPeer.shortLabel}${secondaryPeer ? `-vs-${secondaryPeer.shortLabel}` : ""}`
      .replace(/[^a-zA-Z0-9가-힣-_]+/g, "_")
      .slice(0, 48);
    link.download = `delta-3d-${safeName}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  const computeTabLabel =
    presetResolution.defaultMode === "compute"
      ? "성능 3축: Geekbench 6 · Cinebench R23 · 3DMark"
      : presetResolution.computeLabel.replace(/^\d+\s*·\s*/, "");
  const physicalTabLabel =
    presetResolution.defaultMode === "compute"
      ? "실사용 3축: 화면 밝기 · 배터리 · 무게"
      : presetResolution.physicalLabel.replace(/^\d+\s*·\s*/, "");

  return (
    <section className="wbc-section" data-testid="white-3d-cube" aria-label="3D 다중 벤치마크 그래프">
      {/* Top Minimal Control Strip */}
      <div className="wbc-toolbar">
        <div className="wbc-mode-switch" role="tablist" aria-label="3D 그래프 축 선택">
          <button
            type="button"
            role="tab"
            aria-selected={axisMode === "compute"}
            className={`wbc-mode-btn ${axisMode === "compute" ? "is-active" : ""}`}
            onClick={() => setAxisMode("compute")}
            data-testid="cube-mode-compute"
          >
            {computeTabLabel}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={axisMode === "physical"}
            className={`wbc-mode-btn ${axisMode === "physical" ? "is-active" : ""}`}
            onClick={() => setAxisMode("physical")}
            data-testid="cube-mode-physical"
          >
            {physicalTabLabel}
          </button>
        </div>

        <div className="wbc-actions">
          {isAngleModified && (
            <button
              type="button"
              className="wbc-action-btn"
              onClick={handleResetAngle}
              data-testid="cube-reset-angle"
            >
              각도 초기화 ↺
            </button>
          )}
          <button
            type="button"
            className="wbc-action-btn"
            onClick={handleExportPng}
            data-testid="cube-save-png"
          >
            이미지 저장
          </button>
        </div>
      </div>

      {/* Full-Width Single #FAFAFC 3D Viewport (Zero Outer Card Border) */}
      <div className="wbc-stage-wrap" ref={stageRef}>
        <canvas
          ref={canvasRef}
          className="wbc-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            hoveredIdRef.current = null;
            setHovered(null);
            scheduleLoop();
          }}
          aria-label="인터랙티브 3D 벤치마크 그래프"
          data-testid="white-3d-canvas"
        />

        {/* Hover Popover */}
        {hovered && !selectedPeer && (
          <div
            className="wbc-hover-card tabular"
            style={{
              left: `${clamp(hovered.sx + 14, 14, Math.max(14, sizeRef.current.w - 240))}px`,
              top: `${clamp(hovered.sy - 14, 14, Math.max(14, sizeRef.current.h - 115))}px`,
            }}
          >
            <strong className="wbc-hover-name">{hovered.node.peer.name}</strong>
            <div className="wbc-hover-metrics">
              <span>
                {scene.axisX.def.shortLabel}: {getPeerAxisDisplay(hovered.node.peer, scene.axisX.key)}
              </span>
              <span>
                {scene.axisY.def.shortLabel}: {getPeerAxisDisplay(hovered.node.peer, scene.axisY.key)}
              </span>
              <span>
                {scene.axisZ.def.shortLabel}: {getPeerAxisDisplay(hovered.node.peer, scene.axisZ.key)}
              </span>
            </div>
            {hovered.node.role === "peer" && (
              <span className="wbc-hover-hint">클릭해서 바로 비교</span>
            )}
          </div>
        )}

        {/* Clicked Peer Action Popover inside Canvas */}
        {selectedPeer && (
          <div className="wbc-peer-popover" data-testid="cube-peer-action-card">
            <div className="wbc-peer-head">
              <strong className="wbc-peer-name">{selectedPeer.peer.name}</strong>
              <button
                type="button"
                className="wbc-peer-close"
                onClick={() => setSelectedPeer(null)}
                aria-label="선택 닫기"
              >
                ×
              </button>
            </div>
            <div className="wbc-peer-stats tabular">
              <span>
                {scene.axisX.def.shortLabel} <strong>{getPeerAxisDisplay(selectedPeer.peer, scene.axisX.key)}</strong>
              </span>
              <span>
                {scene.axisY.def.shortLabel} <strong>{getPeerAxisDisplay(selectedPeer.peer, scene.axisY.key)}</strong>
              </span>
              <span>
                {scene.axisZ.def.shortLabel} <strong>{getPeerAxisDisplay(selectedPeer.peer, scene.axisZ.key)}</strong>
              </span>
            </div>
            <div className="wbc-peer-btns">
              <button
                type="button"
                className="btn-ink btn-xs"
                onClick={() => onCompareWithPeer(selectedPeer.peer.name)}
              >
                이 기기와 바로 비교
              </button>
              <button
                type="button"
                className="btn-outline btn-xs"
                onClick={() => onSelectPeerSingle(selectedPeer.peer.name)}
              >
                단독 스펙 보기
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Minimal Bottom Legend */}
      <div className="wbc-legend-footer">
        <div className="wbc-legend-items">
          <span className="wbc-legend-item">
            <span className="wbc-dot dot-ink" />
            {isCompare ? `A · ${primaryPeer.shortLabel}` : primaryPeer.shortLabel}
          </span>
          {secondaryPeer && (
            <span className="wbc-legend-item">
              <span className="wbc-dot dot-blue" />
              {`B · ${secondaryPeer.shortLabel}`}
            </span>
          )}
          <span className="wbc-legend-item is-muted">
            <span className="wbc-dot dot-peer" />
            주변 기기 ({peers.length})
          </span>
        </div>
        <span className="wbc-legend-hint">드래그로 회전 · 점 클릭으로 비교</span>
      </div>
    </section>
  );
}
