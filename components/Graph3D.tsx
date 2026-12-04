"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Axis } from "@/lib/derive";
import { formatValue } from "@/lib/derive";
import { HOME, VIEW_PRESETS, axisSnapCamera, clampPitch, dragToCamera, matchView, nearestYaw, rotateTurntable, shortAxisLabel, snapAxis, type V3, type ViewId } from "@/lib/graph-camera";

export interface GraphPoint {
  key: string;
  label: string;
  color: string;
  /** 축별 0..1 좌표 (없으면 null → 0) */
  coords: Array<number | null>;
  values: Array<number | null>;
}

interface Props {
  axes: Axis[];
  points: GraphPoint[];
  /** 비교 시 두 점 사이 3D 화살표 벡터 */
  vector?: boolean;
  /** 비교 시 벡터 방향 (낮은 쪽 → 우위 쪽) 및 중앙 합산 배지 */
  vectorDir?: { fromKey: string; toKey: string; badge: string };
  /** 외부(핵심 수치 카드·벤치마크 행 클릭)에서 특정 축을 포커스할 때 전달 */
  externalFocus?: { axisIndex: number; seq: number } | null;
  hud?: React.ReactNode;
}



const AXIS_DIR: V3[] = [
  [1, 0, 0], // X (바닥 가로)
  [0, 0, 1], // Z (바닥 깊이)
  [0, 1, 0], // Y (수직 높이)
];

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 2.2;

const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));



/** 정규화 좌표 [0,1]³ → 큐브 정중앙 (0.5, 0.5, 0.5) 기준 평행이동 [-0.5, 0.5]³ */
function toWorld(c: Array<number | null>): V3 {
  const x = Math.max(0, Math.min(1, c[0] ?? 0));
  const z = Math.max(0, Math.min(1, c[1] ?? 0));
  const y = Math.max(0, Math.min(1, c[2] ?? 0));
  return [x - 0.5, y - 0.5, z - 0.5];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

function textWidth(text: string, fs: number): number {
  return [...text].reduce((sum, ch) => sum + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af\u4e00-\u9fff]/.test(ch) ? fs * 0.96 : fs * 0.58), 0);
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlaps = (a: Box, b: Box, pad = 4) =>
  a.x - pad < b.x + b.w && b.x - pad < a.x + a.w && a.y - pad < b.y + b.h && b.y - pad < a.y + a.h;

export default function Graph3D({ axes, points, vector, vectorDir, externalFocus, hud }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 480 });
  const cam = useRef({ yaw: HOME[0], pitch: HOME[1], zoom: 1, vy: 0, vp: 0 });
  const target = useRef<{ yaw: number; pitch: number; zoom?: number } | null>(null);
  const [, setTick] = useState(0);
  const [focus, setFocus] = useState<number | null>(null);
  const raf = useRef<number | null>(null);
  const drag = useRef<{ x: number; y: number; t: number; id: number; tx: number; ty: number; axis: "yaw" | "pitch" | null } | null>(null);
  // 시점 고정 — 드래그·터치로는 yaw·pitch 가 바뀌지 않는다 (직교 뷰 프리셋·축 포커스 클릭은 허용)
  const [locked, setLocked] = useState(false);
  // 우하단 컨트롤 실측 크기 → 라벨 충돌 회피 · 투영 맞춤 하단 여유에 반영
  const ctrlRef = useRef<HTMLDivElement>(null);
  const [ctrlSize, setCtrlSize] = useState({ w: 260, h: 36 });

  // 좌표 모핑 (축 전환·부품 변경 시 380ms)
  const shown = useRef<Map<string, Array<number | null>>>(new Map());
  const from = useRef<Map<string, Array<number | null>>>(new Map());
  const morph = useRef<{ start: number } | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);

  const kick = useCallback(() => {
    if (raf.current !== null) return;
    const step = (now: number) => {
      raf.current = null;
      const c = cam.current;
      let active = false;
      if (target.current) {
        const t = target.current;
        c.yaw = lerp(c.yaw, t.yaw, 0.14);
        c.pitch = clampPitch(lerp(c.pitch, t.pitch, 0.14));
        if (t.zoom !== undefined) c.zoom = clampZoom(lerp(c.zoom, t.zoom, 0.18));
        const doneYaw = Math.abs(c.yaw - t.yaw) < 0.0015;
        const donePitch = Math.abs(c.pitch - t.pitch) < 0.0015;
        const doneZoom = t.zoom === undefined || Math.abs(c.zoom - t.zoom) < 0.002;
        if (doneYaw && donePitch && doneZoom) {
          c.yaw = t.yaw;
          c.pitch = clampPitch(t.pitch);
          if (t.zoom !== undefined) c.zoom = clampZoom(t.zoom);
          target.current = null;
        } else {
          active = true;
        }
      } else if (!drag.current && (Math.abs(c.vy) > 0.00035 || Math.abs(c.vp) > 0.00035)) {
        c.yaw += c.vy;
        c.pitch = clampPitch(c.pitch + c.vp);
        c.vy *= 0.91;
        c.vp *= 0.91;
        active = true;
      }
      if (morph.current) {
        const t = Math.min(1, (now - morph.current.start) / 380);
        if (t >= 1) morph.current = null;
        else active = true;
      }
      setTick((n) => n + 1);
      if (active) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, []);

  useEffect(
    () => () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      raf.current = null;
    },
    [],
  );

  // 외부(핵심 수치 카드·벤치마크 행 클릭)에서 축 포커스 요청 시 즉시 하이라이트 + 회전
  const extSeq = externalFocus?.seq;
  const extIdx = externalFocus?.axisIndex;
  // 성능 ↔ 물리 축 세트가 바뀌면 이전 축 강조를 푼다 (같은 렌더의 외부 축 포커스 요청은 아래 효과가 다시 적용)
  const axesSig = axes.map((a) => a.id).join("|");
  useEffect(() => {
    setFocus(null);
  }, [axesSig]);

  // 축 스냅 시점 — 우하단 축 버튼 · 축 캡슐 · 벤치마크 행 '3D 축 보기'가 모두 같은 각도를 쓴다
  const snapTarget = (i: number) => {
    const pts = points.map((p) => [Math.max(0, Math.min(1, p.coords[0] ?? 0)), Math.max(0, Math.min(1, p.coords[1] ?? 0))] as [number, number]);
    const t = axisSnapCamera(i, pts);
    return { yaw: nearestYaw(cam.current.yaw, t.yaw), pitch: t.pitch };
  };

  useEffect(() => {
    if (extSeq === undefined || extIdx === undefined || extIdx < 0 || extIdx >= axes.length) return;
    setFocus(extIdx);
    target.current = snapTarget(extIdx);
    cam.current.vy = 0;
    cam.current.vp = 0;
    kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extSeq, extIdx, axes.length, kick]);

  // 데이터가 바뀌면 이전 위치에서 새 위치로 모핑
  const sig = JSON.stringify(points.map((p) => [p.key, p.coords]));
  useLayoutEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (mounted.current && !reduce) {
      from.current = new Map(shown.current);
      morph.current = { start: performance.now() };
      kick();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  useLayoutEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(240, r.width), h: Math.max(240, r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = ctrlRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setCtrlSize((prev) => (Math.abs(prev.w - r.width) < 0.5 && Math.abs(prev.h - r.height) < 0.5 ? prev : { w: r.width, h: r.height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 마우스 휠 줌 (70%~220%, passive: false 로 페이지 스크롤 간섭 완전 차단)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const c = cam.current;
      target.current = null;
      c.zoom = clampZoom(c.zoom * Math.exp(-e.deltaY * 0.0014));
      setTick((n) => n + 1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest(".axis-hit")) return;
    if (locked) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, tx: 0, ty: 0, axis: null };
    target.current = null;
    cam.current.vy = 0;
    cam.current.vp = 0;
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    let dx = e.clientX - d.x;
    let dy = e.clientY - d.y;
    const tx = d.tx + dx;
    const ty = d.ty + dy;
    // Shift 드래그: 처음 움직인 주 방향 한 축으로만 곧게 회전
    let axis = d.axis;
    if (e.shiftKey) {
      axis = axis ?? snapAxis(tx, ty);
      if (!axis) {
        drag.current = { ...d, x: e.clientX, y: e.clientY, tx, ty };
        return;
      }
      if (axis === "yaw") dy = 0;
      else dx = 0;
    } else {
      axis = null;
    }
    const c = cam.current;
    const { dYaw, dPitch } = dragToCamera(dx, dy);
    c.yaw += dYaw;
    c.pitch = clampPitch(c.pitch + dPitch);
    const dt = Math.max(8, performance.now() - d.t);
    c.vy = Math.max(-0.08, Math.min(0.08, (dYaw * 16) / dt));
    c.vp = Math.max(-0.05, Math.min(0.05, (dPitch * 16) / dt));
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, tx, ty, axis };
    setFocus(null);
    setTick((n) => n + 1);
  };
  const onUp = (e: React.PointerEvent) => {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    drag.current = null;
    kick();
  };

  const focusAxis = (i: number) => {
    if (focus === i) {
      setFocus(null);
      target.current = { yaw: HOME[0], pitch: HOME[1] };
    } else {
      setFocus(i);
      target.current = snapTarget(i);
    }
    cam.current.vy = 0;
    cam.current.vp = 0;
    kick();
  };

  const stepZoom = (delta: number) => {
    const next = clampZoom(Math.round((cam.current.zoom + delta) * 10) / 10);
    target.current = { yaw: cam.current.yaw, pitch: cam.current.pitch, zoom: next };
    kick();
  };

  /** 우하단 축 버튼 — 해당 축 스냅 시점으로 이동하며 축을 강조 (다시 눌러도 같은 시점 유지) */
  const snapToAxis = (i: number) => {
    setFocus(i);
    cam.current.vy = 0;
    cam.current.vp = 0;
    target.current = snapTarget(i);
    kick();
  };

  /** 직교 뷰 스냅 — 가장 가까운 yaw 경로로 정확한 직교 각도까지 부드럽게 전환 (시점 고정 중에도 허용) */
  const goView = (id: ViewId) => {
    const v = VIEW_PRESETS[id];
    setFocus(null);
    cam.current.vy = 0;
    cam.current.vp = 0;
    target.current = { yaw: nearestYaw(cam.current.yaw, v.yaw), pitch: v.pitch, ...(v.zoom !== undefined ? { zoom: v.zoom } : {}) };
    kick();
  };

  const resetView = () => {
    setFocus(null);
    cam.current.vy = 0;
    cam.current.vp = 0;
    target.current = { yaw: HOME[0], pitch: HOME[1], zoom: 1 };
    kick();
  };

  // ── 무-Roll 직교 턴테이블 투영 (큐브가 스테이지 높이 ~75% 채움, 수직 기둥 dx===0 유지) ──
  const { w, h } = size;
  const c = cam.current;

  // 폰트 · 캡슐 · HUD 안전 영역 (투영 맞춤 계산에 먼저 필요)
  const fs = Math.max(11, Math.min(14, w / 68));
  const capH = fs + 11;
  const topSafe = w < 560 && vector ? 96 : 52;
  const bottomSafe = Math.max(46, ctrlSize.h + 16);

  // 투영 맞춤: 큐브의 화면 세로 폭은 yaw 와 무관하게 최대 cos(pitch) + √2·sin(pitch) (바닥 대각선이 시선 방향일 때),
  // 가로 폭은 최대 √2. 축 끝(바닥 모서리)과 축 이름 캡슐이 상·하단 안전 영역 클램프에 걸려 축선을 덮지 않도록
  // 캡슐 여유를 뺀 띠 안에 큐브 전체가 들어가는 배율로 제한하고, 띠의 정중앙에 큐브 중심을 둔다.
  // (yaw 드래그 중 배율이 출렁이지 않고, pitch 변화에만 부드럽게 따라간다)
  const topRoom = Math.round(capH * 0.6);
  const bottomRoom = capH + 14;
  const bandTop = topSafe + topRoom;
  const bandH = Math.max(80, h - bottomSafe - bottomRoom - bandTop);
  const spanV = Math.cos(c.pitch) + Math.SQRT2 * Math.sin(c.pitch);
  const fitV = bandH / spanV;
  const fitH = (w - 2 * (12 + 30)) / Math.SQRT2;
  const baseScale = Math.max(60, Math.min(h * 0.51, w * (w < 520 ? 0.5 : 0.44), fitV, fitH));
  const scale = baseScale * c.zoom;
  const cx = w / 2;
  const cy = bandTop + bandH / 2;

  const project = (p: V3) => {
    const [x1, y2, z2] = rotateTurntable(p, c.yaw, c.pitch);
    return { x: cx + x1 * scale, y: cy - y2 * scale, z: z2 };
  };

  // 현재 프레임의 점 좌표 (모핑 반영)
  const mt = morph.current ? easeOutCubic(Math.min(1, (performance.now() - morph.current.start) / 380)) : 1;
  const cur = new Map<string, Array<number | null>>();
  for (const p of points) {
    const prev = from.current.get(p.key);
    const next = p.coords;
    cur.set(p.key, prev && mt < 1 ? next.map((v, i) => lerp(prev[i] ?? 0, v ?? 0, mt)) : next);
  }
  shown.current = cur;

  // 큐브 8꼭짓점 & 12모서리 (원점에서 뻗는 3주축 모서리는 별도 강조하므로 보조 외곽선에서 제외)
  const corners: V3[] = [];
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) corners.push([x, y, z]);
  const isOriginEdge = (a: V3, b: V3) =>
    (a[0] === -0.5 && a[1] === -0.5 && a[2] === -0.5) || (b[0] === -0.5 && b[1] === -0.5 && b[2] === -0.5);
  const auxEdges: Array<[number, number]> = [];
  for (let i = 0; i < 8; i++) {
    for (let j = i + 1; j < 8; j++) {
      const diff = corners[i].reduce((s, v, k) => s + (v !== corners[j][k] ? 1 : 0), 0);
      if (diff === 1 && !isOriginEdge(corners[i], corners[j])) auxEdges.push([i, j]);
    }
  }
  const pc = corners.map(project);
  const origin: V3 = [-0.5, -0.5, -0.5];
  const po = project(origin);

  // 바닥면 (y = -0.5) 폴리곤 + 25%/50%/75%/100% 등분 격자
  const floorQuad = (
    [
      [-0.5, -0.5, -0.5],
      [0.5, -0.5, -0.5],
      [0.5, -0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ] as V3[]
  ).map(project);
  const floorPoly = floorQuad.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const gridLines: Array<{ a: V3; b: V3; major: boolean }> = [];
  for (const t of [0.25, 0.5, 0.75, 1.0]) {
    const major = t === 0.5 || t === 1.0;
    gridLines.push({ a: [-0.5 + t, -0.5, -0.5], b: [-0.5 + t, -0.5, 0.5], major });
    gridLines.push({ a: [-0.5, -0.5, -0.5 + t], b: [0.5, -0.5, -0.5 + t], major });
  }

  // 바닥 눈금 (25% / 50% / 75% / 100%)
  const tickFs = Math.max(9, Math.min(11, w / 85));
  const floorTicks = [0.25, 0.5, 0.75, 1.0].map((t) => ({
    label: `${Math.round(t * 100)}%`,
    xPos: project([-0.5 + t, -0.5, -0.56]),
    zPos: project([-0.56, -0.5, -0.5 + t]),
  }));

  // 점 크기
  const r = Math.max(6.5, Math.min(9.5, w / 95));

  // 충돌 회피용 배치 상자 목록 (상단 HUD · 하단 컨트롤 영역도 예약해 겹침 차단)
  const usedBoxes: Box[] = [
    { x: 0, y: 0, w: vector ? w : Math.min(w, 340), h: topSafe }, // 상단 HUD (모바일 비교 시 2줄)
    { x: Math.max(0, w - ctrlSize.w - 16), y: Math.max(0, h - ctrlSize.h - 14), w: ctrlSize.w + 16, h: ctrlSize.h + 14 }, // 우하단 뷰·줌 컨트롤 (실측)
  ];

  // 3대 기준축 끝점 (원점 → 바닥 모서리 / 수직 기둥 꼭짓점) — 축 이름 캡슐이 어떤 축선도 덮지 않도록 미리 투영
  const axisTips = AXIS_DIR.map((d) => project([origin[0] + d[0], origin[1] + d[1], origin[2] + d[2]]));

  // 3대 기준축 + 화살촉 + 선명한 축 이름 캡슐
  const axisEls = axes.map((ax, i) => {
    const dir = AXIS_DIR[i];
    const end: V3 = [origin[0] + dir[0], origin[1] + dir[1], origin[2] + dir[2]];
    const pe = project(end);
    const isFocused = focus === i;
    const dim = focus !== null && !isFocused;
    const stroke = isFocused ? "#0071E3" : "#1D1D1F";
    const sw = isFocused ? 3.2 : 2.5;

    // 화살촉 좌표 계산
    const adx = pe.x - po.x;
    const ady = pe.y - po.y;
    // 극단 각도에서 축이 화면상 한 점으로 접히면(예: pitch = π/2 의 수직 Y축) 0 나누기 없이 화살촉을 생략하고,
    // 캡슐은 축 끝 바로 위(화면 위쪽)에 둔다
    const rawLen = Math.hypot(adx, ady);
    const collapsed = rawLen < 3;
    const alen = Math.max(1, rawLen);
    const ux = collapsed ? 0 : adx / alen;
    const uy = collapsed ? -1 : ady / alen;
    const headLen = isFocused ? 11 : 9.5;
    const headW = isFocused ? 4.8 : 4.2;
    const arrowPath = `M ${pe.x.toFixed(1)} ${pe.y.toFixed(1)} L ${(pe.x - ux * headLen - uy * headW).toFixed(1)} ${(pe.y - uy * headLen + ux * headW).toFixed(1)} L ${(pe.x - ux * headLen + uy * headW).toFixed(1)} ${(pe.y - uy * headLen - ux * headW).toFixed(1)} Z`;

    // 축 이름 캡슐 배치 — 화살촉 끝(= 바닥 모서리 / 큐브 꼭짓점)에서 축의 화면 방향으로 간격만큼 떨어진 곳에 둔다.
    // 화면 가장자리 클램프로 캡슐이 축선·화살촉 위로 되밀리면, 축에 수직 방향으로 비켜 세워 축 끝이 항상 보이게 한다.
    const tw = textWidth(ax.label, fs);
    const pw = tw + 18;
    const ph = capH;
    // 캡슐 중심에서 축 방향 반직선이 캡슐 테두리를 빠져나가는 거리 → 화살촉 끝과 캡슐 테두리 사이를 정확히 gap 으로 맞춘다
    const halfAlong = Math.min(Math.abs(ux) > 1e-3 ? pw / 2 / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-3 ? ph / 2 / Math.abs(uy) : Infinity);
    const gap = 7;
    const ax0 = pe.x + ux * (gap + halfAlong);
    const ay0 = pe.y + uy * (gap + halfAlong);
    const capBox = (x: number, y: number): Box => ({
      x: Math.max(8, Math.min(w - pw - 8, x - pw / 2)),
      y: Math.max(topSafe, Math.min(h - ph - 42, y - ph / 2)),
      w: pw,
      h: ph,
    });
    // 자기 축의 끝 40%(화살촉 포함) + 나머지 축선 전체를 덮는지 검사
    const coversAxis = (b: Box) => {
      for (let j = 0; j < axes.length; j++) {
        const tip = axisTips[j];
        const t0 = j === i ? 0.6 : 0.08;
        for (let k = 0; k <= 16; k++) {
          const t = t0 + ((1 - t0) * k) / 16;
          const qx = po.x + (tip.x - po.x) * t;
          const qy = po.y + (tip.y - po.y) * t;
          if (qx > b.x - 3 && qx < b.x + b.w + 3 && qy > b.y - 3 && qy < b.y + b.h + 3) return true;
        }
      }
      return false;
    };
    let capB = capBox(ax0, ay0);
    if (coversAxis(capB) || usedBoxes.some((u) => overlaps(u, capB, 3))) {
      const nx = -uy;
      const ny = ux;
      const step = Math.max(ph, Math.abs(nx) * pw * 0.5 + ph * 0.5) + 6;
      const shifts = [1, -1, 2, -2, 3, -3].map((k) => capBox(ax0 + nx * step * k, ay0 + ny * step * k));
      // 1순위: 축선·다른 캡슐 모두 비켜남 → 2순위: 최소한 축선만은 덮지 않음
      capB = shifts.find((b) => !coversAxis(b) && !usedBoxes.some((u) => overlaps(u, b, 3))) ?? shifts.find((b) => !coversAxis(b)) ?? capB;
    }
    const bx = capB.x;
    const by = capB.y;
    usedBoxes.push({ x: bx, y: by, w: pw, h: ph });

    return (
      <g key={ax.id} opacity={dim ? 0.28 : 1} style={{ transition: "opacity 220ms" }}>
        <line x1={po.x} y1={po.y} x2={collapsed ? pe.x : pe.x - ux * 4} y2={collapsed ? pe.y : pe.y - uy * 4} stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
        {collapsed ? null : <path d={arrowPath} fill={stroke} />}
        <g
          className="axis-hit"
          role="button"
          tabIndex={0}
          aria-label={`${ax.label} 축 보기`}
          onClick={() => focusAxis(i)}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), focusAxis(i))}
        >
          <line x1={po.x} y1={po.y} x2={pe.x} y2={pe.y} stroke="transparent" strokeWidth={18} />
          <rect
            x={bx}
            y={by}
            width={pw}
            height={ph}
            rx={ph / 2}
            fill={isFocused ? "#0071E3" : "#FFFFFF"}
            stroke={isFocused ? "#0071E3" : "rgba(29,29,31,0.18)"}
            strokeWidth={1.2}
          />
          <text
            x={bx + pw / 2}
            y={by + ph / 2 + fs * 0.35}
            textAnchor="middle"
            fontSize={fs}
            fontWeight={700}
            fill={isFocused ? "#FFFFFF" : "#1D1D1F"}
          >
            {ax.label}
          </text>
        </g>
      </g>
    );
  });

  // 축 이름 캡슐에 가려지는 바닥 눈금 라벨만 숨긴다 (나머지 눈금은 축선과 같은 바닥 평면 y = -0.5 에 그대로 정렬)
  const axisCapBoxes = usedBoxes.slice(2, 2 + axes.length);
  const tickTw = textWidth("100%", tickFs);
  // 수평 정면(pitch ≈ 0)처럼 X·Z 바닥축이 한 줄로 겹치면 눈금 라벨끼리도 겹치므로, 먼저 놓인 라벨과 겹치는 라벨은 건너뛴다
  const placedTicks: Box[] = [];
  const tickVisible = new Set<string>();
  for (const tk of floorTicks) {
    for (const [axisKey, pt] of [["x", tk.xPos], ["z", tk.zPos]] as const) {
      const tb: Box = { x: pt.x - tickTw / 2, y: pt.y - tickFs, w: tickTw, h: tickFs + 2 };
      if (axisCapBoxes.some((b) => overlaps(b, tb, 2)) || placedTicks.some((b) => overlaps(b, tb, 1))) continue;
      placedTicks.push(tb);
      tickVisible.add(`${axisKey}${tk.label}`);
    }
  }

  // 기기 포인트 + 바닥 낙하점 + X·Z 보조 투영점 계산
  const projected = points
    .map((p) => {
      const co = cur.get(p.key) ?? p.coords;
      const wp = toWorld(co);
      const pp = project(wp);
      const floor = project([wp[0], -0.5, wp[2]]);
      const projX = project([wp[0], -0.5, -0.5]); // X축 위 투영 접점
      const projZ = project([-0.5, -0.5, wp[2]]); // Z축 위 투영 접점
      return { p, pp, floor, projX, projZ, wp };
    })
    .sort((a, b) => a.pp.z - b.pp.z);

  // 기기 포인트 충돌 박스 (벡터 배지 및 기기 라벨이 포인트를 가리지 않도록 사전 계산)
  const pointBoxes: Box[] = projected.map((x) => ({ x: x.pp.x - r - 4, y: x.pp.y - r - 4, w: (r + 4) * 2, h: (r + 4) * 2 }));

  // 1:1 비교 3D 화살표 벡터 & 중앙 3축 합산 배지
  let vecEl: React.ReactNode = null;
  if (vector && projected.length === 2) {
    const fromKey = vectorDir?.fromKey ?? "a";
    const toKey = vectorDir?.toKey ?? "b";
    const a = projected.find((x) => x.p.key === fromKey) ?? projected[0];
    const b = projected.find((x) => x.p.key === toKey) ?? projected[1];
    const dx = b.pp.x - a.pp.x;
    const dy = b.pp.y - a.pp.y;
    const len = Math.hypot(dx, dy);
    if (len >= r * 2.2) {
      const ux = dx / len;
      const uy = dy / len;
      const sx = a.pp.x + ux * (r + 3);
      const sy = a.pp.y + uy * (r + 3);
      const ex = b.pp.x - ux * (r + 5);
      const ey = b.pp.y - uy * (r + 5);
      const mx = (sx + ex) / 2;
      const my = (sy + ey) / 2;
      const badgeTxt = vectorDir?.badge ?? "";
      const btw = badgeTxt ? textWidth(badgeTxt, fs - 1) + 18 : 0;
      const bth = fs + 9;
      let bBox: Box | null = null;
      if (badgeTxt) {
        // 벡터에 수직 양방향 후보 중 축 캡슐·HUD·기기 포인트와 겹치지 않는 위치 선택
        const nx = -uy;
        const ny = ux;
        const badgeCandidates: Array<[number, number]> = [
          [mx + nx * 24 - btw / 2, my + ny * 24 - bth / 2],
          [mx - nx * 24 - btw / 2, my - ny * 24 - bth / 2],
          [mx + nx * 40 - btw / 2, my + ny * 40 - bth / 2],
          [mx - nx * 40 - btw / 2, my - ny * 40 - bth / 2],
          [mx - btw / 2, my - bth - 20],
          [mx - btw / 2, my + 20],
          [mx - btw - 24, my - bth / 2],
          [mx + 24, my - bth / 2],
        ];
        const clampBadge = ([x0, y0]: [number, number]): Box => ({
          x: Math.max(8, Math.min(w - btw - 8, x0)),
          y: Math.max(topSafe, Math.min(h - bth - 44, y0)),
          w: btw,
          h: bth,
        });
        bBox = clampBadge(badgeCandidates[0]);
        for (const cand of badgeCandidates) {
          const box = clampBadge(cand);
          if (!usedBoxes.some((u) => overlaps(u, box, 5)) && !pointBoxes.some((pb) => overlaps(pb, box, 4))) {
            bBox = box;
            break;
          }
        }
        usedBoxes.push(bBox);
      }
      vecEl = (
        <g>
          <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#0071E3" strokeWidth={2.2} strokeDasharray="6 4" />
          <path
            d={`M ${ex.toFixed(1)} ${ey.toFixed(1)} L ${(ex - ux * 11 - uy * 5).toFixed(1)} ${(ey - uy * 11 + ux * 5).toFixed(1)} L ${(ex - ux * 11 + uy * 5).toFixed(1)} ${(ey - uy * 11 - ux * 5).toFixed(1)} Z`}
            fill="#0071E3"
          />
          {bBox && badgeTxt ? (
            <g>
              <rect x={bBox.x} y={bBox.y} width={bBox.w} height={bBox.h} rx={bBox.h / 2} fill="#0071E3" />
              <text
                x={bBox.x + bBox.w / 2}
                y={bBox.y + bBox.h / 2 + (fs - 1) * 0.35}
                textAnchor="middle"
                fontSize={fs - 1}
                fontWeight={700}
                fill="#FFFFFF"
                className="num"
              >
                {badgeTxt}
              </text>
            </g>
          ) : null}
        </g>
      );
    }
  }

  // 기기 포인트 라벨 캡슐 배치 — 2D 근접 시 상하·좌우 자동 분리 오프셋 + 리더 라인 연결 (겹침 0건 보장)
  const placedLabels = projected.map((item, idx) => {
    const { p, pp } = item;
    const valTxt = focus !== null && p.values[focus] !== null ? ` · ${formatValue(p.values[focus]!, axes[focus].unit)}${axes[focus].unit === "점" ? "점" : ""}` : "";
    const text = `${p.label}${valTxt}`;
    const pw = Math.min(w - 24, textWidth(text, fs) + 20);
    const ph = capH;

    // 2개 포인트가 가까우면 위쪽 포인트는 상단·좌우, 아래쪽 포인트는 하단·반대쪽으로 우선 후보 배치
    const other = projected.length === 2 ? projected[1 - idx] : null;
    const goUp = !other || pp.y <= other.pp.y;
    const goRight = !other ? pp.x <= cx : pp.x >= other.pp.x;

    const candidates: Array<[number, number]> = [
      [goRight ? pp.x + r + 12 : pp.x - r - 12 - pw, goUp ? pp.y - ph - 10 : pp.y + 12],
      [goRight ? pp.x - r - 12 - pw : pp.x + r + 12, goUp ? pp.y - ph - 10 : pp.y + 12],
      [pp.x - pw / 2, goUp ? pp.y - ph - 22 : pp.y + 22],
      [pp.x + r + 18, pp.y - ph / 2],
      [pp.x - r - 18 - pw, pp.y - ph / 2],
      [pp.x - pw / 2, goUp ? pp.y - ph - 46 : pp.y + 46],
      [pp.x - pw / 2, goUp ? pp.y + 30 : pp.y - ph - 30],
      [pp.x + r + 26, goUp ? pp.y - ph - 32 : pp.y + 32],
      [pp.x - r - 26 - pw, goUp ? pp.y - ph - 32 : pp.y + 32],
    ];

    let chosen: Box = {
      x: Math.max(8, Math.min(w - pw - 8, candidates[0][0])),
      y: Math.max(topSafe, Math.min(h - ph - 44, candidates[0][1])),
      w: pw,
      h: ph,
    };

    for (const [cx0, cy0] of candidates) {
      const box: Box = {
        x: Math.max(8, Math.min(w - pw - 8, cx0)),
        y: Math.max(topSafe, Math.min(h - ph - 44, cy0)),
        w: pw,
        h: ph,
      };
      const hitsUsed = usedBoxes.some((u) => overlaps(u, box, 5));
      const hitsDot = pointBoxes.some((pb) => overlaps(pb, box, 2));
      if (!hitsUsed && !hitsDot) {
        chosen = box;
        break;
      }
    }

    // 혹시 모든 기본 후보가 겹치면 수직 스캔으로 반드시 빈 공간 확보
    for (let step = 1; step <= 10 && usedBoxes.some((u) => overlaps(u, chosen, 4)); step++) {
      const dir = (goUp ? -1 : 1) * (step % 2 === 1 ? 1 : -1);
      chosen = { ...chosen, y: Math.max(topSafe, Math.min(h - ph - 44, chosen.y + dir * (ph + 8))) };
    }

    usedBoxes.push(chosen);
    // 리더 라인 시작점(캡슐 테두리 최근접점)
    const lx = Math.max(chosen.x, Math.min(chosen.x + chosen.w, pp.x));
    const ly = Math.max(chosen.y, Math.min(chosen.y + chosen.h, pp.y));
    const dist = Math.hypot(lx - pp.x, ly - pp.y);
    return { key: p.key, text, box: chosen, color: p.color, pp, leader: dist > r + 4 ? { x1: pp.x, y1: pp.y, x2: lx, y2: ly } : null };
  });

  const zoomPct = Math.round(c.zoom * 100);
  const activeView = matchView(c.yaw, c.pitch, c.zoom);

  return (
    <div className="stage">
      <svg
        ref={svgRef}
        role="img"
        aria-label={`3D 체급 그래프: ${axes.map((a) => a.label).join(", ")}`}
        className={locked ? "locked" : undefined}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        viewBox={`0 0 ${w} ${h}`}
      >
        {/* 바닥면 음영 */}
        <polygon points={floorPoly} fill="rgba(29,29,31,0.022)" />

        {/* 바닥면 25% / 50% / 75% / 100% 등분 격자 */}
        {gridLines.map((g, i) => {
          const pa = project(g.a);
          const pb = project(g.b);
          return (
            <line
              key={`g${i}`}
              x1={pa.x}
              y1={pa.y}
              x2={pb.x}
              y2={pb.y}
              stroke={g.major ? "rgba(0,0,0,0.12)" : "rgba(0,0,0,0.065)"}
              strokeWidth={1}
            />
          );
        })}

        {/* 바닥 25/50/75/100% 눈금 라벨 */}
        {floorTicks.map((tk) => (
          <g key={tk.label} opacity={0.45} style={{ pointerEvents: "none" }}>
            {tickVisible.has(`x${tk.label}`) ? (
              <text x={tk.xPos.x} y={tk.xPos.y} textAnchor="middle" fontSize={tickFs} fill="#6E6E73" className="num">
                {tk.label}
              </text>
            ) : null}
            {tickVisible.has(`z${tk.label}`) ? (
              <text x={tk.zPos.x} y={tk.zPos.y} textAnchor="middle" fontSize={tickFs} fill="#6E6E73" className="num">
                {tk.label}
              </text>
            ) : null}
          </g>
        ))}

        {/* 큐브 보조 외곽선 (은은한 1px rgba(0,0,0,0.08)) */}
        {auxEdges.map(([i, j]) => (
          <line key={`e${i}${j}`} x1={pc[i].x} y1={pc[i].y} x2={pc[j].x} y2={pc[j].y} stroke="rgba(0,0,0,0.08)" strokeWidth={1} />
        ))}

        {/* X · Y · Z 3대 기준축 + 화살촉 + 축 캡슐 */}
        {axisEls}

        {/* 원점 (0,0,0) 마커 */}
        <circle cx={po.x} cy={po.y} r={4} fill="#1D1D1F" stroke="#FFFFFF" strokeWidth={1.5} />

        {/* 각 기기 포인트 바닥 수직 낙하선(Drop-line) + 바닥 타깃 링 + 바닥 X/Z 보조 투영선 */}
        {projected.map(({ p, pp, floor, projX, projZ }) => (
          <g key={`proj-${p.key}`} style={{ pointerEvents: "none" }}>
            <line x1={floor.x} y1={floor.y} x2={projX.x} y2={projX.y} stroke={p.color} strokeOpacity={0.28} strokeWidth={1.1} strokeDasharray="3 3" />
            <line x1={floor.x} y1={floor.y} x2={projZ.x} y2={projZ.y} stroke={p.color} strokeOpacity={0.28} strokeWidth={1.1} strokeDasharray="3 3" />
            <circle cx={projX.x} cy={projX.y} r={2.5} fill={p.color} opacity={0.55} />
            <circle cx={projZ.x} cy={projZ.y} r={2.5} fill={p.color} opacity={0.55} />
            <line x1={pp.x} y1={pp.y} x2={floor.x} y2={floor.y} stroke={p.color} strokeOpacity={0.52} strokeWidth={1.4} strokeDasharray="4 4" />
            <ellipse cx={floor.x} cy={floor.y} rx={r * 1.15} ry={r * 0.48} fill="none" stroke={p.color} strokeOpacity={0.45} strokeWidth={1.3} />
            <circle cx={floor.x} cy={floor.y} r={2.6} fill={p.color} opacity={0.75} />
          </g>
        ))}

        {/* 1:1 비교 3D 화살표 벡터 + 중앙 합산 배지 */}
        {vecEl}

        {/* 리더 라인 */}
        {placedLabels.map((l) =>
          l.leader ? (
            <line
              key={`ld-${l.key}`}
              x1={l.leader.x1}
              y1={l.leader.y1}
              x2={l.leader.x2}
              y2={l.leader.y2}
              stroke={l.color}
              strokeOpacity={0.45}
              strokeWidth={1.2}
            />
          ) : null,
        )}

        {/* 기기 포인트 (외곽 링 + 솔리드 점) */}
        {projected.map(({ p, pp }) => (
          <g key={`pt-${p.key}`}>
            <circle cx={pp.x} cy={pp.y} r={r + 4.5} fill={p.color} opacity={0.14} />
            <circle cx={pp.x} cy={pp.y} r={r} fill={p.color} stroke="#FFFFFF" strokeWidth={2.5} />
          </g>
        ))}

        {/* 기기 라벨 캡슐 (겹침 0건) */}
        {placedLabels.map((l) => (
          <g key={`lb-${l.key}`} style={{ pointerEvents: "none" }}>
            <rect x={l.box.x} y={l.box.y} width={l.box.w} height={l.box.h} rx={l.box.h / 2} fill={l.color} />
            <text
              x={l.box.x + l.box.w / 2}
              y={l.box.y + l.box.h / 2 + fs * 0.35}
              textAnchor="middle"
              fontSize={fs}
              fontWeight={700}
              fill="#FFFFFF"
            >
              {l.text}
            </text>
          </g>
        ))}
      </svg>
      <div className="g-ctrl" ref={ctrlRef}>
        <div className="view-hud" role="group" aria-label="3D 그래프 축 정면 보기 · 시점 고정">
          {axes.map((ax, i) => (
            <button key={ax.id} type="button" className={focus === i ? "on" : undefined} aria-pressed={focus === i} title={`${ax.label} 축 정면 보기`} onClick={() => snapToAxis(i)}>
              {shortAxisLabel(ax)}
            </button>
          ))}
          <button type="button" className={focus === null && activeView === "3d" ? "on" : undefined} aria-pressed={focus === null && activeView === "3d"} title="기본 입체 시점" onClick={() => goView("3d")}>
            {VIEW_PRESETS["3d"].label}
          </button>
          <button type="button" className={`view-lock${locked ? " on" : ""}`} aria-pressed={locked} onClick={() => setLocked((x) => !x)} title={locked ? "시점 고정 해제" : "드래그로 회전되지 않게 시점 고정"}>
            <svg viewBox="0 0 12 12" aria-hidden>
              <rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.4" fill="currentColor" />
              <path d={locked ? "M3.9 5.2V3.9a2.1 2.1 0 0 1 4.2 0v1.3" : "M3.9 5.2V3.9a2.1 2.1 0 0 1 4.1-.7"} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            고정
          </button>
        </div>
        <div className="zoom-hud" role="group" aria-label="3D 그래프 확대·초기화 컨트롤">
          <button type="button" onClick={() => stepZoom(-0.2)} disabled={c.zoom <= MIN_ZOOM + 0.01} aria-label="축소">
            −
          </button>
          <span className="zoom-val num">{zoomPct}%</span>
          <button type="button" onClick={() => stepZoom(0.2)} disabled={c.zoom >= MAX_ZOOM - 0.01} aria-label="확대">
            +
          </button>
          <button type="button" className="zoom-reset" onClick={resetView}>
            초기화
          </button>
        </div>
      </div>

      <div className="hint">드래그로 회전 · 휠로 확대 · 축·수치를 누르면 해당 축으로 맞춥니다</div>
    </div>
  );
}
