"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildSpace3DScene,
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
  const [viewSize, setViewSize] = useState<{ w: number; h: number }>({ w: 680, h: 480 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useRef(true);

  const yawRef = useRef(-0.62);
  const pitchRef = useRef(0.36);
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

  // Reset to performance mode if current device is headless (Mac mini / GPU)
  useEffect(() => {
    if (!scene.canUseMobilityMode && mode === "mobility") {
      setMode("performance");
    }
  }, [scene.canUseMobilityMode, mode]);

  // Responsive canvas sizing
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

  // Viewport visibility gating via IntersectionObserver (0% off-screen CPU)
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

    // 1. Matte #FAFAFC surface
    ctx.fillStyle = "#FAFAFC";
    ctx.fillRect(0, 0, w, h);

    const yaw = yawRef.current;
    const pitch = pitchRef.current;

    // 2. Subtle isometric floor grid (y = -0.85)
    ctx.strokeStyle = "#ECECEF";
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

    // 3. 1px #D4D4D8 Cube Wireframe
    const verts2D = CUBE_VERTICES.map(([x, y, z]) => project3DPoint(x, y, z, yaw, pitch, w, h));
    ctx.strokeStyle = "#D4D4D8";
    ctx.lineWidth = 1;
    for (const [i, j] of CUBE_EDGES) {
      ctx.beginPath();
      ctx.moveTo(verts2D[i].sx, verts2D[i].sy);
      ctx.lineTo(verts2D[j].sx, verts2D[j].sy);
      ctx.stroke();
    }

    // 4. Axis Labels at positive ends + collision rect registry
    interface Rect2D {
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
    const placedRects: Rect2D[] = [];
    const overlapsAny = (r: Rect2D, pad = 4): boolean =>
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

    ctx.font = '600 11px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
    ctx.fillStyle = "#71717A";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const axis of [
      { text: `X · ${scene.axes.xLabel}`, pt: xEnd },
      { text: `Y · ${scene.axes.yLabel}`, pt: yEnd },
      { text: `Z · ${scene.axes.zLabel}`, pt: zEnd },
    ]) {
      const tw = ctx.measureText(axis.text).width;
      const ax = Math.max(tw / 2 + 10, Math.min(w - tw / 2 - 10, axis.pt.sx));
      const ay = Math.max(16, Math.min(h - 14, axis.pt.sy));
      ctx.fillText(axis.text, ax, ay);
      placedRects.push({ x1: ax - tw / 2 - 4, y1: ay - 9, x2: ax + tw / 2 + 4, y2: ay + 9 });
    }

    // 5. Project all nodes and sort back-to-front by depth
    const projected = scene.nodes.map((node) => {
      const p = project3DPoint(node.nx, node.ny, node.nz, yaw, pitch, w, h);
      const floor = project3DPoint(node.nx, -0.85, node.nz, yaw, pitch, w, h);
      return { node, ...p, floor };
    });

    const primaryProj = projected.find((p) => p.node.role === "primary") ?? null;
    const secondaryProj = projected.find((p) => p.node.role === "secondary") ?? null;

    // 6. Drop stems for primary & secondary (ground reference)
    for (const p of [primaryProj, secondaryProj]) {
      if (!p) continue;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = p.node.role === "secondary" ? "rgba(37, 99, 235, 0.35)" : "rgba(17, 17, 17, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(p.floor.sx, p.floor.sy);
      ctx.stroke();
      ctx.restore();
    }

    // 7. 3D Vector Arrow (Primary -> Secondary)
    let vectorLen = 0;
    if (primaryProj && secondaryProj) {
      const dx = secondaryProj.sx - primaryProj.sx;
      const dy = secondaryProj.sy - primaryProj.sy;
      vectorLen = Math.hypot(dx, dy);

      ctx.save();
      ctx.strokeStyle = "#2563EB";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(primaryProj.sx, primaryProj.sy);
      ctx.lineTo(secondaryProj.sx, secondaryProj.sy);
      ctx.stroke();

      if (vectorLen > 18) {
        const ang = Math.atan2(dy, dx);
        const headX = secondaryProj.sx - Math.cos(ang) * 10;
        const headY = secondaryProj.sy - Math.sin(ang) * 10;
        ctx.fillStyle = "#2563EB";
        ctx.beginPath();
        ctx.moveTo(headX, headY);
        ctx.lineTo(headX - Math.cos(ang - 0.45) * 8, headY - Math.sin(ang - 0.45) * 8);
        ctx.lineTo(headX - Math.cos(ang + 0.45) * 8, headY - Math.sin(ang + 0.45) * 8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Draw ALL Node Dots (peers first, then primary/secondary on top)
    const drawOrder = [...projected].sort((a, b) => {
      const rank = (r: Space3DNode["role"]) => (r === "peer" ? 0 : r === "primary" ? 1 : 2);
      return rank(a.node.role) - rank(b.node.role) || a.depth - b.depth;
    });

    const targets: Array<{ node: Space3DNode; sx: number; sy: number; r: number }> = [];

    for (const item of drawOrder) {
      const isPrimary = item.node.role === "primary";
      const isSecondary = item.node.role === "secondary";
      const radius = isPrimary || isSecondary ? 7 : 4.3;

      ctx.beginPath();
      ctx.arc(item.sx, item.sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = isPrimary ? "#111111" : isSecondary ? "#2563EB" : "#94A3B8";
      ctx.fill();

      ctx.lineWidth = isPrimary || isSecondary ? 2 : 1;
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();

      targets.push({ node: item.node, sx: item.sx, sy: item.sy, r: isPrimary || isSecondary ? 14 : 11 });
    }

    // 9. Collision-Free Labels: Primary & Secondary Pills FIRST
    const drawNodePill = (item: (typeof projected)[number], preferAbove: boolean) => {
      const isPrimary = item.node.role === "primary";
      const text = item.node.shortName;
      ctx.font = '600 11.5px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
      const tw = ctx.measureText(text).width;
      const pillW = tw + 16;
      const pillH = 22;
      const yOffsets = preferAbove ? [-34, 14, -58, 38] : [14, -34, 38, -58];

      let chosen: Rect2D | null = null;
      for (const oy of yOffsets) {
        const px = Math.max(8, Math.min(w - pillW - 8, item.sx - pillW / 2));
        const py = Math.max(8, Math.min(h - pillH - 8, item.sy + oy));
        const cand: Rect2D = { x1: px, y1: py, x2: px + pillW, y2: py + pillH };
        if (!overlapsAny(cand, 4)) {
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
      ctx.fillStyle = isPrimary ? "#111111" : "#2563EB";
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

    // 10. Vector Delta Capsule at Midpoint (only when endpoints have >= 92px separation & zero overlap)
    if (primaryProj && secondaryProj && scene.deltaBadge && vectorLen >= 92) {
      const mx = (primaryProj.sx + secondaryProj.sx) / 2;
      const my = (primaryProj.sy + secondaryProj.sy) / 2;
      const badgeText = `${scene.deltaBadge.axisLabel} ${scene.deltaBadge.ratioText}`;
      ctx.font = '700 11px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
      const bw = ctx.measureText(badgeText).width + 14;
      const bh = 21;

      let chosen: Rect2D | null = null;
      for (const dy of [-14, 16]) {
        const bx = Math.max(8, Math.min(w - bw - 8, mx - bw / 2));
        const by = Math.max(8, Math.min(h - bh - 8, my + dy - bh / 2));
        const cand: Rect2D = { x1: bx, y1: by, x2: bx + bw, y2: by + bh };
        if (!overlapsAny(cand, 4)) {
          chosen = cand;
          break;
        }
      }

      if (chosen) {
        placedRects.push(chosen);
        ctx.fillStyle = "#FFFFFF";
        ctx.strokeStyle = "#2563EB";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(chosen.x1, chosen.y1, bw, bh, 999);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#1D4ED8";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeText, chosen.x1 + bw / 2, chosen.y1 + bh / 2 + 0.5);
      }
    }

    // 11. Peer Mini-Labels (collision-culled; all peer dots remain clickable & hoverable)
    const peersFrontToBack = projected
      .filter((p) => p.node.role === "peer")
      .sort((a, b) => b.depth - a.depth);

    ctx.font = '500 10px "Pretendard Variable", Pretendard, -apple-system, sans-serif';
    ctx.fillStyle = "#71717A";
    ctx.textBaseline = "middle";

    for (const item of peersFrontToBack) {
      const label = item.node.shortName;
      const tw = ctx.measureText(label).width;
      const lh = 13;
      const candidates: Array<{ align: CanvasTextAlign; x: number; rect: Rect2D }> = [
        {
          align: "left",
          x: item.sx + 7,
          rect: { x1: item.sx + 7, y1: item.sy - lh / 2, x2: item.sx + 7 + tw, y2: item.sy + lh / 2 },
        },
        {
          align: "right",
          x: item.sx - 7,
          rect: { x1: item.sx - 7 - tw, y1: item.sy - lh / 2, x2: item.sx - 7, y2: item.sy + lh / 2 },
        },
      ];

      for (const c of candidates) {
        if (c.rect.x1 < 10 || c.rect.x2 > w - 10 || c.rect.y1 < 18 || c.rect.y2 > h - 16) continue;
        if (!overlapsAny(c.rect, 4)) {
          placedRects.push(c.rect);
          ctx.textAlign = c.align;
          ctx.fillText(label, c.x, item.sy);
          break;
        }
      }
    }

    hitTargetsRef.current = targets;
    ctx.restore();
  };

  // Controlled rAF loop: runs during 0.9s landing intro or active inertia, then SLEEPS completely (0% CPU)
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
        // Gentle landing drift that decelerates to full stop at 0.9s
        const rem = Math.max(0, (settleUntilRef.current - now) / 900);
        yawRef.current += 0.0028 * rem;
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

  // Trigger 0.9s landing settle on device/mode/size change, then full rAF sleep
  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      drawFrame.current();
    } else {
      wakeLoop.current(900);
    }
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [scene, viewSize]);

  function findHitNode(clientX: number, clientY: number): { node: Space3DNode; sx: number; sy: number } | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    // Reverse iterate so topmost drawn nodes get priority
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
      }
    } else {
      wakeLoop.current(0);
    }
  }

  return (
    <section className="v2-stage-card" aria-label="3D 체급 포지셔닝 뷰포트" data-testid="spec-stage-3d">
      <div className="v2-stage-head">
        <div className="v2-mode-tabs" role="tablist" aria-label="3D 공간 모드">
          <button
            type="button"
            role="tab"
            aria-selected={scene.mode === "performance"}
            className={`v2-chip ${scene.mode === "performance" ? "is-active" : ""}`}
            onClick={() => setMode("performance")}
            data-testid="stage-mode-performance"
          >
            연산 성능 3D
          </button>
          {scene.canUseMobilityMode && (
            <button
              type="button"
              role="tab"
              aria-selected={scene.mode === "mobility"}
              className={`v2-chip ${scene.mode === "mobility" ? "is-active" : ""}`}
              onClick={() => setMode("mobility")}
              data-testid="stage-mode-mobility"
            >
              휴대 · 화면 3D
            </button>
          )}
        </div>
        <span className="v2-stage-hint">드래그 회전 · 주변 기기 클릭해 1:1 비교</span>
      </div>

      <div ref={containerRef} className="v2-canvas-wrap">
        <canvas
          ref={canvasRef}
          className={`v2-canvas ${hoveredNode?.node.role === "peer" ? "is-clickable" : ""}`}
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
            className="v2-hover-tip tabular"
            style={{
              left: Math.max(12, Math.min(viewSize.w - 220, hoveredNode.sx + 12)),
              top: Math.max(12, Math.min(viewSize.h - 92, hoveredNode.sy - 14)),
            }}
          >
            <div className="v2-tip-title">{hoveredNode.node.canonicalName}</div>
            <div className="v2-tip-metrics">
              <span>{scene.axes.xLabel}: {fmtAxisVal(hoveredNode.node.rawX, scene.axes.xUnit)}</span>
              <span>{scene.axes.yLabel}: {fmtAxisVal(hoveredNode.node.rawY, scene.axes.yUnit)}</span>
              <span>{scene.axes.zLabel}: {fmtAxisVal(hoveredNode.node.rawZ, scene.axes.zUnit)}</span>
            </div>
            {hoveredNode.node.role === "peer" && (
              <div className="v2-tip-cta">클릭하여 바로 비교 →</div>
            )}
          </div>
        )}
      </div>

      <div className="v2-stage-legend">
        <div className="v2-legend-group">
          <span className="v2-legend-item">
            <i className="v2-dot dot-primary" aria-hidden="true" />
            {primary.shortName}
          </span>
          {secondary && (
            <span className="v2-legend-item is-secondary">
              <i className="v2-dot dot-secondary" aria-hidden="true" />
              {secondary.shortName}
            </span>
          )}
          <span className="v2-legend-item is-muted">
            <i className="v2-dot dot-peer" aria-hidden="true" />
            동급 리퍼 라인업 ({scene.nodes.filter((n) => n.role === "peer").length})
          </span>
        </div>
        {scene.deltaBadge && (
          <span className="v2-delta-pill tabular">
            {scene.deltaBadge.axisLabel} {scene.deltaBadge.ratioText}
          </span>
        )}
      </div>
    </section>
  );
}
