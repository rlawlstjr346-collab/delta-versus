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
  type CameraState,
  type PlottedConstellationNode,
  type Vec3,
} from "@/lib/constellation";
import type { ConstellationPeer, GenerationOption, SuggestedRival } from "@/lib/types";

interface SpatialConstellationCubeProps {
  mode: "single" | "compare";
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

interface AxisPopoverState {
  axis: "x" | "y" | "z";
  tag: "X" | "Y" | "Z";
  sx: number;
  sy: number;
}

interface PeerActionState {
  node: PlottedConstellationNode;
  sx: number;
  sy: number;
}

const DRAG_DISTANCE_THRESHOLD_PX = 5;
const CLICK_MAX_DURATION_MS = 280;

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

function cleanPresetTabLabel(raw: string, fallback: string): string {
  const cleaned = raw.replace(/^\d+\s*·\s*/, "").trim();
  if (cleaned === "연산 3대 벤치") return "성능 3축";
  if (cleaned === "디스플레이 · 물리 3축") return "체감 · 물리 3축";
  return cleaned || fallback;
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

  const deviceIdentityKey = `${mode}:${primaryPeer?.name ?? ""}:${secondaryPeer?.name ?? ""}`;
  const [axisMode, setAxisMode] = useState<AxisModeId>(presetResolution.defaultMode);
  const [customAxes, setCustomAxes] = useState<AxisTriplet | null>(null);
  const [hovered, setHovered] = useState<HoverState | null>(null);
  const [hoveredAxis, setHoveredAxis] = useState<"X" | "Y" | "Z" | null>(null);
  const [isAngleModified, setIsAngleModified] = useState(false);
  const [axisPopover, setAxisPopover] = useState<AxisPopoverState | null>(null);
  const [peerAction, setPeerAction] = useState<PeerActionState | null>(null);

  const activeAxes: AxisTriplet = useMemo(() => {
    if (customAxes) return customAxes;
    return axisMode === "compute" ? presetResolution.compute : presetResolution.physical;
  }, [axisMode, customAxes, presetResolution]);

  const scene = useMemo(
    () => buildConstellationScene(mode, primaryPeer, secondaryPeer, peers, activeAxes),
    [mode, primaryPeer, secondaryPeer, peers, activeAxes]
  );

  // Refs for zero-re-render 60fps canvas animation loop
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 800, h: 520 });
  const camRef = useRef<CameraState>({ ...INITIAL_CAMERA });
  const isAngleModifiedRef = useRef(false);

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

  const vectorAnimRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
  }>({ active: false, startTime: 0, duration: 420 });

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
    startTime: number;
    maxDist: number;
    lastX: number;
    lastY: number;
    pointerId: number;
  }>({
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

  // Trigger 0.95s landing sweep (then full stop) + 420ms A->B laser vector on device/pair entry
  const lastIdentityRef = useRef<string>("");
  useEffect(() => {
    if (lastIdentityRef.current !== deviceIdentityKey) {
      lastIdentityRef.current = deviceIdentityKey;
      setAxisMode(presetResolution.defaultMode);
      setCustomAxes(null);
      setHovered(null);
      setAxisPopover(null);
      setPeerAction(null);

      const reduced = prefersReducedMotion();
      const target = CAMERA_PRESETS.iso3d;
      if (reduced) {
        camRef.current = { ...INITIAL_CAMERA };
        camAnimRef.current = null;
        vectorAnimRef.current.active = false;
      } else {
        // 0.95s landing sweep from offset (-0.28 rad yaw, +0.08 rad pitch) into resting golden angle
        const startYaw = target.yaw - 0.28;
        const startPitch = clampPitch(target.pitch + 0.08);
        camRef.current.yaw = startYaw;
        camRef.current.pitch = startPitch;
        camRef.current.zoom = 1;
        camRef.current.velYaw = 0;
        camRef.current.velPitch = 0;
        camAnimRef.current = {
          active: true,
          startTime: performance.now(),
          duration: 950,
          useExpo: true,
          fromYaw: startYaw,
          fromPitch: startPitch,
          fromZoom: 0.96,
          toYaw: target.yaw,
          toPitch: target.pitch,
          toZoom: 1,
        };
        if (mode === "compare") {
          vectorAnimRef.current = {
            active: true,
            startTime: performance.now() + 140,
            duration: 420,
          };
        } else {
          vectorAnimRef.current.active = false;
        }
      }
      isAngleModifiedRef.current = false;
      setIsAngleModified(false);
      scheduleLoopRef.current();
    }
  }, [deviceIdentityKey, mode, presetResolution.defaultMode, prefersReducedMotion]);

  // Smooth 360ms node morph on axis mode switch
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

  // Close axis popover / peer action capsule on Escape
  useEffect(() => {
    if (!axisPopover && !peerAction) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAxisPopover(null);
        setPeerAction(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [axisPopover, peerAction]);

  const drawFrame = useCallback(
    (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;

      const dt = lastFrameTimeRef.current > 0 ? Math.min((now - lastFrameTimeRef.current) / 1000, 0.05) : 1 / 60;
      lastFrameTimeRef.current = now;

      const cam = camRef.current;
      let keepRunning = false;

      // 1. Camera animation (0.95s landing sweep or 360ms reset spring)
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
          syncAngleModified(cam.yaw, cam.pitch, cam.zoom);
        }
      } else {
        keepRunning = true;
      }

      // Sync angle onto DOM dataset (zero React re-render)
      canvas.dataset.yaw = cam.yaw.toFixed(3);
      canvas.dataset.pitch = cam.pitch.toFixed(3);

      // 3. Laser vector drawing progress (420ms easeTactileOut)
      let vectorProgress = 1;
      if (vectorAnimRef.current.active) {
        const elapsed = now - vectorAnimRef.current.startTime;
        if (elapsed < 0) {
          vectorProgress = 0;
          keepRunning = true;
        } else {
          const rawV = elapsed / vectorAnimRef.current.duration;
          vectorProgress = easeTactileOut(rawV);
          if (rawV >= 1) {
            vectorAnimRef.current.active = false;
            vectorProgress = 1;
          } else {
            keepRunning = true;
          }
        }
      }

      // 4. Node morph interpolation (360ms)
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

      // 5. Crisp 3D dashed internal grid planes (floor y=-1, back wall z=-1, side wall x=-1)
      ctx.save();
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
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

      // 6. Outer cube wireframe + razor-sharp primary X/Y/Z axis rails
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

      const originP = projectPoint({ x: -1, y: -1, z: -1 }, cam, w, h);
      const xEnd = projectPoint({ x: 1, y: -1, z: -1 }, cam, w, h);
      const yEnd = projectPoint({ x: -1, y: 1, z: -1 }, cam, w, h);
      const zEnd = projectPoint({ x: -1, y: -1, z: 1 }, cam, w, h);

      ctx.lineWidth = 1.35;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.34)";
      ctx.beginPath();
      ctx.moveTo(originP.sx, originP.sy);
      ctx.lineTo(xEnd.sx, xEnd.sy);
      ctx.moveTo(originP.sx, originP.sy);
      ctx.lineTo(yEnd.sx, yEnd.sy);
      ctx.moveTo(originP.sx, originP.sy);
      ctx.lineTo(zEnd.sx, zEnd.sy);
      ctx.stroke();
      ctx.restore();

      // 7. Clickable Pill Axis Endpoint Badges FIRST so ticks never collide with them
      const axisSpecs: Array<{ tag: "X" | "Y" | "Z"; pos: Vec3; domain: typeof currentScene.axisX }> = [
        { tag: "X", pos: { x: 1.18, y: -1.04, z: -1.02 }, domain: currentScene.axisX },
        { tag: "Y", pos: { x: -1.04, y: 1.2, z: -1.02 }, domain: currentScene.axisY },
        { tag: "Z", pos: { x: -1.04, y: -1.04, z: 1.18 }, domain: currentScene.axisZ },
      ];

      const newHitAxes: HitAxis[] = [];
      ctx.save();
      ctx.font = monoFont(10.5, 600);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (const ax of axisSpecs) {
        const p = projectPoint(ax.pos, cam, w, h);
        const label = `${ax.tag} · ${ax.domain.def.shortLabel} ▾`;
        const textW = ctx.measureText(label).width;
        const pillW = textW + 18 * fontScale;
        const pillH = 22 * fontScale;
        const sx = clamp(p.sx, pillW / 2 + 12, Math.max(pillW / 2 + 12, w - pillW / 2 - 12));
        const sy = clamp(p.sy, pillH / 2 + 10, Math.max(pillH / 2 + 10, h - pillH / 2 - 14));

        const isFocused = focusedMetricRef.current === ax.domain.key;
        const isHover = hoveredAxisRef.current === ax.tag;

        drawRoundedRect(ctx, sx - pillW / 2, sy - pillH / 2, pillW, pillH, 999);
        ctx.fillStyle = isFocused ? "#22140E" : isHover ? "#1B202A" : "#12151C";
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

        newHitAxes.push({ tag: ax.tag, metricKey: ax.domain.key, sx, sy, w: pillW, h: pillH });
      }
      ctx.restore();
      hitAxesRef.current = newHitAxes;

      // 8. Axis numeric tick marks (skip any tick overlapping an axis badge pill)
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
        const tw = ctx.measureText(text).width + 6;
        const th = 12 * fontScale;
        const rawTx = p.sx + (dx / len) * 15 * fontScale;
        const rawTy = p.sy + (dy / len) * 13 * fontScale;
        const tx = clamp(rawTx, tw / 2 + 8, Math.max(tw / 2 + 8, w - tw / 2 - 8));
        const ty = clamp(rawTy, th / 2 + 8, Math.max(th / 2 + 8, h - th / 2 - 12));
        const bx1 = tx - tw / 2;
        const by1 = ty - th / 2;
        const bx2 = tx + tw / 2;
        const by2 = ty + th / 2;

        // Avoid overlapping clickable axis endpoint pills
        for (const ax of newHitAxes) {
          const ax1 = ax.sx - ax.w / 2 - 4;
          const ay1 = ax.sy - ax.h / 2 - 4;
          const ax2 = ax.sx + ax.w / 2 + 4;
          const ay2 = ax.sy + ax.h / 2 + 4;
          if (!(bx2 < ax1 || bx1 > ax2 || by2 < ay1 || by1 > ay2)) {
            return;
          }
        }
        ctx.fillText(text, tx, ty);
        tickBoxes.push({ x1: bx1, y1: by1, x2: bx2, y2: by2 });
      };

      for (const tk of currentScene.axisX.ticks) drawTick({ x: tk.coord, y: -1, z: -1 }, tk.label);
      for (const tk of currentScene.axisY.ticks) if (tk.norm > 0) drawTick({ x: -1, y: tk.coord, z: -1 }, tk.label);
      for (const tk of currentScene.axisZ.ticks) if (tk.norm > 0) drawTick({ x: -1, y: -1, z: tk.coord }, tk.label);
      ctx.restore();

      // 9. Interpolated node positions & projections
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

      // 10. Active Floor Drop-Lines
      const activeEntries = projectedList.filter((e) => e.node.role !== "peer");
      for (const entry of activeEntries) {
        const { curPos, projected, node } = entry;
        const floorP = projectPoint({ x: curPos.x, y: -1, z: curPos.z }, cam, w, h);
        const xEdgeP = projectPoint({ x: curPos.x, y: -1, z: -1 }, cam, w, h);
        const zEdgeP = projectPoint({ x: -1, y: -1, z: curPos.z }, cam, w, h);

        const isSignal = node.role === "primary" || node.role === "compareB";
        ctx.save();
        ctx.lineWidth = 0.85;
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = isSignal ? "rgba(255, 79, 0, 0.25)" : "rgba(244, 245, 248, 0.18)";
        ctx.beginPath();
        ctx.moveTo(floorP.sx, floorP.sy);
        ctx.lineTo(xEdgeP.sx, xEdgeP.sy);
        ctx.moveTo(floorP.sx, floorP.sy);
        ctx.lineTo(zEdgeP.sx, zEdgeP.sy);
        ctx.stroke();

        ctx.lineWidth = 1.15;
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = isSignal ? "rgba(255, 79, 0, 0.62)" : "rgba(244, 245, 248, 0.42)";
        ctx.beginPath();
        ctx.moveTo(projected.sx, projected.sy);
        ctx.lineTo(floorP.sx, floorP.sy);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(floorP.sx, floorP.sy, 2.7 * fontScale, 0, Math.PI * 2);
        ctx.fillStyle = isSignal ? "#FF4F00" : "#D0D6E0";
        ctx.fill();
        ctx.restore();
      }

      // 11. 3D Laser Vector Drawing (A -> B, 420ms progress 0 -> 1)
      const nodeA = projectedList.find((e) => e.node.role === "compareA");
      const nodeB = projectedList.find((e) => e.node.role === "compareB");
      if (nodeA && nodeB && vectorProgress > 0.01) {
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
          const fullEndX = bx - ux * 11 * fontScale;
          const fullEndY = by - uy * 11 * fontScale;

          const curEndX = startX + (fullEndX - startX) * vectorProgress;
          const curEndY = startY + (fullEndY - startY) * vectorProgress;

          ctx.save();
          ctx.lineWidth = 2.1 * fontScale;
          ctx.lineCap = "round";
          ctx.strokeStyle = "#FF4F00";
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.lineTo(curEndX, curEndY);
          ctx.stroke();

          if (vectorProgress > 0.25) {
            const headLen = 8.5 * fontScale;
            const angle = Math.atan2(dy, dx);
            ctx.fillStyle = "#FF4F00";
            ctx.beginPath();
            ctx.moveTo(curEndX + ux * 2, curEndY + uy * 2);
            ctx.lineTo(
              curEndX - headLen * Math.cos(angle - Math.PI / 7),
              curEndY - headLen * Math.sin(angle - Math.PI / 7)
            );
            ctx.lineTo(
              curEndX - headLen * Math.cos(angle + Math.PI / 7),
              curEndY - headLen * Math.sin(angle + Math.PI / 7)
            );
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // 12. Painter's Z-Sort & Nodes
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
            ctx.strokeStyle = "rgba(244, 245, 248, 0.48)";
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          ctx.restore();

          newHitNodes.push({ sx: projected.sx, sy: projected.sy, r: Math.max(13, r + 6), node });
        } else {
          const isSignal = node.role === "primary" || node.role === "compareB";
          const r = 6.2 * projected.scale * fontScale;

          ctx.save();
          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, r + 4.8 * fontScale, 0, Math.PI * 2);
          ctx.strokeStyle = isSignal ? "rgba(255, 79, 0, 0.68)" : "rgba(244, 245, 248, 0.56)";
          ctx.lineWidth = 1.35 * fontScale;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, r, 0, Math.PI * 2);
          ctx.fillStyle = isSignal ? "#FF4F00" : "#F4F5F8";
          ctx.fill();

          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, 1.8 * fontScale, 0, Math.PI * 2);
          ctx.fillStyle = "#0C0E13";
          ctx.fill();
          ctx.restore();

          newHitNodes.push({ sx: projected.sx, sy: projected.sy, r: Math.max(16, r + 8), node });
        }
      }
      hitNodesRef.current = newHitNodes;

      // 13. Collision-Free Labels (Pill Active Tags + Delta Capsule + Landmark Peer Labels)
      type Box = { x1: number; y1: number; x2: number; y2: number };
      const hardBoxes: Box[] = []; // Axis pills + Active A/B pills + Delta capsule (NEVER overlap!)
      const placedBoxes: Box[] = []; // All boxes including dots & ticks
      const overlapsList = (list: Box[], x1: number, y1: number, x2: number, y2: number, pad = 4): boolean => {
        for (const b of list) {
          if (!(x2 < b.x1 - pad || x1 > b.x2 + pad || y2 < b.y1 - 3 || y1 > b.y2 + 3)) return true;
        }
        return false;
      };
      const collides = (x1: number, y1: number, x2: number, y2: number): boolean =>
        overlapsList(placedBoxes, x1, y1, x2, y2, 4);

      for (const ax of newHitAxes) {
        const b = { x1: ax.sx - ax.w / 2, y1: ax.sy - ax.h / 2, x2: ax.sx + ax.w / 2, y2: ax.sy + ax.h / 2 };
        hardBoxes.push(b);
        placedBoxes.push(b);
      }
      for (const tb of tickBoxes) placedBoxes.push(tb);
      for (const item of projectedList) {
        const rad = item.node.role === "peer" ? 7 * fontScale : 12 * fontScale;
        const b = {
          x1: item.projected.sx - rad,
          y1: item.projected.sy - rad,
          x2: item.projected.sx + rad,
          y2: item.projected.sy + rad,
        };
        if (item.node.role !== "peer") hardBoxes.push(b);
        placedBoxes.push(b);
      }

      // Priority order: B (signal target) -> A (baseline) -> primary so A/B targets always expose cleanly
      const prioritizedActive = [...activeEntries].sort((a, b) => {
        const rank = (role: PlottedConstellationNode["role"]) =>
          role === "compareB" ? 0 : role === "compareA" ? 1 : 2;
        return rank(a.node.role) - rank(b.node.role);
      });

      ctx.save();
      for (const item of prioritizedActive) {
        const { node, projected } = item;
        const isSignal = node.role === "primary" || node.role === "compareB";
        const prefix = node.role === "compareA" ? "A · " : node.role === "compareB" ? "B · " : "";
        const text = `${prefix}${node.peer.shortLabel}`;
        ctx.font = sansFont(11, 600);
        const tw = ctx.measureText(text).width;
        const pw = Math.min(w - 20, tw + 18 * fontScale);
        const ph = 23 * fontScale;

        const offsets = [
          { ox: 14 * fontScale, oy: -18 * fontScale },
          { ox: -pw - 14 * fontScale, oy: -18 * fontScale },
          { ox: 14 * fontScale, oy: 20 * fontScale },
          { ox: -pw - 14 * fontScale, oy: 20 * fontScale },
          { ox: -pw / 2, oy: -34 * fontScale },
          { ox: -pw / 2, oy: 34 * fontScale },
          { ox: 18 * fontScale, oy: -44 * fontScale },
          { ox: -pw - 18 * fontScale, oy: 42 * fontScale },
        ];
        let lx = clamp(projected.sx + 14 * fontScale, 10, Math.max(10, w - pw - 10));
        let ly = clamp(projected.sy - 26 * fontScale, 10, Math.max(10, h - ph - 18));
        let foundClean = false;
        // Pass 1: zero collision with anything
        for (const off of offsets) {
          const cx = clamp(projected.sx + off.ox, 10, Math.max(10, w - pw - 10));
          const cy = clamp(projected.sy + off.oy - ph / 2, 10, Math.max(10, h - ph - 18));
          if (!collides(cx, cy, cx + pw, cy + ph)) {
            lx = cx;
            ly = cy;
            foundClean = true;
            break;
          }
        }
        // Pass 2: guarantee ZERO collision with A/B pills, active dots, or axis badges (even in dense clusters)
        if (!foundClean) {
          for (const off of offsets) {
            const cx = clamp(projected.sx + off.ox, 10, Math.max(10, w - pw - 10));
            const cy = clamp(projected.sy + off.oy - ph / 2, 10, Math.max(10, h - ph - 18));
            if (!overlapsList(hardBoxes, cx, cy, cx + pw, cy + ph, 4)) {
              lx = cx;
              ly = cy;
              break;
            }
          }
        }

        drawRoundedRect(ctx, lx, ly, pw, ph, 999);
        ctx.fillStyle = "#12151C";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = isSignal ? "rgba(255, 79, 0, 0.72)" : "rgba(244, 245, 248, 0.45)";
        ctx.stroke();

        ctx.fillStyle = "#F4F5F8";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(text, lx + 9 * fontScale, ly + ph / 2 + 0.5);
        const box = { x1: lx, y1: ly, x2: lx + pw, y2: ly + ph };
        hardBoxes.push(box);
        placedBoxes.push(box);
      }

      // Midpoint Delta Capsule (fades in as laser vector completes, 4-way collision-free placement)
      if (nodeA && nodeB && currentScene.deltaSummary && vectorProgress > 0.55) {
        const capAlpha = clamp((vectorProgress - 0.55) / 0.45, 0, 1);
        const midX = (nodeA.projected.sx + nodeB.projected.sx) * 0.5;
        const midY = (nodeA.projected.sy + nodeB.projected.sy) * 0.5;
        ctx.font = monoFont(10.5, 600);
        const tw = ctx.measureText(currentScene.deltaSummary).width;
        const pw = tw + 18 * fontScale;
        const ph = 22 * fontScale;

        const capCandidates = [
          { cx: midX - pw - 16 * fontScale, cy: midY - ph / 2 },
          { cx: midX + 16 * fontScale, cy: midY - ph / 2 },
          { cx: midX - pw / 2, cy: midY - ph - 14 * fontScale },
          { cx: midX - pw / 2, cy: midY + 14 * fontScale },
          { cx: midX - pw - 16 * fontScale, cy: midY - ph - 10 * fontScale },
          { cx: midX + 16 * fontScale, cy: midY - ph - 10 * fontScale },
        ];
        let lx = clamp(capCandidates[0].cx, 10, w - pw - 10);
        let ly = clamp(capCandidates[0].cy, 10, h - ph - 20);
        for (const cand of capCandidates) {
          const cx = clamp(cand.cx, 10, w - pw - 10);
          const cy = clamp(cand.cy, 10, h - ph - 20);
          if (!collides(cx, cy, cx + pw, cy + ph)) {
            lx = cx;
            ly = cy;
            break;
          }
        }

        ctx.globalAlpha = capAlpha;
        drawRoundedRect(ctx, lx, ly, pw, ph, 999);
        ctx.fillStyle = "#181C25";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(255, 79, 0, 0.65)";
        ctx.stroke();

        ctx.fillStyle = "#F4F5F8";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(currentScene.deltaSummary, lx + pw / 2, ly + ph / 2 + 0.5);
        ctx.globalAlpha = 1;
        placedBoxes.push({ x1: lx, y1: ly, x2: lx + pw, y2: ly + ph });
      }

      // Front-most non-colliding peer landmark labels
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
          if (cand.lx < 10 || cand.lx + tw > w - 12 || cand.ly < 12 || cand.ly + ph > h - 20) continue;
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
    },
    [syncAngleModified]
  );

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

  const handleResetAngle = useCallback(() => {
    const target = CAMERA_PRESETS.iso3d;
    const cam = camRef.current;
    cam.velYaw = 0;
    cam.velPitch = 0;
    camAnimRef.current = {
      active: true,
      startTime: performance.now(),
      duration: prefersReducedMotion() ? 0 : 380,
      useExpo: true,
      fromYaw: cam.yaw,
      fromPitch: cam.pitch,
      fromZoom: cam.zoom,
      toYaw: target.yaw,
      toPitch: target.pitch,
      toZoom: 1,
    };
    isAngleModifiedRef.current = false;
    setIsAngleModified(false);
    scheduleLoopRef.current();
  }, [prefersReducedMotion]);

  // High-Res Branded PNG Blueprint Export
  const handleExportPng = useCallback(() => {
    const srcCanvas = canvasRef.current;
    if (!srcCanvas) return;
    const headerH = 92;
    const out = document.createElement("canvas");
    out.width = srcCanvas.width;
    out.height = srcCanvas.height + headerH;
    const ctx = out.getContext("2d");
    if (!ctx) return;

    // Solid obsidian backdrop
    ctx.fillStyle = "#0C0E13";
    ctx.fillRect(0, 0, out.width, out.height);

    // Subtle top specular highlight
    const grad = ctx.createRadialGradient(out.width * 0.5, 0, 10, out.width * 0.5, 0, out.width * 0.45);
    grad.addColorStop(0, "rgba(255,255,255,0.06)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, out.width, out.height);

    // Branded blueprint title strip
    ctx.fillStyle = "#F4F5F8";
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText("DELTA.", 28, 38);

    const headline =
      mode === "compare" && primaryPeer && secondaryPeer
        ? `${primaryPeer.name}  vs  ${secondaryPeer.name}`
        : primaryPeer?.name ?? "3D Hardware Constellation";
    ctx.font = '600 18px "Pretendard Variable", -apple-system, sans-serif';
    ctx.fillStyle = "#F4F5F8";
    ctx.fillText(headline, 128, 38);

    const subMeta = `X: ${scene.axisX.def.shortLabel}  ·  Y: ${scene.axisY.def.shortLabel}  ·  Z: ${scene.axisZ.def.shortLabel}${
      scene.deltaSummary ? `   |   Δ ${scene.deltaSummary}` : ""
    }`;
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillStyle = "#9CA2B0";
    ctx.fillText(subMeta, 28, 68);

    // Hairline separator
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, headerH - 1);
    ctx.lineTo(out.width, headerH - 1);
    ctx.stroke();

    // Draw live 3D constellation
    ctx.drawImage(srcCanvas, 0, headerH);

    const url = out.toDataURL("image/png");
    const a = document.createElement("a");
    const safeName = (
      mode === "compare" && primaryPeer && secondaryPeer
        ? `delta-${primaryPeer.shortLabel}-vs-${secondaryPeer.shortLabel}`
        : `delta-${primaryPeer?.shortLabel ?? "constellation"}`
    )
      .toLowerCase()
      .replace(/[^a-z0-9가-힣-]+/g, "-");
    a.href = url;
    a.download = `${safeName}.png`;
    a.click();
  }, [mode, primaryPeer, secondaryPeer, scene]);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    setAxisPopover(null);
    setPeerAction(null);
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic event capture error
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
      startTime: performance.now(),
      maxDist: 0,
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
      const distFromStart = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (distFromStart > drag.maxDist) drag.maxDist = distFromStart;
      if (distFromStart >= DRAG_DISTANCE_THRESHOLD_PX) {
        if (!drag.moved) {
          drag.moved = true;
          if (hoveredIdRef.current !== null) {
            hoveredIdRef.current = null;
            setHovered(null);
          }
        }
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

    const mx = e.nativeEvent.offsetX;
    const my = e.nativeEvent.offsetY;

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

      const endDist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      const durationMs = performance.now() - drag.startTime;
      const wasClick =
        !drag.moved &&
        drag.maxDist < DRAG_DISTANCE_THRESHOLD_PX &&
        endDist < DRAG_DISTANCE_THRESHOLD_PX &&
        durationMs <= CLICK_MAX_DURATION_MS;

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

        // 1. Axis badge click -> focus right inspector + open compact axis metric popover
        for (const ax of hitAxesRef.current) {
          if (Math.abs(mx - ax.sx) <= ax.w / 2 + 6 && Math.abs(my - ax.sy) <= ax.h / 2 + 6) {
            onFocusAxis(ax.metricKey, ax.tag);
            setAxisPopover({
              axis: ax.tag.toLowerCase() as "x" | "y" | "z",
              tag: ax.tag,
              sx: ax.sx,
              sy: ax.sy,
            });
            return;
          }
        }

        // 2. Node click (front-most first) -> peer opens precision 2-action capsule, active focuses inspector
        const hits = hitNodesRef.current;
        for (let i = hits.length - 1; i >= 0; i--) {
          const h = hits[i];
          if (Math.hypot(mx - h.sx, my - h.sy) <= h.r + 2) {
            if (h.node.role === "peer") {
              setHovered(null);
              setPeerAction({ node: h.node, sx: h.sx, sy: h.sy });
            } else {
              onFocusAxis(sceneRef.current.axisY.key, "Y");
            }
            return;
          }
        }
      } else {
        syncAngleModified(camRef.current.yaw, camRef.current.pitch, camRef.current.zoom);
      }

      scheduleLoopRef.current();
    },
    [onFocusAxis, syncAngleModified]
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

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      const cam = camRef.current;
      const step = e.deltaY > 0 ? -0.07 : 0.07;
      cam.zoom = clamp(cam.zoom + step, 0.75, 1.55);
      syncAngleModified(cam.yaw, cam.pitch, cam.zoom);
      scheduleLoopRef.current();
    },
    [syncAngleModified]
  );

  const handlePickAxisMetric = (metricKey: string) => {
    if (!axisPopover) return;
    setCustomAxes({
      ...activeAxes,
      [axisPopover.axis]: metricKey,
    });
    onFocusAxis(metricKey, axisPopover.tag);
    setAxisPopover(null);
  };

  const tooltipStyle = useMemo(() => {
    if (!hovered) return undefined;
    const { w, h } = sizeRef.current;
    const left = hovered.sx > w * 0.62 ? hovered.sx - 230 : hovered.sx + 16;
    const top = clamp(hovered.sy - 20, 12, Math.max(12, h - 148));
    return { left: clamp(left, 10, Math.max(10, w - 224)), top };
  }, [hovered]);

  const axisPopoverStyle = useMemo(() => {
    if (!axisPopover) return undefined;
    const { w, h } = sizeRef.current;
    return {
      left: clamp(axisPopover.sx - 96, 12, Math.max(12, w - 204)),
      top: clamp(axisPopover.sy + 18, 12, Math.max(12, h - 220)),
    };
  }, [axisPopover]);

  const peerActionStyle = useMemo(() => {
    if (!peerAction) return undefined;
    const { w, h } = sizeRef.current;
    const boxW = 248;
    const boxH = 148;
    const preferredLeft = peerAction.sx > w * 0.56 ? peerAction.sx - boxW - 14 : peerAction.sx + 14;
    return {
      left: clamp(preferredLeft, 10, Math.max(10, w - boxW - 10)),
      top: clamp(peerAction.sy - 28, 10, Math.max(10, h - boxH - 12)),
    };
  }, [peerAction]);

  const primaryTabLabel =
    presetResolution.defaultMode === "compute"
      ? cleanPresetTabLabel(presetResolution.computeLabel, "성능 3축")
      : cleanPresetTabLabel(presetResolution.physicalLabel, "물리 3축");
  const secondaryTabLabel =
    presetResolution.defaultMode === "compute"
      ? cleanPresetTabLabel(presetResolution.physicalLabel, "체감 · 물리 3축")
      : cleanPresetTabLabel(presetResolution.computeLabel, "확장 3축");
  const activeModeIndex = !customAxes && axisMode !== presetResolution.defaultMode ? 1 : 0;

  return (
    <section className="stage-bezel" data-testid="constellation-stage">
      {/* Minimal Floating Stage Top Bar */}
      <div className="stage-top-chrome">
        {/* Left: Single Sliding Pill Switch (성능 3축 <-> 체감 · 물리 3축) */}
        <div
          className="pill-switch"
          role="tablist"
          aria-label="3축 모드 전환"
          style={{ ["--pill-idx" as string]: activeModeIndex }}
        >
          <span className="pill-switch-thumb" aria-hidden="true" />
          <button
            type="button"
            role="tab"
            aria-selected={activeModeIndex === 0}
            className={`pill-switch-btn ${activeModeIndex === 0 ? "active" : ""}`}
            onClick={() => {
              setAxisMode(presetResolution.defaultMode);
              setCustomAxes(null);
              setAxisPopover(null);
            }}
            data-testid="axis-preset-primary"
          >
            {primaryTabLabel}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeModeIndex === 1}
            className={`pill-switch-btn ${activeModeIndex === 1 ? "active" : ""}`}
            onClick={() => {
              setAxisMode(presetResolution.defaultMode === "compute" ? "physical" : "compute");
              setCustomAxes(null);
              setAxisPopover(null);
            }}
            data-testid="axis-preset-secondary"
          >
            {secondaryTabLabel}
          </button>
        </div>

        {/* Right: Conditional Reset Angle Pill + PNG Blueprint Export */}
        <div className="stage-top-actions">
          <button
            type="button"
            className={`stage-pill-btn reset-angle-btn ${isAngleModified ? "visible" : ""}`}
            onClick={handleResetAngle}
            tabIndex={isAngleModified ? 0 : -1}
            aria-hidden={!isAngleModified}
            data-testid="cam-preset-reset"
          >
            각도 초기화 ↺
          </button>
          <button
            type="button"
            className="stage-pill-btn"
            onClick={handleExportPng}
            data-testid="export-png-btn"
          >
            {mode === "compare" ? "비교 도면 PNG 저장" : "도면 PNG 저장"}
          </button>
        </div>
      </div>

      {/* Main 3D Coordinate Canvas Viewport */}
      <div className="stage-canvas-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className={`constellation-canvas ${hovered || hoveredAxis ? "pointer" : ""}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          onWheel={handleWheel}
          data-testid="constellation-canvas"
          aria-label="인터랙티브 3D 하드웨어 별자리 좌표계"
        />

        {loading && (
          <div className="stage-loading-pill">
            <span className="signal-dot" />
            <span>동기화 중...</span>
          </div>
        )}

        {/* On-Demand Axis Metric Picker Popover (opens when user clicks X/Y/Z pill on canvas) */}
        {axisPopover && axisPopoverStyle && (
          <div className="axis-picker-popover" style={axisPopoverStyle} data-testid="axis-picker-popover">
            <div className="app-head">
              <span>{axisPopover.tag}축 지표 변경</span>
              <button type="button" className="app-close" onClick={() => setAxisPopover(null)}>
                ×
              </button>
            </div>
            <div className="app-list">
              {presetResolution.availableKeys.map((k) => {
                const isCur = activeAxes[axisPopover.axis] === k;
                return (
                  <button
                    key={k}
                    type="button"
                    className={`app-item ${isCur ? "active" : ""}`}
                    onClick={() => handlePickAxisMetric(k)}
                  >
                    <span>{AXIS_METRICS[k]?.shortLabel ?? k}</span>
                    <span className="telemetry-num app-unit">{AXIS_METRICS[k]?.unit ?? ""}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Precision Click Mini Action Capsule for Background Peer Nodes */}
        {peerAction && peerActionStyle && (
          <div className="peer-action-capsule" style={peerActionStyle} data-testid="peer-action-capsule">
            <div className="pac-head">
              <div className="pac-title-wrap">
                <span className="pac-cat">{peerAction.node.peer.categoryLabel}</span>
                <div className="pac-name">{peerAction.node.peer.name}</div>
              </div>
              <button
                type="button"
                className="app-close"
                onClick={() => setPeerAction(null)}
                aria-label="닫기"
              >
                ×
              </button>
            </div>
            <div className="pac-metrics telemetry-num">
              <span>X {peerAction.node.peer.metricDisplay[scene.axisX.key] ?? "미계측"}</span>
              <span>Y {peerAction.node.peer.metricDisplay[scene.axisY.key] ?? "미계측"}</span>
              <span>Z {peerAction.node.peer.metricDisplay[scene.axisZ.key] ?? "미계측"}</span>
            </div>
            <div className="pac-actions">
              <button
                type="button"
                className="pac-btn pac-btn-primary"
                onClick={() => {
                  const targetName = peerAction.node.peer.name;
                  setPeerAction(null);
                  onSelectPeerForCompare(targetName);
                }}
                data-testid="peer-action-compare"
              >
                현재 기기와 1:1 비교
              </button>
              <button
                type="button"
                className="pac-btn"
                onClick={() => {
                  const targetName = peerAction.node.peer.name;
                  setPeerAction(null);
                  onSelectDeviceSingle(targetName);
                }}
                data-testid="peer-action-single"
              >
                이 기기 단독 보기
              </button>
            </div>
          </div>
        )}

        {/* Solid Obsidian Node Hover Tooltip */}
        {hovered && !peerAction && tooltipStyle && (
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
                ? "클릭: 1:1 비교 · 단독 보기 선택"
                : "클릭: 우측 핵심 수치 포커스"}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Floating Pill Dock: Generation Switcher + 3 Rival Comparison Pills */}
      <div className="stage-bottom-dock" data-testid="stage-dock">
        {generations && generations.length > 1 && (
          <div className="dock-pill-group" data-testid="generation-switcher">
            {generations.map((gen) => {
              const isCurrent =
                Boolean(currentDeviceName) && gen.query.toLowerCase() === currentDeviceName?.toLowerCase();
              const shortGen = gen.label.replace(/\s*\(\d{4}\)/, "");
              return (
                <button
                  key={gen.query}
                  type="button"
                  className={`dock-pill ${isCurrent ? "active" : ""}`}
                  onClick={() => !isCurrent && onSelectDeviceSingle(gen.query)}
                  disabled={loading || isCurrent}
                  title={gen.label}
                >
                  {shortGen}
                </button>
              );
            })}
          </div>
        )}

        {suggestedRivals && suggestedRivals.length > 0 && (
          <div className="dock-pill-group">
            {suggestedRivals.slice(0, 3).map((rival) => (
              <button
                key={rival.name}
                type="button"
                className="dock-pill dock-pill-rival"
                onClick={() =>
                  mode === "single" ? onCompareRival(rival.name) : onSelectPeerForCompare(rival.name)
                }
                disabled={loading}
                title={rival.reason}
                data-testid={`rival-btn-${rival.name}`}
              >
                <span className="rival-vs">vs</span>
                <span>{makeShortDeviceLabel(rival.name)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
