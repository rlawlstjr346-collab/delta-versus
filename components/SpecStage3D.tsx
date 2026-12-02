"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildUniversalSpace3DScene,
  DEFAULT_ORBIT_PITCH,
  DEFAULT_ORBIT_YAW,
  determine3DWinner,
  formatStagePercentDelta,
  getAlwaysVisibleLabelNodes,
  getCameraPresetForAxis,
  getLandmarkPeerSlugs,
  MAX_STAGE_ZOOM,
  MIN_STAGE_ZOOM,
  project3DPoint,
  type DynamicYAxisOverride,
  type Space3DMode,
  type Space3DNode,
} from "@/lib/space3d";
import type { UniversalDeviceSpec } from "@/lib/types";

export interface StageFocusSpec {
  metricId: string;
  label: string;
  mode: Space3DMode;
  axisIndex: 0 | 1 | 2;
  dynamicY?: DynamicYAxisOverride | null;
}

interface SpecStage3DProps {
  primary: UniversalDeviceSpec;
  primaryTrimId: string;
  secondary: UniversalDeviceSpec | null;
  secondaryTrimId: string | null;
  focus?: StageFocusSpec | null;
  onClearFocus?: () => void;
}

interface Rect2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const MIN_PITCH = 0.08;
const MAX_PITCH = 0.92;
const FRICTION = 0.88;
const STOP_EPSILON = 0.0003;

function clampPitch(p: number): number {
  return Math.max(MIN_PITCH, Math.min(MAX_PITCH, p));
}

function clampZoom(z: number): number {
  return Math.max(MIN_STAGE_ZOOM, Math.min(MAX_STAGE_ZOOM, z));
}

const CUBE_VERTICES: Array<[number, number, number]> = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];

const SECONDARY_CUBE_EDGES: Array<[number, number]> = [
  [1, 2], [2, 3],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [1, 5], [2, 6], [3, 7],
];

function fmtAxisVal(val: number, unit: string): string {
  const num =
    val >= 1000
      ? Math.round(val).toLocaleString("ko-KR")
      : Number.isInteger(val)
      ? String(val)
      : val.toFixed(2).replace(/\.?0+$/, "");
  if (!unit || unit === "pts") return num;
  return unit.length >= 2 && unit !== "Hz" && unit !== "GB" && unit !== "MP"
    ? `${num} ${unit}`
    : `${num}${unit}`;
}

export function SpecStage3D({
  primary,
  primaryTrimId,
  secondary,
  secondaryTrimId,
  focus = null,
  onClearFocus,
}: SpecStage3DProps) {
  const [mode, setMode] = useState<Space3DMode>("performance");
  const [hoveredNode, setHoveredNode] = useState<{ node: Space3DNode; sx: number; sy: number } | null>(null);
  const [viewSize, setViewSize] = useState<{ w: number; h: number }>({ w: 896, h: 274 });
  const [zoomPct, setZoomPct] = useState<number>(100);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useRef(true);

  const yawRef = useRef(DEFAULT_ORBIT_YAW);
  const pitchRef = useRef(DEFAULT_ORBIT_PITCH);
  const zoomRef = useRef(1);
  const targetYawRef = useRef<number | null>(null);
  const targetPitchRef = useRef<number | null>(null);
  const targetZoomRef = useRef(1);
  const lastReportedZoomPctRef = useRef(100);

  const velYawRef = useRef(0);
  const velPitchRef = useRef(0);
  const draggingRef = useRef(false);
  const movedDuringDragRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchPrevDistRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const settleUntilRef = useRef<number>(0);
  const hitTargetsRef = useRef<Array<{ node: Space3DNode; sx: number; sy: number; r: number }>>([]);

  const scene = useMemo(
    () =>
      buildUniversalSpace3DScene(
        primary,
        primaryTrimId,
        secondary,
        secondaryTrimId,
        mode,
        focus?.dynamicY ?? null
      ),
    [primary, primaryTrimId, secondary, secondaryTrimId, mode, focus?.dynamicY]
  );

  const alwaysVisibleSlugs = useMemo(
    () => new Set(getAlwaysVisibleLabelNodes(scene).map((n) => n.slug)),
    [scene]
  );

  // Kept for zero-regression compatibility (always empty in V3.2 pure mode)
  const _unusedLandmarks = useMemo(() => getLandmarkPeerSlugs(scene), [scene]);
  void _unusedLandmarks;

  const focusAxis = focus ? focus.axisIndex : null;
  const winnerSide = useMemo(() => determine3DWinner(scene, focusAxis), [scene, focusAxis]);

  const activeDeltaBadge = useMemo(() => {
    const p = scene.nodes.find((n) => n.role === "primary");
    const s = scene.nodes.find((n) => n.role === "secondary");
    if (!p || !s) return null;
    if (focusAxis === 0) {
      const r = formatStagePercentDelta(p.rawX, s.rawX, scene.axes.xHigherIsBetter, scene.axes.xUnit);
      return { axisLabel: scene.axes.xLabel.split(/\s*\(/)[0], ratioText: r.label, winner: r.winner };
    }
    if (focusAxis === 1) {
      const r = formatStagePercentDelta(p.rawY, s.rawY, scene.axes.yHigherIsBetter, scene.axes.yUnit);
      return { axisLabel: scene.axes.yLabel.split(/\s*\(/)[0], ratioText: r.label, winner: r.winner };
    }
    if (focusAxis === 2) {
      const r = formatStagePercentDelta(p.rawZ, s.rawZ, scene.axes.zHigherIsBetter, scene.axes.zUnit);
      return { axisLabel: scene.axes.zLabel.split(/\s*\(/)[0], ratioText: r.label, winner: r.winner };
    }
    return scene.deltaBadge;
  }, [scene, focusAxis]);

  useEffect(() => {
    if (!scene.canUseMobilityMode && mode === "mobility") {
      setMode("performance");
    }
  }, [scene.canUseMobilityMode, mode]);

  useEffect(() => {
    if (!focus) return;
    const nextMode: Space3DMode =
      focus.mode === "mobility" && !focus.dynamicY && scene.canUseMobilityMode ? "mobility" : "performance";
    setMode(nextMode);
    const preset = getCameraPresetForAxis(focus.axisIndex);
    velYawRef.current = 0;
    velPitchRef.current = 0;
    settleUntilRef.current = 0;
    targetYawRef.current = preset.yaw;
    targetPitchRef.current = preset.pitch;
    targetZoomRef.current = preset.zoom;
    wakeLoop.current(0);
  }, [focus, scene.canUseMobilityMode]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120 && rect.height > 120) {
        setViewSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const nextVisible = Boolean(entries[0]?.isIntersecting);
        const wasVisible = visibleRef.current;
        visibleRef.current = nextVisible;
        if (nextVisible && !wasVisible) {
          drawFrame.current();
        }
      },
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Native `{ passive: false }` wheel zoom without scrolling page
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      settleUntilRef.current = 0;
      const factor = Math.exp(-e.deltaY * 0.0012);
      targetZoomRef.current = clampZoom(targetZoomRef.current * factor);
      wakeLoop.current(0);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const drawFrame = useRef<() => void>(() => {});

  drawFrame.current = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { w, h } = viewSize;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const yaw = yawRef.current;
    const pitch = pitchRef.current;
    const zoom = zoomRef.current;

    const proj = (nx: number, ny: number, nz: number) =>
      project3DPoint(nx, ny, nz, yaw, pitch, w, h, zoom);

    const centerPt = proj(0.5, 0.5, 0.5);
    const pillarBot = proj(0, 0, 0);
    const pillarTop = proj(0, 1, 0);
    canvas.dataset.yaw = yaw.toFixed(3);
    canvas.dataset.pitch = pitch.toFixed(3);
    canvas.dataset.zoom = zoom.toFixed(2);
    canvas.dataset.zoomPct = String(Math.round(zoom * 100));
    canvas.dataset.mode = scene.mode;
    canvas.dataset.focusAxis = focusAxis !== null ? String(focusAxis) : "";
    canvas.dataset.nodeCount = String(scene.nodes.length);
    canvas.dataset.peerCount = String(scene.nodes.filter((n) => n.role === "peer").length);
    canvas.dataset.winner = winnerSide;
    canvas.dataset.centerX = String(Math.round(centerPt.sx));
    canvas.dataset.centerY = String(Math.round(centerPt.sy));
    canvas.dataset.pillarTiltDx = String(Math.round(Math.abs(pillarTop.sx - pillarBot.sx)));

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // 1. Apple Gallery #F5F5F7 matte surface
    ctx.fillStyle = "#F5F5F7";
    ctx.fillRect(0, 0, w, h);

    // 2. Receded isometric floor grid at y = 0
    ctx.strokeStyle = "rgba(29, 29, 31, 0.08)";
    ctx.lineWidth = 1;
    for (const step of [0.25, 0.5, 0.75]) {
      const a1 = proj(step, 0, 0);
      const a2 = proj(step, 0, 1);
      ctx.beginPath();
      ctx.moveTo(a1.sx, a1.sy);
      ctx.lineTo(a2.sx, a2.sy);
      ctx.stroke();

      const b1 = proj(0, 0, step);
      const b2 = proj(1, 0, step);
      ctx.beginPath();
      ctx.moveTo(b1.sx, b1.sy);
      ctx.lineTo(b2.sx, b2.sy);
      ctx.stroke();
    }

    // 3. Receded 9 Secondary Wireframe Edges
    const verts2D = CUBE_VERTICES.map(([x, y, z]) => proj(x, y, z));
    ctx.strokeStyle = "rgba(29, 29, 31, 0.11)";
    ctx.lineWidth = 1;
    for (const [i, j] of SECONDARY_CUBE_EDGES) {
      ctx.beginPath();
      ctx.moveTo(verts2D[i].sx, verts2D[i].sy);
      ctx.lineTo(verts2D[j].sx, verts2D[j].sy);
      ctx.stroke();
    }

    // 4. Bold Origin XYZ Principal Axes + Arrowheads + Crisp Capsules
    const origin2D = verts2D[0];
    const principalAxes: Array<{
      idx: 0 | 1 | 2;
      prefix: "X" | "Y" | "Z";
      label: string;
      arrowTip: { sx: number; sy: number };
      labelPt: { sx: number; sy: number };
    }> = [
      { idx: 0, prefix: "X", label: scene.axes.xLabel, arrowTip: proj(1.05, 0, 0), labelPt: proj(1.16, 0, 0) },
      { idx: 1, prefix: "Y", label: scene.axes.yLabel, arrowTip: proj(0, 1.05, 0), labelPt: proj(0, 1.15, 0) },
      { idx: 2, prefix: "Z", label: scene.axes.zLabel, arrowTip: proj(0, 0, 1.05), labelPt: proj(0, 0, 1.16) },
    ];

    const placedRects: Rect2D[] = [];
    const overlapsAny = (r: Rect2D, pad = 5): boolean =>
      placedRects.some(
        (p) =>
          !(
            r.x2 + pad <= p.x1 ||
            r.x1 - pad >= p.x2 ||
            r.y2 + pad <= p.y1 ||
            r.y1 - pad >= p.y2
          )
      );

    const sortedAxes = [...principalAxes].sort((a, b) =>
      a.idx === focusAxis ? 1 : b.idx === focusAxis ? -1 : a.idx - b.idx
    );

    for (const axis of sortedAxes) {
      const isFocused = focusAxis === axis.idx;
      const strokeColor = isFocused
        ? "#0071E3"
        : focusAxis !== null
        ? "rgba(29, 29, 31, 0.45)"
        : "#1D1D1F";

      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = isFocused ? 3.6 : 2.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(origin2D.sx, origin2D.sy);
      ctx.lineTo(axis.arrowTip.sx, axis.arrowTip.sy);
      ctx.stroke();

      const dx = axis.arrowTip.sx - origin2D.sx;
      const dy = axis.arrowTip.sy - origin2D.sy;
      if (Math.hypot(dx, dy) > 12) {
        const ang = Math.atan2(dy, dx);
        const headLen = isFocused ? 10 : 8.5;
        ctx.fillStyle = strokeColor;
        ctx.beginPath();
        ctx.moveTo(axis.arrowTip.sx + Math.cos(ang) * 2, axis.arrowTip.sy + Math.sin(ang) * 2);
        ctx.lineTo(axis.arrowTip.sx - Math.cos(ang - 0.42) * headLen, axis.arrowTip.sy - Math.sin(ang - 0.42) * headLen);
        ctx.lineTo(axis.arrowTip.sx - Math.cos(ang + 0.42) * headLen, axis.arrowTip.sy - Math.sin(ang + 0.42) * headLen);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Origin Anchor Dot (0, 0, 0)
    ctx.beginPath();
    ctx.arc(origin2D.sx, origin2D.sy, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#1D1D1F";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();

    placedRects.push({
      x1: origin2D.sx - 6,
      y1: origin2D.sy - 6,
      x2: origin2D.sx + 6,
      y2: origin2D.sy + 6,
    });

    const zoomReserveW = w < 480 ? 124 : 192;
    const zoomReserveRect: Rect2D = { x1: w - zoomReserveW, y1: h - 42, x2: w - 4, y2: h - 4 };
    placedRects.push(zoomReserveRect);

    // Axis Capsule Labels
    for (const axis of sortedAxes) {
      const isFocused = focusAxis === axis.idx;
      const text = `${axis.prefix} · ${axis.label}`;
      ctx.font = '600 11px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
      const tw = ctx.measureText(text).width;
      const pw = tw + 14;
      const ph = 20;
      const px = Math.max(8, Math.min(w - pw - 8, axis.labelPt.sx - pw / 2));
      let py = Math.max(8, Math.min(h - ph - 8, axis.labelPt.sy - ph / 2));
      let rect: Rect2D = { x1: px, y1: py, x2: px + pw, y2: py + ph };
      if (overlapsAny(rect, 4)) {
        const liftedPy = Math.max(8, zoomReserveRect.y1 - ph - 6);
        const lifted: Rect2D = { x1: px, y1: liftedPy, x2: px + pw, y2: liftedPy + ph };
        if (!overlapsAny(lifted, 3)) {
          py = liftedPy;
          rect = lifted;
        }
      }

      placedRects.push(rect);
      ctx.save();
      ctx.fillStyle = isFocused ? "#0071E3" : "rgba(255, 255, 255, 0.92)";
      ctx.strokeStyle = isFocused ? "#0071E3" : "#D2D2D7";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isFocused ? "#FFFFFF" : "#1D1D1F";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, px + pw / 2, py + ph / 2 + 0.5);
      ctx.restore();
    }

    // Micro "기준(0)" caption
    {
      const oText = "기준(0)";
      ctx.font = '600 10px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
      const otw = ctx.measureText(oText).width;
      const cands: Array<{ x: number; y: number; align: CanvasTextAlign; rect: Rect2D }> = [
        {
          x: origin2D.sx,
          y: origin2D.sy + 14,
          align: "center",
          rect: { x1: origin2D.sx - otw / 2, y1: origin2D.sy + 8, x2: origin2D.sx + otw / 2, y2: origin2D.sy + 20 },
        },
        {
          x: origin2D.sx - 9,
          y: origin2D.sy + 4,
          align: "right",
          rect: { x1: origin2D.sx - 9 - otw, y1: origin2D.sy - 2, x2: origin2D.sx - 9, y2: origin2D.sy + 10 },
        },
      ];
      for (const c of cands) {
        if (c.rect.x1 >= 6 && c.rect.x2 <= w - 6 && c.rect.y1 >= 6 && c.rect.y2 <= h - 6 && !overlapsAny(c.rect, 3)) {
          placedRects.push(c.rect);
          ctx.fillStyle = "#6E6E73";
          ctx.textAlign = c.align;
          ctx.textBaseline = "middle";
          ctx.fillText(oText, c.x, c.y);
          break;
        }
      }
    }

    // 5. Project ONLY the searched / compared device nodes (1 in solo, 2 in compare, ZERO peers!)
    const projected = scene.nodes
      .filter((n) => n.role === "primary" || n.role === "secondary")
      .map((node) => {
        const p = proj(node.nx, node.ny, node.nz);
        const floor = proj(node.nx, 0, node.nz);
        return { node, ...p, floor };
      });

    const primaryProj = projected.find((p) => p.node.role === "primary") ?? null;
    const secondaryProj = projected.find((p) => p.node.role === "secondary") ?? null;
    const isSolo = !secondaryProj;

    // Color law: Solo = #0071E3; Compare Winner = #0071E3, Loser = #8E8E93 (capsule #6E6E73), Tie = #1D1D1F
    const getNodePalette = (role: "primary" | "secondary") => {
      if (isSolo) {
        return { dot: "#0071E3", pill: "#0071E3", stem: "rgba(0, 113, 227, 0.48)", isWinner: true };
      }
      if (winnerSide === "tie") {
        return { dot: "#1D1D1F", pill: "#1D1D1F", stem: "rgba(29, 29, 31, 0.34)", isWinner: false };
      }
      const won = role === winnerSide;
      return won
        ? { dot: "#0071E3", pill: "#0071E3", stem: "rgba(0, 113, 227, 0.52)", isWinner: true }
        : { dot: "#8E8E93", pill: "#6E6E73", stem: "rgba(142, 142, 147, 0.42)", isWinner: false };
    };

    // 6. Vertical Drop-Lines to floor + floor anchor ring
    for (const p of projected) {
      const pal = getNodePalette(p.node.role as "primary" | "secondary");
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = pal.stem;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(p.floor.sx, p.floor.sy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(p.floor.sx, p.floor.sy, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = pal.stem;
      ctx.fill();
      ctx.restore();
    }

    // 6b. Focused Axis Orthogonal Projection Lines + Value Badges
    const focusBadgesToDraw: Array<{
      axisPt: { sx: number; sy: number };
      text: string;
      color: string;
    }> = [];

    if (focusAxis !== null) {
      const getAxisFoot = (n: Space3DNode) => {
        if (focusAxis === 0) return proj(n.nx, 0, 0);
        if (focusAxis === 1) return proj(0, n.ny, 0);
        return proj(0, 0, n.nz);
      };
      const getFocusedRawText = (n: Space3DNode) => {
        if (focusAxis === 0) return fmtAxisVal(n.rawX, scene.axes.xUnit);
        if (focusAxis === 1) return fmtAxisVal(n.rawY, scene.axes.yUnit);
        return fmtAxisVal(n.rawZ, scene.axes.zUnit);
      };

      for (const item of projected) {
        const pal = getNodePalette(item.node.role as "primary" | "secondary");
        const foot = getAxisFoot(item.node);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = pal.isWinner ? "rgba(0, 113, 227, 0.72)" : "rgba(134, 134, 139, 0.55)";
        ctx.lineWidth = pal.isWinner ? 1.6 : 1.2;
        ctx.beginPath();
        ctx.moveTo(item.sx, item.sy);
        ctx.lineTo(foot.sx, foot.sy);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(foot.sx, foot.sy, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = pal.dot;
        ctx.fill();
        ctx.restore();

        focusBadgesToDraw.push({
          axisPt: foot,
          text: getFocusedRawText(item.node),
          color: pal.dot,
        });
      }
    }

    // 7. 3D Comparison Vector Line + Arrowhead pointing from Loser -> Winner
    let vectorLen = 0;
    if (primaryProj && secondaryProj) {
      const fromPt = winnerSide === "primary" ? secondaryProj : primaryProj;
      const toPt = winnerSide === "primary" ? primaryProj : secondaryProj;
      const dx = toPt.sx - fromPt.sx;
      const dy = toPt.sy - fromPt.sy;
      vectorLen = Math.hypot(dx, dy);

      ctx.save();
      ctx.strokeStyle = winnerSide === "tie" ? "#8E8E93" : "#0071E3";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fromPt.sx, fromPt.sy);
      ctx.lineTo(toPt.sx, toPt.sy);
      ctx.stroke();

      if (vectorLen > 22 && winnerSide !== "tie") {
        const ang = Math.atan2(dy, dx);
        const headX = toPt.sx - Math.cos(ang) * 10;
        const headY = toPt.sy - Math.sin(ang) * 10;
        ctx.fillStyle = "#0071E3";
        ctx.beginPath();
        ctx.moveTo(headX, headY);
        ctx.lineTo(headX - Math.cos(ang - 0.45) * 8, headY - Math.sin(ang - 0.45) * 8);
        ctx.lineTo(headX - Math.cos(ang + 0.45) * 8, headY - Math.sin(ang + 0.45) * 8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Draw Device Dots (Loser drawn first, Winner drawn on top)
    const zoomMarkerScale = 0.9 + Math.min(zoom, 1.8) * 0.1;
    const drawOrder = [...projected].sort((a, b) => {
      const aWon = getNodePalette(a.node.role as "primary" | "secondary").isWinner ? 1 : 0;
      const bWon = getNodePalette(b.node.role as "primary" | "secondary").isWinner ? 1 : 0;
      return aWon - bWon || a.depth - b.depth;
    });

    const targets: Array<{ node: Space3DNode; sx: number; sy: number; r: number }> = [];

    for (const item of drawOrder) {
      const pal = getNodePalette(item.node.role as "primary" | "secondary");
      const radius = (pal.isWinner ? 7.2 : 6.4) * zoomMarkerScale;

      ctx.beginPath();
      ctx.arc(item.sx, item.sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = pal.dot;
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();

      targets.push({ node: item.node, sx: item.sx, sy: item.sy, r: 16 });
    }

    // 9. Floating Capsule Labels for the 1 or 2 Active Devices
    const drawNodePill = (item: (typeof projected)[number], preferAbove: boolean) => {
      if (!alwaysVisibleSlugs.has(item.node.slug)) return;
      const pal = getNodePalette(item.node.role as "primary" | "secondary");
      const text = item.node.shortName;
      ctx.font = '600 11.5px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
      const tw = ctx.measureText(text).width;
      const pillW = tw + 18;
      const pillH = 24;
      const yOffsets = preferAbove
        ? [-34, 14, -58, 38, -82, 60]
        : [14, -34, 38, -58, 60, -82];
      const xShifts = [0, -28, 28, -56, 56];

      let chosen: Rect2D | null = null;
      outer: for (const oy of yOffsets) {
        for (const ox of xShifts) {
          const px = Math.max(8, Math.min(w - pillW - 8, item.sx - pillW / 2 + ox));
          const py = Math.max(8, Math.min(h - pillH - 8, item.sy + oy));
          const cand: Rect2D = { x1: px, y1: py, x2: px + pillW, y2: py + pillH };
          if (!overlapsAny(cand, 5)) {
            chosen = cand;
            break outer;
          }
        }
      }
      if (!chosen) {
        const px = Math.max(8, Math.min(w - pillW - 8, item.sx - pillW / 2));
        const py = Math.max(8, Math.min(h - pillH - 8, item.sy + yOffsets[0]));
        chosen = { x1: px, y1: py, x2: px + pillW, y2: py + pillH };
      }

      placedRects.push(chosen);
      ctx.fillStyle = pal.pill;
      ctx.beginPath();
      ctx.roundRect(chosen.x1, chosen.y1, pillW, pillH, 999);
      ctx.fill();

      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, chosen.x1 + pillW / 2, chosen.y1 + pillH / 2 + 0.5);
    };

    if (primaryProj) {
      const preferAbove = Boolean(secondaryProj && primaryProj.sy < secondaryProj.sy);
      drawNodePill(primaryProj, preferAbove);
    }
    if (secondaryProj) {
      const preferAbove = !primaryProj || secondaryProj.sy <= primaryProj.sy;
      drawNodePill(secondaryProj, preferAbove);
    }

    // 9b. Focused Axis Value Badges
    for (const fb of focusBadgesToDraw) {
      ctx.font = '600 10.5px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
      const tw = ctx.measureText(fb.text).width;
      const bw = tw + 12;
      const bh = 18;
      const offsets: Array<[number, number]> = [
        [0, 12],
        [0, -24],
        [10, -9],
        [-bw - 10, -9],
      ];
      let chosen: Rect2D | null = null;
      for (const [ox, oy] of offsets) {
        const bx = Math.max(8, Math.min(w - bw - 8, fb.axisPt.sx + ox - (ox === 0 ? bw / 2 : 0)));
        const by = Math.max(8, Math.min(h - bh - 8, fb.axisPt.sy + oy));
        const cand: Rect2D = { x1: bx, y1: by, x2: bx + bw, y2: by + bh };
        if (!overlapsAny(cand, 4)) {
          chosen = cand;
          break;
        }
      }
      if (chosen) {
        placedRects.push(chosen);
        ctx.save();
        ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
        ctx.strokeStyle = fb.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(chosen.x1, chosen.y1, bw, bh, 999);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = fb.color;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(fb.text, chosen.x1 + bw / 2, chosen.y1 + bh / 2 + 0.5);
        ctx.restore();
      }
    }

    // 10. Midpoint Clean Percentage Badge on Comparison Vector
    if (primaryProj && secondaryProj && activeDeltaBadge && vectorLen >= 76) {
      const mx = (primaryProj.sx + secondaryProj.sx) / 2;
      const my = (primaryProj.sy + secondaryProj.sy) / 2;
      const badgeText = `${activeDeltaBadge.axisLabel} ${activeDeltaBadge.ratioText}`;
      ctx.font = '600 11px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
      const bw = ctx.measureText(badgeText).width + 16;
      const bh = 22;

      let chosen: Rect2D | null = null;
      for (const dy of [0, -18, 18, -36, 36]) {
        const bx = Math.max(8, Math.min(w - bw - 8, mx - bw / 2));
        const by = Math.max(8, Math.min(h - bh - 8, my + dy - bh / 2));
        const cand: Rect2D = { x1: bx, y1: by, x2: bx + bw, y2: by + bh };
        if (!overlapsAny(cand, 5)) {
          chosen = cand;
          break;
        }
      }

      if (chosen) {
        placedRects.push(chosen);
        ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
        ctx.strokeStyle = "#D2D2D7";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(chosen.x1, chosen.y1, bw, bh, 999);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#0071E3";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeText, chosen.x1 + bw / 2, chosen.y1 + bh / 2 + 0.5);
      }
    }

    hitTargetsRef.current = targets;
    ctx.restore();
  };

  const wakeLoop = useRef<(durationMs?: number) => void>(() => {});
  wakeLoop.current = (durationMs = 0) => {
    if (durationMs > 0) {
      settleUntilRef.current = Math.max(settleUntilRef.current, performance.now() + durationMs);
    }
    if (rafRef.current !== null) return;

    const tick = (now: number) => {
      rafRef.current = null;
      if (!visibleRef.current) return;

      const isSettling = now < settleUntilRef.current;

      const dzoom = targetZoomRef.current - zoomRef.current;
      if (Math.abs(dzoom) >= 0.002) {
        zoomRef.current += dzoom * 0.22;
      } else {
        zoomRef.current = targetZoomRef.current;
      }

      const nextPct = Math.round(zoomRef.current * 100);
      if (nextPct !== lastReportedZoomPctRef.current) {
        lastReportedZoomPctRef.current = nextPct;
        setZoomPct(nextPct);
      }

      if (!draggingRef.current && targetYawRef.current !== null && targetPitchRef.current !== null) {
        let dyaw = targetYawRef.current - yawRef.current;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        const dpitch = targetPitchRef.current - pitchRef.current;

        yawRef.current += dyaw * 0.18;
        pitchRef.current = clampPitch(pitchRef.current + dpitch * 0.18);

        if (Math.abs(dyaw) < 0.002 && Math.abs(dpitch) < 0.002) {
          yawRef.current = targetYawRef.current;
          pitchRef.current = targetPitchRef.current;
          targetYawRef.current = null;
          targetPitchRef.current = null;
        }
      } else {
        if (isSettling && !draggingRef.current) {
          const rem = Math.max(0, (settleUntilRef.current - now) / 850);
          yawRef.current += 0.0024 * rem;
        }

        if (
          !draggingRef.current &&
          (Math.abs(velYawRef.current) >= STOP_EPSILON || Math.abs(velPitchRef.current) >= STOP_EPSILON)
        ) {
          yawRef.current += velYawRef.current;
          pitchRef.current = clampPitch(pitchRef.current + velPitchRef.current);
          velYawRef.current *= FRICTION;
          velPitchRef.current *= FRICTION;
        } else if (!draggingRef.current) {
          velYawRef.current = 0;
          velPitchRef.current = 0;
        }
      }

      drawFrame.current();

      const keepRunning =
        draggingRef.current ||
        targetYawRef.current !== null ||
        Math.abs(targetZoomRef.current - zoomRef.current) >= 0.002 ||
        now < settleUntilRef.current ||
        Math.abs(velYawRef.current) >= STOP_EPSILON ||
        Math.abs(velPitchRef.current) >= STOP_EPSILON;

      if (keepRunning) {
        rafRef.current = window.requestAnimationFrame(tick);
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
  };

  function resetViewSmooth() {
    velYawRef.current = 0;
    velPitchRef.current = 0;
    settleUntilRef.current = 0;
    targetYawRef.current = DEFAULT_ORBIT_YAW;
    targetPitchRef.current = DEFAULT_ORBIT_PITCH;
    targetZoomRef.current = 1;
    onClearFocus?.();
    wakeLoop.current(0);
  }

  function nudgeZoom(factor: number) {
    settleUntilRef.current = 0;
    targetZoomRef.current = clampZoom(targetZoomRef.current * factor);
    wakeLoop.current(0);
  }

  useEffect(() => {
    drawFrame.current();
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reducedMotion && !focus) {
      wakeLoop.current(850);
    }
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [scene, viewSize, focus]);

  useEffect(() => {
    drawFrame.current();
  }, [hoveredNode]);

  function findHitNode(clientX: number, clientY: number): { node: Space3DNode; sx: number; sy: number } | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    for (let i = hitTargetsRef.current.length - 1; i >= 0; i--) {
      const t = hitTargetsRef.current[i];
      if (Math.hypot(t.sx - x, t.sy - y) <= t.r) {
        return { node: t.node, sx: t.sx, sy: t.sy };
      }
    }
    return null;
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      pinchPrevDistRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      draggingRef.current = false;
      movedDuringDragRef.current = true;
      setHoveredNode(null);
      return;
    }

    draggingRef.current = true;
    targetYawRef.current = null;
    targetPitchRef.current = null;
    settleUntilRef.current = 0;
    movedDuringDragRef.current = false;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    velYawRef.current = 0;
    velPitchRef.current = 0;
    wakeLoop.current(0);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchPrevDistRef.current && pinchPrevDistRef.current > 10 && dist > 10) {
        targetZoomRef.current = clampZoom(targetZoomRef.current * (dist / pinchPrevDistRef.current));
        wakeLoop.current(0);
      }
      pinchPrevDistRef.current = dist;
      return;
    }

    if (draggingRef.current) {
      const dx = e.clientX - lastPointerRef.current.x;
      const dy = e.clientY - lastPointerRef.current.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        movedDuringDragRef.current = true;
        setHoveredNode(null);
      }
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      const dYaw = dx * 0.0075;
      const dPitch = dy * 0.006;
      yawRef.current += dYaw;
      pitchRef.current = clampPitch(pitchRef.current + dPitch);
      velYawRef.current = dYaw * 0.55;
      velPitchRef.current = dPitch * 0.55;
      drawFrame.current();
      return;
    }

    const hit = findHitNode(e.clientX, e.clientY);
    setHoveredNode(hit);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchPrevDistRef.current = null;
    }

    const wasMoved = movedDuringDragRef.current;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!wasMoved) {
      const hit = findHitNode(e.clientX, e.clientY);
      if (hit) setHoveredNode(hit);
    } else {
      wakeLoop.current(0);
    }
  }

  const primaryLegendBlue = !secondary || winnerSide === "primary";
  const secondaryLegendBlue = Boolean(secondary && winnerSide === "secondary");

  return (
    <section
      className="ac-stage"
      aria-label="3D 체급 포지셔닝"
      data-testid="spec-stage-3d"
      data-always-visible-labels={alwaysVisibleSlugs.size}
      data-focus-axis={focus ? String(focus.axisIndex) : ""}
      data-zoom-pct={zoomPct}
    >
      <div className="ac-stage-top">
        <div className="ac-stage-caption-wrap">
          <span className="ac-stage-caption">
            {scene.axes.xLabel} · {scene.axes.yLabel} · {scene.axes.zLabel}
            <span className="ac-stage-caption-sub"> — 드래그 회전 · 휠 확대/축소</span>
          </span>
          {focus && (
            <button
              type="button"
              className="ac-focus-pill"
              onClick={resetViewSmooth}
              data-testid="stage-focus-pill"
              title="클릭하여 포커스 해제"
            >
              3D 기준: {focus.label} ×
            </button>
          )}
        </div>

        <div className="ac-stage-actions">
          {scene.canUseMobilityMode ? (
            <div className="ac-seg" role="tablist" aria-label="3D 공간 모드">
              <span
                className={`ac-seg-thumb ${scene.mode === "mobility" ? "is-right" : ""}`}
                aria-hidden="true"
              />
              <button
                type="button"
                role="tab"
                aria-selected={scene.mode === "performance"}
                className={`ac-seg-btn ${scene.mode === "performance" ? "is-active" : ""}`}
                onClick={() => {
                  onClearFocus?.();
                  setMode("performance");
                }}
                data-testid="stage-mode-performance"
              >
                {scene.primaryModeLabel ?? "성능 3D"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scene.mode === "mobility"}
                className={`ac-seg-btn ${scene.mode === "mobility" ? "is-active" : ""}`}
                onClick={() => {
                  onClearFocus?.();
                  setMode("mobility");
                }}
                data-testid="stage-mode-mobility"
              >
                {scene.secondaryModeLabel ?? "휴대 · 화면 3D"}
              </button>
            </div>
          ) : (
            <span className="ac-stage-mode-tag">{scene.primaryModeLabel ?? "핵심 체급 3D"}</span>
          )}
        </div>
      </div>

      <div ref={containerRef} className="ac-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="ac-canvas"
          data-testid="stage-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={resetViewSmooth}
          onPointerLeave={() => {
            if (activePointersRef.current.size === 0) {
              draggingRef.current = false;
            }
            setHoveredNode(null);
          }}
        />

        <div className="ac-zoom-bar tabular" role="group" aria-label="3D 확대 및 시점 컨트롤" data-testid="stage-zoom-bar">
          <button
            type="button"
            className="ac-zoom-btn"
            aria-label="축소"
            onClick={() => nudgeZoom(0.82)}
            data-testid="stage-zoom-out"
          >
            −
          </button>
          <span className="ac-zoom-pct" data-testid="stage-zoom-pct">
            {zoomPct}%
          </span>
          <button
            type="button"
            className="ac-zoom-btn"
            aria-label="확대"
            onClick={() => nudgeZoom(1.22)}
            data-testid="stage-zoom-in"
          >
            +
          </button>
          <span className="ac-zoom-sep" aria-hidden="true" />
          <button
            type="button"
            className="ac-zoom-reset"
            onClick={resetViewSmooth}
            data-testid="stage-reset-view"
          >
            시점 초기화
          </button>
        </div>

        {hoveredNode && (
          <div
            className="ac-hover-tip tabular"
            style={{
              left: Math.max(10, Math.min(viewSize.w - 230, hoveredNode.sx + 14)),
              top: Math.max(10, Math.min(viewSize.h - 96, hoveredNode.sy - 18)),
            }}
          >
            <div className="ac-tip-title">{hoveredNode.node.canonicalName}</div>
            <div className="ac-tip-metrics">
              <span>{scene.axes.xLabel} {fmtAxisVal(hoveredNode.node.rawX, scene.axes.xUnit)}</span>
              <span>{scene.axes.yLabel} {fmtAxisVal(hoveredNode.node.rawY, scene.axes.yUnit)}</span>
              <span>{scene.axes.zLabel} {fmtAxisVal(hoveredNode.node.rawZ, scene.axes.zUnit)}</span>
            </div>
          </div>
        )}
      </div>

      <div className="ac-stage-foot">
        <div className="ac-legend">
          <span className={`ac-legend-item ${primaryLegendBlue ? "is-b" : "is-peer"}`}>
            <i className={`ac-dot ${primaryLegendBlue ? "is-b" : "is-peer"}`} aria-hidden="true" />
            {secondary ? `${primary.shortName}${primaryLegendBlue ? " (우세)" : ""}` : primary.shortName}
          </span>
          {secondary && (
            <span className={`ac-legend-item ${secondaryLegendBlue ? "is-b" : "is-peer"}`}>
              <i className={`ac-dot ${secondaryLegendBlue ? "is-b" : "is-peer"}`} aria-hidden="true" />
              {secondary.shortName}{secondaryLegendBlue ? " (우세)" : ""}
            </span>
          )}
        </div>

        {activeDeltaBadge ? (
          <span className="ac-stage-delta tabular">
            {activeDeltaBadge.axisLabel} {activeDeltaBadge.ratioText}
          </span>
        ) : (
          <span className="ac-stage-caption-sub">기준 원점(0) 대비 도메인 체급 위치</span>
        )}
      </div>
    </section>
  );
}
