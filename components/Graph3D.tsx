"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Axis } from "@/lib/derive";
import { formatValue } from "@/lib/derive";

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
  /** 비교 시 A→B 벡터 */
  vector?: boolean;
  hud?: React.ReactNode;
}

type V3 = [number, number, number];

const AXIS_DIR: V3[] = [
  [1, 0, 0],
  [0, 0, 1],
  [0, 1, 0],
];
// 축 i 를 화면에서 가장 잘 보이게 하는 카메라 각도 (yaw, pitch)
const FOCUS: Array<[number, number]> = [
  [-0.05, 0.18],
  [-Math.PI / 2 + 0.05, 0.18],
  [-0.62, 1.05],
];
// 원점(세 축이 만나는 모서리)을 뒤쪽에 두고 두 바닥 축이 앞으로 뻗어 나오게 본다
const HOME: [number, number] = [-2.2, 0.4];

function rotate([x, y, z]: V3, yaw: number, pitch: number): V3 {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;
  return [x1, y2, z2];
}

/** 축 좌표(0..1) → 월드 (-0.5..0.5). 축0=x, 축1=z(깊이), 축2=y(위) */
function world(c: Array<number | null>): V3 {
  const a = c[0] ?? 0, b = c[1] ?? 0, h = c[2] ?? 0;
  return [a - 0.5, h - 0.5, b - 0.5];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

interface Box { x: number; y: number; w: number; h: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export default function Graph3D({ axes, points, vector, hud }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 480 });
  const cam = useRef({ yaw: HOME[0], pitch: HOME[1], zoom: 1, vy: 0, vp: 0 });
  const target = useRef<{ yaw: number; pitch: number } | null>(null);
  const [, setTick] = useState(0);
  const [focus, setFocus] = useState<number | null>(null);
  const raf = useRef<number | null>(null);
  const drag = useRef<{ x: number; y: number; t: number; id: number } | null>(null);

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
        c.pitch = lerp(c.pitch, t.pitch, 0.14);
        if (Math.abs(c.yaw - t.yaw) < 0.001 && Math.abs(c.pitch - t.pitch) < 0.001) target.current = null;
        else active = true;
      } else if (!drag.current && (Math.abs(c.vy) > 0.0004 || Math.abs(c.vp) > 0.0004)) {
        c.yaw += c.vy;
        c.pitch = Math.max(-1.45, Math.min(1.45, c.pitch + c.vp));
        c.vy *= 0.92;
        c.vp *= 0.92;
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
      raf.current = null; // 다시 마운트되면(StrictMode 등) 애니메이션 루프를 새로 시작할 수 있게
    },
    [],
  );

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
      setSize({ w: Math.max(200, r.width), h: Math.max(200, r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 휠 줌 (passive: false 로 페이지 스크롤 방지)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const c = cam.current;
      c.zoom = Math.max(0.6, Math.min(2.4, c.zoom * Math.exp(-e.deltaY * 0.0015)));
      setTick((n) => n + 1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest(".axis-hit")) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    target.current = null;
    cam.current.vy = 0;
    cam.current.vp = 0;
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    const c = cam.current;
    c.yaw += dx * 0.008;
    c.pitch = Math.max(-1.45, Math.min(1.45, c.pitch + dy * 0.008));
    const dt = Math.max(1, performance.now() - d.t);
    c.vy = (dx * 0.008 * 16) / dt;
    c.vp = (dy * 0.008 * 16) / dt;
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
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
      target.current = { yaw: FOCUS[i][0], pitch: FOCUS[i][1] };
    }
    cam.current.vy = 0;
    cam.current.vp = 0;
    kick();
  };

  // ── 투영 ──
  const { w, h } = size;
  const c = cam.current;
  const scale = Math.min(w, h) * (w < 520 ? 0.5 : 0.62) * c.zoom;
  const cx = w / 2, cy = h / 2 + h * 0.04;
  const project = (p: V3) => {
    const [x, y, z] = rotate(p, c.yaw, c.pitch);
    const persp = 3.2 / (3.2 + z);
    return { x: cx + x * scale * persp, y: cy - y * scale * persp, z };
  };

  // 현재 프레임의 점 좌표
  const mt = morph.current ? ease(Math.min(1, (performance.now() - morph.current.start) / 380)) : 1;
  const cur = new Map<string, Array<number | null>>();
  for (const p of points) {
    const prev = from.current.get(p.key);
    const next = p.coords;
    cur.set(p.key, prev && mt < 1 ? next.map((v, i) => lerp(prev[i] ?? 0, v ?? 0, mt)) : next);
  }
  shown.current = cur;

  // 큐브 모서리
  const corners: V3[] = [];
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) corners.push([x, y, z]);
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
    const d = corners[i].reduce((s, v, k) => s + (v !== corners[j][k] ? 1 : 0), 0);
    if (d === 1) edges.push([i, j]);
  }
  const pc = corners.map(project);
  const origin: V3 = [-0.5, -0.5, -0.5];
  const po = project(origin);

  // 바닥 격자
  const grid: Array<[V3, V3]> = [];
  for (let t = 0.25; t < 1; t += 0.25) {
    grid.push([[-0.5 + t, -0.5, -0.5], [-0.5 + t, -0.5, 0.5]]);
    grid.push([[-0.5, -0.5, -0.5 + t], [0.5, -0.5, -0.5 + t]]);
  }

  const used: Box[] = [];
  const place = (x: number, y: number, text: string, anchor: "start" | "middle" | "end", fs: number) => {
    // 한글·한자는 거의 정사각형 글리프라 폭을 따로 잡는다
    const tw = [...text].reduce((sum, ch) => sum + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af\u4e00-\u9fff]/.test(ch) ? fs * 1.0 : fs * 0.6), 0) + 8;
    const bx = anchor === "start" ? x : anchor === "end" ? x - tw : x - tw / 2;
    let box: Box = { x: bx, y: y - fs, w: tw, h: fs + 6 };
    for (let k = 0; k < 12 && used.some((u) => overlap(u, box)); k++) {
      box = { ...box, y: box.y + (k % 2 === 0 ? 1 : -1) * (k + 1) * (fs + 2) };
    }
    box.y = Math.max(4, Math.min(h - box.h - 4, box.y));
    box.x = Math.max(4, Math.min(w - box.w - 4, box.x));
    used.push(box);
    return { x: anchor === "start" ? box.x : anchor === "end" ? box.x + box.w : box.x + box.w / 2, y: box.y + fs };
  };

  const fs = Math.max(11, Math.min(22, w / 60));
  const axisEls = axes.map((ax, i) => {
    const end: V3 = [origin[0] + AXIS_DIR[i][0], origin[1] + AXIS_DIR[i][1], origin[2] + AXIS_DIR[i][2]];
    const pe = project(end);
    const ext = project([origin[0] + AXIS_DIR[i][0] * 1.12, origin[1] + AXIS_DIR[i][1] * 1.12, origin[2] + AXIS_DIR[i][2] * 1.12]);
    const dim = focus !== null && focus !== i;
    const anchor = ext.x < cx - 10 ? "end" : ext.x > cx + 10 ? "start" : "middle";
    const lp = place(ext.x, ext.y, ax.label, anchor, fs);
    return (
      <g key={ax.id} opacity={dim ? 0.3 : 1} style={{ transition: "opacity 240ms" }}>
        <line x1={po.x} y1={po.y} x2={pe.x} y2={pe.y} stroke={focus === i ? "#0071E3" : "#1D1D1F"} strokeWidth={focus === i ? 2.5 : 1.5} />
        <g className="axis-hit" role="button" tabIndex={0} aria-label={`${ax.label} 축 보기`} onClick={() => focusAxis(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), focusAxis(i))}>
          <line x1={po.x} y1={po.y} x2={pe.x} y2={pe.y} stroke="transparent" strokeWidth={18} />
          <text x={lp.x} y={lp.y} textAnchor={anchor} fontSize={fs} fontWeight={700} fill={focus === i ? "#0071E3" : "#1D1D1F"}>
            {ax.label}
          </text>
        </g>
      </g>
    );
  });

  const projected = points
    .map((p) => {
      const co = cur.get(p.key) ?? p.coords;
      const wp = world(co);
      const pp = project(wp);
      const floor = project([wp[0], -0.5, wp[2]]);
      return { p, pp, floor, wp };
    })
    .sort((a, b) => b.pp.z - a.pp.z);

  const r = Math.max(6, Math.min(14, w / 70));
  const vecEl =
    vector && projected.length === 2
      ? (() => {
          const a = projected.find((x) => x.p.key === "a");
          const b = projected.find((x) => x.p.key === "b");
          if (!a || !b) return null;
          const dx = b.pp.x - a.pp.x, dy = b.pp.y - a.pp.y;
          const len = Math.hypot(dx, dy);
          if (len < r * 2.5) return null;
          const ux = dx / len, uy = dy / len;
          const ex = b.pp.x - ux * (r + 4), ey = b.pp.y - uy * (r + 4);
          return (
            <g>
              <line x1={a.pp.x + ux * (r + 2)} y1={a.pp.y + uy * (r + 2)} x2={ex} y2={ey} stroke="#0071E3" strokeWidth={2} strokeDasharray="6 5" />
              <path d={`M ${ex} ${ey} L ${ex - ux * 10 - uy * 5} ${ey - uy * 10 + ux * 5} L ${ex - ux * 10 + uy * 5} ${ey - uy * 10 - ux * 5} Z`} fill="#0071E3" />
            </g>
          );
        })()
      : null;

  const labels = projected.map(({ p, pp }) => {
    const valTxt = focus !== null && p.values[focus] !== null ? ` · ${formatValue(p.values[focus]!, axes[focus].unit)}${axes[focus].unit === "점" ? "점" : ""}` : "";
    const text = `${p.label}${valTxt}`;
    const lp = place(pp.x + r + 6, pp.y - r - 2, text, "start", fs);
    return { key: p.key, text, lp, color: p.color, pp };
  });

  return (
    <div className="stage">
      <svg
        ref={svgRef}
        role="img"
        aria-label={`3D 그래프: ${axes.map((a) => a.label).join(", ")}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        viewBox={`0 0 ${w} ${h}`}
      >
        {grid.map(([a, b], i) => {
          const pa = project(a), pb = project(b);
          return <line key={`g${i}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="#E5E5EA" strokeWidth={1} />;
        })}
        {edges.map(([i, j]) => (
          <line key={`e${i}${j}`} x1={pc[i].x} y1={pc[i].y} x2={pc[j].x} y2={pc[j].y} stroke="#D2D2D7" strokeWidth={1} />
        ))}
        {axisEls}
        {projected.map(({ p, pp, floor }) => (
          <g key={p.key}>
            <line x1={pp.x} y1={pp.y} x2={floor.x} y2={floor.y} stroke={p.color} strokeOpacity={0.35} strokeDasharray="3 4" />
            <ellipse cx={floor.x} cy={floor.y} rx={r * 0.8} ry={r * 0.3} fill={p.color} opacity={0.15} />
          </g>
        ))}
        {vecEl}
        {projected.map(({ p, pp }) => (
          <circle key={`c${p.key}`} cx={pp.x} cy={pp.y} r={r} fill={p.color} stroke="#fff" strokeWidth={2.5} />
        ))}
        {labels.map((l) => (
          <text key={`t${l.key}`} x={l.lp.x} y={l.lp.y} fontSize={fs} fontWeight={700} fill={l.color} paintOrder="stroke" stroke="#F5F5F7" strokeWidth={4} strokeLinejoin="round">
            {l.text}
          </text>
        ))}
      </svg>
      {hud ? <div className="hud">{hud}</div> : null}
      <div className="hint">드래그로 회전 · 휠로 확대 · 축 이름을 누르면 그 축으로 맞춥니다</div>
    </div>
  );
}
