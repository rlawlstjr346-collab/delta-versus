import { describe, expect, it } from "vitest";
import { MIN_SEP, placeLabels, separatePoints } from "@/components/SpecStage3D";

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const box = (p: { x: number; y: number; anchor: "start" | "end" }, text: string, w = text.length * 7.2) => ({ x: p.anchor === "start" ? p.x : p.x - w, y: p.y - 13, w, h: 16 });
const hit = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("3D 성능 모드 겹침 방지", () => {
  it("완전히 같은 좌표(둘 다 0)도 최소 간격만큼 벌린다", () => {
    const [a, b] = separatePoints([{ x: 200, y: 300 }, { x: 200, y: 300 }]);
    expect(dist(a, b)).toBeGreaterThanOrEqual(MIN_SEP - 0.01);
  });
  it("가까운 점은 벌리고, 충분히 먼 점은 건드리지 않는다", () => {
    const [a, b] = separatePoints([{ x: 100, y: 100 }, { x: 108, y: 104 }]);
    expect(dist(a, b)).toBeGreaterThanOrEqual(MIN_SEP - 0.01);
    expect(separatePoints([{ x: 0, y: 0 }, { x: 100, y: 0 }])).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }]);
  });
  it("두 기기 라벨이 서로 겹치지 않게 배치한다", () => {
    const pts = separatePoints([{ x: 300, y: 300 }, { x: 300, y: 300 }]);
    const names = ["Apple MacBook Pro (M2 Series)", "MacBook Air (15-inch, M4, 2025)"];
    const pos = placeLabels(pts.map((p, i) => ({ ...p, text: names[i] })), [], { w: 900, h: 440 });
    expect(hit(box(pos[0], names[0]), box(pos[1], names[1]))).toBe(false);
  });
  it("좁은 화면(358px)에서도 두 라벨 모두 화면 안에 있고 겹치지 않는다", () => {
    const names = ["Apple MacBook Pro (M2 Series)", "MacBook Air (15-inch, M4, 2025)"];
    const pts = separatePoints([{ x: 60, y: 280 }, { x: 60, y: 280 }]);
    const pos = placeLabels(pts.map((p, i) => ({ ...p, text: names[i] })), [], { w: 358, h: 320 });
    const boxes = pos.map((p) => box(p, p.text));
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(358);
    }
    expect(hit(boxes[0], boxes[1])).toBe(false);
  });
  it("좁은 화면에서는 라벨이 다른 기기 점을 덮지 않는다", () => {
    const names = ["Apple MacBook Pro (M2 Series)", "MacBook Air (15-inch, M4, 2025)"];
    const pts = [{ x: 150, y: 205 }, { x: 205, y: 184 }];
    const dots = pts.map((p) => ({ x: p.x - 9, y: p.y - 9, w: 18, h: 18 }));
    const pos = placeLabels(pts.map((p, i) => ({ ...p, text: names[i] })), dots, { w: 358, h: 300 });
    pos.forEach((p, i) => {
      const b = { x: p.anchor === "start" ? p.x : p.x - p.text.length * 7.2, y: p.y - 13, w: p.text.length * 7.2, h: 16 };
      expect(hit(b, dots[1 - i])).toBe(false);
    });
  });
  it("화면 오른쪽 끝의 라벨은 왼쪽으로 뒤집는다", () => {
    const [pos] = placeLabels([{ x: 880, y: 200, text: "MacBook Air (15-inch, M4, 2025)" }], [], { w: 900, h: 440 });
    expect(pos.anchor).toBe("end");
  });
});
