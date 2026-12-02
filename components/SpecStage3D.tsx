"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildUniversalSpace3DScene,
  getAlwaysVisibleLabelNodes,
  getLandmarkPeerSlugs,
  project3DPoint,
  type Space3DMode,
  type Space3DNode,
} from "@/lib/space3d";
import type { UniversalDeviceSpec } from "@/lib/types";

interface SpecStage3DProps {
  primary: UniversalDeviceSpec;
  primaryTrimId: string;
  secondary: UniversalDeviceSpec | null;
  secondaryTrimId: string | null;
  onSelectCompareQuery: (query: string) => void;
}

interface Rect2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const DEFAULT_YAW = -0.62;
const DEFAULT_PITCH = 0.4;
const MIN_PITCH = 0.1;
const MAX_PITCH = 0.92;
const FRICTION = 0.88;
const STOP_EPSILON = 0.0003;

function clampPitch(p: number): number {
  return Math.max(MIN_PITCH, Math.min(MAX_PITCH, p));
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

const CUBE_EDGES: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

function fmtAxisVal(val: number, unit: string): string {
  if (unit === "g" && val >= 1000) {
    return `${(val / 1000).toFixed(2).replace(/\.?0+$/, "")}kg`;
  }
  const num = val >= 1000 ? Math.round(val).toLocaleString("ko-KR") : String(Math.round(val * 10) / 10);
  return `${num}${unit === "pts" ? "" : unit}`;
}

export function SpecStage3D({
  primary,
  primaryTrimId,
  secondary,
  secondaryTrimId,
  onSelectCompareQuery,
}: SpecStage3DProps) {
  const [mode, setMode] = useState<Space3DMode>("performance");
  const [hoveredNode, setHoveredNode] = useState<{ node: Space3DNode; sx: number; sy: number } | null>(null);
  const [viewSize, setViewSize] = useState<{ w: number; h: number }>({ w: 896, h: 256 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useRef(true);

  const yawRef = useRef(DEFAULT_YAW);
  const pitchRef = useRef(DEFAULT_PITCH);
  const velYawRef = useRef(0);
  const velPitchRef = useRef(0);
  const resettingRef = useRef(false);
  const draggingRef = useRef(false);
  const movedDuringDragRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  const settleUntilRef = useRef<number>(0);
  const hitTargetsRef = useRef<Array<{ node: Space3DNode; sx: number; sy: number; r: number }>>([]);

  const scene = useMemo(
    () => buildUniversalSpace3DScene(primary, primaryTrimId, secondary, secondaryTrimId, mode),
    [primary, primaryTrimId, secondary, secondaryTrimId, mode]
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

    const centerPt = project3DPoint(0.5, 0.5, 0.5, yaw, pitch, w, h);
    const pillarBot = project3DPoint(0, 0, 0, yaw, pitch, w, h);
    const pillarTop = project3DPoint(0, 1, 0, yaw, pitch, w, h);
    canvas.dataset.yaw = yaw.toFixed(3);
    canvas.dataset.pitch = pitch.toFixed(3);
    canvas.dataset.centerX = String(Math.round(centerPt.sx));
    canvas.dataset.centerY = String(Math.round(centerPt.sy));
    canvas.dataset.pillarTiltDx = String(Math.round(Math.abs(pillarTop.sx - pillarBot.sx)));

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // 1. Apple Gallery #F5F5F7 matte surface
    ctx.fillStyle = "#F5F5F7";
    ctx.fillRect(0, 0, w, h);

    // 2. Subtle isometric floor grid at y = 0
    ctx.strokeStyle = "#E4E4E9";
    ctx.lineWidth = 1;
    for (const step of [0.25, 0.5, 0.75]) {
      const a1 = project3DPoint(step, 0, 0, yaw, pitch, w, h);
      const a2 = project3DPoint(step, 0, 1, yaw, pitch, w, h);
      ctx.beginPath();
      ctx.moveTo(a1.sx, a1.sy);
      ctx.lineTo(a2.sx, a2.sy);
      ctx.stroke();

      const b1 = project3DPoint(0, 0, step, yaw, pitch, w, h);
      const b2 = project3DPoint(1, 0, step, yaw, pitch, w, h);
      ctx.beginPath();
      ctx.moveTo(b1.sx, b1.sy);
      ctx.lineTo(b2.sx, b2.sy);
      ctx.stroke();
    }

    // 3. 1px #D2D2D7 Wireframe Cube in [0, 1]^3
    const verts2D = CUBE_VERTICES.map(([x, y, z]) => project3DPoint(x, y, z, yaw, pitch, w, h));
    ctx.strokeStyle = "#D2D2D7";
    ctx.lineWidth = 1;
    for (const [i, j] of CUBE_EDGES) {
      ctx.beginPath();
      ctx.moveTo(verts2D[i].sx, verts2D[i].sy);
      ctx.lineTo(verts2D[j].sx, verts2D[j].sy);
      ctx.stroke();
    }

    // 4. Axis Labels at positive ends + 2D collision registry
    const placedRects: Rect2D[] = [];
    const overlapsAny = (r: Rect2D, pad = 6): boolean =>
      placedRects.some(
        (p) =>
          !(
            r.x2 + pad <= p.x1 ||
            r.x1 - pad >= p.x2 ||
            r.y2 + pad <= p.y1 ||
            r.y1 - pad >= p.y2
          )
      );

    const xEnd = project3DPoint(1.12, 0, 0, yaw, pitch, w, h);
    const yEnd = project3DPoint(0, 1.12, 0, yaw, pitch, w, h);
    const zEnd = project3DPoint(0, 0, 1.12, yaw, pitch, w, h);

    ctx.font = '500 11px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
    ctx.fillStyle = "#86868B";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const axis of [
      { text: `X · ${scene.axes.xLabel}`, pt: xEnd },
      { text: `Y · ${scene.axes.yLabel}`, pt: yEnd },
      { text: `Z · ${scene.axes.zLabel}`, pt: zEnd },
    ]) {
      const tw = ctx.measureText(axis.text).width;
      const ax = Math.max(tw / 2 + 10, Math.min(w - tw / 2 - 10, axis.pt.sx));
      const ay = Math.max(14, Math.min(h - 12, axis.pt.sy));
      ctx.fillText(axis.text, ax, ay);
      placedRects.push({ x1: ax - tw / 2 - 4, y1: ay - 8, x2: ax + tw / 2 + 4, y2: ay + 8 });
    }

    // 5. Project all nodes
    const projected = scene.nodes.map((node) => {
      const p = project3DPoint(node.nx, node.ny, node.nz, yaw, pitch, w, h);
      const floor = project3DPoint(node.nx, 0, node.nz, yaw, pitch, w, h);
      return { node, ...p, floor };
    });

    const primaryProj = projected.find((p) => p.node.role === "primary") ?? null;
    const secondaryProj = projected.find((p) => p.node.role === "secondary") ?? null;

    // 6. Subtle vertical drop stems to y = 0 floor
    const soloPrimaryBlue = !secondaryProj;
    for (const p of [primaryProj, secondaryProj]) {
      if (!p) continue;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle =
        p.node.role === "secondary" || soloPrimaryBlue
          ? "rgba(0, 113, 227, 0.34)"
          : "rgba(29, 29, 31, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(p.floor.sx, p.floor.sy);
      ctx.stroke();
      ctx.restore();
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

    // 8. Draw Node Dots
    const drawOrder = [...projected].sort((a, b) => {
      const rank = (r: Space3DNode["role"]) => (r === "peer" ? 0 : r === "primary" ? 1 : 2);
      return rank(a.node.role) - rank(b.node.role) || a.depth - b.depth;
    });

    const targets: Array<{ node: Space3DNode; sx: number; sy: number; r: number }> = [];

    for (const item of drawOrder) {
      const isPrimary = item.node.role === "primary";
      const isSecondary = item.node.role === "secondary";
      const isHovered = hoveredNode?.node.slug === item.node.slug;
      const radius = isPrimary || isSecondary ? 6.8 : isHovered ? 6 : 4.5;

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

    // 11. Subtle #86868B 11px Landmark Captions ONLY for Highest & Lowest Peers (max 2)
    // Register all node dot positions first so captions NEVER collide with nearby dots or other captions
    for (const item of projected) {
      const pad = item.node.role === "peer" ? 7 : 10;
      placedRects.push({
        x1: item.sx - pad,
        y1: item.sy - pad,
        x2: item.sx + pad,
        y2: item.sy + pad,
      });
    }

    ctx.font = '500 11px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
    ctx.fillStyle = "#86868B";
    ctx.textBaseline = "middle";
    for (const item of projected) {
      if (item.node.role !== "peer" || !landmarkSlugs.has(item.node.slug)) continue;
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

      if (resettingRef.current && !draggingRef.current) {
        let dyaw = DEFAULT_YAW - yawRef.current;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        const dpitch = DEFAULT_PITCH - pitchRef.current;

        yawRef.current += dyaw * 0.2;
        pitchRef.current = clampPitch(pitchRef.current + dpitch * 0.2);

        if (Math.abs(dyaw) < 0.002 && Math.abs(dpitch) < 0.002) {
          yawRef.current = DEFAULT_YAW;
          pitchRef.current = DEFAULT_PITCH;
          resettingRef.current = false;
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
        resettingRef.current ||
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
    resettingRef.current = true;
    wakeLoop.current(0);
  }

  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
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
  }, [scene, viewSize]);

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
    draggingRef.current = true;
    resettingRef.current = false;
    settleUntilRef.current = 0;
    movedDuringDragRef.current = false;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    velYawRef.current = 0;
    velPitchRef.current = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
    wakeLoop.current(0);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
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
    >
      <div className="ac-stage-top">
        <span className="ac-stage-caption">
          {scene.axes.xLabel} · {scene.axes.yLabel} · {scene.axes.zLabel}
          <span className="ac-stage-caption-sub"> — 드래그 회전 · 더블클릭 복귀</span>
        </span>

        <div className="ac-stage-actions">
          <button
            type="button"
            className="ac-stage-reset"
            onClick={resetViewSmooth}
            data-testid="stage-reset-view"
          >
            시점 초기화
          </button>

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
                onClick={() => setMode("performance")}
                data-testid="stage-mode-performance"
              >
                {scene.primaryModeLabel ?? "성능 3D"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scene.mode === "mobility"}
                className={`ac-seg-btn ${scene.mode === "mobility" ? "is-active" : ""}`}
                onClick={() => setMode("mobility")}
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
          onDoubleClick={resetViewSmooth}
          onPointerLeave={() => {
            draggingRef.current = false;
            setHoveredNode(null);
          }}
        />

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
