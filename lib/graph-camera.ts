// DELTA. 3D 그래프 카메라 순수 계산 — 투영 회전 · 드래그 → 카메라 변화 · 직교 뷰 프리셋.
// Graph3D.tsx 와 단위 테스트가 같은 수식을 쓴다.

export type V3 = [number, number, number];

/** 0 = 바닥 높이 수평 정면, π/2 = 완전 수직 평면도 */
export const MIN_PITCH = 0;
export const MAX_PITCH = Math.PI / 2;
export const clampPitch = (p: number) => Math.max(MIN_PITCH, Math.min(MAX_PITCH, p));

/** 원점을 좌측 후면에 두고 Y축 기둥이 왼쪽에 서며 X·Z축이 우측·전방으로 뻗는 기본 입체 구도 */
export const HOME: [number, number] = [-0.52, 0.38];

/**
 * 무-Roll 턴테이블 회전:
 *  ① 월드 수직축(Y) 기준 yaw 회전 → ② 화면 수평축(X) 기준 pitch 회전
 *  x1 은 y 에 무관하므로 수직 기둥·바닥 낙하선이 어떤 각도에서도 화면상 수직을 유지한다.
 *  화면 좌표: screenX = cx + x1·s, screenY = cy − y2·s, z2 가 클수록 카메라에 가깝다.
 */
export function rotateTurntable([x, y, z]: V3, yaw: number, pitch: number): V3 {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;
  return [x1, y2, z2];
}

export const YAW_PER_PX = 0.0075;
export const PITCH_PER_PX = 0.0065;

/**
 * 물체 직접 잡고 돌리기(Direct Object Manipulation) 부호.
 *  · 앞쪽(카메라 쪽, z1 > 0) 점의 화면 x 변화량 = −z1 · Δyaw → 오른쪽(dx > 0)으로 끌면 Δyaw < 0 이어야 점도 오른쪽으로 간다.
 *  · 앞쪽 윗면 모서리(y > 0, z1 > 0)의 y2 변화량 = −(y·sin p + z1·cos p) · Δpitch → 아래(dy > 0)로 끌면 Δpitch > 0 이 되어
 *    y2 가 줄고(화면 아래로 숙여짐) 위에서 내려다보는 시점, 위(dy < 0)로 밀면 pitch → 0 수평 정면.
 */
export function dragToCamera(dx: number, dy: number): { dYaw: number; dPitch: number } {
  return { dYaw: -dx * YAW_PER_PX, dPitch: dy * PITCH_PER_PX };
}

/** Shift 드래그 보조 축 스냅 — 누적 이동이 4px 를 넘는 순간의 주 방향으로 한 축만 회전 */
export function snapAxis(totalDx: number, totalDy: number): "yaw" | "pitch" | null {
  if (Math.hypot(totalDx, totalDy) < 4) return null;
  return Math.abs(totalDx) >= Math.abs(totalDy) ? "yaw" : "pitch";
}

export type ViewId = "xy" | "zy" | "xz" | "3d";

/**
 * 직교 뷰 프리셋 (축 순서: X = 바닥 가로, Z = 바닥 깊이, Y = 수직)
 *  XY: yaw 0 → x1 = x (X 수평 오른쪽), pitch 0 → Y 수직
 *  ZY: yaw −π/2 → x1 = z (Z 수평 오른쪽), pitch 0 → Y 수직
 *  XZ: yaw 0, pitch π/2 → X 수평 오른쪽 · Z 화면 아래쪽, 90° 평면도
 *  3D: 기본 입체 구도 + 100% 줌
 */
export const VIEW_PRESETS: Record<ViewId, { yaw: number; pitch: number; label: string; zoom?: number }> = {
  xy: { yaw: 0, pitch: 0, label: "XY" },
  zy: { yaw: -Math.PI / 2, pitch: 0, label: "ZY" },
  xz: { yaw: 0, pitch: Math.PI / 2, label: "XZ" },
  "3d": { yaw: HOME[0], pitch: HOME[1], label: "3D", zoom: 1 },
};

const TAU = Math.PI * 2;

/** 현재 yaw 에서 가장 가까운(2π 배수만큼 옮긴) 목표 yaw — 프리셋 전환 시 한 바퀴 이상 도는 것을 막는다 */
export function nearestYaw(current: number, target: number): number {
  return target + TAU * Math.round((current - target) / TAU);
}

/** 현재 카메라와 일치하는 프리셋 (yaw 는 2π 주기 비교, 허용 오차 0.01 rad) */
export function matchView(yaw: number, pitch: number, zoom: number): ViewId | null {
  for (const id of ["xy", "zy", "xz", "3d"] as ViewId[]) {
    const v = VIEW_PRESETS[id];
    const dYaw = Math.abs(yaw - nearestYaw(yaw, v.yaw));
    // 평면도(pitch = π/2)에서는 X 가 화면 수평이어야 XZ 로 본다
    if (dYaw < 0.01 && Math.abs(pitch - v.pitch) < 0.01 && (v.zoom === undefined || Math.abs(zoom - v.zoom) < 0.01)) return id;
  }
  return null;
}
