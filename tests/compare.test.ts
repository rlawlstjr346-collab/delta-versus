import { describe, expect, it } from "vitest";
import { COLORS, TONE_STYLE, compareComposite, compareMetric } from "@/lib/compare";

describe("③ 1:1 % 비교 엔진", () => {
  it("높을수록 우등: 정수 반올림 + 표기, 우등 블루 / 열등 그레이", () => {
    const c = compareMetric("gb6Multi", 14800, 10000);
    expect(c.winner).toBe("a");
    expect(c.badge).toBe("+48%");
    expect(Number.isInteger(c.pct)).toBe(true);
    expect(TONE_STYLE[c.tone.a]).toEqual({ text: "#0071E3", bar: "#0071E3" });
    expect(TONE_STYLE[c.tone.b]).toEqual({ text: "#86868B", bar: "#D2D2D7" });
  });

  it("낮을수록 우등: 더 작은 쪽이 블루, '% 더 가벼움' 표기", () => {
    const c = compareMetric("weightG", 1640, 1340);
    expect(c.winner).toBe("b");
    expect(c.badge).toBe("18% 더 가벼움");
    expect(c.tone).toEqual({ a: "lose", b: "win" });
    expect(compareMetric("powerW", 100, 85).badge).toBe("15% 더 낮음");
  });

  it("동률: 양쪽 #1D1D1F + '동일'", () => {
    const c = compareMetric("ramGb", 16, 16);
    expect(c.winner).toBe("tie");
    expect(c.badge).toBe("동일");
    expect(TONE_STYLE[c.tone.a].text).toBe(COLORS.ink);
    expect(TONE_STYLE[c.tone.b].text).toBe("#1D1D1F");
  });

  it("한쪽 값이 없으면 판정하지 않는다", () => {
    expect(compareMetric("batteryWh", 52.6, null).winner).toBeNull();
  });

  it("3D 합산 좌표 비교도 정수 %", () => {
    const r = compareComposite([0.6, 0.5, 0.4], [0.5, 0.4, 0.3]);
    expect(r).toEqual({ winner: "a", pct: 25 });
  });
});
