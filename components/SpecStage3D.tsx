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

  const placed = points.map((p) => {
    const [x, y, z] = p.coords.map((v) => v ?? 0) as [number, number, number];
    const top = project(x, y, z);
    const floor = project(x, 0, z);
    return { ...p, top, floor, partial: p.coords.some((v) => v === null) };
  });
  const sorted = [...placed].sort((a, b) => b.top.depth - a.top.depth);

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
        {axisVecs.map((v, i) => {
          const end = project(...v);
          const focused = focusAxis === i;
          const color = focused ? BLUE : INK;
          const sw = focused ? 3.6 : 2.8;
          const ang = Math.atan2(end.y - origin.y, end.x - origin.x);
          const ah = 11;
          const tip = { x: end.x + Math.cos(ang) * 4, y: end.y + Math.sin(ang) * 4 };
          const left = { x: tip.x - ah * Math.cos(ang - 0.42), y: tip.y - ah * Math.sin(ang - 0.42) };
          const right = { x: tip.x - ah * Math.cos(ang + 0.42), y: tip.y - ah * Math.sin(ang + 0.42) };
          const label = axes[i].label;
          const lw = label.length * 12 + 22;
          const lx = clamp(end.x + Math.cos(ang) * 30, lw / 2 + 4, w - lw / 2 - 4);
          const ly = clamp(end.y + Math.sin(ang) * 22, 16, h - 16);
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
            {badge && (
              <g>
                <rect
                  x={(placed[0].top.x + placed[1].top.x) / 2 - (badge.text.length * 7.5 + 20) / 2}
                  y={(placed[0].top.y + placed[1].top.y) / 2 - 12}
                  width={badge.text.length * 7.5 + 20}
                  height={24}
                  rx={12}
                  fill={badge.color}
                />
                <text x={(placed[0].top.x + placed[1].top.x) / 2} y={(placed[0].top.y + placed[1].top.y) / 2 + 4.5} textAnchor="middle" fontSize={12.5} fontWeight={600} fill="#FFFFFF" className="num">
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
            <text x={p.top.x + 14} y={p.top.y - 12} fontSize={12.5} fontWeight={600} fill={p.color}>
              {p.label}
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
