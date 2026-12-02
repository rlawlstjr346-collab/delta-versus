"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildUniversalSpace3DScene,
  DEFAULT_ORBIT_PITCH,
  DEFAULT_ORBIT_YAW,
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
  onSelectCompareQuery: (query: string) => void;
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
  [0, 0, 0], // 0: origin
  [1, 0, 0], // 1: +X
  [1, 1, 0], // 2
  [0, 1, 0], // 3: +Y
  [0, 0, 1], // 4: +Z
  [1, 0, 1], // 5
  [1, 1, 1], // 6
  [0, 1, 1], // 7
];

// Secondary 9 outer cube edges (excluding the 3 principal origin axes [0,1], [0,3], [0,4])
const SECONDARY_CUBE_EDGES: Array<[number, number]> = [
  [1, 2], [2, 3],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [1, 5], [2, 6], [3, 7],
];

function fmtAxisVal(val: number, unit: string): string {
  if (unit === "g" && val >= 1000) {
    return `${(val / 1000).toFixed(2).replace(/\.?0+$/, "")}kg`;
  }
  const num = val >= 1000 ? Math.round(val).toLocaleString("ko-KR") : String(Math.round(val * 10) / 10);
  if (!unit || unit === "pts") return num;
  return unit.length >= 2 && unit !== "Hz" && unit !== "GB" && unit !== "MP" && unit !== "kg"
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
  onSelectCompareQuery,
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

  const landmarkSlugs = useMemo(() => getLandmarkPeerSlugs(scene), [scene]);

  useEffect(() => {
    if (!scene.canUseMobilityMode && mode === "mobility") {
      setMode("performance");
    }
  }, [scene.canUseMobilityMode, mode]);

  // React to metric focus click: switch 3D mode & smoothly orbit camera to optimal axis framing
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
        visibleRef.current = Boolean(entries[0]?.isIntersecting);
      },
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Native `{ passive: false }` wheel listener to zoom smoothly without scrolling the page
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
    const focusAxis = focus ? focus.axisIndex : null;

    const proj = (nx: number, ny: number, nz: number) =>
      project3DPoint(nx, ny, nz, yaw, pitch, w, h, zoom);

    // Expose live telemetry on canvas dataset
    const centerPt = proj(0.5, 0.5, 0.5);
    const pillarBot = proj(0, 0, 0);
    const pillarTop = proj(0, 1, 0);
    canvas.dataset.yaw = yaw.toFixed(3);
    canvas.dataset.pitch = pitch.toFixed(3);
    canvas.dataset.zoom = zoom.toFixed(2);
    canvas.dataset.zoomPct = String(Math.round(zoom * 100));
    canvas.dataset.mode = scene.mode;
    canvas.dataset.focusAxis = focusAxis !== null ? String(focusAxis) : "";
    canvas.dataset.centerX = String(Math.round(centerPt.sx));
    canvas.dataset.centerY = String(Math.round(centerPt.sy));
    canvas.dataset.pillarTiltDx = String(Math.round(Math.abs(pillarTop.sx - pillarBot.sx)));

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // 1. Apple Gallery #F5F5F7 matte surface
    ctx.fillStyle = "#F5F5F7";
    ctx.fillRect(0, 0, w, h);

    // 2. Receded isometric floor grid at y = 0 (subtle 0.08 ink)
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

    // 3. Receded 9 Secondary Outer Wireframe Edges (subtle 0.11 ink)
    const verts2D = CUBE_VERTICES.map(([x, y, z]) => proj(x, y, z));
    ctx.strokeStyle = "rgba(29, 29, 31, 0.11)";
    ctx.lineWidth = 1;
    for (const [i, j] of SECONDARY_CUBE_EDGES) {
      ctx.beginPath();
      ctx.moveTo(verts2D[i].sx, verts2D[i].sy);
      ctx.lineTo(verts2D[j].sx, verts2D[j].sy);
      ctx.stroke();
    }

    // 4. Bold Origin XYZ Principal Axes ((0,0,0) -> X / Y / Z) + Arrowheads + Crisp Axis Capsules
    const origin2D = verts2D[0];
    const principalAxes: Array<{
      idx: 0 | 1 | 2;
      prefix: "X" | "Y" | "Z";
      label: string;
      endPt: { sx: number; sy: number };
      arrowTip: { sx: number; sy: number };
      labelPt: { sx: number; sy: number };
    }> = [
      {
        idx: 0,
        prefix: "X",
        label: scene.axes.xLabel,
        endPt: verts2D[1],
        arrowTip: proj(1.05, 0, 0),
        labelPt: proj(1.16, 0, 0),
      },
      {
        idx: 1,
        prefix: "Y",
        label: scene.axes.yLabel,
        endPt: verts2D[3],
        arrowTip: proj(0, 1.05, 0),
        labelPt: proj(0, 1.15, 0),
      },
      {
        idx: 2,
        prefix: "Z",
        label: scene.axes.zLabel,
        endPt: verts2D[4],
        arrowTip: proj(0, 0, 1.05),
        labelPt: proj(0, 0, 1.16),
      },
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

    // Draw unfocused axes first, then focused axis on top for crisp visual hierarchy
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

      // Solid directional arrowhead at axis tip
      const dx = axis.arrowTip.sx - origin2D.sx;
      const dy = axis.arrowTip.sy - origin2D.sy;
      if (Math.hypot(dx, dy) > 12) {
        const ang = Math.atan2(dy, dx);
        const headLen = isFocused ? 10 : 8.5;
        const headSpread = 0.42;
        ctx.fillStyle = strokeColor;
        ctx.beginPath();
        ctx.moveTo(axis.arrowTip.sx + Math.cos(ang) * 2, axis.arrowTip.sy + Math.sin(ang) * 2);
        ctx.lineTo(
          axis.arrowTip.sx - Math.cos(ang - headSpread) * headLen,
          axis.arrowTip.sy - Math.sin(ang - headSpread) * headLen
        );
        ctx.lineTo(
          axis.arrowTip.sx - Math.cos(ang + headSpread) * headLen,
          axis.arrowTip.sy - Math.sin(ang + headSpread) * headLen
        );
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Solid Origin Anchor Dot (0, 0, 0) + micro "기준(0)" caption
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

    // Reserve bottom-right zoom control box area so labels never hide behind zoom buttons
    const zoomReserveW = w < 480 ? 124 : 192;
    const zoomReserveRect: Rect2D = { x1: w - zoomReserveW, y1: h - 42, x2: w - 4, y2: h - 4 };
    placedRects.push(zoomReserveRect);

    // Place bold axis capsule pills at ends of X, Y, Z (lifting above zoom bar if colliding on mobile)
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

    // Place micro "기준(0)" caption near origin if non-colliding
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

    // 5. Project all nodes
    const projected = scene.nodes.map((node) => {
      const p = proj(node.nx, node.ny, node.nz);
      const floor = proj(node.nx, 0, node.nz);
      return { node, ...p, floor };
    });

    const primaryProj = projected.find((p) => p.node.role === "primary") ?? null;
    const secondaryProj = projected.find((p) => p.node.role === "secondary") ?? null;

    // 6. Vertical Drop-Lines to y = 0 floor + floor anchor ring (for crisp spatial height)
    const soloPrimaryBlue = !secondaryProj;
    for (const p of [primaryProj, secondaryProj]) {
      if (!p) continue;
      const stemColor =
        p.node.role === "secondary" || soloPrimaryBlue
          ? "rgba(0, 113, 227, 0.48)"
          : "rgba(29, 29, 31, 0.36)";
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = stemColor;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(p.floor.sx, p.floor.sy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Tiny floor anchor circle
      ctx.beginPath();
      ctx.arc(p.floor.sx, p.floor.sy, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = stemColor;
      ctx.fill();
      ctx.restore();
    }

    // 6b. Focused Axis Orthogonal Projection Lines + Axis Ticks + Metric Value Badges
    const focusBadgesToDraw: Array<{
      axisPt: { sx: number; sy: number };
      text: string;
      isBlue: boolean;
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

      const focusNodes = projected.filter(
        (p) =>
          p.node.role === "primary" ||
          p.node.role === "secondary" ||
          landmarkSlugs.has(p.node.slug)
      );

      for (const item of focusNodes) {
        const isHero = item.node.role === "primary" || item.node.role === "secondary";
        const foot = getAxisFoot(item.node);
        ctx.save();
        ctx.setLineDash(isHero ? [4, 3] : [2, 3]);
        ctx.strokeStyle = isHero
          ? item.node.role === "primary" && !soloPrimaryBlue
            ? "rgba(29, 29, 31, 0.55)"
            : "rgba(0, 113, 227, 0.72)"
          : "rgba(0, 113, 227, 0.28)";
        ctx.lineWidth = isHero ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(item.sx, item.sy);
        ctx.lineTo(foot.sx, foot.sy);
        ctx.stroke();
        ctx.setLineDash([]);

        // Tick dot on the focused principal axis
        ctx.beginPath();
        ctx.arc(foot.sx, foot.sy, isHero ? 3.5 : 2.3, 0, Math.PI * 2);
        ctx.fillStyle = isHero
          ? item.node.role === "primary" && !soloPrimaryBlue
            ? "#1D1D1F"
            : "#0071E3"
          : "rgba(0, 113, 227, 0.55)";
        ctx.fill();
        ctx.restore();

        if (isHero) {
          focusBadgesToDraw.push({
            axisPt: foot,
            text: getFocusedRawText(item.node),
            isBlue: item.node.role === "secondary" || soloPrimaryBlue,
          });
        }
      }
    }

    // 7. 3D Vector Solid Line + Arrowhead (Primary -> Secondary)
    let vectorLen = 0;
    if (primaryProj && secondaryProj) {
      const dx = secondaryProj.sx - primaryProj.sx;
      const dy = secondaryProj.sy - primaryProj.sy;
      vectorLen = Math.hypot(dx, dy);

      ctx.save();
      ctx.strokeStyle = "#0071E3";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(primaryProj.sx, primaryProj.sy);
      ctx.lineTo(secondaryProj.sx, secondaryProj.sy);
      ctx.stroke();

      if (vectorLen > 20) {
        const ang = Math.atan2(dy, dx);
        const headX = secondaryProj.sx - Math.cos(ang) * 10;
        const headY = secondaryProj.sy - Math.sin(ang) * 10;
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

    // 8. Draw Node Dots (gentle damped scaling under zoom so dots never bloat)
    const zoomMarkerScale = 0.9 + Math.min(zoom, 1.8) * 0.1;
    const drawOrder = [...projected].sort((a, b) => {
      const rank = (r: Space3DNode["role"]) => (r === "peer" ? 0 : r === "primary" ? 1 : 2);
      return rank(a.node.role) - rank(b.node.role) || a.depth - b.depth;
    });

    const targets: Array<{ node: Space3DNode; sx: number; sy: number; r: number }> = [];

    for (const item of drawOrder) {
      const isPrimary = item.node.role === "primary";
      const isSecondary = item.node.role === "secondary";
      const isHovered = hoveredNode?.node.slug === item.node.slug;
      const baseR = isPrimary || isSecondary ? 6.8 : isHovered ? 6 : 4.6;
      const radius = baseR * zoomMarkerScale;

      ctx.beginPath();
      ctx.arc(item.sx, item.sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = isPrimary
        ? soloPrimaryBlue
          ? "#0071E3"
          : "#1D1D1F"
        : isSecondary
        ? "#0071E3"
        : isHovered
        ? "#6E6E73"
        : "#AEAEB2";
      ctx.fill();

      ctx.lineWidth = isPrimary || isSecondary ? 2 : 1.25;
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();

      targets.push({ node: item.node, sx: item.sx, sy: item.sy, r: isPrimary || isSecondary ? 15 : 13 });
    }

    // 9. Floating Capsule Labels for Primary & Secondary with collision-avoidance offsets
    const drawNodePill = (item: (typeof projected)[number], preferAbove: boolean) => {
      if (!alwaysVisibleSlugs.has(item.node.slug)) return;
      const isPrimary = item.node.role === "primary";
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
        const oy = yOffsets[0];
        const px = Math.max(8, Math.min(w - pillW - 8, item.sx - pillW / 2));
        const py = Math.max(8, Math.min(h - pillH - 8, item.sy + oy));
        chosen = { x1: px, y1: py, x2: px + pillW, y2: py + pillH };
      }

      placedRects.push(chosen);
      ctx.fillStyle = isPrimary && !soloPrimaryBlue ? "#1D1D1F" : "#0071E3";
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

    // 9b. Focused Axis Metric Value Badges at projected tick points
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
        ctx.strokeStyle = fb.isBlue ? "#0071E3" : "#1D1D1F";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(chosen.x1, chosen.y1, bw, bh, 999);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = fb.isBlue ? "#0071E3" : "#1D1D1F";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(fb.text, chosen.x1 + bw / 2, chosen.y1 + bh / 2 + 0.5);
        ctx.restore();
      }
    }

    // 10. Midpoint Multiplier Badge
    if (primaryProj && secondaryProj && scene.deltaBadge && vectorLen >= 88) {
      const mx = (primaryProj.sx + secondaryProj.sx) / 2;
      const my = (primaryProj.sy + secondaryProj.sy) / 2;
      const badgeText = `${scene.deltaBadge.axisLabel} ${scene.deltaBadge.ratioText}`;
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
        ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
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

    // 11. Peer Micro Captions:
    // - At normal zoom (< 1.35x): max 2 landmark peers (highest & lowest)
    // - At zoomed-in view (>= 1.35x): progressively reveal non-colliding peer labels too!
    for (const item of projected) {
      const pad = item.node.role === "peer" ? 7 : 10;
      placedRects.push({
        x1: item.sx - pad,
        y1: item.sy - pad,
        x2: item.sx + pad,
        y2: item.sy + pad,
      });
    }

    const revealExpandedPeers = zoom >= 1.35;
    const peerLabelOrder = projected
      .filter((item) => item.node.role === "peer" && (landmarkSlugs.has(item.node.slug) || revealExpandedPeers))
      .sort((a, b) => {
        const aLand = landmarkSlugs.has(a.node.slug) ? 0 : 1;
        const bLand = landmarkSlugs.has(b.node.slug) ? 0 : 1;
        return aLand - bLand || b.depth - a.depth;
      });

    ctx.font = `500 ${revealExpandedPeers ? "10.5" : "11"}px "Pretendard Variable", Pretendard, -apple-system, sans-serif`;
    ctx.fillStyle = "#6E6E73";
    ctx.textBaseline = "middle";
    for (const item of peerLabelOrder) {
      const label = item.node.shortName;
      const tw = ctx.measureText(label).width;
      const lh = 14;
      const cands: Array<{ align: CanvasTextAlign; x: number; rect: Rect2D }> = [
        {
          align: "left",
          x: item.sx + 10,
          rect: { x1: item.sx + 10, y1: item.sy - lh / 2, x2: item.sx + 10 + tw, y2: item.sy + lh / 2 },
        },
        {
          align: "right",
          x: item.sx - 10,
          rect: { x1: item.sx - 10 - tw, y1: item.sy - lh / 2, x2: item.sx - 10, y2: item.sy + lh / 2 },
        },
        {
          align: "center",
          x: item.sx,
          rect: { x1: item.sx - tw / 2, y1: item.sy - 20, x2: item.sx + tw / 2, y2: item.sy - 6 },
        },
      ];
      for (const c of cands) {
        if (c.rect.x1 < 8 || c.rect.x2 > w - 8 || c.rect.y1 < 16 || c.rect.y2 > h - 14) continue;
        if (!overlapsAny(c.rect, 6)) {
          placedRects.push(c.rect);
          ctx.textAlign = c.align;
          ctx.fillText(label, c.x, (c.rect.y1 + c.rect.y2) / 2);
          break;
        }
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

      // Smooth zoom interpolation (0.22 factor, snaps cleanly & sleeps rAF)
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

      // Smooth camera target animation (metric focus / smooth reset)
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
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion || focus) {
      drawFrame.current();
    } else {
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
      // Begin 2-finger pinch zoom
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

    // 2-finger pinch zoom handling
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
      if (hit && hit.node.role === "peer") {
        onSelectCompareQuery(hit.node.canonicalName);
      } else if (hit) {
        setHoveredNode(hit);
      }
    } else {
      wakeLoop.current(0);
    }
  }

  const peerCount = scene.nodes.filter((n) => n.role === "peer").length;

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
          className={`ac-canvas ${hoveredNode?.node.role === "peer" ? "is-clickable" : ""}`}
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

        {/* Apple Maps-style Floating Mini Zoom & Reset Control Capsule */}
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
            {hoveredNode.node.role === "peer" && (
              <div className="ac-tip-cta">클릭하여 1:1 비교 ›</div>
            )}
          </div>
        )}
      </div>

      <div className="ac-stage-foot">
        <div className="ac-legend">
          <span className={`ac-legend-item ${!secondary ? "is-b" : ""}`}>
            <i className={`ac-dot ${!secondary ? "is-b" : "is-a"}`} aria-hidden="true" />
            {secondary ? `A · ${primary.shortName}` : primary.shortName}
          </span>
          {secondary && (
            <span className="ac-legend-item is-b">
              <i className="ac-dot is-b" aria-hidden="true" />
              B · {secondary.shortName}
            </span>
          )}
          <span className="ac-legend-item is-peer">
            <i className="ac-dot is-peer" aria-hidden="true" />
            동급 기준 기기 ({peerCount}) · 도트 클릭 시 1:1 비교
          </span>
        </div>

        {scene.deltaBadge && (
          <span className="ac-stage-delta tabular">
            {scene.deltaBadge.axisLabel} {scene.deltaBadge.ratioText}
          </span>
        )}
      </div>
    </section>
  );
}
