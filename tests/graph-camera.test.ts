import { describe, expect, it } from "vitest";
import { HOME, MAX_PITCH, MIN_PITCH, axisSnapCamera, clampPitch, dragToCamera, matchView, nearestYaw, rotateTurntable, shortAxisLabel, snapAxis, type V3 } from "@/lib/graph-camera";

// Graph3D 의 project(): screenX = cx + x1·s, screenY = cy − y2·s (s > 0)
const screen = (p: V3, yaw: number, pitch: number) => {
  const [x1, y2] = rotateTurntable(p, yaw, pitch);
  return { x: x1, y: -y2 };
};

const corners: V3[] = [];
for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) corners.push([x, y, z]);

/** 카메라에 가장 가까운 앞쪽 모서리 (z2 최대) */
const frontCorner = (yaw: number, pitch: number, topOnly = false) =>
  corners.filter((c) => !topOnly || c[1] > 0).reduce((best, c) => (rotateTurntable(c, yaw, pitch)[2] > rotateTurntable(best, yaw, pitch)[2] ? c : best));

const CAMS: Array<[number, number]> = [HOME, [0.3, 0.2], [-1.2, 0.6], [2.4, 0.1], [-2.9, 1.2], [0, 0.4]];

describe("3D 그래프 드래그 방향 (물체 직접 잡고 돌리기)", () => {
  it("오른쪽(dx > 0)으로 끌면 앞쪽 점이 화면에서도 오른쪽으로 간다", () => {
    for (const [yaw, pitch] of CAMS) {
      const p = frontCorner(yaw, pitch);
      const { dYaw } = dragToCamera(20, 0);
      const before = screen(p, yaw, pitch).x;
      const after = screen(p, yaw + dYaw, pitch).x;
      expect([yaw, pitch, after > before]).toEqual([yaw, pitch, true]);
    }
    const { dYaw: left } = dragToCamera(-20, 0);
    const p = frontCorner(HOME[0], HOME[1]);
    expect(screen(p, HOME[0] + left, HOME[1]).x).toBeLessThan(screen(p, HOME[0], HOME[1]).x);
  });

  it("아래(dy > 0)로 끌면 pitch 가 커지고 앞쪽 윗면 모서리가 화면 아래로 숙여진다", () => {
    for (const [yaw, pitch] of CAMS.filter(([, p]) => p < 1.3)) {
      const p = frontCorner(yaw, pitch, true);
      const { dPitch } = dragToCamera(0, 20);
      expect(dPitch).toBeGreaterThan(0);
      const before = screen(p, yaw, pitch).y;
      const after = screen(p, yaw, clampPitch(pitch + dPitch)).y;
      expect([yaw, pitch, after > before]).toEqual([yaw, pitch, true]);
    }
  });

  it("위(dy < 0)로 밀면 pitch 가 0(수평 정면)까지 내려가고 그 아래로는 막힌다", () => {
    const { dPitch } = dragToCamera(0, -1000);
    expect(clampPitch(HOME[1] + dPitch)).toBe(MIN_PITCH);
    expect(clampPitch(HOME[1] + dragToCamera(0, 1000).dPitch)).toBe(MAX_PITCH);
  });

  it("Shift 보조 축 스냅 — 4px 전에는 미정, 이후 주 방향 한 축", () => {
    expect(snapAxis(2, 1)).toBeNull();
    expect(snapAxis(12, 3)).toBe("yaw");
    expect(snapAxis(-3, -9)).toBe("pitch");
  });
});

describe("축 이름 스냅 버튼 시점", () => {
  const axisVec = (dir: V3, yaw: number, pitch: number) => {
    const o: V3 = [-0.5, -0.5, -0.5];
    const a = screen(o, yaw, pitch);
    const b = screen([o[0] + dir[0], o[1] + dir[1], o[2] + dir[2]], yaw, pitch);
    return { x: b.x - a.x, y: b.y - a.y };
  };
  const X: V3 = [1, 0, 0];
  const Y: V3 = [0, 1, 0];
  const Z: V3 = [0, 0, 1];
  const floorH = (yaw: number, pitch: number) => {
    const ys = ([[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] as V3[]).map((p) => screen(p, yaw, pitch).y);
    return Math.max(...ys) - Math.min(...ys);
  };

  it("싱글(X): 바닥 수평선 · X 가 좌→우 0%→100% 수평 정면", () => {
    const { yaw, pitch } = axisSnapCamera(0);
    const x = axisVec(X, yaw, pitch);
    expect(x.x).toBeCloseTo(1, 9);
    expect(x.y).toBeCloseTo(0, 9);
    expect(axisVec(Y, yaw, pitch).y).toBeCloseTo(-1, 9);
    expect(floorH(yaw, pitch)).toBeCloseTo(0, 9);
  });

  it("멀티(Z): 바닥 수평선 · Z 가 좌→우 수평 정면", () => {
    const { yaw, pitch } = axisSnapCamera(1);
    const z = axisVec(Z, yaw, pitch);
    expect(z.x).toBeCloseTo(1, 9);
    expect(z.y).toBeCloseTo(0, 9);
    expect(floorH(yaw, pitch)).toBeCloseTo(0, 9);
  });

  it("그래픽(Y): 수직축 완전 직각 + 대각 정면, 두 점이 더 벌어지는 쪽 선택", () => {
    const a = axisSnapCamera(2, [[0.8, 0.2], [0.2, 0.8]]); // x+z 동일 → x−z 로 벌림
    expect(a.pitch).toBe(0);
    expect(a.yaw).toBeCloseTo(Math.PI / 4, 9);
    const b = axisSnapCamera(2, [[0.8, 0.8], [0.3, 0.3]]); // x−z 동일 → x+z 로 벌림
    expect(b.yaw).toBeCloseTo(-Math.PI / 4, 9);
    expect(axisSnapCamera(2).yaw).toBeCloseTo(-Math.PI / 4, 9);
    for (const cam of [a, b]) {
      const y = axisVec(Y, cam.yaw, cam.pitch);
      expect(y.x).toBeCloseTo(0, 9);
      expect(y.y).toBeCloseTo(-1, 9);
      // XY·ZY 정면과 구분: X·Z 모두 화면상 길이가 0 이 아님
      expect(Math.abs(axisVec(X, cam.yaw, cam.pitch).x)).toBeGreaterThan(0.5);
      expect(Math.abs(axisVec(Z, cam.yaw, cam.pitch).x)).toBeGreaterThan(0.5);
    }
    const sx = (p: [number, number]) => screen([p[0] - 0.5, 0, p[1] - 0.5], a.yaw, a.pitch).x;
    expect(Math.abs(sx([0.8, 0.2]) - sx([0.2, 0.8]))).toBeGreaterThan(0.5);
  });

  it("가장 가까운 yaw 경로 · 기본 입체 뷰 일치 판정", () => {
    expect(nearestYaw(6.2, 0)).toBeCloseTo(Math.PI * 2, 9);
    expect(nearestYaw(-0.4, -Math.PI / 2)).toBeCloseTo(-Math.PI / 2, 9);
    expect(matchView(HOME[0], HOME[1], 1)).toBe("3d");
    expect(matchView(HOME[0] + Math.PI * 2, HOME[1], 1)).toBe("3d");
    expect(matchView(HOME[0], HOME[1], 1.6)).toBeNull();
    expect(matchView(0, 0, 1)).toBeNull();
  });
});

describe("축 버튼 짧은 한글 이름", () => {
  it("성능 축", () => {
    expect([
      shortAxisLabel({ id: "gb6Single", label: "싱글코어 성능" }),
      shortAxisLabel({ id: "gb6Multi", label: "멀티코어 성능" }),
      shortAxisLabel({ id: "gb6Gpu", label: "그래픽 성능" }),
      shortAxisLabel({ id: "other:3dmark time spy 그래픽", label: "3DMark Time Spy 그래픽" }),
      shortAxisLabel({ id: "other:cinebench r23 멀티코어", label: "Cinebench R23 멀티코어" }),
    ]).toEqual(["싱글", "멀티", "그래픽", "그래픽", "시네벤치"]);
  });

  it("물리 축 · 비연산 카테고리", () => {
    expect(
      [
        ["brightnessNits", "최대 밝기"],
        ["batteryWh", "배터리 용량"],
        ["batteryMah", "배터리 용량"],
        ["weightG", "가벼움"],
        ["sensorMp", "센서 화소"],
        ["burstFps", "최대 연사"],
        ["driverMm", "드라이버 크기"],
        ["refreshHz", "주사율"],
        ["batteryHours", "배터리 사용 시간"],
      ].map(([id, label]) => shortAxisLabel({ id, label })),
    ).toEqual(["밝기", "배터리", "배터리", "무게", "화소", "연사", "드라이버", "주사율", "사용시간"]);
    expect(shortAxisLabel({ id: "other:unknown", label: "최대 출력 성능" })).toBe("출력");
  });
});
