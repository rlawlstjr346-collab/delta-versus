"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildSpace3DScene,
  getAlwaysVisibleLabelNodes,
  project3DPoint,
  type Space3DMode,
  type Space3DNode,
} from "@/lib/space3d";
import type { DeviceSpec } from "@/lib/types";

interface SpecStage3DProps {
  primary: DeviceSpec;
  primaryTrimId: string;
  secondary: DeviceSpec | null;
  secondaryTrimId: string | null;
  onSelectCompareSlug: (slug: string) => void;
}

interface Rect2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const CUBE_VERTICES: Array<[number, number, number]> = [
  [-0.85, -0.85, -0.85],
  [0.85, -0.85, -0.85],
  [0.85, 0.85, -0.85],
  [-0.85, 0.85, -0.85],
  [-0.85, -0.85, 0.85],
  [0.85, -0.85, 0.85],
  [0.85, 0.85, 0.85],
  [-0.85, 0.85, 0.85],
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
  onSelectCompareSlug,
}: SpecStage3DProps) {
  const [mode, setMode] = useState<Space3DMode>("performance");
  const [hoveredNode, setHoveredNode] = useState<{ node: Space3DNode; sx: number; sy: number } | null>(null);
  const [viewSize, setViewSize] = useState<{ w: number; h: number }>({ w: 880, h: 304 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useRef(true);

  const yawRef = useRef(-0.62);
  const pitchRef = useRef(0.35);
  const velYawRef = useRef(0);
  const velPitchRef = useRef(0);
  const draggingRef = useRef(false);
  const movedDuringDragRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  const settleUntilRef = useRef<number>(0);
  const hitTargetsRef = useRef<Array<{ node: Space3DNode; sx: number; sy: number; r: number }>>([]);

  const scene = useMemo(
    () => buildSpace3DScene(primary, primaryTrimId, secondary, secondaryTrimId, mode),
    [primary, primaryTrimId, secondary, secondaryTrimId, mode]
  );

  const alwaysVisibleSlugs = useMemo(
    () => new Set(getAlwaysVisibleLabelNodes(scene).map((n) => n.slug)),
    [scene]
  );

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

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // 1. Apple Gallery #F5F5F7 matte surface
    ctx.fillStyle = "#F5F5F7";
    ctx.fillRect(0, 0, w, h);

    const yaw = yawRef.current;
    const pitch = pitchRef.current;

    // 2. Subtle isometric floor grid (y = -0.85)
    ctx.strokeStyle = "#E4E4E9";
    ctx.lineWidth = 1;
    for (let step = -0.425; step <= 0.43; step += 0.425) {
      const a1 = project3DPoint(step, -0.85, -0.85, yaw, pitch, w, h);
      const a2 = project3DPoint(step, -0.85, 0.85, yaw, pitch, w, h);
      ctx.beginPath();
      ctx.moveTo(a1.sx, a1.sy);
      ctx.lineTo(a2.sx, a2.sy);
      ctx.stroke();

      const b1 = project3DPoint(-0.85, -0.85, step, yaw, pitch, w, h);
      const b2 = project3DPoint(0.85, -0.85, step, yaw, pitch, w, h);
      ctx.beginPath();
      ctx.moveTo(b1.sx, b1.sy);
      ctx.lineTo(b2.sx, b2.sy);
      ctx.stroke();
    }

    // 3. 1px #D2D2D7 Wireframe Cube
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

    const xEnd = project3DPoint(1.06, -0.85, -0.85, yaw, pitch, w, h);
    const yEnd = project3DPoint(-0.85, 1.06, -0.85, yaw, pitch, w, h);
    const zEnd = project3DPoint(-0.85, -0.85, 1.08, yaw, pitch, w, h);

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
      const floor = project3DPoint(node.nx, -0.85, node.nz, yaw, pitch, w, h);
      return { node, ...p, floor };
    });

    const primaryProj = projected.find((p) => p.node.role === "primary") ?? null;
    const secondaryProj = projected.find((p) => p.node.role === "secondary") ?? null;

    // 6. Subtle vertical drop stems for primary & secondary
    for (const p of [primaryProj, secondaryProj]) {
      if (!p) continue;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = p.node.role === "secondary" ? "rgba(0, 113, 227, 0.34)" : "rgba(29, 29, 31, 0.25)";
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

    // 8. Draw Node Dots (Silent 4.5px #AEAEB2 peers first, then Primary #1D1D1F & Secondary #0071E3)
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
        ? "#1D1D1F"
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

    // 9. Always-visible Floating Capsule Labels STRICTLY for Primary & Secondary (ZERO peer text labels!)
    const drawNodePill = (item: (typeof projected)[number], preferAbove: boolean) => {
      if (!alwaysVisibleSlugs.has(item.node.slug)) return;
      const isPrimary = item.node.role === "primary";
      const text = item.node.shortName;
      ctx.font = '600 11.5px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
      const tw = ctx.measureText(text).width;
      const pillW = tw + 18;
      const pillH = 24;
      const yOffsets = preferAbove ? [-36, 14, -64, 40, -90, 66] : [14, -36, 40, -64, 66, -90];

      let chosen: Rect2D | null = null;
      for (const oy of yOffsets) {
        const px = Math.max(8, Math.min(w - pillW - 8, item.sx - pillW / 2));
        const py = Math.max(8, Math.min(h - pillH - 8, item.sy + oy));
        const cand: Rect2D = { x1: px, y1: py, x2: px + pillW, y2: py + pillH };
        if (!overlapsAny(cand, 6)) {
          chosen = cand;
          break;
        }
      }
      if (!chosen) {
        const oy = yOffsets[0];
        const px = Math.max(8, Math.min(w - pillW - 8, item.sx - pillW / 2));
        const py = Math.max(8, Math.min(h - pillH - 8, item.sy + oy));
        chosen = { x1: px, y1: py, x2: px + pillW, y2: py + pillH };
      }

      placedRects.push(chosen);
      ctx.fillStyle = isPrimary ? "#1D1D1F" : "#0071E3";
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

    // 10. Midpoint Performance Multiplier Badge (only when non-colliding & >= 88px span)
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

    hitTargetsRef.current = targets;
    ctx.restore();
  };

  // Controlled rAF loop: 850ms ease-out landing settle, then 0% idle CPU sleep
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
      if (isSettling && !draggingRef.current) {
        const rem = Math.max(0, (settleUntilRef.current - now) / 850);
        yawRef.current += 0.0026 * rem;
      }

      if (!draggingRef.current && (Math.abs(velYawRef.current) > 0.00035 || Math.abs(velPitchRef.current) > 0.00035)) {
        yawRef.current += velYawRef.current;
        pitchRef.current = Math.max(-0.95, Math.min(1.05, pitchRef.current + velPitchRef.current));
        velYawRef.current *= 0.88;
        velPitchRef.current *= 0.88;
      } else if (!draggingRef.current) {
        velYawRef.current = 0;
        velPitchRef.current = 0;
      }

      drawFrame.current();

      const keepRunning =
        draggingRef.current ||
        now < settleUntilRef.current ||
        Math.abs(velYawRef.current) > 0.00035 ||
        Math.abs(velPitchRef.current) > 0.00035;

      if (keepRunning) {
        rafRef.current = window.requestAnimationFrame(tick);
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
  };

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

  // Redraw single static frame when hover target changes (no rAF loop woken)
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
      yawRef.current += dx * 0.008;
      pitchRef.current = Math.max(-0.95, Math.min(1.05, pitchRef.current + dy * 0.008));
      velYawRef.current = dx * 0.004;
      velPitchRef.current = dy * 0.004;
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
        onSelectCompareSlug(hit.node.slug);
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
          <span className="ac-stage-caption-sub"> — 드래그 회전 · 실버 도트({peerCount}) 탭하여 비교</span>
        </span>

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
              성능 3D
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scene.mode === "mobility"}
              className={`ac-seg-btn ${scene.mode === "mobility" ? "is-active" : ""}`}
              onClick={() => setMode("mobility")}
              data-testid="stage-mode-mobility"
            >
              휴대 · 화면 3D
            </button>
          </div>
        ) : (
          <span className="ac-stage-mode-tag">성능 3D</span>
        )}
      </div>

      <div ref={containerRef} className="ac-canvas-wrap">
        <canvas
          ref={canvasRef}
          className={`ac-canvas ${hoveredNode?.node.role === "peer" ? "is-clickable" : ""}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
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
              <div className="ac-tip-cta">클릭하여 바로 비교 ›</div>
            )}
          </div>
        )}
      </div>

      <div className="ac-stage-foot">
        <div className="ac-legend">
          <span className="ac-legend-item">
            <i className="ac-dot is-a" aria-hidden="true" />
            {primary.shortName}
          </span>
          {secondary && (
            <span className="ac-legend-item is-b">
              <i className="ac-dot is-b" aria-hidden="true" />
              {secondary.shortName}
            </span>
          )}
          <span className="ac-legend-item is-peer">
            <i className="ac-dot is-peer" aria-hidden="true" />
            동급 기준 기기 ({peerCount})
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
