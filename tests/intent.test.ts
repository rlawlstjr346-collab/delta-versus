import { describe, expect, it } from "vitest";
import { parseIntent } from "@/lib/intent";

describe("parseIntent — 단일 vs 비교 자동 분기", () => {
  const singles = [
    "샤오신패드 프로 12.7 2025",
    "Akai MPC Live III",
    "DJI 오스모 포켓 3",
    "리코 GR IIIx",
    "대형 모니터 LG 32GS95UE", // '대' 오탐 금지
    "Contax T2",
    "Minisforum N5 Pro",
  ];
  for (const s of singles) {
    it(`single: ${s}`, () => {
      const r = parseIntent(s);
      expect(r.mode).toBe("single");
      expect(r.a).toBe(s);
      expect(r.b).toBeNull();
    });
  }

  const compares: [string, string, string][] = [
    ["XM5 vs XM6", "XM5", "XM6"],
    ["Sony WH-1000XM5 VS Sony WH-1000XM6", "Sony WH-1000XM5", "Sony WH-1000XM6"],
    ["MPC Live III v.s. SP-404MKII", "MPC Live III", "SP-404MKII"],
    ["아이폰 13프로에서 16프로 갈까", "아이폰 13프로", "아이폰 16프로"],
    ["아이폰 13 프로에서 아이폰 16 프로로 넘어갈까", "아이폰 13 프로", "아이폰 16 프로"],
    ["갤럭시 S23에서 S25 울트라로 갈아탈까", "갤럭시 S23", "갤럭시 S25 울트라"],
    ["XM5 대 XM6", "XM5", "XM6"],
    ["아이패드 프로 M4 맥북 에어 M4 비교", "아이패드 프로 M4", "맥북 에어 M4"],
    ["아이패드 프로 M4와 맥북 에어 M4 차이", "아이패드 프로 M4", "맥북 에어 M4"],
    ["Mac Studio M4 Max → Ryzen 5 7500F + RTX 4070 Ti 조립 PC", "Mac Studio M4 Max", "Ryzen 5 7500F + RTX 4070 Ti 조립 PC"],
    ["MPC Live II vs. MPC Live III", "MPC Live II", "MPC Live III"],
  ];
  for (const [input, a, b] of compares) {
    it(`compare: ${input}`, () => {
      const r = parseIntent(input);
      expect(r.mode).toBe("compare");
      expect(r.a).toBe(a);
      expect(r.b).toBe(b);
    });
  }

  it("inputB 슬롯이 채워지면 연산자 없어도 compare", () => {
    const r = parseIntent("Sony WH-1000XM5", "Sony WH-1000XM6");
    expect(r).toEqual({ mode: "compare", a: "Sony WH-1000XM5", b: "Sony WH-1000XM6" });
  });

  it("빈 inputB는 무시", () => {
    expect(parseIntent("Contax T2", "  ").mode).toBe("single");
  });
});
