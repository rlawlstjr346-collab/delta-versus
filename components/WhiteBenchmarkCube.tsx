"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildConstellationScene,
  CAMERA_PRESETS,
  clamp,
  clampPitch,
  easeTactileOut,
  INITIAL_CAMERA,
  makeShortDeviceLabel,
  profileToConstellationPeer,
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
import type { AnalyzeResult, ConstellationPeer, DeviceProfile, SpecItem } from "@/lib/types";
import { RichGlossaryText } from "./TermTooltip";

interface WhiteBenchmarkCubeProps {
  result: AnalyzeResult;
  effectiveProfileA: DeviceProfile;
  effectiveProfileB: DeviceProfile | null;
  onCompareWithPeer: (peerName: string) => void;
  onSelectPeerSingle: (peerName: string) => void;
}

interface HitNode {
  sx: number;
  sy: number;
  r: number;
  node: PlottedConstellationNode;
}

interface HoverInfo {
  node: PlottedConstellationNode;
  sx: number;
  sy: number;
}

const DRAG_THRESHOLD_PX = 5;
const CLICK_MAX_MS = 300;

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

const AXIS_SITE_LABELS: Record<string, { label: string; site: string }> = {
  geekbench6_single: { label: "Geekbench 6", site: "Geekbench DB" },
  geekbench6_multi: { label: "Geekbench 6 멀티", site: "Geekbench DB" },
  cinebench_r23_multi: { label: "Cinebench R23", site: "Maxon / Lab" },
  cinebench_r23_single: { label: "Cinebench R23 싱글", site: "Maxon / Lab" },
  cinebench_2024_multi: { label: "Cinebench 2024", site: "Maxon / Lab" },
  geekbench6_gpu: { label: "GPU Compute", site: "Geekbench / Metal" },
  threemark_timespy: { label: "3DMark Time Spy", site: "UL 3DMark" },
  threemark_wle: { label: "3DMark WLE", site: "UL 3DMark" },
  brightness_nits: { label: "화면 밝기 (nits)", site: "RTINGS / Lab" },
  battery_hours: { label: "배터리 (시간)", site: "GSMArena / Lab" },
  weight_g: { label: "가벼움 (g)", site: "공식 제원" },
  ram_gb: { label: "메모리 (RAM)", site: "공식 제원" },
  storage_gb: { label: "저장공간", site: "공식 제원" },
  vram_gb: { label: "VRAM (GB)", site: "공식 제원" },
  mem_bandwidth_gbs: { label: "메모리 대역폭", site: "공식 제원" },
  power_load_w: { label: "절전 효율 (W)", site: "실측 전력" },
  mic_count: { label: "마이크 개수", site: "공식 제원" },
  sensor_area_mm2: { label: "센서 크기", site: "광학 제원" },
  aperture_f: { label: "조리개 밝기", site: "광학 제원" },
  battery_shots: { label: "촬영 매수", site: "CIPA 기준" },
};

function getAxisPillText(tag: "X" | "Y" | "Z", key: string, fallbackShort: string): string {
  const mapped = AXIS_SITE_LABELS[key];
  return `${tag} · ${mapped ? mapped.label : fallbackShort}`;
}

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

function findSpecItem(profile: DeviceProfile | null, key: string): SpecItem | null {
  if (!profile) return null;
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.key === key) return item;
    }
  }
  return null;
}

function formatSummaryNumber(item: SpecItem | null): string {
  if (!item) return "—";
  if (item.rawNumber !== null && Number.isFinite(item.rawNumber)) {
    const unit = item.unit ?? "";
    if (unit === "g" && item.rawNumber >= 1000) {
      return `${(item.rawNumber / 1000).toFixed(2).replace(/\.?0+$/, "")}kg`;
    }
    const n =
      Math.abs(item.rawNumber) >= 1000
        ? Math.round(item.rawNumber).toLocaleString("ko-KR")
        : Number.isInteger(item.rawNumber)
        ? String(item.rawNumber)
        : item.rawNumber.toFixed(1).replace(/\.0$/, "");
    if (unit === "pts") return `${n}점`;
    if (unit === "시간" || unit === "nits" || unit === "GB/s") return `${n} ${unit}`;
    return `${n}${unit}`;
  }
  return item.value ? item.value.replace(/\s*\([^)]*\)/g, "").slice(0, 22) : "—";
}

function getPeerAxisDisplay(peer: ConstellationPeer, key: string): string {
  const disp = peer.metricDisplay[key];
  if (disp) return disp.replace(/\s*\([^)]*\)/g, "");
  const raw = peer.metrics[key];
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw >= 1000 ? Math.round(raw).toLocaleString("ko-KR") : String(raw);
  }
  return "—";
}

interface SummaryScoreRow {
  key: string;
  label: string;
  site: string;
  valA: string;
  valB: string | null;
  deltaBadge: string | null;
  sourceUrl: string | null;
}

function buildSourceSummaryRows(
  profileA: DeviceProfile,
  profileB: DeviceProfile | null
): SummaryScoreRow[] {
  const candidates: Array<{ key: string; label: string; defaultSite: string }> = [
    { key: "geekbench6_single", label: "Geekbench 6 싱글", defaultSite: "Geekbench DB" },
    { key: "geekbench6_multi", label: "Geekbench 6 멀티", defaultSite: "Geekbench DB" },
    { key: "cinebench_r23_multi", label: "Cinebench R23 멀티", defaultSite: "Maxon / Notebookcheck" },
    { key: "cinebench_2024_multi", label: "Cinebench 2024 멀티", defaultSite: "Maxon / Notebookcheck" },
    { key: "threemark_timespy", label: "3DMark Time Spy", defaultSite: "UL 3DMark" },
    { key: "threemark_wle", label: "3DMark Wild Life", defaultSite: "UL 3DMark" },
    { key: "geekbench6_gpu", label: "Geekbench 6 GPU", defaultSite: "Geekbench / Metal" },
    { key: "vram_gb", label: "그래픽 메모리 (VRAM)", defaultSite: "공식 제원" },
    { key: "sensor_area_mm2", label: "이미지 센서 크기", defaultSite: "공식 제원" },
    { key: "mic_count", label: "소음 차단 마이크", defaultSite: "공식 제원" },
    { key: "ram_gb", label: "메모리 (RAM)", defaultSite: "공식 제원" },
    { key: "brightness_nits", label: "화면 밝기", defaultSite: "RTINGS / Lab" },
    { key: "battery_hours", label: "실사용 배터리", defaultSite: "GSMArena / Lab" },
    { key: "weight_g", label: "본체 무게", defaultSite: "공식 제원" },
  ];

  const rows: SummaryScoreRow[] = [];
  for (const c of candidates) {
    const itemA = findSpecItem(profileA, c.key);
    const itemB = findSpecItem(profileB, c.key);
    if (!itemA && !itemB) continue;
    if (itemA?.rawNumber === null && itemB?.rawNumber === null) continue;

    let deltaBadge: string | null = null;
    if (profileB && itemA?.rawNumber && itemB?.rawNumber) {
      const a = itemA.rawNumber;
      const b = itemB.rawNumber;
      if (c.key === "weight_g") {
        const diff = b - a;
        if (Math.abs(diff) >= 5) {
          deltaBadge = diff < 0 ? `${Math.round(diff)}g` : `+${Math.round(diff)}g`;
        }
      } else if (c.key === "brightness_nits") {
        const diff = Math.round(b - a);
        if (Math.abs(diff) >= 15) deltaBadge = diff > 0 ? `+${diff}` : `${diff}`;
      } else if (c.key === "battery_hours") {
        const diff = Number((b - a).toFixed(1));
        if (Math.abs(diff) >= 0.3) deltaBadge = diff > 0 ? `+${diff}h` : `${diff}h`;
      } else if (a > 0 && b > 0) {
        const ratio = b / a;
        if (ratio >= 1.15) deltaBadge = `${ratio.toFixed(1).replace(/\.0$/, "")}배`;
        else if (ratio <= 0.85) deltaBadge = `${ratio.toFixed(2)}×`;
      }
    }

    const srcName = itemB?.sourceName ?? itemA?.sourceName ?? c.defaultSite;
    const srcUrl = itemB?.sourceUrl ?? itemA?.sourceUrl ?? null;

    rows.push({
      key: c.key,
      label: c.label,
      site: srcName,
      valA: formatSummaryNumber(itemA),
      valB: profileB ? formatSummaryNumber(itemB) : null,
      deltaBadge,
      sourceUrl: srcUrl,
    });
    if (rows.length >= 7) break;
  }

  return rows;
}

export function WhiteBenchmarkCube({
  result,
  effectiveProfileA,
  effectiveProfileB,
  onCompareWithPeer,
  onSelectPeerSingle,
}: WhiteBenchmarkCubeProps) {
  const isCompare = result.mode === "compare" && effectiveProfileB !== null;

  const primaryPeer = useMemo(() => profileToConstellationPeer(effectiveProfileA), [effectiveProfileA]);
  const secondaryPeer = useMemo(
    () => (effectiveProfileB ? profileToConstellationPeer(effectiveProfileB) : null),
    [effectiveProfileB]
  );
  const peers = useMemo(() => (result.peers ?? []).slice(0, 14), [result.peers]);

  const activePeers = useMemo(
    () => [primaryPeer, secondaryPeer].filter((p): p is ConstellationPeer => p !== null),
    [primaryPeer, secondaryPeer]
  );

  const presetResolution = useMemo(
    () => resolveAxisPresetsForDevices(activePeers, peers),
    [activePeers, peers]
  );

  const identityKey = `${result.mode}:${primaryPeer.name}:${secondaryPeer?.name ?? ""}`;
  const [axisMode, setAxisMode] = useState<AxisModeId>(presetResolution.defaultMode);
  const [hovered, setHovered] = useState<HoverInfo | null>(null);
  const [selectedPeer, setSelectedPeer] = useState<PlottedConstellationNode | null>(null);
  const [isAngleModified, setIsAngleModified] = useState(false);

  const activeAxes: AxisTriplet = useMemo(
    () => (axisMode === "compute" ? presetResolution.compute : presetResolution.physical),
    [axisMode, presetResolution]
  );

  const scene = useMemo(
    () =>
      buildConstellationScene(
        isCompare ? "compare" : "single",
        primaryPeer,
        secondaryPeer,
        peers,
        activeAxes
      ),
    [isCompare, primaryPeer, secondaryPeer, peers, activeAxes]
  );

  const summaryRows = useMemo(
    () => buildSourceSummaryRows(effectiveProfileA, effectiveProfileB),
    [effectiveProfileA, effectiveProfileB]
  );

  // Canvas & 60fps zero-re-render animation refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 680, h: 460 });
  const camRef = useRef<CameraState>({ ...INITIAL_CAMERA });
  const isAngleModifiedRef = useRef(false);
  const sceneRef = useRef(scene);
  const hoveredIdRef = useRef<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const hitNodesRef = useRef<HitNode[]>([]);
  const rafRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const renderedPosRef = useRef<Map<string, Vec3>>(new Map());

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

  const morphRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    fromMap: Map<string, Vec3>;
  }>({ active: false, startTime: 0, duration: 360, fromMap: new Map() });

  const dragRef = useRef({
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

  const scheduleLoopRef = useRef<() => void>(() => {});

  // 0.95s landing sweep on new device/pair -> full rAF sleep
  const lastIdRef = useRef("");
  useEffect(() => {
    if (lastIdRef.current !== identityKey) {
      lastIdRef.current = identityKey;
      setAxisMode(presetResolution.defaultMode);
      setHovered(null);
      setSelectedPeer(null);
      selectedIdRef.current = null;

      const target = CAMERA_PRESETS.iso3d;
      if (prefersReducedMotion()) {
        camRef.current = { ...INITIAL_CAMERA };
        camAnimRef.current = null;
      } else {
        const startYaw = target.yaw - 0.26;
        const startPitch = clampPitch(target.pitch + 0.07);
        camRef.current = {
          yaw: startYaw,
          pitch: startPitch,
          velYaw: 0,
          velPitch: 0,
          zoom: 0.97,
          dragging: false,
        };
        camAnimRef.current = {
          active: true,
          startTime: performance.now(),
          duration: 950,
          useExpo: true,
          fromYaw: startYaw,
          fromPitch: startPitch,
          fromZoom: 0.97,
          toYaw: target.yaw,
          toPitch: target.pitch,
          toZoom: 1,
        };
      }
      isAngleModifiedRef.current = false;
      setIsAngleModified(false);
      scheduleLoopRef.current();
    }
  }, [identityKey, presetResolution.defaultMode, prefersReducedMotion]);

  // Smooth 360ms node morph on axis mode change
  const prevSigRef = useRef("");
  useEffect(() => {
    const sig = `${scene.axisX.key}|${scene.axisY.key}|${scene.axisZ.key}|${scene.nodes
      .map((n) => `${n.peer.id}:${n.role}:${n.pos.x.toFixed(2)},${n.pos.y.toFixed(2)},${n.pos.z.toFixed(2)}`)
      .join(";")}`;
    sceneRef.current = scene;

    if (prevSigRef.current && prevSigRef.current !== sig && !prefersReducedMotion()) {
      const fromMap = new Map<string, Vec3>();
      for (const n of scene.nodes) {
        const prev = renderedPosRef.current.get(n.peer.id);
        fromMap.set(n.peer.id, prev ? { ...prev } : { x: 0, y: 0, z: 0 });
      }
      morphRef.current = { active: true, startTime: performance.now(), duration: 360, fromMap };
    } else {
      morphRef.current.active = false;
      const map = new Map<string, Vec3>();
      for (const n of scene.nodes) map.set(n.peer.id, { ...n.pos });
      renderedPosRef.current = map;
    }
    prevSigRef.current = sig;
    scheduleLoopRef.current();
  }, [scene, prefersReducedMotion]);

  useEffect(() => {
    selectedIdRef.current = selectedPeer?.peer.id ?? null;
    scheduleLoopRef.current();
  }, [selectedPeer]);

  const drawFrame = useCallback(
    (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;

      const dt =
        lastFrameTimeRef.current > 0 ? Math.min((now - lastFrameTimeRef.current) / 1000, 0.05) : 1 / 60;
      lastFrameTimeRef.current = now;

      const cam = camRef.current;
      let keepRunning = false;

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
      // Clean cool-white backdrop
      ctx.fillStyle = "#F8FAFC";
      ctx.fillRect(0, 0, w, h);

      const fontScale = clamp(Math.min(w, h) / 520, 0.85, 1.38);
      const sansFont = (px: number, weight = 600) =>
        `${weight} ${Math.round(px * fontScale)}px "Pretendard Variable", Pretendard, -apple-system, sans-serif`;

      // 1. Subtle floor surface fill (y = -1)
      const f1 = projectPoint({ x: -1, y: -1, z: -1 }, cam, w, h);
      const f2 = projectPoint({ x: 1, y: -1, z: -1 }, cam, w, h);
      const f3 = projectPoint({ x: 1, y: -1, z: 1 }, cam, w, h);
      const f4 = projectPoint({ x: -1, y: -1, z: 1 }, cam, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(f1.sx, f1.sy);
      ctx.lineTo(f2.sx, f2.sy);
      ctx.lineTo(f3.sx, f3.sy);
      ctx.lineTo(f4.sx, f4.sy);
      ctx.closePath();
      ctx.fillStyle = "rgba(226, 232, 240, 0.34)";
      ctx.fill();
      ctx.restore();

      // 2. Crisp #CBD5E1 1px precision grid lines on floor & back walls
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#CBD5E1";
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

      // 3. Cube wireframe + crisp primary X/Y/Z axis rails
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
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

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#475569";
      ctx.beginPath();
      ctx.moveTo(originP.sx, originP.sy);
      ctx.lineTo(xEnd.sx, xEnd.sy);
      ctx.moveTo(originP.sx, originP.sy);
      ctx.lineTo(yEnd.sx, yEnd.sy);
      ctx.moveTo(originP.sx, originP.sy);
      ctx.lineTo(zEnd.sx, zEnd.sy);
      ctx.stroke();
      ctx.restore();

      // 4. Axis Endpoint Badges (placed first for collision avoidance)
      type Box = { x1: number; y1: number; x2: number; y2: number };
      const hardBoxes: Box[] = [];
      const placedBoxes: Box[] = [];
      const overlapsList = (list: Box[], x1: number, y1: number, x2: number, y2: number, pad = 4) =>
        list.some((b) => !(x2 < b.x1 - pad || x1 > b.x2 + pad || y2 < b.y1 - 3 || y1 > b.y2 + 3));

      const axisSpecs: Array<{ tag: "X" | "Y" | "Z"; pos: Vec3; domain: typeof currentScene.axisX }> = [
        { tag: "X", pos: { x: 1.18, y: -1.04, z: -1.02 }, domain: currentScene.axisX },
        { tag: "Y", pos: { x: -1.04, y: 1.2, z: -1.02 }, domain: currentScene.axisY },
        { tag: "Z", pos: { x: -1.04, y: -1.04, z: 1.18 }, domain: currentScene.axisZ },
      ];

      ctx.save();
      ctx.font = sansFont(10.5, 700);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (const ax of axisSpecs) {
        const p = projectPoint(ax.pos, cam, w, h);
        const label = getAxisPillText(ax.tag, ax.domain.key, ax.domain.def.shortLabel);
        const tw = ctx.measureText(label).width;
        const pillW = tw + 18 * fontScale;
        const pillH = 24 * fontScale;
        const sx = clamp(p.sx, pillW / 2 + 12, Math.max(pillW / 2 + 12, w - pillW / 2 - 12));
        const sy = clamp(p.sy, pillH / 2 + 14, Math.max(pillH / 2 + 14, h - pillH / 2 - 14));

        drawRoundedRect(ctx, sx - pillW / 2, sy - pillH / 2, pillW, pillH, 999);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
        ctx.stroke();

        ctx.fillStyle = "#1E293B";
        ctx.fillText(label, sx, sy + 0.5);

        const b = { x1: sx - pillW / 2, y1: sy - pillH / 2, x2: sx + pillW / 2, y2: sy + pillH / 2 };
        hardBoxes.push(b);
        placedBoxes.push(b);
      }
      ctx.restore();

      // 5. Interpolate & project all nodes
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

      // 6. Active device floor drop-lines
      for (const entry of projectedList.filter((e) => e.node.role !== "peer")) {
        const { curPos, projected, node } = entry;
        const floorP = projectPoint({ x: curPos.x, y: -1, z: curPos.z }, cam, w, h);
        const isBlue = node.role === "compareB";
        ctx.save();
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = isBlue ? "rgba(37, 99, 235, 0.52)" : "rgba(17, 17, 17, 0.36)";
        ctx.beginPath();
        ctx.moveTo(projected.sx, projected.sy);
        ctx.lineTo(floorP.sx, floorP.sy);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(floorP.sx, floorP.sy, 2.8 * fontScale, 0, Math.PI * 2);
        ctx.fillStyle = isBlue ? "#2563EB" : "#111111";
        ctx.fill();
        ctx.restore();
      }

      // 7. A -> B 3D Directional Vector Arrow (Cobalt Blue)
      const nodeA = projectedList.find((e) => e.node.role === "compareA");
      const nodeB = projectedList.find((e) => e.node.role === "compareB");
      if (nodeA && nodeB) {
        const ax = nodeA.projected.sx;
        const ay = nodeA.projected.sy;
        const bx = nodeB.projected.sx;
        const by = nodeB.projected.sy;
        const dx = bx - ax;
        const dy = by - ay;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) {
          const ux = dx / dist;
          const uy = dy / dist;
          const startX = ax + ux * 10 * fontScale;
          const startY = ay + uy * 10 * fontScale;
          const endX = bx - ux * 11 * fontScale;
          const endY = by - uy * 11 * fontScale;

          ctx.save();
          ctx.lineWidth = 2.2 * fontScale;
          ctx.lineCap = "round";
          ctx.strokeStyle = "#2563EB";
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.lineTo(endX, endY);
          ctx.stroke();

          const headLen = 9 * fontScale;
          const angle = Math.atan2(dy, dx);
          ctx.fillStyle = "#2563EB";
          ctx.beginPath();
          ctx.moveTo(endX + ux * 2, endY + uy * 2);
          ctx.lineTo(
            endX - headLen * Math.cos(angle - Math.PI / 7),
            endY - headLen * Math.sin(angle - Math.PI / 7)
          );
          ctx.lineTo(
            endX - headLen * Math.cos(angle + Math.PI / 7),
            endY - headLen * Math.sin(angle + Math.PI / 7)
          );
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // 8. Painter's Z-Sort Nodes
      const sorted = sortNodesByDepth(projectedList);
      const newHitNodes: HitNode[] = [];

      for (const item of sorted) {
        const { node, projected } = item;
        const df = clamp((projected.depth + 1.4) / 2.8, 0, 1);
        const isHovered = hoveredIdRef.current === node.peer.id;
        const isSelected = selectedIdRef.current === node.peer.id;

        if (node.role === "peer") {
          const r = (3.8 + df * 2.2) * fontScale * (isHovered || isSelected ? 1.38 : 1);
          ctx.save();
          if (isSelected || isHovered) {
            ctx.beginPath();
            ctx.arc(projected.sx, projected.sy, r + 4 * fontScale, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(37, 99, 235, 0.14)";
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, r, 0, Math.PI * 2);
          ctx.fillStyle = isSelected ? "#1D4ED8" : isHovered ? "#334155" : `rgba(148, 163, 184, ${(0.55 + df * 0.35).toFixed(2)})`;
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = "#FFFFFF";
          ctx.stroke();
          ctx.restore();

          newHitNodes.push({ sx: projected.sx, sy: projected.sy, r: Math.max(14, r + 7), node });
        } else {
          const isBlue = node.role === "compareB";
          const r = 6.8 * projected.scale * fontScale;
          ctx.save();
          // Outer soft halo
          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, r + 5 * fontScale, 0, Math.PI * 2);
          ctx.fillStyle = isBlue ? "rgba(37, 99, 235, 0.16)" : "rgba(17, 17, 17, 0.12)";
          ctx.fill();

          // Crisp core dot
          ctx.beginPath();
          ctx.arc(projected.sx, projected.sy, r, 0, Math.PI * 2);
          ctx.fillStyle = isBlue ? "#2563EB" : "#111111";
          ctx.fill();
          ctx.lineWidth = 2 * fontScale;
          ctx.strokeStyle = "#FFFFFF";
          ctx.stroke();
          ctx.restore();

          newHitNodes.push({ sx: projected.sx, sy: projected.sy, r: Math.max(18, r + 9), node });
          placedBoxes.push({
            x1: projected.sx - r - 3,
            y1: projected.sy - r - 3,
            x2: projected.sx + r + 3,
            y2: projected.sy + r + 3,
          });
        }
      }
      hitNodesRef.current = newHitNodes;

      // 9. Collision-Free Labels for Active A/B + Delta Capsule + Landmark Peers
      const placePill = (
        anchorX: number,
        anchorY: number,
        text: string,
        bg: string,
        fg: string,
        border: string,
        isHard: boolean
      ) => {
        ctx.save();
        ctx.font = sansFont(11, 700);
        const tw = ctx.measureText(text).width;
        const pw = tw + 16 * fontScale;
        const ph = 22 * fontScale;

        const offsets: Array<[number, number]> = [
          [0, -22 * fontScale],
          [pw / 2 + 12, 0],
          [-pw / 2 - 12, 0],
          [0, 24 * fontScale],
          [pw / 2 + 10, -18 * fontScale],
          [-pw / 2 - 10, -18 * fontScale],
        ];

        let chosenX = clamp(anchorX, pw / 2 + 10, w - pw / 2 - 10);
        let chosenY = clamp(anchorY - 22 * fontScale, ph / 2 + 38, h - ph / 2 - 10);
        let foundClean = false;

        for (const [ox, oy] of offsets) {
          const cx = clamp(anchorX + ox, pw / 2 + 10, w - pw / 2 - 10);
          const cy = clamp(anchorY + oy, ph / 2 + 38, h - ph / 2 - 10);
          const bx1 = cx - pw / 2;
          const by1 = cy - ph / 2;
          const bx2 = cx + pw / 2;
          const by2 = cy + ph / 2;
          if (!overlapsList(hardBoxes, bx1, by1, bx2, by2, 5)) {
            chosenX = cx;
            chosenY = cy;
            foundClean = true;
            break;
          }
        }

        if (!isHard && !foundClean) {
          ctx.restore();
          return;
        }

        drawRoundedRect(ctx, chosenX - pw / 2, chosenY - ph / 2, pw, ph, 999);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = border;
        ctx.stroke();

        ctx.fillStyle = fg;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, chosenX, chosenY + 0.5);
        ctx.restore();

        const box = {
          x1: chosenX - pw / 2,
          y1: chosenY - ph / 2,
          x2: chosenX + pw / 2,
          y2: chosenY + ph / 2,
        };
        if (isHard) hardBoxes.push(box);
        placedBoxes.push(box);
      };

      // Active device labels first
      if (nodeB) {
        placePill(
          nodeB.projected.sx,
          nodeB.projected.sy,
          `B · ${nodeB.node.peer.shortLabel}`,
          "#2563EB",
          "#FFFFFF",
          "#1D4ED8",
          true
        );
      }
      if (nodeA) {
        placePill(
          nodeA.projected.sx,
          nodeA.projected.sy,
          `A · ${nodeA.node.peer.shortLabel}`,
          "#111111",
          "#FFFFFF",
          "#111111",
          true
        );
      }
      const singlePrimary = projectedList.find((e) => e.node.role === "primary");
      if (singlePrimary) {
        placePill(
          singlePrimary.projected.sx,
          singlePrimary.projected.sy,
          singlePrimary.node.peer.shortLabel,
          "#111111",
          "#FFFFFF",
          "#111111",
          true
        );
      }

      // Floating delta ratio capsule on midpoint of A -> B vector
      if (nodeA && nodeB && currentScene.deltaSummary) {
        const mx = (nodeA.projected.sx + nodeB.projected.sx) / 2;
        const my = (nodeA.projected.sy + nodeB.projected.sy) / 2;
        placePill(
          mx,
          my,
          currentScene.deltaSummary,
          "#EFF6FF",
          "#1D4ED8",
          "rgba(37, 99, 235, 0.35)",
          true
        );
      }

      // Landmark peer labels (collision-free, max 6 clean labels)
      ctx.save();
      ctx.font = sansFont(9.8, 500);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      let peerLabelCount = 0;
      const peerEntries = [...sorted].reverse().filter((e) => e.node.role === "peer");
      for (const item of peerEntries) {
        if (peerLabelCount >= 6) break;
        const lbl = item.node.peer.shortLabel;
        const tw = ctx.measureText(lbl).width;
        const lx = item.projected.sx + 9;
        const ly = item.projected.sy;
        const bx1 = lx - 2;
        const by1 = ly - 7;
        const bx2 = lx + tw + 4;
        const by2 = ly + 7;
        if (bx1 < 10 || bx2 > w - 10 || by1 < 38 || by2 > h - 10) continue;
        if (overlapsList(placedBoxes, bx1, by1, bx2, by2, 6)) continue;

        ctx.fillStyle = "#64748B";
        ctx.fillText(lbl, lx, ly);
        placedBoxes.push({ x1: bx1, y1: by1, x2: bx2, y2: by2 });
        peerLabelCount++;
      }
      ctx.restore();

      return keepRunning;
    },
    [syncAngleModified]
  );

  const scheduleLoop = useCallback(() => {
    if (rafRef.current) return;
    const step = (now: number) => {
      rafRef.current = 0;
      const more = drawFrame(now);
      if (more) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        lastFrameTimeRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }, [drawFrame]);

  // Keep ref always fresh synchronously during render so early mount effects trigger drawing
  scheduleLoopRef.current = scheduleLoop;

  // ResizeObserver for crisp Retina rendering across 390px / 1440px / 3840px
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        sizeRef.current = { w: rect.width, h: rect.height };
        drawFrame(performance.now());
        scheduleLoop();
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [drawFrame, scheduleLoop]);

  function findHitNode(x: number, y: number): HitNode | null {
    const hits = hitNodesRef.current;
    // Traverse in reverse (front-most Z first)
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (Math.hypot(x - h.sx, y - h.sy) <= h.r) return h;
    }
    return null;
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    dragRef.current = {
      active: true,
      moved: false,
      startX: x,
      startY: y,
      startTime: performance.now(),
      maxDist: 0,
      lastX: x,
      lastY: y,
      pointerId: e.pointerId,
    };
    camRef.current.dragging = true;
    camRef.current.velYaw = 0;
    camRef.current.velPitch = 0;
    camAnimRef.current = null;
    e.currentTarget.setPointerCapture(e.pointerId);
    scheduleLoop();
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (dragRef.current.active) {
      const dx = x - dragRef.current.lastX;
      const dy = y - dragRef.current.lastY;
      dragRef.current.lastX = x;
      dragRef.current.lastY = y;
      const dist = Math.hypot(x - dragRef.current.startX, y - dragRef.current.startY);
      if (dist > dragRef.current.maxDist) dragRef.current.maxDist = dist;
      if (dist > DRAG_THRESHOLD_PX) {
        dragRef.current.moved = true;
        setHovered(null);
      }

      const sensitivity = 0.0082;
      camRef.current.yaw += dx * sensitivity;
      camRef.current.pitch = clampPitch(camRef.current.pitch + dy * sensitivity);
      camRef.current.velYaw = dx * sensitivity * 0.55;
      camRef.current.velPitch = dy * sensitivity * 0.55;
      syncAngleModified(camRef.current.yaw, camRef.current.pitch, camRef.current.zoom);
      scheduleLoop();
      return;
    }

    const hit = findHitNode(x, y);
    const nextId = hit?.node.peer.id ?? null;
    if (hoveredIdRef.current !== nextId) {
      hoveredIdRef.current = nextId;
      setHovered(hit ? { node: hit.node, sx: hit.sx, sy: hit.sy } : null);
      scheduleLoop();
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const elapsed = performance.now() - dragRef.current.startTime;
    const wasClick = dragRef.current.maxDist < DRAG_THRESHOLD_PX && elapsed <= CLICK_MAX_MS;

    dragRef.current.active = false;
    camRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (wasClick) {
      const hit = findHitNode(x, y);
      if (hit && hit.node.role === "peer") {
        setSelectedPeer(hit.node);
      } else if (!hit) {
        setSelectedPeer(null);
      }
    }
    scheduleLoop();
  }

  function handleResetAngle() {
    const target = CAMERA_PRESETS.iso3d;
    camRef.current.velYaw = 0;
    camRef.current.velPitch = 0;
    camAnimRef.current = {
      active: true,
      startTime: performance.now(),
      duration: 360,
      useExpo: false,
      fromYaw: camRef.current.yaw,
      fromPitch: camRef.current.pitch,
      fromZoom: camRef.current.zoom,
      toYaw: target.yaw,
      toPitch: target.pitch,
      toZoom: 1,
    };
    scheduleLoop();
  }

  function handleExportPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    const safeName = `${primaryPeer.shortLabel}${secondaryPeer ? `-vs-${secondaryPeer.shortLabel}` : ""}`
      .replace(/[^a-zA-Z0-9가-힣-_]+/g, "_")
      .slice(0, 48);
    link.download = `delta-3d-${safeName}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  const computeTabLabel =
    presetResolution.defaultMode === "compute"
      ? "성능 3축 — 공인 벤치마크"
      : presetResolution.computeLabel.replace(/^\d+\s*·\s*/, "");
  const physicalTabLabel =
    presetResolution.defaultMode === "compute"
      ? "실사용 물리 3축"
      : presetResolution.physicalLabel.replace(/^\d+\s*·\s*/, "");

  return (
    <section className="clarity-card wbc-card" data-testid="white-3d-cube">
      {/* Header */}
      <div className="wbc-header">
        <div>
          <h2 className="rv-section-title">
            {isCompare ? "3D 다중 벤치마크 입체 비교" : "3D 다중 벤치마크 체급 위치"}
          </h2>
          <p className="rv-section-sub">
            마우스·터치로 돌려 보거나 주변 기기 점을 눌러 바로 비교할 수 있습니다.
          </p>
        </div>

        <div className="seg-switch" role="tablist" aria-label="3D 그래프 축 선택">
          <button
            type="button"
            role="tab"
            aria-selected={axisMode === "compute"}
            className={`seg-btn ${axisMode === "compute" ? "is-active" : ""}`}
            onClick={() => setAxisMode("compute")}
            data-testid="cube-mode-compute"
          >
            {computeTabLabel}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={axisMode === "physical"}
            className={`seg-btn ${axisMode === "physical" ? "is-active" : ""}`}
            onClick={() => setAxisMode("physical")}
            data-testid="cube-mode-physical"
          >
            {physicalTabLabel}
          </button>
        </div>
      </div>

      {/* Desktop 62% 3D Canvas / 38% Multi-Benchmark Source Panel */}
      <div className="wbc-grid">
        <div className="wbc-stage-frame">
          {/* Dedicated Top Strip above Canvas: Zero overlap with 3D Axis Pills on Mobile & Desktop */}
          <div className="wbc-stage-bar">
            <div className="wbc-legend-bar">
              <span className="wbc-legend-chip">
                <span className="wbc-dot dot-ink" />
                {isCompare ? `A · ${primaryPeer.shortLabel}` : primaryPeer.shortLabel}
              </span>
              {secondaryPeer && (
                <span className="wbc-legend-chip">
                  <span className="wbc-dot dot-blue" />
                  {`B · ${secondaryPeer.shortLabel}`}
                </span>
              )}
              <span className="wbc-legend-chip is-muted">
                <span className="wbc-dot dot-peer" />
                주변 기기 ({peers.length})
              </span>
            </div>

            <div className="wbc-canvas-actions">
              {isAngleModified && (
                <button
                  type="button"
                  className="wbc-pill-btn"
                  onClick={handleResetAngle}
                  data-testid="cube-reset-angle"
                >
                  각도 초기화 ↺
                </button>
              )}
              <button
                type="button"
                className="wbc-pill-btn"
                onClick={handleExportPng}
                data-testid="cube-save-png"
              >
                그래프 이미지 저장
              </button>
            </div>
          </div>

          <div className="wbc-stage-wrap" ref={stageRef}>
            <canvas
              ref={canvasRef}
              className="wbc-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => {
                hoveredIdRef.current = null;
                setHovered(null);
                scheduleLoop();
              }}
              aria-label="인터랙티브 3D 벤치마크 그래프"
              data-testid="white-3d-canvas"
            />

            {/* Hover Tooltip inside Canvas */}
            {hovered && !selectedPeer && (
              <div
                className="wbc-hover-card tabular"
                style={{
                  left: `${clamp(hovered.sx + 14, 14, Math.max(14, sizeRef.current.w - 230))}px`,
                  top: `${clamp(hovered.sy - 14, 14, Math.max(14, sizeRef.current.h - 115))}px`,
                }}
              >
                <strong className="wbc-hover-name">{hovered.node.peer.name}</strong>
                <div className="wbc-hover-metrics">
                  <span>
                    {scene.axisX.def.shortLabel}: {getPeerAxisDisplay(hovered.node.peer, scene.axisX.key)}
                  </span>
                  <span>
                    {scene.axisY.def.shortLabel}: {getPeerAxisDisplay(hovered.node.peer, scene.axisY.key)}
                  </span>
                  <span>
                    {scene.axisZ.def.shortLabel}: {getPeerAxisDisplay(hovered.node.peer, scene.axisZ.key)}
                  </span>
                </div>
                {hovered.node.role === "peer" && (
                  <span className="wbc-hover-hint">클릭해서 바로 비교하기</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right 38%: Multi-Benchmark Source Summary + Selected Peer Quick Actions */}
        <aside className="wbc-side">
          {selectedPeer && (
            <div className="wbc-peer-card" data-testid="cube-peer-action-card">
              <div className="wbc-peer-head">
                <div>
                  <span className="wbc-peer-kicker">그래프에서 선택한 기기</span>
                  <h3 className="wbc-peer-name">{selectedPeer.peer.name}</h3>
                </div>
                <button
                  type="button"
                  className="wbc-peer-close"
                  onClick={() => setSelectedPeer(null)}
                  aria-label="선택 닫기"
                >
                  ×
                </button>
              </div>
              <div className="wbc-peer-stats tabular">
                <div>
                  <span>{scene.axisX.def.shortLabel}</span>
                  <strong>{getPeerAxisDisplay(selectedPeer.peer, scene.axisX.key)}</strong>
                </div>
                <div>
                  <span>{scene.axisY.def.shortLabel}</span>
                  <strong>{getPeerAxisDisplay(selectedPeer.peer, scene.axisY.key)}</strong>
                </div>
                <div>
                  <span>{scene.axisZ.def.shortLabel}</span>
                  <strong>{getPeerAxisDisplay(selectedPeer.peer, scene.axisZ.key)}</strong>
                </div>
              </div>
              <div className="wbc-peer-btns">
                <button
                  type="button"
                  className="btn-solid btn-xs"
                  onClick={() => onCompareWithPeer(selectedPeer.peer.name)}
                >
                  이 기기와 바로 비교
                </button>
                <button
                  type="button"
                  className="btn-soft btn-xs"
                  onClick={() => onSelectPeerSingle(selectedPeer.peer.name)}
                >
                  단독 스펙 보기
                </button>
              </div>
            </div>
          )}

          <div className="wbc-score-box">
            <div className="wbc-score-head">
              <h3 className="wbc-score-title">공인 벤치마크 · 출처 요약</h3>
              <span className="wbc-score-sub">Geekbench · Cinebench · 3DMark</span>
            </div>

            <div className="wbc-score-list tabular">
              {summaryRows.map((row) => (
                <div key={row.key} className="wbc-score-row">
                  <div className="wbc-sr-left">
                    <span className="wbc-sr-label">
                      <RichGlossaryText text={row.label} maxTooltips={1} />
                    </span>
                    {row.sourceUrl ? (
                      <a
                        href={row.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="wbc-sr-site"
                      >
                        {row.site} ↗
                      </a>
                    ) : (
                      <span className="wbc-sr-site">{row.site}</span>
                    )}
                  </div>

                  <div className="wbc-sr-right">
                    {isCompare ? (
                      <div className="wbc-sr-compare">
                        <span className="wbc-sr-a">{row.valA}</span>
                        <span className="wbc-sr-arrow">→</span>
                        <strong className="wbc-sr-b">{row.valB}</strong>
                        {row.deltaBadge && <span className="wbc-sr-delta">{row.deltaBadge}</span>}
                      </div>
                    ) : (
                      <strong className="wbc-sr-single">{row.valA}</strong>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
