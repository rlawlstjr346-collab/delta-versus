import { describe, expect, it } from "vitest";
import { detectCategory } from "@/lib/category";
import { buildMarketLinks, FASHION_DOMAINS } from "@/lib/markets";
import type { CategoryKey } from "@/lib/types";

describe("detectCategory", () => {
  const cases: [string, CategoryKey][] = [
    ["Akai MPC Live III", "music_instrument"],
    ["Roland SP-404MKII", "music_instrument"],
    ["Teenage Engineering OP-XY", "music_instrument"],
    ["Sony WH-1000XM6", "headphone"],
    ["XM5", "headphone"],
    ["Sony WF-1000XM5", "earbuds"],
    ["샤오신패드 프로 12.7 2025", "tablet"],
    ["Lenovo Xiaoxin Pad Pro 12.7 2023", "tablet"],
    ["Contax T2", "camera_film"],
    ["리코 GR IIIx", "camera_digital"],
    ["Ricoh GR IIIx", "camera_digital"],
    ["DJI 오스모 포켓 3", "action_cam"],
    ["DJI Osmo Pocket 3", "action_cam"],
    ["DJI Mini 4 Pro", "drone"],
    ["Mac Studio M4 Max", "desktop_pc"],
    ["Ryzen 5 7500F + RTX 4070 Ti 조립 PC", "desktop_pc"],
    ["MacBook Air M4", "laptop"],
    ["갤럭시 S25 울트라", "phone"],
    ["아이폰 16 프로", "phone"],
    ["Minisforum N5 Pro", "nas"],
    ["Synology DS923+", "nas"],
    ["Sony FE 24-70mm F2.8 GM II", "lens"],
    ["LG 32GS95UE 모니터", "monitor"],
    ["HHKB Professional Hybrid", "keyboard"],
    ["Steam Deck OLED", "umpc"],
    ["Focusrite Scarlett 2i2 4th Gen", "audio_interface"],
  ];
  for (const [name, cat] of cases) it(`${name} → ${cat}`, () => expect(detectCategory(name)).toBe(cat));
});

const hosts = (links: { url: string }[]) => links.map((l) => new URL(l.url).hostname);
const names = (links: { platform: string }[]) => links.map((l) => l.platform);

describe("buildMarketLinks — 카테고리별 전문 장터 라우팅", () => {
  it("악기 → 뮬 + Reverb 포함, KREAM 미포함", () => {
    const l = buildMarketLinks("Akai MPC Live III", "music_instrument");
    expect(hosts(l)).toContain("www.mule.co.kr");
    expect(hosts(l)).toContain("reverb.com");
    expect(hosts(l)).not.toContain("kream.co.kr");
  });
  it("카메라(디지털·필름) → SLR클럽 포함", () => {
    expect(hosts(buildMarketLinks("Contax T2", "camera_film"))).toContain("www.slrclub.com");
    expect(hosts(buildMarketLinks("Ricoh GR IIIx", "camera_digital"))).toContain("www.slrclub.com");
  });
  it("필름 카메라 → Mercari JP 포함 (일본 중고 수맥)", () => {
    expect(hosts(buildMarketLinks("Contax T2", "camera_film"))).toContain("jp.mercari.com");
  });
  it("PC → 퀘이사존 포함, 뮬 미포함", () => {
    const l = buildMarketLinks("Ryzen 5 7500F + RTX 4070 Ti", "desktop_pc");
    expect(names(l)).toContain("퀘이사존");
    expect(hosts(l)).not.toContain("www.mule.co.kr");
  });
  it("애플 기기 → 아사모 포함", () => {
    expect(names(buildMarketLinks("Mac Studio M4 Max", "desktop_pc"))).toContain("아사모 (네이버 카페)");
  });
  it("중국 내수 탭 → AliExpress/타오바오 포함", () => {
    const l = buildMarketLinks("Lenovo Xiaoxin Pad Pro 12.7 2025", "tablet");
    expect(hosts(l)).toContain("www.aliexpress.com");
    expect(hosts(l)).toContain("s.taobao.com");
  });
  it("헤드폰 → KREAM 포함, SLR클럽/뮬 미포함", () => {
    const l = buildMarketLinks("Sony WH-1000XM6", "headphone");
    expect(hosts(l)).toContain("kream.co.kr");
    expect(hosts(l)).not.toContain("www.slrclub.com");
    expect(hosts(l)).not.toContain("www.mule.co.kr");
  });
  it("모든 카테고리에서 패션몰 오염 0건 + 전부 https + 검색어 인코딩", () => {
    const cats: CategoryKey[] = ["phone", "tablet", "laptop", "desktop_pc", "mini_pc", "nas", "headphone", "earbuds", "audio_interface", "music_instrument", "camera_digital", "camera_film", "action_cam", "lens", "monitor", "keyboard", "drone", "umpc", "wearable", "generic"];
    for (const c of cats) {
      for (const region of ["kr_official", "cn_import", "global"] as const) {
        const l = buildMarketLinks("테스트 기기 & 1", c, region);
        expect(l.length).toBeGreaterThan(2);
        for (const link of l) {
          expect(link.url.startsWith("https://")).toBe(true);
          expect(FASHION_DOMAINS.some((d) => link.url.includes(d))).toBe(false);
          expect(link.url).not.toContain("테스트 기기 & 1");
        }
        expect(new Set(l.map((x) => x.url)).size).toBe(l.length);
      }
    }
  });
});
