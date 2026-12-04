import { describe, expect, it } from "vitest";
import { HOME, MAX_PITCH, MIN_PITCH, VIEW_PRESETS, clampPitch, dragToCamera, matchView, nearestYaw, rotateTurntable, snapAxis, type V3 } from "@/lib/graph-camera";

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

describe("직교 뷰 프리셋", () => {
  const axisVec = (dir: V3, yaw: number, pitch: number) => {
    const o: V3 = [-0.5, -0.5, -0.5];
    const a = screen(o, yaw, pitch);
    const b = screen([o[0] + dir[0], o[1] + dir[1], o[2] + dir[2]], yaw, pitch);
    return { x: b.x - a.x, y: b.y - a.y };
  };
  const X: V3 = [1, 0, 0];
  const Y: V3 = [0, 1, 0];
  const Z: V3 = [0, 0, 1];

  it("XY: X 수평 오른쪽 · Y 수직 위, 90°", () => {
    const { yaw, pitch } = VIEW_PRESETS.xy;
    const x = axisVec(X, yaw, pitch);
    const y = axisVec(Y, yaw, pitch);
    expect(x.x).toBeCloseTo(1, 9);
    expect(x.y).toBeCloseTo(0, 9);
    expect(y.x).toBeCloseTo(0, 9);
    expect(y.y).toBeCloseTo(-1, 9);
  });

  it("ZY: Z 수평 오른쪽 · Y 수직 위", () => {
    const { yaw, pitch } = VIEW_PRESETS.zy;
    const z = axisVec(Z, yaw, pitch);
    expect(z.x).toBeCloseTo(1, 9);
    expect(z.y).toBeCloseTo(0, 9);
    expect(axisVec(Y, yaw, pitch).y).toBeCloseTo(-1, 9);
  });

  it("XZ: 평면도 — X 와 Z 가 화면에서 90° 교차, Y 는 한 점", () => {
    const { yaw, pitch } = VIEW_PRESETS.xz;
    const x = axisVec(X, yaw, pitch);
    const z = axisVec(Z, yaw, pitch);
    expect(x.x * z.x + x.y * z.y).toBeCloseTo(0, 9);
    expect(Math.hypot(x.x, x.y)).toBeCloseTo(1, 9);
    expect(Math.hypot(z.x, z.y)).toBeCloseTo(1, 9);
    const y = axisVec(Y, yaw, pitch);
    expect(Math.hypot(y.x, y.y)).toBeCloseTo(0, 9);
  });

  it("가장 가까운 yaw 경로 · 현재 뷰 일치 판정", () => {
    expect(nearestYaw(6.2, 0)).toBeCloseTo(Math.PI * 2, 9);
    expect(nearestYaw(-0.4, -Math.PI / 2)).toBeCloseTo(-Math.PI / 2, 9);
    expect(matchView(Math.PI * 4, 0, 1.4)).toBe("xy");
    expect(matchView(-Math.PI / 2, 0, 1)).toBe("zy");
    expect(matchView(0, Math.PI / 2, 1)).toBe("xz");
    expect(matchView(HOME[0], HOME[1], 1)).toBe("3d");
    expect(matchView(HOME[0], HOME[1], 1.6)).toBeNull();
    expect(matchView(0.3, 0.2, 1)).toBeNull();
  });
});
