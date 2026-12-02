"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface StageAxis {
  label: string;
}

export interface StagePoint {
  id: string;
  label: string;
  coords: [number | null, number | null, number | null];
  color: string;
}

interface Props {
  axes: [StageAxis, StageAxis, StageAxis];
  points: StagePoint[];
  focusAxis: number | null;
  /** 연결 벡터 위 % 배지 (비교 뷰) */
  badge?: { text: string; color: string } | null;
  /** 포커스 요청마다 증가 — 같은 축을 다시 눌러도 카메라가 다시 정렬된다 */
  focusNonce?: number;
  compact?: boolean;
}

interface Cam {
  yaw: number;
  pitch: number;
  zoom: number;
}

const DEFAULT_CAM: Cam = { yaw: -38, pitch: 20, zoom: 1 };
/** 축별 최적 관찰 각도: X·Z 는 해당 축이 화면 가로로 펼쳐지는 각도, Y(수직)는 낮은 측면 시점 */
const FOCUS_CAM: Record<number, Pick<Cam, "yaw" | "pitch">> = {
  0: { yaw: -14, pitch: 16 },
  1: { yaw: -38, pitch: 5 },
  2: { yaw: -76, pitch: 16 },
};
const ZOOM_MIN = 0.65;
const ZOOM_MAX = 2.4;
const PITCH_MIN = -4;
const PITCH_MAX = 80;
const INK = "#1D1D1F";
const BLUE = "#0071E3";
const GRID = "#E3E3E8";

const rad = (d: number) => (d * Math.PI) / 180;

/** 화면상 두 기기 점의 최소 간격(px) — 값이 0 이거나 매우 가까워도 점이 포개지지 않게 */
export const MIN_SEP = 28;

interface Pt {
  x: number;
  y: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 가까운 점들을 화면 공간에서 서로 반대 방향으로 밀어 최소 간격을 보장한다 (입력 순서 유지) */
export function separatePoints(pts: Pt[], minSep = MIN_SEP): Pt[] {
  const out = pts.map((p) => ({ ...p }));
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const dx = out[j].x - out[i].x;
        const dy = out[j].y - out[i].y;
        const d = Math.hypot(dx, dy);
        if (d >= minSep) continue;
        // 완전히 겹치면 대각선(좌하 ↔ 우상)으로 벌린다
        const ux = d > 0.5 ? dx / d : Math.SQRT1_2;
        const uy = d > 0.5 ? dy / d : -Math.SQRT1_2;
        const push = (minSep - d) / 2;
        out[i].x -= ux * push;
        out[i].y -= uy * push;
        out[j].x += ux * push;
        out[j].y += uy * push;
      }
    }
  }
  return out;
}

const overlaps = (a: Box, b: Box, pad = 3) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/** 12.5px 라벨 폭 근사 (한글·전각 ≈ 12.5px, 그 외 ≈ 7.2px) */
export function labelWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 12.5 : 7.2;
  return Math.ceil(w);
}

/**
 * 점 라벨 배치: 우상 → 우하 → 좌상 → 좌하 후보 중 다른 라벨·장애물·경계와 겹치지 않는 첫 자리.
 * 모두 겹치면 겹침이 가장 적은 후보를 고른다.
 */
export function placeLabels(points: Array<Pt & { text: string }>, obstacles: Box[], bounds: { w: number; h: number }): Array<{ x: number; y: number; anchor: "start" | "end"; text: string }> {
  const taken: Box[] = [...obstacles];
  const H = 16;
  // 좁은 화면(모바일)은 라벨을 더 짧게 — 두 기기 이름이 서로·점을 덮지 않게
  const maxW = Math.max(80, bounds.w * (bounds.w < 520 ? 0.36 : 0.58));
  return points.map((p) => {
    // 좁은 화면에선 긴 기기명을 말줄임
    let text = p.text;
    while (labelWidth(text) > maxW && text.length > 4) text = `${text.slice(0, -2).trimEnd()}…`;
    const lw = labelWidth(text);
    const cands = [
      { x: p.x + 14, y: p.y - 12, anchor: "start" as const },
      { x: p.x + 14, y: p.y + 22, anchor: "start" as const },
      { x: p.x - 14, y: p.y - 12, anchor: "end" as const },
      { x: p.x - 14, y: p.y + 22, anchor: "end" as const },
      { x: p.x + 14, y: p.y - 32, anchor: "start" as const },
      { x: p.x + 14, y: p.y + 42, anchor: "start" as const },
      { x: p.x - 14, y: p.y - 32, anchor: "end" as const },
    ];
    const boxOf = (c: (typeof cands)[number]): Box => ({ x: c.anchor === "start" ? c.x : c.x - lw, y: c.y - H + 3, w: lw, h: H });
    // 경계를 넘는 후보는 안쪽으로 당긴 위치로 평가한다 (당겨서 읽히면 화면 밖이 아니다)
    const inside = (c: (typeof cands)[number]) => {
      const b0 = boxOf(c);
      const dx = b0.x < 4 ? 4 - b0.x : b0.x + b0.w > bounds.w - 4 ? bounds.w - 4 - (b0.x + b0.w) : 0;
      const dy = b0.y < 4 ? 4 - b0.y : b0.y + b0.h > bounds.h - 4 ? bounds.h - 4 - (b0.y + b0.h) : 0;
      return { c: { ...c, x: c.x + dx, y: c.y + dy }, drift: Math.abs(dx) + Math.abs(dy) };
    };
    const score = (c: (typeof cands)[number]) => {
      const { c: k, drift } = inside(c);
      const b = boxOf(k);
      // 장애물(다른 점·라벨·축 라벨·UI) 겹침이 가장 나쁘고, 많이 당겨져 점에서 멀어지는 건 약한 감점
      return taken.filter((t) => overlaps(b, t)).length * 4 + (drift > 40 ? 1 : 0) + (lw > bounds.w - 8 ? 5 : 0);
    };
    let best = cands[0];
    let bestScore = Infinity;
    for (const c of cands) {
      const sc = score(c);
      if (sc < bestScore) {
        best = c;
        bestScore = sc;
      }
      if (sc === 0) break;
    }
    const placed = { ...inside(best).c, text };
    taken.push(boxOf(placed));
    return placed;
  });
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export default function SpecStage3D({ axes, points, focusAxis, badge, focusNonce = 0, compact = false }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 900, h: compact ? 320 : 440 });
  const [cam, setCam] = useState<Cam>(DEFAULT_CAM);
  const camRef = useRef<Cam>(DEFAULT_CAM);
  const targetRef = useRef<Cam | null>(null);
  const velRef = useRef({ yaw: 0, pitch: 0 });
  const dragRef = useRef<{ x: number; y: number; t: number; id: number } | null>(null);
  const rafRef = useRef<number | null>(null);

  // 컨테이너 크기 추적
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      if (w > 0 && h > 0) setSize({ w, h });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const commit = useCallback((c: Cam) => {
    camRef.current = c;
    setCam(c);
  }, []);

  // 물리 감속 루프: 목표 각도로의 지수 감쇠 + 드래그 관성
  const tick = useCallback(() => {
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const c = { ...camRef.current };
      let active = false;
      const target = targetRef.current;
      if (target) {
        const k = 1 - Math.exp(-dt * 9);
        c.yaw += (target.yaw - c.yaw) * k;
        c.pitch += (target.pitch - c.pitch) * k;
        c.zoom += (target.zoom - c.zoom) * k;
        if (Math.abs(target.yaw - c.yaw) + Math.abs(target.pitch - c.pitch) < 0.05 && Math.abs(target.zoom - c.zoom) < 0.001) {
          Object.assign(c, target);
          targetRef.current = null;
        } else active = true;
      } else if (!dragRef.current) {
        const v = velRef.current;
        if (Math.abs(v.yaw) + Math.abs(v.pitch) > 0.5) {
          c.yaw += v.yaw * dt;
          c.pitch = clamp(c.pitch + v.pitch * dt, PITCH_MIN, PITCH_MAX);
          const decay = Math.exp(-dt * 5);
          v.yaw *= decay;
          v.pitch *= decay;
          active = true;
        }
      }
      commit(c);
      rafRef.current = active ? requestAnimationFrame(step) : null;
    };
    if (rafRef.current === null) rafRef.current = requestAnimationFrame(step);
  }, [commit]);

  const animateTo = useCallback(
    (t: Partial<Cam>) => {
      const cur = camRef.current;
      // 가장 가까운 회전 방향으로 이동
      let yaw = t.yaw ?? cur.yaw;
      while (yaw - cur.yaw > 180) yaw -= 360;
      while (yaw - cur.yaw < -180) yaw += 360;
      const next: Cam = { yaw, pitch: t.pitch ?? cur.pitch, zoom: clamp(t.zoom ?? cur.zoom, ZOOM_MIN, ZOOM_MAX) };
      velRef.current = { yaw: 0, pitch: 0 };
      if (prefersReducedMotion()) {
        targetRef.current = null;
        commit(next);
        return;
      }
      targetRef.current = next;
      tick();
    },
    [commit, tick],
  );

  useEffect(() => {
    if (focusAxis === null) return;
    animateTo(FOCUS_CAM[focusAxis]);
  }, [focusAxis, focusNonce, animateTo]);

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  // 휠 줌 (페이지 스크롤 차단)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const base = targetRef.current?.zoom ?? camRef.current.zoom;
      animateTo({ zoom: base * Math.exp(-e.deltaY * 0.0016) });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [animateTo]);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest("[data-stage-ui]")) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    targetRef.current = null;
    velRef.current = { yaw: 0, pitch: 0 };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const now = performance.now();
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const dt = Math.max(1, now - d.t) / 1000;
    const c = camRef.current;
    const dyaw = dx * 0.42;
    const dpitch = dy * 0.3;
    commit({ ...c, yaw: c.yaw + dyaw, pitch: clamp(c.pitch + dpitch, PITCH_MIN, PITCH_MAX) });
    velRef.current = { yaw: dyaw / dt, pitch: dpitch / dt };
    dragRef.current = { x: e.clientX, y: e.clientY, t: now, id: e.pointerId };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current || dragRef.current.id !== e.pointerId) return;
    const idle = performance.now() - dragRef.current.t > 80;
    dragRef.current = null;
    if (idle || prefersReducedMotion()) velRef.current = { yaw: 0, pitch: 0 };
    else {
      velRef.current.yaw = clamp(velRef.current.yaw, -720, 720);
      velRef.current.pitch = clamp(velRef.current.pitch, -360, 360);
      tick();
    }
  };

  // ---- 투영 ----
  const { w, h } = size;
  const S = Math.min(w * 0.62, h * 0.78);
  const project = useMemo(() => {
    const cy = Math.cos(rad(cam.yaw));
    const sy = Math.sin(rad(cam.yaw));
    const cp = Math.cos(rad(cam.pitch));
    const sp = Math.sin(rad(cam.pitch));
    const dist = S * 3.4;
    return (x: number, y: number, z: number) => {
      // (0.5, 0.5, 0.5) 중심 피벗, 무-Roll 턴테이블 (Yaw: 수직축, Pitch: 화면 가로축)
      const X = (x - 0.5) * S;
      const Y = (y - 0.5) * S;
      const Z = (z - 0.5) * S;
      const x1 = X * cy - Z * sy;
      const z1 = X * sy + Z * cy;
      const y2 = Y * cp + z1 * sp;
      const z2 = -Y * sp + z1 * cp;
      const s = (dist / (dist + z2)) * cam.zoom;
      return { x: w / 2 + x1 * s, y: h / 2 + 12 - y2 * s, depth: z2 };
    };
  }, [cam, S, w, h]);

  const line = (a: [number, number, number], b: [number, number, number]) => {
    const p = project(...a);
    const q = project(...b);
    return { x1: p.x, y1: p.y, x2: q.x, y2: q.y };
  };

  const gridLines: Array<ReturnType<typeof line>> = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    gridLines.push(line([t, 0, 0], [t, 0, 1]), line([0, 0, t], [1, 0, t])); // 바닥 XZ
    gridLines.push(line([0, t, 0], [0, t, 1]), line([0, 0, t], [0, 1, t])); // 벽 YZ
    gridLines.push(line([t, 0, 0], [t, 1, 0]), line([0, t, 0], [1, t, 0])); // 벽 XY
  }

  const AXIS_END = 1.14;
  const axisVecs: Array<[number, number, number]> = [
    [AXIS_END, 0, 0],
    [0, AXIS_END, 0],
    [0, 0, AXIS_END],
  ];
  const origin = project(0, 0, 0);

  const axisGeo = axisVecs.map((v, i) => {
    const end = project(...v);
    const ang = Math.atan2(end.y - origin.y, end.x - origin.x);
    const lw = axes[i].label.length * 12 + 22;
    const lx = clamp(end.x + Math.cos(ang) * 30, lw / 2 + 4, w - lw / 2 - 4);
    const ly = clamp(end.y + Math.sin(ang) * 22, 16, h - 16);
    return { end, ang, lw, lx, ly };
  });

  const raw = points.map((p) => {
    const [x, y, z] = p.coords.map((v) => v ?? 0) as [number, number, number];
    const top = project(x, y, z);
    const floor = project(x, 0, z);
    return { ...p, top, floor, partial: p.coords.some((v) => v === null) };
  });
  // 근접·동일 좌표 분리 (깊이는 원래 값 유지)
  const sep = separatePoints(raw.map((p) => p.top));
  const shifted = raw.map((p, i) => ({ ...p, top: { ...p.top, x: sep[i].x, y: sep[i].y } }));
  const dotBoxes: Box[] = shifted.map((p) => ({ x: p.top.x - 9, y: p.top.y - 9, w: 18, h: 18 }));
  const axisBoxes: Box[] = axisGeo.map((g) => ({ x: g.lx - g.lw / 2, y: g.ly - 13, w: g.lw, h: 26 }));
  const labelPos = placeLabels(
    shifted.map((p) => ({ x: p.top.x, y: p.top.y, text: p.label })),
    [
      ...dotBoxes,
      ...axisBoxes,
      { x: origin.x - 6, y: origin.y - 6, w: 12, h: 12 },
      // HTML 오버레이: 우하단 줌 컨트롤 · 우상단 안내 pill
      { x: w - 180, y: h - 56, w: 180, h: 56 },
      ...(raw.some((p) => p.partial) ? [{ x: w - Math.min(w - 24, 430), y: 0, w: Math.min(w - 24, 430), h: 44 }] : []),
    ],
    { w, h },
  );
  const placed = shifted.map((p, i) => ({ ...p, labelAt: labelPos[i] }));
  const sorted = [...placed].sort((a, b) => b.top.depth - a.top.depth);
  // 두 점이 가까우면 % 배지가 점을 가리므로 숨긴다 (수치 % 는 상단 비교 지표에 표시)
  const showBadge = placed.length === 2;
  // % 배지: 연결선 중점에서 수직 방향으로 비켜 점·라벨·축 라벨과 겹치지 않는 첫 자리
  let badgeBox: Box | null = null;
  if (badge && placed.length === 2) {
    const [a, b] = placed;
    const bw = labelWidth(badge.text) + 20;
    const mx = (a.top.x + b.top.x) / 2;
    const my = (a.top.y + b.top.y) / 2;
    const len = Math.hypot(b.top.x - a.top.x, b.top.y - a.top.y) || 1;
    const nx = -(b.top.y - a.top.y) / len;
    const ny = (b.top.x - a.top.x) / len;
    const labelBoxes: Box[] = placed.map((p) => {
      const lw = labelWidth(p.labelAt.text);
      return { x: p.labelAt.anchor === "start" ? p.labelAt.x : p.labelAt.x - lw, y: p.labelAt.y - 13, w: lw, h: 16 };
    });
    const dotsPad = dotBoxes.map((d) => ({ x: d.x - 4, y: d.y - 4, w: d.w + 8, h: d.h + 8 }));
    const ux = (b.top.x - a.top.x) / len;
    const uy = (b.top.y - a.top.y) / len;
    const cands: Box[] = [];
    for (const o of [0, 28, -28, 48, -48, 68, -68]) for (const t of [0, 30, -30]) cands.push({ x: mx + nx * o + ux * t - bw / 2, y: my + ny * o + uy * t - 12, w: bw, h: 24 });
    // 점을 가리면 탈락, 라벨·축 라벨과 겹치면 감점, 화면 밖이면 탈락 → 가장 나은 자리
    const score = (c: Box) =>
      (c.x < 2 || c.y < 2 || c.x + c.w > w - 2 || c.y + c.h > h - 2 ? 1000 : 0) +
      dotsPad.filter((o) => overlaps(c, o)).length * 1000 +
      labelBoxes.filter((o) => overlaps(c, o)).length * 10 +
      axisBoxes.filter((o) => overlaps(c, o)).length * 5 +
      (overlaps(c, { x: w - 180, y: h - 56, w: 180, h: 56 }) ? 50 : 0);
    const best = cands.map((c, i) => ({ c, s: score(c) + i * 0.01 })).sort((p, q) => p.s - q.s)[0];
    badgeBox = best && best.s < 1000 ? best.c : null;
  }

  const zoomPct = Math.round(cam.zoom * 100);

  return (
    <div
      ref={wrapRef}
      className="stage"
      style={{ height: compact ? "clamp(17rem, 52vw, 20rem)" : "clamp(20rem, 46vw, 27.5rem)" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      role="img"
      aria-label={`3D 비교 그래프: ${axes.map((a) => a.label).join(", ")} 축`}
    >
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <g stroke={GRID} strokeWidth={1}>
          {gridLines.map((l, i) => (
            <line key={i} {...l} />
          ))}
        </g>

        {/* 바닥까지 수직 점선 */}
        {placed.map((p) => (
          <g key={`drop-${p.id}`}>
            <line x1={p.top.x} y1={p.top.y} x2={p.floor.x} y2={p.floor.y} stroke={p.color} strokeWidth={1.4} strokeDasharray="3 4" opacity={0.75} />
            <ellipse cx={p.floor.x} cy={p.floor.y} rx={6} ry={2.4} fill={p.color} opacity={0.22} />
          </g>
        ))}

        {/* 주축 */}
        {axisVecs.map((_, i) => {
          const { end, ang, lw, lx, ly } = axisGeo[i];
          const focused = focusAxis === i;
          const color = focused ? BLUE : INK;
          const sw = focused ? 3.6 : 2.8;
          const ah = 11;
          const tip = { x: end.x + Math.cos(ang) * 4, y: end.y + Math.sin(ang) * 4 };
          const left = { x: tip.x - ah * Math.cos(ang - 0.42), y: tip.y - ah * Math.sin(ang - 0.42) };
          const right = { x: tip.x - ah * Math.cos(ang + 0.42), y: tip.y - ah * Math.sin(ang + 0.42) };
          const label = axes[i].label;
          return (
            <g key={`axis-${i}`}>
              <line x1={origin.x} y1={origin.y} x2={end.x} y2={end.y} stroke={color} strokeWidth={sw} strokeLinecap="round" />
              <polygon points={`${tip.x},${tip.y} ${left.x},${left.y} ${right.x},${right.y}`} fill={color} />
              <rect x={lx - lw / 2} y={ly - 13} width={lw} height={26} rx={13} fill={focused ? BLUE : "#FFFFFF"} stroke={focused ? BLUE : "#D2D2D7"} />
              <text x={lx} y={ly + 4.5} textAnchor="middle" fontSize={12.5} fontWeight={600} fill={focused ? "#FFFFFF" : INK}>
                {label}
              </text>
            </g>
          );
        })}
        <circle cx={origin.x} cy={origin.y} r={4.5} fill={INK} />

        {/* 비교 연결 벡터 + % 배지 */}
        {placed.length === 2 && (
          <g>
            <line x1={placed[0].top.x} y1={placed[0].top.y} x2={placed[1].top.x} y2={placed[1].top.y} stroke="#86868B" strokeWidth={1.6} />
            {badge && showBadge && badgeBox && (
              <g>
                <rect x={badgeBox.x} y={badgeBox.y} width={badgeBox.w} height={badgeBox.h} rx={12} fill={badge.color} />
                <text x={badgeBox.x + badgeBox.w / 2} y={badgeBox.y + 16.5} textAnchor="middle" fontSize={12.5} fontWeight={600} fill="#FFFFFF" className="num">
                  {badge.text}
                </text>
              </g>
            )}
          </g>
        )}

        {/* 기기 도트 (깊이 정렬) */}
        {sorted.map((p) => (
          <g key={`dot-${p.id}`}>
            <circle cx={p.top.x} cy={p.top.y} r={13} fill={p.color} opacity={0.14} />
            <circle cx={p.top.x} cy={p.top.y} r={7.5} fill={p.color} stroke="#FFFFFF" strokeWidth={2} />
            <text x={p.labelAt.x} y={p.labelAt.y} textAnchor={p.labelAt.anchor} fontSize={12.5} fontWeight={600} fill={p.color} stroke="#F5F5F7" strokeWidth={3} paintOrder="stroke">
              {p.labelAt.text}
            </text>
          </g>
        ))}
      </svg>

      <div className="stage-zoom" data-stage-ui>
        <button type="button" aria-label="축소" onClick={() => animateTo({ zoom: (targetRef.current?.zoom ?? cam.zoom) / 1.2 })} disabled={cam.zoom <= ZOOM_MIN + 0.001}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M2 6h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
        <span className="num" aria-live="polite">
          {zoomPct}%
        </span>
        <button type="button" aria-label="확대" onClick={() => animateTo({ zoom: (targetRef.current?.zoom ?? cam.zoom) * 1.2 })} disabled={cam.zoom >= ZOOM_MAX - 0.001}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M2 6h8M6 2v8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
        <button type="button" className="stage-reset" onClick={() => animateTo(DEFAULT_CAM)}>
          초기화
        </button>
      </div>
      {placed.some((p) => p.partial) && <p className="stage-note">일부 축은 공개 수치가 없어 0 위치에 표시됩니다.</p>}
      <p className="stage-hint" data-stage-ui>
        드래그로 회전 · 휠로 확대
      </p>
    </div>
  );
}
