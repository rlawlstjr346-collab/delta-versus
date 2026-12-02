import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIRS = ["app", "components", "lib"];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|css|svg)$/.test(name) ? [p] : [];
  });
}

const files = DIRS.flatMap((d) => walk(path.join(ROOT, d)));
const sources = files.map((f) => ({ f: path.relative(ROOT, f), text: readFileSync(f, "utf8") }));

describe("① 코드 무결성", () => {
  it("소스 파일을 실제로 검사한다", () => {
    expect(sources.length).toBeGreaterThan(8);
  });

  it("특정 플랫폼명·억지 중고 검수 문구가 0건이다", () => {
    // 테스트 파일 자신이 걸리지 않도록 조각으로 조립
    const banned = ["KR" + "EAM", "크" + "림", "다나" + "와", "리퍼비시 " + "검수", "외관 " + "점검", "검수 " + "포인트"];
    const hits = sources.flatMap(({ f, text }) => banned.filter((w) => text.toLowerCase().includes(w.toLowerCase())).map((w) => `${f}: ${w}`));
    expect(hits).toEqual([]);
  });

  it("세대·출시 여부를 미리 재단하는 정규식이 0건이다", () => {
    const patterns = [
      /m\d\s*\|\s*m\d/i, // "m5|m6" 류
      /\bm\(\[\d/i, // m([1-5]) 류
      /\[\d-\d\]\)?\\b/, // [1-5]\b 류 세대 범위
      /rtx\s*\(?\s*\d0\d0\s*\|/i, // "rtx 5080|..." 류
      /(unreleased|미출시|not_released)/i,
    ];
    const hits = sources.flatMap(({ f, text }) => patterns.filter((p) => p.test(text)).map((p) => `${f}: ${p}`));
    expect(hits).toEqual([]);
  });

  it("특정 기기 시드 데이터 파일이 없다", () => {
    const seedLike = files.filter((f) => /(catalog|seed|fixtures?)\.(ts|json)$/i.test(f));
    expect(seedLike).toEqual([]);
  });
});
