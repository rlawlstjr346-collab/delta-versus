import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "@/app/api/analyze/route";
import {
  buildConstellationScene,
  CAMERA_PRESETS,
  clampPitch,
  easeTactileOut,
  normalizeAxisValue,
  normToCubeCoord,
  profileToConstellationPeer,
  projectPoint,
  resolveAxisPresetsForDevices,
  shortestAngleDelta,
  sortNodesByDepth,
} from "@/lib/constellation";
import { selectEcosystemPeers } from "@/lib/constellationPeers";
import { resolveDeviceProfile } from "@/lib/pipeline";
import { hasForbiddenScoreField } from "@/lib/sanitize";
import type { CompareResult, SingleResult } from "@/lib/types";

describe("3D 별자리 투영 수학 · Z정렬 · 정규화 · 비연산 도메인 자동 폴백", () => {
  it("오일러 회전 투영은 모든 각도와 뷰포트에서 유한한 화면 좌표와 양수 스케일을 반환한다", () => {
    const angles = [
      { yaw: -0.663, pitch: 0.419, zoom: 1 },
      { yaw: 0, pitch: 0, zoom: 1 },
      { yaw: 0, pitch: 1.52, zoom: 0.75 },
      { yaw: -1.571, pitch: -1.52, zoom: 1.55 },
      { yaw: Math.PI * 3.25, pitch: clampPitch(99), zoom: 1.2 },
    ];
    const points = [
      { x: -1, y: -1, z: -1 },
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 1, z: 1 },
      { x: -0.88, y: 0.88, z: -0.42 },
    ];

    for (const cam of angles) {
      for (const p of points) {
        const res = projectPoint(p, cam, 1440, 900);
        expect(Number.isFinite(res.sx)).toBe(true);
        expect(Number.isFinite(res.sy)).toBe(true);
        expect(Number.isFinite(res.depth)).toBe(true);
        expect(res.scale).toBeGreaterThan(0);
      }
    }

    // Extreme zero/negative viewport defensively clamped
    const safeRes = projectPoint({ x: 1, y: 1, z: 1 }, { ...CAMERA_PRESETS.iso3d, zoom: 1 }, 0, -10);
    expect(Number.isFinite(safeRes.sx)).toBe(true);
    expect(Number.isFinite(safeRes.sy)).toBe(true);
  });

  it("Painter 알고리즘 Z-정렬은 뒤쪽(작은 depth)에서 앞쪽(큰 depth) 순으로 오름차순 정렬된다", () => {
    const cam = { yaw: 0, pitch: 0, zoom: 1 };
    const back = { id: "back", projected: projectPoint({ x: 0, y: 0, z: -0.9 }, cam, 800, 600) };
    const mid = { id: "mid", projected: projectPoint({ x: 0, y: 0, z: 0 }, cam, 800, 600) };
    const front = { id: "front", projected: projectPoint({ x: 0, y: 0, z: 0.9 }, cam, 800, 600) };

    const sorted = sortNodesByDepth([front, back, mid]);
    expect(sorted.map((s) => s.id)).toEqual(["back", "mid", "front"]);
    expect(sorted[0].projected.depth).toBeLessThan(sorted[1].projected.depth);
    expect(sorted[1].projected.depth).toBeLessThan(sorted[2].projected.depth);
  });

  it("최단 각도 보간 delta는 [-PI, +PI] 범위로 감싸지고 tactile easing은 [0, 1] 경계를 지킨다", () => {
    const delta = shortestAngleDelta(Math.PI * 0.9, -Math.PI * 0.9);
    expect(Math.abs(delta)).toBeLessThanOrEqual(Math.PI + 1e-9);
    expect(delta).toBeCloseTo(Math.PI * 0.2, 5);

    expect(easeTactileOut(-0.5)).toBe(0);
    expect(easeTactileOut(0)).toBe(0);
    expect(easeTactileOut(0.5)).toBeGreaterThan(0.8);
    expect(easeTactileOut(1)).toBe(1);
    expect(easeTactileOut(2)).toBe(1);
  });

  it("축 정규화는 [0, 100] 경계를 지키며 역스케일(경량 무게 등)을 정확히 반전한다", () => {
    expect(normalizeAxisValue(0, 0, 100, false)).toBe(0);
    expect(normalizeAxisValue(50, 0, 100, false)).toBe(50);
    expect(normalizeAxisValue(150, 0, 100, false)).toBe(100);
    expect(normalizeAxisValue(-20, 0, 100, false)).toBe(0);

    // Inverted axis (e.g., weight_g: 1000g lighter than 2000g -> higher score on portability axis)
    const lightNorm = normalizeAxisValue(1000, 1000, 2000, true);
    const heavyNorm = normalizeAxisValue(2000, 1000, 2000, true);
    expect(lightNorm).toBe(100);
    expect(heavyNorm).toBe(0);
    expect(normToCubeCoord(lightNorm)).toBeGreaterThan(normToCubeCoord(heavyNorm));
    expect(normToCubeCoord(0)).toBeGreaterThanOrEqual(-1);
    expect(normToCubeCoord(100)).toBeLessThanOrEqual(1);
  });

  it("비연산 도메인(악기·헤드폰·카메라)은 진입 즉시 물리·광학 3축으로 자동 폴백한다", async () => {
    const mpc = (await resolveDeviceProfile("Akai MPC Live III", { forceRefresh: true })).profile;
    const mpcPeer = profileToConstellationPeer(mpc);
    const mpcPreset = resolveAxisPresetsForDevices([mpcPeer], selectEcosystemPeers(mpc));
    expect(mpcPreset.defaultMode).toBe("physical");
    expect(mpcPreset.physical.x).toBe("ram_gb");
    expect(mpcPreset.physical.y).toBe("storage_gb");
    expect(mpcPreset.physical.z).toBe("weight_g");

    const xm6 = (await resolveDeviceProfile("Sony WH-1000XM6", { forceRefresh: true })).profile;
    const xm6Peer = profileToConstellationPeer(xm6);
    const xm6Preset = resolveAxisPresetsForDevices([xm6Peer], selectEcosystemPeers(xm6));
    expect(xm6Preset.defaultMode).toBe("physical");
    expect(xm6Preset.physical.x).toBe("battery_hours");
    expect(xm6Preset.physical.y).toBe("mic_count");
    expect(xm6Preset.physical.z).toBe("weight_g");

    const cam = (await resolveDeviceProfile("Sony a7C II", { forceRefresh: true })).profile;
    const camPeer = profileToConstellationPeer(cam);
    const camPreset = resolveAxisPresetsForDevices([camPeer], selectEcosystemPeers(cam));
    expect(camPreset.defaultMode).toBe("physical");
    expect(camPreset.physical.x).toBe("sensor_area_mm2");
    expect(camPreset.physical.z).toBe("weight_g");
  });

  it("연산 도메인(맥북에어 M1 / 샤오신패드 2025)은 정확한 벤치 3축과 12개 이상 별자리 피어를 구성한다", async () => {
    const reqM1 = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "맥북에어 m1", regionSku: "kr_official" }),
    });
    const resM1 = (await (await analyzePost(reqM1)).json()) as SingleResult;
    expect(resM1.peers?.length).toBeGreaterThanOrEqual(12);
    expect(hasForbiddenScoreField(resM1)).toBe(false);

    const m1Peer = profileToConstellationPeer(resM1);
    const m1Preset = resolveAxisPresetsForDevices([m1Peer], resM1.peers ?? []);
    expect(m1Preset.defaultMode).toBe("compute");
    expect(m1Preset.compute.x).toBe("geekbench6_single");
    expect(m1Preset.compute.y).toBe("cinebench_r23_multi");
    expect(m1Preset.compute.z).toBe("geekbench6_gpu");

    const m1Scene = buildConstellationScene("single", m1Peer, null, resM1.peers ?? [], m1Preset.compute);
    expect(m1Scene.nodes.length).toBeGreaterThanOrEqual(12);

    // Mobile tablet without Cinebench R23 falls back to Geekbench 6 Multi honestly
    const pad = (await resolveDeviceProfile("샤오신패드 프로 12.7 2025", { regionSku: "cn_import" })).profile;
    const padPeer = profileToConstellationPeer(pad);
    const padPreset = resolveAxisPresetsForDevices([padPeer], selectEcosystemPeers(pad));
    expect(padPreset.defaultMode).toBe("compute");
    expect(padPreset.compute.y).toBe("geekbench6_multi");
  });

  it("1:1 비교 모드(M1 vs M4)에서 3D 델타 벡터 요약 캡슐(+%)을 생성하고 금지 필드가 0건이다", async () => {
    const req = new Request("http://localhost:3005/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: "맥북 에어 M1", inputB: "맥북 에어 M4", regionSku: "kr_official" }),
    });
    const data = (await (await analyzePost(req)).json()) as CompareResult;
    expect(hasForbiddenScoreField(data)).toBe(false);
    expect(data.peers?.length).toBeGreaterThanOrEqual(12);

    const peerA = profileToConstellationPeer(data.a);
    const peerB = profileToConstellationPeer(data.b);
    const preset = resolveAxisPresetsForDevices([peerA, peerB], data.peers ?? []);
    const scene = buildConstellationScene("compare", peerA, peerB, data.peers ?? [], preset.compute);

    expect(scene.deltaSummary).toMatch(/[XYZ]\s+\+\d+%/);
    expect(scene.nodes.some((n) => n.role === "compareA")).toBe(true);
    expect(scene.nodes.some((n) => n.role === "compareB")).toBe(true);
  });
});
